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
//   itself begins a selection that can be copied;
// - the box keeps its own undo (Ctrl+Z; Cmd+Z on a Mac). `replace(text)` puts a text in
//   place of the box's selection as one step of it, and the box says "change" for it once
//   the call is over; `set_value` is no step: what it wrote cannot be taken back.
//
// So the pane cannot read a selection, and the kit takes no order to copy one. What it
// can do: see that a drag (or a double click) ended in a message, and read the
// clipboard. And it can have the system press the copy key, as the person would (copy
// on select, below): the selection is in the clipboard then, and stays there, as in
// Claude Code's terminal. Where that cannot be done (not allowed, turned off), the
// person copies the selection with the system's key; from then on the clipboard holds a
// text that was not there when the drag ended and that the message says (`saidIn`):
// that text is quoted by the button that comes up where the drag ended, by the key and
// by /quote. A clipboard that did not change since the drag is never taken for the
// selection. While the button is offered (half a minute at most), the first text typed
// into the box comes after the quote (`typing`): select, copy, type. Without the button
// nothing is quoted because a key was typed: a copy has other uses.
// What the pane's own Copy buttons copied is the conversation's as well.
// One thing follows that the pane cannot mend: a text that is in the clipboard already
// when it is selected and copied again leaves the clipboard as it was, and is not
// offered a second time (the pane sees the clipboard, never the copy).
import { h_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { exec, window as appWindow } from 'herdr';

import { modeOf } from './input.js';
import { keep } from './kept.js';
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
  // never taken for the selection, unless the pane pressed the copy key for it itself
  // (`made`: the same words selected twice leave the clipboard as it was). (The message
  // is read once per text.)
  offer(clip, made = false) {
    const text = typeof clip === 'string' ? clip : '';
    if (!text.trim()) return null;
    if (text === this.copy) return text;
    const sel = this.sel;
    if (!sel || text === sel.refused || (text === sel.base && !made)) return null;
    if (saidIn(text, sel.source())) {
      this.copy = text;
      return text;
    }
    sel.refused = text;
    return null;
  }
}

// -- in the pane -----------------------------------------------------------------------------------

export const NOTHING = 'Nothing was copied from the conversation.';
const isNothing = line => typeof line === 'string' && line.startsWith(NOTHING);
const DRAG = 4; // px between press and release that make a drag
const TICK = 250; // ms between two looks at the clipboard after a selection
// ms each stays by itself. The button's is also how long after the copy a typed key
// still quotes: a copy made for another window must not quote into a message begun
// much later.
const LASTS = { hint: 8000, offer: 30000, said: 2500 };
const WAITS = 60000; // ms a selection's copy is waited for: the button comes after the hint went, too
const LONG = 12; // a quote of more lines says how many it has: the box shows 14
const SPAN = 60; // rows a selection is looked for in, at most
const CHIP_H = 26;
const WIDE = { hint: 240, offer: 96 }; // px, about: what keeps the chip inside the view
const SCROLLBAR = 16;

// The system's copy key, as the person reads it.
export const copyKey = () =>
  appWindow()?.platform === 'macos' ? 'Cmd+C' : 'Ctrl+C';

// -- copy on select -----------------------------------------------------------------------------
// When a selection ends in a message, the pane has the system press the copy key: the
// app copies what is selected, as for the person's own key, and the Quote button comes
// without it. On unless the person said /quote auto off (kept for every pane).

const AUTO = 'quote:auto'; // in the mod's storage: 'off'
const SETTLE = 150; // ms after the key before a clipboard that did not change is believed
// Why the key could not be sent. It is not tried at every selection after that: only
// after /quote auto, or when the app starts again.
let cannot = null;
let sending = false; // one key at a time, whichever pane asks

export const COPY_SCRIPT =
  'tell application "System Events" to keystroke "c" using command down';

// The copy key, pressed by the system for the program in front. On a Mac that is
// System Events' work, which macOS allows a program only when the person said so
// (Accessibility; and Automation, for System Events); on Linux `xdotool`, where there is
// one. Throws what the system said when the key was not sent.
export async function sendCopyKey() {
  const done =
    appWindow()?.platform === 'macos'
      ? // (macOS may be asking the person meanwhile: it is given the time.)
        await exec('osascript', ['-e', COPY_SCRIPT], { timeout: 30000 })
      : await exec('xdotool', ['key', '--clearmodifiers', 'ctrl+c'], { timeout: 5000 });
  if (done?.code !== 0)
    throw new Error(
      String(done?.stderr || done?.stdout || '').trim() || `exit ${done?.code}`
    );
}

