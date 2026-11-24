import assert from 'node:assert/strict';
import { after, test } from 'node:test';

// tools/test.sh node test/new18-agent.test.mjs
// 18A2, by the rule that a pane a split key made (`new`, no slot) never holds a
// conversation (newpane.js): it is nobody's block and never a stand-in, whatever became
// of it (agentabsent.js `tabsOwn`: `standFor` says never, agent.js `locate` passes over
// it). One conversation is in Herdr's list once, each Agent finds its own block, and no
// stand-in is started for a pane made with `new` at any moment: while it is replaced,
// while it waits to be, after the mod's files were saved.
// Both writers of the layout in one world (stubs/a18-both.mjs); the scenes are the agent
// lens' probes (`/tmp/p18-agent/probes/` q3, q4, q1c, q1d). Case by case against the
// fake core: test/a18-absent.test.mjs.
import { LABEL, scene, world } from './stubs/a18-both.mjs';

const { texts } = await import('./stubs/tree.mjs');
const { seeded } = await import('./stubs/splits.mjs');

const YET = /^The new conversation could not be opened yet/;
const LEFT = /can be closed/;
const T = `p${'e'.repeat(32)}`;
const line = p => texts(p.cx.frame(p.v)).join(' ');
const started = from =>
  world.log
    .slice(from)
    .filter(e => e.what === 'hc run')
    .map(e => e.labels[LABEL]);
// A terminal as the tab's first pane, with the keyboard.
const terminalFirst = w => {
  w.terminal('t1');
  w.addBlock({ type: 'block', id: T, content: { terminal: 't1' } });
  w.appDid(0);
};
const inTerminal = w => {
  world.focus = { pane: T, terminal: 't1', tab: w.tab };
};
// A turn in a pane's conversation, as its log and its daemon say it.
async function turn(w, p, sc) {
  for (const state of ['running', 'idle']) {
    sc.status.meta.state = state;
    p.v.session.state.run.state = state;
    p.v.session.state.run.since = state === 'running' ? Date.now() : null;
    p.v.changed(p.cx);
    await w.run(12000);
  }
}
// Time goes by, and at every step of it: no pane made with `new` has begun, has an
// Agent or a stand-in, and none was started for one since `from`.
async function goesBy(w, ms, from, what) {
  for (let left = ms; left > 0; left -= 250) {
    await w.run(Math.min(250, left));
    const fresh = w.P.filter(p => p.props?.new && !p.props.slot);
    const ids = new Set(fresh.map(p => p.id));
    assert.deepEqual(
      fresh.filter(p => p.v && (p.v.began || p.v.ready || p.v.session || p.v.agent)).map(p => p.name),
      [],
      `${what}: a pane made with \`new\` began`
    );
    assert.deepEqual(
      [started(from).filter(id => ids.has(id)), world.live(null).filter(t => ids.has(t.labels[LABEL])).length],
      [[], 0],
      `${what}: a stand-in for a pane made with \`new\``
    );
  }
}
// A scene, once the one before it has ended, however its test did: the copies a scene
// leaves open are in the next one's world (keyboard.js `openViews`).
let before = null;
function begin(sc) {
  before?.end();
  before = scene(sc);
  return before;
}
after(() => before?.end());
const daemon = () => ({
  alive: true,
  log: true,
  meta: { state: 'idle', cwd: '/w', title: null },
});

for (const [refused, says] of [
  ['split', YET],
  ['close', LEFT],
]) {
  test(`q3: beside the tab's own pane, a pane the app left (it refused the ${refused}): no stand-in for it at any moment, the conversation once in the list, the turn's end heard once; he closes it, and nothing else changes`, async () => {
    const sc = { fail: { [refused]: 'throw' }, status: daemon() };
    const w = begin(sc);
    const p1 = w.native(null, 'P1');
    await w.run(70500);
    assert.equal(p1.v.agent.speaks, true, 'the test: the first pane is heard');
    w.focus(p1.id);
    const from = world.log.length;
    const x = w.key();
    await goesBy(w, 4000, from, refused);
    assert.match(line(x), says);
    await goesBy(w, 140000, from, refused);
    const mine = () => w.standIns().filter(s => s.slot === p1.v.slot);
    assert.deepEqual(
      mine().map(s => s.for),
      ['P1'],
      'the conversation is in the list of agents once'
    );
    await turn(w, p1, sc);
    assert.deepEqual(
      mine().map(s => s.said),
      [['idle', 'working', 'idle']]
    );
    w.closeNow(x.id, 'him');
    await goesBy(w, 45000, from, refused);
    assert.deepEqual(
      mine().map(s => [s.for, s.block]),
      [['P1', true]]
    );
    assert.equal(p1.v.agent.speaks, true);
  });
}

