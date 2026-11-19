// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// What the sheets for Claude Code's terminal screens say (mod/screens-text.js), and the
// session's colour in the store.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  COLORS,
  chromeFacts,
  colorTone,
  compareVersions,
  configGroups,
  configKeys,
  notesStanding,
  parseNotes,
  pluginRows,
  sandboxFacts,
  settingValue,
  statsSummary,
  todoRows,
} from '../mod/screens-text.js';
import { apply, createState } from '../mod/store.js';

test('settings: a value as one short line; secrets stay hidden', () => {
  assert.equal(settingValue(true), 'yes');
  assert.equal(settingValue(false), 'no');
  assert.equal(settingValue(''), '(empty)');
  assert.equal(settingValue(600000), '600000');
  assert.equal(settingValue(['a', 'b']), 'a, b');
  assert.equal(settingValue([]), '(none)');
  assert.equal(
    settingValue(Array.from({ length: 40 }, (_, i) => `Bash(tool-${i}:*)`)),
    '40 entries'
  );
  assert.equal(settingValue({ effortLevel: 'high' }), 'effortLevel: high');
  assert.equal(settingValue({ a: { b: 1 } }), '1 entry');
  assert.equal(settingValue('x'.repeat(300)).length, 140);
  // By the name it is under.
  assert.match(settingValue('sk-ant-123', 'ANTHROPIC_API_KEY'), /hidden/);
  assert.match(settingValue('Bearer abc', 'ANTHROPIC_AUTH_TOKEN'), /hidden/);
  assert.match(settingValue('x-a: b', 'ANTHROPIC_CUSTOM_HEADERS'), /hidden/);
  assert.equal(
    settingValue('128000', 'CLAUDE_CODE_MAX_OUTPUT_TOKENS'),
    '128000'
  );
  assert.equal(
    settingValue({ apiKey: 'abc', theme: 'dark' }),
    'apiKey: •••••• (hidden), theme: dark'
  );
  // By what it holds, whatever it is called: an address with a password in it, a link
  // with a key in it.
  assert.match(settingValue('http://dor:hunter2@proxy.test:8080', 'HTTPS_PROXY'), /hidden/);
  assert.match(settingValue('https://x.test/hook?page=2&token=abcdef', 'url'), /hidden/);
  assert.equal(
    settingValue({ proxy: 'http://dor:hunter2@proxy.test', theme: 'dark' }),
    'proxy: •••••• (hidden), theme: dark'
  );
  // An address without one is shown.
  assert.equal(
    settingValue('http://proxy.test:8080/a?page=2', 'HTTPS_PROXY'),
    'http://proxy.test:8080/a?page=2'
  );
});

test('settings: everything under a secret name is hidden, at any depth, in objects and lists', () => {
  const groups = configGroups({
    effective: {
      // A parent whose name says it, with children whose names do not.
      credentials: { github: 'ghp_SECRET1', gitlab: { token: 'glpat-SECRET2' } },
      customHeaders: { 'X-Team': 'SECRET3' },
      auth: [{ value: 'SECRET4' }, 'SECRET5'],
      // A list is looked through item by item.
      registries: ['https://dor:SECRET6@npm.test/', 'https://plain.test/'],
      proxy: { fallbacks: ['http://u:SECRET7@p.test'], port: 8080 },
      // Names that were not on the list.
      passphrase: 'SECRET8',
      signing: { passphrase: 'SECRET9', DB_PWD: 'SECRET10', bearer: 'SECRET11', algorithm: 'ed25519' },
      env: {
        DB_PWD: 'SECRET12',
        GIT_BEARER: 'SECRET13',
        SSH_PASSPHRASE: 'SECRET14',
        PWD: '/home/dor/proj',
        OLDPWD: '/tmp',
      },
      // A token inside a command line.
      statusLine: { type: 'command', command: 'curl -H "Authorization: Bearer SECRET15abcdef" x.test' },
      permissions: { additionalDirectories: ['/a', 'https://u:SECRET16@h.test/x'] },
    },
    sources: [],
    applied: {},
  });
  const all = JSON.stringify(groups);
  for (let n = 1; n <= 16; n += 1) assert.equal(all.includes(`SECRET${n}`), false, `SECRET${n} shows`);
  const rows = Object.fromEntries(groups.flatMap(g => g.rows.map(r => [r.key, r.value])));
  // One row for the whole of a secret thing, not a row a child.
  assert.match(rows.credentials, /hidden/);
  assert.match(rows.customHeaders, /hidden/);
  assert.match(rows.auth, /hidden/);
  assert.equal('credentials.github' in rows, false);
  // What is not a secret beside it still shows.
  assert.equal(rows.registries, '•••••• (hidden), https://plain.test/');
  assert.equal(rows['proxy.port'], '8080');
  assert.equal(rows['proxy.fallbacks'], '•••••• (hidden)');
  assert.equal(rows['signing.algorithm'], 'ed25519');
  assert.equal(rows.PWD, '/home/dor/proj');
  assert.equal(rows.OLDPWD, '/tmp');
  assert.equal(rows['permissions.additionalDirectories'], '/a, •••••• (hidden)');
  // A switch under such a name is no secret.
  assert.equal(settingValue(true, 'skipAuth'), 'yes');
  assert.match(settingValue({ a: 'x' }, 'credentials'), /hidden/);
  assert.match(settingValue(['x'], 'apiKeys_private'), /hidden/);
});

