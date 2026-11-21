// Send now's key and its scripted command: both are rows of the tables in commands.js,
// and both do what a click on a waiting message does.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { KEYS, SCRIPTED, keyRows, keysOn } = await import('../mod/commands.js');
const { boxBindings } = await import('../mod/composer.js');

const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
// A pane whose Claude works on "t1" and knows Send now, with "t2" typed behind it.
async function working(waiting = ['t2']) {
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', {
    type: 'command_lifecycle',
    command_uuid: 't1',
    state: 'started',
  });
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    capabilities: ['interrupt_send_now_v1'],
  });
  for (const uuid of waiting)
    logged(v, cx, 'u', { type: 'user', uuid, text: `say ${uuid}` });
  return { v, cx };
}
const NOW = {
  control: { interrupt: { still_queued: ['t2'], send_now: 'delivering' } },
};
const ops = far => far.asked.filter(a => a.to === 'daemon').map(a => a.op);

test('Ctrl+Enter is the key on every platform: Ctrl on a Mac too, as in Claude Code', () => {
  for (const platform of ['macos', 'linux']) {
    const bound = boxBindings(platform).filter(
      k => k.action === 'my_claude_send_now'
    );
    assert.deepEqual(
      bound.map(k => `${k.keystroke} ${k.context}`),
      ['ctrl-enter MyClaudeBox > Input'],
      platform
    );
    // (Cmd+Enter stays the text field's own: a plain send.)
    assert.ok(
      !boxBindings(platform).some(k => k.keystroke === 'cmd-enter'),
      platform
    );
  }
  const rowOf = KEYS.find(r => r.keys.some(k => k.name === 'send_now'));
  assert.deepEqual(
    keyRows().find(([, does]) => does === rowOf.help),
    ['Ctrl+Enter', rowOf.help]
  );
  assert.match(rowOf.help, /^send now\b/);
});

test("the key's action is on the box, and it sends what waits", async () => {
  const far = farSide(NOW);
  const { v, cx } = await working();
  const field = elements(v.composer.render(v.t)).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-field`)
  );
  const action = field.calls.find(
    ([n, a]) => n === 'on_action' && a[0] === 'my_claude_send_now'
  );
  assert.ok(action, 'the box takes the action');
  action[1][1]({}, cx);
  await cx.settle();
  assert.deepEqual(
    far.asked.filter(a => a.to === 'daemon').map(({ to: _to, ...cmd }) => cmd),
    [{ op: 'interrupt', send_now: true, wait: 10 }]
  );
  // (The table's own run does the same: what a key event would reach.)
  const again = farSide(NOW);
  const pane = await working();
  keysOn('box', 'macos')
    .find(k => k.keystroke === 'ctrl-enter')
    .run(pane.v, pane.cx);
  await pane.cx.settle();
  assert.deepEqual(ops(again), ['interrupt']);
});

test('scripted: sendnow does what the key does, with the guards of send', async () => {
  assert.ok(Object.hasOwn(SCRIPTED, 'sendnow'));
  // An empty box: what waits is sent now.
  const far = farSide(NOW);
  const { v, cx } = await working();
  await v.command('sendnow', cx);
  await cx.settle();
  assert.deepEqual(ops(far), ['interrupt']);
  // Words in the box: sent, then asked for.
  const words = farSide(NOW);
  const typed = await working([]);
  typed.v.composer.input.text = 'say hi';
  await typed.v.command('sendnow', typed.cx);
  await typed.cx.settle();
  assert.deepEqual(ops(words), ['user', 'interrupt']);
  // What the pane would carry out itself goes by Enter in the pane only, as for `send`.
  // (Not " /clear": with a blank first it is words, as Enter has it.)
  for (const text of ['/mode bypass', '!touch /tmp/x', '/compact']) {
    const none = farSide(NOW);
    const pane = await working();
    pane.v.composer.input.text = text;
    await pane.v.command('sendnow', pane.cx);
    await pane.cx.settle();
    assert.deepEqual(ops(none), [], text);
    assert.match(pane.v.error, /press Enter in the pane/, text);
    assert.equal(pane.v.composer.text(), text);
  }
});

test("scripted: sendnow is one pane's to carry out, the one with the keyboard", async () => {
  globalThis.__panes = [
    { mod: 'my-claude', tab: 'T' },
    { mod: 'my-claude', tab: 'T' },
  ];
  try {
    const other = farSide(NOW);
    const without = await working();
    without.v.p.tab = 'T';
    await without.v.command('sendnow', without.cx);
    await without.cx.settle();
    assert.deepEqual(ops(other), []);
    const mine = farSide(NOW);
    const withKeys = await working();
    withKeys.v.p.tab = 'T';
    withKeys.v.composer.input.focus();
    await withKeys.v.command('sendnow', withKeys.cx);
    await withKeys.cx.settle();
    assert.deepEqual(ops(mine), ['interrupt']);
  } finally {
    globalThis.__panes = [];
  }
});
