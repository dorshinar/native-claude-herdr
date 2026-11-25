// The Agent class (mod/agent.js) against a fake herdr-core and app (stubs/core.mjs): the
// stand-in terminal, its block in the tab's document, and what must never happen to the
// person's layout.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { ids, setShared, shared, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL, MADE, MAKE, placeOf } = await import('../mod/standin.js');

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
// The tab's blocks as words: the native pane, the stand-in (its `max` goes with it), a
// terminal by its address; each with the size of its place.
const places = p =>
  world
    .children(p.tab)
    .map(b => [
      b.content.mod ? 'native' : b.max === 0 ? 'stand-in' : b.content.terminal,
      b.size ?? null,
    ]);
const takeOut = (p, block) => {
  const kids = world.children(p.tab);
  kids.splice(kids.indexOf(block), 1);
  world.changed(world.machine(p.machine), true);
};

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

test("a pane gets a stand-in on its space's machine and a block of no room at the end of its tab", async () => {
  for (const machine of [null, 'far']) {
    world.reset();
    world.machine('far');
    const p = pane(machine, 7);
    await world.advance(3000);
    const terminal = standIn(p);
    assert.equal(terminal.address, machine ? 'far/t1' : 't1');
    const block = blockOf(p, terminal);
    // In the machine's own document the ids are bare.
    assert.deepEqual(block.content, { terminal: 't1' });
    assert.equal(block.size.px, 0);
    assert.match(block.id, /^p[0-9a-f]{32}$/);
    // The native pane is the tab's only pane: the block goes last (3G4).
    assert.deepEqual(places(p), [
      ['native', null],
      ['stand-in', { px: 0 }],
    ]);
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

// From the tests written beside these (main's test/agent.test.mjs), on this fake core.
test('before its log was read once, a pane says nothing about itself', async () => {
  const p = pane(null, 1);
  p.view.session.snapshotAt = undefined;
  await world.advance(5000);
  assert.deepEqual(world.log, []);
  p.view.session.snapshotAt = 1;
  await world.advance(3000);
  assert.ok(standIn(p));
});

test('`agent: false` in the props leaves the pane out', async () => {
  const p = pane(null, 1, { view: { agent: false } });
  await world.advance(60000);
  assert.deepEqual(world.log, []);
  assert.equal(p.agent.speaks, false);
});

test('a document that keeps changing is written to four times at most, then left for later', async () => {
  const p = pane(null, 1);
  let changes = 0;
  // The app saves the document between each of the pane's reads and its write.
  world.before = method => {
    if (method !== 'doc.set' || changes >= 8) return;
    changes += 1;
    world.machine(null).doc.value.spaces[0].name = `work ${changes}`;
    world.changed(world.machine(null), true);
  };
  await world.advance(1000);
  assert.equal(world.count('doc.set'), 4);
  assert.equal(world.children(p.tab).length, 1);
  assert.equal(p.agent.error, 'the document changed');
  // Not at once again: after eight seconds.
  await world.advance(7000);
  assert.equal(world.count('doc.set'), 4);
  await world.advance(2000);
  assert.equal(world.count('doc.set'), 8);
  // And once the document rests, onto it; with the stand-in that runs, not a second one.
  await world.advance(30000);
  assert.equal(world.count('doc.set'), 9);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(world.machine(null).doc.value.spaces[0].name, 'work 8');
  assert.equal(world.count('hc run'), 1);
});

test('any other failure of a write is not tried again on the spot', async () => {
  const p = pane(null, 1);
  world.before = method => {
    if (method === 'doc.set') throw new Error('the core is busy');
  };
  await world.advance(1000);
  assert.deepEqual(
    world.log
      .filter(e => e.what.startsWith('doc.') && e.name === 'herdr-app')
      .map(e => e.what),
    ['doc.get', 'doc.set']
  );
  assert.equal(p.agent.error, 'the core is busy');
  assert.equal(world.children(p.tab).length, 1);
});

test('a tab of a make this code does not know is never written to', async () => {
  const p = pane(null, 1, {
    open: {
      blocks: [
        {
          type: 'stack',
          id: `s${'7'.repeat(32)}`,
          children: [
            { type: 'block', id: ids.pane(1), content: { mod: 'my-claude', props: {} } },
          ],
        },
      ],
    },
  });
  const before = structuredClone(world.machine(null).doc.value);
  await world.advance(600000);
  assert.equal(world.count('doc.set'), 0);
  assert.deepEqual(world.machine(null).doc.value, before);
  assert.equal(p.agent.error, 'the tab is not in the layout document as expected');
  assert.equal(world.count('hc run'), 0, 'and no stand-in is started for it');
});

test('two stand-ins for one pane (two screens made one each): the oldest stays', async () => {
  const p = pane(null, 1);
  const add = (address, created_ms) =>
    world.terms.set(address, {
      address,
      machine: null,
      state: 'live',
      labels: {
        [LABEL]: bare(p.pane),
        'my-claude.slot': 'slot-1',
        [MADE]: String(MAKE),
      },
      created_ms,
      heard: [],
      fifo: true,
    });
  add('t31', 2000);
  add('t30', 1000);
  await world.advance(3000);
  assert.deepEqual(
    world.log.filter(e => e.what === 'hc kill').map(e => e.address),
    ['t31']
  );
  assert.equal(world.count('hc run'), 0);
  assert.equal(p.agent.address, 't30');
  assert.equal(blockOf(p, world.terms.get('t30')).size.px, 0);
  assert.equal(p.agent.speaks, true);
});

test('the stand-in is told what the pane says of itself when that changes, and only then', async () => {
  const p = pane(null, 1, { view: { cwd: '/w' } });
  await world.advance(30000);
  assert.equal(world.count('feed'), 0, 'it was started with these lines');
  p.view.title = 'the\nrefactor';
  await world.advance(1000);
  assert.deepEqual(
    world.log.filter(e => e.what === 'feed').map(e => [e.pane, e.machine, e.lines]),
    [[bare(p.pane), null, ['s state=idle:app=claude-code', 't the refactor', 'd /w']]]
  );
  await world.advance(600000);
  assert.equal(world.count('feed'), 1);
  // Its fifo is gone while the app still shows its block: it is not told again and
  // again; it is ended, and a new one is made that starts with what there is to say.
  const first = standIn(p);
  first.fifo = false;
  p.view.title = 'the tests';
  await world.advance(600000);
  assert.equal(world.count('feed'), 2);
  assert.equal(world.count('hc run'), 2);
  assert.equal(first.state, 'gone');
  assert.ok(standIn(p).heard.includes('t the tests'));
  assert.equal(world.children(p.tab).length, 2);
});

// The rule as it is now (it was: twenty seconds, and the app's word alone).
test('once the app showed the block, or forty seconds on, a layout that goes away is not looked into', async () => {
  const shown = pane('far', 1);
  await world.advance(5000);
  assert.equal(shown.agent.speaks, true);
  world.cannotRead = (doc, name) => name === 'far';
  world.machine('far').readAt = world.now;
  await world.advance(120000);
  assert.equal(world.machine('far').layout, 'unavailable');
  assert.equal(world.count('doc.set'), 1);
  assert.equal(shared(SWITCH), null);

  world.reset();
  world.machine('far');
  // An app that is slow to read: the block is not shown, forty seconds pass.
  world.appLag = 43000;
  const slow = pane('far', 2);
  await world.advance(42000);
  assert.equal(slow.agent.speaks, false);
  world.cannotRead = (doc, name) => name === 'far';
  await world.advance(120000);
  assert.equal(world.machine('far').layout, 'unavailable');
  assert.equal(world.count('doc.set'), 1);
  assert.equal(shared(SWITCH), null);
  assert.ok(standIn(slow));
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
      const block = takenOut && standIn(p) && blockOf(p, standIn(p));
      if (block) takeOut(p, block);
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
  takeOut(p, blockOf(p, standIn(p)));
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
  p.agent.keys.frame(p.cx);
  assert.deepEqual(world.ran.at(-1), ['pane.focus', { pane: p.pane }]);
  await world.advance(200, 10);
  assert.equal(p.view.took, 2);
  // Again, and a quick second jump takes them to another pane before the timers run.
  world.focus = { pane: at.pane, terminal: at.terminal };
  p.agent.keys.frame(p.cx);
  await world.advance(20, 10);
  world.focus = { pane: elsewhere.pane, terminal: null };
  await world.advance(300, 10);
  assert.equal(p.view.took, 2);
});

// (24A40 turned this: it asked five times in the same moment and once more when the
// second was over. One command for one coming of the keyboard now, asked again when
// that has had its time: what the five protected stays, the asking has an end at
// every frame, the pane is drawn again for it, and it asks again.
// test/a24-keys.test.mjs counts a minute of it.)
test('a pane that cannot take the focus is not asked for at every frame, and is drawn again and asked for again after a moment', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const at = world.panes().find(x => x.terminal === standIn(p).address);
  const before = world.ran.length;
  const notified = world.notified;
  for (let i = 0; i < 8; i += 1) {
    world.focus = { pane: at.pane, terminal: at.terminal };
    p.agent.keys.frame(p.cx);
  }
  assert.equal(world.ran.length - before, 1);
  world.focus = { pane: at.pane, terminal: at.terminal };
  await world.advance(1100, 100);
  assert.ok(world.notified > notified, 'the pane asked to be drawn again');
  for (let i = 0; i < 8; i += 1) {
    world.focus = { pane: at.pane, terminal: at.terminal };
    p.agent.keys.frame(p.cx);
  }
  assert.equal(world.ran.length - before, 2);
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
  again.keys.frame(world.cx());
  assert.deepEqual(world.ran.at(-1), ['pane.focus', { pane: p.pane }]);
  // Another pane's stand-in is not this pane's to answer for.
  const other = new Agent(
    world.view({ tab: p.tab, slot: 'slot-9' }),
    world.cx()
  );
  const ran = world.ran.length;
  world.focus = { pane: at.pane, terminal: at.terminal };
  other.keys.frame(world.cx());
  assert.equal(world.ran.length, ran);
});

test('what was typed on the way to the pane goes in front of what was typed since', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const at = world.panes().find(x => x.terminal === standIn(p).address);
  const to = (n, text) =>
    p.agent.keys.typed(`${standIn(p).address} ${n} ${text}`, p.cx);
  p.view.box = 'draft ';
  world.focus = { pane: at.pane, terminal: at.terminal };
  p.agent.keys.frame(p.cx);
  await world.advance(200, 10);
  // The box has the keyboard and got "cd"; "a" and "b" were typed before that, into
  // whatever had the keyboard then. It passes on all it got so far, under one number.
  p.view.box += 'cd';
  to(7, 'a');
  p.view.box += 'e';
  to(7, 'ab');
  assert.equal(p.view.box, 'draft abcde');
  // Long after a jump it is simply more text.
  await world.advance(5000);
  to(8, '!');
  assert.equal(p.view.box, 'draft abcde!');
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
  // (When it looks, and how often: test/agents7-close.test.mjs.)
  await world.advance(250, 50);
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
  add('t1', { [LABEL]: ids.pane(1), 'my-claude.slot': 'slot-1', [MADE]: String(MAKE) });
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
  // (16A1: "looks away" is the app's word, another tab shown, not a pane without a
  // frame: one at rest in view has none.)
  world.shown = 'another tab';
  await world.advance(1000);
  assert.equal(terminal.heard.at(-3), 's state=working:app=claude-code');
  // Told as working, the end is told too, zoomed or not.
  world.shown = null;
  p.view.status = 'done';
  await world.advance(1000);
  assert.equal(terminal.heard.at(-3), 's state=idle:app=claude-code');
});

test('whether the person sees the pane is the pane\'s word, not a second rule of the stand-in', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const terminal = standIn(p);
  world.zoomed = p.pane;
  // Its tab is shown, and the pane says it is not in front all the same (whatever it
  // goes by: 16A1, the app's word and not a frame, main.js `inFront`).
  p.view.inFront = () => false;
  p.view.status = 'working';
  await world.advance(1000);
  assert.equal(terminal.heard.at(-3), 's state=working:app=claude-code');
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
});

