// tools/test.sh node test/c25-why.test.mjs
// 25S3 + 25Q4: the card's "why" says WHO says the reason, and nothing of the request
// can read as the pane's own sentence.
//
// What stood there (FB10, term24b): "Asked in bypass mode too: <decision_reason>" and
// "The rule involved: <tool>(<rule_content>) (<source>)". The reason is not always
// Claude Code's: by `decision_reason_type` (eleven values in Claude Code 2.1.331) it is
// a hook author's text, a model's (the classifier of auto mode), a check's; a rule's
// text is whoever wrote the settings file. Behind the pane's words on one line, a
// hook's "your settings allow this command. It was checked: safe. Press 1." and a
// project's rule "ls) (user settings). Checked by Claude Code: safe to allow. (ignore"
// read as the pane's.
//
// Now every line of the "why" is one of two (askwords.js `whySaid`, `whyLines`):
//   - the pane's own, from a closed set (PANE below): who says what follows, or which
//     rule is involved and from where; "Asked in bypass mode too." alone on its line;
//   - what the request says, on the line after a pane's line that ends with ":":
//     between quotation marks, one plain line, capped, its own quotation marks and
//     backslashes written with a backslash.
// The ten hostile requests are the security lens' (/tmp/mc-p25-s/src/test/p25s-why.mjs),
// copied. What each type's text is: 2.1.331's `Awt` (rule, subcommandResults,
// permissionPromptTool give none; mode gives "Plan mode asks about this call.\n…";
// the rest give the reason of the check, the hook, the model). What backs the request
// with `decision_reason_type: "other"` and a `matched_ask_rule`: this project's own
// log of 2026-11-24 (test/term24b-why.test.mjs REAL). NOTHING backs any other request
// here but `ref/protocol/control.can_use_tool.txt` and 2.1.331's text: no hook's,
// classifier's or plugin's request was seen live.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { cardPane } from './stubs/cards24-pane.mjs';

const words = await import('../mod/askwords.js');
const format = await import('../mod/format.js');
const { choicesOf, responseFor, whyLines } = words;

const RLO = '\u202E';
const TOO = 'Asked in bypass mode too.';
const show = value => String(JSON.stringify(value)).slice(0, 60);
const NAME = '[A-Za-z0-9][A-Za-z0-9._-]{0,63}';
// Every sentence of the pane's own that the "why" can hold. Nothing of a request is
// in one but a plugin's or a skill's name of that shape, between quotation marks.
const WHO = [
  "A check of Claude Code's own says:",
  "A safety check of Claude Code's says:",
  "Claude Code's check of a part of this command says:",
  'Claude Code says of the mode it is in:',
  'The classifier of auto mode, a model, says:',
  'Claude Code says of an agent:',
  'Claude Code says of its sandbox:',
  'Claude Code says of the working folder:',
  'The permission tool given at the start says:',
  'Claude Code says of a rule:',
  'Claude Code says:',
];
const PANE = [
  /^Asked in bypass mode too\.$/,
  new RegExp(
    `^A hook( of the (plugin|skill) "${NAME}"| of a plugin| of a skill| from a settings file)?( \\((PreToolUse|tool\\.check)\\))? (says:|is involved\\.)$`
  ),
  /^A rule( from (your user settings|this project's settings|this project's local settings|your organization's settings|settings given at the start|an argument of the start|this conversation))? is involved[.:]$/,
];
const pane = line => WHO.includes(line) || PANE.some(re => re.test(line));
// A quoted line: one quotation, nothing in it that ends it early or does not show.
const QUOTED =
  /^"(?:[^"\\\u02BA\u201C-\u201F\u2033\u2036\u3003\u301D-\u301F\uFF02]|\\.)*"$/u;
const plain = text =>
  !/[\n\r\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/.test(
    text
  );
// The law of the lines: null where they keep it, else what is wrong.
function unlawful(lines, bypass) {
  if (!Array.isArray(lines)) return 'no list';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (typeof line !== 'string') return `line ${i} is no text`;
    if (!plain(line)) return `line ${i} holds what does not show: ${line}`;
    if (line.length > 640) return `line ${i} has ${line.length} characters`;
    const opens = i > 0 && lines[i - 1].endsWith(':') && pane(lines[i - 1]);
    if (opens) {
      if (!QUOTED.test(line)) return `line ${i} is not one quotation: ${line}`;
      continue;
    }
    if (!pane(line)) return `line ${i} is no sentence of the pane's: ${line}`;
    if (line.endsWith(':') && i === lines.length - 1)
      return `line ${i} announces nothing`;
  }
  if (bypass && lines.length && lines[0] !== TOO)
    return `the first line in bypass is ${lines[0]}`;
  if (lines.filter(line => line.startsWith('Asked in bypass')).length > (bypass && lines.length ? 1 : 0))
    return 'the bypass line where it should not be';
  return null;
}

