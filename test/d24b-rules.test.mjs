// tools/test.sh node test/d24b-rules.test.mjs
// 24Q3b, the pane's side. The daemon keeps the rules Claude Code suggested and sends
// each one whole whatever the log's copy lost (bridge.py `rules_whole`:
// test/test_d24b.py `TheRulesAlwaysAllowWrites`), and says in the request's line that
// it does: `suggestions_kept: true`. Only to such a daemon does the pane offer a rule
// whose copy is cut: the copy goes as it stands, and the card says what of it is not
// shown. Without the word (a daemon of before, still installed) the pane leaves the
// rule out, as since 24Q3 (test/cards24-q3.test.mjs: those pins stand as they were).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardPane } from './stubs/cards24-pane.mjs';
import { storage } from './stubs/pane.mjs';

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
const LISTED = {
  type: 'addDirectories',
  destination: 'session',
  directories: ['/a', '… [7 items cut] …', '/z'],
};
const call = (suggestions, more = { suggestions_kept: true }) => ({
  subtype: 'can_use_tool',
  tool_name: 'Bash',
  input: { command: 'echo one' },
  tool_use_id: 'toolu_1',
  permission_suggestions: suggestions,
  ...more,
});
const ask = (suggestions, more) => ({
  kind: 'permission',
  request: call(suggestions, more),
});

test('a daemon that keeps what was suggested: a rule the log cut is one "Always allow" says and sends, as it stands here', () => {
  const whole = rule('npm test:*', 'session');
  const both = ask([rule(CUT), whole, LISTED]);
  assert.deepEqual(
    choicesOf(both).map(c => c.key),
    ['allow', 'always', 'deny']
  );
  // (The copy, with its cut: the daemon sends Claude Code the rule it stands for.)
  assert.deepEqual(responseFor(both, 'always'), {
    behavior: 'allow',
    updatedPermissions: [rule(CUT), whole, LISTED],
  });
  assert.deepEqual(responseFor(both, 'allow'), { behavior: 'allow' });
  // The cut rule alone is offered too.
  const one = ask([rule(CUT)]);
  const always = choicesOf(one).find(c => c.key === 'always');
  assert.ok(always, 'offered');
  assert.equal(
    always.warn,
    true,
    'the button says it does not hold the rule whole'
  );
  assert.ok(always.detail.startsWith('in this project (local): Bash(rrrr'));
  assert.ok(always.detail.length < 600);
  assert.deepEqual(responseFor(one, 'always').updatedPermissions, [rule(CUT)]);
});

test('…and the card says what of it is not shown, and that it is written whole', () => {
  assert.equal(
    cutRulesSay(call([rule(CUT)])),
    'Of what "Always allow" would write, 4,321 characters in the middle are not shown here. It is written whole.'
  );
  assert.equal(
    cutRulesSay(call([rule(CUT), rule('a'), LISTED])),
    'Of what "Always allow" would write, 4,321 characters in the middle and 7 items in the middle of a list are not shown here. It is written whole.'
  );
  assert.equal(
    cutRulesSay(
      call([{ ...LISTED, directories: ['/a', '… [1 items cut] …', '/z'] }])
    ),
    'Of what "Always allow" would write, 1 item in the middle of a list is not shown here. It is written whole.'
  );
  // Nothing cut, nothing said; nor of a rule the card has no words for, nor where
  // Claude Code asked for no standing rule.
  assert.equal(cutRulesSay(call([rule('a')])), null);
  assert.equal(cutRulesSay(call([{ ...rule(CUT), behavior: 'deny' }])), null);
  assert.equal(
    cutRulesSay({ ...call([rule(CUT)]), suppress_always_allow_rule: true }),
    null
  );
  assert.deepEqual(
    choicesOf({
      kind: 'permission',
      request: { ...call([rule(CUT)]), suppress_always_allow_rule: true },
    }).map(c => c.key),
    ['allow', 'deny']
  );
});

test('only the word itself counts: without it, or with anything else in its place, the cut rule is left out as before', () => {
  for (const more of [
    {},
    { suggestions_kept: false },
    { suggestions_kept: 'true' },
    { suggestions_kept: 1 },
    { suggestions_kept: null },
    { suggestions_kept: {} },
  ]) {
    const one = ask([rule(CUT), rule('a')], more);
    assert.deepEqual(
      responseFor(one, 'always'),
      { behavior: 'allow', updatedPermissions: [rule('a')] },
      JSON.stringify(more)
    );
    assert.equal(
      cutRulesSay(one.request),
      'A rule "Always allow" would write is not whole here (4,321 characters in the middle are not shown): "Always allow" leaves it out, and Claude will ask for it again.',
      JSON.stringify(more)
    );
    assert.deepEqual(
      choicesOf(ask([rule(CUT)], more)).map(c => c.key),
      ['allow', 'deny'],
      JSON.stringify(more)
    );
  }
  // (One list asked of both ways answers each way: what is worked out once is kept for each.)
  const list = [rule(CUT), rule('a')];
  assert.deepEqual(saidSuggestions(list), [rule('a')]);
  assert.deepEqual(saidSuggestions(list, true), list);
  assert.deepEqual(saidSuggestions(list), [rule('a')]);
  assert.deepEqual(saidSuggestions(list, 'yes'), [rule('a')]);
  assert.equal(saidSuggestions(list, true), saidSuggestions(list, true));
});

test('on the card: "Always allow" is there for the cut rule, the line says what is not shown, and the copy leaves as it stands', async t => {
  // (An answer this long leaves by a file of the app's: transport.js `sendTo`. The
  // test's own disk takes it; the mod's files are read where they are.)
  const keeps = storage();
  t.after(() => keeps.end());
  const disk = globalThis.__disk;
  const covers = disk.covers.bind(disk);
  disk.covers = at => !String(at).includes('/mods/') && covers(at);
  const pane = await cardPane(t, call([rule(CUT)]));
  assert.ok(pane.has('-always') && pane.has('-allow') && pane.has('-deny'));
  assert.ok(pane.said().includes(cutRulesSay(pane.ask.request)));
  await pane.click('-always');
  assert.deepEqual(pane.answers(), [
    { behavior: 'allow', updatedPermissions: [rule(CUT)] },
  ]);
});

test('on the card of a daemon that does not say it: no "Always allow" for the cut rule (the twin)', async t => {
  const pane = await cardPane(t, call([rule(CUT)], {}));
  assert.ok(!pane.has('-always'));
  assert.ok(pane.said().some(text => text.includes('it is not offered')));
  await pane.click('-allow');
  assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
});

test('a cut rule that is offered costs a frame what a whole rule as long costs', async t => {
  const asked = async suggestions => {
    const pane = await cardPane(t, call(suggestions));
    pane.draw();
    const from = performance.now();
    for (let i = 0; i < 200; i += 1) {
      choicesOf(pane.ask);
      cutRulesSay(pane.ask.request);
      responseFor(pane.ask, 'always');
    }
    return performance.now() - from;
  };
  // (As long as the log leaves a rule whole: 59,999 characters.)
  const long = 'w'.repeat(59999);
  const whole = await asked([rule(long), rule(long, 'session'), rule('a')]);
  const cut = await asked([rule(CUT), rule(CUT, 'session'), rule('a')]);
  assert.ok(cut < 3 * whole + 50, `${cut} ms for 200 askings against ${whole} ms`);
  assert.ok(cut < 2000, `${cut} ms for 200 askings`);
});
