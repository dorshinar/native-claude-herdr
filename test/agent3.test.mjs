// The Agent class against the fake core and app (stubs/core.mjs): what the third pass of
// reviews found (3A1 to 3A10 in tools/reviews/findings.md). The second pass's cases are in
// agent.test.mjs.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { ids, setShared, shared, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { agentSwitch } = await import('../mod/agentswitch.js');
const { LABEL, MADE, MAKE } = await import('../mod/standin.js');

const SWITCH = 'my-claude.agent';
const bare = id => String(id).slice(String(id).lastIndexOf('/') + 1);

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
const shown = p => world.panes().find(x => x.terminal === standIn(p).address);
const swaps = () => world.ran.filter(([name]) => name === 'pane.swap').length;
const hasNoRoom = doc => JSON.stringify(doc).includes('"px":0');
const shell = (n, terminal, more = {}) => {
  world.terms.set(terminal, {
    address: terminal,
    machine: null,
    state: 'live',
    labels: {},
    heard: [],
  });
  return { type: 'block', id: ids.pane(n), content: { terminal }, ...more };
};
const native = n => ({
  type: 'block',
  id: ids.pane(n),
  content: { mod: 'my-claude', props: {} },
});
const inPlace = p => {
  const kids = world.children(p.tab);
  const own = kids.find(b => b.content.mod);
  return (
    own.size === undefined && kids.filter(b => b.size?.px === 0).length === 1
  );
};

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

// 3A1
test('a read of the document that fails is not the last word on a pane that traded places', async () => {
  const p = pane(null, 1, { open: { blocks: [shell(40, 't40'), native(1)] } });
  await world.advance(3000);
  const block = blockOf(p, standIn(p));
  let fails = 1;
  world.before = method => {
    if (method === 'doc.get' && fails-- > 0)
      throw new Error('the core is busy');
  };
  world.swap(p.pane, block.id);
  assert.equal(inPlace(p), false);
  await world.advance(60000);
  assert.equal(inPlace(p), true);
  assert.equal(swaps(), 1);
});

test('a read that comes before the app saved the swap is followed by one more', async () => {
  const p = pane(null, 1, { open: { blocks: [shell(40, 't40'), native(1)] } });
  await world.advance(3000);
  const block = blockOf(p, standIn(p));
  const m = world.machine(null);
  // The app shows the panes in their new places at once and saves a moment later.
  const before = structuredClone(m.doc.value);
  world.swap(p.pane, block.id);
  const after = m.doc.value;
  m.doc.value = before;
  await world.advance(1500, 500);
  assert.equal(swaps(), 0);
  m.doc.value = after;
  m.doc.version += 1;
  await world.advance(5000);
  assert.equal(inPlace(p), true);
  assert.equal(swaps(), 1);
  // And that is all: nothing is read again and again once all is in place.
  const reads = world.count('doc.get');
  await world.advance(600000);
  assert.equal(world.count('doc.get'), reads);
});

test('a swap the app does not carry out is asked for ever more rarely, not every second', async () => {
  const p = pane(null, 1, { open: { blocks: [shell(40, 't40'), native(1)] } });
  await world.advance(3000);
  world.swap(p.pane, blockOf(p, standIn(p)).id);
  world.ignores.add('pane.swap');
  const reads = world.count('doc.get');
  await world.advance(300000);
  assert.ok(swaps() >= 2 && swaps() <= 6, `${swaps()} swaps in five minutes`);
  assert.ok(
    world.count('doc.get') - reads <= 8,
    `${world.count('doc.get') - reads} reads`
  );
  // The app is itself again: the next try puts the pane back.
  world.ignores.clear();
  await world.advance(300000);
  assert.equal(inPlace(p), true);
});