test("q4: the mod's files saved, a pane that waits before the tab's own pane: the tab's pane takes its own block, not that pane's", async () => {
  const w = begin({ fail: { split: 'throw' } });
  terminalFirst(w);
  const p1 = w.native(null, 'P1');
  await w.run(20000);
  inTerminal(w);
  const from = world.log.length;
  const x = w.key();
  await goesBy(w, 5000, from, 'q4');
  assert.deepEqual(
    w.order(),
    ['[t1]', x.name, 'P1', '[S:P1]'],
    'the test: the pane that waits stands first'
  );
  assert.match(line(x), YET);
  w.reload();
  await goesBy(w, 90000, from, 'q4, after the save');
  const a = p1.v.agent;
  assert.equal(a.at?.pane, p1.id, 'its own pane');
  assert.equal(
    world.terms.get(a.address)?.labels[LABEL],
    p1.id,
    'and the stand-in of that pane'
  );
  assert.equal(a.speaks, true);
  assert.deepEqual(
    w.standIns().map(s => s.for),
    ['P1']
  );
  p1.v.session.state.run.state = 'running';
  p1.v.session.state.run.since = Date.now();
  p1.v.changed(p1.cx);
  await w.run(5000);
  assert.deepEqual(
    w.standIns().map(s => `${s.for}: ${s.said.at(-1)}`),
    ['P1: working']
  );
});

test("a key in a terminal's tab, the split refused: the pane is nobody's agent and begins nothing, before and after the mod's files are saved; the app takes the split at a later key: both panes are replaced, and each pane in their place is its own conversation's agent", async () => {
  const sc = { fail: { split: 'throw' } };
  const w = begin(sc);
  terminalFirst(w);
  // (A pane that runs, so that somebody looks for panes without a stand-in.)
  w.native({ slot: 'one', cwd: '/w' }, 'P1');
  await w.run(20000);
  inTerminal(w);
  const from = world.log.length;
  const x = w.key();
  await goesBy(w, 80000, from, 'alone');
  assert.match(line(x), /no conversation of its own/);
  assert.deepEqual(
    w.standIns().map(s => s.for),
    ['P1']
  );
  w.reload();
  await goesBy(w, 80000, from, 'alone, after the save');
  assert.equal(x.gone, null, 'the test: it is still there');
  sc.fail = {};
  inTerminal(w);
  const y = w.key();
  await goesBy(w, 30000, from, 'the app takes the split');
  assert.notEqual(x.gone, null, 'the pane that waited is replaced');
  assert.notEqual(y.gone, null, 'and the later key’s');
  const got = w.P.filter(p => p.how === 'split' && p.gone === null);
  assert.deepEqual(got.map(p => p.props.from).sort(), [x.id, y.id].sort());
  assert.equal(new Set(got.map(p => p.v.slot)).size, 2);
  assert.ok(got.every(p => p.v.agent.speaks && p.v.agent.at?.pane === p.id));
  assert.deepEqual(
    w.standIns().map(s => s.for).sort(),
    ['P1', ...got.map(p => p.name)].sort()
  );
});

test("the core away at the key: the pane says so and begins nothing; the core back, it is replaced at its next try, and the pane in its place is that conversation's agent", async () => {
  const w = begin({});
  terminalFirst(w);
  await w.run(1000);
  inTerminal(w);
  let away = true;
  world.before = method => {
    if (away && method === 'doc.get') throw new Error('the core is away');
  };
  const from = world.log.length;
  const x = w.key();
  await goesBy(w, 3000, from, 'the core away');
  assert.match(line(x), /could not be opened yet: the app's layout could not be read/);
  assert.equal(world.ran.filter(([name]) => name.startsWith('pane.')).length, 0);
  away = false;
  await goesBy(w, 15000, from, 'the core back');
  world.before = null;
  assert.notEqual(x.gone, null);
  const [place] = w.P.filter(p => p.how === 'split');
  assert.equal(place.props.from, x.id);
  assert.equal(place.v.agent.at?.pane, place.id);
  assert.equal(place.v.agent.speaks, true);
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.slot]),
    [[place.name, place.v.slot]]
  );
});

