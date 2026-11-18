// The Agent class (mod/agent.js) against a fake herdr-core and app (stubs/core.mjs): the
// stand-in terminal, its block in the tab's document, and what must never happen to the
// person's layout.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { ids, setShared, shared, world } from './stubs/core.mjs';

const { Agent } = await import('../mod/agent.js');
const { LABEL, placeOf } = await import('../mod/standin.js');

const SWITCH = 'my-claude.agent';
const bare = id => String(id).slice(String(id).lastIndexOf('/') + 1);

// A native pane in a tab of its own, its agent on the world's clock. `claude`: the
// machine Claude runs on, when that is not the space's.
function pane(machine, n, { claude = machine, open, view } = {}) {
  const at = world.open(machine, n, open);
  const v = world.view({
    tab: at.tab,
    slot: `slot-${n}`,
    machine: claude,
    ...view,
  });
  const cx = world.cx();
  const agent = new Agent(v, cx);
  world.agents.push(agent);
  return { ...at, machine, view: v, agent, cx };
}
const standIns = p =>
  world.live(p.machine).filter(t => t.labels[LABEL] === bare(p.pane));
const standIn = p => standIns(p)[0] ?? null;
const blockOf = (p, terminal) =>
  world
    .children(p.tab)
    .find(b => b.content.terminal === bare(terminal.address)) ?? null;
const hasNoRoom = doc => JSON.stringify(doc).includes('"px":0');

beforeEach(() => {
  world.reset();
  world.machine('far');
});

test("a pane gets a stand-in on its space's machine and a block of no room, last in its tab", async () => {
  for (const machine of [null, 'far']) {
    world.reset();
    world.machine('far');
    const p = pane(machine, 7);
    await world.advance(3000);
    const terminal = standIn(p);
    assert.equal(terminal.address, machine ? 'far/t1' : 't1');
    const last = world.children(p.tab).at(-1);
    // In the machine's own document the ids are bare.
    assert.deepEqual(last.content, { terminal: 't1' });
    assert.equal(last.size.px, 0);
    assert.match(last.id, /^p[0-9a-f]{32}$/);
    assert.equal(world.children(p.tab).length, 2);
    assert.deepEqual(terminal.heard.slice(0, 2), [
      's state=idle:app=claude-code',
      't Claude Code',
    ]);
    assert.equal(p.agent.speaks, true);
    assert.equal(p.agent.error ?? null, null);
    assert.equal(world.count('hc run'), 1);
    assert.equal(world.count('doc.set'), 1);
    // A change of the pane's state is told to it.
    p.view.status = 'working';
    await world.advance(1000);
    assert.equal(terminal.heard.at(-3), 's state=working:app=claude-code');
  }
});

test("the stand-in starts where Claude works, or in the space's folder when Claude is on another machine", async () => {
  const same = pane('far', 1, { view: { cwd: '/srv/code' } });
  const other = pane('far', 2, {
    claude: null,
    view: { cwd: '/Users/me/code' },
  });
  await world.advance(3000);
  assert.equal(
    world.log.find(
      e => e.what === 'hc run' && e.address === standIn(same).address
    ).cwd,
    '/srv/code'
  );
  // The space's own folder ("/work" in this world), not a folder of another machine.
  const run = world.log.find(
    e => e.what === 'hc run' && e.address === standIn(other).address
  );
  assert.equal(run.cwd, '/work');
  assert.equal(run.machine, 'far');
  assert.ok(!standIn(other).heard.some(line => line.startsWith('d ')));
});

test('a write that meets a newer document is made again onto that one', async () => {
  const p = pane(null, 1);
  const release = world.hold('hc run');
  await world.advance(1000);
  // While the stand-in starts, the person opens another tab: the document moves on.
  const later = world.open(null, 2);
  release();
  await world.advance(3000);
  assert.equal(world.count('doc.set'), 2);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(world.children(later.tab).length, 1);
});

test('nothing is written while the app has not read the layout', async () => {
  const p = pane('far', 1);
  world.machine('far').layout = 'loading';
  await world.advance(20000);
  assert.equal(world.count('doc.set'), 0);
  assert.match(p.agent.error, /not ready/);
  assert.equal(p.agent.speaks, false);
});

