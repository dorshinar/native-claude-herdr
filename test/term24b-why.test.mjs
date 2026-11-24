// tools/test.sh node test/term24b-why.test.mjs
// FB10, the pane's half ("you're on bypass mode, don't ask me every second"): a card
// that comes though the mode is bypass. Claude Code says in the request why it asks
// (`decision_reason`: its own check, "Contains brace with quote character (expansion
// obfuscation)") and names a rule of his settings (`matched_ask_rule`). The card says
// both under the call, there without opening anything; in bypass mode the lines begin
// with "Asked in bypass mode too."
// The rule is named, with where it stands, and NOTHING is said of what it does: the
// request calls it the "ask" rule that matched, and in his settings the rule of the
// real request below stands under `allow`.
//
// Turned by 25S3 + 25Q4 (c25): the pane's words and the request's no longer share a
// line. Who says the reason is a line of the pane's (by `decision_reason_type`), the
// reason the line after it, in quotation marks; the rule's place is a line of the
// pane's, the rule's text the line after it, in quotation marks; "Asked in bypass
// mode too." is a line by itself. Five of this file's tests are here in the new
// words; the four that held every form of the rule's line and what a hostile text
// reads as are in test/c25-why.test.mjs, held there against the new law of the lines
// ("where the rule stands", "what is no rule says nothing", "a rule's text is whoever
// wrote the settings", "nothing on the card says what the rule does").
// The buttons do what they did.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { cardPane } from './stubs/cards24-pane.mjs';

const { choicesOf, responseFor, whyLines } = await import('../mod/askwords.js');

// The request of this session's own log (2026-11-24), as Claude Code 2.1.331 sent it.
const REASON = 'Contains brace with quote character (expansion obfuscation)';
const REAL = {
  subtype: 'can_use_tool',
  tool_name: 'Bash',
  input: {
    command: "cat > /tmp/x.mjs <<'EOF'\nconst a = { b: 'c' };\nEOF",
    description: 'Write a probe',
  },
  decision_reason: REASON,
  decision_reason_type: 'other',
  matched_ask_rule: {
    source: 'userSettings',
    tool_name: 'Bash',
    rule_content: 'rm:*',
  },
  tool_use_id: 'toolu_1',
};
const TOO = 'Asked in bypass mode too.';
const WHO = "A check of Claude Code's own says:";
const SAID = `"${REASON}"`;
const RULE = 'A rule from your user settings is involved:';
const RULED = '"Bash(rm:*)"';
const bypass = pane => {
  pane.v.session.state.session.mode = 'bypassPermissions';
};
// Each drawn text that holds `part`.
const lines = (pane, part) => pane.said().filter(text => text.includes(part));
// The drawn texts from the first of `want` on, as many as `want` has.
const from = (pane, want) => {
  const said = pane.said();
  const at = said.indexOf(want[0]);
  return at < 0 ? said.slice(-8) : said.slice(at, at + want.length);
};

test('in bypass mode the card says who says why Claude Code asks, the reason, and the rule the request names', async t => {
  const pane = await cardPane(t, REAL);
  bypass(pane);
  // Five lines, one after the other, each a drawn text of its own, on the card itself
  // (nothing was opened): the reason first, then the rule, both under the command.
  const want = [TOO, WHO, SAID, RULE, RULED];
  assert.deepEqual(from(pane, want), want);
  // Each said once.
  assert.deepEqual(lines(pane, REASON), [SAID]);
  assert.deepEqual(lines(pane, 'Bash(rm:*)'), [RULED]);
  assert.deepEqual(lines(pane, 'Asked in bypass'), [TOO]);
});

test('in any other mode: the same lines without the first', async t => {
  const pane = await cardPane(t, REAL);
  const want = [WHO, SAID, RULE, RULED];
  assert.deepEqual(from(pane, want), want);
  assert.deepEqual(lines(pane, 'Asked in bypass'), []);
  // The mode is read as the card is drawn: chosen while the card waits, it is said.
  bypass(pane);
  assert.deepEqual(from(pane, [TOO, ...want]), [TOO, ...want]);
});

test('a rule alone, and a reason alone: each is said; with neither, nothing is', async t => {
  const {
    decision_reason: _reason,
    decision_reason_type: _type,
    matched_ask_rule: _rule,
    ...bare
  } = REAL;
  const ruled = await cardPane(t, {
    ...bare,
    matched_ask_rule: REAL.matched_ask_rule,
  });
  assert.deepEqual(lines(ruled, 'is involved'), [RULE]);
  // (The bypass line is a sentence of its own: the rule is not said to be why.)
  bypass(ruled);
  assert.deepEqual(from(ruled, [TOO, RULE, RULED]), [TOO, RULE, RULED]);
  const reasoned = await cardPane(t, {
    ...bare,
    decision_reason: REASON,
    decision_reason_type: 'other',
  });
  bypass(reasoned);
  assert.deepEqual(from(reasoned, [TOO, WHO, SAID]), [TOO, WHO, SAID]);
  assert.deepEqual(lines(reasoned, 'is involved'), []);
  const neither = await cardPane(t, bare);
  bypass(neither);
  assert.deepEqual(lines(neither, 'Asked in bypass'), []);
  assert.deepEqual(lines(neither, 'is involved'), []);
  // (Claude Code's reason that says nothing is still not drawn, in any mode.)
  const empty = await cardPane(t, {
    ...bare,
    decision_reason: 'This command requires approval',
  });
  bypass(empty);
  assert.deepEqual(lines(empty, 'requires approval'), []);
  assert.deepEqual(lines(empty, 'Asked in bypass'), []);
});

test('the buttons do what they did', async t => {
  const { decision_reason: _reason, matched_ask_rule: _rule, ...bare } = REAL;
  const suggestions = [
    {
      type: 'addRules',
      behavior: 'allow',
      destination: 'localSettings',
      rules: [{ toolName: 'Bash', ruleContent: 'cat:*' }],
    },
  ];
  for (const more of [{}, { permission_suggestions: suggestions }]) {
    const with_ = { kind: 'permission', request: { ...REAL, ...more } };
    const without = { kind: 'permission', request: { ...bare, ...more } };
    assert.deepEqual(choicesOf(with_), choicesOf(without));
    for (const key of ['allow', 'always', 'deny'])
      assert.deepEqual(
        responseFor(with_, key, ''),
        responseFor(without, key, ''),
        key
      );
  }
  const pane = await cardPane(t, {
    ...REAL,
    permission_suggestions: suggestions,
  });
  bypass(pane);
  assert.deepEqual(
    pane
      .ids()
      .filter(id => /-(allow|always|deny)$/.test(id))
      .map(id => id.split('-').at(-1)),
    ['allow', 'always', 'deny']
  );
  await pane.click('-allow');
  assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
});

test('the lines by themselves: what is said, in which order, and the bypass line once', () => {
  assert.deepEqual(whyLines(REAL, false), [WHO, SAID, RULE, RULED]);
  assert.deepEqual(whyLines(REAL, true), [TOO, WHO, SAID, RULE, RULED]);
  assert.deepEqual(
    whyLines({ matched_ask_rule: REAL.matched_ask_rule }, true),
    [TOO, RULE, RULED]
  );
  assert.deepEqual(whyLines({}, true), []);
  assert.deepEqual(whyLines(null, true), []);
  assert.deepEqual(
    whyLines({ decision_reason: 7, matched_ask_rule: 7 }, true),
    []
  );
  assert.deepEqual(whyLines({ decision_reason: '  \n ' }, true), []);
  assert.deepEqual(
    whyLines({ decision_reason: 'This command requires approval' }, true),
    []
  );
});
