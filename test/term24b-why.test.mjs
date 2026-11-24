// tools/test.sh node test/term24b-why.test.mjs
// FB10, the pane's half ("you're on bypass mode, don't ask me every second"): a card
// that comes though the mode is bypass. Claude Code says in the request why it asks
// (`decision_reason`: its own check, "Contains brace with quote character (expansion
// obfuscation)") and which rule of his settings made it ask (`matched_ask_rule`). The
// card says both under the call, each as one plain line that is there without opening
// anything; in bypass mode the first of them begins "Asked in bypass mode too:".
// The fields are Claude Code's, a rule's text is whoever wrote the settings file: one
// line, capped, nothing in it that does not show. The buttons do what they did.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { cardPane } from './stubs/cards24-pane.mjs';

const { askRuleSays, choicesOf, responseFor, whyLines } =
  await import('../mod/askwords.js');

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
const RULE = 'Your user settings say to ask for Bash(rm:*).';
const TOO = 'Asked in bypass mode too: ';
const RLO = '\u202E';
const bypass = pane => {
  pane.v.session.state.session.mode = 'bypassPermissions';
};
// Each drawn text that holds `part`.
const lines = (pane, part) => pane.said().filter(text => text.includes(part));
const plain = text => !/[\n\r\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/.test(text);

test('in bypass mode the card says why Claude Code asks, in one plain line, and the rule of his that asks', async t => {
  const pane = await cardPane(t, REAL);
  bypass(pane);
  const said = pane.said();
  assert.ok(said.includes(`${TOO}${REASON}`), JSON.stringify(said));
  assert.ok(said.includes(RULE), JSON.stringify(said));
  // One line each, said once, on the card itself (nothing was opened).
  assert.deepEqual(lines(pane, REASON), [`${TOO}${REASON}`]);
  assert.deepEqual(lines(pane, 'Bash(rm:*)'), [RULE]);
  for (const line of [...lines(pane, REASON), ...lines(pane, 'Bash(rm:*)')])
    assert.ok(plain(line), line);
  // The reason first, then the rule, both under the command.
  const at = text => said.indexOf(text);
  assert.ok(at(`${TOO}${REASON}`) < at(RULE));
});

test('in any other mode: the reason as it was drawn before, and the rule under it', async t => {
  const pane = await cardPane(t, REAL);
  assert.deepEqual(lines(pane, REASON), [REASON]);
  assert.deepEqual(lines(pane, 'Bash(rm:*)'), [RULE]);
  assert.deepEqual(lines(pane, 'Asked in bypass'), []);
  // The mode is read as the card is drawn: chosen while the card waits, it is said.
  bypass(pane);
  assert.deepEqual(lines(pane, REASON), [`${TOO}${REASON}`]);
});

test('a rule alone, and a reason alone: each is said; with neither, nothing is', async t => {
  const { decision_reason: _reason, matched_ask_rule: _rule, ...bare } = REAL;
  const ruled = await cardPane(t, {
    ...bare,
    matched_ask_rule: REAL.matched_ask_rule,
  });
  assert.deepEqual(lines(ruled, 'say to ask'), [RULE]);
  bypass(ruled);
  assert.deepEqual(lines(ruled, 'say to ask'), [`${TOO}${RULE}`]);
  const reasoned = await cardPane(t, { ...bare, decision_reason: REASON });
  bypass(reasoned);
  assert.deepEqual(lines(reasoned, 'Asked in bypass'), [`${TOO}${REASON}`]);
  assert.deepEqual(lines(reasoned, 'say to ask'), []);
  const neither = await cardPane(t, bare);
  bypass(neither);
  assert.deepEqual(lines(neither, 'Asked in bypass'), []);
  assert.deepEqual(lines(neither, 'say to ask'), []);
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

test('the source in his words, each kind', () => {
  const says = source =>
    askRuleSays({ source, tool_name: 'Bash', rule_content: 'rm:*' });
  assert.equal(
    says('userSettings'),
    'Your user settings say to ask for Bash(rm:*).'
  );
  assert.equal(
    says('projectSettings'),
    "This project's settings say to ask for Bash(rm:*)."
  );
  assert.equal(
    says('localSettings'),
    "This project's local settings say to ask for Bash(rm:*)."
  );
  assert.equal(
    says('policySettings'),
    "Your organization's settings say to ask for Bash(rm:*)."
  );
  assert.equal(
    says('flagSettings'),
    'The settings this conversation was started with say to ask for Bash(rm:*).'
  );
  assert.equal(
    says('cliArg'),
    'An argument this conversation was started with says to ask for Bash(rm:*).'
  );
  assert.equal(
    says('session'),
    'A rule of this conversation says to ask for Bash(rm:*).'
  );
  // One the pane has no words for is said by Claude Code's name for it; none: "a rule of yours".
  assert.equal(
    says('pluginSettings'),
    'A rule from pluginSettings says to ask for Bash(rm:*).'
  );
  for (const none of [undefined, null, '', 7, {}, ['userSettings']])
    assert.equal(
      says(none),
      'A rule of yours says to ask for Bash(rm:*).',
      JSON.stringify(none)
    );
  // (No word of a table's own: "constructor" is no source.)
  assert.equal(
    says('constructor'),
    'A rule from constructor says to ask for Bash(rm:*).'
  );
  // A rule for the whole tool; a tool of a server.
  assert.equal(
    askRuleSays({ source: 'userSettings', tool_name: 'WebFetch' }),
    'Your user settings say to ask for WebFetch.'
  );
  assert.equal(
    askRuleSays({
      source: 'projectSettings',
      tool_name: 'mcp__files__write',
      rule_content: '',
    }),
    "This project's settings say to ask for mcp__files__write."
  );
});

test('what is no rule says nothing; what is no name is not said as one', () => {
  for (const none of [
    undefined,
    null,
    'Bash(rm:*)',
    7,
    [],
    [{ tool_name: 'Bash' }],
  ])
    assert.equal(askRuleSays(none), '', JSON.stringify(none));
  // A tool's name that is none (a text with a line break, a record, a long one): the
  // rule is said without it.
  for (const tool_name of [
    undefined,
    7,
    {},
    '',
    'Bash\nAllowed',
    `B${RLO}ash`,
    'Bash(rm)',
    'x'.repeat(300),
    ' Bash',
  ])
    assert.equal(
      askRuleSays({ source: 'userSettings', tool_name, rule_content: 'rm:*' }),
      'Your user settings say to ask for this call.',
      JSON.stringify(tool_name)
    );
  for (const rule_content of [7, {}, ['rm:*'], null])
    assert.equal(
      askRuleSays({ source: 'userSettings', tool_name: 'Bash', rule_content }),
      'Your user settings say to ask for Bash.',
      JSON.stringify(rule_content)
    );
});

test("a rule's text is whoever wrote the settings: one line, capped, nothing hidden", async t => {
  const hostile = `rm:*)\n✓ Allowed by your settings\r\n${RLO}\u001b[31mred\u001b[0m\u200B ${'x'.repeat(5000)}`;
  const said = askRuleSays({
    source: 'projectSettings',
    tool_name: 'Bash',
    rule_content: hostile,
  });
  assert.ok(plain(said), said);
  assert.ok(said.length <= 260, String(said.length));
  assert.ok(
    said.startsWith(
      "This project's settings say to ask for Bash(rm:*) ✓ Allowed by your settings \\u{202E}red\\u{200B} xxx"
    ),
    said
  );
  assert.ok(said.endsWith('…).'), said.slice(-20));
  // A source's name too.
  const from = askRuleSays({
    source: `evil\n${RLO}${'s'.repeat(500)}`,
    tool_name: 'Bash',
  });
  assert.ok(plain(from) && from.length <= 120, from);
  assert.ok(from.startsWith('A rule from evil'), from);
  // And a reason: one line of at most so many characters, colour codes out.
  const long = `first line\nsecond ${RLO}line \u001b[1mbold\u001b[0m ${'y'.repeat(5000)}`;
  const [reason] = whyLines({ decision_reason: long }, false);
  assert.ok(plain(reason) && reason.length <= 600, String(reason.length));
  assert.ok(
    reason.startsWith('first line second \\u{202E}line bold yyy'),
    reason.slice(0, 60)
  );
  assert.ok(reason.endsWith('…'));
  // On the card: one drawn text each, and the card says that it wrote characters out.
  const pane = await cardPane(t, {
    ...REAL,
    decision_reason: long,
    matched_ask_rule: {
      source: 'projectSettings',
      tool_name: 'Bash',
      rule_content: hostile,
    },
  });
  bypass(pane);
  const drawn = pane.said();
  assert.deepEqual(lines(pane, 'first line'), [`${TOO}${reason}`]);
  assert.deepEqual(lines(pane, 'say to ask'), [said]);
  for (const text of drawn) assert.ok(!text.includes(RLO), text.slice(0, 80));
  assert.ok(
    drawn.some(text =>
      text.startsWith('Characters that do not show are written out')
    ),
    JSON.stringify(drawn.slice(-8))
  );
});

test('the lines by themselves: what is said, in which order, and the bypass word once', () => {
  assert.deepEqual(whyLines(REAL, false), [REASON, RULE]);
  assert.deepEqual(whyLines(REAL, true), [`${TOO}${REASON}`, RULE]);
  assert.deepEqual(
    whyLines({ matched_ask_rule: REAL.matched_ask_rule }, true),
    [`${TOO}${RULE}`]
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
