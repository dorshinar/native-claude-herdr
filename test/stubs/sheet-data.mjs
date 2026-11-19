// What the far side answers in the sheets' tests, and a state of its own for every sheet
// of the registry: what one looks like with something to show.
import fs from 'node:fs';

export const OLD = Date.parse('2020-03-04T05:06:07Z');

// What Claude Code answers, by request.
export const ANSWERS = {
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
      new URL('../../fixtures/usage-limits.json', import.meta.url),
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
export const BRIDGE = {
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
export const OPS = {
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


// What a sheet is never opened without (its one opener gives it): drawn in the states
// every sheet has, it has that too.
export const OPENED = {
  trust: { path: '/x', directory: '/x' },
};

// For each sheet, states of its own with something in them (besides the empty one, and
// the ones every sheet has: reading, asleep, failed).
export const STATES = {
  resume: [{ sessions: BRIDGE.sessions.sessions }, { sessions: [] }],
  status: [{ kept: { info: ANSWERS.get_status } }],
  tasks: [{ kept: { open: 'bouz7t4p0', out: new Map([['bouz7t4p0', { text: 'one\ntwo', total: 7 }]]) } }],
  usage: [{ data: ANSWERS.get_usage }],
  context: [
    { data: ANSWERS.get_context_usage },
    // A window the person's settings name (autoCompactWindow), smaller than the model's.
    {
      data: {
        ...ANSWERS.get_context_usage,
        maxTokens: 600000,
        rawMaxTokens: 600000,
        autoCompactThreshold: 567000,
        autocompactSource: 'settings',
      },
    },
  ],
  rewind: [
    { uuid: 'u', text: 'hello', files: null },
    { uuid: 'u', text: 'hello', files: { canRewind: true, filesChanged: ['/w/a.js'], insertions: 1, deletions: 2 } },
    { uuid: 'u', text: '', files: { canRewind: false }, filesError: 'no checkpoint', busy: 'code' },
  ],
  file: [{ path: '/w/src/a.js', line: 3, state: {} }, { path: '/elsewhere/b.py', line: null, state: {} }],
  btw: [
    {
      items: [
        { question: 'one?', response: 'An answer.' },
        { question: 'two?', response: null },
        { question: 'three?', response: null, error: 'Not answered: Claude Code did not answer in time' },
      ],
    },
  ],
  trust: [
    { path: '/x', directory: '/x', root: '/repo', start: true },
    { path: '/x', directory: '/x', root: null },
  ],
  help: [{ commands: [{ name: 'usage', hint: '', description: 'Cost and tokens' }] }],
  choice: [
    {
      title: 'Pick one',
      rows: [
        { key: 'a', label: 'A', current: true, tone: '#ffffff', about: 'the first' },
        { key: 'b', label: 'B' },
      ],
      onPick() {},
    },
  ],
  mcp: [{ data: ANSWERS.mcp_status }, { data: { mcpServers: [] } }],
  permissions: [{ data: ANSWERS.list_permission_rules }],
  hooks: [{ data: ANSWERS.get_hooks_listing }],
  memory: [{ data: ANSWERS.get_memory_dialog }],
  diff: [{ data: ANSWERS.get_workspace_diff }, { data: { noDiffReason: 'no-repository' } }],
  skills: [{ data: ANSWERS.get_skills_dialog }],
  agents: [{}],
  plugin: [
    {
      loaded: [{ name: 'tidy', path: '/p/tidy', source: 'tidy@market' }],
      disk: { installed: [{ id: 'tidy@market', version: '1.0.0', scope: 'user' }], about: {}, markets: {}, elsewhere: 2 },
      details: new Map([['tidy@market', { text: 'Tidies things.' }]]),
      open: 'tidy@market',
      said: { held: true, text: 'Not reloaded: it would change the tools.' },
    },
    { reading: true },
    { diskError: 'it broke' },
  ],
  todos: [{ files: [{ id: '1', subject: 'Do it', status: 'in_progress', activeForm: 'Doing it' }] }],
  config: [
    { data: {}, groups: [{ title: 'User', note: 'settings.json', rows: [{ key: 'model', value: 'opus', from: 'user' }] }], asked: true },
  ],
  sandbox: [{ data: {} }],
  chrome: [{ data: {} }],
  'release-notes': [
    { data: { count: 5, at: OLD, where: 'fetched' }, notes: [{ version: '2.1.0', body: '- a thing' }], fetchError: 'offline', busy: 'more' },
    { data: { missing: true } },
  ],
  stats: [
    {
      data: {},
      summary: {
        through: '2026-11-01',
        facts: [['Conversations', '3']],
        days: [
          { date: '2026-10-31', messages: 4, sessions: 1 },
          { date: '2026-11-01', messages: 9, sessions: 2 },
        ],
        models: [{ name: 'm', input: 1, output: 2, cacheRead: 3, cacheWrite: 4e9 }],
      },
      cost: 'Total cost: $1.00',
    },
    { data: {}, summary: null },
  ],
  rename: [{ kept: { input: {} } }],
};
