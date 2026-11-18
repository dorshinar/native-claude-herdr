#!/usr/bin/env python3
"""Makes a small fixture out of a live slot's log: what the pane needs to draw the
conversation again, without the token stream, the hooks' chatter and the long lists.

  tools/trimfixture.py <slot | path/to/events.jsonl> fixtures/name.jsonl [--from SEQ] [--to SEQ]

Names of other sessions on this machine (ListAgents lists them) are replaced.
"""
import json
import os
import sys

QUIET_SYSTEM = {"thinking_tokens", "thinking", "hook_started", "hook_progress", "files_persisted",
                "file_snapshot", "session_metadata"}
QUIET_BRIDGE = {"stderr", "stdout", "statusline"}
LISTS = ("tools", "slash_commands", "skills", "agents", "plugins", "mcp_servers", "capabilities",
         "terminal_slash_commands")


def short_list(value, keep=8):
    return value[:keep] if isinstance(value, list) else value


def strip_signatures(message):
    for block in (message or {}).get("content") or []:
        if isinstance(block, dict):
            block.pop("signature", None)


def rename_peers(d, names):
    """Other sessions' names in a ListAgents answer become session-1, session-2, …"""
    result = d.get("tool_use_result")
    if not isinstance(result, dict) or not isinstance(result.get("sections"), list):
        return
    swaps = []
    for section in result["sections"]:
        for row in section.get("rows") or []:
            old = row.get("name")
            if not old:
                continue
            new = names.setdefault(old, "session-%d" % (len(names) + 1))
            row["name"] = new
            swaps.append((old, new))

    def swap(text):
        for old, new in sorted(swaps, key=lambda p: -len(p[0])):
            text = text.replace(old, new)
        return text

    if isinstance(result.get("listing"), str):
        result["listing"] = swap(result["listing"])
    for block in (d.get("message") or {}).get("content") or []:
        if isinstance(block, dict) and block.get("type") == "tool_result":
            if isinstance(block.get("content"), str):
                block["content"] = swap(block["content"])
            elif isinstance(block.get("content"), list):
                for part in block["content"]:
                    if isinstance(part, dict) and isinstance(part.get("text"), str):
                        part["text"] = swap(part["text"])


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) < 2:
        print(__doc__)
        sys.exit(2)
    source, out = args[0], args[1]
    if not os.path.exists(source):
        source = os.path.expanduser("~/.local/state/my-claude/slots/%s/events.jsonl" % source)

    def flag(name, default):
        return int(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default

    first, last = flag("--from", 0), flag("--to", 1 << 60)
    kept = []
    names = {}
    init = None
    for line in open(source, encoding="utf-8"):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        k, d = e.get("k"), e.get("d") or {}
        kind, sub = d.get("type"), d.get("subtype")
        # What a pane needs before the first turn is kept whatever the range.
        setup = k == "b" and kind in ("bridge", "spawn", "settings", "branch")
        setup = setup or (k == "c" and kind == "control_response") or (k == "u" and kind == "control_request")
        if not setup and not first <= e.get("s", 0) <= last:
            continue
        if k == "b":
            if kind in QUIET_BRIDGE:
                continue
            if kind == "spawn":
                d = {key: d[key] for key in ("type", "cwd", "model", "resume") if key in d}
        elif k == "c":
            if kind in ("stream_event", "keep_alive"):
                continue
            if kind == "system":
                if sub in QUIET_SYSTEM or (sub == "hook_response" and d.get("outcome") in (None, "success")):
                    continue
                if sub == "init":
                    for key in LISTS:
                        if key in d:
                            d[key] = short_list(d[key])
                    now = (d.get("cwd"), d.get("model"), d.get("permissionMode"))
                    if now == init:
                        continue
                    init = now
                elif sub == "commands_changed":
                    d["commands"] = short_list(d.get("commands"))
            elif kind == "control_response":
                inner = (d.get("response") or {}).get("response")
                if isinstance(inner, dict):
                    for key in ("commands", "agents", "available_output_styles"):
                        if key in inner:
                            inner[key] = short_list(inner[key])
            elif kind == "assistant":
                strip_signatures(d.get("message"))
            elif kind == "user":
                rename_peers(d, names)
        kept.append({"s": e.get("s"), "t": e.get("t"), "k": k, "d": d})
    with open(out, "w", encoding="utf-8") as f:
        for e in kept:
            f.write(json.dumps(e, separators=(",", ":"), ensure_ascii=False) + "\n")
    print("%s: %d events, %d bytes" % (out, len(kept), os.path.getsize(out)))


main()
