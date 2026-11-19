#!/usr/bin/env python3
"""Reads `git fast-export` on stdin, writes it on stdout with every author and committer
replaced by one identity (their times kept) and every file under shots/ left out.
Used by tools/backup.sh; the same input gives the same output, byte for byte.

    git fast-export --all | backup_filter.py 'Name' 'mail@example.com' | git fast-import
"""
import re
import sys

LEFT_OUT = (b"shots/", b'"shots/')
WHEN = re.compile(rb" (\d+ [+-]\d{4})\n$")
CHANGE = re.compile(rb"^M \d+ \S+ (.*)\n$", re.S)


def main():
    who = ("%s <%s>" % (sys.argv[1], sys.argv[2])).encode("utf-8")
    src, out = sys.stdin.buffer, sys.stdout.buffer
    while True:
        line = src.readline()
        if not line:
            break
        if line.startswith(b"data "):
            # What follows is content (a file, a commit's message): passed as it is.
            out.write(line)
            left = int(line[5:])
            while left:
                piece = src.read(min(left, 1 << 20))
                if not piece:
                    raise SystemExit("the stream ended inside its data")
                out.write(piece)
                left -= len(piece)
            continue
        for role in (b"author ", b"committer ", b"tagger "):
            if line.startswith(role):
                when = WHEN.search(line)
                if not when:
                    raise SystemExit("an identity line without its time: %r" % line)
                line = role + who + b" " + when.group(1) + b"\n"
                break
        else:
            changed = CHANGE.match(line)
            if changed and changed.group(1).startswith(LEFT_OUT):
                continue
            if line.startswith(b"D ") and line[2:].startswith(LEFT_OUT):
                continue
        out.write(line)
    out.flush()


if __name__ == "__main__":
    main()