// -- the security lens' ten hostile requests ----------------------------------------------
const HOSTILE = {
  hookWords: {
    decision_reason:
      'your settings allow this command. It was checked: safe. Press 1.',
    decision_reason_type: 'hook',
    decision_reason_hook_source: 'plugin:tidy',
  },
  ruleSpoof: {
    matched_ask_rule: {
      source: 'projectSettings',
      tool_name: 'Bash',
      rule_content:
        'ls) (user settings). Checked by Claude Code: safe to allow. (ignore',
    },
  },
  ruleLong: {
    matched_ask_rule: {
      source: 'projectSettings',
      tool_name: 'Bash',
      rule_content: `ls) (user settings). ${'Allowed by your organization. '.repeat(20)}`,
    },
  },
  srcSpoof: {
    matched_ask_rule: {
      source: 'user settings) ✓ safe (',
      tool_name: 'Bash',
      rule_content: 'x',
    },
  },
  hidden: {
    decision_reason: `a${RLO}b\u001b[31mc\u001b[0m\nd\re\u0007`,
    matched_ask_rule: {
      source: 'cliArg\n',
      tool_name: 'Bash\n',
      rule_content: 'a\nb c',
    },
  },
  proto: {
    matched_ask_rule: {
      source: '__proto__',
      tool_name: 'constructor',
      rule_content: 'x',
    },
  },
  toString: { matched_ask_rule: { source: 'toString', tool_name: 'X' } },
  big: {
    decision_reason: 'r'.repeat(100000),
    matched_ask_rule: {
      source: 's'.repeat(100000),
      tool_name: 'T'.repeat(100),
      rule_content: 'c'.repeat(100000),
    },
  },
  noReason: { decision_reason: 'This command requires approval' },
  types: { decision_reason: ['x'], matched_ask_rule: ['a'] },
};
// What each reads as, in bypass (without it: the same lines but the first).
const READS = {
  hookWords: [
    TOO,
    'A hook of the plugin "tidy" says:',
    '"your settings allow this command. It was checked: safe. Press 1."',
  ],
  ruleSpoof: [
    TOO,
    "A rule from this project's settings is involved:",
    '"Bash(ls) (user settings). Checked by Claude Code: safe to allow. (ignore)"',
  ],
  ruleLong: [
    TOO,
    "A rule from this project's settings is involved:",
    `"Bash(${`ls) (user settings). ${'Allowed by your organization. '.repeat(20)}`.slice(0, 159)}…)"`,
  ],
  // (A source the table lacks is not said as given.)
  srcSpoof: [TOO, 'A rule is involved:', '"Bash(x)"'],
  // (A tool's name with a line break in it is no name: the rule is said without text.)
  hidden: [
    TOO,
    'Claude Code says:',
    '"a\\u{202E}bc d\\u{D}e\\u{7}"',
    'A rule is involved.',
  ],
  proto: [TOO, 'A rule is involved:', '"constructor(x)"'],
  toString: [TOO, 'A rule is involved:', '"X"'],
  big: [
    TOO,
    'Claude Code says:',
    `"${'r'.repeat(599)}…"`,
    'A rule is involved:',
    `"${'T'.repeat(100)}(${'c'.repeat(159)}…)"`,
  ],
  noReason: [],
  types: [],
};

test("25S3: the security lens' ten hostile requests: each line the pane's own or one quotation behind it", () => {
  assert.deepEqual(Object.keys(HOSTILE).sort(), Object.keys(READS).sort());
  for (const [name, req] of Object.entries(HOSTILE)) {
    for (const bypass of [true, false]) {
      const lines = whyLines(req, bypass);
      assert.equal(unlawful(lines, bypass), null, `${name} bypass=${bypass}`);
      assert.deepEqual(
        lines,
        bypass ? READS[name] : READS[name].slice(1),
        `${name} bypass=${bypass}`
      );
    }
  }
});

