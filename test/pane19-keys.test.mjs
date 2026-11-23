import assert from 'node:assert/strict';
import { after, test } from 'node:test';

// tools/test.sh node test/pane19-keys.test.mjs
// 19A1: where the keyboard goes when a copy of the mod starts, with more than one native
// pane in a tab. A copy took the keyboard into its box whenever ANY native pane was the
// app's focused pane: the last copy to start had it, the tab's own pane as a rule (it
// waits for its first frame), with the app's word on the other; what he typed next, and
// its Enter, went to the other conversation. And until a press in each pane, the app's
// word on either left the keyboard nowhere (keyboard.js `named`).
// The rule now rests on which pane a copy IS, which its machine's layout document says
// (agentabsent.js `ownPanes`; main.js `whoAmI`): a copy takes the keyboard only where
// the app's focused pane is its own, when it learns that, once (main.js `keyboardCame`).
// The table: the panes of the tab × who is focused × the moment × the Agent on or off.
// Both writers of the layout in one world (stubs/a18-both.mjs); the scenes are the agent
// lens' probes (`/tmp/p19-agent/probes/` box, jump, back).
import { LABEL, scene, world } from './stubs/a18-both.mjs';

const { showTab } = await import('./stubs/a16-world.mjs');
const { elsewhere, keyboardAt } = await import('./stubs/focus.mjs');
const { context } = await import('./stubs/pane.mjs');
const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll, whichPanes } = await import('../mod/agent.js');
const { ownPanes } = await import('../mod/agentabsent.js');
const { bornAnew } = await import('../mod/newpane.js');

const T = `p${'e'.repeat(32)}`; // a terminal in the tab
const T2 = `p${'d'.repeat(32)}`; // the terminal of a second tab
const OFF = { off: true, app: '*', why: 'test', at: 1 };

let before = null;
after(() => before?.end());

// A tab with those panes, each begun and at rest. `panes`:
//   'P1'    the tab's own pane (opened without props), alone;
//   'P1+R'  …and a pane a split key made beside it;
//   'R+R2'  two panes with a slot of their own each;
//   'T+R'   a terminal, and a pane with a slot of its own.
// `agent: false`: the switch is off (`/agent off`): no pane has an Agent that looks.
async function stage(panes, { agent = true } = {}) {
  before?.end();
  const w = (before = scene({ frames: 0 }));
  if (!agent) world.sharedState.set('my-claude.agent', OFF);
  const st = { w, shown: w.tab, two: null, came: [], agent };
  const open = () => w.P.filter(p => p.gone === null);
  // The pane whose box has the keyboard: its name, or 'nothing' (a terminal, nowhere).
  st.whose = () => {
    const at = keyboardAt();
    const p = open().find(
      p =>
        p.v?.composer &&
        (p.v.composer.input === at || p.v.composer.search?.input === at)
    );
    return p?.name ?? 'nothing';
  };
  st.focused = () => w.nameOf(world.focus?.pane ?? null);
  // Time goes by, a frame every 50 ms for the panes of the tab that is shown. Each
  // time the keyboard comes into a pane's box: [whose box, the pane the app names].
  let last = st.whose();
  st.goes = async ms => {
    for (let left = ms; left > 0; left -= 50) {
      await w.run(50);
      if (st.shown === w.tab) {
        const listed = new Set(world.panes().map(x => x.pane));
        for (const p of open().filter(p => p.v && listed.has(p.id)))
          p.cx.frame(p.v);
      }
      await world.drain();
      const now = st.whose();
      if (now !== last && now !== 'nothing') st.came.push([now, st.focused()]);
      last = now;
    }
  };
  st.open = open;
  const settle = agent ? 6000 : 3000;
  if (panes === 'T+R') {
    w.terminal('t1');
    w.addBlock({ type: 'block', id: T, content: { terminal: 't1' } });
    w.appDid(0);
  }
  if (panes === 'P1' || panes === 'P1+R') {
    st.P1 = w.native(null, 'P1');
    await st.goes(settle);
  }
  if (panes === 'P1+R') {
    w.focus(st.P1.id);
    w.key();
    await st.goes(settle);
    st.R = open().find(p => p.how === 'split');
    st.R.name = 'R';
  }
  if (panes === 'R+R2' || panes === 'T+R') {
    st.R = w.native({ slot: 'ra', cwd: '/w' }, 'R');
    if (panes === 'R+R2') st.R2 = w.native({ slot: 'rb', cwd: '/w' }, 'R2');
    await st.goes(settle);
  }
  st.natives = [st.P1, st.R, st.R2].filter(Boolean);
  for (const p of st.natives)
    assert.equal(p.v.ready, true, `the test: ${p.name} began`);
  if (agent)
    for (const p of st.natives)
      assert.equal(
        p.v.agent.paneId,
        p.id,
        `the test: ${p.name}'s Agent holds its pane`
      );
  st.came.length = 0;
  return st;
}