const selectCopies = () => keep.getItem(AUTO) !== 'off';

// What to allow, and where, after the key could not be sent.
function allowLine() {
  const start = `To quote without ${copyKey()}:`;
  if (appWindow()?.platform !== 'macos') return `${start} install xdotool, then /quote auto`;
  const where = /-1743|Not authori[sz]ed to send Apple events/i.test(cannot ?? '')
    ? 'Automation (Herdr: System Events)'
    : 'Accessibility';
  return `${start} allow Herdr in System Settings → Privacy & Security → ${where}, then /quote auto`;
}

// /quote with nothing to quote: that, and how selecting stands.
const nothingLine = () =>
  cannot
    ? `${NOTHING} ${allowLine()}`
    : selectCopies()
      ? `${NOTHING} Select text in a message: that copies it.`
      : `${NOTHING} Select text in a message and copy it first (/quote auto: selecting copies it).`;

// /quote auto, /quote auto off. Turning it on presses the key once (in the box, where
// nothing is selected): macOS asks then what it asks, and the pane says what came of it.
export async function quoteAuto(v, on, cx) {
  if (!on) {
    keep.setItem(AUTO, 'off');
    v.error = `Selecting text no longer copies it. To quote: ${copyKey()}, then type or press Quote.`;
    return cx.notify();
  }
  keep.removeItem(AUTO);
  cannot = null;
  if (appWindow()?.active === true && !sending) {
    sending = true;
    try {
      await v.quote.copier();
    } catch (e) {
      cannot = String(e?.message ?? e);
    } finally {
      sending = false;
    }
  }
  v.error = cannot
    ? allowLine()
    : 'Selecting text in a message copies it: then type, or press Quote.';
  cx.notify();
}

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

// What one step did to the box's text: `gone` characters went at `at`, and `text` came
// in their place.
function stepOf(before, now) {
  const most = Math.min(before.length, now.length);
  let head = 0;
  while (head < most && before[head] === now[head]) head += 1;
  let tail = 0;
  while (
    tail < most - head &&
    before[before.length - 1 - tail] === now[now.length - 1 - tail]
  )
    tail += 1;
  return {
    at: head,
    gone: before.length - head - tail,
    text: now.slice(head, now.length - tail),
  };
}

const spaced = text => text.replace(/\s+/g, ' ').trim();

export class Quote {
  constructor(v) {
    this.v = v;
    this.known = new Known();
    this.row = null; // the row a press or a release was over, until the pane heard the event
    this.text = false; // and whether the press was on the kit's own text
    this.down = null; // the press a selection may begin with: { row, x, y, count }
    this.chip = null; // what floats over the rows: { kind, at, since, draft, lines, text }
    this.wait = null; // the selection whose copy is waited for: { at, since, draft, made }
    this.clock = null;
    this.copier = sendCopyKey;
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
    if (isNothing(this.v.error)) this.v.error = null;
    const place = chipAt(at, this.v.viewBox, WIDE.hint, !forward);
    const wait = { at: place, since: Date.now(), draft: this.v.composer.text() };
    this.wait = wait;
    if (!this.mayPress(e)) return this.show({ kind: 'hint', at: place }, cx);
    // Copy on select: no hint, the button comes when the clipboard has the selection.
    sending = true;
    this.clock ??= cx.timer.every(TICK, cx => this.tick(cx));
    cx.spawn(async cx => this.press(wait, cx));
  }

  // Whether the pane may have the copy key pressed for the selection just made. The key
  // goes to whatever holds the keyboard in the window in front: so only while that is
  // this app's and the keyboard is on this pane (the press on the text brought it here;
  // in the box or a field the key would copy what is selected there), with no modifier
  // held (the key would be another one), one at a time, and not after it failed.
  mayPress(e) {
    const held = e.modifiers ?? {};
    return (
      selectCopies() &&
      !cannot &&
      !sending &&
      !(held.shift || held.control || held.alt || held.platform || held.function) &&
      appWindow()?.active === true &&
      this.v.keyboard.where() === 'pane'
    );
  }

