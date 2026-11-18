import { h_flex, v_flex, TextView } from 'gpui-base';
// Draws the transcript: one function per kind of row. Everything here only describes
// elements; what is open, what is cached and what a click does belong to the view (`v`).
import { div, image } from 'gpui-kit';

import { cost, duration, oneLine, plural, tokens } from './format.js';
import { highlight, languageOf, tokenColor } from './highlight.js';
import { figureRuns, segments } from './markdown.js';
import { mermaidBlock } from './mermaid.js';
import { errorHelp } from './states.js';
import {
  deniedReason,
  describe,
  diffLines,
  errorText,
  resultImages,
  resultText,
} from './tools.js';
import { alpha, icon, SIZE, textButton, prose } from './ui.js';
import { pastFor } from './verbs.js';

const OUTPUT_LINES = 10; // a tool's output before "show more"
const DIFF_LINES = 28;
const AGENT_STEPS = 15; // steps of an agent shown before "N earlier steps"
const CODE_LINES = 40;
const MAX_LINES = 400; // and after it

// What a row derives from its data is kept until the row changes.
function cached(v, row, name, compute) {
  const key = `${row.id}|${name}`;
  const had = v.cache.get(key);
  if (had && had.rev === row.rev) return had.value;
  const value = compute();
  // Not for ever: past a few thousand entries the oldest go (a Map keeps the order they
  // were put in; a row drawn again puts its own back).
  if (v.cache.size > 4000) {
    let drop = 1000;
    for (const old of v.cache.keys()) {
      v.cache.delete(old);
      if ((drop -= 1) <= 0) break;
    }
  }
  v.cache.set(key, { rev: row.rev, value });
  return value;
}

// Whether a part of a row is unfolded: what the person chose, else its default.
const isOpen = (v, id, fallback) =>
  v.open.has(id) ? v.open.get(id) : fallback;

// The same for a whole tool call or thought: "everything open" (Ctrl+O) is their default
// while it is on.
const rowOpen = (v, id, fallback) => isOpen(v, id, v.allOpen ? true : fallback);

function toggle(v, id, fallback) {
  return (_e, cx) => {
    v.open.set(id, !isOpen(v, id, fallback));
    v.userScrolled?.();
    cx.notify();
  };
}

// -- text ---------------------------------------------------------------------------------------

function markdown(v, id, text, color) {
  return div()
    .w_full()
    .text_size(SIZE.text)
    .text_color(color ?? v.t.foreground)
    .when(Boolean(v.prose), el => el.font_family(v.prose))
    .child(
      prose(v, id, text)
    );
}

// The width of the line number column: as wide as the longest number shown (a diff deep
// in a file has few lines and long numbers).
export function gutterWidth(numbers, start = 1) {
  const digits = numbers.reduce(
    (most, n) => Math.max(most, String(n ?? '').length),
    String(start).length
  );
  return digits * 8 + 12;
}

// Lines of code as coloured runs, in the code font.
function codeLines(v, lines, { numbers, start = 1, marks, tones } = {}) {
  const t = v.t;
  const width = numbers ? gutterWidth(numbers, start) : 0;
  return v_flex()
    .w_full()
    .font_family(v.font)
    .text_size(SIZE.code)
    .line_height("19px")
    .children(
      lines.map((runs, index) => {
        const tone = tones?.[index] ?? null;
        let row = h_flex().w_full().min_h(19).items_start();
        if (tone === 'add') row = row.bg(alpha(t.ok, 0.13));
        else if (tone === 'del') row = row.bg(alpha(t.bad, 0.13));
        if (numbers)
          row = row.child(
            div()
              .w(width)
              .flex_none()
              .pr(8)
              .whitespace_nowrap()
              .text_color(t.dim)
              .text_size(SIZE.code - 1.5)
              .child(numbers[index] ?? '')
          );
        if (marks) {
          row = row.child(
            div()
              .w(14)
              .flex_none()
              .text_color(
                tone === 'add' ? t.ok : tone === 'del' ? t.bad : t.dim
              )
              .child(marks[index] ?? ' ')
          );
        }
        const body = h_flex().flex_1().min_w(0).flex_wrap();
        if (!runs.length) return row.child(body.child(div().child(' ')));
        return row.child(
          body.children(
            runs.map(([text, kind]) => {
              const el = div()
                .whitespace_nowrap()
                .child(text.replace(/\t/g, '  '));
              return kind ? el.text_color(tokenColor(kind, t)) : el;
            })
          )
        );
      })
    );
}

function copyButton(v, id, text) {
  const t = v.t;
  const done = v.copied === id;
  return h_flex()
    .id(id)
    .h(20)
    .px(6)
    .gap(4)
    .items_center()
    .rounded(4)
    .cursor_pointer()
    .text_size(SIZE.tiny)
    .text_color(done ? t.ok : t.dim)
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .on_click((_e, cx) => v.copy(id, text, cx))
    .child(icon(done ? 'check' : 'copy', 11))
    .child(div().child(done ? 'Copied' : 'Copy'));
}

// A fenced code block: language, copy, coloured lines.
export function codeBlock(v, id, code, lang, { open } = {}) {
  const t = v.t;
  const expanded = isOpen(v, `${id}:all`, false);
  const limit = expanded ? MAX_LINES : CODE_LINES;
  // Coloured as far as it is shown: a long block that is still being written changes at
  // every piece, and colouring 2,000 lines for the 40 on screen cost the frame.
  const count = lineCount(code);
  const shown = count > limit ? firstLines(code, limit) : code;
  const lines = cachedText(v, `${id}|${limit}`, shown, () => highlight(shown, lang));
  const all = { length: count };
  return v_flex()
    .w_full()
    .my(4)
    .rounded(8)
    .border_1()
    .border_color(t.line)
    .bg(t.codeBg)
    .overflow_hidden()
    .child(
      h_flex()
        .w_full()
        .h(26)
        .px(10)
        .items_center()
        .justify_between()
        .border_b(1)
        .border_color(t.line)
        .child(
          div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .font_family(v.font)
            .child(lang || 'text')
        )
        .child(
          open
            ? div().text_size(SIZE.tiny).text_color(t.dim).child('writing…')
            : copyButton(v, `${id}:copy`, code)
        )
    )
    .child(div().w_full().px(10).py(8).child(codeLines(v, lines)))
    .when(all.length > limit, el =>
      el.child(more(v, `${id}:all`, `Show all ${all.length} lines`, false))
    )
    .when(expanded && all.length > CODE_LINES, el =>
      el.child(more(v, `${id}:all`, 'Show less', true))
    );
}

// Derived values keyed by the text itself, for blocks that are not rows.
function lineCount(text) {
  let n = 1;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n += 1;
  return n;
}