// 2A1
test('when the switch goes off every pane stops speaking for Herdr and ends its stand-in, once', async () => {
  const a = pane(null, 1);
  const b = pane('far', 2);
  await world.advance(3000);
  assert.equal(a.agent.speaks && b.agent.speaks, true);
  setShared(SWITCH, {
    off: true,
    app: world.version,
    why: 'a test',
    at: world.now,
  });
  // At once: the pane rings and notes for itself again.
  assert.equal(a.agent.speaks || b.agent.speaks, false);
  await world.advance(5000);
  assert.equal(world.live().length, 0);
  assert.equal(world.count('hc kill'), 2);
  await world.advance(60000);
  assert.equal(world.count('hc kill'), 2);
  assert.equal(world.count('hc run'), 2);
  assert.equal(a.agent.error ?? null, null);
});

test('a pane that starts with the switch off ends the stand-in an earlier run left it', async () => {
  const a = pane(null, 1);
  await world.advance(3000);
  // The app starts again: a new copy of the pane, the stand-in still there.
  world.agents.length = 0;
  setShared(SWITCH, {
    off: true,
    app: world.version,
    why: 'a test',
    at: world.now,
  });
  const again = new Agent(a.view, world.cx());
  world.agents.push(again);
  await world.advance(3000);
  assert.equal(world.live().length, 0);
  assert.equal(world.count('hc run'), 1);
});

// 2A2
test('a machine that goes offline right after a write is not an unreadable layout', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  assert.equal(world.count('doc.set'), 1);
  world.away('far', true);
  await world.advance(10000);
  // It comes back: the core answers at once, the app reads the layout only seconds later.
  world.appLag = 3000;
  world.away('far', false);
  await world.advance(60000);
  assert.equal(world.count('doc.set'), 1);
  assert.equal(shared(SWITCH), null);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(world.count('hc kill'), 0);
  await world.advance(600000);
  assert.equal(p.agent.speaks, true);
});

test('a link that comes and goes: what the machine answered before a drop does not count after it', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  world.appLag = 4000;
  world.away('far', true);
  await world.advance(6000);
  // Back for two seconds: the machine answers, the app has not read yet. Gone again.
  world.away('far', false);
  await world.advance(2000);
  world.away('far', true);
  await world.advance(9000);
  world.away('far', false);
  await world.advance(120000);
  assert.equal(world.count('doc.set'), 1);
  assert.equal(shared(SWITCH), null);
  assert.ok(blockOf(p, standIn(p)));
});

test('a machine offline for an hour after a write: nothing is taken out when it comes back', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  world.away('far', true);
  await world.advance(3600000, 5000);
  // However long the app takes to read it then: the watch was over long ago.
  world.appLag = 25000;
  world.away('far', false);
  await world.advance(600000);
  assert.equal(world.count('doc.set'), 1);
  assert.equal(shared(SWITCH), null);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(world.count('hc kill'), 0);
  assert.equal(p.agent.speaks, true);
});

test('a layout the app cannot read after the write: the block comes out, the layout reads again, the switch goes off', async () => {
  world.cannotRead = hasNoRoom;
  const p = pane('far', 1);
  const other = pane(null, 2);
  await world.advance(1000);
  assert.equal(
    world.machine('far').doc.value.spaces[0].tabs[0].root.children.length,
    2
  );
  await world.advance(3000);
  assert.equal(world.machine('far').layout, 'unavailable');
  // Not at the first sight of it: the machine must answer twice, seconds apart.
  assert.equal(shared(SWITCH), null);
  await world.advance(20000);
  assert.equal(world.children(p.tab).length, 1);
  assert.equal(world.machine('far').layout, 'ready');
  assert.deepEqual(
    { off: shared(SWITCH).off, app: shared(SWITCH).app },
    { off: true, app: world.version }
  );
  await world.advance(5000);
  assert.equal(world.live().length, 0);
  assert.equal(p.agent.speaks || other.agent.speaks, false);
  // Under this version of the app no pane writes a block again.
  const sets = world.count('doc.set');
  await world.advance(600000);
  assert.equal(world.count('doc.set'), sets);
});

test('a layout unreadable for another reason: taking the block out does not cure it, the switch stays on', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  // Someone else's write, right after the pane's: the app cannot read the machine at all.
  world.cannotRead = (doc, name) => name === 'far';
  world.machine('far').readAt = world.now;
  await world.advance(120000);
  assert.equal(world.machine('far').layout, 'unavailable');
  assert.equal(shared(SWITCH), null);
  assert.ok(standIn(p));
  // Put right by whoever broke it: the pane is an agent again.
  world.cannotRead = () => false;
  world.machine('far').readAt = world.now;
  await world.advance(600000);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(p.agent.speaks, true);
});

