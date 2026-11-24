import { test } from 'node:test';

// tools/test.sh node test/box24-oracle.test.mjs
// What pass 24's pane lens judged to be the oracle's, of its sixteen flagged walks (the
// other eleven: test/box24-stub.test.mjs, test/box24-h1.test.mjs). Each walk is the
// shortest that had the flag, and is clean now (test/stubs/box23-walk.mjs):
//   - the same long text pasted over itself changes nothing and is not folded: a
//     person agrees (the oracle wanted a token: four twins);
//   - the text Enter's line break makes for a moment, where the box held that text
//     before, has the places of then (`flashed`; `recall` asked only the last time the
//     box held a text, and that was the break's own moment).
//   - a long text that makes the text the box held before his last change again
//     stands as it stood there (23T2's rule, held for a landing too): the last two,
//     which the widest bag found (seeds 81002161, 81201484).
// Red before: 7 of 7 (the last two: the bag's act was not there).
import { clean } from './stubs/box23-walk.mjs';

for (const [seed, mode, walk] of [
  [
    27024108,
    'race',
    'shiftEnter(0.27,0.39) pasteLong(0.44,0.86) backspace(0.16,0.25) heldEnter(0.82,0.68) shiftEnter(0.13,0.60)',
  ],
  [
    27115730,
    'twin',
    'failNext(0.52,0.00) heldEnter(0.51,0.29) selWord(0.04,0.80) cardElse(0.19,0.72) pasteLong(0.51,0.21) enter(0.98,0.68) selAll(0.94,0.34) pasteLong(0.83,0.34)',
  ],
  [
    27119629,
    'twin',
    'ctrlEnter(0.30,0.34) bang(0.66,0.77) heldEnter(0.53,0.75) pasteLong(0.50,0.32) enter(0.53,0.19) up(0.74,0.91) selAll(0.15,0.88) pasteLong(0.86,0.53)',
  ],
  [
    27305525,
    'twin',
    'selAll(0.58,0.38) pasteLong(0.31,0.13) failNext(0.36,0.81) letter(0.46,0.40) backspace(0.65,0.96) enter(0.68,0.64) selAll(0.94,0.93) pasteLong(0.03,0.42)',
  ],
  [
    27305867,
    'twin',
    'failNext(0.87,0.57) selLine(0.23,0.36) pasteLong(0.97,0.32) enter(0.94,0.08) selAll(0.82,0.47) pasteLong(0.41,0.04)',
  ],
  [81002161, 'race', 'gaveBack(0.88,0.67) selAll(0.78,0.07) delete(0.98,0.09) pasteLong(0.01,0.53)'],
  [81201484, 'race', 'gaveBack(0.98,0.82) letter(0.30,0.53) selAll(0.75,0.77) pasteLong(0.81,0.30)'],
])
  test(`pass 24, the oracle's: the ${mode} walk of seed ${seed} is clean`, async () => {
    await clean(walk, mode);
  });
