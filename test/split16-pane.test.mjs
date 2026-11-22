// tools/test.sh node test/split16-pane.test.mjs
// FB5: a pane a split key made in a tab (`pane.split { direction, mod, props: { new: true } }`)
// is a conversation of its own (mod/newpane.js, mod/main.js `init`). The copy made with
// `new` begins nothing: it finds its own pane among the ones the app lists, and replaces
// itself by a pane with a slot, a folder and a machine spelled out.
// The app here is as it was seen live: a pane is not listed while its copy's `init`
// runs, the pane the person was in still has the keyboard then, and the new one is listed
// and focused a moment later; `run` is a stand-in that lists what a split makes and
// takes away what a close closes.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, elsewhere, holdClock } from './stubs/pane.mjs';
import { ids, texts } from './stubs/tree.mjs';

holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { tabRecord } = await import('../mod/kept.js');
const { forgetAll } = await import('../mod/agent.js');
const { FIND_MS, bornAnew, findSelf, whichIsMine } =
  await import('../mod/newpane.js');

const MADE_UP = /^p[0-9a-f]{12}$/;
const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};

// -- which pane a copy is: the decision alone -------------------------------------------------------

const pane = (name, focused = false) => ({ pane: name, focused });

test('which of the listed panes a copy made with `new` is: the one pane that was not listed at its `init`; of two births the one born last has the keyboard; nothing is guessed', () => {
  const rows = [
    // [what it says, { base, now, taken, births, last }, the pane or null]
    ['not listed yet', { base: ['a'], now: [pane('a', true)] }, null],
    [
      'one pane appeared',
      { base: ['a'], now: [pane('a'), pane('n', true)] },
      'n',
    ],
    [
      'one appeared, the keyboard elsewhere',
      { base: ['a'], now: [pane('a', true), pane('n')] },
      'n',
    ],
    ['the first pane of the mod', { base: [], now: [pane('n', true)] }, 'n'],
    [
      'listed at its `init` (the app made every copy anew)',
      { base: ['a', 'n'], now: [pane('a'), pane('n', true)] },
      null,
    ],
    // More appeared than were born: one of them is nobody's birth, and which is not said.
    [
      'several appeared, one focused',
      { base: ['a'], now: [pane('a'), pane('m'), pane('n', true)] },
      null,
    ],
    [
      'several appeared, none focused',
      { base: ['a'], now: [pane('a', true), pane('m'), pane('n')] },
      null,
    ],
    [
      'several appeared, two called focused',
      { base: [], now: [pane('m', true), pane('n', true)] },
      null,
    ],
    [
      "another copy's pane is not this one's",
      { base: [], now: [pane('m', true), pane('n')], taken: ['m'] },
      'n',
    ],
    // Two births at once: the one pane that is listed may be either's.
    [
      'two births, one pane listed',
      { base: [], now: [pane('m', true)], births: 2 },
      null,
    ],
    [
      'two births, one pane listed (the elder asks)',
      { base: [], now: [pane('m', true)], births: 2, last: false },
      null,
    ],
    [
      'two births, both listed: the last has the keyboard',
      { base: [], now: [pane('m'), pane('n', true)], births: 2 },
      'n',
    ],
    [
      'two births, both listed: the elder is the other',
      { base: [], now: [pane('m'), pane('n', true)], births: 2, last: false },
      'm',
    ],
    [
      'two births, both listed, both called focused',
      { base: [], now: [pane('m', true), pane('n', true)], births: 2 },
      null,
    ],
    [
      'two births, three panes appeared',
      { base: [], now: [pane('l'), pane('m'), pane('n', true)], births: 2 },
      null,
    ],
    [
      'two births, both listed, the keyboard elsewhere',
      { base: [], now: [pane('m'), pane('n')], births: 2 },
      null,
    ],
    [
      'three births: the last has the keyboard',
      { base: [], now: [pane('l'), pane('m'), pane('n', true)], births: 3 },
      'n',
    ],
    [
      'three births: of the two others nothing says which is which',
      {
        base: [],
        now: [pane('l'), pane('m'), pane('n', true)],
        births: 3,
        last: false,
      },
      null,
    ],
  ];
  for (const [what, seen, mine] of rows)
    assert.equal(whichIsMine(seen), mine, what);
});