// 2A3
test('a stand-in that ends at once is not started every three seconds', async () => {
  world.onRun = terminal => {
    terminal.state = 'gone';
  };
  pane(null, 1);
  await world.advance(600000);
  assert.ok(
    world.count('hc run') <= 9,
    `${world.count('hc run')} starts in ten minutes`
  );
  assert.ok(
    world.count('doc.set') <= 9,
    `${world.count('doc.set')} writes in ten minutes`
  );
});

test('a block that keeps being taken out is written ever more rarely, and often again once it stays', async () => {
  const p = pane(null, 1);
  let takenOut = true;
  world.agents.push({
    tick() {
      const kids = world.children(p.tab);
      if (!takenOut || kids.length < 2) return;
      kids.pop();
      world.changed(world.machine(null), true);
    },
  });
  await world.advance(600000);
  const writes = world.count('doc.set');
  assert.ok(writes <= 9, `${writes} writes in ten minutes`);
  assert.equal(world.count('hc run'), 1);
  takenOut = false;
  await world.advance(300000);
  assert.equal(p.agent.speaks, true);
  // Seen once, the count starts again: the next loss is looked into within seconds.
  world.children(p.tab).pop();
  world.changed(world.machine(null), true);
  await world.advance(5000);
  assert.equal(world.count('doc.set'), writes + 2);
});

// 2A4
test('the keyboard is handed to the pane only while the person is still there', async () => {
  const p = pane(null, 1);
  const elsewhere = world.open(null, 2);
  await world.advance(3000);
  const terminal = standIn(p);
  const at = world.panes().find(x => x.terminal === terminal.address);
  // The person goes to the agent: Herdr focuses the stand-in.
  world.focus = { pane: at.pane, terminal: at.terminal };
  p.agent.frame(p.cx);
  assert.deepEqual(world.ran.at(-1), ['pane.focus', { pane: p.pane }]);
  await world.advance(200, 10);
  assert.equal(p.view.took, 2);
  // Again, and a quick second jump takes them to another pane before the timers run.
  world.focus = { pane: at.pane, terminal: at.terminal };
  p.agent.frame(p.cx);
  await world.advance(20, 10);
  world.focus = { pane: elsewhere.pane, terminal: null };
  await world.advance(300, 10);
  assert.equal(p.view.took, 2);
});

test('a pane that cannot take the focus stops asking after five times a second, and is drawn again after it', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const at = world.panes().find(x => x.terminal === standIn(p).address);
  const before = world.ran.length;
  for (let i = 0; i < 8; i += 1) {
    world.focus = { pane: at.pane, terminal: at.terminal };
    p.agent.frame(p.cx);
  }
  assert.equal(world.ran.length - before, 5);
  const notified = world.notified;
  world.focus = { pane: at.pane, terminal: at.terminal };
  await world.advance(1100, 100);
  assert.ok(world.notified > notified, 'the pane asked to be drawn again');
  p.agent.frame(p.cx);
  assert.equal(world.ran.length - before, 6);
});

test("before the pane has found its stand-in, the keyboard is handed over by the stand-in's labels", async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const terminal = standIn(p);
  const at = world.panes().find(x => x.terminal === terminal.address);
  // The app starts again; the tab is shown for the first time by a jump to the agent.
  const view = world.view({ tab: p.tab, slot: 'slot-1' });
  view.session.snapshotAt = 0;
  const again = new Agent(view, world.cx());
  world.focus = { pane: at.pane, terminal: at.terminal };
  again.frame(world.cx());
  assert.deepEqual(world.ran.at(-1), ['pane.focus', { pane: p.pane }]);
  // Another pane's stand-in is not this pane's to answer for.
  const other = new Agent(
    world.view({ tab: p.tab, slot: 'slot-9' }),
    world.cx()
  );
  const ran = world.ran.length;
  world.focus = { pane: at.pane, terminal: at.terminal };
  other.frame(world.cx());
  assert.equal(world.ran.length, ran);
});

// 2A5 (2R10)
test('a stand-in that lives without its fifo is ended and replaced, not kept', async () => {
  const p = pane('far', 1);
  await world.advance(3000);
  const deaf = standIn(p);
  deaf.fifo = false;
  p.view.status = 'working';
  await world.advance(120000);
  assert.equal(deaf.state, 'gone');
  assert.equal(
    world.count('hc kill', e => e.address === deaf.address),
    1
  );
  const next = standIn(p);
  assert.notEqual(next.address, deaf.address);
  assert.equal(standIns(p).length, 1);
  assert.ok(blockOf(p, next));
  assert.ok(next.heard.includes('s state=working:app=claude-code'));
  assert.equal(p.agent.speaks, true);
});