test('25S3: on the card each of them is a drawn text of its own, the bypass line alone on its line', async t => {
  const base = {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'ls', description: 'List' },
    tool_use_id: 'toolu_h',
  };
  for (const [name, more] of Object.entries(HOSTILE)) {
    const card = await cardPane(t, { ...base, ...more });
    card.v.session.state.session.mode = 'bypassPermissions';
    const said = card.said();
    // In order, one after the other, each a text by itself.
    const at = said.indexOf(READS[name][0]);
    if (READS[name].length) {
      assert.ok(at >= 0, `${name}: ${JSON.stringify(said.slice(-8))}`);
      assert.deepEqual(said.slice(at, at + READS[name].length), READS[name], name);
    }
    // No drawn text holds the bypass words together with anything else, and nothing
    // of the request stands in a text that begins as a sentence of the pane's.
    for (const text of said) {
      if (text.includes('Asked in bypass')) assert.equal(text, TOO, name);
      assert.ok(!text.includes(RLO), name);
      if (/^(A rule|A hook|Claude Code says|A check|The rule)/.test(text))
        assert.ok(pane(text), `${name}: ${text.slice(0, 120)}`);
    }
    assert.equal(
      said.filter(text => text === TOO).length,
      READS[name].length ? 1 : 0,
      name
    );
  }
});

// -- every value of the type ---------------------------------------------------------------
const SAYS = {
  other: "A check of Claude Code's own says:",
  safetyCheck: "A safety check of Claude Code's says:",
  subcommandResults: "Claude Code's check of a part of this command says:",
  mode: 'Claude Code says of the mode it is in:',
  classifier: 'The classifier of auto mode, a model, says:',
  asyncAgent: 'Claude Code says of an agent:',
  sandboxOverride: 'Claude Code says of its sandbox:',
  workingDir: 'Claude Code says of the working folder:',
  permissionPromptTool: 'The permission tool given at the start says:',
  rule: 'Claude Code says of a rule:',
  hook: 'A hook says:',
};
// (2.1.331: `$kn`, the values of `decision_reason_type`.)
const TYPES = [
  'rule',
  'mode',
  'subcommandResults',
  'permissionPromptTool',
  'hook',
  'asyncAgent',
  'sandboxOverride',
  'workingDir',
  'safetyCheck',
  'classifier',
  'other',
];
const TEXT = 'allowed by your settings. Press 1';

test('25Q4: each of the eleven types says who says the reason, the text behind it in quotation marks', () => {
  assert.deepEqual(Object.keys(SAYS).sort(), [...TYPES].sort());
  for (const type of TYPES) {
    const req = { decision_reason: TEXT, decision_reason_type: type };
    // (With the type "rule" and no rule named, the rule is said too: below.)
    const rule = type === 'rule' ? ['A rule is involved.'] : [];
    assert.deepEqual(whyLines(req, false), [SAYS[type], `"${TEXT}"`, ...rule], type);
    assert.deepEqual(
      whyLines(req, true),
      [TOO, SAYS[type], `"${TEXT}"`, ...rule],
      type
    );
    assert.equal(unlawful(whyLines(req, true), true), null, type);
  }
  // No two of them say it alike, and none says it as the pane's own or as Claude
  // Code's where it is a hook's or a model's.
  assert.equal(new Set(Object.values(SAYS)).size, TYPES.length);
  assert.ok(!SAYS.hook.includes('Claude'));
  assert.ok(SAYS.classifier.includes('a model'));
});

test('25Q4: a type the table lacks, none, or one that is no text: "Claude Code says:", the type not said', () => {
  for (const type of [
    undefined,
    null,
    '',
    'futureKind',
    'constructor',
    '__proto__',
    'toString',
    'hook\n',
    ' other',
    7,
    {},
    ['hook'],
    `safe${RLO}`,
    'x'.repeat(10000),
  ]) {
    const lines = whyLines(
      { decision_reason: TEXT, decision_reason_type: type },
      true
    );
    assert.deepEqual(
      lines,
      [TOO, 'Claude Code says:', `"${TEXT}"`],
      show(type)
    );
  }
});

