// tools/test.sh node test/list26-walk.test.mjs
// The walk of the "/" list (pass 26's pane lens, /tmp/mc-p26-h: 9,300 walks), in the
// repo: a person types behind "/", moves the highlight, presses Tab, Enter, Esc, clicks
// a row, while Claude Code's lines and the reading of its program arrive under him. The
// oracle is his (stubs/list26.mjs): what a key does is what the list SHOWS him it will
// do. Each kind of flag is one clause of it:
//   SHOWN, ORDER,       26H5: a row is there, stands where it stands and is run by a
//   FIRST, RAN          name he can see on it
//   TABBLIND            26H6: with no row highlighted Tab keeps his word
//   MOVED               26H7: a highlight he moved stays on the command
//   FOOT                26H8: the line under the rows says what Enter then does
//   the rest            what held before: Enter runs the highlighted row or what his
//                       word says, the arrows go one row, Esc closes, a click takes its
//                       row, a highlight he did not move is the list's own (CARRY:
//                       the walk found one that was not, a pick that outlived its list)
// On the code before any of the four was mended, of these 400 seeds: 26H5 89 (and 9
// more as PICK: another name typed whole, on a row that did not show it), 26H6 26,
// 26H7 25, 26H8 138, CARRY 6. Each fault is planted again below, and found.
// LIST26_SEEDS, LIST26_FROM: more walks, from another seed. LIST26_COUNT=1: print how
// many seeds flag each kind and end green (the counts before a fix).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PLANTS, told, walks } from './stubs/list26.mjs';

const SEEDS = Number(process.env.LIST26_SEEDS ?? 400);
const FROM = Number(process.env.LIST26_FROM ?? 26_000_000);
const COUNT = Boolean(process.env.LIST26_COUNT);

const ITEMS = {
  '26H5': ['SHOWN', 'ORDER', 'FIRST', 'RAN'],
  '26H6': ['TABBLIND'],
  '26H7': ['MOVED'],
  '26H8': ['FOOT'],
};
const SAYS = {
  '26H5':
    'a row is there, stands where it stands and is run by a name he can see on it',
  '26H6':
    'with no row highlighted Tab keeps his word and writes no other command',
  '26H7':
    'a highlight he moved stays on the command while the list changes under him',
  '26H8': 'the line under the rows says what Enter then does',
};

let clean = null;
const walked = t => (clean ??= walks(t, { from: FROM, count: SEEDS }));

for (const [item, kinds] of Object.entries(ITEMS))
  test(`${item}: ${SAYS[item]} (${SEEDS} walks from ${FROM})`, async t => {
    const { flags, seeds } = await walked(t);
    const mine = flags.filter(f => kinds.includes(f.kind));
    const found = new Set(kinds.flatMap(kind => seeds[kind] ?? []));
    if (COUNT)
      return void console.log(
        `${item}: ${found.size} of ${SEEDS} seeds (${kinds.map(k => `${k} ${seeds[k]?.length ?? 0}`).join(', ')})\n${told(mine, 3)}`
      );
    assert.equal(
      mine.length,
      0,
      `${found.size} of ${SEEDS} seeds:\n${told(mine)}`
    );
  });

test(`and every other key does what the list shows (${SEEDS} walks from ${FROM})`, async t => {
  const { flags, seeds } = await walked(t);
  const known = Object.values(ITEMS).flat();
  const rest = flags.filter(f => !known.includes(f.kind));
  if (COUNT)
    return void console.log(
      `the rest: ${Object.entries(seeds)
        .filter(([kind]) => !known.includes(kind))
        .map(([kind, list]) => `${kind} ${list.length}`)
        .join(', ')}\n${told(rest, 6)}`
    );
  assert.equal(rest.length, 0, told(rest));
});

// The oracle finds the fault a person would notice, within the seeds the suite runs.
const FINDS = {
  others: 'PICK',
  carry: 'CARRY',
  stale: 'CARRY',
  tab: 'TABBLIND',
  place: 'MOVED',
  equal: 'FIRST',
  unshown: 'SHOWN',
  foot: 'FOOT',
};
for (const plant of Object.keys(PLANTS))
  test(`planted, "${plant}": the walk finds it (${FINDS[plant]})`, async t => {
    const { seeds } = await walks(t, { from: FROM, count: SEEDS, plant });
    const found = seeds[FINDS[plant]]?.length ?? 0;
    if (COUNT)
      return void console.log(
        `plant ${plant}: ${FINDS[plant]} in ${found} of ${SEEDS} seeds`
      );
    assert.ok(found >= 3, `${FINDS[plant]} in ${found} of ${SEEDS} seeds`);
  });