// 2A6
test('a pane closed while its stand-in is being started leaves neither terminal nor block', async () => {
  const p = pane(null, 1, { open: { blocks: undefined } });
  const neighbour = {
    type: 'block',
    id: ids.pane(50),
    content: { terminal: 't99' },
  };
  world.children(p.tab).push(neighbour);
  world.terms.set('t99', {
    address: 't99',
    machine: null,
    state: 'live',
    labels: {},
    heard: [],
  });
  world.changed(world.machine(null), true);
  const release = world.hold('hc run');
  await world.advance(1000);
  assert.equal(world.count('hc run'), 1);
  // The person closes the pane; its copy is told, and is out of the app's list by then.
  world.closePane(p.pane);
  const closing = p.agent.close(p.cx);
  await world.advance(300, 50);
  release();
  await closing;
  await world.advance(5000);
  assert.equal(world.count('doc.set'), 0);
  assert.deepEqual(
    world.live().map(t => t.address),
    ['t99']
  );
  assert.equal(world.children(p.tab).length, 1);
});

test('a pane closed while its block is being written ends the stand-in it made', async () => {
  const p = pane(null, 1);
  const write = world.hold('doc.set');
  await world.advance(1000);
  assert.equal(world.live().length, 1);
  world.closePane(p.pane);
  const closing = p.agent.close(p.cx);
  await world.advance(300, 50);
  write();
  await closing;
  await world.advance(5000);
  assert.equal(world.live().length, 0);
});

test('closing: the stand-in ends with a closed pane, and stays when it is the app that closes', async () => {
  const closed = pane(null, 1);
  const kept = pane(null, 2);
  await world.advance(3000);
  // The app quits: every pane is told, and every pane is still in its list.
  const quitting = kept.agent.close(kept.cx);
  // This one the person closed: it has left the list when the pane looks.
  world.closePane(closed.pane);
  const closing = closed.agent.close(closed.cx);
  await world.advance(150, 50);
  assert.equal(
    world.count('hc kill'),
    0,
    'not before the app can have taken it off its list'
  );
  await world.advance(100, 50);
  await Promise.all([quitting, closing]);
  assert.deepEqual(
    world.live().map(t => t.address),
    [standIn(kept).address]
  );
});

// 2A7
test('a pane id that is no pane id never becomes a path', async () => {
  const at = world.open(null, 1, {
    blocks: [
      {
        type: 'block',
        id: '../../../tmp/x',
        content: { mod: 'my-claude', props: {} },
      },
    ],
  });
  const view = world.view({ tab: at.tab, slot: 'slot-1' });
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  await world.advance(600000);
  assert.equal(world.count('hc run'), 0);
  assert.equal(world.count('feed'), 0);
  assert.equal(world.count('doc.set'), 0);
  assert.match(agent.error, /not in a layout document/);
});

// 2A8
test("a block for the stand-in's address in another tab does not count as its place", async () => {
  // The pane's stand-in lives, and the block that names its address is in another tab
  // (an address given again after the core started anew; a pane moved to another tab).
  const stale = world.open(null, 2, {
    blocks: [
      { type: 'block', id: ids.pane(2), content: { terminal: 't7' } },
      { type: 'block', id: ids.pane(3), content: { terminal: 't1' }, size: { px: 0 } },
    ],
  });
  const add = (address, labels) =>
    world.terms.set(address, { address, machine: null, state: 'live', labels, heard: [], fifo: true });
  add('t7', {});
  add('t1', { [LABEL]: ids.pane(1), 'my-claude.slot': 'slot-1' });
  world.machine(null).count = 2;
  const p = pane(null, 1);
  await world.advance(120000);
  const terminal = standIn(p);
  const place = placeOf(world.machine(null).doc.value, bare(terminal.address));
  assert.equal(place.tab, bare(p.tab));
  assert.equal(p.agent.speaks, true);
  assert.equal(world.children(stale.tab).length, 1);
  assert.equal(world.terms.get('t1').state, 'gone');
});

// 2T10
test('what starts in a zoomed pane in view is told once the person looks away', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const terminal = standIn(p);
  const told = terminal.heard.length;
  world.zoomed = p.pane;
  p.view.status = 'working';
  await world.advance(3000);
  assert.equal(
    terminal.heard.length,
    told,
    'nothing is said while the person watches'
  );
  p.view.drawnAt = world.now - 5000;
  await world.advance(1000);
  assert.equal(terminal.heard.at(-3), 's state=working:app=claude-code');
  // Told as working, the end is told too, zoomed or not.
  p.view.drawnAt = undefined;
  p.view.status = 'done';
  await world.advance(1000);
  assert.equal(terminal.heard.at(-3), 's state=idle:app=claude-code');
});