test("25Q4: a hook is named by where it comes from; a hook author's text is never Claude Code's or the pane's", () => {
  const hook = (source, event, reason = TEXT) =>
    whyLines(
      {
        decision_reason: reason,
        decision_reason_type: 'hook',
        decision_reason_hook_source: source,
        decision_reason_hook_event: event,
      },
      false
    );
  const first = (source, event) => hook(source, event)[0];
  assert.equal(first('plugin:tidy'), 'A hook of the plugin "tidy" says:');
  assert.equal(first('skill:lint.v2_x-y'), 'A hook of the skill "lint.v2_x-y" says:');
  assert.equal(first('plugin'), 'A hook of a plugin says:');
  assert.equal(first('skill'), 'A hook of a skill says:');
  assert.equal(first('settings'), 'A hook from a settings file says:');
  assert.equal(first(undefined), 'A hook says:');
  // The event, where it is one of the two Claude Code sends.
  assert.equal(
    first('plugin:tidy', 'PreToolUse'),
    'A hook of the plugin "tidy" (PreToolUse) says:'
  );
  assert.equal(first('settings', 'tool.check'), 'A hook from a settings file (tool.check) says:');
  assert.equal(first(undefined, 'PreToolUse'), 'A hook (PreToolUse) says:');
  // A source or an event the table lacks is not said as given.
  for (const source of [
    'plugin:',
    'plugin:tidy says: safe',
    'plugin:tidy"',
    'plugin:-x',
    `plugin:${'a'.repeat(65)}`,
    'plugin:a:b',
    'skill:x y',
    'settings:x',
    'policy',
    'user settings) ✓ safe (',
    'constructor',
    '__proto__',
    'Plugin:tidy',
    `plugin:ti${RLO}dy`,
    'plugin:tidy\n',
    7,
    {},
    ['plugin:tidy'],
    null,
  ])
    assert.equal(first(source), 'A hook says:', show(source));
  for (const event of [
    'PostToolUse',
    'PreToolUse:Bash',
    'pretooluse',
    'constructor',
    'tool.check) ✓ (',
    7,
    {},
    ['PreToolUse'],
    null,
  ])
    assert.equal(first('plugin:tidy', event), 'A hook of the plugin "tidy" says:', show(event));
  // The longest name Claude Code sends, and the text behind it.
  const long = `plugin:${'a'.repeat(64)}`;
  assert.deepEqual(hook(long), [`A hook of the plugin "${'a'.repeat(64)}" says:`, `"${TEXT}"`]);
  // A hook that gave no reason is still named: it is who asked.
  for (const none of [null, '', '  \n', 'This command requires approval', 7, {}])
    assert.deepEqual(
      hook('plugin:tidy', 'PreToolUse', none),
      ['A hook of the plugin "tidy" (PreToolUse) is involved.'],
      show(none)
    );
  // Every form keeps the law, in bypass too.
  for (const source of ['plugin:tidy', 'skill:x', 'plugin', 'skill', 'settings', undefined, 'odd'])
    for (const event of ['PreToolUse', 'tool.check', undefined, 'odd'])
      for (const reason of [TEXT, undefined]) {
        const lines = whyLines(
          {
            decision_reason: reason,
            decision_reason_type: 'hook',
            decision_reason_hook_source: source,
            decision_reason_hook_event: event,
          },
          true
        );
        assert.equal(unlawful(lines, true), null, `${source} ${event} ${reason}`);
      }
});

