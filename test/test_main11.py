"""Pass 11, the daemon: a message that waited on one Claude Code never goes to the
next; the layer's red line can be said again once the rule was taken; what is no
slot's name under `slots/` is nobody's; a Claude Code that ended before it was asked.

python3 -B -m unittest discover -s test -p 'test_main11.py'
"""
import json
import os
import sys
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_main10 as m10  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)


class AMessageIsForOneClaudeCode(unittest.TestCase):
    def test_a_message_for_one_claude_code_does_not_go_to_the_next(self):
        """11D1: a message from before a /clear went to the new Claude Code: its first
        input, ahead of `initialize` and of the rule, in another conversation."""
        d = tb.a_daemon("m11a", args=["--settings", json.dumps(m10.OWN)])
        d.spawn(None)
        first = d.started[-1]
        frame = d.user_frame
        between = []

        def a_start_in_between(cmd):
            # (Between the look at who runs and the write: the frame is made there.)
            if not between:
                between.append(True)
                d.spawn(None)
            return frame(cmd)
        d.user_frame = a_start_in_between
        with self.assertRaises(bridge.Shut) as raised:
            d.handle({"op": "user", "text": "for the first", "uuid": "m1"})
        self.assertEqual(str(raised.exception), bridge.STARTED_AGAIN)
        second = d.started[-1]
        self.assertIsNot(first, second)
        time.sleep(0.2)
        self.assertEqual(m10.users(first), [])
        self.assertEqual(m10.users(second), [])
        self.assertNotIn("m1", d.written, "it can be sent again under its name")
        self.assertEqual([e for e in tb.log_of(d) if e["k"] == "u" and e["d"].get("type") == "user"], [], "no row of it")
        self.assertTrue(d.handle({"op": "user", "text": "for the second", "uuid": "m2"})["ok"])
        self.assertTrue(tb.until(lambda: len(m10.users(second)) == 1))

    def test_a_message_sent_while_a_start_is_under_way_stands_behind_that_starts_requests(self):
        """11Q2: `up` is set before `initialize` is written: a message written in
        between was the new Claude Code's first input, and Claude Code then takes
        `initialize` as a second one (the trust told in it is not read)."""
        d = tb.a_daemon("m11f", args=["--settings", json.dumps(m10.OWN)])
        d.spawn(None)
        control = d.control
        held = threading.Event()
        sent = []

        def slow_initialize(request, **more):
            if request.get("subtype") == "initialize" and not held.is_set():
                held.set()
                time.sleep(0.4)  # the moment between `up` and the start's own requests
            return control(request, **more)
        d.control = slow_initialize
        starting = threading.Thread(target=lambda: d.spawn(None), daemon=True)
        starting.start()
        self.assertTrue(held.wait(5))
        sending = threading.Thread(target=lambda: sent.append(d.handle({"op": "user", "text": "hello", "uuid": "m1"})), daemon=True)
        sending.start()
        starting.join(5)
        sending.join(5)
        second = d.started[-1]
        self.assertEqual(len(sent), 1)
        self.assertTrue(sent[0]["ok"], sent[0])
        self.assertTrue(tb.until(lambda: len(m10.users(second)) == 1))
        kinds = [m["request"]["subtype"] if m.get("type") == "control_request" else m.get("type") for m in second.got]
        self.assertEqual(kinds[:2], ["initialize", "apply_flag_settings"])
        self.assertLess(kinds.index("apply_flag_settings"), kinds.index("user"))

    def test_a_start_that_begins_behind_the_look_for_claude_code_is_waited_out(self):
        """…and one that begins in the moment after the message found Claude Code
        running: who the message is for is asked under the start's own lock."""
        d = tb.a_daemon("m11h", args=["--settings", json.dumps(m10.OWN)])
        d.spawn(None)
        control, woken = d.control, d.woken
        held = threading.Event()

        def slow_initialize(request, **more):
            if request.get("subtype") == "initialize" and not held.is_set():
                held.set()
                time.sleep(0.4)
            return control(request, **more)

        def then_a_start():
            refused = woken()
            d.control = slow_initialize
            threading.Thread(target=lambda: d.spawn(None), daemon=True).start()
            self.assertTrue(held.wait(5))
            return refused
        d.woken = then_a_start
        self.assertTrue(d.handle({"op": "user", "text": "hello", "uuid": "m1"})["ok"])
        second = d.started[-1]
        self.assertTrue(tb.until(lambda: len(m10.users(second)) == 1))
        kinds = [m["request"]["subtype"] if m.get("type") == "control_request" else m.get("type") for m in second.got]
        self.assertEqual(kinds[:2], ["initialize", "apply_flag_settings"])

    def test_a_write_for_one_claude_code_goes_to_no_other(self):
        d = tb.a_daemon("m11b")
        d.spawn(None)
        first = d.claude_now()
        self.assertIs(first, d.proc)
        d.spawn(None)
        self.assertIsNot(d.proc, first)
        with self.assertRaises(bridge.Shut) as raised:
            d.write({"type": "user"}, to=first)
        self.assertEqual(str(raised.exception), bridge.STARTED_AGAIN)
        self.assertEqual(m10.users(d.started[-1]), [])
        d.write({"type": "user"}, to=d.proc)
        self.assertTrue(tb.until(lambda: len(m10.users(d.started[-1])) == 1))

    def test_a_write_that_waited_out_a_start_goes_to_no_other_either(self):
        """11T1: with a start under way the Claude Code before is still the daemon's own
        (the start has not come to launching the next): a write for it waits the start
        out, and who it is for is asked again behind the wait. Asked only before it,
        the frame went to the new Claude Code (11D1 again)."""
        d = tb.a_daemon("m11i")
        d.spawn(None)
        first = d.claude_now()
        launch = d.launch
        inside, go = threading.Event(), threading.Event()

        def slow(argv, env):
            inside.set()
            go.wait(10)
            return launch(argv, env)
        d.launch = slow
        starting = threading.Thread(target=lambda: d.spawn(None), daemon=True)
        starting.start()
        self.assertTrue(inside.wait(5))
        self.assertIs(d.proc, first, "the start has not come to its own Claude Code yet")
        self.assertEqual((d.state, d.up.is_set()), ("starting", False))
        said = []

        def writes():
            try:
                d.write({"type": "user", "message": {"role": "user", "content": "from before"}}, to=first)
                said.append("written")
            except bridge.Shut as e:
                said.append(str(e))
        writing = threading.Thread(target=writes, daemon=True)
        writing.start()
        time.sleep(0.3)
        self.assertEqual(said, [], "it waits for the start")
        go.set()
        writing.join(10)
        starting.join(10)
        self.assertEqual(said, [bridge.STARTED_AGAIN])
        second = d.started[-1]
        self.assertIsNot(first, second)
        self.assertIs(d.proc, second)
        time.sleep(0.2)
        self.assertEqual(m10.users(second), [], "nothing on the new Claude Code")
        self.assertEqual(m10.users(first), [])

    def test_a_shell_line_that_outlived_its_claude_code_tells_the_next_one_nothing(self):
        """11Q2: a "!" command that ran across a /clear told its command and output to
        the new conversation."""
        d = tb.a_daemon("m11g")
        d.spawn(None)
        first = d.started[-1]
        ran_in = d.ran_in
        between = []

        def a_clear_meanwhile():
            if not between:
                between.append(True)  # (a start asks this too)
                d.spawn(None)
            return ran_in()
        d.ran_in = a_clear_meanwhile
        d.shell({"timeout": 10}, "echo across", "s1", "s1-out")
        second = d.started[-1]
        self.assertIsNot(first, second)
        time.sleep(0.2)
        self.assertEqual(m10.users(second), [])
        self.assertEqual(m10.users(first), [])
        self.assertEqual([note["stdout"].strip() for note in tb.notes(d, "bash_done")], ["across"], "it ran, and its row says so")
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         ["`!echo across` ran, but Claude was not told: %s" % bridge.STARTED_AGAIN])
        # One that begins and ends under one Claude Code is told to it.
        d.shell({"timeout": 10}, "echo here", "s2", "s2-out")
        self.assertTrue(tb.until(lambda: len(m10.users(second)) == 2))