function firstLines(text, n) {
  let at = -1;
  for (let i = 0; i < n; i += 1) {
    at = text.indexOf('\n', at + 1);
    if (at < 0) return text;
  }
  return text.slice(0, at);
}

function cachedText(v, id, text, compute) {
  const had = v.cache.get(id);
  if (had && had.text === text) return had.value;
  const value = compute();
  v.cache.set(id, { text, value });
  return value;
}

function more(v, id, label, opened) {
  const t = v.t;
  return h_flex()
    .id(`${id}:more`)
    .w_full()
    .h(24)
    .px(10)
    .items_center()
    .gap(5)
    .cursor_pointer()
    .text_size(SIZE.tiny)
    .text_color(t.muted)
    .border_t(1)
    .border_color(t.line)
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .on_click(toggle(v, id, opened ? true : false))
    .child(icon(opened ? 'chevron-up' : 'chevron-down', 11))
    .child(div().child(label));
}

function figure(v, id, text) {
  const t = v.t;
  const tone = {
    accent: t.accent,
    warn: t.warn,
    ok: t.ok,
    note: t.info,
    dim: t.dim,
    strong: t.foreground,
  };
  const lines = text.split('\n');
  return div()
    .w_full()
    .my(4)
    .px(12)
    .py(10)
    .rounded(8)
    .border_1()
    .border_color(t.line)
    .bg(t.codeBg)
    .child(
      v_flex()
        .font_family(v.font)
        .text_size(SIZE.code)
        .line_height("18px")
        .children(
          lines.map(line => {
            const runs = figureRuns(line);
            if (!runs.length) return div().min_h(18).child(' ');
            return h_flex()
              .min_h(18)
              .children(
                runs.map(([run, name]) => {
                  let el = div().whitespace_nowrap().child(run);
                  if (name) el = el.text_color(tone[name] ?? t.foreground);
                  if (name === 'strong') el = el.font_bold();
                  return el;
                })
              );
          })
        )
    );
}

const ALERTS = {
  NOTE: ['info', 'info', 'Note'],
  TIP: ['bulb', 'ok', 'Tip'],
  IMPORTANT: ['message', 'magenta', 'Important'],
  WARNING: ['alert', 'warn', 'Warning'],
  CAUTION: ['alert', 'bad', 'Caution'],
};

function alert(v, id, level, text) {
  const t = v.t;
  const [glyph, tone, label] = ALERTS[level] ?? ALERTS.NOTE;
  const color = t[tone] ?? t.accent;
  return h_flex()
    .w_full()
    .my(4)
    .rounded(8)
    .bg(alpha(color, 0.08))
    .border_1()
    .border_color(alpha(color, 0.35))
    .overflow_hidden()
    .child(div().w(3).flex_none().h_full().bg(color))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .px(10)
        .py(8)
        .gap(3)
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .text_color(color)
            .text_size(SIZE.small)
            .font_semibold()
            .child(icon(glyph, 13))
            .child(div().child(label))
        )
        .child(markdown(v, id, text))
    );
}

// An assistant's text: prose through the native markdown view, the rest by hand.
function textRow(v, row) {
  const parts = cached(v, row, 'segments', () => segments(row.text));
  const t = v.t;
  let col = v_flex().id(`${v.key}-text-${row.id}`).w_full().gap(2);
  parts.forEach((part, index) => {
    const id = `${v.key}-md-${row.id}-${index}`;
    if (part.type === 'md') col = col.child(markdown(v, id, part.text));
    else if (part.type === 'code')
      col = col.child(
        codeBlock(v, id, part.text, part.lang, {
          open: part.open && row.streaming,
        })
      );
    else if (part.type === 'mermaid')
      col = col.child(
        mermaidBlock(v, id, part.text, part.open && row.streaming)
      );
    else if (part.type === 'figure') col = col.child(figure(v, id, part.text));
    else if (part.type === 'alert')
      col = col.child(alert(v, id, part.level, part.text));
  });
  if (row.synthetic) {
    // Claude Code's own answer to a slash command: set apart from the model's words.
    return div().w_full().pl(10).border_l(2).border_color(t.line).child(col);
  }
  return col;
}

// -- the person's message -----------------------------------------------------------------------

export function userBubble(v, row, { pending, queued } = {}) {
  const t = v.t;
  const every = String(row.text ?? '').split('\n');
  // A long message (a pasted log, say) shows its head; the rest is one click away.
  const whole = isOpen(v, `${v.key}-user-all-${row.id}`, false);
  const long = every.length > 16;
  const lines = long && !whole ? every.slice(0, 12) : every;
  const mono = row.slash || row.bash || /^[/!]/.test(row.text ?? '');
  const images = row.images ?? [];
  const note = pending
    ? 'Sending…'
    : queued
      ? 'Queued'
      : row.delivery === 'cancelled' || row.delivery === 'discarded'
        ? 'Not sent'
        : null;
  return h_flex()
    .id(`${v.key}-user-${row.uuid ?? row.id}`)
    .w_full()
    .justify_end()
    .child(
      v_flex()
        .max_w('82%')
        .items_end()
        .gap(3)
        .when(images.length > 0, el =>
          el.child(
            h_flex()
              .gap(6)
              .flex_wrap()
              .justify_end()
              .children(
                images.map((img, index) => thumb(v, img, `${row.id}-${index}`))
              )
          )
        )
        .when(Boolean(row.files?.length), el =>
          el.child(
            h_flex()
              .gap(6)
              .flex_wrap()
              .justify_end()
              .children(
                row.files.map((file, index) =>
                  h_flex()
                    .id(`${v.key}-file-${row.id}-${index}`)
                    .h(22)
                    .px(8)
                    .gap(5)
                    .items_center()
                    .rounded(6)
                    .bg(t.user)
                    .text_size(SIZE.tiny)
                    .text_color(t.muted)
                    .child(icon('clip', 11))
                    .child(div().child(file.slice(file.lastIndexOf('/') + 1)))
                )
              )
          )
        )
        .when(Boolean(row.text), el =>
          el.child(
            v_flex()
              .px(12)
              .py(8)
              .rounded(14)
              .bg(t.user)
              .border_1()
              .border_color(alpha(t.line, 0.6))
              .text_size(SIZE.text)
              .text_color(t.foreground)
              .when(Boolean(pending || queued), b => b.opacity(0.6))
              .when(mono, b => b.font_family(v.font).text_size(SIZE.code))
              .children(
                lines.map(line =>
                  div()
                    .min_h(19)
                    .child(line || ' ')
                )
              )
              .when(long, b =>
                b.child(
                  div()
                    .id(`${v.key}-user-all-${row.id}`)
                    .pt(4)
                    .cursor_pointer()
                    .text_size(SIZE.tiny)
                    .text_color(t.dim)
                    .hover(st => st.text_color(t.foreground))
                    .on_click(toggle(v, `${v.key}-user-all-${row.id}`, false))
                    .child(
                      whole
                        ? 'Show less'
                        : `Show ${every.length - lines.length} more lines`
                    )
                )
              )
          )
        )
        .when(Boolean(note), el =>
          el.child(
            div()
              .pr(4)
              .text_size(SIZE.tiny)
              .text_color(row.delivery === 'cancelled' ? t.bad : t.dim)
              .child(note)
          )
        )
        // Quiet until pointed at: copy the message, or go back to before it.
        .when(!note && Boolean(row.uuid) && Boolean(row.text) && !row.bash, el =>
          el.child(
            h_flex()
              .pr(2)
              .gap(2)
              .child(
                bubbleAction(
                  v,
                  `${v.key}-ucopy-${row.id}`,
                  v.copied === `u:${row.id}` ? 'check' : 'copy',
                  'Copy',
                  (_e, cx) => v.copy(`u:${row.id}`, row.text, cx)
                )
              )
              .when(!row.slash, a =>
                a.child(
                  bubbleAction(
                    v,
                    `${v.key}-urewind-${row.id}`,
                    'undo',
                    'Go back to before this message',
                    (_e, cx) => v.openRewind(cx, row)
                  )
                )
              )
          )
        )
    );
}

