// tools/test.sh node test/tests18-news.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), 18T7 (g11):
// agent.js `say` tells Herdr "working" for a turn's end it never heard the turn of
// (17A1) only where the pane stands idle: with a card standing by the time it tells,
// the card is what Herdr hears, at once. Without `&& stands === 'idle'` Herdr heard
// "working" for a second first, of a pane that waited for an answer, and
// test/a17-news.test.mjs stayed green.
// The real pane with its real Agent, in the fake core's world, fed the real run (that
// file's `zoomed` / `watched`, copied small: it exports nothing).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FRAMES, feed, frame, fresh, logged, pane, rang, seconds, showTab, standIn, told, world } from './stubs/a16-world.mjs';

const asked = FRAMES['frames when the pane asks'];
const says = (p, state) => logged(p.v, p.cx, 'c', { type: 'system', subtype: 'session_state_changed', state });
const asks = (p, id, more = {}) => {
  says(p, 'requires_action');
  logged(p.v, p.cx, 'c', {
    type: 'control_request',
    request_id: id,
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'echo hi' }, tool_use_id: `toolu_${id}`, ...more },
  });
};
const ends = p => {
  logged(p.v, p.cx, 'c', { type: 'result', subtype: 'success', is_error: false, duration_ms: 1, num_turns: 1, result: 'ok' });
  says(p, 'idle');
};
// Less than a second of the pane's clock: none of its ticks falls in it.
async function moment(p, ms) {
  p.cx.elapse(ms);
  world.app();
  await world.drain();
}
// A pane that fills its tab, Herdr hearing it, the person before it, and a turn he
// started there ten minutes in: kept from Herdr. `p.other`: another tab to go to.
async function watched() {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  frame(p);
  await seconds(p, 20, asked);
  feed(p, 441, 461);
  await seconds(p, 3, asked);
  feed(p, 465, 468);
  await seconds(p, 120, asked);
  p.other = world.open(null, 2).tab;
  world.zoomed = p.pane;
  await seconds(p, 5, asked);
  assert.ok(p.v.agent.speaks, 'Herdr hears the pane');
  p.from = standIn(p).heard.length;
  globalThis.__notified = [];
  says(p, 'running');
  await seconds(p, 600, asked);
  assert.deepEqual(news(p), [], 'he is before it: Herdr hears nothing of the turn');
  return p;
}
const news = p => told(standIn(p), p.from);

// An end Herdr is to hear of and never heard the turn of (`unheard`), not told yet: the
// agent had a job of its own out at ring time (a look into the tab's order, a sweep).
async function unheard() {
  const p = await watched();
  frame(p);
  showTab(p.other);
  await moment(p, 200);
  ends(p);
  p.v.agent.busy = true;
  await seconds(p, 3);
  assert.equal(p.v.agent.unheard, true, 'the test: the end is to be told, and was not yet');
  assert.deepEqual(news(p), []);
  return p;
}

test('18T7 (g11): an end Herdr never heard the turn of, and a card stands by the time it can be told: Herdr hears the card at once, not "working" of a pane that waits for an answer', async () => {
  const p = await unheard();
  // A card of the run's agent, no turn under way.
  asks(p, 'r1', { agent_id: 'a1' });
  p.v.agent.busy = false;
  await seconds(p, 1);
  assert.deepEqual(news(p), ['blocked(permission)'], 'the first word is the card');
  await seconds(p, 600);
  assert.deepEqual(news(p), ['blocked(permission)']);
  assert.equal(p.v.agent.unheard, false, 'and the end is no news after it');
  assert.deepEqual(rang(), [], "the ring is Herdr's");
  // Answered by someone else: the pane rests, and no turn's end is told late.
  logged(p.v, p.cx, 'c', { type: 'control_cancel_request', request_id: 'r1' });
  says(p, 'idle');
  await seconds(p, 600);
  assert.deepEqual(news(p), ['blocked(permission)', 'idle']);
});

test('18T7: the same end with the pane at rest when it can be told: the turn first, then its end (the half that stays)', async () => {
  const p = await unheard();
  p.v.agent.busy = false;
  await seconds(p, 1);
  assert.deepEqual(news(p), ['working']);
  await seconds(p, 600);
  assert.deepEqual(news(p), ['working', 'idle']);
  assert.deepEqual(rang(), []);
});

test('18T7: …and with a turn under way again by then: the turn that runs is what Herdr hears, once', async () => {
  const p = await unheard();
  says(p, 'running');
  p.v.agent.busy = false;
  await seconds(p, 600);
  assert.deepEqual(news(p), ['working']);
});
