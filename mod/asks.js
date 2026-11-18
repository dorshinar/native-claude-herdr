import { h_flex, v_flex, Input, TextView } from 'gpui-base';
// The prompts Claude is blocked on, drawn above the box: a permission request, questions
// (AskUserQuestion), a plan to approve (ExitPlanMode), an MCP server asking for input.
// Each has numbered choices; the keys work while the card has the keyboard, and whatever
// is typed in the box below goes with the answer (a reason for a "no", a free answer).
import { div } from 'gpui-kit';

import { highlight, languageOf, tokenColor } from './highlight.js';
import { describe, diffLines, mcpName } from './tools.js';
import {
  SIZE,
  alpha,
  icon,
  oneLine,
  shortPath,
  prose,
} from './ui.js';

const strip = text => String(text ?? '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

// The suggestions "always allow" can say in words: only these are sent with it. One the
// card cannot describe (a deny rule, a rule removed) is not something to agree to unseen.
export function saidSuggestions(suggestions) {
  return (suggestions ?? []).filter(
    s =>
      (s.type === 'addRules' && s.behavior === 'allow') ||
      s.type === 'setMode' ||
      s.type === 'addDirectories'
  );
}

// What "don't ask again" would do, in words.
function suggestionLabel(suggestions) {
  const parts = [];
  let where = null;
  for (const s of saidSuggestions(suggestions)) {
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
// Whether the request asks not to be approved by a stray key: no digit shortcuts, and the
// cursor starts on "no".
export const guarded = ask => Boolean(ask?.request?.default_to_no);

export function choicesOf(ask) {
  const req = ask.request ?? {};
  if (ask.kind === 'permission') {
    const out = [{ key: 'allow', label: 'Allow once', tone: 'ok' }];
    // Claude Code can ask that a call gets no standing rule (one auto mode's check held
    // back, say): then there is no "always".
    const always = req.suppress_always_allow_rule
      ? null
      : suggestionLabel(req.permission_suggestions);
    if (always)
      out.push({
        key: 'always',
        label: 'Always allow',
        // Where the rule goes first: it is what gets cut when the line is long.
        detail: `${always.scope}: ${always.what}`,
        wrap: true,
        tone: 'ok',
      });
    out.push({ key: 'deny', label: 'Deny', detail: 'esc', tone: 'bad' });
    return out;
  }
  if (ask.kind === 'plan') {
    return [
      {
        key: 'approve',
        label: 'Approve',
        detail: 'and go on in the mode from before the plan',
        tone: 'ok',
      },
      {
        key: 'accept-edits',
        label: 'Approve, accept edits',
        detail: 'without asking for each one',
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
    const rules = saidSuggestions(req.permission_suggestions);
    if (key === 'always' && rules.length && !req.suppress_always_allow_rule)
      out.updatedPermissions = rules;
    if (key === 'accept-edits')
      out.updatedPermissions = [
        { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
      ];
    // A plain approval of a plan sets no mode: Claude Code then goes back to the mode the
    // session was in before planning (auto, say), where a set mode would replace it.
    return out;
  }
  if (ask.kind === 'elicitation')
    return key === 'deny'
      ? { action: 'decline' }
      : { action: 'accept', content: {} };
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

// -- MCP elicitation: a server asks for a few values --------------------------------------------

// The fields of the form a server asks for, in its order.
export function elicitFields(req) {
  const props = req?.requested_schema?.properties ?? {};
  const required = new Set(req?.requested_schema?.required ?? []);
  const order = (req?.property_order ?? []).filter(k => k in props);
  for (const k of Object.keys(props)) if (!order.includes(k)) order.push(k);
  return order.map(key => {
    const p = props[key] ?? {};
    const many = p.oneOf ?? p.anyOf;
    const options = Array.isArray(p.enum)
      ? p.enum.map((value, i) => ({ value, label: String(p.enumNames?.[i] ?? value) }))
      : Array.isArray(many) && many.every(o => 'const' in o)
        ? many.map(o => ({ value: o.const, label: String(o.title ?? o.const) }))
        : null;
    const type = options
      ? 'enum'
      : p.type === 'boolean'
        ? 'boolean'
        : p.type === 'number' || p.type === 'integer'
          ? p.type
          : 'string';
    return {
      key,
      title: p.title ?? key,
      description: p.description ?? '',
      type,
      options,
      required: required.has(key),
      def: p.default,
      format: p.format ?? null,
      min: p.minimum ?? null,
      max: p.maximum ?? null,
      minLength: p.minLength ?? null,
      maxLength: p.maxLength ?? null,
    };
  });
}

// What the form holds as the answer's content, or what is wrong with it:
// { content } | { error, key }. `values`: Map of key → string | boolean | option value.
export function elicitAnswer(fields, values) {
  const content = {};
  for (const f of fields) {
    let v = values.get(f.key);
    if (typeof v === 'string') v = v.trim();
    const empty = v === undefined || v === null || v === '';
    if (empty) {
      if (f.required) return { error: `${f.title} is needed`, key: f.key };
      continue;
    }
    if (f.type === 'number' || f.type === 'integer') {
      const n = Number(v);
      if (!Number.isFinite(n) || (f.type === 'integer' && !Number.isInteger(n)))
        return { error: `${f.title} takes ${f.type === 'integer' ? 'a whole number' : 'a number'}`, key: f.key };
      if (f.min !== null && n < f.min) return { error: `${f.title} is at least ${f.min}`, key: f.key };
      if (f.max !== null && n > f.max) return { error: `${f.title} is at most ${f.max}`, key: f.key };
      content[f.key] = n;
    } else if (f.type === 'string') {
      if (f.minLength !== null && v.length < f.minLength)
        return { error: `${f.title} needs at least ${f.minLength} characters`, key: f.key };
      if (f.maxLength !== null && v.length > f.maxLength)
        return { error: `${f.title} takes at most ${f.maxLength} characters`, key: f.key };
      if (f.format === 'email' && !/^[^@\s]+@[^@\s]+$/.test(v))
        return { error: `${f.title} takes an e-mail address`, key: f.key };
      if (f.format === 'uri' && !/^[a-z][a-z0-9+.-]*:/i.test(v))
        return { error: `${f.title} takes a link`, key: f.key };
      content[f.key] = v;
    } else content[f.key] = v;
  }
  return { content };
}

export const isForm = ask =>
  ask?.kind === 'elicitation' &&
  ask.request?.mode !== 'url' &&
  Object.keys(ask.request?.requested_schema?.properties ?? {}).length > 0;

function chip(v, id, label, picked, onClick) {
  const t = v.t;
  return div()
    .id(id)
    .h(26)
    .px(10)
    .flex()
    .items_center()
    .rounded(7)
    .cursor_pointer()
    .text_size(SIZE.small)
    .border_1()
    .border_color(picked ? alpha(t.accent, 0.8) : t.line)
    .bg(picked ? alpha(t.accent, 0.16) : t.background)
    .text_color(picked ? t.foreground : t.muted)
    .hover(st => st.border_color(alpha(t.accent, 0.6)).text_color(t.foreground))
    .on_click(onClick)
    .child(label);
}

function formCard(v, ask) {
  const t = v.t;
  const req = ask.request ?? {};
  const st = v.askState(ask);
  const fields = elicitFields(req);
  const rows = fields.map(f => {
    let control;
    if (f.type === 'enum' || f.type === 'boolean') {
      const options =
        f.type === 'boolean'
          ? [
              { value: true, label: 'Yes' },
              { value: false, label: 'No' },
            ]
          : f.options;
      if (!st.values.has(f.key) && f.def !== undefined) st.values.set(f.key, f.def);
      const now = st.values.get(f.key);
      control = h_flex()
        .gap(6)
        .flex_wrap()
        .children(
          options.map((o, i) =>
            chip(v, `${v.key}-el-${ask.id}-${f.key}-${i}`, o.label, now === o.value, (_e, cx) => {
              st.values.set(f.key, now === o.value && !f.required ? undefined : o.value);
              st.error = null;
              cx.notify();
            })
          )
        );
    } else {
      const input = v.formInput(ask, f);
      if (!input) control = div().h(30);
      else
        // The click is the field's own: the card around it would take the keyboard.
        control = div()
          .id(`${v.key}-el-${ask.id}-${f.key}-box`)
          .w_full()
          .cursor_text()
          .on_mouse_down('left', (_e, cx) => {
            cx.stop_propagation();
            input.focus();
            // The card takes the keyboard when the click ends: the field takes it back.
            cx.timer.after(40, () => input.focus());
          })
          .child(
            Input.new(input)
              .h(30)
              .w_full()
              .px(9)
              .rounded(7)
              .border_1()
              .border_color(st.errorKey === f.key ? t.bad : t.line)
              .bg(t.background)
              .text_size(SIZE.small)
              .text_color(t.foreground)
          );
    }
    return v_flex()
      .id(`${v.key}-el-${ask.id}-${f.key}`)
      .w_full()
      .gap(3)
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .text_size(SIZE.small)
          .child(div().font_medium().text_color(t.foreground).child(f.title))
          .when(!f.required, el =>
            el.child(div().text_size(SIZE.tiny).text_color(t.dim).child('optional'))
          )
      )
      .when(Boolean(f.description), el =>
        el.child(div().text_size(SIZE.tiny).text_color(t.dim).child(f.description))
      )
      .child(control);
  });
  const button = (key, label, tone, onClick) =>
    div()
      .id(`${v.key}-el-${ask.id}-${key}`)
      .h(30)
      .px(12)
      .flex()
      .items_center()
      .rounded(8)
      .cursor_pointer()
      .text_size(SIZE.small)
      .border_1()
      .border_color(tone ? alpha(tone, 0.6) : t.line)
      .bg(tone ? alpha(tone, 0.12) : t.background)
      .text_color(t.foreground)
      .hover(s => s.bg(alpha(tone ?? t.foreground, 0.16)))
      .on_click(onClick)
      .child(label);
  return frame(
    v,
    ask,
    {
      title: req.title ?? `${req.display_name ?? req.mcp_server_name ?? 'A server'} asks`,
      glyph: 'plug',
      color: t.accent,
    },
    [
      req.message
        ? div()
            .text_size(SIZE.small)
            .text_color(t.muted)
            .child(prose(v, `${v.key}-el-msg-${ask.id}`, String(req.message)))
        : null,
      v_flex().w_full().gap(10).children(rows),
      st.error
        ? div().text_size(SIZE.tiny).text_color(t.bad).child(st.error)
        : null,
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        .child(
          button('send', 'Send', t.ok, (_e, cx) =>
            cx.spawn(async cx => v.submitForm(ask, cx))
          )
        )
        .child(
          button('decline', 'Decline', null, (_e, cx) =>
            cx.spawn(async cx => v.respond(ask, { action: 'decline' }, cx))
          )
        )
        .child(
          div()
            .flex_1()
            .text_right()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('enter sends · esc cancels')
        ),
    ].filter(Boolean)
  );
}

// -- drawing ------------------------------------------------------------------------------------

// A card shows the beginning of what it asks about and says how much more there is: a
// line nobody saw must not be approved. `id` names the box for "show all".
const CARD_LINES = 24;
const CARD_ALL = 600;

function moreLine(v, id, hidden, open) {
  const t = v.t;
  return h_flex()
    .id(`${id}:more`)
    .w_full()
    .h(22)
    .px(8)
    .items_center()
    .cursor_pointer()
    .font_family(v.prose ?? v.font)
    .text_size(SIZE.tiny)
    .text_color(open ? t.dim : t.warn)
    .hover(s => s.text_color(t.foreground))
    .on_click((_e, cx) => {
      v.open.set(id, !open);
      cx.notify();
    })
    .child(open ? 'Show less' : `${hidden} more ${hidden === 1 ? 'line' : 'lines'} not shown: show all`);
}

function codeBox(v, text, lang, id) {
  const t = v.t;
  const all = highlight(String(text ?? ''), lang);
  const open = Boolean(id) && v.open.get(id) === true;
  const lines = all.slice(0, open ? CARD_ALL : CARD_LINES);
  const hidden = all.length - CARD_LINES;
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
    .when(open && lines.length > CARD_LINES, el =>
      el
        .id(`${id}:box`)
        .h(Math.min(lines.length, 22) * 19 + 16)
        .overflow_y_scrollbar()
    )
    .when(hidden > 0 && Boolean(id), el => el.child(moreLine(v, id, hidden, open)))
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

function diffBox(v, req, id) {
  const t = v.t;
  const all = diffLines({
    name: req.tool_name,
    input: req.input ?? {},
    result: null,
  });
  if (!all.length) return null;
  const open = Boolean(id) && v.open.get(id) === true;
  const lines = all.slice(0, open ? CARD_ALL : 18);
  const hidden = all.length - 18;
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
    .when(open && lines.length > 18, el =>
      el
        .id(`${id}:box`)
        .h(Math.min(lines.length, 22) * 19 + 8)
        .overflow_y_scrollbar()
    )
    .when(hidden > 0 && Boolean(id), el => el.child(moreLine(v, id, hidden, open)))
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
  const boxId = `${v.key}-ask-${ask.id}:all`;
  let title = `Allow ${req.display_name ?? name}?`;
  let body = null;
  if (name === 'Bash') {
    title = 'Run this command?';
    body = codeBox(v, input.command ?? '', 'sh', boxId);
  } else if (
    name === 'Edit' ||
    name === 'MultiEdit' ||
    name === 'Write' ||
    name === 'NotebookEdit'
  ) {
    const path = input.file_path ?? input.notebook_path ?? '';
    title = `${name === 'Write' ? 'Write' : 'Edit'} ${shortPath(path, v.cwd)}?`;
    body =
      diffBox(v, req, boxId) ??
      codeBox(v, input.content ?? input.new_source ?? '', languageOf(path), boxId);
  } else if (name === 'WebFetch') {
    title = 'Fetch this page?';
    body = codeBox(v, input.url ?? '', '', boxId);
  } else if (name === 'WebSearch') {
    title = 'Search the web?';
    body = codeBox(v, input.query ?? '', '', boxId);
  } else if (name === 'Read') {
    title = `Read ${shortPath(input.file_path ?? '', v.cwd)}?`;
  } else if (mcp) {
    title = `Use ${mcp.tool.replace(/[_-]+/g, ' ')} (${mcp.server})?`;
    body = codeBox(v, JSON.stringify(input, null, 2), 'json', boxId);
  } else {
    const d = describe({ name, input, result: null, state: 'asking' }, v.cwd);
    title = `Allow ${d.title}?`;
    body = Object.keys(input).length
      ? codeBox(v, JSON.stringify(input, null, 2), 'json', boxId)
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
        choice.wrap
          ? // What a standing rule would allow is read whole, however long.
            div().flex_1().min_w(0).text_color(t.dim).text_size(SIZE.tiny).child(choice.detail)
          : div()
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
              prose(v, `${v.key}-plan-md-${ask.id}`, plan)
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
  if (isForm(ask)) return formCard(v, ask);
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
      // Said here because the box's own hint is hidden once there is text in it.
      div()
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child('Text in the box, then Enter, answers No with those words.'),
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
