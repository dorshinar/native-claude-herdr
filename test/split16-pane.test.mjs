// tools/test.sh node test/split16-pane.test.mjs
// FB5: a pane a split key made in a tab (`pane.split { direction, mod, props: { new: true } }`)
// is a conversation of its own (mod/newpane.js, mod/main.js `init`). The copy made with
// `new` begins nothing: the pane is replaced by a pane with a slot, a folder and a machine
// spelled out, which the mod asks for by what the machine's layout document says.
// The app here is test/stubs/splits.mjs: its layout, the document of it, its list of
// panes and its commands are one model, with the real pane in it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { elsewhere, holdClock } from './stubs/pane.mjs';
import { ids, texts } from './stubs/tree.mjs';

const held = holdClock();
const { LEFT, MADE_UP, SPARE, asAsked, play } = await import('./stubs/splits.mjs');
const { tabRecord } = await import('../mod/kept.js');

const run = sc => play({ held, until: 4000, ...sc });
const named = (out, name) => out.asks.filter(a => a.name === name).map(a => a.args);

test('a pane born of a split key is replaced once: a pane with a made-up slot, the folder of the terminal he was in, the machine of the space and the id of the pane it replaces; the two trade places, then the key’s pane is closed; its copy begins nothing', async () => {
  const sc = { keys: [1500], machine: 'far' };
  let began = null;
  const out = await run({
    ...sc,
    // (Just before its pane goes.)
    does: [{ at: 1550, what: w => (began = [w.P[0].v.began, w.P[0].v.ready, w.P[0].v.slot, w.P[0].v.session, tabRecord('A')]) }],
  });
  asAsked(assert, out, sc, 'one key');
  const [split] = named(out, 'pane.split');
  const { props, ...rest } = split;
  assert.deepEqual(rest, { pane: 'p1', direction: 'right', mod: 'my-claude' });
  assert.match(props.slot, MADE_UP);
  assert.deepEqual(props, { slot: props.slot, cwd: '/term', machine: 'far', from: 'p1' });
  assert.deepEqual(
    out.asks.map(a => [a.name, a.args.pane, a.args.target]),
    [
      ['pane.split', 'p1', undefined],
      ['pane.swap', 'p1', 'p2'],
      ['pane.close', 'p1', undefined],
    ]
  );
  // (The new pane has the place the key's pane had.)
  assert.deepEqual(out.layout.A, ['pT', 'p2']);
  assert.deepEqual(began, [false, false, null, null, null]);
  assert.equal(out.P[0].began, false);
});

test('while it waits it draws a plain empty pane, and looks for no tab: no spinner, no word, no conversation begun by a frame', async () => {
  const seen = [];
  const look = w => {
    const [p] = w.P;
    const root = p.copy.run(() => p.v.render(p.cx));
    seen.push([ids(root), texts(root), p.v.began]);
  };
  // (A frame of a pane without props starts a look for its tab 120 ms later.)
  await run({
    keys: [1500],
    fail: { split: 'deaf' },
    does: [
      { at: 1501, what: look },
      { at: 1700, what: look },
      { at: 3400, what: look },
    ],
  });
  assert.deepEqual(seen, Array(3).fill([['mc-new'], [], false]));
});

test('the pane in its place starts as any pane with a slot of its own (what it replaced, kept in its props, changes nothing); a pane made with a slot and `new` is no pane to replace', async () => {
  const sc = { keys: [1500], pre: [{ slot: 'own', cwd: '/own', new: true }] };
  const out = await run(sc);
  asAsked(assert, out, sc, 'one key beside a pane with a slot and `new`');
  const [{ props }] = named(out, 'pane.split');
  const [place] = out.got;
  assert.deepEqual(
    [place.v.fresh, place.v.began, place.v.ownSlot, place.v.slot, place.v.p.cwd],
    [null, true, true, props.slot, '/term']
  );
  const [own] = out.open.filter(p => p.how === 'start');
  assert.deepEqual([own.v.fresh, own.v.slot ?? own.props.slot], [null, 'own']);
  assert.equal(tabRecord('A'), null, 'the tab has no record: the panes go by their slots');
});

test('the other props it was made with go along to the pane in its place, without `new`; a folder and a machine among them come first', async () => {
  const given = { opts: { model: 'haiku' }, font: 'Inter', agent: false };
  const out = await run({ keys: [1500], given, machine: 'far' });
  const [{ props }] = named(out, 'pane.split');
  assert.deepEqual(props, { ...given, slot: props.slot, cwd: '/term', machine: 'far', from: 'p1' });
  const own = await run({ keys: [1500], given: { cwd: '/named', machine: 'box' }, machine: 'far' });
  const [{ props: named_ }] = named(own, 'pane.split');
  assert.deepEqual(named_, { cwd: '/named', machine: 'box', slot: named_.slot, from: 'p1' });
});

test('the app names no pane he was in when the copy is made: the document names the pane all the same, and it is replaced', async () => {
  const sc = { keys: [1500] };
  const out = await run({
    ...sc,
    does: [
      {
        at: 1499,
        what: () => {
          globalThis.__panes[0].focused = false;
          globalThis.__focused = undefined;
        },
      },
    ],
  });
  asAsked(assert, out, sc, 'no pane named');
});

// -- where it starts when he was in a native pane ---------------------------------------------------

