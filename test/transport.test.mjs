// The pane's line to the daemon, with the far side scripted: what is asked, in which order,
// and above all what is NOT started.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';
import { allClosed } from './stubs/ends.mjs';
import { unsent } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');

// One far side: answers by the kind of call, and remembers the kinds it saw.
// `bridge`: answers of the bridge's one-shot commands by their verb (LOST: never answered).
const LOST = Symbol('lost');
function farSide({ status, send, bridge = {} }) {
  const calls = [];
  globalThis.__exec = async (_cmd, args) => {
    const bridgeVerb = args.find(a => ['status', 'ensure', ...Object.keys(bridge)].includes(a));
    const kind = bridgeVerb ?? (args.includes('-S') ? (args.includes('--wait') ? 'tail' : 'send') : 'boot');
    calls.push(kind);
    const out = value => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
    if (kind === 'status') {
      if (status instanceof Error) return { code: 1, stdout: '', stderr: status.message };
      return out(status);
    }
    if (kind === 'ensure') return out({ started: false, meta: {} });
    if (kind in bridge) {
      if (bridge[kind] === LOST) return new Promise(() => {});
      if (bridge[kind] instanceof Error) return { code: 1, stdout: '', stderr: bridge[kind].message };
      return out(bridge[kind]);
    }
    if (kind === 'send' && send === LOST) return new Promise(() => {});
    if (kind === 'send') return out(typeof send === 'function' ? send(calls) : send);
    if (kind === 'tail') return { code: 0, stdout: '{"from":0,"o":0,"alive":false,"g":0}\n', stderr: '' };
    return { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
  };
  globalThis.__hc = async () => ({ code: 0, stdout: '{}', stderr: '' });
  return calls;
}
// (One at a time: the session a test made before this one is over.)
const session = over => {
  allClosed();
  return new Session({ slot: 't', machine: null, cwd: '/w', ...over });
};
const DEAD = { ok: false, error: 'bridge is not running', dead: true };
// Whether the conversation sleeps, by what its slot says now (as the loop asks at a connect).
const asleep = async s => s.sleeps(await s.status());

test('asleep: a dead daemon with a log and a conversation, however it ended', async () => {
  const cases = [
    [{ alive: false, log: true, meta: { state: 'stopped', session_id: 'S' } }, true],
    [{ alive: false, log: true, meta: { state: 'running', session_id: 'S' } }, true], // it died
    [{ alive: true, log: true, meta: { state: 'idle', session_id: 'S' } }, false],
    [{ alive: false, log: false, meta: { state: 'stopped', session_id: 'S' } }, false],
    [{ alive: false, log: true, meta: { state: 'stopped', session_id: null } }, false],
    [{ alive: false, log: true, meta: null }, false],
    // It went on in a terminal: never started beside that one, with its log gone too
    // (old logs are tidied away) and whatever conversation the pane was made to resume.
    [{ alive: false, log: false, meta: { session_id: 'S', handed_off: 'terminal' } }, true, true],
    [{ alive: false, log: true, meta: { session_id: 'S', handed_off: 'terminal' } }, true, true],
    // A daemon that still runs holds the slot, whatever it wrote of a hand-over under way.
    [{ alive: true, log: true, meta: { session_id: 'S', handed_off: 'terminal' } }, false, false],
  ];
  for (const [status, want, inTerminal = false] of cases) {
    for (const resume of [undefined, 'R']) {
      farSide({ status });
      const s = session({ resume });
      // (A slot without a conversation is what a `resume` prop is for: started.)
      const unused = resume && !status.meta?.session_id;
      assert.equal(await asleep(s), unused ? false : want, JSON.stringify({ status, resume }));
      // Which of these the slot calls "in a terminal": what a pane that sleeps beside it
      // learns at its next look (the same word, read in the same place).
      s.link = 'stopped';
      await s.lookAgain();
      assert.equal(s.handedOff, inTerminal, JSON.stringify(status));
    }
  }
});

test('asleep is asked every time, and an answer that fails is not a "no"', async () => {
  const calls = farSide({ status: { alive: false, log: true, meta: { session_id: 'S' } } });
  const s = session();
  assert.equal(await asleep(s), true);
  assert.equal(await asleep(s), true);
  assert.equal(calls.filter(c => c === 'status').length, 2);
  farSide({ status: new Error('ssh: connection lost') });
  await assert.rejects(() => asleep(session()));
});

test('a pane told to resume a conversation asks first: the prop counts only while the slot has none of its own', async () => {
  // The slot has one (a first turn, /clear, /resume since the pane was made): the prop
  // is the past. Its daemon gone, the conversation sleeps like any other.
  let calls = farSide({ status: { alive: false, log: true, meta: { session_id: 'S' } } });
  const used = session({ resume: 'R' });
  assert.equal(await asleep(used), true);
  assert.deepEqual(calls.filter(c => c !== 'boot'), ['status']);
  assert.equal(used.resume, null);
  // Its daemon runs: the pane joins it, and asks for no other conversation.
  farSide({ status: { alive: true, log: true, meta: { session_id: 'S' } } });
  const running = session({ resume: 'R' });
  assert.equal(await asleep(running), false);
  assert.equal(running.resume, null);
  // A slot nobody used yet: the prop's conversation is what the pane starts.
  for (const meta of [null, {}, { session_id: null }]) {
    calls = farSide({ status: { alive: false, log: false, meta } });
    const fresh = session({ resume: 'R' });
    assert.equal(await asleep(fresh), false, JSON.stringify(meta));
    assert.equal(fresh.resume, 'R');
    assert.deepEqual(calls.filter(c => c !== 'boot'), ['status']);
  }
});

test('what starts nothing leaves a dead daemon dead', async () => {
  const calls = farSide({ status: {}, send: DEAD });
  const reply = await session().send({ op: 'detach' }, 1000);
  assert.equal(reply.dead, true);
  assert.ok(!calls.includes('ensure'), calls.join(','));
});

test('a message wakes a dead daemon: ensure, then the message again', async () => {
  let n = 0;
  const calls = farSide({ status: {}, send: () => ((n += 1) === 1 ? DEAD : { ok: true }) });
  const s = session();
  await s.send({ op: 'user' }, 1000);
  // (26R5: before it starts anything for a daemon that is gone, a pane that has read
  // no word of a hand-over asks the slot whether the conversation went to a terminal:
  // another pane may have handed it over. Here it did not: the start, as before.)
  assert.deepEqual(calls.filter(c => c !== 'boot'), ['send', 'status', 'ensure', 'send']);
});

test('a conversation handed to a terminal is started here only by a message', async () => {
  const calls = farSide({ status: {}, send: DEAD });
  const s = session();
  s.wentToTerminal();
  await assert.rejects(() => s.send({ op: 'cd' }, 1000), /in a terminal/);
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
  const first = unsent(s).uuid;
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
  assert.equal(unsent(s), null);
});

test('another message after a failed send is a new one: the daemon would drop it under the old uuid', async () => {
  // What is sent next while the failed one still stands, and whether it took its uuid.
  const next = async (failed, then) => {
    farSide({ status: {}, send: { ok: false, error: 'refused' } });
    const s = session();
    await assert.rejects(() => s.user(failed));
    const first = unsent(s).uuid;
    farSide({ status: {}, send: { ok: true } });
    return (await s.user(then)) === first;
  };
  assert.equal(await next({ text: 'hello' }, { text: 'hello' }), true);
  assert.equal(await next({ text: 'hello' }, { text: 'hello again' }), false);
  // The same words with another picture or file are another message too.
  assert.equal(await next({ text: 'see', images: ['/a.png'] }, { text: 'see', images: ['/a.png'] }), true);
  assert.equal(await next({ text: 'see', images: ['/a.png'] }, { text: 'see', images: ['/b.png'] }), false);
  assert.equal(await next({ text: 'see', files: ['/a.txt'] }, { text: 'see' }), false);
});

// -- a question for Claude Code: one shape for whatever comes of it ----------------------------

const answer = response => ({ ok: true, request_id: 'r', response: { subtype: 'success', response }, timeout: false });

test('ask: an answer is { ok, data }', async () => {
  const calls = farSide({ status: {}, send: answer({ mode: 'plan' }) });
  // (`id`: the daemon's name for the request, as its reply gives it.)
  assert.deepEqual(await session().ask({ subtype: 'get_status' }), { ok: true, data: { mode: 'plan' }, id: 'r' });
  assert.deepEqual(calls.filter(c => c !== 'boot'), ['send']);
  // An answer with nothing in it is still an answer.
  farSide({ status: {}, send: { ok: true, response: { subtype: 'success' } } });
  assert.deepEqual(await session().ask({ subtype: 'interrupt' }), { ok: true, data: {} });
});

test('ask: the wait goes to the daemon with the request', async () => {
  let sent = null;
  globalThis.__exec = async (_c, args) => {
    if (args.includes('-S')) {
      sent = JSON.parse(Buffer.from(args[5], 'base64').toString());
      return { code: 0, stdout: JSON.stringify(answer({})), stderr: '' };
    }
    return { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
  };
  await session().ask({ subtype: 'get_usage' }, { wait: 25 });
  assert.deepEqual(sent, { op: 'control', request: { subtype: 'get_usage' }, wait: 25 });
});

test('ask: no answer in time is an error, never a success; one that ended is said as that', async () => {
  const none = { ok: true, request_id: 'r', response: null, timeout: true };
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  try {
    // The daemon waited as long as it was told to.
    farSide({
      status: {},
      send: () => {
        now += 20000;
        return none;
      },
    });
    assert.deepEqual(await session().ask({ subtype: 'set_model' }), {
      error: 'Claude Code did not answer in time',
    });
    // "None came" long before that: Claude Code ended, and the daemon says so at once.
    farSide({ status: {}, send: none });
    assert.deepEqual(await session().ask({ subtype: 'set_model' }, { wait: 30 }), {
      error: 'Claude Code ended before it answered',
    });
  } finally {
    Date.now = real;
  }
});

test('ask: a model change that failed carries the model in force', async () => {
  farSide({
    status: {},
    send: { ok: true, response: { subtype: 'error', error: 'set_model failed', model: 'claude-opus-4-8' } },
  });
  const got = await session().ask({ subtype: 'set_model', model: 'opus' });
  assert.deepEqual(got, { error: 'set_model failed', code: null, model: 'claude-opus-4-8' });
});

test('ask: an error answer carries its words and its code', async () => {
  farSide({
    status: {},
    send: { ok: true, response: { subtype: 'error', error: 'busy', error_code: 'reload_plugins_busy' } },
  });
  assert.deepEqual(await session().ask({ subtype: 'reload_plugins' }), {
    error: 'busy',
    code: 'reload_plugins_busy',
  });
  farSide({ status: {}, send: { ok: true, response: { subtype: 'error' } } });
  assert.deepEqual(await session().ask({ subtype: 'x' }), { error: 'refused', code: null });
});

test('ask: a sleeping conversation is left asleep, and woken only when told to', async () => {
  const calls = farSide({ status: {}, send: DEAD });
  assert.deepEqual(await session().ask({ subtype: 'get_usage' }), { asleep: true, handedOff: false });
  assert.ok(!calls.includes('ensure'), calls.join(','));
  let n = 0;
  const woken = farSide({ status: {}, send: () => ((n += 1) === 1 ? DEAD : answer({ fine: true })) });
  assert.deepEqual(await session().ask({ subtype: 'set_model' }, { wake: true }), {
    ok: true,
    data: { fine: true },
    id: 'r',
  });
  // (…and the slot is asked first where the conversation is: 26R5, as for a message.)
  assert.deepEqual(woken.filter(c => c !== 'boot'), ['send', 'status', 'ensure', 'send']);
});

test('ask: a conversation handed to a terminal is never started for a question', async () => {
  const calls = farSide({ status: {}, send: DEAD });
  const s = session();
  s.wentToTerminal();
  assert.deepEqual(await s.ask({ subtype: 'set_model' }, { wake: true }), {
    asleep: true,
    handedOff: true,
  });
  assert.ok(!calls.includes('ensure'), calls.join(','));
  assert.equal(s.handedOff, true);
});

test('ask: a call that fails or is dropped is an error, and nothing is thrown', async () => {
  farSide({ status: {}, send: { ok: false, error: 'Claude Code is not running' } });
  assert.deepEqual(await session().ask({ subtype: 'x' }), { error: 'Claude Code is not running' });
  // Dropped by the app: nothing ever comes back. The session's clock ends the wait.
  farSide({ status: {}, send: LOST });
  const s = session();
  const pending = s.ask({ subtype: 'x' }, { wait: 5 });
  await new Promise(resolve => setImmediate(resolve));
  s.tick(Date.now() + 10 * 60 * 1000);
  assert.deepEqual(await pending, { error: 'no answer (sending)' });
});

test('ask: a recorded conversation has nobody to ask', async () => {
  const calls = farSide({ status: {}, send: answer({}) });
  const s = session();
  s.recorded = true;
  const got = await s.ask({ subtype: 'get_usage' }, { wake: true });
  assert.equal(got.recorded, true);
  assert.match(got.error, /recorded conversation/);
  assert.deepEqual(calls, []);
});

test('whyNot: what to say when there was no answer', async () => {
  const { whyNot } = await import('../mod/transport.js');
  assert.equal(whyNot({ error: 'busy' }), 'busy');
  assert.equal(whyNot({ asleep: true, handedOff: false }), 'the conversation is asleep');
  assert.match(whyNot({ asleep: true, handedOff: true }), /in a terminal/);
});

// -- one of the bridge's one-shot commands -------------------------------------------------------

test('far: an answer is { ok, data }; a failure is { error }', async () => {
  const calls = farSide({ status: {}, bridge: { sessions: { sessions: [{ id: 'A' }] } } });
  assert.deepEqual(await session().far(['sessions', '--limit', '5']), {
    ok: true,
    data: { sessions: [{ id: 'A' }] },
  });
  assert.deepEqual(calls.filter(c => c !== 'boot'), ['sessions']);
  farSide({ status: {}, bridge: { sessions: new Error('ssh: connection lost') } });
  assert.deepEqual(await session().far(['sessions']), { error: 'ssh: connection lost' });
});

test('far: a call the app dropped ends at its deadline', async () => {
  farSide({ status: {}, bridge: { prompts: LOST } });
  const s = session();
  const pending = s.far(['prompts', '--limit', '300'], 15000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(s.calls.size, 1);
  // Not before its own deadline (the call's timeout and a little more).
  s.tick(Date.now() + 15000);
  assert.equal(s.calls.size, 1);
  s.tick(Date.now() + 22000);
  assert.deepEqual(await pending, { error: 'no answer (prompts)' });
  assert.equal(s.calls.size, 0);
});

// -- pictures ---------------------------------------------------------------------------------------

const { fetchBlob } = await import('../mod/transport.js');
const { mkdtempSync, readFileSync, renameSync, rmSync } = await import('node:fs');
const { tmpdir } = await import('node:os');

// A far side that only keeps pictures: the helper's copy is at /state/bridge_x.py (so the
// daemon's state folder there is /state), and a read answers `read(path)`. `out` is
// told when a read was asked. (A copy is moved into place once it is whole: see fetchBlob.)
function picturesAt(read, out = () => {}) {
  const asked = [];
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd === 'python3' && !args.includes('-S'))
      return { code: 0, stdout: '/state/bridge_x.py', stderr: '' };
    if (cmd === 'mv') {
      renameSync(args.at(-2), args.at(-1));
      return { code: 0, stdout: '', stderr: '' };
    }
    asked.push({ cmd, path: cmd === 'cp' ? args[0] : args.at(-1), on: options?.on ?? null });
    out();
    return read(asked.length);
  };
  return asked;
}
const PNG = { code: 0, stdout: Buffer.from('a picture').toString('base64'), stderr: '' };

test('a picture is read only from the daemon\'s own folders on that machine, wherever else a path may point', async () => {
  const asked = picturesAt(() => PNG);
  const no = /not a picture of this conversation/;
  for (const path of [
    '/etc/passwd',
    '/home/u/.ssh/id_rsa',
    // A folder that only looks like the daemon's.
    '/tmp/x/my-claude/uploads/id_rsa',
    '/home/u/project/my-claude/slots/a/blobs/secret.png',
    '/state/uploads/../../etc/passwd',
    '/state/slots/a/blobs/../../../secret',
    '/state/slots/a/other/x.png',
    '/state/uploads/deep/er.png',
    '/state/uploadsx/a.png',
    '/statex/uploads/a.png',
    '/other/uploads/a.png',
  ])
    await assert.rejects(() => fetchBlob('far-a', path), no, path);
  assert.deepEqual(asked, []);
  // On this computer the pane's own copies of pasted pictures count too: not what a
  // path climbs to from there.
  await assert.rejects(() => fetchBlob(null, '/app/data/my-claude/../../secret.png'), no);
  assert.deepEqual(asked, []);
});

test('each pane reads a picture for itself: a read the app dropped holds up nobody else, and a copy made once is not read again', async () => {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-blob-`);
  try {
    // The first read never answers (the app drops a mod's calls when one of its panes closes).
    let out;
    const firstOut = new Promise(resolve => (out = resolve));
    const asked = picturesAt(n => (n === 1 ? new Promise(() => {}) : PNG), () => out());
    const path = '/state/slots/s/blobs/shot.png';
    const first = fetchBlob('far-b', path);
    // Until that read is out, told by the far side itself: each call looks on the disk
    // first, and which of two comes back from there first is not theirs to say (the
    // second call was given the read that never answers, one run in twelve on a busy
    // machine). Nothing is waited for by the clock or by turns of the loop, and a first
    // call that ends before its read says why here.
    await Promise.race([firstOut, first.then(at => assert.fail(`the first read was not asked: ${at}`))]);
    // The next one reads for itself: one that waited on the first read would never be
    // answered (the run's own time limit ends it).
    const copy = await fetchBlob('far-b', path);
    assert.match(String(copy), /^data\/my-claude\/blob-[0-9a-f]{20}\.png$/);
    assert.equal(readFileSync(`${globalThis.__appHome}/${copy}`, 'utf8'), 'a picture');
    assert.deepEqual(asked, [
      { cmd: 'python3', path, on: 'far-b' },
      { cmd: 'python3', path, on: 'far-b' },
    ]);
    assert.equal(await fetchBlob('far-b', path), copy);
    assert.equal(asked.length, 2, 'the copy is there: nothing was read again');
    // One that failed is tried again by whoever asks next, and an upload counts as well.
    const flaky = picturesAt(n => (n === 1 ? { code: 1, stdout: '', stderr: 'ssh: connection lost' } : PNG));
    await assert.rejects(() => fetchBlob('far-b', '/state/uploads/photo.jpg'), /connection lost/);
    assert.match(await fetchBlob('far-b', '/state/uploads/photo.jpg'), /\.jpg$/);
    assert.equal(flaky.length, 2);
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});
