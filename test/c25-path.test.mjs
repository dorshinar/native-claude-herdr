// tools/test.sh node test/c25-path.test.mjs
// 24B3: a call whose path is a RECORD where a word stands (a model's malformed call:
// Claude Code answers it with an error, and the row is drawn from the call) said
// nothing of the path on its row: "Read" and the error, and nothing of what was asked
// to be read. 24B1 made every other field of a call say the record's word (tools.js
// `asText`); the path was left because it goes through `shortPath`, which answers ''
// for anything that is no text.
// A path that is no text says its word now, on one line, as the fields 24B1 turned.
import './stubs/register-core.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');
const { rowTexts } = await import('../mod/rowparts.js');
const { describe } = await import('../mod/tools.js');

const REFUSED =
  'InputValidationError: Read failed due to the following issue:\nThe parameter `file_path` type is expected as `string` but provided as `object`';
const call = (name, input, state = 'error') => ({
  kind: 'tool',
  id: 'toolu_p',
  name,
  input,
  state,
  result: state === 'error' ? { isError: true, content: REFUSED } : null,
});

test('24B3: a Read whose path is a record says the record on its row', () => {
  const d = describe(
    call('Read', { file_path: { path: '/w/src/a.js' } }),
    '/w',
    null
  );
  assert.equal(d.title, 'Read');
  assert.equal(d.detail, '{"path":"/w/src/a.js"}');
  // A list, a number, a truth: each its word; none, and nothing, say nothing.
  const says = file_path =>
    describe(call('Read', { file_path }), '/w', null).detail;
  assert.equal(says(['/w/a.js', '/w/b.js']), '["/w/a.js","/w/b.js"]');
  assert.equal(says(7), '7');
  assert.equal(says(false), 'false');
  assert.equal(says(null), '');
  assert.equal(says(undefined), '');
  assert.equal(says(''), '');
  // A text is the path as before: under the folder, under the home.
  assert.equal(says('/w/src/a.js'), 'src/a.js');
  assert.equal(
    describe(
      call('Read', { file_path: '/home/dor/x' }, 'running'),
      '/w',
      '/home/dor'
    ).detail,
    '~/x'
  );
});

test('24B3: one line of it, however long the record, and no "[object Object]"', () => {
  const big = { path: `/w/${'x'.repeat(5000)}`, toString: 7, more: ['a\nb'] };
  const d = describe(call('Read', { file_path: big }), '/w', null);
  assert.ok(d.detail.startsWith('{"path":"/w/xxx'), d.detail.slice(0, 40));
  assert.ok(d.detail.length <= 200, String(d.detail.length));
  assert.ok(!d.detail.includes('\n'));
  assert.ok(!d.detail.includes('[object Object]'));
});

test('24B3: the other calls that name a file by a path say a record the same way', () => {
  for (const [name, input] of [
    ['Write', { file_path: { path: '/w/a.js' }, content: 'x' }],
    [
      'Edit',
      { file_path: { path: '/w/a.js' }, old_string: 'a', new_string: 'b' },
    ],
    [
      'MultiEdit',
      {
        file_path: { path: '/w/a.js' },
        edits: [{ old_string: 'a', new_string: 'b' }],
      },
    ],
  ])
    assert.equal(
      describe(call(name, input), '/w', null).detail,
      '{"path":"/w/a.js"}',
      name
    );
});

test('24B3: through the store, as the log brings it: the row holds the path asked for', () => {
  const state = createState();
  let s = 0;
  const line = (k, d) =>
    apply(state, { s: (s += 1), t: 1700000000000 + s, k, d });
  line('c', {
    type: 'assistant',
    uuid: 'a1',
    message: {
      id: 'm1',
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_p',
          name: 'Read',
          input: { file_path: { path: '/w/secret.env' } },
        },
      ],
    },
  });
  line('c', {
    type: 'user',
    uuid: 'u1',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_p',
          is_error: true,
          content: REFUSED,
        },
      ],
    },
  });
  const row = state.tools.get('toolu_p');
  assert.ok(row, 'the call is a row');
  const said = rowTexts(row, { key: 'k', cwd: '/w', home: null })
    .texts.map(t => `${t.name}:${t.text}`)
    .join('\n');
  assert.ok(said.includes('/w/secret.env'), said.slice(0, 300));
  assert.ok(!said.includes('[object Object]'));
});
