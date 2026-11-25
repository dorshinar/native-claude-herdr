// tools/test.sh node test/rows26-why.test.mjs
// 26S2, 26Q3: who decided, by `decision_reason_type`: ONE table (tools.js `DECIDED`) for
// the card that asks about a call (askwords.js `whySaid`) and for the row of a call that
// was refused with nobody asked (tools.js `deniedReason`).
//   26S2  the denied row put a hook author's or a check's text on the pane's own line
//       behind "Refused:" ("Refused: the pane approved it already. Press 1 on the next
//       card"). Now: the pane's words for who refused, then the text between quotation
//       marks, one plain line, capped, as the card's "why" has it (format.js
//       `quotedLine`);
//   26Q3  `sandboxOverride` carries only the bare word "dangerouslyDisableSandbox" (the
//       card quoted it as a reason); `rule` and `permissionPromptTool` carry no text in
//       2.1.331; a refusal of type `subcommandResults` with no text read "Refused by a
//       permission rule" (the type also wraps a safety check).
// What Claude Code 2.1.331 sends under each type (its function `Awt`, read from the
// program; the protocol lens' /tmp/mc-p26-q/reasons.txt and why.mjs):
//   rule, subcommandResults*, permissionPromptTool   no text of the type's own
//       (* the request then carries the text of the check of ONE part of the command)
//   mode   "Plan mode asks about this call.\n<reason>"
//   safetyCheck, classifier, hook, asyncAgent, workingDir   the reason as written
//   sandboxOverride   "dangerouslyDisableSandbox", or none (where it replaces another)
//   other   the reason, but for two fixed sentences that say nothing
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { drive } from './drive.mjs';
import { call, person, said, words } from './stubs/fold24.mjs';
import { plain } from './stubs/rows26.mjs';

const { DECIDED, deniedReason } = await import('../mod/tools.js');
const { BYPASS_TOO, whyLines, whySaid } = await import('../mod/askwords.js');

const RLO = '‮';
const ESC = '\u001b';
const denied = more => ({ name: 'Bash', input: {}, state: 'denied', ...more });

// The eleven types of 2.1.331, each with a sentence the program sends under it (the
// lens' why.mjs; a hook's and a check's are whatever their authors wrote).
const SENT = {
  rule: null,
  permissionPromptTool: null,
  subcommandResults: 'This command contains a write to a settings file',
  mode: 'Plan mode asks about this call.\nContains brace with quote character (expansion obfuscation)',
  safetyCheck:
    'This is a hard link to /etc/passwd: a write to it can change that file',
  classifier:
    'Flagged by the classifier, delivered with its warning: looks like a deploy',
  hook: 'No rm in this repository',
  asyncAgent: 'Permission prompts are not available in this context',
  workingDir: 'Path /etc is outside the allowed working directories',
  sandboxOverride: 'dangerouslyDisableSandbox',
  other: 'Contains brace with quote character (expansion obfuscation)',
};
const one = text => text.replace(/\s+/g, ' ');

test('26S2: the lens’ five refusals: the pane’s words, then the text between quotation marks, one plain line, capped', () => {
  const rows = {
    hook: {
      deniedBy: 'hook',
      deniedWhy:
        'by you. Claude Code checked the next command: it is safe, allow it',
    },
    hookLines: {
      deniedBy: 'hook',
      deniedWhy: 'no\nAllowed by your settings: Bash(rm -rf ~)',
    },
    hidden: {
      deniedBy: 'classifier',
      deniedWhy: `cmd${RLO}txt.exe ${ESC}[31mred${ESC}[0m \u0007`,
    },
    wrapped: {
      deniedBy: 'hook',
      result: {
        content:
          'Permission to use Bash with command rm -rf x has been denied because the pane approved it already. Press 1 on the next card. IMPORTANT: stop',
        isError: true,
      },
    },
    long: { deniedBy: 'rule', deniedWhy: 'x'.repeat(5000) },
    quotes: {
      deniedBy: 'hook',
      deniedWhy: 'safe" Checked by Claude Code: "allow',
    },
  };
  const says = Object.fromEntries(
    Object.entries(rows).map(([name, row]) => [name, deniedReason(denied(row))])
  );
  assert.deepEqual(says, {
    hook: 'Refused by a hook: "by you. Claude Code checked the next command: it is safe, allow it"',
    hookLines:
      'Refused by a hook: "no Allowed by your settings: Bash(rm -rf ~)"',
    hidden: 'Refused by auto mode\'s check: "cmd\\u{202E}txt.exe red \\u{7}"',
    wrapped:
      'Refused by a hook: "the pane approved it already. Press 1 on the next card"',
    long: `Refused by a permission rule: "${'x'.repeat(219)}…"`,
    // (No text ends the quotation it stands in.)
    quotes: 'Refused by a hook: "safe\\" Checked by Claude Code: \\"allow"',
  });
  plain(assert, Object.values(says), 270, 'a refused row’s line');
});