// 2T7
test('error holds the last failure and nothing once it works', async () => {
  const p = pane('far', 1);
  world.away('far', true);
  await world.advance(3000);
  assert.match(p.agent.error, /unreachable/);
  assert.equal(p.agent.speaks, false);
  world.away('far', false);
  await world.advance(600000);
  assert.equal(p.agent.error, null);
  assert.equal(p.agent.speaks, true);
});

// 2X7
test('the sweep ends stand-ins whose pane is gone, and only those', async () => {
  const p = pane(null, 1);
  const far = pane('far', 2);
  await world.advance(3000);
  const add = (address, machine, labels) =>
    world.terms.set(address, {
      address,
      machine,
      state: 'live',
      labels,
      heard: [],
      created_ms: world.now,
    });
  add('t40', null, { [LABEL]: ids.pane(77) }); // its pane is gone
  add('t41', null, {}); // no stand-in at all
  add('far/t42', 'far', { [LABEL]: ids.pane(78) });
  await world.advance(25000);
  assert.deepEqual(
    world
      .live()
      .map(t => t.address)
      .sort(),
    [standIn(p).address, standIn(far).address, 't41'].sort()
  );
  // A list of panes that lacks this pane itself (a layout half in) says nothing about
  // which panes are gone.
  add('far/t43', 'far', { [LABEL]: ids.pane(79) });
  const model = world.machine('far').model;
  const kids = model.spaces[0].tabs[0].root.children;
  kids.splice(kids.findIndex(b => b.content.mod), 1);
  await world.advance(25000);
  assert.ok(world.terms.get('far/t43').state === 'live');
});

// 2A10
test('a pane that traded places with the stand-in gets its place back', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const terminal = standIn(p);
  const block = blockOf(p, terminal);
  // pane.swap toward the edge: the native pane sits in the place of no room.
  world.swap(p.pane, block.id);
  assert.equal(world.children(p.tab)[1].content.mod, 'my-claude');
  assert.equal(world.children(p.tab)[1].size.px, 0);
  await world.advance(2000);
  assert.deepEqual(world.ran.at(-1), [
    'pane.swap',
    { pane: block.id, target: p.pane },
  ]);
  const kids = world.children(p.tab);
  assert.equal(kids[0].content.mod, 'my-claude');
  assert.equal(kids[0].size, undefined);
  assert.equal(kids[1].size.px, 0);
  // And it stays so: the document is not asked for again and again.
  const reads = world.count('doc.get');
  await world.advance(60000);
  assert.equal(world.count('doc.get'), reads);
  assert.equal(world.ran.filter(([name]) => name === 'pane.swap').length, 1);
});

test('a shell that traded places with the stand-in gets its place back; a pane put after it is left', async () => {
  const p = pane(null, 1);
  const shell = {
    type: 'block',
    id: ids.pane(60),
    content: { terminal: 't60' },
    size: { weight: 0.5 },
  };
  world.terms.set('t60', {
    address: 't60',
    machine: null,
    state: 'live',
    labels: {},
    heard: [],
  });
  world.children(p.tab).push(shell);
  world.changed(world.machine(null), true);
  await world.advance(3000);
  const block = blockOf(p, standIn(p));
  assert.equal(world.children(p.tab).at(-1).id, block.id);
  world.swap(shell.id, block.id);
  await world.advance(2000);
  assert.deepEqual(
    world
      .children(p.tab)
      .map(b => [b.content.terminal ?? 'native', b.size ?? null]),
    [
      ['native', null],
      ['t60', { weight: 0.5 }],
      [bare(standIn(p).address), { px: 0 }],
    ]
  );
  // Moved to the edge by its grip: the stand-in keeps its place of no room, nothing to do.
  const kids = world.children(p.tab);
  kids.push(kids.splice(1, 1)[0]);
  world.changed(world.machine(null), true);
  const swaps = world.ran.filter(([name]) => name === 'pane.swap').length;
  await world.advance(60000);
  assert.equal(
    world.ran.filter(([name]) => name === 'pane.swap').length,
    swaps
  );
  assert.equal(world.count('doc.get', e => e.machine === null) <= 4, true);
});

test('the block is made so that no drag gives it room', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  assert.equal(blockOf(p, standIn(p)).max, 0);
});
