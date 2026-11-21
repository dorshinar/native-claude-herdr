// tools/test.sh node test/agents8-absent.test.mjs
// 6A1: a stand-in of a pane that does not run says "blocked", and its conversation's
// daemon has ended (a card left for a day, the machine's memory guard, an app start that
// finds such a stand-in). No terminal "mc-<slot>" is in the app's list then, so no two
// states differ, and the round took only stand-ins that say "working": Herdr showed
// "Needs you" for good on a conversation that is asleep. Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent } from './stubs/agents.mjs';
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
function daemonOf(machine, slot, state = 'idle', kind = null) {
  const m = world.machine(machine);
  const address = `${machine ? `${machine}/` : ''}t${m.count++}`;
  const terminal = {
    address,
    machine,
    name: `mc-${slot}`,
    state: 'live',
    labels: {},
    created_ms: world.now,
    heard: [said(WORDS[state], kind)],
  };
  world.terms.set(address, terminal);
  world.daemons.set(`${machine ?? ''}|${slot}`, {
    alive: true,
    meta: { state, pending: state === 'requires_action' ? ['q1'] : [] },
  });
  return {
    terminal,
    // The daemon ended: its terminal is gone, and nothing answers for it.
    ends() {
      terminal.state = 'gone';
      world.daemons.delete(`${machine ?? ''}|${slot}`);
    },
  };
}

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

test('6A1: a stand-in that says "blocked" whose daemon ended while its tab is not shown is told "idle" within the minute, and nothing is asked after that', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'permission'));
  const daemon = daemonOf(null, 'slot-2', 'requires_action', 'permission');
  waiting();
  // The card waits for ten minutes: the two agree, nobody is asked.
  await world.advance(600000);
  assert.deepEqual(asked(), []);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  daemon.ends();
  await world.advance(61000);
  assert.equal(lastState(a.terminal), said('idle'));
  assert.deepEqual(asked(), ['slot-2']);
  // At rest from here on: an hour, no call of any kind.
  const calls = world.log.length;
  await world.advance(3600000);
  assert.equal(world.log.length, calls);
});

// (At a card, here and below: a "blocked" with no word for what it waits for is the
// pane's own, which nobody who goes by the daemon takes away: 7A2, 7A4.)
test('6A1: the app starts and finds a stand-in that says "blocked" with no daemon at all: told "idle" by the first round', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'permission'));
  waiting();
  await world.advance(5000);
  assert.equal(lastState(a.terminal), said('idle'));
  assert.deepEqual(asked(), ['slot-2']);
});

test('6A1: the same on another machine, for a pane known by its tab: its daemon there is the one asked', async () => {
  const a = absent('far', 2, 'p54312143a104', { said: 'blocked', props: {} });
  a.terminal.heard.push(said('blocked', 'question'));
  waiting();
  await world.advance(5000);
  assert.equal(lastState(a.terminal), said('idle'));
  assert.equal(world.log.find(e => e.what === 'status').machine, 'far');
});

test('6A1: a "blocked" stand-in whose daemon lives with no terminal in the app\'s list is asked about once a minute and stays as it is', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'question'));
  world.daemons.set('|slot-2', {
    alive: true,
    meta: { state: 'requires_action', pending: ['q1'] },
  });
  waiting();
  await world.advance(150000);
  assert.deepEqual(asked(), ['slot-2', 'slot-2', 'slot-2']);
  assert.equal(a.terminal.heard.length, 3, 'and it was told nothing');
});

test('6A1: once a layout said where its Claude runs, a daemon of the same name on another machine does not speak for a "blocked" stand-in whose own daemon ended', async () => {
  const a = absent(null, 2, 'main', { said: 'idle' });
  const here = daemonOf(null, 'main', 'idle');
  // On the other machine a conversation of the same name waits for a permission all day.
  daemonOf('far', 'main', 'requires_action', 'permission');
  waiting();
  // (Asked about once: the two terminals differ until the layout says which one counts.)
  await world.advance(60000);
  assert.deepEqual(asked(), ['main']);
  // Its own daemon asks for a permission, and the stand-in is told so.
  here.terminal.heard.push(said('blocked', 'permission'));
  world.daemons.set('|main', {
    alive: true,
    meta: { state: 'requires_action', pending: ['q1'] },
  });
  await world.advance(7000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  here.ends();
  await world.advance(61000);
  assert.equal(lastState(a.terminal), said('idle'));
});

test('6A1: a stand-in that says "working" in the same state is told "idle" too, as before', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'working' });
  const daemon = daemonOf(null, 'slot-2', 'running');
  waiting();
  await world.advance(120000);
  daemon.ends();
  await world.advance(61000);
  assert.equal(lastState(a.terminal), said('idle'));
});

// Herdr's own word for a turn that ended unseen ("done": the stand-in said "idle", and
// nobody has looked since). Nothing waits, with or without a daemon: it is left to say so.
test('6A1: a stand-in the app lists as "done" with no daemon is left alone: an hour, no call', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'done' });
  waiting();
  await world.advance(3600000);
  assert.equal(world.log.length, 0);
  assert.equal(a.terminal.heard.length, 2);
});

test('6A1: a "blocked" stand-in whose daemon\'s terminal is listed and says the same is still not asked about: an hour, no call', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'question'));
  daemonOf(null, 'slot-2', 'requires_action', 'question');
  waiting();
  await world.advance(3600000);
  assert.equal(world.log.length, 0);
  assert.equal(lastState(a.terminal), said('blocked', 'question'));
});
