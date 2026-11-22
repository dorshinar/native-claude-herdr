#!/usr/bin/env python3
"""Fake keyboard and mouse input for the sandbox's X display (XTEST through ctypes).

  tools/xinput.py click X Y [button]      press and release at a point (1 left, 3 right)
  tools/xinput.py move X Y
  tools/xinput.py scroll X Y up|down [n]  wheel notches at a point
  tools/xinput.py drag X1 Y1 X2 Y2        press at a point, move to another, release (a scrollbar)
  tools/xinput.py key NAME [NAME...]      keysyms, with modifiers: Return, Escape, shift+Tab, ctrl+c
  tools/xinput.py type "some text"        types text (US layout)
  tools/xinput.py focus                   gives the keyboard to the app's window

Coordinates are window pixels as in the screenshots (the window sits at 0,0 on the display).
"""
import ctypes
import ctypes.util
import os
import sys
import time

DISPLAY = os.environ.get("MC_X_DISPLAY", ":97")

x11 = ctypes.CDLL(ctypes.util.find_library("X11") or "libX11.so.6")
xtst = ctypes.CDLL(ctypes.util.find_library("Xtst") or "libXtst.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
x11.XKeysymToKeycode.restype = ctypes.c_ubyte
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
x11.XDefaultRootWindow.restype = ctypes.c_ulong
x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
x11.XQueryTree.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_ulong),
                           ctypes.POINTER(ctypes.POINTER(ctypes.c_ulong)), ctypes.POINTER(ctypes.c_uint)]
x11.XSetInputFocus.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
x11.XRaiseWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]

dpy = x11.XOpenDisplay(DISPLAY.encode())
if not dpy:
    sys.exit("cannot open display %s" % DISPLAY)

SHIFTED = {
    "!": "1", "@": "2", "#": "3", "$": "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0", "_": "minus", "+": "equal",
    "{": "bracketleft", "}": "bracketright", "|": "backslash", ":": "semicolon", '"': "apostrophe", "<": "comma", ">": "period",
    "?": "slash", "~": "grave",
}
PLAIN = {
    " ": "space", "-": "minus", "=": "equal", "[": "bracketleft", "]": "bracketright", "\\": "backslash", ";": "semicolon",
    "'": "apostrophe", ",": "comma", ".": "period", "/": "slash", "`": "grave", "\n": "Return", "\t": "Tab",
}
MODS = {"shift": "Shift_L", "ctrl": "Control_L", "control": "Control_L", "alt": "Alt_L", "cmd": "Super_L", "super": "Super_L", "meta": "Meta_L"}


def keycode(name):
    sym = x11.XStringToKeysym(name.encode())
    if not sym:
        sys.exit("unknown key %r" % name)
    return x11.XKeysymToKeycode(dpy, sym)


def tap(code, down):
    xtst.XTestFakeKeyEvent(dpy, code, 1 if down else 0, 0)
    x11.XFlush(dpy)


def press(name, held=0.0):
    """`held`: how long the key stays down. A person's key is down for tens of
    milliseconds; let go in the same instant, its release reaches the app before the
    app has noted the press (the pane then takes the next Enter within 2.5 s for that
    key still held: seen 2026-11-21, an Enter after Shift+Enter was "eaten")."""
    parts = name.split("+")
    mods = [keycode(MODS[p.lower()]) for p in parts[:-1]]
    code = keycode(parts[-1])
    for m in mods:
        tap(m, True)
    tap(code, True)
    if held:
        time.sleep(held)
    tap(code, False)
    for m in reversed(mods):
        tap(m, False)
    time.sleep(0.03)


def type_text(text):
    for ch in text:
        if ch in PLAIN:
            press(PLAIN[ch])
        elif ch in SHIFTED:
            press("shift+" + SHIFTED[ch])
        elif ch.isupper():
            press("shift+" + ch.lower())
        else:
            press(ch)


def window_origin():
    """Where the app's window sits on the display: screenshot pixels start there."""
    import re
    import subprocess
    try:
        out = subprocess.run(["xwininfo", "-root", "-tree"], env=dict(os.environ, DISPLAY=DISPLAY), capture_output=True, text=True).stdout
        for line in out.split("\n"):
            if '"Herdr"' in line:
                m = re.search(r"\d+x\d+\+(-?\d+)\+(-?\d+)", line)
                if m:
                    return int(m.group(1)), int(m.group(2))
    except Exception:
        pass
    return 0, 0


