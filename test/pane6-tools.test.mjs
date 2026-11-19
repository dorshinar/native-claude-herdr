// tools/test.sh node
// What a search answers Claude in words, where that is all the pane has of it (read back:
// the result that came in a later turn; an agent's step): the hits are in it as one line
// of JSON, "Links: […]". They are drawn as the links they are, not as that line.
import assert from 'node:assert/strict';
import test from 'node:test';

const { bodyParts } = await import('../mod/rowparts.js');
const { describe } = await import('../mod/tools.js');

const HITS = [
  { title: 'GPUI', url: 'https://gpui.rs/' },
  { title: 'gpui - Rust', url: 'https://docs.rs/gpui/latest/gpui/' },
];
const REMINDER =
  'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
// As Claude Code writes it (2.1.x): the query, then per search its links or what was
// said, then the reminder.
const answer = (...parts) =>
  `Web search results for query: "gpui"\n\n${parts.map(part => `${part}\n\n`).join('')}${REMINDER}`.trim();
const links = hits => `Links: ${JSON.stringify(hits)}`;
const row = (content, more = {}) => ({
  id: 'tool:ws',
  kind: 'tool',
  toolId: 'ws',
  name: 'WebSearch',
  rev: 1,
  state: 'done',
  input: { query: 'gpui' },
  result: { content, isError: false, structured: null },
  ...more,
});
const shown = r => {
  const d = describe(r, '/w', '/home/u');
  const parts = bodyParts(r, d, 'k-tool').parts;
  return { d, parts, texts: parts.flatMap(part => part.texts?.() ?? []).map(t => t.text) };
};

test("a search's answer in words: its links are drawn as links, with what the search said under them", () => {
  const { d, parts } = shown(row(answer(links(HITS), '## Summary\n\nGPUI is a UI framework.')));
  assert.equal(d.body, 'links');
  assert.deepEqual(d.links, HITS);
  assert.equal(d.meta, '2 results');
  assert.deepEqual(parts.map(part => part.type), ['links']);
  // What it said: without the line of JSON, the query's line (the row's own line has it)
  // and the reminder, which is for Claude.
  assert.equal(parts[0].said, '## Summary\n\nGPUI is a UI framework.');
});

test('…several searches in one answer: every one\'s links, in order; a hit without a name goes by its address', () => {
  const more = [{ url: 'https://lib.rs/crates/gpui' }, { title: '', url: 'https://gpui-ce.github.io/' }];
  const { d } = shown(row(answer(links(HITS), 'First.', links(more), 'Second.')));
  assert.deepEqual(d.links, [
    ...HITS,
    { title: 'https://lib.rs/crates/gpui', url: 'https://lib.rs/crates/gpui' },
    { title: 'https://gpui-ce.github.io/', url: 'https://gpui-ce.github.io/' },
  ]);
  assert.equal(d.text, 'First.\n\nSecond.');
});

test('…a search that found nothing says so, once', () => {
  const { d, texts } = shown(row(answer('No links found.', 'Nothing came up.')));
  assert.equal(d.meta, 'no results');
  assert.equal(d.body, 'text');
  assert.deepEqual(texts, ['Nothing came up.']);
});

test('…a line that is not the list it claims to be stays as it is written, and nothing is lost', () => {
  // (The daemon cuts a long string in its middle: the JSON does not parse.)
  const cut = 'Links: [{"title":"GPUI","url":"https://gpui.rs/"},{"title":"gp⋯ 31,204 characters not shown ⋯';
  const { d } = shown(row(answer(cut, 'Summary.')));
  assert.deepEqual(d.links, []);
  assert.equal(d.body, 'text');
  assert.equal(d.text, `${cut}\n\nSummary.`);
  assert.equal(d.meta, '', 'not "no results": there were some, in the line that cannot be read');
  // Links that are no list of hits: the same.
  const odd = shown(row(answer('Links: {"title":"x"}', 'Links: [1, "two", null]')));
  assert.deepEqual(odd.d.links, []);
  assert.equal(odd.d.text, 'Links: {"title":"x"}\n\nLinks: [1, "two", null]');
  // Any other text of a search (an error, a note) is shown whole.
  const other = shown(row('Web search error: rate limited'));
  assert.equal(other.d.text, 'Web search error: rate limited');
  assert.equal(other.d.meta, '');
});

test('…an answer that has its hits as data is read from there, as before', () => {
  const r = row(answer(links(HITS)), {});
  r.result.structured = { query: 'gpui', results: [{ content: [HITS[0]] }, 'One.'] };
  const { d } = shown(r);
  assert.deepEqual(d.links, [HITS[0]]);
  assert.equal(d.text, 'One.');
});

test('…and it is read in a time that grows with its length, whatever is in it', () => {
  const big = n => answer(`${'Links: ['.repeat(n)}`, links(HITS), '\n'.repeat(n), 'x '.repeat(n));
  const time = n => {
    const text = big(n);
    let best = Infinity;
    for (let k = 0; k < 3; k += 1) {
      const began = performance.now();
      describe(row(text), '/w', '/home/u');
      best = Math.min(best, performance.now() - began);
    }
    return best;
  };
  time(2000);
  const small = time(20000);
  const large = time(80000);
  assert.ok(large < Math.max(40, small * 16), `${small.toFixed(1)} ms → ${large.toFixed(1)} ms`);
});
