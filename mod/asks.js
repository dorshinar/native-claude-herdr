import { h_flex, v_flex, Input, InputState, ScrollHandle } from 'gpui-base';
// The prompts Claude is blocked on, drawn above the box: a permission request, questions
// (AskUserQuestion), a plan to approve (ExitPlanMode), an MCP server asking for input.
// Each has numbered choices; the keys work while the card has the keyboard, and whatever
// is typed in the box below goes with the answer (a reason for a "no", a free answer).
import { div } from 'gpui-kit';
import { checking, window as appWindow } from 'herdr';

import { keySpelled } from './commands.js';
import {
  DEEP,
  asJson,
  depthOf,
  duration,
  grouped,
  hiddenIn,
  inFolders,
  oneLine,
  shortPath,
  stripAnsi,
  unhidden,
  walked,
} from './format.js';
import { highlight, languageOf } from './highlight.js';
import { enterAlone } from './keyboard.js';
import { CAPS, ids } from './rowparts.js';
import { dropAsk, reopenAsk } from './store.js';
import { ITEMS_CUT, cutMarks, describe, diffLines, mcpName, resultText } from './tools.js';
import { GOES_ON, codeLines, diffRuns, diffView, pagedBlock, sliceOf } from './transcript.js';
import {
  SIZE,
  alpha,
  focusSoon,
  icon,
  paneHeight,
  ported as inPort,
  prose,
  roomy,
  viewGuess,
} from './ui.js';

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

// Where a part of "don't ask again" goes, in words, the widest place first.
const SCOPES = {
  userSettings: 'everywhere',
  projectSettings: 'in this project',
  localSettings: 'in this project (local)',
  session: 'this conversation',
};
// A place the pane has no words for (Claude Code's own list is longer than these four)
// is said by the name Claude Code gave it, written out as any text of a card and cut:
// it was said as "in this project (local)", whatever it was. One with no name is said so.
const PLACE = 40;
function placeNamed(destination) {
  if (typeof destination !== 'string' || !destination) return 'in a place Claude Code did not name';
  const name = unhidden(destination).replace(/\r?\n/g, '\\n');
  return name.length > PLACE ? `${name.slice(0, PLACE)}…` : name;
}

// What "don't ask again" would do, in words: [{ scope, what }], one for each place its
// parts go to, the widest first. (The first part's place was said for all: a rule for
// this conversation and one for everywhere read "this conversation: …", and both were
// sent.) A line break inside a rule is written out: the card starts a line for each
// place, and only for a place.
function suggestionLabel(suggestions) {
  const said = new Map(); // scope → its parts
  for (const s of saidSuggestions(suggestions)) {
    const parts = [];
    if (s.type === 'addRules')
      for (const rule of s.rules ?? [])
        parts.push(
          rule.ruleContent
            ? `${rule.toolName}(${rule.ruleContent})`
            : rule.toolName
        );
    else if (s.type === 'setMode')
      parts.push(s.mode === 'acceptEdits' ? 'all edits' : `mode ${s.mode}`);
    else for (const dir of s.directories ?? []) parts.push(`files in ${dir}`);
    const scope = Object.hasOwn(SCOPES, s.destination)
      ? SCOPES[s.destination]
      : placeNamed(s.destination);
    said.set(scope, [...(said.get(scope) ?? []), ...parts]);
  }
  // (A place without words comes first: nothing says it is not the widest.)
  const known = Object.values(SCOPES);
  return [...[...said.keys()].filter(scope => !known.includes(scope)), ...known]
    .filter(scope => said.get(scope)?.length)
    .map(scope => ({
      scope,
      what: unhidden(said.get(scope).join(', ')).replace(/\r?\n/g, '\\n'),
    }));
}

const RULE = 400; // characters of the rule "Always allow" would write, on its button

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
      ? []
      : suggestionLabel(req.permission_suggestions);
    if (always.length) {
      // A rule can be as long as the command it allows, and the card must fit the pane:
      // past RULE characters, its two ends and how much is between them (`warn`: the
      // card says so in the warning colour). What is sent is the rule itself. Rules for
      // several places share that room, each place on a line of its own (`lines`).
      const room = Math.floor(RULE / always.length);
      // Where the rule goes first: it is what gets cut when the line is long.
      const lines = always.map(({ scope, what }) => `${scope}: ${headed(what, room)}`);
      out.push({
        key: 'always',
        label: 'Always allow',
        detail: lines.join('; '),
        lines: lines.length > 1 ? lines : undefined,
        wrap: true,
        warn: always.some(({ what }) => what.length > room),
        tone: 'ok',
      });
    }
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
    // No input goes back with a yes: Claude Code then runs the call as it asked about it.
    // (The pane has the log's copy, after a trip through JavaScript: a whole number over
    // 2^53 in it is another number, and sent back it would be taken for an edit.)
    const out = { behavior: 'allow' };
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
    : { behavior: 'allow' };
}

// Whether a card's "no" has a place for words (`responseFor`: its `message`). Not that of
// an MCP server's request: `decline` is all there is of that answer, and words taken
// from the box for it went to nobody.
export const noSays = ask => ask?.kind !== 'elicitation';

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

