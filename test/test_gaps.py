"""What a break of one line used to leave green (tools/reviews/mutations-pass3.tsv): the
daemon, the log reader, the sender and the stand-in cleaner, each test named for what the
line is there for. Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import base64
import fcntl
import importlib.util
import io
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stdout
from unittest import mock

# The daemon's tests set the run up (one temp root, a state folder and a Claude config of
# the run's own) and have the stand-ins: used from there, nothing is set up twice.
import test_bridge as tb
import test_standin_clean as sc

bridge, tail, send = tb.bridge, tb.tail, tb.send
until = tb.until


def held_by_another(lock):
    """Whether a lock is held right now, asked as another thread would find it."""
    got = []

    def ask():
        got.append(lock.acquire(False))
        if got[0]:
            lock.release()

    thread = threading.Thread(target=ask)
    thread.start()
    thread.join(5)
    return got == [False]


def conversation(slot, *entries):
    """A daemon on a conversation whose file holds these entries, Claude Code started."""
    cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
    tb.transcript("sess-" + slot, cwd, list(entries))
    d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
    d.spawn(d.session_id)
    return d, d.started[-1]


U1, A1, U2 = tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1"), tb.said_by("user", "u2", "a1")


class AfterARewind(unittest.TestCase):
    """A rewound conversation ends at the entry it was cut at until a turn is added there."""

    def test_a_finished_turn_forgets_where_the_conversation_was_cut(self):
        d, _ = conversation("gp1", U1, A1, U2)
        self.assertEqual(d.handle({"op": "rewind", "uuid": "u2", "conversation": True}), {"ok": True})
        self.assertEqual(d.opts["at"], "a1")
        # A turn ended: the file's last line is on the new branch, which is the conversation now.
        d.on_message({"type": "result", "subtype": "success", "num_turns": 1})
        self.assertNotIn("at", d.opts)
        self.assertNotIn("at", bridge.read_json(os.path.join(d.dir, "meta.json"))["opts"])
        # Claude Code ends, and the next message wakes it: on all of the conversation.
        d.started[-1].end(0)
        self.assertTrue(until(lambda: d.state == "exited"))
        self.assertEqual(d.handle({"op": "user", "text": "next", "uuid": "m1"}), {"ok": True})
        argv = d.started[-1].argv
        self.assertEqual((tb.flag(argv, "--resume"), tb.flag(argv, "--resume-session-at")), ("sess-gp1", None))

    def test_until_then_a_wake_still_cuts_it_there(self):
        d, _ = conversation("gp2", U1, A1, U2)
        d.handle({"op": "rewind", "uuid": "u2", "conversation": True})
        # Stopped before it said anything: no turn was added (Claude Code counts none).
        d.on_message({"type": "result", "subtype": "error_during_execution", "num_turns": 0})
        d.started[-1].end(0)
        self.assertTrue(until(lambda: d.state == "exited"))
        d.handle({"op": "user", "text": "next", "uuid": "m1"})
        self.assertEqual(tb.flag(d.started[-1].argv, "--resume-session-at"), "a1")

    def test_a_rewind_to_a_message_the_file_does_not_have_changes_nothing(self):
        d, claude = conversation("gp3", U1, A1, U2)
        # The conversation alone: nothing is ended and nothing starts over.
        reply = d.handle({"op": "rewind", "uuid": "not-there", "conversation": True})
        self.assertEqual((reply["ok"], "not in the conversation" in reply["error"]), (False, True))
        self.assertEqual((tb.notes(d, "reset"), len(d.started), claude.poll(), d.session_id), ([], 1, None, "sess-gp3"))
        # With the files: they are not rewound either (half a rewind).
        reply = d.handle({"op": "rewind", "uuid": "not-there", "conversation": True, "code": True})
        self.assertFalse(reply["ok"])
        self.assertEqual(claude.asked("rewind_files"), [])
        self.assertEqual((tb.notes(d, "reset"), len(d.started)), ([], 1))


class TheOtherHolderOfAConversation(unittest.TestCase):
    """stop_other_holders, against daemons that run: who is told to stop."""

    def test_only_another_slot_that_holds_this_conversation_is_stopped(self):
        asked = []
        talk = bridge.talk

        def noted(slot, cmd, timeout=130):
            asked.append((slot, cmd.get("op"), cmd.get("wait")))
            return talk(slot, cmd, timeout=timeout)

        with tb.Served("gp4a") as mine, tb.Served("gp4b") as other, tb.Served("gp4c") as third, tb.Served("gp4d") as copy:
            copy.opts["fork"] = True  # a copy that has not begun still goes by the name it copies
            for d, session in ((mine, "sess-gp4"), (other, "sess-gp4"), (third, "sess-gp4-else"), (copy, "sess-gp4")):
                d.session_id = session
                d.save()
            with mock.patch.object(bridge, "talk", noted):
                bridge.stop_other_holders("sess-gp4", "gp4a")
            # The one that asks is not told to stop itself, nor one on another conversation.
            self.assertEqual(asked, [("gp4b", "stop", True)])
            # It comes back once that daemon is gone: its Claude Code with it.
            self.assertEqual((other.state, bridge.daemon_pid("gp4b"), tb.alive(other)), ("stopped", None, []))
            for d in (mine, third, copy):
                self.assertEqual((d.stopping, len(tb.alive(d))), (False, 1), d.slot)

    def test_a_slot_nobody_runs_is_not_asked(self):
        # Its state file names the conversation, and no daemon holds it.
        os.makedirs(bridge.slot_dir("gp5"), exist_ok=True)
        bridge.write_json(os.path.join(bridge.slot_dir("gp5"), "meta.json"), {"session_id": "sess-gp5"})
        with mock.patch.object(bridge, "talk", side_effect=AssertionError("asked")) as talk:
            bridge.stop_other_holders("sess-gp5", "someone-else")
        self.assertEqual(talk.call_count, 0)


class AYesThatIsHeld(unittest.TestCase):
    """The home folder's yes is held by its daemon, for that folder."""

    def setUp(self):
        self.top = tb.folder(tempfile.mkdtemp(prefix="mc-test-trust-"))

    def test_a_yes_held_for_one_folder_covers_no_other(self):
        home, other = tb.folder(self.top, "home"), tb.folder(self.top, "elsewhere")
        nobody = tb.claude_trusts()
        self.assertEqual(bridge.trusted_by(home, nobody, held=home), home)
        self.assertIsNone(bridge.trusted_by(other, nobody, held=home))
        self.assertIsNone(bridge.trusted_by(tb.folder(home, "below"), nobody, held=home))
        self.assertFalse(bridge.folder_trusted(other, nobody, held=home))

    def test_after_a_move_the_daemon_asks_about_the_new_folder(self):
        home, other = tb.folder(self.top, "home", "me"), tb.folder(self.top, "clone")
        with tb.home_is(home):
            d = tb.a_daemon("gp6", cwd=home, trusted=False)
            d.spawn(None)
            self.assertEqual(d.handle({"op": "trust", "cwd": home}), {"ok": True})
            self.assertEqual((d.trust_held, len(tb.alive(d))), (home, 1))
            # /cd: Claude Code moved, and the daemon with it. The next start is in a
            # folder nobody said yes to.
            d.moved_to(other)
            d.handle({"op": "restart", "resume": False})
            self.assertEqual((tb.alive(d), len(d.started)), ([], 1))
            self.assertEqual(tb.notes(d, "untrusted")[-1], {"type": "untrusted", "cwd": other, "root": None})


