// tools/test.sh node test/a24-newpane.test.mjs
// A pane a split key made (mod/newpane.js), in the app of test/stubs/splits.mjs, judged
// by the person's oracle of test/stubs/a24-newwalk.mjs:
// - 24A20: a new conversation starts by its own key's word (the folder and the machine
//   of the pane he pressed the key in). A pane to replace took the word of the tab's
//   eldest copy that no pane had gone by yet: two keys seen by one document swapped
//   folders, and a key's pane that he closed himself left its word to the next key's;
// - 24A21: the mod's files saved, or the app started again, between the key and the
//   ask: where he was is kept with the key (the app's shared state), and the pane in
//   its place starts there. It started in the terminal's folder on the space's machine;
// - 24A22: a pane that waits says so two seconds after its KEY, whatever was loaded
//   anew since: its copy made anew counted its two seconds of silence from the start.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { runOne } = await import('./stubs/a24-newwalk.mjs');
const { play } = await import('./stubs/splits.mjs');

const base = {
  lat: 75,
  jit: 0,
  eps: 1,
  refresh: 1,
  docLag: 14,
  readMs: 30,
  closeMs: 2,
  pre: 1,
  first: false,
  seed: 1,
};
const act = (at, what, more = {}) => ({
  at,
  what,
  n: 0,
  how: 'throw',
  which: 'split',
  ms: 3000,
  ...more,
});
// The panes asked for, each with the pane he pressed its key in and where it starts.
const made = out =>
  out.P.filter(p => p.props?.from).map(p => {
    const key = out.P.find(x => x.id === p.props.from);
    return `${key.keyFrom}: ${p.props.cwd} on ${p.props.machine ?? 'this computer'}`;
  });

// -- 24A20 -------------------------------------------------------------------------------

const OWN = {
  'the document unread 1.4 to 4.4 s; a key beside the terminal at 1.5 s, he closes that pane at 2.5 s, goes to the conversation in /pre0, a key there at 3 s':
    [
      {
        keys: [1500, 3000],
        acts: [act(1400, 'unread'), act(2500, 'closesNew'), act(2600, 'goes')],
      },
      ['p1: /pre0 on this computer'],
    ],
  'the document unread 1.4 to 4.4 s; a key in the conversation in /pre0 at 1.5 s, back to the terminal at 2.6 s, a key there at 3 s':
    [
      {
        keys: [1500, 3000],
        acts: [act(1400, 'unread'), act(1450, 'goes'), act(2600, 'goesT')],
      },
      ['pT: /term on this computer', 'p1: /pre0 on this computer'],
    ],
  'he closes the pane of the first key himself in its first 30 ms (nobody replaces it), a key in the conversation after':
    [
      {
        keys: [1500, 3000],
        acts: [act(1505, 'closesNew'), act(2600, 'goes')],
      },
      ['p1: /pre0 on this computer'],
    ],
  'the first second of the module: a key in /pre0 at 0.2 s, back to the terminal, a key there at 0.7 s':
    [
      { keys: [200, 700], acts: [act(100, 'goes'), act(500, 'goesT')] },
      ['pT: /term on this computer', 'p1: /pre0 on this computer'],
    ],
};
for (const [what, [sc, want]] of Object.entries(OWN))
  test(`24A20: ${what}: each conversation starts where its own key was pressed`, async () => {
    const { faults, out, checked } = await runOne({ ...base, ...sc }, held);
    assert.deepEqual(faults, []);
    assert.deepEqual(made(out).sort(), [...want].sort());
    assert.ok(checked >= want.length, 'the test: the oracle looked at each');
  });

test('24A20: a held key in a conversation: the first pane starts in that folder, as before', async () => {
  const { faults, out } = await runOne(
    { ...base, keys: [1500, 1533, 1566], acts: [act(1450, 'goes')] },
    held
  );
  assert.deepEqual(faults, []);
  assert.equal(made(out)[0], 'p1: /pre0 on this computer');
  assert.equal(made(out).length, 3);
});

// -- 24A21 -------------------------------------------------------------------------------

for (const anew of ['reloads', 'restarts'])
  for (const at of [210, 342, 900, 1150])
    test(`24A21: a key in the conversation in /pre0 at 0.2 s, and the mod is loaded anew at ${at} ms (${anew}): the pane in its place starts in /pre0`, async () => {
      const { faults, out, checked } = await runOne(
        { ...base, keys: [202], acts: [act(0, 'goes'), act(at, anew)] },
        held
      );
      assert.deepEqual(faults, []);
      assert.deepEqual(made(out), ['p1: /pre0 on this computer']);
      assert.equal(checked, 1);
    });

