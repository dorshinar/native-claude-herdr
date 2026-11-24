// tools/test.sh node test/bang25-box.test.mjs
// A shell line's "!" is the mark beside the box's field, not a character in it
// (composer.js `bang`, `text`, `swallow`, `unbang`), as in Claude Code's own box: typed
// first it goes there, Backspace or Esc in a shell line with nothing typed leaves it.
// The box's text has the "!" as its first character all the same, and everything that
// reads the box goes by the text: here both are looked at, the field and the text.
// The person's keys are the kit's: a text into the field at its cursor, then the
// field's own word of the change.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, storage } from './stubs/pane.mjs';
import { elements, given } from './stubs/tree.mjs';

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

const NO_ANSWER = { ok: false, error: 'no answer (sending)' };
const LONG = Array.from({ length: 32 }, (_, i) => `line ${i}`).join('\n');

// A key of the person's, or his paste where the field pastes by itself: the kit puts
// the text in at the cursor and says so.
const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
// The cursor where a click or an arrow put it, in the field's own places.
const cursor = (c, start, end = start) =>
  c.input.set_selected_range({ start, end });
// Backspace as the field itself takes it: the character before the cursor goes.
const backspace = c => {
  const at = c.input.selected_range().start;
  cursor(c, at - 1, at);
  keys(c, '');
};
// The field's Enter: its line break, then its word of it.
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
};
const send = async (c, cx) => {
  await c.submit(cx, { person: true });
  await cx.settle();
};
const ops = (far, op) => far.asked.filter(a => a.op === op);
const stands = (c, field, text, mode, what) => {
  assert.equal(c.input.value(), field, `${what}: the field`);
  assert.equal(c.text(), text, `${what}: the text`);
  assert.equal(c.bang, text.startsWith('!'), `${what}: the mark`);
  assert.equal(c.mode, mode, `${what}: the mode`);
};
// The wrapper of the field that is in the Backspace's context while a shell line is
// empty: its contexts, and what its action does.
const wrapper = v => {
  const el = elements(v.composer.render(v.t)).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-field-bang`)
  );
  const of = name => el.calls.filter(([n]) => n === name).map(([, a]) => a);
  return {
    contexts: of('key_context').map(a => a[0]),
    action: of('on_action').find(([name]) => name === 'my_claude_unbang')?.[1],
  };
};
// An action dispatched to its handler: how often it handed the key on (never: see below).
const dispatch = (handler, cx) => {
  let went = 0;
  cx.propagate = () => {
    went += 1;
  };
  handler({}, cx);
  return went;
};
async function pane(t, far = {}) {
  const side = farSide({
    ops: { user: { ok: true }, bash: { ok: true } },
    ...far,
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.composer.input.focus();
  return { far: side, v, cx, c: v.composer };
}

test('"!" typed into an empty box is the mark, not a character of the field; Enter runs what is behind it, and the box is one for words again', async t => {
  const { far, cx, c } = await pane(t);
  keys(c, '!');
  stands(c, '', '!', 'bash', 'the "!"');
  keys(c, 'l');
  keys(c, 's');
  stands(c, 'ls', '!ls', 'bash', 'the line');
  await enter(c, cx);
  assert.deepEqual(
    ops(far, 'bash').map(a => a.command),
    ['ls']
  );
  assert.deepEqual(ops(far, 'user'), []);
  stands(c, '', '', null, 'after Enter');
  // The next line is words, and a "!" typed first a shell line again.
  keys(c, 'hi');
  stands(c, 'hi', 'hi', null, 'words');
});

test('"!" typed at the start of words makes a shell line of them, the cursor before them; anywhere else it is a character', async t => {
  const { cx, c } = await pane(t);
  keys(c, 'ls');
  cursor(c, 0);
  keys(c, '!');
  stands(c, 'ls', '!ls', 'bash', 'typed first');
  assert.deepEqual(c.input.selected_range(), { start: 0, end: 0 });
  assert.deepEqual(c.typed, ['ls', '!ls'], 'one change of his, read as one');
  c.setText('', cx);
  keys(c, 'ls');
  keys(c, '!');
  stands(c, 'ls!', 'ls!', null, 'typed last');
  cursor(c, 1);
  keys(c, '!');
  stands(c, 'l!s!', 'l!s!', null, 'typed inside');
});

test('a second "!" typed first in a shell line is a character of the command', async t => {
  const { far, cx, c } = await pane(t);
  keys(c, '!');
  keys(c, '!');
  keys(c, 'ls');
  stands(c, '!ls', '!!ls', 'bash', 'two of them');
  await send(c, cx);
  assert.deepEqual(
    ops(far, 'bash').map(a => a.command),
    ['!ls']
  );
  stands(c, '', '', null, 'after it went');
});

test('Backspace in a shell line with nothing typed leaves it; with something typed the key is the field’s, and one that comes by the binding late deletes as the field does', async t => {
  const { v, cx, c } = await pane(t);
  assert.deepEqual(wrapper(v).contexts, [], 'a box for words');
  keys(c, '!');
  const empty = wrapper(v);
  assert.deepEqual(empty.contexts, ['MyClaudeBang']);
  // (Typing in a shell line draws nothing again but for this: the first character
  // typed takes the context off, the last one deleted puts it on.)
  let frames = cx.notified;
  keys(c, 'l');
  assert.ok(cx.notified > frames, 'a frame for the first character');
  assert.deepEqual(wrapper(v).contexts, [], 'something is typed');
  assert.equal(c.unbang(cx), false);
  stands(c, 'l', '!l', 'bash', 'not left');
  frames = cx.notified;
  backspace(c);
  assert.ok(cx.notified > frames, 'a frame for the last one deleted');
  stands(c, '', '!', 'bash', 'the field’s own Backspace');
  // A Backspace that still comes by the binding of a frame ago, with something typed
  // since: it deletes what the field would have, and hands the key on to nobody (an
  // action handed on is a command the app does not know: "my_claude_unbang failed").
  keys(c, 'ls 🙂');
  assert.equal(dispatch(empty.action, cx), 0);
  stands(c, 'ls ', '!ls ', 'bash', 'the character before the cursor, whole');
  cursor(c, 0, 2);
  assert.equal(dispatch(empty.action, cx), 0);
  stands(c, ' ', '! ', 'bash', 'what was selected');
  cursor(c, 0);
  assert.equal(dispatch(empty.action, cx), 0);
  stands(c, ' ', '! ', 'bash', 'nothing before the cursor');
  cursor(c, 1);
  assert.equal(dispatch(empty.action, cx), 0);
  stands(c, '', '!', 'bash', 'the last one');
  const before = cx.notified;
  assert.equal(dispatch(wrapper(v).action, cx), 0, 'taken');
  stands(c, '', '', null, 'left');
  assert.ok(cx.notified > before, 'drawn again');
  assert.deepEqual(c.typed, ['!', '']);
  assert.deepEqual(wrapper(v).contexts, []);
  assert.equal(c.unbang(cx), false, 'no shell line to leave');
  // While earlier prompts are looked through, their field stands in the box's place.
  keys(c, '!');
  c.openSearch(cx);
  assert.deepEqual(wrapper(v).contexts, []);
});

test('Enter in a shell line with nothing typed sends nothing and runs nothing: the line stays', async t => {
  const { far, v, cx, c } = await pane(t);
  keys(c, '!');
  await enter(c, cx);
  assert.deepEqual(far.asked.filter(a => a.op === 'user' || a.op === 'bash'), []);
  stands(c, '', '!', 'bash', 'a shell line still');
  cx.elapse(80);
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key: 'enter', modifiers: {} }, cx);
  cx.elapse(1500);
  keys(c, 'ls');
  await enter(c, cx);
  assert.deepEqual(
    ops(far, 'bash').map(a => a.command),
    ['ls']
  );
});

test('15C1: a "!" with a blank before it is words, and goes to Claude; blanks behind the mark are still no command', async t => {
  for (const text of [' !', '\t!', '  !  ']) {
    const { far, cx, c } = await pane(t);
    keys(c, text);
    assert.equal(c.bang, false, JSON.stringify(text));
    await send(c, cx);
    assert.deepEqual(
      ops(far, 'user').map(a => a.text),
      [text.trimEnd()],
      JSON.stringify(text)
    );
  }
  for (const text of ['!', '! ', '!  \t']) {
    const { far, cx, c } = await pane(t);
    keys(c, text);
    await send(c, cx);
    assert.deepEqual(far.asked.filter(a => a.op === 'user' || a.op === 'bash'), [], JSON.stringify(text));
    assert.equal(c.bang, true);
  }
});

test('Esc in a shell line with nothing typed leaves it and stops nothing; with something typed it does what it did', async t => {
  const { v, cx, c } = await pane(t);
  const did = [];
  v.escape = () => did.push('escape');
  keys(c, '!');
  c.escape(cx);
  stands(c, '', '', null, 'left');
  assert.deepEqual(did, []);
  keys(c, '!');
  keys(c, 'ls');
  c.escape(cx);
  stands(c, 'ls', '!ls', 'bash', 'not left');
  assert.deepEqual(did, ['escape']);
});

test('the cursor: one further on in the text than in the field, where the mark stands', async t => {
  const { cx, c } = await pane(t);
  c.setText('!make test', cx, 3);
  stands(c, 'make test', '!make test', 'bash', 'set');
  assert.deepEqual(c.input.selected_range(), { start: 2, end: 2 });
  assert.deepEqual(c.range(), { start: 3, end: 3 });
  cursor(c, 0, 4);
  assert.deepEqual(c.range(), { start: 1, end: 5 });
  // (No place of the field is before the mark.)
  c.setRange({ start: 0, end: 0 });
  assert.deepEqual(c.input.selected_range(), { start: 0, end: 0 });
  assert.deepEqual(c.range(), { start: 1, end: 1 });
  // Words: the same in both.
  c.setText('make test', cx, 3);
  assert.deepEqual(c.input.selected_range(), { start: 3, end: 3 });
  assert.deepEqual(c.range(), { start: 3, end: 3 });
  // A key typed at the cursor of a shell line is read where it was typed.
  c.setText('!make test', cx, 5);
  keys(c, '@');
  assert.equal(c.text(), '!make@ test');
  assert.deepEqual(c.range(), { start: 6, end: 6 });
});

test('a kept draft "!make test" is a shell line at the pane’s start, and is kept as one again', async t => {
  farSide({});
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', '!make test');
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  stands(c, 'make test', '!make test', 'bash', 'at the start');
  assert.deepEqual(c.input.selected_range(), { start: 9, end: 9 });
  keys(c, ' -k');
  stands(c, 'make test -k', '!make test -k', 'bash', 'typed on');
  cx.elapse(1500);
  c.saveDraft();
  assert.equal(keeps.get('draft:t'), '!make test -k');
  // A lone "!" that was kept: an empty shell line, with its way out.
  keeps.set('draft:t', '!');
  v.session.close();
  const second = await realPane();
  t.after(() => second.v.session.close());
  stands(second.v.composer, '', '!', 'bash', 'a lone "!"');
  assert.deepEqual(wrapper(second.v).contexts, ['MyClaudeBang']);
});

test('a "!" line that ↑ brings back is a shell line with its mark, and ↓ past it a box for words', async t => {
  const { far, cx, c } = await pane(t);
  c.prompts = ['!git status', 'what changed'];
  c.walkHistory(1, cx);
  stands(c, 'git status', '!git status', 'bash', '↑');
  assert.deepEqual(c.range(), { start: 11, end: 11 });
  c.walkHistory(1, cx);
  stands(c, 'what changed', 'what changed', null, '↑ again');
  c.walkHistory(-1, cx);
  stands(c, 'git status', '!git status', 'bash', '↓');
  c.walkHistory(-1, cx);
  stands(c, '', '', null, '↓ past the newest');
  c.walkHistory(1, cx);
  await send(c, cx);
  assert.deepEqual(
    ops(far, 'bash').map(a => a.command),
    ['git status']
  );
});

test('a "!" line whose send got no answer comes back into the empty box as a shell line with its mark', async t => {
  const { far, v, cx, c } = await pane(t, { ops: { bash: NO_ANSWER } });
  keys(c, '!');
  keys(c, 'make test');
  await enter(c, cx);
  assert.equal(ops(far, 'bash').length, 1);
  assert.match(c.error ?? v.error ?? '', /^Not run/);
  stands(c, 'make test', '!make test', 'bash', 'back');
});

test('a short paste that begins with "!" into an empty box is a shell line; a long one is a token, and words', async t => {
  const { cx, c } = await pane(t);
  await c.paste(cx, '!ls -la');
  stands(c, 'ls -la', '!ls -la', 'bash', 'short');
  assert.deepEqual(c.input.selected_range(), { start: 6, end: 6 });
  c.setText('', cx);
  await c.paste(cx, `!${LONG}`);
  stands(
    c,
    '[Pasted text #1 +32 lines]',
    '[Pasted text #1 +32 lines]',
    null,
    'long'
  );
  // Pasted behind a "!" he typed, it is that line's.
  c.clearText(cx);
  keys(c, '!');
  await c.paste(cx, LONG);
  stands(
    c,
    '[Pasted text #2 +32 lines]',
    '![Pasted text #2 +32 lines]',
    'bash',
    'behind a "!"'
  );
});

// The clipboard is still being read: a paste keyed now lands behind it.
function keyed(c, cx, text) {
  let land;
  const read = new Promise(resolve => (land = resolve)).then(() => {
    if (c.pasting === read) c.pasting = null;
  });
  c.pasting = read;
  return { land, done: c.paste(cx, text) };
}

test('a paste under way lands where its key found the cursor in a shell line, whatever was typed since', async t => {
  const { cx, c } = await pane(t);
  keys(c, '!');
  keys(c, 'make');
  const paste = keyed(c, cx, ' -j8');
  keys(c, ' test');
  paste.land();
  await paste.done;
  stands(c, 'make -j8 test', '!make -j8 test', 'bash', 'landed');
  assert.deepEqual(
    c.range(),
    { start: 14, end: 14 },
    'the cursor stays with what he typed'
  );
});

test('a paste keyed into the empty box lands before a "!" typed since: words, as when the "!" was a character', async t => {
  const { cx, c } = await pane(t);
  const paste = keyed(c, cx, 'make: *** Error 2');
  keys(c, '!');
  stands(c, '', '!', 'bash', 'typed since');
  paste.land();
  await paste.done;
  stands(c, 'make: *** Error 2!', 'make: *** Error 2!', null, 'landed');
  assert.deepEqual(c.range(), { start: 18, end: 18 });
});

test('a text the pane puts in at the very start of a shell line goes before its "!", and the box is words', async t => {
  const { cx, c } = await pane(t);
  c.setText('!ls', cx);
  c.put({ start: 0, end: 0 }, 'run ', cx);
  stands(c, 'run !ls', 'run !ls', null, 'before the "!"');
  assert.deepEqual(c.typed, ['run !ls', 'run !ls']);
  // In the place of the "!" itself; and behind it, where the field takes it as ever.
  c.setText('!ls', cx);
  c.put({ start: 0, end: 1 }, '', cx);
  stands(c, 'ls', 'ls', null, 'the "!" replaced');
  c.setText('!ls', cx);
  c.put({ start: 1, end: 1 }, 'time ', cx);
  stands(c, 'time ls', '!time ls', 'bash', 'behind it');
  // One that begins with "!" at the start of words: a shell line of them.
  c.setText('ls', cx);
  c.put({ start: 0, end: 0 }, '!', cx);
  stands(c, 'ls', '!ls', 'bash', 'a "!" put first');
});

test('the box’s rule through the mark: a message that comes back above a shell line makes words of it, a "!" line above words is a token', async t => {
  const { far, cx, c } = await pane(t);
  keys(c, '!');
  keys(c, 'make test');
  cursor(c, 4);
  c.above([{ uuid: 'M-1', text: 'look at the failing test' }], cx);
  stands(
    c,
    'look at the failing test\n!make test',
    'look at the failing test\n!make test',
    null,
    'a message above'
  );
  // (The cursor stays where it was in his words: behind "make".)
  assert.deepEqual(c.range(), { start: 30, end: 30 });
  await send(c, cx);
  assert.deepEqual(ops(far, 'bash'), []);
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    ['look at the failing test\n!make test']
  );
  // A "!" line that comes back above words he typed since: a token, never the mark.
  keys(c, 'and then tell me');
  c.above([{ uuid: 'L-1', text: '!rm -rf build', line: true }], cx);
  assert.equal(c.bang, false);
  assert.equal(c.mode, null);
  assert.equal(c.input.value(), c.text());
  assert.match(c.text(), /^\[Pasted text #\d+ \+1 lines\]\nand then tell me$/);
});

test('14H1 through the mark: the copy cut from above "!important…" leaves it a character of the field under an empty line; without that line it is a shell line', async t => {
  let fail = true;
  const { far, v, cx, c } = await pane(t, {
    ops: { user: () => (fail ? NO_ANSWER : { ok: true }), bash: { ok: true } },
  });
  const under = '!important: the build dir is what rm -rf build broke';
  keys(c, 'look at the failing test');
  await send(c, cx);
  assert.match(c.error, /^Not sent/);
  const { uuid } = ops(far, 'user')[0];
  keys(c, `\n${under}`);
  assert.ok(c.copyOf(uuid), 'the copy has its mark');
  const st = v.session.state;
  apply(st, {
    s: st.seq + 1,
    t: Date.now(),
    k: 'u',
    d: {
      type: 'user',
      uuid,
      text: 'look at the failing test',
      images: [],
      files: [],
    },
  });
  v.session.settle();
  v.changed(cx);
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  stands(c, `\n${under}`, `\n${under}`, null, 'cut');
  fail = false;
  const before = far.asked.length;
  await send(c, cx);
  assert.deepEqual(
    far.asked.slice(before).map(a => a.op),
    ['user']
  );
  // He takes the empty line out himself: his line is the box's first, a shell line.
  c.setText(`\n${under}`, cx);
  cursor(c, 1);
  backspace(c);
  stands(c, under.slice(1), under, 'bash', 'the empty line taken out');
  assert.deepEqual(c.input.selected_range(), { start: 0, end: 0 });
});
