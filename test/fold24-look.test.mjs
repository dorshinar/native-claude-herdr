// tools/test.sh node test/fold24-look.test.mjs
// The way back: "/tools open" is the look before the calls folded, "/tools folded" the
// default, for the pane until it is closed; /help lists the command as any other.
// And what the fold is for, in numbers: the lines every recording draws, all its rows at
// once, in the look before (as counted on the code before the change: BEFORE) and now.
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import {
  call,
  kids,
  lineSays,
  linesOf,
  person,
  recordings,
  said,
  words,
} from './stubs/fold24.mjs';

const { apply, createState } = await import('../mod/store.js');
const { recentRows } = await import('../mod/transcript.js');
const { COMMANDS, commandNamed } = await import('../mod/commands.js');

const kit = globalThis.__kit;
const shows = (d, text) => said(d).some(line => line.includes(text));

test('"/tools open" is the look before; "/tools folded" and a bare "/tools" come back; /help lists it', async () => {
  const one = call(1);
  const d = drive([person(0), one, words(9)]);
  globalThis.__notified = [];
  assert.equal(shows(d, 'printed 1'), false);
  await d.v.runLocal('tools', 'open', d.cx);
  d.run(300);
  assert.equal(d.v.toolsOpen, true);
  assert.equal(
    shows(d, 'printed 1'),
    true,
    'the output shows by itself, as before'
  );
  assert.equal(
    globalThis.__notified.at(-1)[1].title,
    'Tool calls show what they did'
  );
  await d.v.runLocal('tools', 'folded', d.cx);
  d.run(300);
  assert.equal(shows(d, 'printed 1'), false);
  assert.equal(globalThis.__notified.at(-1)[1].title, 'Tool calls are folded');
  await d.v.runLocal('tools', '', d.cx);
  d.run(300);
  assert.equal(shows(d, 'printed 1'), true, 'with no word: the other look');
  await d.v.runLocal('tools', ' Folded ', d.cx);
  d.run(300);
  assert.equal(shows(d, 'printed 1'), false);
  await d.v.runLocal('tools', 'sideways', d.cx);
  assert.equal(d.v.error, 'Usage: /tools open, or /tools folded');
  assert.equal(d.v.toolsOpen, false, 'and nothing changed');
  globalThis.__notified = undefined;
  // /help draws the table, row by row.
  const row = commandNamed('tools');
  assert.ok(COMMANDS.includes(row));
  assert.equal(row.hint, '[open | folded]');
  assert.match(row.description, /folded/);
});

test('in the look before, only quiet steps of the turns before the last message fold, and Ctrl+O leaves a run as it is', async () => {
  const d = drive([
    person(0),
    call(1, 'Read'),
    call(2, 'Read'),
    call(3, 'Grep'),
    words(4),
    call(5),
    call(6),
    call(7),
    words(8),
    person(10),
    call(11, 'Read'),
    call(12, 'Read'),
    call(13, 'Read'),
    words(99),
  ]);
  assert.deepEqual(kids(d), [
    'u0',
    'fold:tool:c1',
    'a4',
    'fold:tool:c5',
    'a8',
    'u10',
    'fold:tool:c11',
    'a99',
  ]);
  await d.v.runLocal('tools', 'open', d.cx);
  d.run(300);
  assert.deepEqual(kids(d), [
    'u0',
    'fold:tool:c1',
    'a4',
    'tool:c5',
    'tool:c6',
    'tool:c7',
    'a8',
    'u10',
    'tool:c11',
    'tool:c12',
    'tool:c13',
    'a99',
  ]);
  assert.equal(lineSays(d, 'fold:tool:c1'), '3 steps Read ×2, Grep');
  assert.equal(shows(d, 'printed 6'), true, 'a command shows what it printed');
  d.v.toggleDetails(d.cx);
  d.run(300);
  assert.equal(kids(d).includes('fold:tool:c1'), true);
});