test('24A21: a key in a conversation 57 ms after the mod was loaded anew (its copy cannot say its folder yet): the folder that pane was made with, by the document', async () => {
  for (const anew of ['reloads', 'restarts']) {
    const { faults, out, checked } = await runOne(
      { ...base, keys: [1546], acts: [act(826, 'goes'), act(1489, anew)] },
      held
    );
    assert.deepEqual(faults, [], anew);
    assert.deepEqual(made(out), ['p1: /pre0 on this computer'], anew);
    assert.equal(checked, 1);
  }
});

test('24A21: on a far machine too: the folder and the machine of the pane he was in', async () => {
  const { faults, out } = await runOne(
    {
      ...base,
      machine: 'far',
      keys: [202],
      acts: [act(0, 'goes'), act(342, 'reloads')],
    },
    held
  );
  assert.deepEqual(faults, []);
  assert.equal(made(out).length, 1);
});

test('24A21: what is kept is small: a key adds its word, marked once the pane asked for by it is there, and it goes with the minute', async () => {
  const seen = [];
  const look = at => ({
    at,
    what: () =>
      seen.push(
        (globalThis.__shared['my-claude.wants'] ?? []).map(
          w => `${w.from.cwd}${w.placed ? ' placed' : ''}`
        )
      ),
  });
  const out = await play({
    ...base,
    keys: [1500, 3000, 70000],
    held,
    until: 75000,
    does: [look(1400), look(1510), look(2900), look(3010), look(8900), look(74000)],
  });
  assert.deepEqual(out.problems, []);
  assert.equal(out.got.length, 3);
  const [first, second, third] = out.got.map(p => `${p.props.cwd} placed`);
  assert.deepEqual(seen, [
    [],
    ['/term'],
    [first],
    [first, out.got[1].props.cwd],
    [first, second],
    [third],
  ]);
});

test('24A21: a word is kept for a minute and no longer: a pane left over for longer starts as a pane with no word does', async () => {
  const seen = [];
  const out = await play({
    ...base,
    keys: [1500],
    fail: { split: 'deaf' },
    held,
    until: 70000,
    does: [
      {
        at: 5000,
        what: () => seen.push(globalThis.__shared['my-claude.wants'].length),
      },
      { at: 63000, what: 'reloads' },
      {
        at: 69000,
        what: w =>
          seen.push(
            w.asks.filter(a => a.name === 'pane.split').at(-1).args.props.cwd
          ),
      },
    ],
  });
  assert.equal(out.got.length, 0, 'the test: the app made no pane');
  assert.deepEqual(seen, [1, '/term']);
});

// -- 24A22 -------------------------------------------------------------------------------

// (The lens' seeds 1, 5 and 55, each to its shortest.)
const BLANK = {
  'the app starts again 0.2 s after the key, and then refuses to close the pane':
    {
      keys: [200],
      pre: 0,
      acts: [
        act(423, 'restarts'),
        act(1141, 'fail', { which: 'close', how: 'throw' }),
      ],
    },
  'the app refuses the split, and the mod is loaded anew 1.4 s after the key': {
    keys: [1737],
    pre: 0,
    acts: [
      act(606, 'fail', { which: 'split', how: 'deaf' }),
      act(3173, 'reloads'),
    ],
  },
  'the app starts again 0.6 s after the key, and the document is unread for 1.5 s':
    {
      keys: [200],
      pre: 0,
      acts: [act(845, 'restarts'), act(1363, 'unread', { ms: 1500 })],
    },
};
for (const [what, sc] of Object.entries(BLANK))
  test(`24A22: ${what}: the pane says that it waits two seconds after its key, not later`, async () => {
    const { faults } = await runOne({ ...base, ...sc }, held);
    assert.deepEqual(
      faults.filter(f => f.startsWith('P1 (c)')),
      []
    );
  });

test('24A22: a pane that is replaced within its first second says nothing, loaded anew or not: no line flashes', async () => {
  for (const acts of [[], [act(300, 'reloads')]]) {
    const { faults, out } = await runOne(
      { ...base, keys: [202], acts: [act(0, 'goes'), ...acts] },
      held
    );
    assert.deepEqual(faults, []);
    const [key] = out.P.filter(p => p.how === 'key');
    assert.equal(key.line ?? '', '', 'it said nothing while it was there');
    assert.notEqual(key.gone, null);
  }
});
