// tools/test.sh node test/agents6-absent.test.mjs
// Stand-ins of panes that do not run, and the daemon's own terminal (5A1, 5A2). A daemon
// runs in a terminal named "mc-<slot>" on Claude's machine and reports its state there;
// the app lists that terminal though no tab shows it (seen in the sandbox app, 0.1.16).
// So a stand-in that says another state than its conversation's daemon is found by the
// app's lists alone, and only then is the daemon asked. Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, pane } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, Caretaker, forgetAll } = await import('../mod/agent.js');

const WORDS = { idle: 'idle', running: 'working', requires_action: 'blocked' };
const lastState = terminal =>
  terminal.heard.findLast(line => line.startsWith('s '));
const said = state => `s state=${state}:app=claude-code`;
const asked = () => world.log.filter(e => e.what === 'status').map(e => e.slot);
const calls = () => world.log.length;
// A copy that waits to be drawn, on the world's clock.
const waiting = () => {
  const care = new Caretaker();
  world.agents.push(care);
  return care;
};

// A conversation's daemon on `machine`: what `bridge.py status` answers there, and its
// own terminal, which reports the same. `state`: Claude Code's word.
function daemonOf(machine, slot, state = 'idle') {
  const m = world.machine(machine);
  const address = `${machine ? `${machine}/` : ''}t${m.count++}`;
  const terminal = {
    address,
    machine,
    name: `mc-${slot}`,
    state: 'live',
    labels: {},
    created_ms: world.now,
    heard: [],
  };
  world.terms.set(address, terminal);
  const daemon = {
    terminal,
    // The daemon alone: what it answers when asked.
    answers(next) {
      world.daemons.set(`${machine ?? ''}|${slot}`, {
        alive: true,
        meta: {
          state: next,
          pending: next === 'requires_action' ? ['q1'] : [],
        },
      });
    },
    // Its terminal alone: what the app lists of it.
    reports(next) {
      terminal.heard.push(said(WORDS[next]));
    },
    says(next) {
      daemon.answers(next);
      daemon.reports(next);
    },
  };
  daemon.says(state);
  return daemon;
}

beforeEach(() => {
  forgetAll();
  world.reset();
  delete world.exec; // (a test's own, in front of the world's)
  world.machine('far');
});

// 5A1
test('a stand-in that says "idle" while its daemon began a turn by itself: told "working" within seconds, "blocked" when the turn asks, "idle" when it rests, and nothing is asked while the two agree', async () => {
  // A pane known by its tab in a space of another machine, its tab not shown since
  // the app started; no native pane is shown at all.
  const a = absent('far', 2, 'p54312143a104', { said: 'idle', props: {} });
  const daemon = daemonOf('far', 'p54312143a104');
  for (let n = 0; n < 4; n += 1) waiting();
  await world.advance(600000);
  assert.equal(calls(), 0, 'at rest: no call of any kind');
  // A wake-up it had set for itself.
  daemon.says('running');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('working'));
  assert.deepEqual(asked(), ['p54312143a104']);
  assert.equal(world.log.find(e => e.what === 'status').machine, 'far');
  // The turn asks for a permission. (A daemon that waits, waits at a card: where its
  // terminal names none the stand-in is told "permission".)
  daemon.says('requires_action');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), `${said('blocked')}:kind=permission`);
  // The card waits for ten minutes: the two agree, nobody is asked.
  const before = calls();
  await world.advance(600000);
  assert.equal(calls(), before);
  // Answered from elsewhere, and the turn ends.
  daemon.says('idle');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('idle'));
  const rest = calls();
  await world.advance(600000);
  assert.equal(calls(), rest);
});

test('the same from a pane that runs in another tab: the permission card of a turn the daemon began shows as "blocked"', async () => {
  pane(null, 1);
  const a = absent(null, 2, 'slot-2', { said: 'idle' });
  const daemon = daemonOf(null, 'slot-2');
  await world.advance(120000);
  assert.deepEqual(asked(), []);
  daemon.says('requires_action');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), `${said('blocked')}:kind=permission`);
  assert.deepEqual(asked(), ['slot-2']);
});

test('a daemon that never reported (just started) counts as idle: no call for a stand-in that says idle, one for a stand-in that says "blocked"', async () => {
  const rests = absent(null, 2, 'slot-2', { said: 'idle' });
  const stale = absent(null, 3, 'slot-3', { said: 'blocked' });
  // (At a card: a "blocked" with no word for what it waits for is the pane's own, 7A4.)
  stale.terminal.heard.push(`${said('blocked')}:kind=permission`);
  for (const slot of ['slot-2', 'slot-3']) {
    const daemon = daemonOf(null, slot);
    daemon.terminal.heard.length = 0; // (the app lists it with `status: null`)
  }
  waiting();
  await world.advance(300000);
  assert.deepEqual(asked(), ['slot-3']);
  assert.equal(rests.terminal.heard.length, 2);
  assert.equal(lastState(stale.terminal), said('idle'));
});

test('a stand-in that says idle and has no daemon terminal at all is left alone, and one that says "working" is asked about once a minute as before', async () => {
  absent(null, 2, 'slot-2', { said: 'idle' });
  absent(null, 3, 'slot-3', { said: 'working' });
  world.daemons.set('|slot-3', {
    alive: true,
    meta: { state: 'running', pending: [] },
  });
  waiting();
  await world.advance(150000);
  assert.deepEqual(asked(), ['slot-3', 'slot-3', 'slot-3']);
});