// He is in that pane, typing: the app names it, and the keyboard is in its box. `who`:
// a pane of the stage, or 'T': the terminal of the tab.
function isIn(st, who) {
  if (who === 'T') {
    world.focus = { pane: T, terminal: 't1', tab: st.w.tab };
    elsewhere();
  } else {
    st.w.focus(who.id);
    who.v.composer.focus();
  }
}
// A copy of the mod is made for a pane, as the app makes one: it begins by itself (one
// known by its tab when a frame drew it, and a look after that frame).
function copyFor(p) {
  const cx = context();
  const v = new MyClaude();
  world.paneProps = p.props ?? null;
  Object.assign(p, { v, cx, set: false });
  v.init({}, cx);
  world.paneProps = null;
}
// Every copy is made anew and the module holds nothing: the mod's files were saved
// ('saved': each pane has its new copy at once), or the app started ('started': the
// copies of a tab are made when it is first shown: `shows` makes them).
function anew(st, how) {
  for (const p of st.open()) {
    p.v?.session?.close();
    p.v?.keyboard.close();
    p.v?.care?.close();
  }
  forgetAll();
  bornAnew();
  elsewhere();
  for (const p of st.open()) p.v = null;
  if (how === 'saved' || st.shown === st.w.tab) st.open().forEach(copyFor);
}
// Another tab, with a terminal, is shown, and the keyboard is in it.
async function leaves(st) {
  world.terms.set('t2', {
    address: 't2',
    machine: null,
    state: 'live',
    labels: {},
    created_ms: 1,
    cwd: '/term',
    heard: [],
  });
  st.two = world.open(null, 2, {
    blocks: [{ type: 'block', id: T2, content: { terminal: 't2' } }],
  });
  st.w.appDid(0);
  await st.goes(500);
  showTab(st.two.tab);
  st.shown = st.two.tab;
  world.focus = { pane: T2, terminal: 't2', tab: st.two.tab };
  elsewhere();
  await st.goes(1000);
}
// The tab is shown again, the app naming `focus` there ({ pane, terminal }), and giving
// the keyboard to nothing (seen live: keyboard.js `came`).
function shows(st, focus) {
  world.focus = { ...focus, tab: st.w.tab };
  showTab(st.w.tab);
  st.shown = st.w.tab;
  for (const p of st.open().filter(p => !p.v)) copyFor(p);
}
const standInOf = (st, p) => {
  const terminal = world.live(null).find(t => t.labels[LABEL] === p.id);
  const block = world.panes().find(x => x.terminal === terminal?.address);
  assert.ok(block, `the test: ${p.name} has a stand-in with a block`);
  return { pane: block.pane, terminal: terminal.address };
};
// The keyboard ended in that pane's box (null: in none), the app naming that pane; and
// it never came into a box while the app named another pane.
function endsIn(st, who, what) {
  const name = who === 'T' || who === null ? 'nothing' : who.name;
  assert.equal(st.whose(), name, `${what}: whose box has the keyboard`);
  if (who && who !== 'T')
    assert.equal(st.focused(), who.name, `${what}: the pane the app names`);
  assert.deepEqual(
    st.came.filter(([box, named]) => box !== named),
    [],
    `${what}: the keyboard came into a box while the app named another pane`
  );
  for (const p of st.natives.filter(p => p.gone === null && p.v?.ready))
    assert.equal(
      p.v.keyboard.where() !== null,
      p === who,
      `${what}: ${p.name}'s own word on whether the keyboard is in it`
    );
}