class TheLogReader(unittest.TestCase):
    """tail.py: where a snapshot stops, and where a reader that starts over begins."""

    def line(self, s, d, kind="c"):
        return (json.dumps({"s": s, "t": 1, "k": kind, "d": d}, separators=(",", ":")) + "\n").encode()

    call = tb.Tail.call

    def test_a_long_snapshot_after_a_reset_says_where_in_the_file_it_stopped(self):
        # The snapshot begins at the reset, two lines into the file: where it stopped is
        # counted in the file, not in what it sent.
        big = [b'{"s":%d,"t":1,"k":"c","d":{"type":"x","text":"%s"}}\n' % (n, b"z" * 600000) for n in range(4, 13)]
        lines = [self.line(1, {"type": "bridge"}, "b"), self.line(2, {"type": "user", "text": "before"}),
                 self.line(3, {"type": "reset", "reason": "clear"}, "b")] + big
        tb.a_slot("gpt1", lines)
        head, body = self.call("gpt1", "0")
        self.assertEqual(body, b"".join(lines[2:10]))  # the reset and seven of 600 KB
        self.assertEqual((head["o"], head["more"]), (len(b"".join(lines[:10])), True))
        # Reading on from there repeats nothing and misses nothing.
        rest, at = b"", head["o"]
        while at < len(b"".join(lines)):
            head, more = self.call("gpt1", str(at))
            self.assertGreater(head["o"], at)
            rest, at = rest + more, head["o"]
        self.assertEqual(body + rest, b"".join(lines[2:]))

    def test_a_snapshot_of_a_log_that_ends_in_half_a_line_stops_before_it(self):
        a, b = self.line(1, {"type": "bridge"}, "b"), self.line(2, {"type": "x"})
        half = b'{"s":3,"t":1,"k":"c","d":{"type":"y","text":"so f'
        d = tb.a_slot("gpt2", [a, b, half])
        head, body = self.call("gpt2", "0")
        self.assertEqual((body, head["o"]), (a + b, len(a + b)))
        # The line is whole a moment later: the reader gets it once, from its start.
        with open(os.path.join(d, "events.jsonl"), "ab") as f:
            f.write(b'ar"}}\n')
        head, body = self.call("gpt2", str(head["o"]))
        self.assertEqual(json.loads(body), {"s": 3, "t": 1, "k": "c", "d": {"type": "y", "text": "so far"}})

    def test_a_reader_from_another_generation_gets_the_log_from_its_start(self):
        a, b = self.line(1, {"type": "bridge"}, "b"), self.line(2, {"type": "x"})
        d = tb.a_slot("gpt3", [a, b])
        with open(os.path.join(d, "gen"), "w") as f:
            f.write("5")
        head, body = self.call("gpt3", str(len(a)), "--gen", "4")
        self.assertEqual((head["rewound"], head["from"], head["o"], head["g"], body), (True, 0, len(a + b), 5, a + b))
        # The same generation reads on from where it was.
        head, body = self.call("gpt3", str(len(a)), "--gen", "5")
        self.assertEqual((head.get("rewound"), head["from"], body), (None, len(a), b))

    def test_an_offset_past_the_end_starts_over_and_says_from_where(self):
        a = self.line(1, {"type": "bridge"}, "b")
        tb.a_slot("gpt4", [a])
        head, body = self.call("gpt4", "99999")
        self.assertEqual((head["rewound"], head["from"], head["o"], body), (True, 0, len(a), a))

    def test_a_client_whose_log_started_over_does_not_go_by_the_place_it_kept(self):
        a, b = self.line(1, {"type": "bridge"}, "b"), self.line(2, {"type": "x"})
        d = tb.a_slot("gpt5", [a, b])
        with open(os.path.join(d, "gen"), "w") as f:
            f.write("4")
        head, _ = self.call("gpt5", str(len(a)), "--client", "one", "--gen", "4")
        self.assertEqual(head["o"], len(a + b))  # the place kept for this client
        # A new daemon: the log starts over, and is longer than that place by now.
        new = [self.line(1, {"type": "bridge"}, "b")] + [self.line(n, {"type": "x", "n": n}) for n in range(2, 9)]
        tb.a_slot("gpt5", new)
        with open(os.path.join(d, "gen"), "w") as f:
            f.write("5")
        head, body = self.call("gpt5", str(len(a + b)), "--client", "one", "--gen", "4")
        self.assertEqual((head["rewound"], head["from"], body), (True, 0, b"".join(new)))

    # A defect, left for whoever owns tail.py (mod/tail.py:147): a letter beyond ASCII is
    # lower case too, so the reader takes a slot name that the sender (send.py) and the
    # daemon (slot_dir) refuse. It cannot leave the state folder (no "/" or "."), but the
    # three do not agree on what a slot's name is.
    @unittest.expectedFailure
    def test_a_slot_name_is_plain_ascii_for_the_reader_as_for_the_sender(self):
        head, body = self.call("café", "0")
        self.assertEqual((head, body), ({"error": "bad slot name"}, b""))

    def test_a_reader_whose_turn_never_comes_answers_when_its_wait_is_over(self):
        # (Run apart, with an end of its own: one that waited on would hold the whole run.)
        d = tb.a_slot("gpt6")
        with open(os.path.join(d, "cursor-one"), "a+") as ahead:
            fcntl.flock(ahead, fcntl.LOCK_EX)
            out = subprocess.run([sys.executable, "-I", "-S", os.path.join(tb.MOD, "tail.py"), "gpt6", "5", "--client", "one", "--wait", "0.2"],
                                 capture_output=True, env=dict(os.environ, XDG_STATE_HOME=tb.STATE_HOME), timeout=10).stdout
        self.assertEqual(json.loads(out), {"from": None, "o": None, "c": "one", "alive": False})


