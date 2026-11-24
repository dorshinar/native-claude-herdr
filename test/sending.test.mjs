// What leaves the box on Enter and how it travels: a paste folded in the box goes out in
// full, a message too long for one argument goes as a file, the person's own message
// brings back a conversation that went to a terminal, a "/" at a card is still a command.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { apply } = await import('../mod/store.js');
const { sendTo } = await import('../mod/transport.js');

holdClock();

// The box as the person fills it: each step is one change of its text.
const types = (v, cx, text) => {
  v.composer.setValue(text);
  v.composer.changed(cx);
};
const enter = async (v, cx) => {
  await v.composer.submit(cx);
  await cx.settle();
};

test('a long text pasted into the box stands there as a token and is sent whole', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  const pasted = Array.from(
    { length: 40 },
    (_, n) => `line ${n} of the log`
  ).join('\n');
  types(v, cx, 'see this: ');
  types(v, cx, `see this: ${pasted}`); // in one step: a paste
  assert.equal(c.text(), 'see this: [Pasted text #1 +40 lines]');
  types(v, cx, `${c.text()} what is wrong?`);
  await enter(v, cx);
  const sent = far.asked.filter(a => a.op === 'user');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, `see this: ${pasted} what is wrong?`);
  assert.equal(c.text(), '');
  assert.equal(c.pastes.size, 0);
  // The row the pane shows at once holds the text too, not its token.
  assert.equal(v.session.outbox[0].text, sent[0].text);
});

test('a pasted text that was not sent is back in the box in full', async () => {
  farSide({ ops: { user: { ok: false, error: 'the socket closed' } } });
  const { v, cx } = await realPane();
  const pasted = 'x'.repeat(2000);
  types(v, cx, pasted);
  assert.equal(v.composer.text(), '[Pasted text #1 +1 lines]');
  await enter(v, cx);
  assert.equal(v.composer.text(), pasted);
  assert.equal(v.composer.error, 'Not sent: the socket closed');
});

test("after /terminal the person's own message brings the conversation back here", async () => {
  const far = farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  v.session.wentToTerminal();
  types(v, cx, 'back to work');
  await enter(v, cx);
  // Nobody there: the daemon is started, and the message sent again.
  assert.equal(far.started(), true);
  assert.deepEqual(far.sent(), ['user back to work', 'user back to work']);
  assert.equal(v.session.handedOff, false);
  assert.equal(v.composer.text(), '');
  assert.equal(v.composer.error, null);
});

test('a shell line does not bring it back: it stays in the box, and nothing is started', async () => {
  const far = farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  v.session.wentToTerminal();
  types(v, cx, '!make');
  await enter(v, cx);
  assert.equal(far.started(), false);
  assert.equal(v.composer.text(), '!make');
  assert.match(
    v.composer.error,
    /^Not run: this conversation is in a terminal/
  );
  assert.equal(v.session.handedOff, true);
});

// A pane at the moment a card waits.
async function atCard() {
  const far = farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  apply(s, {
    s: s.seq + 1,
    t: Date.now(),
    k: 'c',
    d: {
      type: 'control_request',
      request_id: 'q1',
      request: {
        subtype: 'can_use_tool',
        tool_name: 'Bash',
        input: { command: 'make clean' },
      },
    },
  });
  v.changed(cx);
  return { far, v, cx };
}

test('words sent while a card waits are its answer: no, and why', async () => {
  const { far, v, cx } = await atCard();
  v.render(cx);
  cx.elapse(1000); // (the card was drawn, and its first moment is over: 26H3)
  types(v, cx, 'not clean: run the tests first');
  await enter(v, cx);
  const answers = far.asked.filter(a => a.op === 'respond');
  assert.equal(answers.length, 1);
  assert.equal(answers[0].response.behavior, 'deny');
  assert.match(answers[0].response.message, /not clean: run the tests first/);
  assert.deepEqual(
    far.asked.filter(a => a.op === 'user'),
    []
  );
  assert.equal(v.composer.text(), '');
});

test('a "/" command typed while a card waits is still the command, and answers nothing', async () => {
  const { far, v, cx } = await atCard();
  types(v, cx, '/help');
  await enter(v, cx);
  assert.equal(v.sheet?.what, 'help');
  assert.deepEqual(
    far.asked.filter(a => a.op === 'respond' || a.op === 'user'),
    []
  );
  assert.equal(v.session.state.asks.length, 1);
});

// -- how a command travels (transport.js `sendTo`) ----------------------------------------------

// The app's folder is a temporary one here: a long command is written under it.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-sending-'));
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