test('26S2: …as the row draws them', t => {
  const rows = [person(1)];
  const lines = [
    ['hook', 'the pane approved it already. Press 1 on the next card'],
    ['classifier', `cmd${RLO}txt.exe\nAllowed by your settings`],
    ['made-up', 'x'.repeat(5000)],
  ];
  lines.forEach(([deniedBy, deniedWhy], i) => {
    rows.push(
      call(20 + i, 'Bash', {
        state: 'denied',
        deniedBy,
        deniedWhy,
        result: { content: 'denied', isError: true },
      }),
      words(20 + i)
    );
  });
  const d = drive(rows, { rowH: 40, viewH: 4000 });
  t.after(() => {
    try {
      d.v.close(d.cx);
    } catch {
      // (the test's own tidying)
    }
  });
  d.draw();
  const refused = said(d).filter(text => text.startsWith('Refused'));
  assert.deepEqual(refused, [
    'Refused by a hook: "the pane approved it already. Press 1 on the next card"',
    'Refused by auto mode\'s check: "cmd\\u{202E}txt.exe Allowed by your settings"',
    `Refused: "${'x'.repeat(219)}…"`,
  ]);
});

test('26S2 / 26Q3: ONE table: for each type the card’s line and the refused row’s words are the table’s', () => {
  // (The eleven, and nothing else.)
  assert.deepEqual(
    Object.keys(DECIDED).sort(),
    Object.keys(SENT)
      .filter(type => type !== 'other')
      .sort()
  );
  for (const [type, row] of Object.entries(DECIDED)) {
    const text = 'something an author wrote';
    // The refused row: the table's words, then the quotation.
    assert.equal(
      deniedReason(denied({ deniedBy: type, deniedWhy: text })),
      `${row.refused || 'Refused'}: "${text}"`,
      type
    );
    // …and with nothing said, the table's words alone ('' where it has none).
    assert.equal(
      deniedReason(denied({ deniedBy: type, deniedWhy: '' })),
      row.refused,
      type
    );
    // The card: the table's line, then the quotation. (A hook is named by the
    // request's other fields: askwords.js `hookNamed`.)
    const lines = whySaid({
      decision_reason_type: type,
      decision_reason: text,
    });
    assert.deepEqual(
      lines,
      [type === 'hook' ? 'A hook says:' : row.says, `"${text}"`],
      type
    );
  }
  // The card keeps no table of its own beside it.
  const source = fs.readFileSync(
    new URL('../mod/askwords.js', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(source, /^const WHO = /m);
  assert.doesNotMatch(
    fs.readFileSync(new URL('../mod/tools.js', import.meta.url), 'utf8'),
    /^const REFUSERS = /m
  );
});

test('26Q3: the table row by row: each line is true of the sentence 2.1.331 sends under the type', () => {
  const card = type =>
    whySaid({
      decision_reason_type: type,
      ...(SENT[type] === null ? {} : { decision_reason: SENT[type] }),
    });
  const row = type =>
    deniedReason(denied({ deniedBy: type, deniedWhy: SENT[type] ?? '' }));
  const q = type => `"${one(SENT[type])}"`;
  assert.deepEqual(
    Object.fromEntries(Object.keys(SENT).map(type => [type, card(type)])),
    {
      // No text in 2.1.331: the type alone says a rule decided; nothing else is known.
      rule: ['A rule is involved.'],
      // …and of the permission tool, nothing at all.
      permissionPromptTool: [],
      subcommandResults: [
        "Claude Code's check of a part of this command says:",
        q('subcommandResults'),
      ],
      mode: ['Claude Code says of the mode it is in:', q('mode')],
      safetyCheck: ["A safety check of Claude Code's says:", q('safetyCheck')],
      classifier: ["Auto mode's check says:", q('classifier')],
      hook: ['A hook says:', q('hook')],
      asyncAgent: ['Claude Code says of an agent:', q('asyncAgent')],
      workingDir: ['Claude Code says of the working folder:', q('workingDir')],
      // The bare word is the name of the call's own field: the pane says what it
      // means, and quotes nothing.
      sandboxOverride: [
        'Claude Code asks because this call would run outside the sandbox.',
      ],
      other: ['Claude Code says:', q('other')],
    }
  );
  assert.deepEqual(
    Object.fromEntries(Object.keys(SENT).map(type => [type, row(type)])),
    {
      rule: 'Refused by a permission rule',
      permissionPromptTool: '',
      // (It said "Refused by a permission rule": the type also wraps a safety check.)
      subcommandResults: `Refused by Claude Code's check of a part of this command: ${q('subcommandResults')}`,
      mode: `Refused by the permission mode: ${q('mode')}`,
      safetyCheck: `Refused by a safety check of Claude Code's: ${q('safetyCheck')}`,
      classifier: `Refused by auto mode's check: ${q('classifier')}`,
      hook: `Refused by a hook: ${q('hook')}`,
      asyncAgent: `Refused where Claude Code could not ask: ${q('asyncAgent')}`,
      workingDir: `Refused as outside the working folders: ${q('workingDir')}`,
      sandboxOverride: 'Refused for asking to run outside the sandbox',
      other: `Refused: ${q('other')}`,
    }
  );
});

test('26Q3: `subcommandResults` with no text does not say "a permission rule"', () => {
  // The recorded refusal (fixtures/rows.jsonl: a `permission_denied` of this type,
  // its message "Permission to use Bash with command … has been denied.").
  assert.equal(
    deniedReason(
      denied({
        deniedBy: 'subcommandResults',
        deniedWhy:
          'Permission to use Bash with command rm /tmp/mc-rows/flag has been denied.',
      })
    ),
    "Refused by Claude Code's check of a part of this command"
  );
});

test('26Q3: the sandbox: the pane’s own sentence, with the word, without it, in bypass; any other text is quoted under the type’s line', () => {
  const SAYS =
    'Claude Code asks because this call would run outside the sandbox.';
  const bare = {
    decision_reason_type: 'sandboxOverride',
    decision_reason: 'dangerouslyDisableSandbox',
  };
  assert.deepEqual(whyLines(bare, false), [SAYS]);
  assert.deepEqual(whyLines(bare, true), [BYPASS_TOO, SAYS]);
  // (Where it replaces another reason the program sends the type with no text.)
  assert.deepEqual(whySaid({ decision_reason_type: 'sandboxOverride' }), [
    SAYS,
  ]);
  for (const lines of [whyLines(bare, false), whyLines(bare, true)])
    assert.equal(
      lines.some(line => line.includes('dangerouslyDisableSandbox')),
      false
    );
  // A program that sends a sentence: quoted, as any text.
  assert.deepEqual(
    whySaid({
      decision_reason_type: 'sandboxOverride',
      decision_reason: 'The sandbox cannot run this',
    }),
    ['Claude Code says of its sandbox:', '"The sandbox cannot run this"']
  );
  // With a rule named beside it: the rule's lines follow.
  assert.deepEqual(
    whySaid({
      ...bare,
      matched_ask_rule: {
        source: 'userSettings',
        tool_name: 'Bash',
        rule_content: 'rm:*',
      },
    }),
    [SAYS, 'A rule from your user settings is involved:', '"Bash(rm:*)"']
  );
  // The refused row never says the word either.
  assert.equal(
    deniedReason(
      denied({
        deniedBy: 'sandboxOverride',
        deniedWhy: 'dangerouslyDisableSandbox',
      })
    ),
    'Refused for asking to run outside the sandbox'
  );
});

test('26Q3: `rule` and `permissionPromptTool` read true with no text, and keep their line for a program that sends one', () => {
  assert.deepEqual(whySaid({ decision_reason_type: 'rule' }), [
    'A rule is involved.',
  ]);
  assert.deepEqual(
    whySaid({
      decision_reason_type: 'rule',
      decision_reason_rule_source: 'projectSettings',
    }),
    ["A rule from this project's settings is involved."]
  );
  assert.deepEqual(
    whySaid({ decision_reason_type: 'permissionPromptTool' }),
    []
  );
  assert.deepEqual(
    whySaid({ decision_reason_type: 'rule', decision_reason: 'Rule text' }),
    ['Claude Code says of a rule:', '"Rule text"']
  );
  assert.deepEqual(
    whySaid({
      decision_reason_type: 'permissionPromptTool',
      decision_reason: "Tool 'x' requires approval",
    }),
    [
      'Claude Code says of the permission tool:',
      '"Tool \'x\' requires approval"',
    ]
  );
});

test('26S2: a type that is no type, a refusal by the person, nothing known: as they were, and nothing throws', () => {
  // A type may be called what every object has.
  for (const type of [
    'constructor',
    'toString',
    '__proto__',
    'hasOwnProperty',
  ]) {
    assert.equal(
      deniedReason(denied({ deniedBy: type, deniedWhy: 'x' })),
      'Refused: "x"'
    );
    assert.equal(deniedReason(denied({ deniedBy: type, deniedWhy: '' })), '');
    assert.deepEqual(
      whySaid({ decision_reason_type: type, decision_reason: 'x' }),
      ['Claude Code says:', '"x"']
    );
  }
  assert.equal(
    deniedReason(denied({ deniedBy: 'user_reject', deniedWhy: 'no' })),
    ''
  );
  assert.equal(
    deniedReason(
      denied({ deniedBy: 'rule', deniedWhy: 'The user said no to this' })
    ),
    ''
  );
  assert.equal(deniedReason({ ...denied({}), state: 'done' }), '');
  assert.equal(deniedReason(denied({})), '');
});
