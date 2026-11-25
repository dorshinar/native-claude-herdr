// tools/test.sh node test/pane12-pasted.test.mjs
// 7C1: what the box holds (a "!" shell line, one of the pane's commands, words for Claude)
// was asked of the text after its folded pastes were written out. A pasted log of twelve
// lines or more that began with "!" stood in the box as "[Pasted text #1 +32 lines]", with
// no sign of a shell line, and Enter ran every one of its lines in the conversation's
// folder; one that began with a command's name ran that command. It is asked of the text
// as the box shows it now, and what is then carried out has its pastes written out. The
// same for words that come back into the box by themselves (a send that failed, a Stop,
// "Go back", a pane that closed): they went as a message and are one again.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  holdClock,
  lifecycle,
  logged,
  realPane,
  settled,
  storage,
} from './stubs/pane.mjs';
import { OPS } from './stubs/sheet-data.mjs';

await import('../mod/main.js');
const { openSheet } = await import('../mod/sheet.js');
const { SCRIPTED } = await import('../mod/commands.js');

holdClock();

const LOG = [
  "! LaTeX Error: File `foo.sty' not found.",
  ...Array.from({ length: 30 }, (_, i) => `l.${i} of the log`),
  'rm -rf build',
].join('\n');
const NAMED = [
  '/terminal',
  ...Array.from({ length: 14 }, (_, i) => `line ${i}`),
].join('\n');

// The box as the person fills it: each step is one change of its text (a long one in one
// step is a paste).
const types = (v, cx, text) => {
  v.composer.setValue(text);
  v.composer.changed(cx);
};
const enter = async (v, cx) => {
  await v.composer.submit(cx, { person: true });
  await cx.settle();
};
const frame = (v, cx) => {
  v.render(cx);
  cx.elapse(0);
};
const ops = (far, op) => far.asked.filter(a => a.op === op);
// The pane's own commands that were carried out, by name.
const commands = v => {
  const ran = [];
  v.runLocal = async (name, args) => void ran.push([name, args]);
  return ran;
};

test('a long paste that begins with "!" is words for Claude: the box shows no shell line and Enter runs none', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  types(v, cx, LOG);
  assert.equal(v.composer.text(), '[Pasted text #1 +32 lines]');
  assert.equal(v.composer.mode, null);
  assert.equal(v.composer.plain(), true);
  await enter(v, cx);
  assert.deepEqual(ops(far, 'bash'), []);
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    [LOG]
  );
  assert.equal(v.composer.text(), '');
});

test("a paste that begins with the name of one of the pane's commands runs no command", async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const ran = commands(v);
  types(v, cx, NAMED);
  assert.equal(v.composer.text(), '[Pasted text #1 +15 lines]');
  await enter(v, cx);
  assert.deepEqual(ran, []);
  // (With a blank before its "/": no command of Claude Code's either, 7C10 in
  // test/route12-box.test.mjs.)
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    [` ${NAMED}`]
  );
});

test('a "!" line that was typed, with a paste folded into it, is a shell line: the paste goes written out', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const lines = Array.from({ length: 15 }, (_, i) => `echo ${i}`).join('\n');
  types(v, cx, '!');
  types(v, cx, `!${lines}`);
  assert.equal(v.composer.text(), '![Pasted text #1 +15 lines]');
  assert.equal(v.composer.mode, 'bash');
  assert.equal(v.composer.plain(), false);
  await enter(v, cx);
  assert.deepEqual(ops(far, 'user'), []);
  assert.deepEqual(
    ops(far, 'bash').map(a => a.command),
    [lines]
  );
});

test('a command of the pane that was typed takes a paste folded after it, written out', async () => {
  farSide();
  const { v, cx } = await realPane();
  const ran = commands(v);
  const words = Array.from({ length: 15 }, (_, i) => `why ${i}`).join('\n');
  types(v, cx, '/btw ');
  types(v, cx, `/btw ${words}`);
  assert.equal(v.composer.text(), '/btw [Pasted text #1 +15 lines]');
  await enter(v, cx);
  assert.deepEqual(ran, [['btw', words]]);
});

test('a "/" that was typed before a paste names no command by the paste\'s first word', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const ran = commands(v);
  types(v, cx, '/');
  types(v, cx, `/${NAMED.slice(1)}`);
  assert.equal(v.composer.text(), '/[Pasted text #1 +15 lines]');
  await enter(v, cx);
  assert.deepEqual(ran, []);
  // (With a blank before its "/": no command of Claude Code's either, 7C10 in
  // test/route12-box.test.mjs.)
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    [` ${NAMED}`]
  );
});

