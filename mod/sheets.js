// What covers the transcript for a moment: earlier conversations, the session's facts,
// background work, usage, keys and commands. Each takes the pane (v) the way the
// transcript's rows do.
import { h_flex, v_flex, TextView } from 'gpui-base';
import { div } from 'gpui-kit';

import { LOCAL } from './composer.js';
import { MODES } from './input.js';
import { stripAnsi } from './tools.js';
import {
  SIZE,
  ago,
  alpha,
  bytes,
  cost,
  duration,
  icon,
  iconButton,
  oneLine,
  textButton,
  tokens,
} from './ui.js';

export const SHEETS = {
  resume: 'Earlier conversations',
  status: 'Session',
  tasks: 'Background work',
  usage: 'Usage',
  context: 'Context',
  rewind: 'Rewind',
  help: 'Keys and commands',
};

function close(v, cx) {
  v.sheet = null;
  v.composer.focus();
  cx.notify();
}

function frame(v, t, title, body) {
  return v_flex()
    .id(`${v.key}-sheet`)
    .w_full()
    .max_w(720)
    .rounded(12)
    .border_1()
    .border_color(t.line)
    .bg(t.popover ?? t.surface)
    .shadow_lg()
    .overflow_hidden()
    .track_focus(v.sheetFocus)
    .on_key_down((e, cx) => sheetKey(v, e, cx))
    .child(
      h_flex()
        .w_full()
        .h(36)
        .px(12)
        .gap(8)
        .items_center()
        .border_b(1)
        .border_color(t.line)
        .text_size(SIZE.small)
        .child(
          div().flex_1().font_medium().text_color(t.foreground).child(title)
        )
        .child(div().text_size(SIZE.tiny).text_color(t.dim).child('esc'))
        .child(
          iconButton(`${v.key}-sheet-x`, 'x', t, (_e, cx) => close(v, cx), {
            size: 22,
            glyph: 12,
          })
        )
    )
    .child(
      div()
        .id(`${v.key}-sheet-body`)
        .w_full()
        .max_h(Math.max(180, Math.round((v.size.height || 700) * 0.66)))
        .overflow_y_scrollbar()
        .child(body)
    );
}

function quiet(t, text) {
  return div().p(16).text_size(SIZE.small).text_color(t.dim).child(text);
}

// -- earlier conversations -----------------------------------------------------------------------

function resumeSheet(v, t) {
  const s = v.session.state;
  const list = v.sessions;
  if (list === null) return quiet(t, 'Reading sessions…');
  if (!list.length) return quiet(t, 'No earlier conversations in this folder.');
  return v_flex()
    .w_full()
    .children(
      list.map((item, index) => {
        const current = item.id === s.session.id;
        return h_flex()
          .id(`${v.key}-session-${index}`)
          .w_full()
          .min_h(44)
          .px(12)
          .py(6)
          .gap(10)
          .items_center()
          .cursor_pointer()
          .border_b(1)
          .border_color(alpha(t.line, 0.5))
          .when(index === v.sheetPick, el => el.bg(t.selected))
          .hover(st => st.bg(t.hover))
          .on_click((_e, cx) =>
            cx.spawn(async cx => v.resumeSession(item.id, cx))
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(1)
              .child(
                div()
                  .truncate()
                  .text_size(SIZE.small)
                  .text_color(t.foreground)
                  .child(
                    oneLine(
                      item.title || item.first || item.last || item.id,
                      160
                    )
                  )
              )
              .child(
                div()
                  .truncate()
                  .text_size(SIZE.tiny)
                  .text_color(t.dim)
                  .child(
                    [
                      item.title && item.first ? oneLine(item.first, 90) : null,
                      item.branch && item.branch !== 'HEAD'
                        ? item.branch
                        : null,
                      `${item.turns ?? 0} ${item.turns === 1 ? 'prompt' : 'prompts'}`,
                      bytes(item.size),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  )
              )
          )
          .when(current, el =>
            el.child(
              div()
                .flex_none()
                .px(6)
                .h(18)
                .flex()
                .items_center()
                .rounded(4)
                .bg(alpha(t.accent, 0.15))
                .text_size(SIZE.tiny)
                .text_color(t.accent)
                .child('open here')
            )
          )
          .child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.muted)
              .child(ago(item.mtime))
          );
      })
    );
}

// -- the session's facts -------------------------------------------------------------------------