test('a copy that looks for its pane: "me" when it can be told, "wait" until two seconds are over, then "give up"', () => {
  const found = { base: ['a'], now: [pane('a'), pane('n', true)] };
  const listed = { base: ['a', 'n'], now: [pane('a'), pane('n', true)] };
  assert.equal(FIND_MS, 2000);
  assert.deepEqual(findSelf({ ...found, waited: 20 }), { is: 'me', pane: 'n' });
  // (Found at its last look: found.)
  assert.deepEqual(findSelf({ ...found, waited: 2000 }), {
    is: 'me',
    pane: 'n',
  });
  assert.deepEqual(findSelf({ ...listed, waited: 0 }), { is: 'wait' });
  assert.deepEqual(findSelf({ ...listed, waited: 1980 }), { is: 'wait' });
  assert.deepEqual(findSelf({ ...listed, waited: 2000 }), { is: 'give up' });
  assert.deepEqual(findSelf({ ...listed, waited: 300, limit: 300 }), {
    is: 'give up',
  });
});

// -- the copy's way, in an app --------------------------------------------------------------------

// An app that keeps things, with one space (folder "/space") of one tab "A", in it a
// terminal "pT" in "/term" that has the keyboard, and nobody on the far side.
//   app.key(props)       a split key: { v, cx, pane, listed(), passes(ms), draw() }: the
//                        copy the app makes, whose pane the app lists at `listed()`
//   app.pane(props, id)  a pane that runs, listed and with the keyboard
//   app.asked(name)      what the mod asked the app to run by that name, in order
//   app.refused / app.deaf   the commands the app throws at / does nothing about
function world({ machine = null } = {}) {
  const far = farSide();
  const app = appKeeps();
  const made = [];
  let count = 0;
  bornAnew();
  app.far = far;
  app.ran = [];
  app.refused = new Set();
  app.deaf = new Set();
  app.asked = name =>
    app.ran.filter(([n]) => n === name).map(([, args]) => args);
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/space',
      ...(machine ? { machine } : {}),
      tabs: [{ id: 'A', active: true }],
    },
  ];
  globalThis.__panes = [
    { pane: 'pT', terminal: 't1', tab: 'A', cwd: '/term', focused: true },
  ];
  globalThis.__focused = { space: 'sp', tab: 'A', pane: 'pT', terminal: 't1' };
  globalThis.__terminals = [{ address: 't1', state: 'live', labels: {} }];
  globalThis.__shared = {};
  // The app lists a pane of the mod: it has the keyboard from then on.
  app.list = (name, tab = 'A') => {
    for (const other of globalThis.__panes) other.focused = false;
    globalThis.__panes.push({
      pane: name,
      mod: 'my-claude',
      tab,
      focused: true,
    });
    globalThis.__focused = { space: 'sp', tab, pane: name, terminal: null };
  };
  // The person goes to a pane.
  app.goes = name => {
    for (const other of globalThis.__panes) other.focused = other.pane === name;
    const at = globalThis.__panes.find(x => x.pane === name);
    globalThis.__focused = {
      space: 'sp',
      tab: at.tab,
      pane: name,
      terminal: at.terminal ?? null,
    };
  };
  globalThis.__ran = {
    push([name, args = {}]) {
      app.ran.push([name, args]);
      if (app.refused.has(name)) throw new Error(`${name}: refused`);
      if (app.deaf.has(name)) return;
      if (name === 'pane.split')
        app.list(
          `p${(count += 1)}`,
          globalThis.__panes.find(x => x.pane === args.pane)?.tab
        );
      if (name === 'pane.close')
        globalThis.__panes = globalThis.__panes.filter(
          x => x.pane !== args.pane
        );
    },
  };
  const copyOf = props => {
    const copy = app.copy(props);
    const cx = context();
    cx.started = true;
    const v = new MyClaude();
    made.push(v);
    globalThis.__props = props ?? undefined;
    copy.run(() => v.init({}, cx));
    return { v, cx, copy };
  };
  app.key = (props = { new: true }, { listed = false } = {}) => {
    const name = `p${(count += 1)}`;
    if (listed) app.list(name);
    const { v, cx, copy } = copyOf(props);
    return {
      v,
      cx,
      copy,
      pane: name,
      listed: () => app.list(name),
      passes: ms => copy.run(() => cx.elapse(ms)),
      draw: () => copy.run(() => v.render(cx)),
    };
  };
  // As far as a pane gets by itself once it is drawn (a pane without a slot looks for
  // its tab a moment after its frame).
  app.starts = async ({ v, cx, copy }) => {
    copy.run(() => {
      v.render(cx);
      cx.elapse(120);
    });
    await app.settled();
    await turns();
    return v;
  };
  app.pane = async (props, name, tab = 'A') => {
    if (!globalThis.__panes.some(x => x.pane === name)) app.list(name, tab);
    const made = copyOf(props);
    await app.starts(made);
    return made.v;
  };
  // What the first copy must not have begun: a conversation, a daemon, a record.
  app.beganNothing = v => {
    assert.deepEqual(
      [v.began, v.ready, v.slot, v.session],
      [false, false, null, null]
    );
    assert.deepEqual(far.asked, [], 'nothing was asked of the far side');
    assert.deepEqual(app.names(), [], 'no file was kept');
    assert.equal(tabRecord('A'), null, 'no record of the tab was written');
  };
  app.over = () => {
    // (Every copy is gone with the app: none is left among the mod's open panes.)
    for (const v of made.splice(0)) {
      v.session?.close();
      v.keyboard.close();
    }
    forgetAll();
    bornAnew();
    elsewhere();
    app.restart();
    app.end();
    for (const name of [
      '__panes',
      '__spaces',
      '__shared',
      '__props',
      '__terminals',
      '__focused',
      '__ran',
    ])
      globalThis[name] = undefined;
  };
  return app;
}

