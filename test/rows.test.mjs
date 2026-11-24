// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// What each kind of row says, against calls recorded from real sessions (fixtures/rows,
// todos, denied, logged-out-turn) and against states built from the protocol's schemas
// (fixtures/plugin-ui, auth, logged-out, limits: tools/mkstates.py).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { money, span } from '../mod/format.js';
import { bodyParts, rowTexts } from '../mod/rowparts.js';
import {
  errorHelp,
  exitHelp,
  limitNote,
  linksIn,
  rebaseUsage,
  retryCause,
} from '../mod/states.js';
import { apply, createState } from '../mod/store.js';
import { deniedReason, describe } from '../mod/tools.js';

const lines = name =>
  readFileSync(new URL(`../fixtures/${name}.jsonl`, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
const load = (name, until = Infinity) => {
  const state = createState();
  for (const env of lines(name)) if (env.s <= until) apply(state, env);
  return state;
};
// Every tool row of a conversation, subagents' included.
const tools = state => [...state.tools.values()];
const rowsOf = (state, name) =>
  tools(state)
    .filter(row => row.name === name)
    .map(row => describe(row, state.session.cwd));
const line = d => [d.title, d.detail, d.meta].filter(Boolean).join(' | ');
const notes = state =>
  state.items
    .filter(i => i.kind === 'notice')
    .map(i => `${i.level}/${i.subtype}: ${i.text}`);

test('rows: a call still being typed is described without a throw or an "undefined"', () => {
  const names = [
    'Bash',
    'BashOutput',
    'TaskOutput',
    'KillShell',
    'TaskStop',
    'Read',
    'Write',
    'Edit',
    'MultiEdit',
    'NotebookEdit',
    'CronCreate',
    'CronList',
    'CronDelete',
    'Glob',
    'Grep',
    'LS',
    'WebFetch',
    'WebSearch',
    'Task',
    'Agent',
    'TodoWrite',
    'TaskCreate',
    'TaskUpdate',
    'TaskList',
    'TaskGet',
    'Skill',
    'AskUserQuestion',
    'ExitPlanMode',
    'EnterPlanMode',
    'ToolSearch',
    'Monitor',
    'ReadMcpResourceTool',
    'ListMcpResourcesTool',
    'SendMessage',
    'ListAgents',
    'EnterWorktree',
    'ExitWorktree',
    'ScheduleWakeup',
    'ReportFindings',
    'Workflow',
    'mcp__server__tool',
    'SomethingNew',
  ];
  // What partial JSON gives while the input streams: nothing, an empty object, lists with
  // holes, and values of the wrong kind.
  const inputs = [
    undefined,
    null,
    {},
    { questions: [{}], todos: [{}], findings: [{}], edits: [{}] },
    {
      questions: [null, 'x'],
      todos: 'soon',
      findings: null,
      taskId: null,
      to: null,
      message: null,
    },
    {
      questions: null,
      todos: null,
      stop: null,
      delaySeconds: null,
      name: null,
      path: null,
    },
    // Values of the wrong kind: nothing has checked a call that is still being typed.
    {
      file_path: 5,
      notebook_path: 6,
      path: 7,
      pattern: 8,
      command: 9,
      query: 10,
      url: 11,
      taskId: 12,
      subject: 13,
      to: 14,
      message: 15,
      skill: 16,
      args: 17,
      reason: 18,
      delaySeconds: 'soon',
      questions: [{ question: 19, header: 20 }],
      todos: [{ content: 21, status: 22 }],
      findings: [{ file: 23, summary: 24 }],
      description: 25,
      prompt: 26,
      name: 27,
      plan: 28,
      output_mode: 'content',
    },
  ];
  const results = [
    null,
    { content: '', isError: false, structured: null },
    { content: [{ type: 'text', text: 'x' }], isError: false, structured: {} },
    { content: 'x', isError: true, structured: 'Error: x' },
    {
      content: 'x',
      isError: false,
      structured: {
        sections: [null, {}],
        results: [null, 'x', {}],
        tasks: [null],
        findings: 3,
        task: 'x',
      },
    },
    {
      content: 'x',
      isError: false,
      structured: {
        task: { id: 1, subject: 2, status: 3, description: 4, output: 5 },
        worktreePath: 6,
        worktreeBranch: 7,
        file: { numLines: 'many', content: 5 },
        matches: 'x',
        filenames: 'y',
        answers: 'z',
        jobs: 'none',
        command: 8,
        status: 9,
        content: 10,
        message: 11,
        result: 12,
        listing: 13,
      },
    },
  ];
  for (const name of names)
    for (const input of inputs)
      for (const result of results)
        for (const state of ['streaming', 'done', 'error', 'denied']) {
          const where = `${name} ${JSON.stringify(input)} ${JSON.stringify(result)} ${state}`;
          let d;
          assert.doesNotThrow(() => {
            d = describe({ id: 'r', name, input, result, state }, '/work');
            deniedReason({ id: 'r', name, input, result, state });
          }, where);
          for (const key of ['title', 'detail', 'meta'])
            assert.doesNotMatch(
              String(d[key] ?? ''),
              /undefined|null|NaN|\[object/,
              `${where}: ${key}`
            );
          assert.equal(typeof d.body, 'string', where);
          // What unfolding it shows, and what a find reads in it, come from the same
          // description: neither throws on it.
          const row = { id: 'r', kind: 'tool', name, input, result, state };
          assert.doesNotThrow(() => {
            for (const part of bodyParts(row, d, 'T').parts) part.texts?.();
            rowTexts(row, { key: 'k', cwd: '/work' });
          }, where);
        }
});

test('rows: agents and messages (recorded)', () => {
  const s = load('rows');
  const [listed] = rowsOf(s, 'ListAgents');
  assert.equal(line(listed), 'List agents | 12 conversations');
  assert.equal(listed.body, 'list');
  assert.equal(listed.list[0], 'session-1 · interactive · idle');
  const sent = rowsOf(s, 'SendMessage').map(line);
  // The subagent's own answer, then the message to it (a summary stands for the words).
  assert.deepEqual(sent.sort(), [
    'Message to main | ping response',
    'Message to pinger | ping: answer pong',
  ]);
  assert.equal(
    rowsOf(s, 'SendMessage').find(d => d.title.endsWith('main')).text,
    'pong'
  );
  const agent = rowsOf(s, 'Agent')[0];
  assert.match(line(agent), /^Agent \| pinger: Wait for ping \| /);
  // What the agent wrote back starts a turn: the transcript says so.
  assert.ok(notes(s).includes('info/peer: Message from pinger: pong'));
  // Inside the subagent a tool search has no structured answer.
  assert.ok(
    rowsOf(s, 'ToolSearch').every(
      d => /^\d+ tools?$/.test(d.meta) && d.list.length > 0
    )
  );
});

test('rows: tasks (recorded)', () => {
  const s = load('rows');
  assert.deepEqual(rowsOf(s, 'TaskCreate').map(line), [
    'Add task | #1 Buy milk',
    'Add task | #2 Walk the dog',
  ]);
  assert.equal(rowsOf(s, 'TaskCreate')[0].text, 'Purchase milk from store.');
  assert.deepEqual(rowsOf(s, 'TaskUpdate').map(line), [
    'Task started | #1 Buy milk',
    'Task done | #1 Buy milk',
    'Task updated | #2 Walk the cat | renamed',
    'Task removed | #2 Walk the cat',
  ]);
  assert.ok(rowsOf(s, 'TaskUpdate').every(d => d.body === 'none'));
  const [list] = rowsOf(s, 'TaskList');
  assert.equal(line(list), 'Tasks | 1/2 done');
  assert.deepEqual(list.todos, [
    { content: '#1 Buy milk', status: 'completed' },
    { content: '#2 Walk the cat', status: 'pending' },
  ]);
  const [got] = rowsOf(s, 'TaskGet');
  assert.equal(line(got), 'Task | #2 Walk the cat | pending');
  assert.equal(got.text, 'Take the dog for a walk.');
  const [stop] = rowsOf(s, 'TaskStop');
  assert.equal(line(stop), 'Stop task | sleep 300 | command');
});

test('rows: the old checklist (recorded with tasks switched off)', () => {
  const s = load('todos');
  assert.deepEqual(rowsOf(s, 'TodoWrite').map(line), [
    'Todos | Walking the dog | 1/3',
    'Todos | Sleep | 2/3',
  ]);
  assert.equal(s.todos.length, 3);
});

test('rows: worktrees, skills, questions, plans, wake-ups, findings, searches (recorded)', () => {
  const s = load('rows');
  assert.equal(
    line(rowsOf(s, 'EnterWorktree')[0]),
    'New worktree | .claude/worktrees/rows-try | worktree-rows-try'
  );
  assert.equal(
    line(rowsOf(s, 'ExitWorktree')[0]),
    'Leave worktree | .claude/worktrees/rows-try | removed'
  );

  const [skill] = rowsOf(s, 'Skill');
  assert.equal(line(skill), 'Skill | /hello world and a second word');
  // Unfolded, the skill's own instructions: not "Launching skill".
  assert.match(skill.text, /^Reply with the single word "hello"/);
  assert.doesNotMatch(skill.text, /Base directory|ARGUMENTS/);

  const [asked] = rowsOf(s, 'AskUserQuestion');
  assert.equal(
    line(asked),
    'Questions | Colour: Green · Toppings: Cheese, Onion · Size: Large'
  );
  assert.equal(asked.open, false);
  assert.equal(asked.questions.length, 3);

  const plan = tools(s).find(row => row.name === 'ExitPlanMode');
  assert.equal(plan.state, 'denied');
  // The words given with the "no" are read back from the log.
  assert.equal(plan.feedback, 'Not now. Stop here and reply with one word.');
  assert.equal(describe(plan).open, true);
  assert.equal(deniedReason(plan), '');

  assert.deepEqual(rowsOf(s, 'ScheduleWakeup').map(line), [
    'End loop',
    'Wake up | Checking every 60 seconds for flag file creation. | in 60s',
    'End loop',
  ]);
  assert.ok(notes(s).includes('info/scheduled: The loop woke up'));

  const [found] = rowsOf(s, 'ReportFindings');
  assert.equal(
    line(found),
    'Findings | Missing installation steps · Title capitalization mismatch | 2 findings'
  );
  assert.equal(found.body, 'findings');
  assert.equal(found.findings[0].file, 'README.md');

  const [search] = rowsOf(s, 'WebSearch');
  assert.equal(line(search), 'Search | gpui rust ui framework | 10 results');
  assert.equal(search.body, 'links');
  assert.deepEqual(search.links[0], { title: 'GPUI', url: 'https://gpui.rs/' });
  assert.match(search.text, /^## Summary/);
});

test('rows: a search with nothing found, or that failed, says so', () => {
  const row = results => ({
    name: 'WebSearch',
    input: { query: 'q' },
    state: 'done',
    result: {
      content: 'x',
      structured: { query: 'q', results, durationSeconds: 1 },
    },
  });
  const none = describe(row([{ tool_use_id: 't', content: [] }]));
  assert.equal(none.meta, 'no results');
  assert.equal(none.body, 'text');
  const failed = describe(row(['Web search error: unavailable']));
  assert.equal(failed.text, 'Web search error: unavailable');
});

test('rows: a call refused without asking says who refused it (recorded)', () => {
  const s = load('rows');
  const rm = tools(s).find(
    row => row.name === 'Bash' && row.input.command.startsWith('rm ')
  );
  assert.equal(rm.state, 'denied');
  // (rows26, 26Q3: the recorded type is `subcommandResults`, which also wraps a safety
  // check: it said "Refused by a permission rule".)
  assert.equal(
    deniedReason(rm),
    "Refused by Claude Code's check of a part of this command"
  );
  // Refused, a row stays folded: what Claude was told is not the person's reading.
  assert.equal(describe(rm).open, false);
  const read = tools(s).find(
    row => row.name === 'Read' && row.input.file_path.endsWith('secret.txt')
  );
  assert.equal(read.state, 'denied');
  assert.equal(
    deniedReason(read),
    // (rows26, 26S2: the pane's words for who refused, then what was said, quoted.)
    'Refused by a permission rule: "File is in a directory that is denied by your permission settings"'
  );

  const mode = tools(load('denied')).find(row => row.name === 'Bash');
  assert.equal(mode.state, 'denied');
  assert.equal(
    deniedReason(mode),
    'Refused by the permission mode: "Claude Code is running in don\'t ask mode"'
  );

  // By the auto mode check (from the schema): its own reason, and the row is a refused one
  // though the result carries no mark of it.
  const auto = tools(load('limits')).find(
    row => row.input.command === 'rm -rf /tmp/*'
  );
  assert.equal(auto.state, 'denied');
  assert.match(
    deniedReason(auto),
    /^Refused by auto mode's check: "It deletes everything under \/tmp/
  );
});

// A call as it is inside an agent: answered with the text Claude reads and nothing else.
const inAgent = (name, input, content, over = {}) => ({
  id: `tool:${name}`,
  kind: 'tool',
  name,
  input,
  state: 'done',
  parent: 'agent',
  result: { content, isError: false, structured: null },
  ...over,
});

test('rows: a search inside an agent says what its text says', () => {
  const grep = (content, input = {}, over) =>
    describe(inAgent('Grep', { pattern: 'TODO', ...input }, content, over), '/w');
  // The files that match: counted and listed from "Found N files" and the paths under it.
  const found = grep('Found 2 files\n/w/src/a.js\n/w/src/b.js');
  assert.equal(line(found), 'Grep | TODO | 2 files');
  assert.deepEqual([found.body, found.list], ['list', ['src/a.js', 'src/b.js']]);
  assert.equal(line(grep('Found 1 file limit: 1\nsrc/a.js')), 'Grep | TODO | 1 file');
  const none = grep('No files found');
  assert.equal(line(none), 'Grep | TODO | 0 files');
  assert.deepEqual([none.body, none.list], ['list', []]);
  // The lines that match are the text itself; none is no line.
  const lines = grep('src/a.js:3:// TODO one\nsrc/b.js:9:// TODO two', {
    output_mode: 'content',
  });
  assert.equal(line(lines), 'Grep | TODO | 2 lines');
  assert.deepEqual([lines.body, lines.output.split('\n').length], ['output', 2]);
  assert.equal(
    line(grep('No matches found', { output_mode: 'content' })),
    'Grep | TODO | 0 lines'
  );
  // Counts: the total Claude Code states, and the counts by file to unfold.
  const counts = grep(
    'src/a.js:3\nsrc/b.js:1\n\nFound 4 total occurrences across 2 files.',
    { output_mode: 'count' }
  );
  assert.equal(line(counts), 'Grep | TODO | 4 matches');
  assert.equal(counts.body, 'output');
  assert.match(counts.output, /^src\/a\.js:3/);
  // Words of a shape not known are shown as they are, with no count made up.
  const odd = grep('The search stopped early.\n\nFound 2 files\na\nb');
  assert.equal(line(odd), 'Grep | TODO');
  assert.deepEqual([odd.body, odd.output.split('\n')[0]], ['output', 'The search stopped early.']);
  // A refusal or an error is not a list of files.
  for (const state of ['error', 'denied', 'interrupted']) {
    const d = grep('Path does not exist: /nowhere\nTry another.', {}, {
      state,
      result: { content: 'Path does not exist: /nowhere\nTry another.', isError: true, structured: null },
    });
    assert.deepEqual([d.meta, d.list], ['', []], state);
  }
  // At the top, with the structured answer, as before; counts unfold to the counts by file.
  const top = (structured, input = {}) =>
    describe(
      { name: 'Grep', input: { pattern: 'TODO', ...input }, state: 'done', result: { content: 'x', isError: false, structured } },
      '/w'
    );
  const listed = top({ mode: 'files_with_matches', numFiles: 2, filenames: ['/w/a.js', '/w/b.js'] });
  assert.deepEqual([line(listed), listed.body, listed.list], ['Grep | TODO | 2 files', 'list', ['a.js', 'b.js']]);
  const counted = top({ mode: 'count', numFiles: 2, numMatches: 4, filenames: [], content: 'a.js:3\nb.js:1' });
  assert.deepEqual([line(counted), counted.body, counted.output], ['Grep | TODO | 4 matches', 'output', 'a.js:3\nb.js:1']);
  // Still being typed: nothing to count.
  const typing = describe({ name: 'Grep', input: { pattern: 'TODO' }, state: 'streaming', result: null }, '/w');
  assert.deepEqual([line(typing), typing.body], ['Grep | TODO', 'list']);

  const glob = (content, over) => describe(inAgent('Glob', { pattern: '**/*.js' }, content, over), '/w');
  const two = glob('/w/src/a.js\n/w/src/b.js');
  assert.equal(line(two), 'Glob | **/*.js | 2 files');
  assert.deepEqual(two.list, ['src/a.js', 'src/b.js']);
  const empty = glob('No files found');
  assert.equal(line(empty), 'Glob | **/*.js | 0 files');
  assert.deepEqual(empty.list, []);
  // The note that not all are listed is read, and is not a file.
  const cut = glob('a.js\nb.js\n(Results are truncated. Consider using a more specific path or pattern.)');
  assert.equal(cut.meta, 'first 2 files');
  assert.equal(cut.list.length, 3);
  assert.equal(glob('a.js\n(Showing 1 of 9 matching files; 8 more are not listed. Narrow the pattern or path to see the rest.)').meta, '1 of 9 files');
  assert.equal(
    glob('a.js\nb.js\n(Showing the first 2 files; there are more than 100 matches. Narrow the pattern or path to see the rest.)').meta,
    '2 of over 100 files'
  );
  const failed = glob('Directory does not exist: /nowhere', {
    state: 'error',
    result: { content: 'Directory does not exist: /nowhere', isError: true, structured: null },
  });
  assert.deepEqual([failed.meta, failed.list], ['', []]);
});

test('rows: a search inside an agent that ran out of time, or lists one page: what it says around its results is not counted as one', () => {
  const OUT_OF_TIME =
    'The search stopped before it finished, most likely at its time limit, so these results are incomplete: more matches may exist. Search a more specific path or pattern.';
  const PAGE = '[Showing results with pagination = limit: 2, offset: 0]';
  const glob = content => describe(inAgent('Glob', { pattern: '**/*.js' }, content), '/w');
  const grep = (content, mode) => describe(inAgent('Grep', { pattern: 'TODO', output_mode: mode }, content), '/w');
  // Nothing found before the time was up: no file, and the line says why that may be wrong.
  const none = glob(`${OUT_OF_TIME}\nNo files found`);
  assert.deepEqual([line(none), none.list], ['Glob | **/*.js | 0 files · timed out', []]);
  const some = glob(`${OUT_OF_TIME}\n/w/src/a.js\n/w/src/b.js`);
  assert.deepEqual([line(some), some.list], ['Glob | **/*.js | 2 files · timed out', ['src/a.js', 'src/b.js']]);
  // Matching lines: two, not four.
  const lines = grep(`${OUT_OF_TIME}\na.js:3:// TODO one\nb.js:9:// TODO two\n\n${PAGE}`, 'content');
  assert.equal(line(lines), 'Grep | TODO | first 2 lines · timed out');
  assert.equal(lines.output, 'a.js:3:// TODO one\nb.js:9:// TODO two');
  const page = grep(`a.js:3:// TODO one\nb.js:9:// TODO two\n\n${PAGE}`, 'content');
  assert.equal(line(page), 'Grep | TODO | first 2 lines');
  // Files, and counts: the same sentence before them.
  const files = grep(`${OUT_OF_TIME}\nFound 2 files\n/w/a.js\n/w/b.js`);
  assert.deepEqual([line(files), files.list], ['Grep | TODO | 2 files · timed out', ['a.js', 'b.js']]);
  const nothing = grep(`${OUT_OF_TIME}\nNo files found`);
  assert.equal(line(nothing), 'Grep | TODO | 0 files · timed out');
  const beyond = grep(`No entries at this offset. ${PAGE}`, 'content');
  assert.equal(line(beyond), 'Grep | TODO | first 0 lines');
  // Words that only look alike are results like any other.
  const plain = grep('notes.md:1:The search stopped before it finished, said the log', 'content');
  assert.equal(line(plain), 'Grep | TODO | 1 line');
});

test('rows: other calls inside an agent do not count what they cannot see', () => {
  // Scheduled jobs are in the text: the line does not say there are none.
  const jobs = describe(inAgent('CronList', {}, 'abc123 — every 5 minutes: check the build'));
  assert.equal(line(jobs), 'Scheduled jobs');
  assert.equal(jobs.body, 'text');
  // A stopped task answers in JSON, as text here: read, not shown raw.
  const stop = describe(
    inAgent(
      'TaskStop',
      { task_id: 'b1' },
      '{"message":"Successfully stopped task: b1 (sleep 300)","task_id":"b1","task_type":"local_bash","command":"sleep 300"}'
    )
  );
  assert.equal(line(stop), 'Stop task | sleep 300 | command');
  assert.equal(stop.text, 'Successfully stopped task: b1 (sleep 300)');
  assert.equal(line(describe(inAgent('TaskStop', { task_id: 'b1' }, 'stopped'))), 'Stop task | b1');
});

test('rows: a file read in part says the lines that were read', () => {
  const read = (input, result, state = result ? 'done' : 'streaming') =>
    describe({ name: 'Read', input: { file_path: '/w/a.py', ...input }, state, result }, '/w');
  const answer = (file, content = 'x') => ({ content, isError: false, structured: { type: 'text', file } });
  const meta = (...args) => read(...args).meta;
  // The whole file, however much was asked for.
  assert.equal(meta({}, answer({ numLines: 8, startLine: 1, totalLines: 8 })), '8 lines');
  assert.equal(meta({ limit: 2000 }, answer({ numLines: 2, startLine: 1, totalLines: 2 })), '2 lines');
  assert.equal(meta({}, answer({ numLines: 8, startLine: 1 })), '8 lines');
  // A part: what came back, not what was asked for.
  assert.equal(meta({ offset: 10, limit: 5 }, answer({ numLines: 5, startLine: 10, totalLines: 90 })), 'lines 10–14');
  assert.equal(meta({ offset: 10, limit: 50 }, answer({ numLines: 21, startLine: 10, totalLines: 30 })), 'lines 10–30');
  assert.equal(meta({ limit: 5 }, answer({ numLines: 5, startLine: 1, totalLines: 90 })), 'lines 1–5');
  // Before an answer, and when it failed: what was asked for, as far as that says.
  assert.equal(meta({ offset: 1250 }, null), 'from line 1250');
  assert.equal(meta({ offset: 1250, limit: 100 }, null), 'lines 1250–1349');
  assert.equal(meta({ limit: 2000 }, null), 'lines 1–2000');
  assert.equal(meta({}, null), '');
  assert.equal(
    meta({ offset: 1250 }, { content: 'File does not exist.', isError: true, structured: 'Error: File does not exist.' }, 'error'),
    'from line 1250'
  );
  // Inside an agent the answer is the numbered lines themselves: counted from them.
  const numbered = (from, count) =>
    Array.from({ length: count }, (_, i) => `${String(from + i).padStart(6)}\tline`).join('\n');
  const text = content => ({ content, isError: false, structured: null });
  assert.equal(meta({}, text(numbered(1, 3))), '3 lines');
  assert.equal(meta({ offset: 1250 }, text(numbered(1250, 51))), 'lines 1250–1300');
  assert.equal(meta({ offset: 1250, limit: 100 }, text(numbered(1250, 51))), 'lines 1250–1300');
  assert.equal(meta({ limit: 2000 }, text(`${numbered(1, 2)}\n\n<system-reminder>\nnote\n</system-reminder>`)), 'lines 1–2');
  const part = read({ offset: 1250 }, text(numbered(1250, 2)));
  assert.deepEqual([part.startLine, part.code], [1250, 'line\nline']);
  // Numbers of the wrong kind say nothing rather than nonsense.
  assert.equal(meta({ offset: 'x', limit: {} }, null), '');
  assert.equal(meta({ offset: 3 }, answer({ numLines: 'many' })), 'from line 3');
});

test('rows: tools of older versions keep a readable line', () => {
  const out = describe({
    name: 'TaskOutput',
    input: { task_id: 'b1', block: false },
    state: 'done',
    result: {
      content: 'x',
      structured: {
        retrieval_status: 'success',
        task: {
          task_id: 'b1',
          description: 'Run the tests',
          status: 'completed',
          output: 'ok\n',
        },
      },
    },
  });
  assert.equal(line(out), 'Output | Run the tests | finished');
  assert.equal(out.output, 'ok\n');
  const kill = describe({
    name: 'KillShell',
    input: { shell_id: 'b1' },
    state: 'done',
    result: null,
  });
  assert.equal(line(kill), 'Stop task | b1');
});

test('states: nobody logged in (recorded): one error with what to do, not two', () => {
  const s = load('logged-out-turn');
  const errors = s.items.filter(i => i.kind === 'error');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, 'authentication_failed');
  assert.match(
    errorHelp(errors[0].code, errors[0].text),
    /\/terminal .*\/login/
  );
  const turn = s.items.find(i => i.kind === 'turn');
  assert.ok(
    turn.failed && turn.echo,
    'the failed turn repeats the error above it'
  );
});

test('states: a process that ended because nobody is logged in', () => {
  const s = load('logged-out');
  assert.equal(s.run.state, 'exited');
  const help = exitHelp(s.run.exit);
  assert.equal(help.title, 'Claude Code stopped: nobody is logged in');
  assert.match(help.help, /\/terminal/);
  assert.equal(exitHelp({ code: 1, stderr: ['segmentation fault'] }), null);
  assert.match(
    exitHelp({
      code: 1,
      stderr: ['Error: Could not load the default credentials.'],
    }).title,
    /cloud credentials/
  );
});

test('states: a login command running, then failing', () => {
  const all = lines('auth');
  const asked = all.findIndex(e => e.d.type === 'auth_status' && e.d.error);
  const during = load('auth', all[asked].s);
  assert.equal(during.auth.authenticating, true);
  // What it says on stderr while it runs is not a failure.
  assert.equal(during.auth.failed, false);
  assert.deepEqual(notes(during), []);
  assert.equal(linksIn([...during.auth.output, during.auth.error]).length, 1);
  assert.match(
    linksIn(during.auth.output)[0],
    /^https:\/\/accounts\.google\.com\/o\/oauth2\/auth\?/
  );

  const after = load('auth');
  assert.equal(after.auth.authenticating, false);
  assert.equal(notes(after).length, 1);
  assert.match(
    notes(after)[0],
    /^error\/auth: Signing in failed: ERROR: \(gcloud/
  );
  const error = after.items.find(i => i.kind === 'error');
  assert.equal(error.code, 'cloud_credential_error');
  assert.match(errorHelp(error.code, error.text), /credentials/);
});

test('states: plugin lines, pinned lines and notifications', () => {
  const s = load('plugin-ui');
  const logged = s.items.filter(
    i => i.kind === 'notice' && i.subtype === 'plugin'
  );
  assert.deepEqual(
    logged.map(i => i.plugin),
    ['word-count', 'word-count', 'deploy-guard']
  );
  assert.equal(
    logged[0].text,
    'word-count 1.2.0 is watching this conversation'
  );
  // One line per plugin; a null takes it away.
  assert.deepEqual(
    [...s.pluginStatus],
    [['deploy-guard', 'prod v2.14.0 · main +2']]
  );
  assert.equal(
    load('plugin-ui', 13).pluginStatus.get('word-count'),
    '412 words · README.md'
  );
  const [toast, now, later] = s.toasts;
  assert.equal(toast.text, 'Counted 412 words');
  assert.equal(toast.timeout, 4000);
  assert.equal(
    now.text,
    'Deploy window: The deploy window opens in 10 minutes.'
  );
  assert.ok(!now.due && !now.cancelled);
  // Asked for ten minutes on, and taken back before that: never to be raised.
  assert.equal(later.due, later.at + 600000);
  assert.equal(later.cancelled, true);
});

test('states: limits, compaction, fallbacks, retries', () => {
  const s = load('limits');
  const said = notes(s);
  assert.ok(
    said.includes(
      'warning/limit: Close to the 5 hour limit (87% used), resets in 2h 10m'
    )
  );
  assert.ok(
    said.includes('error/limit: Reached the 5 hour limit, resets in 1h 25m')
  );
  for (const kind of [
    'model_fallback',
    'model_refusal_fallback',
    'model_refusal_no_fallback',
    'model_consent_fallback',
  ])
    assert.ok(
      said.some(n => n.startsWith(`warning/${kind}: `)),
      kind
    );
  assert.ok(
    said.includes('info/permission: Allowed rm -rf /tmp/mc-fx-cache. Retrying.')
  );
  // What the refusing model had begun to say is gone.
  assert.ok(
    !s.items.some(i => i.kind === 'text' && i.text.startsWith("I can't help"))
  );
  const compact = s.items.find(i => i.kind === 'compact');
  assert.equal(compact.preTokens, 168400);
  assert.equal(compact.trigger, 'auto');
  assert.match(compact.summary, /^This session is being continued/);
  const limit = s.items.find(i => i.kind === 'error');
  assert.equal(limit.code, 'rate_limit');
  // It ends in the middle of a retry.
  assert.equal(s.run.state, 'running');
  assert.deepEqual(
    [s.run.retry.attempt, s.run.retry.max, s.run.retry.error],
    [3, 10, 'the API is overloaded']
  );
});

test('states: words for limits, retries, errors', () => {
  const now = 1_000_000_000_000;
  const warn = {
    status: 'allowed_warning',
    rateLimitType: 'seven_day',
    utilization: 0.912,
    resetsAt: now / 1000 + 3 * 86400,
  };
  assert.deepEqual(limitNote(warn, null, now), {
    level: 'warning',
    text: 'Close to the weekly limit (91% used), resets in 3d',
  });
  // The same news again is no news; neither is being allowed.
  assert.equal(limitNote(warn, warn, now), null);
  assert.equal(limitNote({ status: 'allowed' }, warn, now), null);
  assert.equal(limitNote(undefined, null, now), null);
  assert.deepEqual(
    limitNote({ status: 'rejected', isUsingOverage: true }, warn, now),
    {
      level: 'warning',
      text: 'Reached a usage limit, now on extra usage',
    }
  );
  assert.equal(retryCause('overloaded', 529), 'the API is overloaded');
  assert.equal(
    retryCause('server_error', 502),
    'the API had an error (HTTP 502)'
  );
  assert.equal(retryCause('unknown', null), 'no answer from the API');
  assert.equal(retryCause(undefined, 418), 'HTTP 418');
  assert.match(errorHelp('invalid_request', 'Prompt is too long'), /\/compact/);
  assert.equal(errorHelp('invalid_request', 'bad tool schema'), null);
  assert.equal(errorHelp(null, 'anything'), null);
  assert.deepEqual(
    [
      span(40e3),
      span(12 * 60e3),
      span(125 * 60e3),
      span(99 * 3600e3),
      span(48 * 3600e3),
    ],
    ['40s', '12m', '2h 5m', '4d 3h', '2d']
  );
  assert.equal(money(1240, 'USD'), '$12.40');
  assert.equal(money(5000, 'eur'), '50.00 EUR');
  assert.equal(money(null), '$0.00');
});

test('usage: a recorded answer keeps its distances to the resets', () => {
  const recorded = JSON.parse(
    readFileSync(
      new URL('../fixtures/usage-limits.json', import.meta.url),
      'utf8'
    )
  );
  // The shape of the answer to get_usage (v4 in the binary's schemas).
  assert.deepEqual(Object.keys(recorded.rate_limits), [
    'five_hour',
    'seven_day',
    'seven_day_oauth_apps',
    'seven_day_opus',
    'seven_day_sonnet',
    'model_scoped',
    'extra_usage',
  ]);
  const then = Date.parse(recorded.recorded_at);
  const now = then + 400 * 86400e3;
  const moved = rebaseUsage(recorded, now);
  const gap = w => Date.parse(w.resets_at);
  assert.equal(
    gap(moved.rate_limits.five_hour) - now,
    gap(recorded.rate_limits.five_hour) - then
  );
  assert.equal(
    gap(moved.rate_limits.model_scoped[0]) - now,
    gap(recorded.rate_limits.model_scoped[0]) - then
  );
  assert.equal(moved.rate_limits.model_scoped[1].resets_at, null);
  assert.equal(moved.rate_limits.seven_day_oauth_apps, null);
  assert.equal(moved.rate_limits.extra_usage.used_credits, 1240);
  // Without a time of recording, or without limits, it is left as it is.
  assert.deepEqual(
    rebaseUsage({ rate_limits: null, recorded_at: recorded.recorded_at }, now)
      .rate_limits,
    null
  );
  const bare = {
    rate_limits: { five_hour: { utilization: 1, resets_at: 'x' } },
  };
  assert.equal(rebaseUsage(bare, now), bare);
});
