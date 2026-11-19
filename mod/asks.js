import { h_flex, v_flex, Input, InputState } from 'gpui-base';
// The prompts Claude is blocked on, drawn above the box: a permission request, questions
// (AskUserQuestion), a plan to approve (ExitPlanMode), an MCP server asking for input.
// Each has numbered choices; the keys work while the card has the keyboard, and whatever
// is typed in the box below goes with the answer (a reason for a "no", a free answer).
import { div } from 'gpui-kit';
import { checking } from 'herdr';

import { grouped, oneLine, plural, shortPath, stripAnsi } from './format.js';
import { highlight, languageOf } from './highlight.js';
import { CAPS } from './rowparts.js';
import { dropAsk, reopenAsk } from './store.js';
import { describe, diffLines, mcpName } from './tools.js';
import { codeLines, diffRuns, diffView } from './transcript.js';
import { SIZE, alpha, icon, prose } from './ui.js';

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
  const st = v.asks.state(ask);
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
      const input = v.asks.formInput(ask, f);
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
            cx.spawn(async cx => v.asks.submitForm(ask, cx))
          )
        )
        .child(
          button('decline', 'Decline', null, (_e, cx) =>
            cx.spawn(async cx => v.asks.respond(ask, { action: 'decline' }, cx))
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

// A card shows the beginning of what it asks about, in the transcript's own code and diff
// views (the same numbers and colours the row has once the call ran), and always says what
// it does not show, opened or not: nothing is approved unseen without the card saying so.
// `id` names the box for "show more".

// What the log left out of the strings of a request: the daemon cuts a string over 60,000
// characters in its middle and marks the place (bridge.py `shrink`). The card holds the
// two ends; the call that is approved is whole. Counted over every string, however deep.
const CUT = /\n… \[(\d+) characters cut\] …\n/g;
const CUT_LINE = /^… \[(\d+) characters cut\] …$/;
export function cutChars(value) {
  if (typeof value === 'string') {
    let n = 0;
    for (const found of value.matchAll(CUT)) n += Number(found[1]);
    return n;
  }
  if (!value || typeof value !== 'object') return 0;
  return Object.values(value).reduce((sum, inner) => sum + cutChars(inner), 0);
}

// The place of a cut said as what it is, not drawn as if it were a line of the text.
const cutSaid = (runs, text) => {
  const found = CUT_LINE.exec(text);
  return found ? [[`⋯ ${grouped(found[1])} characters not shown ⋯`, 'comment']] : runs;
};

// What a card works out from its request is kept while the card is open (it is drawn
// again at every key and every second): the request does not change.
function kept(v, key, compute) {
  const had = v.cache.get(key);
  if (had) return had.value;
  const value = compute();
  v.cache.set(key, { value });
  return value;
}

// The line over a box that holds more than it shows: how many lines are left out, in the
// warning colour, and the clicks that show more, another part, or less.
function moreLine(v, id, { total, from, count, open }) {
  const t = v.t;
  const line = h_flex()
    .w_full()
    .h(22)
    .px(8)
    .gap(10)
    .items_center()
    .font_family(v.prose ?? v.font)
    .text_size(SIZE.tiny);
  const click = (el, name, then) =>
    el
      .id(`${id}:${name}`)
      .cursor_pointer()
      .hover(s => s.text_color(t.foreground))
      .on_click((_e, cx) => {
        then();
        cx.notify();
      });
  const hidden = total - count;
  if (!open)
    return click(line, 'more', () => v.open.set(id, true))
      .text_color(t.warn)
      .child(`${plural(hidden, 'more line')} not shown: show more`);
  const page = (name, to) =>
    click(div().flex_none().text_color(t.muted), name, () => v.open.set(`${id}:from`, to)).child(name);
  return line
    .when(hidden > 0, el =>
      el.child(
        div()
          .flex_none()
          .text_color(t.warn)
          .child(
            `${plural(hidden, 'line')} not shown: these are ${from + 1}–${from + count} of ${grouped(total)}`
          )
      )
    )
    .when(from > 0, el => el.child(page('earlier', Math.max(0, from - CAPS.cardPage))))
    .when(from + count < total, el => el.child(page('later', from + count)))
    .child(
      click(div().flex_none().text_color(t.dim), 'more', () => {
        v.open.set(id, false);
        v.open.delete(`${id}:from`);
      }).child('Show less')
    );
}

// The box around what a card asks about: `total` lines, of which `view(from, count)`
// draws some. Closed, the first `limit`; opened, a page of them that scrolls under the line
// saying what is left out, and every other line by "earlier" and "later". (Never all of a
// long one at once: the pane has some 50 ms to describe a frame, see LOG.md.) Either way
// it is no taller than the pane has room for (`Asks.room`), and scrolls inside that.
function cardBox(v, id, total, limit, view) {
  const t = v.t;
  const open = v.open.get(id) === true;
  const from = open ? Math.min(v.open.get(`${id}:from`) ?? 0, Math.max(0, total - 1)) : 0;
  const count = Math.min(total - from, open ? CAPS.cardPage : limit);
  const room = v.asks.room(id);
  return v_flex()
    .w_full()
    .rounded(8)
    .bg(t.background)
    .border_1()
    .border_color(t.line)
    .overflow_hidden()
    .when(total > limit, el => el.child(moreLine(v, id, { total, from, count, open })))
    .child(
      div()
        // A new page starts at its top: the scroll area is another one.
        .id(`${id}:box:${from}`)
        .w_full()
        .py(6)
        .when(open && count > limit, el => el.h(Math.min(Math.min(count, 22) * 19 + 12, room)))
        .max_h(room)
        .overflow_y_scrollbar()
        .on_size_change((size, cx) => v.asks.sized(id, size.height, cx))
        .child(view(from, count))
    );
}

// Lines as coloured runs for a card, while that stays cheap to draw: every coloured piece
// is an element, so a page with too many of them (a minified file) is drawn plain.
function cardRuns(texts, colored) {
  let pieces = 0;
  for (const runs of colored) pieces += runs.length;
  return texts.map((text, i) =>
    cutSaid(pieces > CAPS.cardPieces && text ? [[text, null]] : (colored[i] ?? []), text)
  );
}

function codeBox(v, text, lang, id) {
  const all = kept(v, `${id}|lines`, () => String(text ?? '').split('\n'));
  return cardBox(v, id, all.length, CAPS.card, (from, count) =>
    div()
      .w_full()
      .px(10)
      .child(
        codeLines(
          v,
          kept(v, `${id}|code|${from}|${count}`, () => {
            const shown = all.slice(from, from + count);
            // Coloured as far as it is shown, not the whole of a long file.
            return cardRuns(shown, highlight(shown.join('\n'), lang));
          }),
          { wrap: true }
        )
      )
  );
}

function diffBox(v, req, id, lang) {
  const all = kept(v, `${id}|diff`, () =>
    diffLines({ name: req.tool_name, input: req.input ?? {}, result: null })
  );
  if (!all.length) return null;
  return cardBox(v, id, all.length, CAPS.cardDiff, (from, count) => {
    const shown = all.slice(from, from + count);
    return diffView(
      v,
      shown,
      kept(v, `${id}|diff|${from}|${count}`, () =>
        cardRuns(
          shown.map(l => l.text),
          diffRuns(shown, lang)
        )
      ),
      { wrap: true }
    );
  });
}

function permissionBody(v, ask) {
  const t = v.t;
  const req = ask.request ?? {};
  const input = req.input ?? {};
  const name = req.tool_name ?? 'tool';
  // Paths as the rows have them: "~/…" under the home the daemon reports.
  const home = v.session.state.session.home ?? null;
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
    title = `${name === 'Write' ? 'Write' : 'Edit'} ${shortPath(path, v.cwd, home)}?`;
    body =
      diffBox(v, req, boxId, languageOf(path)) ??
      codeBox(v, input.content ?? input.new_source ?? '', languageOf(path), boxId);
  } else if (name === 'WebFetch') {
    title = 'Fetch this page?';
    body = codeBox(v, input.url ?? '', '', boxId);
  } else if (name === 'WebSearch') {
    title = 'Search the web?';
    body = codeBox(v, input.query ?? '', '', boxId);
  } else if (name === 'Read') {
    title = `Read ${shortPath(input.file_path ?? '', v.cwd, home)}?`;
  } else if (mcp) {
    title = `Use ${mcp.tool.replace(/[_-]+/g, ' ')} (${mcp.server})?`;
    body = codeBox(v, JSON.stringify(input, null, 2), 'json', boxId);
  } else {
    const d = describe({ name, input, result: null, state: 'asking' }, v.cwd, home);
    title = `Allow ${d.title}?`;
    body = Object.keys(input).length
      ? codeBox(v, JSON.stringify(input, null, 2), 'json', boxId)
      : null;
  }
  const why = stripAnsi(req.decision_reason);
  const described = name === 'Bash' ? input.description : null;
  const cut = kept(v, `${boxId}|cut`, () => cutChars(input));
  return {
    title,
    glyph: 'shield',
    color: t.blocked ?? t.warn,
    parts: [
      described
        ? div().text_size(SIZE.small).text_color(t.muted).child(described)
        : null,
      body,
      cut
        ? div()
            .text_size(SIZE.tiny)
            .text_color(t.warn)
            .child(
              `${grouped(cut)} characters in the middle are not shown. Allowing covers them too.`
            )
        : null,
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
    // A button whose words must be read whole grows with them, no wider than the card.
    .when(!choice.wrap, el => el.h(30))
    .when(Boolean(choice.wrap), el => el.min_h(30).py(5).max_w_full())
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
    .on_click((_e, cx) => v.asks.answer(ask, choice.key, cx))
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
  const st = v.asks.state(ask);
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
            .on_click((_e, cx) => v.asks.pickOption(ask, qi, oi, cx))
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
    .on_click((_e, cx) => v.asks.submitQuestions(ask, cx))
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
    .on_click((_e, cx) => v.asks.answer(ask, 'deny', cx))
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
  const st = v.asks.state(ask);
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
        // Two fifths of the pane, where the pane has that to give.
        .max_h(
          Math.min(
            Math.max(160, Math.round((v.size.height || 700) * 0.4)),
            v.asks.room(`plan-${ask.id}`)
          )
        )
        .overflow_y_scrollbar()
        .on_size_change((size, cx) => v.asks.sized(`plan-${ask.id}`, size.height, cx))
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
  const st = v.asks.state(ask);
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
        .child('Text in the box, then Enter, denies with those words.'),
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

// -- the cards' controller -----------------------------------------------------------------------

// A card that just appeared takes no answer for this long: the Enter or digit on its way
// was meant for what was there before.
export const FRESH_MS = 600;

const KEEP = 40; // px of the conversation that stay in view over a card
const LEAST = 69; // a card's body is never lower than this: three lines
const AROUND = 190; // what a card is tall beside its body, until the kit said its sizes

// What the open cards hold, whether one has the keyboard, and what a click or a key on one
// does. The pane keeps one, beside its Composer and its Agent: `view` is the pane.
export class Asks {
  constructor(view, cx) {
    this.v = view;
    this.held = new Map(); // ask id → what its card holds (see `state`)
    this.handle = cx.focus_handle(); // focused while a card has the keyboard
    this.met = null; // the ask whose arrival was decided on
    this.body = null; // the body of the card on show, as last drawn: { id, height }
  }

  get session() {
    return this.v.session;
  }

  get hasFocus() {
    return this.handle.is_focused();
  }

  state(ask) {
    let st = this.held.get(ask.id);
    if (!st) {
      st = {
        // On "no" where Claude Code asks for it (a call auto mode's check held back).
        cursor: guarded(ask) ? Math.max(0, choicesOf(ask).findIndex(c => c.key === 'deny')) : 0,
        shownAt: Date.now(),
        picked: new Map(),
        other: new Map(),
        inputs: new Map(), // a form's text fields: key → InputState
        values: new Map(), // a form's picked values
        error: null,
        errorKey: null,
      };
      this.held.set(ask.id, st);
    }
    return st;
  }

  // Called when the log brought something new: the forms that came get their fields, and
  // what the cards that are gone held is let go.
  changed() {
    this.prepareForms();
    for (const [id, st] of [...this.held])
      if (!this.session.state.asks.some(a => a.id === id)) {
        for (const input of st.inputs?.values() ?? []) {
          if (this.v.fieldFocus === input) this.v.fieldFocus = null;
          input.release();
        }
        this.held.delete(id);
      }
  }

  // How tall the body of a card may be drawn (the command, the diff, the plan), so that a
  // card with much to show leaves the text box under it on screen: as tall as it was last
  // drawn, plus what the conversation over the card has to spare beyond KEEP px (the kit
  // says both sizes after each layout). A card that stands over the pane's top edge has
  // left the conversation nothing, and how far over it stands nobody says: its body
  // steps down until the conversation has its KEEP px again. Before the first layout of a
  // card, by what the conversation had and a guess at the card's other parts.
  room(id) {
    const v = this.v;
    const view = v.viewH ?? Math.max(0, (v.size.height || 700) - 150);
    if (this.body?.id !== id) return Math.max(LEAST, Math.round(view - AROUND - KEEP));
    return Math.max(LEAST, Math.round(this.body.height + (view >= 1 ? view : -KEEP) - KEEP));
  }

  // The kit says how tall a card's body was drawn.
  sized(id, height, cx) {
    if (this.body?.id === id && this.body.height === height) return;
    this.body = { id, height };
    cx.notify();
  }

  // Decided once, when the card arrives: it takes the keyboard only where the pane lets
  // what appears by itself have it (`keyboardFree`), and a click into the box later stays
  // in the box.
  arrive(ask, cx) {
    if (this.met === ask.id || checking()) return;
    this.met = ask.id;
    if (this.v.keyboardFree()) cx.timer.after(0, () => this.focus(ask));
  }

  // The keyboard to a card: a form's first field, else the card itself.
  focus(ask) {
    const first = isForm(ask) ? [...this.state(ask).inputs.values()][0] : null;
    return (first ?? this.handle).focus();
  }

  // The text fields of the forms servers ask for. The kit lets state be made anywhere but
  // while drawing, so they are made when the ask arrives.
  prepareForms() {
    for (const ask of this.session.state.asks) {
      if (!isForm(ask)) continue;
      for (const field of elicitFields(ask.request))
        if (field.type !== 'enum' && field.type !== 'boolean') this.formInput(ask, field, true);
    }
  }

  formInput(ask, field, make = false) {
    const st = this.state(ask);
    let input = st.inputs.get(field.key);
    if (!input && make) {
      input = InputState.new({
        placeholder: field.format ?? (field.type === 'string' ? '' : field.type),
        value: field.def === undefined || field.def === null ? '' : String(field.def),
      });
      input.on('submit', (_e, cx) => cx.spawn(async cx => this.submitForm(ask, cx)));
      // While a field has the keyboard, the pane must not take its keys for the box.
      input.on('focus', () => {
        this.v.fieldFocus = input;
      });
      input.on('blur', () => {
        if (this.v.fieldFocus === input) this.v.fieldFocus = null;
      });
      input.on('change', (_e, cx) => {
        if (st.error) {
          st.error = null;
          st.errorKey = null;
          cx.notify();
        }
      });
      st.inputs.set(field.key, input);
    }
    return input;
  }

  async submitForm(ask, cx) {
    const st = this.state(ask);
    const fields = elicitFields(ask.request);
    const values = new Map(st.values);
    for (const [key, input] of st.inputs) values.set(key, input.value());
    const answer = elicitAnswer(fields, values);
    if (answer.error) {
      st.error = answer.error;
      st.errorKey = answer.key;
      st.inputs.get(answer.key)?.focus();
      return cx.notify();
    }
    await this.respond(ask, { action: 'accept', content: answer.content }, cx);
  }

  // The choice `key` of a card; the words in the box go with a "no".
  async answer(ask, key, cx, text) {
    const said = text ?? this.v.composer.text();
    const response = responseFor(ask, key, said);
    if (said && key === 'deny') this.v.composer.clear(cx);
    await this.respond(ask, response, cx);
  }

  // Esc, on the card or anywhere in the pane: a form is cancelled, any other card gets
  // its "no".
  deny(ask, cx) {
    cx.spawn(async cx =>
      isForm(ask)
        ? this.respond(ask, { action: 'cancel' }, cx)
        : this.answer(ask, 'deny', cx)
    );
  }

  async respond(ask, response, cx) {
    const s = this.session.state;
    // Shown as answered at once; the log confirms it.
    dropAsk(s, ask.id, response.behavior === 'deny' ? 'deny' : 'allow', Date.now());
    const tool = ask.toolId ? s.tools.get(ask.toolId) : null;
    if (tool && response.feedback) tool.feedback = response.feedback;
    const { feedback: _feedback, ...payload } = response;
    cx.notify();
    try {
      await this.session.respond(ask.id, payload);
    } catch (e) {
      // Back on screen to answer again, unless the log closed it meanwhile (the answer
      // arrived all the same and only its reply was lost, or Claude Code waits no more).
      if (reopenAsk(this.session.state, ask))
        this.v.error = `Answer not sent: ${e?.message ?? e}`;
    }
    this.v.composer.focus();
    cx.notify();
  }

  pickOption(ask, qi, oi, cx) {
    const st = this.state(ask);
    const q = ask.request?.input?.questions?.[qi];
    const had = st.picked.get(qi) ?? [];
    if (q?.multiSelect)
      st.picked.set(
        qi,
        had.includes(oi) ? had.filter(x => x !== oi) : [...had, oi]
      );
    else st.picked.set(qi, had.includes(oi) ? [] : [oi]);
    cx.notify();
    // One question with one choice needs no second step.
    const questions = ask.request?.input?.questions ?? [];
    if (questions.length === 1 && !q?.multiSelect && st.picked.get(qi).length)
      cx.spawn(async cx => this.submitQuestions(ask, cx));
  }

  // The digit of a choice, pressed on the card (no command answers one). Not in the
  // card's first moment, not on a form (its fields are its answer), and no approval where
  // Claude Code asked that a single key does not give one.
  digit(ask, n, cx) {
    if (Date.now() - this.state(ask).shownAt < FRESH_MS || isForm(ask)) return undefined;
    if (ask.kind === 'question') return this.pickNumber(ask, n, cx);
    const choice = guarded(ask) ? null : choicesOf(ask)[n - 1];
    return choice ? this.answer(ask, choice.key, cx) : undefined;
  }

  // The nth option of a question card, counting across its questions.
  pickNumber(ask, n, cx) {
    let seen = 0;
    const questions = ask.request?.input?.questions ?? [];
    for (let qi = 0; qi < questions.length; qi += 1) {
      const count = questions[qi].options?.length ?? 0;
      if (n <= seen + count) return this.pickOption(ask, qi, n - seen - 1, cx);
      seen += count;
    }
  }

  async submitQuestions(ask, cx) {
    const st = this.state(ask);
    if (!questionsAnswered(ask, st.picked, st.other)) {
      this.v.error = 'Pick an answer for every question first';
      return cx.notify();
    }
    await this.respond(ask, questionResponse(ask, st.picked, st.other), cx);
  }

  // Text sent from the box while a prompt is open: a reason for a "no", or an answer of one's own.
  async answerWithText(text, cx) {
    const ask = this.session.state.asks[0];
    if (!ask) return;
    if (isForm(ask)) {
      // A form is answered in its own fields: the words stay in the box.
      this.v.composer.setText(text, cx);
      this.v.error = 'Fill in the form above first (Esc cancels it)';
      return cx.notify();
    }
    if (ask.kind === 'question') {
      const st = this.state(ask);
      const questions = ask.request?.input?.questions ?? [];
      const open = questions.findIndex(
        (_, i) =>
          !(st.picked.get(i) ?? []).length && !(st.other.get(i) ?? '').trim()
      );
      st.other.set(open < 0 ? 0 : open, text);
      if (questionsAnswered(ask, st.picked, st.other))
        return this.submitQuestions(ask, cx);
      return cx.notify();
    }
    await this.answer(ask, 'deny', cx, text);
  }

  // A key on the card that has the keyboard (and a digit typed on the pane itself).
  key(e, cx) {
    const ask = this.session.state.asks[0];
    if (!ask) return;
    const key = e.key;
    const st = this.state(ask);
    const choices = choicesOf(ask);
    const stopIt = () => cx.stop_propagation();
    // A card that just appeared takes no answer for a moment. Esc ("no") is always taken.
    if (key !== 'escape' && Date.now() - st.shownAt < FRESH_MS) return stopIt();
    if (key === 'escape') {
      stopIt();
      return this.deny(ask, cx);
    }
    // A form's fields take the typing themselves; only Esc is the card's.
    if (isForm(ask)) return;
    if (
      /^[1-9]$/.test(key) &&
      !e.modifiers?.platform &&
      !e.modifiers?.control
    ) {
      stopIt();
      return void cx.spawn(async cx => this.digit(ask, Number(key), cx));
    }
    if (key === 'enter') {
      stopIt();
      if (ask.kind === 'question')
        return void cx.spawn(async cx => this.submitQuestions(ask, cx));
      const choice = choices[st.cursor] ?? choices[0];
      if (choice) cx.spawn(async cx => this.answer(ask, choice.key, cx));
      return;
    }
    if (key === 'right' || key === 'down' || key === 'left' || key === 'up') {
      stopIt();
      const by = key === 'right' || key === 'down' ? 1 : -1;
      if (choices.length)
        st.cursor = (st.cursor + by + choices.length) % choices.length;
      return cx.notify();
    }
    if (
      key === 'tab' ||
      (e.key_char && !e.modifiers?.platform && !e.modifiers?.control)
    ) {
      // Typing goes to the box: the text becomes the answer's words.
      this.v.composer.focus();
      if (e.key_char && key !== 'tab') {
        stopIt();
        this.v.composer.input.replace(e.key_char);
        this.v.composer.changed(cx);
      }
    }
  }
}
