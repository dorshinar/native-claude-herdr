// tools/test.sh node test/term26b-retries.test.mjs
// 26T3, 26C1 and half of 26T4: the way back's askings (builtins.js `back`), HELD. The
// account says "asked again, ever more rarely", "sooner where he pressed Enter at the
// door", "never a second asking while one is under way", and three mutants that break
// each lived every test: the count forgotten while the pane says "here", the hurry
// never cleared (one Enter at the door: an asking every ten seconds for good, each a
// daemon that reads the conversation's file), a second asking while one is under way.
// In the world of the hand-over (test/stubs/term25.mjs), whose daemon takes its time to
// start (`takes`), says how it stands in `status` (`state`: "starting"), and where a
// Claude Code the app does not list may have the conversation (`w.holder()`).
// `w.asks`: each asking of the pane's own, as it left the pane (its question to the
// daemon whether Claude Code runs, which comes before every start it asks for).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scans } from './stubs/term24.mjs';
import { world } from './stubs/term25.mjs';

const { builtinsOf } = await import('../mod/builtins.js');

const SHIP = '/ship high';

async function made(t, how = {}) {
  const w = await world(t, { keeps: true, ...how });
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  return w;
}
const away = w => w.m.v.session.handedOff;
const hold = (w, what) =>
  `${what}: here ${w.here}, the pane says ${away(w) ? 'in a terminal' : 'here'}, starts ${w.starts}, refused ${w.refused}, begun ${w.begun}, asks ${w.asks.map(a => a.at % 1000000)}, line ${JSON.stringify(w.said())}`;
// A pane that knows nothing, over a conversation that is in a terminal by the log's
// word with no terminal listed (`daemon`: whether a daemon holds the slot).
async function awayPane(t, how = {}, daemon = 'dead') {
  const w = await made(t, how);
  w.here = false;
  w.note = 'terminal';
  w.m.side.daemon = daemon;
  await w.reload();
  assert.equal(away(w), true, 'the new pane reads the hand-off');
  return w;
}
// The seconds between the pane's askings, as they left it.
const gaps = w =>
  w.asks.slice(1).map((a, i) => Math.round((a.at - w.asks[i].at) / 1000));
const flags = w => w.flags.map(f => `${f.name}: ${f.what}`);

// -- ever more rarely ---------------------------------------------------------------------

test('refused four times beside a Claude Code the list does not show: asked twenty seconds after the pane found it so, then 10, 20, 40 and 80 seconds later, each time once', async t => {
  // (The daemon reads the conversation back before it looks for a holder: its "no"
  // comes three seconds after the asking, and the pane says "here" meanwhile.)
  const w = await awayPane(t, { takes: () => 3000 });
  const began = Date.now();
  w.holder();
  await w.seconds(200);
  assert.deepEqual(gaps(w), [10, 20, 40, 80], hold(w, 'the gaps'));
  const first = Math.round((w.asks[0].at - began) / 1000);
  assert.ok(first >= 20 && first <= 22, `the first after ${first} s`);
  assert.equal(w.refused, 5);
  assert.equal(w.begun, 5, 'one start asked for each asking');
  assert.equal(w.starts, 0);
  assert.equal(away(w), true);
  assert.deepEqual(flags(w), []);
});

test('…and refused at once (a daemon that lives and says so in its answer): the same times', async t => {
  const w = await awayPane(t, {}, 'live');
  w.holder();
  await w.seconds(200);
  assert.deepEqual(gaps(w), [10, 20, 40, 80], hold(w, 'the gaps'));
  assert.equal(w.refused, 5);
  assert.deepEqual(flags(w), []);
});

test('an asking that never reaches the daemon (ssh cannot connect) is asked again a minute later at the most, however often', async t => {
  const w = await awayPane(t);
  w.link = 'refused';
  await w.seconds(400);
  assert.deepEqual(
    gaps(w).slice(0, 6),
    [10, 20, 40, 60, 60, 60],
    hold(w, 'the gaps')
  );
  assert.equal(w.begun, 0, 'nothing arrived');
  assert.match(w.said() ?? '', /^Could not start: ssh: connect to host/);
  assert.deepEqual(flags(w), []);
});

// -- sooner, once, for his Enter at the door ----------------------------------------------