function bubbleAction(v, id, name, tip, onClick) {
  const t = v.t;
  return div()
    .id(id)
    .size(18)
    .flex()
    .items_center()
    .justify_center()
    .rounded(4)
    .cursor_pointer()
    .text_color(alpha(t.dim, 0.55))
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .tooltip(tip)
    .on_click(onClick)
    .child(icon(name, 11));
}

function thumb(v, img, id) {
  const t = v.t;
  const local = v.imagePath(img);
  const box = div()
    .id(`${v.key}-img-${id}`)
    .h(72)
    .min_w(72)
    .rounded(8)
    .overflow_hidden()
    .border_1()
    .border_color(t.line)
    .bg(t.codeBg);
  if (local) return box.child(image(local).h(72));
  return box
    .w(96)
    .flex()
    .items_center()
    .justify_center()
    .child(
      v_flex()
        .items_center()
        .gap(3)
        .text_color(t.dim)
        .text_size(SIZE.tiny)
        .child(icon('image', 18))
        .child(div().child('image'))
    );
}

// -- thinking -----------------------------------------------------------------------------------

function thinkingRow(v, row) {
  const t = v.t;
  const id = `${v.key}-think-${row.id}`;
  const open = rowOpen(v, id, false);
  const live = row.streaming;
  const last = live
    ? oneLine(row.text.slice(-240).split('\n').filter(Boolean).pop() ?? '', 110)
    : '';
  const label = live
    ? 'Thinking'
    : row.redacted
      ? 'Thought (hidden)'
      : row.ms >= 1000
        ? `Thought for ${duration(row.ms)}`
        : 'Thought';
  const head = h_flex()
    .id(id)
    .h(24)
    .gap(6)
    .items_center()
    .cursor_pointer()
    .text_size(SIZE.small)
    .text_color(t.muted)
    .hover(s => s.text_color(t.foreground))
    .on_click(toggle(v, id, v.allOpen ? true : false))
    .child(icon('bulb', 13, live ? t.spark : t.dim))
    .child(
      live
        ? div()
            .italic()
            .child(label)
            .loop('opacity', { from: 0.45, to: 1, period: 1400 })
        : div().italic().child(label)
    )
    .when(Boolean(last) && !open, el =>
      el.child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .italic()
          .child(last)
      )
    )
    .child(icon(open ? 'chevron-down' : 'chevron-right', 11, t.dim));
  if (!open || !row.text) return v_flex().w_full().child(head);
  return v_flex()
    .w_full()
    .child(head)
    .child(
      div()
        .w_full()
        .ml(6)
        .pl(12)
        .py(2)
        .border_l(2)
        .border_color(t.line)
        .child(markdown(v, `${id}-md`, row.text, t.muted))
    );
}

// -- tools --------------------------------------------------------------------------------------

function statusGlyph(v, row, d) {
  const t = v.t;
  if (row.state === 'asking') return icon('shield', 14, t.blocked ?? t.warn);
  if (row.state === 'error') return icon('x', 14, t.bad);
  if (row.state === 'denied') return icon('x', 14, t.muted);
  if (row.state === 'interrupted') return icon('minus', 14, t.muted);
  if (row.state === 'done' && !d.running) return icon(d.icon, 14, t.muted);
  return icon('spinner', 14, t.working ?? t.accent).spin(900);
}

// Whether an agent's last words, already among its rows, are its report.
function saidLast(kids, report) {
  for (let i = kids.length - 1; i >= 0; i -= 1)
    if (kids[i].kind === 'text')
      return String(kids[i].text ?? '').trim() === String(report).trim();
  return false;
}

