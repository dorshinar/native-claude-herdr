// tools/test.sh node
// The helper's own line for a text it cut ("… [N characters cut] …") inside a text that
// is whole: a few lines of a helper's log pasted into a question, Claude quoting the line
// in its answer. Neither is a cut copy, and no row may say that characters are missing.
import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState, cutOut } = await import('../mod/store.js');

const LINE = '\n… [1234 characters cut] …\n';
const line = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const cutRows = s => s.items.filter(r => r.subtype === 'cut');

test('a short text that holds the line lacks nothing', () => {
  assert.equal(cutOut(`why does the log say this?${LINE}is the output lost?`), 0);
  // As long as the smallest limit and no longer: still no cut copy (a cut copy is the
  // limit and the line besides).
  assert.equal(cutOut(`${'a'.repeat(16000 - LINE.length)}${LINE}`), 0);
});

test('a copy the helper did cut says how much went', () => {
  const half = 'a'.repeat(8000);
  assert.equal(cutOut(`${half}${LINE}${half}`), 1234);
});

test('no row says "shown cut" under a question and an answer that quote the line', () => {
  const s = createState();
  line(s, 'c', { type: 'system', subtype: 'init', session_id: 'S' });
  line(s, 'u', { type: 'user', uuid: 'u1', text: `why does the log say this?${LINE}is it lost?` });
  line(s, 'c', {
    type: 'assistant',
    uuid: 'a1',
    message: {
      id: 'm1',
      model: 'x',
      content: [{ type: 'text', text: `The helper writes${LINE}where it shortens a string.` }],
    },
  });
  assert.deepEqual(cutRows(s), []);
});
