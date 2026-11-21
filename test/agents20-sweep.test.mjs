// tools/test.sh node test/agents20-sweep.test.mjs
// 11A1: a stand-in on a machine where none of this app's copies holds a pane any more.
// `sweep` ended the orphans of the copy's own machine only: the only Claude pane of a
// remote space closed while its tab was not shown since the app started (no copy of its
// own to end what stood for it), or its copy's kill did not land in the closing pane's
// quarter second, and Herdr kept an agent with its last state for a pane that is gone,
// until some native pane ran on that machine again. A copy on another machine ends it
// now. And what must never happen on the way: a stand-in a living pane still needs is
// ended (a pane another window made, a machine whose layout the app does not read, a
// pane whose copy has not looked yet), or one is ended by an address that is something
// else's by now. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  absent,
  native,
  pane,
  readable,
  standIn,
  unreadable,
} from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

// The stand-ins that live, each by its address and the last letter of its pane.
const live = () =>
  world
    .live()
    .filter(t => t.labels[LABEL])
    .map(t => `${t.address}:${t.labels[LABEL].slice(-1)}`)
    .join(' ');
const asked = (what, machine) => world.count(what, e => e.machine === machine);
const kills = () =>
  world.log.filter(e => e.what === 'hc kill').map(e => e.address);

// A pane here that runs, and one on "far" that never ran since the app started (its
// tab was not shown), with its stand-in from before.
async function hereAndFar(said = 'idle') {
  world.machine('far');
  const here = pane(null, 1);
  const there = absent('far', 2, 'slot-far', { said });
  await world.advance(30000);
  assert.ok(here.agent.seen, 'the pane here has its stand-in');
  assert.equal(world.count('hc kill'), 0);
  return { here, there };
}

test('11A1: the only native pane of another machine closed without a copy of its own: a pane that runs on this one ends what stood for it', async () => {
  const { here, there } = await hereAndFar();
  const beside = pane(null, 4);
  await world.advance(30000);
  world.closePane(there.pane);
  await world.advance(45000);
  assert.deepEqual(kills(), [there.terminal.address]);
  assert.equal(
    live(),
    `${standIn(here).address}:1 ${standIn(beside).address}:4`
  );
  // Read once in that machine's document before it ended, by one of the copies that
  // run for them all; and at rest after.
  assert.equal(asked('doc.get', 'far'), 1);
  const before = ['doc.get', 'hc kill', 'hc run', 'feed'].map(w =>
    world.count(w)
  );
  await world.advance(600000, 5000);
  assert.deepEqual(
    ['doc.get', 'hc kill', 'hc run', 'feed'].map(w => world.count(w)),
    before,
    'at rest'
  );
});

test('11A1: one conversation with a pane here and one on another machine; the far pane closes and its kill does not land: the copy that lives ends it', async () => {
  world.machine('far');
  const SLOT = 'both';
  const copyOf = tab => {
    world.paneProps = { slot: SLOT };
    const view = world.view({ tab, slot: SLOT });
    world.paneProps = {};
    const cx = world.cx();
    const agent = new Agent(view, cx);
    world.agents.push(agent);
    return { view, agent, cx };
  };
  const a = world.open(null, 1, { blocks: [native(1, { slot: SLOT })] });
  const b = world.open('far', 2, { blocks: [native(2, { slot: SLOT })] });
  await world.advance(1500);
  const inA = copyOf(a.tab);
  const inB = copyOf(b.tab);
  await world.advance(30000);
  assert.equal(inA.agent.paneId, a.pane);
  assert.equal(inB.agent.paneId, b.pane);
  const theirs = inB.agent.address;
  assert.ok(theirs.startsWith('far/'));
  // The far pane closes; in its quarter second the machine does not answer.
  world.closePane(b.pane);
  world.away('far', true);
  world.agents.splice(world.agents.indexOf(inB.agent), 1);
  void inB.agent.close(inB.cx);
  await world.advance(300, 20);
  assert.equal(world.terms.get(theirs).state, 'live', 'the kill did not land');
  world.away('far', false);
  await world.advance(60000);
  assert.equal(world.terms.get(theirs).state, 'gone');
  assert.equal(live(), `${inA.agent.address}:1`);
});

test('11A1: not on a machine whose layout the app does not read (a pane another window made since is not in its list), nor on one that is away; ended once the layout reads again', async () => {
  for (const how of ['unreadable', 'away']) {
    forgetAll();
    world.reset();
    const { there } = await hereAndFar();
    if (how === 'away') world.away('far', true);
    else unreadable('far');
    await world.advance(2000);
    // (What the app lists of that machine is as it last read it: made to list no
    // native pane there, as after a close it did read.)
    const m = world.machine('far');
    m.model.spaces[0].tabs[0].root.children =
      m.model.spaces[0].tabs[0].root.children.filter(b => !b.content.mod);
    const before = asked('doc.get', 'far');
    await world.advance(300000, 5000);
    assert.equal(world.count('hc kill'), 0, how);
    assert.equal(
      asked('doc.get', 'far'),
      before,
      `${how}: nothing asked of it`
    );
    world.closePane(there.pane);
    if (how === 'away') world.away('far', false);
    else readable('far');
    await world.advance(60000);
    assert.deepEqual(kills(), [there.terminal.address], how);
  }
});

