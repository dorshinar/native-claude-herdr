import { test } from 'node:test';

// tools/test.sh node test/box24-stub.test.mjs
// Pass 24's pane lens had eleven walks flagged for 24H1. Ten were the stand-in's: its
// undo took a key that wrote what stood there (the wide bag's `sameKey`) for a step of
// the field's history, and said a change of nothing with the cursor wherever its act
// put it. Seen in the app since: such a key is NO undo step, and the undo after it
// takes the edit before it ("abc def", "b" typed over "b", undo: the "f" goes). The
// stand-in keeps no entry for it now (test/stubs/box23-walk.mjs `noted`), and these
// walks, each the shortest that had the flag, are clean.
// Red before: 10 of 10 (the eleventh is the pane's: test/box24-h1.test.mjs).
import { clean } from './stubs/box23-walk.mjs';

for (const [seed, walk] of [
  [
    27003208,
    'word(0.59,0.35) selAll(0.40,0.90) pasteLines(0.82,0.52) shiftEnter(0.73,0.26) letter(0.10,0.00) backspace(0.91,0.69) letter(0.33,0.09) sameKey(0.82,0.54) selWord(0.65,0.38) pasteShort(0.38,0.76) undoTwo(0.00,0.55)',
  ],
  [
    27003586,
    'enter(0.73,0.43) pasteShort(0.24,0.43) word(0.73,0.15) selWord(0.38,0.34) pasteLong(0.28,0.79) sameKey(0.39,0.60) undoTwo(0.12,1.00)',
  ],
  [
    27033843,
    'pasteSlash(0.50,0.88) pasteLong(0.87,0.28) caretStart(0.61,0.78) cut(0.74,0.11) selHalfToken(0.22,0.60) pasteLong(0.95,0.83) sameKey(0.40,0.08) undoTwo(0.93,0.39)',
  ],
  [
    27054216,
    'undoTwo(0.28,0.84) pasteShort(0.26,0.87) enter(0.35,0.36) undoTwo(0.30,0.86) undoTwo(0.32,0.06) failNext(0.70,0.18) letter(0.63,0.40) pasteLines(0.04,0.34) letter(0.43,0.87) undo(0.71,0.99) undo(0.92,0.78) ctrlEnter(0.08,0.26) caretEnd(0.99,0.16) sameKey(0.14,0.09) selAny(0.95,0.14) pasteBang(0.69,0.80) undo(0.97,0.15)',
  ],
  [
    27205671,
    'sameKey(0.57,0.29) backspace(0.46,0.48) pasteShort(0.50,0.20) sameKey(0.74,0.65) delete(0.96,0.30) selAny(0.74,0.42) pasteBang(0.75,0.67) undoTwo(0.34,0.08)',
  ],
  // (The two the lens' own fix did not close: the undo of an EARLIER key of the kind.)
  [
    27215460,
    'word(0.04,0.68) letter(0.65,0.06) sameKey(0.33,0.13) selAny(0.14,0.25) pasteShort(0.20,0.73) undoTwo(0.12,0.27)',
  ],
  [
    27215894,
    'letter(0.01,0.13) caretAny(0.29,0.13) backspace(0.48,0.58) heldEnter(0.29,0.44) letter(0.17,0.92) shiftEnter(0.92,0.05) sameKey(0.96,0.47) shiftEnter(0.59,0.99) selWord(0.14,0.06) pasteBang(0.34,0.74) undoTwo(0.87,0.21)',
  ],
  [
    27217791,
    'enter(0.65,0.02) pasteBang(0.88,0.35) card(0.27,0.89) selWord(0.72,0.75) pasteShort(0.21,1.00) sameKey(0.06,0.89) undo(0.92,0.37)',
  ],
  [
    27218871,
    'word(0.31,0.88) pasteLong(0.17,0.12) sameKey(0.02,0.81) selToken(0.73,0.11) pasteNothing(0.60,0.99) pasteLong(0.83,0.04) undo(0.68,0.83)',
  ],
  // (The lens' shortest.)
  [
    27419774,
    'pasteLines(0.07,0.10) sameKey(0.12,0.47) selWord(0.76,0.08) pasteShort(0.70,0.98) undo(0.97,0.40)',
  ],
])
  test(`24H1, the stand-in: a key that wrote what stood there is no undo step: the walk of seed ${seed} is clean`, async () => {
    await clean(walk);
  });
