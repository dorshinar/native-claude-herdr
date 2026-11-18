import { h_flex, v_flex, TextView } from 'gpui-base';
// The prompts Claude is blocked on, drawn above the box: a permission request, questions
// (AskUserQuestion), a plan to approve (ExitPlanMode), an MCP server asking for input.
// Each has numbered choices; the keys work while the card has the keyboard, and whatever
// is typed in the box below goes with the answer (a reason for a "no", a free answer).
import { div } from 'gpui-kit';

import { highlight, languageOf, tokenColor } from './highlight.js';
import { describe, diffLines, mcpName } from './tools.js';
import { SIZE, alpha, icon, oneLine, shortPath } from './ui.js';

const strip = text => String(text ?? '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

// What "don't ask again" would do, in words.
function suggestionLabel(suggestions) {
  const parts = [];
  let where = null;
  for (const s of suggestions ?? []) {
    if (s.type === 'addRules' && s.behavior === 'allow') {
      for (const rule of s.rules ?? [])
        parts.push(
          rule.ruleContent
            ? `${rule.toolName}(${rule.ruleContent})`
            : rule.toolName
        );
    } else if (s.type === 'setMode')
      parts.push(s.mode === 'acceptEdits' ? 'all edits' : `mode ${s.mode}`);
    else if (s.type === 'addDirectories')
      for (const dir of s.directories ?? []) parts.push(`files in ${dir}`);
    else continue;
    where ??= s.destination;
  }
  if (!parts.length) return null;
  const scope =
    where === 'session'
      ? 'this session'
      : where === 'userSettings'
        ? 'everywhere'
        : where === 'projectSettings'
          ? 'in this project'
          : 'in this project (local)';
  return { what: parts.join(', '), scope };
}

// The choices of an ask, in order: [{ key, label, detail, tone }].
export function choicesOf(ask) {
  const req = ask.request ?? {};
  if (ask.kind === 'permission') {
    const out = [{ key: 'allow', label: 'Allow once', tone: 'ok' }];
    const always = suggestionLabel(req.permission_suggestions);
    if (always)
      out.push({
        key: 'always',
        label: 'Always allow',
        detail: `${always.what} · ${always.scope}`,
        tone: 'ok',
      });
    out.push({ key: 'deny', label: 'Deny', detail: 'esc', tone: 'bad' });
    return out;
  }
  if (ask.kind === 'plan') {
    return [
      {
        key: 'accept-edits',
        label: 'Approve',
        detail: 'and accept edits without asking',
        tone: 'ok',
      },
      {
        key: 'approve',
        label: 'Approve',
        detail: 'and ask before each edit',
        tone: 'ok',
      },
      { key: 'deny', label: 'Keep planning', detail: 'esc', tone: 'bad' },
    ];
  }
  if (ask.kind === 'question') return [];
  return [
    { key: 'allow', label: 'Accept', tone: 'ok' },
    { key: 'deny', label: 'Decline', detail: 'esc', tone: 'bad' },
  ];
}

// The answer to send for a choice: the control response's payload.
export function responseFor(ask, key, text) {
  const req = ask.request ?? {};
  const said = String(text ?? '').trim();
  if (ask.kind === 'permission' || ask.kind === 'plan') {
    if (key === 'deny') {
      const what =
        ask.kind === 'plan'
          ? 'The user wants to keep planning'
          : "The user doesn't want to proceed with this tool use. The tool use was rejected";
      return {
        behavior: 'deny',
        message: said
          ? `${what}. The user said:\n${said}`
          : `${what} (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.`,
        feedback: said || null,
      };
    }
    const out = { behavior: 'allow', updatedInput: req.input ?? {} };
    if (key === 'always' && req.permission_suggestions?.length)
      out.updatedPermissions = req.permission_suggestions;
    if (key === 'accept-edits')
      out.updatedPermissions = [
        { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
      ];
    if (key === 'approve')
      out.updatedPermissions = [
        { type: 'setMode', mode: 'default', destination: 'session' },
      ];
    return out;
  }
  if (ask.kind === 'elicitation')
    return key === 'deny'
      ? { action: 'decline' }
      : { action: 'accept', content: said ? { value: said } : {} };
  return key === 'deny'
    ? { behavior: 'deny', message: said || 'The user declined.' }
    : { behavior: 'allow', updatedInput: req.input ?? {} };
}

// The answers of a question card, as AskUserQuestion wants them.
export function questionResponse(ask, picked, other) {
  const req = ask.request ?? {};
  const questions = req.input?.questions ?? [];
  const answers = {};
  questions.forEach((q, index) => {
    const chosen = picked.get(index) ?? [];
    const labels = chosen.map(i => q.options?.[i]?.label).filter(Boolean);
    const free = (other.get(index) ?? '').trim();
    if (free) labels.push(free);
    if (labels.length) answers[q.question] = labels.join(', ');
  });
  return { behavior: 'allow', updatedInput: { ...(req.input ?? {}), answers } };
}

export function questionsAnswered(ask, picked, other) {
  const questions = ask.request?.input?.questions ?? [];
  return questions.every(
    (_, index) =>
      (picked.get(index) ?? []).length > 0 || (other.get(index) ?? '').trim()
  );
}

// -- drawing ------------------------------------------------------------------------------------

function codeBox(v, text, lang) {
  const t = v.t;
  const lines = highlight(String(text ?? ''), lang).slice(0, 24);
  return v_flex()
    .w_full()
    .px(10)
    .py(8)
    .rounded(8)
    .bg(t.background)
    .border_1()
    .border_color(t.line)
    .font_family(v.font)
    .text_size(SIZE.code)
    .line_height('19px')
    .children(
      lines.map(runs =>
        h_flex()
          .w_full()
          .min_h(19)
          .flex_wrap()
          .children(
            runs.length
              ? runs.map(([run, kind]) => {
                  const el = div().child(run.replace(/\t/g, '  '));
                  return kind ? el.text_color(tokenColor(kind, t)) : el;
                })
              : [div().child(' ')]
          )
      )
    );
}

function diffBox(v, req) {
  const t = v.t;
  const lines = diffLines({
    name: req.tool_name,
    input: req.input ?? {},
    result: null,
  }).slice(0, 18);
  if (!lines.length) return null;
  return v_flex()
    .w_full()
    .py(4)
    .rounded(8)
    .bg(t.background)
    .border_1()
    .border_color(t.line)
    .font_family(v.font)
    .text_size(SIZE.code)
    .line_height('19px')
    .children(
      lines.map(line =>
        h_flex()
          .w_full()
          .min_h(19)
          .px(8)
          .gap(6)
          .when(line.type === 'add', el => el.bg(alpha(t.ok, 0.13)))
          .when(line.type === 'del', el => el.bg(alpha(t.bad, 0.13)))
          .child(
            div()
              .w(10)
              .flex_none()
              .text_color(
                line.type === 'add' ? t.ok : line.type === 'del' ? t.bad : t.dim
              )
              .child(
                line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' '
              )
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .child(
                line.type === 'gap'
                  ? '⋯'
                  : line.text.replace(/\t/g, '  ') || ' '
              )
          )
      )
    );
}

function permissionBody(v, ask) {
  const t = v.t;
  const req = ask.request ?? {};
  const input = req.input ?? {};
  const name = req.tool_name ?? 'tool';
  const mcp = mcpName(name);
  let title = `Allow ${req.display_name ?? name}?`;
  let body = null;
  if (name === 'Bash') {
    title = 'Run this command?';
    body = codeBox(v, input.command ?? '', 'sh');
  } else if (
    name === 'Edit' ||
    name === 'MultiEdit' ||
    name === 'Write' ||
    name === 'NotebookEdit'
  ) {
    const path = input.file_path ?? input.notebook_path ?? '';
    title = `${name === 'Write' ? 'Write' : 'Edit'} ${shortPath(path, v.cwd)}?`;
    body =
      diffBox(v, req) ??
      codeBox(v, input.content ?? input.new_source ?? '', languageOf(path));
  } else if (name === 'WebFetch') {
    title = 'Fetch this page?';
    body = codeBox(v, input.url ?? '', '');
  } else if (name === 'WebSearch') {
    title = 'Search the web?';
    body = codeBox(v, input.query ?? '', '');
  } else if (name === 'Read') {
    title = `Read ${shortPath(input.file_path ?? '', v.cwd)}?`;
  } else if (mcp) {
    title = `Use ${mcp.tool.replace(/[_-]+/g, ' ')} (${mcp.server})?`;
    body = codeBox(v, JSON.stringify(input, null, 2), 'json');
  } else {
    const d = describe({ name, input, result: null, state: 'asking' }, v.cwd);
    title = `Allow ${d.title}?`;
    body = Object.keys(input).length
      ? codeBox(v, JSON.stringify(input, null, 2), 'json')
      : null;
  }
  const why = strip(req.decision_reason);
  const described = name === 'Bash' ? input.description : null;
  return {
    title,
    glyph: 'shield',
    color: t.blocked ?? t.warn,
    parts: [
      described
        ? div().text_size(SIZE.small).text_color(t.muted).child(described)
        : null,
      body,
      why && why !== 'This command requires approval'
        ? div().text_size(SIZE.tiny).text_color(t.dim).child(why)
        : null,
      req.blocked_path
        ? div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(`Outside the working folder: ${req.blocked_path}`)
        : null,
    ].filter(Boolean),
  };
}

function choiceButton(v, ask, choice, index, picked) {
  const t = v.t;
  const color = choice.tone === 'bad' ? t.bad : t.ok;
  return h_flex()
    .id(`${v.key}-ask-${ask.id}-${choice.key}`)
    .h(30)
    .px(10)
    .gap(8)
    .items_center()
    .rounded(8)
    .cursor_pointer()
    .text_size(SIZE.small)
    .border_1()
    .border_color(picked ? alpha(color, 0.7) : t.line)
    .bg(picked ? alpha(color, 0.12) : t.background)
    .hover(s => s.bg(alpha(color, 0.14)).border_color(alpha(color, 0.6)))
    .on_click((_e, cx) => v.answerAsk(ask, choice.key, cx))
    .child(
      div()
        .w(16)
        .h(16)
        .flex()
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(4)
        .bg(t.selected)
        .text_size(SIZE.tiny)
        .text_color(t.muted)
        .font_family(v.font)
        .child(String(index + 1))
    )
    .child(
      div()
        .flex_none()
        .font_medium()
        .text_color(t.foreground)
        .child(choice.label)
    )
    .when(Boolean(choice.detail), el =>
      el.child(
        div()
          .flex_none()
          .max_w(360)
          .truncate()
          .text_color(t.dim)
          .text_size(SIZE.tiny)
          .child(choice.detail)
      )
    );
}

function frame(v, ask, { title, glyph, color }, children) {
  const t = v.t;
  return v_flex()
    .id(`${v.key}-ask-${ask.id}`)
    .w_full()
    .px(12)
    .py(10)
    .gap(8)
    .rounded(12)
    .border_1()
    .border_color(alpha(color, 0.55))
    .bg(alpha(color, 0.06))
    .child(
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        .child(icon(glyph, 14, color))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(SIZE.text)
            .font_medium()
            .text_color(t.foreground)
            .child(title)
        )
        .when(v.session.state.asks.length > 1, el =>
          el.child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(`1 of ${v.session.state.asks.length}`)
          )
        )
    )
    .children(children);
}

