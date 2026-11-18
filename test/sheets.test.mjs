// What covers the transcript: every sheet opened on a real pane over a scripted far side
// and read back from what was built. `golden/sheets.json` holds the words of each, so a
// change in how sheets are opened or framed shows as a change in what one says.
// (UPDATE_GOLDEN=1 writes that file anew: look at its diff before keeping it.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { LOST, REFUSED, farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { click, ids, texts, theme } from './stubs/tree.mjs';

// Times in the drawings ("3h ago", "resets in 2h") are told from one fixed moment.
const NOW = Date.parse('2026-11-18T12:00:00Z');
Date.now = () => NOW;

const { sheetKey, sheetView } = await import('../mod/sheets.js');

// The sheet that covers the transcript, by name; its list's pick.
const shown = v =>
  (v.sheet === 'info'
    ? v.info?.what
    : v.sheet === 'screen'
      ? v.screen?.what
      : v.sheet) ?? null;
const pickOf = v => v.sheetPick;

const said = v => texts(sheetView(v, theme));
const key = (v, cx, name) => sheetKey(v, { key: name }, cx);
const OLD = Date.parse('2020-03-04T05:06:07Z');

// What Claude Code answers, by request.
const ANSWERS = {
  get_status: {
    sections: [
      {
        rows: [
          { label: 'Login', value: 'someone' },
          { label: 'Model', value: 'x' },
        ],
      },
    ],
  },
  get_usage: JSON.parse(
    fs.readFileSync(
      new URL('../fixtures/usage-limits.json', import.meta.url),
      'utf8'
    )
  ),
  get_context_usage: {
    maxTokens: 200000,
    totalTokens: 50000,
    model: 'claude-test',
    isAutoCompactEnabled: true,
    autoCompactThreshold: 180000,
    categories: [
      { name: 'Messages', tokens: 30000, kind: 'used' },
      { name: 'System prompt', tokens: 4000, kind: 'used' },
      { name: 'MCP tools', tokens: 5000, kind: 'deferred' },
    ],
    memoryFiles: [{ path: '/w/CLAUDE.md', type: 'project', tokens: 900 }],
  },
  mcp_status: {
    mcpServers: [
      { name: 'alpha', status: 'connected', tools: [{}, {}], scope: 'user' },
      { name: 'beta', status: 'failed', error: 'it fell over' },
      { name: 'gamma', status: 'disabled' },
    ],
  },
  list_permission_rules: {
    state: {
      rules: [
        { behavior: 'allow', source: 'userSettings', rule: 'Bash(ls)' },
        { behavior: 'deny', source: 'projectSettings', rule: 'Read(.env)' },
      ],
      workspaceDirectories: ['/elsewhere'],
    },
  },
  get_hooks_listing: {
    hooks: [
      {
        event: 'Stop',
        matcher: '*',
        sourceLabel: 'user',
        timeout: 5,
        displayText: 'echo done',
      },
    ],
    events: [{ name: 'Stop', summary: 'when a turn ends' }],
  },
  get_memory_dialog: {
    files: [
      { path: '/w/CLAUDE.md', label: 'Project memory', exists: true },
      {
        path: '/home/x/.claude/CLAUDE.md',
        label: 'User memory',
        exists: false,
      },
    ],
    auto_memory: { enabled: true },
    folders: [{ path: '/home/x/.claude/memory' }],
  },
  get_workspace_diff: {
    diff: {
      perFileStats: [
        { path: 'a.js', status: 'modified', added: 1, removed: 1 },
      ],
      hunks: [
        {
          path: 'a.js',
          hunks: [
            {
              oldStart: 1,
              oldLines: 2,
              newStart: 1,
              newLines: 2,
              lines: ['-old', '+new', ' same'],
            },
          ],
        },
      ],
      stats: { filesCount: 1, linesAdded: 1, linesRemoved: 1 },
      source: { kind: 'working-tree' },
    },
  },
  get_skills_dialog: {
    skills: [
      { name: 'tidy', source: 'user', tokens: 30, description: 'Tidies.' },
    ],
  },
  get_settings: {},
  get_sandbox_dialog: {},
  get_chrome_dialog: {},
  get_session_cost: { text: 'Total cost: $1.00' },
  side_question: { response: 'An answer on the side.' },
  get_task_output: { output: 'one\ntwo', total_bytes: 7, truncated: false },
  export_conversation: { text: 'the conversation', default_filename: 'c.txt' },
};
const BRIDGE = {
  sessions: {
    sessions: [
      {
        id: 'S1',
        title: 'First',
        first: 'hello there',
        branch: 'main',
        turns: 2,
        size: 2048,
        mtime: OLD,
      },
      { id: 'S2', first: 'another one', turns: 1, size: 100, mtime: OLD },
    ],
  },
  plugins: { installed: [], about: {}, markets: {}, elsewhere: 0 },
  todos: { tasks: [] },
  notes: {
    text: '# Changelog\n\n## 2.1.0\n\n- a thing changed\n',
    count: 1,
    at: OLD,
    where: 'cache',
  },
  stats: {
    stats: {
      totalSessions: 3,
      totalMessages: 40,
      lastComputedDate: '2026-11-01',
    },
  },
};
const OPS = {
  rewind: {
    ok: true,
    files: {
      canRewind: true,
      filesChanged: ['/tmp/mc-fx/a.js'],
      insertions: 2,
      deletions: 1,
    },
  },
  cd: {
    ok: true,
    result: { status: 'needs_trust', directory: '/x', trust_root: '/repo' },
  },
};

