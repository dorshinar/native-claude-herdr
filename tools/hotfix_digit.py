#!/usr/bin/env python3
"""One line for the build installed on the Mac on 2026-11-18 (commit 0eea7c7): a digit typed
in the box while a card waits answered the card ("use v1" approved at its 1). Run on the
Mac: backs main.js up, adds the guard, touches the mod's link so open panes load it.
Does nothing when the line is already as it should be, or is not the one expected."""
import os
import shutil
import sys

MOD = os.path.expanduser("~/Code/dotfiles/herdr-app/mods/my-claude")
LINK = os.path.expanduser("~/.config/herdr-app/mods/my-claude")
BACKUPS = os.path.expanduser("~/.cache/my-claude-backups")
OLD = "    if (this.session.state.asks.length && /^[1-9]$/.test(e.key)) return this.askKey(e, cx);\n"
NEW = ("    // A digit typed in the box is a letter of the message, not an answer.\n"
       "    if (this.session.state.asks.length && /^[1-9]$/.test(e.key) && !this.composer.hasFocus) return this.askKey(e, cx);\n")

path = os.path.join(MOD, "main.js")
source = open(path, encoding="utf-8").read()
if NEW in source:
    print("already patched")
    sys.exit(0)
if source.count(OLD) != 1 or "this.hasFocus = true" not in open(os.path.join(MOD, "composer.js"), encoding="utf-8").read():
    print("not the build this was made for: nothing changed")
    sys.exit(1)
os.makedirs(BACKUPS, exist_ok=True)
shutil.copy2(path, os.path.join(BACKUPS, "main.js.before-digit-hotfix"))
temp = path + ".new"
with open(temp, "w", encoding="utf-8") as f:
    f.write(source.replace(OLD, NEW))
os.chmod(temp, os.stat(path).st_mode & 0o777)
os.replace(temp, path)
if os.path.islink(LINK):
    os.utime(LINK, None, follow_symlinks=False)
print("patched; backup in", BACKUPS)
