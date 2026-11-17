#!/usr/bin/env python3
"""Pretty-print a protocol schema from ref/protocol: fields and their descriptions.
usage: tools/schema.py <name> [max-chars-per-field]   e.g. tools/schema.py type.user 300
       tools/schema.py -l [substring]                 list names
"""
import os, re, sys, glob
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ref", "protocol")

def split_top(text):
    """Split the body of the first {...} into top-level 'key:value' parts."""
    i = text.find("{")
    depth = 0; q = None; parts = []; cur = ""; j = i
    while j < len(text):
        c = text[j]
        if q:
            cur += c
            if c == "\\":
                cur += text[j + 1]; j += 2; continue
            if c == q: q = None
        else:
            if c in "\"'`":
                q = c; cur += c
            elif c in "([{":
                depth += 1
                if depth > 1: cur += c
            elif c in ")]}":
                depth -= 1
                if depth == 0:
                    parts.append(cur); break
                cur += c
            elif c == "," and depth == 1:
                parts.append(cur); cur = ""
            else:
                cur += c
        j += 1
    return parts, text[j + 1:]

def main():
    if len(sys.argv) < 2 or sys.argv[1] == "-l":
        sub = sys.argv[2] if len(sys.argv) > 2 else ""
        for f in sorted(glob.glob(os.path.join(D, "*.txt"))):
            n = os.path.basename(f)[:-4]
            if sub in n: print(n)
        return
    name = sys.argv[1]; mx = int(sys.argv[2]) if len(sys.argv) > 2 else 400
    text = open(os.path.join(D, name + ".txt")).read().strip()
    parts, rest = split_top(text)
    for p in parts:
        m = re.match(r"\s*([A-Za-z_$][\w$]*)\s*:(.*)$", p, re.S)
        if not m:
            print("  ?", p[:mx]); continue
        k, v = m.group(1), m.group(2)
        d = re.search(r"\.describe\(([\"'`])((?:\\.|(?!\1).)*)\1\)\s*$", v, re.S)
        desc = d.group(2) if d else ""
        typ = v[:d.start()] if d else v
        opt = " (optional)" if ".optional()" in typ else ""
        print(f"- {k}{opt}: {typ[:120]}")
        if desc: print(f"    {desc[:mx]}")
    d = re.search(r"^\)?\.describe\(([\"'`])((?:\\.|(?!\1).)*)\1\)", rest, re.S)
    if d: print("\n== " + d.group(2)[: mx * 3])
    elif rest.strip(): print("\n== (tail) " + rest[:300])

main()
