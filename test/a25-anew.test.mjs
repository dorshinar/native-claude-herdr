// tools/test.sh node test/a25-anew.test.mjs
// 24A47, as wide as a person reaches it. A split key in a conversation; herdr-core
// cannot be read for some seconds (a far machine's link), so no pane is asked for yet;
// he closes the conversation the key was pressed in and goes to another one; the mod's
// files are saved, or the app starts again. The copy made anew for the key's pane says
// where he is NOW, which names a pane that stands in the tab; the key's own word,
// kept in the app's shared state, names a pane that is gone: the new conversation
// started in the folder of the pane he had gone to. (Found by the walk with late reads,
// test/a24-newwalk.test.mjs, seed 25700004. As a24b wrote 24A47 out, the conversation
// closed and the files saved within 75 ms of the key, before the app lists the key's
// pane, it is not mended: nothing tells that copy from a key's own then, and no hand
// does it.)
//
// A copy made anew is known by the app's list: before the module heard a document, and
// with every pane of the mod's copies listed (a key's own pane is not, while its copy
// is made). Its word comes after every key's word, and stays so in the module after.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { runOne } = await import('./stubs/a24-newwalk.mjs');

// Two conversations are there: p1 in /pre0, p2 in /pre1.
const base = {
  lat: 75,
  jit: 0,
  eps: 1,
  refresh: 1,
  docLag: 14,
  readMs: 30,
  closeMs: 2,
  pre: 2,
  first: false,
  seed: 1,
};
const does = (at, what) => ({ at, what });
const goes = (at, id) => does(at, w => w.goes(id));
const closes = (at, id) => does(at, w => w.closes(id));
// The document cannot be read for `ms`: a pane is asked for only after it.
const unread = (at, ms) =>
  does(at, w => {
    w.sc.unread = [at, at + ms, 'throw'];
  });
const starts = out =>
  out.P.filter(p => p.props?.from).map(p => `${p.props.from}: ${p.props.cwd}`);

for (const anew of ['reloads', 'restarts'])
  test(`a key in /pre1 while herdr-core cannot be read; that conversation closed, he goes to the one in /pre0, ${anew === 'reloads' ? 'the mod’s files are saved' : 'the app starts again'}: the new conversation starts in /pre1, where he pressed the key`, async () => {
    const acts = [
      goes(2900, 'p2'),
      unread(2950, 1500),
      closes(3300, 'p2'),
      goes(3400, 'p1'),
      does(3500, anew),
    ];
    const { faults, out } = await runOne({ ...base, keys: [3000], acts }, held);
    assert.deepEqual(faults, []);
    assert.deepEqual(starts(out), ['p3: /pre1']);
  });

test('the same, and the mod’s files saved once more: the word of the copy made anew, kept for the next module, is still no key’s there', async () => {
  const acts = [
    goes(2900, 'p2'),
    unread(2950, 1500),
    closes(3300, 'p2'),
    goes(3400, 'p1'),
    does(3500, 'reloads'),
    does(3700, 'reloads'),
  ];
  const { faults, out } = await runOne({ ...base, keys: [3000], acts }, held);
  assert.deepEqual(faults, []);
  assert.deepEqual(starts(out), ['p3: /pre1']);
});

test('a key’s own copy is none made anew, though it is the first the module hears of: a key in /pre0 whose pane he closed at once, the mod’s files saved, a key in /pre1 within the minute: it starts in /pre1, not by the kept word of the key before', async () => {
  // (The kept word of the first key is never marked as gone by: its pane went before
  // any pane was asked for. The second key's copy is made before this module has heard
  // a document, as a copy made anew is; its pane is not in the app's list yet.)
  const acts = [
    goes(1200, 'p1'),
    closes(1505, 'p3'),
    does(2500, 'reloads'),
    goes(3900, 'p2'),
  ];
  const { faults, out } = await runOne(
    { ...base, keys: [1500, 4000], acts },
    held
  );
  assert.deepEqual(faults, []);
  assert.deepEqual(starts(out), ['p4: /pre1']);
});

test('a pane left waiting for over a minute (no key’s word is kept), the mod’s files saved: it still starts by what its copy made anew says, the folder of the conversation he is in', async () => {
  // The app refuses the split for 70 s; the key's word is gone from what is kept by
  // then (a minute); the files are saved, and the app takes the split again.
  const acts = [
    goes(1200, 'p1'),
    does(1300, w => {
      w.sc.fail = { split: 'deaf' };
    }),
    goes(2000, 'p2'),
    does(71000, w => {
      w.sc.fail = undefined;
    }),
    does(72000, 'reloads'),
  ];
  const { out } = await runOne({ ...base, keys: [1500], acts }, held);
  // (Its first ask, a second after the key, named the key's folder; the asks of the
  // module after it name where he is at the reload, as before this change.)
  const folders = out.asks
    .filter(a => a.name === 'pane.split')
    .map(a => a.args.props.cwd);
  assert.equal(folders[0], '/pre0');
  assert.equal(folders.at(-1), '/pre1');
  assert.deepEqual(starts(out), ['p3: /pre1']);
});
