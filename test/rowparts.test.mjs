// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// What a row shows, part by part (mod/rowparts.js), and that the two readers of it agree:
// the transcript, drawn here against the kit's stand-ins, and the find.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { anything } from './stubs/chain.mjs';
import { fakePane } from './stubs/pane.mjs';

const {
  CAPS,
  bodyParts,
  ids,
  inColumns,
  linesShown,
  pagesFor,
  pagesOpen,
  pagesUpTo,
  shownRange,
  rowTexts,
  shownSteps,
  turnShows,
  userLines,
} = await import('../mod/rowparts.js');
const { createFinder, partsOf, search, stops } = await import('../mod/find.js');
const { applyLines, createState } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
const { grouped } = await import('../mod/format.js');
const { foldRuns, recentRows, rowElement, toolRow, turnFooter } =
  await import('../mod/transcript.js');

const fixtures = fs
  .readdirSync(new URL('../fixtures/', import.meta.url))
  .filter(name => name.endsWith('.jsonl'));
const load = name => {
  const state = createState();
  applyLines(
    state,
    fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')
  );
  return state;
};

// A pane to draw with. `open` answers what the test wants and notes what was asked.
const pane = (state, open = new Map()) =>
  fakePane({ cwd: state?.session.cwd ?? '/w', open }, anything());

// Every fold open, and a note of each name the drawing asked about.
function everythingOpen() {
  const asked = new Set();
  const note = id => {
    asked.add(id);
    return true;
  };
  return { asked, open: { has: note, get: note, set() {}, delete() {} } };
}

const tool = (name, over = {}) => ({
  id: `tool:${name}`,
  kind: 'tool',
  name,
  rev: 1,
  state: 'done',
  input: {},
  ...over,
});
const types = (row, d, opts) =>
  bodyParts(row, d, 'T', opts).parts.map(p => p.type);
const texts = (row, d, opts) =>
  bodyParts(row, d, 'T', opts).parts.flatMap(p => p.texts?.() ?? []);

test('parts: a command and what it printed', () => {
  const row = tool('Bash', { result: { content: 'out' } });
  assert.deepEqual(
    types(row, { body: 'output', command: 'ls', output: 'out' }),
    ['pre']
  );
  const long = {
    body: 'output',
    command: `echo ${'x'.repeat(100)}`,
    output: 'out',
  };
  const both = bodyParts(row, long, 'T');
  assert.equal(both.stacked, true);
  assert.deepEqual(
    both.parts.map(p => [p.type, p.id, p.cap, p.tone]),
    [
      ['pre', 'T-cmd', CAPS.command, 'foreground'],
      ['pre', 'T-out', CAPS.output, 'muted'],
    ]
  );
  assert.deepEqual(
    texts(row, long).map(t => [t.name, t.more.id, t.more.after, t.more.page]),
    [
      ['command', 'T-cmd:all', 6, 100],
      ['output', 'T-out:all', 10, 100],
    ]
  );
  // Nothing printed is said, and is nothing to find.
  assert.deepEqual(types(row, { body: 'output', output: '' }), ['note']);
  assert.deepEqual(texts(row, { body: 'output', output: '' }), []);
  // In the background: no "(no output)", a way to its output.
  const bg = {
    body: 'output',
    output: '',
    background: true,
    taskId: 't1',
    running: true,
  };
  assert.deepEqual(types(row, bg), ['background']);
  // Failed: the error, in the place of the output.
  const failed = tool('Bash', {
    state: 'error',
    result: { content: 'Error: boom' },
  });
  const [err] = bodyParts(failed, { body: 'output', output: 'x' }, 'T').parts;
  assert.deepEqual(
    [err.type, err.id, err.text, err.tone],
    ['pre', 'T-out', 'boom', 'bad']
  );
  assert.equal(texts(failed, { body: 'output', output: 'x' })[0].name, 'error');
});

test('parts: each kind of body, and its error in its place', () => {
  const ok = tool('X', { result: { content: 'fine' } });
  const bad = tool('X', { state: 'error', result: { content: 'Error: no' } });
  const errorOnly = d => {
    const parts = bodyParts(bad, d, 'T').parts;
    assert.deepEqual(
      parts.map(p => [p.type, p.id, p.text]),
      [['pre', 'T-err', 'no']],
      d.body
    );
  };
  // A file that was read.
  const code = bodyParts(
    ok,
    { body: 'code', code: 'a\nb', path: 'x.py', startLine: 7 },
    'T'
  );
  assert.equal(code.stacked, false);
  assert.deepEqual(
    code.parts.map(p => [p.type, p.id, p.startLine]),
    [['code', 'T', 7]]
  );
  assert.deepEqual(code.parts[0].texts()[0].more, {
    id: 'T:all',
    after: 40,
    page: 100,
    window: 100,
  });
  assert.deepEqual(types(ok, { body: 'code', code: '' }), []);
  errorOnly({ body: 'code', code: 'a' });
  // An edit.
  assert.deepEqual(types(ok, { body: 'diff' }), ['diff']);
  assert.equal(texts(ok, { body: 'diff' })[0].more.after, 28);
  errorOnly({ body: 'diff' });
  // A list.
  const list = bodyParts(
    ok,
    { body: 'list', list: ['a', { b: 1 }] },
    'T'
  ).parts;
  assert.deepEqual(
    list.map(p => [p.type, p.id, p.text]),
    [['pre', 'T-list', 'a\n{"b":1}']]
  );
  assert.deepEqual(types(ok, { body: 'list', list: [] }), []);
  errorOnly({ body: 'list', list: ['a'] });
  // Nothing to show, unless it failed.
  assert.deepEqual(types(ok, { body: 'none' }), []);
  errorOnly({ body: 'none' });
  // Words.
  const said = bodyParts(ok, { body: 'text', text: '**yes**' }, 'T').parts;
  assert.deepEqual(
    said.map(p => [p.type, p.id, p.look]),
    [['box', 'T-text', 'quiet']]
  );
  assert.equal(said[0].texts()[0].md, true);
  assert.deepEqual(types(ok, { body: 'text' }).length, 1); // the result's own words
  assert.deepEqual(types(ok, { body: 'text', text: '' }), []); // told there is nothing to say
  assert.deepEqual(types(tool('X'), { body: 'text', text: ' ' }), []);
  errorOnly({ body: 'text', text: 'yes' });
  // A plan.
  const plan = bodyParts(ok, { body: 'plan', plan: '# Plan' }, 'T').parts;
  assert.deepEqual(
    plan.map(p => [p.type, p.id, p.look]),
    [['box', 'T-plan', 'plan']]
  );
  assert.deepEqual(types(ok, { body: 'plan', plan: '' }), []);
  // Pictures, or why there are none.
  const picture = tool('Read', {
    result: { content: [{ type: 'image', source: { path: '/p.png' } }] },
  });
  assert.deepEqual(types(picture, { body: 'images' }), ['images']);
  assert.deepEqual(types(ok, { body: 'images' }), []);
  errorOnly({ body: 'images' });
  // Any other tool: what it was called with, and what it answered.
  const any = tool('mcp__x__y', {
    input: { a: 1 },
    result: { content: 'done' },
  });
  const json = bodyParts(any, { body: 'json' }, 'T');
  assert.equal(json.stacked, true);
  assert.deepEqual(
    json.parts.map(p => [p.type, p.id, p.cap]),
    [
      ['pre', 'T-in', CAPS.input],
      ['pre', 'T-out', CAPS.output],
    ]
  );
  assert.deepEqual(types(tool('mcp__x__y'), { body: 'json' }), []);
});

