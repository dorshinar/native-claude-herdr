// tools/test.sh node test/rewind11-mode.test.mjs
// 6D11: "bypass permissions" chosen in a pane lasts while its daemon does: the next
// daemon is started without it (bridge.py `start_opts`). The log of the daemon that is
// gone still names it as the mode, and the control under the box said "bypass" over a
// conversation that would start asking. While a conversation sleeps the control shows
// what its next start is given, by the slot's own word (`status`'s `start`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const { apply, createState, shownMode } = await import('../mod/store.js');

holdClock();

const line = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const BYPASS = {
  type: 'system',
  subtype: 'status',
  permissionMode: 'bypassPermissions',
};
// A log whose last word on the mode is the one chosen in the daemon that wrote it.
const LOG = [
  { s: 1, t: 1, k: 'b', d: { type: 'bridge' } },
  {
    s: 2,
    t: 1,
    k: 'c',
    d: { type: 'system', subtype: 'init', permissionMode: 'default' },
  },
  { s: 3, t: 1, k: 'c', d: BYPASS },
  { s: 4, t: 1, k: 'b', d: { type: 'bridge_exit' } },
];

test('the store shows what the next start is given once the pane says that the conversation sleeps', () => {
  const s = createState();
  line(s, 'b', { type: 'bridge' });
  line(s, 'c', BYPASS);
  assert.equal(shownMode(s), 'bypassPermissions');
  // No mode is given: Claude Code starts in its own.
  line(s, 'b', { type: 'asleep', mode: null });
  assert.equal(shownMode(s), 'default');
  // …which the settings name, where they do.
  line(s, 'c', BYPASS);
  line(s, 'b', { type: 'settings', defaultMode: 'plan' });
  line(s, 'b', { type: 'asleep', mode: null });
  assert.equal(shownMode(s), 'plan');
  // A mode that is kept for the next start is shown.
  line(s, 'b', { type: 'asleep', mode: 'acceptEdits' });
  assert.equal(shownMode(s), 'acceptEdits');
  // A pane whose props ask for bypass still gets it, and shows it.
  line(s, 'b', { type: 'asleep', mode: 'bypassPermissions' });
  assert.equal(shownMode(s), 'bypassPermissions');
  // Claude Code, started again, says its own.
  line(s, 'b', { type: 'asleep', mode: null });
  line(s, 'c', { type: 'system', subtype: 'status', permissionMode: 'auto' });
  assert.equal(shownMode(s), 'auto');
});

// A session over a slot whose daemon is gone; `start`: what the slot says a start is given
// (`said.start`: changed by a test for what the slot says later).
async function asleep(start, { opts = {} } = {}) {
  const open = [];
  const snapshots = [piece(0, LOG, { alive: false })];
  const said = { start };
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () => ({
        alive: false,
        log: true,
        meta: { state: 'stopped', session_id: 'S', opts: { mode: 'bypassPermissions' } },
        start: said.start,
      }),
    },
    tail: call => {
      if (call.offset === 0 && snapshots.length) return snapshots.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w', opts });
  const done = s.run(context());
  await until('it sleeps', () => s.link === 'stopped');
  const end = async () => {
    s.close();
    for (const read of open) read.answer(piece(read.offset));
    await done;
  };
  return { far, s, said, end };
}
const statuses = far =>
  far.asked.filter(a => a.to === 'bridge' && a.verb === 'status');

test('a pane that opens on a conversation that sleeps shows the mode it will start in', async () => {
  const { far, s, end } = await asleep(
    { model: 'haiku' },
    { opts: { model: 'haiku' } }
  );
  assert.equal(shownMode(s.state), 'default');
  // The slot was told what this pane was opened with, as `ensure` is: its props may ask for the mode.
  assert.deepEqual(
    statuses(far).map(a => a.args.includes('--opts')),
    [true]
  );
  await end();
});

test('…and bypass where the next start is given it', async () => {
  const { s, end } = await asleep({ mode: 'bypassPermissions' });
  assert.equal(shownMode(s.state), 'bypassPermissions');
  await end();
});

test('a conversation put to sleep under a pane that stayed open: said when the pane looks again', async () => {
  // (The slot's word from when the pane connected was of a daemon that lived: its own options.)
  const { s, said, end } = await asleep({ mode: 'bypassPermissions' });
  assert.equal(shownMode(s.state), 'bypassPermissions');
  said.start = {};
  assert.equal(await s.lookAgain(), true);
  assert.equal(shownMode(s.state), 'default');
  // Asked again with nothing new, it says so (the pane draws nothing for it).
  assert.equal(await s.lookAgain(), false);
  await end();
});

test('a daemon that lives says its own: the mode chosen in it holds while it does', () => {
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  line(s.state, 'c', BYPASS);
  assert.equal(s.asleepWith({ alive: true, start: {} }), false);
  assert.equal(s.asleepWith(null), false);
  assert.equal(s.asleepWith({ alive: false }), false);
  assert.equal(shownMode(s.state), 'bypassPermissions');
  assert.equal(s.asleepWith({ alive: false, start: {} }), true);
  assert.equal(shownMode(s.state), 'default');
});