// Every exec of a send, as asked; `uploaded` is what the file held when it was handed to
// herdr-core. (The helper's install is none of them: a machine is asked once where the
// helper was put, and the daemon's state folder there is the folder it is in.)
function execs() {
  const calls = [];
  globalThis.__appHome = home;
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd === 'python3' && !args.includes('-S'))
      return { code: 0, stdout: '/far/state/bridge_x.py', stderr: '' };
    const call = { cmd, args, options };
    calls.push(call);
    if (cmd === 'sh') {
      call.uploaded = fs.readFileSync(args[5], 'utf8');
      return {
        code: 0,
        stdout: JSON.stringify({
          path: `/far/uploads/${path.basename(args[4])}`,
        }),
        stderr: '',
      };
    }
    return { code: 0, stdout: '{"ok":true}', stderr: '' };
  };
  return calls;
}

test('a short command goes as one argument', async () => {
  const calls = execs();
  const cmd = { op: 'user', uuid: 'u1', text: 'x'.repeat(30_000) };
  assert.deepEqual(await sendTo(null, 't', cmd), { ok: true });
  assert.equal(calls.length, 1);
  assert.deepEqual(
    JSON.parse(Buffer.from(calls[0].args[5], 'base64').toString()),
    cmd
  );
  assert.deepEqual(fs.readdirSync(home), []);
});

test('a message too long for one argument goes as a file that holds it', async () => {
  const calls = execs();
  // 100 KB: one argument holds 128 KiB, and base64 makes it a third longer.
  const cmd = { op: 'user', uuid: 'u1', text: 'héllo '.repeat(17_000) };
  assert.deepEqual(await sendTo(null, 't', cmd), { ok: true });
  assert.equal(calls.length, 1);
  const [, , , , slot, payload] = calls[0].args;
  assert.equal(slot, 't');
  assert.match(payload, /^@.*\/data\/my-claude\/command-[0-9a-f-]+\.json$/);
  assert.equal(payload.length < 200, true);
  // On this computer the sender reads it where it was written (and removes it).
  assert.deepEqual(JSON.parse(fs.readFileSync(payload.slice(1), 'utf8')), cmd);
});

test("on Claude's machine the file is copied there first, and this computer keeps none", async () => {
  const calls = execs();
  const cmd = { op: 'user', uuid: 'u2', text: 'y'.repeat(100_000) };
  assert.deepEqual(await sendTo('far-box', 't', cmd, { waitSock: 20 }), {
    ok: true,
  });
  assert.deepEqual(
    calls.map(c => c.cmd),
    ['sh', 'python3']
  );
  const [copy, send] = calls;
  // herdr-core writes it (hc file write --on): the machine, where to (the daemon's state
  // folder there), and the file here.
  assert.equal(copy.args[3], 'far-box');
  assert.match(copy.args[4], /^\/far\/state\/uploads\/command-[0-9a-f-]+\.json$/);
  assert.deepEqual(JSON.parse(copy.uploaded), cmd);
  assert.equal(fs.existsSync(copy.args[5]), false);
  // The sender is told the path there.
  assert.equal(send.args[5], `@/far/uploads/${path.basename(copy.args[4])}`);
  assert.deepEqual(send.args.slice(6), ['--wait-sock', '20']);
  assert.equal(send.options.on, 'far-box');
});

// -- the box around a send ----------------------------------------------------------------------

test('"sending…" shows while the message is out, and not after, sent or not', async () => {
  let pane = null;
  const during = [];
  for (const reply of [{ ok: true }, { ok: false, error: 'the socket closed' }]) {
    farSide({
      ops: {
        user: () => {
          during.push(pane.v.composer.sending);
          return reply;
        },
      },
    });
    pane = await realPane();
    types(pane.v, pane.cx, 'one message');
    await enter(pane.v, pane.cx);
    assert.equal(pane.v.composer.sending, 0, JSON.stringify(reply));
  }
  assert.deepEqual(during, [1, 1]);
});

test('a file that was not copied to Claude\'s machine holds the message back, with its words', async () => {
  const far = farSide();
  const exec = globalThis.__exec;
  // herdr-core could not write it there.
  globalThis.__exec = async (cmd, args, options) =>
    cmd === 'sh' ? { code: 1, stdout: '', stderr: 'no room on the disk' } : exec(cmd, args, options);
  const { v, cx } = await realPane({ machine: 'cloudtop' });
  const c = v.composer;
  c.attach('/w/notes.txt', cx);
  types(v, cx, 'see the notes');
  await enter(v, cx);
  assert.deepEqual(far.sent(), []);
  assert.equal(c.text(), 'see the notes');
  assert.deepEqual(
    c.files.map(f => f.path),
    ['/w/notes.txt']
  );
  assert.equal(c.error, "Not sent: notes.txt was not copied to Claude's machine (no room on the disk)");
});

test('the prompt Claude Code suggests is taken into an empty box only', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  v.session.state.suggestion = 'run the tests';
  types(v, cx, 'my own words');
  c.acceptSuggestion(cx);
  assert.equal(c.text(), 'my own words');
  types(v, cx, '');
  c.acceptSuggestion(cx);
  assert.equal(c.text(), 'run the tests');
});