test('parts: questions, to-dos, findings, a workflow', () => {
  const row = tool('X', { result: { content: 'ok' } });
  const q = bodyParts(
    row,
    {
      body: 'question',
      questions: [{ question: 'Which?' }, { question: 'Why?' }],
      answers: { 'Which?': ['a', 'b'] },
    },
    'T'
  ).parts[0];
  assert.deepEqual(q.questions, [
    { question: 'Which?', answer: 'a, b' },
    { question: 'Why?', answer: '' },
  ]);
  assert.equal(q.answered, true);
  assert.equal(q.texts()[0].text, 'Which?\na, b\nWhy?\n');

  const todos = [
    { content: 'Buy milk', activeForm: 'Buying milk', status: 'completed' },
    { content: 'Walk', activeForm: 'Walking', status: 'in_progress' },
  ];
  assert.equal(
    texts(row, { body: 'todos', todos })[0].text,
    'Buy milk\nWalking'
  );

  const findings = bodyParts(
    row,
    {
      body: 'findings',
      findings: [
        {
          file: 'a.js',
          line: 3,
          short_summary: 'Off by one',
          summary: 'The loop reads one past the end',
          category: 'correctness',
          verdict: 'CONFIRMED',
          failure_scenario: 'an empty list',
        },
        { summary: { half: 'typed' } },
        null,
      ],
    },
    'T'
  ).parts[0];
  assert.deepEqual(findings.findings[0], {
    file: 'a.js',
    line: '3',
    where: 'a.js:3',
    short: 'Off by one',
    summary: 'The loop reads one past the end',
    state: 'CONFIRMED',
    label: 'correctness · confirmed',
    risk: 'Goes wrong when: an empty list',
  });
  assert.equal(findings.findings[1].summary, '');
  assert.equal(findings.findings[2].where, '');
  assert.equal(
    findings.texts()[0].text,
    'a.js:3\nOff by one\ncorrectness · confirmed\nThe loop reads one past the end\nGoes wrong when: an empty list'
  );

  // (FB3: the wire's states, and what the row says of each: test/wf15-view.test.mjs.)
  const flow = bodyParts(
    row,
    {
      body: 'workflow',
      running: true,
      phases: [
        { index: 0, title: 'Look' },
        { index: 1, title: 'Fix' },
      ],
      agents: [
        { index: 0, phaseIndex: 0, label: 'reader', state: 'done', resultPreview: 'two bugs' },
        { index: 1, phaseIndex: 0, state: 'progress', promptPreview: 'read the tests' },
        { index: 2, phaseIndex: 2, state: 'start', queuedAt: 1, phaseTitle: 'Check' },
      ],
    },
    'T'
  ).parts[0];
  assert.deepEqual(
    flow.groups.map(g => [g.title, g.agents.map(a => a.label)]),
    [
      ['Look', ['reader', 'read the tests']],
      ['Fix', []],
      ['Check', ['agent 2']],
    ]
  );
  assert.equal(
    flow.texts()[0].text,
    'Look\n1/2 done\nreader\ntwo bugs\nread the tests\nrunning\nFix\nnot started yet\nCheck\n0/1 done\nagent 2\nqueued'
  );
});

test('parts: an agent: its prompt, its steps, its report unless it just said it', () => {
  const steps = n =>
    Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      kind: 'text',
      text: `step ${i}`,
    }));
  const d = { body: 'agent', prompt: 'Do it', report: 'All done' };
  const agent = tool('Agent', { children: steps(20) });
  const whole = bodyParts(agent, d, 'T');
  assert.equal(whole.stacked, true);
  assert.deepEqual(
    whole.parts.map(p => [p.type, p.id]),
    [
      ['prompt', 'T:prompt'],
      ['steps', 'T:steps'],
      ['box', 'T-report'],
    ]
  );
  assert.deepEqual(whole.parts[0].texts()[0].open, ['T:prompt']);
  assert.equal(shownSteps(agent.children, false).length, CAPS.steps);
  assert.equal(shownSteps(agent.children, false)[0].id, 's5');
  assert.equal(shownSteps(agent.children, true).length, 20);
  assert.equal(shownSteps(steps(15), false).length, 15);
  // No report while it works, inside another agent, or when its last words are the report.
  assert.deepEqual(types({ ...agent, state: 'running' }, d), [
    'prompt',
    'steps',
  ]);
  assert.deepEqual(types(agent, d, { depth: 1 }), ['prompt', 'steps']);
  assert.deepEqual(types(agent, { ...d, report: 'step 19' }), [
    'prompt',
    'steps',
  ]);
  // No steps yet; failed.
  assert.deepEqual(types(tool('Agent'), { body: 'agent', prompt: 'Do it' }), [
    'prompt',
  ]);
  assert.deepEqual(
    types(
      tool('Agent', { state: 'error', result: { content: 'Error: died' } }),
      d
    ),
    ['prompt', 'pre']
  );
});

test('parts: a long message, a turn that shows or does not', () => {
  const short = { id: 'u', kind: 'user', text: 'a\nb' };
  assert.deepEqual(userLines(short, false), {
    every: ['a', 'b'],
    long: false,
    lines: ['a', 'b'],
  });
  const long = {
    id: 'u',
    kind: 'user',
    text: Array.from({ length: 17 }, (_, i) => i).join('\n'),
  };
  assert.equal(userLines(long, false).lines.length, CAPS.userHead);
  assert.equal(userLines(long, true).lines.length, 17);
  assert.equal(
    userLines({ text: Array.from({ length: 16 }, () => 'x').join('\n') }, false)
      .long,
    false
  );
  assert.equal(turnShows({ ms: 10 }), 'footer');
  assert.equal(turnShows({ cost: 0.1 }), 'footer');
  assert.equal(turnShows({}), null);
  assert.equal(turnShows({ ms: 10, interrupted: true }), null);
  assert.equal(turnShows({ ms: 10, local: true }), null);
  assert.equal(turnShows({ failed: true }), 'failure');
  assert.equal(turnShows({ failed: true, echo: true }), null);
  assert.equal(turnShows({ failed: true, interrupted: true }), 'failure');
  assert.equal(ids.all(ids.tool('k', { id: 'x' })), 'k-tool-x:all');
});

// -- the transcript and the find, side by side ----------------------------------------------

// Every row of every recorded conversation, the ones inside agents too.
function eachRow(visit) {
  for (const name of fixtures) {
    const state = load(name);
    const walk = (row, depth, top) => {
      visit(row, depth, top, state, name);
      for (const kid of row.children ?? []) walk(kid, depth + 1, top);
    };
    for (const row of state.items) walk(row, 0, row);
  }
}

