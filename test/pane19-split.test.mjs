// tools/test.sh node test/pane19-split.test.mjs
// A pane a split key made (mod/newpane.js), in the app of test/stubs/splits.mjs:
//  - 19H4: a pane made with `new` that is still there in a tab of ANOTHER space than the
//    one in front (the mod's files saved, the app's start), with no terminal with a
//    folder in that tab and no copy's word on where he was: the conversation in its
//    place starts in the folder of the space that has its tab. (It was the folder of
//    the space in front: a conversation in the wrong folder.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { MADE_UP, oncePerKey, play } = await import('./stubs/splits.mjs');
const splits = out => out.asks.filter(a => a.name === 'pane.split');

// -- 19H4 ------------------------------------------------------------------------------------------

for (const [how, does] of [
  ['as the module finds it', []],
  ['the mod’s files saved', [{ at: 3000, what: 'reloads' }]],
  ['the app started again', [{ at: 3000, what: 'restarts' }]],
])
  test(`19H4: a pane made with \`new\` left in a tab of another space, no terminal with a folder there, ${how}: the pane in its place starts in that space's folder`, async () => {
    const sc = { second: { folder: '/other' }, left: ['C'], keys: [], does, held, until: 8000 };
    // (Refused all along where it is tried again later: every ask is looked at.)
    const out = await play({ ...sc, fail: does.length ? { split: 'deaf' } : undefined });
    assert.deepEqual(out.problems, []);
    assert.ok(splits(out).length >= 1, 'the test: a pane was asked for');
    for (const ask of splits(out)) {
      assert.equal(ask.args.props.cwd, '/other', "the folder of the space that has the pane's tab");
      assert.equal(ask.args.props.machine, null);
      assert.match(ask.args.props.slot, MADE_UP);
    }
    if (!does.length) oncePerKey(assert, out, sc, how);
  });

test('19H4: the same pane with a terminal with a folder in its tab: that folder, as before', async () => {
  const sc = { second: { folder: '/other' }, left: ['B'], keys: [], held, until: 5000 };
  const out = await play(sc);
  oncePerKey(assert, out, sc, 'a tab of the space in front');
  assert.deepEqual(splits(out).map(a => a.args.props.cwd), ['/b']);
});

test('19H4: a space with a machine of its own: the pane in its place is for that machine', async () => {
  const sc = { second: { folder: '/other', machine: 'far' }, left: ['C'], keys: [], held, until: 5000 };
  const out = await play(sc);
  assert.deepEqual(out.problems, []);
  assert.deepEqual(splits(out).map(a => [a.args.props.cwd, a.args.props.machine]), [['/other', 'far']]);
});

// -- 19H2 ------------------------------------------------------------------------------------------
// The mod's files are saved, or the app starts, while the pane a key's pane was to be
// replaced by is asked for and not in the document yet: the new module sees the key's
// pane as one with no pane in its place. It asks for none until a document asked for a
// full second after it was loaded still shows none (the time this module gives its own
// asks to be in the document, `LAND_MS`): one key is one conversation. (It waited
// 100 ms: with a document 200 ms or more behind, a second pane was asked for, and one
// empty conversation too many stood beside the first.)
for (const lag of [14, 80, 200, 300, 600])
  for (const what of ['reloads', 'restarts'])
    test(`19H2: a document ${lag} ms behind, a key, and ${what === 'reloads' ? "the mod's files saved" : 'the app started again'} 20 to 950 ms later: one pane in the key's place, asked for once`, async () => {
      for (const after of [20, 60, 120, 250, 450, 700, 950]) {
        const sc = { keys: [1000], docLag: lag, pre: 1, does: [{ at: 1000 + after, what }], held, until: 9000 };
        const out = await play(sc);
        oncePerKey(assert, out, sc, `${what} ${after} ms after the key`);
        assert.equal(splits(out).length, 1, `${what} ${after} ms after the key: asked for once`);
        assert.deepEqual(out.stayed, []);
      }
    });

test('19H2: a document 900 ms behind, the most the second bears: still one pane asked for (the key’s pane is blank for longer than two seconds: that is the lag’s)', async () => {
  for (const what of ['reloads', 'restarts'])
    for (const after of [20, 250, 700, 950]) {
      const out = await play({ keys: [1000], docLag: 900, pre: 1, does: [{ at: 1000 + after, what }], held, until: 9000 });
      assert.deepEqual([splits(out).length, out.places, out.got.length, out.stayed.length], [1, [1], 1, 0], `${what} ${after} ms after the key`);
      assert.deepEqual(out.problems.filter(p => !p.startsWith('(c)')), []);
    }
});

test("19H2: a key in the module's first second (the mod's files just saved): its pane waits that second out, then is replaced, once", async () => {
  for (const at of [3050, 3400, 3900]) {
    const sc = { keys: [at], pre: 1, does: [{ at: 3000, what: 'reloads' }], held, until: 9000 };
    const out = await play(sc);
    oncePerKey(assert, out, sc, `a key ${at - 3000} ms after the mod's files were saved`);
    const [ask] = splits(out);
    assert.equal(splits(out).length, 1);
    assert.ok(ask.at >= 4000 && ask.at < 4200, `asked for a second after the module was loaded (${ask.at})`);
  }
});

test('19H2: a key later than that is asked for at the first document that has its pane, as before', async () => {
  const sc = { keys: [5000], pre: 1, does: [{ at: 3000, what: 'reloads' }], held, until: 9000 };
  const out = await play(sc);
  oncePerKey(assert, out, sc, 'a key two seconds after');
  assert.ok(splits(out)[0].at < 5150, `asked for within the document's lag and a read (${splits(out)[0].at})`);
});

test("19H2: a pane left with none in its place (no split was on its way) is replaced a second after the module was loaded", async () => {
  const sc = { left: ['A'], keys: [], pre: 1, held, until: 6000 };
  const out = await play(sc);
  oncePerKey(assert, out, sc, 'a pane left over');
  assert.ok(splits(out)[0].at >= 1000 && splits(out)[0].at < 1200, `${splits(out)[0].at}`);
});
