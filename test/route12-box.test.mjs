// tools/test.sh node test/route12-box.test.mjs
// 7C10: a paste folded into a token goes to Claude as words whatever it begins with (7C1),
// but Claude Code reads the words itself: a message whose first word is "/" and the name
// of one of its commands is that command, the rest its arguments. Seen live (2.1.328,
// haiku): "/compact" and fourteen pasted lines compacted the conversation, the lines its
// instructions; "/context is the word the tool printed first…" showed the context, and
// nothing reached Claude. With a blank before the "/" the same lines were read and
// answered ("/usr/local/lib/…: cannot open…" and "/nosuchthing is what…" are words
// without one). So what the pane sends as words begins with no "/".
// 7C9: ↑ and Ctrl+R put an earlier prompt back as it was written out. One that went to
// Claude as a message and begins with "!" (a pasted log, words sent with a file) stood in
// the box as a shell line, and Enter ran its lines. A message comes back as a message.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const lines = Array.from({ length: 14 }, (_, i) => `step ${i}: copying`);
const COMPACT = ['/compact', ...lines].join('\n');
const CLEAR = ['/clear', ...lines].join('\n');
const PATH = [
  '/usr/local/lib/libfoo.so: cannot open shared object file',
  ...lines,
].join('\n');
const LOG = [
  "! LaTeX Error: File `foo.sty' not found.",
  ...lines,
  'rm -rf build',
].join('\n');

// The box as the person fills it: each step is one change of its text (a long one in one
// step is a paste).
const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.changed(cx);
};
const enter = async (v, cx) => {
  await v.composer.submit(cx, { person: true });
  await cx.settle();
};
const ops = (far, op) => far.asked.filter(a => a.op === op);
const texts = far => ops(far, 'user').map(a => a.text);
// The pane's own commands that were carried out, by name.
const commands = v => {
  const ran = [];
  v.runLocal = async (name, args) => void ran.push([name, args]);
  return ran;
};
// A message folded into a token, of so many lines (its number is the box's own count).
const FOLDED = /^\[Pasted text #\d+ \+16 lines\]$/;
// ↑ in the box, once the folder's prompts have come.
const up = async (v, cx) => {
  v.composer.listKey('up', cx);
  await cx.settle();
};

// -- 7C10 -----------------------------------------------------------------------------------------

test('7C10 a paste that begins with "/" goes to Claude with a blank before it: no command of Claude Code’s, and none of the pane’s', async () => {
  for (const pasted of [COMPACT, CLEAR, PATH]) {
    const far = farSide();
    const { v, cx } = await realPane();
    const ran = commands(v);
    types(v, cx, pasted);
    assert.equal(v.composer.text(), '[Pasted text #1 +15 lines]');
    await enter(v, cx);
    assert.deepEqual(texts(far), [` ${pasted}`]);
    assert.deepEqual(ran, []);
    // The row shows what went.
    assert.equal(
      v.session.outbox[0]?.text ?? v.session.state.items.at(-1).text,
      ` ${pasted}`
    );
  }
});

test('7C10 what the person types with a "/" himself goes as he typed it: a command of Claude Code’s, a path', async () => {
  for (const typed of [
    '/compact keep the last part',
    '/tmp/x is broken',
    ' /compact is a word',
  ]) {
    const far = farSide();
    const { v, cx } = await realPane();
    for (let at = 1; at <= typed.length; at += 1)
      types(v, cx, typed.slice(0, at));
    await enter(v, cx);
    assert.deepEqual(texts(far), [typed]);
  }
  // A paste behind a command's name is that command's words, as typed.
  const far = farSide();
  const { v, cx } = await realPane();
  types(v, cx, '/compact ');
  types(v, cx, `/compact ${lines.join('\n')}`);
  assert.equal(v.composer.text(), '/compact [Pasted text #1 +14 lines]');
  await enter(v, cx);
  assert.deepEqual(texts(far), [`/compact ${lines.join('\n')}`]);
});

test('7C10 sent again after it did not get there, the words have their one blank, and are the same message', async () => {
  let refuse = true;
  const far = farSide({
    ops: {
      user: () => (refuse ? { ok: false, error: 'not now' } : { ok: true }),
    },
  });
  const { v, cx } = await realPane();
  types(v, cx, COMPACT);
  await enter(v, cx);
  assert.match(v.composer.error, /Not sent: not now/);
  refuse = false;
  await enter(v, cx);
  assert.deepEqual(texts(far), [` ${COMPACT}`, ` ${COMPACT}`]);
  assert.equal(new Set(ops(far, 'user').map(a => a.uuid)).size, 1);
});

// -- 7C9 ------------------------------------------------------------------------------------------

test('7C9 ↑ brings a message that began with "!" back as a message: no shell line in the box, and Enter runs none', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  types(v, cx, LOG);
  await enter(v, cx);
  assert.deepEqual([texts(far), ops(far, 'bash')], [[LOG], []]);
  assert.equal(c.text(), '');
  await up(v, cx);
  assert.match(c.text(), FOLDED);
  assert.deepEqual([c.mode, c.plain()], [null, true]);
  await enter(v, cx);
  assert.deepEqual([texts(far), ops(far, 'bash')], [[LOG, LOG], []]);
});

