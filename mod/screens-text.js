// What the pane says where Claude Code would draw a screen of its terminal UI: plugins,
// the task list, settings, the sandbox, Chrome, release notes, activity, the session's
// colour. Pure (no host calls), so it runs under node for the tests; screens.js draws it.

// The pane's own commands for those screens (composer.js lists them with the others).
export const SCREEN_COMMANDS = [
  {
    name: 'plugin',
    aliases: ['plugins'],
    description: 'The plugins of this session: what each brings, reload',
    hint: '',
    local: true,
  },
  {
    name: 'todos',
    description: "Claude's task list for this conversation",
    hint: '',
    local: true,
  },
  {
    name: 'config',
    aliases: ['settings'],
    description: 'The settings in force; key=value sets one',
    hint: '[key=value]',
    local: true,
  },
  {
    name: 'sandbox',
    description: 'How the commands Claude runs are sandboxed',
    hint: '',
    local: true,
  },
  {
    name: 'chrome',
    description: 'Claude in Chrome: installed, connected',
    hint: '',
    local: true,
  },
  {
    name: 'release-notes',
    description: "What changed in Claude Code's versions",
    hint: '',
    local: true,
  },
  {
    name: 'stats',
    description:
      'Your Claude Code activity: sessions, messages, tokens by model',
    hint: '',
    local: true,
  },
  {
    name: 'color',
    description: "This conversation's color (the mark in the header)",
    hint: '[color]',
    local: true,
  },
  {
    name: 'rename',
    aliases: ['name'],
    description: 'Name this conversation',
    hint: '[name]',
    local: true,
  },
];

const count = (n, word, many) =>
  `${n} ${n === 1 ? word : (many ?? `${word}s`)}`;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const cut = (text, max) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

// -- the session's colour ------------------------------------------------------------------------

// The names Claude Code's /color takes, besides "default".
export const COLORS = [
  'red',
  'blue',
  'green',
  'yellow',
  'purple',
  'orange',
  'pink',
  'cyan',
];

// A colour's name as one of the theme's colours (t: ui.js `colors`).
export function colorTone(name, t) {
  const tones = {
    red: t.bad,
    green: t.ok,
    yellow: t.warn,
    blue: t.info,
    purple: t.magenta,
    cyan: t.cyan,
    orange: '#e8853a',
    pink: '#e87fb0',
  };
  return tones[name] ?? null;
}

// -- settings ------------------------------------------------------------------------------------

// Names whose values are not for a screen someone may be looking over.
const SECRET =
  /TOKEN(?!S)|SECRET|PASS(WORD|WD)?\b|PASS_|_PASS|CREDENTIAL|KEY\b|_KEY|KEY_|API_?KEY|APIKEY|AUTH|HEADERS|COOKIE|PRIVATE|\bPAT\b|_PAT\b|DSN|WEBHOOK|HELPER/i;
// A value that carries its own secret whatever it is called: a URL with a user and password.
const SECRET_VALUE = /:\/\/[^/\s:@]+:[^/\s@]+@|[?&](api[_-]?key|key|token|secret|sig|signature|password)=[^&\s]{4,}/i;
const HIDDEN = '•••••• (hidden)';

const SOURCES = {
  userSettings: ['user', 'User settings', '~/.claude/settings.json'],
  projectSettings: ['project', 'Project settings', '.claude/settings.json'],
  localSettings: ['local', 'Local settings', '.claude/settings.local.json'],
  flagSettings: ['flags', 'Flags', 'given when Claude Code was started'],
  policySettings: ['managed', 'Managed settings', 'set by the organization'],
};

