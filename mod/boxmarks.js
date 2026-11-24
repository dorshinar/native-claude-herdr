// The places that ride the box's text: which lines are which message's copy (and which
// of those the log gave back), where a paste that is under way lands. Pure: no view,
// no session (as scroll.js is), so it runs under node for the tests
// (test/marks21-marks.test.mjs).
//
// One coordinate system: every place here is a place of `text`, the box's text as these
// marks last saw it. Whoever changes the box says so here before anyone asks: a change
// the pane makes is one splice it knows (`above`, `cut`, `renumbered`), a change nobody
// can say (the person's keys, a text put in the box's place) is read from the two texts
// (`read`). Both go through `across`, the one mover; `behind` alone moves places besides
// it (the pastes still under way at a place where one just landed).
//
// One rule for "did a change touch these lines", whoever made it (11H3): a mark holds
// while its lines still stand whole. A new line typed under or above a copy, another
// copy the pane puts beside it, a name completed further down leave it that copy; a
// character changed inside its lines, or written on at either end of them, makes them
// the person's own words, and they have no mark from there on. (There were two answers:
// a copy he typed a line under had lost its mark, but still counted as "what the log
// gave back, as it came": the copy of a message that arrived stayed in the box under
// his new line, and Enter said the message a second time.)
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

// …read where the cursor says it ended, where it only put words in or only took words
// out and the texts allow more than one place (every place between the first and the
// last that the texts allow makes the same text).
function editAt(before, now, caret) {
  const e = edit(before, now);
  if (caret === null || (e.del && e.ins.length)) return e;
  const want = caret - e.ins.length;
  if (want >= e.at || want < changedSpan(before, now, true).head) return e;
  return { at: want, del: e.del, ins: now.slice(want, want + e.ins.length) };
}

// The text after an edit.
export const applied = (text, e) =>
  text.slice(0, e.at) + e.ins + text.slice(e.at + e.del);

// Where a place of the text before an edit is in the text after it: before the edit as
// it was, behind it as much further on as the text grew, inside what went at the edit's
// start. (The cursor, what is selected, a paste's landing: `Composer.above`, `cutCopy`.)
// (Inside what went: at the start, as said. It was as far from the edit's end as before,
// which for a long text put in place of a selection is a place inside that text: a
// paste keyed over the last word of what an earlier paste then took the place of went
// into the earlier one's token, and that paste was gone. Not where the words are the
// same under another token, `keeps`: a place inside them is as far into them.)
export const moved = (e, place) => {
  if (!(place > e.at || (e.pushes && place === e.at))) return place;
  if (place < e.at + e.del && !e.keeps) return e.at;
  return Math.max(e.at, place + e.ins.length - e.del);
};

// A copy's mark after an edit, null where the edit reached into its lines. (Whether
// they are still lines of their own in the text after it is asked there: `across`.)
function carried(m, e) {
  const rest = e.at + e.del; // where what the edit left at the end began
  const by = e.ins.length - e.del;
  if (m.end <= e.at) return m;
  if (m.at >= rest) return { ...m, at: m.at + by, end: m.end + by };
  if (e.keeps && m.at <= e.at && rest <= m.end) return { ...m, end: m.end + by };
  return null;
}

// How many texts the places of the pastes under way are remembered for (`spans`).
const SPANS = 8;

export class BoxMarks {
  // `text`: the box's text; `copies`: the marks a pane before this one kept of it.
  constructor(text = '', copies = []) {
    // Every field is made here, with what it holds: none appears later.
    this.text = text; // the text every place below is a place of
    // Which lines are which message's copy: [{ uuid, at, end, came }], in the text's
    // order. A copy is words that came back into the box by the pane's doing, under the
    // name the message was sent with (null: it has none here). The mark is what says
    // "this message's words stand in the box". `came`: the log gave the message back.
    // Written by `across` alone.
    this.copies = copies;
    this.landing = []; // where each paste that is under way goes in: { start, end } (`lands`); composer.js `paste` notes on it the words selected there at the key (`was`)
    this.were = null; // the text and the marks before the person's change took one: that text again has them ({ text, copies })
    this.wrote = null; // the marks whose `was` his last key took, a key that wrote what stood there: [{ mark, was }] (`rewritten`; where that key was Enter, they have it again: `unwritten`)
    this.spans = null; // the text and where each paste lands, before an edit reached into what was selected there, or took the words a bare cursor stood in: that text again has them ({ text, marks: [{ mark, start, end }], older }: the last such text, with the one before it, SPANS at most: `spanned`)
  }

  // Nothing rides the text: a change of it moves nothing (every plain key).
  get idle() {
    return !this.copies.length && !this.landing.length && !this.were;
  }