// 3A3
test('an app that first fails on the block long after the write: the count runs to its end', async () => {
  world.cannotRead = hasNoRoom;
  world.appLag = 35000;
  const p = pane('far', 1);
  await world.advance(36000);
  world.appLag = 1000;
  await world.advance(3000);
  assert.equal(world.machine('far').layout, 'unavailable');
  await world.advance(30000);
  assert.equal(world.children(p.tab).length, 1);
  assert.equal(world.machine('far').layout, 'ready');
  assert.equal(shared(SWITCH)?.off, true);
});

test('a machine that does not answer the watch is told again as soon as it is back', async () => {
  const p = pane('far', 1);
  await world.advance(1000);
  world.away('far', true);
  await world.advance(45000);
  // Herdr cannot hear the pane now: it rings for itself.
  assert.equal(p.agent.speaks, false);
  world.away('far', false);
  p.view.status = 'working';
  await world.advance(20000);
  assert.ok(standIn(p).heard.includes('s state=working:app=claude-code'));
  assert.equal(p.agent.speaks, true);
});

test('while its machine is away a pane rings for itself: Herdr cannot hear it', async () => {
  const p = pane('far', 1);
  await world.advance(5000);
  assert.equal(p.agent.speaks, true);
  world.away('far', true);
  await world.advance(1000);
  assert.equal(p.agent.speaks, false);
  world.away('far', false);
  await world.advance(5000);
  assert.equal(p.agent.speaks, true);
});

// 3A5
test('what was typed under a stand-in goes to the pane it stands for, and to no other', async () => {
  const a = pane(null, 1);
  const b = pane(null, 2);
  await world.advance(3000);
  // Two quick jumps: to a, then on to b.
  world.focus = { pane: shown(a).pane, terminal: shown(a).terminal };
  a.agent.keys.frame(a.cx);
  await world.advance(200, 10);
  world.focus = { pane: shown(b).pane, terminal: shown(b).terminal };
  b.agent.keys.frame(b.cx);
  await world.advance(200, 10);
  b.view.box = 'z';
  // The command reaches every native pane of the tab being shown.
  for (const p of [a, b]) p.agent.keys.typed(`${standIn(b).address} 1 xy`, p.cx);
  assert.equal(a.view.box, '');
  assert.equal(b.view.box, 'xyz');
  // The person went on: what still comes for a is a's, behind what its box holds.
  a.view.box = 'draft';
  for (const p of [a, b]) p.agent.keys.typed(`${standIn(a).address} 2 q`, p.cx);
  assert.equal(a.view.box, 'draftq');
  assert.equal(b.view.box, 'xyz');
  // A text has spaces of its own; a terminal that is nobody's stand-in is nobody's.
  for (const p of [a, b]) p.agent.keys.typed(`${standIn(b).address} 3  a b`, p.cx);
  assert.equal(b.view.box, 'xy a bz');
  assert.equal(a.agent.keys.typed('t99 4 lost', a.cx), false);
});

// 3A4 (the pane's half: whoever passes text on cannot know that it arrived)
test('text passed on is offered again and again, longer each time: each character is taken once', async () => {
  const p = pane(null, 1);
  // A pane just made stands for nothing yet: the first offer finds nobody.
  assert.equal(p.agent.keys.typed('t1 5 a', p.cx), false);
  await world.advance(3000);
  const to = (n, text) =>
    p.agent.keys.typed(`${standIn(p).address} ${n} ${text}`, p.cx);
  world.focus = { pane: shown(p).pane, terminal: shown(p).terminal };
  p.agent.keys.frame(p.cx);
  await world.advance(200, 10);
  p.view.box = 'z';
  // The next offer brings what the first one held too.
  assert.equal(to(5, 'ab'), true);
  assert.equal(p.view.box, 'abz');
  // The same again, and an older one that comes late: nothing twice.
  assert.equal(to(5, 'ab'), true);
  assert.equal(to(5, 'a'), true);
  assert.equal(p.view.box, 'abz');
  to(5, 'abc');
  assert.equal(p.view.box, 'abcz');
  // Another number: another text, whole.
  to(6, 'ab');
  assert.equal(p.view.box, 'abcabz');
  // The earlier one offered once more after the later one began (its last offer came
  // late), and the later one again: still nothing twice.
  to(5, 'abc');
  to(6, 'ab');
  assert.equal(p.view.box, 'abcabz');
  to(6, 'abd');
  assert.equal(p.view.box, 'abcabdz');
  // Only the last few are remembered: an old number that comes back is a new text.
  for (let n = 10; n < 20; n += 1) to(n, '.');
  to(5, 'abc');
  assert.equal(p.view.box, 'abcabd..........abcz');
});

