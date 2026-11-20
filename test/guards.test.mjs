// What a pane must not do by itself, on a real pane over a scripted far side: start a
// process to end it, hand the keyboard to a card over the person's words, carry out a
// scripted command in every pane of a tab, move a conversation while Claude works.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, holdClock, realPane, settled } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');
const { runScripted } = await import('../mod/commands.js');

holdClock();

const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const CARD = {
  type: 'control_request',
  request_id: 'q1',
  request: {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'make clean' },
  },
};
const WORKING = {
  type: 'stream_event',
  event: { type: 'message_start', message: { id: 'm' } },
};

test('/exit on a conversation that sleeps already starts nothing to stop it', async () => {
  const far = farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  await v.runLocal('exit', '', cx);
  await cx.settle();
  assert.deepEqual(far.sent(), ['stop']);
  assert.equal(far.started(), false);
  assert.equal(v.error, null);
});

test('/terminal opens the terminal beside the pane, on the conversation it stopped here', async () => {
  globalThis.__ran = [];
  const far = farSide({
    ops: {
      stop: { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' },
    },
  });
  const { v, cx } = await realPane();
  v.session.state.session.id = 'S';
  await v.runLocal('terminal', '', cx);
  await cx.settle();
  assert.equal(v.error, null);
  assert.deepEqual(
    far.asked
      .filter(a => a.op === 'stop')
      .map(({ wait, handoff }) => ({ wait, handoff })),
    [{ wait: true, handoff: 'terminal' }]
  );
  assert.deepEqual(globalThis.__ran, [
    [
      'terminal.open',
      { argv: ['claude', '--resume', 'S'], folder: '/w', place: 'right' },
    ],
  ]);
  assert.equal(v.session.handedOff, true);
  globalThis.__ran = undefined;
});

test('a scripted command is one of the table: no word every object knows runs anything', async () => {
  farSide();
  const { v, cx } = await realPane();
  for (const name of [
    'constructor',
    'toString',
    'hasOwnProperty:send',
    '__proto__',
    'valueOf',
  ])
    assert.equal(runScripted(v, name, cx), undefined, name);
  assert.equal(await v.command('__proto__', cx), undefined);
  assert.equal(v.error, null);
});

test('the keyboard, come from outside, goes to a card only over an empty box', async () => {
  farSide();
  const { v, cx } = await realPane();
  const focused = [];
  v.asks.focus = ask => void focused.push(ask.id);
  logged(v, cx, 'c', CARD);
  v.composer.input.focused = false;
  // Words are in the box: Enter must stay theirs, not become the card's "yes".
  v.composer.input.text = 'wait, not that one';
  v.takeKeyboard();
  assert.deepEqual([focused, v.composer.input.focused], [[], true]);
  // An empty box: the card takes it, as when it arrived.
  v.composer.input.text = '';
  v.composer.input.focused = false;
  v.takeKeyboard();
  assert.deepEqual([focused, v.composer.input.focused], [['q1'], false]);
});

test("a pane that does not know its tab counts every pane of the mod: a command is not every pane's", async () => {
  farSide();
  const { v } = await realPane();
  assert.equal(v.p.tab ?? null, null);
  globalThis.__panes = [
    { pane: 'p1', mod: 'my-claude', tab: 'tb1' },
    { pane: 'p2', mod: 'my-claude', tab: 'tb1' },
    { pane: 'p3', terminal: 't1', tab: 'tb1' },
  ];
  assert.equal(v.hasKeyboard(), false);
  assert.equal(v.aloneOrFocused(), false);
  // The one with the keyboard carries it out.
  v.composer.input.focus();
  assert.equal(v.aloneOrFocused(), true);
  elsewhere();
  // Alone among the mod's panes: its own to carry out, wherever the keyboard is.
  globalThis.__panes = [globalThis.__panes[0], globalThis.__panes[2]];
  assert.equal(v.aloneOrFocused(), true);
  // In a tab it knows, only that tab's panes count.
  v.p.tab = 'tb2';
  globalThis.__panes = [
    { pane: 'p1', mod: 'my-claude', tab: 'tb1' },
    { pane: 'p2', mod: 'my-claude', tab: 'tb1' },
    { pane: 'p4', mod: 'my-claude', tab: 'tb2' },
  ];
  assert.equal(v.aloneOrFocused(), true);
  globalThis.__panes = undefined;
});

test('/cd while Claude works is refused here, and nothing is asked of Claude Code', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  logged(v, cx, 'c', WORKING);
  await v.changeFolder('/elsewhere', cx);
  await cx.settle();
  assert.equal(v.error, 'Claude is working: /cd when the turn has ended');
  assert.deepEqual(far.sent(), []);
  // At rest it is asked.
  logged(v, cx, 'c', { type: 'result', subtype: 'success', num_turns: 1 });
  v.error = null;
  await v.changeFolder('/elsewhere', cx);
  assert.deepEqual(far.sent(), ['cd']);
});

test('Esc twice goes back in time only from an empty box', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.composer.input.text = 'half a thought';
  v.escape(cx);
  cx.elapse(200);
  v.escape(cx);
  assert.equal(v.sheet, null);
  assert.equal(v.composer.text(), 'half a thought');
  // Empty, and twice within the moment: the rewind list.
  cx.elapse(1000);
  v.composer.input.text = '';
  v.escape(cx);
  assert.equal(v.sheet, null, 'once is not twice');
  cx.elapse(200);
  v.escape(cx);
  assert.equal(v.sheet?.what, 'rewind');
});

// -- the pane's word under the shared key ---------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const kept = () => globalThis.__shared['my-claude.status'];

test('the shared word is written when it changes, loses entries a day old, and goes with the pane', async () => {
  globalThis.__shared = {
    'my-claude.status': {
      old: { status: 'working', at: Date.now() - DAY - 1000 },
      recent: { status: 'idle', at: Date.now() - DAY + 60000 },
      broken: null,
    },
  };
  farSide();
  const { v, cx } = await realPane();
  // (Its log was read to its end: of a conversation still being read nothing is said.)
  v.session.snapshotAt = 1;
  v.changed(cx);
  // Another pane's word from the last day stays; one older, or none at all, goes.
  assert.deepEqual(Object.keys(kept()).sort(), ['recent', 't']);
  assert.equal(kept().t.status, 'idle');
  // Said again with nothing changed: nothing is written (every pane hears each write).
  const before = kept();
  v.publish(v.standing());
  cx.elapse(3000);
  assert.equal(kept(), before);
  // Closed: its entry is gone, not left behind as nothing.
  // (Its Agent's first look for its pane has come back: a close waits for one that is out.)
  await settled();
  await v.close(cx);
  assert.deepEqual(Object.keys(kept()), ['recent']);
});