  // The last place of the text that anything rides.
  get reach() {
    return Math.max(this.copies.at(-1)?.end ?? 0, ...this.landing.map(m => m.end));
  }

  // Where the messages the log gave back end, while they stand at the text's start as
  // they came, each right under the one before; 0: none do. The next ones go below
  // them (`above`). Said by the marks: what holds a mark holds this.
  get came() {
    let end = 0;
    for (const m of this.copies) {
      if (!m.came || m.at !== (end ? end + 1 : 0)) break;
      end = m.end;
    }
    return end;
  }

  // The mark of a message's copy, null where it has none.
  copyOf(uuid) {
    if (!uuid || !this.copies.length) return null;
    return this.copies.find(m => m.uuid === uuid) ?? null;
  }

  // Whether the text has a message ({ uuid, text }): the one place that says "these
  // words stand here", of a box and of a draft that is in none yet (composer.js `has`,
  // `draftedIn`). Its copy stands there (the mark); where no mark can say it (a copy the
  // person has typed at and made whole again, an entry a pane before kept without one,
  // words that came back under no name), its words stand on lines of their own that are
  // no other message's copy: the lines of a copy are that message's, and no other's of
  // the same words. `words`: those lines (`rest`) as they go out, what was pasted into
  // them written out. Asked only where no mark answers: whoever asks of several
  // messages writes them out once.
  holds(m, words) {
    if (this.copyOf(m.uuid)) return true;
    return Boolean(m.text) && wholeLines(words(), m.text);
  }

  // The text without the lines of the named copies (and the line break that sets each
  // apart): what stands in the box that is no message's copy. All of it where there
  // is none.
  get rest() {
    const named = this.copies.filter(m => m.uuid);
    if (!named.length) return this.text;
    let rest = '';
    let from = 0;
    for (const m of named) {
      rest += this.text.slice(from, m.at);
      from = Math.min(this.text.length, m.end + 1);
    }
    return rest + this.text.slice(from);
  }

  // The one mover: every place, across one edit that makes `now` of the text. `own`:
  // the person made it: the text as it was before his change took a mark is remembered
  // (`were`). `read`: nobody said the edit, it was read from the two texts: where `now`
  // is that remembered text (his undo; a line break Enter wrote inside a copy's line,
  // taken out again), it has the marks it had. Answers the marks that came back so.
  across(e, { own = false, read = false, now = applied(this.text, e) } = {}) {
    const before = this.text;
    this.wrote = null;
    const back = read && this.were?.text === now ? this.were.copies : null;
    const stood =
      back ??
      this.copies
        .map(m => carried(m, e))
        .filter(m => m && ownLines(now, m.at, m.end));
    if (back || !own) this.were = null;
    else if (stood.length < this.copies.length)
      this.were ??= { text: before, copies: this.copies };
    const put = e.copies ?? [];
    this.copies = put.length
      ? [...stood.filter(m => !put.some(c => c.uuid && c.uuid === m.uuid)), ...put].sort(
          (a, b) => a.at - b.at
        )
      : stood;
    // What was selected where a paste lands, and an edit that reaches into it: its span
    // shrinks to what the edit left, and the edit that puts the text back, read from
    // the two texts, does not always give it back (a line break Enter wrote over
    // "⏎two", taken out again: the texts cannot say which of two breaks it was). The
    // same text has the same places: they are remembered, as a copy's lines are (`were`).
    // (A bare cursor a paste was keyed at, too, where the edit took the words it stood
    // in or behind: it is at the edit's start from then on, and the words that come
    // back come back behind it. "rm -rf  build", a paste keyed before "build", all of it
    // typed over and undone: the paste landed after "rm ", and no line said so.)
    // (Each such text, not the first alone: two Backspaces and one undo are back at the
    // text between, which had no places of its own, and the paste landed before the
    // letter that came back; and a text remembered for nothing, the selection a paste
    // itself took the place of, kept the next one from being remembered at all: Enter's
    // own line break over what a second paste was keyed over, taken out again.)
    const again = this.spanned(now);
    const into = m =>
      m.start < m.end
        ? e.at < m.end && e.at + e.del > m.start
        : e.at < m.start && e.at + e.del >= m.start;
    if (!again && this.landing.some(into)) this.remember();
    for (const mark of this.landing) {
      const was = again?.marks.find(m => m.mark === mark);
      // (Words put in right in front of what was selected there are no part of it: the
      // span was "xfoo", not the "foo" the paste was keyed over, and the paste went in
      // before the letter while "foo" stayed.)
      const front = mark.end > mark.start && !e.del && e.at === mark.start ? e.ins.length : 0;
      Object.assign(mark, {
        start: was ? was.start : front ? mark.start + front : moved(e, mark.start),
        end: was ? was.end : moved(e, mark.end),
      });
    }
    // (That text is the box's again: what was remembered after it is of texts that
    // came after it.)
    if (again) this.spans = again.older;
    this.text = now;
    return back ?? [];
  }

