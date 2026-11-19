// tools/test.sh node test/store7-rows.test.mjs
// What a call's row unfolds to where its description found nothing to say (mod/tools.js
// `describe` with mod/rowparts.js `bodyParts`): nothing, and not the words Claude Code
// wrote for the model.
import assert from 'node:assert/strict';
import test from 'node:test';

const { bodyParts, rowTexts } = await import('../mod/rowparts.js');
const { describe } = await import('../mod/tools.js');

const REMINDER =
  'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
const call = (name, input, content, structured = null) => ({
  id: 'tool:c',
  kind: 'tool',
  toolId: 'c',
  name,
  rev: 1,
  state: 'done',
  input,
  result: { content, isError: false, structured },
});
const shown = row => {
  const d = describe(row, '/w', '/home/u');
  return { d, body: bodyParts(row, d, 'k-tool').parts.map(part => part.text) };
};

test('a search answered with no links and no words says "no results" and unfolds to nothing', () => {
  // As Claude Code writes it for Claude (2.1.x) when every search came back empty.
  const raw = `Web search results for query: "x"\n\nNo links found.\n\n${REMINDER}`;
  const row = call('WebSearch', { query: 'x' }, raw);
  const { d, body } = shown(row);
  assert.equal(d.meta, 'no results');
  assert.equal(d.text, '');
  assert.deepEqual(body, []);
  // Nothing of the reminder is found in the row either.
  const texts = rowTexts(row, { key: 'k' })
    .texts.map(t => t.text)
    .join('\n');
  assert.doesNotMatch(texts, /REMINDER|Web search results for query/);
  // The same with the answer in its own form and nothing said in it.
  const formed = shown(
    call('WebSearch', { query: 'x' }, raw, {
      query: 'x',
      results: [{ tool_use_id: 't', content: [] }],
    })
  );
  assert.equal(formed.d.meta, 'no results');
  assert.deepEqual(formed.body, []);
});

test('…what the search did say is still shown, and a failed one still says why', () => {
  const said = shown(
    call(
      'WebSearch',
      { query: 'x' },
      `Web search results for query: "x"\n\nNo links found.\n\nNothing came up.\n\n${REMINDER}`
    )
  );
  assert.deepEqual(said.body, ['Nothing came up.']);
  const failed = call(
    'WebSearch',
    { query: 'x' },
    'Web search error: unavailable'
  );
  failed.state = 'error';
  failed.result.isError = true;
  assert.deepEqual(shown(failed).body, ['Web search error: unavailable']);
});

test('a call whose description sets no words of its own still unfolds to what it answered', () => {
  // (A call read back with no form of its answer: the words Claude was given are all
  // there is, and `describe` hands them on.)
  const fetched = shown(
    call('WebFetch', { url: 'https://example.com' }, 'The page says hello.')
  );
  assert.deepEqual(fetched.body, ['The page says hello.']);
  const plan = shown(call('EnterPlanMode', {}, 'Entered plan mode.'));
  assert.deepEqual(plan.body, ['Entered plan mode.']);
  // A description with no word on the text at all (none of `describe`'s today): the answer.
  const bare = bodyParts(call('X', {}, 'What it answered.'), { body: 'text' }, 'k-tool');
  assert.deepEqual(
    bare.parts.map(part => part.text),
    ['What it answered.']
  );
});