export function toolRow(v, row, depth = 0) {
  const t = v.t;
  const d = cached(v, row, 'describe', () => describe(row, v.cwd));
  const id = `${v.key}-tool-${row.id}`;
  const busy =
    row.state === 'running' ||
    row.state === 'pending' ||
    row.state === 'streaming';
  // A call that waits for the person is shown by its card over the box, not twice.
  const autoOpen =
    row.state !== 'asking' && (d.open || (d.body === 'agent' && busy));
  const open = rowOpen(v, id, autoOpen);
  const failed = row.state === 'error';
  const began = row.startedAt ?? row.at;
  const elapsed = row.elapsed
    ? `${Math.round(row.elapsed)}s`
    : row.endedAt && began && row.endedAt - began > 2500
      ? duration(row.endedAt - began)
      : '';
  const stateNote =
    row.state === 'denied'
      ? 'denied'
      : row.state === 'interrupted'
        ? 'interrupted'
        : row.state === 'asking'
          ? 'needs you'
          : row.checking
            ? 'checking…'
            : '';
  const head = h_flex()
    .id(id)
    .w_full()
    .min_h(26)
    .px(6)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .text_size(SIZE.small)
    .hover(s => s.bg(t.hover))
    .on_click(toggle(v, id, v.allOpen ? true : autoOpen))
    .child(statusGlyph(v, row, d))
    .child(
      div()
        .flex_none()
        .max_w(280)
        .truncate()
        .font_medium()
        .text_color(failed ? t.bad : t.foreground)
        .child(d.title)
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_color(t.muted)
        .when(d.mono, el => el.font_family(v.font).text_size(SIZE.code - 0.5))
        .child(d.detail ?? '')
    )
    .when(Boolean(d.stats), el =>
      el.child(
        h_flex()
          .flex_none()
          .gap(5)
          .font_family(v.font)
          .text_size(SIZE.tiny)
          .child(div().text_color(t.ok).child(`+${d.stats.added}`))
          .child(div().text_color(t.bad).child(`−${d.stats.removed}`))
      )
    )
    .when(Boolean(d.meta) && !d.stats, el =>
      el.child(
        div().flex_none().text_size(SIZE.tiny).text_color(t.dim).child(d.meta)
      )
    )
    .when(Boolean(stateNote), el =>
      el.child(
        div()
          .flex_none()
          .text_size(SIZE.tiny)
          .text_color(row.state === 'asking' ? (t.blocked ?? t.warn) : t.dim)
          .child(stateNote)
      )
    )
    .when(Boolean(elapsed), el =>
      el.child(
        div().flex_none().text_size(SIZE.tiny).text_color(t.dim).child(elapsed)
      )
    )
    .when(Boolean(d.path) && row.name !== 'NotebookEdit', el =>
      el.child(
        div()
          .id(`${id}-open-file`)
          .size(18)
          .flex()
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(4)
          .text_color(alpha(t.dim, 0.7))
          .hover(s => s.bg(t.selected).text_color(t.foreground))
          .tooltip('Show the file')
          .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            cx.spawn(async cx => v.openFile(cx, d.path, d.startLine ?? d.line ?? null));
          })
          .child(icon('external', 11))
      )
    )
    // What Ctrl+B is in the terminal, for a command or agent that takes its time.
    .when(
      depth === 0 &&
        row.state === 'running' &&
        !d.background &&
        (row.name === 'Bash' || d.body === 'agent') &&
        Date.now() - (began ?? Date.now()) > 4000,
      el =>
        el.child(
          textButton(`${id}-to-bg`, 'background', t, (_e, cx) =>
            cx.spawn(async cx => v.toBackground(row.id, cx))
          )
        )
    )
    .child(icon(open ? 'chevron-down' : 'chevron-right', 11, t.dim));
  let col = v_flex().w_full().child(head);
  if (failed && !open) {
    const message = oneLine(errorText(row), 220);
    if (message)
      col = col.child(
        div()
          .ml(28)
          .mr(6)
          .text_size(SIZE.tiny)
          .text_color(t.bad)
          .truncate()
          .child(message)
      );
  }
  if (row.state === 'denied' && row.feedback) {
    col = col.child(
      div()
        .ml(28)
        .text_size(SIZE.tiny)
        .text_color(t.muted)
        .child(`You said: ${row.feedback}`)
    );
  }
  const refused = row.state === 'denied' && !row.feedback ? deniedReason(row) : '';
  if (refused) {
    col = col.child(
      div()
        .ml(28)
        .mr(6)
        .text_size(SIZE.tiny)
        .text_color(t.muted)
        .child(refused)
    );
  }
  if (open) {
    const body = toolBody(v, row, d, id, depth);
    if (body) col = col.child(div().w_full().pl(28).pr(4).pb(4).child(body));
  }
  return col;
}

function pre(v, id, text, { tone, limit = OUTPUT_LINES } = {}) {
  const t = v.t;
  const all = String(text ?? '')
    .replace(/\n+$/, '')
    .split('\n');
  const expanded = isOpen(v, `${id}:all`, false);
  const cap = expanded ? MAX_LINES : limit;
  const shown = all.length > cap ? all.slice(0, cap) : all;
  return v_flex()
    .w_full()
    .rounded(6)
    .bg(t.codeBg)
    .border_1()
    .border_color(t.line)
    .overflow_hidden()
    .child(
      v_flex()
        .w_full()
        .px(10)
        .py(6)
        .font_family(v.font)
        .text_size(SIZE.code - 0.5)
        .line_height("18px")
        .text_color(tone ?? t.muted)
        .children(
          shown.map(line =>
            div()
              .min_h(18)
              .child(line.replace(/\t/g, '  ') || ' ')
          )
        )
    )
    .when(all.length > cap, el =>
      el.child(
        more(
          v,
          `${id}:all`,
          `Show ${all.length - cap} more ${all.length - cap === 1 ? 'line' : 'lines'}`,
          false
        )
      )
    )
    .when(expanded && all.length > limit, el =>
      el.child(more(v, `${id}:all`, 'Show less', true))
    );
}

