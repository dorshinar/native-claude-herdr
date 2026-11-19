// tools/test.sh node
// What a search found is text from the network: a result's name and its address are drawn
// with every character that does not show, or that turns the ones after it around,
// written out (format.js `unhidden`), as a card's address is. The address is what a click
// opens: "https://example.org/\u202Egpj.exe" must not read as "exe.jpg".
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const search = results => ({
  id: 'tool:ws',
  kind: 'tool',
  toolId: 'ws',
  name: 'WebSearch',
  rev: 1,
  state: 'done',
  input: { query: 'numbers' },
  result: {
    content: 'results',
    structured: { query: 'numbers', results: [{ content: results }, 'Said.'] },
  },
});
const words = (d, row) =>
  stateOf(d.v.rows.views.get(row).entity).calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );

function shown(results) {
  const row = search(results);
  const d = drive([...conversation(6), row]);
  d.v.open.set(`${d.v.key}-tool-${row.id}`, true);
  d.v.userScrolled();
  d.draw();
  return { d, row };
}

test("links: a result's address is drawn with a character that turns text around written out, and the click opens the address as it is", () => {
  const url = 'https://example.org/\u202Egpj.exe';
  const { d, row } = shown([{ title: 'A picture', url }]);
  const drawn = words(d, row);
  assert.equal(
    drawn.includes(url),
    false,
    'the address is not drawn as it came'
  );
  assert.ok(
    drawn.includes('https://example.org/\\u{202E}gpj.exe'),
    `the turn is written out: ${drawn.filter(w => w.includes('example.org'))}`
  );
  const opened = [];
  d.cx.open_url = to => opened.push(to);
  d.click(`tool-${row.id}-link-0`);
  assert.deepEqual(opened.length, 1, 'the click still opens it');
});

test("links: a result's name is drawn with characters that do not show written out", () => {
  const title = 'Trusted\u200B site\u2066 of\u00AD note';
  const { d, row } = shown([{ title, url: 'https://example.org/' }]);
  const drawn = words(d, row);
  assert.equal(
    drawn.includes(title),
    false,
    'the name is not drawn as it came'
  );
  assert.ok(
    drawn.includes('Trusted\\u{200B} site\\u{2066} of\\u{AD} note'),
    `each is written out: ${drawn.filter(w => w.includes('Trusted'))}`
  );
});

test('links: a name and an address of plain characters are drawn as they are', () => {
  const { d, row } = shown([
    { title: 'Résumé — naïve ✓', url: 'https://example.org/a?b=c#d' },
  ]);
  const drawn = words(d, row);
  assert.ok(drawn.includes('Résumé — naïve ✓'));
  assert.ok(drawn.includes('https://example.org/a?b=c#d'));
});
