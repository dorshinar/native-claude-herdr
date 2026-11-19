// Quoting a message, or part of one, into the box: the text as a markdown quote
// ("> ..." line by line), put in at the cursor, as the person's own mod for the terminal
// Claude Code does it.
//
// What the kit allows of "select, then quote" (probed in the sandbox, app 0.1.16):
// - the text of a message is the kit's (`TextView.markdown(...).selectable()`): the mouse
//   selects it, across paragraphs and across the texts of several rows, and the system's
//   copy key copies it. A script is told nothing of it: no event, no selected text;
// - `window.dispatch_action(name)` reaches the actions scripts made and, past those,
//   Herdr's own commands (the app's log: `unknown command "shell_root::Copy"`). The copy
//   the kit does for the key (`shell_root::Copy`, `input::Copy` in the app's binary) is
//   no such name; a chord bound to one with `cx.bind_keys` runs a script action too;
// - while a selection stands, the copy key reaches no handler of the pane: neither the
//   root's key-down nor its key-up, and not an action the pane bound to the same chord in
//   its own key context (with nothing selected, both hear it). So the pane does not
//   learn that a copy was made either;
// - no copy is made by selecting, and X11's own selection stays empty;
// - a press and a release over the kit's text do reach the pane's elements, with their
//   place and the count of clicks; a key typed while a selection stands reaches the
//   root, and the selection stays drawn;
// - what the pane draws itself (a fenced block, the person's own message, a tool's
//   output) takes no selection at all. A selection drawn across a fenced block leaves
//   the block out of what is copied;
// - a drag that begins outside the kit's text (on a fenced block, beside the lines)
//   still draws a selection in the text it passes, but the copy key copies nothing
//   then: the keyboard went to the pane, not to the text. Only a press on the text
//   itself begins a selection that can be copied.
//
// So the pane cannot read a selection and cannot make the copy. What it can do: see
// that a drag (or a double click) ended in a message, and read the clipboard. The
// person copies the selection with the system's key; from then on the clipboard holds a
// text that was not there when the drag ended and that the message says (`saidIn`):
// that text is quoted by the button that comes up where the drag ended, by the key and
// by /quote. A clipboard that did not change since the drag is never taken for the
// selection, and nothing is quoted because a key was typed: a copy has other uses.
// What the pane's own Copy buttons copied is the conversation's as well.
// One thing follows that the pane cannot mend: a text that is in the clipboard already
// when it is selected and copied again leaves the clipboard as it was, and is not
// offered a second time (the pane sees the clipboard, never the copy).
import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { window as appWindow } from 'herdr';

import { rowTexts } from './rowparts.js';
import { SIZE, alpha, icon } from './ui.js';

// -- the block (as his terminal mod has it) ----------------------------------------------------

export const toBlockquote = text =>
  `${text
    .trim()
    .split('\n')
    .map(line => `> ${line}`.trimEnd())
    .join('\n')}\n\n`;

export const separatorAfter = draft =>
  draft === '' || draft.endsWith('\n\n')
    ? ''
    : draft.endsWith('\n')
      ? '\n'
      : '\n\n';

// A draft with `text` quoted into it at `at`: { text, cursor }, the cursor after the
// block. Nothing of the draft is lost. Null when there is nothing to quote.
export function quotedInto(draft, at, text) {
  const said = String(text ?? '');
  if (!said.trim()) return null;
  const here = Math.max(
    0,
    Math.min(Number.isFinite(at) ? at : draft.length, draft.length)
  );
  const before = draft.slice(0, here);
  const head = before + separatorAfter(before) + toBlockquote(said);
  return { text: head + draft.slice(here), cursor: head.length };
}

export const quoteLines = text =>
  String(text ?? '')
    .trim()
    .split('\n').length;

// -- is this what was selected? ------------------------------------------------------------------

