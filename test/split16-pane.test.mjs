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

// 18T14: why the two trade places before the key's pane is closed. The room of a pane
// that closes goes to the pane before it: closed without the trade, the key's pane
// would leave its half to the pane he was in, and the pane asked for a quarter.
test('the pane in its place ends with the room the key’s pane had: half of the pane he was in, wherever in the tab that pane stands; without the trade it would be left a quarter', async () => {
  const beside = await run({ keys: [1500] });
  assert.deepEqual(beside.problems, []);
  assert.deepEqual(beside.room, { pT: 0.5, p2: 0.5, pU: 1 });
  // The terminal, two panes with a slot (a quarter each), and a key in the first of them.
  const sc = { keys: [1500], pre: 2, does: [{ at: 1400, what: w => w.goes('p1') }] };
  const middle = await run(sc);
  asAsked(assert, middle, sc, 'a key in the middle of the tab');
  assert.deepEqual(middle.layout.A, ['pT', 'p1', 'p4', 'p2']);
  assert.deepEqual(middle.room, { pT: 0.5, p1: 0.125, p4: 0.125, p2: 0.25, pU: 1 });
  // (What the app does where it is asked for no trade: the stub has the room go as seen live.)
  const untraded = await run({ keys: [1500], fail: { swap: 'deaf' } });
  assert.deepEqual(untraded.problems, []);
  assert.deepEqual([untraded.layout.A, untraded.room], [['pT', 'p2'], { pT: 0.75, p2: 0.25, pU: 1 }]);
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

test('born beside one of two native panes of a tab: the conversation of the one that has the keyboard, or of the one that knows its name; where neither says, where the pane the app names was made', async () => {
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
  // Neither copy says: the app still names the pane he is in, and the document has
  // the folder and the machine that pane was made with. (24A21 turned this: it was
  // the folder of the tab's terminal on the space's machine, as for a pane whose copy
  // was made anew a moment before the key and cannot say its folder yet.)
  assert.deepEqual(await folderBeside({ pre }, scene((w, one) => goes(w, one))), ['/one', 'far']);
});

// -- what cannot be done ---------------------------------------------------------------------------
// A pane made with `new` never holds a conversation. While it cannot be replaced it says
// so, two seconds after its copy was made, and it is tried again 4, 8, 16, 32 and 60 s
// after that copy was made: then no more, and nothing is read any more.

const YET = 'The new conversation could not be opened yet';
const NOT = 'The new conversation could not be opened';
const AGAIN = 'Trying again.';
// What the first pane says in a frame now, and how often the document was read so far.
const looks = seen => w => {
  const [p] = w.P;
  seen.push([texts(p.copy.run(() => p.v.render(p.cx))), w.reads()]);
};
// Each ask of the app, with how many seconds after the key (at 1500) it came.
const asked = out => out.asks.map(a => [a.name.slice(5), Math.round((a.at - 1500) / 1000)]);
const nothingBegun = pane =>
  assert.deepEqual(
    [pane.v.began, pane.v.ready, pane.v.session, pane.v.composer, pane.v.fresh === null, tabRecord('A')],
    [false, false, null, null, false, null]
  );

// (25A7: a split "refused" by a `run` that threw had a line of its own, "the app refused
// the split". The app answers a mod's `run` nothing: what it refuses is not done, and
// the document says so a second later.)
for (const [how, why] of [['deaf', 'the app made no pane for it']])
  test(`the split ${how === 'throw' ? 'is refused' : 'makes no pane, with no word from the app'}: the pane is not closed and begins nothing; two seconds after it was made it says that the new conversation could not be opened yet, and why; the app is asked again five times in the first minute, each time for another slot in the same folder; then the pane says what he can do, and nothing is read any more`, async () => {
    const seen = [];
    const out = await run({
      keys: [1500],
      fail: { split: how },
      until: 70000,
      does: [3480, 3560, 61400, 64000, 69900].map(at => ({ at, what: looks(seen) })),
    });
    assert.deepEqual(out.problems, []);
    assert.deepEqual(
      asked(out),
      [0, 4, 8, 16, 32, 60].map(s => ['split', s]),
      'no close, no trade'
    );
    const props = named(out, 'pane.split').map(a => a.props);
    assert.equal(new Set(props.map(x => x.slot)).size, 6);
    assert.deepEqual(new Set(props.map(x => `${x.cwd} ${x.from}`)), new Set(['/term p1']));
    const said = seen.map(([texts]) => texts);
    assert.deepEqual(said, [
      [],
      [`${YET}: ${why}.`, AGAIN],
      // (The last try is under way, or just failed.)
      [`${YET}: ${why}.`, AGAIN],
      [`${NOT}: ${why}.`, SPARE],
      [`${NOT}: ${why}.`, SPARE],
    ]);
    assert.equal(seen[3][1], seen[4][1], 'no read after the last try');
    const [pane] = out.stayed;
    nothingBegun(pane);
    assert.equal(pane.line, 'spare');
    assert.equal(pane.blank <= 2060, true, `blank for ${pane.blank} ms`);
  });

test('the close fails: the old copy begins no conversation; the places are traded once; a second later the pane says that it can be closed; the app is asked again to close it five times in the first minute, then no more', async () => {
  const seen = [];
  const out = await run({
    keys: [1500],
    fail: { close: 'deaf' },
    until: 70000,
    does: [3480, 3560, 64000, 69900].map(at => ({ at, what: looks(seen) })),
  });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(asked(out), [
    ['split', 0],
    // (A second trade would put this pane back.)
    ['swap', 0],
    ...[0, 4, 8, 16, 32, 60].map(s => ['close', s]),
  ]);
  assert.deepEqual(named(out, 'pane.close'), Array(6).fill({ pane: 'p1' }));
  assert.deepEqual(
    seen.map(([texts]) => texts),
    [[], [LEFT], [LEFT], [LEFT]]
  );
  assert.equal(seen[2][1], seen[3][1], 'no read after the last try');
  const [pane] = out.stayed;
  assert.deepEqual([pane.v.began, pane.v.session, tabRecord('A')], [false, null, null]);
});

for (const how of ['throw', 'deaf'])
  test(`the document cannot be read (${how === 'throw' ? 'herdr-core says no' : 'no answer'}): the pane says so two seconds after it was made, alone in its tab or beside the tab’s own pane; it begins nothing, and nothing is asked of the app; the document is asked for five more times in the first minute, then no more`, async () => {
    for (const first of [false, true]) {
      const what = `${how}${first ? ', beside the tab’s pane' : ''}`;
      const seen = [];
      const out = await run({
        keys: [1500],
        first,
        unread: [0, 200000, how],
        until: 70000,
        does: [3480, 3560, 64000, 69900].map(at => ({
          at,
          what: w => {
            const p = w.P.find(x => x.kind === 'new');
            seen.push([texts(p.copy.run(() => p.v.render(p.cx))), w.reads()]);
          },
        })),
      });
      assert.deepEqual([out.problems, out.asks], [[], []], what);
      const why = "the app's layout could not be read";
      assert.deepEqual(
        seen.map(([texts]) => texts),
        [[], [`${YET}: ${why}.`, AGAIN], [`${NOT}: ${why}.`, SPARE], [`${NOT}: ${why}.`, SPARE]],
        what
      );
      // (In its first two seconds every 60 ms where the core says no, every half second
      // where it says nothing; then five times. Beside the tab's own pane, that pane's
      // asks of which pane it is are among the reads, main.js `whoAmI`: five more in
      // its first minute where the core says no; where it says nothing each is out for
      // its 24 seconds, and two begin in that time.)
      const own = first ? (how === 'throw' ? 5 : 2) : 0;
      assert.equal(seen[2][1] - seen[0][1], (how === 'throw' ? 6 : 5) + own, what);
      assert.equal(seen[2][1], seen[3][1], `${what}: no read after the last try`);
      const [pane] = out.stayed;
      assert.deepEqual(
        [pane.line, pane.v.began, pane.v.ready, pane.v.session, pane.v.composer],
        ['spare', false, false, null, null],
        what
      );
      if (!first) assert.equal(tabRecord('A'), null, what);
    }
  });

test('the document can be read again: the pane that waited is replaced at the next try, once, as if the key had just been pressed', async () => {
  for (const how of ['throw', 'deaf']) {
    // (Unread until 7.5 s after the key: the tries 4 s after it find nothing, the one 8 s after it does.)
    const sc = { keys: [1500], unread: [0, 9000, how] };
    const out = await run({ ...sc, until: 12000 });
    asAsked(assert, out, sc, how);
    assert.deepEqual(asked(out).map(([, s]) => s), [8, 8, 8], how);
    assert.deepEqual(named(out, 'pane.split')[0].props.cwd, '/term', how);
  }
});

test('asked for again, the pane is for the folder and the machine the first ask was for: where he was at the key', async () => {
  const out = await run({
    keys: [1600],
    first: true,
    fail: { split: 'throw' },
    until: 7000,
    does: [
      {
        at: 1590,
        what: w => {
          const [first] = w.P;
          first.v.session.state.session.cwd = '/conv/now';
          elsewhere();
          w.focus(first.id);
        },
      },
      // (He goes back to the terminal: where a tab's first pane would start.)
      { at: 3000, what: w => w.focus('pT') },
    ],
  });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(
    named(out, 'pane.split').map(a => [a.props.cwd, a.props.machine, a.props.from]),
    Array(2).fill(['/conv/now', null, 'p2'])
  );
});

test('the app closes neither the first key’s pane nor makes a pane for the second: no copy knows which of the two its pane is, so neither says that it can be closed; he closes one of them, and the one that is left says what it is', async () => {
  const lines = [];
  const look = w => lines.push(w.alive().filter(p => p.kind === 'new').map(p => [p.id, texts(p.copy.run(() => p.v.render(p.cx)))[0]]));
  const out = await run({
    keys: [1500, 1900],
    fail: { close: 'deaf' },
    until: 13000,
    does: [
      { at: 1700, what: w => (w.sc.fail = { close: 'deaf', split: 'deaf' }) },
      { at: 4500, what: look },
      { at: 5000, what: w => w.closes('p3') },
      // (By the next document: the try eight seconds after the first key.)
      { at: 10000, what: look },
    ],
  });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(lines, [
    [
      ['p1', `${YET}: the app made no pane for it.`],
      ['p3', `${YET}: the app made no pane for it.`],
    ],
    [['p1', LEFT]],
  ]);
  assert.deepEqual([...new Set(out.asks.map(a => `${a.name.slice(5)} ${a.args.pane}`))], ['split p1', 'swap p1', 'close p1', 'split p3']);
});

test('he closes the pane in its place while the app has not closed the old one: the old one is a pane to replace as any, and at its next try a pane is asked for once more', async () => {
  const out = await run({
    keys: [1500],
    fail: { close: 'deaf' },
    until: 11000,
    does: [{ at: 6000, what: w => w.closes('p2') }],
  });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(
    asked(out),
    [
      ['split', 0],
      ['swap', 0],
      ['close', 0],
      ['close', 4],
      // (Eight seconds after the key. The pane asked for stands behind it: they trade.)
      ['split', 8],
      ['swap', 8],
      ['close', 8],
    ]
  );
  const [place] = out.got;
  assert.deepEqual([place.id, place.props.from, place.props.cwd], ['p3', 'p1', '/term']);
});

test('a pane made with `new` and a fixture shows the fixture from the start (main.js `init`): it is no pane to replace, whatever key is pressed beside it', async () => {
  const sc = { keys: [1500], pre: [{ new: true, fixture: '/f.jsonl' }] };
  const out = await run({ ...sc, until: 5000 });
  assert.deepEqual(out.problems, []);
  assert.deepEqual(
    out.asks.map(a => `${a.name.slice(5)} ${a.args.pane}`),
    ['split p2', 'swap p2', 'close p2']
  );
  const [shown] = out.open;
  assert.deepEqual([shown.id, shown.v.began, shown.v.fresh], ['p1', true, null]);
});
