// tools/test.sh node test/daemon10-pane.test.mjs
// The pane with what the fifth pass's fixers left: "Go back" on a command that sent a
// prompt (5B8).
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';

const { apply, createState } = await import('../mod/store.js');
const { rewindTargets } = await import('../mod/sheets.js');

let seq = 0;
const put = (state, k, d) =>
  apply(state, { s: (seq += 1), t: 1000 + seq, k, d });

// A command as Claude Code 2.1.328 says it back and keeps it in the session's file. One
// that sends Claude a prompt (a skill, a project command) carries the mark its message
// went out with; one Claude Code carries out itself (/compact, /color) carries none.
const wrapper = (uuid, name, more = {}) => ({
  type: 'user',
  uuid,
  message: {
    role: 'user',
    content: `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>\n<command-args>now</command-args>`,
  },
  ...more,
});
const HUMAN = { origin: { kind: 'human' } };
const said = (id, text) => ({
  type: 'assistant',
  uuid: `a-${id}`,
  message: { id, role: 'assistant', content: [{ type: 'text', text }] },
});
const offered = state => rewindTargets(state).map(row => row.text);
// Whether the row's own "Go back to before this message" is drawn.
function button(state, uuid) {
  const d = drive(state.items);
  const id = `${d.v.key}-urewind-user:${uuid}`;
  return d.seen.calls.some(([name, args]) => name === 'id' && args[0] === id);
}

test('a command that sent Claude a prompt is offered in "Go back" as a message is, read back from the file', () => {
  const s = createState();
  put(s, 'h', {
    type: 'user',
    uuid: 'u1',
    message: { role: 'user', content: [{ type: 'text', text: 'a question' }] },
  });
  put(s, 'h', said('m1', 'an answer'));
  put(s, 'h', wrapper('p1', 'hi', HUMAN));
  put(s, 'h', said('m2', 'done'));
  put(s, 'h', wrapper('c1', 'context'));
  assert.deepEqual(
    s.items
      .filter(row => row.kind === 'user')
      .map(row => [row.text, row.slash]),
    [
      ['a question', false],
      ['/hi now', false],
      ['/context now', true],
    ]
  );
  // The list of "Go back to before which message?", newest first, and each row's own button.
  assert.deepEqual(offered(s), ['/hi now', 'a question']);
  assert.deepEqual(
    [button(s, 'u1'), button(s, 'p1'), button(s, 'c1')],
    [true, true, false]
  );
});

test('…and live, in the pane that sent it and in one that did not', () => {
  // The pane's own line, then Claude Code's account of the command under the same uuid.
  const mine = createState();
  put(mine, 'u', {
    type: 'user',
    uuid: 'p1',
    text: '/hi now',
    images: [],
    files: [],
  });
  put(mine, 'c', wrapper('p1', 'hi', { ...HUMAN, isReplay: true }));
  put(mine, 'u', {
    type: 'user',
    uuid: 'c1',
    text: '/context now',
    images: [],
    files: [],
  });
  put(mine, 'c', wrapper('c1', 'context', { isReplay: true }));
  assert.deepEqual(
    mine.items.map(row => [row.text, Boolean(row.slash)]),
    [
      ['/hi now', false],
      ['/context now', true],
    ]
  );
  assert.deepEqual(offered(mine), ['/hi now']);
  // Claude Code's account alone (a log that began after the pane's line).
  const other = createState();
  put(other, 'c', wrapper('p1', 'hi', { ...HUMAN, isReplay: true }));
  put(other, 'c', wrapper('c1', 'context', { isReplay: true }));
  assert.deepEqual(offered(other), ['/hi now']);
});

test('a command with no mark of a person, or with another mark, is a command as before', () => {
  // (Typed in a terminal, or sent by a command of the app: nothing says it made a prompt.)
  const s = createState();
  put(s, 'h', wrapper('p1', 'hi'));
  put(s, 'h', wrapper('p2', 'hi', { origin: { kind: 'task-notification' } }));
  put(s, 'h', wrapper('p3', 'hi', { origin: 'human' }));
  assert.deepEqual(
    s.items.map(row => row.slash),
    [true, true, true]
  );
  assert.deepEqual(offered(s), []);
});