test('agree: what a find says to open is something the drawing asks about', () => {
  let checked = 0;
  for (const name of fixtures) {
    const state = load(name);
    const { asked, open } = everythingOpen();
    const v = pane(state, open);
    recentRows(v, state.items, { limit: 1e6, budget: 1e9, floor: 0 });
    const finder = createFinder({ key: 'k', cwd: v.cwd });
    const walk = (row, depth) => {
      const { parts, nested } = partsOf(row, finder, depth);
      for (const part of parts) {
        for (const id of part.open)
          assert.equal(asked.has(id), true, `${name}: ${id}`);
        if (part.more)
          assert.equal(
            asked.has(part.more.id),
            true,
            `${name}: ${part.more.id}`
          );
        checked += part.open.length + (part.more ? 1 : 0);
      }
      if (!nested) return;
      assert.equal(asked.has(nested.open), true, `${name}: ${nested.open}`);
      if (nested.rows.length > nested.last)
        assert.equal(asked.has(nested.steps), true, `${name}: ${nested.steps}`);
      for (const kid of nested.rows) walk(kid, depth + 1);
    };
    for (const row of state.items) walk(row, 0);
  }
  assert.equal(checked > 150, true, `ids checked: ${checked}`);
});

test('agree: a row a find can stop at is a row that is drawn', () => {
  let found = 0;
  eachRow((row, depth, _top, state, name) => {
    const { texts } = rowTexts(row, {
      key: 'k',
      cwd: state.session.cwd,
      depth,
    });
    if (!texts.some(t => t.text.trim())) return;
    found += 1;
    const v = pane(state, everythingOpen().open);
    assert.ok(
      rowElement(v, row, depth),
      `${name} ${row.id} is found and not drawn`
    );
  });
  assert.equal(found > 300, true);
});

test('agree: what a find reads in a row is drawn once the row is unfolded', () => {
  // Every line a part says can be read reaches the kit when the part is drawn: as a
  // child, as markdown, or word by word where code is coloured. Spaces aside. That goes
  // for a turn's footer and the help under an error too, and for the words on a diagram
  // (drawn as the picture it is, here: nothing asks for its source). Not for an answer's
  // prose: its markdown is given links and line breaks on the way.
  const kit = (globalThis.__kit = { calls: [] });
  const bare = text => text.replace(/\s+/g, '');
  let read = 0;
  const kinds = new Map();
  try {
    eachRow((row, depth, _top, state, name) => {
      // Everything unfolded, but no diagram turned to its source.
      const open = everythingOpen().open;
      const v = pane(
        state,
        new Proxy(open, {
          get: (o, k) =>
            k === 'get'
              ? id => (String(id).endsWith(':source') ? undefined : o.get(id))
              : typeof o[k] === 'function'
                ? o[k].bind(o)
                : o[k],
        })
      );
      kit.calls.length = 0;
      rowElement(v, row, depth);
      let drawn = '';
      for (const [, args] of kit.calls)
        for (const arg of args) if (typeof arg === 'string') drawn += bare(arg);
      const { texts } = rowTexts(row, {
        key: 'k',
        cwd: state.session.cwd,
        depth,
        footer: turnFooter,
      });
      for (const text of texts) {
        if (row.kind === 'text' && text.name !== 'diagram') continue;
        if (text.text.trim())
          kinds.set(`${row.kind}/${text.name}`, (kinds.get(`${row.kind}/${text.name}`) ?? 0) + 1);
        const all = text.text.split('\n');
        // Everything is open here, which for a long block is its first page more.
        const shown = (text.more ? all.slice(0, linesShown(text.more, 1)) : all).filter(line =>
          line.trim()
        );
        for (const line of shown) {
          read += 1;
          assert.equal(
            drawn.includes(bare(line)),
            true,
            `${name} ${row.id}: "${line.slice(0, 60)}" (${text.name}) is read and not drawn`
          );
        }
      }
    });
  } finally {
    delete globalThis.__kit;
  }
  assert.equal(read > 400, true, `lines looked for: ${read}`);
  // The recordings hold each of these.
  for (const kind of ['text/diagram', 'turn/text', 'error/text'])
    assert.equal(kinds.get(kind) > 0, true, `no ${kind} among the recordings`);
});

test('agree: the help under an error is read as it is drawn', () => {
  const kit = (globalThis.__kit = { calls: [] });
  try {
    for (const code of ['rate_limit', 'authentication_failed', 'model_not_found', 'other']) {
      const row = { id: `e-${code}`, kind: 'error', rev: 1, code, text: 'API Error' };
      kit.calls.length = 0;
      rowElement(pane(null), row, 0);
      const drawn = kit.calls.flatMap(([, args]) => args.filter(a => typeof a === 'string'));
      const { texts } = rowTexts(row, { key: 'k' });
      const help = texts.find(t => t.name === 'help').text;
      assert.equal(code === 'other' ? help === '' : help.length > 20, true, code);
      if (help) assert.equal(drawn.includes(help), true, code);
    }
  } finally {
    delete globalThis.__kit;
  }
});

test('draw: every kind of body, with rows no recording has', () => {
  const v = pane(null, everythingOpen().open);
  const rows = [
    tool('Workflow', {
      input: { name: 'review' },
      progress: {
        workflow_progress: [
          { type: 'workflow_phase', index: 0, title: 'Look' },
          {
            type: 'workflow_agent',
            index: 0,
            phaseIndex: 0,
            label: 'reader',
            state: 'done',
          },
        ],
      },
    }),
    tool('mcp__files__stat', {
      input: { path: '/x' },
      result: { content: 'a file' },
    }),
    tool('mcp__files__stat', {
      state: 'error',
      result: { content: 'Error: gone' },
    }),
    tool('Read', {
      state: 'error',
      input: { file_path: '/x' },
      result: { content: 'Error: no' },
    }),
    tool('Bash', {
      input: { command: 'sleep 9', run_in_background: true },
      result: { content: '' },
    }),
  ];
  for (const row of rows) assert.ok(toolRow(v, row, 0), row.name);
});

test('draw: a call with a value of the wrong kind shows what Claude Code answered', () => {
  // Nothing has checked a call when its row is first drawn; Claude Code then refuses it
  // with the reason, and that reason is what the row has to show.
  const v = pane(null, everythingOpen().open);
  const refused = (name, input, structured = null) =>
    tool(name, {
      state: 'error',
      input,
      result: {
        content: `InputValidationError: ${name} failed: a parameter is of the wrong type`,
        isError: true,
        structured,
      },
    });
  const rows = [
    refused('Bash', { command: 9 }),
    refused('Bash', { command: { run: 'ls' } }),
    refused('Monitor', { command: 9 }),
    refused('TaskCreate', { subject: 1, description: 25 }),
    refused('ScheduleWakeup', { prompt: 26 }),
    refused('Grep', { pattern: 'x', output_mode: 'content' }, { content: 10 }),
    refused('Read', { file_path: 5 }, { file: { content: 5 } }),
    refused('WebFetch', { url: 11 }, { result: 12 }),
  ];
  for (const row of rows) {
    const d = describe(row, '/w');
    const said = bodyParts(row, d, 'T').parts.flatMap(p => p.texts?.() ?? []);
    assert.equal(
      said.some(t => t.name === 'error' && /^InputValidationError: /.test(t.text)),
      true,
      `${row.name} ${JSON.stringify(row.input)}`
    );
    assert.ok(toolRow(v, row, 0), row.name);
  }
  // Answered all the same, such a value is drawn as the text it would be.
  const ran = tool('Bash', {
    input: { command: 9 },
    result: { content: 'out', structured: { stdout: 10, stderr: '' } },
  });
  const d = describe(ran, '/w');
  assert.deepEqual([d.command, d.output], ['9', '10']);
  assert.ok(toolRow(v, ran, 0));
});

