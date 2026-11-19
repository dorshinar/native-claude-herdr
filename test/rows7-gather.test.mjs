// tools/test.sh node
// An answer that is being written was drawn whole at every piece that came: 3,000 to
// 4,000 calls of the kit a drawing at 10 KB, ten to nineteen times a second. A row with
// steps is told once for what the log brings within a moment (mod/rowviews.js `gather`,
// test/rows5b-gather.test.mjs); so is now a row without steps whose last drawing was a
// heavy one, for a tenth of a second: half the drawings, the newest words a tenth of a
// second late at most, and the last piece always drawn.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, code, pieces } from './stubs/heavy.mjs';
import { stateOf } from './stubs/views.mjs';

const draws = (d, row) => stateOf(d.v.rows.views.get(row).entity).draws;
const para = n =>
  `Paragraph ${n}: ${'the quick brown fox jumps over the lazy dog and goes on. '.repeat(4)}\n\n`;
// An answer of about `kb` KB, every fourth part a fenced block of six lines.
function textOf(kb) {
  let text = '';
  for (let n = 0; text.length < kb * 1000; n += 1)
    text +=
      n % 4 === 3
        ? `\`\`\`ts\n${code(6, `p${n}`).join('\n')}\n\`\`\`\n\n`
        : para(n);
  return text;
}
function writing(kb) {
  const row = {
    id: 'writing',
    kind: 'text',
    rev: 1,
    streaming: true,
    text: textOf(kb),
  };
  const d = drive([...conversation(4), row]);
  d.state.run.state = 'running';
  d.draw();
  d.run(500);
  return { d, row };
}
// A piece more of the answer arrives.
function piece(d, row, word) {
  row.text += ` ${word}`;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
}
const shows = (d, row, word) =>
  pieces(callsOf(d, row)).includes(word) ||
  callsOf(d, row).some(
    ([name, args]) => name === 'markdown' && String(args[1]).includes(word)
  );

test('an answer of 10 KB that is being written: fifteen pieces in a second are about half as many drawings, and the last piece is drawn', () => {
  const { d, row } = writing(10);
  // (What its drawing takes: over 2,000 calls.)
  assert.ok(
    callsOf(d, row).length > 2000,
    `${callsOf(d, row).length} calls a drawing`
  );
  const before = draws(d, row);
  for (let n = 0; n < 15; n += 1) {
    piece(d, row, `word${n}`);
    d.run(66);
  }
  const during = draws(d, row) - before;
  // (One for each piece: 15.)
  assert.ok(
    during >= 6 && during <= 9,
    `${during} drawings for fifteen pieces`
  );
  // Nothing more comes: the last piece shows a tenth of a second later at most.
  d.run(100);
  assert.ok(shows(d, row, 'word14'), 'the last piece is drawn');
  const after = draws(d, row);
  d.run(2000);
  assert.equal(draws(d, row), after, 'and then nothing more is');
});

test('…the newest words are never more than a tenth of a second behind', () => {
  const { d, row } = writing(10);
  for (let n = 0; n < 12; n += 1) {
    piece(d, row, `word${n}`);
    d.run(100);
    assert.ok(
      shows(d, row, `word${n}`),
      `piece ${n} shows 100 ms after it came`
    );
  }
});

test('pieces that keep coming do not put the drawing off: it is drawn ten times a second while they do', () => {
  const { d, row } = writing(10);
  const before = draws(d, row);
  // A piece every 30 ms for three seconds.
  for (let n = 0; n < 100; n += 1) {
    piece(d, row, `w${n}`);
    d.run(30);
  }
  const drawn = draws(d, row) - before;
  assert.ok(
    drawn >= 22 && drawn <= 31,
    `${drawn} drawings in three seconds of pieces`
  );
});

test('a short answer is drawn at every piece, as before', () => {
  const { d, row } = writing(2);
  assert.ok(
    callsOf(d, row).length < 2000,
    `${callsOf(d, row).length} calls a drawing`
  );
  const before = draws(d, row);
  for (let n = 0; n < 15; n += 1) {
    piece(d, row, `word${n}`);
    d.run(66);
  }
  assert.equal(draws(d, row) - before, 15);
});

test('what the person does in a heavy answer is drawn at once, whatever the row waits for', () => {
  const { d, row } = writing(10);
  piece(d, row, 'late');
  const before = draws(d, row);
  // "Source"… no: a fold of one of its blocks is clicked while the row waits.
  const block = `${d.v.key}-md-${row.id}-3`;
  d.v.open.set(`${block}:all`, 1);
  d.v.userScrolled();
  d.draw();
  assert.equal(draws(d, row), before + 1, 'drawn now');
  assert.ok(shows(d, row, 'late'), 'with what came');
});
