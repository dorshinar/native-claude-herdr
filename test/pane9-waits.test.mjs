// tools/test.sh node test/pane9-waits.test.mjs
// A waiting message that begins with a path ("/tmp/x is the file"). Claude Code itself
// counts it as a command where it decides how a turn makes way for Send now: any waiting
// text that begins with "/" (2.1.328: its own check is the trimmed text's first
// character; asked live with such a message waiting, it answered `stopped` and ended the
// turn and the call it was waiting for). So Send now stays off the rows, as for /rename.
// What was wrong is what the pane said: "a command waits (/tmp/x)".
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { ids, theme } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { keysOn } = await import('../mod/commands.js');

const KNOWS = [
  'interrupt_receipt_v1',
  'interrupt_cancel_queued_v1',
  'interrupt_send_now_v1',
];
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});

// A pane whose Claude works on "t1", with these texts waiting behind it.
async function working(waiting) {
  const far = farSide({
    control: { interrupt: { still_queued: [], send_now: 'delivering' } },
  });
  const { v, cx } = await realPane();
  const logged = (k, d) => {
    const s = v.session.state;
    apply(s, { s: s.seq + 1, t: Date.now(), k, d });
    v.changed(cx);
  };
  logged('u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged('c', lifecycle('t1', 'started'));
  logged('c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities: KNOWS,
  });
  waiting.forEach((text, n) => {
    logged('u', { type: 'user', uuid: `w${n}`, text });
    logged('c', lifecycle(`w${n}`, 'queued'));
  });
  return {
    v,
    far,
    buttons: () =>
      ids(v.queue(theme)).filter(id => id.includes('-queued-now-')).length,
    interrupts: () => far.asked.filter(a => a.op === 'interrupt'),
    key: async () => {
      await keysOn('box', 'linux')
        .find(k => k.keystroke === 'ctrl-enter')
        .run(v, cx);
      await cx.settle();
    },
  };
}

test('a waiting message that begins with a path takes Send now off the rows, as Claude Code would stop the turn for it; the line does not call it a command', async () => {
  for (const text of [
    '/tmp/x is the file',
    '  /home/me/notes.md has it',
    '/ and then a blank',
  ]) {
    const pane = await working(['say one', text]);
    assert.equal(pane.buttons(), 0, text);
    await pane.key();
    assert.deepEqual(
      pane.interrupts(),
      [],
      `${text}: nothing is asked that would stop the turn`
    );
    assert.equal(
      pane.v.error,
      'No Send now while a message that begins with "/" waits: Claude Code reads it as a command and would stop the turn. What waits goes when the turn ends.',
      text
    );
    assert.ok(
      !/command waits \(/.test(pane.v.error),
      'no path named as a command'
    );
  }
});

test('a command that waits is still named as one', async () => {
  for (const [text, name] of [
    ['/rename tidy', '/rename'],
    ['/effort high', '/effort'],
    ['/my-plugin:do_it now', '/my-plugin:do_it'],
    ['  /compact', '/compact'],
  ]) {
    const pane = await working([text, 'say one']);
    assert.equal(pane.buttons(), 0);
    await pane.key();
    assert.equal(
      pane.v.error,
      `No Send now while a command waits (${name}): Claude Code would stop the turn for it. What waits goes when the turn ends.`
    );
  }
});

test('a path further into a message is neither: Send now is offered', async () => {
  const pane = await working(['look at /tmp/x.log', 'a/b is a path']);
  assert.equal(pane.buttons(), 2);
  await pane.key();
  assert.equal(pane.interrupts().length, 1);
  assert.equal(pane.v.error, null);
});