function factRows(v, t, facts) {
  return v_flex()
    .w_full()
    .p(12)
    .gap(4)
    .children(
      facts
        .filter(([, value]) => value)
        .map(([name, value], index) =>
          h_flex()
            .id(`${v.key}-fact-${index}`)
            .w_full()
            .gap(12)
            .items_start()
            .text_size(SIZE.small)
            .child(div().w(110).flex_none().text_color(t.dim).child(name))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .text_color(t.foreground)
                .child(String(value))
            )
        )
    );
}

function statusSheet(v, t) {
  const s = v.session.state;
  const u = s.usage;
  const mcp = (s.session.mcp ?? [])
    .map(m => `${m.name} (${m.status})`)
    .join(', ');
  return factRows(v, t, [
    ['Session', s.session.id ?? 'not started'],
    ['Folder', s.session.cwd ?? v.p.cwd ?? ''],
    ['Machine', v.p.machine ?? 'this computer'],
    ['Model', s.session.model ?? ''],
    ['Mode', MODES[s.session.mode]?.label ?? s.session.mode ?? ''],
    ['Output style', s.session.outputStyle ?? ''],
    ['Claude Code', s.session.version ?? ''],
    ['Cost', cost(u.cost)],
    [
      'Context',
      u.window ? `${tokens(u.context)} of ${tokens(u.window)} tokens` : '',
    ],
    ['Tools', String(s.session.tools?.length ?? 0)],
    ['Skills', String(s.session.skills?.length ?? 0)],
    ['Agents', (s.session.agents ?? []).join(', ')],
    ['Plugins', (s.session.plugins ?? []).map(p => p.name).join(', ')],
    ['MCP servers', mcp],
    [
      'Background',
      (s.background ?? [])
        .map(task => task.description ?? task.task_type ?? task.task_id)
        .join(' · '),
    ],
    ['Daemon', `mc-${v.slot} (hc read mc-${v.slot})`],
    [
      'Link',
      `${v.session.link}${v.session.error ? `: ${v.session.error}` : ''}${v.session.phase ? ` (${v.session.phase})` : ''}`,
    ],
  ]);
}

// -- background work -----------------------------------------------------------------------------

const TASK_KINDS = {
  local_bash: ['terminal', 'shell'],
  local_agent: ['bot', 'agent'],
  local_workflow: ['layers', 'workflow'],
  mcp_task: ['plug', 'MCP'],
  monitor: ['eye', 'monitor'],
};

// Live background tasks first, then the ones that ended in this session, newest first.
export function taskList(state) {
  const live = (state.background ?? []).map(b => ({
    ...(state.tasks.get(b.task_id) ?? {}),
    id: b.task_id,
    description: b.description ?? state.tasks.get(b.task_id)?.description,
    kind: b.task_type ?? state.tasks.get(b.task_id)?.kind ?? null,
    agent: b.subagent_type ?? null,
    live: true,
  }));
  const seen = new Set(live.map(x => x.id));
  const ended = [...state.tasks.values()]
    .filter(
      x =>
        x.id &&
        x.background &&
        !seen.has(x.id) &&
        x.status &&
        x.status !== 'running' &&
        x.status !== 'pending'
    )
    .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
    .slice(0, 12)
    .map(x => ({ ...x, live: false }));
  return [...live, ...ended];
}