class TheSender(unittest.TestCase):
    def say(self, *args, **more):
        out = io.StringIO()
        with redirect_stdout(out):
            send.say(*args, **more)
        return json.loads(out.getvalue())

    def test_an_error_with_quotes_and_backslashes_is_still_one_json_line(self):
        text = 'no "socket" at C:\\state\\sock\nnor anywhere'
        self.assertEqual(self.say(text), {"ok": False, "error": 'no "socket" at C:\\state\\sock nor anywhere'})
        self.assertEqual(self.say("gone", dead=True), {"ok": False, "error": "gone", "dead": True})

    def test_a_slot_name_is_plain_ascii(self):
        # A letter beyond ASCII is lower case too, and names a folder no daemon made.
        out = io.StringIO()
        with redirect_stdout(out):
            code = send.main(["café", base64.b64encode(b'{"op":"status"}').decode()])
        self.assertEqual((code, json.loads(out.getvalue())), (2, {"ok": False, "error": "send <slot> <payload>"}))


class WhatIsOnlyThePersons(unittest.TestCase):
    """The slot's folder, its log and its socket are for the person alone, whatever the
    shell's umask lets others read."""

    def test_the_slots_folder_log_and_socket_are_closed_to_others(self):
        before = os.umask(0o022)
        try:
            with tb.Served("gp7") as d:
                modes = {name: stat.S_IMODE(os.stat(os.path.join(d.dir, name)).st_mode) for name in ("", "events.jsonl", "sock")}
        finally:
            os.umask(before)
        self.assertEqual(modes, {"": 0o700, "events.jsonl": 0o600, "sock": 0o600})