// 3A6
test('two copies of a pane that attach at once end with one stand-in and one block', async () => {
  const p = pane(null, 1);
  // The same pane in a second window: a copy of its own.
  const twin = new Agent(
    world.view({ tab: p.tab, slot: 'slot-1' }),
    world.cx()
  );
  world.agents.push(twin);
  const release = world.hold('hc run');
  await world.advance(1000);
  release();
  await world.advance(1000);
  assert.equal(world.count('hc run'), 2, 'each started one');
  await world.advance(40000);
  assert.equal(standIns(p).length, 1);
  assert.equal(world.children(p.tab).length, 2);
  assert.equal(p.agent.address, twin.address);
  assert.equal(p.agent.speaks && twin.speaks, true);
  // The one that stays hears what there is to say from either copy.
  p.view.status = 'working';
  await world.advance(2000);
  assert.equal(
    standIn(p).heard.findLast(l => l.startsWith('s ')),
    's state=working:app=claude-code'
  );
});

// 3A8
test('a list of panes the app can no longer bring up to date ends no stand-in', async () => {
  const p = pane('far', 1);
  await world.advance(70000);
  world.cannotRead = (doc, name) => name === 'far';
  world.machine('far').readAt = world.now;
  await world.advance(2000);
  assert.equal(world.machine('far').layout, 'unavailable');
  // Another window opened a pane there since: it is not in this app's list.
  world.terms.set('far/t50', {
    address: 'far/t50',
    machine: 'far',
    state: 'live',
    labels: { [LABEL]: ids.pane(99) },
    heard: [],
    created_ms: world.now,
  });
  await world.advance(60000);
  assert.equal(world.terms.get('far/t50').state, 'live');
  assert.ok(standIn(p));
});

// 3A9
test('the keyboard is not handed back in the moment after the pane ran a command from its stand-in', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  world.focus = { pane: p.pane, terminal: null };
  // The attention key in the pane: the stand-in gets the focus and the mod is opened. It
  // acts a moment later, in its own start; the pane is drawn before that.
  p.agent.keys.from(['mod.open', { name: 'attention' }]);
  assert.deepEqual(world.ran.slice(-2), [
    ['pane.focus', { pane: shown(p).pane }],
    ['mod.open', { name: 'attention' }],
  ]);
  const ran = world.ran.length;
  p.agent.keys.frame(p.cx);
  assert.equal(
    world.ran.length,
    ran,
    'the stand-in is still in front when attention looks'
  );
  assert.equal(world.focus.terminal, standIn(p).address);
  // The command went nowhere: after the moment the pane is drawn again and takes the keyboard.
  const notified = world.notified;
  await world.advance(400, 50);
  assert.ok(world.notified > notified);
  p.agent.keys.frame(p.cx);
  assert.deepEqual(world.ran.at(-1), ['pane.focus', { pane: p.pane }]);
});