function tasksSheet(v, t) {
  const list = taskList(v.session.state);
  if (!list.length)
    return quiet(
      t,
      'Nothing runs in the background. Commands and agents Claude starts in the background show here.'
    );
  return v_flex()
    .w_full()
    .children(
      list.map((task, index) => {
        const [glyph, kind] = TASK_KINDS[task.kind] ?? ['layers', task.kind];
        const open = v.taskOpen === task.id;
        const out = v.taskOut.get(task.id) ?? null;
        const shell = task.kind !== 'local_agent';
        const state = task.live
          ? `running ${duration(Date.now() - (task.startedAt ?? Date.now()))}`
          : task.status === 'completed'
            ? 'finished'
            : (task.status ?? 'ended');
        const tone = task.live
          ? t.accent
          : task.status === 'completed'
            ? t.ok
            : t.bad;
        const detail = [
          task.agent ?? kind,
          task.usage?.tool_uses ? `${task.usage.tool_uses} tool uses` : null,
          task.usage?.total_tokens
            ? `${tokens(task.usage.total_tokens)} tokens`
            : null,
          task.live && task.last ? `now: ${task.last}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const body = shell
          ? out === null
            ? 'Reading…'
            : out.error
              ? out.error
              : stripAnsi(out.text ?? '').trimEnd() || '(no output yet)'
          : (task.report ?? task.summary ?? '(no report yet)');
        return v_flex()
          .id(`${v.key}-task-${index}`)
          .w_full()
          .border_b(1)
          .border_color(alpha(t.line, 0.5))
          .child(
            h_flex()
              .w_full()
              .min_h(44)
              .px(12)
              .py(6)
              .gap(10)
              .items_center()
              .child(icon(glyph, 14, tone))
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(1)
                  .child(
                    div()
                      .truncate()
                      .text_size(SIZE.small)
                      .text_color(t.foreground)
                      .child(oneLine(task.description ?? task.id, 140))
                  )
                  .child(
                    div()
                      .truncate()
                      .text_size(SIZE.tiny)
                      .text_color(t.dim)
                      .child(detail)
                  )
              )
              .child(
                div()
                  .flex_none()
                  .text_size(SIZE.tiny)
                  .text_color(tone)
                  .child(state)
              )
              .child(
                textButton(
                  `${v.key}-task-out-${index}`,
                  shell ? 'Output' : 'Report',
                  t,
                  (_e, cx) => v.toggleTask(task.id, cx),
                  { active: open }
                )
              )
              .when(task.live, el =>
                el.child(
                  textButton(
                    `${v.key}-task-stop-${index}`,
                    'Stop',
                    t,
                    (_e, cx) => cx.spawn(async cx => v.stopTask(task.id, cx)),
                    { tone: t.bad }
                  )
                )
              )
          )
          .when(open, el =>
            el.child(
              div()
                .w_full()
                .px(12)
                .pb(10)
                .child(
                  div()
                    .id(`${v.key}-task-text-${index}`)
                    .w_full()
                    .max_h(260)
                    .overflow_y_scrollbar()
                    .rounded(6)
                    .border_1()
                    .border_color(t.line)
                    .bg(t.codeBg)
                    .px(10)
                    .py(8)
                    .child(
                      shell
                        ? div()
                            .font_family(v.font)
                            .text_size(SIZE.code - 0.5)
                            .line_height('17px')
                            .text_color(out?.error ? t.bad : t.muted)
                            .child(lastLines(body, task.live ? 14 : 200))
                        : div()
                            .text_size(SIZE.small)
                            .child(
                              TextView.markdown(
                                `${v.key}-task-md-${index}`,
                                body
                              ).selectable()
                            )
                    )
                )
                .when(Boolean(shell && out?.truncated), el2 =>
                  el2.child(
                    div()
                      .pt(4)
                      .text_size(SIZE.tiny)
                      .text_color(t.dim)
                      .child(
                        `The end of ${bytes(out.total)} of output is shown.`
                      )
                  )
                )
            )
          );
      })
    );
}

function lastLines(text, n) {
  const lines = String(text).split('\n');
  return lines.length > n ? lines.slice(-n).join('\n') : String(text);
}

// -- usage ---------------------------------------------------------------------------------------

const LIMITS = [
  ['five_hour', 'This 5 hour window'],
  ['seven_day', 'This week'],
  ['seven_day_opus', 'This week, Opus'],
  ['seven_day_sonnet', 'This week, Sonnet'],
  ['seven_day_oauth_apps', 'This week, apps'],
];

function until(iso) {
  const at = Date.parse(iso ?? '');
  if (!Number.isFinite(at)) return '';
  const ms = at - Date.now();
  if (ms <= 0) return 'resets now';
  return `resets in ${duration(ms)}`;
}

function meter(v, t, key, label, used, note) {
  const share = Math.max(0, Math.min(1, (used ?? 0) / 100));
  const tone = share > 0.9 ? t.bad : share > 0.7 ? t.warn : t.accent;
  const width = 260;
  return h_flex()
    .id(`${v.key}-limit-${key}`)
    .w_full()
    .gap(12)
    .items_center()
    .text_size(SIZE.small)
    .child(div().w(150).flex_none().text_color(t.foreground).child(label))
    .child(
      div()
        .w(width)
        .h(6)
        .flex_none()
        .rounded(3)
        .bg(t.selected)
        .child(
          div()
            .h(6)
            .rounded(3)
            .w(Math.max(used ? 3 : 0, Math.round(width * share)))
            .bg(tone)
        )
    )
    .child(
      div()
        .w(40)
        .flex_none()
        .text_color(tone)
        .child(
          used === null || used === undefined ? '' : `${Math.round(used)}%`
        )
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child(note ?? '')
    );
}

function usageSheet(v, t) {
  const info = v.usageInfo;
  if (!info) return quiet(t, 'Reading usage…');
  if (info.error) return quiet(t, `Usage is not available: ${info.error}`);
  const session = info.session ?? {};
  const models = Object.entries(session.model_usage ?? {});
  const table = [
    '| Model | In | Out | Thinking | Cache read | Cache write | Cost |',
    '|---|--:|--:|--:|--:|--:|--:|',
    ...models.map(
      ([name, m]) =>
        `| ${m.canonicalModel ?? name} | ${tokens(m.inputTokens ?? 0)} | ${tokens(m.outputTokens ?? 0)} | ${tokens(m.thinkingTokens ?? 0)} | ${tokens(m.cacheReadInputTokens ?? 0)} | ${tokens(m.cacheCreationInputTokens ?? 0)} | ${cost(m.costUSD ?? 0)} |`
    ),
  ].join('\n');
  const limits = info.rate_limits ?? null;
  const bars = [];
  if (limits) {
    for (const [key, label] of LIMITS) {
      const w = limits[key];
      if (w && w.utilization !== null && w.utilization !== undefined)
        bars.push(meter(v, t, key, label, w.utilization, until(w.resets_at)));
    }
    (limits.model_scoped ?? []).forEach((w, index) => {
      if (w.utilization !== null && w.utilization !== undefined)
        bars.push(
          meter(
            v,
            t,
            `m${index}`,
            `This week, ${w.display_name}`,
            w.utilization,
            until(w.resets_at)
          )
        );
    });
    const extra = limits.extra_usage;
    if (extra?.is_enabled)
      bars.push(
        meter(
          v,
          t,
          'extra',
          'Extra usage',
          extra.utilization,
          extra.monthly_limit
            ? `${extra.used_credits ?? 0} of ${extra.monthly_limit} ${extra.currency ?? ''}`
            : ''
        )
      );
  }
  const live = v.session.state.rateLimit ?? null;
  return v_flex()
    .w_full()
    .child(
      factRows(v, t, [
        ['Cost', cost(session.total_cost_usd ?? 0)],
        ['Claude worked', duration(session.total_api_duration_ms ?? 0)],
        ['Session open', duration(session.total_duration_ms ?? 0)],
        [
          'Lines changed',
          session.total_lines_added || session.total_lines_removed
            ? `+${session.total_lines_added ?? 0}  −${session.total_lines_removed ?? 0}`
            : '',
        ],
        ['Plan', info.subscription_type ?? ''],
      ])
    )
    .when(models.length > 0, el =>
      el.child(
        div()
          .px(12)
          .pb(8)
          .text_size(SIZE.small)
          .child(TextView.markdown(`${v.key}-usage-models`, table))
      )
    )
    .child(
      v_flex()
        .w_full()
        .px(12)
        .pb(12)
        .gap(8)
        .child(
          div()
            .pt(4)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(
              bars.length
                ? 'Plan limits'
                : info.rate_limits_available
                  ? 'Plan limits: nothing reported yet.'
                  : 'Plan limits do not apply to this session (API key, Bedrock or Vertex).'
            )
        )
        .children(bars)
        .when(Boolean(live?.status && live.status !== 'allowed'), el =>
          el.child(
            div()
              .text_size(SIZE.tiny)
              .text_color(live.status === 'rejected' ? t.bad : t.warn)
              .child(
                `${live.status === 'rejected' ? 'Limit reached' : 'Close to a limit'}${live.rateLimitType ? ` (${String(live.rateLimitType).replace(/_/g, ' ')})` : ''}${live.resetsAt ? `, ${until(new Date(live.resetsAt * 1000).toISOString())}` : ''}`
              )
          )
        )
    );
}

// -- what fills the context ----------------------------------------------------------------------

function contextSheet(v, t) {
  const info = v.contextInfo;
  if (!info) return quiet(t, 'Measuring the context…');
  if (info.error) return quiet(t, `Context is not available: ${info.error}`);
  const max = info.maxTokens || 1;
  const used = (info.categories ?? []).filter(
    c => c.kind === 'used' && c.tokens > 0
  );
  const later = (info.categories ?? []).filter(
    c => c.kind === 'deferred' && c.tokens > 0
  );
  const width = 300;
  const row = (c, index, dim) => {
    const share = Math.min(1, c.tokens / max);
    return h_flex()
      .id(`${v.key}-ctx-${dim ? 'd' : 'u'}${index}`)
      .w_full()
      .gap(12)
      .items_center()
      .text_size(SIZE.small)
      .child(
        div()
          .w(190)
          .flex_none()
          .truncate()
          .text_color(dim ? t.dim : t.foreground)
          .child(c.name)
      )
      .child(
        div()
          .w(width)
          .h(6)
          .flex_none()
          .rounded(3)
          .bg(dim ? alpha(t.selected, 0.5) : t.selected)
          .child(
            div()
              .h(6)
              .rounded(3)
              .w(Math.max(2, Math.round(width * share)))
              .bg(dim ? t.dim : t.accent)
          )
      )
      .child(
        div()
          .w(56)
          .flex_none()
          .text_color(dim ? t.dim : t.muted)
          .child(tokens(c.tokens))
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .child(dim ? '' : `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`)
      );
  };
  const share = Math.min(1, (info.totalTokens ?? 0) / max);
  const files = info.memoryFiles ?? [];
  return v_flex()
    .w_full()
    .p(12)
    .gap(6)
    .child(
      h_flex()
        .w_full()
        .gap(10)
        .items_center()
        .pb(4)
        .child(
          div()
            .text_size(SIZE.text)
            .font_medium()
            .text_color(
              share > 0.85 ? t.bad : share > 0.7 ? t.warn : t.foreground
            )
            .child(
              `${tokens(info.totalTokens ?? 0)} of ${tokens(max)} tokens (${Math.round(share * 100)}%)`
            )
        )
        .child(
          div()
            .flex_1()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(
              [
                info.model,
                info.isAutoCompactEnabled && info.autoCompactThreshold
                  ? `compacts by itself at ${tokens(info.autoCompactThreshold)}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')
            )
        )
    )
    .children(used.map((c, index) => row(c, index, false)))
    .when(later.length > 0, el =>
      el
        .child(
          div()
            .pt(8)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Loaded only when needed (not counted)')
        )
        .children(later.map((c, index) => row(c, index, true)))
    )
    .when(files.length > 0, el =>
      el
        .child(
          div()
            .pt(8)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Memory files')
        )
        .children(
          files.map((f, index) =>
            h_flex()
              .id(`${v.key}-ctx-f${index}`)
              .w_full()
              .gap(12)
              .text_size(SIZE.small)
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .font_family(v.font)
                  .text_size(SIZE.code - 0.5)
                  .text_color(t.muted)
                  .child(f.path ?? '')
              )
              .child(
                div()
                  .flex_none()
                  .text_color(t.dim)
                  .child(`${f.type ?? ''} · ${tokens(f.tokens ?? 0)}`)
              )
          )
        )
    );
}