const GROUPS = [
  [
    'Model',
    [
      'model',
      'effortLevel',
      'modelSettings',
      'alwaysThinkingEnabled',
      'fastMode',
      'outputStyle',
      'language',
      'autoCompactWindow',
      'autoCompactEnabled',
      'availableModels',
      'advisorModel',
      'fallbackModel',
      'modelOverrides',
    ],
  ],
  [
    'Permissions',
    [
      'permissions',
      'autoMode',
      'sandbox',
      'skipDangerousModePermissionPrompt',
      'skipAutoPermissionPrompt',
      'useAutoModeDuringPlan',
      'disableAutoMode',
    ],
  ],
  [
    'Interface',
    [
      'theme',
      'statusLine',
      'spinnerVerbs',
      'spinnerTipsEnabled',
      'spinnerTipsOverride',
      'verbose',
      'attribution',
      'includeCoAuthoredBy',
      'prefersReducedMotion',
      'editorMode',
      'tui',
      'viewMode',
      'showTurnDuration',
      'fileSuggestion',
      'skipWorkflowUsageWarning',
      'feedbackSurveyRate',
      'promptSuggestionEnabled',
    ],
  ],
  [
    'Plugins, hooks, servers',
    [
      'enabledPlugins',
      'extraKnownMarketplaces',
      'pluginConfigs',
      'hooks',
      'disableAllHooks',
      'allowedMcpServers',
      'deniedMcpServers',
      'enabledMcpjsonServers',
      'disabledMcpjsonServers',
      'enableAllProjectMcpServers',
      'strictKnownMarketplaces',
    ],
  ],
  [
    'Sign-in and housekeeping',
    [
      'apiKeyHelper',
      'awsAuthRefresh',
      'awsCredentialExport',
      'gcpAuthRefresh',
      'otelHeadersHelper',
      'forceLoginMethod',
      'forceLoginOrgUUID',
      'cleanupPeriodDays',
      'plansDirectory',
      'autoMemoryDirectory',
      'autoMemoryEnabled',
      'worktree',
    ],
  ],
];

// Of what `applied` says about the running session, the part worth a row.
const APPLIED = [
  'model',
  'effort',
  'advisor',
  'ultracode',
  'outsideFileToolReadsBlocked',
  'outsideFileToolWritesBlocked',
];

// One value as a short line of text. `name` is the key it is under (a secret's is hidden).
export function settingValue(value, name = '', max = 140) {
  if (value === null || value === undefined) return '';
  if (name && SECRET.test(name) && typeof value !== 'boolean') return HIDDEN;
  if (typeof value === 'string' && SECRET_VALUE.test(value)) return HIDDEN;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'string')
    return value === '' ? '(empty)' : cut(value, max);
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    if (!value.length) return '(none)';
    const flat = value.every(x => x === null || typeof x !== 'object')
      ? value.map(String).join(', ')
      : null;
    return flat !== null && flat.length <= max
      ? flat
      : count(value.length, 'entry', 'entries');
  }
  const keys = Object.keys(value);
  if (!keys.length) return '(none)';
  const flat = keys.every(
    k => value[k] === null || typeof value[k] !== 'object'
  )
    ? keys.map(k => `${k}: ${settingValue(value[k], k, 60)}`).join(', ')
    : null;
  return flat !== null && flat.length <= max
    ? flat
    : count(keys.length, 'entry', 'entries');
}

// Settings that read better said than listed.
const SAID = {
  hooks: value => [
    [
      'hooks',
      Object.entries(value)
        .map(([event, list]) => {
          const n = (Array.isArray(list) ? list : []).reduce(
            (sum, m) => sum + (Array.isArray(m?.hooks) ? m.hooks.length : 1),
            0
          );
          return `${event} ${n}`;
        })
        .join(' · ') || '(none)',
    ],
  ],
  permissions: value =>
    Object.entries(value).map(([key, v]) => [
      `permissions.${key}`,
      Array.isArray(v) && ['allow', 'deny', 'ask'].includes(key)
        ? count(v.length, 'rule')
        : settingValue(v, key),
    ]),
  enabledPlugins: value => {
    const on = Object.keys(value).filter(k => value[k]);
    const off = Object.keys(value).filter(k => !value[k]);
    return [
      ['enabledPlugins', on.join(', ') || '(none)'],
      ...(off.length ? [['enabledPlugins, off', off.join(', ')]] : []),
    ];
  },
  extraKnownMarketplaces: value => [
    ['extraKnownMarketplaces', Object.keys(value).join(', ') || '(none)'],
  ],
  pluginConfigs: value => [
    [
      'pluginConfigs',
      Object.entries(value)
        .map(([plugin, conf]) => {
          const options = isObject(conf?.options) ? conf.options : conf;
          return `${plugin}: ${count(Object.keys(isObject(options) ? options : {}).length, 'option')}`;
        })
        .join(', ') || '(none)',
    ],
  ],
  spinnerVerbs: value => [
    [
      'spinnerVerbs',
      `${value.mode ?? 'append'}, ${count((value.verbs ?? []).length, 'verb')}`,
    ],
  ],
  statusLine: value => [
    ['statusLine', settingValue(value.command ?? value.type ?? value)],
  ],
};

