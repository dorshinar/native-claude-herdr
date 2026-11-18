// The pane's line to the daemon, with the far side scripted: what is asked, in which order,
// and above all what is NOT started.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { Session } = await import('../mod/transport.js');

// One far side: answers by the kind of call, and remembers the kinds it saw.
function farSide({ status, send }) {
  const calls = [];
  globalThis.__exec = async (_cmd, args) => {
    const bridgeVerb = args.find(a => ['status', 'ensure'].includes(a));
    const kind = bridgeVerb ?? (args.includes('-S') ? (args.includes('--wait') ? 'tail' : 'send') : 'boot');
    calls.push(kind);
    const out = value => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
    if (kind === 'status') {
      if (status instanceof Error) return { code: 1, stdout: '', stderr: status.message };
      return out(status);
    }
    if (kind === 'ensure') return out({ started: false, meta: {} });
    if (kind === 'send') return out(typeof send === 'function' ? send(calls) : send);
    if (kind === 'tail') return { code: 0, stdout: '{"from":0,"o":0,"alive":false,"g":0}\n', stderr: '' };
    return { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
  };
  globalThis.__hc = async () => ({ code: 0, stdout: '{}', stderr: '' });
  return calls;
}
const session = over => new Session({ slot: 't', machine: null, cwd: '/w', ...over });
const DEAD = { ok: false, error: 'bridge is not running', dead: true };

test('asleep: a dead daemon with a log and a conversation, however it ended', async () => {
  const cases = [
    [{ alive: false, log: true, meta: { state: 'stopped', session_id: 'S' } }, true],
    [{ alive: false, log: true, meta: { state: 'running', session_id: 'S' } }, true], // it died
    [{ alive: true, log: true, meta: { state: 'idle', session_id: 'S' } }, false],
    [{ alive: false, log: false, meta: { state: 'stopped', session_id: 'S' } }, false],
    [{ alive: false, log: true, meta: { state: 'stopped', session_id: null } }, false],
    [{ alive: false, log: true, meta: null }, false],
  ];
  for (const [status, want] of cases) {
    farSide({ status });
    assert.equal(await session().asleep(), want, JSON.stringify(status));
  }
});

test('asleep is asked every time, and an answer that fails is not a "no"', async () => {
  const calls = farSide({ status: { alive: false, log: true, meta: { session_id: 'S' } } });
  const s = session();
  assert.equal(await s.asleep(), true);
  assert.equal(await s.asleep(), true);
  assert.equal(calls.filter(c => c === 'status').length, 2);
  farSide({ status: new Error('ssh: connection lost') });
  await assert.rejects(() => session().asleep());
});

test('a pane told to resume a conversation does not ask whether it sleeps', async () => {
  const calls = farSide({ status: { alive: false, log: true, meta: { session_id: 'S' } } });
  assert.equal(await session({ resume: 'R' }).asleep(), false);
  assert.deepEqual(calls, []);
});

test('revive: false leaves a dead daemon dead', async () => {
  const calls = farSide({ status: {}, send: DEAD });
  const reply = await session().send({ op: 'statusline' }, 1000, { revive: false });
  assert.equal(reply.dead, true);
  assert.ok(!calls.includes('ensure'), calls.join(','));
});

test('a message wakes a dead daemon: ensure, then the message again', async () => {
  let n = 0;
  const calls = farSide({ status: {}, send: () => ((n += 1) === 1 ? DEAD : { ok: true }) });
  const s = session();
  await s.send({ op: 'user' }, 1000);
  assert.deepEqual(calls.filter(c => c !== 'boot'), ['send', 'ensure', 'send']);
});

test('a conversation handed to a terminal is started here only by a message', async () => {
  const calls = farSide({ status: {}, send: DEAD });
  const s = session();
  s.handedOff = true;
  await assert.rejects(() => s.send({ op: 'control' }, 1000), /in a terminal/);
  assert.ok(!calls.includes('ensure'));
  let n = 0;
  farSide({ status: {}, send: () => ((n += 1) === 1 ? DEAD : { ok: true }) });
  await s.send({ op: 'user' }, 1000, { takeBack: true });
  assert.equal(s.handedOff, false);
});

test('a message whose send failed keeps its uuid when sent again unchanged', async () => {
  farSide({ status: {}, send: { ok: false, error: 'refused' } });
  const s = session();
  await assert.rejects(() => s.user({ text: 'hello' }));
  const first = s.unsent.uuid;
  const seen = [];
  globalThis.__exec = async (_c, args) => {
    if (args.includes('-S') && !args.includes('--wait')) {
      seen.push(JSON.parse(Buffer.from(args[5], 'base64').toString()).uuid);
      return { code: 0, stdout: '{"ok":true}', stderr: '' };
    }
    return { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
  };
  assert.equal(await s.user({ text: 'hello' }), first);
  assert.deepEqual(seen, [first]);
  assert.equal(s.unsent, null);
  // Changed text is a new message.
  assert.notEqual(await s.user({ text: 'hello again' }), first);
});