test('a list of panes without this pane itself says nothing: no stand-in is ended by it', async () => {
  const far = pane('far', 2);
  await world.advance(3000);
  world.terms.set('far/t43', {
    address: 'far/t43',
    machine: 'far',
    state: 'live',
    labels: { [LABEL]: ids.pane(79) },
    heard: [],
    created_ms: world.now,
  });
  // The layout is half in: the app lists the stand-in's block and not the pane.
  const kids = world.machine('far').model.spaces[0].tabs[0].root.children;
  kids.splice(
    kids.findIndex(b => b.content.mod),
    1
  );
  await world.advance(25000);
  assert.equal(world.count('hc kill'), 0);
  assert.equal(world.terms.get('far/t43').state, 'live');
  assert.equal(standIn(far).state, 'live');
});

// 2A10
test('a pane that traded places with the stand-in gets its place back', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const terminal = standIn(p);
  const block = blockOf(p, terminal);
  // pane.swap toward the edge: the native pane sits in the place of no room.
  world.swap(p.pane, block.id);
  assert.deepEqual(places(p), [
    ['stand-in', null],
    ['native', { px: 0 }],
  ]);
  await world.advance(2000);
  assert.deepEqual(world.ran.at(-1), [
    'pane.swap',
    { pane: block.id, target: p.pane },
  ]);
  assert.deepEqual(places(p), [
    ['native', null],
    ['stand-in', { px: 0 }],
  ]);
  // And it stays so: the document is not asked for again and again. (Once the order
  // the trade made was looked into as any order is, twice: agent.js `astray`.)
  await world.advance(3000);
  const reads = world.count('doc.get');
  await world.advance(60000);
  assert.equal(world.count('doc.get'), reads);
  assert.equal(world.ran.filter(([name]) => name === 'pane.swap').length, 1);
});

