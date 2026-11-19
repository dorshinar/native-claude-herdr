// tools/test.sh node
// A daemon ended from outside in the middle of a turn (the machine's memory guard took its
// terminal, the machine restarted): it wrote nothing of its end. The pane must not call
// that "asleep" as if nothing had happened: Claude Code was cut off at its work.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { apply, createState } = await import('../mod/store.js');

holdClock();

const CUT = /cut off in the middle of its work/;
const ASLEEP = 'This conversation is asleep. Send a message to wake it.';

const line = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const said = word => ({
  type: 'system',
  subtype: 'session_state_changed',
  state: word,
});
// A conversation whose Claude Code runs a command for the message "go".
function atWork(s) {
  line(s, 'b', { type: 'spawn', argv: ['-p'] });
  line(s, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
  });
  line(s, 'u', { type: 'user', uuid: 'u1', text: 'go' });
  line(s, 'c', said('running'));
  return s;
}
const ended = s => line(s, 'b', { type: 'bridge_exit' });

test('a daemon that ends without a word under a turn: the turn was cut', () => {
  const s = atWork(createState());
  assert.equal(s.run.state, 'running');
  ended(s);
  assert.deepEqual([s.run.state, s.run.cut], ['stopped', true]);
});

test('with a question waiting it was cut as well', () => {
  const s = atWork(createState());
  line(s, 'c', said('requires_action'));
  ended(s);
  assert.equal(s.run.cut, true);
});

test('one that ends while Claude Code rests cut nothing', () => {
  const s = atWork(createState());
  line(s, 'c', { type: 'result', subtype: 'success', session_id: 'S' });
  line(s, 'c', said('idle'));
  ended(s);
  assert.deepEqual([s.run.state, s.run.cut], ['stopped', false]);
});

test('one that said how Claude Code ended cut nothing: the exit says it', () => {
  const s = atWork(createState());
  line(s, 'b', { type: 'exit', code: 0 });
  ended(s);
  assert.equal(s.run.cut, false);
});

test('the next daemon starts with nothing cut', () => {
  const s = atWork(createState());
  ended(s);
  line(s, 'b', { type: 'bridge' });
  assert.equal(Boolean(s.run.cut), false);
});

// The pane over such a conversation: what the note under it says.
async function pane(work) {
  farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  work(v.session.state);
  v.session.link = 'stopped';
  return texts(v.render(cx));
}

test('the pane says that the work was cut off, and still offers to go on', async () => {
  const shown = await pane(s => ended(atWork(s)));
  assert.ok(
    shown.some(t => CUT.test(t)),
    shown.join(' | ')
  );
  assert.ok(!shown.includes(ASLEEP));
  assert.ok(shown.includes('Wake'));
});

test('a conversation that fell asleep at rest still says asleep', async () => {
  const shown = await pane(s => {
    atWork(s);
    line(s, 'c', said('idle'));
    ended(s);
  });
  assert.ok(shown.includes(ASLEEP));
  assert.ok(!shown.some(t => CUT.test(t)));
});
