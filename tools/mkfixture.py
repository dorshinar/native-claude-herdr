#!/usr/bin/env python3
"""Makes a fixture log out of a markdown file: one prompt, one answer with the file's text.

  tools/mkfixture.py answer.md fixtures/name.jsonl ["the prompt"]
"""
import json
import sys
import time

text = open(sys.argv[1], encoding="utf-8").read()
prompt = sys.argv[3] if len(sys.argv) > 3 else "Show me."
now = int(time.time() * 1000)
sid = "00000000-0000-4000-8000-000000000001"
events = [
    ("b", {"type": "bridge", "version": 2, "pid": 1, "cwd": "/tmp/mc-fx"}),
    ("c", {"type": "system", "subtype": "init", "cwd": "/tmp/mc-fx", "session_id": sid, "model": "claude-fixture",
           "permissionMode": "default", "tools": [], "slash_commands": [], "claude_code_version": "fixture"}),
    ("u", {"type": "user", "uuid": "10000000-0000-4000-8000-000000000001", "text": prompt, "images": [], "files": []}),
    ("c", {"type": "user", "uuid": "10000000-0000-4000-8000-000000000001", "isReplay": True, "session_id": sid,
           "parent_tool_use_id": None, "message": {"role": "user", "content": prompt}}),
    ("c", {"type": "assistant", "session_id": sid, "parent_tool_use_id": None, "uuid": "20000000-0000-4000-8000-000000000001",
           "message": {"id": "msg_fixture_1", "type": "message", "role": "assistant", "model": "claude-fixture",
                       "content": [{"type": "text", "text": text}], "stop_reason": "end_turn",
                       "usage": {"input_tokens": 10, "output_tokens": 100}}}),
    ("c", {"type": "result", "subtype": "success", "is_error": False, "duration_ms": 4000, "duration_api_ms": 3800,
           "num_turns": 1, "result": "", "session_id": sid, "total_cost_usd": 0.01,
           "usage": {"input_tokens": 10, "output_tokens": 100}}),
]
with open(sys.argv[2], "w", encoding="utf-8") as f:
    for i, (kind, data) in enumerate(events):
        f.write(json.dumps({"s": i + 1, "t": now + i, "k": kind, "d": data}, separators=(",", ":")) + "\n")
print(sys.argv[2])
