// tools/test.sh node test/pane11-clock.test.mjs
// The pane's answer to a card starts the call's clock at once, by the pane's own time;
// the call's end is told by the log, in the time of Claude's machine. With the two clocks
// minutes apart an approved call "took" that much more (or nothing at all). The log's own
// copy of the answer says when it was given by the clock the end is told by: the call,
// and the calls that waited behind its card, count from there.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';

const { applyLines } = await import('../mod/store.js');

// The pane's clock stands years before the recording's (permission.jsonl was written
// at 1,794,931,59x,xxx): two machines whose clocks differ.
const clock = holdClock();

const recorded = (from, to) =>
  fs
    .readFileSync(new URL('../fixtures/permission.jsonl', import.meta.url), 'utf8')
    .split('\n')
    .filter(line => {
      const s = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
      return s >= from && s <= to;
    })
    .join('\n');
const ECHO_AT = 1794931597405; // line 95: the log's copy of the answer
const RESULT_AT = 1794931598013; // line 101: the call's result

test("6R5 an approved call counts from the log's copy of the answer, not from the pane's clock", async () => {
  // Line 94: the card of `echo one` waits, and `echo two` stands behind it.
  const pane = await askingPane({ until: 94 });
  const { v, cx, ask } = pane;
  const state = v.session.state;
  const one = state.tools.get(ask.toolId);
  const two = [...state.tools.values()].find(tool => tool !== one);
  assert.equal(two.waits, true, 'the second call waits behind the card');
  pane.draw();
  cx.elapse(1000);
  await pane.click('allow');
  // At once, by the pane's clock: the row shows the call running.
  assert.equal(one.state, 'running');
  assert.equal(one.startedAt, clock.now);
  assert.equal(two.waits, true, 'the second still waits, behind a call that runs');
  // The log's copy of the answer.
  applyLines(state, recorded(95, 96));
  v.changed(cx);
  assert.equal(one.startedAt, ECHO_AT, 'the call began when Claude\'s machine says the answer came');
  applyLines(state, recorded(97, 101));
  v.changed(cx);
  assert.equal(one.endedAt, RESULT_AT);
  assert.equal(one.endedAt - one.startedAt, 608, 'it took what the log says, whatever the pane\'s clock');
});

test('6R5 after a "no", the call that waited behind the card counts from the log\'s copy of the answer too', async () => {
  const pane = await askingPane({ until: 94 });
  const { v, cx, ask } = pane;
  const state = v.session.state;
  const one = state.tools.get(ask.toolId);
  const two = [...state.tools.values()].find(tool => tool !== one);
  pane.draw();
  cx.elapse(1000);
  await pane.click('deny');
  assert.equal(two.waits, false, 'its turn has come');
  assert.equal(two.startedAt, clock.now, "by the pane's clock, at once");
  const rev = two.rev;
  applyLines(
    state,
    JSON.stringify({
      s: 95,
      t: ECHO_AT,
      k: 'u',
      d: {
        type: 'control_response',
        response: { subtype: 'success', request_id: ask.id, response: { behavior: 'deny', message: 'no' } },
      },
    })
  );
  v.changed(cx);
  assert.equal(two.startedAt, ECHO_AT);
  assert.notEqual(two.rev, rev, 'and its row is drawn again');
  assert.equal(one.startedAt ?? null, null, 'the call that was refused never began');
});

test('6R5 an answer the log brings first (given in another pane) starts the clock once, there', async () => {
  const pane = await askingPane({ until: 94 });
  const { v, cx, ask } = pane;
  const state = v.session.state;
  const one = state.tools.get(ask.toolId);
  applyLines(state, recorded(95, 96));
  v.changed(cx);
  assert.equal(one.state, 'running');
  assert.equal(one.startedAt, ECHO_AT);
});
