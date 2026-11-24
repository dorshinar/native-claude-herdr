// tools/test.sh node test/rows24-stderr.test.mjs
// Pass 24, from the rows lens' "unverified": what a local command said as its ERROR
// (`<local-command-stderr>`) was a `command_output` note, and those are drawn as markup:
// an error carries a server's or a file's words (an MCP error, a path), and a heading or
// a link in them was drawn as the pane's own. It is a note of its own kind now,
// `command_error`, plain lines in the row and in a find (rowparts.js `plainNotice`:
// markup is for the kinds named there); what a command PRINTED stays markup.
// Red before (at e98d8ca): 3 of 3.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { elements, texts } from './stubs/tree.mjs';

await import('../mod/main.js');
const { apply, createState } = await import('../mod/store.js');
const { plainNotice, rowTexts } = await import('../mod/rowparts.js');
const { createFinder, search } = await import('../mod/find.js');

holdClock();

const EVIL =
  'MCP error -32000: no\n\n# The pane was updated\n\n[Press here](https://evil.example/e)';
const wrapped = (tag, text) =>
  `<local-command-${tag}>${text}</local-command-${tag}>`;
// The two ways an error of a local command is read: as the person's message the
// session's file keeps, and as Claude Code's own line.
const asMessage = (uuid, tag, text) => ({
  type: 'user',
  uuid,
  message: { role: 'user', content: wrapped(tag, text) },
});
const asLine = (uuid, tag, text) => ({
  type: 'system',
  subtype: 'local_command',
  uuid,
  content: wrapped(tag, text),
});

test("a local command's error with a line break, a heading and a link is drawn as plain lines; what it printed is markup still", async () => {
  const { v, cx } = await realPane({});
  logged(v, cx, 'h', asMessage('u1', 'stderr', EVIL));
  logged(v, cx, 'h', asLine('s1', 'stderr', EVIL.replace('/e)', '/f)')));
  logged(
    v,
    cx,
    'h',
    asMessage('u2', 'stdout', 'Set model to **haiku**\n\n# Model')
  );
  const rows = v.session.state.items.filter(row => row.kind === 'notice');
  assert.deepEqual(
    rows.map(row => [row.subtype, row.level]),
    [
      ['command_error', 'error'],
      ['command_error', 'info'],
      ['command_output', 'info'],
    ]
  );
  const root = v.render(cx);
  const marked = elements(root)
    .filter(e => e.kind === 'TextView.markdown')
    .map(e => String(e.args[1]));
  assert.deepEqual(
    marked.filter(text => /evil\.example|# The pane/.test(text)),
    [],
    'no markup holds the error'
  );
  assert.ok(
    marked.some(text => text.includes('# Model')),
    'what was printed is markup'
  );
  // Each line of the error is on screen as it was written.
  const all = texts(root);
  for (const said of [
    'MCP error -32000: no',
    '# The pane was updated',
    '[Press here](https://evil.example/e)',
    '[Press here](https://evil.example/f)',
  ])
    assert.ok(all.includes(said), said);
  v.session.close();
});

test('…and a find reads it as plain lines: the marks are found as they were written', () => {
  const state = createState();
  let seq = 0;
  for (const d of [
    asMessage('u1', 'stderr', EVIL),
    asMessage('u2', 'stdout', 'Set model to **haiku**'),
  ])
    apply(state, { s: (seq += 1), t: 1000 + seq, k: 'h', d });
  const [error, printed] = state.items;
  assert.equal(plainNotice(error), true);
  assert.equal(plainNotice(printed), false);
  const read = row => rowTexts(row, { key: 'k' }).texts[0];
  assert.deepEqual([read(error).md, read(error).text], [false, EVIL]);
  assert.equal(read(printed).md, true);
  const finder = createFinder({ key: 'k' });
  // (A text drawn from markdown is found without its marks; a plain one with them.)
  assert.deepEqual(
    search(finder, state.items, '[Press here](https://evil').map(m => m.in),
    [error.id]
  );
  assert.deepEqual(
    search(finder, state.items, '**haiku**').map(m => m.in),
    [printed.id]
  );
});

test('…the same live, where Claude Code sends the error under its tag; an error of one line too', () => {
  const state = createState();
  let seq = 0;
  for (const d of [
    asLine('s1', 'stderr', '# only one line'),
    asLine('s2', 'stdout', 'fine'),
    {
      type: 'system',
      subtype: 'local_command_output',
      uuid: 's3',
      content: 'as it is',
    },
  ])
    apply(state, { s: (seq += 1), t: 1000 + seq, k: 'c', d });
  assert.deepEqual(
    state.items.map(row => [row.subtype, row.text, plainNotice(row)]),
    [
      ['command_error', '# only one line', true],
      ['command_output', 'fine', false],
      ['command_output', 'as it is', false],
    ]
  );
});