test('one Enter at the door hurries ONE asking (ten seconds after the last); the next come ever more rarely again', async t => {
  const w = await awayPane(t, {}, 'live');
  w.holder();
  // (Two askings refused: the third would come twenty seconds after the second.)
  for (let s = 0; s < 60 && w.asks.length < 2; s += 1) await w.seconds(1);
  assert.equal(w.asks.length, 2, hold(w, 'two askings'));
  await w.seconds(2);
  await w.line(SHIP, SHIP);
  assert.match(
    w.said() ?? '',
    /^Not opened in a terminal: this conversation went to a terminal, and none with it is in the app's list\./
  );
  assert.equal(w.terms.length, 0);
  await w.seconds(200);
  // 10 (the second), 10 (the hurried third, where twenty were due), then by the
  // count again: 40, 80.
  assert.deepEqual(gaps(w), [10, 10, 40, 80], hold(w, 'the gaps'));
  assert.equal(builtinsOf(w.m.v).hurried, null, 'the hurry is over');
  assert.deepEqual(flags(w), []);
});

test('…and where he pressed before the first asking: that one comes five seconds after the pane found it so, and the next by the count', async t => {
  const w = await awayPane(t, {}, 'live');
  const began = Date.now();
  w.holder();
  await w.seconds(1);
  await w.line(SHIP, SHIP);
  await w.seconds(100);
  const first = Math.round((w.asks[0].at - began) / 1000);
  assert.ok(first >= 5 && first <= 7, `the first after ${first} s`);
  assert.deepEqual(gaps(w), [10, 20, 40], hold(w, 'the gaps'));
  assert.deepEqual(flags(w), []);
});

// -- never a second asking while one is under way -------------------------------------------

test('a start that takes fifteen seconds: the pane asks once, and nothing more until that start is over', async t => {
  // (A daemon that lives: the start is asked of it, and answered when it is over.)
  const w = await awayPane(t, { takes: () => 15000 }, 'live');
  for (let s = 0; s < 30 && !w.asks.length; s += 1) await w.seconds(1);
  assert.equal(w.asks.length, 1);
  assert.equal(builtinsOf(w.m.v).retaking, true, 'the asking is under way');
  await w.seconds(14);
  assert.equal(w.asks.length, 1, hold(w, 'fourteen seconds into the start'));
  assert.equal(w.begun, 1);
  assert.equal(w.here, false, 'still starting');
  await w.seconds(3);
  assert.equal(w.here, true, hold(w, 'the start is over'));
  assert.equal(away(w), false);
  assert.equal(w.starts, 1);
  assert.equal(builtinsOf(w.m.v).retaking, false);
  assert.deepEqual(flags(w), []);
});

test('…and refused after its fifteen seconds: the next asking is no sooner than the start was over', async t => {
  const w = await awayPane(t, { takes: () => 15000 }, 'live');
  w.holder();
  await w.seconds(120);
  assert.deepEqual(gaps(w), [16, 20, 40], hold(w, 'the gaps'));
  assert.equal(w.begun, 4);
  assert.deepEqual(flags(w), []);
});

test('two panes on the conversation come due in the same second: ONE of them asks, and the daemon is told to start once', async t => {
  // (Found by the walk. Both saw the same list; each asked `status` before the
  // other's start had arrived, both told the daemon to start, and it ended the
  // Claude Code it was starting and started over.)
  const w = await awayPane(t, { takes: () => 2000 }, 'live');
  await w.second();
  assert.equal(w.b.v.session.handedOff, true);
  await w.seconds(30);
  assert.equal(w.begun, 1, hold(w, 'starts asked of the daemon'));
  assert.equal(w.starts, 1);
  assert.equal(w.here, true);
  assert.deepEqual(flags(w), []);
});

test('…and where the pane that asks closes in the middle, the other one asks for itself', async t => {
  const w = await awayPane(t, { takes: () => 15000 }, 'live');
  await w.second();
  w.link = 'hung';
  for (let s = 0; s < 30 && !w.asks.length; s += 1) await w.seconds(1);
  assert.equal(w.asks.length, 1, 'one asked, and its asking hangs');
  const asker = w.asks[0].pane;
  if (asker === 'A') w.closeA();
  else w.closeB();
  w.link = 'up';
  await w.seconds(40);
  assert.equal(w.here, true, hold(w, 'the pane that is left'));
  assert.equal(w.starts, 1);
});