// A workflow's phases, each with its agents: how each stands, what it cost, what it said.
function workflowBody(v, d, id) {
  const t = v.t;
  const tone = { done: t.ok, running: t.accent, failed: t.bad, error: t.bad };
  const titles = new Map((d.phases ?? []).map(p => [p.index, p.title]));
  const groups = new Map();
  for (const a of d.agents ?? []) {
    const key = a.phaseIndex ?? 0;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  // Phases not started yet are listed too, so the whole plan shows from the start.
  for (const p of d.phases ?? []) if (!groups.has(p.index)) groups.set(p.index, []);
  const order = [...groups.keys()].sort((a, b) => a - b);
  return v_flex()
    .w_full()
    .gap(6)
    .p(8)
    .rounded(6)
    .border_1()
    .border_color(t.line)
    .children(
      order.map(key =>
        v_flex()
          .w_full()
          .gap(2)
          .child(
            div()
              .text_size(SIZE.tiny)
              .text_color(t.muted)
              .font_medium()
              .child(titles.get(key) ?? groups.get(key)[0]?.phaseTitle ?? 'Agents')
          )
          .children(
            groups.get(key).map(a =>
              h_flex()
                .id(`${id}-wf-${a.index}`)
                .w_full()
                .min_h(22)
                .gap(8)
                .items_center()
                .text_size(SIZE.small)
                .child(
                  div()
                    .w(6)
                    .h(6)
                    .flex_none()
                    .rounded(3)
                    .bg(tone[a.state] ?? t.dim)
                )
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_color(t.foreground)
                    .child(oneLine(a.label ?? a.promptPreview ?? `agent ${a.index}`, 120))
                )
                .when(Boolean(a.resultPreview), el =>
                  el.child(
                    div()
                      .max_w(280)
                      .truncate()
                      .text_color(t.muted)
                      .child(`→ ${oneLine(a.resultPreview, 80)}`)
                  )
                )
                .child(
                  div()
                    .flex_none()
                    .text_size(SIZE.tiny)
                    .text_color(t.dim)
                    .child(
                      [
                        a.state === 'done' ? null : (a.state ?? 'queued'),
                        a.tokens ? tokens(a.tokens) : null,
                        a.durationMs ? duration(a.durationMs) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    )
                )
            )
          )
      )
    );
}

function diffBody(v, row, d, id) {
  const t = v.t;
  const lines = cached(v, row, 'diff', () => diffLines(row));
  if (!lines.length) return null;
  const expanded = isOpen(v, `${id}:all`, false);
  const cap = expanded ? MAX_LINES : DIFF_LINES;
  const shown = lines.length > cap ? lines.slice(0, cap) : lines;
  const lang = languageOf(d.langPath ?? d.path);
  const runs = cached(v, row, `diff-runs-${cap}`, () => {
    const colored = highlight(shown.map(l => l.text).join('\n'), lang);
    return shown.map((l, i) =>
      l.type === 'gap' ? [['⋯', 'comment']] : (colored[i] ?? [])
    );
  });
  const numbers = shown.map(l =>
    l.type === 'gap' ? '' : String(l.new ?? l.old ?? '')
  );
  const marks = shown.map(l =>
    l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '
  );
  const tones = shown.map(l =>
    l.type === 'add' ? 'add' : l.type === 'del' ? 'del' : null
  );
  const hasNumbers = shown.some(l => l.new !== null || l.old !== null);
  return v_flex()
    .w_full()
    .rounded(6)
    .bg(t.codeBg)
    .border_1()
    .border_color(t.line)
    .overflow_hidden()
    .child(
      div()
        .w_full()
        .py(4)
        .child(
          codeLines(v, runs, {
            numbers: hasNumbers ? numbers : null,
            marks,
            tones,
          })
        )
    )
    .when(lines.length > cap, el =>
      el.child(
        more(v, `${id}:all`, `Show ${lines.length - cap} more lines`, false)
      )
    )
    .when(expanded && lines.length > DIFF_LINES, el =>
      el.child(more(v, `${id}:all`, 'Show less', true))
    );
}

function todoList(v, todos, id) {
  const t = v.t;
  return v_flex()
    .w_full()
    .gap(2)
    .children(
      (todos ?? []).map((todo, index) => {
        const done = todo.status === 'completed';
        const active = todo.status === 'in_progress';
        return h_flex()
          .id(`${id}-todo-${index}`)
          .gap(8)
          .items_start()
          .min_h(22)
          .text_size(SIZE.small)
          .child(
            div()
              .pt(3)
              .child(
                icon(
                  done ? 'square-check' : active ? 'circle-dot' : 'square',
                  13,
                  done ? t.ok : active ? t.accent : t.dim
                )
              )
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(done ? t.dim : active ? t.foreground : t.muted)
              .when(active, el => el.font_medium())
              .child(
                active && todo.activeForm
                  ? todo.activeForm
                  : (todo.content ?? '')
              )
          );
      })
    );
}

// A review's findings: where, what, and what goes wrong.
function findingList(v, findings, id) {
  const t = v.t;
  const tone = { fixed: t.ok, skipped: t.dim, no_change_needed: t.dim, CONFIRMED: t.warn };
  return v_flex()
    .w_full()
    .gap(8)
    .children(
      (findings ?? []).map((raw, index) => {
        // Drawn while still being typed: every field may be missing or half there.
        const f = {};
        for (const [key, value] of Object.entries(raw ?? {}))
          f[key] = typeof value === 'object' ? '' : String(value ?? '');
        const where = `${f.file ?? ''}${f.line ? `:${f.line}` : ''}`;
        const state = f.outcome || f.verdict || '';
        return v_flex()
          .id(`${id}-finding-${index}`)
          .w_full()
          .gap(1)
          .child(
            h_flex()
              .w_full()
              .gap(8)
              .items_center()
              .text_size(SIZE.small)
              .child(
                div()
                  .id(`${id}-finding-${index}-file`)
                  .flex_none()
                  .max_w(320)
                  .truncate()
                  .font_family(v.font)
                  .text_size(SIZE.code - 0.5)
                  .text_color(t.accent)
                  .cursor_pointer()
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    if (f.file)
                      cx.spawn(async cx => v.openFile(cx, f.file, Number(f.line) || null));
                  })
                  .child(where || 'somewhere')
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .font_medium()
                  .text_color(t.foreground)
                  .child(f.short_summary || oneLine(f.summary ?? '', 120))
              )
              .child(
                div()
                  .flex_none()
                  .text_size(SIZE.tiny)
                  .text_color(tone[state] ?? t.dim)
                  .child(
                    [f.category, state.toLowerCase().replace(/_/g, ' ')]
                      .filter(Boolean)
                      .join(' · ')
                  )
              )
          )
          .when(Boolean(f.short_summary && f.summary), el =>
            el.child(div().text_size(SIZE.small).text_color(t.muted).child(f.summary))
          )
          .when(Boolean(f.failure_scenario), el =>
            el.child(
              div()
                .text_size(SIZE.small)
                .text_color(t.dim)
                .child(`Goes wrong when: ${f.failure_scenario}`)
            )
          );
      })
    );
}