const SETTINGS = {
  effective: {
    model: 'opus',
    effortLevel: 'high',
    permissions: {
      allow: ['Read', 'Bash(ls:*)'],
      deny: ['Bash(sudo:*)'],
      defaultMode: 'acceptEdits',
    },
    hooks: {
      PreToolUse: [
        { matcher: '*', hooks: [{ type: 'command' }, { type: 'command' }] },
      ],
      Stop: [{ hooks: [{ type: 'command' }] }],
    },
    enabledPlugins: { 'a@m': true, 'b@m': false },
    spinnerVerbs: { mode: 'replace', verbs: ['Yalla-ing', 'Walla-ing'] },
    statusLine: { type: 'command', command: '~/.claude/statusline.sh' },
    pluginConfigs: { 'a@m': { options: { one: 1, two: 2 } } },
    somethingNew: { nested: { deep: true } },
    env: { DISABLE_TELEMETRY: '1', ANTHROPIC_AUTH_TOKEN: 'secret-value' },
  },
  sources: [
    {
      source: 'userSettings',
      settings: {
        model: 'sonnet',
        effortLevel: 'high',
        env: { DISABLE_TELEMETRY: '1' },
      },
    },
    {
      source: 'localSettings',
      settings: {
        model: 'opus',
        env: { ANTHROPIC_AUTH_TOKEN: 'secret-value' },
      },
    },
  ],
  applied: {
    model: 'claude-opus-5-5',
    effort: null,
    ultracode: false,
    launchEnvLeftOwnFilesInPlace: true,
  },
};

test('settings: grouped rows, said where they come from', () => {
  const groups = configGroups(SETTINGS);
  const titles = groups.map(g => g.title);
  assert.deepEqual(titles, [
    'In this conversation',
    'Model',
    'Permissions',
    'Interface',
    'Plugins, hooks, servers',
    'Other',
    'Environment',
    'Where from',
  ]);
  const row = (title, key) =>
    groups.find(g => g.title === title).rows.find(r => r.key === key);
  // Only what is worth a row of what applies now.
  assert.deepEqual(
    groups[0].rows.map(r => [r.key, r.value]),
    [['model', 'claude-opus-5-5']]
  );
  // The last source that has a key is where its value comes from.
  assert.deepEqual(row('Model', 'model'), {
    key: 'model',
    value: 'opus',
    from: 'local',
  });
  assert.equal(row('Model', 'effortLevel').from, 'user');
  assert.equal(row('Permissions', 'permissions.allow').value, '2 rules');
  assert.equal(row('Permissions', 'permissions.deny').value, '1 rule');
  assert.equal(
    row('Permissions', 'permissions.defaultMode').value,
    'acceptEdits'
  );
  assert.equal(
    row('Plugins, hooks, servers', 'hooks').value,
    'PreToolUse 2 · Stop 1'
  );
  assert.equal(row('Plugins, hooks, servers', 'enabledPlugins').value, 'a@m');
  assert.equal(
    row('Plugins, hooks, servers', 'enabledPlugins, off').value,
    'b@m'
  );
  assert.equal(
    row('Plugins, hooks, servers', 'pluginConfigs').value,
    'a@m: 2 options'
  );
  assert.equal(row('Interface', 'spinnerVerbs').value, 'replace, 2 verbs');
  assert.equal(row('Interface', 'statusLine').value, '~/.claude/statusline.sh');
  // A setting the pane has not heard of is still shown.
  assert.equal(row('Other', 'somethingNew.nested').value, 'deep: yes');
  const env = groups.find(g => g.title === 'Environment').rows;
  assert.deepEqual(
    env.map(r => r.key),
    ['ANTHROPIC_AUTH_TOKEN', 'DISABLE_TELEMETRY']
  );
  assert.match(env[0].value, /hidden/);
  assert.equal(env[0].from, 'local');
  assert.deepEqual(env[1], {
    key: 'DISABLE_TELEMETRY',
    value: '1',
    from: 'user',
  });
  assert.ok(!JSON.stringify(groups).includes('secret-value'));
  const where = groups.find(g => g.title === 'Where from').rows;
  assert.deepEqual(where[0], {
    key: 'User settings',
    value: '~/.claude/settings.json · 3 settings',
    from: '',
  });
  assert.deepEqual(configGroups(null), []);
  assert.deepEqual(
    configGroups({ effective: {}, sources: [], applied: {} }),
    []
  );
});