test('at a card, a paste that begins with "/" is the words of the answer, not a command', async () => {
  const pane = await askingPane();
  const { v, cx } = pane;
  const ran = commands(v);
  pane.draw();
  cx.elapse(1000); // (the card was drawn, and its first moment is over: 26H3)
  types(v, cx, NAMED);
  await enter(v, cx);
  assert.deepEqual(ran, []);
  const [answer] = pane.answers();
  assert.equal(answer?.behavior, 'deny');
  assert.ok(answer.message.includes(NAMED), answer.message);
});

test('the scripted send takes a folded paste for words, and a typed "!" line with one for a shell line', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  types(v, cx, LOG);
  await SCRIPTED.send(v, null, cx);
  await cx.settle();
  await settled();
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    [LOG]
  );
  assert.deepEqual(ops(far, 'bash'), []);
  types(v, cx, '!');
  types(v, cx, `!${LOG}`);
  await SCRIPTED.send(v, null, cx);
  await cx.settle();
  await settled();
  assert.match(v.error, /press Enter in the pane/);
  assert.deepEqual(ops(far, 'bash'), []);
  assert.equal(ops(far, 'user').length, 1);
});

test('"Not sent" gives such a message back as a message: Enter sends the same one again, and runs nothing', async () => {
  const said = { answer: { ok: false, error: 'the socket closed' } };
  const far = farSide({ ops: { user: () => said.answer } });
  const { v, cx } = await realPane();
  const c = v.composer;
  types(v, cx, LOG);
  await enter(v, cx);
  assert.equal(c.error, 'Not sent: the socket closed');
  assert.equal(c.mode, null, 'no shell line in the box');
  assert.equal(c.said(), LOG, 'the words are all there');
  said.answer = { ok: true };
  await enter(v, cx);
  assert.deepEqual(ops(far, 'bash'), []);
  const sent = ops(far, 'user');
  assert.deepEqual(
    sent.map(a => a.text),
    [LOG, LOG]
  );
  assert.equal(
    sent[1].uuid,
    sent[0].uuid,
    'the same message: a daemon that has it takes no second'
  );
  assert.equal(c.text(), '');
});

test("when the log shows a message that came back folded, the box's copy goes", async () => {
  const far = farSide({
    ops: { user: { ok: false, error: 'the socket closed' } },
  });
  const { v, cx } = await realPane();
  types(v, cx, LOG);
  await enter(v, cx);
  assert.equal(v.composer.said(), LOG);
  logged(v, cx, 'u', {
    type: 'user',
    uuid: ops(far, 'user')[0].uuid,
    text: LOG,
    images: [],
    files: [],
  });
  frame(v, cx);
  assert.deepEqual([v.composer.text(), v.composer.error], ['', null]);
  assert.equal(v.composer.pastes.size, 0, 'and the paste behind its token');
});

// What the person typed with a "!" or a command's name, and sent with a file, went as
// words (a shell line and a command take no file). It comes back with its file, and is
// shown as it was typed: nothing of it is folded away.
test('a "!" line that went as words with a file comes back as it was typed: not sent, given back by a Stop, left by a pane that closed', async () => {
  // Not sent.
  const far = farSide({ ops: { user: { ok: false, error: 'the socket closed' } } });
  const one = await realPane();
  one.v.composer.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  types(one.v, one.cx, '!ls');
  await enter(one.v, one.cx);
  assert.deepEqual(ops(far, 'bash'), []);
  assert.deepEqual(ops(far, 'user').map(a => a.text), ['!ls']);
  assert.equal(one.v.composer.text(), '!ls');
  assert.deepEqual(one.v.composer.files.map(f => f.path), ['/w/shot.png']);
  // Given back by a Stop, with its picture.
  const two = await busy();
  logged(two.v, two.cx, 'u', { type: 'user', uuid: 'elsewhere-2', text: '!ls', images: ['/far/shot.png'], files: [] });
  logged(two.v, two.cx, 'c', lifecycle('elsewhere-2', 'cancelled'));
  frame(two.v, two.cx);
  assert.equal(two.c.text(), '!ls');
  assert.equal(two.c.files.length, 1);
  // Left by a pane that closed while it was on its way.
  const keeps = storage();
  try {
    keeps.set('sending:t', JSON.stringify([{ text: '!ls', files: [{ path: '/w/a.txt', there: '/far/a.txt' }] }]));
    farSide();
    for (const { v } of [one, two]) v.session.close();
    const three = await realPane();
    assert.equal(three.v.composer.text(), '!ls');
    assert.equal(three.v.composer.files.length, 1);
  } finally {
    keeps.end();
  }
});

// A pane while Claude works, with nothing waiting: what is queued next is another pane's.
async function busy() {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  v.session.state.queue = [];
  return { far, v, cx, c: v.composer };
}

