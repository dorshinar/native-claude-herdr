"""What an agent did, read back from the file Claude Code keeps of it beside the session's:
a conversation picked up again shows its agents' steps, as it did while they ran.
Run: python3 -m unittest discover -s test -p 'test_*.py'
"""
import json
import os
import tempfile
import unittest

import test_bridge as tb

bridge = tb.bridge


def call(uuid, parent, tool_id, name="Agent", **given):
    return {"type": "assistant", "uuid": uuid, "parentUuid": parent, "sessionId": "s",
            "message": {"id": "msg-" + uuid, "role": "assistant",
                        "content": [{"type": "tool_use", "id": tool_id, "name": name, "input": given}]}}


def answer(uuid, parent, tool_id, text="ok", **result):
    e = {"type": "user", "uuid": uuid, "parentUuid": parent, "sessionId": "s",
         "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tool_id, "content": text}]}}
    if result:
        e["toolUseResult"] = result
    return e


def thought(uuid, parent, text, ms=700):
    return {"type": "assistant", "uuid": uuid, "parentUuid": parent, "isSidechain": True, "thinkingDurationMs": ms,
            "message": {"id": "msg-" + uuid, "role": "assistant",
                        "content": [{"type": "thinking", "thinking": text, "signature": "sig"}]}}


def agent_file(session_path, agent_id, entries):
    """An agent's own file, where Claude Code writes it: beside the session's, by its id."""
    folder = os.path.join(os.path.splitext(session_path)[0], "subagents")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, "agent-%s.jsonl" % agent_id)
    with open(path, "w") as f:
        for e in entries:
            f.write(json.dumps(e) + "\n")
    return path


# What an agent's file holds: the prompt it began with, bookkeeping, and its messages.
def steps_of(agent, prompt="Look around"):
    return [
        {"type": "user", "uuid": agent + "-p", "parentUuid": None, "isSidechain": True, "agentId": agent,
         "message": {"role": "user", "content": prompt}},
        {"type": "attachment", "uuid": agent + "-x", "parentUuid": agent + "-p", "isSidechain": True,
         "attachment": {"type": "note", "said": '"type":"user"'}},
        {"type": "api-request", "id": "r1", "params": {"messages": [{"type": "user"}]}},
        thought(agent + "-t", agent + "-x", "I should list the files first."),
        dict(call(agent + "-c", agent + "-t", "toolu_" + agent + "_ls", "Bash", command="ls"), isSidechain=True),
        dict(answer(agent + "-r", agent + "-c", "toolu_" + agent + "_ls", "a.txt\nb.txt"), isSidechain=True),
        {"type": "assistant", "uuid": agent + "-a", "parentUuid": agent + "-r", "isSidechain": True,
         "message": {"id": "msg-" + agent + "-a", "role": "assistant",
                     "content": [{"type": "text", "text": "Two files."}]}},
    ]


def picked_up(slot, entries, files):
    """A daemon that picks the conversation up: `files` are its agents' own, by id. What
    it logged as history."""
    cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
    path = tb.transcript("sess-" + slot, cwd, entries)
    for agent, lines in files.items():
        agent_file(path, agent, lines)
    d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
    d.spawn(d.session_id)
    return d, path, [e["d"] for e in tb.log_of(d) if e["k"] == "h"]


CONVERSATION = [
    tb.said_by("user", "u1", None, "Use an agent"),
    call("a1", "u1", "toolu_agent", description="Look around", prompt="Look around"),
    answer("u2", "a1", "toolu_agent", "Two files.", agentId="aa11bb", status="completed"),
    tb.said_by("assistant", "a2", "u2", "Done."),
]