ORIGIN = window_origin()


def herdr_window():
    """The app's window id: other clients (xsel, helpers) own tiny windows on the display too."""
    import re
    import subprocess
    try:
        out = subprocess.run(["xwininfo", "-root", "-tree"], env=dict(os.environ, DISPLAY=DISPLAY), capture_output=True, text=True).stdout
        for line in out.split("\n"):
            if '"Herdr"' in line:
                m = re.search(r"0x[0-9a-f]+", line)
                if m:
                    return int(m.group(0), 16)
    except Exception:
        pass
    return 0


def move(x, y):
    xtst.XTestFakeMotionEvent(dpy, 0, int(x) + ORIGIN[0], int(y) + ORIGIN[1], 0)
    x11.XFlush(dpy)
    time.sleep(0.05)


def button(n, times=1):
    for _ in range(times):
        xtst.XTestFakeButtonEvent(dpy, n, 1, 0)
        xtst.XTestFakeButtonEvent(dpy, n, 0, 0)
        x11.XFlush(dpy)
        time.sleep(0.03)


def focus():
    root = x11.XDefaultRootWindow(dpy)
    r = ctypes.c_ulong()
    p = ctypes.c_ulong()
    kids = ctypes.POINTER(ctypes.c_ulong)()
    n = ctypes.c_uint()
    x11.XQueryTree(dpy, root, ctypes.byref(r), ctypes.byref(p), ctypes.byref(kids), ctypes.byref(n))
    if n.value:
        win = herdr_window() or kids[n.value - 1]
        x11.XRaiseWindow(dpy, win)
        x11.XSetInputFocus(dpy, win, 1, 0)
        x11.XSync(dpy, 0)
        print("focused window 0x%x of %d" % (win, n.value))


args = sys.argv[1:]
if not args:
    sys.exit(__doc__)
cmd = args[0]
if cmd == "move":
    move(args[1], args[2])
elif cmd == "click":
    move(args[1], args[2])
    button(int(args[3]) if len(args) > 3 else 1)
elif cmd == "scroll":
    move(args[1], args[2])
    button(4 if args[3] == "up" else 5, int(args[4]) if len(args) > 4 else 3)
elif cmd == "drag":
    x1, y1, x2, y2 = (int(a) for a in args[1:5])
    move(x1, y1)
    xtst.XTestFakeButtonEvent(dpy, 1, 1, 0)
    x11.XFlush(dpy)
    time.sleep(0.1)
    for step in range(1, 11):
        move(x1 + (x2 - x1) * step / 10, y1 + (y2 - y1) * step / 10)
    time.sleep(0.1)
    xtst.XTestFakeButtonEvent(dpy, 1, 0, 0)
    x11.XFlush(dpy)
elif cmd in ("dblclick", "dbldrag"):
    # A double click (the word under it), and for dbldrag the second press held and
    # dragged on: tools/x dbldrag x1 y1 x2 y2 [steps].
    x1, y1 = int(args[1]), int(args[2])
    move(x1, y1)
    xtst.XTestFakeButtonEvent(dpy, 1, 1, 0)
    xtst.XTestFakeButtonEvent(dpy, 1, 0, 0)
    x11.XFlush(dpy)
    time.sleep(0.06)
    xtst.XTestFakeButtonEvent(dpy, 1, 1, 0)
    x11.XFlush(dpy)
    if cmd == "dbldrag":
        x2, y2 = int(args[3]), int(args[4])
        steps = int(args[5]) if len(args) > 5 else 10
        time.sleep(0.1)
        for step in range(1, steps + 1):
            move(x1 + (x2 - x1) * step / steps, y1 + (y2 - y1) * step / steps)
            time.sleep(0.04)
        time.sleep(0.1)
    xtst.XTestFakeButtonEvent(dpy, 1, 0, 0)
    x11.XFlush(dpy)
elif cmd == "key":
    for name in args[1:]:
        press(name, held=0.06)
elif cmd == "type":
    type_text(args[1])
elif cmd == "focus":
    focus()
else:
    sys.exit(__doc__)
x11.XSync(dpy, 0)