// The moments. Each: (st, who) with `who` the pane he is in (or 'T').
const MOMENTS = {
  // He types in a pane, and the mod's files are saved (every install does that).
  "the mod's files saved, the tab shown": async (st, who) => {
    isIn(st, who);
    await st.goes(1000);
    anew(st, 'saved');
    await st.goes(4000);
    return who;
  },
  // The app starts with the tab shown: every copy at once, as above; the app names the
  // pane it named before.
  "the app's start, the tab shown": async (st, who) => {
    isIn(st, who);
    await st.goes(1000);
    anew(st, 'started');
    await st.goes(4000);
    return who;
  },
  // The tab is not shown when the mod's files are saved; shown later, the app naming
  // the pane he was in last.
  "the mod's files saved with the tab hidden, the tab shown later": async (
    st,
    who
  ) => {
    await leaves(st);
    anew(st, 'saved');
    await st.goes(8000);
    shows(
      st,
      who === 'T'
        ? { pane: T, terminal: 't1' }
        : { pane: who.id, terminal: null }
    );
    await st.goes(4000);
    return who;
  },
  "the app's start with the tab hidden, the tab shown later": async (
    st,
    who
  ) => {
    await leaves(st);
    anew(st, 'started');
    await st.goes(8000);
    shows(
      st,
      who === 'T'
        ? { pane: T, terminal: 't1' }
        : { pane: who.id, terminal: null }
    );
    await st.goes(4000);
    return who;
  },
  // A jump from Herdr's list to the pane's agent, in a tab not shown since: the app
  // gives the keyboard to the agent's stand-in and shows its tab.
  "a jump to its agent, the tab hidden since the mod's files were saved":
    async (st, who) => {
      await leaves(st);
      anew(st, 'saved');
      await st.goes(8000);
      shows(st, standInOf(st, who));
      await st.goes(4000);
      return who;
    },
  "a jump to its agent, the tab hidden since the app's start": async (
    st,
    who
  ) => {
    await leaves(st);
    anew(st, 'started');
    await st.goes(8000);
    shows(st, standInOf(st, who));
    await st.goes(4000);
    return who;
  },
  // A split key in the pane he is in: the new pane is the focused one, and the pane in
  // its place gets the keyboard when it starts.
  'a split key': async (st, who) => {
    isIn(st, who);
    await st.goes(1000);
    const had = new Set(st.open());
    st.w.key();
    await st.goes(5000);
    const made = st.open().filter(p => !had.has(p));
    assert.deepEqual(
      made.map(p => p.how),
      ['split'],
      'the test: one pane in the place of the key’s'
    );
    made[0].name = 'the new pane';
    st.natives.push(made[0]);
    return made[0];
  },
};
const JUMPS = Object.keys(MOMENTS).filter(name => name.startsWith('a jump'));

for (const panes of ['P1', 'P1+R', 'R+R2', 'T+R'])
  for (const agent of [true, false])
    for (const moment of Object.keys(MOMENTS)) {
      // (No stand-in to jump to where nothing is among Herdr's agents.)
      if (!agent && JUMPS.includes(moment)) continue;
      const whos = {
        P1: ['P1'],
        'P1+R': ['P1', 'R'],
        'R+R2': ['R', 'R2'],
        'T+R': ['R', 'T'],
      }[panes];
      for (const name of whos) {
        if (name === 'T' && JUMPS.includes(moment)) continue;
        test(`19A1: ${panes}, the Agent ${agent ? 'on' : 'off'}, he is in ${name}; ${moment}: the keyboard is in the box of the pane the app names, and in no other at any moment`, async () => {
          const st = await stage(panes, { agent });
          const who = name === 'T' ? 'T' : st[name];
          const ends = await MOMENTS[moment](st, who);
          endsIn(st, ends, `${panes}, ${name}, ${moment}`);
        });
      }
    }

// -- which pane am I ------------------------------------------------------------------------------

const block = (id, props) => ({
  type: 'block',
  id,
  content: { mod: 'my-claude', ...(props ? { props } : {}) },
});
const docOf = tabs => ({
  spaces: [
    {
      id: 's1',
      tabs: Object.entries(tabs).map(([id, children]) => ({
        id,
        root: { type: 'row', id, children },
      })),
    },
  ],
});

