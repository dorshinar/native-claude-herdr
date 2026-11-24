// tools/test.sh node test/w25-why.test.mjs
// 25W1, 25W2: the pane's own sentence over a request's reason says no more than the
// request tells (`ref/protocol/control.can_use_tool.txt`; the reasons below are the
// words lens' list of what Claude Code 2.1.331 sends under each type:
// /tmp/mc-p25-w/src/test/p25w-why.mjs, copied).
//
// What stood there:
//   - `classifier`: "The classifier of auto mode, a model, says:" over Claude Code's own
//     fixed sentences ("Classifier unavailable"): no model spoke;
//   - `permissionPromptTool`: "The permission tool given at the start says:" over Claude
//     Code's own "Tool 'X' requires approval…": the tool said nothing;
//   - a hook whose source is `settings`: "A hook from a settings file says:": the
//     protocol's `settings` is "any other hook, such as one the SDK host registered";
//   - `other`: "A check of Claude Code's own says:": the type is the one for everything
//     that has no type of its own (an organization's limit on a server's tool comes
//     under it too: `decision_reason_code` "org_ask_ceiling").
// NOTHING backs a hook's or a classifier's request but the protocol's text and
// 2.1.331's: none was seen live.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { whyLines } = await import('../mod/askwords.js');

const first = req => whyLines(req, false)[0];
const says = (type, reason) =>
  first({ decision_reason_type: type, decision_reason: reason });

// Each type with a reason Claude Code really gives, and the pane's sentence over it.
const ROWS = [
  [
    'other',
    'Contains brace with quote character (expansion obfuscation)',
    'Claude Code says:',
  ],
  [
    'safetyCheck',
    'Claude requested permissions to edit /home/u/.bashrc which is a sensitive file.',
    "A safety check of Claude Code's says:",
  ],
  [
    'subcommandResults',
    'This Bash command contains multiple operations. The following part requires approval: rm -rf build',
    "Claude Code's check of a part of this command says:",
  ],
  [
    'mode',
    'Current permission mode (Plan Mode) requires approval for this Bash command',
    'Claude Code says of the mode it is in:',
  ],
  ['classifier', 'Classifier unavailable', "Auto mode's check says:"],
  [
    'classifier',
    'Auto mode classifier transcript exceeded context window — falling back to manual approval (try /compact to reduce conversation size)',
    "Auto mode's check says:",
  ],
  [
    'classifier',
    'This call is part of a reply that began before the switch to auto mode, so Claude must send it again for auto mode to check it',
    "Auto mode's check says:",
  ],
  [
    'classifier',
    "Claude's automatic safety check flagged this action, so it hasn't run. Allow it only if you asked Claude to do this.",
    "Auto mode's check says:",
  ],
  [
    'classifier',
    'The command deletes files outside the project.',
    "Auto mode's check says:",
  ],
  [
    'asyncAgent',
    'tool requires user interaction; no prompt available in headless mode',
    'Claude Code says of an agent:',
  ],
  [
    'sandboxOverride',
    'Run outside of the sandbox',
    'Claude Code says of its sandbox:',
  ],
  [
    'workingDir',
    'Path is outside allowed working directories',
    'Claude Code says of the working folder:',
  ],
  [
    'permissionPromptTool',
    "Tool 'mcp__gate__approve' requires approval for this Bash command",
    'Claude Code says of the permission tool:',
  ],
  [
    'rule',
    "Permission rule 'Bash(rm:*)' from user settings requires approval for this Bash command",
    'Claude Code says of a rule:',
  ],
];

test('25W1, 25W2: every type of reason, with a text Claude Code really gives: the sentence over it', () => {
  for (const [type, reason, want] of ROWS) {
    assert.deepEqual(
      whyLines({ decision_reason_type: type, decision_reason: reason }, false),
      [want, `"${reason}"`],
      type
    );
  }
});

test('25W1: no sentence of the pane says a model spoke: Claude Code sends `classifier` with sentences of its own', () => {
  for (const [type, reason] of ROWS)
    assert.doesNotMatch(says(type, reason), /\bmodel\b|classifier/i, type);
});

test("25W2: the permission tool is spoken OF, not quoted: the text under that type is Claude Code's", () => {
  const line = says(
    'permissionPromptTool',
    "Tool 'stdio' requires approval for this Bash command"
  );
  assert.equal(line, 'Claude Code says of the permission tool:');
  assert.doesNotMatch(line, /tool .*says:$/);
});

test('25W2: a hook whose source is `settings` is "a hook": the word means any other hook, not a settings file', () => {
  const hook = (source, event, reason = 'rm is not allowed in this repo') =>
    whyLines(
      {
        decision_reason: reason,
        decision_reason_type: 'hook',
        decision_reason_hook_source: source,
        decision_reason_hook_event: event,
      },
      false
    );
  assert.deepEqual(hook('settings'), [
    'A hook says:',
    '"rm is not allowed in this repo"',
  ]);
  assert.deepEqual(
    hook('settings', 'PreToolUse')[0],
    'A hook (PreToolUse) says:'
  );
  assert.deepEqual(
    hook('settings', 'tool.check')[0],
    'A hook (tool.check) says:'
  );
  assert.deepEqual(hook('settings', 'PreToolUse', null), [
    'A hook (PreToolUse) is involved.',
  ]);
  // The sources that DO say where a hook comes from still say it.
  assert.equal(hook('plugin:tidy')[0], 'A hook of the plugin "tidy" says:');
  assert.equal(hook('skill')[0], 'A hook of a skill says:');
  // No line of a hook names a settings file, whatever the source.
  for (const source of [
    'settings',
    'settings:x',
    'userSettings',
    'plugin',
    'skill:ship',
    undefined,
  ])
    for (const line of hook(source, 'PreToolUse'))
      assert.doesNotMatch(line, /settings file/, String(source));
});

test('25W2: `other` tells nothing of who checked: it reads as a type the table lacks', () => {
  const reason = 'Contains brace with quote character (expansion obfuscation)';
  assert.equal(says('other', reason), says('aTypeOfLater', reason));
  assert.equal(says('other', reason), says(undefined, reason));
  // The request of this project's own log (2.1.331, bypass mode), whole.
  assert.deepEqual(
    whyLines(
      {
        decision_reason: reason,
        decision_reason_type: 'other',
        matched_ask_rule: {
          source: 'userSettings',
          tool_name: 'Bash',
          rule_content: 'rm:*',
        },
      },
      true
    ),
    [
      'Asked in bypass mode too.',
      'Claude Code says:',
      `"${reason}"`,
      'A rule from your user settings is involved:',
      '"Bash(rm:*)"',
    ]
  );
});

test('25W2: under "Claude Code says of a rule:" no line says again that a rule is involved; where it stands is said', () => {
  const reason = "Permission rule 'Bash(rm:*)' from user settings requires approval for this Bash command";
  const rule = more => whyLines({ decision_reason_type: 'rule', ...more }, false);
  // (said once)
  assert.deepEqual(rule({ decision_reason: reason }), ['Claude Code says of a rule:', `"${reason}"`]);
  assert.deepEqual(rule({ decision_reason: reason, decision_reason_rule_source: 'userSettings' }), [
    'Claude Code says of a rule:',
    `"${reason}"`,
    'A rule from your user settings is involved.',
  ]);
  // With no text the type alone is said, as before.
  assert.deepEqual(rule({}), ['A rule is involved.']);
  assert.deepEqual(rule({ decision_reason_rule_source: 'madeUp' }), ['A rule is involved.']);
});