// -- keys and commands ---------------------------------------------------------------------------

function helpSheet(v) {
  const help = [
    '| Key | Does |',
    '|---|---|',
    '| Enter | send |',
    '| Shift+Enter | new line |',
    '| Esc | stop Claude, or answer a prompt with no |',
    '| Shift+Tab | next permission mode |',
    '| ↑ ↓ | prompts typed before (empty box), or move in a list |',
    "| Tab | complete the list's pick |",
    '| / | commands and skills |',
    '| @ | files of the folder |',
    '| ! | (first character) a shell command |',
    '| Cmd+V, drop | attach pictures and files |',
    '| 1 2 3 | answer a prompt |',
    '',
    "**This pane's own commands**",
    '',
    ...LOCAL.map(
      c => `- \`/${c.name}${c.hint ? ` ${c.hint}` : ''}\` ${c.description}`
    ),
    '',
    'Everything else that starts with `/` goes to Claude Code as typed.',
  ].join('\n');
  return div()
    .p(12)
    .text_size(SIZE.small)
    .child(TextView.markdown(`${v.key}-help`, help));
}

export function sheetView(v, t) {
  const body =
    v.sheet === 'resume'
      ? resumeSheet(v, t)
      : v.sheet === 'status'
        ? statusSheet(v, t)
        : v.sheet === 'tasks'
          ? tasksSheet(v, t)
          : v.sheet === 'usage'
            ? usageSheet(v, t)
            : v.sheet === 'context'
              ? contextSheet(v, t)
              : helpSheet(v);
  return frame(v, t, SHEETS[v.sheet] ?? '', body);
}

export function sheetKey(v, e, cx) {
  if (e.key === 'escape') {
    cx.stop_propagation();
    return close(v, cx);
  }
  if (v.sheet !== 'resume' || !v.sessions?.length) return;
  if (e.key === 'down' || e.key === 'up') {
    const n = v.sessions.length;
    v.sheetPick = (v.sheetPick + (e.key === 'down' ? 1 : -1) + n) % n;
    cx.stop_propagation();
    cx.notify();
  } else if (e.key === 'enter') {
    const item = v.sessions[v.sheetPick];
    cx.stop_propagation();
    if (item) cx.spawn(async cx => v.resumeSession(item.id, cx));
  }
}