test("11A1: a pane the app's list does not have yet and the machine's document does (another window made it a moment ago): what stands for it is not ended", async () => {
  const { there } = await hereAndFar();
  // The app's list is behind the document, in a layout it reads.
  const m = world.machine('far');
  const whole = JSON.stringify(m.model);
  m.model.spaces[0].tabs[0].root.children =
    m.model.spaces[0].tabs[0].root.children.filter(b => !b.content.mod);
  assert.ok(!world.panes().some(p => p.pane === there.pane));
  await world.advance(120000, 5000);
  assert.ok(asked('doc.get', 'far') >= 1, 'looked into, in the document');
  assert.equal(world.count('hc kill'), 0);
  assert.equal(there.terminal.state, 'live');
  // The app has read it: nothing more is asked.
  m.model = JSON.parse(whole);
  await world.advance(30000);
  const before = asked('doc.get', 'far');
  await world.advance(300000, 5000);
  assert.equal(asked('doc.get', 'far'), before);
  assert.equal(world.count('hc kill'), 0);
});

test('11A1: a pane of another machine whose copy has not looked yet (its tab not shown) keeps its stand-in, and nothing is asked of that machine', async () => {
  const { there } = await hereAndFar();
  const before = asked('doc.get', 'far');
  await world.advance(600000, 5000);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(there.terminal.state, 'live');
  assert.equal(asked('doc.get', 'far'), before);
});

test('11A1: what changed while the document was read: the address is something else by now (a shell; a living pane), the pane is listed after all, the layout is no longer read: not ended', async () => {
  for (const now of ['a shell', 'a living pane', 'listed since', 'not read']) {
    forgetAll();
    world.reset();
    const { there } = await hereAndFar();
    const m = world.machine('far');
    const whole = JSON.stringify(m.model);
    world.closePane(there.pane);
    const other = world.open('far', 3);
    const release = world.hold('doc.get');
    const before = asked('doc.get', 'far');
    // (The read is out, and held: the fake core logs a call as it lets it through.)
    await world.advance(45000);
    if (now === 'a shell') there.terminal.labels = {};
    if (now === 'a living pane')
      there.terminal.labels = {
        ...there.terminal.labels,
        [LABEL]: other.pane.slice('far/'.length),
      };
    if (now === 'listed since') m.model = JSON.parse(whole);
    if (now === 'not read') m.layout = 'unavailable';
    release();
    await world.advance(900, 100);
    assert.ok(asked('doc.get', 'far') > before, 'the read came back');
    assert.equal(world.count('hc kill'), 0, now);
    assert.equal(there.terminal.state, 'live', now);
  }
});

test('11A1: a machine on which a copy of this app holds a pane is that copy’s to sweep: no other asks anything of it', async () => {
  world.machine('far');
  const here = pane(null, 1);
  const far = pane('far', 3);
  const there = absent('far', 2, 'slot-far', { said: 'idle' });
  await world.advance(30000);
  assert.ok(here.agent.seen && far.agent.seen);
  const before = asked('doc.get', 'far');
  world.closePane(there.pane);
  await world.advance(45000);
  assert.deepEqual(
    kills(),
    [there.terminal.address],
    'by the copy on that machine'
  );
  assert.equal(asked('doc.get', 'far'), before);
});

test('11A1: a machine that reads ready and does not answer is asked ever more rarely, not every twenty seconds for good', async () => {
  const { there } = await hereAndFar();
  world.closePane(there.pane);
  world.before = (method, params) => {
    if (params.on === 'far') throw new Error('far does not answer');
  };
  await world.advance(1800000, 5000);
  const tries = asked('doc.get', 'far');
  assert.ok(tries >= 3 && tries <= 12, `${tries} reads in half an hour`);
  assert.equal(world.count('hc kill'), 0);
  // It answers again: ended at the next look.
  world.before = null;
  await world.advance(330000, 5000);
  assert.deepEqual(kills(), [there.terminal.address]);
  // What failed then is forgotten: the next time it does not answer, it is asked again
  // soon at first.
  const next = absent('far', 5, 'slot-next', { said: 'idle' });
  await world.advance(30000);
  world.closePane(next.pane);
  const silent = (method, params) => {
    if (params.on === 'far') throw new Error('far does not answer');
  };
  world.before = silent;
  const before = asked('doc.get', 'far');
  await world.advance(100000, 5000);
  assert.ok(asked('doc.get', 'far') - before >= 2, 'twice in 100 s');
});

// g11 (tools/reviews/mutations-pass11.tsv).
test('11A1: the copy that asked closes while the far machine\'s document is read: it ends nothing there; the next copy that runs does', async () => {
  const { here, there } = await hereAndFar();
  world.closePane(there.pane);
  const release = world.hold('doc.get');
  const before = asked('doc.get', 'far');
  // (The read is out, and held.)
  await world.advance(45000);
  world.closePane(here.pane);
  world.agents.splice(world.agents.indexOf(here.agent), 1);
  void here.agent.close(here.cx);
  release();
  await world.advance(900, 100);
  assert.ok(asked('doc.get', 'far') > before, 'the read came back');
  assert.equal(kills().includes(there.terminal.address), false);
  assert.equal(there.terminal.state, 'live');
  // (An orphan it was: a copy that runs ends it.)
  pane(null, 4);
  await world.advance(60000);
  assert.equal(there.terminal.state, 'gone');
});
