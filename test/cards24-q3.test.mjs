import assert from 'node:assert/strict';
import { test } from 'node:test';

// 24Q3, the pane's half: "Always allow" sends the suggestions from the LOG's copy of
// the request, and the daemon cuts a string over 60,000 characters in its middle
// (bridge.py `shrink`) and a long list to its ends (`lists_cut`): a rule sent from
// here would be written to his settings with "… [N characters cut] …" in its middle.
// A suggestion that holds the cut's mark is left out of "Always allow" (none left: no
// "Always allow"), the card says why, and "Allow once" stays.
import { cardPane } from './stubs/cards24-pane.mjs';

const { choicesOf, cutRulesSay, responseFor, saidSuggestions } =
  await import('../mod/askwords.js');

// A rule as the log holds one of 64,321 characters: its two halves of 30,000 and the mark.
const CUT = `${'r'.repeat(30000)}\n… [4321 characters cut] …\n${'s'.repeat(30000)}`;
const rule = (ruleContent, destination = 'localSettings') => ({
  type: 'addRules',
  behavior: 'allow',
  destination,
  rules: [{ toolName: 'Bash', ruleContent }],
});
const call = suggestions => ({
  subtype: 'can_use_tool',
  tool_name: 'Bash',
  input: { command: 'echo one' },
  tool_use_id: 'toolu_1',
  permission_suggestions: suggestions,
});
const ask = suggestions => ({ kind: 'permission', request: call(suggestions) });

test('a suggestion that holds the cut is not one "Always allow" says or sends; a whole one beside it still is', () => {
  const whole = rule('npm test:*');
  assert.deepEqual(saidSuggestions([rule(CUT)]), []);
  assert.deepEqual(
    saidSuggestions([
      whole,
      rule(CUT),
      { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
    ]),
    [whole, { type: 'setMode', mode: 'acceptEdits', destination: 'session' }]
  );
  // No "Always allow" where the one rule is cut; the answer of "always" is a plain yes.
  assert.deepEqual(
    choicesOf(ask([rule(CUT)])).map(c => c.key),
    ['allow', 'deny']
  );
  assert.deepEqual(responseFor(ask([rule(CUT)]), 'always'), {
    behavior: 'allow',
  });
  // Beside a whole one: offered for that one alone, and that one alone is sent.
  const both = ask([rule(CUT, 'userSettings'), whole]);
  const always = choicesOf(both).find(c => c.key === 'always');
  assert.equal(always.detail, 'in this project (local): Bash(npm test:*)');
  assert.deepEqual(responseFor(both, 'always'), {
    behavior: 'allow',
    updatedPermissions: [whole],
  });
  assert.ok(
    !JSON.stringify(responseFor(both, 'always')).includes('characters cut')
  );
});

test('what counts as cut: the mark with half a limit on each side, and an item that says how many went', () => {
  // A rule that quotes the mark's words is whole, however long it is.
  const quotes = rule(`echo "… [4321 characters cut] …"\n${'x'.repeat(40000)}`);
  assert.deepEqual(saidSuggestions([quotes]), [quotes]);
  assert.equal(cutRulesSay(call([quotes])), null);
  // A list of rules the log cut to its ends.
  const listed = {
    type: 'addRules',
    behavior: 'allow',
    destination: 'session',
    rules: [{ toolName: 'Bash' }, '… [120 items cut] …', { toolName: 'Read' }],
  };
  assert.deepEqual(saidSuggestions([listed]), []);
  // A list of folders, the same.
  const folders = {
    type: 'addDirectories',
    destination: 'session',
    directories: ['/a', '… [7 items cut] …', '/z'],
  };
  assert.deepEqual(saidSuggestions([folders]), []);
  // What is no suggestion at all is none, and throws nothing.
  assert.deepEqual(saidSuggestions([null, 7, 'x', [], rule('a')]), [rule('a')]);
  assert.deepEqual(saidSuggestions('addRules'), []);
  assert.deepEqual(saidSuggestions(undefined), []);
});

test('what the card says of it, in the words of what is not shown whole', () => {
  assert.equal(cutRulesSay(call([rule('a')])), null);
  assert.equal(cutRulesSay(call(undefined)), null);
  assert.equal(
    cutRulesSay(call([rule(CUT)])),
    'The rule "Always allow" would write is not whole here (4,321 characters in the middle are not shown): it is not offered. "Allow once" allows this call alone.'
  );
  assert.equal(
    cutRulesSay(call([rule(CUT), rule('a')])),
    'A rule "Always allow" would write is not whole here (4,321 characters in the middle are not shown): "Always allow" leaves it out, and Claude will ask for it again.'
  );
  assert.equal(
    cutRulesSay(
      call([
        {
          type: 'addDirectories',
          destination: 'session',
          directories: ['/a', '… [1 items cut] …', '/z'],
        },
      ])
    ),
    'The rule "Always allow" would write is not whole here (1 item in the middle of a list is not shown): it is not offered. "Allow once" allows this call alone.'
  );
  // (A rule the card has no words for is not offered anyway: nothing to say of its cut.)
  assert.equal(cutRulesSay(call([{ ...rule(CUT), behavior: 'deny' }])), null);
  // (Nor where Claude Code asked for no standing rule.)
  assert.equal(
    cutRulesSay({ ...call([rule(CUT)]), suppress_always_allow_rule: true }),
    null
  );
});

test('on the card: no "Always allow" for a cut rule, the line says why, and "Allow once" allows', async t => {
  const pane = await cardPane(t, call([rule(CUT)]));
  assert.ok(!pane.has('-always'));
  assert.ok(pane.has('-allow') && pane.has('-deny'));
  assert.ok(pane.said().includes(cutRulesSay(pane.ask.request)));
  // The digit that would be "Always allow" is "Deny" here, as the card numbers them.
  await pane.click('-allow');
  assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
});

test('on the card: beside a whole rule "Always allow" is for that one, the line says what it leaves out, and nothing cut leaves', async t => {
  const whole = rule('npm test:*');
  const pane = await cardPane(t, call([whole, rule(CUT, 'userSettings')]));
  const said = pane.said();
  assert.ok(
    said.includes('in this project (local): Bash(npm test:*)'),
    said.slice(-12).join(' | ')
  );
  assert.ok(said.includes(cutRulesSay(pane.ask.request)));
  assert.ok(
    !said.some(text => text.includes('everywhere')),
    'the place of the rule that is left out is not on the button'
  );
  await pane.click('-always');
  assert.deepEqual(pane.answers(), [
    { behavior: 'allow', updatedPermissions: [whole] },
  ]);
  const left = JSON.stringify(pane.side.asked.find(a => a.op === 'respond'));
  assert.ok(
    !left.includes('characters cut'),
    'the JSON that left holds no cut'
  );
});

test('a cut rule costs no more a frame than a whole one: worked out once for the request', async t => {
  const pane = await cardPane(
    t,
    call([rule(CUT), rule(CUT, 'session'), rule('a')])
  );
  pane.draw();
  const from = performance.now();
  for (let i = 0; i < 200; i += 1) choicesOf(pane.ask);
  assert.ok(
    performance.now() - from < 100,
    `${performance.now() - from} ms for 200 askings`
  );
});