// (25A7: it said "the app refused the split" under a `run` whose answer was a promise
// that failed. The app answers a mod's `run` nothing: what it refused is a pane that
// did not come.)
test('the app takes the split and makes no pane: a second later the pane says that the app made none, and begins nothing', async () => {
  const w = begin({ fail: { split: 'deaf' } });
  terminalFirst(w);
  await w.run(1000);
  inTerminal(w);
  const from = world.log.length;
  const x = w.key();
  await goesBy(w, 3000, from, 'no pane made');
  assert.match(line(x), /could not be opened yet: the app made no pane for it\. Trying again\.$/);
  assert.deepEqual(
    world.ran.filter(([name]) => name.startsWith('pane.')).map(([name, args]) => [name, args.pane]),
    [['pane.split', x.id]]
  );
});

test("two panes that wait in one tab, beside the tab's own pane: its conversation has one stand-in, heard once, before and after the files are saved", async () => {
  const sc = { fail: { split: 'throw' }, status: daemon() };
  const w = begin(sc);
  terminalFirst(w);
  const p1 = w.native(null, 'P1');
  await w.run(20000);
  const from = world.log.length;
  inTerminal(w);
  const one = w.key();
  await goesBy(w, 5000, from, 'two');
  inTerminal(w);
  const two = w.key();
  await goesBy(w, 140000, from, 'two');
  assert.deepEqual(w.order().slice(0, 4), ['[t1]', two.name, one.name, 'P1']);
  const slot = p1.v.slot;
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.slot]),
    [['P1', slot]]
  );
  await turn(w, p1, sc);
  assert.deepEqual(
    w.standIns().map(s => s.said),
    [['idle', 'working', 'idle']]
  );
  w.reload();
  await goesBy(w, 150000, from, 'two, after the save');
  assert.equal(p1.v.slot, slot);
  assert.equal(p1.v.agent.at?.pane, p1.id);
  assert.deepEqual(started(from), [], 'no second stand-in');
  await turn(w, p1, sc);
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.said.slice(-2)]),
    [['P1', ['working', 'idle']]]
  );
});

// The key's own pane is in the document, and in the app's list, for some 100 ms before
// newpane.js closes it. A pane at rest whose look for panes without a stand-in falls
// in that time (split16's "100 ms copy") started one for it, labelled with the tab's
// conversation, which the next sweep ended.
test("no stand-in is started for the key's own pane on its way out", async () => {
  for (const [sc, phase] of [
    [{ lat: 65, readMs: 80, closeMs: 30, eps: 1 }, 925],
    [{ lat: 75, readMs: 80, closeMs: 30, eps: 1 }, 920],
  ]) {
    const w = begin(sc);
    terminalFirst(w);
    const p1 = w.native(null, 'P1');
    await w.run(20000 + phase);
    assert.equal(
      p1.v.agent.speaks,
      true,
      'the test: the first pane is at rest'
    );
    p1.v.agent.absentAt = 0;
    const from = world.log.length;
    w.focus(p1.id);
    const x = w.key();
    await w.run(12000);
    assert.notEqual(x.gone, null, "the test: the key's pane was replaced");
    assert.equal(started(from).includes(x.id), false, JSON.stringify(sc));
    const open = w.P.filter(p => p.gone === null);
    assert.deepEqual(
      w
        .standIns()
        .map(s => s.for)
        .sort(),
      open.map(p => p.name).sort()
    );
    assert.ok(open.every(p => p.v.agent.speaks));
  }
});

// (Sixteen scenes of half a minute each on a held clock: eight seconds alone, past the
// suite's thirty on a machine at work. A limit of its own.)
test("q1c, q1d: a key beside a pane at rest, the app's delays and that pane's clock drawn at random, its look for panes without a stand-in due: two panes, two stand-ins, both heard, none started for the key's own pane", { timeout: 120000 }, async () => {
  const rand = seeded(7);
  for (let n = 0; n < 16; n += 1) {
    const sc = {
      lat: rand.pick([65, 75, 85]),
      readMs: rand.pick([15, 30, 50, 80]),
      closeMs: rand.pick([2, 30, 80]),
      eps: 1,
    };
    const what = JSON.stringify(sc);
    const w = begin(sc);
    if (n % 2) terminalFirst(w);
    const p1 = w.native(null, 'P1');
    await w.run(20000 + rand.int(0, 199) * 5);
    assert.equal(p1.v.agent.speaks, true, 'the test: the first pane is at rest');
    p1.v.agent.absentAt = 0;
    const from = world.log.length;
    w.focus(p1.id);
    const x = w.key();
    await goesBy(w, 12000, from, what);
    assert.notEqual(x.gone, null, what);
    const open = w.P.filter(p => p.gone === null);
    assert.equal(open.length, 2, what);
    assert.deepEqual(
      w
        .standIns()
        .map(s => [s.for, s.block])
        .sort(),
      open.map(p => [p.name, true]).sort(),
      what
    );
    assert.ok(open.every(p => p.v.agent.speaks), what);
  }
});