// What each recording drew before the calls folded, all its rows at once: [the lines of
// calls, thoughts and runs; the lines of output, code, diffs and the person's messages
// under and between them]. Counted on the code as it was (main at 779c192), by the same
// count as `drawn` below.
const BEFORE = {
  'auth.jsonl': [0, 1],
  'background.jsonl': [16, 17],
  'denied.jsonl': [2, 1],
  'diagrams.jsonl': [0, 5],
  'elicitation.jsonl': [0, 1],
  'errors.jsonl': [3, 3],
  'image.jsonl': [4, 2],
  'interrupt.jsonl': [4, 4],
  'limits.jsonl': [2, 8],
  'logged-out-turn.jsonl': [0, 1],
  'logged-out.jsonl': [0, 0],
  'permission.jsonl': [4, 1],
  'plan.jsonl': [4, 9],
  'plugin-ui.jsonl': [1, 3],
  'question.jsonl': [2, 1],
  'rows.jsonl': [39, 29],
  'scenes.jsonl': [0, 1],
  'signals.jsonl': [0, 1],
  'slash.jsonl': [1, 6],
  'subagent.jsonl': [2, 1],
  'todos.jsonl': [5, 1],
  'tools.jsonl': [24, 31],
  'twoturns.jsonl': [15, 32],
  'workflow.jsonl': [1, 0],
};
// And now, folded: 210 lines in all for the 288 there were. (The recordings are short,
// a few calls a turn: a turn of a hundred commands, each with its ten lines of output,
// was over a thousand lines, and is one.)
const AFTER = {
  'auth.jsonl': [0, 1],
  'background.jsonl': [16, 15],
  'denied.jsonl': [2, 1],
  'diagrams.jsonl': [0, 5],
  'elicitation.jsonl': [0, 1],
  'errors.jsonl': [3, 1],
  'image.jsonl': [4, 2],
  'interrupt.jsonl': [4, 3],
  'limits.jsonl': [2, 8],
  'logged-out-turn.jsonl': [0, 1],
  'logged-out.jsonl': [0, 0],
  'permission.jsonl': [4, 1],
  'plan.jsonl': [2, 1],
  'plugin-ui.jsonl': [1, 2],
  'question.jsonl': [2, 1],
  'rows.jsonl': [40, 13],
  'scenes.jsonl': [0, 1],
  'signals.jsonl': [0, 1],
  'slash.jsonl': [1, 6],
  'subagent.jsonl': [2, 1],
  'todos.jsonl': [1, 1],
  'tools.jsonl': [15, 16],
  'twoturns.jsonl': [15, 17],
  'workflow.jsonl': [1, 0],
};

function drawn(d, name, open) {
  const state = createState();
  for (const env of linesOf(name)) apply(state, env);
  d.v.session.state = state;
  d.v.toolsOpen = open;
  kit.calls.length = 0;
  recentRows(d.v, state.items, {
    limit: Infinity,
    budget: Infinity,
    calls: Infinity,
  });
  let heads = 0;
  let lines = 0;
  for (const [n, a] of kit.calls.splice(0)) {
    if (n === 'min_h' && (a[0] === 18 || a[0] === 19)) lines += 1;
    if ((n === 'min_h' && a[0] === 26) || (n === 'h' && a[0] === 24))
      heads += 1;
  }
  return [heads, lines];
}

test('the lines every recording draws: in the look before, what it drew before; folded, fewer', () => {
  const d = drive([]);
  const names = recordings();
  assert.deepEqual(names, Object.keys(BEFORE), 'the recordings counted before');
  const sum = table =>
    Object.values(table).reduce((all, [a, b]) => all + a + b, 0);
  const before = {};
  const after = {};
  for (const name of names) {
    before[name] = drawn(d, name, true);
    after[name] = drawn(d, name, false);
  }
  assert.deepEqual(
    before,
    BEFORE,
    'the look before draws what was drawn before'
  );
  if (process.env.FOLD24_SAY)
    console.log(JSON.stringify(after), sum(before), sum(after));
  assert.deepEqual(after, AFTER, 'folded');
  for (const name of names)
    assert.ok(
      after[name][0] + after[name][1] <= before[name][0] + before[name][1],
      `${name} draws more lines folded`
    );
  // (25W7: 210 before a run with one call kept its rows: four more in rows.jsonl.)
  assert.deepEqual([sum(before), sum(after)], [288, 214]);
});

test('a turn of a hundred commands with ten lines of output each: over a thousand lines before, one now', () => {
  const output = n => Array.from({ length: 10 }, (_, i) => `line ${i} of ${n}`).join('\n');
  const rows = [
    person(0),
    ...Array.from({ length: 100 }, (_, i) => call(i + 1, 'Bash', { result: { content: output(i + 1) } })),
    words(999),
  ];
  const d = drive([]);
  const count = open => {
    d.v.toolsOpen = open;
    kit.calls.length = 0;
    recentRows(d.v, rows, { limit: Infinity, budget: Infinity, calls: Infinity });
    let lines = 0;
    for (const [n, a] of kit.calls.splice(0)) {
      if (n === 'min_h' && (a[0] === 18 || a[0] === 19)) lines += 1;
      if ((n === 'min_h' && a[0] === 26) || (n === 'h' && a[0] === 24)) lines += 1;
    }
    return lines;
  };
  // (The person's message is a line of each count.)
  assert.deepEqual([count(true), count(false)], [1101, 2]);
  d.v.toolsOpen = false;
});