// A pane that does not run: its tab was not shown since the app started. Its stand-in
// is there from before, with what it was last told. `claude`: where its Claude runs.
function absent(machine, n, slot, { claude = machine, said = 'working', props } = {}) {
  const m = world.machine(machine);
  const address = `${machine ? `${machine}/` : ''}t${m.count++}`;
  const at = world.open(machine, n, {
    blocks: [
      {
        type: 'block',
        id: ids.pane(n),
        content: {
          mod: 'my-claude',
          props: props ?? (claude === null ? {} : { machine: claude }),
        },
      },
      {
        type: 'block',
        id: ids.pane(900 + n),
        content: { terminal: bare(address) },
        size: { px: 0 },
        max: 0,
      },
    ],
  });
  const terminal = {
    address,
    machine,
    state: 'live',
    labels: { [LABEL]: ids.pane(n), 'my-claude.slot': slot, [MADE]: String(MAKE) },
    created_ms: world.now,
    heard: [`s state=${said}:app=claude-code`, 't Claude Code'],
    fifo: true,
  };
  world.terms.set(address, terminal);
  return { ...at, terminal };
}

// 3A2
test('/agent off ends every stand-in the app lists, also of panes that do not run, and says so; /agent on undoes it', async () => {
  const a = pane(null, 1);
  const b = pane('far', 2);
  absent('far', 3, 'slot-3', { said: 'idle' });
  await world.advance(3000);
  assert.equal(world.live().length, 3);
  assert.equal(await a.agent.turn('off'), null);
  assert.equal(a.agent.speaks || b.agent.speaks, false);
  await world.advance(3000);
  assert.equal(world.live().length, 0);
  assert.equal(world.count('hc kill'), 3, 'each once');
  for (const p of [a, b])
    assert.match(
      p.agent.offWords,
      /^off since .+: turned off with \/agent off\. \/agent on turns it on again$/
    );
  assert.equal(agentSwitch().off, true);
  await world.advance(600000);
  assert.equal(world.count('hc run'), 2, 'nothing is started while it is off');
  assert.equal(world.count('hc kill'), 3);
  assert.equal(await b.agent.turn('on'), null);
  assert.equal(shared(SWITCH), null);
  await world.advance(10000);
  assert.equal(a.agent.speaks && b.agent.speaks, true);
  assert.equal(world.count('hc run'), 4);
  assert.equal(await a.agent.turn('maybe'), 'Usage: /agent on|off');
  // A pane left out by its own props says that, not the switch.
  const out = pane(null, 9, { view: { agent: false } });
  assert.equal(out.agent.offWords, 'off (agent: false in the props of this pane)');
});

