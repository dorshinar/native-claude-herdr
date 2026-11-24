// node --test test/
// Who a message belongs to, by the session that sent it (mod/transport.js `senders`):
// what that list keeps alive, and who takes a message the log gives back when nobody
// here is known to have sent it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';
import v8 from 'node:v8';
import vm from 'node:vm';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');
const { Session } = await import('../mod/transport.js');

holdClock();
// (The collector, to ask it: the suite runs without --expose-gc.)
v8.setFlagsFromString('--expose-gc');
const collect = vm.runInNewContext('gc');

const logged = (v, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed();
};
const frame = (v, cx) => {
  v.render(cx);
  cx.elapse(0);
};

test('a closed pane is not kept by the messages it sent: its session, and every row with it, can go', async () => {
  farSide();
  const closed = [];
  const open = [];
  // Each sends one message; half of them close.
  for (let i = 0; i < 6; i += 1) {
    const s = new Session({ slot: `gone-${i}`, machine: null, cwd: '/w' });
    s.state.items.push({
      id: `row-${i}`,
      kind: 'text',
      rev: 1,
      text: 'x'.repeat(1000),
    });
    await s.user({ text: `hello ${i}` });
    if (i % 2) open.push(s);
    else {
      s.close();
      closed.push(new WeakRef(s));
    }
  }
  await new Promise(resolve => setImmediate(resolve));
  collect();
  collect();
  assert.equal(
    closed.filter(ref => ref.deref()).length,
    0,
    'closed sessions still reachable'
  );
  assert.equal(open.length, 3);
});

// Two panes of one conversation: each reads the same log.
async function twoPanes() {
  farSide();
  const a = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  const b = await realPane({ fixture: 'interrupt.jsonl', until: 174, slot: 't' });
  const both = (k, d) => {
    logged(a.v, k, d);
    logged(b.v, k, d);
  };
  both('c', {
    type: 'command_lifecycle',
    command_uuid: a.v.session.state.queue[0].uuid,
    state: 'completed',
  });
  for (const p of [a, b]) p.v.session.state.queue = [];
  return { a, b, both };
}

test('a message nobody here is known to have sent comes back to one pane of the conversation, the first that is drawn: never to two boxes, never to none', async () => {
  const { a, b, both } = await twoPanes();
  const back = (uuid, text) => {
    both('u', { type: 'user', uuid, text, images: [], files: [] });
    both('c', {
      type: 'command_lifecycle',
      command_uuid: uuid,
      state: 'discarded',
    });
  };
  back('sent-before-a-reload', 'whose is this');
  // The second pane is the one on screen: it is drawn first, and takes it.
  frame(b.v, b.cx);
  frame(a.v, a.cx);
  assert.deepEqual(
    [a, b].map(p => p.v.composer.text()),
    ['', 'whose is this']
  );
  // The other one does not keep it for a later frame either.
  assert.deepEqual(a.v.session.state.returned, []);
  frame(a.v, a.cx);
  assert.equal(a.v.composer.text(), '');

  // The next one comes back while only the first pane is drawn: that one has it.
  b.v.composer.setValue('');
  back('from-another-computer', 'and this');
  frame(a.v, a.cx);
  assert.equal(a.v.composer.text(), 'and this');
  frame(b.v, b.cx);
  assert.equal(b.v.composer.text(), '');

  // A pane that took one and closed before the other was drawn: the words are in no box
  // that is left, so the pane that is left takes them.
  a.v.composer.setValue('');
  back('taken-then-closed', 'a third');
  frame(a.v, a.cx);
  assert.equal(a.v.composer.text(), 'a third');
  a.v.session.close();
  frame(b.v, b.cx);
  assert.equal(b.v.composer.text(), 'a third');
  b.v.session.close();
});