test('a message a Stop gives back is a message in the box, with what was typed since under it', async () => {
  const { far, v, cx, c } = await busy();
  types(v, cx, 'and one more thing');
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'elsewhere-1',
    text: LOG,
    images: [],
    files: [],
  });
  logged(v, cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  frame(v, cx);
  assert.equal(c.mode, null, 'no shell line in the box');
  assert.equal(c.said(), `${LOG}\nand one more thing`);
  await enter(v, cx);
  assert.deepEqual(ops(far, 'bash'), []);
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    [`${LOG}\nand one more thing`]
  );
});

test('a message that was given back and may have run keeps its line while its words are in the box', async () => {
  const { v, cx, c } = await busy();
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'elsewhere-1',
    text: LOG,
    images: [],
    files: [],
  });
  v.session.state.returned.push({
    uuid: null,
    text: LOG,
    images: [],
    files: [],
    reason: 'gone',
    maybeRan: true,
  });
  v.session.state.queue = [];
  frame(v, cx);
  assert.equal(c.said(), LOG);
  assert.match(v.error, /may have run already/);
  types(v, cx, `${c.text()} and more`);
  assert.match(
    v.error,
    /may have run already/,
    'the line stays with the words'
  );
  types(v, cx, '');
  assert.equal(v.error, null);
});

test('"Go back" puts such a message in the box as a message', async () => {
  const far = farSide({
    ops: { rewind: cmd => (cmd.dry ? OPS.rewind : { ok: true, text: LOG }) },
  });
  const { v, cx } = await realPane();
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'u1',
    text: LOG,
    images: [],
    files: [],
  });
  openSheet(v, 'rewind', { uuid: 'u1', text: LOG }, cx);
  await cx.settle();
  await v.doRewind('conversation', cx);
  await cx.settle();
  const c = v.composer;
  assert.equal(c.said(), LOG);
  assert.equal(c.mode, null, 'no shell line in the box');
  await enter(v, cx);
  assert.deepEqual(ops(far, 'bash'), []);
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    [LOG]
  );
});

test("a message that was on its way when the pane closed is a message in the next pane's box", async () => {
  const keeps = storage();
  try {
    keeps.set('sending:t', JSON.stringify([{ text: LOG, files: [] }]));
    keeps.set('draft:t', 'typed since');
    const far = farSide();
    const { v, cx } = await realPane();
    const c = v.composer;
    assert.equal(c.mode, null, 'no shell line in the box');
    assert.equal(c.said(), `${LOG}\ntyped since`);
    await enter(v, cx);
    assert.deepEqual(ops(far, 'bash'), []);
    assert.deepEqual(
      ops(far, 'user').map(a => a.text),
      [`${LOG}\ntyped since`]
    );
  } finally {
    keeps.end();
  }
});

test('a kept draft is what it was: a "!" line shows as one at once, a folded paste is words', async () => {
  const keeps = storage();
  try {
    keeps.set('draft:t', '!make test');
    farSide();
    const shell = await realPane();
    assert.equal(shell.v.composer.text(), '!make test');
    assert.equal(
      shell.v.composer.mode,
      'bash',
      'the box shows the shell line before any key'
    );
    shell.v.session.close();
    keeps.set('draft:t', '[Pasted text #1 +32 lines]');
    keeps.set('pastes:t', JSON.stringify([[1, LOG]]));
    const far = farSide();
    const { v, cx } = await realPane();
    assert.equal(v.composer.mode, null);
    await enter(v, cx);
    assert.deepEqual(ops(far, 'bash'), []);
    assert.deepEqual(
      ops(far, 'user').map(a => a.text),
      [LOG]
    );
  } finally {
    keeps.end();
  }
});

test('a kept draft that comes late and written out is still what it was', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  // The pane had a paste of its own (pasted and deleted again: gone with its token,
  // keep12-pastes): the kept draft's token is read by the kept paste.
  types(v, cx, Array.from({ length: 12 }, (_, i) => `own ${i}`).join('\n'));
  types(v, cx, '');
  assert.equal(c.pastes.size, 0);
  c.late(
    {
      draft: '[Pasted text #1 +32 lines]',
      pastes: JSON.stringify([[1, LOG]]),
      sending: null,
    },
    cx
  );
  assert.equal(c.said(), LOG);
  assert.equal(c.mode, null, 'a pasted log is no shell line');
  // A "!" line that was typed, with a paste in it, is the shell line it was.
  types(v, cx, '');
  c.late(
    {
      draft: '!cat [Pasted text #1 +32 lines]',
      pastes: JSON.stringify([[1, LOG]]),
      sending: null,
    },
    cx
  );
  assert.equal(c.said(), `!cat ${LOG}`);
  assert.equal(c.mode, 'bash');
});
