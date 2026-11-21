// tools/test.sh node test/box14-blank.test.mjs
// 8C5: what Enter carries out here is told by the box's first character, and the box
// shows it ("!" a shell line, "/" a command: input.js `modeOf`). With a blank before a
// "!" the text went to Claude as words, and so did one with a blank before a command of
// Claude Code's; a blank before one of the pane's own commands was read past, and the
// command ran, from a box that showed no sign of one. The pane itself writes that blank
// before words that begin as a command ("the words keep the blank wherever they go"):
// such words, back in the box from Claude Code's history, ran the command. One rule now.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { runsHere, runsTyped } = await import('../mod/commands.js');
const { modeOf } = await import('../mod/input.js');

holdClock();

const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.changed(cx);
};
const enter = async (v, cx) => {
  await v.composer.submit(cx, { person: true });
  await cx.settle();
};
const users = far => far.asked.filter(a => a.op === 'user').map(a => a.text);

async function pane(t, more) {
  const far = farSide();
  const { v, cx } = await realPane(more);
  t.after(() => v.session.close());
  const ran = [];
  v.runLocal = async (name, args) => void ran.push([name, args]);
  return { far, v, cx, c: v.composer, ran };
}

test('with a blank before it, a command of the pane goes to Claude as words, as a "!" line and a command of Claude Code do', async t => {
  for (const text of [' /rename x', '  /clear', '\n/mode plan', ' /bug', ' !ls -la', ' /compact now']) {
    const { far, v, cx, c, ran } = await pane(t);
    v.session.state.commands = [{ name: 'compact' }];
    types(v, cx, text);
    assert.equal(modeOf(c.text()), null, 'the box shows words');
    await enter(v, cx);
    assert.deepEqual(ran, [], text);
    assert.deepEqual(users(far), [text], text);
    assert.equal(far.asked.filter(a => a.op === 'bash').length, 0);
    assert.equal(c.error, null, text);
    assert.equal(c.text(), '');
  }
});

test('typed as its first character it runs here, as before', async t => {
  const { far, v, cx, ran } = await pane(t);
  types(v, cx, '/rename x');
  await enter(v, cx);
  assert.deepEqual(ran, [['rename', 'x']]);
  assert.deepEqual(users(far), []);
});

test('what Enter would carry out here is told by the first character', () => {
  for (const text of ['!ls', '/rename x', '/clear']) assert.equal(runsTyped(text), true, text);
  for (const text of [' !ls', ' /rename x', '\n/clear', '\t/mode plan', '/compact', 'hello'])
    assert.equal(runsTyped(text), false, JSON.stringify(text));
  // (What the model suggests is still held to the stricter reading.)
  assert.equal(runsHere(' /rename x'), true);
});

test('such words come back into the box as they stand, with their blank, and Enter sends them as words again', async t => {
  const { far, v, cx, c, ran } = await pane(t, { fixture: 'interrupt.jsonl', until: 174 });
  v.session.state.queue = [];
  logged(v, cx, 'u', { type: 'user', uuid: 'elsewhere-1', text: ' /cd /tmp is where it broke', images: [], files: [] });
  logged(v, cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  assert.equal(c.text(), ' /cd /tmp is where it broke');
  assert.equal(c.pastes.size, 0, 'no need to fold them');
  await enter(v, cx);
  assert.deepEqual(ran, []);
  assert.deepEqual(users(far), [' /cd /tmp is where it broke']);
});

test("…and from the folder's history (Claude Code's terminal, where a blank made them words)", async t => {
  const { far, v, cx, c, ran } = await pane(t);
  c.prompts = [' /cd /tmp is where it broke'];
  c.walkHistory(1, cx);
  assert.equal(c.text(), ' /cd /tmp is where it broke');
  await enter(v, cx);
  assert.deepEqual(ran, [], 'the pane did not change its folder');
  assert.deepEqual(users(far), [' /cd /tmp is where it broke']);
});
