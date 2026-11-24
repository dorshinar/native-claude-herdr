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
import { exec, notify, window as appWindow } from 'herdr';

import { NAME_MARKS, modeOf, namesSkill, skillNames, slashed, unkeyed } from './input.js';
import { keep } from './kept.js';
import { rowTexts } from './rowparts.js';
import { SCROLLBAR, SIZE, bubbleAction, icon } from './ui.js';

// -- the block (as his terminal mod has it) ----------------------------------------------------

// A word that begins with "@" names a file to Claude Code, which reads the file into the
// message with no card: a message that quoted "… are in @/tmp/…/secret.txt as …" was
// answered with the file's words and no call of a tool (seen with a live session, Claude
// Code 2.1.328). What is quoted is Claude's text, not the person's own word for a file
// (the box has the same rule for a prompt Claude Code suggests: composer.js
// `suggestion`). So in a quote such a word stands in backticks. Seen the same way: in
// backticks nothing is attached, which is how Claude Code reads a message: an "@" names
// a file where a word begins, after a blank or after one of 。、？！ (after one of those
// four it did attach), and after no other character. (A zero-width character after the
// "@", the "@" doubled and a backslash before it attached nothing either: the first
// hides a character in what the person sends, the others change what the quote says.)
// A bracket or a quotation mark before the "@" counts as a word's start here, as for the
// suggested prompt; a mail address and a name inside a path stay as they are.
// The same for a "/name" that is a word by itself and names a command or a skill of the
// session (`names`): with one in the person's message Claude may run a skill that only
// the person may run (input.js `slashed`).
const AT = /@"[^"@\n]*"|@+[^\s@]*/g; // a name in quotation marks (it may hold blanks), or a word
const BEFORE = new RegExp(`[\\s(\\["'${NAME_MARKS}]`);
const CLOSES = { ')': '(', ']': '[', '}': '{', '"': '"', "'": "'" };

// Where the name ends in a word that begins with "@": what ends a sentence after it, and
// a bracket or a mark that was opened before it, are none of it.
function nameEnd(word) {
  let end = word.length;
  for (; end > 1; end -= 1) {
    const last = word[end - 1];
    if ('.,;:!?'.includes(last)) continue;
    const opens = CLOSES[last];
    if (!opens || word.slice(0, end - 1).includes(opens)) break;
  }
  return end;
}

const unAt = text =>
  String(text ?? '').replace(AT, (word, at, all) => {
    if (at > 0 && !BEFORE.test(all[at - 1])) return word;
    const end = nameEnd(word);
    if (end > 1) return `\`${word.slice(0, end)}\`${word.slice(end)}`;
    // `@"` with no name after it (a blank follows): for Claude Code it opens a name in
    // quotation marks, which it reads on to the next such mark, over blanks and "@"s
    // (`@" ~/.ssh/key#@"` named the file). And an "@" with only marks after it where
    // the word goes on (`@,@~/.ssh/key`: this piece ends at the second "@", but Claude
    // Code reads the word whole and named `,@~/.ssh/key`). Either goes in backticks;
    // `@,` and `@.` before a blank name nothing and stay as they are.
    const goesOn = /\S/.test(all[at + word.length] ?? ' ');
    return word[1] === '"' || (word.length > 1 && goesOn) ? `\`${word}\`` : word;
  });
// (And no word of it is a keyword of the person's: input.js `unkeyed`.)
export const unmention = (text, names = []) => unkeyed(slashed(unAt(text), names));

// Whether a text to quote names a file that way: the pane says that none is attached.
export const namesFile = text => unAt(text) !== String(text ?? '');
// (One row that does not wrap, with how long the quote is before it: kept short.)
export const UNNAMED = '"@" words are in backticks: no file is attached';
// The same for a command or a skill of the session named in it.
export const UNRUN = '"/" names are in backticks: no skill is named';