function questionCard(v, ask) {
  const t = v.t;
  const questions = ask.request?.input?.questions ?? [];
  const st = v.askState(ask);
  const done = questionsAnswered(ask, st.picked, st.other);
  let number = 0;
  const blocks = questions.map((q, qi) => {
    const chosen = st.picked.get(qi) ?? [];
    return v_flex()
      .id(`${v.key}-q-${ask.id}-${qi}`)
      .w_full()
      .gap(4)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .when(Boolean(q.header), el =>
            el.child(
              div()
                .flex_none()
                .px(6)
                .h(18)
                .flex()
                .items_center()
                .rounded(4)
                .bg(t.selected)
                .text_size(SIZE.tiny)
                .text_color(t.muted)
                .child(q.header)
            )
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(SIZE.small)
              .font_medium()
              .text_color(t.foreground)
              .child(q.question)
          )
          .when(Boolean(q.multiSelect), el =>
            el.child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child('pick any')
            )
          )
      )
      .children(
        (q.options ?? []).map((option, oi) => {
          const on = chosen.includes(oi);
          number += 1;
          const n = number;
          return h_flex()
            .id(`${v.key}-q-${ask.id}-${qi}-${oi}`)
            .w_full()
            .min_h(30)
            .px(8)
            .py(4)
            .gap(8)
            .items_center()
            .rounded(8)
            .cursor_pointer()
            .text_size(SIZE.small)
            .border_1()
            .border_color(on ? alpha(t.accent, 0.7) : t.line)
            .bg(on ? alpha(t.accent, 0.1) : t.background)
            .hover(s => s.bg(alpha(t.accent, 0.08)))
            .on_click((_e, cx) => v.pickOption(ask, qi, oi, cx))
            .child(
              div()
                .w(16)
                .h(16)
                .flex()
                .flex_none()
                .items_center()
                .justify_center()
                .rounded(4)
                .bg(t.selected)
                .text_size(SIZE.tiny)
                .text_color(t.muted)
                .font_family(v.font)
                .child(n <= 9 ? String(n) : '')
            )
            .child(
              icon(
                q.multiSelect
                  ? on
                    ? 'square-check'
                    : 'square'
                  : on
                    ? 'circle-dot'
                    : 'circle',
                13,
                on ? t.accent : t.dim
              )
            )
            .child(
              div()
                .flex_none()
                .max_w(280)
                .truncate()
                .font_medium()
                .text_color(t.foreground)
                .child(option.label)
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(option.description ?? '')
            );
        })
      )
      .when(Boolean((st.other.get(qi) ?? '').trim()), el =>
        el.child(
          div()
            .pl(8)
            .text_size(SIZE.small)
            .text_color(t.accent)
            .child(`Other: ${st.other.get(qi)}`)
        )
      );
  });
  const submit = h_flex()
    .id(`${v.key}-ask-${ask.id}-submit`)
    .h(30)
    .px(12)
    .gap(6)
    .items_center()
    .rounded(8)
    .cursor_pointer()
    .text_size(SIZE.small)
    .font_medium()
    .bg(done ? t.accent : t.selected)
    .text_color(done ? (t.accent_foreground ?? t.background) : t.dim)
    .on_click((_e, cx) => v.submitQuestions(ask, cx))
    .child(div().child('Answer'))
    .child(div().text_size(SIZE.tiny).opacity(0.7).child('↵'));
  const skip = h_flex()
    .id(`${v.key}-ask-${ask.id}-skip`)
    .h(30)
    .px(10)
    .items_center()
    .rounded(8)
    .cursor_pointer()
    .text_size(SIZE.small)
    .text_color(t.muted)
    .hover(s => s.bg(t.hover))
    .on_click((_e, cx) => v.answerAsk(ask, 'deny', cx))
    .child(div().child('Skip (esc)'));
  return frame(
    v,
    ask,
    {
      title:
        questions.length === 1
          ? 'Claude has a question'
          : `Claude has ${questions.length} questions`,
      glyph: 'help',
      color: t.accent,
    },
    [
      ...blocks,
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        .child(submit)
        .child(skip)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Type in the box below for an answer of your own')
        ),
    ]
  );
}