class WhoIsOnTheSocket(unittest.TestCase):
    """from_claude, where the system says something about the caller that no test's own
    process can make it say."""

    def test_a_caller_whose_number_is_gone_is_refused(self):
        # macOS forgets a caller that left; said here by the function that asks.
        d = tb.a_daemon("gp8")
        with mock.patch.object(bridge, "peer_pid", lambda conn: -1):
            self.assertIs(d.from_claude(None), True)
        with mock.patch.object(bridge, "peer_pid", lambda conn: 0):
            self.assertIs(d.from_claude(None), False)  # nothing is known: as before

    def test_a_number_that_is_another_process_by_now_is_refused(self):
        d = tb.a_daemon("gp9")
        # The caller's handle says that it ended (it reads as ready); its number, by now
        # some process outside the daemon's family, would pass.
        handle, feed = os.pipe()
        os.write(feed, b"x")
        with mock.patch.object(bridge, "peer_pid", lambda conn: 1), mock.patch.object(bridge, "peer_handle", lambda conn: handle):
            self.assertIs(d.from_claude(None), True)
        os.close(feed)
        self.assertRaises(OSError, os.fstat, handle)  # and the handle was given back
        # One that still lives is judged by its family: this one has none here.
        handle, feed = os.pipe()
        with mock.patch.object(bridge, "peer_pid", lambda conn: 1), mock.patch.object(bridge, "peer_handle", lambda conn: handle):
            self.assertIs(d.from_claude(None), False)
        os.close(feed)


class OneStartAtATime(unittest.TestCase):
    """Whoever ends or starts Claude Code holds the daemon's one lock while it does."""

    def test_the_first_start_holds_the_lock_from_before_the_socket_answers(self):
        served = tb.Served("gp10")
        seen = []
        spawn = served.d.spawn

        def first(resume):
            seen.append(held_by_another(served.d.starting))
            return spawn(resume)

        served.d.spawn = first
        with served:
            pass
        self.assertEqual(seen, [True])

    def test_a_start_over_ends_the_old_one_under_the_lock(self):
        d, _ = tb.running("gp11")
        seen = []
        kill = d.kill_claude

        def ending():
            seen.append(held_by_another(d.starting))
            kill()

        d.kill_claude = ending
        # (As a rewind calls it: with no lock taken around it.)
        self.assertTrue(d.start_over(None, reason="clear"))
        self.assertEqual((seen, len(tb.alive(d))), ([True], 1))


class Stopped(unittest.TestCase):
    def test_a_hand_over_waits_for_claude_code_to_be_gone_though_not_asked_to(self):
        # Whoever goes on elsewhere starts a process on the same file: the answer to a
        # stop that names where comes when Claude Code is gone, with or without `wait`.
        d, claude = tb.running("gp12")
        d.session_id = "sess-gp12"
        reply = d.handle({"op": "stop", "handoff": "terminal"})
        self.assertEqual(reply, {"ok": True, "gone": True, "session_id": "sess-gp12", "handed_off": "terminal"})
        self.assertIsNotNone(claude.poll())
        self.assertEqual(tb.kinds(d)[-2:], ["exit", "handed_off"])
        # The daemon's own loop is told at once, and need not wait out its second.
        self.assertTrue(d.ending.is_set())

    def test_a_claude_code_that_did_not_go_is_not_said_to_be_gone(self):
        d, claude = tb.running("gp13")
        d.kill_claude = lambda: None  # it would not end
        reply = d.handle({"op": "stop", "wait": True})
        self.assertEqual((reply["ok"], reply["gone"], claude.poll()), (True, False, None))
        claude.end(0)

    def test_a_plain_stop_tells_the_daemons_loop_at_once(self):
        d, _ = tb.running("gp14")
        self.assertFalse(d.ending.is_set())
        self.assertEqual(d.handle({"op": "stop"}), {"ok": True})
        self.assertEqual((d.stopping, d.ending.is_set()), (True, True))
        d.put_down()


