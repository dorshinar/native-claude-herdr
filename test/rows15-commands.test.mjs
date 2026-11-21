// tools/test.sh node test/rows15-commands.test.mjs
// 8B2: whether a row of the person's that begins with "/" is a command's line (drawn in
// the code's font) goes by the commands Claude Code has (transcript.js `commandLine`),
// and a row's own view is drawn again only when its row changed or something it read of
// the pane is no longer so (rowviews.js `NOW`). The command list was none of that: a
// message "/tmp/x is broken" drawn before the pane's first list (a copy or a resumed
// conversation opened in a new tab) kept the code's font until its row left the window,
// and "/skill …" drawn before the list named the skill stayed a plain message.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const message = (text, more = {}) => ({
  id: 'user:m',
  kind: 'user',
  rev: 1,
  uuid: 'm',
  delivery: 'delivered',
  text,
  images: [],
  files: [],
  ...more,
});
const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
// Whether the row's own view last drew its words in the code's font.
const inCode = (d, row) =>
  callsOf(d, row).some(([name]) => name === 'font_family');
// The list arrives, as a line of the log brings it: the pane hears that something
// changed, and nothing of the row did.
function listed(d, commands) {
  d.state.commands = commands;
  d.v.changed(d.cx);
  d.draw();
  d.run(500);
}
// The pane with the row drawn (its first frames know no list), then with that list.
function shown(row, commands) {
  const d = drive([
    ...conversation(4),
    row,
    { id: 'a-last', kind: 'text', rev: 1, text: 'ok' },
  ]);
  d.run(500);
  listed(d, commands);
  return d;
}

test('a message that begins with "/", drawn before the first command list: a message once the list is there', () => {
  const row = message('/tmp/x is broken, look at it');
  const d = shown(row, []);
  assert.equal(inCode(d, row), true, 'no list yet: taken for a command');
  const drawings = callsOf(d, row);
  listed(d, [{ name: 'compact' }, { name: 'review-pr' }]);
  assert.notEqual(callsOf(d, row), drawings, 'its view drew again');
  assert.equal(inCode(d, row), false);
});

test('"/skill …" drawn before the list names the skill: in the code\'s font once it does, and back when it no longer does', () => {
  const row = message('/review-pr 12');
  const d = shown(row, [{ name: 'compact' }]);
  assert.equal(inCode(d, row), false, 'not named yet');
  listed(d, [{ name: 'compact' }, { name: 'review-pr' }]);
  assert.equal(inCode(d, row), true);
  listed(d, [{ name: 'compact' }]);
  assert.equal(inCode(d, row), false);
});

test('a list that changes nothing for the row draws nothing again', () => {
  const row = message('/review-pr 12');
  const d = shown(row, [{ name: 'review-pr' }]);
  const plain = d.state.items.find(r => r.id === 'u0');
  const before = [callsOf(d, row), callsOf(d, plain)];
  // Another command comes: this row's name is in the list as before, and a message
  // that begins with no "/" never asked.
  listed(d, [{ name: 'review-pr' }, { name: 'compact' }]);
  assert.equal(callsOf(d, row), before[0]);
  assert.equal(callsOf(d, plain), before[1]);
  assert.equal(inCode(d, row), true);
  // The list goes (a daemon of another Claude Code starts): nothing changes for a
  // message without "/", and a command Claude Code carried out is one whatever it has.
  const ran = message('/color blue', { id: 'user:c', uuid: 'c', slash: true });
  const e = shown(ran, [{ name: 'compact' }]);
  const was = callsOf(e, ran);
  listed(e, []);
  assert.equal(callsOf(e, ran), was);
  assert.equal(inCode(e, ran), true);
});
