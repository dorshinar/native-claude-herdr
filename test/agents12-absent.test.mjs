// tools/test.sh node test/agents12-absent.test.mjs
// Who may take a "Needs you" away from the stand-in of a pane that does not run, and
// when (mod/agentabsent.js `speakForAbsent`). 7A2: a turn cut off from outside is "Needs
// you" until its pane was looked at: for a pane that does not run that word must stand
// through every round (6A1 told a "blocked" stand-in whose daemon is gone "idle" within
// the minute), and a turn that is cut off while no pane runs is said so, not "idle".
// 7A4: the folder question of a pane that does not run was told "idle" within seconds
// while its daemon lived and waited, a stopped process "working". Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Caretaker, forgetAll } = await import('../mod/agent.js');

const WORDS = {
  idle: 'idle',
  running: 'working',
  requires_action: 'blocked',
  stopped: null,
};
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

// A conversation's daemon: what `bridge.py status` answers, and its own terminal, which
// reports the same (nothing while it waits at the folder question); `kind`: what it says
// it waits for.
function daemonOf(slot, state = 'idle', kind = null) {
  const m = world.machine(null);
  const address = `t${m.count++}`;
  const terminal = {
    address,
    machine: null,
    name: `mc-${slot}`,
    state: 'live',
    labels: {},
    created_ms: world.now,
    heard: WORDS[state] ? [said(WORDS[state], kind)] : [],
  };
  world.terms.set(address, terminal);
  const meta = { state, pending: state === 'requires_action' ? ['q1'] : [] };
  world.daemons.set(`|${slot}`, { alive: true, meta });
  return {
    terminal,
    says(next, nextKind = null) {
      terminal.heard.push(said(WORDS[next], nextKind));
      world.daemons.set(`|${slot}`, {
        alive: true,
        meta: {
          state: next,
          pending: next === 'requires_action' ? ['q1'] : [],
        },
      });
    },
    // Ended from outside (the machine's memory guard): its terminal is gone, and the
    // slot's file still says what it was at.
    killed() {
      terminal.state = 'gone';
      world.daemons.set(`|${slot}`, { alive: false, meta });
    },
    // Ended by itself: its last word is "stopped".
    ends() {
      terminal.state = 'gone';
      world.daemons.set(`|${slot}`, {
        alive: false,
        meta: { state: 'stopped', pending: [] },
      });
    },
  };
}

beforeEach(() => {
  forgetAll();
  world.reset();
});

// -- 7A2: the pane's own "Needs you" stands ----------------------------------------------------

test('7A2: a stand-in told "blocked" for a turn that was cut off, its daemon gone, its pane not running: an hour, no call, and it says so still', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  // (What the slot's file says of a daemon that was killed in a turn.)
  world.daemons.set('|slot-2', {
    alive: false,
    meta: { state: 'running', pending: [] },
  });
  waiting();
  await world.advance(3600000);
  assert.equal(lastState(a.terminal), said('blocked'));
  assert.deepEqual(asked(), []);
  assert.equal(world.log.length, 0);
});

test('7A2: a turn cut off while no pane runs: the stand-in that said "working" is told "blocked", not "idle", and that stands', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'working' });
  const daemon = daemonOf('slot-2', 'running');
  waiting();
  await world.advance(120000);
  assert.equal(lastState(a.terminal), said('working'));
  daemon.killed();
  await world.advance(61000);
  assert.equal(lastState(a.terminal), said('blocked'));
  const calls = world.log.length;
  await world.advance(3600000);
  assert.equal(lastState(a.terminal), said('blocked'));
  assert.equal(world.log.length, calls, 'at rest from here on');
});

test('7A2: a card waited when the daemon was ended from outside: "blocked" with no word for what it waits for, which stands', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'permission'));
  const daemon = daemonOf('slot-2', 'requires_action', 'permission');
  waiting();
  await world.advance(120000);
  daemon.killed();
  await world.advance(61000);
  assert.equal(lastState(a.terminal), said('blocked'));
  const calls = world.log.length;
  await world.advance(3600000);
  assert.equal(lastState(a.terminal), said('blocked'));
  assert.equal(world.log.length, calls);
});

test('7A2: a turn that ended by itself while no pane runs is "idle" as before, and so is a card whose daemon ended by itself', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'working' });
  const b = absent(null, 3, 'slot-3', { said: 'blocked' });
  b.terminal.heard.push(said('blocked', 'question'));
  const first = daemonOf('slot-2', 'running');
  const second = daemonOf('slot-3', 'requires_action', 'question');
  waiting();
  await world.advance(120000);
  first.ends();
  second.ends();
  await world.advance(61000);
  assert.equal(lastState(a.terminal), said('idle'));
  assert.equal(lastState(b.terminal), said('idle'));
});

// -- 7A4: what only the pane knows ---------------------------------------------------------------

test('7A4: the folder question of a pane that does not run, its daemon alive and waiting for the word: an hour, no call, "blocked" still', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  // Alive, Claude Code not started, nothing pending; its own terminal has reported nothing.
  daemonOf('slot-2', 'stopped');
  waiting();
  await world.advance(3600000);
  assert.equal(lastState(a.terminal), said('blocked'));
  assert.equal(world.log.length, 0);
});

test('7A4: a process that is stopped (its slot still says "running", as its terminal does): the stand-in is not told "working"', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  daemonOf('slot-2', 'running');
  waiting();
  await world.advance(3600000);
  assert.equal(lastState(a.terminal), said('blocked'));
  assert.equal(world.log.length, 0);
});

test('7A4: a card of the daemon is said over the pane\'s own "blocked": it waits for a permission now', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  const daemon = daemonOf('slot-2', 'stopped');
  waiting();
  await world.advance(60000);
  // The folder was trusted from another pane of the conversation, and a tool asks.
  daemon.says('requires_action', 'permission');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  // And from here on it is the card's word: it goes with the card.
  daemon.says('running');
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('working'));
});
