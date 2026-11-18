// What each tool call says on its row: an icon, a title, a detail, and what its body shows.
// Pure: the view turns these descriptions into elements.

const short = (path, cwd) => {
  if (!path) return '';
  if (cwd && path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1);
  return path
    .replace(/^\/(?:Users|home)\/[^/]+\//, '~/')
    .replace(/^\/usr\/local\/google\/home\/[^/]+\//, '~/');
};
const flat = (text, max = 200) => {
  const t = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
const count = (n, word, many) =>
  `${n} ${n === 1 ? word : (many ?? `${word}s`)}`;

// Terminal colour and cursor codes, which programs print and a pane cannot use.
// How a task ended, in a word; null while it runs (or when nothing is known of it).
function taskEnded(task) {
  const status = task?.status;
  if (!status || status === 'running' || status === 'pending') return null;
  return status === 'completed' ? 'finished' : status;
}

export function stripAnsi(text) {
  return String(text ?? '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[@-Z\\-_]/g, '');
}

// Text with terminal colours as runs: [{ text, fg, bold, dim, italic, link }]. `fg` is
// "ansi0".."ansi15" (the theme's), "#rrggbb", or null for the default. Other escapes go.
const LEVELS = [0, 95, 135, 175, 215, 255];
const hex2 = n => n.toString(16).padStart(2, '0');
function colour256(n) {
  if (n < 16) return `ansi${n}`;
  if (n >= 232) {
    const g = 8 + (n - 232) * 10;
    return `#${hex2(g)}${hex2(g)}${hex2(g)}`;
  }
  const c = n - 16;
  return `#${hex2(LEVELS[Math.floor(c / 36)])}${hex2(LEVELS[Math.floor(c / 6) % 6])}${hex2(LEVELS[c % 6])}`;
}

export function ansiRuns(text) {
  const runs = [];
  let style = { fg: null, bold: false, dim: false, italic: false, link: null };
  const re = /\x1b\[([0-9;]*)m|\x1b\]8;[^;]*;([^\x07\x1b]*)(?:\x07|\x1b\\)|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[@-Z\\-_]/g;
  const src = String(text ?? '');
  let at = 0;
  const push = chunk => {
    if (chunk) runs.push({ text: chunk, ...style });
  };
  let m;
  while ((m = re.exec(src))) {
    push(src.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[2] !== undefined) {
      style = { ...style, link: m[2] || null };
      continue;
    }
    if (m[1] === undefined) continue;
    const codes = m[1] === '' ? [0] : m[1].split(';').map(Number);
    for (let i = 0; i < codes.length; i += 1) {
      const c = codes[i];
      if (c === 0) style = { fg: null, bold: false, dim: false, italic: false, link: style.link };
      else if (c === 1) style = { ...style, bold: true };
      else if (c === 2) style = { ...style, dim: true };
      else if (c === 3) style = { ...style, italic: true };
      else if (c === 22) style = { ...style, bold: false, dim: false };
      else if (c === 23) style = { ...style, italic: false };
      else if (c >= 30 && c <= 37) style = { ...style, fg: `ansi${c - 30}` };
      else if (c >= 90 && c <= 97) style = { ...style, fg: `ansi${c - 90 + 8}` };
      else if (c === 39) style = { ...style, fg: null };
      else if (c === 38 && codes[i + 1] === 5) {
        style = { ...style, fg: colour256(codes[i + 2] ?? 7) };
        i += 2;
      } else if (c === 38 && codes[i + 1] === 2) {
        style = {
          ...style,
          fg: `#${hex2(codes[i + 2] ?? 0)}${hex2(codes[i + 3] ?? 0)}${hex2(codes[i + 4] ?? 0)}`,
        };
        i += 4;
      } else if (c === 48 && codes[i + 1] === 5) i += 2;
      else if (c === 48 && codes[i + 1] === 2) i += 4;
    }
  }
  push(src.slice(at));
  return runs;
}

export function resultText(result) {
  if (!result) return '';
  const c = result.content;
  if (typeof c === 'string') return stripAnsi(c);
  if (Array.isArray(c))
    return stripAnsi(
      c
        .filter(b => b?.type === 'text')
        .map(b => b.text)
        .join('\n')
    );
  return '';
}

export function resultImages(result) {
  const c = result?.content;
  if (!Array.isArray(c)) return [];
  return c
    .filter(b => b?.type === 'image')
    .map(b => ({
      path: b.source?.path ?? null,
      media: b.source?.media_type ?? null,
      bytes: b.source?.bytes ?? 0,
    }));
}

// An "mcp__server__tool" name in its two parts, or null.
export function mcpName(name) {
  const m = /^mcp__(.+?)__(.+)$/.exec(name ?? '');
  return m
    ? { server: m[1].replace(/^plugin_/, '').replace(/_/g, ' '), tool: m[2] }
    : null;
}

// Unified-diff lines of an edit: [{ type: "add" | "del" | "ctx" | "gap", text, old, new }].
export function diffLines(row) {
  const s = row.result?.structured;
  const patch = s && typeof s === 'object' ? s.structuredPatch : null;
  const lines = [];
  if (Array.isArray(patch) && patch.length) {
    patch.forEach((hunk, index) => {
      if (index > 0) lines.push({ type: 'gap', text: '' });
      let oldAt = hunk.oldStart;
      let newAt = hunk.newStart;
      for (const raw of hunk.lines ?? []) {
        const mark = raw[0];
        const text = raw.slice(1);
        if (mark === '+')
          lines.push({ type: 'add', text, old: null, new: newAt++ });
        else if (mark === '-')
          lines.push({ type: 'del', text, old: oldAt++, new: null });
        else if (mark === '\\') continue;
        else lines.push({ type: 'ctx', text, old: oldAt++, new: newAt++ });
      }
    });
    return lines;
  }
  const input = row.input ?? {};
  if (row.name === 'Write' || (s && s.type === 'create')) {
    const content = String(input.content ?? s?.content ?? '');
    return content
      .split('\n')
      .map((text, i) => ({ type: 'add', text, old: null, new: i + 1 }));
  }
  const edits =
    row.name === 'NotebookEdit'
      ? [
          {
            old_string: s?.old_source ?? '',
            new_string: input.edit_mode === 'delete' ? '' : (input.new_source ?? s?.new_source ?? ''),
          },
        ]
      : Array.isArray(input.edits)
        ? input.edits
        : input.old_string !== undefined || input.new_string !== undefined
          ? [input]
          : [];
  edits.forEach((edit, index) => {
    if (index > 0) lines.push({ type: 'gap', text: '' });
    // Nothing on a side is no lines, not one empty line (a cell added or deleted).
    const linesOf = text => (text === '' ? [] : text.split('\n'));
    const before = linesOf(String(edit.old_string ?? ''));
    const after = linesOf(String(edit.new_string ?? ''));
    let head = 0;
    while (
      head < before.length &&
      head < after.length &&
      before[head] === after[head]
    )
      head += 1;
    let tail = 0;
    while (
      tail < before.length - head &&
      tail < after.length - head &&
      before[before.length - 1 - tail] === after[after.length - 1 - tail]
    )
      tail += 1;
    for (let i = Math.max(0, head - 3); i < head; i += 1)
      lines.push({ type: 'ctx', text: before[i], old: null, new: null });
    for (let i = head; i < before.length - tail; i += 1)
      lines.push({ type: 'del', text: before[i], old: null, new: null });
    for (let i = head; i < after.length - tail; i += 1)
      lines.push({ type: 'add', text: after[i], old: null, new: null });
    for (
      let i = before.length - tail;
      i < Math.min(before.length, before.length - tail + 3);
      i += 1
    )
      lines.push({ type: 'ctx', text: before[i], old: null, new: null });
  });
  return lines;
}

export function diffStats(lines) {
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.type === 'add') added += 1;
    else if (line.type === 'del') removed += 1;
  }
  return { added, removed };
}

const VERBS = {
  Bash: 'terminal',
  Read: 'file',
  Write: 'file-plus',
  Edit: 'pencil',
  MultiEdit: 'pencil',
  NotebookEdit: 'pencil',
  Glob: 'search',
  Grep: 'search',
  LS: 'folder',
  WebFetch: 'globe',
  WebSearch: 'globe',
  Task: 'bot',
  Agent: 'bot',
  TodoWrite: 'checklist',
  TaskCreate: 'checklist',
  TaskUpdate: 'checklist',
  TaskList: 'checklist',
  TaskGet: 'checklist',
  Skill: 'book',
  AskUserQuestion: 'help',
  ExitPlanMode: 'map',
  EnterPlanMode: 'map',
  ToolSearch: 'wrench',
  KillShell: 'x',
  TaskStop: 'x',
  BashOutput: 'terminal',
  TaskOutput: 'terminal',
  SendMessage: 'message',
  ListAgents: 'layers',
  Monitor: 'eye',
  Workflow: 'layers',
  ScheduleWakeup: 'clock',
  CronCreate: 'clock',
  CronDelete: 'clock',
  CronList: 'clock',
  EnterWorktree: 'branch',
  ExitWorktree: 'branch',
  ReportFindings: 'note',
};

// { icon, title, detail, mono, meta, body, open }
//   title: what it is; detail: what it acts on (mono: draw it in the code font);
//   meta: a short fact at the row's end; body: what expanding shows ("diff", "output",
//   "code", "text", "json", "todos", "agent", "question", "plan", "images", "list");
//   open: the body shows without a click.
export function describe(row, cwd) {
  const input = row.input ?? {};
  const s =
    row.result?.structured && typeof row.result.structured === 'object'
      ? row.result.structured
      : null;
  const text = resultText(row.result);
  const base = {
    icon: VERBS[row.name] ?? 'wrench',
    title: row.name,
    detail: '',
    mono: false,
    meta: '',
    body: 'json',
    open: false,
  };
  const failed = row.state === 'error';
  switch (row.name) {
    case 'Bash': {
      const out = s
        ? stripAnsi([s.stdout, s.stderr].filter(Boolean).join('\n'))
        : text;
      const lines = out ? out.replace(/\n+$/, '').split('\n').length : 0;
      const task = row.task;
      const background = Boolean(
        input.run_in_background || s?.backgroundTaskId || task?.background
      );
      const ended = taskEnded(task);
      return {
        ...base,
        title: input.description || 'Bash',
        detail: flat(input.command, 300),
        mono: true,
        body: 'output',
        open: failed || Boolean(out && out.trim()),
        command: input.command ?? '',
        output: out,
        meta: background
          ? ended
            ? `background · ${ended}`
            : 'background'
          : lines > 12
            ? count(lines, 'line')
            : '',
        background,
        taskId: s?.backgroundTaskId ?? task?.id ?? null,
        running: background && Boolean(task) && !ended,
      };
    }
    case 'BashOutput':
    case 'TaskOutput':
      return {
        ...base,
        title: 'Output',
        detail: input.bash_id ?? input.shell_id ?? input.task_id ?? '',
        mono: true,
        body: 'output',
        output: text,
        open: false,
      };
    case 'KillShell':
    case 'TaskStop':
      return {
        ...base,
        title: 'Stop task',
        detail: input.shell_id ?? input.task_id ?? '',
        mono: true,
        body: 'text',
      };
    case 'Read': {
      const file = s?.file;
      const range =
        input.offset || input.limit
          ? `lines ${input.offset ?? 1}–${(input.offset ?? 1) + (input.limit ?? file?.numLines ?? 0) - 1}`
          : file?.numLines
            ? count(file.numLines, 'line')
            : '';
      const images = s?.type === 'image' || resultImages(row.result).length > 0;
      return {
        ...base,
        title: 'Read',
        detail: short(input.file_path, cwd),
        mono: true,
        meta: images ? 'image' : range,
        body: images ? 'images' : 'code',
        path: input.file_path,
        code: file?.content ?? stripNumbers(text),
        startLine: file?.startLine ?? input.offset ?? 1,
      };
    }
    case 'Write': {
      const lines = String(input.content ?? '').split('\n').length;
      const update = s?.type === 'update';
      const stats = update ? diffStats(diffLines(row)) : null;
      return {
        ...base,
        title: update ? 'Update' : 'Write',
        detail: short(input.file_path, cwd),
        mono: true,
        meta: stats
          ? `+${stats.added} −${stats.removed}`
          : count(lines, 'line'),
        body: 'diff',
        open: true,
        path: input.file_path,
        stats,
      };
    }
    case 'Edit':
    case 'MultiEdit': {
      const stats = diffStats(diffLines(row));
      return {
        ...base,
        title: 'Edit',
        detail: short(input.file_path, cwd),
        mono: true,
        meta: `+${stats.added} −${stats.removed}`,
        body: 'diff',
        open: true,
        path: input.file_path,
        stats,
      };
    }
    case 'NotebookEdit': {
      const stats = diffStats(diffLines(row));
      const mode = input.edit_mode ?? s?.edit_mode ?? 'replace';
      const cell = input.cell_id ?? s?.cell_id;
      const kind = input.cell_type ?? s?.cell_type ?? 'code';
      return {
        ...base,
        title: mode === 'insert' ? 'Add cell' : mode === 'delete' ? 'Delete cell' : 'Edit cell',
        detail: `${short(input.notebook_path, cwd)}${cell ? ` · ${cell}` : ''}`,
        mono: true,
        meta: `+${stats.added} −${stats.removed}`,
        body: 'diff',
        open: true,
        path: input.notebook_path,
        langPath: kind === 'markdown' ? 'cell.md' : `cell.${s?.language === 'python' || !s?.language ? 'py' : s.language}`,
        stats,
      };
    }
    case 'CronCreate':
      return {
        ...base,
        title: 'Schedule',
        detail: flat(`${s?.humanSchedule ?? input.cron ?? ''}: ${input.prompt ?? ''}`, 160),
        meta: (s?.recurring ?? input.recurring) === false ? 'once' : row.result ? 'recurring' : '',
        body: 'text',
        text,
      };
    case 'CronList': {
      const jobs = s?.jobs ?? [];
      return {
        ...base,
        title: 'Scheduled jobs',
        meta: row.result ? count(jobs.length, 'job') : '',
        body: jobs.length ? 'list' : 'text',
        list: jobs.map(j => `${j.humanSchedule ?? j.cron}: ${flat(j.prompt, 120)}`),
        text,
      };
    }
    case 'CronDelete':
      return {
        ...base,
        title: 'Cancel schedule',
        detail: input.id ?? '',
        mono: true,
        body: 'text',
        text,
      };
    case 'Glob': {
      const files =
        s?.filenames ?? (text ? text.split('\n').filter(Boolean) : []);
      return {
        ...base,
        title: 'Glob',
        detail:
          input.pattern + (input.path ? ` in ${short(input.path, cwd)}` : ''),
        mono: true,
        meta: row.result ? count(s?.numFiles ?? files.length, 'file') : '',
        body: 'list',
        list: files.map(f => short(f, cwd)),
      };
    }
    case 'Grep': {
      const files = s?.filenames ?? [];
      const mode = s?.mode ?? input.output_mode ?? 'files_with_matches';
      const where = [
        input.path ? short(input.path, cwd) : null,
        input.glob ?? null,
        input.type ? `*.${input.type}` : null,
      ]
        .filter(Boolean)
        .join(' ');
      const meta = !row.result
        ? ''
        : mode === 'content'
          ? count(s?.numLines ?? text.split('\n').length, 'line')
          : mode === 'count'
            ? count(s?.numMatches ?? 0, 'match', 'matches')
            : count(s?.numFiles ?? files.length, 'file');
      return {
        ...base,
        title: 'Grep',
        detail: `${input.pattern}${where ? `  in ${where}` : ''}`,
        mono: true,
        meta,
        body: mode === 'content' ? 'output' : 'list',
        output: s?.content ?? text,
        list: files.map(f => short(f, cwd)),
      };
    }
    case 'LS':
      return {
        ...base,
        title: 'List',
        detail: short(input.path, cwd),
        mono: true,
        body: 'output',
        output: text,
      };
    case 'WebFetch':
      return {
        ...base,
        title: 'Fetch',
        detail: input.url ?? '',
        meta: s?.code ? `${s.code}` : '',
        body: 'text',
        text: s?.result ?? text,
        link: input.url,
        prompt: input.prompt,
      };
    case 'WebSearch': {
      const hits = [];
      for (const r of s?.results ?? [])
        for (const hit of r?.content ?? [])
          if (hit?.url)
            hits.push({ title: hit.title ?? hit.url, url: hit.url });
      return {
        ...base,
        title: 'Search',
        detail: input.query ?? '',
        meta: hits.length ? count(hits.length, 'result') : '',
        body: hits.length ? 'links' : 'text',
        links: hits,
        text,
      };
    }
    case 'Task':
    case 'Agent': {
      const task = row.task;
      // An agent started in the background answers at once with a note for Claude; its
      // report comes with the task's end.
      const detached = Boolean(s?.isAsync);
      const ended = taskEnded(task);
      const uses =
        s?.totalToolUseCount ??
        task?.usage?.tool_uses ??
        (row.children ?? []).filter(c => c.kind === 'tool').length;
      const parts = [];
      if (detached && !ended) parts.push('background');
      else if (detached && ended !== 'finished') parts.push(ended);
      if (uses) parts.push(count(uses, 'tool use'));
      if (s?.totalTokens ?? task?.usage?.total_tokens)
        parts.push(
          `${Math.round((s?.totalTokens ?? task.usage.total_tokens) / 100) / 10}k tokens`
        );
      return {
        ...base,
        title:
          input.subagent_type && input.subagent_type !== 'general-purpose'
            ? input.subagent_type
            : 'Agent',
        detail: input.description ?? '',
        meta: parts.join(' · '),
        body: 'agent',
        prompt: input.prompt ?? '',
        report: detached
          ? (task?.report ?? '')
          : Array.isArray(s?.content)
            ? s.content
                .filter(b => b.type === 'text')
                .map(b => b.text)
                .join('\n')
            : text,
        background: Boolean(
          input.run_in_background || task?.background || detached
        ),
        taskId: task?.id ?? s?.agentId ?? null,
        running: detached && !ended,
        ms: s?.totalDurationMs ?? task?.usage?.duration_ms ?? null,
      };
    }
    case 'TodoWrite': {
      const todos = input.todos ?? [];
      const done = todos.filter(t => t.status === 'completed').length;
      return {
        ...base,
        title: 'Todos',
        detail: flat(
          todos.find(t => t.status === 'in_progress')?.activeForm ??
            todos.find(t => t.status !== 'completed')?.content ??
            '',
          120
        ),
        meta: `${done}/${todos.length}`,
        body: 'todos',
        todos,
      };
    }
    case 'TaskCreate':
      return {
        ...base,
        title: 'Add task',
        detail: input.subject ?? '',
        body: 'text',
        text: input.description ?? '',
      };
    case 'TaskUpdate':
      return {
        ...base,
        title:
          input.status === 'completed'
            ? 'Task done'
            : input.status === 'in_progress'
              ? 'Task started'
              : input.status === 'deleted'
                ? 'Task removed'
                : 'Task updated',
        detail: `#${input.taskId ?? ''}${input.subject ? ` ${input.subject}` : ''}`,
        body: 'text',
        text,
      };
    case 'TaskList':
    case 'TaskGet':
      return { ...base, title: 'Tasks', detail: '', body: 'text', text };
    case 'Skill':
      return {
        ...base,
        title: 'Skill',
        detail: `/${input.skill ?? s?.commandName ?? ''}${input.args ? ` ${flat(input.args, 80)}` : ''}`,
        mono: true,
        body: 'text',
        text,
      };
    case 'AskUserQuestion': {
      const qs = input.questions ?? s?.questions ?? [];
      const answers = s?.answers ?? input.answers ?? null;
      return {
        ...base,
        title: 'Question',
        detail: flat(qs.map(q => q.header || q.question).join(' · '), 140),
        body: 'question',
        questions: qs,
        answers,
        open: true,
      };
    }
    case 'ExitPlanMode':
      return {
        ...base,
        title: 'Plan',
        detail:
          row.state === 'done'
            ? 'approved'
            : row.state === 'denied'
              ? 'kept planning'
              : 'ready for review',
        body: 'plan',
        plan: input.plan ?? s?.plan ?? '',
        open: row.state !== 'done',
      };
    case 'EnterPlanMode':
      return {
        ...base,
        title: 'Plan mode',
        detail: 'entered',
        body: 'text',
        text,
      };
    case 'ToolSearch':
      return {
        ...base,
        title: 'Find tools',
        detail: input.query ?? '',
        mono: true,
        meta: s?.matches ? count(s.matches.length, 'tool') : '',
        body: 'list',
        list: s?.matches ?? [],
      };
    case 'Monitor': {
      const task = row.task;
      const ended = taskEnded(task);
      const seen = task?.events ?? 0;
      return {
        ...base,
        title: 'Watch',
        detail: flat(input.description ?? input.command ?? '', 160),
        meta: [seen ? count(seen, 'event') : null, ended ?? (task ? 'watching' : null)]
          .filter(Boolean)
          .join(' · '),
        body: 'output',
        command: input.command ?? '',
        output: [task?.lastEvent, text].filter(Boolean).join('\n\n'),
        taskId: task?.id ?? s?.taskId ?? null,
      };
    }
    case 'ReadMcpResourceTool': {
      // The answer is the server's JSON: its text parts are what there is to read.
      let said = text;
      try {
        const parts = JSON.parse(text).contents ?? [];
        said = parts.map(c => c.text ?? `(${c.mimeType ?? 'binary'})`).join('\n\n');
      } catch {
        // Not JSON: shown as it came.
      }
      return {
        ...base,
        icon: 'plug',
        title: 'Read resource',
        detail: input.uri ?? '',
        mono: true,
        meta: input.server ?? '',
        body: 'text',
        text: said,
      };
    }
    case 'ListMcpResourcesTool': {
      let list = [];
      try {
        const parsed = JSON.parse(text);
        list = (Array.isArray(parsed) ? parsed : (parsed.resources ?? [])).map(r =>
          [r.server, r.uri ?? r.name].filter(Boolean).join(': ')
        );
      } catch {
        // Nothing listed, or not JSON.
      }
      return {
        ...base,
        icon: 'plug',
        title: 'List resources',
        detail: input.server ?? 'every server',
        meta: list.length ? count(list.length, 'resource') : '',
        body: list.length ? 'list' : 'text',
        list,
        text,
      };
    }
    case 'SendMessage':
      return {
        ...base,
        title: 'Message',
        detail: flat(
          `${input.to ?? ''}: ${input.message ?? input.content ?? ''}`,
          160
        ),
        body: 'text',
        text: input.message ?? input.content ?? '',
      };
    case 'Workflow': {
      const task = row.task;
      const steps = task?.workflow ?? [];
      const agents = steps.filter(x => x.type === 'workflow_agent');
      const done = agents.filter(a => a.state === 'done').length;
      const ended = taskEnded(task);
      const name = s?.workflowName ?? task?.workflowName ?? input.name ?? '';
      const about = s?.summary ?? task?.description ?? '';
      return {
        ...base,
        title: 'Workflow',
        detail: flat([name, about].filter(Boolean).join(' · '), 160),
        meta: agents.length
          ? `${done}/${count(agents.length, 'agent')}${ended ? ` · ${ended}` : ''}`
          : (ended ?? (task ? 'running' : '')),
        body: agents.length ? 'workflow' : 'json',
        open: Boolean(agents.length) && !ended,
        phases: steps.filter(x => x.type === 'workflow_phase'),
        agents,
        taskId: task?.id ?? s?.taskId ?? null,
        running: Boolean(task) && !ended,
        text,
      };
    }
    default: {
      const mcp = mcpName(row.name);
      if (mcp) {
        const first = Object.entries(input).find(
          ([, v]) => typeof v === 'string' || typeof v === 'number'
        );
        return {
          ...base,
          icon: 'plug',
          title: mcp.tool.replace(/[_-]+/g, ' '),
          detail: first ? flat(`${first[0]}: ${first[1]}`, 140) : '',
          meta: mcp.server,
          body: resultImages(row.result).length ? 'images' : 'json',
          text,
        };
      }
      const first = Object.entries(input).find(
        ([, v]) => typeof v === 'string' || typeof v === 'number'
      );
      return {
        ...base,
        detail: first ? flat(String(first[1]), 160) : '',
        body: 'json',
        text,
      };
    }
  }
}

// "   12\tcode" → "code": the Read tool numbers its lines for the model.
function stripNumbers(text) {
  const lines = String(text ?? '').split('\n');
  if (!lines.length || !/^\s*\d+[\t→]/.test(lines[0])) return text;
  return lines.map(l => l.replace(/^\s*\d+[\t→]/, '')).join('\n');
}

// A tool error's message without the wrapper Claude Code puts around it.
export function errorText(row) {
  const text =
    resultText(row.result) ||
    (typeof row.result?.structured === 'string' ? row.result.structured : '');
  return text
    .replace(/^<tool_use_error>([\s\S]*)<\/tool_use_error>$/, '$1')
    .replace(/^Error: /, '')
    .trim();
}
