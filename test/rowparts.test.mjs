// node --test test/
// What a row shows, part by part (mod/rowparts.js), and that the two readers of it agree:
// the transcript, drawn here against the kit's stand-ins, and the find.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { anything } from './stubs/chain.mjs';

const { CAPS, bodyParts, ids, rowTexts, shownSteps, turnShows, userLines } =
  await import('../mod/rowparts.js');
const { createFinder, partsOf } = await import('../mod/find.js');
const { applyLines, createState } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');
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
function pane(state, open = new Map()) {
  const real = {
    key: 'k',
    cwd: state?.session.cwd ?? '/w',
    font: 'mono',
    prose: null,
    cache: new Map(),
    open,
    allOpen: false,
    copied: null,
    imagePath: () => null,
  };
  const rest = anything();
  return new Proxy(real, { get: (o, k) => (k in o ? o[k] : rest) });
}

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
    texts(row, long).map(t => [t.name, t.more.id, t.more.after, t.more.limit]),
    [
      ['command', 'T-cmd:all', 6, 400],
      ['output', 'T-out:all', 10, 400],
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
    limit: 400,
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
  assert.deepEqual(types(ok, { body: 'text', text: '' }).length, 1); // the result's own words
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

  const flow = bodyParts(
    row,
    {
      body: 'workflow',
      phases: [
        { index: 0, title: 'Look' },
        { index: 1, title: 'Fix' },
      ],
      agents: [
        { index: 0, phaseIndex: 0, label: 'reader', resultPreview: 'two bugs' },
        { index: 1, phaseIndex: 0, promptPreview: 'read the tests' },
        { index: 2, phaseIndex: 2, phaseTitle: 'Check' },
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
    'Look\nreader\ntwo bugs\nread the tests\nFix\nCheck\nagent 2'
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
        const all = text.text.split('\n').filter(line => line.trim());
        // What "show more" stops at is not drawn, and is not read by the find either.
        const shown = text.more ? all.slice(0, text.more.limit) : all;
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
  assert.equal(first.length, 9);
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

test('rows: a row before the last one that changes alone is seen at once', () => {
  const state = load('rows.jsonl');
  const rows = state.items;
  const before = foldRuns(rows, state.rev);
  assert.equal(foldRuns(rows, state.rev), before);
  // A late answer to an earlier call: the reducer touches that row and counts the change;
  // the last row is as it was.
  const run = before[0];
  const row = rows[run.start + 1];
  const was = row.state;
  row.state = 'running';
  row.rev += 1;
  state.rev += 1;
  const after = foldRuns(rows, state.rev);
  assert.notEqual(after, before);
  assert.equal(
    after.some(r => r.start <= run.start + 1 && run.start + 1 <= r.end),
    false
  );
  // And nothing is read again while nothing changes.
  assert.equal(foldRuns(rows, state.rev), after);
  row.state = was;
  state.rev += 1;
  assert.deepEqual(foldRuns(rows, state.rev), before);
  // The pane draws by the same count: the run is drawn row by row at once.
  const v = pane(state);
  v.session = { state };
  const lines = () => recentRows(v, rows, { limit: 400, budget: 1e9 }).ids.filter(id => id === null).length;
  const folded = lines();
  row.state = 'running';
  row.rev += 1;
  state.rev += 1;
  assert.equal(lines() < folded || after.length === before.length, true);
  assert.equal(recentRows(v, rows, { limit: 400, budget: 1e9 }).ids.includes(row.id), true);
});