test('a pane born of a split key, listed a moment later, replaces itself once: a pane with a made-up slot, the folder of the terminal he was in and the machine of the space, then its own pane closed; it begins nothing itself', () => {
  const app = world({ machine: 'far' });
  try {
    const born = app.key();
    // Not listed yet: it waits, and asks the app for nothing.
    born.passes(60);
    assert.deepEqual(app.ran, []);
    born.listed();
    born.passes(20);
    const splits = app.asked('pane.split');
    assert.equal(splits.length, 1);
    const { props, ...split } = splits[0];
    assert.deepEqual(split, {
      pane: born.pane,
      direction: 'right',
      mod: 'my-claude',
    });
    assert.match(props.slot, MADE_UP);
    assert.deepEqual(props, { slot: props.slot, cwd: '/term', machine: 'far' });
    // (The app lists the pane in its place: only then does it go.)
    assert.deepEqual(app.asked('pane.close'), []);
    born.passes(20);
    assert.deepEqual(app.asked('pane.close'), [{ pane: born.pane }]);
    // (Seen live: the room of a pane that closes goes to the pane before it, and the new
    // pane stands after this one: the two trade places first, or the new pane is left
    // with half the room.)
    assert.deepEqual(
      app.ran.map(([name]) => name),
      ['pane.split', 'pane.swap', 'pane.close']
    );
    assert.deepEqual(app.asked('pane.swap'), [
      { pane: born.pane, target: globalThis.__panes.at(-1).pane },
    ]);
    app.beganNothing(born.v);
    // While it does that it speaks for the stand-ins of panes that do not run, as any
    // copy that has not started (agent.js `Caretaker`).
    assert.equal(born.v.care?.closed, false);
  } finally {
    app.over();
  }
});

test('while it looks for its pane it draws a plain empty pane, and looks for no tab: no spinner, no word, no conversation begun by a frame', () => {
  const app = world();
  try {
    const born = app.key();
    const root = born.draw();
    assert.deepEqual(ids(root), ['mc-new']);
    assert.deepEqual(texts(root), []);
    born.listed();
    // (A frame of a pane without props starts a look for its tab 120 ms later.)
    app.deaf.add('pane.split');
    born.passes(140);
    assert.equal(born.v.began, false);
    assert.deepEqual(ids(born.draw()), ['mc-new']);
  } finally {
    app.over();
  }
});