def rules(*held, **more):
    """Claude Code's answer to `list_permission_rules`: these deny rules, each as it is held."""
    # (Its shape as seen live, 2.1.328: under `state`.)
    return {"subtype": "success", "response": {"state": dict({"rules": list(held), "workspaceDirectories": [], "originalCwd": "/w", "managedOnly": False}, **more)}}


def deny(rule, **more):
    return dict({"behavior": "deny", "source": "flagSettings", "rule": rule, "editability": "readonly"}, **more)


class TheRuleIsAskedAfter(unittest.TestCase):
    """11S2, 11Q3: the layer's "success" says that it was read, not that it counts."""

    def started(self, slot, **opts):
        d = tb.a_daemon(slot, **opts)
        d.spawn(None)
        return d, d.started[-1]

    def test_every_start_asks_for_the_rules_behind_the_layer_or_behind_initialize(self):
        for slot, opts, before in (("m11r1", {"args": ["--settings", json.dumps(m10.OWN)]}, "apply_flag_settings"), ("m11r2", {}, "initialize")):
            d, claude = self.started(slot, **opts)
            kinds = [m["request"]["subtype"] for m in claude.got if m.get("type") == "control_request"]
            self.assertEqual(kinds[kinds.index("list_permission_rules") - 1], before, slot)

    def test_held_as_written_nothing_is_said(self):
        d, claude = self.started("m11r3")
        m10.answers(claude, "list_permission_rules", response=rules(*[deny(rule) for rule in m10.DENIAL["permissions"]["deny"]])).join(5)
        time.sleep(0.2)
        self.assertEqual(tb.notes(d, "error"), [])

    def test_managed_settings_that_allow_only_their_own_rules_are_said(self):
        d, claude = self.started("m11r4")
        m10.answers(claude, "list_permission_rules",
                    response=rules(*[deny(rule, notInEffect=True) for rule in m10.DENIAL["permissions"]["deny"]], managedOnly=True))
        self.assertTrue(tb.until(lambda: tb.notes(d, "error")))
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         ["Claude Code does not hold my-claude's rule that it may not write in my-claude's own folder (%s): this machine's managed settings allow only their own permission rules." % bridge.STATE])

    def test_a_rule_that_is_not_among_them_is_said_and_an_allow_of_the_same_words_is_none(self):
        d, claude = self.started("m11r5")
        m10.answers(claude, "list_permission_rules",
                    response=rules(*[dict(deny(rule), behavior="allow") for rule in m10.DENIAL["permissions"]["deny"]]))
        self.assertTrue(tb.until(lambda: tb.notes(d, "error")))
        self.assertEqual([note["text"] for note in tb.notes(d, "error")],
                         ["Claude Code does not hold my-claude's rule that it may not write in my-claude's own folder (%s): it is not among the rules Claude Code lists. /restart tries again." % bridge.STATE])

    def test_a_claude_code_that_does_not_know_the_question_says_nothing_either_way(self):
        d, claude = self.started("m11r6")
        for answer in ({"subtype": "error", "error": "Unsupported control request subtype."}, {"subtype": "success", "response": {}},
                       {"subtype": "success", "response": {"rules": []}}, {"subtype": "success", "response": {"state": {}}}):
            d.rules_read(d.proc, answer)
        self.assertEqual(tb.notes(d, "error"), [])

    def test_the_answer_of_a_claude_code_that_was_replaced_says_nothing(self):
        d, claude = self.started("m11r7")
        first = d.proc
        d.spawn(None)
        d.rules_read(first, rules())
        self.assertEqual(tb.notes(d, "error"), [])
        d.rules_read(d.proc, rules())
        self.assertEqual(len(tb.notes(d, "error")), 1)

    def read_while_the_next_starts(self, slot, subtype, answer, **opts):
        """The first Claude Code's answer to one of its start's requests, taken by the
        thread that reads it just before the next start and handed on just after: the
        daemon with the second Claude Code running."""
        d, first = self.started(slot, **opts)
        taken, started = threading.Event(), threading.Event()

        class Held(dict):
            # (`on_control_response` takes the request out of the table, then hands
            # the answer to the start's own reader of it: held between the two.)
            def pop(self, *a):
                sent = dict.pop(self, *a)
                if sent is not None:
                    taken.set()
                    started.wait(5)
                return sent
        d.sent = Held(d.sent)
        answering = m10.answers(first, subtype, response=answer)
        self.assertTrue(taken.wait(5))
        d.spawn(None)
        self.assertIsNot(d.proc, first)
        started.set()
        answering.join(5)
        reader = [t for t in threading.enumerate() if getattr(t, "_args", None) == (first,) and getattr(t, "_target", None) == d.read_stdout]
        self.assertEqual(len(reader), 1)
        first.end(0)
        reader[0].join(5)
        return d

    def test_a_start_hands_the_layers_answer_on_with_its_own_claude_code(self):
        """p34: handed on with whichever Claude Code runs when the answer comes, the
        first's refusal was the second's: a red line for a Claude Code that took the rule."""
        d = self.read_while_the_next_starts("m11p1", "apply_flag_settings", {"subtype": "error", "error": "no"},
                                            args=["--settings", json.dumps(m10.OWN)])
        self.assertEqual(tb.notes(d, "error"), [])
        self.assertFalse(d.said_unruled)

    def test_a_start_hands_the_rules_answer_on_with_its_own_claude_code(self):
        """p35: …and the first's list without the rule was the second's."""
        d = self.read_while_the_next_starts("m11p2", "list_permission_rules", rules())
        self.assertEqual(tb.notes(d, "error"), [])
        self.assertFalse(d.said_unruled)

    def test_a_refusal_after_the_rule_was_held_in_between_is_said(self):
        """11D2: said once for a daemon, a refusal was silent for good, also behind a
        Claude Code that had held the rule: the last word standing was a yes."""
        refusal = {"subtype": "error", "error": "no"}
        d, claude = self.started("m11d", args=["--settings", json.dumps(m10.OWN)])
        m10.answers(claude, "apply_flag_settings", response=refusal)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 1))
        d.handle({"op": "restart", "resume": True, "reason": "wake"})
        m10.answers(d.started[-1], "list_permission_rules", response=rules(*[deny(rule) for rule in m10.DENIAL["permissions"]["deny"]]))
        self.assertTrue(tb.until(lambda: not d.said_unruled))
        d.handle({"op": "restart", "resume": True, "reason": "wake"})
        m10.answers(d.started[-1], "apply_flag_settings", response=refusal)
        self.assertTrue(tb.until(lambda: len(tb.notes(d, "error")) == 2), "said again: it was in force in between")

    def test_a_folders_name_is_written_into_the_rule_as_no_pattern(self):
        self.assertEqual(bridge.denied("/h/.local/state/my-claude"), "Edit(//h/.local/state/my-claude/**)")
        # (Each backslash of the pattern twice, and one more before a parenthesis: the
        # rule's own escape over the pattern's, as Claude Code writes one. 12S2, 12Q1.
        # None before a question mark: Claude Code's matcher reads that as no escape. 13Q1.)
        self.assertEqual(bridge.denied("/h/br[1]ck/a*b (c)?/s"), r"Edit(//h/br\\[1\\]ck/a\\*b \\\(c\\\)?/s/**)")
        with mock.patch.object(bridge, "STATE", "/h/st[a]te"):
            kept = bridge.kept_from_claude()
        self.assertEqual(kept["permissions"]["deny"], [r"Edit(//h/st\\[a\\]te/**)"])
        self.assertEqual(kept["sandbox"]["filesystem"]["denyWrite"], ["/h/st[a]te"], "a path there, no pattern")


