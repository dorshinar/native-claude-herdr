// tools/test.sh node test/term26b-sender.test.mjs
// 26T1, with the REAL sender: `Session.send` over an `exec` that runs python3 for real
// with mod/send.py's own source (as the pane runs it: `python3 -I -S -c <source> <slot>
// <payload>`), against sockets made here in a state folder of the test's own.
// The pane tells three things apart when a command for the daemon failed, by FIELDS,
// never by a sentence:
//   answered    the daemon's own word that it did not (`{ ok: false }` as it wrote it)
//   unanswered  the daemon was reached and gave no word: send.py's own "no answer" (the
//               socket closed with nothing on it) and "the pane's helper did not
//               answer: …" (the socket failed), which send.py marks (`unanswered`); and
//               a call that ended at its deadline (transport.js `Deadlines.tick`)
//   neither     the asking itself failed: the link (ssh ends with 255 and its own
//               words, or the app's `exec` rejects: ref/herdr.d.ts "Rejects when … the
//               machine is unreachable"), a command the sender could not read
// (It marked ANY `{ ok: false }` as `answered`: a stop the daemon took and never
// answered read "Claude Code could not be stopped here (no answer)".)
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { allClosed } from './stubs/ends.mjs';

const { Session, going } = await import('../mod/transport.js');

const SOURCE = readFileSync(new URL('../mod/send.py', import.meta.url), 'utf8');
globalThis.__readTextFile = async path =>
  String(path).endsWith('/send.py') ? SOURCE : 'source';
globalThis.__hc = async () => ({ code: 0, stdout: '{}', stderr: '' });

// A state folder, and the app's `exec` over it: a command for a daemon is the real
// python3 with what the pane handed it; `link()` answers in its place where it says so.
function far(t) {
  const state = mkdtempSync(join(tmpdir(), 'mc-t26b-'));
  const servers = [];
  t.after(() => {
    for (const server of servers) server.close();
    rmSync(state, { recursive: true, force: true });
  });
  const world = { state, link: null, sent: [] };
  globalThis.__exec = (program, args) => {
    const send = args.includes('-S') && !args.includes('--wait');
    if (!send)
      return Promise.resolve({
        code: 0,
        stdout: '/x/bridge_abc.py',
        stderr: '',
      });
    assert.equal(args[3], SOURCE, "the sender's own source, in one argument");
    world.sent.push(
      JSON.parse(Buffer.from(args[5], 'base64').toString('utf8'))
    );
    if (world.link) return world.link();
    return new Promise(resolve =>
      execFile(
        program,
        args,
        { env: { ...process.env, XDG_STATE_HOME: state }, timeout: 20000 },
        (error, stdout, stderr) =>
          resolve({ code: error ? (error.code ?? 1) : 0, stdout, stderr })
      )
    );
  };
  // A daemon's socket for `slot`: `serve(socket, command)` once a command is read.
  world.daemon = (slot, serve) =>
    new Promise(resolve => {
      const dir = join(state, 'my-claude', 'slots', slot);
      mkdirSync(dir, { recursive: true });
      const got = [];
      const server = net.createServer(socket => {
        let buf = '';
        socket.on('error', () => {});
        socket.on('data', chunk => {
          buf += chunk;
          if (!buf.endsWith('\n')) return;
          got.push(JSON.parse(buf));
          serve(socket, got.at(-1));
        });
      });
      servers.push(server);
      server.listen(join(dir, 'sock'), () => resolve(got));
    });
  return world;
}
const session = () => {
  allClosed();
  return new Session({ slot: 't', machine: null, cwd: '/w' });
};
const STOP = { op: 'stop', wait: true, handoff: 'terminal' };
const failed = async promise => {
  let error = null;
  await promise.catch(e => (error = e));
  assert.ok(error, 'it failed');
  return {
    message: error.message,
    answered: error.answered === true,
    unanswered: error.unanswered === true,
  };
};