test('the pane in its place starts as any pane with a slot of its own, at once and at every later start of the app; a slot comes before `new`', async () => {
  const app = world();
  try {
    const born = app.key();
    born.listed();
    born.passes(40);
    const [{ props }] = app.asked('pane.split');
    const [place] = globalThis.__panes.filter(x => x.mod === 'my-claude');
    assert.deepEqual(
      globalThis.__panes.map(x => x.pane),
      ['pT', place.pane]
    );
    const ran = app.ran.length;
    const runs = async given => {
      const v = await app.pane(given, place.pane);
      assert.deepEqual(
        [v.fresh, v.ready, v.slot, v.p.cwd],
        [null, true, props.slot, '/term']
      );
      assert.deepEqual([v.ownSlot, v.session.slot, v.session.cwd], [true, props.slot, '/term']);
      v.session.close();
    };
    await runs(props);
    // The mod's files are saved, the app starts again: the copy is made anew with the
    // same props and finds its pane listed. Nothing changes.
    app.restart();
    bornAnew();
    await runs(props);
    await runs({ ...props, new: true });
    assert.equal(app.ran.length, ran, 'the app was asked for nothing more');
    assert.equal(
      tabRecord('A'),
      null,
      'and the tab has no record: the pane goes by its slot'
    );
  } finally {
    app.over();
  }
});

test('the other props it was given go along to the pane in its place, without `new`; a folder and a machine among them come first', () => {
  const app = world({ machine: 'far' });
  try {
    const given = {
      new: true,
      opts: { model: 'haiku' },
      font: 'Inter',
      agent: false,
    };
    const born = app.key(given);
    born.listed();
    born.passes(20);
    const [{ props }] = app.asked('pane.split');
    assert.deepEqual(props, {
      opts: { model: 'haiku' },
      font: 'Inter',
      agent: false,
      slot: props.slot,
      cwd: '/term',
      machine: 'far',
    });
    const named = app.key({ new: true, cwd: '/named', machine: 'box' });
    named.listed();
    named.passes(20);
    const [, { props: own }] = app.asked('pane.split');
    assert.deepEqual(own, { cwd: '/named', machine: 'box', slot: own.slot });
  } finally {
    app.over();
  }
});

test("a pane of the mod that appears in another tab at that moment is not this birth's: the new pane is in the tab he was in", () => {
  const app = world();
  try {
    const born = app.key();
    globalThis.__panes.push({ pane: 'pB', mod: 'my-claude', tab: 'B', focused: true });
    born.listed();
    globalThis.__panes.find(x => x.pane === 'pB').focused = true;
    born.passes(20);
    assert.deepEqual(
      app.asked('pane.split').map(s => s.pane),
      [born.pane]
    );
  } finally {
    app.over();
  }
});

test("more panes of the mod appear in the tab than were born (the app lists its panes after the copies were made): nothing is guessed, no pane is split or closed, and the pane goes on by its tab", async () => {
  const app = world();
  try {
    // The app brings back a pane made with `new` beside a pane with a conversation of
    // its own, and lists both after their copies were made: the other one has the keyboard.
    const born = app.key();
    born.listed();
    app.list('pOther');
    born.passes(1980);
    assert.deepEqual(ids(born.draw()), ['mc-new'], 'it looks on for its two seconds');
    born.passes(20);
    assert.deepEqual(app.ran, []);
    await byItsTab(app, born);
  } finally {
    app.over();
  }
});

test('the app names no pane he was in when the copy is made: no split of his, and the pane goes on by its tab at once', async () => {
  const app = world();
  try {
    globalThis.__panes[0].focused = false;
    globalThis.__focused = undefined;
    const born = app.key();
    born.listed();
    assert.deepEqual(ids(born.draw()), ['mc-new']);
    born.passes(20);
    assert.deepEqual(app.ran, []);
    await byItsTab(app, born);
  } finally {
    app.over();
  }
});

// -- where it starts when he was in a native pane ---------------------------------------------------

// The folder a pane born beside the focused pane is given.
const folderBeside = app => {
  const born = app.key();
  born.listed();
  born.passes(20);
  const { props } = app.asked('pane.split').at(-1);
  return [props.cwd, props.machine];
};