test('settings: the keys /config takes, from its usage in the conversation', () => {
  const usage =
    'Usage: /config key=value [key=value ...]\n  autoCompact=true|false\n  language=<value>\n  editor=normal|vim';
  const items = [
    { kind: 'text', text: 'Usage: /config key=value\n  old=true|false' },
    { kind: 'user', text: '/config' },
    { kind: 'text', text: usage, synthetic: true },
    { kind: 'text', text: 'something later' },
  ];
  assert.deepEqual(configKeys(items), [
    { key: 'autoCompact', values: 'true | false' },
    { key: 'language', values: '<value>' },
    { key: 'editor', values: 'normal | vim' },
  ]);
  assert.deepEqual(configKeys([{ kind: 'text', text: 'hello' }]), []);
  assert.deepEqual(configKeys(null), []);
});

test('sandbox: what the dialog says, in words', () => {
  const off = sandboxFacts({
    supported: true,
    enabled: false,
    enabled_in_settings: false,
    mode: 'disabled',
    unsandboxed_fallback: true,
    no_sandbox_allowed: true,
    dependencies: { errors: [], warnings: [] },
    excluded_commands: [],
    restrictions: { fs_allow_write: [], network_allowed_domains: [] },
  });
  assert.deepEqual(off.facts, [['Sandbox', "off (Claude's machine can run one)"]]);
  assert.deepEqual(off.lists, []);
  assert.deepEqual(off.problems, []);
  const on = sandboxFacts({
    supported: true,
    enabled: true,
    enabled_in_settings: true,
    mode: 'auto-allow',
    locked: true,
    policy_origins: ['managed settings file'],
    unsandboxed_fallback: false,
    no_sandbox_allowed: false,
    dependencies: { errors: ['bubblewrap'], warnings: ['socat'] },
    excluded_commands: ['docker *'],
    restrictions: {
      fs_allow_write: ['/tmp'],
      fs_deny_read: ['~/.ssh'],
      network_allowed_domains: ['github.com'],
      network_managed: true,
      unix_sockets: ['/x.sock'],
      allow_all_unix_sockets: true,
    },
  });
  assert.deepEqual(on.facts, [
    ['Sandbox', 'on: sandboxed commands run without asking'],
    ['Policy', 'locked by managed settings file'],
    ['Outside the sandbox', 'never: a command that fails inside stays failed'],
    ['No sandbox', 'not offered: sandboxing is forced on'],
  ]);
  assert.deepEqual(on.lists, [
    ['Not sandboxed (excluded commands)', ['docker *']],
    ['May write', ['/tmp']],
    ['May not read', ['~/.ssh']],
    ['Network: allowed (managed by policy)', ['github.com']],
    ['Unix sockets', ['all']],
  ]);
  assert.deepEqual(on.problems, [
    { level: 'error', text: 'bubblewrap' },
    { level: 'warning', text: 'socat' },
  ]);
  assert.equal(
    sandboxFacts({ supported: false }).facts[0][1],
    "not supported on Claude's machine"
  );
  assert.match(
    sandboxFacts({
      supported: true,
      enabled_in_settings: true,
      unavailable_reason: 'no bwrap',
    }).facts[0][1],
    /not running: no bwrap/
  );
});