// -- the daemon's word that it is starting (26T4: `runsHere`) ---------------------------------

test('the answer to the start was lost while the daemon starts Claude Code: asked again, the daemon says "starting", and nothing is started over it', async t => {
  const w = await awayPane(t, { takes: () => 15000 }, 'live');
  // (The start arrives and goes on there; the connection dies under the call.)
  w.lose.restart = 'dropped';
  for (let s = 0; s < 30 && !w.asks.length; s += 1) await w.seconds(1);
  assert.equal(w.begun, 1, 'the start arrived');
  assert.match(w.said() ?? '', /^Could not start: Connection to far closed/);
  assert.equal(away(w), true, 'in a terminal still, as far as the pane knows');
  // Ten seconds later it asks again: the daemon is starting (no `claude_pid` yet).
  await w.seconds(11);
  assert.equal(w.asks.length, 2, hold(w, 'asked again'));
  assert.equal(w.begun, 1, 'and told to start nothing: it is starting');
  await w.seconds(6);
  assert.equal(w.here, true, hold(w, 'the one start is over'));
  assert.equal(w.starts, 1);
  assert.equal(away(w), false);
  assert.deepEqual(flags(w), []);
});

test('what the world\'s daemon says of itself in `status`, as bridge.py `meta` does: a state always, "starting" with no claude_pid while a start is under way', async t => {
  const w = await awayPane(t, { takes: () => 5000 }, 'live');
  const status = async () =>
    (await w.m.v.session.send({ op: 'status' }, 4000)).meta;
  // (The fields the pane goes by, of bridge.py `meta`'s.)
  const shape = meta => Object.keys(meta).sort().join(' ');
  const SHAPE = 'claude_pid handed_off session_id state stopping';
  let meta = await status();
  assert.equal(shape(meta), SHAPE);
  assert.deepEqual(
    [meta.state, meta.claude_pid, meta.handed_off, meta.stopping],
    ['stopped', null, 'terminal', false]
  );
  w.m.v.session.wakeHere().catch(() => {});
  await w.seconds(1);
  meta = await status();
  assert.deepEqual([meta.state, meta.claude_pid], ['starting', null]);
  await w.seconds(5);
  meta = await status();
  assert.deepEqual(
    [meta.state, meta.claude_pid, meta.handed_off],
    ['idle', 4242, null]
  );
});

// -- 26C1: the reading of the program's commands is another asking ---------------------------

test('26C1: a pane loaded anew whose reading of the commands hangs (26 s) asks the daemon for the conversation after its twenty seconds all the same', async t => {
  const w = await awayPane(t, { scan: 'hangs' });
  const of = builtinsOf(w.m.v);
  await w.seconds(2);
  assert.equal(w.scans >= 1, true, 'the reading was asked for');
  assert.equal(of.reading, true, 'and is under way');
  assert.equal(of.known, false);
  let at = null;
  for (let s = 3; s <= 40 && at === null; s += 1) {
    await w.seconds(1);
    if (w.starts) at = s;
  }
  assert.ok(at !== null && at <= 23, hold(w, `the start at second ${at}`));
  assert.equal(w.here, true);
  assert.deepEqual(flags(w), []);
});

test('26C1: …and an asking for the conversation that is under way does not hold the reading for another version', async t => {
  const w = await awayPane(t, { takes: () => 15000 }, 'live');
  const of = builtinsOf(w.m.v);
  for (let s = 0; s < 30 && !w.asks.length; s += 1) await w.seconds(1);
  assert.equal(of.retaking, true, 'the asking is under way: a start of 15 s');
  // Claude Code says another version: its commands are asked for at the next look.
  scans(w.m, () => new Promise(() => {}));
  w.m.v.session.state.session.version = '9.9.9';
  await w.seconds(2);
  assert.equal(of.retaking, true);
  assert.equal(w.m.scans.length, 1, 'the reading was asked for meanwhile');
  assert.equal(of.reading, true);
});

test('26C1: a name of its own for each asking, each declared once', async t => {
  const w = await made(t);
  const of = builtinsOf(w.m.v);
  assert.equal(of.reading, false);
  assert.equal(of.retaking, false);
  assert.equal('asking' in of, false, 'the one field for two askings is gone');
});