// Each sheet's command, as typed.
const COMMANDS = [
  'resume',
  'status',
  'tasks',
  'usage',
  'context',
  'rewind',
  'help',
  'mcp',
  'permissions',
  'hooks',
  'memory',
  'diff',
  'skills',
  'agents',
  'plugin',
  'todos',
  'config',
  'sandbox',
  'chrome',
  'release-notes',
  'stats',
  'color',
  'rename',
];

async function opened(name, { fixture, far = {}, args = '' } = {}) {
  const side = farSide({ control: ANSWERS, bridge: BRIDGE, ops: OPS, ...far });
  const { v, cx } = await realPane({ fixture });
  await v.runLocal(name, args, cx);
  await cx.settle();
  return { v, cx, far: side };
}

// Sheets that are opened by something else than their command.
const OTHERS = {
  async file() {
    const pane = await opened('help');
    await pane.v.openFile(pane.cx, 'src/a.js', 3);
    return pane;
  },
  async 'file missing'() {
    const pane = await opened('help');
    globalThis.__readTextFile = async () => null;
    try {
      await pane.v.openFile(pane.cx, '/nowhere/a.js', null);
    } finally {
      globalThis.__readTextFile = undefined;
    }
    return pane;
  },
  async btw() {
    return opened('btw', { args: 'what is this?' });
  },
  async trust() {
    const pane = await opened('help');
    await pane.v.changeFolder('/x', pane.cx);
    return pane;
  },
  async 'output style'() {
    return opened('output-style', { fixture: 'background.jsonl' });
  },
  async 'rewind to a message'() {
    const pane = await opened('rewind', { fixture: 'background.jsonl' });
    key(pane.v, pane.cx, 'down');
    key(pane.v, pane.cx, 'enter');
    await pane.cx.settle();
    return pane;
  },
  async 'a task open'() {
    const pane = await opened('tasks', { fixture: 'background.jsonl' });
    pane.v.openTasks(pane.cx, 'bouz7t4p0');
    await pane.cx.settle();
    return pane;
  },
  async 'recorded usage'() {
    const pane = await opened('help');
    const path = new URL('../fixtures/usage-limits.json', import.meta.url).pathname;
    globalThis.__readTextFile = async () => fs.readFileSync(path, 'utf8');
    try {
      await pane.v.command(`usage:${path}`, pane.cx);
    } finally {
      globalThis.__readTextFile = undefined;
    }
    return pane;
  },
};

async function drawings() {
  const out = {};
  for (const name of COMMANDS) {
    out[`${name}, nothing said yet`] = said((await opened(name)).v);
    out[`${name}, a conversation`] = said(
      (await opened(name, { fixture: 'background.jsonl' })).v
    );
    out[`${name}, Claude Code refuses`] = said(
      (
        await opened(name, {
          far: {
            control: new Proxy({}, { get: () => REFUSED('not now') }),
            bridge: new Proxy(
              {},
              {
                get: (_t, k) =>
                  k === 'status' ? undefined : new Error('it broke'),
              }
            ),
          },
        })
      ).v
    );
  }
  for (const [name, open] of Object.entries(OTHERS))
    out[name] = said((await open()).v);
  return out;
}