test('what differs and cannot be put right is asked about once a minute, not at every look', async () => {
  // The stand-in takes no lines (its fifo is gone), and its daemon works.
  const deaf = absent(null, 2, 'slot-2', { said: 'idle' });
  deaf.terminal.fifo = false;
  daemonOf(null, 'slot-2', 'running');
  // The daemon answers "idle" while its terminal says "working".
  absent(null, 3, 'slot-3', { said: 'idle' });
  const odd = daemonOf(null, 'slot-3', 'idle');
  odd.reports('running');
  // The layout of this one's machine cannot be read at all.
  absent('far', 4, 'slot-4', { said: 'idle', props: {} });
  daemonOf('far', 'slot-4', 'running');
  world.before = (method, params) => {
    if (params.on === 'far') throw new Error('far does not answer');
  };
  waiting();
  await world.advance(170000);
  assert.deepEqual(asked().sort(), [
    'slot-2',
    'slot-2',
    'slot-2',
    'slot-3',
    'slot-3',
    'slot-3',
  ]);
  assert.equal(
    world.count('doc.get', e => e.machine === 'far'),
    3,
    'the layout that cannot be read: once a minute too'
  );
});

test("a daemon's terminal of the same name on another machine: its pane is asked about once, then only its own machine's counts", async () => {
  // Its Claude runs on this computer; on the other machine a conversation of the same
  // name works all day.
  const a = absent(null, 2, 'main', { said: 'idle' });
  daemonOf(null, 'main', 'idle');
  daemonOf('far', 'main', 'running');
  waiting();
  await world.advance(600000);
  assert.deepEqual(asked(), ['main']);
  assert.equal(world.log.find(e => e.what === 'status').machine, null);
  assert.equal(a.terminal.heard.length, 2, 'and it was told nothing');
});

test('a stand-in on this computer whose Claude runs on another machine: the terminal there is the one that counts', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'idle', claude: 'far' });
  const daemon = daemonOf('far', 'slot-2', 'idle');
  waiting();
  await world.advance(60000);
  daemon.says('running');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('working'));
  assert.equal(world.log.find(e => e.what === 'status').machine, 'far');
});

// Not seen on a second machine (the sandbox has one): the app puts the machine in front
// of another machine's addresses, and may do so with a terminal's name.
test("a daemon's terminal that the app names with its machine in front counts all the same", async () => {
  const a = absent('far', 2, 'slot-2', { said: 'idle', props: {} });
  const daemon = daemonOf('far', 'slot-2', 'idle');
  daemon.terminal.name = 'far/mc-slot-2';
  waiting();
  await world.advance(60000);
  daemon.says('requires_action');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), `${said('blocked')}:kind=permission`);
});

// 5A2
test("a round lists two stand-ins and the second one's pane starts while the first is asked about: the pane's own word stays, its daemon is not asked", async () => {
  absent(null, 2, 'slot-2', { said: 'working' });
  const b = absent(null, 3, 'slot-3', { said: 'working' });
  const daemon = state => ({ alive: true, meta: { state, pending: [] } });
  world.daemons.set('|slot-2', daemon('running'));
  world.daemons.set('|slot-3', daemon('idle'));
  // The round's first answer is slow (an ssh that hangs for a while).
  const real = world.exec.bind(world);
  let release;
  let n = 0;
  world.exec = async (command, args, options) => {
    if (command === 'python3' && args.includes('status') && n++ === 0)
      await new Promise(resolve => {
        release = resolve;
      });
    return real(command, args, options);
  };
  waiting();
  await world.advance(2000);
  assert.deepEqual(asked(), [], 'the first is being asked about');
  // Tab 3 is shown: its pane starts, the person sends a message, a turn runs.
  const v = world.view({ tab: b.tab, slot: 'slot-3' });
  v.status = 'working';
  const agent = new Agent(v, world.cx());
  world.agents.push(agent);
  await world.advance(8000);
  assert.equal(agent.paneId, b.pane);
  const told = b.terminal.heard.length;
  assert.equal(lastState(b.terminal), said('working'));
  release();
  await world.advance(5000);
  assert.equal(lastState(b.terminal), said('working'));
  assert.equal(b.terminal.heard.length, told, 'nothing was said over the pane');
  assert.deepEqual(asked(), ['slot-2']);
});

test("a pane starts while its own daemon is asked about: the daemon's older word is not told over the pane's", async () => {
  const b = absent(null, 3, 'slot-3', { said: 'working' });
  world.daemons.set('|slot-3', {
    alive: true,
    meta: { state: 'idle', pending: [] },
  });
  const real = world.exec.bind(world);
  let release;
  world.exec = async (command, args, options) => {
    if (command === 'python3' && args.includes('status'))
      await new Promise(resolve => {
        release = resolve;
      });
    return real(command, args, options);
  };
  waiting();
  await world.advance(2000);
  assert.ok(release, 'its daemon is being asked');
  const v = world.view({ tab: b.tab, slot: 'slot-3' });
  v.status = 'working';
  const agent = new Agent(v, world.cx());
  world.agents.push(agent);
  await world.advance(8000);
  const told = b.terminal.heard.length;
  release();
  await world.advance(5000);
  assert.equal(lastState(b.terminal), said('working'));
  assert.equal(b.terminal.heard.length, told);
});

test('the copy that was asking about a stand-in closes in the middle of it: another asks again at once, not a minute later', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'idle' });
  daemonOf(null, 'slot-2', 'running');
  // The layout is not answered: the first copy's round hangs on it.
  const release = world.hold('doc.get');
  const first = waiting();
  await world.advance(2000);
  assert.equal(lastState(a.terminal), said('idle'), 'the round is out');
  // Its pane is shown and starts (or closes): it lets go of what it held for all.
  first.close();
  world.agents.splice(world.agents.indexOf(first), 1);
  release();
  waiting();
  await world.advance(3000);
  assert.equal(lastState(a.terminal), said('working'));
});