  // The places of the pastes under way, remembered for the text as it is (`spans`),
  // whatever the next edit makes of them. Asked here where an edit reaches into one
  // (`across`), and by the box before a line break of his goes into the text while a
  // paste is under way (composer.js `changed`): where that break is Enter's, the box
  // takes it out again, and the places are those before it. (Read from the two texts
  // going in and said coming out, `unbroken`, the two disagreed about which break it
  // was: a paste keyed right behind the first line break, all selected and Enter, went
  // in behind everything, and a card was answered with the words in another order.)
  remember() {
    if (!this.landing.length || this.spans?.text === this.text) return;
    this.spans = {
      text: this.text,
      marks: this.landing.map(mark => ({ mark, start: mark.start, end: mark.end })),
      older: this.spans,
    };
    // (No more than SPANS of them: the oldest goes.)
    let last = this.spans;
    for (let n = 1; n < SPANS && last; n += 1) last = last.older;
    if (last) last.older = null;
  }

  // The places remembered for a text (`spans`), null where there are none.
  spanned(text) {
    for (let s = this.spans, n = 0; s && n < SPANS; s = s.older, n += 1) if (s.text === text) return s;
    return null;
  }

  // The box holds `now`, and nobody says what changed (the person's keys: `own`; a
  // text the pane put in the box's place). Answers the marks an undo brought back.
  // `caret`: where the cursor stands now, where the change was a key of his. Words put
  // in or taken out beside the same words can be read at more than one place ("foo "
  // out of "a foo foo b": the first or the second), and the two texts say the last:
  // a paste keyed over the first, which he then deleted, took the place of the second,
  // the one he kept. The cursor stands where his key ended.
  read(now, own, caret = null) {
    if (now === this.text) return [];
    // Nothing moves where the change is behind every place and the character after
    // the last one (the copies stand at the top, and he types below their line break): seen by one
    // comparison of what stands before, with no reading of the change. (Each key read
    // the whole box otherwise, for as long as a copy stood in it.)
    // (Behind them where it BEGAN: the cursor stands at its end, as far behind its
    // start as the text grew. Words an undo put back before a place, the same as those
    // that stand there, were a change "behind" it by where they end.)
    const reach = this.reach;
    const past =
      now.length > reach && this.text.length > reach && this.were?.text !== now && !this.undone(now, caret);
    if (
      this.idle ||
      (past &&
        (caret === null || caret - Math.max(1, now.length - this.text.length) >= reach) &&
        now.startsWith(this.text.slice(0, reach + 1)))
    ) {
      if (!own) this.were = null;
      this.text = now;
      return [];
    }
    return this.across(editAt(this.text, now, caret), { own, read: true, now });
  }

  // Whether the change that makes `now` put back, in one step, all of what an edit took
  // of the selections pastes were keyed over (`spans`): his undo, not the same words
  // typed again key by key. (Asked before the short way above: an undo whose words
  // begin as what follows them was a change "behind every place", the remembered spans
  // were never asked, and the paste landed in front of "--force " instead of over it.)
  // (Words that only came back can be read as put in at more than one place where they
  // begin or end as what stands beside them does: at any of those the two texts allow.
  // Read at the last of them alone, a selection that began with the blank its
  // neighbour begins with was "not put back", the short way was taken, and the paste
  // went in before what it was keyed over.)
  // (All of what the edit took: the whole selection, or the part of it that is missing
  // now. His key over "aL1⏎" wrote an "a": read from the two texts it took "L1⏎", the
  // undo put "L1⏎" back, which is not the whole selection, and the paste went in
  // before it.)
  undone(now, caret) {
    const was = this.spanned(now);
    if (!was) return false;
    const e = editAt(this.text, now, caret);
    const [first, last] = e.del ? [e.at, e.at] : [changedSpan(this.text, now, true).head, edit(this.text, now).at];
    return was.marks.every(m => {
      if (m.start === m.end || !this.landing.includes(m.mark)) return true;
      const at = Math.min(last, m.start);
      if (at >= first && at + e.ins.length >= m.end) return true;
      const missing = m.end - m.start - (m.mark.end - m.mark.start);
      return (
        missing > 0 && e.ins.length - e.del >= missing && first <= m.end && last + e.ins.length >= m.start
      );
    });
  }