const GOLDEN = new URL('./golden/sheets.json', import.meta.url);

test('every sheet says what it said', async () => {
  const now = await drawings();
  if (process.env.UPDATE_GOLDEN) {
    fs.mkdirSync(new URL('./golden/', import.meta.url), { recursive: true });
    fs.writeFileSync(GOLDEN, `${JSON.stringify(now, null, 1)}\n`);
  }
  const before = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  for (const name of Object.keys(before))
    assert.deepEqual(now[name], before[name], name);
  assert.deepEqual(Object.keys(now), Object.keys(before));
});

test('a sheet that waits for its answer says so', async () => {
  const lost = new Proxy(
    {},
    { get: (_t, k) => (k === 'status' ? undefined : LOST) }
  );
  for (const [name, words] of [
    ['usage', 'Reading usage…'],
    ['context', 'Measuring the context…'],
    ['mcp', 'Asking Claude Code…'],
    ['diff', 'Asking Claude Code…'],
    ['config', 'Asking Claude Code…'],
    ['resume', 'Reading sessions…'],
    ['release-notes', "Reading on Claude's machine…"],
  ]) {
    farSide({ control: lost, bridge: lost });
    const { v, cx } = await realPane();
    void v.runLocal(name, '', cx);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(said(v).includes(words), `${name}: ${said(v).join(' | ')}`);
  }
});

test('Esc closes any sheet and gives the keyboard back to the box', async () => {
  for (const name of COMMANDS) {
    const { v, cx } = await opened(name);
    assert.ok(shown(v), name);
    v.composer.input.focused = false;
    key(v, cx, 'escape');
    assert.equal(shown(v), null, name);
    assert.equal(v.composer.input.focused, true, name);
  }
});

test('Esc closes a sheet also after a click inside it took the keyboard to the pane', async () => {
  const { v, cx } = await opened('usage');
  v.rootKey({ key: 'escape' }, cx);
  assert.equal(shown(v), null);
  assert.equal(v.composer.input.focused, true);
  // Any other key that reaches the pane while a sheet is open is not typed into the box.
  const again = await opened('usage');
  again.v.rootKey({ key: 'a', key_char: 'a' }, again.cx);
  assert.equal(shown(again.v), 'usage');
  assert.equal(again.v.composer.text(), '');
});

test('the close button and a click beside the sheet close it', async () => {
  const { v, cx } = await opened('help');
  click(sheetView(v, theme), 'mc-t-sheet-x', cx);
  assert.equal(shown(v), null);
});

test('earlier conversations: arrows walk the list, Enter resumes the pick', async () => {
  const { v, cx, far } = await opened('resume');
  assert.equal(pickOf(v), 0);
  key(v, cx, 'down');
  assert.equal(pickOf(v), 1);
  key(v, cx, 'down');
  assert.equal(pickOf(v), 0);
  key(v, cx, 'up');
  assert.equal(pickOf(v), 1);
  key(v, cx, 'enter');
  await cx.settle();
  assert.deepEqual(far.sent(), ['restart {"resume":"S2","reason":"resume"}']);
  assert.equal(shown(v), null);
});

test('earlier conversations: a click resumes that one', async () => {
  const { v, cx, far } = await opened('resume');
  click(sheetView(v, theme), 'mc-t-session-0', cx);
  await cx.settle();
  assert.deepEqual(far.sent(), ['restart {"resume":"S1","reason":"resume"}']);
});

test('rewind: pick a message, see what would change, choose by number', async () => {
  const { v, cx, far } = await opened('rewind', {
    fixture: 'background.jsonl',
  });
  key(v, cx, 'down');
  assert.equal(pickOf(v), 1);
  key(v, cx, 'enter');
  await cx.settle();
  const dry = far.asked.filter(a => a.op === 'rewind');
  assert.equal(dry.length, 1);
  assert.equal(dry[0].dry, true);
  assert.ok(
    said(v).some(line => /1 file changed since: a\.js/.test(line)),
    said(v).join(' | ')
  );
  // Backspace goes back to the list.
  key(v, cx, 'backspace');
  assert.ok(said(v).includes('Go back to before which message?'));
  key(v, cx, 'enter');
  await cx.settle();
  key(v, cx, '2'); // the conversation only
  await cx.settle();
  const done = far.asked.filter(a => a.op === 'rewind').pop();
  assert.deepEqual(
    {
      code: done.code,
      conversation: done.conversation,
      fork: done.fork,
      dry: done.dry,
    },
    { code: false, conversation: true, fork: false, dry: undefined }
  );
  assert.equal(shown(v), null);
});