test('19A1: `ownPanes`: a copy with a slot of its own is the block with that slot; one known by its tab is the tab’s block without a slot and without `new`; two opened alike are both', () => {
  const doc = docOf({
    A: [
      block('p1'),
      block('p2', { slot: 'Ra' }),
      block('p3', { new: true }),
      { type: 'block', id: 'p4', content: { terminal: 't1' } },
    ],
    B: [block('p5', { slot: 'rb' }), block('p6'), block('p7')],
    C: [block('p8', { slot: 'rb' }), block('p9', { new: true, slot: 'rc' })],
  });
  const ids = found => found.map(p => `${p.tab}/${p.pane}`);
  assert.deepEqual(ids(ownPanes(doc, null, 'A')), ['A/p1']);
  assert.deepEqual(ownPanes(doc, null, 'A'), [
    { space: 's1', tab: 'A', pane: 'p1' },
  ]);
  assert.deepEqual(
    ids(ownPanes(doc, null, 'far/A')),
    ['A/p1'],
    'a tab as the app names it on another machine'
  );
  assert.deepEqual(
    ids(ownPanes(doc, null, 'B')),
    ['B/p6', 'B/p7'],
    'two without props in one tab'
  );
  assert.deepEqual(
    ids(ownPanes(doc, null, 'C')),
    [],
    'a tab with none of its own'
  );
  assert.deepEqual(
    ids(ownPanes(doc, null, null)),
    [],
    'a copy known by its tab that does not know its tab'
  );
  assert.deepEqual(
    ids(ownPanes(doc, 'ra')),
    ['A/p2'],
    'by the conversation’s name, as a slot is spelled for one'
  );
  assert.deepEqual(
    ids(ownPanes(doc, 'rb')),
    ['B/p5', 'C/p8'],
    'two with one slot'
  );
  assert.deepEqual(ids(ownPanes(doc, 'rb', 'C')), ['C/p8'], 'in that tab only');
  assert.deepEqual(
    ids(ownPanes(doc, 'rc')),
    ['C/p9'],
    'a slot comes before `new`'
  );
  assert.deepEqual(ids(ownPanes(doc, 'none')), []);
  assert.deepEqual(ownPanes(null, 'ra'), []);
  assert.deepEqual(ownPanes({ spaces: 'x' }, null, 'A'), []);
});

test('19A1: each copy learns its pane from the document, with no press and no Agent (`/agent off`); a press does not change that name', async () => {
  const st = await stage('P1+R', { agent: false });
  for (const p of [st.P1, st.R]) {
    assert.equal(p.v.agent.paneId, null, 'the test: no Agent holds a pane');
    assert.deepEqual(
      [p.v.keyboard.paneId, p.v.keyboard.sure],
      [p.id, true],
      p.name
    );
    const asked = whichPanes(p.v);
    await st.goes(100);
    assert.deepEqual(await asked, [p.id], p.name);
  }
  // A press in P1, and the focus moves to R within the moment (a key of the app's): the
  // pane the app names 120 ms later is R.
  st.P1.v.keyboard.pressed(st.P1.cx);
  st.w.focus(st.R.id);
  await st.goes(500);
  assert.equal(st.P1.v.keyboard.paneId, st.P1.id, 'P1 keeps its name');
  assert.equal(st.R.v.keyboard.paneId, st.R.id);
  assert.equal(st.P1.v.keyboard.named(), false);
  assert.equal(st.R.v.keyboard.named(), true);
});

test('19A1: until the document is read a copy takes no keyboard; when it learns that it is the focused pane, it takes it, once', async () => {
  const st = await stage('P1+R', { agent: false });
  isIn(st, st.R);
  await st.goes(1000);
  // The core is away when the mod's files are saved, for seven seconds.
  let away = true;
  world.before = method => {
    if (away && method === 'doc.get') throw new Error('the core is away');
  };
  const from = world.log.length;
  anew(st, 'saved');
  st.came.length = 0;
  await st.goes(3900);
  assert.equal(
    st.whose(),
    'nothing',
    'nobody knows which pane it is: nobody takes the keyboard'
  );
  for (const p of [st.P1, st.R])
    assert.equal(p.v.keyboard.paneId, null, p.name);
  // (One ask as each copy starts; the next four seconds into its life.)
  assert.equal(
    world.log.slice(from).filter(e => e.what === 'doc.get').length,
    2
  );
  await st.goes(3100);
  away = false;
  await st.goes(2000);
  // (Eight seconds into its life each asked again, and the document said it.)
  assert.equal(st.R.v.keyboard.paneId, st.R.id);
  assert.equal(
    st.whose(),
    'R',
    'the pane the app names took the keyboard when it learned its name'
  );
  assert.deepEqual(st.came, [['R', 'R']]);
  // Once: he takes the keyboard to P1's box by a click on the box; nobody takes it back.
  st.P1.v.composer.focus();
  await st.goes(3000);
  assert.equal(st.whose(), 'P1');
  world.before = null;
});