// The folder and the machine a pane born at 1600 is given, `before` it having set the scene.
const folderBeside = async (sc, before) => {
  const out = await run({ ...sc, keys: [1600], does: [{ at: 1590, what: before }] });
  const { props } = named(out, 'pane.split')[0];
  return [props.cwd, props.machine];
};
// He goes to a pane: the app's word, and where a key's pane is split off.
const goes = (w, p) => w.focus(p.id);

test("born beside the tab's only native pane: that conversation's folder as it is now, on that conversation's machine", async () => {
  assert.deepEqual(
    await folderBeside({ first: true }, w => {
      const [first] = w.P;
      assert.match(first.v.slot, MADE_UP);
      // (Without props it started in the terminal's folder; Claude went elsewhere since.)
      assert.equal(first.v.cwd, '/term');
      first.v.session.state.session.cwd = '/conv/now';
      elsewhere();
      goes(w, first);
    }),
    ['/conv/now', null]
  );
});

test('born beside one of two native panes of a tab: the conversation of the one that has the keyboard, or of the one that knows its name; where neither says, as a first pane starts', async () => {
  const pre = [
    { slot: 'one', cwd: '/one', machine: 'far' },
    { slot: 'two', cwd: '/two' },
  ];
  const scene = set => w => {
    const [one, two] = w.P;
    // (Each learned its tab when it was first drawn there: main.js `learnTab`.)
    one.v.p.tab = 'A';
    two.v.p.tab = 'A';
    one.v.keyboard.paneId = null;
    two.v.keyboard.paneId = null;
    elsewhere();
    set(w, one, two);
  };
  // The keyboard is in the first one's box, and the app's word is on its pane.
  assert.deepEqual(
    await folderBeside(
      { pre },
      scene((w, one) => {
        goes(w, one);
        one.v.composer.focus();
      })
    ),
    ['/one', 'far']
  );
  // In the second one's, which has not learned its tab yet (it was just made).
  assert.deepEqual(
    await folderBeside(
      { pre },
      scene((w, one, two) => {
        two.v.p.tab = null;
        goes(w, two);
        two.v.composer.focus();
      })
    ),
    ['/two', null]
  );
  // In no place of either (a text of the conversation was clicked): the pane that
  // was pressed knows its name (keyboard.js `pressed`).
  assert.deepEqual(
    await folderBeside(
      { pre },
      scene((w, one) => {
        goes(w, one);
        one.v.keyboard.paneId = one.id;
      })
    ),
    ['/one', 'far']
  );
  // Neither says: the folder of the tab's terminal, on the space's machine.
  assert.deepEqual(await folderBeside({ pre }, scene((w, one) => goes(w, one))), ['/term', null]);
});

// -- what cannot be done ---------------------------------------------------------------------------

for (const how of ['throw', 'deaf'])
  test(`the split ${how === 'throw' ? 'is refused' : 'makes no pane, with no word from the app'}: the pane is not closed; two seconds after it was made it goes on by its tab`, async () => {
    let early = null;
    const out = await run({
      keys: [1500],
      fail: { split: how },
      until: 5000,
      does: [{ at: 3480, what: w => (early = [w.P[0].v.fresh !== null, w.P[0].v.began]) }],
    });
    assert.deepEqual(out.problems, []);
    assert.deepEqual(
      out.asks.map(a => a.name),
      ['pane.split'],
      'asked once, and no close'
    );
    assert.deepEqual(early, [true, false]);
    const [pane] = out.stayed;
    assert.match(pane.v.slot, MADE_UP);
    assert.equal(pane.v.began, true);
    assert.equal(pane.blank <= 2060, true, `blank for ${pane.blank} ms`);
  });

test('the close fails: the old copy begins no conversation; the app is asked three times in all, the places are traded once, and the pane says that it can be closed', async () => {
  const out = await run({ keys: [1500], fail: { close: 'deaf' }, until: 9000 });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(named(out, 'pane.close'), Array(3).fill({ pane: 'p1' }));
  assert.equal(named(out, 'pane.split').length, 1);
  // (A second trade would put this pane back.)
  assert.equal(named(out, 'pane.swap').length, 1);
  const [pane] = out.stayed;
  assert.deepEqual(texts(pane.copy.run(() => pane.v.render(pane.cx))), [LEFT]);
  assert.deepEqual([pane.v.began, pane.v.session, tabRecord('A')], [false, null, null]);
  // (Nothing is read any more once the app was asked for the last time.)
  const idle = await run({ keys: [1500], fail: { close: 'deaf' }, until: 30000 });
  assert.equal(idle.reads < 120, true, `${idle.reads} reads`);
});

test('the document cannot be read for two seconds: the pane goes on by its tab, or says that it has no conversation of its own where another pane already shows the tab’s; nothing is asked of the app', async () => {
  for (const how of ['throw', 'deaf']) {
    const alone = await run({ keys: [1500], unread: [0, 9000, how], until: 5000 });
    assert.deepEqual([alone.problems, alone.asks], [[], []], how);
    assert.deepEqual([alone.stayed[0].line, alone.stayed[0].v.began], [null, true], how);
    const beside = await run({ keys: [1500], first: true, unread: [0, 9000, how], until: 5000 });
    assert.deepEqual([beside.problems, beside.asks], [[], []], how);
    const [pane] = beside.stayed;
    assert.deepEqual([pane.line, pane.v.began, pane.v.session], ['spare', false, null], how);
    assert.deepEqual(texts(pane.copy.run(() => pane.v.render(pane.cx))), [SPARE]);
  }
});