  // A key of his wrote what stood there (the text is as it was: a line break over a
  // selected line break): what a paste under way was keyed over, where his key wrote
  // inside it (the cursor stands behind what he wrote), holds his new key now, not
  // only the words the paste takes the place of (`was`: composer.js `land`).
  rewritten(caret) {
    this.wrote = [];
    for (const mark of this.landing)
      if (mark.start < caret && caret <= mark.end) {
        this.wrote.push({ mark, was: mark.was });
        mark.was = null;
      }
  }

  // …and that key was Enter, whose line break is nobody's words where the box takes it
  // out again (composer.js `unbroken`: over a selected line break, which is selected
  // again): what the paste was keyed over is that line break, as it was. (The paste
  // went in before it, and it went out with the message.)
  unwritten() {
    for (const { mark, was } of this.wrote ?? []) if (mark.was === null) mark.was = was;
    this.wrote = null;
  }

  // Lines the pane puts above what the text holds, each on lines of its own:
  // [{ uuid, text }], a mark for each that has a name. `under`: below the first so many
  // characters (the messages the log gave back before: `came`), and above the rest.
  // `came`: these are messages the log gave back: each has a mark, named or not.
  // `copies` of one: marks that came with its text (a draft a pane before kept, with
  // the copies it had marked there), as places of that text: [{ uuid, at, end }].
  // Answers the splice: what it kept is known to whoever counts something else for the
  // text it made (`Composer.pastesNow`).
  above(lines, under = 0, came = false) {
    const had = this.text;
    const all = lines
      .map(line => line.text)
      .filter(Boolean)
      .join('\n');
    // Before the first character; or behind the line break that ends the first `under`;
    // or, where those are all there is, behind them on a line break of its own.
    // (An empty text that a paste is on its way into is not empty for long: the paste
    // lands behind these lines, on a line of its own as the text it was keyed into
    // would be. Without the line break it landed at the end of the last of them: "no:
    // use printf!rm -rf build", one line.)
    const e = !under
      ? { at: 0, del: 0, ins: all && (had || this.landing.length) ? `${all}\n` : all, pushes: true }
      : had.length > under + 1
        ? { at: under + 1, del: 0, ins: all ? `${all}\n` : '', pushes: true }
        : had.length === under + 1
          ? { at: under + 1, del: 0, ins: all, pushes: true }
          : { at: under, del: 0, ins: all ? `\n${all}` : '' };
    e.copies = [];
    let at = e.pushes ? e.at : e.at + 1;
    for (const { uuid, text, copies } of lines) {
      if (!text) continue;
      if (uuid || came)
        e.copies.push({ uuid: uuid ?? null, at, end: at + text.length, ...(came ? { came } : {}) });
      for (const m of copies ?? [])
        if (m.uuid && ownLines(text, m.at, m.end))
          e.copies.push({ uuid: m.uuid, at: at + m.at, end: at + m.end });
      at += text.length + 1;
    }
    this.across(e);
    return e;
  }

  // The lines from `at` to `end` go out of the text, with the line break that set them
  // apart (`open`: without it; it stays above what follows). Answers the splice.
  cut({ at, end }, open = false) {
    const last = end >= this.text.length;
    const from = last ? Math.max(0, at - 1) : at;
    const e = { at: from, del: (last || open ? end : end + 1) - from, ins: '' };
    this.across(e);
    return e;
  }

  // The remembered marks, without those of messages that are `over` (the log has spoken
  // of one and no box holds it): that text again is the person's words. Its copy had
  // gone by his own hand, the message arrived, and the same words typed or brought
  // back by ↑ were cut as its copy at the next frame.
  lapse(over) {
    if (!this.were?.copies.some(m => over(m.uuid))) return;
    const copies = this.were.copies.filter(m => !over(m.uuid));
    this.were = copies.length ? { text: this.were.text, copies } : null;
  }

  // The log gave back a message whose copy stands in the text already (its send got no
  // answer first): its mark says so from here on, and those given back after it land
  // below it (`came`).
  gaveBack(uuid) {
    const m = this.copyOf(uuid);
    if (m && !m.came) this.across({ at: 0, del: 0, ins: '', copies: [{ ...m, came: true }] });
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
    if (!this.landing.length) this.spans = null;
  }

  // A paste went in at `start`, `put` characters of it (`Composer.land`): a later paste
  // that goes in at that very place goes in behind it. Its end is where the edit left it
  // (`across`): behind what was put for what he had selected from there on, and no
  // further than the start for a bare cursor or for the selection this paste took the
  // place of. (Both moved by how much the text grew: two pastes keyed over one
  // selection, and the second landed inside the first, or before the text's start.)
  behind(mark, start, put) {
    for (const later of this.landing)
      if (later !== mark && later.start === start) {
        later.start = start + put;
        later.end = Math.max(later.end, later.start);
      }
  }
}
