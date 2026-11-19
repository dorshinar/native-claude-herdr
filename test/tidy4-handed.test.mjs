// tools/test.sh node
// A conversation that went to a terminal, in the pane: what the note under a conversation
// that is not running says, what its button does, and what a sheet says when it cannot
// ask. "Went to a terminal" is one thing in one place (the store, from the log's line);
// these read the pane as a person does.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, ids, texts } from './stubs/tree.mjs';

const store = await import('../mod/store.js');
const { apply } = store;
const { openSheet } = await import('../mod/sheet.js');

holdClock();

// The log's own line for a conversation that went on in a terminal.
const HANDED = {
  k: 'b',
  t: 1,
  d: { type: 'handed_off', to: 'terminal', session_id: 'S' },
};

// A pane whose conversation has no process: its daemon ended. `handed`: for a terminal.
async function stopped({ handed = false } = {}) {
  const far = farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  const state = v.session.state;
  state.items.push({ id: 'a1', kind: 'text', rev: 1, text: 'before' });
  apply(state, { k: 'b', t: 1, d: { type: 'bridge_exit' } });
  if (handed) apply(state, HANDED);
  v.session.link = 'stopped';
  const pane = {
    far,
    v,
    cx,
    woken: 0,
    said: () => texts(v.render(cx)),
    // The button under the note: what it says, and a click on it.
    button: () =>
      texts(v.render(cx)).filter(t =>
        ['Wake', 'Continue here', 'Restart'].includes(t)
      ),
    async press() {
      await click(v.render(cx), `${v.key}-wake`, cx);
      await cx.settle();
    },
  };
  // What the reading waits on while it sleeps (transport.js `untilWoken`).
  v.session.wake = () => {
    pane.woken += 1;
  };
  return pane;
}

test('handed: a conversation that sleeps says so, and its button wakes it: the daemon is started and the reading goes on', async () => {
  const pane = await stopped();
  assert.ok(
    pane
      .said()
      .includes('This conversation is asleep. Send a message to wake it.')
  );
  assert.deepEqual(pane.button(), ['Wake']);
  await pane.press();
  assert.equal(pane.far.started(), true);
  assert.equal(pane.woken, 1);
  assert.equal(pane.v.error, null);
});

test('handed: one that went to a terminal says where it is and how it comes back; "Continue here" brings it back', async () => {
  const pane = await stopped({ handed: true });
  assert.equal(pane.v.session.handedOff, true);
  assert.ok(
    pane
      .said()
      .includes(
        'This conversation went to a terminal. A message here brings it back: quit Claude Code there first.'
      )
  );
  assert.deepEqual(pane.button(), ['Continue here']);
  await pane.press();
  assert.equal(pane.far.started(), true, 'the daemon is started here');
  assert.equal(pane.woken, 1, 'and its log is read again');
  assert.equal(
    pane.v.session.handedOff,
    false,
    'it is not in a terminal any more'
  );
  // The note is the sleeping one's until the daemon's own lines arrive.
  assert.deepEqual(pane.button(), ['Wake']);
  assert.equal(
    pane.said().some(t => t.includes('went to a terminal')),
    false
  );
});

test('handed: a start that fails leaves the note, with why above the box', async () => {
  const pane = await stopped({ handed: true });
  pane.far.daemon = 'dead';
  globalThis.__exec = (
    inner => async (cmd, args, options) =>
      args[4] === 'ensure'
        ? {
            code: 0,
            stdout: JSON.stringify({ error: 'no room on the disk' }),
            stderr: '',
          }
        : inner(cmd, args, options)
  )(globalThis.__exec);
  await pane.press();
  assert.equal(pane.v.error, 'Could not start: no room on the disk');
  assert.equal(pane.woken, 0, 'nothing is read on: no daemon is there');
  assert.ok(ids(pane.v.render(pane.cx)).includes(`${pane.v.key}-stopped`));
});

test('handed: the rewind list of a conversation with no process says why it cannot tell the files, by where the conversation is', async () => {
  for (const [handed, words] of [
    [false, 'the conversation is asleep'],
    [
      true,
      /^this conversation is in a terminal: a message here brings it back/,
    ],
  ]) {
    const pane = await stopped({ handed });
    const sheet = openSheet(
      pane.v,
      'rewind',
      { uuid: 'u1', text: 'go' },
      pane.cx
    );
    await pane.cx.settle();
    if (typeof words === 'string') assert.equal(sheet.filesError, words);
    else assert.match(sheet.filesError, words);
    assert.equal(pane.far.started(), false, 'looking starts nothing');
  }
});

test('handed: the store holds it from the log\'s line until Claude Code is started here again, by the pane\'s word or the daemon\'s', () => {
  const { createState } = store;
  const line = d => ({ k: 'b', t: 1, d });
  for (const back of [{ type: 'taken_back' }, { type: 'spawn', cwd: '/w' }, { type: 'bridge' }]) {
    const state = createState();
    apply(state, HANDED);
    assert.equal(state.run.handedOff, 'terminal');
    // What the dying turn still wrote changes nothing.
    apply(state, line({ type: 'bridge_exit' }));
    assert.equal(state.run.handedOff, 'terminal');
    apply(state, line(back));
    assert.equal(state.run.handedOff, null, back.type);
  }
});