test('one of a few: a number or Enter picks, and the sheet closes', async () => {
  const { v, cx, far } = await opened('output-style', {
    fixture: 'background.jsonl',
  });
  assert.equal(shown(v), 'choice');
  key(v, cx, '4');
  await cx.settle();
  assert.deepEqual(far.sent(), ['user /output-style Explanatory']);
  assert.equal(shown(v), null);
  // Arrows start from the style in use.
  const again = await opened('output-style', { fixture: 'background.jsonl' });
  const styles = again.v.session.state.outputStyles;
  const current = Math.max(0, styles.indexOf(again.v.session.state.session.outputStyle ?? 'default'));
  assert.equal(pickOf(again.v), current);
  key(again.v, again.cx, 'down');
  key(again.v, again.cx, 'enter');
  await again.cx.settle();
  assert.deepEqual(again.far.sent(), [`user /output-style ${styles[(current + 1) % styles.length]}`]);
});

test('trust: Enter says yes, and the move is asked for again with the answer', async () => {
  const { v, cx, far } = await OTHERS.trust();
  assert.equal(shown(v), 'trust');
  key(v, cx, 'enter');
  await cx.settle();
  const moves = far.asked.filter(a => a.op === 'cd');
  assert.deepEqual(
    moves.map(m => m.trusted),
    [null, '/x']
  );
});

test('a folder nobody trusted yet is asked about when the daemon says so', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.session.state.run.untrusted = '/w';
  v.changed(cx);
  assert.equal(shown(v), 'trust');
  assert.ok(said(v).includes('Trust and start  ⏎'));
});

test('a side question keeps the keyboard in the box, and a second one follows up', async () => {
  const { v, cx, far } = await OTHERS.btw();
  assert.equal(shown(v), 'btw');
  assert.equal(v.sheetFocus.focused, false);
  await v.runLocal('btw', 'and then?', cx);
  await cx.settle();
  const asked = far.asked.filter(a => a.request?.subtype === 'side_question');
  assert.deepEqual(asked[1].request.history, [
    { question: 'what is this?', response: 'An answer on the side.' },
  ]);
  assert.ok(said(v).includes('and then?'));
});

test('the session sheet and the help sheet close when asked for again', async () => {
  for (const name of ['status', 'help']) {
    const { v, cx } = await opened(name);
    await v.runLocal(name, '', cx);
    assert.equal(shown(v), null, name);
  }
});

test('MCP: a button asks, then the sheet is read again', async () => {
  const { v, cx, far } = await opened('mcp');
  click(sheetView(v, theme), 'mc-t-mcp-re-1', cx);
  await cx.settle();
  assert.deepEqual(far.sent(), [
    'control mcp_status wait=30',
    'control mcp_reconnect wait=30',
    'control mcp_status wait=30',
  ]);
});

test('background work: a task opened shows its output, read from Claude Code', async () => {
  const { v, far } = await OTHERS['a task open']();
  assert.deepEqual(far.sent(), ['control get_task_output wait=10']);
  assert.ok(said(v).includes('one\ntwo'), said(v).join(' | '));
});

test('a wide sheet: a file and the diff', async () => {
  const wide = v =>
    v.sheet === 'file' || (v.sheet === 'info' && v.info?.what === 'diff');
  assert.equal(wide((await OTHERS.file()).v), true);
  assert.equal(wide((await opened('diff')).v), true);
  assert.equal(wide((await opened('mcp')).v), false);
});

test('no two elements of a sheet share an id', async () => {
  for (const name of COMMANDS) {
    const { v } = await opened(name, { fixture: 'background.jsonl' });
    const all = ids(sheetView(v, theme));
    assert.equal(
      new Set(all).size,
      all.length,
      `${name}: ${all.filter((id, i) => all.indexOf(id) !== i)}`
    );
  }
});