  // The key is pressed; from then the clipboard is looked at as after the person's own
  // copy (`tick`). When it could not be sent, this selection goes on as without it (the
  // hint, his own copy), and the pane says once what to allow.
  async press(wait, cx) {
    try {
      await this.copier();
    } catch (e) {
      cannot = String(e?.message ?? e);
      this.v.error = allowLine();
      if (this.wait === wait) this.show({ kind: 'hint', at: wait.at }, cx);
      return cx.notify();
    } finally {
      sending = false;
    }
    if (this.wait !== wait) return;
    wait.made = Date.now();
    this.tick(cx);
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
      // Copy on select: 'on', 'off', or what the system said when the key was not sent.
      auto: !selectCopies() ? 'off' : cannot ? `cannot: ${cannot}` : 'on',
    };
  }

  // One of the pane's own Copy buttons (main.js `copy`).
  copied(text) {
    this.known.copied(text);
  }

  // The person changed the box's text from `before` to `now` (a key typed in it, or on
  // the pane and handed on by `composer.type`; never the pane's own writing). While the
  // button is offered, the first text typed comes after the quote: the block goes in
  // where the cursor was and the typed text after it, as one step of the box's undo,
  // which takes the block out again and leaves what was typed. True when it did.
  // What else is done in the box quotes nothing: a blank or a deletion leaves the offer
  // as it is; a paste (it pastes the copy: its words are wanted as they are), a
  // selection typed over, and the first key of a command or a shell line end it.
  typing(before, now, cx) {
    const chip = this.chip;
    if (chip?.kind !== 'offer') return false;
    const step = stepOf(before, now);
    if (!step.text.trim()) {
      chip.draft = now;
      return false;
    }
    // (The clipboard is read again: what was copied elsewhere since is not quoted.)
    const copy = step.gone ? null : this.known.offer(cx.read_from_clipboard?.());
    if (!copy || modeOf(now) || spaced(step.text) === spaced(copy)) {
      this.away(cx);
      return false;
    }
    // Where the text was typed: before the cursor (the same letter twice says no place).
    const c = this.v.composer;
    const end = c.input.selected_range?.()?.start;
    const from = end - step.text.length;
    const at =
      from >= 0 && now.slice(0, from) + now.slice(end) === before ? from : step.at;
    const next = quotedInto(before, at, copy);
    if (!next) return false;
    this.chip = null; // (first: the box says "change" once more for what goes in now)
    c.put(
      { start: at, end: at + step.text.length },
      next.text.slice(at, next.cursor) + step.text,
      cx
    );
    this.done(copy, cx);
    return true;
  }

  // A quote went into the box: what floats goes, and a long one says how many lines
  // it has.
  done(text, cx) {
    if (isNothing(this.v.error)) this.v.error = null;
    const lines = quoteLines(text);
    if (lines > LONG) this.say(`Quoted ${lines} lines`, cx);
    else this.away(cx);
    cx.notify();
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
      const text = this.known.offer(
        cx.read_from_clipboard?.(),
        wait.made != null && now - wait.made >= SETTLE
      );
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
// cursor after the block. Nothing is sent, and the box's undo takes the block out again.
// A long one says how many lines it has.
export function quoteText(v, text, cx) {
  const c = v.composer;
  const draft = c.text();
  const at = Math.min(c.input.selected_range?.()?.start ?? draft.length, draft.length);
  const next = quotedInto(draft, at, text);
  if (!next) return false;
  c.put({ start: at, end: at }, next.text.slice(at, next.cursor), cx);
  // (The search for earlier prompts stands in the box's place while it is open: the
  // draft under it took the quote, and is what shows again.)
  if (c.search) c.closeSearch(cx);
  else c.focus();
  v.quote.done(text, cx);
  return true;
}

// The button, the key, /quote, `my-claude.quote`: what the clipboard holds, when it was
// copied from the conversation.
export function quoteCopied(v, cx) {
  const text = v.quote.known.offer(cx.read_from_clipboard?.());
  if (text) return quoteText(v, text, cx);
  v.quote.away(cx);
  v.error = nothingLine();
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
            : `${copyKey()}, then type or press Quote`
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
