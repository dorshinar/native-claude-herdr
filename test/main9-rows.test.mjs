// tools/test.sh node test/main9-rows.test.mjs
// Pass 9's rows lens.
// 9B1: messages came back into the box in an order nobody typed: at Claude Code's end
// those that waited before the one being sent (store.js `gone`), and two given back by
// two reads of the log the second above the first (composer.js `takeReturned`).
// 9B2: the pane said "working" with nothing under way: a message being sent and one
// waiting behind the run the pane began for it, both taken back before either started.
// 9B3: a message taken back and sent again as it stood showed twice to a pane that read
// the log later: "Not sent", then the same words sent.
// 9B4: a row taken out by the pane (`takenBack`) told nobody: no `rev`.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { apply, createState, isBusy, takenBack } = await import('../mod/store.js');

holdClock();

const feed = (state, d, k = 'c') => apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const said = (state, uuid, text, more = {}) =>
  feed(state, { type: 'user', uuid, text, images: [], files: [], ...more }, 'u');
const state_changed = word => ({ type: 'system', subtype: 'session_state_changed', state: word });
function atRest() {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, state_changed('idle'));
  return state;
}
const rows = state => state.items.filter(r => r.kind === 'user').map(r => [r.text, r.delivery]);

test("9B1: at Claude Code's end the messages go back in the order they were typed", () => {
  const state = atRest();
  said(state, 'u1', 'first typed');
  said(state, 'u2', 'second typed');
  said(state, 'u3', 'third typed');
  feed(state, { type: 'exit', code: 1 }, 'b');
  assert.deepEqual(
    state.returned.map(r => r.text),
    ['first typed', 'second typed', 'third typed']
  );
});

test('9B1: two messages given back by two reads stand in the box as they were typed', async t => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  const c = v.composer;
  const givenBack = (text, uuid) => {
    v.session.state.returned.push({ uuid, text, images: [], files: [], reason: 'cancelled' });
    c.takeReturned(cx);
  };
  c.setText('typed since', cx);
  givenBack('first typed', 'one');
  givenBack('second typed', 'two');
  givenBack('third typed', 'three');
  assert.equal(c.text(), 'first typed\nsecond typed\nthird typed\ntyped since');
  // Where the person changed what came back, the next one goes above, as before.
  c.setText('first typed, changed\ntyped since', cx);
  givenBack('fourth typed', 'four');
  assert.equal(c.text(), 'fourth typed\nfirst typed, changed\ntyped since');
});

test('9B2: a message being sent and one behind it, both taken back: the pane rests', () => {
  for (const order of [['u1', 'u2'], ['u2', 'u1']]) {
    const state = atRest();
    said(state, 'u1', 'first');
    said(state, 'u2', 'second');
    feed(state, lifecycle(order[0], 'cancelled'));
    assert.equal(isBusy(state), true, 'one is still on its way');
    feed(state, lifecycle(order[1], 'cancelled'));
    assert.equal(isBusy(state), false, order.join());
    assert.equal(state.run.since, 0);
  }
});

test('9B2: a turn of Claude Code’s own that began as the message went goes on', () => {
  const state = atRest();
  said(state, 'u1', 'first');
  feed(state, state_changed('running'));
  feed(state, lifecycle('u1', 'cancelled'));
  assert.equal(isBusy(state), true);
});

test('9B2: a late word of a message that is not here ends nothing', () => {
  const state = atRest();
  said(state, 'u1', 'first');
  feed(state, lifecycle('gone-long-ago', 'cancelled'));
  assert.equal(isBusy(state), true);
  // (There the message still being sent holds the run by itself. Where nothing else
  // does: Claude Code said the message back, so it went, and has not yet said that it
  // is working. Only that the late word's message stood nowhere keeps the run.)
  const went = atRest();
  said(went, 'u1', 'first');
  feed(went, { type: 'user', uuid: 'u1', message: { role: 'user', content: 'first' } });
  assert.equal(went.byId.get('user:u1').delivery, 'delivered');
  assert.equal(went.run.presumed, 'u1');
  feed(went, lifecycle('gone-long-ago', 'cancelled'));
  assert.equal(isBusy(went), true);
  // …and the same word of the message itself, had it not gone, would end it.
  const back = atRest();
  said(back, 'u1', 'first');
  feed(back, lifecycle('u1', 'cancelled'));
  assert.equal(isBusy(back), false);
});

test('9B3: the same words sent again: the row that said "Not sent" goes, for a later reader too', () => {
  const state = atRest();
  said(state, 'u1', 'hello');
  feed(state, state_changed('running'));
  said(state, 'u2', 'do the other thing', { files: ['/x/a.log'] });
  feed(state, lifecycle('u2', 'cancelled'));
  feed(state, state_changed('idle'));
  assert.deepEqual(rows(state).at(-1), ['do the other thing', 'cancelled']);
  // Other words, or the same with another file: the row stays.
  said(state, 'u3', 'do the other thing', { files: [] });
  assert.equal(rows(state).filter(r => r[1] === 'cancelled').length, 1);
  feed(state, lifecycle('u3', 'refused'));
  said(state, 'u4', 'do the other thing', { files: ['/x/a.log'] });
  assert.deepEqual(
    rows(state).filter(r => r[0] === 'do the other thing'),
    [
      ['do the other thing', 'refused'],
      ['do the other thing', 'sending'],
    ]
  );
});

test('9B3: not across a message that went, and not one that may have run', () => {
  const state = atRest();
  said(state, 'u1', 'continue');
  feed(state, lifecycle('u1', 'cancelled'));
  said(state, 'u2', 'something else');
  feed(state, lifecycle('u2', 'started'));
  feed(state, lifecycle('u2', 'completed'));
  feed(state, state_changed('idle'));
  said(state, 'u3', 'continue');
  assert.deepEqual(rows(state).map(r => r[1]), ['cancelled', 'delivered', 'sending']);

  const cut = atRest();
  said(cut, 'u1', 'continue');
  feed(cut, { type: 'bridge_exit' }, 'b');
  assert.equal(cut.byId.get('user:u1').maybeRan, true);
  feed(cut, { type: 'spawn', cwd: '/w' }, 'b');
  feed(cut, state_changed('idle'));
  said(cut, 'u2', 'continue');
  assert.deepEqual(rows(cut).map(r => r[1]), ['discarded', 'sending']);
});

test('9B4: a row the pane takes out is a change of the rows', () => {
  const state = atRest();
  said(state, 'u1', 'first');
  feed(state, lifecycle('u1', 'cancelled'));
  const rev = state.rev;
  takenBack(state, 'u1');
  assert.equal(state.byId.has('user:u1'), false);
  assert.ok(state.rev > rev);
});