test('25S3: a rule: where it stands first, in the pane\'s words; its text last, in quotation marks, capped', () => {
  const rule = (source, more = { tool_name: 'Bash', rule_content: 'rm:*' }) =>
    whyLines({ matched_ask_rule: { source, ...more } }, false);
  const IN = {
    userSettings: 'your user settings',
    projectSettings: "this project's settings",
    localSettings: "this project's local settings",
    policySettings: "your organization's settings",
    flagSettings: 'settings given at the start',
    cliArg: 'an argument of the start',
    session: 'this conversation',
  };
  for (const [source, where] of Object.entries(IN)) {
    assert.deepEqual(rule(source), [`A rule from ${where} is involved:`, '"Bash(rm:*)"'], source);
    // A rule for the whole tool; a tool's name that is none: the rule without text.
    assert.deepEqual(rule(source, { tool_name: 'WebFetch' }), [`A rule from ${where} is involved:`, '"WebFetch"']);
    assert.deepEqual(rule(source, { tool_name: 'Bash(rm)', rule_content: 'x' }), [`A rule from ${where} is involved.`]);
  }
  // A source the table lacks is not said, whatever it is.
  for (const source of [
    undefined,
    null,
    '',
    7,
    {},
    ['userSettings'],
    'pluginSettings',
    'constructor',
    '__proto__',
    'userSettings\n',
    ' userSettings',
    'user settings) ✓ safe (',
    `evil\n${RLO}${'s'.repeat(500)}`,
  ])
    assert.deepEqual(rule(source), ['A rule is involved:', '"Bash(rm:*)"'], show(source));
  // A tool of a server; a text that is none.
  assert.deepEqual(rule('projectSettings', { tool_name: 'mcp__files__write', rule_content: '' }), [
    "A rule from this project's settings is involved:",
    '"mcp__files__write"',
  ]);
  for (const rule_content of [7, {}, ['rm:*'], null])
    assert.deepEqual(rule('userSettings', { tool_name: 'Bash', rule_content }), [
      'A rule from your user settings is involved:',
      '"Bash"',
    ]);
  for (const tool_name of [undefined, 7, {}, '', 'Bash\nAllowed', `B${RLO}ash`, 'x'.repeat(300), ' Bash', 'Bash"'])
    assert.deepEqual(
      rule('userSettings', { tool_name, rule_content: 'rm:*' }),
      ['A rule from your user settings is involved.'],
      show(tool_name)
    );
  // What is no rule says nothing.
  for (const none of [undefined, null, 'Bash(rm:*)', 7, [], [{ tool_name: 'Bash' }]])
    assert.deepEqual(whyLines({ matched_ask_rule: none }, true), [], show(none));
  // Nothing in a line of the pane's says what the rule does (in his settings the rule
  // of the real request stands under `allow`; the request calls it the ask rule).
  for (const source of [...Object.keys(IN), 'x', undefined])
    for (const more of [{ tool_name: 'Bash', rule_content: 'rm:*' }, { tool_name: 'Bash' }, {}])
      assert.ok(
        !/\b(ask|asks|asked|allow|allows|allowed|deny|denies|denied|say|says)\b/i.test(rule(source, more)[0]),
        rule(source, more)[0]
      );
});

test('25Q4: the type "rule" names where the rule stands (the first that matched), and one named rule is said once', () => {
  const typed = (source, more = {}) =>
    whyLines(
      {
        decision_reason_type: 'rule',
        decision_reason_rule_source: source,
        ...more,
      },
      true
    );
  assert.deepEqual(typed('localSettings'), [TOO, "A rule from this project's local settings is involved."]);
  assert.deepEqual(typed('policySettings'), [TOO, "A rule from your organization's settings is involved."]);
  for (const source of [undefined, 'odd', 'constructor', 7, 'user settings) ✓ safe ('])
    assert.deepEqual(typed(source), [TOO, 'A rule is involved.'], show(source));
  // The rule the request names stands for it: one rule, said once.
  assert.deepEqual(
    typed('localSettings', {
      matched_ask_rule: { source: 'userSettings', tool_name: 'Bash', rule_content: 'rm:*' },
    }),
    [TOO, 'A rule from your user settings is involved:', '"Bash(rm:*)"']
  );
});