class TheSameMessageAgain(unittest.TestCase):
    def test_the_last_two_hundred_messages_are_known_when_they_come_again(self):
        d, claude = tb.running("gp15")
        for n in range(1, 202):
            d.handle({"op": "user", "text": "m", "uuid": "m%d" % n})
        self.assertEqual(len(d.written), 200)
        # The 201st from the end is forgotten; every one after it is still known.
        self.assertEqual(d.handle({"op": "user", "text": "m", "uuid": "m2"}), {"ok": True, "again": True})
        self.assertEqual(d.handle({"op": "user", "text": "m", "uuid": "m201"}), {"ok": True, "again": True})
        self.assertEqual(len([m for m in claude.got if m.get("type") == "user"]), 201)


class Starting(unittest.TestCase):
    def test_a_daemon_that_is_being_stopped_starts_nothing_and_touches_nothing(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        tb.transcript("sess-gp27", cwd, [U1, A1])
        d = tb.a_daemon("gp27", cwd=cwd, resume="sess-gp27")
        d.state, d.pending = "idle", {"q1": "can_use_tool"}
        d.stopping = True
        with mock.patch.object(bridge, "stop_other_holders", side_effect=AssertionError("asked")):
            self.assertIs(d.spawn(d.session_id), False)
        # Not the first steps of a start either: the state stands, no history is read back.
        self.assertEqual((d.started, d.state, d.pending, d.spawns, tb.log_of(d)), ([], "idle", {"q1": "can_use_tool"}, 0, []))

    def test_ensure_starts_nothing_beside_a_daemon_that_is_just_starting(self):
        # It holds the slot and has not written its pid yet.
        here = tempfile.mkdtemp()
        d = bridge.slot_dir("gp16")
        os.makedirs(d, exist_ok=True)
        bridge.write_json(os.path.join(d, "meta.json"), {"session_id": "S"})
        lock = tb.held(d, fcntl.LOCK_EX)
        try:
            reply = tb.said(bridge.cmd_ensure, "gp16", {"cwd": here})
        finally:
            lock.close()
        self.assertEqual(reply, {"started": False, "starting": True, "meta": {"session_id": "S"}})
        self.assertIn("start", tb.said(bridge.cmd_ensure, "gp16", {"cwd": here}))  # nobody holds it: started

    def test_a_message_starts_nothing_in_a_folder_that_waits_for_its_yes(self):
        d = tb.a_daemon("gp17", trusted=False)
        d.spawn(None)
        reply = d.handle({"op": "user", "text": "hello", "uuid": "m1"})
        self.assertEqual((reply["ok"], "not trusted" in reply["error"]), (False, True))
        self.assertEqual((d.started, d.written, [e for e in tb.log_of(d) if e["k"] == "u"]), ([], [], []))
        # Sent again after the yes, the same message goes through.
        d.handle({"op": "trust", "cwd": d.cwd})
        self.assertEqual(d.handle({"op": "user", "text": "hello", "uuid": "m1"}), {"ok": True})

    def test_bypass_can_be_chosen_later_unless_the_pane_says_it_may_not(self):
        d, claude = tb.running("gp18")
        self.assertIn("--allow-dangerously-skip-permissions", claude.argv)
        d, claude = tb.running("gp19", skip_permissions_available=False)
        self.assertNotIn("--allow-dangerously-skip-permissions", claude.argv)


class WhatClaudeCodeSays(unittest.TestCase):
    def test_a_turn_that_ends_while_a_question_waits_leaves_the_question_waiting(self):
        d, _ = tb.running("gp20")
        d.on_message({"type": "control_request", "request_id": "q1", "request": {"subtype": "can_use_tool", "input": {}}})
        # A subagent's turn, or the turn of a question asked on the side.
        d.on_message({"type": "result", "subtype": "success"})
        self.assertEqual((d.state, list(d.pending)), ("requires_action", ["q1"]))
        d.handle({"op": "respond", "request_id": "q1", "response": {"behavior": "allow"}})
        d.on_message({"type": "result", "subtype": "success"})
        self.assertEqual(d.state, "idle")

    def test_the_end_of_a_claude_code_that_was_replaced_is_not_the_end_of_the_one_that_runs(self):
        d, first = tb.running("gp21")
        d.handle({"op": "restart", "resume": False, "reason": "clear"})
        second = d.started[-1]
        d.state = "idle"
        exits = len(tb.notes(d, "exit"))
        # Whoever read the one before comes to its end late (a child of it held its
        # output open): that is not the end of what runs now.
        late = tb.StandIn()
        late.end(1)
        d.read_stdout(late)
        self.assertEqual((d.state, d.exit, len(tb.notes(d, "exit")), second.poll()), ("idle", None, exits, None))
        # The end of the one that runs is.
        second.end(0)
        self.assertTrue(until(lambda: d.state == "exited"))
        self.assertEqual((d.exit, len(tb.notes(d, "exit"))), ({"code": 0}, exits + 1))


class TheConversationsFile(unittest.TestCase):
    """What is read back from Claude Code's own file of a conversation."""

    def write(self, entries):
        path = os.path.join(tempfile.mkdtemp(prefix="mc-test-hist-"), "s.jsonl")
        with open(path, "w") as f:
            for e in entries:
                f.write(json.dumps(e) + "\n")
        return path

    def test_the_history_goes_on_before_a_compaction(self):
        # The line a compaction leaves has no parent: it names what came before it apart.
        boundary = {"type": "system", "subtype": "compact_boundary", "uuid": "c", "parentUuid": None, "logicalParentUuid": "b"}
        path = self.write([tb.said_by("user", "a", None), tb.said_by("assistant", "b", "a"), boundary, tb.said_by("user", "d", "c")])
        entries, _ = bridge.read_history(path)
        self.assertEqual([e["uuid"] for e in entries], ["a", "b", "c", "d"])
        self.assertEqual(bridge.parent_of(path, "c"), "b")

    def test_a_subagents_lines_are_not_the_conversation_even_as_its_last(self):
        side = dict(tb.said_by("assistant", "s", "a"), isSidechain=True)
        path = self.write([tb.said_by("user", "a", None), tb.said_by("assistant", "b", "a"), side])
        entries, _ = bridge.read_history(path)
        self.assertEqual([e["uuid"] for e in entries], ["a", "b"])

    def test_an_id_that_names_another_folder_finds_no_file(self):
        # A file that such a name would reach, were it joined to the folder as it is.
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        root = bridge.projects_root()
        os.makedirs(os.path.join(root, bridge.project_slug(cwd)), exist_ok=True)
        with open(os.path.join(root, "gp-outside.jsonl"), "w") as f:
            f.write("{}\n")
        self.assertTrue(os.path.exists(os.path.join(root, bridge.project_slug(cwd), "../gp-outside.jsonl")))
        self.assertIsNone(bridge.find_transcript("../gp-outside", cwd))
        self.assertIsNone(bridge.find_transcript("../gp-outside"))
        self.assertIsNone(bridge.find_transcript("x" * 81, cwd))
        self.assertIsNone(bridge.find_transcript("", cwd))
        # A name as Claude Code gives them is found there.
        tb.transcript("0a1b2c3d-gp", cwd, [U1])
        self.assertTrue(bridge.find_transcript("0a1b2c3d-gp", cwd).endswith("0a1b2c3d-gp.jsonl"))


class GitAsTheDaemonRunsIt(unittest.TestCase):
    def test_the_folders_hooks_are_pointed_at_nothing(self):
        # No command asked for here runs a hook today (see the list above GIT): this is
        # the line that keeps it so when one is added.
        self.assertIn("core.hooksPath=/dev/null", bridge.GIT)
        at = bridge.GIT.index("core.hooksPath=/dev/null")
        self.assertEqual(bridge.GIT[at - 1], "-c")


class TheStatusLine(unittest.TestCase):
    def ran(self, d):
        return [n.get("text") for n in tb.notes(d, "statusline")]

    def test_it_is_not_run_before_the_settings_say_what_it_is(self):
        d, claude = tb.running("gp22")
        d.status_line = {"type": "command", "command": "echo too-early"}  # as a daemon before left it
        d.run_status_line({"model": {"id": "m"}})
        self.assertEqual((self.ran(d), d.status_waiting), ([], {"model": {"id": "m"}}))
        # The settings come: what was asked for meanwhile is run then, with their command.
        tb.answer_to(d, claude, "get_settings", {"effective": {"statusLine": {"type": "command", "command": "echo from-settings"}}, "applied": {}})
        self.assertTrue(until(lambda: self.ran(d)))
        self.assertEqual(self.ran(d), ["from-settings"])

    def test_only_a_command_is_run(self):
        d, _ = tb.running("gp23")
        d.settings_known = True
        d.status_line = {"type": "static", "command": "echo not-a-command"}
        d.run_status_line({})
        self.assertEqual(self.ran(d), [])
        d.status_line = {"command": "echo plain"}  # no type named: a command
        d.run_status_line({})
        self.assertEqual(self.ran(d), ["plain"])


class AddDir(unittest.TestCase):
    def test_a_folder_that_is_not_there_is_not_added(self):
        d, claude = tb.running("gp24")
        reply = d.handle({"op": "adddir", "path": "no-such-folder"})
        self.assertEqual((reply["ok"], "no such folder" in reply["error"]), (False, True))
        self.assertEqual((claude.asked("apply_flag_settings"), d.opts.get("add_dirs"), tb.notes(d, "dirs")), ([], None, []))


class WhatTheSessionsFileTells(unittest.TestCase):
    """watch_file: a Monitor's events, which start a turn the stream says nothing about."""

    TOLD = {"type": "user", "origin": {"kind": "task-notification"},
            "message": {"role": "user", "content": "<task-notification><event>built</event></task-notification>"}}

    def watching(self, d):
        """The daemon's reader of the session's file, its second-long naps cut short.
        Answers how many looks at the file it has finished."""
        nap = bridge.time.sleep
        naps = []

        def short(seconds):
            if seconds >= 1:
                naps.append(seconds)
            nap(min(seconds, 0.005))

        patch = mock.patch.object(bridge.time, "sleep", short)
        patch.start()
        watcher = threading.Thread(target=d.watch_file, daemon=True)
        watcher.start()

        def over():
            d.stopping = True
            watcher.join(5)
            patch.stop()

        self.addCleanup(over)
        return lambda: len(naps) - 1

    def from_file(self, d):
        return [e["d"]["uuid"] for e in tb.log_of(d) if e["d"].get("from_file")]

    def test_a_new_conversations_file_is_read_from_its_start_and_only_a_tasks_own_word_is_taken(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        d = tb.a_daemon("gp25", cwd=cwd)
        d.spawn(None)
        d.session_id = "sess-gp25"
        # The person's own message that quotes one, word for word: no event of a task.
        quoted = {"type": "user", "uuid": "p1", "message": {"role": "user", "content": "what does <event>x</event> in a task-notification mean?"}}
        tb.transcript("sess-gp25", cwd, [quoted, dict(self.TOLD, uuid="t1")])  # there before the daemon first looks
        self.watching(d)
        self.assertTrue(until(lambda: self.from_file(d), 3))
        self.assertEqual(self.from_file(d), ["t1"])

    def test_a_resumed_conversations_file_is_read_from_where_it_ends(self):
        # What it holds already is the past, shown as history: not told a second time.
        d, _ = conversation("gp26", U1, dict(self.TOLD, uuid="before", parentUuid="u1"))
        looks = self.watching(d)
        self.assertTrue(until(lambda: looks() >= 1))
        with open(bridge.find_transcript("sess-gp26", d.cwd), "a") as f:
            f.write(json.dumps(dict(self.TOLD, uuid="now")) + "\n")
        self.assertTrue(until(lambda: self.from_file(d), 3))
        self.assertEqual(self.from_file(d), ["now"])


class TheCleaner(unittest.TestCase):
    """tools/standin-clean.py, with the cleaner's own stand-in for herdr-core."""

    setUp = sc.Clean.setUp
    world = sc.Clean.world
    run_tool = sc.Clean.run_tool

    def without_the_stand_ins(self):
        want = sc.document()
        tabs = want["spaces"][0]["tabs"]
        tabs[0]["root"]["children"] = tabs[0]["root"]["children"][:1]
        tabs[1]["root"]["children"] = [tabs[1]["root"]["children"][0], tabs[1]["root"]["children"][3]]
        return want

    def test_on_another_machine_the_same_blocks_go_and_the_same_stay(self):
        self.world(prefix="far/")
        code, out, state = self.run_tool("--on", "far")
        self.assertEqual(code, 0, out)
        self.assertEqual(state["doc"], self.without_the_stand_ins())
        self.assertIn("left: block %s (terminal t2)" % sc.P[6], out)
        self.assertIn("block %s (terminal t6)" % sc.P[5], out)

    def test_a_block_with_room_whose_terminal_is_gone_is_not_a_stand_in(self):
        doc = sc.document()
        doc["spaces"][0]["tabs"][0]["root"]["children"].append({"type": "block", "id": sc.P[7], "content": {"terminal": "t-closed"}})
        self.world(doc=doc)
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        self.assertEqual([c["id"] for c in state["doc"]["spaces"][0]["tabs"][0]["root"]["children"]], [sc.P[0], sc.P[7]])
        self.assertNotIn(sc.P[7], out)

    def test_a_terminal_that_has_ended_counts_as_gone(self):
        # Listed still, with its label, and over: nothing to end; its block of no room goes.
        over = {"address": "t9", "state": "exited", "labels": {"my-claude.agent": sc.P[4]}}
        self.world(terminals=sc.terminals() + [over])
        code, out, state = self.run_tool()
        self.assertEqual(code, 0, out)
        self.assertEqual(sorted(state["killed"]), ["t5", "t6", "t7"])
        self.assertIn("block %s (terminal t9) in tab %s : a block of no room whose terminal is gone" % (sc.P[4], sc.TB[1]), out)

    def tool(self):
        spec = importlib.util.spec_from_file_location("standin_clean", sc.TOOL)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def in_this_process(self, tool, answers):
        """The tool's main, with herdr-core's answers given by `answers(method, params)`;
        (exit code, what it said, the calls it made: "doc.set herdr-app", "terminal.kill")."""
        calls = []

        def rpc(method, params, session):
            calls.append(" ".join([method] + ([params["name"]] if "name" in params else [])))
            return answers(method, params)

        out = io.StringIO()
        with mock.patch.object(tool, "rpc", rpc), redirect_stdout(out):
            code = tool.main([])
        return code, out.getvalue(), calls

    def core(self, tool, set_answer=None, read_back=None):
        """herdr-core over the machine's two documents, the layout and the mod's own (the
        switch, which the tool sets before it takes anything out): `set_answer` in place
        of a write of the layout, `read_back` in place of the layout once it was written."""
        held = {"doc": sc.document(), "written": 0, "own": None}

        def answers(method, params):
            layout = params.get("name") == tool.DOC
            if method == "doc.get" and not layout:
                return {"value": held["own"], "version": 1}
            if method == "doc.set" and not layout:
                held["own"] = params["value"]
                return {"version": 2}
            if method == "doc.get":
                return {"value": read_back if read_back is not None and held["written"] else held["doc"], "version": 7}
            if method == "terminal.list":
                return {"terminals": sc.terminals()}
            if method == "doc.set":
                if set_answer:
                    return set_answer()
                held["doc"], held["written"] = params["value"], held["written"] + 1
                return {"version": 8}
            if method == "terminal.kill":
                return {}
            raise AssertionError(method)

        return held, answers

    def test_a_write_that_fails_for_another_reason_than_a_layout_that_moved_is_not_tried_again(self):
        tool = self.tool()

        def refused():
            raise tool.Failed("the document is locked", "denied")

        held, answers = self.core(tool, set_answer=refused)
        code, out, calls = self.in_this_process(tool, answers)
        self.assertEqual((code, calls.count("doc.set " + tool.DOC), calls.count("terminal.kill"), held["written"]), (3, 1, 0, 0))
        self.assertIn("the document is locked", out)
        self.assertNotIn("read again", out)

    def test_a_layout_that_reads_back_as_something_unknown_is_said_and_no_terminal_is_ended(self):
        tool = self.tool()
        held, answers = self.core(tool, read_back={"spaces": "gone"})
        code, out, calls = self.in_this_process(tool, answers)
        self.assertEqual((code, calls.count("doc.set " + tool.DOC), calls.count("terminal.kill")), (3, 1, 0))
        self.assertIn("read back is not as expected", out)

    def test_a_document_that_differs_by_more_than_the_blocks_named_is_not_written(self):
        tool = self.tool()
        plan = tool.plan

        def careless(doc, terminals, machine):
            remove, leave, tabs, after = plan(doc, terminals, machine)
            after["spaces"][0]["name"] = "renamed on the way"  # of a known make all the same
            return remove, leave, tabs, after

        held, answers = self.core(tool)
        with mock.patch.object(tool, "plan", careless):
            code, out, calls = self.in_this_process(tool, answers)
        # (Not the switch either: nothing is taken out, so no pane is to be kept from putting it back.)
        self.assertEqual((code, [call for call in calls if call.startswith("doc.set")], held["written"]), (3, [], 0))
        self.assertIn("nothing is written", out)
        # The check itself: the blocks named gone and nothing else.
        before = sc.document()
        remove, _, _, after = plan(before, {t["address"]: t for t in sc.terminals()}, None)
        self.assertTrue(tool.only_those_gone(before, after, remove))
        self.assertFalse(tool.only_those_gone(before, after, remove[1:]))

    def test_its_tests_leave_no_folder_behind(self):
        case = sc.Clean("test_dry_run_says_and_writes_nothing")
        case.setUp()
        self.assertTrue(os.path.isdir(case.dir))
        case.doCleanups()
        self.assertFalse(os.path.exists(case.dir))


class TheSuiteItself(unittest.TestCase):
    def test_a_run_that_hangs_is_ended_and_says_where(self):
        # The limit is set where the daemon's tests are loaded; its own folder is left
        # behind by a run that is ended so (removed here).
        hangs = "import test_bridge, time; print(test_bridge._RUN, flush=True); time.sleep(60)"
        done = subprocess.run([sys.executable, "-c", hangs], cwd=tb.HERE, env=dict(os.environ, MC_TEST_LIMIT_S="1"),
                              capture_output=True, text=True, timeout=10)
        left = done.stdout.strip()
        if left.startswith("/") and os.path.basename(left).startswith("mc-t-"):
            shutil.rmtree(left, ignore_errors=True)
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("Timeout", done.stderr)
        self.assertIn('File "<string>", line 1 in <module>', done.stderr)  # where it stood


if __name__ == "__main__":
    unittest.main()