// -- the rows drawn --------------------------------------------------------------------------

test('rows: the folded runs are worked out again only when the rows changed', () => {
  const state = load('rows.jsonl');
  const rows = state.items;
  const first = foldRuns(rows);
  // (25W7: nine before a run with one call kept its rows: two of the recording's.)
  assert.equal(first.length, 7);
  assert.equal(foldRuns(rows), first);
  // The rows drawn while newer ones are left out are another list with another end.
  const fewer = foldRuns(rows.slice(0, 40));
  assert.notEqual(fewer, first);
  assert.equal(fewer.length < first.length, true);
  assert.equal(foldRuns(rows.slice(0, 40)), fewer);
  assert.equal(foldRuns(rows), first);
  // A row more, or the last row changed: read again.
  const last = rows[rows.length - 1];
  last.rev += 1;
  const again = foldRuns(rows);
  assert.notEqual(again, first);
  assert.deepEqual(again, first);
  rows.push({ id: 'user:new', kind: 'user', rev: 1, text: 'next' });
  const more = foldRuns(rows);
  assert.notEqual(more, again);
  assert.equal(more.length >= again.length, true);
  rows.pop();
  last.rev -= 1;
  assert.deepEqual(foldRuns([]), []);
});

// (fold24: in the look before the calls folded, "/tools open", where a call that runs
// is of no run. Folded, it stays of its run and stands under the run's line:
// test/fold24-runs.test.mjs.)
test('rows: a row before the last one that changes alone is seen at once', () => {
  const state = load('rows.jsonl');
  const rows = state.items;
  const runs = () => foldRuns(rows, state.rev, true);
  const before = runs();
  assert.equal(runs(), before);
  // A late answer to an earlier call: the reducer touches that row and counts the change;
  // the last row is as it was.
  const run = before[0];
  const row = rows[run.start + 1];
  const was = row.state;
  row.state = 'running';
  row.rev += 1;
  state.rev += 1;
  const after = runs();
  assert.notEqual(after, before);
  assert.equal(
    after.some(r => r.start <= run.start + 1 && run.start + 1 <= r.end),
    false
  );
  // And nothing is read again while nothing changes.
  assert.equal(runs(), after);
  row.state = was;
  state.rev += 1;
  assert.deepEqual(runs(), before);
  // The pane draws by the same count: the run is drawn row by row at once.
  const v = pane(state);
  v.toolsOpen = true;
  v.session = { state };
  const lines = () => recentRows(v, rows, { limit: 400, budget: 1e9 }).ids.filter(id => id === null).length;
  const folded = lines();
  row.state = 'running';
  row.rev += 1;
  state.rev += 1;
  assert.equal(lines() < folded || after.length === before.length, true);
  assert.equal(recentRows(v, rows, { limit: 400, budget: 1e9 }).ids.includes(row.id), true);
});

// -- long blocks, a page at a time ------------------------------------------------------------

// What drawing a row gives the kit: every string, and the click of the element named `id`.
function drawing(v, row) {
  const kit = (globalThis.__kit = { calls: [] });
  try {
    rowElement(v, row, 0);
    const calls = kit.calls.slice();
    return {
      calls,
      said: calls.flatMap(([, args]) => args.filter(a => typeof a === 'string')),
      click(id) {
        const from = calls.findIndex(([n, a]) => n === 'id' && a[0] === id);
        for (let i = from + 1; from >= 0 && i < calls.length; i += 1) {
          if (calls[i][0] === 'id') break;
          if (calls[i][0] === 'on_click') return calls[i][1][0];
        }
        return null;
      },
    };
  } finally {
    delete globalThis.__kit;
  }
}

const numbered = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i} here`);

// Rows whose block is longer than any page: [name, row, the block's name, lines before
// "show more", how one of its lines reads].
function longBlocks() {
  const bash = tool('Bash', {
    input: { command: 'seq 2000' },
    result: { content: numbered(2000, 'out').join('\n') },
  });
  const read = tool('Read', {
    input: { file_path: '/w/big.txt' },
    result: {
      content: 'x',
      structured: { file: { content: numbered(2000, 'read').join('\n'), startLine: 1, numLines: 2000 } },
    },
  });
  const write = tool('Write', {
    input: { file_path: '/w/new.txt', content: numbered(2000, 'wrote').join('\n') },
    result: { content: 'ok' },
  });
  const answer = {
    id: 'msg:long',
    kind: 'text',
    rev: 1,
    text: `Here:\n\n\`\`\`\n${numbered(2000, 'fenced').join('\n')}\n\`\`\``,
  };
  return [
    ['a command', bash, `${ids.tool('k', bash)}-out`, CAPS.output, 'out'],
    ['a file read', read, ids.tool('k', read), CAPS.code, 'read'],
    ['a file written', write, ids.tool('k', write), CAPS.diff, 'wrote'],
    ['a fenced block', answer, ids.md('k', answer, 1), CAPS.code, 'fenced'],
  ];
}

test('pages: "show more" adds 100 lines at each click, down to the last line', () => {
  const cx = { notify() {} };
  for (const [name, row, block, cap, word] of longBlocks()) {
    const open = new Map([[ids.tool('k', row), true]]);
    const v = pane(null, open);
    const more = `${ids.all(block)}:more`;
    const less = `${ids.all(block)}:less`;
    const before = `${ids.all(block)}:before`;
    const count = d => d.said.filter(s => s.startsWith(`${word} `) && s.endsWith(' here')).length;
    let d = drawing(v, row);
    assert.equal(count(d), cap, name);
    assert.equal(d.said.includes(`Show 100 more lines (${grouped(2000 - cap)} not shown)`), true, name);
    assert.equal(d.click(less), null, `${name}: nothing to fold yet`);
    d.click(more)({}, cx);
    d = drawing(v, row);
    assert.equal(count(d), cap + 100, name);
    // Open and still longer: the click on "more" shows more (it used to fold the block:
    // "more" and "less" were one element with one name).
    assert.ok(d.click(less), `${name}: "Show less" is a line of its own`);
    d.click(more)({}, cx);
    d = drawing(v, row);
    // No frame draws more of a block than its window past the lines that show folded: a
    // page of coloured lines (the first lines fold away at the second click), ten of
    // plain ones.
    const window = row.name === 'Bash' ? CAPS.windowPlain : CAPS.window;
    const folds = window < 2 * CAPS.page;
    assert.equal(count(d), folds ? CAPS.page : cap + 200, name);
    assert.equal(d.said.includes(`${word} ${cap + 199} here`), true, name);
    assert.equal(pagesOpen(open.get(ids.all(block))), 2, name);
    assert.equal(Boolean(d.click(before)), folds, name);
    // On to the end: the last page is what is left, and then there is nothing to ask for.
    let most = 0;
    for (let n = 0; n < 30 && d.click(more); n += 1) {
      d.click(more)({}, cx);
      d = drawing(v, row);
      most = Math.max(most, count(d));
    }
    assert.equal(most <= cap + window, true, `${name}: ${most} lines in a frame`);
    // (The last page is the lines that are left: fewer than a page.)
    assert.equal(count(d) <= window && count(d) > window - CAPS.page, true, `${name}: ${count(d)}`);
    assert.equal(d.said.includes(`${word} 1999 here`), true, name);
    assert.equal(d.said.includes(`${word} 0 here`), false, name);
    // What folded away is a click back, a page at a time.
    const folded = 2000 - count(d);
    assert.equal(d.said.includes(`Show 100 lines before (lines 1–${grouped(folded)} not shown)`), true, name);
    d.click(before)({}, cx);
    d = drawing(v, row);
    assert.equal(d.said.includes(`${word} ${folded - 100} here`), true, name);
    assert.equal(d.said.includes(`${word} ${folded - 101} here`), false, name);
    assert.equal(d.said.includes(`${word} 1999 here`), false, name);
    d.click(less)({}, cx);
    d = drawing(v, row);
    assert.equal(count(d), cap, name);
    assert.equal(d.said.includes(`${word} 0 here`), true, name);
  }
});