test('7C9 …and so does Ctrl+R; a "!" line that ran comes back as the shell line it was', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  types(v, cx, LOG);
  await enter(v, cx);
  for (const typed of ['!', '!l', '!ls']) types(v, cx, typed);
  await enter(v, cx);
  assert.deepEqual(
    ops(far, 'bash').map(a => a.command),
    ['ls']
  );
  // The search, and its pick.
  c.openSearch(cx, 'LaTeX');
  await cx.settle();
  assert.deepEqual(c.menu().items, [LOG]);
  c.acceptPrompt(cx);
  assert.match(c.text(), FOLDED);
  assert.deepEqual([c.mode, c.said()], [null, LOG]);
  c.clearText(cx);
  // The shell line, by ↑: the newest.
  await up(v, cx);
  assert.deepEqual([c.text(), c.mode], ['!ls', 'bash']);
  // Further back, the message: folded. And back down: its paste goes with it.
  await up(v, cx);
  assert.match(c.text(), FOLDED);
  assert.deepEqual([c.mode, c.pastes.size], [null, 1]);
  c.listKey('down', cx);
  assert.deepEqual([c.text(), c.pastes.size], ['!ls', 0]);
});

test('7C9 the conversation’s own lines know what they were: a message stays one, a "!" line a shell line; the folder’s history is as it was typed in a terminal', async () => {
  farSide({ bridge: { prompts: { prompts: ['!make test'] } } });
  const { v, cx } = await realPane();
  const c = v.composer;
  // Read from the log (another pane sent them, or this one before the app started again).
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'u1',
    text: '!pip install the thing\nwas what it said',
  });
  logged(v, cx, 'u', {
    type: 'bash',
    uuid: 'u2',
    command: 'git status',
    out: 'o1',
  });
  await up(v, cx);
  assert.deepEqual([c.text(), c.mode], ['!git status', 'bash']);
  await up(v, cx);
  assert.deepEqual([c.text(), c.mode], ['[Pasted text #1 +2 lines]', null]);
  assert.equal(c.said(), '!pip install the thing\nwas what it said');
  await up(v, cx);
  assert.deepEqual([c.text(), c.mode], ['!make test', 'bash']);
});

test('7C10 a "/" typed before a paste names no command of Claude Code’s by the paste’s first word', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  types(v, cx, '/');
  types(v, cx, `/${COMPACT.slice(1)}`);
  assert.equal(v.composer.text(), '/[Pasted text #1 +15 lines]');
  await enter(v, cx);
  assert.deepEqual(texts(far), [` ${COMPACT}`]);
});

test('7C9 what is known of a message lasts as long as the walk has it: the fifty newest', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  types(v, cx, LOG);
  await enter(v, cx);
  assert.deepEqual([...c.words], [LOG]);
  for (let n = 0; n < 50; n += 1) c.wentAs(`message ${n}`, true);
  assert.deepEqual([c.sent.length, c.sent.includes(LOG), c.words.size], [50, false, 0]);
});
