// The places that ride the box's text: which lines are which message's copy, where the
// messages the log gave back end, where a paste that is under way lands. Pure: no view,
// no session (as scroll.js is), so it runs under node for the tests
// (test/marks21-marks.test.mjs).
//
// One coordinate system: every place here is a place of `text`, the box's text as these
// marks last saw it. Whoever changes the box says so here before anyone asks: a change
// the pane makes is one splice it knows (`above`, `cut`, `renumbered`), a change nobody
// can say (the person's keys, a text put in the box's place) is read from the two texts
// (`read`). Both go through `across`, the one mover: no place is moved anywhere else.
//
// An edit: `del` characters at `at` gave way to `ins`: { at, del, ins }, with
//   pushes  a place right at `at` goes behind what was put in (lines put in above the
//           words the place is in); else it stays before it
//   keeps   the words are the same under another token (a paste's number): a copy it is
//           inside of stays that copy
//   copies  the marks of the lines in `ins`, as places of the text after the edit
import { changedSpan } from './input.js';

// Whether the stretch from `at` to `end` of a text is lines of its own.
export const ownLines = (text, at, end) =>
  at < end &&
  end <= text.length &&
  (at === 0 || text[at - 1] === '\n') &&
  (end === text.length || text[end] === '\n');

// Whether `text` stands in `said` on lines of their own (not as a part of other words:
// "ok" in "look at the token count").
export function wholeLines(said, text) {
  if (!text) return false;
  for (let at = said.indexOf(text); at >= 0; at = said.indexOf(text, at + 1))
    if (ownLines(said, at, at + text.length)) return true;
  return false;
}

// The edit that made `now` of `before`, read from the two texts: what both begin with
// is taken as long as it goes (input.js `changedSpan`).
export function edit(before, now) {
  const { head, tail } = changedSpan(before, now);
  return {
    at: head,
    del: before.length - tail - head,
    ins: now.slice(head, now.length - tail),
  };
}

// The text after an edit.
export const applied = (text, e) =>
  text.slice(0, e.at) + e.ins + text.slice(e.at + e.del);

// Where a place of the text before an edit is in the text after it: before the edit as
// it was, behind it as much further on as the text grew, inside what went at the edit's
// start. (The cursor, what is selected, a paste's landing: `Composer.above`, `cutCopy`.)
export const moved = (e, place) =>
  place > e.at || (e.pushes && place === e.at)
    ? Math.max(e.at, place + e.ins.length - e.del)
    : place;

// Whether a change of a text (`before` to `now`) left its first `end` characters as
// they were, on lines of their own.
const stands = (before, now, end) =>
  end > 0 &&
  before.length >= end &&
  now.startsWith(before.slice(0, end)) &&
  (now.length === end || now[end] === '\n');

// A copy's mark after an edit, null where the edit reached its lines. `own`: the person
// made the edit. A copy he typed at (inside it, or right at either end of its lines) is
// his own words from there on; what the pane itself puts beside a copy (another copy, a
// completed name) leaves it one.
function carried(m, e, own) {
  const rest = e.at + e.del; // where what the edit left at the end began
  const by = e.ins.length - e.del;
  if (own ? m.end < e.at : m.end <= e.at) return m;
  if (own ? m.at > rest : m.at >= rest)
    return { ...m, at: m.at + by, end: m.end + by };
  if (e.keeps && m.at <= e.at && rest <= m.end)
    return { ...m, end: m.end + by };
  return null;
}

export class BoxMarks {
  // `text`: the box's text; `copies`: the marks a pane before this one kept of it.
  constructor(text = '', copies = []) {
    // Every field is made here, with what it holds: none appears later.
    this.text = text; // the text every place below is a place of
    // Which lines are which message's copy: [{ uuid, at, end }], in the text's order. A
    // copy is words that came back into the box by the pane's doing, under the name the
    // message was sent with. The mark is what says "this message's words stand in the
    // box". Written by `across` alone.
    this.copies = copies;
    this.came = 0; // where the messages the log gave back end, while they stand at the text's start as they came; 0: none do
    this.landing = []; // where each paste that is under way goes in: { start, end } (`lands`)
    this.were = null; // the text and the marks before the person's change took one: that text again has them ({ text, copies })
    this.known = null; // the splice the pane last made, until someone took it (`taken`): what it kept need not be read
  }

  // Nothing rides the text: a change of it moves nothing (every plain key).
  get idle() {
    return !this.copies.length && !this.came && !this.landing.length && !this.were;
  }

  // The last place of the text that anything rides.
  get reach() {
    return Math.max(this.came, this.copies.at(-1)?.end ?? 0, ...this.landing.map(m => m.end));
  }

  // The mark of a message's copy, null where it has none.
  copyOf(uuid) {
    if (!uuid || !this.copies.length) return null;
    return this.copies.find(m => m.uuid === uuid) ?? null;
  }