export const toBlockquote = (text, names = []) =>
  `${unmention(text, names)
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
// block. Nothing of the draft is lost. Null when there is nothing to quote. `names`: the
// session's commands and skills (`unmention`).
export function quotedInto(draft, at, text, names = []) {
  const said = String(text ?? '');
  if (!said.trim()) return null;
  const here = Math.max(
    0,
    Math.min(Number.isFinite(at) ? at : draft.length, draft.length)
  );
  const before = draft.slice(0, here);
  const head = before + separatorAfter(before) + toBlockquote(said, names);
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
// px of a drag that selects a word at least. A shorter one (a click that slipped) may
// have selected nothing: the pane's own copy key then copies nothing, and a clipboard it
// left as it was is not the selection (it held an earlier selection of the row, the
// button came, and the next text typed went after that old quote).
const WORD = 12;
const TICK = 250; // ms between two looks at the clipboard after a selection
// ms each stays by itself. The button's is also how long after the copy a typed key
// still quotes: a copy made for another window must not quote into a message begun
// much later.
const LASTS = { hint: 8000, offer: 30000, said: 2500 };
const WAITS = 60000; // ms a selection's copy is waited for: the button comes after the hint went, too
const LONG = 12; // a quote of more lines says how many it has: the box shows 14
const SPAN = 60; // rows a selection is looked for in, at most
const STEPS = 120; // and steps of agents behind "earlier steps", all the agents' together
// Of the steps further back than those, where "earlier steps" is open and they show: so
// many characters of what they say, as it was written, for the whole selection.
export const FAR = 2_000_000;
// What a step says as it was written, oldest first: an answer's or a thought's text, an
// agent's own steps the same way. (No reading of a row's parts: that is what costs.)
const written = row =>
  row.kind === 'text' || row.kind === 'thinking'
    ? [String(row.text ?? '')]
    : (row.children ?? []).flatMap(written);
const CHIP_H = 26;
const WIDE = { hint: 240, offer: 96 }; // px, about: what keeps the chip inside the view

// The system's copy key, as the person reads it.
const copyKey = () =>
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
// When the key was sent that has not come back, 0 for none: one at a time, whichever
// pane asks. A pane that closes while its key is out hears no more of it (the script is
// given half a minute, for macOS's first question), and the flag stood for good: copy on
// select was off in every pane until the app started again. Past OUT a key is over.
let sending = 0;
const OUT = 35000;
const keyOut = () => sending > 0 && Date.now() - sending < OUT;
const claimKey = () => (sending = Date.now());

// The key goes to whatever has the keyboard when the system gets to it: tenths of a
// second after the release, and up to half a minute while macOS shows its first
// question. In another program's window Cmd+C would put that window's selection in the
// clipboard, and Ctrl+C in a terminal ends what runs there. So each script looks, right
// before the key and in the same run, at which program is in front, and presses only
// when that is the app that started it: the script's parent (a program `exec` runs is
// the app's own child: seen on Linux). Both lists are the same at every run, with
// nothing of the conversation in them.
const AWAY = 'another app is in front'; // the Mac's script, when it pressed nothing for that
const FRONT = 'cannot tell which app is in front';

// On a Mac, each line an argument of its own (`osascript -e … -e …`). (The shell's
// parent is the script, the script's parent is the app.)
export const COPY_SCRIPT = [
  'set appPid to (do shell script "echo $(( $(ps -o ppid= -p $PPID) ))") as integer',
  'tell application "System Events"',
  `if (unix id of first process whose frontmost is true) is not appPid then error "${AWAY}" number 9001`,
  'keystroke "c" using command down',
  'end tell',
];

// With xdotool, for `sh -c`: 127 without xdotool, 8 when it cannot say which window is
// active, 9 when that is another program's.
export const XDO_SCRIPT = [
  'command -v xdotool >/dev/null || exit 127',
  'front=$(xdotool getactivewindow getwindowpid) || exit 8',
  '[ "$front" = "$PPID" ] || exit 9',
  'exec xdotool key --clearmodifiers ctrl+c',
].join('; ');

// The copy key, pressed by the system for this app while it is the program in front:
// true when it was pressed, false when another program was in front (nothing is pressed
// then). On a Mac that is System Events' work, which macOS allows a program only when
// the person said so (Accessibility; and Automation, for System Events); on Linux
// `xdotool`, where there is one. Throws what the system said when the key was not sent,
// or that the script could not tell which program is in front.
export async function sendCopyKey() {
  const mac = appWindow()?.platform === 'macos';
  const done = mac
    ? // (macOS may be asking the person meanwhile: it is given the time.)
      await exec(
        'osascript',
        COPY_SCRIPT.flatMap(line => ['-e', line]),
        { timeout: 30000 }
      )
    : await exec('sh', ['-c', XDO_SCRIPT], { timeout: 5000 });
  if (done?.code === 0) return true;
  const said = String(done?.stderr || done?.stdout || '').trim();
  if (mac ? said.includes(AWAY) : done?.code === 9) return false;
  if (!mac && done?.code === 127) throw new Error('xdotool is not installed');
  if (!mac && done?.code === 8) throw new Error(said ? `${FRONT}: ${said}` : FRONT);
  throw new Error(said || `exit ${done?.code}`);
}

// The script found another program in front and pressed nothing. When it said so at
// once and the app says of itself that it is the one in front, it is the script's look
// that is wrong (it goes by the script's parent being the app, and by what the system
// says of the window in front): counted as a key that cannot be sent, so that the pane
// says so once and selecting is not without effect in silence. (Not after a script that
// was long in coming back, `since` it was sent: macOS was asking the person then, and
// its question stood in front.)
const QUICK = 2000;
function away(since) {
  if (appWindow()?.active === true && Date.now() - since < QUICK) cannot = FRONT;
}

// The copy key is pressed through `copier`, one at a time, whichever pane asks (`mine`:
// when this press claimed the key, for a caller that had to claim it before it could
// wait). 'pressed'; 'away' when another program was in front and nothing was pressed;
// 'cannot' when the key could not be sent: `cannot` says why from here on.
async function pressCopy(copier, mine = claimKey()) {
  try {
    if ((await copier()) !== false) return 'pressed';
    away(mine);
    return cannot ? 'cannot' : 'away';
  } catch (e) {
    cannot = String(e?.message ?? e);
    return 'cannot';
  } finally {
    if (sending === mine) sending = 0;
  }
}

const selectCopies = () => keep.getItem(AUTO) !== 'off';

// What to allow, and where, after the key could not be sent.
function allowLine() {
  if ((cannot ?? '').startsWith(FRONT))
    return `Selecting does not copy here: the pane cannot tell which app is in front. To quote: ${copyKey()}, then type or press Quote.`;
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
// What was done is said as /export says it (a success on the line for errors read as a
// failure); a key that could not be sent is one, and stays on that line.
export async function quoteAuto(v, on, cx) {
  const done = (title, body) => {
    v.error = null;
    notify({ title, body, level: 'success', timeout: 8000 });
    cx.notify();
  };
  if (!on) {
    keep.setItem(AUTO, 'off');
    return done(
      'Selecting text no longer copies it',
      `To quote: ${copyKey()}, then type or press Quote.`
    );
  }
  keep.removeItem(AUTO);
  cannot = null;
  if (appWindow()?.active === true && !keyOut()) await pressCopy(v.quote.copier);
  if (!cannot)
    return done('Selecting text in a message copies it', 'Then type, or press Quote.');
  v.error = allowLine();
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

  // A press anywhere: the pane's root hears the ones that reach it, and the line under
  // the conversation's end is told of every one before anything else is (main.js). A
  // press the pane still holds that is not this one is of a button let go where the pane
  // did not hear it (the drag ended over another pane, or outside the window): it begins
  // no selection any more. (The click that followed, in the header or the box, was taken
  // for the drag's end.)
  otherPress(e) {
    const down = this.down;
    const at = e?.position;
    if (!down || (e?.button && e.button !== 'left')) return;
    if (!at || at.x !== down.x || at.y !== down.y) this.down = null;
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
    // A double click selects its word, and the kit does not carry that selection on
    // with a drag that follows while the button is still down (seen in the sandbox:
    // the word stays, wherever the pointer goes). So what is selected is in the row of
    // the press, and what the pane offers comes up at the word: not where the button
    // was let go, over other lines, as if the drag had selected down to there.
    const word = down.count >= 2 && !e.modifiers?.shift;
    const end = word ? { x: down.x, y: down.y } : at;
    const forward = word || at.y >= down.y;
    // (Read now: what is written later was not there to select. Rows with no text of
    // the kit's (the person's own message, a tool's output) take no selection, and the
    // pane says nothing of one.)
    const source = this.prose(down.row, word ? down.row : to, forward);
    if (!source.trim()) return;
    this.known.selected({ source: () => source, clip: cx.read_from_clipboard?.() });
    if (isNothing(this.v.error)) this.v.error = null;
    const place = chipAt(end, this.v.viewBox, WIDE.hint, !forward);
    const wait = {
      at: place,
      since: Date.now(),
      draft: this.v.composer.text(),
      // (Whether something was surely selected: a word by a double click, or a drag of
      // a word's width.)
      sure: down.count >= 2 || moved >= WORD,
    };
    this.wait = wait;
    if (!this.mayPress(e)) return this.show({ kind: 'hint', at: place }, cx);
    // Copy on select: no hint, the button comes when the clipboard has the selection.
    const mine = claimKey();
    this.clock ??= cx.timer.every(TICK, cx => this.tick(cx));
    cx.spawn(async cx => this.press(wait, mine, cx));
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
      !keyOut() &&
      !(held.shift || held.control || held.alt || held.platform || held.function) &&
      appWindow()?.active === true &&
      this.v.keyboard.where() === 'pane'
    );
  }

  // The key is pressed; from then the clipboard is looked at as after the person's own
  // copy (`tick`). When it was not (another program was in front by then, or it could
  // not be sent), this selection goes on as without it (the hint, his own copy); when
  // it could not be sent, the pane says once what to allow.
  async press(wait, mine, cx) {
    const pressed = (await pressCopy(this.copier, mine)) === 'pressed';
    if (!pressed) {
      if (cannot) this.v.error = allowLine();
      if (this.wait === wait) this.show({ kind: 'hint', at: wait.at }, cx);
      return cx.notify();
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
    // Of an agent's steps: the last ones, which show with the agent's row (`nested.last`),
    // and of the ones behind "earlier steps" the latest, STEPS for the whole selection.
    // (Every step was read at each selection: 800 ms for an agent of 5,000.) The steps
    // further back show once "earlier steps" is open, all of them: a selection there was
    // not known as the conversation's, and no Quote came. They are read as they were
    // written (`written`), the nearest first, FAR characters for the whole selection.
    let more = STEPS;
    let far = FAR;
    const read = (row, depth) => {
      const { texts, nested } = rowTexts(row, {
        key: v.key,
        cwd: v.cwd,
        home: v.home,
        depth,
      });
      const said = [];
      for (const text of texts)
        if (text.md && text.text.trim()) said.push(text.text);
      const kids = nested?.rows ?? [];
      const inside = [];
      for (let i = kids.length - 1; i >= 0; i -= 1) {
        if (i < kids.length - nested.last && (more -= 1) < 0) {
          if (!v.open.get(nested.steps)) break;
          for (let j = i; j >= 0 && far > 0; j -= 1) {
            const told = written(kids[j]).filter(text => text.trim());
            far -= told.reduce((sum, text) => sum + text.length, 0);
            inside.unshift(told);
          }
          break;
        }
        inside.unshift(read(kids[i], depth + 1));
      }
      return said.concat(...inside);
    };
    for (let i = lo; i <= hi; i += 1) {
      try {
        out.push(...read(items[i], 0));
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
  // selection typed over, and the first key of a command or a shell line end it. So
  // does a key typed behind a command's name and its blank: the quote would be that
  // command's words (`quoteText`).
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
    if (!copy || modeOf(now) || this.v.composer.commandIn(now) || spaced(step.text) === spaced(copy)) {
      this.away(cx);
      return false;
    }
    // Where the text was typed: before the cursor (the same letter twice says no place).
    const c = this.v.composer;
    const end = c.range()?.start;
    const from = end - step.text.length;
    const at =
      from >= 0 && now.slice(0, from) + now.slice(end) === before ? from : step.at;
    const next = quotedInto(before, at, copy, skillNames(this.v.session.state));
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

  // A quote went into the box: what floats goes; a long one says how many lines it
  // has, and one that named a file with "@" that the file is not attached (for as long
  // as a hint stays: it is about what will be sent). One that named a command or a
  // skill of the session says that in the file's place, when it named no file.
  done(text, cx) {
    if (isNothing(this.v.error)) this.v.error = null;
    const lines = quoteLines(text);
    const named = namesFile(text)
      ? UNNAMED
      : namesSkill(String(text ?? ''), skillNames(this.v.session.state)) && UNRUN;
    const words = [lines > LONG && `Quoted ${lines} lines`, named];
    if (lines > LONG || named)
      this.say(words.filter(Boolean).join(' · '), cx, named ? LASTS.hint : undefined);
    else this.away(cx);
    cx.notify();
  }

  show(chip, cx) {
    this.chip = { ...chip, since: Date.now(), draft: this.v.composer.text() };
    this.clock ??= cx.timer.every(TICK, cx => this.tick(cx));
    cx.notify();
  }

  // A word over the end of the transcript, for a moment (`lasts` ms: its own time).
  say(text, cx, lasts) {
    this.wait = null;
    this.show({ kind: 'said', text, at: null, lasts }, cx);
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
    if (chip && ((chip.kind !== 'said' && draft !== chip.draft) || now - chip.since > (chip.lasts ?? LASTS[chip.kind]))) {
      this.chip = null;
      cx.notify();
    }
    const wait = this.wait;
    if (wait && (draft !== wait.draft || now - wait.since > WAITS)) this.wait = null;
    else if (wait) {
      const text = this.known.offer(
        cx.read_from_clipboard?.(),
        wait.made != null && wait.sure && now - wait.made >= SETTLE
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

export const NOT_QUOTED = {
  bash: 'Not quoted: the box holds a shell command, and the quote would run as part of it. Clear the box first.',
  slash: 'Not quoted: the box holds a command. Clear the box first.',
  command: 'Not quoted: the box holds a command, and the quote would be its words. Clear the box first.',
};

// A text goes into the box as a quote, at the cursor; the keyboard to the box, the
// cursor after the block. Nothing is sent, and the box's undo takes the block out again.
// A long one says how many lines it has.
export function quoteText(v, text, cx) {
  const c = v.composer;
  const draft = c.text();
  const at = Math.min(c.range()?.start ?? draft.length, draft.length);
  // Not into a shell line or a command being typed: Claude's text would run as part of
  // it (each "> word rest" line of a quote is a redirect and a command to a shell).
  // Nor behind a command's name and its blank ("/rename ", "/btw "): it would be the
  // command's words.
  const mode = at > 0 ? (modeOf(draft) ?? (c.commandIn(draft) ? 'command' : null)) : null;
  if (mode) {
    // (Said of the box as it stands: "Clear the box first" goes when its text is another.)
    v.errorWhile(NOT_QUOTED[mode], () => c.text() === draft);
    cx.notify();
    return false;
  }
  const next = quotedInto(draft, at, text, skillNames(v.session.state));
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

// The small control under a message that quotes the whole of it: one of the ones
// beside it (ui.js `bubbleAction`), so that both rows draw the same. (It keeps its
// width beside the line that ends a turn.)
export function quoteAction(v, id, tip, text, tell) {
  return bubbleAction(v, id, 'quote', tip, (_e, cx) =>
    tell(cx, cx => quoteText(v, text(), cx))
  ).flex_none();
}

// What floats over the rows, drawn as the "Latest" button is: the hint after a
// selection, the button once it was copied, a word after a long quote.
export function quoteChip(v, t) {
  const chip = v.quote.chip;
  const offer = chip.kind === 'offer';
  // (The hover's colour is see-through, made to lie on a surface: on the pill itself it
  // took the place of the pill's own, and the rows under it showed through. It lies on
  // a layer inside the pill.)
  const inside = h_flex()
    .id(`${v.key}-quote-inside`)
    .h_full()
    .px(10)
    .gap(6)
    .items_center()
    .rounded(13)
    .when(offer, el => el.hover(st => st.bg(t.hover)))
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
  const pill = h_flex()
    .id(`${v.key}-quote`)
    .h(CHIP_H)
    .flex_none()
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
      el.cursor_pointer().on_click((_e, cx) => {
        cx.stop_propagation();
        quoteCopied(v, cx);
      })
    )
    .child(inside);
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
