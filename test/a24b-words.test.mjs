// tools/test.sh node test/a24b-words.test.mjs
// 24T6, 24T5: the faults pass 24's tests lens planted in mod/newpane.js that no test and
// neither walk met (its table: A01 to A12; "kills A05" names the plant a test is for).
// Each is a state a person reaches, judged by the walk's own oracle
// (test/stubs/a24-newwalk.mjs: the new conversation starts where he pressed the key):
// the walk's scenarios are ten seconds long and never close the pane a key was pressed
// in while its pane waits, so these are written out.
//
// A key's word on where he was is gone by once, by the key's own pane: not by a later
// key's pane after the mod's files were saved (the word is marked in the app's shared
// state once the pane asked for by it has come), not after a minute, not by a pane of
// another tab, and never the word a copy made anew says of its own pane. Every case
// has the pane the key was pressed in closed before the new pane is asked for: while
// it stands there its own word is the nearest, and nothing else is looked at.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { runOne } = await import('./stubs/a24-newwalk.mjs');
const { play } = await import('./stubs/splits.mjs');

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
// Where the conversations made for the keys' panes start: 'the key's pane: folder'.
const starts = out =>
  out.P.filter(p => p.props?.from).map(p => `${p.props.from}: ${p.props.cwd}`);

test('a key in /pre0, its pane replaced; a key in /pre1, that conversation closed, the mod’s files saved: the second starts in /pre1, not by the first key’s word once more (kills A05, A10)', async () => {
  const acts = [
    goes(1200, 'p1'),
    goes(2900, 'p2'),
    unread(2950, 250),
    closes(3100, 'p2'),
    does(3150, 'reloads'),
  ];
  const { faults, out } = await runOne(
    { ...base, keys: [1500, 3000], acts },
    held
  );
  assert.deepEqual(faults, []);
  assert.deepEqual(starts(out), ['p3: /pre0', 'p5: /pre1']);
});

test('the same with no key before it: it starts in /pre1, not by what its own copy, made anew, says of where he is now (kills A06)', async () => {
  const acts = [
    goes(2900, 'p2'),
    unread(2950, 250),
    closes(3100, 'p2'),
    does(3150, 'reloads'),
  ];
  const { faults, out } = await runOne({ ...base, keys: [3000], acts }, held);
  assert.deepEqual(faults, []);
  assert.deepEqual(starts(out), ['p3: /pre1']);
});

test('a key in /pre0 whose pane he closed at once; over a minute later a key in /pre1, that conversation closed: it starts in /pre1, not by the word of a minute ago (kills A12)', async () => {
  const acts = [
    goes(1200, 'p1'),
    closes(1505, 'p3'),
    goes(62900, 'p2'),
    unread(62950, 250),
    closes(63100, 'p2'),
  ];
  const { faults, out } = await runOne(
    { ...base, keys: [1500, 63000], acts },
    held
  );
  assert.deepEqual(faults, []);
  assert.deepEqual(starts(out), ['p4: /pre1']);
});

test('a key in /pre0 whose pane he closed at once; over a minute later the mod’s files are saved and he presses the key again: its pane says nothing in its first two seconds, as any key’s (kills A01)', async () => {
  // (A word kept for over a minute said when this pane was "born": its line "The new
  // conversation could not be opened yet." stood in it from its first frame, for the
  // second a new module waits before it asks for a pane.)
  let said = 'not looked at';
  const out = await play({
    ...base,
    held,
    keys: [1500, 63010],
    does: [
      goes(1200, 'p1'),
      closes(1505, 'p3'),
      does(63000, 'reloads'),
      does(63500, w => {
        said = w.P.find(p => p.id === 'p4').v.fresh.line;
      }),
    ],
    until: 66000,
  });
  assert.equal(said, null);
  assert.deepEqual(out.problems, []);
  assert.deepEqual(starts(out), ['p4: /pre0']);
});

test('a key in the other tab’s terminal, then a key in /pre0 and that conversation closed, one document for both: each starts by its own tab’s word (kills A07)', async () => {
  const acts = [
    does(1400, 'switches'),
    unread(1450, 850),
    does(1600, 'switches'),
    goes(1650, 'p1'),
    closes(1800, 'p1'),
  ];
  const { faults, out } = await runOne(
    { ...base, keys: [1500, 1700], acts },
    held
  );
  assert.deepEqual(faults, []);
  assert.deepEqual(starts(out).sort(), ['p3: /b', 'p4: /pre0']);
});

test('a key in a conversation that works in another folder than its pane was made with: the new one starts where the conversation is now (kills A11)', async () => {
  const out = await play({
    ...base,
    held,
    keys: [1500],
    does: [
      // (Claude went to a worktree: the session says where it is now.)
      does(1000, w => {
        w.P[0].v.session.state.session.cwd = '/moved';
      }),
      goes(1200, 'p1'),
    ],
  });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(starts(out), ['p3: /moved']);
});

test('twenty keys in a second: sixteen words are kept in the app’s shared state, the last ones (kills A03)', async () => {
  let kept = null;
  const keys = Array.from({ length: 20 }, (_, i) => 1500 + 40 * i);
  const out = await play({
    ...base,
    held,
    keys,
    does: [
      does(4000, () => {
        kept = globalThis.__shared['my-claude.wants'];
      }),
    ],
  });
  assert.deepEqual(out.problems, []);
  assert.equal(kept.length, 16);
  assert.equal(kept.at(-1).at - kept[0].at, 15 * 40, 'the last sixteen');
  assert.equal(out.got.length, 20, 'and every key has its conversation');
});