// A click that says yes to what a card asks, or picks an answer of it: `then`, but not
// in the card's first moment (`Asks.fresh`), as no key is taken then. A card arrives
// where the last rows of the conversation were, and the next card where the one before
// stood: the click was aimed at a fold there, or is the second click of two. (A card's
// "no" is always taken: its handler is not wrapped in this.)
const yes = (v, ask, then) => (e, cx) => (v.asks.fresh(ask) ? undefined : then(e, cx));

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
            chip(v, `${v.key}-el-${ask.id}-${f.key}-${i}`, seen(o.label), now === o.value, (_e, cx) => {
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
            // The card takes the keyboard when the click ends: the field takes it back.
            focusSoon(cx, input);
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
          .child(div().font_medium().text_color(t.foreground).child(seen(f.title)))
          .when(!f.required, el =>
            el.child(div().text_size(SIZE.tiny).text_color(t.dim).child('optional'))
          )
      )
      .when(Boolean(f.description), el =>
        el.child(div().text_size(SIZE.tiny).text_color(t.dim).child(seen(f.description)))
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
      title: seen(req.title ?? `${req.display_name ?? req.mcp_server_name ?? 'A server'} asks`),
      glyph: 'plug',
      color: t.accent,
    },
    [
      scrollBox(
        v,
        `${v.key}-ask-${ask.id}`,
        v_flex()
          .w_full()
          .gap(8)
          .children(
            [
              req.message
                ? div()
                    .text_size(SIZE.small)
                    .text_color(t.muted)
                    .child(prose(v, `${v.key}-el-msg-${ask.id}`, seen(req.message)))
                : null,
              v_flex().w_full().gap(10).children(rows),
            ].filter(Boolean)
          )
      ),
      v.asks.unshown(`${v.key}-ask-${ask.id}`) ? scrollLine(v, `${v.key}-ask-${ask.id}`) : null,
      st.error
        ? div().text_size(SIZE.tiny).text_color(t.bad).child(st.error)
        : null,
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        .child(
          button(
            'send',
            'Send',
            t.ok,
            yes(v, ask, (_e, cx) => cx.spawn(async cx => v.asks.submitForm(ask, cx)))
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
            // (Enter sends the form from one of its fields, and from nowhere else.)
            .child(v.asks.inField(ask) ? 'enter sends · esc cancels' : 'esc cancels')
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
// two ends; the call that is approved is whole. Counted over every string, however deep,
// and only where the daemon's cut leaves its mark (tools.js `cutMarks`: a file that holds
// the mark's words is whole).
const CUT_LINE = /^… \[(\d+) characters cut\] …$/;
// (However deep, with no call for each level: format.js `walked`. Not in the names of
// its fields: the daemon cuts none.)
export function cutChars(value) {
  let lacks = 0;
  walked(value, (text, name) => {
    if (!name) for (const cut of cutMarks(text)) lacks += cut.lacks;
  });
  return lacks;
}

// A list too long for a line of the log is cut to its two ends, with an item between
// them that says how many went (bridge.py `lists_cut`: the edits of one call, say). How
// many items the lists of a request lack, however deep; the call that is approved has
// them all.
export function cutItems(value) {
  let lacks = 0;
  walked(
    value,
    () => false,
    items => {
      for (const item of items) if (typeof item === 'string') lacks += Number(ITEMS_CUT.exec(item)?.[1] ?? 0);
    }
  );
  return lacks;
}

// What a card says of a call that is nested deeper than a text with a line for each
// level can show (format.js `asJson`): it is all there, on one line. Null for any other.
export function deepSays(input) {
  const depth = depthOf(input, DEEP);
  return depth > DEEP
    ? `This call is nested more than ${DEEP} levels deep: it is written on one line, all of it, without a line for each level.`
    : null;
}

// What a card says of what the log left out of its request, null for nothing.
export function cutSays(chars, items) {
  const lacks = [
    chars ? `${grouped(chars)} characters in the middle` : null,
    items ? `${grouped(items)} ${items === 1 ? 'item' : 'items'} in the middle of a list` : null,
  ].filter(Boolean);
  if (!lacks.length) return null;
  const one = !chars && items === 1;
  return `${lacks.join(' and ')} ${one ? 'is' : 'are'} not shown. Allowing covers ${one ? 'it' : 'them'} too.`;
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

// Under a part of a card that scrolls, while not all of it shows (`Asks.scrolls`: the kit
// draws no scroll bar until the pointer is over it, and what is below the edge is asked
// about like the rest). `warn`: in the warning colour, where a yes covers what is not in
// sight. `ruled`: the line stands in a box, ruled off from what is over it.
function scrollLine(v, id, { warn = false, ruled = false } = {}) {
  const t = v.t;
  return h_flex()
    .id(`${ids.all(id)}:scrolls`)
    .w_full()
    .h(22)
    .flex_none()
    .px(10)
    .gap(5)
    .items_center()
    .text_size(SIZE.tiny)
    .text_color(warn ? t.warn : t.muted)
    .when(ruled, el => el.border_t(1).border_color(t.line))
    .child(icon('arrow-down', 11))
    // (A Mac's keyboard has no PgDn key.)
    .child(
      div().child(
        `Not all of it shows: scroll the card (${appWindow()?.platform === 'macos' ? 'fn+↓' : 'PgDn'}).`
      )
    );
}

// A scroll area of a card as the keys move it (`Asks.page`): `area` is the element that
// scrolls, `name` its own. Around it an element of its own, which says how far down the
// area stands at every pointer event over it (ui.js `ported`, as for the pane's own
// scroll area). The kit has no "scroll to": it brings a child of the area into sight, so
// the place the keys ask for is a child of it, as tall as the area (`Asks.sends`): its
// first one, before `content`.
function ported(v, name, area, content) {
  const to = v.asks.sends(name);
  return inPort(
    `${name}:port`,
    area
      .track_scroll(v.asks.scroller)
      .when(to !== null, el =>
        el.child(div().id(`${name}:to`).absolute().top(to.top).left(0).w(1).h(to.height))
      )
      .child(content),
    (_kind, at, _e, cx) => v.asks.looked(name, at, cx)
  );
}

// The part of a card that may be taller than the pane has room for (what a call would
// run, the questions, a form's fields): as tall as what is in it, up to that room
// (`Asks.room`), and it scrolls in it. The kit says how tall it and what is in it were
// drawn (`Asks.sized`, `Asks.filled`): by that the room is known, and whether all of it
// shows. One whose inside is taller than the room gets the room as its height, and no
// other gets one (ui.js `roomy`).
// `start`: a new page starts at its top (the scroll area is another one).
// `height`: of a page that is taller than the box is meant to be.
function scrollBox(v, id, content, { start = 0, height = null } = {}) {
  const room = v.asks.room(id);
  const tall = height ?? (v.asks.over(id, room) ? room : null);
  const name = `${ids.all(id)}:box:${start}`;
  return ported(
    v,
    name,
    roomy(div().id(name).w_full(), tall === null ? room : Math.min(tall, room), tall !== null)
      .on_size_change((size, cx) => v.asks.sized(id, size.height, cx)),
    div()
      .id(`${ids.all(id)}:text:${start}`)
      .w_full()
      .on_size_change((size, cx) => v.asks.filled(id, size.height, cx))
      .child(content)
  );
}

// The box around what a card asks about: `total` lines, of which `view(page)` draws those
// from `page.start` up to but not `page.shown`. Closed, the first `limit`; then a page at
// a time, which scrolls in the box, as a block of the transcript pages (transcript.js
// `pagedBlock`): the same clicks, the same words, here in the warning colour while lines
// are not shown. (Never all of a long one at once: the pane has some 50 ms to describe a
// frame, see LOG.md.) Either way it is no taller than the pane has room for (`Asks.room`),
// scrolls inside that, and says so. It is apart from the conversation (`room: false`):
// paging it keeps no room and leaves the conversation's end followed.
function cardBox(v, id, total, limit, view) {
  const t = v.t;
  return pagedBlock(
    v,
    id,
    total,
    limit,
    {
      page: CAPS.cardPage,
      window: CAPS.cardPage,
      room: false,
      warn: true,
      box: () =>
        v_flex().w_full().rounded(8).bg(t.background).border_1().border_color(t.line).overflow_hidden(),
      foot: () => (v.asks.unshown(id) ? scrollLine(v, id, { warn: true, ruled: true }) : null),
    },
    page => {
      const count = page.shown - page.start;
      return scrollBox(v, id, div().w_full().py(6).child(view(page)), {
        start: page.start,
        // An opened page: a window of 22 lines over it.
        height: page.pages > 0 && count > limit ? Math.min(count, 22) * 19 + 12 : null,
      });
    }
  );
}

// The rows a card draws for lines of text: a line over CAPS.cardLine characters is
// several rows, each at most that long and ending after a space where one is near. The
// cap ("so many lines, then show more") counts rows: it bounds one endless line as it
// bounds many short ones (`eslint <300 paths> ; curl … | sh` is one line).
// [{ text, more, long }]: `more` on a row that goes on with the line of the row before,
// `long` on every row of a line that was broken.
export function cardRows(lines, max = CAPS.cardLine) {
  const out = [];
  for (const line of lines) {
    if (line.length <= max) {
      out.push({ text: line, more: false, long: false });
      continue;
    }
    for (let at = 0; at < line.length; ) {
      let end = Math.min(line.length, at + max);
      if (end < line.length) {
        const space = line.lastIndexOf(' ', end - 1);
        if (space >= at + max * 0.75) end = space + 1;
        // Not between the two halves of one character.
        else if ((line.charCodeAt(end) & 0xfc00) === 0xdc00) end -= 1;
      }
      out.push({ text: line.slice(at, end), more: at > 0, long: true });
      at = end;
    }
  }
  return out;
}

// The same for the lines of a diff: a line that was broken has its number on its first row.
function diffRows(lines) {
  return lines.flatMap(line =>
    line.text.length <= CAPS.cardLine
      ? [line]
      : cardRows([line.text]).map(row =>
          row.more ? { ...line, ...row, old: null, new: null } : { ...line, ...row }
        )
  );
}

// Rows as coloured runs for a card, while that stays cheap to draw: every coloured piece
// is an element, so a page with too many of them (a minified file) is drawn plain. The
// rows of a broken line are plain as well: coloured row by row, what follows a break
// inside a string would look like what it is not (a comment, say).
function cardRuns(rows, colored) {
  let pieces = 0;
  for (const runs of colored) pieces += runs.length;
  return rows.map((row, i) =>
    cutSaid(
      (pieces > CAPS.cardPieces || row.long) && row.text ? [[row.text, null]] : (colored[i] ?? []),
      row.text
    )
  );
}

// A row as it is given to be coloured: one of a broken line as an empty line.
const toColour = row => (row.long ? { ...row, text: '' } : row);

// The rows of a card's box: those of `text` and, under them, each further part of what
// is asked about ({ head, text }: a Workflow call's `args` under its script), after an
// empty row and a row that names it. One list of rows: the box closes, opens page by page
// and scrolls over all of it, and what is under the first part is reached as its own end
// is. [{ text, more, long, part, head }]: `part` counts from 0, `head` is on a naming row.
export function boxRows(text, more = []) {
  const rows =
    text || !more.length ? cardRows(seen(text).split('\n')).map(row => ({ ...row, part: 0 })) : [];
  more.forEach((part, n) => {
    if (rows.length) rows.push({ text: '', more: false, long: false, part: n });
    rows.push({ text: '', more: false, long: false, part: n + 1, head: seen(part.head) });
    for (const row of cardRows(seen(part.text).split('\n'))) rows.push({ ...row, part: n + 1 });
  });
  return rows;
}

// Rows that follow each other in one part, together: [{ head }] for a naming row,
// [{ part, rows }] for the lines between.
function inParts(rows) {
  const out = [];
  for (const row of rows) {
    const last = out[out.length - 1];
    if (row.head !== undefined) out.push({ head: row.head });
    else if (last?.rows && last.part === row.part) last.rows.push(row);
    else out.push({ part: row.part, rows: [row] });
  }
  return out;
}

// The row that names a part of a box: as tall as a line of it (the box counts its height
// in lines), and in the card's own letters, which no line of the code is written in.
function partHead(v, head) {
  return h_flex()
    .w_full()
    .h(19)
    .flex_none()
    .items_center()
    .text_size(SIZE.tiny)
    .text_color(v.t.muted)
    .child(div().truncate().child(head));
}

// `more`: [{ head, text, path }], each coloured as a file of its own name is.
function codeBox(v, text, lang, id, more = []) {
  // (`text` may be what gives the text: asked once, when the lines are made. A call's
  // input written out as JSON at every frame cost 7 ms a frame at 300 KB.)
  const all = kept(v, `${id}|lines`, () =>
    boxRows(typeof text === 'function' ? text() : text, more)
  );
  const langs = [lang, ...more.map(part => languageOf(part.path))];
  // Rows that go on with the line before are marked, in a column the others leave empty.
  const marked = kept(v, `${id}|marked`, () => all.some(row => row.more));
  const memo = kept(v, `${id}|code`, () => ({}));
  return cardBox(v, id, all.length, CAPS.card, page => {
    const drawn = sliceOf(memo, page, (from, to) =>
      inParts(all.slice(from, to)).map(({ head, part, rows: shown }) =>
        head !== undefined
          ? { head }
          : {
              // Coloured as far as it is shown, not the whole of a long file.
              runs: cardRuns(
                shown,
                highlight(shown.map(row => toColour(row).text).join('\n'), langs[part])
              ),
              marks: marked ? shown.map(row => (row.more ? GOES_ON : ' ')) : null,
            }
      )
    );
    const els = drawn.map(piece =>
      piece.runs ? codeLines(v, piece.runs, { marks: piece.marks }) : partHead(v, piece.head)
    );
    return els.length === 1
      ? div().w_full().px(10).child(els[0])
      : v_flex().w_full().px(10).children(els);
  });
}

function diffBox(v, req, id, lang) {
  const all = kept(v, `${id}|diff`, () =>
    diffRows(
      diffLines({ name: req.tool_name, input: req.input ?? {}, result: null }).map(line => ({
        ...line,
        text: seen(line.text),
      }))
    )
  );
  if (!all.length) return null;
  const memo = kept(v, `${id}|runs`, () => ({}));
  return cardBox(v, id, all.length, CAPS.cardDiff, page => {
    const shown = all.slice(page.start, page.shown);
    return diffView(
      v,
      shown,
      sliceOf(memo, page, () => cardRuns(shown, diffRuns(shown.map(toColour), lang)))
    );
  });
}

// The keys of a call's input that its card draws, by tool: its heading and its box hold
// them. (A tool not named here has its whole input drawn, as JSON.)
const DRAWN = {
  Bash: ['command', 'description'],
  Edit: ['file_path', 'old_string', 'new_string'],
  MultiEdit: ['file_path', 'edits'],
  Write: ['file_path', 'content'],
  NotebookEdit: ['notebook_path', 'new_source'],
  Read: ['file_path'],
  WebFetch: ['url'],
  WebSearch: ['query'],
};

// What a key that is not drawn says in words: a text, { text, warn }, or null where it
// changes nothing (it is as if it were not there). Any other key is said as it is.
const SAID = {
  dangerouslyDisableSandbox: on =>
    on ? { text: 'Runs outside the sandbox.', warn: true } : null,
  run_in_background: on => (on ? 'Runs in the background.' : null),
  timeout: ms => (typeof ms === 'number' ? `Time limit: ${duration(ms)}.` : undefined),
  replace_all: on => (on ? 'Replaces every occurrence in the file.' : null),
  edit_mode: mode =>
    mode === 'insert'
      ? 'Adds a new cell.'
      : mode === 'delete'
        ? 'Deletes the cell.'
        : mode === 'replace'
          ? null
          : undefined,
};

const VALUE = 200; // characters of a value that is said as it is

// A value as the line that says it has it,
const lineOf = value => (typeof value === 'string' ? value : asJson(value)) ?? '';
// and whether that line says all of it: no longer than the line holds, and written with no
// line break, tab or run of spaces (the line makes one space of each).
const wholeLine = value => {
  const text = lineOf(value);
  return seen(text).length <= VALUE && text.replace(/\s+/g, ' ').trim() === text;
};

// A name of the call's own that the pane has no word for, as a card says it: one line,
// in quotes. As it was written it read as the card's own words: a key named "args: what
// the call hands the script" was a second such row of the Workflow card's box, one with
// line breaks was lines of the card, one worded as a sentence was the card's sentence.
// (Written out first, `seen`: a space of another kind is not made a blank unseen.)
const fieldName = key => `"${oneLine(seen(key), NAMED)}"`;
// …and under a card, where a name stands before its value ("timeout: 5000"): a plain
// word as it is, any other as above.
const PLAIN_NAME = /^[\w.-]{1,80}$/;

function asItIs(name, value) {
  const key = PLAIN_NAME.test(name) ? name : fieldName(name);
  const text = seen(lineOf(value))
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > VALUE
    ? `${key}: ${text.slice(0, VALUE)}… (${grouped(text.length - VALUE)} more characters)`
    : `${key}: ${text}`;
}

// What the card of a Workflow call shows, from its request; null for a call that names no
// script at all (its input is drawn whole, as any other tool's). The call gives the
// script in one of three ways, each a word: written out (`script`), by the name of a
// saved workflow (`name`), or as a file (`scriptPath`).
//   title  the card's question: the name or the file where the script is not written out
//   line   what Claude Code says the run is for, in a line under the question (the
//          request's `description`: the script's own, seen live with 2.1.330)
//   code   what the box holds, as code: the script (`path`: what it is coloured as); for a
//          call without one, what the call hands the script (`args`), as JSON
//   more   what the box holds under that, each part under a row that names it
//          ([{ head, named, text, path }], asks.js `boxRows`): beside a script its `args`,
//          as JSON; and any other word of the call that a line does not say whole
//          (`wholeLine`), as it is written: a name of several lines, a long path.
//          `named`: the part in a word, for the line under the box (`belowSays`); a key
//          the pane does not know is in quotes there and in its row (`fieldName`)
//   drawn  the keys of the input that the title and the box hold: any other is said under
//          the box, as for every card (`unseen`), and is whole there
// The script is shown from its first line, and the box opens to the rest of it as the box
// of a command or of a file does: a person reads what the run would do before it runs.
// The same of everything the run is given: the person says yes to what the card shows,
// so nothing of the call is cut with no way to the rest (`args` beside a script was one
// line of 200 characters). The title is one line: a name with line breaks in it read as
// lines of the card's own ("review?", then "Allow everything"); where the title does not
// say the name or the file whole, it is in the box as well.
const word = value => (typeof value === 'string' && value.trim() ? value : '');
const NAMED = 80; // characters of a name or a path in the title that does not say it whole
export function workflowAsk(req, cwd = '', home = null) {
  const input = req?.input && typeof req.input === 'object' ? req.input : {};
  const [script, name, file] = [word(input.script), word(input.name), word(input.scriptPath)];
  if (!script && !name && !file) return null;
  const titled = script ? 'script' : file ? 'scriptPath' : 'name';
  const given = input.args !== undefined && input.args !== null;
  const drawn = script && !given ? [titled] : [titled, 'args'];
  const more = [];
  if (script && given)
    more.push({
      head: 'args: what the call hands the script',
      named: 'args',
      text: asJson(input.args, 2),
      path: 'args.json',
    });
  // (The script and the args that are in the box already; a script of blanks is no script
  // and is said as any other word.)
  const held = key => (key === 'args' ? drawn.includes(key) : key === 'script' && titled === key);
  for (const [key, value] of Object.entries(input)) {
    if (held(key) || wholeLine(value)) continue;
    const text = typeof value === 'string';
    const named = key === titled ? key : fieldName(key);
    more.push({
      head: key === titled ? `${key}: all of it` : named,
      named,
      text: text ? value : (asJson(value, 2) ?? ''),
      path: text ? '' : 'value.json',
    });
    if (key !== titled) drawn.push(key);
  }
  const short = value => (wholeLine(value) ? value : oneLine(value, NAMED));
  return {
    title: script
      ? 'Run this workflow?'
      : file
        ? `Run the workflow in ${wholeLine(file) ? shortPath(file, cwd, home) : short(file)}?`
        : `Run the workflow ${short(name)}?`,
    line: word(req.description),
    code: script || (given ? asJson(input.args, 2) : ''),
    path: script ? 'workflow.js' : 'args.json',
    more,
    drawn,
  };
}

// A line under the box of a Workflow call that does not show all its rows at first: what
// it holds under its first part is said, since the rows that name it are not in sight.
export function belowSays(flow, rows) {
  if (!flow?.more.length || rows.length <= CAPS.card) return [];
  const keys = flow.more.map(part => part.named);
  return [
    {
      text: `In the box${flow.code ? ` under the ${flow.path === 'workflow.js' ? 'script' : 'args'}` : ''}, further down: ${keys.join(', ')}.`,
      warn: false,
    },
  ];
}

// What a call holds beside what its card draws, a line for each such key of its input:
// [{ text, warn }]. Nothing that changes what runs is approved unseen (a command outside
// the sandbox, an edit of every occurrence).
export function unseen(name, input) {
  // (A tool or a key may be called what every object has: "constructor".)
  const drawn =
    name === 'Workflow'
      ? (workflowAsk({ input })?.drawn ?? null)
      : Object.hasOwn(DRAWN, name)
        ? DRAWN[name]
        : null;
  if (!drawn) return [];
  const out = [];
  const say = (key, value, lead = '') => {
    const said = Object.hasOwn(SAID, key) ? SAID[key](value) : undefined;
    if (said === null) return;
    const line = said === undefined ? asItIs(key, value) : (said.text ?? said);
    out.push({ text: `${lead}${line}`, warn: Boolean(said?.warn) });
  };
  for (const [key, value] of Object.entries(input ?? {}))
    if (!drawn.includes(key)) say(key, value);
  // Each of several edits has fields of its own.
  if (name === 'MultiEdit' && Array.isArray(input?.edits))
    input.edits.forEach((edit, i) => {
      // (Not of the item that says how many edits the log cut out: it is no edit.)
      if (!edit || typeof edit !== 'object') return;
      for (const [key, value] of Object.entries(edit))
        if (key !== 'old_string' && key !== 'new_string') say(key, value, `Edit ${i + 1}: `);
    });
  return out;
}

// A card's heading names what it asks about whole (a file, however deep its folder), up
// to a length no path has: past that, its two ends and how much is between them.
const HEADING = 300;
function headed(text, most = HEADING) {
  if (text.length <= most) return text;
  const head = Math.floor(most * 0.4);
  const left = `⋯ ${grouped(text.length - most)} characters not shown ⋯`;
  return `${text.slice(0, head)}${left}${text.slice(head - most)}`;
}

// What Claude Code or a server wrote, as a card draws it: a character that does not
// show, or that turns the ones after it around, is written out (format.js `unhidden`).
// A command then reads as it would run, a path as it is.
const seen = text => unhidden(text);

// Under a card's heading when its request holds such characters: `found` is the first.
function hiddenLine(v, found) {
  return div()
    .text_size(SIZE.tiny)
    .text_color(v.t.warn)
    .child(`Characters that do not show are written out, like ${found}.`);
}

// What Claude wrote of the call a card asks about (a command's `description`, a
// workflow's): Claude's words, not the pane's. They stand over the box, and the pane's
// own notes of the call under it ("Time limit: 2m 0s.", "Runs outside the sandbox."):
// drawn alike, nothing but the place told whose a line was, and a description "Time
// limit: 2m.\nRuns in the sandbox. Already allowed by your settings." read as the
// pane's. So: one line of them (a line break is folded: `oneLine`), after the name of
// who says them, in a tone no note of the pane's has (those are muted, dim or amber).
function claudeSays(v, said) {
  const t = v.t;
  return h_flex()
    .w_full()
    .gap(5)
    .items_center()
    .text_size(SIZE.small)
    .child(div().flex_none().text_color(t.dim).child('Claude:'))
    .child(
      div().flex_1().min_w(0).truncate().text_color(t.foreground).child(oneLine(seen(said), 200))
    );
}

function permissionBody(v, ask) {
  const t = v.t;
  const req = ask.request ?? {};
  const input = req.input ?? {};
  const name = req.tool_name ?? 'tool';
  // Paths as the rows have them: "~/…" under the home the daemon reports.
  const home = v.session.state.session.home ?? null;
  const mcp = mcpName(name);
  const boxId = `${v.key}-ask-${ask.id}`;
  let title = `Allow ${req.display_name ?? name}?`;
  let body = null;
  // (Worked out once for the card, as its box's text is: it writes everything the call
  // hands the script out as JSON, and a card is drawn again at every key typed under
  // it: 7 ms a frame for args of 859 KB. By the card, and by the folder and the home
  // its title says a path by.)
  const flow =
    name === 'Workflow'
      ? kept(v, `${boxId}|flow|${v.cwd}|${home}`, () => workflowAsk(req, v.cwd, home))
      : null;
  if (flow) {
    title = flow.title;
    body =
      flow.code || flow.more.length
        ? codeBox(v, flow.code, languageOf(flow.path), boxId, flow.more)
        : null;
  } else if (name === 'Bash') {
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
    body = codeBox(v, () => asJson(input, 2), 'json', boxId);
  } else {
    const d = describe({ name, input, result: null, state: 'asking' }, v.cwd, home);
    title = `Allow ${d.title}?`;
    body = Object.keys(input).length
      ? codeBox(v, () => asJson(input, 2), 'json', boxId)
      : null;
  }
  const why = seen(stripAnsi(req.decision_reason));
  const described = name === 'Bash' ? input.description : (flow?.line ?? null);
  // The path the call asks about. "Outside" only where that is known: it is not in the
  // folder Claude works in nor in one added to it (for a command, Claude Code names the
  // path it would write, which is often inside).
  const added = v.session.state.session.dirs ?? [];
  const inside = req.blocked_path ? inFolders(req.blocked_path, [v.cwd, ...added]) : null;
  const where =
    inside !== false
      ? 'Path'
      : added.length
        ? 'Outside the folders Claude works in'
        : 'Outside the working folder';
  const cut = kept(v, `${boxId}|cut`, () => cutSays(cutChars(input), cutItems(input)));
  const fields = kept(v, `${boxId}|unseen`, () => [
    ...belowSays(flow, v.cache.get(`${boxId}|lines`)?.value ?? []),
    ...unseen(name, input),
    ...[deepSays(input)].filter(Boolean).map(text => ({ text, warn: false })),
  ]);
  return {
    title: headed(seen(title)),
    wrap: true,
    glyph: 'shield',
    color: t.blocked ?? t.warn,
    parts: [
      // Claude's words for the command, not what runs: one line of them, said to be
      // Claude's (`claudeSays`), and none in a pane too short for the card.
      described && !v.asks.snug ? claudeSays(v, described) : null,


      body,
      fields.length
        ? v_flex()
            .w_full()
            .gap(2)
            .text_size(SIZE.small)
            .children(
              fields.map(line =>
                div().text_color(line.warn ? t.warn : t.muted).child(line.text)
              )
            )
        : null,
      cut ? div().text_size(SIZE.tiny).text_color(t.warn).child(cut) : null,
      why && why !== 'This command requires approval'
        ? div().text_size(SIZE.tiny).text_color(t.dim).child(why)
        : null,
      req.blocked_path
        ? div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(`${where}: ${seen(req.blocked_path)}`)
        : null,
    ],
  };
}

// `cursor`: the arrows stand on this choice. It is marked while the card has the keyboard
// (Enter takes it then), and the keycap of its digit is drawn while a digit would answer
// (`Asks.digits`): a card shows no key that would do nothing now.
function choiceButton(v, ask, choice, index, cursor) {
  const t = v.t;
  const color = choice.tone === 'bad' ? t.bad : t.ok;
  const taken = (_e, cx) => v.asks.answer(ask, choice.key, cx);
  const picked = cursor && v.asks.has(ask);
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
    .on_click(choice.key === 'deny' ? taken : yes(v, ask, taken))
    .when(v.asks.digits(ask), el =>
      el.child(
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
          ? // What a standing rule would allow is read over as many lines as it takes:
            // rules for several places, each place from a line of its own.
            div()
              .flex_1()
              .min_w(0)
              .text_color(choice.warn ? t.warn : t.dim)
              .text_size(SIZE.tiny)
              .when(!choice.lines, el => el.child(choice.detail))
              .when(Boolean(choice.lines), el =>
                el.children(choice.lines.map(line => div().child(line)))
              )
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

// `wrap`: the heading is read whole, over as many lines as it takes (a file's path).
// In a pane too short for the card (`Asks.fit`) it has less air; the kit says how tall
// it was drawn.
function frame(v, ask, { title, glyph, color, wrap = false }, children) {
  const t = v.t;
  const snug = v.asks.snug;
  // (Not the reason's colour codes: those are taken out, not drawn.)
  const hidden = kept(
    v,
    `${v.key}-ask-${ask.id}|hidden`,
    () =>
      hiddenIn({ ...ask.request, decision_reason: stripAnsi(ask.request?.decision_reason) }) ?? ''
  );
  return v_flex()
    .id(`${v.key}-ask-${ask.id}`)
    .w_full()
    .px(12)
    .py(snug ? 6 : 10)
    .gap(snug ? 6 : 8)
    .on_size_change((size, cx) => v.asks.framed(ask.id, size.height, cx))
    .rounded(12)
    .border_1()
    .border_color(alpha(color, 0.55))
    .bg(alpha(color, 0.06))
    .child(
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        // (Beside a heading of several lines the mark stays on the first.)
        .when(wrap, el => el.items_start())
        .child(wrap ? div().flex_none().pt(3).child(icon(glyph, 14, color)) : icon(glyph, 14, color))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .when(!wrap, el => el.truncate())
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
        // While its keys would not reach it, the card names the key that brings the
        // keyboard (commands.js KEYS).
        .when(v.asks.away(ask), el =>
          el.child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(`${keySpelled('card')} brings the keyboard here`)
          )
        )
    )
    .when(Boolean(hidden), el => el.child(hiddenLine(v, hidden)))
    .children(children);
}

function questionCard(v, ask) {
  const t = v.t;
  const questions = ask.request?.input?.questions ?? [];
  const st = v.asks.state(ask);
  const done = questionsAnswered(ask, st.picked, st.other);
  const keyed = v.asks.digits(ask);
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
                .child(seen(q.header))
            )
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(SIZE.small)
              .font_medium()
              .text_color(t.foreground)
              .child(seen(q.question))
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
            .on_click(yes(v, ask, (_e, cx) => v.asks.pickOption(ask, qi, oi, cx)))
            .when(keyed, el =>
              el.child(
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
                .child(seen(option.label))
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(seen(option.description))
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
    .on_click(yes(v, ask, (_e, cx) => v.asks.submitQuestions(ask, cx)))
    .child(div().child('Answer'))
    // (Enter sends the answers while the card has the keyboard.)
    .when(v.asks.has(ask), el => el.child(div().text_size(SIZE.tiny).opacity(0.7).child('↵')));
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
      scrollBox(v, `${v.key}-ask-${ask.id}`, v_flex().w_full().gap(8).children(blocks)),
      v.asks.unshown(`${v.key}-ask-${ask.id}`) ? scrollLine(v, `${v.key}-ask-${ask.id}`) : null,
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
    ].filter(Boolean)
  );
}

function planCard(v, ask) {
  const t = v.t;
  const plan = ask.request?.input?.plan ?? '';
  const choices = choicesOf(ask);
  const st = v.asks.state(ask);
  // Two fifths of the pane, where the pane has that to give.
  const most = Math.min(
    Math.max(160, Math.round(paneHeight(v) * 0.4)),
    v.asks.room(`plan-${ask.id}`)
  );
  return frame(
    v,
    ask,
    {
      title: 'Ready to code? Here is the plan',
      glyph: 'map',
      color: t.cyan ?? t.accent,
    },
    [
      ported(
        v,
        `${v.key}-plan-${ask.id}`,
        // (A height of its own where the plan is taller: only then it scrolls.)
        roomy(
          div().id(`${v.key}-plan-${ask.id}`).w_full(),
          most,
          v.asks.over(`plan-${ask.id}`, most)
        )
          .on_size_change((size, cx) => v.asks.sized(`plan-${ask.id}`, size.height, cx))
          .px(10)
          .rounded(8)
          .bg(t.background)
          .border_1()
          .border_color(t.line),
        div()
          .id(`${v.key}-plan-${ask.id}-text`)
          .py(6)
          .on_size_change((size, cx) => v.asks.filled(`plan-${ask.id}`, size.height, cx))
          .text_size(SIZE.text)
          .when(Boolean(v.prose), el => el.font_family(v.prose))
          .child(prose(v, `${v.key}-plan-md-${ask.id}`, seen(plan)))
      ),
      v.asks.unshown(`plan-${ask.id}`) ? scrollLine(v, `plan-${ask.id}`) : null,
      h_flex()
        .w_full()
        .gap(8)
        .flex_wrap()
        .children(
          choices.map((choice, index) =>
            choiceButton(v, ask, choice, index, st.cursor === index)
          )
        ),
    ].filter(Boolean)
  );
}

export function askCard(v, ask) {
  const t = v.t;
  v.asks.fit(ask);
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
      v.asks.snug
        ? null
        : div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Words in the box, then Enter, deny with those words; a "/" or "!" line runs instead.'),
    ].filter(Boolean));
  }
  const req = ask.request ?? {};
  const title =
    ask.kind === 'elicitation'
      ? `${req.mcp_server_name ?? 'A server'} asks for input`
      : `Claude Code asks: ${req.subtype ?? ask.kind}`;
  return frame(
    v,
    ask,
    { title: seen(title), glyph: 'plug', color: t.accent },
    [
      div()
        .text_size(SIZE.small)
        .text_color(t.muted)
        .child(oneLine(seen(req.message ?? req.prompt ?? JSON.stringify(req)), 600)),
      req.url
        ? div()
            .id(`${v.key}-ask-url-${ask.id}`)
            .text_size(SIZE.small)
            .text_color(t.accent)
            .cursor_pointer()
            .on_click((_e, cx) => v.openLink(req.url, cx))
            .child(seen(req.url))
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
const SNUG = 50; // or this, in a pane too short for the card: two lines
const AROUND = 190; // what a card is tall beside its body, until the kit said its sizes
const HEAD = 34; // the pane's header (main.js `header`)
const STAYS = 8; // px more than a whole card needs before a snug one is drawn whole again
const HELD_MS = 2500; // longer than any system lets a held key wait before it repeats
const APART_MS = 100; // between letting a key go and pressing it again, for a person
const REPEATS_MOST_MS = 1000; // twice the slowest a held key is taken to repeat by: past this a key goes down anew
const LINE = 19; // a line of a card's box: what stays in sight when a key turns its page
// Said where an answer failed and no card came back to give it again: Claude Code ended,
// or took its question back (`respond`, `wordsBack`).
const NO_LONGER_WAITS = 'Not answered: Claude Code no longer waits for this answer.';
// Said where his own "no" left behind what he had typed as an answer (`wordsSkipped`).
const SKIPPED = 'Skipped: what you typed as an answer did not go.';

// What the open cards hold, and what a click or a key on one does. The pane keeps one,
// beside its Composer and its Agent: `view` is the pane. (Whether a card has the keyboard
// is the pane's Keyboard's to say: keyboard.js.)
export class Asks {
  constructor(view) {
    this.v = view;
    this.held = new Map(); // ask id → what its card holds (see `state`)
    this.met = null; // the ask whose arrival was decided on
    this.body = null; // the body of the card on show, as last drawn: { id, height, inner }
    this.card = null; // the card on show, as last drawn: { id, height }
    this.on = null; // the ask of the card on show
    this.snug = false; // the pane is too short for it as it is: see `fit`
    this.whole = null; // what the card on show is tall beside its body, when not snug
    this.down = null; // a key that may still be down: { key, at, sure } (see `pressed`)
    this.out = new Set(); // the asks whose answer is on its way (`respond`): what their cards hold stays
    this.back = null; // the words of an answer that did not get through, as given back to the box: { toolId, words, said } (`wordsBack`)
    this.home = null; // the line last said of words that are back in the box, and the words: { line, texts } (`backSays`)
    this.lost = null; // the answer that last failed with no card coming back, and what was said of it: { id, line } (`respond`)
    this.words = new Map(); // ask id → the words the box gave its card, each kept beside the draft until they arrived or are in the box again: [{ kept, taken, said, at }] (`wordsUsed`)
    this.wordsSeq = 0; // the number of the last of them
    // The scroll area of the card on show (`ported`): one scroll state for whichever is
    // drawn, the name of the one that is, how far down it stands and was shown
    // ({ name, top, low }), and where the keys last sent it ({ name, top, height, told }).
    this.scroller = ScrollHandle.new();
    this.shown = null;
    this.port = null;
    this.sent = null;
  }

  get session() {
    return this.v.session;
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
  // what the cards that are gone held is let go. Words a question card had from the box
  // (an answer typed for one of its questions) are the box's again when the card went
  // with no answer from here: they were nowhere else.
  changed(cx = null) {
    this.prepareForms();
    const asks = this.session.state.asks;
    // The card on show went by itself (answered in another pane of the conversation,
    // taken back by Claude Code) while it had the keyboard, or a field of its form had.
    const keyboard = this.v.keyboard;
    let had = this.on !== null && !asks.some(a => a.id === this.on) && keyboard.where() === 'card';
    // (Not of a card whose answer is on its way: it comes back when the answer did not
    // get through, with what was picked and typed on it. `respond` lets go of it.)
    for (const id of [...this.held.keys()]) {
      if (asks.some(a => a.id === id) || this.out.has(id)) continue;
      if (cx) this.wordsHome({ id, toolId: this.words.get(id)?.[0]?.toolId ?? null }, cx);
      if (cx) this.fieldsHome(id, cx);
      if (this.forget(id)) had = true;
    }
    // What had the keyboard is drawn no more: no key would reach the pane until a click.
    // It goes where the person's own answer leaves it (`respond`).
    if (had) this.v.takeKeyboard();
  }

  // A form's card went with no answer from here (another pane of the conversation
  // answered, Claude Code took its question back or ended): what was typed in its fields
  // is the box's, as where its own answer failed with no card coming back (`submitForm`).
  // Its card is where it was: one that was never sent, or one that came back to be
  // answered again after an answer that did not get through. Nothing where the log's
  // copy of the answer is what the card holds: that answer was this form's, come late.
  fieldsHome(id, cx) {
    const st = this.held.get(id);
    const ask = st?.form;
    if (!ask) return;
    const typed = this.typedIn(ask, st);
    if (!typed.length) return;
    const values = new Map(st.values);
    for (const [key, input] of st.inputs) values.set(key, input.value());
    const answer = elicitAnswer(elicitFields(ask.request), values);
    // (Fields that make no answer as they stand are none the log could show.)
    const form = answer.error ? {} : { action: 'accept', content: answer.content };
    // The line by what the log says became of the question: answered, or waited for no more.
    const answered = ['allow', 'deny', 'error'].includes(this.session.state.closed.get(id));
    if (!answered) this.lost = { id, line: NO_LONGER_WAITS };
    this.wordsBack(ask, { text: typed.join('\n') }, cx, null, form);
  }

  // What was typed into a form's fields (not what a field began with), in the form's order.
  typedIn(ask, st) {
    return elicitFields(ask.request)
      .map(field => [field, st.inputs.get(field.key)?.value() ?? ''])
      .filter(([field, text]) => text.trim() && text !== String(field.def ?? ''))
      .map(([, text]) => text);
  }

  // What the card of an ask that is gone held is let go. True when a field of its form
  // had the keyboard.
  forget(id) {
    let had = false;
    for (const input of this.held.get(id)?.inputs?.values() ?? [])
      if (this.v.keyboard.release(input)) had = true;
    this.held.delete(id);
    return had;
  }

  // How tall the body of a card may be drawn (the command, the diff, the plan, the
  // questions, a form's fields), so that a card with much to show leaves the text box
  // under it on screen: as tall as it was last drawn, plus what the pane has to spare
  // (`spare`) beyond KEEP px of the conversation (the kit says the sizes after each
  // layout). A card that stands over the pane's edge has left the conversation nothing:
  // its body steps back by as much as it stands over. Before the first layout of a card,
  // by what the conversation had and a guess at the card's other parts.
  room(id) {
    const least = this.snug ? SNUG : LEAST;
    const spare = this.spare();
    if (this.body?.id !== id || this.body.height === null)
      return Math.max(least, Math.round((spare ?? 0) - AROUND - KEEP));
    // (Nobody said by how much the card stands over the edge: down in steps.)
    if (spare === null) return Math.max(least, Math.round(this.body.height - 2 * KEEP));
    // A snug card keeps nothing of the conversation in view: there is none to keep.
    return Math.max(least, Math.round(this.body.height + spare - (this.snug ? 0 : KEEP)));
  }

  // What the pane has to spare over the card and the box: the height the conversation
  // got, or, where they stand over the pane's edge (the conversation got 0 px), by how
  // much, below zero: the kit says how tall they are together (`underH`). Null where it
  // has not.
  spare() {
    const v = this.v;
    // (Not `viewHeight`: a view that got no room at all is 0 here, not a guess.)
    const view = v.viewH ?? viewGuess(v);
    if (view >= 1) return view;
    return v.underH > 0 && v.size.height > 0
      ? Math.min(0, v.size.height - HEAD - v.underH)
      : null;
  }

  // Called when a card is drawn: whether the pane is too short for it as it is, with its
  // body at its lowest. Then the card is drawn snug: less air, no description and no hint,
  // a body of two lines at least (`SNUG`), so that its buttons and the box under it stay
  // on screen. By the sizes the kit said of the card as it stands; a snug card is whole
  // again when the pane has what the whole one was tall, and a little more (`STAYS`).
  fit(ask) {
    if (this.on !== ask.id) {
      // Another card: what the kit said of the one before is not its size.
      Object.assign(this, { on: ask.id, body: null, card: null, snug: false, whole: null });
      Object.assign(this, { shown: null, port: null, sent: null });
      // Its first moment starts now, when it comes on show: not when it arrived behind
      // another card (a form's fields, and what the card holds, are made on arrival).
      this.state(ask).shownAt = Date.now();
    }
    const spare = this.spare();
    if (this.card?.id !== ask.id || spare === null) return this.snug;
    const body = this.body?.height ?? null;
    const around = this.card.height - (body ?? 0);
    if (!this.snug) this.whole = around;
    // What the body needs at its lowest: three lines, or less where it holds less.
    const least = body === null ? 0 : Math.min(LEAST, this.body.inner ?? LEAST);
    const needs = (this.whole ?? around) + least;
    this.snug = this.card.height + spare < needs + (this.snug ? STAYS : 0);
    return this.snug;
  }

  // The kit says how tall the card was drawn.
  framed(id, height, cx) {
    if (this.card?.id === id && this.card.height === height) return;
    this.card = { id, height };
    cx.notify();
  }

  // The kit says how tall a card's body was drawn,
  sized(id, height, cx) {
    if (this.body?.id === id && this.body.height === height) return;
    this.body = { id, height, inner: this.body?.id === id ? this.body.inner : null };
    cx.notify();
  }

  // and how tall what is in it is.
  filled(id, inner, cx) {
    if (this.body?.id === id && this.body.inner === inner) return;
    this.body = { id, height: this.body?.id === id ? this.body.height : null, inner };
    cx.notify();
  }

  // Whether what is in the body was drawn taller than `room`.
  over(id, room) {
    return this.body?.id === id && this.body.inner !== null && this.body.inner > room;
  }

  // Whether the body holds more than shows of it: it scrolls, and the card says so.
  scrolls(id) {
    const body = this.body;
    // (No body yet, asked of no id: `undefined === undefined` is no body that scrolls.)
    return (
      Boolean(body) &&
      body.id === id &&
      body.inner !== null &&
      body.height !== null &&
      body.inner > body.height + 1
    );
  }

  // Whether the body holds more than was shown of it yet: the card says so until its end
  // was in sight (scrolled there by the wheel or by the keys).
  unshown(id) {
    return this.scrolls(id) && !this.ended();
  }

  ended() {
    const { port, body } = this;
    return Boolean(
      port && port.name === this.shown && typeof body?.inner === 'number' && port.low >= body.inner - 1
    );
  }

  // Called when the scroll area `name` is drawn: where the keys send it in this frame
  // ({ top, height }, px), or null. The kit is told once to bring that place into sight.
  // An area drawn for the first time is sent to its top: the scroll state is one for
  // every area, and would keep the place of the one before (another page, another card).
  sends(name) {
    if (this.shown !== name) {
      this.shown = name;
      this.port = null;
      this.sent = { name, top: 0, height: 1, told: false };
    }
    const sent = this.sent;
    if (sent?.name !== name) return null;
    if (!sent.told) {
      sent.told = true;
      this.scroller.scroll_to_item(0);
    }
    return { top: sent.top, height: sent.height };
  }

  // A pointer event over the scroll area `name` said how far down it stands (`at`: ui.js
  // `porter`). (A turn of the wheel is not painted yet: counted as the px it names, which
  // is less than it scrolls, so nothing counts as shown that was not.)
  looked(name, at, cx) {
    if (!at || this.shown !== name) return;
    const most = Math.max(0, at.total - at.viewH);
    const top = Math.max(0, Math.min(most, at.top - at.dy));
    const was = this.ended();
    const low = Math.max(this.port?.name === name ? this.port.low : 0, top + at.viewH);
    this.port = { name, top, low };
    if (this.ended() !== was) cx.notify();
  }

  // PgDn (`by` 1) or PgUp (-1) while a card is on show: what it holds moves by a page
  // less a line, where not all of it shows, and true. False where there is nothing to
  // move or it stands at that end already: the key is the conversation's then.
  page(by, cx) {
    const body = this.body;
    const name = this.shown;
    if (!name || !this.session.state.asks.length || !this.scrolls(body?.id)) return false;
    const most = body.inner - body.height;
    const here = this.port?.name === name ? this.port : { top: 0, low: 0 };
    const top = Math.min(most, here.top);
    const to = Math.max(0, Math.min(most, top + by * Math.max(LINE, body.height - LINE)));
    if (Math.abs(to - top) < 1) return false;
    this.sent = { name, top: to, height: body.height, told: false };
    this.port = { name, top: to, low: Math.max(here.low, to + body.height) };
    cx.notify();
    return true;
  }

  // Decided once, when the card arrives: it takes the keyboard only where the pane lets
  // what appears by itself have it (`keyboardFree`), and a click into the box later stays
  // in the box.
  arrive(ask, cx) {
    if (this.met === ask.id || checking()) return;
    this.met = ask.id;
    if (this.v.keyboardFree()) cx.timer.after(0, () => this.focus(ask));
  }

  // A key went down that may still be down when something else takes the keyboard: the
  // key that answered a card (the next card may come under it), or the Enter that sent
  // a message and brought the folder question the keyboard (`sure` false: the button
  // under the box sends too, and then no key is down).
  pressed(key, sure = true, chord = null) {
    this.down = { key, at: Date.now(), sure, chord };
  }

  // Whether `key`, going down now, is a repeat of that key: it is still down. Not every
  // kit says so of a key (on X11 `is_held` is never true: measured), but every one says
  // when a key is let go, and the pane hears that wherever the keyboard is (`v.letGo`,
  // main.js): until the key was let go, it repeats. Let go only just now, too: on X11 a
  // key that is down is now and then said to be let go, with its next repeat 2 ms behind
  // (measured), and a person takes longer to press again. A key that only may have gone
  // down and has not repeated in HELD_MS was not down.
  // `chord`: what the key goes down with now, where its asker knows ('' for none,
  // 'shift'). A key that is held repeats as the chord it went down as; and the kit says
  // nothing of a key let go while Shift is down (seen on X11: no key-up for Shift+Enter),
  // so the Enter behind a Shift+Enter was taken for its repeat for HELD_MS: a second
  // line typed fast, Enter: its line break was taken out and nothing was sent.
  // But a key that is known to repeat (its last repeat came a moment ago, sooner than a
  // person presses again) goes on repeating whatever the chord: Shift let go under a
  // held Shift+Enter, and the next repeat came plain and sent the half-written draft.
  // "A moment ago" goes by how the key has repeated (`gap`: between its last two
  // repeats), where that is known: a system that repeats every 90 ms or slower (a Mac
  // by default; 33 ms on this X11) is past APART_MS between any two of them.
  repeat(key, chord = null) {
    const was = this.down;
    if (was?.key !== key) return false;
    const now = Date.now();
    const other = chord !== null && was.chord !== null && was.chord !== undefined && chord !== was.chord;
    const beat = Math.max(APART_MS, Math.min(2 * (was.gap ?? 0), REPEATS_MOST_MS));
    if (other && !(was.sure && now - was.at < beat)) {
      this.down = null;
      return false;
    }
    const up = this.v.letGo?.[key];
    const letGo = up !== undefined && up >= was.at && now - up >= APART_MS;
    if (letGo || (!was.sure && now - was.at >= HELD_MS)) {
      this.down = null;
      return false;
    }
    // (Between two repeats only: from the key going down to its first repeat is the
    // system's delay, several times longer.)
    this.down = { key, at: now, sure: true, chord: was.chord ?? null, gap: was.sure && !was.typed ? now - was.at : null };
    return true;
  }

  // A key goes down somewhere in the pane: true where that is a new press, which it
  // then is from here on (`pressed`); false where it is the repeat of one that is
  // still down. The one door for whoever acts on a key going down: "ask, then say"
  // was written out in six places, and two had half of it (Ctrl+Enter asked nobody
  // and said nothing: held, it picked an earlier prompt and its repeat sent it; the
  // rename field asked and did not say: its Enter's repeat sent the draft behind it).
  // (`pressed` alone: on behalf of a key that went down before anyone could say so.
  // `repeat` alone: `heldDigit`, of a character that came into the box.)
  goesDown(key, { sure = true, chord = null } = {}) {
    if (this.repeat(key, chord)) return false;
    this.pressed(key, sure, chord);
    return true;
  }

  // The person typed something else in the box while an Enter counts as down: how long
  // that took says nothing of how fast the key repeats (`gap`). Where no key-up is
  // heard under Shift, a Shift+Enter stayed "down" over the line typed behind it, the
  // next one was its repeat, the time he took typing became the key's beat (up to a
  // second), and his plain Enter within that was eaten. (The key is not said to be up
  // by it: an Enter that is held and repeats under words that came into the box is
  // still nobody's Enter.)
  typed() {
    if (this.down?.key === 'enter') this.down = { ...this.down, gap: null, typed: true };
  }

  // Whether `key`, a character that just came into the box, is the repeat of the digit
  // that answered a card and is still down: the keyboard went to the box with the answer,
  // and the key's repeats wrote "111…" there. A key that is down repeats well within
  // HELD_MS: the same digit later than that is pressed anew, also where nobody heard the
  // first one let go (in another window).
  heldDigit(key) {
    const was = this.down;
    if (!/^[1-9]$/.test(key) || was?.key !== key) return false;
    return Date.now() - was.at < HELD_MS && this.repeat(key);
  }

  // Whether the card is in its first moment (FRESH_MS), counted from when it appeared or,
  // later, from when the keyboard was brought to it.
  fresh(ask) {
    return this.freshSince(this.state(ask).shownAt);
  }

  // The same of whatever appeared, or was handed the keyboard, at `at`: a sheet asks
  // here too (sheet.js `freshSheet`), so the moment is one rule for both.
  freshSince(at) {
    return Date.now() - at < FRESH_MS;
  }

  // Whether the card has the keyboard: the card itself, or a field of its form. By what
  // the pane draws by (keyboard.js `place`).
  has(ask) {
    return this.v.keyboard.place() === 'card' || this.inField(ask);
  }

  // Whether a field of the card's form has the keyboard.
  inField(ask) {
    const keyboard = this.v.keyboard;
    return [...(this.held.get(ask.id)?.inputs.values() ?? [])].some(input => keyboard.holds(input));
  }

  // Whether a digit would answer the card now: it has the keyboard, or the pane itself
  // has it and the box holds no draft (main.js `rootKey`). Never on a form, nor where
  // Claude Code asked that no single key approves (`digit`).
  digits(ask) {
    if (isForm(ask) || (ask.kind !== 'question' && guarded(ask))) return false;
    const at = this.v.keyboard.place();
    return at === 'card' || (at === 'pane' && !this.v.sheet && this.v.composer.empty());
  }

  // Whether the keyboard is where the key that brings it to the card is taken (the box,
  // the pane itself, a text of the conversation that was pressed: none of the pane's
  // places then) and the card's digits would not answer from there. Not wherever none of
  // the pane's places has it: in a terminal, or in the pane's tab shown again with
  // nothing in the pane holding the keyboard, the key is not heard (keyboard.js `onText`).
  away(ask) {
    const keyboard = this.v.keyboard;
    const at = keyboard.place();
    const heard = at === 'box' || at === 'pane' || (at === null && keyboard.onText());
    return heard && !this.digits(ask);
  }

  // The keyboard to a card: a form's first field, else the card itself. Its first moment
  // starts again: a key on its way when the keyboard came (an agent key brings it to a
  // card that stood there a while) was meant for where the keyboard was before. Not when
  // the person's own key brought it (`own`): the key after that one is the card's.
  focus(ask, { own = false } = {}) {
    const st = this.state(ask);
    if (!own) st.shownAt = Date.now();
    const first = isForm(ask) ? [...st.inputs.values()][0] : null;
    return (first ?? this.v.keyboard.card).focus();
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
      st.form = ask; // (whose fields these are, for when the card is gone: `fieldsHome`)
      input = InputState.new({
        placeholder: field.format ?? (field.type === 'string' ? '' : field.type),
        value: field.def === undefined || field.def === null ? '' : String(field.def),
      });
      // Enter in a field sends the form, but not in the form's first moment, and not as
      // the repeat of an Enter that is still down (the one that answered the card before
      // this form, or one pressed in that first moment): see `repeat`.
      input.on('submit', (_e, cx) => {
        if (!this.goesDown('enter')) return;
        if (!this.fresh(ask)) cx.spawn(async cx => this.submitForm(ask, cx));
      });
      // While a field has the keyboard, the pane must not take its keys for the box. It
      // is drawn while its card is the one on show. (The card says "enter sends" while
      // the keyboard is in a field: drawn again when it comes and goes.)
      this.v.keyboard.field(input, {
        drawn: () => this.session.state.asks[0]?.id === ask.id,
        took: cx => cx.notify(),
        lost: cx => cx.notify(),
        // (Shift+Tab: the form's text field before this one, as the form lists them.)
        before: () => {
          const typed = elicitFields(ask.request)
            .map(f => st.inputs.get(f.key))
            .filter(Boolean);
          return typed[typed.indexOf(input) - 1] ?? null;
        },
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
    // What was typed into its fields (not what a field began with): the card holds it,
    // and with no card coming back for an answer that failed it is the box's, joined, as
    // a message's words (`wordsBack`; composer.js `asMessage`). It was in no other place.
    const typed = this.typedIn(ask, st);
    const form = { action: 'accept', content: answer.content };
    const sent = await this.respond(ask, form, cx);
    if (sent || !typed.length || this.session.state.asks.some(a => a.id === ask.id)) return;
    this.wordsBack(ask, { text: typed.join('\n') }, cx, null, form);
  }

  // The choice `key` of a card; the words in the box go with a "no", a paste that was
  // folded there in full. They are used then; what is attached to the box is not (an
  // answer is words only) and stays for the next message. An answer that did not get
  // through gives the words back (`wordsBack`): they were in no other place.
  async answer(ask, key, cx, text) {
    // (A shell line or a "/" line in the box is no word of his to Claude: the "no" of a
    // click or of Esc goes without it, and it stays where it is, as Enter there would
    // not have given it to the card. composer.js `forNo`.)
    // (Nor where the "no" has no place for words, a server's request that is no form:
    // the draft stays in the box, his until he sends it. `noSays`.)
    const goes = key === 'deny' && noSays(ask);
    const said = !goes ? '' : (text ?? this.v.composer.forNo());
    const response = responseFor(ask, key, said);
    if (said) this.wordsUsed(ask, cx, said);
    const sent = await this.respond(ask, response, cx);
    if (!sent) return this.wordsHome(ask, cx);
    if (key === 'deny') this.wordsSkipped(ask, cx);
  }

  // A "no" got through on a question card that held answers typed in the box (Enter
  // under a card of several questions makes the words one question's answer; then Esc,
  // or Skip): "The user declined." carries none of them, and they were nowhere else.
  // They are the box's again, above what it holds, with a line. (As words the log shows
  // nothing of, whatever the "no" itself said: `wordsBack` is not asked whether they
  // arrived.)
  wordsSkipped(ask, cx) {
    if (!this.words.has(ask.id)) return;
    this.lost = { id: ask.id, line: SKIPPED };
    this.wordsHome(ask, cx, false);
  }

  // The words the box held go to a card: the box is emptied of them. From here until
  // the answer got through or they are in the box again they are kept beside the draft,
  // as a message on its way is (composer.js `keepUnsent`): the answer may be out for
  // most of a minute over a link that hangs, and words typed for one question of
  // several stay on the card until the last is answered. A mod that is loaded again or
  // an app that quits meanwhile took them along; the next pane of the conversation now
  // finds them and puts them in its box, with a line (composer.js `takeLeft`).
  // `said`: the words as they go with the answer; `at`: the question they answer, on a
  // card that holds them itself (null: they go with a "no").
  wordsUsed(ask, cx, said, at = null) {
    const c = this.v.composer;
    const taken = c.taken();
    const kept = `words-${(this.wordsSeq += 1)}`;
    c.keepUnsent(kept, { text: said, was: taken.text, card: true });
    // (Words typed for a question that had some: those are replaced.)
    const had = this.words.get(ask.id) ?? [];
    const replaced = had.filter(w => at !== null && w.at === at);
    for (const w of replaced) c.keepUnsent(w.kept, null);
    this.words.set(ask.id, [
      ...had.filter(w => at === null || w.at !== at),
      { kept, taken, said, at, toolId: ask.toolId ?? null },
    ]);
    c.clearText(cx);
    // (Said of the files: it goes when the last of them is taken off or sent.)
    if (c.files.length)
      this.v.errorWhile('What is attached stays in the box: an answer is words only', () => c.files.length > 0);
    // (And went with no answer: a further Enter under a card whose every question has
    // one puts the new words in the first one's place. The words it had are nowhere
    // else, so they are the box's again, and a line says why they are there.)
    for (const w of replaced) c.giveBack(w.taken, cx);
    for (const w of replaced)
      this.backSays(
        'Your new words replaced the answer typed for the first question: the earlier words are back in the box.',
        w.taken.text
      );
    return taken;
  }

  // A line above the box that speaks of a card stands while that card is the one above
  // the box, and goes with it, whoever answers it and however (main.js `errorWhile`).
  // The one place for such a line: said plainly, it stood on over a card that was
  // answered until the next turn began ("Pick an answer for every question first"
  // after the answer went). `also`: …and only while this holds too.
  cardSays(ask, text, also = null) {
    const { id } = ask;
    this.v.errorWhile(text, () => this.session.state.asks[0]?.id === id && (!also || also()));
  }

  // …and one that speaks of words that are back in the box: while the box shows them
  // (composer.js `shown`, as its own "Back in the box" asks), typed at or not. Said
  // once more of further words (several answers typed on one card come home one by
  // one), it stands while any of them is there.
  backSays(line, words) {
    const c = this.v.composer;
    const further = this.home?.line === line && this.v.error === line;
    const texts = [...(further ? this.home.texts : []), words];
    this.home = { line, texts };
    this.v.errorWhile(
      line,
      c.byText(() => texts.some(text => c.shown({ text })))
    );
  }

  // The words a card had from the box are kept beside the draft no longer: its answer
  // got through with them, or they are in the box again.
  wordsOver(id, only = null) {
    const held = this.words.get(id) ?? [];
    const over = only ?? held;
    for (const w of over) this.v.composer.keepUnsent(w.kept, null);
    const stay = held.filter(w => !over.includes(w));
    if (stay.length) this.words.set(id, stay);
    else this.words.delete(id);
  }

  // The card's answer did not get through, or the card went with none from here: the
  // words it had from the box are the box's again (`wordsBack`), in the order they were
  // typed. Not those that are an answer on a question card that is back on screen: the
  // card still holds them, and they stay kept with it.
  // The answers of a question card come in its questions' order (typed for the second
  // question first, they are under those of the first), the words of a "no" last.
  // `went`: they were sent with an answer, which may have arrived all the same.
  wordsHome(ask, cx, went = true) {
    const there = this.session.state.asks.some(a => a.id === ask.id);
    const place = w => w.at ?? Infinity;
    const back = (this.words.get(ask.id) ?? [])
      .filter(w => !there || w.at === null)
      .sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
    // (Each goes in above what is there: the last one first.)
    for (const w of [...back].reverse()) this.wordsBack(ask, w.taken, cx, went ? w.said : null);
    this.wordsOver(ask.id, back);
  }

  // The answer that took the box's words did not get through: they are in the box again
  // as they stood. Not where the log shows what Claude Code made of the call with the
  // words in it (a refusal names what the person said, a question its answer): the
  // answer arrived all the same, and only its reply was lost. A call that ended any
  // other way (allowed from another pane, cut off) took the words to nobody: they come
  // back (`settleWords` asks the same of the words it takes out of the box). Where no
  // card came back for them (Claude Code ended, took its question back, or had its
  // answer from elsewhere), a line says why they are there. `said`: the words as they
  // went with the answer.
  // `form`: they are what was typed in a form's fields (`taken`: joined, with no paste),
  // and this the answer the form sent. The log shows that it arrived where its copy of
  // the answer Claude Code got is this very one (store.js `filled`): the fields are with
  // Claude Code, and nothing is said, as after a plain click whose reply was lost. Where
  // the log shows an answer that is not known to be this one (another pane's, or one the
  // log holds cut), the fields come back and the line says that much: "Not answered" was
  // read as "send it again", and the fields went a second time, as a message.
  wordsBack(ask, taken, cx, said, form = null) {
    const s = this.session.state;
    const tool = ask.toolId ? s.tools.get(ask.toolId) : null;
    const words = String(said ?? '').trim();
    if (tool?.result && words && resultText(tool.result).includes(words)) return;
    if (form && JSON.stringify(s.filled.get(ask.id)) === JSON.stringify(form)) return;
    this.v.composer.giveBack(taken, cx);
    if (!s.asks.some(a => a.id === ask.id)) {
      const lost = this.lost?.id === ask.id ? this.lost.line : null;
      // (No such line, and no card: the log shows an answer, `respond`.)
      this.backSays(
        form && !lost
          ? 'This question was answered, perhaps not by this form. What you typed in it is back in the box: look above before sending it.'
          : `${lost ?? NO_LONGER_WAITS} ${form ? 'What you typed in the form is' : 'Your words are'} back in the box.`,
        taken.text
      );
    }
    // (Remembered: the log may yet show that the answer arrived, `settleWords`. Not of a
    // form: what the log shows of its answer was asked above.)
    if (!form) this.back = tool && words ? { toolId: ask.toolId, words: taken.text, said: words } : null;
    cx.notify();
  }

  // Words that were given back arrived all the same: the answer got through, only its
  // reply was lost, and the log now shows what Claude Code made of the call, with those
  // words in it (a refusal names what the person said, a question its answer). The box's
  // copy goes, as a message's does (composer.js `settleUnsent`): sent from there, Claude
  // got the words of the "no" a second time. Only as they were given back, above whatever
  // was typed since; changed, they are the person's. Not where the call ended otherwise
  // (answered anew with a yes, cut off): the words reached nobody. Looked for at every
  // frame, with the box's own look at the log.
  settleWords(cx) {
    const back = this.back;
    if (!back) return;
    const tool = this.session.state.tools.get(back.toolId);
    if (tool && !tool.result) return;
    this.back = null;
    if (!tool || !resultText(tool.result).includes(back.said)) return;
    const c = this.v.composer;
    // What the box holds besides them: '' when they are all of it, what was typed under
    // them since, or null: they were changed, and are the person's.
    const besides = () => {
      const now = c.text();
      if (now === back.words) return '';
      return now.startsWith(`${back.words}\n`) ? now.slice(back.words.length + 1) : null;
    };
    if (besides() === null) return;
    cx.timer.after(0, cx => {
      const rest = besides();
      if (rest === null) return;
      // (What stays is not made a shell line or a command by that: composer.js `opens`.)
      const opened = Boolean(rest) && c.opens(c.text(), rest);
      if (rest) c.setText(opened ? `\n${rest}` : rest, cx);
      else c.clearText(cx);
      // (The line that said they were back goes with them: `backSays`.)
      if (opened) c.sayOpened();
      cx.notify();
    });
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

  // True when the answer got through.
  async respond(ask, response, cx) {
    const s = this.session.state;
    // Shown as answered at once; the log confirms it.
    dropAsk(s, ask.id, response.behavior === 'deny' ? 'deny' : 'allow', Date.now());
    // (A line above the box that spoke of this card goes with it, not at the log's word:
    // the frame asks, main.js `lineNow`.)
    const tool = ask.toolId ? s.tools.get(ask.toolId) : null;
    const saidBefore = tool?.feedback;
    if (tool && response.feedback) tool.feedback = response.feedback;
    const { feedback: _feedback, ...payload } = response;
    cx.notify();
    // At once, and again below: the card that had the keyboard is drawn no more, and
    // with the keyboard nowhere until the answer is confirmed nobody would hear the key
    // that answered being let go (the next card would take its next press for a repeat).
    this.v.takeKeyboard();
    let sent = true;
    this.out.add(ask.id);
    this.lost = null;
    try {
      await this.session.respond(ask.id, payload);
    } catch (e) {
      sent = false;
      // The daemon's own word that the question waits no more (`over`: another pane
      // answered it first, or Claude Code took it back): no card comes back for it,
      // whatever the log has said of it so far, and the answer reached nobody.
      const over = Boolean(e?.over);
      // Else back on screen to answer again, unless the log closed it meanwhile (the
      // answer arrived all the same and only its reply was lost, or Claude Code waits
      // no more).
      if (!over && reopenAsk(this.session.state, ask)) {
        // (Until it is answered once more, by whom and whenever.)
        this.cardSays(ask, `Answer not sent: ${e?.message ?? e}. The question is open again: answer it once more.`);
        // The words of a "no" that did not get through are the call's no longer: the
        // answer that follows says its own, or none (they would stay on its row, as
        // what the person said, under a plain "no").
        if (tool && response.feedback) tool.feedback = saidBefore;
      } else {
        // No card to answer again: said, unless the log shows an answer (this one,
        // whose reply alone was lost, or another pane's: the conversation has it).
        const answered = !over && ['allow', 'deny', 'error'].includes(s.closed.get(ask.id));
        if (!answered) {
          this.lost = {
            id: ask.id,
            line: over
              ? 'Not answered: the question was already answered (or taken back).'
              : NO_LONGER_WAITS,
          };
          this.v.error = this.lost.line;
        }
        if (over && tool && response.feedback) tool.feedback = saidBefore;
      }
    }
    this.out.delete(ask.id);
    // (It has the words. Not, with a "no", the answers typed on a question card: those
    // went with nothing, and `answer` gives them back.)
    const went = (this.words.get(ask.id) ?? []).filter(w => w.at === null);
    if (sent) this.wordsOver(ask.id, response.behavior === 'deny' ? went : null);
    if (!this.session.state.asks.some(a => a.id === ask.id)) this.forget(ask.id);
    // To the box; with the box empty, to the next card that waits, as if it arrived now
    // (several calls asked at once: each card is answered from the keyboard in its turn).
    // Not where that card has the keyboard already: it was drawn while this answer was
    // on its way, over the same element, and its first moment began then. And only from
    // where the answer left the keyboard (the box, a card, the pane itself): the person
    // who went on meanwhile, to a terminal or another pane, the find bar, a sheet, a
    // field of the next form, keeps it there, as when a card arrives.
    const next = this.session.state.asks[0];
    const at = this.v.keyboard.where();
    const stays = next && !isForm(next) && at === 'card' && this.v.composer.empty();
    if ((at === 'box' || at === 'card' || at === 'pane') && !stays) this.v.takeKeyboard();
    cx.notify();
    return sent;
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
    if (this.fresh(ask) || isForm(ask)) return undefined;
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

  // True when the answers got through, as `respond`: false too where nothing was sent
  // (a question is still open).
  async submitQuestions(ask, cx) {
    const st = this.state(ask);
    if (!questionsAnswered(ask, st.picked, st.other)) {
      // (While the card waits and a question of it has no answer.)
      this.cardSays(
        ask,
        'Pick an answer for every question first',
        () => !questionsAnswered(ask, st.picked, st.other)
      );
      cx.notify();
      return false;
    }
    const sent = await this.respond(ask, questionResponse(ask, st.picked, st.other), cx);
    // (An answer that did not get through leaves the words on the card that came back;
    // with no card to come back to they are the box's again.)
    if (!sent) this.wordsHome(ask, cx);
    return sent;
  }

  // Text sent from the box while a prompt is open: a reason for a "no", or an answer of one's own.
  async answerWithText(text, cx) {
    const ask = this.session.state.asks[0];
    if (!ask) return;
    if (isForm(ask)) {
      // A form is answered in its own fields: the words stay in the box. (The line
      // while the form waits: it stood on over a form that was sent or cancelled.)
      this.cardSays(ask, 'Fill in the form above first (Esc cancels it)');
      return cx.notify();
    }
    if (!noSays(ask)) {
      // Nor does a server's request that is no form take words, with a yes or a "no":
      // they stay in the box, and the line stays while its card waits.
      this.cardSays(ask, 'Not sent: the card above takes no words. Accept or decline it first (Esc declines it).');
      return cx.notify();
    }
    if (ask.kind === 'question') {
      const st = this.state(ask);
      const questions = ask.request?.input?.questions ?? [];
      const open = questions.findIndex(
        (_, i) =>
          !(st.picked.get(i) ?? []).length && !(st.other.get(i) ?? '').trim()
      );
      const at = open < 0 ? 0 : open;
      st.other.set(at, text);
      this.wordsUsed(ask, cx, text, at);
      if (!questionsAnswered(ask, st.picked, st.other)) return cx.notify();
      await this.submitQuestions(ask, cx);
      return;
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
    // The digit of a choice. With Option it is a character (¡ on a Mac), as with Cmd or
    // Ctrl it is another key.
    const digit =
      /^[1-9]$/.test(key) &&
      !e.modifiers?.platform &&
      !e.modifiers?.control &&
      !e.modifiers?.alt;
    // A key held down is no answer: its repeats go on past a card's first moment (the
    // key that answered the card before, still down when this one took the keyboard).
    // Asked of every such key going down, whatever comes of it: see `repeat`.
    // (Said of every Enter and digit the card itself takes, also in its first moment:
    // pressed then and held, the key's repeats answered once the moment was over. Not
    // on a form: its fields say their own Enter.)
    const held =
      (key === 'enter' || /^[1-9]$/.test(key)) &&
      (isForm(ask) ? this.repeat(key) : !this.goesDown(key) || Boolean(e.is_held));
    // A card that just appeared takes no answer for a moment. Esc ("no") is always taken:
    // it is not this door's, but the pane's one Esc (commands.js KEYS, `v.escape`: what
    // is open closes first, then the card gets its "no").
    // A letter typed in that moment goes to the box, as it does later: a card takes the
    // keyboard only from an empty box, so these are the first letters of the next
    // message. Not a digit (it may be an answer on its way to the card before), and not
    // on a form, whose fields take the typing themselves.
    if (this.fresh(ask)) {
      if (isForm(ask) || digit || !this.v.composer.type(e, cx)) stopIt();
      return;
    }
    // A form's fields take the typing themselves.
    if (isForm(ask)) return;
    if (held) return stopIt();
    if (digit) {
      stopIt();
      return void cx.spawn(async cx => this.digit(ask, Number(key), cx));
    }
    if (key === 'enter') {
      stopIt();
      if (!enterAlone(e)) return;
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
    // Typing goes to the box: the text becomes the answer's words. Tab only takes the
    // keyboard there.
    if (key === 'tab') return this.v.composer.focus();
    this.v.composer.type(e, cx);
  }
}
