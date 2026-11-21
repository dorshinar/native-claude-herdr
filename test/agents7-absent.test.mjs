// tools/test.sh node test/agents7-absent.test.mjs
// Stand-ins of panes that do not run, told by the round (mod/agentabsent.js).
// 5Y1: one that is told "blocked" says what the conversation waits for, a permission or
// a question, as a pane that runs says it of itself: Herdr shows that word. The daemon
// says it in its own terminal's report, which the app lists (`report`, beside `status`).
// 5Y2: one that says "working" was asked about each minute for as long as it said so,
// also where its daemon's own terminal says "working" too: nothing can have changed
// there, and nothing is asked. Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent, native, pane, standIn } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Caretaker, forgetAll } = await import('../mod/agent.js');

const WORDS = { idle: 'idle', running: 'working', requires_action: 'blocked' };
const lastState = terminal =>
  terminal.heard.findLast(line => line.startsWith('s '));
const said = (state, kind) =>
  `s state=${state}:app=claude-code${kind ? `:kind=${kind}` : ''}`;
const asked = () => world.log.filter(e => e.what === 'status').map(e => e.slot);
const waiting = () => {
  const care = new Caretaker();
  world.agents.push(care);
  return care;
};

// A conversation's daemon on `machine`: what `bridge.py status` answers there, and its
// own terminal, which reports the same; `kind`: what it says it waits for.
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
    answers(next) {
      world.daemons.set(`${machine ?? ''}|${slot}`, {
        alive: true,
        meta: {
          state: next,
          pending: next === 'requires_action' ? ['q1'] : [],
        },
      });
    },
    reports(next, kind) {
      terminal.heard.push(said(WORDS[next], kind));
    },
    says(next, kind) {
      daemon.answers(next);
      daemon.reports(next, kind);
    },
    // The daemon ended: its terminal is gone, and nothing answers for it.
    ends() {
      terminal.state = 'gone';
      world.daemons.delete(`${machine ?? ''}|${slot}`);
    },
  };
  daemon.says(state);
  return daemon;
}

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

// 5Y1
test('5Y1: a stand-in told "blocked" by the round says what the conversation waits for, as its daemon\'s own terminal says it: a permission, then a question', async () => {
  const a = absent('far', 2, 'slot-2', { said: 'idle', props: {} });
  const daemon = daemonOf('far', 'slot-2');
  waiting();
  await world.advance(60000);
  daemon.says('requires_action', 'permission');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  // Answered from elsewhere; the turn goes on, and then asks the person something.
  daemon.says('running');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('working'));
  daemon.says('requires_action', 'question');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'question'));
});

test('5Y1: the same from a pane that runs in another tab', async () => {
  pane(null, 1);
  const a = absent(null, 2, 'slot-2', { said: 'idle' });
  const daemon = daemonOf(null, 'slot-2');
  await world.advance(60000);
  daemon.says('requires_action', 'question');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'question'));
});

// (Not "blocked" alone, as it was: with no word for what it waits for a stand-in's
// "blocked" is its pane's own, which nobody who goes by the daemon takes away: 7A2, 7A4.)
test('5Y1: a daemon whose terminal names nothing it waits for, or a word Herdr does not know: it waits at a card all the same, told as "permission"', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'idle' });
  const b = absent(null, 3, 'slot-3', { said: 'idle' });
  const plain = daemonOf(null, 'slot-2');
  const odd = daemonOf(null, 'slot-3');
  waiting();
  await world.advance(60000);
  plain.says('requires_action');
  odd.says('requires_action', 'something:else');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  assert.equal(lastState(b.terminal), said('blocked', 'permission'));
  // The card is answered and the turn goes on: the word goes with the card.
  plain.says('running');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('working'));
});

test('5Y1: a permission was answered and a question followed between two looks: both say "blocked", and the stand-in is told the question', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'idle' });
  const daemon = daemonOf(null, 'slot-2');
  waiting();
  await world.advance(60000);
  daemon.says('requires_action', 'permission');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  const before = asked().length;
  daemon.says('requires_action', 'question');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'question'));
  assert.equal(asked().length, before + 1);
  // And a permission again, within the same minute: another two that differ.
  daemon.says('requires_action', 'permission');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  // And then the two agree: ten minutes, no call.
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});

