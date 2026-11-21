// tools/test.sh node test/marks21-walk.test.mjs
// The walk of test/box20-walk.test.mjs, wider (11H2, 11H3): the person also types at the
// top of the box, at a line break, and a new last line under what the box holds
// (test/stubs/boxwalk.mjs). Counted as there: a message lost, one sent under a name the
// log gave back, words twice in the box, the copy of a started message left in the box,
// a false red line. A line typed under a copy is no change of the copy: the copy of a
// message that arrived still goes (11H3), and the walk counts it where it stays.
// The long count by hand: MARKS21_WALKS=1000 MARKS21_FROM=1 (two walks a seed), with
// node --test --test-timeout=600000; MARKS21_DROPS=all for the reviewer's own reading
// of the three acts (every message in the box is the person's from then on).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

await import('../mod/main.js');
const { LOWER, STOCK, WIDE, tally } = await import('./stubs/boxwalk.mjs');

holdClock();

const N = Number(process.env.MARKS21_WALKS ?? 100);
const FROM = Number(process.env.MARKS21_FROM ?? 1);
const drops = process.env.MARKS21_DROPS ?? 'lines';

test(`the wider walk: ${N * 2} random orders with edits at the top, at a line break and under the last line: nothing lost, nothing under a name the log gave back, nothing twice, no copy left, no false red`, async () => {
  const { found, walks } = await tally(N, FROM, seed => 10 + (seed % 14), { names: WIDE, drops });
  assert.deepEqual(found, [], `${walks} walks`);
});

test('the shared walker with the stock acts is the stock walk: nothing flagged over the same seeds', async () => {
  const { found, walks } = await tally(Math.min(N, 40), FROM, seed => 6 + (seed % 9), { names: STOCK });
  assert.deepEqual(found, [], `${walks} walks`);
});

// 11T2: the walks never typed inside the lower of two copies (the marks' order in
// boxmarks.js `across` could go with everything green). MARKS21_LOW walks by hand.
const LOW = Number(process.env.MARKS21_LOW ?? 150);
test(`a character typed inside a copy that stands below another: ${LOW * 2} random orders: the line he changed is never taken out of the box, and nothing else is flagged`, async () => {
  const { found, walks } = await tally(LOW, FROM, seed => 12 + (seed % 14), { names: LOWER, drops });
  assert.deepEqual(found, [], `${walks} walks`);
});