test("born beside the tab's only native pane: that conversation's folder as it is now, on that conversation's machine", async () => {
  const app = world();
  try {
    const first = await app.pane(null, 'pM');
    assert.match(first.slot, MADE_UP);
    // (Without props it started in the terminal's folder; Claude went elsewhere since.)
    assert.equal(first.cwd, '/term');
    first.session.state.session.cwd = '/conv/now';
    elsewhere();
    assert.deepEqual(folderBeside(app), ['/conv/now', null]);
  } finally {
    app.over();
  }
});

test('born beside one of two native panes of a tab: the conversation of the one that has the keyboard, or of the one that knows its name; where neither says, as a first pane starts', async () => {
  const app = world();
  try {
    const one = await app.pane(
      { slot: 'one', cwd: '/one', machine: 'far' },
      'pM'
    );
    const two = await app.pane({ slot: 'two', cwd: '/two' }, 'pN');
    // (Each learned its tab when it was first drawn there: main.js `learnTab`.)
    one.p.tab = 'A';
    two.p.tab = 'A';
    // The keyboard is in the first one's box, and the app's word is on its pane.
    app.goes('pM');
    one.composer.focus();
    assert.deepEqual(folderBeside(app), ['/one', 'far']);
    // In the second one's, which has not learned its tab yet (it was just made).
    two.p.tab = null;
    app.goes('pN');
    two.composer.focus();
    assert.deepEqual(folderBeside(app), ['/two', null]);
    two.p.tab = 'A';
    // In no place of either (a text of the conversation was clicked): the pane that
    // was pressed knows its name (keyboard.js `pressed`).
    elsewhere();
    app.goes('pM');
    one.keyboard.paneId = 'pM';
    assert.deepEqual(folderBeside(app), ['/one', 'far']);
    // Neither says: the folder of the tab's terminal, on the space's machine.
    one.keyboard.paneId = null;
    app.goes('pM');
    assert.deepEqual(folderBeside(app), ['/term', null]);
  } finally {
    app.over();
  }
});

// -- what cannot be done ---------------------------------------------------------------------------

// The pane goes on by its tab, as a pane opened without props.
const byItsTab = async (app, born) => {
  assert.equal(born.v.fresh, null);
  assert.deepEqual(ids(born.draw()), ['mc-starting']);
  born.passes(120);
  await app.settled();
  await turns();
  assert.match(born.v.slot, MADE_UP);
  assert.equal(tabRecord('A')?.slot, born.v.slot);
};

test('a copy with `new` that was listed at its `init` (the app brought back one whose replacement failed) never finds itself: two seconds, then it goes on by its tab', async () => {
  const app = world();
  try {
    const born = app.key({ new: true }, { listed: true });
    born.passes(1980);
    assert.notEqual(born.v.fresh, null);
    assert.equal(born.v.began, false);
    born.passes(20);
    assert.deepEqual(app.ran, []);
    await byItsTab(app, born);
    // …by the tab's record at the next start too: no conversation is made up each time.
    app.restart();
    bornAnew();
    const again = app.key({ new: true }, { listed: true });
    again.passes(2000);
    await app.starts(again);
    assert.equal(again.v.slot, born.v.slot);
    assert.deepEqual(app.ran, []);
  } finally {
    app.over();
  }
});

test('the split is refused: the pane is not closed, and goes on by its tab', async () => {
  const app = world();
  try {
    app.refused.add('pane.split');
    const born = app.key();
    born.listed();
    born.passes(20);
    assert.equal(app.asked('pane.split').length, 1);
    born.passes(3000);
    assert.equal(app.ran.length, 1, 'asked once, and no close');
    await byItsTab(app, born);
  } finally {
    app.over();
  }
});

test('the split makes no pane, with no word from the app: after a second the pane goes on by its tab, not closed', async () => {
  const app = world();
  try {
    app.deaf.add('pane.split');
    const born = app.key();
    born.listed();
    born.passes(20);
    born.passes(980);
    assert.notEqual(born.v.fresh, null);
    born.passes(20);
    assert.equal(app.ran.length, 1, 'asked once, and no close');
    await byItsTab(app, born);
  } finally {
    app.over();
  }
});