class TheTerminalsClaudeCode(unittest.TestCase):
    """11S1: /terminal handed the conversation on without the denial."""

    def test_the_slots_word_for_a_terminal_carries_the_denial_as_a_start_does(self):
        beside = bridge.for_terminal({"cwd": "/w", "args": ["--verbose"], "mode": "acceptEdits"})
        self.assertEqual(beside, {"args": ["--settings", json.dumps(bridge.kept_from_claude()), "--verbose"], "unruled": False})
        self.assertEqual(json.loads(beside["args"][1]), m10.DENIAL)
        self.assertEqual(bridge.for_terminal({}), {"args": ["--settings", json.dumps(bridge.kept_from_claude())], "unruled": False})

    def test_beside_settings_of_his_own_it_cannot_and_that_is_said(self):
        self.assertEqual(bridge.for_terminal({"args": ["--settings", "/w/mine.json"]}), {"args": ["--settings", "/w/mine.json"], "unruled": True})

    def test_status_says_it_where_it_is_asked_for_a_terminal_and_the_start_stays_the_conversations_own(self):
        import subprocess
        slot = "m11t"
        os.makedirs(bridge.slot_dir(slot), exist_ok=True)
        with open(os.path.join(bridge.slot_dir(slot), "meta.json"), "w") as f:
            json.dump({"session_id": None, "opts": {"cwd": "/w", "args": ["--verbose"]}}, f)
        env = dict(os.environ, XDG_STATE_HOME=os.path.dirname(bridge.STATE))

        def status(*more):
            out = subprocess.run([sys.executable, "-B", bridge.__file__, "status", slot, "--start", *more], env=env, capture_output=True, text=True, timeout=30)
            return json.loads(out.stdout)
        plain, asked = status(), status("--cut")
        self.assertNotIn("terminal", plain)
        self.assertEqual(asked["start"], plain["start"])
        self.assertEqual(asked["terminal"]["args"][0], "--settings")
        self.assertEqual(asked["terminal"]["args"][2:], ["--verbose"])
        self.assertIs(asked["terminal"]["unruled"], False)