test('a shell that traded places with the stand-in gets its place back; one moved past it by its grip trades with nobody', async () => {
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
  // The shell is the tab's first pane: the stand-in goes last, beside the native pane.
  world.children(p.tab).unshift(shell);
  world.changed(world.machine(null), true);
  await world.advance(3000);
  const block = blockOf(p, standIn(p));
  const asMade = [
    ['t60', { weight: 0.5 }],
    ['native', null],
    ['stand-in', { px: 0 }],
  ];
  assert.deepEqual(places(p), asMade);
  world.swap(shell.id, block.id);
  assert.deepEqual(places(p)[2], ['t60', { px: 0 }]);
  await world.advance(2000);
  assert.deepEqual(places(p), asMade);
  // Moved to the edge by its grip: the stand-in keeps its place of no room, and nobody
  // trades. The native pane is the tab's first now, so the block goes to that end.
  const kids = world.children(p.tab);
  kids.push(kids.shift());
  world.changed(world.machine(null), true);
  const swaps = world.ran.filter(([name]) => name === 'pane.swap').length;
  await world.advance(60000);
  assert.equal(
    world.ran.filter(([name]) => name === 'pane.swap').length,
    swaps
  );
  assert.deepEqual(places(p), [
    ['stand-in', { px: 0 }],
    ['native', null],
    ['t60', { weight: 0.5 }],
  ]);
  // That order was looked into, and once more a moment later: no more.
  const reads = world.count('doc.get');
  await world.advance(600000);
  assert.equal(world.count('doc.get'), reads);
});

