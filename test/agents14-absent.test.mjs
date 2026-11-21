// tools/test.sh node test/agents14-absent.test.mjs
// 8H5: one rule for when the stand-in of a pane that does not run is told its daemon's
// word (mod/agentabsent.js `differs`), and one word for what a daemon waits for
// (`daemonSays`: the word it tells is the word it goes by). What that leaves as it was,
// and the one thing it changes. Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { absent } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Caretaker, forgetAll } = await import('../mod/agent.js');

const lastState = terminal => terminal.heard.findLast(line => line.startsWith('s '));
const said = (state, kind) => `s state=${state}:app=claude-code${kind ? `:kind=${kind}` : ''}`;
const feeds = () => world.count('feed');
const waiting = () => world.agents.push(new Caretaker());
// A daemon that lives and waits at a card, by `bridge.py status` alone: its own terminal
// is not in the app's list.
const waitsUnlisted = slot =>
  world.daemons.set(`|${slot}`, { alive: true, meta: { state: 'requires_action', pending: ['q1'] } });

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('8H5: a stand-in that says "blocked" for a question, its daemon alive and waiting, with no terminal of its own listed: the word it has stays', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  a.terminal.heard.push(said('blocked', 'question'));
  waitsUnlisted('slot-2');
  waiting();
  await world.advance(300000);
  assert.ok(world.count('status') > 0, 'asked about');
  assert.equal(lastState(a.terminal), said('blocked', 'question'));
  assert.equal(feeds(), 0, 'and told nothing: a guess is not said over what it says');
});

test('8H5: a stand-in that says "working", its daemon waiting with no terminal listed: told "blocked" for a permission, as before', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'working' });
  waitsUnlisted('slot-2');
  waiting();
  await world.advance(120000);
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  const fed = feeds();
  await world.advance(600000);
  assert.equal(feeds(), fed, 'once: what it was told is what it is held against');
});

test('8H5: the pane\'s own "blocked", and a daemon that waits at a card whose terminal does not say for what: it is a card\'s all the same', async () => {
  const a = absent(null, 2, 'slot-2', { said: 'blocked' });
  waitsUnlisted('slot-2');
  // A daemon of that name on another machine waits at a question: until a layout said
  // where this stand-in's Claude runs it counts, and the stand-in is asked about.
  world.machine('far');
  world.terms.set('far/t1', {
    address: 'far/t1',
    machine: 'far',
    name: 'mc-slot-2',
    state: 'live',
    labels: {},
    created_ms: world.now,
    heard: [said('blocked', 'question')],
  });
  waiting();
  await world.advance(30000);
  // Its own daemon (on this computer) waits too, and has no terminal that says for
  // what: "permission", the word it is told being the word the rule goes by.
  assert.equal(lastState(a.terminal), said('blocked', 'permission'));
  const fed = feeds();
  await world.advance(600000);
  assert.equal(feeds(), fed);
});
