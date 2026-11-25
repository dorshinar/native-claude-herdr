// tools/test.sh node test/term26b-standin.test.mjs
// 26C3, and pass 25's rule 1 (THE STAND-IN IS A CLAIM ABOUT THE APP): what the small
// world of the terminal's tests (test/stubs/term24.mjs, which 25 test files lean on)
// answers where the app and the daemon were seen to answer otherwise.
//   - The app lists a terminal started as `env … claude` with NO `status` until Claude
//     Code's prompt is up (the ledger, "Live facts added since pass24.md"). The stand-in
//     listed it with `status: 'working'` from the tick of `terminal.open`.
//   - A daemon starts no Claude Code beside one that has the conversation: the restart
//     is refused in its sentence and its log says where the conversation is (bridge.py
//     `start`: `holder_of`, `elsewhere`). The stand-in answered "ok" and logged a start.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { terminalPane } from './stubs/term24.mjs';

const ELSEWHERE =
  /^this conversation is open in a terminal \(claude, pid \d+\): quit Claude Code there, then send that again$/;

async function handed(t) {
  const m = await terminalPane(t);
  m.type('/terminal');
  await m.enter();
  await m.over();
  assert.equal(m.v.session.handedOff, true);
  assert.equal(m.terminals.length, 1);
  return m;
}

test('the terminal the app opens says no status until its prompt is up, then "idle"', async t => {
  const m = await handed(t);
  assert.equal('status' in m.terminals[0], false);
  m.idle();
  assert.equal(m.terminals[0].status, 'idle');
});

test('"Continue here" beside the terminal that has the conversation: the daemon refuses in its own sentence, the log says "terminal" again, nothing runs here', async t => {
  const m = await handed(t);
  m.idle();
  const before = m.asked().length;
  let failed = null;
  await m.v.session.wakeHere().catch(e => (failed = e));
  await m.over();
  assert.deepEqual(m.asked().slice(before), ['restart']);
  assert.match(failed?.message ?? '', ELSEWHERE);
  assert.equal(failed?.answered, true, "the daemon's own word");
  assert.equal(m.v.session.handedOff, true, 'in a terminal still');
  const status = await m.v.session.send({ op: 'status' });
  assert.equal(status.meta.claude_pid, null);
});

test('…and once that terminal has ended the same word starts Claude Code here', async t => {
  const m = await handed(t);
  m.ended();
  await m.v.session.wakeHere();
  await m.over();
  assert.equal(m.v.session.handedOff, false);
  const status = await m.v.session.send({ op: 'status' });
  assert.equal(status.meta.claude_pid, 4242);
});