  // The one mover: every place, across one edit that makes `now` of the text. `own`:
  // the person made it. `read`: nobody said the edit, it was read from the two texts:
  // where `now` is the text as it was before a change of the person's took a mark (his
  // undo, the Enter's line break taken out), it has the marks it had.
  // Answers the marks that came back so.
  across(e, { own = false, read = false, now = applied(this.text, e) } = {}) {
    const before = this.text;
    const back = read && this.were?.text === now ? this.were.copies : null;
    const stood =
      back ??
      this.copies
        .map(m => carried(m, e, own))
        .filter(m => m && ownLines(now, m.at, m.end));
    if (back || !own) this.were = null;
    else if (stood.length < this.copies.length)
      this.were ??= { text: before, copies: this.copies };
    const put = e.copies ?? [];
    this.copies = put.length
      ? [...stood.filter(m => !put.some(c => c.uuid === m.uuid)), ...put].sort(
          (a, b) => a.at - b.at
        )
      : stood;
    if (this.came)
      this.came = e.keeps
        ? moved(e, this.came)
        : stands(before, now, this.came)
          ? this.came
          : 0;
    for (const mark of this.landing)
      Object.assign(mark, {
        start: moved(e, mark.start),
        end: moved(e, mark.end),
      });
    this.text = now;
    this.known = null;
    return back ?? [];
  }

  // The box holds `now`, and nobody says what changed (the person's keys: `own`; a
  // text the pane put in the box's place). Answers the marks an undo brought back.
  read(now, own) {
    if (now === this.text) return [];
    // Nothing moves where the change is behind every place and the character after
    // the last one (the copies stand at the top, and he types below them): seen by one
    // comparison of what stands before, with no reading of the change. (Each key read
    // the whole box otherwise, for as long as a copy stood in it.)
    const reach = this.reach;
    const past = now.length > reach && this.text.length > reach && this.were?.text !== now;
    if (this.idle || (past && now.startsWith(this.text.slice(0, reach + 1)))) {
      if (!own) this.were = null;
      this.text = now;
      this.known = null;
      return [];
    }
    return this.across(edit(this.text, now), { own, read: true, now });
  }

  // The splice the pane just made (`above`, `cut`), once: what it kept is known to
  // whoever counts something else for the same text (`Composer.pastesNow`).
  taken() {
    const e = this.known;
    this.known = null;
    return e;
  }

  // Lines the pane puts above what the text holds, each on lines of its own:
  // [{ uuid, text }], a mark for each that has a name. `under`: below the first so many
  // characters (the messages the log gave back before: `came`), and above the rest.
  // `came`: these are messages the log gave back. Answers the splice.
  above(lines, under = 0, came = false) {
    const had = this.text;
    const all = lines
      .map(line => line.text)
      .filter(Boolean)
      .join('\n');
    // Before the first character; or behind the line break that ends the first `under`;
    // or, where those are all there is, behind them on a line break of its own.
    const e = !under
      ? { at: 0, del: 0, ins: all && had ? `${all}\n` : all, pushes: true }
      : had.length > under + 1
        ? { at: under + 1, del: 0, ins: all ? `${all}\n` : '', pushes: true }
        : had.length === under + 1
          ? { at: under + 1, del: 0, ins: all, pushes: true }
          : { at: under, del: 0, ins: all ? `\n${all}` : '' };
    const first = e.pushes ? e.at : e.at + 1;
    e.copies = [];
    let at = first;
    for (const { uuid, text } of lines) {
      if (!text) continue;
      if (uuid) e.copies.push({ uuid, at, end: at + text.length });
      at += text.length + 1;
    }
    this.across(e);
    if (came) this.came = all ? first + all.length : under;
    this.known = e;
    return e;
  }

  // The lines from `at` to `end` go out of the text, with the line break that set them
  // apart. Answers the splice.
  cut({ at, end }) {
    const last = end >= this.text.length;
    const from = last ? Math.max(0, at - 1) : at;
    const e = { at: from, del: (last ? end : end + 1) - from, ins: '' };
    this.across(e);
    this.known = e;
    return e;
  }

  // A token of the text took another number (`Composer.pastesNow`): the same words.
  renumbered(at, end, token) {
    this.across({ at, del: end - at, ins: token, keeps: true });
  }

  // A paste is under way (`Composer.paste`): where it goes in, as a place that rides
  // the text until it landed (`landed`).
  lands(range) {
    const mark = { start: range.start, end: range.end };
    this.landing.push(mark);
    return mark;
  }

  landed(mark) {
    this.landing = this.landing.filter(m => m !== mark);
  }

  // A paste went in at `start` and the text grew by `grew` (`Composer.land`): a later
  // paste that goes in at that very place goes in behind it.
  behind(mark, start, grew) {
    for (const later of this.landing)
      if (later !== mark && later.start === start) {
        later.start += grew;
        later.end += grew;
      }
  }
}