test('pages: a file paged past its window keeps its line numbers', () => {
  const [, read] = longBlocks().find(([name]) => name === 'a file read');
  const block = ids.tool('k', read);
  // 40 lines, then 100 a page, one page drawn at once: with 10 pages open, lines 941 to
  // 1040 are drawn.
  const d = drawing(pane(null, new Map([[block, true], [ids.all(block), 10]])), read);
  assert.equal(d.said.includes('read 940 here'), true);
  assert.equal(d.said.includes('941'), true);
  assert.equal(d.said.includes('read 939 here'), false);
  assert.equal(d.said.includes('940'), false);
  assert.equal(d.said.includes('1040'), true);
  assert.equal(d.said.includes('1041'), false);
});

test('pages: no frame draws more than a page more than the one before', () => {
  // "Show more" used to draw 400 lines at once.
  const cx = { notify() {} };
  for (const [name, row, block, cap, word] of longBlocks()) {
    const v = pane(null, new Map([[ids.tool('k', row), true]]));
    const count = d => d.said.filter(s => s.startsWith(`${word} `) && s.endsWith(' here')).length;
    let d = drawing(v, row);
    d.click(`${ids.all(block)}:more`)({}, cx);
    d = drawing(v, row);
    assert.equal(count(d) - cap, CAPS.page, name);
  }
});

// The calls made on the element named `id`, up to the next named one; null: not drawn.
function callsOn(d, id) {
  const from = d.calls.findIndex(([n, a]) => n === 'id' && a[0] === id);
  if (from < 0) return null;
  const end = d.calls.findIndex(([n], i) => i > from && n === 'id');
  return d.calls.slice(from + 1, end < 0 ? undefined : end);
}

test('pages: lines that fold away above leave their height behind, and what is on screen stays where it is', () => {
  const cx = { notify() {} };
  for (const [name, row, block] of longBlocks()) {
    const all = ids.all(block);
    const open = new Map([[ids.tool('k', row), true]]);
    const v = pane(null, open);
    v.tall = new Map();
    // The lines are drawn a page to a box, and the layout says how tall each box came
    // out: no two alike here (lines that wrap are taller than the others).
    const tall = index => 1900 + index * 7;
    const boxes = d =>
      d.calls
        .filter(([n, a]) => n === 'id' && String(a[0]).startsWith(`${all}:page:`))
        .map(([, a]) => Number(String(a[0]).split(':').pop()));
    const laid = d => {
      for (const index of boxes(d))
        callsOn(d, `${all}:page:${index}`).find(([n]) => n === 'on_size_change')[1][0](
          { width: 600, height: tall(index) },
          cx
        );
      return d;
    };
    const room = d => callsOn(d, `${all}:room`)?.find(([n]) => n === 'h')?.[1][0] ?? 0;
    // How far under the block's top edge the box `index` starts: the room kept, the line
    // that pages back (24 px), the boxes drawn over it.
    const top = (d, index) =>
      room(d) +
      (callsOn(d, `${all}:before`) ? 24 : 0) +
      boxes(d).reduce((px, i) => px + (i < index ? tall(i) : 0), 0);
    let d = laid(drawing(v, row));
    assert.deepEqual(boxes(d), [0], name);
    // Paged on, past where the first lines fold away: the page that comes begins where
    // the last one ended at every click ("Show more" was under the eye, right there),
    // whether the last one is still drawn over it or has left its height as room.
    let folded = 0;
    for (let n = 1; n <= 14; n += 1) {
      const last = boxes(d).at(-1);
      const at = top(d, last);
      d.click(`${all}:more`)({}, cx);
      d = laid(drawing(v, row));
      assert.equal(boxes(d).at(-1), n, name);
      assert.equal(top(d, n), at + tall(last), `${name}: page ${n} does not begin where page ${last} ended`);
      if (boxes(d)[0] > 0) folded += 1;
    }
    assert.ok(folded > 2, `${name}: ${folded} clicks folded lines away`);
    assert.ok(room(d) > 1900, `${name}: ${room(d)} px of room`);
    // And back: a page that returns takes its own place, the first one drawn stays.
    // (With an end of its own: a block that never gets back to its top would page for ever.)
    for (let back = 0; d.click(`${all}:before`) && back < 1000; back += 1) {
      const first = boxes(d)[0];
      const at = top(d, first);
      d.click(`${all}:before`)({}, cx);
      d = laid(drawing(v, row));
      assert.equal(top(d, first), at, `${name}: page ${first} moved when the one before came back`);
    }
    assert.deepEqual([boxes(d)[0], room(d)], [0, 0], name);
    // A find opens a block as far down as its text is: nothing of the block was on screen
    // there, and no room is kept (the lines would be that far from the row's first line).
    open.set(all, 16);
    d = laid(drawing(v, row));
    assert.ok(boxes(d)[0] > 0, name);
    assert.equal(room(d), 0, name);
    // Paged on from there, the page that folds leaves its own height, no more.
    const first = boxes(d)[0];
    d.click(`${all}:more`)({}, cx);
    d = laid(drawing(v, row));
    assert.equal(room(d), tall(first) - 24, name);
    d.click(`${all}:less`)({}, cx);
    d = laid(drawing(v, row));
    assert.deepEqual([boxes(d), room(d)], [[0], 0], `${name}: folded again`);
    assert.equal(open.has(`${all}:room`), false, name);
  }
});

test('pages: a block that never folds its first lines away is drawn as it was, without boxes', () => {
  // 40 lines, then a page of 100: all of them fit what is drawn at once.
  const row = tool('Read', {
    input: { file_path: '/w/some.txt' },
    result: {
      content: 'x',
      structured: { file: { content: numbered(140, 'read').join('\n'), startLine: 1, numLines: 140 } },
    },
  });
  const block = ids.tool('k', row);
  const d = drawing(pane(null, new Map([[block, true], [ids.all(block), 1]])), row);
  assert.equal(d.said.includes('read 139 here'), true);
  assert.equal(d.calls.some(([n, a]) => n === 'id' && String(a[0]).includes(':page:')), false);
});

test('pages: a plain "open" of a block (a scripted command) is its first page', () => {
  const [, row, block, cap] = longBlocks()[0];
  // (fold24: the call itself is unfolded too: a command no longer shows its output by
  // itself.)
  const v = pane(null, new Map([[ids.all(block), true], [ids.tool('k', row), true]]));
  const d = drawing(v, row);
  assert.equal(d.said.filter(s => /^out \d+ here$/.test(s)).length, cap + 100);
  assert.deepEqual([pagesOpen(true), pagesOpen(false), pagesOpen(undefined), pagesOpen(3)], [1, 0, 0, 3]);
});

