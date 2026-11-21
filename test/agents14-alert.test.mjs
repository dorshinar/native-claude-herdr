// tools/test.sh node test/agents14-alert.test.mjs
// 8A4: a turn that was cut off, or whose Claude Code ended badly, rings no "done" (7A2).
// Where Herdr hears the pane it says "Needs you" of it; where it does not (/agent off, a
// stand-in that cannot be told, a machine that is away) nothing was rung or said at
// all for a turn that needs the person. The pane says it itself there, as it does for
// a card, in words of its own. On the real pane.
// And what the stand-in's code reads of the real pane to know where it is (8A1).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';

holdClock();
const { standsAs } = await import('../mod/states.js');

const stands = v => standsAs(v.session, { link: false });
const sounds = () => globalThis.__notified.filter(([what]) => what === 'sound').map(([, name]) => name);
const toasts = () => globalThis.__notified.filter(([what]) => what === 'notify').map(([, toast]) => toast);

// A pane in the middle of a recorded turn, its log read to its end, nobody looking.
async function working() {
  globalThis.__shared = {};
  globalThis.__notified = [];
  farSide();
  const { v, cx } = await realPane({ fixture: 'tools.jsonl', until: 300 });
  v.session.snapshotAt = 1;
  v.changed(cx);
  assert.equal(v.report().status, 'working');
  assert.equal(v.agent.speaks, false, 'Herdr does not hear this pane');
  return { v, cx };
}
function cutOff(v, cx) {
  v.session.link = 'stopped';
  logged(v, cx, 'b', { type: 'bridge_exit' });
  assert.equal(stands(v), 'cut');
}
const heardByHerdr = v => Object.defineProperty(v.agent, 'speaks', { get: () => true });

test('8A4: a turn cut off while nobody looks, where Herdr does not hear the pane: rung and said once as what needs the person, in its own words', async () => {
  const { v, cx } = await working();
  cutOff(v, cx);
  assert.deepEqual(globalThis.__notified, [], 'not at once: the person may be looking');
  cx.elapse(3000);
  assert.deepEqual(sounds(), ['blocked']);
  const [toast, ...more] = toasts();
  assert.deepEqual(more, []);
  assert.match(toast.title, /^.+ was cut off$/);
  assert.equal(toast.level, 'warning');
  assert.match(toast.body, /Send a message to go on/);
  assert.ok(!v.unseenDone, 'and it is no turn that finished');
  assert.equal(v.report().status, 'blocked');
  cx.elapse(600000);
  assert.equal(globalThis.__notified.length, 2, 'once');
});

test('8A4: Claude Code ended with an error under a helper that lives on: "stopped", with the exit code', async () => {
  const { v, cx } = await working();
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  assert.equal(stands(v), 'failed');
  cx.elapse(3000);
  assert.deepEqual(sounds(), ['blocked']);
  assert.match(toasts()[0].title, /^.+ stopped$/);
  assert.equal(toasts()[0].body, 'Claude Code stopped (exit 1)');
  assert.equal(toasts()[0].level, 'warning');
});

test('8A4: its last words say why it ended: so does the note', async () => {
  const { v, cx } = await working();
  logged(v, cx, 'b', { type: 'stderr', text: 'Invalid API key · Please run /login' });
  logged(v, cx, 'b', { type: 'exit', code: 1 });
  assert.equal(stands(v), 'failed');
  cx.elapse(3000);
  assert.equal(toasts()[0].body, 'Claude Code stopped: nobody is logged in');
});

test('8A4: where Herdr hears the pane it says so itself: the pane rings and says nothing', async () => {
  const { v, cx } = await working();
  heardByHerdr(v);
  cutOff(v, cx);
  cx.elapse(3000);
  assert.deepEqual(globalThis.__notified, []);
  assert.equal(v.report().status, 'blocked');
});

test('8A4: a turn cut off in front of the person: nothing', async () => {
  const { v, cx } = await working();
  v.lastRender = Date.now() + 3_600_000;
  cutOff(v, cx);
  cx.elapse(3000);
  assert.deepEqual(globalThis.__notified, []);
});

test('8A4: a turn that finished rings "done" as before', async () => {
  const { v, cx } = await working();
  logged(v, cx, 'c', { type: 'result', subtype: 'success', num_turns: 1, duration_api_ms: 10 });
  cx.elapse(3000);
  assert.deepEqual(sounds(), ['done']);
  assert.match(toasts()[0].title, / finished$/);
  assert.ok(v.unseenDone);
});

test('8A1: the real pane tells its stand-in\'s code where it is: its tab once learned, its own name once a press told it', async () => {
  const { v } = await working();
  const agent = v.agent;
  const own = `p${'ab'.repeat(16)}`;
  const other = `p${'cd'.repeat(16)}`;
  assert.equal(agent.own, null);
  assert.equal(agent.misplaced(), false, 'it took no pane yet');
  agent.at = { machine: null, space: 'sp', tab: 'tbA', pane: own };
  v.tabIs('tbA');
  assert.equal(agent.misplaced(), false);
  v.tabIs('tbB');
  assert.equal(agent.misplaced(), true, 'drawn in another tab than the pane it took');
  // The name a press told it is the last word, whatever the tab says.
  v.keyboard.paneId = own;
  assert.equal(agent.own, own);
  assert.equal(agent.misplaced(), false);
  v.keyboard.paneId = other;
  assert.equal(agent.misplaced(), true);
});
