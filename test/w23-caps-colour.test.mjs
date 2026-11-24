// tools/test.sh node test/w23-caps-colour.test.mjs
// 23T5: rowparts.js `CAPS.colourChars` (what one drawing of a row gives the colourer to
// read) was held by a text thirty times too long: the cap moved by one lived. A fence of
// exactly that many characters keeps its colours; one character more and it is plain.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, words } from './stubs/heavy.mjs';

const { CAPS } = await import('../mod/rowparts.js');

// A fence of twenty lines of code, `chars` characters in all (its line breaks too).
function fence(chars) {
  const lines = Array.from({ length: 20 }, (_, i) => `const v${i} = ${i}; // `);
  const room = chars - 19 - lines.reduce((sum, line) => sum + line.length, 0);
  const each = Math.floor(room / 20);
  const code = lines
    .map((line, i) => line + 'x'.repeat(i === 19 ? room - 19 * each : each))
    .join('\n');
  assert.equal(code.length, chars);
  return {
    code,
    row: {
      id: 'mm',
      kind: 'text',
      rev: 1,
      text: `Here:\n\n\`\`\`js\n${code}\n\`\`\`\n`,
    },
  };
}
// Whether the row's drawing coloured the fence: "const" is a piece of its own then; a
// plain line is one piece.
function coloured({ code, row }) {
  const d = drive([...conversation(3), row]);
  d.draw();
  d.run(500);
  const said = words(callsOf(d, row));
  const first = code.split('\n')[0];
  const pieces = said.filter(word => word === 'const').length;
  const whole = said.includes(first);
  assert.notEqual(pieces > 0, whole, 'the line is drawn one way or the other');
  return pieces > 0;
}

test('23T5: a fence of exactly as many characters as the colourer is given keeps its colours; one more is plain', () => {
  assert.equal(CAPS.colourChars, 16000);
  assert.equal(coloured(fence(16000)), true, '16,000 characters');
  assert.equal(coloured(fence(16001)), false, '16,001 characters');
  assert.equal(coloured(fence(2000)), true, 'a short one, as ever');
});