// (A page at once past the first ones, which fold away above as any block's: 24P3. The
// list only grew, and a result was charged less than half of what it costs.)
test('pages: search results past the first ones come 50 at a time, every one of them', () => {
  const hits = Array.from({ length: 130 }, (_, i) => ({
    title: `Result number ${i + 1}.`,
    url: `https://example.org/page-${i + 1}/`,
  }));
  const row = tool('WebSearch', {
    input: { query: 'numbers' },
    result: { content: 'results', structured: { query: 'numbers', results: [{ content: hits }] } },
  });
  const cx = { notify() {} };
  const block = ids.tool('k', row);
  const open = new Map([[block, true]]);
  const v = pane(null, open);
  const count = d => d.said.filter(s => /^Result number \d+\.$/.test(s)).length;
  let d = drawing(v, row);
  assert.equal(count(d), 10);
  assert.equal(d.said.includes('Show 50 more results (120 not shown)'), true);
  d.click(`${ids.all(block)}:more`)({}, cx);
  d = drawing(v, row);
  assert.equal(count(d), 60);
  d.click(`${ids.all(block)}:more`)({}, cx);
  d = drawing(v, row);
  assert.equal(count(d), 50);
  assert.equal(d.said.includes('Result number 61.') && d.said.includes('Result number 110.'), true);
  assert.equal(d.said.includes('Show 20 more results'), true);
  assert.equal(d.said.includes('Show 60 results before (results 1–60 not shown)'), true);
  d.click(`${ids.all(block)}:more`)({}, cx);
  d = drawing(v, row);
  assert.equal(count(d), 20);
  assert.equal(d.said.includes('Result number 130.'), true);
  assert.equal(d.click(`${ids.all(block)}:more`), null);
  d.click(`${ids.all(block)}:less`)({}, cx);
  assert.equal(count(drawing(v, row)), 10);
});

test('agree: a find past the first page says how many pages to open, and the drawing shows the line then', () => {
  for (const [name, row, block, , word] of longBlocks()) {
    const finder = createFinder({ key: 'k', cwd: '/w' });
    for (const line of [5, 150, 777, 1999]) {
      const needle = `${word} ${line} here`;
      const found = search(finder, [row], needle);
      assert.equal(found.length, 1, `${name}: ${needle}`);
      const [stop] = stops(found);
      const open = new Map(stop.open.map(id => [id, true]));
      const [least, most] = stop.pages[ids.all(block)];
      // Drawn with as many pages open as the find says, at least and at most; not with
      // one fewer, nor with one more (the line has folded away above by then).
      const shows = pages => {
        open.set(ids.all(block), pages);
        return drawing(pane(null, open), row).said.includes(needle);
      };
      assert.equal(shows(least), true, `${name}: ${needle} is found and not drawn with what the find opens`);
      assert.equal(shows(most), true, `${name}: ${needle}, ${most} pages`);
      if (least) assert.equal(shows(least - 1), false, `${name}: ${needle}, ${least - 1} pages`);
      assert.equal(shows(most + 1), false, `${name}: ${needle}, ${most + 1} pages`);
    }
  }
  const more = { id: 'x', after: 10, page: 100, window: 400 };
  assert.deepEqual(
    [0, 9, 10, 109, 110, 1999].map(line => pagesFor(more, line)),
    [0, 0, 1, 1, 2, 20]
  );
  assert.deepEqual([0, 1, 20].map(pages => linesShown(more, pages)), [10, 110, 2010]);
  // Four pages are drawn at once: the fifth folds the first lines away.
  assert.deepEqual(
    [0, 4, 5, 20].map(pages => shownRange(more, pages)),
    [
      { start: 0, end: 10 },
      { start: 0, end: 410 },
      { start: 110, end: 510 },
      { start: 1610, end: 2010 },
    ]
  );
  assert.deepEqual([0, 9, 10, 110, 1999].map(line => pagesUpTo(more, line)), [4, 4, 4, 5, 23]);
  // A long message of the person opens whole, and stays whole.
  const whole = { id: 'u', after: 12, page: Infinity, window: Infinity };
  assert.equal(pagesFor(whole, 5000), 1);
  assert.equal(pagesUpTo(whole, 5000), Infinity);
  assert.deepEqual(shownRange(whole, 1), { start: 0, end: Infinity });
});

// -- what a frame costs ---------------------------------------------------------------------

// The lengths of the texts split into pieces while `work` runs.
function splitsDuring(work) {
  const lengths = [];
  const split = String.prototype.split;
  // eslint-disable-next-line no-extend-native
  String.prototype.split = function (...args) {
    lengths.push(this.length);
    return split.apply(this, args);
  };
  try {
    work();
  } finally {
    // eslint-disable-next-line no-extend-native
    String.prototype.split = split;
  }
  return lengths;
}

test('cost: a frame cuts a long output to the lines it shows, it does not split it whole', () => {
  const out = numbered(30000, 'out').join('\n');
  const row = tool('Bash', { input: { command: 'seq 30000' }, result: { content: out } });
  const v = pane(null, new Map());
  rowElement(v, row, 0);
  // The row did not change: the next frame, and every one after, splits ten lines.
  const again = splitsDuring(() => rowElement(v, row, 0));
  assert.equal(Math.max(0, ...again) < 1000, true, `split a text of ${Math.max(0, ...again)} characters`);
  // The same for what a `!` command printed.
  const bang = { id: 'bash:1', kind: 'bash', rev: 1, stdout: out, stderr: '' };
  rowElement(v, bang, 0);
  const bangAgain = splitsDuring(() => rowElement(v, bang, 0));
  assert.equal(Math.max(0, ...bangAgain) < 1000, true);
  // A page more is cut out once, then kept.
  v.open.set(`${ids.all(`${ids.tool('k', row)}-out`)}`, 3);
  rowElement(v, row, 0);
  assert.equal(Math.max(0, ...splitsDuring(() => rowElement(v, row, 0))) < 1000, true);
});

test('cost: a file that was read is coloured as far as it shows, from its first frame', () => {
  const code = numbered(30000, 'read').join('\n');
  const row = tool('Read', {
    input: { file_path: '/w/big.txt' },
    result: { content: 'x', structured: { file: { content: code, startLine: 1, numLines: 30000 } } },
  });
  const v = pane(null, new Map([[ids.tool('k', row), true]]));
  const first = splitsDuring(() => rowElement(v, row, 0));
  assert.equal(
    Math.max(0, ...first) < code.length / 10,
    true,
    `the first frame split a text of ${Math.max(0, ...first)} of ${code.length} characters`
  );
  // Kept: the next frame colours nothing.
  assert.deepEqual(splitsDuring(() => rowElement(v, row, 0)).filter(n => n > 200), []);
  // A page more: that much, not the file.
  v.open.set(ids.all(ids.tool('k', row)), 1);
  const paged = splitsDuring(() => rowElement(v, row, 0));
  assert.equal(Math.max(0, ...paged) < code.length / 10, true);
  assert.deepEqual(splitsDuring(() => rowElement(v, row, 0)).filter(n => n > 200), []);
});

// -- a tool call's line ----------------------------------------------------------------------