function toolBody(v, row, d, id, depth) {
  const t = v.t;
  const err = row.state === 'error' ? errorText(row) : '';
  switch (d.body) {
    case 'output': {
      const parts = [];
      if (d.command && (d.command.includes('\n') || d.command.length > 90))
        parts.push(
          pre(v, `${id}-cmd`, `$ ${d.command}`, {
            tone: t.foreground,
            limit: 6,
          })
        );
      const out = err || d.output;
      if (out && out.trim())
        parts.push(pre(v, `${id}-out`, out, { tone: err ? t.bad : t.muted }));
      else if (row.result && !d.background)
        parts.push(
          div().text_size(SIZE.tiny).text_color(t.dim).child('(no output)')
        );
      if (d.background && d.taskId)
        parts.push(
          h_flex()
            .gap(8)
            .items_center()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(
              div().child(
                d.running
                  ? 'Runs in the background.'
                  : 'Ran in the background.'
              )
            )
            .child(
              textButton(`${id}-bg-out`, 'Output', t, (_e, cx) =>
                v.openTasks(cx, d.taskId)
              )
            )
        );
      return parts.length ? v_flex().w_full().gap(4).children(parts) : null;
    }
    case 'diff':
      return err
        ? pre(v, `${id}-err`, err, { tone: t.bad })
        : diffBody(v, row, d, id);
    case 'code': {
      if (err) return pre(v, `${id}-err`, err, { tone: t.bad });
      if (!d.code) return null;
      const all = cached(v, row, 'code', () =>
        highlight(d.code, languageOf(d.path))
      );
      const expanded = isOpen(v, `${id}:all`, false);
      const cap = expanded ? MAX_LINES : CODE_LINES;
      const shown = all.slice(0, cap);
      return v_flex()
        .w_full()
        .rounded(6)
        .bg(t.codeBg)
        .border_1()
        .border_color(t.line)
        .overflow_hidden()
        .child(
          div()
            .w_full()
            .py(6)
            .pl(4)
            .child(
              codeLines(v, shown, {
                numbers: shown.map((_, i) => String((d.startLine ?? 1) + i)),
              })
            )
        )
        .when(all.length > cap, el =>
          el.child(
            more(v, `${id}:all`, `Show ${all.length - cap} more lines`, false)
          )
        )
        .when(expanded && all.length > CODE_LINES, el =>
          el.child(more(v, `${id}:all`, 'Show less', true))
        );
    }
    case 'workflow':
      return workflowBody(v, d, id);
    case 'list':
      if (err) return pre(v, `${id}-err`, err, { tone: t.bad });
      return d.list?.length
        ? pre(
            v,
            `${id}-list`,
            d.list
              .map(x => (typeof x === 'string' ? x : JSON.stringify(x)))
              .join('\n')
          )
        : null;
    case 'links': {
      const every = d.links ?? [];
      const whole = isOpen(v, `${id}:all`, false);
      const shown = whole ? every.slice(0, 60) : every.slice(0, 10);
      return v_flex()
        .w_full()
        .gap(2)
        .children(
          shown.map((link, index) =>
            h_flex()
              .id(`${id}-link-${index}`)
              .gap(8)
              .min_h(22)
              .items_center()
              .cursor_pointer()
              .text_size(SIZE.small)
              .hover(s => s.text_color(t.accent))
              .on_click((_e, cx) => v.openLink(link.url, cx))
              .child(icon('external', 11, t.dim))
              .child(
                div()
                  .flex_none()
                  .max_w(420)
                  .truncate()
                  .text_color(t.foreground)
                  .child(link.title)
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_color(t.dim)
                  .text_size(SIZE.tiny)
                  .child(link.url)
              )
          )
        )
        .when(every.length > shown.length, el =>
          el.child(more(v, `${id}:all`, `Show ${every.length - shown.length} more`, false))
        )
        .when(Boolean(d.text && d.text.trim()), el =>
          el.child(
            div()
              .w_full()
              .mt(4)
              .px(10)
              .py(6)
              .rounded(6)
              .bg(t.codeBg)
              .border_1()
              .border_color(t.line)
              .child(markdown(v, `${id}-said`, d.text, t.muted))
          )
        );
    }
    case 'findings':
      return findingList(v, d.findings, id);
    case 'none':
      return err ? pre(v, `${id}-err`, err, { tone: t.bad }) : null;
    case 'todos':
      return todoList(v, d.todos, id);
    case 'question': {
      const answers = d.answers ?? {};
      return v_flex()
        .w_full()
        .gap(6)
        .children(
          (d.questions ?? []).map((q, index) =>
            v_flex()
              .id(`${id}-q-${index}`)
              .gap(2)
              .child(
                div()
                  .text_size(SIZE.small)
                  .text_color(t.muted)
                  .child(q.question ?? '')
              )
              .child(
                div()
                  .text_size(SIZE.small)
                  .font_medium()
                  .text_color(answers[q.question] ? t.foreground : t.dim)
                  .child(
                    answers[q.question]
                      ? `→ ${Array.isArray(answers[q.question]) ? answers[q.question].join(', ') : answers[q.question]}`
                      : row.result
                        ? '(no answer)'
                        : 'waiting for your answer…'
                  )
              )
          )
        );
    }
    case 'plan':
      return d.plan
        ? div()
            .w_full()
            .px(12)
            .py(8)
            .rounded(8)
            .border_1()
            .border_color(alpha(t.accent, 0.4))
            .bg(alpha(t.accent, 0.05))
            .child(markdown(v, `${id}-plan`, d.plan))
        : null;
    case 'agent': {
      // The last steps, with the earlier ones behind one line: an agent with a hundred steps
      // is open while it works and drawn again at every piece of its output.
      const every = row.children ?? [];
      const showAll = isOpen(v, `${id}:steps`, false);
      const kids = showAll || every.length <= AGENT_STEPS ? every : every.slice(-AGENT_STEPS);
      const nested = every.length
        ? v_flex()
            .w_full()
            .pl(10)
            .border_l(2)
            .border_color(t.line)
            .gap(2)
            .when(every.length > AGENT_STEPS, el =>
              el.child(
                more(
                  v,
                  `${id}:steps`,
                  showAll ? 'Show only the last steps' : `${every.length - AGENT_STEPS} earlier steps`,
                  showAll
                )
              )
            )
            .children(rowsOf(v, kids, depth + 1))
        : null;
      const openPrompt = isOpen(v, `${id}:prompt`, false);
      return v_flex()
        .w_full()
        .gap(4)
        .when(Boolean(d.prompt), el =>
          el.child(
            v_flex()
              .w_full()
              .child(
                h_flex()
                  .id(`${id}:prompt`)
                  .gap(5)
                  .h(20)
                  .items_center()
                  .cursor_pointer()
                  .text_size(SIZE.tiny)
                  .text_color(t.dim)
                  .hover(s => s.text_color(t.foreground))
                  .on_click(toggle(v, `${id}:prompt`, false))
                  .child(
                    icon(openPrompt ? 'chevron-down' : 'chevron-right', 10)
                  )
                  .child(div().child('Prompt'))
              )
              .when(openPrompt, p =>
                p.child(
                  div()
                    .pl(14)
                    .child(markdown(v, `${id}-prompt-md`, d.prompt, t.muted))
                )
              )
          )
        )
        .when(Boolean(nested), el => el.child(nested))
        .when(Boolean(err), el =>
          el.child(pre(v, `${id}-err`, err, { tone: t.bad }))
        )
        .when(
          Boolean(d.report) &&
            row.state === 'done' &&
            depth === 0 &&
            !saidLast(kids, d.report),
          el =>
          el.child(
            div()
              .w_full()
              .px(10)
              .py(6)
              .rounded(6)
              .bg(t.codeBg)
              .border_1()
              .border_color(t.line)
              .child(markdown(v, `${id}-report`, d.report, t.muted))
          )
        );
    }
    case 'images': {
      const images = resultImages(row.result);
      if (!images.length)
        return err ? pre(v, `${id}-err`, err, { tone: t.bad }) : null;
      return h_flex()
        .gap(6)
        .flex_wrap()
        .children(
          images.map((img, index) => thumb(v, img, `${row.id}-r${index}`))
        );
    }
    case 'text': {
      const said = err || d.text || resultText(row.result);
      if (!said || !said.trim()) return null;
      return err
        ? pre(v, `${id}-err`, said, { tone: t.bad })
        : div()
            .w_full()
            .px(10)
            .py(6)
            .rounded(6)
            .bg(t.codeBg)
            .border_1()
            .border_color(t.line)
            .child(markdown(v, `${id}-text`, said, t.muted));
    }
    default: {
      const input = JSON.stringify(row.input ?? {}, null, 2);
      const said = err || resultText(row.result);
      return v_flex()
        .w_full()
        .gap(4)
        .when(input !== '{}', el =>
          el.child(pre(v, `${id}-in`, input, { limit: 12 }))
        )
        .when(Boolean(said && said.trim()), el =>
          el.child(pre(v, `${id}-out`, said, { tone: err ? t.bad : t.muted }))
        );
    }
  }
}

