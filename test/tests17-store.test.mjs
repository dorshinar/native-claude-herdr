// tools/test.sh node test/tests17-store.test.mjs
// Pass 9, the tests lens: single breaks of the store's "Not sent" rows that no test
// noticed.
// 9T8: the same words sent again take the earlier "Not sent" row out only where the
// pictures are the same too (the files were held, the pictures not).
// 9T10: a row's "shown cut" line goes with the row, taken back or sent again (`withCut`).
import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState, takenBack } = await import('../mod/store.js');

const feed = (state, d, k = 'c') =>
  apply(state, { s: (state.seq ?? 0) + 1, t: 1000, k, d });
const said = (state, uuid, text, more = {}) =>
  feed(
    state,
    { type: 'user', uuid, text, images: [], files: [], ...more },
    'u'
  );
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});
const state_changed = word => ({
  type: 'system',
  subtype: 'session_state_changed',
  state: word,
});
function atRest() {
  const state = createState();
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, state_changed('idle'));
  return state;
}
const rows = state =>
  state.items
    .filter(r => r.kind === 'user')
    .map(r => [r.uuid, r.delivery, r.images.map(img => img.path)]);

test('9T8: the same words with another picture are another message: its "Not sent" row stays', () => {
  const state = atRest();
  said(state, 'u1', 'look at this', { images: ['/x/a.png'] });
  feed(state, lifecycle('u1', 'cancelled'));
  assert.deepEqual(rows(state), [['u1', 'cancelled', ['/x/a.png']]]);
  // Another picture, none, one more: each is another message.
  for (const [uuid, images] of [
    ['u2', ['/x/b.png']],
    ['u3', []],
    ['u4', ['/x/a.png', '/x/b.png']],
  ]) {
    said(state, uuid, 'look at this', { images });
    assert.equal(state.byId.get('user:u1')?.delivery, 'cancelled', uuid);
    feed(state, lifecycle(uuid, 'cancelled'));
  }
  assert.deepEqual(
    rows(state).map(r => r[0]),
    ['u1', 'u2', 'u3', 'u4']
  );
  // The same picture: that one row goes, and no other.
  said(state, 'u5', 'look at this', { images: ['/x/a.png'] });
  assert.deepEqual(
    rows(state).map(r => r.slice(0, 2)),
    [
      ['u2', 'cancelled'],
      ['u3', 'cancelled'],
      ['u4', 'cancelled'],
      ['u5', 'sending'],
    ]
  );
});

// A message whose words the log holds cut (the daemon's line in their middle, half a
// limit on each side): its row has a line under it that says so.
const CUT = `${'a'.repeat(8000)}\n… [1234 characters cut] …\n${'b'.repeat(8000)}`;
const ids = state => state.items.map(r => r.id);

test('9T10: a "Not sent" row that a box takes back takes its "shown cut" line with it', () => {
  const state = atRest();
  said(state, 'u1', CUT);
  feed(state, lifecycle('u1', 'cancelled'));
  assert.deepEqual(ids(state), ['user:u1', 'cut:user:u1']);
  assert.match(
    state.byId.get('cut:user:u1').text,
    /^This message is shown cut/
  );
  takenBack(state, 'u1');
  assert.deepEqual(ids(state), []);
  assert.equal(state.byId.has('cut:user:u1'), false);
});

test('9T10: …and so does one whose words are sent again: one line, under the message that goes', () => {
  const state = atRest();
  said(state, 'u1', CUT);
  feed(state, lifecycle('u1', 'cancelled'));
  said(state, 'u2', 'other words');
  feed(state, lifecycle('u2', 'cancelled'));
  said(state, 'u3', CUT);
  assert.deepEqual(ids(state), ['user:u2', 'user:u3', 'cut:user:u3']);
  assert.equal(state.byId.has('cut:user:u1'), false);
});

test('9T10: a row that stays keeps its line (one that may have run, one Claude Code refused)', () => {
  const state = atRest();
  said(state, 'u1', CUT);
  feed(state, { type: 'bridge_exit' }, 'b');
  assert.equal(state.byId.get('user:u1').maybeRan, true);
  takenBack(state, 'u1');
  feed(state, { type: 'spawn', cwd: '/w' }, 'b');
  feed(state, state_changed('idle'));
  said(state, 'u2', CUT);
  feed(state, lifecycle('u2', 'refused'));
  said(state, 'u3', CUT);
  assert.deepEqual(
    ids(state).filter(id => id.startsWith('cut:') || id.startsWith('user:')),
    [
      'user:u1',
      'cut:user:u1',
      'user:u2',
      'cut:user:u2',
      'user:u3',
      'cut:user:u3',
    ]
  );
});

// -- pass 10, the tests lens -------------------------------------------------------------
// 10T6: the daemon's word that nothing went wrong after all (`said`: "…took the rule
// after all") is a line of the conversation, plain, where its `error` is a red one.
test('10T6: a `said` line of the daemon is shown, as information', () => {
  const state = atRest();
  feed(state, { type: 'error', text: 'Claude Code has not answered.' }, 'b');
  feed(state, { type: 'said', text: 'Claude Code took the rule after all.' }, 'b');
  assert.deepEqual(
    state.items
      .filter(r => r.kind === 'notice' && r.subtype === 'bridge')
      .map(r => [r.level, r.text]),
    [
      ['error', 'Claude Code has not answered.'],
      ['info', 'Claude Code took the rule after all.'],
    ]
  );
});

// 10T12 (10B1): `started` for a message sent at rest marks its row changed (its view is
// drawn again: "Sending…" goes), and leaves a row that says "Not sent" as it is.
test('10T12: `started` touches the row it delivers, and never one that was given back', () => {
  const state = atRest();
  said(state, 'u1', 'compact please');
  const row = state.byId.get('user:u1');
  const before = row.rev ?? 0;
  feed(state, lifecycle('u1', 'started'));
  assert.equal(row.delivery, 'delivered');
  assert.ok((row.rev ?? 0) > before, 'the row says that it changed');

  const other = atRest();
  said(other, 'u2', 'and then this');
  feed(other, lifecycle('u2', 'cancelled'));
  assert.deepEqual(rows(other), [['u2', 'cancelled', []]]);
  feed(other, lifecycle('u2', 'started'));
  assert.deepEqual(rows(other), [['u2', 'cancelled', []]], 'given back stays given back');
});
