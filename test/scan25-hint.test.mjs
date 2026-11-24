// tools/test.sh node test/scan25-hint.test.mjs
// 25Q1. A headless Claude Code answers a command only its terminal runs in Claude's
// name, and says what the answer is beside the words: `local_command_outcome:
// {kind: "unavailable_headless"}` (2.1.327 to 2.1.331 all carry the kind; the words
// differ by command and by version). The pane read the kind nowhere: its line that says
// how to run the command in a terminal went by ONE sentence, which 2.1.331 uses for four
// names ("…doesn't start in this kind of session…"). Every other built-in a headless
// session lacks ("/radio isn't available in this environment.") got no line. Reached
// where no list of the program's commands is read and for every name that list misses
// (a hidden one as /heapdump, which the recorded start names itself).
// Now the note keeps Claude Code's own word (store.js: `outcome`), and the line goes by
// it. Not where Claude Code says the command is turned off by a setting: a terminal
// would not run it either, and its own sentence says that as it is.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { terminalPane } from './stubs/term24.mjs';

// What a headless 2.1.331 said to "/ship", as it came (recorded 2026-11-24).
const RECORDED = readFileSync(
  new URL('./golden/ship-2.1.331.jsonl', import.meta.url),
  'utf8'
)
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const START = RECORDED.filter(
  d => d.subtype === 'init' || d.subtype === 'commands_changed'
);
const REFUSAL = RECORDED.find(d => d.type === 'assistant');
const SHIP = REFUSAL.message.content[0].text;

// The recorded line with other words and another outcome (null: none said).
function answer(text, outcome) {
  const line = structuredClone(REFUSAL);
  line.message.content[0].text = text;
  line.local_command_source = `<local-command-stdout>${text}</local-command-stdout>`;
  if (outcome === null) delete line.local_command_outcome;
  else if (outcome !== undefined) line.local_command_outcome = outcome;
  return line;
}
const HEADLESS = { kind: 'unavailable_headless' };
// (26Q1: "may run", not "runs only": the program's commands are not read in these
// panes, and Claude Code's word is all the pane has of the name. Where the pane knows
// more, and for a name the program switches off: test/term26-scan.test.mjs.)
const hintFor = line =>
  `/${line.slice(1).split(' ')[0]} may run in a terminal's Claude Code. /terminal ${line} opens one on this conversation with that typed, for you to press Enter there.`;

// His "/" line by his own Enter in a pane whose Claude Code started as the recorded one
// did, then Claude Code's answer; what the pane's line says a second later.
async function said(t, typed, line) {
  const m = await terminalPane(t, { known: null });
  for (const d of START) logged(m.v, m.cx, 'c', d);
  m.type(typed);
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), [`user ${typed}`], 'it went to Claude Code');
  logged(m.v, m.cx, 'c', line);
  assert.equal(m.line(), null);
  await m.seconds(1);
  return { m, line: m.line(), row: m.v.session.state.items.at(-1) };
}

test('the recorded answer to "/ship": the note keeps Claude Code\'s own word of it, and the pane says how to run it', async t => {
  assert.equal(
    SHIP,
    "Nothing started. Claude Code's built-in /ship doesn't start in this kind of session. Run claude in a terminal, and type it there."
  );
  assert.deepEqual(REFUSAL.local_command_outcome, HEADLESS);
  const got = await said(t, '/ship high', REFUSAL);
  assert.equal(got.row.kind, 'notice');
  assert.equal(got.row.subtype, 'command_output');
  assert.equal(got.row.text, SHIP);
  assert.equal(got.row.outcome, 'unavailable_headless');
  assert.equal(got.line, hintFor('/ship high'));
  assert.equal(got.m.v.failed.news, true, 'news, not a failure');
});

// The program's other wordings for the same outcome (2.1.331's text: `/${name} isn't
// available in this environment.` and `/${name} opens an interactive panel and isn't
// available in this environment. Run it from the Claude Code terminal instead.`).
for (const [typed, text] of [
  ['/radio', "/radio isn't available in this environment."],
  ['/heapdump', "/heapdump isn't available in this environment."],
  [
    '/later now',
    "/later opens an interactive panel and isn't available in this environment. Run it from the Claude Code terminal instead.",
  ],
  // (Words the pane has never seen, under the same word of Claude Code's.)
  ['/later', 'Some sentence of a version to come.'],
])
  test(`"${typed}" answered "${text.slice(0, 60)}" as unavailable in a headless session: the pane says how to run it`, async t => {
    const got = await said(t, typed, answer(text, HEADLESS));
    assert.equal(got.row.outcome, 'unavailable_headless');
    assert.equal(got.line, hintFor(typed));
  });

test('a command that is turned off by a setting is said as Claude Code says it: a terminal would not run it either', async t => {
  const off =
    "Nothing started. Claude Code's built-in /ship is turned off while CLAUDE_CODE_DISABLE_SHIP is set.";
  const got = await said(t, '/ship', answer(off, HEADLESS));
  assert.equal(got.row.text, off);
  assert.equal(got.row.outcome, 'unavailable_headless');
  assert.equal(got.line, null);
  // Said of nothing later either: the line was looked at once.
  await got.m.seconds(5);
  assert.equal(got.m.line(), null);
});

for (const [what, text, outcome] of [
  [
    'a name nobody has',
    'Unknown command: /thme. Did you mean /theme?',
    { kind: 'unknown', suggestion: 'theme' },
  ],
  ['a command that ran and failed', 'Could not do it.', { kind: 'failed' }],
  [
    'a change that applies after a restart',
    'Restart Claude Code to apply.',
    { kind: 'restart_required' },
  ],
  ['a kind of a version to come', 'Something new.', { kind: 'held_for_later' }],
  ["a command's plain output", 'Context: 12% used', null],
  // (The sentence alone is not Claude Code's word of the outcome: every version that
  // has the sentence says the kind beside it.)
  ['the sentence with no word of the outcome', SHIP, null],
])
  test(`${what}: no line of the pane's`, async t => {
    const got = await said(t, '/thme', answer(text, outcome));
    assert.equal(got.row.text, text);
    assert.equal(got.row.outcome, outcome?.kind);
    assert.equal(got.line, null);
  });

test('what stands where the outcome is expected is kept only as a short word', async t => {
  for (const odd of [
    { kind: 7 },
    { kind: '' },
    { kind: 'x'.repeat(41) },
    { kind: 'Unavailable Headless' },
    { kind: ['unavailable_headless'] },
    'unavailable_headless',
    7,
    [],
  ]) {
    const got = await said(t, '/later', answer('Words.', odd));
    assert.equal(got.row.text, 'Words.');
    assert.equal('outcome' in got.row, false, JSON.stringify(odd));
    assert.equal(got.line, null);
  }
});

test('a line with a character the pane cannot type there: the hint promises no more than the opening', async t => {
  const got = await said(
    t,
    '/later:on',
    answer("/later:on isn't available in this environment.", HEADLESS)
  );
  assert.equal(
    got.line,
    "/later:on may run in a terminal's Claude Code. /terminal /later:on opens one on this conversation; the line has a character the pane cannot type there (:): type it there yourself."
  );
});