test('19A1: a document that cannot be read at all: asked as the copy starts and five more times in its first minute, then no more', async () => {
  const st = await stage('P1', { agent: false });
  world.before = method => {
    if (method === 'doc.get') throw new Error('the core is away');
  };
  const from = world.log.length;
  const asks = () =>
    world.log.slice(from).filter(e => e.what === 'doc.get').length;
  isIn(st, st.P1);
  anew(st, 'saved');
  const seen = [];
  for (const at of [3500, 4500, 8500, 16500, 32500, 60500, 120000]) {
    await st.goes(at - (seen.at(-1)?.[0] ?? 0));
    seen.push([at, asks()]);
  }
  assert.deepEqual(
    seen.map(([, n]) => n),
    [1, 2, 3, 4, 5, 6, 6]
  );
  // The tab's only native pane has the keyboard all the same, by the app's list alone.
  assert.equal(st.P1.v.keyboard.paneId, null);
  assert.equal(st.whose(), 'P1');
  world.before = null;
});

test('19A1: a pane that is not in the document yet when its copy starts is asked about every 60 ms until it is, and no longer', async () => {
  const st = await stage('P1', { agent: false });
  // A pane with a slot of its own, made now: in the app's list, and in the document
  // 200 ms later.
  const held = structuredClone(world.machine(null).doc.value);
  const r = st.w.native({ slot: 'late', cwd: '/w' }, 'R');
  const whole = structuredClone(world.machine(null).doc.value);
  world.machine(null).doc.value = held;
  const from = world.log.length;
  const asks = () =>
    world.log.slice(from).filter(e => e.what === 'doc.get').length;
  await st.goes(200);
  assert.equal(r.v.keyboard.paneId, null);
  const early = asks();
  assert.ok(
    early >= 2 && early <= 4,
    `asked again while the document has no pane of its own (${early})`
  );
  world.machine(null).doc.value = whole;
  await st.goes(300);
  assert.equal(r.v.keyboard.paneId, r.id);
  const n = asks();
  await st.goes(70000);
  assert.equal(asks(), n, 'not asked again once the document said it');
});

test('19A1: two panes opened alike (two without props in one tab): no document says which is which; each goes by the pane its Agent holds, and with no Agent by a press', async () => {
  const st = await stage('P1');
  const twin = st.w.native(null, 'P1b');
  await st.goes(3000);
  const two = [st.P1, twin];
  assert.equal(twin.v.slot, st.P1.v.slot, 'the test: one conversation');
  // (The first was the tab's only pane when it asked: it is that pane. The second
  // finds two it can be.)
  assert.deepEqual(two.map(p => p.v.keyboard.sure), [true, false]);
  // Every copy anew: each finds two.
  anew(st, 'saved');
  await st.goes(8000);
  for (const p of two)
    assert.deepEqual(
      [p.v.ready, p.v.keyboard.paneId, p.v.keyboard.sure],
      [true, null, false],
      p.name
    );
  const asked = whichPanes(twin.v);
  await st.goes(100);
  assert.deepEqual(new Set(await asked), new Set([st.P1.id, twin.id]));
  // Each Agent holds one of the two, and the app's word on a pane is its holder's.
  const held = two.map(p => p.v.agent.paneId);
  assert.deepEqual(new Set(held), new Set([st.P1.id, twin.id]));
  for (const [i, p] of two.entries()) {
    // (The app names it and gives the keyboard to nothing.)
    world.focus = { pane: held[i], terminal: null, tab: st.w.tab };
    elsewhere();
    assert.deepEqual(
      two.map(q => q.v.keyboard.named()),
      two.map(q => q === p),
      `the app names the pane ${p.name} holds`
    );
  }
});