test('5Y1: a stand-in that says "blocked" with no word for what it waits for (told by an earlier build) is told the word once', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  const daemon = daemonOf(null, 'slot-2');
  daemon.says('requires_action', 'permission');
  waiting();
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  assert.deepEqual(asked(), ['slot-2']);
  await world.advance(600000);
  assert.deepEqual(asked(), ['slot-2']);
});

test("5Y1: a daemon of the same name on another machine waits for something else: the stand-in is told what its own conversation's waits for", async () => {
  const a = absent(null, 2, 'main', { said: 'idle' });
  // (The other machine's comes first in the app's list.)
  const there = daemonOf('far', 'main');
  const here = daemonOf(null, 'main');
  waiting();
  await world.advance(60000);
  there.says('requires_action', 'question');
  here.says('requires_action', 'permission');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
});

test('5Y1: a daemon whose terminal names nothing it waits for does not unsettle a stand-in that names it (its pane told it): no call', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'permission'));
  const daemon = daemonOf(null, 'slot-2');
  daemon.says('requires_action');
  waiting();
  await world.advance(600000);
  assert.deepEqual(asked(), []);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
});

test("5Y1: asked about for another state its daemon's terminal says, the daemon answers what the stand-in says already, and names nothing it waits for: the stand-in's word stays", async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'permission'));
  const daemon = daemonOf(null, 'slot-2');
  // (Its terminal is a moment behind: the card came back.)
  daemon.answers('requires_action');
  daemon.reports('running');
  const told = a.terminal.heard.length;
  waiting();
  await world.advance(7000);
  assert.deepEqual(asked(), ['slot-2']);
  assert.equal(a.terminal.heard.length, told);
});

test('5Y1: a stand-in made for a pane that does not run begins with what its conversation waits for', async () => {
  pane(null, 1);
  const at = world.open(null, 3, {
    blocks: [native(3, { slot: 'slot-3', cwd: '/work/three' })],
  });
  const daemon = daemonOf(null, 'slot-3');
  daemon.says('requires_action', 'question');
  await world.advance(30000);
  const made = standIn({ ...at, machine: null });
  assert.ok(made, 'no stand-in was made');
  assert.equal(lastState(made), said('blocked', 'question'));
});

// 5Y2
test('5Y2: a stand-in that says "working" while its daemon\'s own terminal says so too is not asked about: an hour, no call', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'working' });
  const daemon = daemonOf(null, 'slot-2', 'running');
  waiting();
  await world.advance(5000);
  // Once, when the app has started: the layout says where its Claude runs, and with
  // that which machine's terminal speaks for it.
  assert.deepEqual(asked(), ['slot-2']);
  const calls = world.log.length;
  await world.advance(3600000);
  assert.equal(world.log.length, calls, 'no call of any kind');
  // The turn ends: told within seconds, by one call.
  daemon.says('idle');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('idle'));
  assert.deepEqual(asked(), ['slot-2', 'slot-2']);
});

test('5Y2: the same for a stand-in on this computer whose Claude works on another machine, once the layout said where', async () => {
  absent(null, 2, 'slot-2', { said: 'idle', claude: 'far' });
  const daemon = daemonOf('far', 'slot-2', 'idle');
  waiting();
  await world.advance(60000);
  daemon.says('running');
  await world.advance(7000);
  const once = asked().length;
  assert.equal(once, 1);
  await world.advance(3600000);
  assert.equal(asked().length, once);
});

test('5Y2: a "working" stand-in whose daemon\'s terminal is not in the app\'s list (its daemon ended, its machine started anew) is asked about on the round, and told', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'working' });
  const daemon = daemonOf(null, 'slot-2', 'running');
  waiting();
  await world.advance(600000);
  assert.deepEqual(asked(), ['slot-2'], 'once, when the app has started');
  daemon.ends();
  await world.advance(61000);
  assert.deepEqual(asked(), ['slot-2', 'slot-2']);
  assert.equal(lastState(a.terminal), said('idle'));
});

test("5Y2: a daemon of the same name that works on another machine does not speak for this one's: where the layout said the stand-in's Claude runs here, and no terminal of it is listed here, it is asked about each minute", async () => {
  absent(null, 2, 'main', { said: 'working' });
  world.daemons.set('|main', {
    alive: true,
    meta: { state: 'running', pending: [] },
  });
  daemonOf('far', 'main', 'running');
  waiting();
  await world.advance(150000);
  // (The first round learns where its Claude runs; from then on only that machine's
  // terminal counts, and there is none.)
  assert.equal(asked().length, 3);
});