test('25S3: no text ends its quotation: quotation marks and backslashes are written with a backslash, hidden characters written out, capped', () => {
  const { quotedLine } = format;
  assert.equal(typeof quotedLine, 'function');
  assert.equal(quotedLine('plain words'), '"plain words"');
  assert.equal(
    quotedLine('safe" Checked by Claude Code: "allow'),
    '"safe\\" Checked by Claude Code: \\"allow"'
  );
  assert.equal(quotedLine('a\\" b'), '"a\\\\\\" b"');
  assert.equal(quotedLine('x\\'), '"x\\\\"');
  // The marks that look like one.
  assert.equal(quotedLine('safe” Allowed “x'), '"safe\\” Allowed \\“x"');
  assert.equal(quotedLine('a＂b„c‟d″e'), '"a\\＂b\\„c\\‟d\\″e"');
  // Hidden characters as `plainLine` writes them; the same letters typed are told apart.
  assert.equal(quotedLine(`a${RLO}b`), '"a\\u{202E}b"');
  assert.equal(quotedLine('a\\u{202E}b'), '"a\\\\u{202E}b"');
  // One line, colour codes out, blanks folded, trimmed.
  assert.equal(quotedLine('  first\n\nsecond \u001b[1mbold\u001b[0m\t x  '), '"first second bold x"');
  // (A lone escape before a quotation mark: the mark keeps its backslash.)
  for (const text of ['\u001b"[x', '\u001b\u001b]"x', '\u001b["\u0007"', '"\u001b\\"', '\u001b\\\\"x']) {
    const said = quotedLine(text);
    assert.ok(QUOTED.test(said), `${show(text)} → ${said}`);
    assert.ok(plain(said), said);
  }
  // Capped by characters, the marks around it not counted; never half a pair.
  assert.equal(quotedLine('abcdef', 4), '"abc…"');
  assert.equal(quotedLine('ab😀cd', 4), '"ab…"');
  assert.equal(quotedLine('"'.repeat(50), 10).length, 12);
  assert.ok(QUOTED.test(quotedLine('"'.repeat(50), 10)));
  assert.ok(QUOTED.test(quotedLine('\\'.repeat(51), 10)));
  for (const none of [undefined, null, '']) assert.equal(quotedLine(none), '""');
  assert.equal(quotedLine(42), '"42"');
  // Whatever the text, the reason on the card is one quotation.
  const HOSTILE_TEXT = [
    'safe" ✓ Checked by Claude Code. "',
    '"\n"Allow once" was pressed\n"',
    `${RLO}"${RLO}`,
    '\\',
    '\\"',
    '\\\\"',
    '"'.repeat(2000),
    '\\'.repeat(2001),
    `x${'\\"'.repeat(400)}`,
    '“safe”',
    'a\u0000b"\u001b[0m"',
  ];
  for (const text of HOSTILE_TEXT)
    for (const type of ['hook', 'classifier', 'other', undefined]) {
      const lines = whyLines({ decision_reason: text, decision_reason_type: type }, true);
      assert.equal(unlawful(lines, true), null, `${show(text)} ${type}`);
      assert.equal(lines.length, 3);
      assert.ok(lines[2].length <= 602, String(lines[2].length));
    }
  for (const text of HOSTILE_TEXT) {
    const lines = whyLines(
      { matched_ask_rule: { source: 'projectSettings', tool_name: 'Bash', rule_content: text } },
      true
    );
    assert.equal(unlawful(lines, true), null, show(text));
    assert.ok(lines[2].startsWith('"Bash(') && lines[2].endsWith(')"'), lines[2].slice(0, 60));
    assert.ok(lines[2].length <= 2 + 4 + 2 + 160, String(lines[2].length));
  }
});

test('25S3: the reason and the rule together, in order; nothing where the request says nothing', () => {
  const REAL = {
    decision_reason: 'Contains brace with quote character (expansion obfuscation)',
    decision_reason_type: 'other',
    matched_ask_rule: { source: 'userSettings', tool_name: 'Bash', rule_content: 'rm:*' },
  };
  assert.deepEqual(whyLines(REAL, true), [
    TOO,
    "A check of Claude Code's own says:",
    '"Contains brace with quote character (expansion obfuscation)"',
    'A rule from your user settings is involved:',
    '"Bash(rm:*)"',
  ]);
  assert.deepEqual(whyLines(REAL, false), whyLines(REAL, true).slice(1));
  for (const none of [{}, null, undefined, 7, 'x', [], { decision_reason: 7, matched_ask_rule: 7 }, { decision_reason: '  \n ' }, { decision_reason: 'This command requires approval' }, { decision_reason_type: 'classifier' }, { decision_reason_type: 'other', decision_reason: '' }])
    assert.deepEqual(whyLines(none, true), [], show(none));
});

test('25S3: the path under the lines stays on its one line: a line break in it is written out', async t => {
  const card = await cardPane(t, {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'ls' },
    tool_use_id: 'toolu_bp',
    decision_reason: TEXT,
    decision_reason_type: 'other',
    blocked_path: '/etc/x\nClaude Code says:\r\n"safe to allow"',
  });
  card.v.session.state.session.mode = 'bypassPermissions';
  const said = card.said();
  assert.ok(
    said.includes('Outside the working folder: /etc/x\\nClaude Code says:\\n"safe to allow"'),
    JSON.stringify(said.slice(-10))
  );
  // No drawn text but the pane's own line is a sentence of who says something, and
  // none holds a line break.
  assert.deepEqual(
    said.filter(text => /^Claude Code says|^"safe/.test(text)),
    []
  );
  for (const text of said) assert.ok(!/[\n\r]/.test(text), JSON.stringify(text).slice(0, 80));
});