test('chrome: why it works or does not, and the pages worth opening', () => {
  const urls = {
    install: 'https://claude.ai/chrome',
    reconnect: 'https://clau.de/chrome/reconnect',
    permissions: 'https://clau.de/chrome/permissions',
  };
  const none = chromeFacts({
    allowed: true,
    subscriber: false,
    installed: false,
    connected: false,
    urls,
  });
  assert.match(none.facts[0][1], /needs a claude.ai subscription/);
  assert.equal(none.facts[1][1], "not found on Claude's machine");
  assert.deepEqual(none.links, [['Install the extension', urls.install]]);
  const live = chromeFacts({
    allowed: true,
    subscriber: true,
    installed: true,
    connected: true,
    paired_browser: 'Chrome on Mac',
    enabled_by_default: true,
    urls,
  });
  assert.equal(live.facts[0][1], 'connected to Chrome on Mac');
  assert.equal(live.facts[2][1], 'yes');
  assert.deepEqual(
    live.links.map(l => l[0]),
    ['Extension page', 'Reconnect', 'Site permissions']
  );
  assert.match(chromeFacts({ allowed: false }).facts[0][1], /not allowed/);
  // A page that is not https is not offered.
  assert.deepEqual(
    chromeFacts({ allowed: true, urls: { install: 'file:///etc/passwd' } })
      .links,
    []
  );
});

test('todos: the live checklist, filled in from the task files', () => {
  // A checklist written whole has no ids: it is the list, whatever the files say.
  const written = todoRows(
    [
      { content: 'One', status: 'completed' },
      { content: 'Two', status: 'in_progress', activeForm: 'Doing two' },
    ],
    [{ id: '9', subject: 'Stale', status: 'pending' }]
  );
  assert.deepEqual(
    written.rows.map(r => [r.content, r.status]),
    [
      ['One', 'completed'],
      ['Two', 'in_progress'],
    ]
  );
  assert.deepEqual([written.done, written.active, written.total], [1, 1, 2]);
  const merged = todoRows(
    [
      { id: '2', content: 'Second', status: 'in_progress' },
      { id: '1', content: 'First', status: 'completed' },
    ],
    [
      {
        id: '1',
        subject: 'First',
        description: 'Read it.',
        status: 'pending',
        blockedBy: [],
      },
      {
        id: '2',
        subject: 'Second',
        description: 'Write it.',
        status: 'pending',
        blockedBy: ['1'],
      },
      {
        id: '3',
        subject: 'Third',
        description: 'Ship it.',
        status: 'pending',
        blockedBy: ['2', '1'],
      },
      { id: '4', subject: 'Gone', status: 'deleted' },
    ]
  );
  assert.deepEqual(
    merged.rows.map(r => r.id),
    ['1', '2', '3']
  );
  // The calls are newer than the files; the files know the rest.
  assert.equal(merged.rows[0].status, 'completed');
  assert.equal(merged.rows[1].status, 'in_progress');
  assert.equal(merged.rows[1].description, 'Write it.');
  // What is done blocks nothing any more.
  assert.deepEqual(merged.rows[1].blockedBy, []);
  assert.deepEqual(merged.rows[2].blockedBy, ['2']);
  assert.deepEqual([merged.done, merged.active, merged.total], [1, 1, 3]);
  assert.deepEqual(todoRows(null, null), {
    rows: [],
    done: 0,
    active: 0,
    total: 0,
  });
  assert.equal(
    todoRows(null, [{ id: 1, subject: 'Only on disk', status: 'pending' }])
      .rows[0].content,
    'Only on disk'
  );
});

