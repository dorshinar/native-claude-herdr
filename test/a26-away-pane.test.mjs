// tools/test.sh node test/a26-away-pane.test.mjs
// 25A6 in the real pane (test/a25-away.test.mjs has the Agent's half on the fake core):
// what main.js tells its Agent of where the conversation is (`report().away`), through
// a real hand-over and back; and what the pane says of itself under the shared key
// ("my-claude.status": for a sidebar, while Herdr does not hear the pane as an agent)
// while a terminal's Claude Code is the conversation's agent: nothing, or a sidebar
// has two rows for one conversation again.
//
// The stand-in app (stubs/term24.mjs) lists the terminal it opens with a state at
// once; the app was seen to list none until Claude Code's prompt is up (the ledger,
// pass 25's live facts): the tests here set the state themselves.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { terminalPane } from './stubs/term24.mjs';

const said = m =>
  globalThis.__shared?.['my-claude.status']?.[m.v.slot]?.status ?? null;
// Claude Code is started here again: the daemon's line, which ends "handed off" for
// every pane that reads it (store.js `spawn`).
const startedHere = m => logged(m.v, m.cx, 'b', { type: 'spawn', cwd: '/w' });

// The pane after "/terminal": its conversation handed to the terminal t9, whose
// Claude Code is not up yet (it reports nothing).
async function handed(t) {
  globalThis.__shared = {};
  const m = await terminalPane(t);
  // (Its log was read to its end: of a conversation still being read nothing is said.)
  m.v.session.snapshotAt = 1;
  m.type('/terminal');
  await m.enter();
  await m.over();
  assert.equal(m.v.session.handedOff, true);
  assert.equal(m.terminals.length, 1);
  delete m.terminals[0].status;
  return m;
}

test('where the conversation is, as the pane tells its Agent: null here, "going" from the hand-over until the terminal’s Claude Code reports, "there" while it does and has a pane, "going" when it has ended, null once the pane took it back', async t => {
  const m = await terminalPane(t);
  assert.equal(m.v.report().away, null);
  m.type('/terminal');
  await m.enter();
  await m.over();
  delete m.terminals[0].status;
  assert.equal(m.v.report().away, 'going');
  m.idle();
  assert.equal(m.v.report().away, 'there');
  // (Reported by a terminal no pane shows: none of Herdr's agents.)
  const panes = m.panes.splice(0);
  assert.equal(m.v.report().away, 'going');
  m.panes.push(...panes);
  assert.equal(m.v.report().away, 'there');
  m.ended();
  assert.equal(m.v.report().away, 'going');
  startedHere(m);
  assert.equal(m.v.session.handedOff, false, 'the test: here again');
  assert.equal(m.v.report().away, null);
});

test('while the terminal’s Claude Code is the conversation’s agent the pane’s own Agent is away (`/status` says why it is not listed) and the pane says nothing under the shared key; before and after it says how it stands', async t => {
  const m = await handed(t);
  await m.seconds(2);
  assert.equal(m.v.agent.away, false, 'its prompt is not up');
  assert.equal(
    said(m),
    'idle',
    'the pane’s own word, while Herdr hears no agent of it'
  );
  m.idle();
  await m.seconds(2);
  assert.equal(m.v.agent.away, true);
  assert.equal(m.v.agent.wanted, false);
  assert.match(
    m.v.agent.offWords,
    /^not listed while the conversation is in a terminal/
  );
  assert.equal(said(m), null, 'no second row for the conversation');
  m.ended();
  await m.seconds(3);
  assert.equal(m.v.agent.away, false, 'no such agent for two looks');
  assert.equal(said(m), 'idle', 'its word again, before it is taken back');
  startedHere(m);
  await m.seconds(2);
  assert.equal(m.v.agent.away, false);
  assert.equal(m.v.agent.wanted, true);
  assert.notEqual(said(m), null, 'its word again');
});
