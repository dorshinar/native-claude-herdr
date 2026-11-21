// tools/test.sh node test/agents12-agent.test.mjs
// The pane's own half as one of Herdr's agents (mod/agent.js), against the fake core:
// 7A1 (nothing is told while the log is being read), 7A2 (what stood for the pane says a
// turn runs: a copy that opens on a conversation that broke off is told so), 7A3 (two
// panes opened with one slot).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, native, pane, standIn, standIns } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { MAKE } = await import('../mod/standin.js');

const states = terminal => terminal.heard.filter(line => line.startsWith('s '));
const said = (state, kind) =>
  `s state=${state}:app=claude-code${kind ? `:kind=${kind}` : ''}`;
const feeds = () => world.count('feed');

beforeEach(() => {
  forgetAll();
  world.reset();
});

// -- 7A1 ---------------------------------------------------------------------------------------

test('7A1: while the log is read anew in pieces the stand-in is told nothing of where a piece ends, and nothing after it that it has not heard', async () => {
  const p = pane(null, 1);
  await world.advance(8000);
  const terminal = standIn(p);
  assert.deepEqual(states(terminal), [said('idle')]);
  const before = feeds();
  // The log started over and is longer than one answer: its first piece ends in a turn.
  p.view.session.behind = true;
  p.view.status = 'working';
  await world.advance(20000);
  assert.deepEqual(states(terminal), [said('idle')]);
  assert.equal(feeds(), before);
  // Read to its end: the conversation is at rest, as the stand-in says.
  p.view.session.behind = false;
  p.view.status = 'idle';
  await world.advance(5000);
  assert.equal(feeds(), before);
});

test('7A1: a log nobody writes whose last piece ends in a turn: nothing is told until the session said what became of it', async () => {
  const p = pane(null, 1);
  await world.advance(8000);
  const terminal = standIn(p);
  Object.assign(p.view.session, { deadLog: true, link: 'live' });
  p.view.status = 'working';
  await world.advance(10000);
  assert.deepEqual(states(terminal), [said('idle')]);
  p.view.session.link = 'stopped';
  p.view.status = 'idle';
  await world.advance(5000);
  assert.deepEqual(states(terminal), [said('idle')]);
});

test('7A1: the log is read anew while the pane looks for its place: no stand-in is started on a word of the past', async () => {
  const release = world.hold('doc.get');
  const p = pane(null, 1);
  await world.advance(1000);
  assert.equal(p.agent.busy, true, 'the look is out');
  p.view.session.behind = true;
  p.view.status = 'working';
  release();
  await world.advance(4000);
  assert.equal(standIns(p).length, 0);
  assert.equal(world.count('hc run'), 0);
  p.view.session.behind = false;
  p.view.status = 'idle';
  await world.advance(8000);
  assert.deepEqual(states(standIn(p)), [said('idle')]);
});

// -- 7A2 ---------------------------------------------------------------------------------------

// A pane whose stand-in is there from before this copy of it (the app was closed, the
// mod's files were saved), saying `was`; the copy starts now. `broke`: its conversation
// was cut off meanwhile, and the pane says so once it hears that nobody saw it.
function reopened(was, { broke = false, kind = null } = {}) {
  const a = absent(null, 1, 'slot-1', { said: was });
  if (kind) a.terminal.heard.push(said(was, kind));
  const view = world.view({ tab: a.tab, slot: 'slot-1' });
  view.stoodBusy = () => {
    view.stood += 1;
    if (broke) view.status = 'blocked';
  };
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  return { ...a, view, agent };
}

test('7A2: a copy that finds its stand-in saying "working" over a conversation that broke off says "blocked", never "idle"', async () => {
  const p = reopened('working', { broke: true });
  await world.advance(8000);
  assert.equal(p.view.stood, 1, 'the pane was told once');
  assert.deepEqual(states(p.terminal), [said('working'), said('blocked')]);
  await world.advance(120000);
  assert.equal(p.view.stood, 1);
});

test('7A2: a stand-in found saying "blocked" (a card that waited, or a cut nobody saw) is told to the pane too', async () => {
  const p = reopened('blocked', { broke: true, kind: 'permission' });
  await world.advance(8000);
  assert.equal(p.view.stood, 1);
  assert.equal(states(p.terminal).at(-1), said('blocked'));
});