// -- the small rows -----------------------------------------------------------------------------

function turnRow(v, row) {
  const t = v.t;
  if (row.local || row.echo) return null;
  if (row.failed) {
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .w_full()
      .gap(8)
      .px(10)
      .py(8)
      .rounded(8)
      .bg(alpha(t.bad, 0.08))
      .border_1()
      .border_color(alpha(t.bad, 0.35))
      .child(
        div()
          .pt(2)
          .child(icon('alert', 14, t.bad))
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(
            div()
              .text_size(SIZE.small)
              .font_medium()
              .text_color(t.bad)
              .child(failureTitle(row))
          )
          .when(Boolean(row.error) && row.error !== row.subtype, el =>
            el.child(
              div()
                .text_size(SIZE.small)
                .text_color(t.muted)
                .child(String(row.error))
            )
          )
      );
  }
  if (row.interrupted) return null;
  if (!row.ms && !row.cost) return null;
  const parts = [`${pastFor(row.at ?? 0)} for ${duration(row.ms)}`];
  if (row.tokens) parts.push(`${tokens(row.tokens)} tokens`);
  if (row.cost) parts.push(cost(row.cost));
  if (row.denials) parts.push(plural(row.denials, 'denial'));
  return h_flex()
    .id(`${v.key}-${row.id}`)
    .w_full()
    .gap(6)
    .items_center()
    .text_size(SIZE.tiny)
    .text_color(t.dim)
    .child(icon('spark', 11, t.dim))
    .child(div().child(parts.join(' · ')));
}

function failureTitle(row) {
  switch (row.subtype) {
    case 'error_max_turns':
      return 'Stopped: reached the turn limit';
    case 'error_max_budget_usd':
      return 'Stopped: reached the budget';
    case 'error_during_execution':
      return 'The turn failed';
    case 'error_max_structured_output_retries':
      return 'Stopped: could not produce the required output';
    default:
      return 'The turn failed';
  }
}

function noticeRow(v, row) {
  const t = v.t;
  const color =
    row.level === 'error' ? t.bad : row.level === 'warning' ? t.warn : t.muted;
  const glyph =
    row.level === 'error' || row.level === 'warning'
      ? 'alert'
      : row.subtype === 'memory'
        ? 'pin'
        : row.subtype === 'plugin'
          ? 'plug'
          : row.subtype === 'peer'
            ? 'message'
            : row.subtype === 'task'
          ? row.status === 'event'
            ? 'eye'
            : 'layers'
          : 'info';
  if (row.plugin) {
    // A plugin's words: under its name, so they cannot pass for the app's own, and as
    // plain text, never as markup.
    const lines = String(row.text).split('\n').slice(0, 40);
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .w_full()
      .gap(8)
      .items_start()
      .text_size(SIZE.small)
      .text_color(color)
      .child(div().pt(2).child(icon(glyph, 12, color)))
      .child(div().flex_none().child(`${row.plugin}:`))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .children(lines.map(line => div().child(line || ' ')))
      );
  }
  if (row.subtype === 'command_output' || String(row.text).includes('\n')) {
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .w_full()
      .gap(8)
      .items_start()
      .child(
        div()
          .pt(3)
          .child(icon(glyph, 12, color))
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .child(markdown(v, `${v.key}-notice-${row.id}`, row.text, color))
      );
  }
  return h_flex()
    .id(`${v.key}-${row.id}`)
    .w_full()
    .gap(8)
    .items_center()
    .text_size(SIZE.small)
    .text_color(color)
    .child(icon(glyph, 12, color))
    .child(div().flex_1().min_w(0).child(row.text));
}

function rule(v, id, label, onClick, open) {
  const t = v.t;
  return h_flex()
    .id(id)
    .w_full()
    .gap(10)
    .items_center()
    .py(2)
    .text_size(SIZE.tiny)
    .text_color(t.dim)
    .when(Boolean(onClick), el =>
      el
        .cursor_pointer()
        .hover(s => s.text_color(t.foreground))
        .on_click(onClick)
    )
    .child(div().flex_1().h(1).bg(t.line))
    .child(
      h_flex()
        .gap(5)
        .items_center()
        .child(div().child(label))
        .when(open !== undefined, el =>
          el.child(icon(open ? 'chevron-down' : 'chevron-right', 10))
        )
    )
    .child(div().flex_1().h(1).bg(t.line));
}

function compactRow(v, row) {
  const id = `${v.key}-${row.id}`;
  const open = isOpen(v, id, false);
  const label = row.preTokens
    ? `Conversation compacted (${tokens(row.preTokens)} tokens before)`
    : 'Conversation compacted';
  const head = rule(
    v,
    id,
    label,
    row.summary ? toggle(v, id, false) : null,
    row.summary ? open : undefined
  );
  if (!open || !row.summary) return head;
  return v_flex()
    .w_full()
    .gap(6)
    .child(head)
    .child(
      div()
        .w_full()
        .px(12)
        .py(8)
        .rounded(8)
        .bg(v.t.codeBg)
        .border_1()
        .border_color(v.t.line)
        .child(markdown(v, `${id}-md`, row.summary, v.t.muted))
    );
}

function bashRow(v, row) {
  const t = v.t;
  if (row.running) {
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .gap(8)
      .items_center()
      .text_size(SIZE.small)
      .text_color(t.muted)
      .child(icon('spinner', 13, t.working ?? t.accent).spin(900))
      .child(div().child('Running…'));
  }
  const out = [row.stdout, row.stderr].filter(x => x && x.trim()).join('\n');
  const failed = Boolean(row.code);
  const body = out
    ? pre(v, `${v.key}-${row.id}`, out, { tone: failed ? t.bad : t.muted })
    : div().text_size(SIZE.tiny).text_color(t.dim).child('(no output)');
  if (!failed) return body;
  return v_flex()
    .w_full()
    .gap(3)
    .child(body)
    .child(div().text_size(SIZE.tiny).text_color(t.bad).child(`exit ${row.code}`));
}

function errorRow(v, row) {
  const t = v.t;
  const help = errorHelp(row.code, row.text);
  return h_flex()
    .id(`${v.key}-${row.id}`)
    .w_full()
    .gap(8)
    .px(10)
    .py(8)
    .rounded(8)
    .bg(alpha(t.bad, 0.08))
    .border_1()
    .border_color(alpha(t.bad, 0.35))
    .child(
      div()
        .pt(2)
        .child(icon('alert', 14, t.bad))
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .text_size(SIZE.small)
        .child(div().text_color(t.foreground).child(row.text))
        .when(Boolean(help), el => el.child(div().text_color(t.muted).child(help)))
    );
}