test('a daemon that takes the stop and closes its socket with no word: "no answer", UNANSWERED, never the daemon\'s own word', async t => {
  const w = far(t);
  const s = session();
  const got = await w.daemon(s.slot, socket => socket.end());
  assert.deepEqual(await failed(s.handOff()), {
    message: 'no answer',
    answered: false,
    unanswered: true,
  });
  assert.deepEqual(got, [STOP], 'the daemon had it: it may have been done');
});

test('a socket that fails under the command (closed with the command unread): unanswered too', async t => {
  const w = far(t);
  const s = session();
  // (Never read: closed a moment after the sender wrote.)
  const dir = join(w.state, 'my-claude', 'slots', s.slot);
  mkdirSync(dir, { recursive: true });
  const server = net.createServer({ pauseOnConnect: true }, socket =>
    setTimeout(() => socket.destroy(), 300)
  );
  t.after(() => server.close());
  await new Promise(resolve => server.listen(join(dir, 'sock'), resolve));
  const said = await failed(s.send(STOP));
  assert.equal(said.unanswered, true, said.message);
  assert.equal(said.answered, false);
  assert.match(
    said.message,
    /^(no answer|the pane's helper did not answer: .+)$/
  );
});

test("the daemon's own no: answered, in its words; and its word that it is going is its own too", async t => {
  const w = far(t);
  const s = session();
  const refusal = 'refused: what Claude Code started may not drive a pane';
  await w.daemon(s.slot, socket =>
    socket.end(`${JSON.stringify({ ok: false, error: refusal })}\n`)
  );
  assert.deepEqual(await failed(s.send(STOP)), {
    message: refusal,
    answered: true,
    unanswered: false,
  });
});

test('no daemon: the sender says so with `dead`, and a stop is answered that (nothing is started for it)', async t => {
  far(t);
  const s = session();
  const reply = await s.send(STOP);
  assert.equal(reply.ok, false);
  assert.equal(reply.dead, true);
  assert.equal('unanswered' in reply, false);
  assert.match(reply.error, /^the pane's helper is not running: /);
});

test("the link is down: ssh's own words, at once, neither answered nor unanswered (nothing was asked of anybody)", async t => {
  const w = far(t);
  const s = session();
  const SSH = 'ssh: connect to host far port 22: Connection refused';
  // (As ssh ends: 255, its words on its error output, nothing printed.)
  w.link = () => Promise.resolve({ code: 255, stdout: '', stderr: `${SSH}\n` });
  assert.deepEqual(await failed(s.handOff()), {
    message: SSH,
    answered: false,
    unanswered: false,
  });
  // (As the app says a machine it cannot reach: the call rejects.)
  w.link = () => Promise.reject(new Error(SSH));
  assert.deepEqual(await failed(s.handOff()), {
    message: SSH,
    answered: false,
    unanswered: false,
  });
  assert.equal(w.sent.length, 2);
});

test("a sender's own word is no word of a daemon that is going, whatever its sentence holds: it fails at once, and nothing is sent again", async t => {
  const w = far(t);
  const s = session();
  // (An error's text of the socket's, as unlikely as it is: only the field counts.)
  const word =
    "the pane's helper did not answer: this conversation is being put to sleep";
  w.link = () =>
    Promise.resolve({
      code: 0,
      stdout: JSON.stringify({ ok: false, error: word, unanswered: true }),
      stderr: '',
    });
  const said = await Promise.race([
    failed(s.send(STOP)),
    new Promise(resolve => setTimeout(() => resolve('still waiting'), 1500)),
  ]);
  // (Taken for the daemon's "being put to sleep", the send waited for a daemon to
  // be gone, a second apart, and sent the command again.)
  assert.deepEqual(said, { message: word, answered: false, unanswered: true });
  assert.equal(w.sent.length, 1);
});

test("`going` (a daemon on its last word) is said of the daemon's own answer alone", () => {
  const word = 'this conversation is being put to sleep: send that again';
  const own = Object.assign(new Error(word), { answered: true });
  assert.equal(going(own), true);
  // (The same sentence in a sender's word, or of a call that got no answer, is not
  // the daemon's: by the field.)
  const others = Object.assign(
    new Error(`the pane's helper did not answer: ${word}`),
    {
      unanswered: true,
    }
  );
  assert.equal(going(others), false);
});
