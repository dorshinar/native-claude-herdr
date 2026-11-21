// tools/test.sh node
// After the mod's files were saved (an install) every copy is made anew, and a pane
// opened without props runs only once its tab was shown: with no native pane on screen
// nothing ran, and a stand-in that said "working" said so until a native tab was shown.
// A copy that is not drawn still has its clock and can call out (seen in the sandbox app,
// 0.1.16): while it waits it speaks for the stand-ins of panes that do not run, as a
// pane that runs does (agent.js `Caretaker`). Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  SLOT,
  SWITCH,
  absent,
  layoutWrites,
  native,
  pane,
  standIns,
  told,
} from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Caretaker, forgetAll } = await import('../mod/agent.js');

const daemon = (state, more = {}) => ({
  alive: true,
  meta: { state, pending: [], ...more },
});
const lastState = terminal =>
  terminal.heard.findLast(line => line.startsWith('s '));
const asked = () => world.log.filter(e => e.what === 'status').map(e => e.slot);
// A copy that waits to be drawn, on the world's clock.
const waiting = () => {
  const care = new Caretaker();
  world.agents.push(care);
  return care;
};

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('the mod loaded anew and no native pane shown: a copy that waits speaks for the stand-ins that say "working", by each conversation\'s own daemon', async () => {
  // Three panes known by their tabs, none drawn: a turn that ended meanwhile, one that
  // asks something, one that still works.
  const ended = absent(null, 2, 'slot-2', { said: 'working' });
  const asks = absent(null, 3, 'slot-3', { said: 'working' });
  const works = absent(null, 4, 'slot-4', { said: 'working' });
  world.daemons.set('|slot-2', daemon('idle', { title: 'two' }));
  world.daemons.set('|slot-3', daemon('requires_action', { pending: ['q1'] }));
  // (A daemon that lives has its own terminal in the app's list, which says the same:
  // a stand-in that says "blocked" with none listed is asked about each minute, 6A1.)
  world.terms.set('t90', {
    address: 't90',
    machine: null,
    name: 'mc-slot-3',
    state: 'live',
    labels: {},
    heard: ['s state=blocked:app=claude-code'],
  });
  world.daemons.set('|slot-4', daemon('running'));
  waiting();
  await world.advance(3000);
  assert.equal(lastState(ended.terminal), 's state=idle:app=claude-code');
  // (A daemon that waits, waits at a card: "permission" where its terminal names none.)
  assert.equal(lastState(asks.terminal), 's state=blocked:app=claude-code:kind=permission');
  assert.equal(lastState(works.terminal), 's state=working:app=claude-code');
  assert.deepEqual(asked().sort(), ['slot-2', 'slot-3', 'slot-4']);
  // (What the app then lists of them: the fake core's terminals say what they heard.)
  // The one that works is asked about again a minute later, and told when it rests.
  world.daemons.set('|slot-4', daemon('idle'));
  await world.advance(30000);
  assert.equal(
    lastState(works.terminal),
    's state=working:app=claude-code',
    'not before the minute'
  );
  await world.advance(40000);
  assert.equal(lastState(works.terminal), 's state=idle:app=claude-code');
  // Nothing says "working" any more: nothing more is asked.
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
});

test('without it nobody does: the stand-in says "working" for as long as no native tab is shown', async () => {
  const ended = absent(null, 2, 'slot-2', { said: 'working' });
  world.daemons.set('|slot-2', daemon('idle'));
  await world.advance(600000);
  assert.equal(lastState(ended.terminal), 's state=working:app=claude-code');
  assert.deepEqual(asked(), []);
});

test('several copies wait: one round a minute for all of them, not one each', async () => {
  absent(null, 2, 'slot-2', { said: 'working' });
  world.daemons.set('|slot-2', daemon('running'));
  for (let n = 0; n < 4; n += 1) waiting();
  await world.advance(150000);
  assert.deepEqual(asked(), ['slot-2', 'slot-2', 'slot-2']);
});

test('it makes no stand-in and writes no layout: that takes a pane that runs', async () => {
  // A pane with no stand-in at all.
  world.open(null, 5, { blocks: [native(5, {})] });
  told('tb5', { slot: 'slot-5', cwd: '/w', machine: null });
  waiting();
  await world.advance(120000);
  assert.equal(world.count('hc run'), 0);
  assert.equal(layoutWrites(), 0);
});

test('the switch is off: a copy that waits says nothing to anyone', async () => {
  const ended = absent(null, 2, 'slot-2', { said: 'working' });
  world.daemons.set('|slot-2', daemon('idle'));
  world.sharedState.set(SWITCH, {
    off: true,
    app: '*',
    why: 'turned off with /agent off',
    at: 1,
  });
  waiting();
  await world.advance(120000);
  assert.deepEqual(asked(), []);
  assert.equal(lastState(ended.terminal), 's state=working:app=claude-code');
});

test('a pane that runs has its own word: the copy that waits leaves that stand-in alone', async () => {
  const mine = pane(null, 1);
  mine.view.status = 'working';
  const other = absent(null, 2, 'slot-2', { said: 'working' });
  world.daemons.set('|slot-1', daemon('idle'));
  world.daemons.set('|slot-2', daemon('idle'));
  waiting();
  await world.advance(90000);
  assert.equal(standIns(mine).length, 1);
  assert.equal(standIns(mine)[0].labels[SLOT], 'slot-1');
  assert.equal(lastState(standIns(mine)[0]), 's state=working:app=claude-code');
  assert.equal(
    asked().includes('slot-1'),
    false,
    'nobody asked the daemon of a pane that runs'
  );
  assert.equal(lastState(other.terminal), 's state=idle:app=claude-code');
});

test("the copy starts or closes in the middle of its round: the round is another's at once, and a call the app dropped holds nobody up", async () => {
  const a = absent(null, 2, 'slot-2', { said: 'working' });
  world.daemons.set('|slot-2', daemon('idle'));
  // The layout is not answered: the first copy's round hangs on it.
  const release = world.hold('doc.get');
  const first = waiting();
  await world.advance(2000);
  assert.equal(lastState(a.terminal), 's state=working:app=claude-code');
  // Its pane is shown and starts (or closes): it lets go of what it held for all.
  first.close();
  world.agents.splice(world.agents.indexOf(first), 1);
  release();
  const second = waiting();
  await world.advance(3000);
  assert.equal(lastState(a.terminal), 's state=idle:app=claude-code');
  // A call that never comes back (the app drops the calls of a pane that closes, and of
  // the mod's code of before a save) ends at its deadline: the copy's own clock keeps it.
  const b = absent(null, 3, 'slot-3', { said: 'working' });
  world.daemons.set('|slot-3', daemon('idle'));
  world.hold('doc.get'); // (never released)
  await world.advance(70000);
  assert.equal(lastState(b.terminal), 's state=working:app=claude-code');
  assert.equal(second.calls.size, 1, 'the round is out, on a call that will not come back');
  await world.advance(30000);
  assert.equal(second.calls.size, 0, 'ended at its deadline');
  world.held.clear();
  await world.advance(70000);
  assert.equal(lastState(b.terminal), 's state=idle:app=claude-code');
});
