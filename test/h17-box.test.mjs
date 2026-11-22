// tools/test.sh node test/h17-box.test.mjs
// The box, pass 17.
// 17H6: Enter on a "!" line with a file under a card says "…Take the file off to run the
// line". The file taken off, the line stood on: under a card the log says nothing, and
// only the log's next word asked whether the line still held.
// 17H7: on a Mac an Enter waits for the paste's read (r16-paste). The card that stood at
// the Enter went in that wait, answered in another pane or taken back: with none behind
// it the words went to Claude as a message; with one behind, the line said that one
// "arrived after you pressed Enter", and it stood there before. An Enter pressed while a
// card stood is for that card: gone after the wait, nothing is sent or answered, the
// words stay, and the line says what is so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock, letGo } from './stubs/pane.mjs';
import { click, ids } from './stubs/tree.mjs';

await import('../mod/main.js');

holdClock();

const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
  letGo(c.v, cx, 'enter');
};

// -- 17H6 -----------------------------------------------------------------------------------------

const FILE_LINE =
  'Not sent: a "!" line with a file attached is no shell command, and no answer to what Claude asks. Take the file off to run the line.';

// A permission card waiting, "!git status" and a file in the box, Enter pressed.
async function shellAndFile() {
  const pane = await askingPane({
    far: { ops: { bash: { ok: true }, respond: { ok: true } } },
  });
  const { v, cx } = pane;
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  pane.draw();
  cx.elapse(3000);
  keys(c, '!git status');
  c.attach('/w/a.txt', cx);
  pane.draw();
  await enter(c, cx);
  assert.equal(v.error, FILE_LINE);
  assert.equal(c.text(), '!git status');
  return pane;
}

test('17H6: the file taken off by its chip: "Take the file off to run the line" goes at once, with no word of the log', async () => {
  const pane = await shellAndFile();
  const { v, cx } = pane;
  const c = v.composer;
  const chip = `${v.key}-chip-x-${c.files[0].id}`;
  assert.ok(ids(pane.draw()).includes(chip), 'the file has its chip');
  await click(pane.draw(), chip, cx);
  await cx.settle();
  assert.equal(c.files.length, 0);
  assert.equal(v.error, null);
  assert.equal(c.text(), '!git status', 'the line is as it was');
  assert.equal(v.session.state.asks.length, 1, 'the card waits on');
  // …and Enter now runs it, as the line said.
  await enter(c, cx);
  assert.deepEqual(
    pane.side.asked.filter(a => a.op === 'bash').map(a => a.command),
    ['git status']
  );
  assert.deepEqual(pane.answers(), []);
  v.session.close?.();
});

test('17H6: one of two files taken off: the line still holds, and stays', async () => {
  const pane = await shellAndFile();
  const { v, cx } = pane;
  const c = v.composer;
  c.attach('/w/b.txt', cx);
  c.detach(c.files[0].id, cx);
  await cx.settle();
  assert.equal(c.files.length, 1);
  assert.equal(v.error, FILE_LINE);
  c.detach(c.files[0].id, cx);
  assert.equal(v.error, null);
  v.session.close?.();
});

test('17H6: a line that speaks of something else is not taken away with a file', async () => {
  const pane = await shellAndFile();
  const { v, cx } = pane;
  const c = v.composer;
  v.errorWhile('Something that still holds', () => true);
  c.detach(c.files[0].id, cx);
  assert.equal(v.error, 'Something that still holds');
  v.session.close?.();
});