test('7A2: a stand-in found saying "idle" is nothing to tell: the end of that turn was said before', async () => {
  const p = reopened('idle', { broke: true });
  await world.advance(8000);
  assert.equal(p.view.stood, 0);
  assert.ok(states(p.terminal).every(line => line === said('idle')));
});

test('7A2: a stand-in the pane started itself, or one it has told before, is not asked about', async () => {
  const p = pane(null, 1);
  p.view.status = 'working';
  await world.advance(8000);
  assert.equal(p.view.stood, 0);
  // Its block is taken out and put back: the pane finds its own stand-in again.
  const terminal = standIn(p);
  const kids = world.children(p.tab);
  kids.splice(
    kids.findIndex(b => b.content.terminal === terminal.address),
    1
  );
  world.changed(world.machine(null), true);
  await world.advance(90000);
  assert.equal(standIns(p).length, 1);
  assert.equal(p.view.stood, 0);
});

// -- 7A5 ---------------------------------------------------------------------------------------

// (Settled in the sandbox app: panes with different props run in one module, `copies`
// and the time of the next replacement are shared. What was seen there, two stand-ins
// replaced in the same second, is one pane's new stand-in made late, in the second in
// which the next pane ended its old one: the five seconds were counted from the end.)
test("7A5: a pane ends its old stand-in only some seconds after the one before it has its new block, however late that was made", async () => {
  const olds = [];
  for (const n of [1, 2]) {
    const slot = `slot-${n}`;
    olds.push(absent(null, n, slot, { said: 'idle', make: MAKE - 1, props: { slot } }));
    world.paneProps = { slot };
    const view = world.view({ tab: null, slot });
    world.paneProps = {};
    world.agents.push(new Agent(view, world.cx()));
  }
  const events = () =>
    world.log
      .filter(e => e.what === 'hc kill' || e.what === 'doc.set')
      .map(e => (e.what === 'hc kill' ? `end ${e.address}` : 'block'));
  // The first pane's new stand-in is slow to start: its machine answers seven seconds late.
  const release = world.hold('hc run');
  await world.advance(9000);
  assert.deepEqual(events(), [`end ${olds[0].terminal.address}`], 'the second waits for the first to have its new one');
  release();
  await world.advance(1000);
  assert.deepEqual(events(), [`end ${olds[0].terminal.address}`, 'block']);
  const placed = world.now;
  await world.advance(3000);
  assert.equal(events().length, 2, 'not in the seconds after that block was written');
  await world.advance(12000);
  assert.deepEqual(events(), [
    `end ${olds[0].terminal.address}`,
    'block',
    `end ${olds[1].terminal.address}`,
    'block',
  ]);
  assert.ok(world.now - placed >= 5000);
  for (const p of olds) assert.equal(standIns(p).length, 1);
});

test('7A5: a pane whose new stand-in is never made (its pane closed meanwhile) does not hold the others for long', async () => {
  const olds = [];
  const agents = [];
  for (const n of [1, 2]) {
    const slot = `slot-${n}`;
    olds.push(absent(null, n, slot, { said: 'idle', make: MAKE - 1, props: { slot } }));
    world.paneProps = { slot };
    const view = world.view({ tab: null, slot });
    world.paneProps = {};
    agents.push(new Agent(view, world.cx()));
    world.agents.push(agents.at(-1));
  }
  const cx = world.cx();
  await world.advance(1500);
  assert.equal(world.count('hc kill'), 1);
  // The first pane is closed before its new stand-in is made.
  world.closePane(olds[0].pane);
  void agents[0].close(cx);
  await world.advance(12000);
  assert.equal(standIns(olds[1]).length, 1);
  assert.equal(standIns(olds[1])[0].labels['my-claude.make'], String(MAKE), "the second pane's was made anew");
});

// -- 7A3 ---------------------------------------------------------------------------------------

