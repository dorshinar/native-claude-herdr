# marks21: where I am

Task: 11H2, 11H3, 11H4 (then 10H3; 11P1, 11P3, 11P5, 11P6 folded in by the main session's message).

## Baseline (the code at f469767)
- The wider walk (`test/marks21-walk.test.mjs`, `test/stubs/boxwalk.mjs`: the stock walk plus
  an edit at the top, at a line break, a new last line), 2,000 walks:
  - the reviewer's reading (every message in the box is his after any of the three acts,
    `MARKS21_DROPS=all`): 0 of everything;
  - a line typed under the box is no change of a copy (`MARKS21_DROPS=lines`): 14 "the copy
    of a started message left in the box", 0 lost, 0 under a given-back uuid, 0 twice, 0 red.
- Per key and frame, `/tmp/mc-marks21/perf.mjs` (the stand-in field, ms): a key at the end of
  60,000 characters 0.11; under two copies 0.14; a frame 0.11 (4 askings of the field's text;
  two copies: 6); a 60,000-character message back and typed above: a frame 0.24, a key 0.77;
  six pastes of 2,000 lines: a key 0.78.

## Step 2 (11H2, with 11P1 and 11P5): done
`mod/boxmarks.js` (`BoxMarks`), `test/marks21-marks.test.mjs`. Behaviour as before: box20-box,
box20-walk (2,000 walks by hand: 0) unchanged; the wider walk as at the baseline (14 / 0).
`Composer.cameEnd` and `.landing` are getters now (came17-came, tests17-box, main9-enter read them).

## Step 3 (11H3): done
One rule in `boxmarks.js` `carried` + `ownLines`: a mark holds while its lines stand whole,
whoever made the change. `came` is derived from the marks (`BoxMarks.came`). The wider walk,
2,000 walks: 0 of everything, in both readings. Test changed: `test/arm18-reload.test.mjs:306`
(it pinned the old rule: a line typed under an arrived copy kept the copy), split in two.
New: `test/marks21-box.test.mjs`.

## Step 4 (11H4, with 11P3): done
`Composer.has(m)` is the one place for "the box has this message" (the mark; where no mark can
be, whole lines that are no other message's copy: `BoxMarks.rest`; a wordless one by its own
files); `alone(out)` the exact pair; `shown(m)` for the lines over the box (a message, not a
text; still "typed at or not": `test/pane12-pasted.test.mjs:287` pins that, unchanged); `holds`
and `holdsWhole` are gone. `leftBox` remembers what it judged (11P3).

## Step 5: done
2,000 walks each, by hand: the wider walk 0 of everything in both readings; the stock walk 0.
Suite: lint 0, node 2857.

## The numbers at the end (same script, the code before -> now)
A key at the end of 60,000 characters under two copies 0.137 -> 0.11 ms (no copy: 0.10 -> 0.10);
a frame with a 60,000-character message in the box that has no mark 0.21 -> 0.105 ms; askings of
the field's text a frame with two copies 6 -> 5; six pastes of 2,000 lines, a key 0.76 -> 0.78.

## Left
11P6 (`toClaude`'s four writes), 10H3: not started. `test/box20-walk.test.mjs` still has its own
copy of the walk (it had to stay unchanged): `test/stubs/boxwalk.mjs` with `STOCK` is the same
walk and could replace it.