test('line: how long a call took reads as every other time does', () => {
  const v = pane(null, new Map());
  const said = row => drawing(v, row).said;
  const ten = said(tool('Bash', { id: 'tool:ten', input: { command: 'sleep 600' }, elapsed: 600 }));
  assert.equal(ten.includes('10m 0s'), true);
  assert.equal(ten.includes('600s'), false);
  assert.equal(said(tool('Bash', { id: 'tool:short', input: { command: 'x' }, elapsed: 42 })).includes('42s'), true);
});

test('line: "background" is offered for a call that runs without having been asked about, and names the call', async () => {
  const asked = [];
  const pane2 = (state = {}) => {
    const v = pane(null, new Map());
    return new Proxy(v, {
      get: (o, k) =>
        k === 'toBackground'
          ? id => asked.push(id)
          : k === 'session'
            ? { state: { run: { since: 0, state: 'idle', ...state } } }
            : o[k],
    });
  };
  const running = { since: 1, state: 'running' };
  const cx = { spawn: work => work(cx), notify() {}, stop_propagation() {} };
  const long = Date.now() - 6000;
  // Allowed without a card (a rule, the mode): the call is "pending" until it answers.
  const row = tool('Bash', {
    id: 'tool:toolu_01',
    toolId: 'toolu_01',
    state: 'pending',
    at: long,
    input: { command: 'sleep 60' },
  });
  const button = `${ids.tool('k', row)}-to-bg`;
  const click = drawing(pane2(running), row).click(button);
  assert.ok(click, 'no "background" on a call that was not asked about');
  click({}, cx);
  assert.deepEqual(asked, ['toolu_01']);
  // And for one allowed on its card, and for an agent.
  assert.ok(drawing(pane2(running), { ...row, state: 'running', startedAt: long }).click(button));
  const agent = tool('Agent', {
    id: 'tool:toolu_02',
    toolId: 'toolu_02',
    state: 'pending',
    at: long,
    input: { prompt: 'look', description: 'Look' },
  });
  assert.ok(drawing(pane2(running), agent).click(`${ids.tool('k', agent)}-to-bg`));
  // Not in its first seconds, not once it runs in the background or has answered, not for
  // a call left unanswered by a turn that is over, not for a quick tool.
  const none = (r, state = running) => assert.equal(drawing(pane2(state), r).click(`${ids.tool('k', r)}-to-bg`), null);
  none({ ...row, at: Date.now() - 1000 });
  none({ ...row, input: { command: 'sleep 60', run_in_background: true } });
  none({ ...row, state: 'done', result: { content: 'ok' } });
  none(row, { since: 0, state: 'idle' });
  none(tool('Read', { id: 'tool:toolu_03', toolId: 'toolu_03', state: 'pending', at: long, input: { file_path: '/w/a' } }));
});

test('line: a path under the home folder the daemon reports is shortened by it', () => {
  const read = path => tool('Read', { input: { file_path: path } });
  const { describe: say } = { describe };
  // The home is known: that one is "~", whatever its shape; another machine's is not.
  assert.equal(say(read('/data/people/dor/notes/a.md'), '/w', '/data/people/dor').detail, '~/notes/a.md');
  assert.equal(say(read('/home/other/a.md'), '/w', '/data/people/dor').detail, '/home/other/a.md');
  // Not known: by the path's shape, as before.
  assert.equal(say(read('/home/dor/a.md'), '/w').detail, '~/a.md');
  assert.equal(say(read('/data/people/dor/a.md'), '/w').detail, '/data/people/dor/a.md');
  // Under the folder first.
  assert.equal(say(read('/data/people/dor/w/a.md'), '/data/people/dor/w', '/data/people/dor').detail, 'a.md');
  // Every tool that shows a path.
  const home = '/srv/h';
  const d = (name, input, structured) =>
    say(tool(name, { input, result: structured ? { content: '', structured } : null }), '/w', home);
  assert.equal(d('Write', { file_path: '/srv/h/x.txt', content: 'a' }).detail, '~/x.txt');
  assert.equal(d('Edit', { file_path: '/srv/h/x.txt', old_string: 'a', new_string: 'b' }).detail, '~/x.txt');
  assert.equal(d('NotebookEdit', { notebook_path: '/srv/h/n.ipynb' }).detail, '~/n.ipynb');
  assert.equal(d('LS', { path: '/srv/h/dir' }).detail, '~/dir');
  assert.equal(d('Glob', { pattern: '*.js', path: '/srv/h/src' }).detail, '*.js in ~/src');
  assert.deepEqual(
    d('Glob', { pattern: '*.js' }, { filenames: ['/srv/h/src/a.js'], numFiles: 1, truncated: false }).list,
    ['~/src/a.js']
  );
  assert.equal(d('Grep', { pattern: 'x', path: '/srv/h/src' }).detail, 'x  in ~/src');
  assert.deepEqual(
    d('Grep', { pattern: 'x' }, { mode: 'files_with_matches', filenames: ['/srv/h/a.js'], numFiles: 1 }).list,
    ['~/a.js']
  );
  assert.equal(d('EnterWorktree', { path: '/srv/h/wt' }).detail, '~/wt');
  assert.equal(d('ExitWorktree', {}, { worktreePath: '/srv/h/wt', action: 'keep' }).detail, '~/wt');
  // The row is drawn, and found, with the home the pane knows.
  const v = new Proxy(pane(null, new Map()), { get: (o, k) => (k === 'home' ? '/srv/h' : o[k]) });
  assert.equal(drawing(v, read('/srv/h/deep/a.md')).said.includes('~/deep/a.md'), true);
  const finder = createFinder({ key: 'k', cwd: '/w', home: '/srv/h' });
  assert.equal(search(finder, [read('/srv/h/deep/a.md')], '~/deep/a.md').length, 1);
});

test('line: a search that was cut short, or stopped at its time limit, says so', () => {
  const meta = (name, input, structured) =>
    describe(tool(name, { input, result: { content: '', structured } }), '/w').meta;
  const files = n => Array.from({ length: n }, (_, i) => `/w/f${i}.js`);
  const glob = over => meta('Glob', { pattern: '**/*.js' }, { filenames: files(100), numFiles: 100, ...over });
  assert.equal(glob({ truncated: false }), '100 files');
  assert.equal(glob({ truncated: true }), 'first 100 files');
  assert.equal(glob({ truncated: true, totalMatches: 342, countIsComplete: true }), '100 of 342 files');
  assert.equal(glob({ truncated: true, totalMatches: 342, countIsComplete: false }), '100 of over 342 files');
  assert.equal(glob({ truncated: false, timedOut: true }), '100 files · timed out');
  assert.equal(glob({ truncated: true, timedOut: true }), 'first 100 files · timed out');
  const grep = over =>
    meta('Grep', { pattern: 'x' }, { mode: 'files_with_matches', filenames: files(3), numFiles: 3, ...over });
  assert.equal(grep({}), '3 files');
  assert.equal(grep({ timedOut: true }), '3 files · timed out');
  assert.equal(grep({ appliedLimit: 3 }), 'first 3 files');
  assert.equal(grep({ appliedLimit: 3, totalFiles: 40 }), '3 of 40 files');
  assert.equal(
    meta('Grep', { pattern: 'x', output_mode: 'content' }, { mode: 'content', content: 'a\nb', numLines: 2, appliedLimit: 2, totalLines: 90, filenames: [], numFiles: 0 }),
    '2 of 90 lines'
  );
  assert.equal(
    meta('Grep', { pattern: 'x', output_mode: 'content' }, { mode: 'content', content: 'a\nb', numLines: 2, timedOut: true, filenames: [], numFiles: 0 }),
    '2 lines · timed out'
  );
  // Inside an agent the answer is only text: its note that not all are listed is not a file.
  const inAgent = describe(
    tool('Glob', {
      input: { pattern: '*' },
      result: { content: '/w/a.js\n/w/b.js\n(Results are truncated. Consider using a more specific path or pattern.)' },
    }),
    '/w'
  );
  assert.equal(inAgent.meta, 'first 2 files');
});

