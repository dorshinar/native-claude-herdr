// tools/test.sh node test/agents12-broke.test.mjs
// 7A2: a turn cut off from outside (the machine's memory guard ended helper and Claude
// Code), or a Claude Code that ended with an error, was told to Herdr as "idle": after
// "working" that is "Done", and Herdr rang for it as for a finished turn, while the pane's
// own head says "cut off". It is "Needs you" until the pane was next looked at. Only as
// news: a copy of the pane that opens on a conversation that broke off before says so
// only where what stood for the pane still says that a turn runs. On the real pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, named, realPane } from './stubs/pane.mjs';

holdClock();
const { standsAs } = await import('../mod/states.js');

const word = () =>
  globalThis.__shared?.['my-claude.status']?.[named('t')]?.status ?? null;
const stands = v => standsAs(v.session, { link: false });

// A pane in the middle of a recorded turn (tools.jsonl is at work at its line 300),
// its log read to its end.
async function working() {
  globalThis.__shared = {};
  farSide();
  const { v, cx } = await realPane({ fixture: 'tools.jsonl', until: 300 });
  v.session.snapshotAt = 1;
  v.changed(cx);
  assert.equal(v.report().status, 'working');
  return { v, cx };
}
// Helper and Claude Code were ended from outside: as the session says it when it finds
// the log's daemon gone (transport.js `sleepUntilWoken`).
function cutOff(v, cx) {
  v.session.link = 'stopped';
  logged(v, cx, 'b', { type: 'bridge_exit' });
  assert.equal(stands(v), 'cut');
}
const lookedAt = (v, cx) => {
  v.lastRender = Date.now();
  cx.elapse(1000);
};

test('7A2: a turn cut off while nobody looks is "blocked" with no word for what it waits for, until the pane is looked at', async () => {
  const { v, cx } = await working();
  cutOff(v, cx);
  assert.deepEqual(
    { status: v.report().status, kind: v.report().kind },
    { status: 'blocked', kind: null }
  );
  assert.equal(word(), 'blocked', 'and under the shared key');
  cx.elapse(600000);
  assert.equal(
    v.report().status,
    'blocked',
    'ten minutes on, nobody has looked'
  );
  lookedAt(v, cx);
  assert.equal(v.report().status, 'idle');
  assert.equal(word(), 'idle');
  // Seen once: it stays at rest when the person looks away again.
  cx.elapse(600000);
  assert.equal(v.report().status, 'idle');
  assert.equal(stands(v), 'cut', 'the pane itself still says "cut off"');
});

test('7A2: a turn cut off in front of the person was seen: "idle" at once', async () => {
  const { v, cx } = await working();
  v.lastRender = Date.now() + 1000;
  cutOff(v, cx);
  assert.equal(v.report().status, 'idle');
  cx.elapse(5000);
  assert.equal(v.report().status, 'idle');
});

test('7A2: Claude Code ended with an error under a helper that lives on: "blocked" until looked at', async () => {
  const { v, cx } = await working();
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  assert.equal(stands(v), 'failed');
  assert.equal(v.report().status, 'blocked');
  lookedAt(v, cx);
  assert.equal(v.report().status, 'idle');
});

test('7A2: a message wakes a conversation that was cut off and not looked at: it is at work, and at rest when the turn ends', async () => {
  const { v, cx } = await working();
  cutOff(v, cx);
  assert.equal(v.report().status, 'blocked');
  v.session.link = 'live';
  logged(v, cx, 'b', { type: 'spawn', cwd: '/w' });
  assert.equal(v.report().status, 'idle', 'Claude Code was started again');
  logged(v, cx, 'c', {
    type: 'stream_event',
    event: { type: 'message_start', message: { id: 'm' } },
  });
  assert.equal(v.report().status, 'working');
  logged(v, cx, 'c', {
    type: 'result',
    subtype: 'success',
    num_turns: 1,
    duration_api_ms: 10,
  });
  assert.equal(v.report().status, 'idle');
  assert.ok(!v.unseenBreak);
});

test('7A2: a copy of the pane that opens on a conversation cut off before says "idle": no news, unless what stood for it still says a turn runs', async () => {
  globalThis.__shared = {};
  farSide();
  const { v, cx } = await realPane({ fixture: 'tools.jsonl', until: 300 });
  // Its log, read to its end, ends in a turn whose daemon is gone.
  v.session.link = 'stopped';
  v.session.snapshotAt = 1;
  logged(v, cx, 'b', { type: 'bridge_exit' });
  assert.equal(stands(v), 'cut');
  assert.equal(v.report().status, 'idle');
  cx.elapse(5000);
  assert.equal(v.report().status, 'idle');
  // The pane's stand-in was found saying "working" (agent.js `attach`): it said so
  // since before this copy, and nobody has seen how the turn ended.
  v.stoodBusy();
  assert.equal(v.report().status, 'blocked');
  cx.elapse(5000);
  assert.equal(v.report().status, 'blocked');
  lookedAt(v, cx);
  assert.equal(v.report().status, 'idle');
});

test('7A2: found saying "working" in front of the person, or over a conversation that is at rest: nothing', async () => {
  globalThis.__shared = {};
  farSide();
  const cut = await realPane({ fixture: 'tools.jsonl', until: 300 });
  cut.v.session.link = 'stopped';
  cut.v.session.snapshotAt = 1;
  logged(cut.v, cut.cx, 'b', { type: 'bridge_exit' });
  cut.v.lastRender = Date.now();
  cut.v.stoodBusy();
  assert.equal(cut.v.report().status, 'idle', 'seen');
  const rest = await realPane({ fixture: 'tools.jsonl' });
  rest.v.session.snapshotAt = 1;
  rest.v.changed(rest.cx);
  rest.v.stoodBusy();
  assert.equal(rest.v.report().status, 'idle');
  rest.cx.elapse(2000);
  assert.equal(rest.v.report().status, 'idle');
});

test('7A2: while the log is read in pieces a piece that ends on a cut turn of the past is no news', async () => {
  globalThis.__shared = {};
  farSide();
  const { v, cx } = await realPane({ fixture: 'tools.jsonl', until: 300 });
  v.session.snapshotAt = 1;
  v.session.behind = true;
  v.changed(cx);
  v.session.link = 'stopped';
  logged(v, cx, 'b', { type: 'bridge_exit' });
  cx.elapse(2000);
  // Read to its end: the cut is how the log ends, and was there before this copy.
  v.session.behind = false;
  v.changed(cx);
  assert.equal(stands(v), 'cut');
  assert.equal(v.report().status, 'idle');
});

// The pane's own sound and note, where Herdr does not hear it as one of its agents.
// (8A4: not silence there: nobody else says that the turn needs the person. One sound
// and one note that say it was cut; test/agents14-alert.test.mjs has the rest.)
test('7A2: a turn that was cut off did not finish: the pane rings no "done" and says no "finished" for it, and says that it was cut off', async () => {
  globalThis.__notified = [];
  try {
    const { v, cx } = await working();
    assert.equal(v.agent.speaks, false);
    cutOff(v, cx);
    cx.elapse(3000);
    assert.deepEqual(
      globalThis.__notified.map(([what, said]) => (what === 'sound' ? said : said.title.replace(/^.* was/, 'was'))),
      ['blocked', 'was cut off']
    );
    assert.ok(!v.unseenDone);
    assert.equal(v.report().status, 'blocked');
  } finally {
    globalThis.__notified = undefined;
  }
});