// -- putting rows together ----------------------------------------------------------------------

// How far a row stands from the one above it.
function gapBefore(prev, row) {
  if (!prev) return 0;
  if (row.kind === 'user') return 22;
  if (prev.kind === 'user') return 14;
  if (row.kind === 'turn') return 8;
  const tight = k => k === 'tool' || k === 'thinking';
  if (tight(prev.kind) && tight(row.kind)) return 1;
  if (row.kind === 'compact' || row.kind === 'cut') return 16;
  return 10;
}

export function rowElement(v, row, depth = 0) {
  switch (row.kind) {
    case 'user':
      return userBubble(v, row);
    case 'text':
      return row.text?.trim() ? textRow(v, row) : null;
    case 'thinking':
      return row.text || row.streaming || row.redacted
        ? thinkingRow(v, row)
        : null;
    case 'tool':
      return toolRow(v, row, depth);
    case 'turn':
      return turnRow(v, row);
    case 'notice':
      return noticeRow(v, row);
    case 'compact':
      return compactRow(v, row);
    case 'interrupted':
      return h_flex()
        .id(`${v.key}-${row.id}`)
        .gap(6)
        .items_center()
        .text_size(SIZE.small)
        .text_color(v.t.muted)
        .child(icon('minus', 12, v.t.muted))
        .child(div().italic().child('Interrupted'));
    case 'cut':
      return rule(
        v,
        `${v.key}-cut`,
        `${row.count} earlier messages are not shown`
      );
    case 'bash':
      return bashRow(v, row);
    case 'error':
      return errorRow(v, row);
    default:
      return null;
  }
}

// The elements of some rows, each wrapped with its distance from the one above.
export function rowsOf(v, rows, depth = 0) {
  const out = [];
  let prev = null;
  for (const row of rows) {
    const el = rowElement(v, row, depth);
    if (!el) continue;
    const gap =
      depth > 0 ? Math.min(6, gapBefore(prev, row)) : gapBefore(prev, row);
    out.push(
      div()
        .w_full()
        .when(gap > 0, w => w.pt(gap))
        .child(el)
    );
    prev = row;
  }
  return out;
}


// The app gives a view about 50 ms to describe itself and interrupts one that takes longer,
// so the transcript is drawn from its newest row backwards until `budget` ms are spent or
// `limit` rows are in. Returns { elements (oldest first), from: the index of the first row
// drawn, cut: the budget ended it }.
// Steps that read and look things up, as against the ones that change or run something.
const QUIET = new Set([
  'Read', 'Glob', 'Grep', 'LS', 'ToolSearch', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet',
  'TodoWrite', 'Skill', 'WebFetch', 'WebSearch', 'ListAgents', 'BashOutput', 'TaskOutput',
]);
const FOLD_FROM = 3; // a run of this many quiet steps in a finished turn is folded

function quiet(row) {
  if (row.kind === 'thinking') return !row.streaming;
  return (
    row.kind === 'tool' && QUIET.has(row.name) && row.state === 'done' && !row.children?.length
  );
}

// Runs of quiet steps in the turns before the last message of the person: [{ start, end, id }].
export function foldRuns(rows) {
  let last = -1;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].kind === 'user') {
      last = i;
      break;
    }
  }
  const runs = [];
  let start = -1;
  for (let i = 0; i <= last; i += 1) {
    if (i < last && quiet(rows[i])) {
      if (start < 0) start = i;
    } else {
      if (start >= 0 && i - start >= FOLD_FROM) {
        runs.push({ start, end: i - 1, id: `fold:${rows[start].id}` });
      }
      start = -1;
    }
  }
  return runs;
}

function foldLine(v, rows, run, open) {
  const t = v.t;
  const counts = new Map();
  for (let i = run.start; i <= run.end; i += 1) {
    const name = rows[i].kind === 'thinking' ? 'thought' : rows[i].name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const what = [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(', ');
  return h_flex()
    .id(`${v.key}-${run.id}`)
    .w_full()
    .h(24)
    .px(6)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .text_size(SIZE.small)
    .text_color(t.dim)
    .hover(st => st.bg(t.hover).text_color(t.muted))
    .on_click((_e, cx) => {
      v.open.set(run.id, !open);
      v.userScrolled?.();
      cx.notify();
    })
    .child(icon(open ? 'chevron-down' : 'chevron-right', 11))
    .child(div().flex_none().child(`${run.end - run.start + 1} steps`))
    .child(div().flex_1().min_w(0).truncate().child(what));
}

const ALWAYS = 6; // rows drawn whatever they cost

// The app gives a view about 50 ms to describe itself and interrupts one that takes longer,
// so the transcript is drawn from its newest row backwards until `budget` ms are spent or
// `limit` rows are in. Runs of quiet steps in finished turns are folded into one line.
// No row before `floor` is drawn. Returns { elements (oldest first), from: the index of
// the first row drawn, cut: the budget ended it }.
export function recentRows(v, rows, { limit, budget, floor = 0 }) {
  const began = Date.now();
  const built = [];
  const runs = foldRuns(rows);
  const endsAt = new Map(runs.map(run => [run.end, run]));
  const startsAt = new Map(runs.map(run => [run.start, run]));
  let from = rows.length;
  let cut = false;
  for (let i = rows.length - 1; i >= floor && built.length < limit; i -= 1) {
    if (built.length >= ALWAYS && Date.now() - began > budget) {
      cut = true;
      break;
    }
    const folded = endsAt.get(i);
    if (folded && !v.open.get(folded.id)) {
      built.push({ row: { kind: 'tool' }, el: foldLine(v, rows, folded, false) });
      i = folded.start;
      from = i;
      continue;
    }
    let el;
    try {
      el = rowElement(v, rows[i], 0);
    } catch (e) {
      el = div()
        .text_size(SIZE.tiny)
        .text_color(v.t.bad)
        .child(`This row could not be drawn: ${e?.message ?? e}`);
    }
    from = i;
    if (el) built.push({ row: rows[i], el });
    const opened = startsAt.get(i);
    if (opened && v.open.get(opened.id)) {
      built.push({ row: { kind: 'tool' }, el: foldLine(v, rows, opened, true) });
    }
  }
  built.reverse();
  let prev = null;
  const users = []; // where the person's messages are among the elements
  const elements = built.map(({ row, el }, index) => {
    const gap = gapBefore(prev, row);
    prev = row;
    if (row.kind === 'user') users.push(index);
    return div()
      .w_full()
      .when(gap > 0, w => w.pt(gap))
      .child(el);
  });
  // `ids`: the row each element draws (none for a folded run's line).
  return { elements, from, cut, users, ids: built.map(b => b.row.id ?? null) };
}