// -- long lines ---------------------------------------------------------------------------------

const dockerPs = [
  'CONTAINER ID   IMAGE                 COMMAND                  CREATED        STATUS        PORTS                    NAMES',
  '4c01db0b339c   postgres:16           "docker-entrypoint.s…"   2 hours ago    Up 2 hours    0.0.0.0:5432->5432/tcp   db',
  'd7886598dbe2   redis:7               "docker-entrypoint.s…"   2 hours ago    Up 2 hours    0.0.0.0:6379->6379/tcp   cache',
  '9f2a1c0e77aa   my/app:latest         "node server.js"         3 minutes ago  Up 3 minutes  0.0.0.0:3000->3000/tcp   app',
].join('\n');

test('columns: lines that begin their fields at the same places are a table; other text is not', () => {
  assert.equal(inColumns(dockerPs), true);
  assert.equal(
    inColumns(['| name | lines | words |', '|------|-------|-------|', '| a.js |   120 |   900 |', '| b.js |    14 |    80 |'].join('\n')),
    true
  );
  assert.equal(inColumns('NAME\tREADY\tAGE\nweb-1\t1/1\t2d\nweb-2\t0/1\t5m'), false, 'tabs alone say nothing of where a field begins');
  // Two lines are not yet a table; prose, code and JSON are not one.
  assert.equal(inColumns(dockerPs.split('\n').slice(0, 2).join('\n')), false);
  assert.equal(
    inColumns('The build failed.  It could not find the module.\nTry again after installing it.  Or ask.\nNothing else was wrong.'),
    false
  );
  assert.equal(
    inColumns(['function add(a, b) {', '  const sum = a + b;  // the sum', '  return sum;', '}', 'export default add;'].join('\n')),
    false
  );
  assert.equal(inColumns(JSON.stringify({ a: [1, 2, 3], b: { c: 'text  with  gaps' } }, null, 2)), false);
  assert.equal(inColumns(''), false);
  // One row that reads otherwise (a title, a total) does not undo the table.
  assert.equal(inColumns(`Containers:\n${dockerPs}\n4 in all`), true);
});

// How the piece of a row's drawing that holds `text` is laid out: [the call made on it
// before the text was put in, whether a box around it scrolls sideways].
function laidOut(d, text) {
  const at = d.calls.findIndex(([n, a]) => n === 'child' && typeof a[0] === 'string' && a[0].includes(text));
  assert.ok(at > 0, `"${text.slice(0, 20)}…" is not drawn`);
  return [d.calls[at - 1][0], d.calls.some(([n]) => n === 'overflow_x_scrollbar')];
}

test('long lines: a row breaks a long piece of code inside itself, as the card that asked about it did', () => {
  // (A row used to keep each piece on one line and cut it at its edge: what Claude wrote
  // there could not be read, while the card had shown all of it.)
  const long = `'${'x'.repeat(300)}'`;
  const edit = tool('Edit', {
    input: { file_path: '/w/a.js', old_string: 'const a = 1;', new_string: `const a = ${long};` },
    result: { content: 'ok' },
  });
  const read = tool('Read', {
    input: { file_path: '/w/a.js' },
    result: { content: 'x', structured: { file: { content: `const a = ${long};`, startLine: 1, numLines: 1 } } },
  });
  const answer = { id: 'msg:code', kind: 'text', rev: 1, text: `Here:\n\n\`\`\`js\nconst a = ${long};\n\`\`\`` };
  for (const [name, row] of [['a diff', edit], ['a file read', read], ['a fenced block', answer]]) {
    const d = drawing(pane(null, new Map([[ids.tool('k', row), true]])), row);
    const [before, sideways] = laidOut(d, 'x'.repeat(300));
    assert.notEqual(before, 'whitespace_nowrap', `${name}: the long piece is cut at the edge`);
    assert.equal(sideways, false, name);
  }
});

test('long lines: a table a command printed keeps its columns and scrolls sideways; other output wraps', () => {
  const draw = row => drawing(pane(null, new Map([[ids.tool('k', row), true]])), row);
  const table = tool('Bash', { input: { command: 'docker ps' }, result: { content: dockerPs } });
  let d = draw(table);
  assert.equal(d.calls.some(([n]) => n === 'whitespace_nowrap'), true, 'the lines of a table are kept whole');
  assert.equal(laidOut(d, '4c01db0b339c')[1], true, 'and their box scrolls sideways');
  // Anything else a command printed wraps, as it did: nothing is cut, nothing is to scroll.
  const words = tool('Bash', {
    input: { command: 'make' },
    result: { content: `error: ${'a long line of words '.repeat(30)}\nand one more\nand the last` },
  });
  d = draw(words);
  assert.equal(laidOut(d, 'a long line of words')[1], false);
  assert.equal(d.calls.some(([n]) => n === 'whitespace_nowrap'), false);
  // A long command is not output: it wraps as on the card, columns or not.
  const command = tool('Bash', {
    input: { command: dockerPs.replace(/^/gm, 'echo ') },
    result: { content: 'done' },
  });
  d = draw(command);
  assert.equal(laidOut(d, 'echo 4c01db0b339c')[1], false);
  // A table in a fenced block without a language is kept whole too; with a language it is code.
  const fenced = lang => ({ id: `msg:${lang}`, kind: 'text', rev: 1, text: `Here:\n\n\`\`\`${lang}\n${dockerPs}\n\`\`\`` });
  d = draw(fenced(''));
  assert.equal(laidOut(d, '4c01db0b339c')[1], true);
  assert.equal(laidOut(d, '4c01db0b339c')[0], 'whitespace_nowrap');
  d = draw(fenced('js'));
  assert.equal(d.calls.some(([n]) => n === 'overflow_x_scrollbar'), false);
});

test('what a `!` command printed is shown without the terminal\'s colour codes, and found as the words it is', async () => {
  const { bashOutput, rowTexts } = await import('../mod/rowparts.js');
  const row = {
    id: 'bash:1',
    kind: 'bash',
    stdout: '\u001b[31mFAIL\u001b[0m src/a.test.js\n\u001b[1;32m 2 passed\u001b[39m',
    stderr: '\u001b[33mwarning\u001b[0m: deprecated',
  };
  assert.equal(bashOutput(row), 'FAIL src/a.test.js\n 2 passed\nwarning: deprecated');
  // (Find reads the same words.)
  const { texts } = rowTexts(row, { key: 'k', cwd: '/w', depth: 0 });
  assert.ok(texts.some(part => part.text.includes('FAIL src/a.test.js')), JSON.stringify(texts));
  assert.ok(!texts.some(part => part.text.includes('\u001b')));
  // Output that is only escapes is no output.
  assert.equal(bashOutput({ stdout: '\u001b[0m', stderr: '' }), '');
});