function settingRows(key, value) {
  if (isObject(value) && SAID[key]) return SAID[key](value);
  if (
    isObject(value) &&
    Object.keys(value).length &&
    Object.keys(value).length <= 14
  )
    return Object.entries(value).map(([sub, v]) => [
      `${key}.${sub}`,
      settingValue(v, sub),
    ]);
  return [[key, settingValue(value, key)]];
}

// A `get_settings` reply ({ effective, sources, applied }) as groups of rows to read:
// [{ title, note, rows: [{ key, value, from }] }]. `from` is the settings file a value
// comes from (the last source that has the key: later ones win).
export function configGroups(reply) {
  const effective = isObject(reply?.effective) ? reply.effective : {};
  const sources = Array.isArray(reply?.sources) ? reply.sources : [];
  const applied = isObject(reply?.applied) ? reply.applied : {};
  const short = source => SOURCES[source]?.[0] ?? String(source ?? '');
  const from = (key, inside) => {
    let found = '';
    for (const s of sources) {
      const set = inside ? s?.settings?.[inside] : s?.settings;
      if (isObject(set) && key in set) found = short(s.source);
    }
    return found;
  };
  const groups = [];
  const now = APPLIED.map(key => [key, applied[key]])
    .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false)
    .map(([key, v]) => ({ key, value: settingValue(v), from: '' }));
  if (now.length)
    groups.push({
      title: 'In this session',
      note: 'what applies right now',
      rows: now,
    });
  const placed = new Set(['env']);
  const rowsOf = keys =>
    keys
      .filter(key => key in effective)
      .flatMap(key => {
        placed.add(key);
        return settingRows(key, effective[key]).map(([name, value]) => ({
          key: name,
          value,
          from: from(key),
        }));
      });
  for (const [title, keys] of GROUPS) {
    const rows = rowsOf(keys);
    if (rows.length) groups.push({ title, rows });
  }
  const rest = rowsOf(Object.keys(effective).filter(key => !placed.has(key)));
  if (rest.length) groups.push({ title: 'Other', rows: rest });
  const env = isObject(effective.env) ? effective.env : {};
  const vars = Object.keys(env).sort();
  if (vars.length)
    groups.push({
      title: 'Environment',
      note: 'variables the settings give Claude Code',
      rows: vars.map(name => ({
        key: name,
        value: settingValue(env[name], name, 100),
        from: from(name, 'env'),
      })),
    });
  if (sources.length)
    groups.push({
      title: 'Where from',
      note: 'later ones win',
      rows: sources.map(s => ({
        key: SOURCES[s?.source]?.[1] ?? String(s?.source ?? ''),
        value: [
          SOURCES[s?.source]?.[2],
          count(
            Object.keys(isObject(s?.settings) ? s.settings : {}).length,
            'setting'
          ),
        ]
          .filter(Boolean)
          .join(' · '),
        from: '',
      })),
    });
  return groups;
}

// What `/config key=value` takes, from Claude Code's own words: a bare /config answers
// with its usage, one "key=choices" a line. Looked for in the conversation's rows, newest
// first: [{ key, values }], empty when it was never said.
export function configKeys(items) {
  const rows = Array.isArray(items) ? items : [];
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const text = rows[i]?.text;
    if (typeof text !== 'string' || !text.startsWith('Usage: /config')) continue;
    return text
      .split('\n')
      .slice(1)
      .map(line => /^\s*([^\s=]+)=(.*)$/.exec(line))
      .filter(Boolean)
      .map(found => ({ key: found[1], values: found[2].trim().replace(/\|/g, ' | ') }));
  }
  return [];
}

// -- the sandbox, Chrome -------------------------------------------------------------------------