class AgentsReadBack(unittest.TestCase):
    def test_a_past_agents_steps_are_history_under_the_call_that_started_it(self):
        _d, _path, logged = picked_up("f1-steps", CONVERSATION, {"aa11bb": steps_of("aa11bb")})
        own = [e for e in logged if not e.get("parent_tool_use_id")]
        steps = [e for e in logged if e.get("parent_tool_use_id")]
        self.assertEqual([e["uuid"] for e in own], ["u1", "a1", "u2", "a2"])
        # After the conversation: the call each step belongs to is there first.
        self.assertEqual(logged[:4], own)
        self.assertEqual([e["uuid"] for e in steps], ["aa11bb-t", "aa11bb-c", "aa11bb-r", "aa11bb-a"])
        self.assertEqual({e["parent_tool_use_id"] for e in steps}, {"toolu_agent"})
        # The thought with how long it took, and nothing that is for the API's eye.
        first = steps[0]
        self.assertEqual(first["thinkingDurationMs"], 700)
        self.assertEqual(first["message"]["content"][0]["thinking"], "I should list the files first.")
        self.assertEqual(first["message"]["content"][0]["signature"], "")
        self.assertNotIn("isSidechain", first)
        # The answer of the agent's own call, as it stood.
        self.assertEqual(steps[2]["message"]["content"][0]["content"], "a.txt\nb.txt")

    def test_a_log_that_starts_over_gets_the_agents_steps_with_the_rest(self):
        # (The daemon writes a long log anew from the session's file: its lines go where
        # the conversation's go, none to the log as it stands.)
        d, _path, logged = picked_up("f1-over", CONVERSATION, {"aa11bb": steps_of("aa11bb")})
        seq, lines = d.log.seq, []
        d.replay_history(d.session_id, None, lambda kind, data, limit=None, t=None: lines.append((kind, data)))
        self.assertEqual([(data["uuid"], data.get("parent_tool_use_id")) for kind, data in lines if kind == "h"],
                         [(e["uuid"], e.get("parent_tool_use_id")) for e in logged])
        self.assertEqual(len([e for e in logged if e.get("parent_tool_use_id")]), 4)
        self.assertEqual(d.log.seq, seq)

    def test_a_conversation_without_agents_and_an_agent_without_a_file_log_nothing_more(self):
        plain = [tb.said_by("user", "u1", None), tb.said_by("assistant", "a1", "u1")]
        _d, _path, logged = picked_up("f1-plain", plain, {})
        self.assertEqual([e["uuid"] for e in logged], ["u1", "a1"])
        _d, _path, logged = picked_up("f1-nofile", CONVERSATION, {})
        self.assertEqual([e["uuid"] for e in logged], ["u1", "a1", "u2", "a2"])

    def test_an_id_that_is_not_an_id_reads_nothing(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        entries = [CONVERSATION[0], CONVERSATION[1],
                   answer("u2", "a1", "toolu_agent", agentId="x/../../../leak"), CONVERSATION[3]]
        path = tb.transcript("sess-f1-bad", cwd, entries)
        folder = os.path.splitext(path)[0]
        # The files such names would find, were they joined to the folder as they are:
        # one beside the session's file (another conversation's, say), two in the folder.
        os.makedirs(os.path.join(folder, "subagents", "agent-x"))
        with open(os.path.join(os.path.dirname(path), "leak.jsonl"), "w") as f:
            f.write(json.dumps(thought("leak-t", None, "not yours")) + "\n")
        agent_file(path, "a b", steps_of("ab"))
        agent_file(path, "x" * 81, steps_of("long"))
        for bad in ("x/../../../leak", "a b", "x" * 81, "..", "", None, 7):
            self.assertEqual(bridge.agent_history(folder, bad, "toolu_1"), [], repr(bad))
        # Named so in the conversation's file: the daemon reads nothing either.
        d = tb.a_daemon("f1-bad", cwd=cwd, resume="sess-f1-bad")
        d.spawn(d.session_id)
        self.assertEqual([e["d"]["uuid"] for e in tb.log_of(d) if e["k"] == "h"], ["u1", "a1", "u2", "a2"])

    def test_a_link_out_of_the_sessions_folder_is_not_followed(self):
        elsewhere = tempfile.mkdtemp(prefix="mc-test-else-")
        secret = os.path.join(elsewhere, "other.jsonl")
        with open(secret, "w") as f:
            for e in steps_of("zz"):
                f.write(json.dumps(e) + "\n")
        # The file is a link to one somewhere else.
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-f1-link", cwd, CONVERSATION)
        folder = os.path.splitext(path)[0]
        os.makedirs(os.path.join(folder, "subagents"))
        os.symlink(secret, os.path.join(folder, "subagents", "agent-aa11bb.jsonl"))
        self.assertEqual(bridge.agent_history(folder, "aa11bb", "toolu_agent"), [])
        # The folder of the agents' files is a link to one somewhere else.
        other = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-f1-link2", other, CONVERSATION)
        folder = os.path.splitext(path)[0]
        os.makedirs(folder)
        with open(os.path.join(elsewhere, "agent-aa11bb.jsonl"), "w") as f:
            for e in steps_of("aa11bb"):
                f.write(json.dumps(e) + "\n")
        os.symlink(elsewhere, os.path.join(folder, "subagents"))
        self.assertEqual(bridge.agent_history(folder, "aa11bb", "toolu_agent"), [])
        # (The same files where they belong are read.)
        os.remove(os.path.join(folder, "subagents"))
        agent_file(path, "aa11bb", steps_of("aa11bb"))
        self.assertEqual(len(bridge.agent_history(folder, "aa11bb", "toolu_agent")), 4)

    def test_an_agents_own_agents_follow_it_under_their_own_calls(self):
        outer = steps_of("aa11bb")
        outer[4:4] = [
            dict(call("aa11bb-ic", "aa11bb-t", "toolu_inner", description="Dig", prompt="Dig"), isSidechain=True),
            dict(answer("aa11bb-ir", "aa11bb-ic", "toolu_inner", "Dug.", agentId="cc22dd"), isSidechain=True),
        ]
        _d, _path, logged = picked_up("f1-nested", CONVERSATION, {"aa11bb": outer, "cc22dd": steps_of("cc22dd")})
        steps = [(e["uuid"], e["parent_tool_use_id"]) for e in logged if e.get("parent_tool_use_id")]
        self.assertEqual(steps[:2], [("aa11bb-t", "toolu_agent"), ("aa11bb-ic", "toolu_agent")])
        self.assertEqual(steps[-4:], [("cc22dd-t", "toolu_inner"), ("cc22dd-c", "toolu_inner"),
                                      ("cc22dd-r", "toolu_inner"), ("cc22dd-a", "toolu_inner")])
        # The inner agent's steps come after every step of the outer one.
        self.assertEqual([p for _u, p in steps], ["toolu_agent"] * 6 + ["toolu_inner"] * 4)

    def test_agents_that_start_each_other_without_end_are_read_so_deep_and_no_deeper(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-f1-loop", cwd, CONVERSATION)
        # The agent's file says it started itself.
        loop = steps_of("aa11bb") + [
            dict(call("aa11bb-ic", "aa11bb-a", "toolu_again", description="Again", prompt="Again"), isSidechain=True),
            dict(answer("aa11bb-ir", "aa11bb-ic", "toolu_again", "Again.", agentId="aa11bb"), isSidechain=True),
        ]
        agent_file(path, "aa11bb", loop)
        got = bridge.agent_history(os.path.splitext(path)[0], "aa11bb", "toolu_agent")
        self.assertEqual(len(got), 6 * bridge.AGENT_DEPTH)

    def test_a_long_agent_keeps_its_last_messages(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-f1-long", cwd, CONVERSATION)
        many = [thought("t%d" % i, "t%d" % (i - 1) if i else None, "thought %d" % i) for i in range(bridge.AGENT_STEPS + 25)]
        agent_file(path, "aa11bb", many)
        got = bridge.agent_history(os.path.splitext(path)[0], "aa11bb", "toolu_agent")
        self.assertEqual(len(got), bridge.AGENT_STEPS)
        self.assertEqual(got[0]["uuid"], "t25")
        self.assertEqual(got[-1]["uuid"], "t%d" % (bridge.AGENT_STEPS + 24))

    def test_what_is_not_a_message_of_the_agent_is_left_out(self):
        cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
        path = tb.transcript("sess-f1-junk", cwd, CONVERSATION)
        file = agent_file(path, "aa11bb", steps_of("aa11bb"))
        with open(file, "ab") as f:
            f.write(b"not json\n")
            f.write(b'[{"type":"user"}]\n')
            f.write(b'{"type":"progress","uuid":"p","said":"\\"type\\":\\"assistant\\""}\n')
        got = bridge.agent_history(os.path.splitext(path)[0], "aa11bb", "toolu_agent")
        self.assertEqual([e["uuid"] for e in got], ["aa11bb-t", "aa11bb-c", "aa11bb-r", "aa11bb-a"])


if __name__ == "__main__":
    unittest.main()