test("plugins: the session's list and the installed ones as one", () => {
  const about = {
    '/p/skills': {
      description: 'Team skills',
      skills: 41,
      commands: 0,
      agents: 1,
      hooks: [],
      mcp: [],
      modules: 0,
    },
    '/p/mod': {
      description: 'A mod',
      skills: 0,
      commands: 0,
      agents: 0,
      hooks: [],
      mcp: [],
      modules: 1,
    },
    '/p/off': {
      description: 'Unused',
      skills: 2,
      commands: 1,
      agents: 0,
      hooks: ['PreToolUse'],
      mcp: ['srv'],
      modules: 0,
    },
  };
  const markets = {
    team: { kind: 'directory', where: '/src/team' },
    hub: { kind: 'github', where: 'owner/repo' },
  };
  const installed = [
    {
      id: 'skills@team',
      version: '1.0.11',
      scope: 'user',
      enabled: true,
      installPath: '/cache/skills',
      readFromFolder: '/p/skills',
    },
    {
      id: 'skills@team',
      version: '1.0.11',
      scope: 'project',
      enabled: true,
      installPath: '/cache/skills',
      readFromFolder: '/p/skills',
    },
    {
      id: 'off@hub',
      version: '2.0',
      scope: 'user',
      enabled: false,
      installPath: '/p/off',
    },
    {
      id: 'new@hub',
      version: '0.1',
      scope: 'user',
      enabled: true,
      installPath: '/p/new',
    },
  ];
  const loaded = [
    { name: 'mod', path: '/p/mod', source: 'mod@inline', version: '0.1.0' },
    {
      name: 'skills',
      path: '/p/skills',
      source: 'skills@team',
      version: '1.0.11',
    },
    {
      name: 'cc-plugin-privacy',
      path: 'builtin',
      source: 'cc-plugin-privacy@builtin',
    },
  ];
  const rows = pluginRows({
    loaded,
    installed,
    about,
    markets,
    commands: [
      { name: 'skills:a' },
      { name: 'quote', plugin: 'mod' },
      { name: 'clear' },
    ],
    agents: [{ name: 'skills:fixer' }, { name: 'Explore' }],
    servers: [{ name: 'plugin:skills:jira' }, { name: 'currents' }],
  });
  assert.deepEqual(
    rows.map(r => [r.name, r.state]),
    [
      ['mod', 'loaded'],
      ['skills', 'loaded'],
      ['new', 'waiting'],
      ['off', 'off'],
      ['cc-plugin-privacy', 'builtin'],
    ]
  );
  const by = name => rows.find(r => r.name === name);
  // The narrower scope of two installs of one plugin is the one that counts here.
  assert.equal(by('skills').scope, 'project');
  assert.equal(by('skills').brings, '41 skills · 1 agent · MCP: jira');
  assert.equal(by('skills').from, 'from team (a folder)');
  assert.equal(by('skills').description, 'Team skills');
  assert.equal(by('mod').brings, '1 command · changes the terminal interface');
  assert.equal(by('mod').from, 'from a folder given at start');
  assert.equal(
    by('off').brings,
    '2 skills · 1 command · MCP: srv · hooks: PreToolUse'
  );
  assert.equal(by('off').from, 'from hub (github.com/owner/repo)');
  assert.equal(by('new').brings, '');
  assert.equal(by('cc-plugin-privacy').from, 'part of Claude Code');
  // Before the session has said what it loaded, what is turned on is all there is to say.
  const early = pluginRows({ loaded: null, installed, about, markets });
  assert.deepEqual(
    early.map(r => [r.name, r.state]),
    [
      ['new', 'enabled'],
      ['skills', 'enabled'],
      ['off', 'off'],
    ]
  );
  // Without the folders' facts, what the session got from each.
  const bare = pluginRows({
    loaded,
    installed: null,
    commands: [{ name: 'skills:a' }, { name: 'skills:b' }],
    agents: ['skills:fixer'],
  });
  assert.equal(
    bare.find(r => r.name === 'skills').brings,
    '2 commands · 1 agent'
  );
  assert.deepEqual(pluginRows({}), []);
});

test('release notes: versions newest first, and how they stand to the one that runs', () => {
  const text =
    '# Changelog\n\n## 2.1.9\n\n- nine\n\n## 2.1.10\n\n- ten\n- more\n\n## [2.0.0] - 2026-01-01\n- two\n';
  const notes = parseNotes(text);
  assert.deepEqual(
    notes.map(n => n.version),
    ['2.1.10', '2.1.9', '2.0.0']
  );
  assert.equal(notes[0].body, '- ten\n- more');
  assert.equal(notes[2].body, '- two');
  assert.deepEqual(parseNotes(''), []);
  assert.ok(compareVersions('2.1.9', '2.1.10') < 0);
  assert.ok(compareVersions('2.2', '2.1.300') > 0);
  assert.equal(compareVersions('2.1', '2.1.0'), 0);
  assert.match(notesStanding('2.1.292', '2.1.326'), /end at 2\.1\.292/);
  assert.match(
    notesStanding('2.1.327', '2.1.326'),
    /2\.1\.327 is the newest release/
  );
  assert.match(
    notesStanding('2.1.326', '2.1.326'),
    /the newest release in these notes/
  );
  assert.equal(notesStanding('2.1.326', null), 'Notes up to 2.1.326.');
  assert.match(notesStanding(null, '2.1.326'), /No release notes/);
});