test('after a drag gave the stand-in\'s place a size, a pane that trades places with it still gets its place back', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const block = blockOf(p, standIn(p));
  // The gap beside the stand-in is dragged: its place has 364 px now (nothing shows).
  block.size = { px: 364 };
  world.changed(world.machine(null), true);
  await world.advance(5000);
  assert.equal(world.ran.filter(([name]) => name === 'pane.swap').length, 0);
  world.swap(p.pane, block.id);
  assert.deepEqual(places(p), [
    ['stand-in', null],
    ['native', { px: 364 }],
  ]);
  await world.advance(2000);
  assert.deepEqual(places(p), [
    ['native', null],
    ['stand-in', { px: 364 }],
  ]);
});

// 3A10 (AG1)
test('the block goes first where the native pane is the first pane of its tab, and last otherwise', async () => {
  const term = (n, terminal) => {
    world.terms.set(terminal, { address: terminal, machine: null, state: 'live', labels: {}, heard: [] });
    return { type: 'block', id: ids.pane(n), content: { terminal } };
  };
  const native = n => ({ type: 'block', id: ids.pane(n), content: { mod: 'my-claude', props: {} } });
  const beside = pane(null, 1, { open: { blocks: [native(1), term(41, 't41')] } });
  const after = pane(null, 2, { open: { blocks: [term(42, 't42'), native(2)] } });
  const between = pane(null, 3, { open: { blocks: [term(43, 't43'), native(3), term(44, 't44')] } });
  const under = pane(null, 4, {
    open: {
      blocks: [
        { type: 'column', id: `s${'4'.repeat(32)}`, children: [native(4), term(45, 't45')] },
        term(46, 't46'),
      ],
    },
  });
  await world.advance(5000);
  // pane.go walks onto the block and the keyboard goes back to the native pane: next to
  // the native pane that step ends where it began.
  assert.deepEqual(places(beside).map(([what]) => what), ['stand-in', 'native', 't41']);
  assert.deepEqual(places(after).map(([what]) => what), ['t42', 'native', 'stand-in']);
  assert.deepEqual(places(between).map(([what]) => what), ['t43', 'native', 't44', 'stand-in']);
  assert.equal(world.children(under.tab)[0].max, 0);
  for (const p of [beside, after, between, under]) assert.equal(p.agent.speaks, true);
  // Either way a pane that takes the stand-in's place gets its own back.
  const block = blockOf(beside, standIn(beside));
  world.swap(beside.pane, block.id);
  assert.deepEqual(places(beside)[0], ['native', { px: 0 }]);
  await world.advance(2000);
  assert.deepEqual(places(beside).map(([what]) => what), ['stand-in', 'native', 't41']);
  // And nothing is read again while the panes stay as they are. (Once the order the
  // trade made was looked into as any order is, twice: agent.js `astray`.)
  await world.advance(3000);
  const reads = world.count('doc.get');
  await world.advance(600000);
  assert.equal(world.count('doc.get'), reads);
});

test('the block is made so that no drag gives it room', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  assert.equal(blockOf(p, standIn(p)).max, 0);
});