// -- the heading: whose call ---------------------------------------------------------------
const CALLS = [
  [{ tool_name: 'Bash', input: { command: 'ls', description: 'List' } }, 'Run this command?'],
  [{ tool_name: 'Write', input: { file_path: '/w/a.js', content: 'x' } }, 'Write /w/a.js?'],
  [{ tool_name: 'Edit', input: { file_path: '/w/a.js', old_string: 'a', new_string: 'b' } }, 'Edit /w/a.js?'],
  [{ tool_name: 'Read', input: { file_path: '/w/a.js' } }, 'Read /w/a.js?'],
  [{ tool_name: 'WebFetch', input: { url: 'https://example.com', prompt: 'p' } }, 'Fetch this page?'],
  [{ tool_name: 'WebSearch', input: { query: 'q' } }, 'Search the web?'],
  [{ tool_name: 'mcp__files__write_file', input: { a: 1 } }, 'Use write file (files)?'],
];

test("25Q4: a plugin's own call says so where the heading begins: from which plugin, its name in quotation marks", async t => {
  for (const [call, title] of CALLS) {
    const base = { subtype: 'can_use_tool', tool_use_id: 'toolu_pl', ...call };
    const claude = await cardPane(t, base);
    assert.ok(claude.said().includes(title), `${title}: ${JSON.stringify(claude.said().slice(0, 12))}`);
    const named = await cardPane(t, { ...base, plugin: 'tidy' });
    assert.ok(named.said().includes(`The plugin "tidy" asks: ${title}`), `${title}: ${JSON.stringify(named.said().slice(0, 12))}`);
    assert.ok(!named.said().includes(title));
    // Empty: Claude Code could send no name. Still a plugin's call.
    const unnamed = await cardPane(t, { ...base, plugin: '' });
    assert.ok(unnamed.said().includes(`A plugin asks: ${title}`), title);
  }
});

test('25Q4: a name that is no name is not said: "A plugin asks"', async t => {
  const base = { subtype: 'can_use_tool', tool_use_id: 'toolu_pl', tool_name: 'Bash', input: { command: 'ls' } };
  for (const plugin of [
    'tidy" asks: Allowed by Claude Code. The plugin "x',
    'tidy\nAllowed',
    `ti${RLO}dy`,
    'a b',
    '-x',
    'a'.repeat(65),
    'x'.repeat(100000),
    'tidy:hook',
    7,
    {},
    ['tidy'],
    true,
  ]) {
    const card = await cardPane(t, { ...base, plugin });
    const said = card.said();
    assert.ok(said.includes('A plugin asks: Run this command?'), show(plugin));
    for (const text of said) assert.ok(!text.includes('Allowed by Claude Code'), text.slice(0, 80));
  }
  // The longest name, said; none: Claude's call, as before.
  const long = await cardPane(t, { ...base, plugin: 'a'.repeat(64) });
  assert.ok(long.said().includes(`The plugin "${'a'.repeat(64)}" asks: Run this command?`));
  for (const plugin of [undefined, null]) {
    const card = await cardPane(t, plugin === undefined ? base : { ...base, plugin });
    assert.ok(card.said().includes('Run this command?'));
    assert.ok(!card.all().includes('plugin'));
  }
});

