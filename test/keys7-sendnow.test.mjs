// tools/test.sh node test/keys7-sendnow.test.mjs
// No Send now while a command waits behind the turn. Claude Code takes only the person's
// plain messages into a running turn: with a command among those that wait (/rename and
// /effort from the pane's own controls, one typed in the box) it answers Send now by
// stopping the turn, and the call it was waiting for with it (seen live). So the waiting
// rows do not offer it then, and its key says why instead of asking.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane, released } from './stubs/pane.mjs';
import { ids, texts, theme } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { keysOn } = await import('../mod/commands.js');

const KNOWS = ['interrupt_receipt_v1', 'interrupt_cancel_queued_v1', 'interrupt_send_now_v1'];
const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const lifecycle = (uuid, state) => ({ type: 'command_lifecycle', command_uuid: uuid, state });

// A pane whose Claude works on "t1", with these texts waiting behind it ("w0", "w1", …).
async function working(waiting) {
  const far = farSide({ control: { interrupt: { still_queued: [], send_now: 'delivering' } } });
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities: KNOWS,
  });
  const pane = { v, cx, far };
  pane.waits = text => {
    const uuid = `w${v.session.state.queue.length}`;
    logged(v, cx, 'u', { type: 'user', uuid, text });
    logged(v, cx, 'c', lifecycle(uuid, 'queued'));
    return uuid;
  };
  pane.started = uuid => logged(v, cx, 'c', lifecycle(uuid, 'started'));
  for (const text of waiting) pane.waits(text);
  // What the waiting rows offer: the words of the button and of its key, and the buttons.
  pane.offers = () => {
    const drawn = v.queue(theme);
    return {
      words: texts(drawn).filter(w => w === 'Send now' || w === 'Ctrl+Enter'),
      buttons: ids(drawn).filter(id => id.includes('-queued-now-')).length,
    };
  };
  pane.interrupts = () => far.asked.filter(a => a.op === 'interrupt');
  // Ctrl+Enter, wherever the pane takes it.
  pane.key = async (place = 'box') => {
    await keysOn(place, 'linux')
      .find(k => k.keystroke === 'ctrl-enter')
      .run(v, cx);
    await cx.settle();
  };
  return pane;
}

test('with plain messages waiting each row offers Send now (what must stay)', async () => {
  const pane = await working(['say one', 'say two']);
  assert.deepEqual(pane.offers(), { words: ['Send now', 'Send now', 'Ctrl+Enter'], buttons: 2 });
  await pane.key();
  assert.equal(pane.interrupts().length, 1, 'the key asks');
  assert.equal(pane.v.error, null);
});

test('a command that waits takes Send now off every row: neither the button nor the words of its key', async () => {
  for (const waiting of [
    ['say one', '/rename tidy'],
    ['/effort high', 'say one'],
    ['say one', '  /compact', 'say two'],
  ]) {
    const pane = await working(waiting);
    assert.deepEqual(pane.offers(), { words: [], buttons: 0 }, waiting.join(' | '));
    // (The rows themselves, and the × of each, are there.)
    assert.equal(
      ids(pane.v.queue(theme)).filter(id => id.includes('-queued-x-')).length,
      waiting.length
    );
  }
});

test('its key says why in the line over the box, and asks nothing of Claude Code', async () => {
  for (const place of ['box', 'pane', 'card']) {
    const pane = await working(['say one', '/rename tidy']);
    await pane.key(place);
    assert.deepEqual(pane.interrupts(), [], `${place}: no request that would stop the turn`);
    assert.match(pane.v.error, /^No Send now while a command waits \(\/rename\): /, place);
    assert.match(pane.v.error, /stop the turn/);
    assert.deepEqual([...pane.v.nowAsked], [], 'no row says "Sending now…"');
  }
});

test('Ctrl+Enter with words in the box sends them to wait with the rest, and says why they do not go now', async () => {
  const pane = await working(['/rename tidy']);
  const { v, cx } = pane;
  v.composer.input.focus();
  v.composer.setText('and one more thing', cx);
  await pane.key();
  assert.deepEqual(
    pane.far.asked.filter(a => a.op === 'user').map(a => a.text),
    ['and one more thing'],
    'the words went'
  );
  assert.deepEqual(pane.interrupts(), []);
  assert.match(v.error, /^No Send now while a command waits \(\/rename\)/);
});

test('once the command ran, Send now is offered again and the line is gone', async () => {
  const pane = await working(['say one']);
  const command = pane.waits('/rename tidy');
  await pane.key();
  assert.match(pane.v.error, /^No Send now/);
  pane.started(command);
  assert.equal(pane.v.error, null, 'what the line spoke of is over');
  assert.deepEqual(pane.offers(), { words: ['Send now', 'Ctrl+Enter'], buttons: 1 });
  // (Let go since, and pressed anew: Ctrl+Enter held is one Enter, asks.js `goesDown`.)
  released(pane.v, 'enter');
  await pane.key();
  assert.equal(pane.interrupts().length, 1);
});

test('a message that only names a path is no command', async () => {
  const pane = await working(['look at /tmp/x.log', 'a/b is a path']);
  assert.equal(pane.offers().buttons, 2);
});