test("activity: Claude Code's own counts, said plainly", () => {
  const sum = statsSummary({
    lastComputedDate: '2026-10-25',
    totalSessions: 130,
    totalMessages: 35200,
    firstSessionDate: '2026-10-07T08:11:40.371Z',
    longestSession: { duration: 608284511, messageCount: 2229 },
    hourCounts: { 7: 20, 10: 26, 23: 3 },
    dailyActivity: [
      {
        date: '2026-10-07',
        messageCount: 1432,
        sessionCount: 12,
        toolCallCount: 230,
      },
      {
        date: '2026-10-08',
        messageCount: 3900,
        sessionCount: 5,
        toolCallCount: 190,
      },
    ],
    modelUsage: {
      small: {
        inputTokens: 64,
        outputTokens: 100,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 5,
      },
      large: {
        inputTokens: 1258,
        outputTokens: 495405,
        cacheReadInputTokens: 70703833,
        cacheCreationInputTokens: 7053977,
      },
    },
  });
  assert.equal(sum.through, '2026-10-25');
  assert.deepEqual(sum.facts, [
    ['Conversations', '130'],
    ['Messages', '35,200'],
    ['Days with work', '2'],
    ['Since', '2026-10-07'],
    ['Longest conversation', '7d, 2,229 messages'],
    ['Busiest day', '2026-10-08, 3,900 messages'],
    ['Busiest hour', '10:00 to 11:00'],
  ]);
  assert.deepEqual(sum.days[1], {
    date: '2026-10-08',
    messages: 3900,
    sessions: 5,
    tools: 190,
  });
  assert.deepEqual(
    sum.models.map(m => m.name),
    ['large', 'small']
  );
  assert.equal(sum.models[0].cacheRead, 70703833);
  assert.deepEqual(statsSummary(null), {
    through: null,
    facts: [],
    days: [],
    models: [],
  });
  assert.equal(
    statsSummary({ hourCounts: { 23: 4 } }).facts[0][1],
    '23:00 to 00:00'
  );
});

test('colour: names Claude Code takes, as colours of the theme', () => {
  const t = {
    bad: '#f00',
    ok: '#0f0',
    warn: '#ff0',
    info: '#00f',
    magenta: '#f0f',
    cyan: '#0ff',
  };
  assert.equal(colorTone('red', t), '#f00');
  assert.equal(colorTone('purple', t), '#f0f');
  for (const name of COLORS)
    assert.match(colorTone(name, t), /^#[0-9a-f]{3,6}$/);
  assert.equal(colorTone('default', t), null);
  assert.equal(colorTone(null, t), null);
  assert.equal(colorTone(undefined, {}), null);
});

test("store: the session's colour follows what /color answers, and the session's file", () => {
  const state = createState();
  let seq = 0;
  const said = text =>
    apply(state, {
      s: (seq += 1),
      t: 1000 + seq,
      k: 'c',
      d: {
        type: 'assistant',
        message: {
          id: `synthetic-${seq}`,
          model: '<synthetic>',
          role: 'assistant',
          content: [{ type: 'text', text }],
        },
      },
    });
  assert.equal(state.session.color ?? null, null);
  said('Session color set to: purple');
  assert.equal(state.session.color, 'purple');
  // An answer that changes nothing leaves it.
  said('"nope" isn\'t an available color. Options: red, blue');
  assert.equal(state.session.color, 'purple');
  said('Session color reset to default');
  assert.equal(state.session.color, null);
  // The model's own words never colour the session.
  apply(state, {
    s: (seq += 1),
    t: 2000,
    k: 'c',
    d: {
      type: 'assistant',
      message: {
        id: 'real-1',
        model: 'claude-haiku-4-5',
        role: 'assistant',
        content: [{ type: 'text', text: 'Session color set to: red' }],
      },
    },
  });
  assert.equal(state.session.color, null);
  // A conversation picked up again: its file named the colour last.
  apply(state, {
    s: (seq += 1),
    t: 3000,
    k: 'b',
    d: { type: 'history_end', session_id: 'x', color: 'cyan' },
  });
  assert.equal(state.session.color, 'cyan');
  apply(state, {
    s: (seq += 1),
    t: 3001,
    k: 'b',
    d: { type: 'history_end', session_id: 'x', color: 'default' },
  });
  assert.equal(state.session.color, null);
});