function planCard(v, ask) {
  const t = v.t;
  const plan = ask.request?.input?.plan ?? '';
  const choices = choicesOf(ask);
  const st = v.askState(ask);
  return frame(
    v,
    ask,
    {
      title: 'Ready to code? Here is the plan',
      glyph: 'map',
      color: t.cyan ?? t.accent,
    },
    [
      div()
        .id(`${v.key}-plan-${ask.id}`)
        .w_full()
        .max_h(Math.max(160, Math.round((v.size.height || 700) * 0.4)))
        .overflow_y_scrollbar()
        .px(10)
        .py(6)
        .rounded(8)
        .bg(t.background)
        .border_1()
        .border_color(t.line)
        .child(
          div()
            .text_size(SIZE.text)
            .when(Boolean(v.prose), el => el.font_family(v.prose))
            .child(
              TextView.markdown(`${v.key}-plan-md-${ask.id}`, plan).selectable()
            )
        ),
      h_flex()
        .w_full()
        .gap(8)
        .flex_wrap()
        .children(
          choices.map((choice, index) =>
            choiceButton(v, ask, choice, index, st.cursor === index)
          )
        ),
    ]
  );
}

export function askCard(v, ask) {
  const t = v.t;
  if (ask.kind === 'question') return questionCard(v, ask);
  if (ask.kind === 'plan') return planCard(v, ask);
  const st = v.askState(ask);
  const choices = choicesOf(ask);
  if (ask.kind === 'permission') {
    const body = permissionBody(v, ask);
    return frame(v, ask, body, [
      ...body.parts,
      h_flex()
        .w_full()
        .gap(8)
        .flex_wrap()
        .children(
          choices.map((choice, index) =>
            choiceButton(v, ask, choice, index, st.cursor === index)
          )
        ),
    ]);
  }
  const req = ask.request ?? {};
  const title =
    ask.kind === 'elicitation'
      ? `${req.mcp_server_name ?? 'A server'} asks for input`
      : `Claude Code asks: ${req.subtype ?? ask.kind}`;
  return frame(
    v,
    ask,
    { title, glyph: 'plug', color: t.accent },
    [
      div()
        .text_size(SIZE.small)
        .text_color(t.muted)
        .child(oneLine(req.message ?? req.prompt ?? JSON.stringify(req), 600)),
      req.url
        ? div()
            .id(`${v.key}-ask-url-${ask.id}`)
            .text_size(SIZE.small)
            .text_color(t.accent)
            .cursor_pointer()
            .on_click((_e, cx) => v.openLink(req.url, cx))
            .child(req.url)
        : null,
      h_flex()
        .w_full()
        .gap(8)
        .children(
          choices.map((choice, index) =>
            choiceButton(v, ask, choice, index, st.cursor === index)
          )
        ),
    ].filter(Boolean)
  );
}
