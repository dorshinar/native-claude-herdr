// An answer to a card on its way to Claude Code: said to be not sent, it may have arrived
// all the same, or the question may be gone by then. On a real pane, at the recorded
// permission request (as cards.test.mjs).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, ids } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const LOST = { ok: false, error: 'the socket closed' };

// A pane at the card whose answer is refused; `meanwhile(v, cmd)` is what the log brings
// before the refusal is known.
async function answered(meanwhile) {
  let pane = null;
  const far = farSide({
    ops: {
      respond(cmd) {
        meanwhile?.(pane.v, cmd);
        return LOST;
      },
    },
  });
  pane = await realPane({ fixture: 'permission.jsonl', until: 86 });
  const { v, cx } = pane;
  const ask = v.session.state.asks[0];
  const id = `${v.key}-ask-${ask.id}`;
  v.render(cx);
  cx.elapse(1000);
  await click(v.render(cx), `${id}-allow`, cx);
  await cx.settle();
  return { v, cx, far, ask, open: () => ids(v.render(cx)).includes(id) };
}

const logged = (v, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed();
};

test('an answer that did not arrive puts the card back', async () => {
  const pane = await answered();
  assert.equal(pane.open(), true);
  assert.equal(pane.v.error, 'Answer not sent: the socket closed. The question is open again: answer it once more.');
  // The row it is about waits again, and so does the conversation.
  const s = pane.v.session.state;
  assert.equal(s.tools.get(pane.ask.toolId).state, 'asking');
  assert.equal(s.run.state, 'requires_action');
});

test('an answer said to be not sent that the log already echoed: no card comes back', async () => {
  // The reply was lost on the way, the answer was not: a card put back now would stay
  // for good (nothing in the log takes it away a second time).
  const pane = await answered((v, cmd) =>
    logged(v, 'u', {
      type: 'control_response',
      response: { subtype: 'success', request_id: cmd.request_id, response: cmd.response },
    })
  );
  assert.equal(pane.far.sent().length, 1);
  assert.equal(pane.open(), false);
  assert.equal(pane.v.error, null);
  assert.deepEqual(pane.v.session.state.asks, []);
});

test('nor when Claude Code took the question back, or ended, meanwhile', async () => {
  const withdrawn = await answered((v, cmd) =>
    logged(v, 'c', { type: 'control_cancel_request', request_id: cmd.request_id })
  );
  assert.equal(withdrawn.open(), false);
  const ended = await answered(v => logged(v, 'b', { type: 'exit', code: 0 }));
  assert.equal(ended.open(), false);
  const again = await answered(v => logged(v, 'b', { type: 'spawn', cwd: '/w' }));
  assert.equal(again.open(), false);
});
