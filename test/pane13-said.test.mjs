// tools/test.sh node test/pane13-said.test.mjs
// 8C2: a command of the pane's that Claude Code carries out goes to it as a message
// (main.js `say`: /rename, /color, /output-style, /mcp, /config with words after them).
// Behind a running turn it waits, and a Stop gives it back to the box, where every
// message that comes back is made a message again: it stood there folded into
// "[Pasted text #1 +1 lines]", and Enter sent " /rename new name" to Claude as words. It
// comes back as it was typed. And what comes back is folded only when Enter on it as it
// stands would be carried out here: a message typed with a blank before its "!" went as
// words, and is shown as it is.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { runsTyped, saidHere } = await import('../mod/commands.js');

holdClock();

const types = (v, cx, text) => {
  v.composer.input.text = text;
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
const users = far => far.asked.filter(a => a.op === 'user');

// A pane while Claude works, with nothing waiting.
async function busy(t) {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  v.session.state.queue = [];
  return { far, v, cx, c: v.composer };
}
// The pane's command `line` typed and run while Claude works: it waits in the log, and
// a Stop gives it back.
async function stopped({ far, v, cx }, line) {
  const before = users(far).length;
  types(v, cx, line);
  await enter(v, cx);
  const [sent] = users(far).slice(before);
  assert.equal(sent.text, line, 'sent as typed');
  logged(v, cx, 'u', {
    type: 'user',
    uuid: sent.uuid,
    text: sent.text,
    images: [],
    files: [],
  });
  logged(v, cx, 'c', lifecycle(sent.uuid, 'cancelled'));
  frame(v, cx);
}

test('a /rename that waited and is given back by a Stop is in the box as it was typed, and Enter runs it again', async t => {
  const p = await busy(t);
  const { far, v, cx, c } = p;
  await stopped(p, '/rename new name');
  assert.equal(c.text(), '/rename new name');
  assert.equal(c.pastes.size, 0, 'nothing folded');
  await enter(v, cx);
  assert.deepEqual(
    users(far).map(a => a.text),
    ['/rename new name', '/rename new name'],
    'the command again, not words for Claude with a blank before them'
  );
  assert.equal(c.text(), '');
});

test('…the same for each command the pane sends so', async t => {
  for (const line of [
    '/color red',
    '/output-style Explanatory',
    '/mcp reconnect github',
    '/config theme dark',
  ]) {
    const p = await busy(t);
    await stopped(p, line);
    assert.equal(p.c.text(), line);
    assert.equal(p.c.pastes.size, 0);
  }
});

test('above a draft it is not joined to the words: it is where ↑ brings it back, and a line says so', async t => {
  const p = await busy(t);
  const { far, v, cx, c } = p;
  await stopped(p, '/rename new name');
  // (Taken out again, and a draft typed before the log gives it back a second time.)
  types(v, cx, 'a draft of mine');
  v.session.state.returned.push({
    uuid: null,
    text: '/rename new name',
    images: [],
    files: [],
    reason: 'cancelled',
    maybeRan: false,
  });
  c.takeReturned(cx);
  assert.equal(
    c.text(),
    'a draft of mine',
    'the draft alone: Enter would rename to both'
  );
  assert.equal(c.pastes.size, 0);
  assert.equal(
    v.error,
    '"/rename new name" was not carried out. It is kept: ↑ in an empty box brings it back.'
  );
  types(v, cx, '');
  assert.equal(v.error, null, 'the line goes with the words it stood over');
  c.walkHistory(1, cx);
  await cx.settle();
  assert.equal(c.text(), '/rename new name');
  assert.equal(c.pastes.size, 0);
  await enter(v, cx);
  assert.equal(users(far).at(-1).text, '/rename new name');
});

test('with a message given back beside it: the message is in the box, the command is said', async t => {
  const { v, cx, c } = await busy(t);
  for (const text of [
    '/color red',
    'and look at the tests',
    '/rename new name',
  ])
    v.session.state.returned.push({
      uuid: null,
      text,
      images: [],
      files: [],
      reason: 'cancelled',
      maybeRan: false,
    });
  c.takeReturned(cx);
  assert.equal(c.text(), 'and look at the tests');
  assert.equal(
    v.error,
    '"/color red" and "/rename new name" were not carried out. They are kept: ↑ in an empty box brings them back.'
  );
  types(v, cx, '');
  c.walkHistory(1, cx);
  await cx.settle();
  assert.equal(c.text(), '/rename new name');
  c.walkHistory(1, cx);
  await cx.settle();
  assert.equal(c.text(), '/color red');
});

test('two commands given back to an empty box: the first is in it, the second where ↑ brings it', async t => {
  const { v, cx, c } = await busy(t);
  for (const text of ['/color red', '/rename new name'])
    v.session.state.returned.push({
      uuid: null,
      text,
      images: [],
      files: [],
      reason: 'cancelled',
      maybeRan: false,
    });
  c.takeReturned(cx);
  assert.equal(c.text(), '/color red');
  assert.match(v.error, /^"\/rename new name" was not carried out\./);
});

test('one that may have run (Claude Code was cut off) says so', async t => {
  const { v, cx, c } = await busy(t);
  types(v, cx, 'a draft');
  v.session.state.returned.push({
    uuid: null,
    text: '/rename new name',
    images: [],
    files: [],
    reason: 'gone',
    maybeRan: true,
  });
  c.takeReturned(cx);
  assert.equal(
    v.error,
    '"/rename new name" may have run already: Claude Code was cut off. Wake the conversation to see. It is kept: ↑ in an empty box brings it back.'
  );
});

// (8C5: they came back folded while a blank before a command of the pane was read past,
// and Enter on them as they stood ran the command. It makes words now, as before a "!".)
test('words for Claude that begin as such a command (a paste) went with a blank, and come back shown as they are', async t => {
  const far = farSide({
    ops: { user: { ok: false, error: 'the socket closed' } },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  const pasted = [
    '/rename',
    ...Array.from({ length: 14 }, (_, i) => `line ${i}`),
  ].join('\n');
  types(v, cx, pasted);
  await enter(v, cx);
  const [sent] = users(far);
  assert.equal(
    sent.text,
    ` ${pasted}`,
    'the box sends no message that begins with a command of the pane'
  );
  assert.equal(saidHere(sent.text), false);
  // …and so does such a message that another pane's Stop gives back.
  c.clear(cx);
  v.session.state.returned.push({
    uuid: null,
    text: ` ${pasted}`,
    images: [],
    files: [],
    reason: 'cancelled',
    maybeRan: false,
  });
  c.takeReturned(cx);
  assert.equal(c.text(), ` ${pasted}`);
  assert.equal(c.pastes.size, 0, 'nothing folded');
  const ran = [];
  v.runLocal = async (name, args) => void ran.push([name, args]);
  await enter(v, cx);
  assert.deepEqual(ran, [], 'Enter on them runs no command');
});

test('a message that was typed with a blank before its "!" went as words, and comes back shown as it is', async t => {
  const { far, v, cx, c } = await busy(t);
  types(v, cx, ' !important: look at this');
  await enter(v, cx);
  const [sent] = users(far);
  assert.equal(sent.text, ' !important: look at this', 'words for Claude');
  assert.equal(far.asked.filter(a => a.op === 'bash').length, 0);
  logged(v, cx, 'u', {
    type: 'user',
    uuid: sent.uuid,
    text: sent.text,
    images: [],
    files: [],
  });
  logged(v, cx, 'c', lifecycle(sent.uuid, 'cancelled'));
  frame(v, cx);
  assert.equal(c.text(), ' !important: look at this');
  assert.equal(c.pastes.size, 0, 'nothing folded');
  await enter(v, cx);
  assert.equal(users(far).at(-1).text, ' !important: look at this');
  assert.equal(far.asked.filter(a => a.op === 'bash').length, 0);
});

test('what Enter would carry out here, of a text as it stands in the box', () => {
  assert.equal(runsTyped('!ls'), true);
  assert.equal(runsTyped(' !ls'), false, 'a blank first: words');
  assert.equal(runsTyped('\n!ls'), false);
  assert.equal(runsTyped('/rename x'), true);
  assert.equal(runsTyped(' /rename x'), false, 'a blank first: words (8C5)');
  assert.equal(runsTyped('/compact'), false, "Claude Code's own");
  assert.equal(runsTyped('hello'), false);
  assert.equal(saidHere('/rename x'), true);
  assert.equal(saidHere(' /rename x'), false);
  assert.equal(saidHere('/compact now'), false);
  assert.equal(saidHere('!ls'), false);
});

test('…and Enter agrees: a command of the pane typed with a blank before it goes to Claude as words (8C5)', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const ran = [];
  v.runLocal = async (name, args) => void ran.push([name, args]);
  types(v, cx, ' /rename x');
  await enter(v, cx);
  assert.deepEqual(ran, []);
  assert.deepEqual(users(far).map(m => m.text), [' /rename x']);
});

test('↑ over such a command that ran brings it back as it was typed, not as words for Claude', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, '/rename new name');
  await enter(v, cx);
  const [sent] = users(far);
  logged(v, cx, 'u', {
    type: 'user',
    uuid: sent.uuid,
    text: sent.text,
    images: [],
    files: [],
  });
  logged(v, cx, 'c', lifecycle(sent.uuid, 'started'));
  logged(v, cx, 'c', lifecycle(sent.uuid, 'completed'));
  c.walkHistory(1, cx);
  await cx.settle();
  assert.equal(c.text(), '/rename new name');
  assert.equal(c.pastes.size, 0);
  // …while words that went with a picture and began so are a message still.
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'with-a-picture',
    text: '/model of the shot',
    images: ['/far/shot.png'],
    files: [],
  });
  logged(v, cx, 'c', lifecycle('with-a-picture', 'started'));
  logged(v, cx, 'c', lifecycle('with-a-picture', 'completed'));
  types(v, cx, '');
  c.walkHistory(1, cx);
  await cx.settle();
  assert.equal(c.said(), '/model of the shot');
  assert.match(c.text(), /^\[Pasted text #\d+ \+1 lines\]$/);
});

test('"Go back" to before such a command puts it in the box as it was typed', async t => {
  const { OPS } = await import('./stubs/sheet-data.mjs');
  const { openSheet } = await import('../mod/sheet.js');
  const far = farSide({
    ops: {
      rewind: cmd =>
        cmd.dry ? OPS.rewind : { ok: true, text: '/rename new name' },
    },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'u1',
    text: '/rename new name',
    images: [],
    files: [],
  });
  openSheet(v, 'rewind', { uuid: 'u1', text: '/rename new name' }, cx);
  await cx.settle();
  await v.doRewind('conversation', cx);
  await cx.settle();
  assert.equal(v.composer.text(), '/rename new name');
  assert.equal(v.composer.pastes.size, 0);
  await enter(v, cx);
  assert.deepEqual(
    users(far).map(a => a.text),
    ['/rename new name']
  );
});
