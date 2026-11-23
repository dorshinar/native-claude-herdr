// tools/test.sh node test/keys7-paste.test.mjs
// A paste on a Mac waits for a script to read the clipboard (copied files and pictures
// are attached, anything else is text), and nothing waited for the paste: "fix this
// error: ⌘V ⏎" sent the words without it, and the pasted text then landed in the emptied
// box; letters typed meanwhile ended up before it. The paste under way is the composer's
// now: a send waits for it, and the text goes in where the cursor was at the key.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { onMac as paneOnMac } from './stubs/mac.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { keysOn } = await import('../mod/commands.js');

holdClock();

const ERROR = 'TypeError: x is undefined';

// A pane on a Mac whose clipboard script answers when the test lets it (`answer(stdout)`,
// one call for each run of the script, oldest first), or fails (`answer(new Error(…))`):
// stubs/mac.mjs. Its Enter goes down and is not let go here.
async function onMac(t) {
  const mac = await paneOnMac(t);
  const far = mac.side;
  return Object.assign(mac, {
    far,
    enter: mac.enterDown,
    sent: () => far.asked.filter(a => a.op === 'user').map(a => a.text),
  });
}

test('a send waits for the paste that is under way: the message goes with the pasted text', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.setText('fix this error: ', cx);
  await mac.paste(ERROR);
  assert.equal(mac.runs.length, 1, 'the clipboard script was started');
  assert.equal(c.text(), 'fix this error: ', 'and has not answered yet');
  await mac.enter();
  assert.deepEqual(mac.sent(), [], 'Enter waits for the paste');
  await mac.answer();
  assert.deepEqual(mac.sent(), [`fix this error: ${ERROR}`]);
  assert.equal(c.text(), '', 'nothing landed in the emptied box');
  // The cursor in the middle of the text: the line break of that Enter is no part of
  // what goes. (Enter was let go, and is pressed anew.)
  cx.elapse(2500);
  c.setText('fix  now', cx, 4);
  await mac.paste('this');
  await mac.enter();
  await mac.answer();
  assert.equal(mac.sent()[1], 'fix this now');
});

test('the pasted text goes in where the cursor was at the key: what was typed meanwhile comes after it', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.setText('see: ', cx);
  await mac.paste(ERROR);
  mac.type(' ok');
  assert.equal(c.text(), 'see:  ok');
  await mac.answer();
  assert.equal(c.text(), `see: ${ERROR} ok`);
  assert.equal(
    c.input.selected_range().start,
    c.text().length,
    'the cursor stays after what was typed'
  );
  // In the middle of a text, too.
  c.setText('before after', cx, 7);
  await mac.paste('X');
  mac.type('yz');
  await mac.answer();
  assert.equal(c.text(), 'before Xyzafter');
  assert.equal(c.input.selected_range().start, 'before Xyz'.length);
});

test('two pastes one after the other land in the order of their keys', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.setText('> ', cx);
  await mac.paste('one ');
  await mac.paste('two');
  assert.equal(mac.runs.length, 1, "the second's script waits for the first paste to land");
  await mac.answer();
  await mac.answer();
  assert.equal(c.text(), '> one two');
  assert.equal(c.pasting, null, 'none is under way any more');
});

test('a long text pasted while letters were typed is folded where the key found the cursor', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  const long = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
  c.setText('log: ', cx);
  await mac.paste(long);
  mac.type('!');
  await mac.answer();
  assert.match(c.text(), /^log: \[Pasted text #1 \+\d+ lines\]!$/);
  assert.equal(c.said(), `log: ${long}!`);
});

test('copied files are attached, not pasted as their names; a send that waited goes after that', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  const attached = [];
  // (Attached in fact: an Enter that waited goes only where its paste brought something.)
  const attach = c.attach.bind(c);
  c.attach = (path, cx) => {
    attached.push(path);
    attach(path, cx);
  };
  c.setText('look', cx);
  await mac.paste('notes.txt');
  await mac.enter();
  assert.deepEqual(mac.sent(), []);
  await mac.answer('file\t/Users/x/notes.txt\n');
  assert.deepEqual(attached, ['/Users/x/notes.txt']);
  assert.deepEqual(mac.sent(), ['look']);
});

test('a clipboard script that fails leaves the text pasted and no send waiting for ever', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.setText('a ', cx);
  await mac.paste('b');
  await mac.enter();
  await mac.answer(new Error('osascript: not allowed'));
  assert.deepEqual(mac.sent(), ['a b']);
  assert.equal(c.pasting, null);
});

test('where no script is asked (not a Mac) the text is in the box before the key handler returns', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  c.input.focus();
  c.setText('fix: ', cx);
  cx.read_from_clipboard = () => ERROR;
  // (On the pane itself: in the box the kit's own paste does it.)
  keysOn('pane', 'linux')
    .find(k => k.keystroke === 'ctrl-v')
    .run(v, cx);
  assert.equal(c.text(), `fix: ${ERROR}`);
  assert.equal(c.pasting, null);
});
