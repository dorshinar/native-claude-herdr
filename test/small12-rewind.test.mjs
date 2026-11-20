// tools/test.sh node test/small12-rewind.test.mjs
// 7R8: the "Go back" list offered a message that never reached Claude Code (taken back
// by a Stop, or dropped by Claude Code): its row says "Not sent" and has no arrow, and
// the conversation's file does not hold it, so the rewind could only fail.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { rewindTargets } = await import('../mod/sheets.js');

const said = (uuid, more = {}) => ({ kind: 'user', uuid, text: uuid, ...more });

test('the list has the messages Claude Code took, newest first, and none that was not sent', () => {
  const state = {
    items: [
      said('u1'),
      { kind: 'assistant', uuid: 'a1' },
      said('u2', { delivery: 'delivered' }),
      said('u3', { delivery: 'cancelled' }),
      said('u4', { delivery: 'discarded' }),
      said('u5', { bash: true }),
      said('u6', { slash: true }),
      said('u7', { delivery: 'sending' }),
    ],
  };
  assert.deepEqual(
    rewindTargets(state).map(row => row.uuid),
    ['u7', 'u2', 'u1']
  );
});