test("a machine switched off in its own core: nothing is started or written there, the switch says why, /agent on takes it away", async () => {
  // As tools/standin-clean.py leaves a machine.
  const own = (world.machine('far').others['my-claude'] = {
    value: {
      agent: { off: true, why: 'stand-in blocks taken out by tools/standin-clean.py', at: 1795000000000 },
    },
    version: 1,
  });
  const far = pane('far', 1);
  const here = pane(null, 2);
  await world.advance(600000);
  assert.equal(world.count('hc run', e => e.machine === 'far'), 0);
  assert.equal(world.count('doc.set', e => e.machine === 'far'), 0);
  // (3G3: for the panes of that machine; this computer's pane is an agent all the while.)
  assert.equal(world.live('far').length, 0);
  assert.equal(here.agent.speaks, true);
  assert.deepEqual(
    [agentSwitch('far').why, agentSwitch('far').at, agentSwitch('far').machine],
    ['stand-in blocks taken out by tools/standin-clean.py', 1795000000000, 'far']
  );
  assert.match(far.agent.offWords, /taken out by tools\/standin-clean\.py/);
  // The machine is away when the person turns it on: said, and it comes back off.
  world.away('far', true);
  assert.match(await here.agent.turn('on'), /Still switched off on far \(.*unreachable/);
  world.away('far', false);
  await world.advance(600000);
  assert.equal(agentSwitch('far')?.off, true);
  assert.equal(world.live('far').length, 0);
  // Reached: the machine's switch is gone, and every pane is an agent again.
  assert.equal(await here.agent.turn('on'), null);
  assert.equal(own.value, null);
  await world.advance(600000);
  assert.equal(far.agent.speaks && here.agent.speaks, true);
});

test('a machine switched off while a pane was starting its stand-in: the block is not written after all', async () => {
  const p = pane('far', 1);
  const release = world.hold('hc run');
  await world.advance(1000);
  assert.equal(world.count('hc run'), 1, 'past its look at the switch');
  // tools/standin-clean.py meanwhile: the switch first, then the layout.
  const m = world.machine('far');
  m.others['my-claude'] = {
    value: { agent: { off: true, why: 'cleaned', at: 5 } },
    version: 1,
  };
  world.changed(m);
  release();
  await world.advance(10000);
  assert.equal(
    world.count('doc.set', e => e.name === 'herdr-app' && !e.value),
    1,
    'its one write found the layout changed'
  );
  assert.equal(world.children(p.tab).length, 1, 'no block was put back');
  assert.equal(agentSwitch('far')?.why, 'cleaned');
  assert.equal(world.live().length, 0, 'the one it had started ended');
});

// 3A10 (AG1): the block's end of the tab is the native pane's, also after panes moved.
const order = p =>
  world
    .children(p.tab)
    .map(b =>
      b.content.mod
        ? 'native'
        : b.content.terminal === bare(standIn(p).address)
          ? 'stand-in'
          : b.content.terminal
    );
const writes = () => world.count('doc.set', e => e.name === 'herdr-app');

test('the person swaps the native pane with its neighbour: the block follows to the other end', async () => {
  const p = pane(null, 1, { open: { blocks: [native(1), shell(41, 't41')] } });
  await world.advance(5000);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  const first = standIn(p).address;
  world.swap(p.pane, ids.pane(41));
  assert.deepEqual(order(p), ['stand-in', 't41', 'native']);
  await world.advance(5000);
  // pane.go to the left of t41 would land on the block, and so in the native pane.
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in']);
  assert.deepEqual(
    world.children(p.tab).map(b => [b.size ?? null, b.max ?? null]),
    [[null, null], [null, null], [{ px: 0 }, 0]]
  );
  assert.equal(standIn(p).address, first, 'the same stand-in');
  assert.equal(writes(), 2, 'one write put it there, one moved it');
  assert.equal(p.agent.speaks, true);
  // (It was "which end it is at now is known: the new order is not read again", no
  // read at all. The order the move made is looked into as any order is: twice, and
  // nothing is written. What the copy "knows" of an order was a guess: agent.js,
  // "the layout".)
  assert.equal(
    world.log
      .slice(world.log.findLastIndex(e => e.what === 'doc.set'))
      .filter(e => e.what === 'doc.get').length,
    2,
    'the order the move made is looked into, twice'
  );
  // Back at once: a block moves once a minute at most.
  world.swap(p.pane, ids.pane(41));
  await world.advance(30000);
  assert.deepEqual(order(p), ['native', 't41', 'stand-in']);
  await world.advance(60000);
  assert.deepEqual(order(p), ['stand-in', 'native', 't41']);
  assert.equal(writes(), 3);
  // And nothing is read or written while the panes stay as they are.
  const calls = world.count('doc.get') + world.count('doc.set');
  await world.advance(600000);
  assert.equal(world.count('doc.get') + world.count('doc.set'), calls);
  assert.equal(swaps(), 0);
});

test('a pane put beyond the block: the block goes to the end again; another stand-in beyond it is no reason', async () => {
  const p = pane(null, 1, { open: { blocks: [shell(41, 't41'), native(1)] } });
  await world.advance(5000);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in']);
  // Another native pane's block of the same make at the same end (its pane does not run
  // here): two blocks that each had to be the very last would move for good.
  const m = world.machine(null);
  const tabOf = () => m.doc.value.spaces[0].tabs.find(t => t.id === bare(p.tab));
  world.open(null, 7);
  const kids = [...tabOf().root.children];
  world.terms.set('t77', {
    address: 't77',
    machine: null,
    state: 'live',
    labels: { [LABEL]: ids.pane(7) },
    heard: [],
  });
  tabOf().root.children = [
    ...kids,
    { type: 'block', id: ids.pane(70), content: { terminal: 't77' }, size: { px: 0 }, max: 0 },
  ];
  world.changed(m, true);
  await world.advance(600000);
  assert.deepEqual(order(p), ['t41', 'native', 'stand-in', 't77']);
  assert.equal(writes(), 1);
  // A terminal opened at the tab's end: from the native pane pane.go would never reach it.
  tabOf().root.children.push(shell(42, 't42'));
  world.changed(m, true);
  await world.advance(5000);
  assert.deepEqual(order(p), ['t41', 'native', 't77', 't42', 'stand-in']);
  assert.equal(writes(), 2);
});

// 3A10 (AG4)
test('a running pane speaks for the stand-ins of panes that do not run, by what their daemons say', async () => {
  const done = absent(null, 2, 'slot-2');
  const asks = absent('far', 3, 'slot-3');
  const busy = absent(null, 4, 'slot-4');
  // Opened with a slot of its own and no machine named: its Claude runs on this computer.
  const gone = absent('far', 5, 'slot-5', { props: { slot: 'slot-5' } });
  const rests = absent(null, 6, 'slot-6', { said: 'idle' });
  const daemon = (state, more = {}) => ({ alive: true, meta: { state, pending: [], ...more } });
  world.daemons.set('|slot-2', daemon('idle', { title: 'the refactor', cwd: '/work/two' }));
  world.daemons.set('far|slot-3', daemon('requires_action', { pending: ['r1'] }));
  // (A daemon that lives has its own terminal in the app's list, which says the same:
  // a stand-in that says "blocked" with none listed is asked about each minute, 6A1.)
  world.terms.set('far/t90', {
    address: 'far/t90',
    machine: 'far',
    name: 'mc-slot-3',
    state: 'live',
    labels: {},
    heard: ['s state=blocked:app=claude-code'],
  });
  world.daemons.set('|slot-4', daemon('running'));
  world.daemons.set('|slot-5', { alive: false, meta: { state: 'running', pending: [] } });
  const a = pane(null, 1);
  a.view.status = 'working';
  await world.advance(5000);
  assert.deepEqual(done.terminal.heard.slice(2), [
    's state=idle:app=claude-code',
    't the refactor',
    'd /work/two',
  ]);
  // (A daemon that waits, waits at a card: "permission" where its terminal names none.)
  assert.deepEqual(asks.terminal.heard.slice(2), ['s state=blocked:app=claude-code:kind=permission', 't Claude Code']);
  assert.equal(busy.terminal.heard.length, 2);
  // Its Claude ran on this computer and the daemon is gone, in the middle of a turn by
  // the slot's own word: cut off, which needs the person (7A2), not "idle".
  assert.deepEqual(gone.terminal.heard.slice(2), ['s state=blocked:app=claude-code', 't Claude Code']);
  // Each asked where its Claude runs; never one that rests, never a pane that runs.
  const asked = () => world.log.filter(e => e.what === 'status').map(e => `${e.machine ?? 'here'} ${e.slot}`);
  assert.deepEqual(asked().sort(), ['far slot-3', 'here slot-2', 'here slot-4', 'here slot-5']);
  assert.equal(rests.terminal.heard.length, 2);
  // Then rarely: once a minute, and only the one that still says working.
  await world.advance(120000);
  assert.deepEqual(asked().slice(4), ['here slot-4', 'here slot-4']);
  world.daemons.set('|slot-4', daemon('idle', { title: 'four' }));
  await world.advance(60000);
  assert.deepEqual(busy.terminal.heard.slice(2), ['s state=idle:app=claude-code', 't four']);
  const count = asked().length;
  const reads = world.count('doc.get');
  await world.advance(600000);
  assert.equal(asked().length, count);
  assert.equal(world.count('doc.get'), reads);
});

void setShared;