const MARKS = /[*_~`\\]/g; // of emphasis and code: drawn as nothing
const TARGET = /\]\([^()\s]*(?:\([^()\s]*\)[^()\s]*)*(?:\s+"[^"]*")?\)/g; // a link's address
const WORDS = /[\p{L}\p{N}]+/gu;
const GAP = 400; // characters of markdown between two words that stand together when drawn
const STARTS = 400; // places a selection is tried from

const bare = text =>
  String(text ?? '')
    .replace(TARGET, ']')
    .replace(MARKS, '');

// Whether `clip` can be a selection of `source` as the kit draws and copies it. The
// kit copies the words as drawn: without the marks of markdown, a link by its words,
// list items without their bullets and numbers, a table row as its cells. The source is
// what was written. So: the words of `clip`, in their order, each found after the one
// before with nothing but markdown's own between them (`GAP`); the first and the last
// may be parts of words. Signs alone are looked for as they are.
export function saidIn(clip, source) {
  const said = bare(clip);
  const hay = bare(source);
  // (Longer than what was written, its blanks apart, it is no part of it: the kit puts
  // more empty lines between two texts than they were written with.)
  const inked = text => text.replace(/\s+/g, '').length;
  if (!said.trim() || inked(said) > inked(hay)) return false;
  const words = said.match(WORDS);
  if (!words) return String(source).includes(String(clip).trim());
  let tries = 0;
  for (
    let from = hay.indexOf(words[0]);
    from >= 0 && tries < STARTS;
    from = hay.indexOf(words[0], from + 1), tries += 1
  ) {
    let at = from + words[0].length;
    let all = true;
    for (let i = 1; i < words.length; i += 1) {
      const next = hay.indexOf(words[i], at);
      if (next < 0 || next - at > GAP) {
        all = false;
        break;
      }
      at = next + words[i].length;
    }
    if (all) return true;
  }
  return false;
}

// What the pane knows of the clipboard: which text in it was copied from the
// conversation. Pure.
export class Known {
  constructor() {
    this.sel = null; // the last selection: { source, base, refused }
    this.copy = null; // the text known to be copied from the conversation
  }

  // A selection ended in a message. `source()`: what can be selected there, as it was
  // written; `clip`: what the clipboard held at that moment. The copy made of the
  // selection before is not this one's.
  selected({ source, clip }) {
    this.sel = {
      source,
      base: typeof clip === 'string' ? clip : '',
      refused: null,
    };
    this.copy = null;
  }

  // One of the pane's own Copy buttons wrote this to the clipboard.
  copied(text) {
    this.copy = String(text ?? '');
  }

  // The clipboard holds `clip` now: that text when it was copied from the conversation,
  // else null. The same text as when the selection ended was not copied since: it is
  // never taken for the selection. (The message is read once per text.)
  offer(clip) {
    const text = typeof clip === 'string' ? clip : '';
    if (!text.trim()) return null;
    if (text === this.copy) return text;
    const sel = this.sel;
    if (!sel || text === sel.base || text === sel.refused) return null;
    if (saidIn(text, sel.source())) {
      this.copy = text;
      return text;
    }
    sel.refused = text;
    return null;
  }
}

// -- in the pane -----------------------------------------------------------------------------------

export const NOTHING =
  'Nothing was copied from the conversation. Select text in a message and copy it first.';
const DRAG = 4; // px between press and release that make a drag
const TICK = 250; // ms between two looks at the clipboard after a selection
const LASTS = { hint: 8000, offer: 30000, said: 2500 }; // ms each stays by itself
const WAITS = 60000; // ms a selection's copy is waited for: the button comes after the hint went, too
const LONG = 12; // a quote of more lines says how many it has: the box shows 14
const SPAN = 60; // rows a selection is looked for in, at most
const CHIP_H = 26;
const WIDE = { hint: 190, offer: 96 }; // px, about: what keeps the chip inside the view
const SCROLLBAR = 16;

// The system's copy key, as the person reads it.
export const copyKey = () =>
  appWindow()?.platform === 'macos' ? 'Cmd+C' : 'Ctrl+C';

// Where the chip goes for a release at `point` (the window's px), in a view whose box
// is `box`: a little right of the pointer and under it, or over it (`above`: the drag
// went up, and what it selected is under the pointer; and at the view's bottom), inside
// the view at every edge. Null without a box: the chip then stands over the end.
export function chipAt(point, box, wide, above = false) {
  if (!point || !box) return null;
  const x = point.x - box.x;
  const y = point.y - box.y;
  const under = y + 14;
  const over = y - CHIP_H - 10;
  const fits = top => top >= 6 && top + CHIP_H + 6 <= box.height;
  const top = above ? (fits(over) ? over : under) : fits(under) ? under : over;
  return {
    left: Math.round(
      Math.max(8, Math.min(x + 8, box.width - wide - SCROLLBAR - 8))
    ),
    top: Math.round(Math.max(6, Math.min(top, box.height - CHIP_H - 6))),
  };
}

export class Quote {
  constructor(v) {
    this.v = v;
    this.known = new Known();
    this.row = null; // the row a press or a release was over, until the pane heard the event
    this.text = false; // and whether the press was on the kit's own text
    this.down = null; // the press a selection may begin with: { row, x, y, count }
    this.chip = null; // what floats over the rows: { kind, at, since, draft, lines, text }
    this.wait = null; // the selection whose copy is waited for: { at, since, draft }
    this.clock = null;
  }

  // A press or a release over a row's box, which hears it before the pane does.
  over(row) {
    this.row = row ?? null;
  }

  // A press on a text drawn from markdown (the kit's, which takes the keyboard for its
  // selection): heard before the row's box.
  onText() {
    this.text = true;
  }

  // A press in the transcript: what floats there goes, and a selection may begin.
  pressed(e, cx) {
    const row = this.text ? this.row : null;
    this.row = null;
    this.text = false;
    this.away(cx);
    const at = e?.position;
    this.down =
      row && at ? { row, x: at.x, y: at.y, count: e.click_count ?? 1 } : null;
  }

  // A release anywhere in the pane. After a drag that began in a row, or a double
  // click there, text may be selected: the pane cannot ask, so it notes what the
  // clipboard holds now and where the selection can be, and says what to do next.
  released(e, cx) {
    const to = this.row;
    this.row = null;
    const down = this.down;
    this.down = null;
    const at = e?.position;
    if (!down || !at) return;
    const moved = Math.hypot(at.x - down.x, at.y - down.y);
    if (moved < DRAG && down.count < 2 && !e.modifiers?.shift) return;
    const forward = at.y >= down.y;
    // (Read now: what is written later was not there to select. Rows with no text of
    // the kit's (the person's own message, a tool's output) take no selection, and the
    // pane says nothing of one.)
    const source = this.prose(down.row, to, forward);
    if (!source.trim()) return;
    this.known.selected({ source: () => source, clip: cx.read_from_clipboard?.() });
    if (this.v.error === NOTHING) this.v.error = null;
    const place = chipAt(at, this.v.viewBox, WIDE.hint, !forward);
    this.wait = { at: place, since: Date.now(), draft: this.v.composer.text() };
    this.show({ kind: 'hint', at: place }, cx);
  }

  // What the kit can select in the rows from one to another, as it was written: the
  // texts drawn from markdown, the rows inside an agent's too. Without a row at the far
  // end (the drag ended outside the rows): on to the end, or back to the start.
  prose(from, to, forward) {
    const v = this.v;
    const items = v.session.state.items;
    const a = items.findIndex(row => row.id === from);
    if (a < 0) return '';
    let b =
      to == null
        ? forward
          ? items.length - 1
          : 0
        : items.findIndex(row => row.id === to);
    if (b < 0) b = a;
    const lo = Math.max(Math.min(a, b), a - SPAN);
    const hi = Math.min(Math.max(a, b), a + SPAN);
    const out = [];
    const read = (row, depth) => {
      const { texts, nested } = rowTexts(row, {
        key: v.key,
        cwd: v.cwd,
        home: v.home,
        depth,
      });
      for (const text of texts)
        if (text.md && text.text.trim()) out.push(text.text);
      for (const kid of nested?.rows ?? []) read(kid, depth + 1);
    };
    for (let i = lo; i <= hi; i += 1) {
      try {
        read(items[i], 0);
      } catch {
        // A row that cannot be read has nothing to select.
      }
    }
    return out.join('\n\n');
  }

  // For the `stats` command: what floats, and what is known of the clipboard. How long
  // its texts are, never the texts: what was in the clipboard before a selection is
  // none of the conversation's, and that file is read by others.
  report() {
    const { sel, copy } = this.known;
    return {
      chip: this.chip && { ...this.chip, draft: undefined },
      selected: sel && { base: sel.base.length, refused: sel.refused?.length ?? null },
      copy: copy?.length ?? null,
      waiting: Boolean(this.wait),
      watching: Boolean(this.clock),
    };
  }

  // One of the pane's own Copy buttons (main.js `copy`).
  copied(text) {
    this.known.copied(text);
  }

  show(chip, cx) {
    this.chip = { ...chip, since: Date.now(), draft: this.v.composer.text() };
    this.clock ??= cx.timer.every(TICK, cx => this.tick(cx));
    cx.notify();
  }

  // A word over the end of the transcript, for a moment.
  say(text, cx) {
    this.wait = null;
    this.show({ kind: 'said', text, at: null }, cx);
  }

  // The person went on to something else (a press or a scroll in the transcript, Esc,
  // a quote): what floats goes, and no copy is waited for any more. True when
  // something went.
  away(cx) {
    this.wait = null;
    this.clock?.cancel();
    this.clock = null;
    if (!this.chip) return false;
    this.chip = null;
    cx.notify();
    return true;
  }

  // After a selection: has the person copied it? Then the button comes, where the
  // hint was (the hint itself goes after a moment; the copy may come later). A key
  // typed in the box ends both. The pane is drawn again only when what floats changes.
  tick(cx) {
    const now = Date.now();
    const draft = this.v.composer.text();
    const chip = this.chip;
    if (chip && ((chip.kind !== 'said' && draft !== chip.draft) || now - chip.since > LASTS[chip.kind])) {
      this.chip = null;
      cx.notify();
    }
    const wait = this.wait;
    if (wait && (draft !== wait.draft || now - wait.since > WAITS)) this.wait = null;
    else if (wait) {
      const text = this.known.offer(cx.read_from_clipboard?.());
      if (text) {
        this.wait = null;
        this.chip = { kind: 'offer', at: wait.at, lines: quoteLines(text), since: now, draft };
        cx.notify();
      }
    }
    if (!this.chip && !this.wait) {
      this.clock?.cancel();
      this.clock = null;
    }
  }
}

// A text goes into the box as a quote, at the cursor; the keyboard to the box, the
// cursor after the block. Nothing is sent. A long one says how many lines it has.
export function quoteText(v, text, cx) {
  const c = v.composer;
  const next = quotedInto(c.text(), c.input.selected_range?.()?.start, text);
  if (!next) return false;
  c.setText(next.text, cx, next.cursor);
  // (The search for earlier prompts stands in the box's place while it is open: the
  // draft under it took the quote, and is what shows again.)
  if (c.search) c.closeSearch(cx);
  else c.focus();
  if (v.error === NOTHING) v.error = null;
  const lines = quoteLines(text);
  if (lines > LONG) v.quote.say(`Quoted ${lines} lines`, cx);
  else v.quote.away(cx);
  cx.notify();
  return true;
}

// The button, the key, /quote, `my-claude.quote`: what the clipboard holds, when it was
// copied from the conversation.
export function quoteCopied(v, cx) {
  const text = v.quote.known.offer(cx.read_from_clipboard?.());
  if (text) return quoteText(v, text, cx);
  v.quote.away(cx);
  v.error = NOTHING;
  cx.notify();
  return false;
}

// Claude's answer in the turn that ended with `turn`: its last text. Null when the turn
// said nothing (or the row is not the conversation's own: an agent's).
export function answerOf(items, turn) {
  for (let i = items.indexOf(turn) - 1; i >= 0; i -= 1) {
    const row = items[i];
    if (row.kind === 'user' || row.kind === 'turn') return null;
    if (row.kind === 'text' && row.text?.trim()) return row.text;
  }
  return null;
}

// The small control under a message that quotes the whole of it: the look of the ones
// beside it (transcript.js `bubbleAction`), given here so that both rows draw the same.
export function quoteAction(v, id, tip, text, tell) {
  const t = v.t;
  return div()
    .id(id)
    .size(18)
    .flex()
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(4)
    .cursor_pointer()
    .text_color(alpha(t.dim, 0.55))
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .tooltip(tip)
    .on_click((_e, cx) => tell(cx, cx => quoteText(v, text(), cx)))
    .child(icon('quote', 11));
}

// What floats over the rows, drawn as the "Latest" button is: the hint after a
// selection, the button once it was copied, a word after a long quote.
export function quoteChip(v, t) {
  const chip = v.quote.chip;
  const offer = chip.kind === 'offer';
  const pill = h_flex()
    .id(`${v.key}-quote`)
    .h(CHIP_H)
    .px(10)
    .gap(6)
    .flex_none()
    .items_center()
    .rounded(13)
    .bg(t.popover ?? t.surface)
    .border_1()
    .border_color(offer ? t.accent : t.line)
    .shadow_md()
    .whitespace_nowrap()
    .text_size(SIZE.tiny)
    .text_color(offer ? t.foreground : t.muted)
    // (It floats over the rows: what is under it does not hear the press.)
    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
    .when(offer, el =>
      el
        .cursor_pointer()
        .hover(st => st.bg(t.hover))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          quoteCopied(v, cx);
        })
    )
    .when(chip.kind !== 'said', el =>
      el.child(icon('quote', 11, offer ? t.accent : t.dim))
    )
    .child(
      div().child(
        chip.kind === 'said'
          ? chip.text
          : offer
            ? chip.lines > 1
              ? `Quote ${chip.lines} lines`
              : 'Quote'
            : `To quote it: ${copyKey()} first`
      )
    );
  if (chip.at)
    return div().absolute().top(chip.at.top).left(chip.at.left).child(pill);
  // No place is known (or it is a word about the box): over the end, above "Latest".
  return h_flex()
    .absolute()
    .bottom(44)
    .left(0)
    .w_full()
    .justify_center()
    .child(pill);
}
