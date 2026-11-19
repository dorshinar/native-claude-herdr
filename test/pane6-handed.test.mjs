// tools/test.sh node
// A conversation taken back from a terminal while the terminal's Claude Code still runs:
// the daemon that was started for it starts no second Claude Code, writes where the
// conversation is, and stays. The pane reads that log like any other (its link is live,
// nothing "exited"), so the note under the conversation was not drawn: only the line over
// the box said, once, why a message did not go.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, ids, texts } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const WHERE =
  'this conversation is open in a terminal (claude, pid 4242): quit Claude Code there, then send that again';
const NOTE =
  'This conversation went to a terminal. A message here brings it back: quit Claude Code there first.';

// What the pane has read of the daemon that found the conversation open in a terminal:
// its first line, the conversation so far, where it is. `rows`: whether it has any.
async function refused({ rows = true, ...far } = {}) {
  const side = farSide(far);
  const { v, cx } = await realPane();
  const state = v.session.state;
  const line = d =>
    apply(state, { s: state.seq + 1, t: Date.now(), k: 'b', d });
  line({ type: 'bridge' });
  if (rows)
    state.items.push({ id: 'a1', kind: 'text', rev: 1, text: 'before' });
  line({ type: 'handed_off', to: 'terminal', session_id: 'S', pid: 4242 });
  v.session.link = 'live';
  v.changed(cx);
  const pane = {
    v,
    cx,
    far: side,
    said: () => texts(v.render(cx)),
    drawn: () => ids(v.render(cx)),
    restarts: () => side.asked.filter(a => a.op === 'restart'),
    async press() {
      await click(v.render(cx), `${v.key}-wake`, cx);
      await cx.settle();
    },
  };
  return pane;
}

test("a take-back refused beside the terminal's Claude Code: the note says where the conversation is, though its daemon lives", async () => {
  const pane = await refused();
  assert.equal(pane.v.session.handedOff, true);
  assert.ok(
    pane.drawn().includes(`${pane.v.key}-stopped`),
    'the note is drawn'
  );
  assert.ok(pane.said().includes(NOTE));
  assert.ok(pane.said().includes('Continue here'));
  // Nothing says "asleep" of it, nor that Claude Code is being started.
  assert.equal(
    pane.said().some(text => /asleep|Starting Claude Code/.test(text)),
    false
  );
});

test('…with nothing said yet in it, the greeting does not say "Starting Claude Code…"', async () => {
  const pane = await refused({ rows: false });
  assert.ok(pane.said().includes(NOTE));
  assert.equal(pane.said().includes('Starting Claude Code…'), false);
});

test('"Continue here" asks that daemon to start Claude Code: refused again, the line says why and the note stays', async () => {
  const pane = await refused({ ops: { restart: { ok: false, error: WHERE } } });
  await pane.press();
  assert.deepEqual(
    pane.restarts().map(a => [a.resume, a.reason]),
    [[true, 'wake']],
    'the daemon that reads on is asked: no other is started beside it'
  );
  assert.equal(pane.far.started(), false);
  assert.equal(pane.v.error, `Could not start: ${WHERE}`);
  assert.ok(pane.said().includes(NOTE), 'still in a terminal: still said');
  assert.equal(pane.v.session.handedOff, true);
});

test('…and once Claude Code was quit there, it starts here and the note goes', async () => {
  const pane = await refused();
  await pane.press();
  assert.equal(pane.restarts().length, 1);
  assert.equal(pane.v.error, null);
  // The daemon's word of the start.
  const state = pane.v.session.state;
  apply(state, {
    s: state.seq + 1,
    t: Date.now(),
    k: 'b',
    d: { type: 'spawn', cwd: '/w' },
  });
  pane.v.changed(pane.cx);
  assert.equal(pane.drawn().includes(`${pane.v.key}-stopped`), false);
});

test('a message that the daemon refuses for the terminal leaves the note under the conversation, with the line', async () => {
  const pane = await refused({ ops: { user: { ok: false, error: WHERE } } });
  pane.v.composer.input.text = 'go on';
  pane.v.composer.input.say('submit', {});
  await pane.cx.settle();
  assert.match(
    pane.v.composer.error ?? pane.v.error ?? '',
    /open in a terminal/
  );
  assert.ok(pane.said().includes(NOTE));
});
