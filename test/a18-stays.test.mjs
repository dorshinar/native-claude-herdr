import assert from 'node:assert/strict';
import { after, test } from 'node:test';

// tools/test.sh node test/a18-stays.test.mjs
// 18A2. A pane a split key made (`new`, no slot) that STAYS as it is has no conversation
// of its own; the agent code took every pane without a slot for a pane of the tab's
// conversation (agentabsent.js `standFor`, agent.js `locate`). So a pane that runs made
// a stand-in for it, labelled with the tab's conversation: Herdr listed that
// conversation twice, both were told every turn (two ends heard), a jump to the second
// left the keyboard on a terminal of no size; and after the mod's files were saved the
// tab's own pane took the spare pane's block where that stood before it.
// What newpane.js keeps of such a pane says what it is (kept.js `staysAs`): 'left' holds no
// conversation; 'tab' shows the tab's, or says it has none; none yet: it is being
// replaced. One conversation has one stand-in, and each Agent finds its own block.
// Both writers of the layout in one world (stubs/a18-both.mjs).
import { LABEL, scene, world } from './stubs/a18-both.mjs';

const { staysAs } = await import('../mod/kept.js');
const { texts } = await import('./stubs/tree.mjs');

const SPARE = /no conversation of its own/;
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

for (const [refused, says, kept] of [
  ['split', SPARE, 'tab'],
  ['close', LEFT, 'left'],
]) {
  test(`beside the tab's own pane, a pane the app left (it refused the ${refused}): no stand-in for it, the turn's end heard once`, async () => {
    const sc = { fail: { [refused]: 'throw' }, status: daemon() };
    const w = begin(sc);
    const p1 = w.native(null, 'P1');
    await w.run(70500);
    assert.equal(p1.v.agent.speaks, true, 'the test: the first pane is heard');
    w.focus(p1.id);
    const from = world.log.length;
    const x = w.key();
    await w.run(4000);
    assert.match(line(x), says);
    assert.equal(staysAs(x.id), kept);
    await w.run(140000);
    const mine = w.standIns().filter(s => s.slot === p1.v.slot);
    assert.deepEqual(
      mine.map(s => s.for),
      ['P1'],
      'the conversation is in the list of agents once'
    );
    assert.equal(
      started(from).includes(x.id),
      false,
      'and none was started for the pane that stays'
    );
    await turn(w, p1, sc);
    assert.deepEqual(
      w
        .standIns()
        .filter(s => s.slot === p1.v.slot)
        .map(s => s.said),
      [['idle', 'working', 'idle']]
    );
  });
}

test("the mod's files saved, a spare pane before the tab's own pane: the tab's pane takes its own block", async () => {
  const w = begin({ fail: { split: 'throw' } });
  terminalFirst(w);
  const p1 = w.native(null, 'P1');
  await w.run(20000);
  inTerminal(w);
  const x = w.key();
  await w.run(5000);
  assert.deepEqual(
    w.order(),
    ['[t1]', x.name, 'P1', '[S:P1]'],
    'the test: the spare pane stands first'
  );
  assert.match(line(x), SPARE);
  w.reload();
  await w.run(90000);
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

test("a pane a split key made that went on by its tab is that conversation's agent, and stays so when the mod's files are saved", async () => {
  const w = begin({ fail: { split: 'throw' } });
  terminalFirst(w);
  await w.run(1000);
  inTerminal(w);
  const x = w.key();
  await w.run(80000);
  assert.equal(x.v.began, true, 'the test: it went on by its tab');
  assert.equal(staysAs(x.id), 'tab');
  const a = x.v.agent;
  assert.equal(a.at?.pane, x.id);
  assert.equal(a.speaks, true, 'Herdr hears it');
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.slot, s.block]),
    [[x.name, x.v.slot, true]]
  );
  const slot = x.v.slot;
  const from = world.log.length;
  w.reload();
  await w.run(90000);
  assert.equal(x.v.began, true);
  assert.equal(x.v.slot, slot, 'the same conversation');
  assert.equal(x.v.agent.at?.pane, x.id);
  assert.equal(x.v.agent.speaks, true);
  assert.deepEqual(started(from), [], 'the stand-in it had');
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.slot]),
    [[x.name, slot]]
  );
});

test("the core away at the key: the pane goes on by its tab unread, and is the conversation's agent once a document says which pane it is", async () => {
  const w = begin({});
  terminalFirst(w);
  await w.run(1000);
  inTerminal(w);
  let away = true;
  world.before = method => {
    if (away && method === 'doc.get') throw new Error('the core is away');
  };
  const x = w.key();
  await w.run(3000);
  assert.equal(x.v.began, true, 'the test: it went on by its tab');
  assert.equal(staysAs(x.id), null, 'and no document has said that it stays');
  assert.equal(x.v.agent.at, null);
  away = false;
  await w.run(15000);
  assert.equal(staysAs(x.id), 'tab');
  assert.equal(x.v.agent.at?.pane, x.id);
  assert.equal(x.v.agent.speaks, true);
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.slot]),
    [[x.name, x.v.slot]]
  );
});

test('two panes that went on by one tab: the conversation has one stand-in, heard once, before and after the files are saved', async () => {
  const sc = { fail: { split: 'throw' }, status: daemon() };
  const w = begin(sc);
  terminalFirst(w);
  await w.run(1000);
  inTerminal(w);
  const one = w.key();
  await w.run(80000);
  assert.equal(one.v.began, true, 'the test: the first went on by its tab');
  inTerminal(w);
  const two = w.key();
  await w.run(5000);
  assert.match(line(two), SPARE, 'the test: the second says it has none');
  assert.deepEqual(
    w.order().slice(0, 3),
    ['[t1]', two.name, one.name],
    'and stands before the first'
  );
  assert.deepEqual([staysAs(one.id), staysAs(two.id)], ['tab', 'tab']);
  await w.run(140000);
  const slot = one.v.slot;
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.slot]),
    [[one.name, slot]]
  );
  assert.equal(one.v.agent.speaks, true);
  await turn(w, one, sc);
  assert.deepEqual(
    w.standIns().map(s => s.said),
    [['idle', 'working', 'idle']]
  );
  const from = world.log.length;
  w.reload();
  await w.run(150000);
  // (Which of the two shows the conversation now, no copy knows: one of them does.)
  const shows = [one, two].filter(p => p.v.began);
  assert.equal(shows.length, 1);
  assert.equal(shows[0].v.slot, slot);
  assert.deepEqual(started(from), [], 'no second stand-in');
  assert.deepEqual(
    w.standIns().map(s => [s.for, s.slot]),
    [[one.name, slot]]
  );
  assert.equal(
    shows[0].v.agent.speaks,
    true,
    'and Herdr hears the pane that shows it'
  );
  await turn(w, shows[0], sc);
  assert.deepEqual(
    w.standIns().map(s => s.said.slice(-2)),
    [['working', 'idle']]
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