// A `get_sandbox_dialog` reply as { facts: [[name, value]], lists: [[title, items]],
// problems: [{ level, text }] }.
export function sandboxFacts(r) {
  const data = isObject(r) ? r : {};
  const modes = {
    'auto-allow': 'on: sandboxed commands run without asking',
    regular: 'on: sandboxed commands still ask as usual',
    disabled: 'off',
  };
  const state = !data.supported
    ? 'not supported on this machine'
    : data.enabled
      ? (modes[data.mode] ?? `on (${data.mode})`)
      : data.enabled_in_settings
        ? `turned on in the settings, but not running${data.unavailable_reason ? `: ${data.unavailable_reason}` : ''}`
        : 'off (this machine can run one)';
  const facts = [
    ['Sandbox', state],
    [
      'Policy',
      data.locked
        ? `locked by ${(data.policy_origins ?? []).map(String).join(', ') || 'managed settings'}`
        : '',
    ],
    [
      'Outside the sandbox',
      !data.supported || (!data.enabled && !data.enabled_in_settings)
        ? ''
        : data.unsandboxed_fallback
          ? 'a command that fails inside may be tried again outside'
          : 'never: a command that fails inside stays failed',
    ],
    [
      'No sandbox',
      data.no_sandbox_allowed === false
        ? 'not offered: sandboxing is forced on'
        : '',
    ],
  ].filter(([, value]) => value);
  const res = isObject(data.restrictions) ? data.restrictions : {};
  const lists = [
    ['Not sandboxed (excluded commands)', data.excluded_commands],
    ['May write', res.fs_allow_write],
    ['May not write', res.fs_deny_write],
    ['May read again', res.fs_allow_read],
    ['May not read', res.fs_deny_read],
    [
      `Network: allowed${res.network_managed ? ' (managed by policy)' : ''}`,
      res.network_allowed_domains,
    ],
    ['Network: denied', res.network_denied_domains],
    ['Unix sockets', res.allow_all_unix_sockets ? ['all'] : res.unix_sockets],
    ['Patterns the sandbox ignores', res.ignored_glob_patterns],
  ]
    .filter(([, items]) => Array.isArray(items) && items.length)
    .map(([title, items]) => [title, items.map(String)]);
  const problems = [
    ...(data.dependencies?.errors ?? []).map(text => ({
      level: 'error',
      text: String(text),
    })),
    ...(data.dependencies?.warnings ?? []).map(text => ({
      level: 'warning',
      text: String(text),
    })),
  ];
  return { facts, lists, problems };
}

// A `get_chrome_dialog` reply as { facts, links: [[label, url]] }.
export function chromeFacts(r) {
  const data = isObject(r) ? r : {};
  const usable = data.allowed && data.subscriber && !data.wsl;
  const facts = [
    [
      'Claude in Chrome',
      !data.allowed
        ? "not allowed by the organization's policy"
        : data.wsl
          ? 'not supported under WSL'
          : !data.subscriber
            ? 'needs a claude.ai subscription; this session has none (an API key, Bedrock or Vertex)'
            : data.connected
              ? `connected${data.paired_browser ? ` to ${data.paired_browser}` : ''}`
              : 'not connected',
    ],
    [
      'Extension',
      data.installed ? 'found on this machine' : 'not found on this machine',
    ],
    ['On by default', data.enabled_by_default ? 'yes' : 'no'],
  ];
  const urls = isObject(data.urls) ? data.urls : {};
  const links = [
    [data.installed ? 'Extension page' : 'Install the extension', urls.install],
    [usable && data.installed ? 'Reconnect' : null, urls.reconnect],
    [usable && data.installed ? 'Site permissions' : null, urls.permissions],
  ].filter(
    ([label, url]) =>
      label && typeof url === 'string' && /^https:\/\//.test(url)
  );
  return { facts, links };
}

// -- the task list -------------------------------------------------------------------------------

// The checklist to show: what the conversation's tool calls said (`live`, the store's
// todos), filled in from Claude Code's own task files (`files`) when they were read: those
// have the descriptions and what waits on what, and tasks whose calls are no longer shown.
// The live state of a task wins: the files were read once, the calls keep coming.
export function todoRows(live, files) {
  const mine = Array.isArray(live) ? live : [];
  const kept = (Array.isArray(files) ? files : []).filter(
    f => f && f.status !== 'deleted' && f.id !== undefined && f.id !== null
  );
  const byId = new Map(kept.map(f => [String(f.id), f]));
  const rows = [];
  const seen = new Set();
  // A checklist written whole (TodoWrite) has no ids: it is the list.
  const listed =
    mine.length && mine.every(t => t.id === undefined || t.id === null);
  for (const t of mine) {
    const id = t.id === undefined || t.id === null ? null : String(t.id);
    const file = id ? byId.get(id) : null;
    if (id) seen.add(id);
    rows.push({
      id,
      content: t.content || file?.subject || '',
      status: t.status ?? file?.status ?? 'pending',
      activeForm: t.activeForm ?? file?.activeForm ?? null,
      description: file?.description ?? null,
      blockedBy: (file?.blockedBy ?? []).map(String),
    });
  }
  if (!listed)
    for (const f of kept) {
      if (seen.has(String(f.id))) continue;
      rows.push({
        id: String(f.id),
        content: f.subject ?? '',
        status: f.status ?? 'pending',
        activeForm: f.activeForm ?? null,
        description: f.description ?? null,
        blockedBy: (f.blockedBy ?? []).map(String),
      });
    }
  if (rows.every(r => r.id && /^\d+$/.test(r.id)))
    rows.sort((a, b) => Number(a.id) - Number(b.id));
  const done = new Set(
    rows.filter(r => r.status === 'completed').map(r => r.id)
  );
  for (const r of rows) r.blockedBy = r.blockedBy.filter(id => !done.has(id));
  return {
    rows,
    done: rows.filter(r => r.status === 'completed').length,
    active: rows.filter(r => r.status === 'in_progress').length,
    total: rows.length,
  };
}