// A copy of a pane opened with the slot "both", in a tab of its own (`n`), never drawn:
// it does not know its tab.
function unshown(n) {
  const props = { slot: 'both' };
  const at = world.open(null, n, { blocks: [native(n, props)] });
  world.paneProps = props;
  const view = world.view({ tab: null, slot: 'both' });
  world.paneProps = {};
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  return { ...at, machine: null, view, agent };
}
// The same, drawn: it knows its tab.
function drawn(n) {
  const props = { slot: 'both' };
  world.paneProps = props;
  const p = pane(null, n, { open: { props }, view: { slot: 'both' } });
  world.paneProps = {};
  return p;
}
const runs = () => world.count('hc run');
const kills = () => world.count('hc kill');

test('7A3: two panes opened with one slot, the second never shown: each copy takes its own pane, and each pane has one stand-in', async () => {
  const a = drawn(1);
  const b = unshown(4);
  await world.advance(90000);
  assert.equal(a.agent.paneId, a.pane);
  assert.equal(b.agent.paneId, b.pane, 'not the first pane of that slot, which the other copy holds');
  assert.equal(standIns(a).length, 1);
  assert.equal(standIns(b).length, 1);
  assert.notEqual(a.agent.address, b.agent.address);
  assert.deepEqual([runs(), kills()], [2, 0], 'one made for each, none ended');
  assert.equal(world.children(a.tab).length, 2);
  assert.equal(world.children(b.tab).length, 2);
  // A turn: each stand-in is told by its own pane, once.
  const before = world.log.length;
  a.view.status = 'working';
  b.view.status = 'working';
  await world.advance(3000);
  const fed = world.log.slice(before).filter(e => e.what === 'feed');
  assert.deepEqual(fed.map(e => e.pane).sort(), [a.pane, b.pane].sort());
  assert.equal(states(standIn(b)).at(-1), said('working'));
});

test('7A3: the copy that was never shown looks first and takes the first pane of the slot: the copy drawn in that tab takes it over with its stand-in, and the other finds its own', async () => {
  // (The first pane's tab is in the layout already; its copy starts a little later.)
  const at = world.open(null, 1, { blocks: [native(1, { slot: 'both' })] });
  const b = unshown(4);
  await world.advance(8000);
  assert.equal(b.agent.paneId, at.pane, 'the first of that slot anywhere');
  const first = standIns(at)[0];
  world.paneProps = { slot: 'both' };
  const view = world.view({ tab: at.tab, slot: 'both' });
  world.paneProps = {};
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  await world.advance(60000);
  assert.equal(agent.paneId, at.pane, 'its own tab says which pane it is');
  assert.equal(view.p.tab, at.tab, 'and it was not sent to another tab');
  assert.equal(b.agent.paneId, b.pane);
  assert.equal(agent.address, first.address, 'what stood for the pane is kept');
  assert.equal(standIns(at).length, 1);
  assert.equal(standIns(b).length, 1);
  assert.deepEqual([runs(), kills()], [2, 0]);
});

test('7A3: two panes opened without props in one tab: one stand-in each', async () => {
  const at = world.open(null, 1, { blocks: [native(1), native(2)] });
  const second = { machine: null, pane: `p${'2'.padStart(32, '0')}` };
  const agents = [1, 2].map(() => {
    const agent = new Agent(world.view({ tab: at.tab, slot: 'slot-1' }), world.cx());
    world.agents.push(agent);
    return agent;
  });
  await world.advance(60000);
  assert.deepEqual(agents.map(a => a.paneId).sort(), [at.pane, second.pane].sort());
  assert.equal(standIns(at).length, 1);
  assert.equal(standIns(second).length, 1);
  assert.deepEqual([runs(), kills()], [2, 0]);
});

test('7A3: a pane another copy held is free again when that copy closed', async () => {
  const a = drawn(1);
  await world.advance(8000);
  assert.equal(a.agent.paneId, a.pane);
  // The mod is loaded anew: the copy closes (its pane stays), and a new one starts.
  void a.agent.close(a.cx);
  await world.advance(1000, 10);
  world.paneProps = { slot: 'both' };
  const view = world.view({ tab: null, slot: 'both' });
  world.paneProps = {};
  const next = new Agent(view, world.cx());
  world.agents.push(next);
  await world.advance(8000);
  assert.equal(next.paneId, a.pane);
  assert.equal(standIns(a).length, 1);
});