test('the close fails: the old copy begins no conversation; it asks three times in all and says that it can be closed', () => {
  const app = world();
  try {
    app.deaf.add('pane.close');
    const born = app.key();
    born.listed();
    born.passes(40);
    assert.equal(app.asked('pane.close').length, 1);
    assert.deepEqual(texts(born.draw()), []);
    born.passes(1000);
    assert.equal(app.asked('pane.close').length, 2);
    assert.deepEqual(texts(born.draw()), [
      'The new conversation is in the pane beside this one. This pane can be closed.',
    ]);
    born.passes(10000);
    assert.deepEqual(
      app.asked('pane.close'),
      Array(3).fill({ pane: born.pane })
    );
    assert.equal(app.asked('pane.split').length, 1);
    // (The places are traded once: a second trade would put this pane back.)
    assert.equal(app.asked('pane.swap').length, 1);
    assert.deepEqual(ids(born.draw()), ['mc-new']);
    app.beganNothing(born.v);
  } finally {
    app.over();
  }
});

test('a copy whose clock still runs after a close that took a pane away was not that pane: it goes on by its tab', async () => {
  const app = world();
  try {
    const born = app.key();
    born.listed();
    born.passes(40);
    assert.equal(
      globalThis.__panes.some(x => x.pane === born.pane),
      false
    );
    born.passes(1000);
    assert.equal(app.ran.length, 3);
    await byItsTab(app, born);
  } finally {
    app.over();
  }
});

// -- more than one ---------------------------------------------------------------------------------

test('two panes born one after the other in a tab are two conversations: each replaces its own pane, with a slot of its own', () => {
  const app = world();
  try {
    const first = app.key();
    first.listed();
    first.passes(40);
    const second = app.key();
    second.listed();
    second.passes(40);
    const splits = app.asked('pane.split');
    assert.deepEqual(
      splits.map(s => s.pane),
      [first.pane, second.pane]
    );
    assert.match(splits[0].props.slot, MADE_UP);
    assert.match(splits[1].props.slot, MADE_UP);
    assert.notEqual(splits[0].props.slot, splits[1].props.slot);
    assert.deepEqual(app.asked('pane.close'), [
      { pane: first.pane },
      { pane: second.pane },
    ]);
    // The two panes in their places, beside the terminal.
    assert.equal(
      globalThis.__panes.filter(x => x.mod === 'my-claude').length,
      2
    );
  } finally {
    app.over();
  }
});

test('a copy that looks for itself in another tab (the app brought it back there) does not hold up a birth in this one', () => {
  const app = world();
  try {
    // He was in a terminal of tab "B" when the app made the copy of a pane it lists there already.
    globalThis.__panes.push({ pane: 'pU', terminal: 't2', tab: 'B', cwd: '/b' });
    app.goes('pU');
    app.list('pLeft', 'B');
    app.goes('pU');
    const left = app.key({ new: true }, { listed: false });
    left.passes(20);
    assert.notEqual(left.v.fresh, null);
    // Back in tab "A", a split key.
    app.goes('pT');
    const born = app.key();
    born.listed();
    born.passes(20);
    assert.deepEqual(
      app.asked('pane.split').map(s => s.pane),
      [born.pane]
    );
  } finally {
    app.over();
  }
});

for (const order of ['the elder', 'the younger'])
  test(`two panes born before the app lists either: nothing is told while one is listed, then each takes its own (${order} looks first)`, () => {
    const app = world();
    try {
      const elder = app.key();
      const younger = app.key();
      const both = order === 'the elder' ? [elder, younger] : [younger, elder];
      const look = () => both.forEach(born => born.passes(20));
      elder.listed();
      look();
      look();
      assert.deepEqual(app.ran, [], 'the one pane listed may be either copy’s');
      younger.listed();
      look();
      look();
      look();
      const splits = app.asked('pane.split');
      assert.deepEqual(splits.map(s => s.pane).sort(), [
        elder.pane,
        younger.pane,
      ]);
      assert.notEqual(splits[0].props.slot, splits[1].props.slot);
      // Each took its own pane for its own (not the other's, which it would close).
      assert.deepEqual(
        [elder.v.fresh.pane, younger.v.fresh.pane],
        [elder.pane, younger.pane]
      );
      assert.deepEqual(
        app
          .asked('pane.close')
          .map(c => c.pane)
          .sort(),
        [elder.pane, younger.pane]
      );
      assert.equal(app.ran.length, 6);
    } finally {
      app.over();
    }
  });