class NoSlotsName(unittest.TestCase):
    def test_a_slots_name_is_small_letters_digits_dash_and_underscore_up_to_28(self):
        """11T8: with a dot allowed, `..` was a slot: the state folder itself."""
        for name in ("a", "pane-1_b", "0", "x" * 28):
            self.assertIs(bridge.slot_named(name), True, name)
            self.assertEqual(bridge.slot_dir(name), os.path.join(bridge.STATE, "slots", name))
        for name in ("..", ".", ".DS_Store", ".hidden", "a.b", "A", "A Folder", "a/b", "", "x" * 29, "a\n"):
            self.assertIs(bridge.slot_named(name), False, name)
            with self.assertRaises(SystemExit, msg=name):
                bridge.slot_dir(name)

    def test_list_names_slots_alone(self):
        """11T8: `.DS_Store` under `slots/` ended `list` (11D3's other reader)."""
        import subprocess
        root = os.path.join(bridge.STATE, "slots")
        slot = os.path.join(root, "zz-m11-listed")
        os.makedirs(slot, exist_ok=True)
        with open(os.path.join(slot, "meta.json"), "w") as f:
            json.dump({"cwd": "/w", "state": "idle", "session_id": "s-1", "title": "listed"}, f)
        strays = [os.path.join(root, name) for name in (".DS_Store", ".hidden", "A Folder")]
        for stray in strays[:2]:
            open(stray, "w").close()
        os.makedirs(strays[2], exist_ok=True)
        env = dict(os.environ, XDG_STATE_HOME=os.path.dirname(bridge.STATE))
        try:
            out = subprocess.run([sys.executable, "-B", bridge.__file__, "list"], env=env, capture_output=True, text=True, timeout=30)
        finally:
            for stray in strays[:2]:
                os.unlink(stray)
            os.rmdir(strays[2])
            os.unlink(os.path.join(slot, "meta.json"))
            os.rmdir(slot)
        self.assertEqual((out.returncode, out.stderr), (0, ""))
        listed = json.loads(out.stdout)["slots"]
        self.assertEqual([one for one in listed if one["slot"] == "zz-m11-listed"],
                         [{"slot": "zz-m11-listed", "alive": False, "cwd": "/w", "state": "idle", "session_id": "s-1", "title": "listed"}])
        self.assertEqual([one["slot"] for one in listed if not bridge.re.fullmatch(r"[a-z0-9_-]{1,28}", one["slot"])], [])

    def test_a_file_that_is_no_slot_does_not_end_the_tidying(self):
        """11D3: `.DS_Store` under `slots/` (Finder opened the folder) was asked after
        as a slot: SystemExit, which ended the tidy thread at every daemon's start."""
        root = os.path.join(bridge.STATE, "slots")
        os.makedirs(root, exist_ok=True)
        strays = [os.path.join(root, name) for name in (".DS_Store", "A Folder")]
        open(strays[0], "w").close()
        os.makedirs(strays[1], exist_ok=True)
        old = os.path.join(root, "zz-m11-old")
        os.makedirs(old, exist_ok=True)
        for name in ("meta.json", "log.jsonl"):
            with open(os.path.join(old, name), "w") as f:
                f.write("{}")
            long_ago = time.time() - bridge.OLD_SLOT_S - 60
            os.utime(os.path.join(old, name), (long_ago, long_ago))
        try:
            bridge.tidy_state("m11-keep")
            self.assertEqual(sorted(set(os.listdir(old)) - {"lock"}), ["meta.json"], "the old slot behind the strays is tidied")
            self.assertTrue(all(os.path.exists(stray) for stray in strays), "what is no slot is left alone")
        finally:
            os.unlink(strays[0])
            os.rmdir(strays[1])

    def test_a_slot_that_is_a_link_is_not_followed(self):
        """11S3: `slots/x` → an old folder anywhere: the next daemon's start emptied it."""
        import tempfile
        root = os.path.join(bridge.STATE, "slots")
        os.makedirs(root, exist_ok=True)
        elsewhere = tempfile.mkdtemp(prefix="mc-test-elsewhere-")
        long_ago = time.time() - bridge.OLD_SLOT_S - 60
        for name in ("notes.txt", "meta.json"):
            with open(os.path.join(elsewhere, name), "w") as f:
                f.write("his")
            os.utime(os.path.join(elsewhere, name), (long_ago, long_ago))
        link = os.path.join(root, "zz-m11-link")
        os.symlink(elsewhere, link)
        try:
            bridge.tidy_state("m11-keep")
            self.assertEqual(sorted(os.listdir(elsewhere)), ["meta.json", "notes.txt"])
        finally:
            os.unlink(link)


class EndedBeforeItWasAsked(unittest.TestCase):
    def test_a_claude_code_that_ended_before_initialize_does_not_raise_out_of_the_start(self):
        """11D4: from the daemon's own thread that was a traceback, no word in the log,
        its pid and socket left."""
        d = tb.a_daemon("m11e", args=["--settings", json.dumps(m10.OWN)])
        launch = d.launch

        def ends_at_once(argv, env):
            claude = launch(argv, env)
            claude.end(1)
            deadline = time.time() + 5
            while claude.poll() is None and time.time() < deadline:
                time.sleep(0.01)
            return claude
        d.launch = ends_at_once
        self.assertTrue(d.spawn(None))
        self.assertTrue(tb.until(lambda: tb.notes(d, "exit")))


if __name__ == "__main__":
    unittest.main()