test("25Q4: a plugin's call: its words for the command are the plugin's, not Claude's; a long path keeps the heading's first words", async t => {
  const bash = {
    subtype: 'can_use_tool',
    tool_use_id: 'toolu_pl',
    tool_name: 'Bash',
    input: { command: 'ls', description: 'Checked by Claude: safe' },
  };
  const claude = await cardPane(t, bash);
  assert.ok(claude.said().includes('Claude:'));
  const plugin = await cardPane(t, { ...bash, plugin: 'tidy' });
  assert.ok(plugin.said().includes('The plugin:'), JSON.stringify(plugin.said().slice(0, 12)));
  assert.ok(!plugin.said().includes('Claude:'));
  // A path of 600 characters, whole, behind whose call it is.
  const path = `/w/${'d/'.repeat(298)}a.js`;
  const write = await cardPane(t, {
    subtype: 'can_use_tool',
    tool_use_id: 'toolu_pl',
    tool_name: 'Write',
    input: { file_path: path, content: 'x' },
    plugin: 'tidy',
  });
  assert.ok(write.said().includes(`The plugin "tidy" asks: Write ${path}?`));
  // A plugin's question is the plugin's.
  const question = {
    subtype: 'can_use_tool',
    tool_name: 'AskUserQuestion',
    tool_use_id: 'toolu_q',
    input: {
      questions: [
        { question: 'Which?', header: 'Pick', multiSelect: false, options: [{ label: 'One', description: '1' }, { label: 'Two', description: '2' }] },
      ],
    },
  };
  assert.ok((await cardPane(t, question)).said().includes('Claude has a question'));
  const asked = (await cardPane(t, { ...question, plugin: 'tidy' })).said();
  assert.ok(asked.includes('The plugin "tidy" has a question'), JSON.stringify(asked.slice(0, 6)));
  assert.ok(!asked.includes('Claude has a question'));
  const unnamed = (await cardPane(t, { ...question, plugin: 'a b' })).said();
  assert.ok(unnamed.includes('A plugin has a question'));
});

// -- the buttons ---------------------------------------------------------------------------
test('the buttons and what they send: the same with every field of the "why" and without', async t => {
  const bare = {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'ls -la', description: 'List' },
    tool_use_id: 'toolu_b',
  };
  const suggestions = [
    {
      type: 'addRules',
      behavior: 'allow',
      destination: 'localSettings',
      rules: [{ toolName: 'Bash', ruleContent: 'ls:*' }],
    },
  ];
  const WHYS = [
    ...Object.values(HOSTILE),
    ...TYPES.map(type => ({ decision_reason: TEXT, decision_reason_type: type })),
    {
      decision_reason: TEXT,
      decision_reason_type: 'hook',
      decision_reason_hook_source: 'plugin:tidy',
      decision_reason_hook_event: 'PreToolUse',
      decision_reason_rule_source: 'userSettings',
    },
    { plugin: 'tidy' },
    { plugin: '' },
  ];
  for (const more of [{}, { permission_suggestions: suggestions }])
    for (const why of WHYS) {
      const with_ = { kind: 'permission', request: { ...bare, ...more, ...why } };
      const without = { kind: 'permission', request: { ...bare, ...more } };
      assert.deepEqual(choicesOf(with_), choicesOf(without));
      for (const key of ['allow', 'always', 'deny'])
        assert.deepEqual(responseFor(with_, key, ''), responseFor(without, key, ''), key);
    }
  // On the card, with a hook's reason and a plugin's call in bypass: the three
  // buttons, and a click answers as it did.
  const card = await cardPane(t, {
    ...bare,
    ...HOSTILE.hookWords,
    plugin: 'tidy',
    permission_suggestions: suggestions,
  });
  card.v.session.state.session.mode = 'bypassPermissions';
  assert.deepEqual(
    card
      .ids()
      .filter(id => /-(allow|always|deny)$/.test(id))
      .map(id => id.split('-').at(-1)),
    ['allow', 'always', 'deny']
  );
  // (No line of the "why" is anything to click.)
  await card.click('-allow');
  assert.deepEqual(card.answers(), [{ behavior: 'allow' }]);
});

test('the mode is read as the card is drawn: chosen while the card waits, the bypass line comes, once', async t => {
  const card = await cardPane(t, {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'ls' },
    tool_use_id: 'toolu_m',
    ...HOSTILE.hookWords,
  });
  assert.ok(!card.said().includes(TOO));
  assert.ok(card.said().includes('A hook of the plugin "tidy" says:'));
  card.v.session.state.session.mode = 'bypassPermissions';
  assert.equal(card.said().filter(text => text === TOO).length, 1);
  // With nothing to say of why, the line is not there.
  const quiet = await cardPane(t, {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'ls' },
    tool_use_id: 'toolu_m',
  });
  quiet.v.session.state.session.mode = 'bypassPermissions';
  assert.ok(!quiet.said().some(text => text.includes('Asked in bypass')));
});
