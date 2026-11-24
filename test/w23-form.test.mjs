// tools/test.sh node test/w23-form.test.mjs
// 23W3: the card of a form that can only be declined ended "Decline it, or answer it
// in a terminal.": that named no way there, and a pending form does not move to a
// terminal. What /terminal does under such a card (run here): it is not refused, Claude
// Code ends here (the daemon's stop, handed to a terminal) and nothing answers the
// form: the request is gone with the Claude Code that asked. So the sentence says what
// he can do: decline it; to fill it in, go on in a terminal with /terminal and have
// Claude ask again.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, settled } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply } = await import('../mod/store.js');
const { UNSHOWN_SAYS, elicitUnshown } = await import('../mod/askwords.js');

const RECORDED = fs
  .readFileSync(new URL('../fixtures/elicitation.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));

// A real pane at the recorded form, its one field a list of 300 choices.
async function formPane(t, stop) {
  const side = farSide({ ops: { stop } });
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  for (const line of RECORDED) {
    if (line.s > 6) break;
    const env = structuredClone(line);
    if (env.s === 6) {
      env.d.request.requested_schema.properties = {
        zone: { type: 'string', title: 'Zone', enum: Array.from({ length: 300 }, (_, i) => `z${i}`) },
      };
      delete env.d.request.property_order;
    }
    apply(v.session.state, env);
  }
  v.changed(cx);
  cx.frame(v);
  cx.elapse(1000);
  return { v, cx, side, ask: v.session.state.asks[0] };
}

test('23W3: the sentence of a form that can only be declined names what he can do, and the way', async t => {
  assert.equal(
    UNSHOWN_SAYS,
    'This form has more fields or choices than are shown: it can only be declined here. Decline it; to fill it in, go on in a terminal with /terminal and have Claude ask again.'
  );
  const { v, cx, ask } = await formPane(t, { ok: true, gone: true });
  assert.ok(elicitUnshown(ask.request) > 0);
  const said = texts(cx.frame(v));
  assert.ok(said.includes(UNSHOWN_SAYS), JSON.stringify(said.slice(-8)));
  assert.ok(!said.some(text => /answer it in a terminal/.test(text)));
});

test('23W3: what the sentence rests on: /terminal typed under such a form is not refused, ends Claude Code here for a terminal, and answers nothing of the form', async t => {
  globalThis.__ran = [];
  t.after(() => (globalThis.__ran = undefined));
  const { v, cx, side } = await formPane(t, { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' });
  v.composer.setText('/terminal', cx);
  await v.composer.submit(cx, { person: true, enter: true });
  await cx.settle();
  await settled();
  assert.equal(v.error, null, 'not refused');
  const stop = side.asked.find(a => a.op === 'stop');
  assert.equal(stop?.handoff, 'terminal');
  assert.deepEqual(
    side.asked.filter(a => a.op === 'respond'),
    [],
    'the form is not answered: it does not go along'
  );
  assert.equal(v.session.state.run.handedOff, 'terminal');
  assert.equal(globalThis.__ran.filter(call => call[0] === 'terminal.open').length, 1);
  assert.equal(v.composer.text(), '');
});