// -- plugins -------------------------------------------------------------------------------------

const SCOPE_RANK = { local: 0, project: 1, session: 2, user: 3, managed: 4 };

// The plugins to show, one row each:
//   loaded: the session's own list ([{ name, path, source, version }]), null when it has
//           not said yet;
//   installed: `claude plugin list --json` on Claude's machine, null when that failed;
//   about: path → what the plugin's folder says (bridge.py `plugin_about`);
//   markets: marketplace → { kind, where };
//   commands, agents, servers: the session's, to count what each plugin brought.
// Rows: { id, name, market, version, state, scope, path, description, brings, from },
// state: loaded | waiting (enabled, not in the session yet) | off | builtin.
export function pluginRows({
  loaded,
  installed,
  about,
  markets,
  commands,
  agents,
  servers,
}) {
  const rows = new Map();
  const split = id => {
    const at = String(id).lastIndexOf('@');
    return at > 0
      ? [String(id).slice(0, at), String(id).slice(at + 1)]
      : [String(id), ''];
  };
  for (const p of Array.isArray(loaded) ? loaded : []) {
    const id = p.source ?? p.name;
    const [, market] = split(id);
    rows.set(id, {
      id,
      name: p.name ?? split(id)[0],
      market,
      version: p.version ?? '',
      state: market === 'builtin' ? 'builtin' : 'loaded',
      scope: '',
      path: p.path && p.path !== 'builtin' ? p.path : '',
    });
  }
  const best = new Map();
  for (const p of Array.isArray(installed) ? installed : []) {
    const had = best.get(p.id);
    if (!had || (SCOPE_RANK[p.scope] ?? 9) < (SCOPE_RANK[had.scope] ?? 9))
      best.set(p.id, p);
  }
  for (const [id, p] of best) {
    const [name, market] = split(id);
    const row = rows.get(id) ?? {
      id,
      name,
      market,
      version: p.version ?? '',
      // Before the session has said what it loaded, the list on disk is all there is.
      state: !p.enabled ? 'off' : Array.isArray(loaded) ? 'waiting' : 'enabled',
      path: '',
    };
    row.scope = p.scope ?? '';
    row.path ||= p.readFromFolder ?? p.installPath ?? '';
    row.version ||= p.version ?? '';
    row.updated = p.lastUpdated ?? p.installedAt ?? null;
    rows.set(id, row);
  }
  const list = [...rows.values()];
  for (const row of list) {
    const facts = about?.[row.path] ?? null;
    row.description = facts?.description ?? '';
    const prefix = `${row.name}:`;
    const typed = (commands ?? []).filter(c => String(c.name ?? '').startsWith(prefix)).length;
    // Commands a plugin's code adds carry its name; they are in no folder of it.
    const coded = (commands ?? []).filter(c => c.plugin === row.name).length;
    const helpers = (agents ?? []).filter(a =>
      String(a?.name ?? a ?? '').startsWith(prefix)
    ).length;
    const plugged = (servers ?? [])
      .map(s => String(s?.name ?? ''))
      .filter(name => name.startsWith(`plugin:${row.name}:`))
      .map(name => name.slice(`plugin:${row.name}:`.length));
    // What its folder holds; where that was not read, what the session got from it.
    const mcp = facts?.mcp?.length ? facts.mcp : plugged;
    row.brings = [
      facts?.skills ? count(facts.skills, 'skill') : null,
      facts
        ? facts.commands + coded
          ? count(facts.commands + coded, 'command')
          : null
        : typed + coded
          ? count(typed + coded, 'command')
          : null,
      (facts?.agents ?? helpers) ? count(facts?.agents ?? helpers, 'agent') : null,
      mcp.length ? `MCP: ${mcp.join(', ')}` : null,
      facts?.hooks?.length ? `hooks: ${facts.hooks.join(', ')}` : null,
      facts?.modules ? 'changes the terminal interface' : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const market = markets?.[row.market];
    row.from =
      row.market === 'builtin'
        ? 'part of Claude Code'
        : row.market === 'inline'
          ? 'from a folder given at start'
          : market?.kind === 'github'
            ? `from ${row.market} (github.com/${market.where})`
            : market?.kind === 'directory'
              ? `from ${row.market} (a folder)`
              : row.market
                ? `from ${row.market}`
                : '';
  }
  const rank = { loaded: 0, enabled: 0, waiting: 1, off: 2, builtin: 3 };
  return list.sort(
    (a, b) => rank[a.state] - rank[b.state] || a.name.localeCompare(b.name)
  );
}

// -- release notes -------------------------------------------------------------------------------

const versionParts = v =>
  String(v)
    .split('.')
    .map(n => Number.parseInt(n, 10) || 0);

// < 0 when a is the older version.
export function compareVersions(a, b) {
  const x = versionParts(a);
  const y = versionParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

// A changelog's text as its versions, newest first: [{ version, body }].
export function parseNotes(text) {
  const out = [];
  for (const part of String(text ?? '').split(/^(?=## )/m)) {
    const head = /^## \[?v?(\d+(?:\.\d+)*)\]?[^\n]*\n?/.exec(part);
    if (!head) continue;
    out.push({ version: head[1], body: part.slice(head[0].length).trim() });
  }
  return out.sort((a, b) => compareVersions(b.version, a.version));
}

// What to say above the notes: how the newest one stands to the version that runs.
export function notesStanding(newest, running) {
  if (!newest) return 'No release notes are kept on this machine.';
  if (!running) return `Notes up to ${newest}.`;
  const d = compareVersions(newest, running);
  if (d < 0)
    return `Claude Code ${running} runs here; the notes kept on this machine end at ${newest}.`;
  if (d > 0)
    return `Claude Code ${running} runs here; ${newest} is the newest release.`;
  return `Claude Code ${running} runs here: the newest release in these notes.`;
}

// -- activity ------------------------------------------------------------------------------------

const grouped = n =>
  String(Math.round(n ?? 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function span(ms) {
  const minutes = Math.round((ms ?? 0) / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

// Claude Code's stats cache as { through, facts, days: [{ date, messages, sessions,
// tools }], models: [{ name, input, output, cacheRead, cacheWrite }] }.
export function statsSummary(stats) {
  const data = isObject(stats) ? stats : {};
  const days = (Array.isArray(data.dailyActivity) ? data.dailyActivity : [])
    .filter(d => d?.date)
    .map(d => ({
      date: String(d.date),
      messages: d.messageCount ?? 0,
      sessions: d.sessionCount ?? 0,
      tools: d.toolCallCount ?? 0,
    }));
  const hours = Object.entries(
    isObject(data.hourCounts) ? data.hourCounts : {}
  ).sort((a, b) => b[1] - a[1]);
  const busiest = days.reduce(
    (top, d) => (!top || d.messages > top.messages ? d : top),
    null
  );
  const longest = data.longestSession;
  const pad = n => String(n).padStart(2, '0');
  const facts = [
    ['Sessions', data.totalSessions ? grouped(data.totalSessions) : ''],
    ['Messages', data.totalMessages ? grouped(data.totalMessages) : ''],
    ['Days with work', days.length ? String(days.length) : ''],
    [
      'Since',
      data.firstSessionDate ? String(data.firstSessionDate).slice(0, 10) : '',
    ],
    [
      'Longest session',
      longest?.duration
        ? `${span(longest.duration)}, ${grouped(longest.messageCount ?? 0)} messages`
        : '',
    ],
    [
      'Busiest day',
      busiest ? `${busiest.date}, ${grouped(busiest.messages)} messages` : '',
    ],
    [
      'Busiest hour',
      hours.length
        ? `${pad(hours[0][0])}:00 to ${pad((Number(hours[0][0]) + 1) % 24)}:00`
        : '',
    ],
  ].filter(([, value]) => value);
  const models = Object.entries(
    isObject(data.modelUsage) ? data.modelUsage : {}
  )
    .map(([name, m]) => ({
      name,
      input: m?.inputTokens ?? 0,
      output: m?.outputTokens ?? 0,
      cacheRead: m?.cacheReadInputTokens ?? 0,
      cacheWrite: m?.cacheCreationInputTokens ?? 0,
    }))
    .sort((a, b) => b.output - a.output);
  return { through: data.lastComputedDate ?? null, facts, days, models };
}
