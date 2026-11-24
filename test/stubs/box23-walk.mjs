// A random walk over the whole box on the Mac stand-in (mac.mjs), with an oracle after
// every act and every send: pass 23's bugs-pane lens wrote it (`p23-walk.mjs`), and
// test/box23-walk.test.mjs runs it from here on. A change to the box runs this walk.
//
// The acts (`ACTS`, 44 kinds): typing, the caret, selecting, deleting, ⌘V of nine
// clipboards whose read answers 0 to 3 acts later (`race`) or at once (`twin`), the five
// ways to send, Esc, Tab, ↑ ↓, undo (below), chips, a card arriving / taken back /
// answered elsewhere, time, a send that fails. Two more where a walk asks for them
// (`WIDE`, `plan(seed, n, true)`): a key over the same letter, two undos in one act.
// Three more in the widest bag (`WIDER`, `plan(seed, n, 2)`; pass 24's lens wrote
// them): a digit or Enter on the card that waits, a Stop that gives a queued message
// back above what the box holds. Each bag has seeds of its own: a seed named anywhere
// is a walk of the bag it was named with.
//
// The undo of this stand-in (the `undo` act, and `undone` for a test's own scene) is
// the field's as far as it was seen, and a guess beyond that:
//   SEEN LIVE (the test app 0.1.17, 2026-11-24): all selected, Backspace, one undo:
//     the text is back in ONE change and SELECTED WHOLE (a letter typed next takes its
//     place); a second undo takes off one typed letter (a letter is a step of its own).
//     A word in the middle selected, Backspace, undo: back and selected. A letter
//     typed over a selected word, ONE undo: the word is back in the letter's place,
//     selected. All deleted, a letter, undo, undo: the whole text back in one change,
//     selected whole.
//   SEEN LIVE (the same day, pass 24): A KEY THAT WRITES WHAT STOOD THERE IS NO UNDO
//     STEP. "abc def", "b" selected, "b" typed (the text is the same): one undo takes
//     off the "f", a second the "e". Such a key leaves no entry in this stand-in's
//     history, and the undo after it takes the edit before it (`noted`). (Until then
//     it was a step here, whose undo said a change of nothing with the cursor at one
//     of three places: ten of the eleven flags pass 24's lens had for 24H1 were that.)
//   GENERALISED from that: whatever a change took out, more than one character of it,
//     comes back selected, wherever it stood (seen for three characters and for all).
//   NOT SEEN: where the cursor stands after the undo of a change that took one
//     character or none (a typed letter taken off, a Backspace undone): a bare cursor
//     at one of three places, by the act's number. And whether the field says "change"
//     for a letter typed over the same letter: it does for Enter over a selected line
//     break (seen in pass 20), and this stand-in says it for every key.
//
// The oracle (what a flag says, by its kind):
//   field                   a key of his made another text than a plain field would
//   landing, landing-fold   a paste did not land where its key found the cursor (in
//                           place of what was selected then, or at that place)
//   token-without-paste     a folded paste's token does not hold all that was pasted
//   paste-without-token     the box keeps a paste whose token it does not hold
//   landing-changed-text    a read that brought no text changed the text
//   file-not-attached       a copied file's read did not attach it
//   sent-not-shown, ran-not-shown, answer-not-shown, command-args-not-shown,
//   command-not-shown       what went is not what the box showed at the key, with
//                           the pastes that were under way then in their places
//   sent-after-edit         something went for a key though the box was edited since
//   shell-line-as-words, ran-words, command-from-words
//                           what went is another kind of thing than the box at the key
//   ran-in-front            a shell line or a command ran whose command a paste that
//                           was under way at the key wrote, in front of his
//   file-without-chip       a file went that no chip and no read of that key showed
//   approved                a card was ever answered with anything but "no"
//   answered-another-card   a card was answered that did not stand first at the key
//   twice                   one key sent two things
//   sent-by-nobody          something went that no key explains
//   esc-sent, esc-words-not-shown, esc-changed-box
//                           Esc did more than close, deny or stop
//   esc-words-lost, esc-line-as-words
//                           Esc's "no" went without his plain words, or with a "/" line
//                           or a shell line as words (every box since pass 24)
//   silent                  a key sent nothing, left the box as it was and said no line
//                           (a "/" line and a text with "@" too, since pass 24)
//   undo-dead-token         the undo of a deletion brought a token back without its paste
//   dead-token-unsaid       the words of a token with no paste behind it went, and no
//                           line that says what they are stood at the key
//   card-no-keys, cardkey-sent, cardkey-another-card, cardkey-twice, cardkey-changed-box
//                           a key on the card did more than answer that card once, or
//                           type its digit in the box
//   approved-fresh          a key approved a card in its first 600 ms
//   cardkey-words-lost, cardkey-line-as-words
//                           the card's "no" went without his plain words, or with a "/"
//                           line or a shell line as words
//   returned-sent, returned-lost, returned-took-paste
//                           a message a Stop gave back sent something, is not in the box
//                           on lines of its own, or took a paste of the box away
//   returned-kind           …made a shell line or a "/" line of a box that was none
//   returned-unsaid         …made words of his shell line, or of the name he was typing
//                           under a drawn "/" list, and no line says so (24H3)
//   text-changed-by-itself  the text changed between two acts, and not by words coming
//                           back above it (a box that emptied or filled too, since pass 24)
//   threw, harness          something threw
//
// What the lens' own oracle flagged that is no fault, and how this one judges it (each
// was looked at with its shortest walk; the seeds are in test/box23-walk.test.mjs):
//   - Two keys that wait for one paste are two keys: what went is judged against the
//     key that explains it (`settle`), not against the first that waited. (The lens'
//     oracle gave every send to the oldest waiting key: "sent-after-edit", "twice",
//     "ran-words", "command-from-words", "answered-another-card", "file-without-chip"
//     and Esc's own "no" as "answer-not-shown" were all a second key's send.)
//   - A key that waits is over when every paste has landed, also one keyed after it
//     (composer.js `asPressed`); a later paste that changes the box makes it a key for
//     nothing ("dirty"), one that brings nothing, or the same words over the same
//     words, does not. And it is a key for the box it was pressed on as its reads
//     found it: an edit he took back before the read answered is none.
//   - (Held against the box since 23T1, `command-not-shown`: a command runs for a
//     list's pick only where the list was drawn at the key. This oracle had taken the
//     rows of the box without the blanks at its end for "listed", as Enter then read
//     it: "/b " and Enter ran /background, "/cl " restarted the conversation.)
//   - Where a key that waited is over, the box may have lost the blanks at its end: an
//     Enter that sends nothing puts the words back as it read them (`setText(typed)`).
//   - A folded landing is found by the number of the paste it made, not by the first
//     token behind the place (two pastes keyed over one selection: the second token
//     stands behind the first, by design: boxmarks.js `behind`).
//   - Pastes keyed at one place land in the order of their keys, each behind the one
//     before: where the first went in is read from what it made (`landedAs`), not
//     assumed to be the selection of its key (which he may have typed over since).
//   - Esc or Backspace in a shell line with nothing typed takes the "!" away: the
//     places behind it move (the lens' oracle left them).
//   - Tab, ↑ and ↓ put another text in the box's place: the places move as for one
//     replacement of all of it.
//   - (Held against the box since 23T2, `field`: what his last change took out,
//     coming back in one step, is his undo and stands as it stood, fourteen lines too.
//     This oracle had called the token it was folded into "by design".) An undo
//     further back that brings twelve lines in one step arrives SELECTED (seen in the
//     app) and stands as it stood too: `cameSelected`; a long text behind a bare
//     cursor is a paste.
//   - An undo brings a deleted token's paste back only where it is the very next change
//     (composer.js `limbo`); any later one brings back words, and Enter says so.
//   - A change of his is read from the two texts and the cursor (boxmarks.js `editAt`:
//     the kit says no more), and the oracle holds a place wherever the edit he made OR
//     that reading of it leaves it (`readings`): an undo whose words come back at the
//     very place of a bare cursor that a paste was keyed at since (before or behind
//     them: where the kit leaves the cursor after an undo is not known, not got to);
//     a word typed in one step over a selection that begins as the word does.
//   - The same text again has the places it had (boxmarks.js `spans`: the text before
//     every edit, since 23C2), also where he typed it again rather than undid: those
//     places, or where his edits left them (`recall`). An undo is held to the places
//     the text had before the change it undoes, or had when the box last held it.
//   - A paste of the same words over the same words changes no text, and one keyed
//     over that selection after it still goes in behind it.
//   - (Held against the box since 24H1, `landing`: a key of his that wrote what stood
//     there changes no text, moves no place and is no undo step. Where it wrote ALL
//     that a paste was keyed over, one character that stands as it stood, the paste
//     goes in before it; over a part of what was selected the paste takes its place
//     (boxmarks.js `rewritten`; `own` here). This oracle had held "both" for every
//     such key, and for an undo of it that the field does not have.)
//   - With a file attached, a "/" list's pick goes to Claude as words (commands.js
//     `reads`): "/name" was sent, not what the box showed ("/").
//   - (Pass 24's lens, a person agrees.) The same long text pasted over itself changes
//     nothing and is not folded. And a long text that makes the text the box held
//     before his last change again stands as it stood there (23T2's rule, `prior`):
//     his lines deleted and pasted again; a letter typed behind them and the lines
//     pasted over all of it.
//   - The text Enter's line break makes for a moment, where the box held that very text
//     before, has the places of then (`flashed`): `recall` asks the last time the box
//     held a text, and for the break's text that was the break's own moment.
//   - A message a Stop gives back goes in at the text's start, or right below those that
//     came back before it, and a read keyed at that very point lands behind its lines
//     (boxmarks.js `above`): the places are moved by that splice, not read from the two
//     texts. (Read so, the lens' own run of the widest bag had 66 walks of 31,523
//     flagged `landing`: a token above a token shares its first fourteen characters.
//     The sixteen it wrote out are clean here.) A key that waits for a read then is
//     for nothing.
//
// WHAT THIS WALK DOES NOT DRAW (23C4: it is no differential test of the box). Each
// patch below was taken out alone (pass 23, box23b: 3,000 race walks, 750 twins and 500
// of 60 acts from the 44 kinds, then 3,000 and 750 with the two further acts, seeds
// from 50,000,000 on): the fresh walks had no flag, or the few said. A hand-written
// test holds each (its ids at the end), and a change to one of these runs that test:
// walks that stay clean say nothing of it.
//   boxmarks.js `rewritten`   a key that wrote what stood there. DRAWN since pass 24
//       by the wider bag (the oracle held both answers before): of 6,000 walks of 60
//       acts, 79 flag the rule of pass 22 (every such key inside the mark), 19 "never
//       his key", 21 "whatever the mark's length". Not drawn: "while what was selected
//       stands as it stood" (0 of 6,000). 22H3, 22C2, 23C5, 24H1
//   boxmarks.js `wrote`   what Enter's line break took, given back: 23H6
//   boxmarks.js `unwritten`   Enter over a selected line break a paste was keyed over:
//       a named seed has it (5005783), 1 of 3,750 with the further acts. 23H6
//   boxmarks.js SPANS   how many texts are remembered (1 or 2 for 64): two undos in
//       one act go two texts back, and the two texts say the place nearly always.
//       19S1, 23H4, 23C2
//   boxmarks.js `across`   the text before an edit that leads back to a remembered
//       one: 2 of 8,000 elsewhere (40006445, 40007035), none of these. 23C2
//   boxmarks.js `read`   never the short way to a remembered text: a named seed, 2 of
//       3,750 with the further acts. 22C1, 23H4, 23C2
//   boxmarks.js `read`, composer.js `marksTo`   a change is behind every place by
//       where it BEGAN, and ends where what is selected ends: an undo that brings back
//       words like those beside them, a paste keyed inside those. 23T3
//   boxmarks.js `read`'s short way   a speed-up, no answer turns without it.
//       marks21-marks "what he types below the copies"
//   composer.js `pressedOn`, `job.over`   a paste right behind his "!" that begins as
//       his command does: no clipboard here does. 23H10
//   composer.js `lineWas`   a held Enter's repeat and the line: two of the suite's
//       seeds have it, fresh ones seldom (1 of 3,750 with the further acts). 23H3, 23W1
//   composer.js `changed`, `limbo` in the fold   lines cut with a paste among them
//       and pasted elsewhere: no clipboard here holds what was cut. 23T2
//   composer.js `submitText`   the list's pick only where the list is drawn: two named
//       seeds (5003520, 5014927), 2 of 16,000 fresh. 23T1
// And no act at all makes: the undo of a paste that landed, or of anything before a
// key that sends (the stand-in's history ends there); a redo; a long text that comes
// through the field in one step (a paste where no script is asked: every walk is on
// the Mac); an "@" list; the search of earlier prompts; a quote; a message the log
// gives back outside the widest bag (words come back from a send that fails, and from
// a Stop only there); a card's answer that does not get through; a pane that opens on
// a kept draft.
//
// The widest bag's acts are stand-ins too: a Stop's give-back is the two lines the log
// writes of it (a `user` line under a name, `command_lifecycle` cancelled), as the
// tests of `takeReturned` say them; a key on the card is the event its handler is
// given. Neither was seen in the app by this module's writers.
import './register-tree.mjs';

import fs from 'node:fs';

import { onMac } from './mac.mjs';
import { holdClock, letGo, lifecycle, logged, released } from './pane.mjs';
import { given } from './tree.mjs';

await import('../../mod/main.js');
const { boxKind, keysOn } = await import('../../mod/commands.js');
const { changedSpan, deadTokens, expandPastes, pasteTokens } = await import('../../mod/input.js');
const { edit: readEdit } = await import('../../mod/boxmarks.js');
holdClock();

const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
const turns = async (n = 8) => {
  for (let i = 0; i < n; i += 1) await new Promise(r => setImmediate(r));
};
const permission = JSON.parse(
  fs
    .readFileSync(
      new URL('../../fixtures/permission.jsonl', import.meta.url),
      'utf8'
    )
    .split('\n')
    .find(line => line.startsWith('{"s":86,'))
).d;
export const LONG = Array.from({ length: 14 }, (_, i) => `log line ${i}`).join(
  '\n'
);
export const BANGLONG = `!rm -rf x\n${LONG}`;

const world = { fail: false };
let cards = 0;
async function fresh() {
  const ends = [];
  const mac = await onMac(
    { after: f => ends.push(f) },
    {
      far: {
        ops: {
          respond: { ok: true },
          bash: { ok: true },
          user: () =>
            world.fail
              ? { ok: false, error: 'no answer (sending)' }
              : { ok: true },
        },
      },
    }
  );
  mac.ran = [];
  mac.v.runLocal = async (name, args) =>
    void mac.ran.push({ op: 'ran', name, args });
  mac.v.askTrust = () => false;
  mac.end = () => {
    for (const f of ends.reverse())
      try {
        f();
      } catch {}
  };
  return mac;
}

// The acts, each with how often it is drawn.
const ACTS = [
  ['letter', 8],
  ['word', 5],
  ['bang', 2],
  ['slash', 1],
  ['space', 2],
  ['caretStart', 2],
  ['caretEnd', 3],
  ['caretAny', 4],
  ['selWord', 4],
  ['selLine', 2],
  ['selAll', 2],
  ['selAny', 3],
  ['selToken', 2],
  ['selHalfToken', 2],
  ['backspace', 5],
  ['delete', 3],
  ['cut', 2],
  ['pasteShort', 6],
  ['pasteLines', 3],
  ['pasteLong', 3],
  ['pasteBang', 2],
  ['pasteSlash', 1],
  ['pasteFile', 2],
  ['pasteFiles', 1],
  ['pasteNothing', 1],
  ['pasteError', 1],
  ['enter', 7],
  ['shiftEnter', 3],
  ['heldEnter', 1],
  ['ctrlEnter', 1],
  ['button', 1],
  ['esc', 1],
  ['tab', 1],
  ['up', 1],
  ['down', 1],
  ['undo', 5],
  ['attach', 1],
  ['detach', 1],
  ['card', 2],
  ['cardGone', 1],
  ['cardElse', 1],
  ['time', 2],
  ['failNext', 1],
  ['frame', 1],
];
const BAG = ACTS.flatMap(([name, w]) => Array(w).fill(name));
// Two further acts, drawn only where a walk asks for them (`wide`): a seed named in
// test/box23-walk.test.mjs is a walk of the 44 kinds above, and from a longer bag it
// would be another walk.
//   sameKey   a key that writes the character it is typed over (the text is as it was)
//   undoTwo   two undos in one act (a read answers within three acts of its key: two
//             steps back and one forward with a paste still under way fit no other way)
const WIDE = [...BAG, ...Array(4).fill('sameKey'), ...Array(4).fill('undoTwo')];
// Three more, and cards more often, where a walk asks for the widest bag (`wide` 2:
// pass 24's lens wrote them; the seeds pass 24 names are walks of the bag above):
//   cardDigit, cardEnter   a digit or Enter on the card that waits, the keyboard on it
//   gaveBack               a Stop gives a queued message back: its words go above what
//                          the box holds, with pastes under way too
const WIDER = [
  ...WIDE,
  ...Array(5).fill('cardDigit'),
  ...Array(3).fill('cardEnter'),
  ...Array(5).fill('gaveBack'),
  ...Array(3).fill('card'),
];
let backs = 0; // messages given back, in all walks: each under a name of its own
// A walk: [name, a, b, c] each, with a, b, c in [0,1) read against the box of the moment.
export function plan(seed, n = 30, wide = false) {
  const rand = rng(seed);
  const bag = wide === 2 ? WIDER : wide ? WIDE : BAG;
  return Array.from({ length: n }, () => [
    bag[Math.floor(rand() * bag.length)],
    rand(),
    rand(),
    rand(),
  ]);
}

// One walk on a pane at rest with an empty box. Answers the flags.
async function walk(mac, acts, mode) {
  const { c, cx, v, side } = mac;
  const flags = [];
  const flag = (kind, more) => flags.push({ kind, more, step: stepNo });
  let stepNo = -1;
  // The reads not answered: { alts, was, clip, out, kind, due, own }. `alts`: where it
  // goes in, [{ s, e, touched }]: one place, or each of the places the pane may hold it
  // at where his change can be read in more than one way (`across`, `recall`). `own`:
  // a key of his wrote all of what it was keyed over again (`noted`).
  let pending = [];
  let hist = []; // his edits: { before, at, del, ins, anchors, n }
  let seen = []; // the texts the box held before each change of his, with the places then: { text, anchors }
  let waits = []; // keys that wait for a read
  let last = c.text();
  let pasteNo = 0;
  let changes = 0; // how often the text changed, by anyone
  // The text the box held before his last change (composer.js `typed[0]`): a long text
  // that makes it again is not folded. null: the pane put the box's text there itself.
  let prior = null;
  let priorSet = false;
  const before_ = text => ((prior = text), (priorSet = true));
  const claimed = new Set(); // what went that a key was judged for
  const T = () => c.text();
  const key = name => keysOn('box', 'macos').find(k => k.action === name);
  const listKey = name => keysOn('list', 'macos').find(k => k.action === name);
  const bangKey = keysOn('bang', 'macos')[0];
  const SENDS = ['user', 'bash', 'respond'];
  const went = (from, ranFrom) =>
    [
      ...side.asked.slice(from).filter(a => SENDS.includes(a.op)),
      ...mac.ran.slice(ranFrom),
    ].filter(a => !claimed.has(a));
  const line = () => v.error ?? c.error ?? null;

  const moveAnchor = (a, e) => {
    const by = e.ins.length - e.del;
    if (!e.del) {
      // (Words put in right in front of what was selected are no part of it. In front of
      // a stretch that only says "somewhere in here", they may be: a bare cursor at
      // its start stays before them.)
      if (e.at < a.s || (e.at === a.s && a.e > a.s && !a.touched)) ((a.s += by), (a.e += by));
      else if (e.at >= a.s && e.at < a.e) ((a.e += by), (a.touched = true));
      return;
    }
    const end = e.at + e.del;
    if (end <= a.s) ((a.s += by), (a.e += by));
    else if (e.at >= a.e) return;
    else {
      const on = p => (p <= e.at ? p : p >= end ? p + by : e.at + e.ins.length);
      const s = a.s <= e.at ? a.s : a.s >= end ? a.s + by : e.at;
      a.e = Math.max(s, on(a.e));
      a.s = s;
      a.touched = true;
    }
  };
  // Every place of a read, across a change that may be any of `edits`.
  const sameAlt = (x, y) => x.s === y.s && x.e === y.e && x.touched === y.touched;
  const across = (a, edits, move = moveAnchor) => {
    const out = [];
    for (const x of a.alts)
      for (const e of edits) {
        const y = { ...x };
        move(y, e);
        if (!out.some(z => sameAlt(z, y))) out.push(y);
      }
    a.alts = out.slice(0, 16);
  };
  const places = () => pending.map(a => ({ a, alts: a.alts.map(x => ({ ...x })) }));
  // The change that makes `now` of `before`, as the pane reads one nobody said: from
  // the two texts, and where it only put words in or only took words out, where the
  // cursor says his key ended (boxmarks.js `editAt`). Beside the edit he made: a word
  // typed over a selection that begins as that word does reads as words put in behind
  // it, and the two texts cannot say which it was.
  const readings = (e, before, now, caret) => {
    const g = readEdit(before, now);
    if (!(g.del && g.ins.length)) {
      const want = caret - g.ins.length;
      if (want < g.at && want >= changedSpan(before, now, true).head)
        Object.assign(g, { at: want, ins: now.slice(want, want + g.ins.length) });
    }
    return g.at === e.at && g.del === e.del ? [e] : [e, g];
  };
  // The same text again has the places it had (boxmarks.js `spans`): beside those the
  // edits left, for a text he typed again rather than undid.
  const recall = text => {
    const was = seen.findLast(x => x.text === text);
    if (!was) return;
    for (const { a, alts } of was.anchors)
      if (pending.includes(a))
        for (const x of alts) if (!a.alts.some(z => sameAlt(z, x))) a.alts.push({ ...x });
  };
  // An edit of his that the oracle makes itself (`person`: read by the pane, `caret`
  // where his key ended) or sees made (a "!" taken away, a list's pick: said by the
  // pane): the places move.
  const noted = (at, del, ins, before, { undoable = true, caret = null } = {}) => {
    const now = before.slice(0, at) + ins + before.slice(at + del);
    // (A key that wrote what stood there is no step of the field's undo, and no change
    // of the text: the undo after it takes the edit before it. Seen in the app.)
    const same = now === before;
    if (caret !== null) before_(before);
    if (same) {
      // …and it moves no place. Where it wrote ALL that a read was keyed over, one
      // character that stands as it stood, that character is his new key and the read
      // goes in before it (`own`: boxmarks.js `rewritten`); over a part of what was
      // selected it changed nothing he selected. (`maybe`: only one of the places the
      // pane may hold the read at is that character.)
      for (const a of pending) {
        const all = a.alts.filter(x => del === 1 && x.s === at && x.e === at + 1 && a.was === ins);
        if (all.length) a.own = all.length === a.alts.length || a.own === true ? true : 'maybe';
      }
      return;
    }
    changes += 1;
    seen.push({ text: before, anchors: places() });
    if (undoable)
      hist.push({ before, at, del, ins, anchors: places(), n: changes, pastes: [...c.pastes.keys()] });
    else hist = [];
    const e = { at, del, ins };
    for (const a of pending) across(a, caret === null ? [e] : readings(e, before, now, caret));
    recall(now);
  };
  const person = (at, del, ins) => {
    const before = T();
    if (c.bang && at === 0) {
      del = Math.max(0, del - 1);
      at = 1;
    }
    at = Math.min(at, before.length);
    del = Math.min(del, before.length - at);
    if (!del && !ins) return;
    const want = before.slice(0, at) + ins + before.slice(at + del);
    noted(at, del, ins, before, { caret: at + ins.length });
    c.setRange({ start: at, end: at + del });
    c.input.replace(ins);
    c.input.say('change', {});
    if (T() !== want) flag('field', { before, at, del, ins, want, got: T() });
  };
  const sel = () => c.range() ?? { start: T().length, end: T().length };
  // The text changed in a way this oracle does not follow: every read may land anywhere.
  const adrift = () => {
    for (const p of pending) p.alts = [{ s: 0, e: T().length, touched: true }];
    changes += 1;
    hist = [];
    seen = [];
    for (const w of waits) w.dirty = true;
  };
  const shown = new Map(); // a card's id -> when this walk first saw it stand first
  const sawCard = () => {
    const ask = v.session.state.asks[0];
    if (ask && !shown.has(ask.id)) shown.set(ask.id, Date.now());
  };
  // A key on the card itself (the keyboard is on it): a digit or Enter, pressed anew.
  const cardKey = async (ask, k) => {
    const age = Date.now() - (shown.get(ask.id) ?? Date.now());
    const before = T();
    const r = sel();
    const pastesBefore = new Map(c.pastes);
    const from = side.asked.length;
    const ranFrom = mac.ran.length;
    released(v, k);
    const h = given(v.render(cx), `${v.key}-asks`, 'on_key_down')?.[0];
    if (!h) return void flag('card-no-keys', {});
    h({ key: k, key_char: k.length === 1 ? k : undefined, modifiers: {}, is_held: false }, cx);
    await turns();
    if (!c.pasting) await cx.settle();
    await turns();
    released(v, k);
    const W = went(from, ranFrom);
    for (const w of W) {
      claimed.add(w);
      if (w.op !== 'respond') {
        flag('cardkey-sent', { k, op: w.op, text: w.text ?? w.command });
        continue;
      }
      if (w.request_id !== ask.id) flag('cardkey-another-card', { k });
      const no = w.response?.behavior === 'deny';
      if (!no && age < 600) flag('approved-fresh', { k, age });
      const m = String(w.response?.message ?? '');
      const said = expandPastes(before, pastesBefore).trim();
      const kind = boxKind(before);
      if (no && said && kind === 'words' && !pending.length && !m.endsWith(said))
        flag('cardkey-words-lost', { k, m, before });
      if (no && said && kind !== 'words' && m.includes(said)) flag('cardkey-line-as-words', { k, m, before });
    }
    if (W.length > 1) flag('cardkey-twice', { k });
    const now = T();
    if (now === before) return;
    // (A digit the card did not take is typed in the box, at the cursor: a key of his.)
    const typed = k.length === 1 && now === before.slice(0, r.start) + k + before.slice(r.end);
    if (typed && !W.length) {
      seen.push({ text: before, anchors: places() });
      changes += 1;
      hist = [];
      const e = { at: r.start, del: r.end - r.start, ins: k };
      for (const p of pending) across(p, readings(e, before, now, r.start + 1));
      recall(now);
      return;
    }
    if (!W.length) flag('cardkey-changed-box', { k, before, now });
    adrift();
  };

  // What a landing may make of `pre`, each with the edit it is: the strict answer first
  // (in place of what was selected at the key), then, where he edited inside that since,
  // at every place of what is left of it.
  const cands = (pre, a, X) => {
    const out = [];
    const add = (at, del) => {
      const text = pre.slice(0, at) + X + pre.slice(at + del);
      if (!out.some(x => x.text === text)) out.push({ text, at, del });
    };
    // (Before his new key, where he wrote all of what it was keyed over again: `own`.)
    for (const x of a.alts) if (a.own !== true) add(x.s, x.e - x.s);
    for (const x of a.alts) if (a.own) add(x.s, 0);
    for (const x of a.alts) if (x.touched) for (let p = x.s; p <= x.e; p += 1) add(p, 0);
    return out;
  };
  // What one key did, against what it was pressed on: the flags.
  const judge = (k, W, texts) => {
    const found = [];
    const told = {
      door: k.door,
      shown: k.T,
      files: k.files,
      card: k.card,
      pend: k.pend,
      dirty: k.dirty,
      went: W.map(a => [
        a.op,
        a.text ?? a.command ?? a.response?.message ?? `${a.name} ${a.args}`,
        a.response?.behavior,
      ]),
      line: line(),
      box: T(),
    };
    const say = kind => found.push({ kind, more: told });
    if (W.length > 1) say('twice');
    if (k.dirty && W.length) say('sent-after-edit');
    const E = texts.map(t => expandPastes(t, k.pastes).trim());
    for (const a of W) {
      // (The words of a token with no paste behind it go only from under the line
      // that says what they are.)
      const out = String(a.text ?? a.command ?? a.response?.message ?? a.args ?? '');
      if (!k.pend && k.dead.some(token => out.includes(token)) && !/is only these words/.test(k.said ?? ''))
        say('dead-token-unsaid');
      if (a.op === 'user') {
        const said = String(a.text).trim();
        // (With a file a "/" list's pick is words for Claude: "/name".)
        const pick =
          k.T.startsWith('/') &&
          k.files > 0 &&
          k.listed.some(name => said === `/${name}`);
        if (!E.includes(said) && !pick) say('sent-not-shown');
        if (k.T.startsWith('!') && !k.files && !k.pendFiles)
          say('shell-line-as-words');
        const n = (a.files?.length ?? 0) + (a.images?.length ?? 0);
        if (n > k.files + k.pendFiles) say('file-without-chip');
      } else if (a.op === 'bash') {
        if (!E.some(e => e.replace(/^!\s*/, '') === String(a.command).trim()))
          say('ran-not-shown');
        if (!k.T.startsWith('!')) say('ran-words');
        if (k.front) say('ran-in-front');
      } else if (a.op === 'respond') {
        if (a.response?.behavior !== 'deny') say('approved');
        else if (
          k.door !== 'esc' &&
          !E.some(e => e && String(a.response.message ?? '').endsWith(e))
        )
          say('answer-not-shown');
        if (a.request_id !== k.card) say('answered-another-card');
      } else if (a.op === 'ran') {
        if (!k.T.startsWith('/')) say('command-from-words');
        if (k.front) say('ran-in-front');
        const shown = texts.map(t => expandPastes(t, k.pastes));
        if (a.args && !shown.some(t => t.includes(String(a.args).trim())))
          say('command-args-not-shown');
        if (
          !k.listed.includes(a.name) &&
          !shown.some(t => t.trim().split(/\s/)[0] === `/${a.name}`)
        )
          say('command-not-shown');
      }
    }
    if (
      !W.length &&
      !k.pend &&
      k.T.trim() &&
      T() === k.T &&
      !line() &&
      !k.search &&
      k.T !== '!' &&
      k.door !== 'esc'
    )
      say('silent');
    return found;
  };
  // The keys that are over now, oldest first: each thing that went since the oldest is
  // the send of one of them (the first that was pressed before it, has none yet and
  // explains it; with none that explains it, the first that was pressed before it).
  const settle = keys => {
    const all = went(keys[0].from, keys[0].ranFrom);
    const mine = new Map(keys.map(k => [k, []]));
    const textsOf = k => k.texts ?? [k.T];
    for (const a of all) {
      const after = keys.filter(k =>
        a.op === 'ran'
          ? mac.ran.indexOf(a) >= k.ranFrom
          : side.asked.indexOf(a) >= k.from
      );
      const free = after.filter(k => !mine.get(k).length);
      const whose =
        free.find(k => !judge(k, [a], textsOf(k)).length) ??
        free[0] ??
        after.at(-1) ??
        keys[0];
      mine.get(whose).push(a);
      claimed.add(a);
    }
    for (const k of keys)
      for (const f of judge(k, mine.get(k), textsOf(k))) flag(f.kind, f.more);
  };
  const chips = () => c.files.map(f => f.id).join(' ');
  // Enter's own line break stands in the text for a moment (while a read is under way
  // the box takes it out again, composer.js `unbroken`), and the marks remember that
  // text as they do the text before any edit: where he makes that very text later (a
  // Shift+Enter over all of it), it has the places it had for that moment, too.
  const flashed = () => {
    if (!pending.length) return;
    const r = sel();
    const before = T();
    const at = c.bang && r.start === 0 ? 1 : r.start;
    const e = { at, del: Math.max(at, r.end) - at, ins: '\n' };
    const now = before.slice(0, at) + '\n' + before.slice(at + e.del);
    const anchors = places();
    for (const x of anchors) across(x, readings(e, before, now, at + 1));
    // (…and where the box held the break's text before, that moment has the places of
    // then, as any text made again has: `recall` asked only the last time the box held
    // a text, and for the break's text that was this moment, with the places moved
    // across the break. "⏎", a paste keyed behind it, Backspace, Enter, Shift+Enter:
    // behind the break. Pass 24's lens, seed 27024108.)
    const was = seen.findLast(x => x.text === now);
    for (const y of was?.anchors ?? []) {
      const x = anchors.find(z => z.a === y.a);
      for (const alt of x ? y.alts : []) if (!x.alts.some(z => sameAlt(z, alt))) x.alts.push({ ...alt });
    }
    seen.push({ text: now, anchors });
  };
  const press = door => ({
    door,
    T: T(),
    files: c.files.length,
    chips: chips(),
    // (Both lines that are drawn: the pane's and the box's own. With the pane's alone
    // where both stand, the box's "is only these words" under another line was "no
    // line said": seed 43007859 of 60 acts, on the code as box23 left it too.)
    said: [v.error, c.error].filter(Boolean).join('\n') || null,
    dead: deadTokens(T(), c.pastes).map(t => t.token),
    card: v.session.state.asks[0]?.id ?? null,
    pastes: new Map(c.pastes),
    pend: pending.length,
    pendFiles: pending.reduce(
      (n, a) => n + (a.kind === 'file' ? 1 : a.kind === 'files' ? 2 : 0),
      0
    ),
    anchors: pending.slice(),
    from: side.asked.length,
    ranFrom: mac.ran.length,
    search: Boolean(c.search),
    // (The rows of the list that is drawn at the key: none where none is.)
    listed: (c.menu()?.items ?? []).map(i => i?.name).filter(Boolean),
    dirty: false,
    texts: null,
  });
  const afterKey = async k => {
    await turns();
    if (!c.pasting) await cx.settle();
    await turns();
    if (!k.pend) settle([k]);
    else waits.push(k);
    hist = [];
    // (A key that left the text as it was leaves what is remembered of it.)
    if (T() !== k.T) seen = [];
  };

  // The oldest read answers.
  const land = async () => {
    const a = pending[0];
    const pre = T();
    const had = c.files.length;
    const from = side.asked.length;
    const ranFrom = mac.ran.length;
    const pastesHad = new Set(c.pastes.keys());
    const placesBefore = places().filter(x => x.a !== a);
    const text = a.kind === 'short' || a.kind === 'lines' || a.kind === 'slash';
    const fold = a.kind === 'long' || a.kind === 'bang';
    // (What the keys that wait may send: the box of their key with every read of
    // theirs in it.)
    // A key that waits is for the box it was pressed on, as each of its reads left it:
    // where a read of its own finds another box (he edited it and did not take that
    // back, a chip came or went), or a read keyed after the key brings a file, the key
    // is for nothing ("dirty"). (What a later read's text makes of the box is held
    // against the key by what went: the box of the key with its own reads, or nothing.)
    for (const w of waits) {
      if (!w.anchors.includes(a)) {
        if (a.kind === 'file' || a.kind === 'files') w.dirty = true;
        continue;
      }
      const base = w.texts ?? [w.T];
      if (!base.includes(pre) || chips() !== w.chips) w.dirty = true;
      // (A read whose text goes in right behind his "!" or "/", or before it: the
      // command it writes is in front of his.)
      if ((text || fold) && a.alts.every(x => x.e === x.s && x.s <= 1)) w.front = true;
      w.texts =
        text || fold
          ? base.flatMap(t =>
              cands(
                t,
                a,
                text
                  ? a.clip
                  : `[Pasted text #${c.pasteSeq + 1} +${a.clip.split('\n').length} lines]`
              ).map(x => x.text)
            )
          : base;
      w.pastes = new Map([
        ...w.pastes,
        ...(fold ? [[c.pasteSeq + 1, a.clip]] : []),
      ]);
    }
    await mac.lands(a.out);
    await turns();
    if (!c.pasting) await cx.settle();
    pending.shift();
    const post = T();
    if (post !== pre) changes += 1;
    const priorWas = prior;
    if (post !== pre) before_(pre);
    const W = went(from, ranFrom);
    if (!W.length)
      for (const w of waits)
        if (w.anchors.includes(a)) w.chips = chips();
    // A key that waited is over once every read is: it may send, or put the words back.
    const over = waits.length > 0 && (!pending.length || W.length > 0);
    let made = null; // the edit this landing was, where it is known
    if (!W.length && !(over && waits.some(w => !w.dirty))) {
      if (text) {
        made = cands(pre, a, a.clip).find(x => x.text === post) ?? null;
        if (made) made.ins = a.clip;
        else
          flag('landing', { pre, at: a.alts, was: a.was, clip: a.clip, post });
      } else if (fold) {
        const n = [...c.pastes.keys()].find(k => !pastesHad.has(k));
        const X = pasteTokens(post).find(t => t.n === n)?.token ?? '';
        made = X ? (cands(pre, a, X).find(x => x.text === post) ?? null) : null;
        if (made) made.ins = X;
        // (The same long text over itself changes nothing, and nothing is folded: the
        // words stand as they stood. A person agrees: pass 24's lens, four twins. And
        // one that makes the text the box held before his last change again stands as
        // it stood there, the rule of 23T2: his lines came back as words, he deleted
        // them, and pasted them again; a letter behind them, all selected, and they
        // pasted over it. The widest bag, seeds 81002161 and 81201484.)
        if (!X && (post === pre || post === priorWas)) {
          made = cands(pre, a, a.clip).find(x => x.text === post) ?? null;
          if (made) made.ins = a.clip;
        }
        if (!made)
          flag('landing-fold', { pre, at: a.alts, post });
        else if (X && c.pastes.get(n) !== a.clip)
          flag('token-without-paste', { post, n });
      } else if (post !== pre)
        flag('landing-changed-text', { pre, post, kind: a.kind });
    }
    if (a.kind === 'file' && !W.length && c.files.length !== had + 1)
      flag('file-not-attached', { had, now: c.files.length });
    // The reads behind it: where they stand now. One keyed at the very place this one
    // went in goes in behind it (bare or over the same selection: behind all that
    // went in, and what it still has selected from there on stays so: boxmarks.js
    // `behind`). Also where this one put the same words in place of the same words.
    if (!W.length && (text || fold) && (made || post !== pre)) {
      const first = a.alts[0];
      const e = made ?? {
        at: first.s,
        del: first.e - first.s,
        ins: 'x'.repeat(Math.max(0, post.length - pre.length + first.e - first.s)),
      };
      // (The same words in place of the same words change no text, and no place but
      // that of a read keyed at this very one.)
      const still = post === pre;
      for (const b of pending)
        across(b, [e], (x, e) => {
          const same = x.s === e.at;
          // (A place that may be this very one, among others: before or behind.)
          const ends = x.touched && x.e > x.s && x.e === e.at && !e.del;
          if (x.e > x.s && !still) moveAnchor(x, e);
          else if (!same && !still) moveAnchor(x, e);
          if (ends) x.e += e.ins.length;
          // (…and one that began inside what this one took the place of: what is left
          // of its selection begins behind this one's text. boxmarks.js `moved`.)
          if (same || (x.s === e.at && e.del > 0 && !still)) {
            x.s = e.at + e.ins.length;
            x.e = Math.max(x.e, x.s);
          }
          if (!made) x.touched = true;
        });
    }
    if (W.length) pending.forEach(b => (b.alts = [{ s: 0, e: 0, touched: true }]));
    if (over) {
      settle(waits);
      waits = [];
    }
    hist = [];
    // (The text before a read went in is remembered as one before an edit of his is,
    // with the places the reads behind it had: boxmarks.js `spans`. His undo of the
    // paste has them again; so has that text made again another way.)
    if (post !== pre && !W.length) {
      seen.push({ text: pre, anchors: placesBefore });
      recall(post);
    }
    if (!pending.length || W.length) seen = [];
  };

  const paste = async (kind, clip, out, due) => {
    const r = sel();
    if (c.search) return;
    pasteNo += 1;
    const a = {
      alts: [{ s: r.start, e: r.end, touched: false }],
      was: T().slice(r.start, r.end),
      clip,
      out,
      kind,
      due: mode === 'twin' ? 0 : due,
    };
    await mac.paste(
      kind === 'file'
        ? 'name.txt'
        : kind === 'files'
          ? 'a.txt\nb.txt'
          : kind === 'nothing' || kind === 'error'
            ? ''
            : clip
    );
    pending.push(a);
    if (mode === 'twin') while (pending.length) await land();
  };
  // A text the pane put in the box's place at his key (a list's pick, an earlier
  // prompt): one replacement of all of it.
  const replaced = before => {
    if (T() !== before) noted(0, before.length, T(), before, { undoable: false });
  };

  const DO = {
    letter: a =>
      person(sel().start, sel().end - sel().start, 'abcxyz'[Math.floor(a * 6)]),
    word: a =>
      person(
        sel().start,
        sel().end - sel().start,
        ['foo ', 'fix ', 'rm -rf build', 'git add a'][Math.floor(a * 4)]
      ),
    space: () => person(sel().start, sel().end - sel().start, ' '),
    bang: () => person(sel().start, sel().end - sel().start, '!'),
    slash: () => person(sel().start, sel().end - sel().start, '/'),
    caretStart: () =>
      c.setRange({ start: c.bang ? 1 : 0, end: c.bang ? 1 : 0 }),
    caretEnd: () => c.setRange({ start: T().length, end: T().length }),
    caretAny: a => {
      const at = Math.floor(a * (T().length + 1));
      c.setRange({ start: at, end: at });
    },
    selWord: a => {
      const words = [...T().matchAll(/\S+/g)];
      if (!words.length) return;
      const w = words[Math.floor(a * words.length)];
      c.setRange({
        start: w.index,
        end:
          w.index +
          w[0].length +
          ((a * 97) % 1 < 0.5 && T()[w.index + w[0].length] === ' ' ? 1 : 0),
      });
    },
    selLine: a => {
      const lines = T().split('\n');
      const i = Math.floor(a * lines.length);
      const start = lines.slice(0, i).join('\n').length + (i ? 1 : 0);
      c.setRange({
        start,
        end: Math.min(T().length, start + lines[i].length + 1),
      });
    },
    selAll: () => c.setRange({ start: 0, end: T().length }),
    selAny: (a, b) => {
      const x = Math.floor(a * (T().length + 1));
      const y = Math.floor(b * (T().length + 1));
      c.setRange({ start: Math.min(x, y), end: Math.max(x, y) });
    },
    selToken: a => {
      const ts = pasteTokens(T());
      if (!ts.length) return;
      const t = ts[Math.floor(a * ts.length)];
      c.setRange({ start: t.at, end: t.end });
    },
    selHalfToken: a => {
      const ts = pasteTokens(T());
      if (!ts.length) return;
      const t = ts[Math.floor(a * ts.length)];
      c.setRange(
        (a * 31) % 1 < 0.5
          ? { start: t.at, end: t.at + 8 }
          : { start: t.at + 8, end: t.end }
      );
    },
    backspace: () => {
      const r = sel();
      if (T() === '!' && c.bang) {
        // (A shell line with nothing typed: the "!" goes.)
        bangKey.run(v, cx);
        if (T() === '') noted(0, 1, '', '!', { undoable: false });
        return;
      }
      if (r.end > r.start) return person(r.start, r.end - r.start, '');
      if (r.start > (c.bang ? 1 : 0)) person(r.start - 1, 1, '');
    },
    delete: () => {
      const r = sel();
      if (r.end > r.start) return person(r.start, r.end - r.start, '');
      if (r.start < T().length) {
        c.setRange(r);
        person(r.start, 1, '');
        // (Delete forward leaves the cursor where it was.)
      }
    },
    cut: () => {
      const r = sel();
      if (r.end > r.start) person(r.start, r.end - r.start, '');
    },
    pasteShort: (a, b) =>
      paste(
        'short',
        ['P1 ', 'dist', 'foo ', 'x'][Math.floor(a * 4)],
        '',
        Math.floor(b * 4)
      ),
    pasteLines: (a, b) => paste('lines', 'L1\nL2', '', Math.floor(b * 4)),
    pasteLong: (a, b) => paste('long', LONG, '', Math.floor(b * 4)),
    pasteBang: (a, b) =>
      a < 0.5
        ? paste('bang', BANGLONG, '', Math.floor(b * 4))
        : paste('short', '!echo hi', '', Math.floor(b * 4)),
    pasteSlash: (a, b) => paste('slash', '/mode bypass', '', Math.floor(b * 4)),
    pasteFile: (a, b) =>
      paste(
        'file',
        '',
        `file\t/w/f${pasteNo}-${Math.floor(a * 1e6)}.txt\n`,
        Math.floor(b * 4)
      ),
    pasteFiles: (a, b) =>
      paste(
        'files',
        '',
        `file\t/w/g${pasteNo}a.txt\nfile\t/w/g${pasteNo}b.txt\n`,
        Math.floor(b * 4)
      ),
    pasteNothing: (a, b) => paste('nothing', '', '', Math.floor(b * 4)),
    pasteError: (a, b) =>
      paste(
        'error',
        '',
        new Error('osascript: not allowed'),
        Math.floor(b * 4)
      ),
    enter: async () => {
      const k = press('enter');
      flashed();
      await mac.enter();
      await afterKey(k);
    },
    shiftEnter: () => {
      const r = sel();
      const before = T();
      const at = c.bang && r.start === 0 ? 1 : r.start;
      const del = Math.max(at, r.end) - at;
      const want = before.slice(0, at) + '\n' + before.slice(at + del);
      noted(at, del, '\n', before, { caret: at + 1 });
      c.setRange({ start: at, end: at + del });
      c.input.replace('\n');
      c.input.say('change', {});
      c.input.say('submit', { shift: true });
      letGo(v, cx, 'enter');
      if (T() !== want)
        flag('field', { before, want, got: T(), key: 'shift+enter' });
    },
    heldEnter: async a => {
      const k = press('held-enter');
      flashed();
      await mac.enterDown();
      for (let i = 0; i < 1 + Math.floor(a * 3); i += 1) {
        c.input.replace('\n');
        c.input.say('change', {});
        c.input.say('submit', {});
        await turns();
      }
      letGo(v, cx, 'enter');
      await afterKey(k);
    },
    ctrlEnter: async () => {
      const k = press('ctrl-enter');
      key('my_claude_send_now').run(v, cx);
      await turns();
      letGo(v, cx, 'enter');
      await afterKey(k);
    },
    button: async () => {
      const k = press('button');
      c.submit(cx, { person: true });
      await afterKey(k);
    },
    esc: async () => {
      const k = press('esc');
      key('my_claude_escape').run(v, cx);
      await turns();
      if (!c.pasting) await cx.settle();
      const W = went(k.from, k.ranFrom);
      for (const a of W) {
        claimed.add(a);
        if (a.op !== 'respond' || a.response?.behavior !== 'deny')
          flag('esc-sent', { k: k.T, a: a.op, b: a.response?.behavior });
        else {
          const said = expandPastes(k.T, k.pastes).trim();
          const m = String(a.response.message ?? '');
          if (m.includes('rm -rf') && !said.includes('rm -rf'))
            flag('esc-words-not-shown', { shown: k.T, m });
          // (Of every box, not only one with "rm -rf" in it: his plain words go with
          // the "no", all of them, where no read is under way and he is not looking
          // through earlier prompts; a "/" line or a shell line never does.)
          const kind = boxKind(k.T);
          if (said && kind === 'words' && !k.search && !k.pend && !m.endsWith(said))
            flag('esc-words-lost', { shown: k.T, m });
          if (said && kind !== 'words' && m.includes(said)) flag('esc-line-as-words', { shown: k.T, m });
        }
      }
      // (A shell line with nothing typed: the "!" goes.)
      if (k.T === '!' && T() === '') noted(0, 1, '', '!', { undoable: false });
      else if (T() !== k.T && !W.length)
        flag('esc-changed-box', { was: k.T, now: T() });
    },
    tab: () => {
      const before = T();
      if (c.menu()) listKey('my_claude_tab').run(v, cx);
      replaced(before);
    },
    up: () => {
      const before = T();
      if (c.menu() || !T() || c.past) listKey('my_claude_up').run(v, cx);
      replaced(before);
    },
    down: () => {
      const before = T();
      if (c.menu() || c.past) listKey('my_claude_down').run(v, cx);
      replaced(before);
    },
    undo: a => {
      const h = hist.pop();
      if (!h) return;
      const now =
        h.before.slice(0, h.at) + h.ins + h.before.slice(h.at + h.del);
      if (T() !== now || h.before.startsWith('!') !== c.bang)
        return void (hist = []);
      const back = h.before.slice(h.at, h.at + h.del);
      // (What the change took comes back selected; one character or none: a bare
      // cursor at one of three places. The module's head.)
      const at = [h.at, h.at + h.del, h.before.length][Math.floor(a * 3)];
      const range = h.del > 1 ? { start: h.at, end: h.at + h.del } : { start: at, end: at };
      // The text as it was has the places it had; a read keyed since goes across the
      // change as the pane reads it (by the cursor: the end of what is selected).
      seen.push({ text: now, anchors: places() });
      before_(now);
      const next = h.n === changes; // the undo of his very last change
      const e = { at: h.at, del: h.ins.length, ins: back };
      for (const b of pending) {
        const snap = h.anchors.find(x => x.a === b);
        if (snap) b.alts = snap.alts.map(x => ({ ...x }));
        else across(b, readings(e, now, h.before, range.end));
      }
      // (A read keyed after the change that is undone here, where the box has held
      // this very text since: the places it had then, or where the undo leaves them.
      // The marks remember the text before every edit since 23C2: " ", a paste keyed
      // at its end, an undo that brings a blank back behind the cursor, an undo that
      // takes the first away: the text of the key again, and the paste at its end.)
      recall(h.before);
      changes += 1;
      c.input.set_value(c.bang ? h.before.slice(1) : h.before);
      c.setRange(range);
      c.input.say('change', {});
      if (T() !== h.before) {
        // (An undo from further back than his last change is known by its SELECTION:
        // what comes back arrives selected, a paste with a bare cursor behind it (seen
        // in the app: fourteen lines deleted, a letter typed, two undos). Nothing an
        // undo of this stand-in brings back is folded: more than one character comes
        // back selected, and one character is no long text. A forgiveness for "a long
        // text behind a bare cursor" stood here until pass 24 and was never true.)
        flag('field', { undo: true, want: h.before, got: T() });
        for (const b of pending) b.alts = [{ s: 0, e: T().length, touched: true }];
        hist = [];
        seen = [];
      }
      // (The pastes the box had before he deleted: the very next change, undoing that,
      // has them again.)
      const lost = h.pastes.filter(n => !c.pastes.has(n));
      if (lost.length && h.del && !h.ins && next)
        flag('undo-dead-token', { text: T(), took: back, lost });
    },
    sameKey: a => {
      const from = c.bang ? 1 : 0;
      if (T().length <= from) return;
      const at = from + Math.floor(a * (T().length - from));
      person(at, 1, T()[at]);
    },
    undoTwo: (a, b) => {
      DO.undo(a);
      DO.undo(b);
    },
    attach: a => {
      c.attach(`/w/att${Math.floor(a * 1e6)}.txt`, cx);
    },
    detach: a => {
      if (!c.files.length) return;
      c.detach(c.files[Math.floor(a * c.files.length)].id, cx);
    },
    card: () => {
      const d = structuredClone(permission);
      d.request_id = `card-${(cards += 1)}`;
      d.request.tool_use_id = `tu-${cards}`;
      logged(v, cx, 'c', d);
      v.render(cx);
      sawCard();
      if (!pending.length) cx.elapse(3000);
    },
    cardGone: () => {
      const id = v.session.state.asks[0]?.id;
      if (id)
        logged(v, cx, 'c', { type: 'control_cancel_request', request_id: id });
    },
    cardElse: () => {
      const id = v.session.state.asks[0]?.id;
      if (id)
        logged(v, cx, 'u', {
          type: 'control_response',
          response: {
            subtype: 'success',
            request_id: id,
            response: { behavior: 'allow' },
          },
        });
    },
    cardDigit: async a => {
      const ask = v.session.state.asks[0];
      if (ask) await cardKey(ask, String(1 + Math.floor(a * 3)));
    },
    cardEnter: async () => {
      const ask = v.session.state.asks[0];
      if (ask) await cardKey(ask, 'enter');
    },
    gaveBack: async a => {
      const uuid = `back-${(backs += 1)}`;
      const words = ['queued words', 'two\nlines', '!ls -la', '/clear', LONG][Math.floor(a * 5)];
      const before = T();
      // (What Enter would have run: his shell line, or the pick of the "/" list drawn.)
      const ran = c.bang || c.mode === 'slash';
      const from = side.asked.length;
      const ranFrom = mac.ran.length;
      const pastesBefore = new Map(c.pastes);
      logged(v, cx, 'u', { type: 'user', uuid, text: words, images: [], files: [] });
      logged(v, cx, 'c', lifecycle(uuid, 'cancelled'));
      await turns();
      const now = T();
      const W = went(from, ranFrom);
      for (const w of W) claimed.add(w);
      if (W.length) flag('returned-sent', { went: W.map(w => w.op) });
      // The box holds what it held and the words that came back, on lines of their own
      // (a command is kept for ↑ where the box holds something: the box is as it was).
      const [xn, xb] = [expandPastes(now, c.pastes), expandPastes(before, pastesBefore)];
      const cuts = [];
      for (let i = xn.indexOf(words); i >= 0; i = xn.indexOf(words, i + 1)) cuts.push(i);
      const without = at => [
        xn.slice(0, at) + xn.slice(at + words.length + 1),
        xn.slice(0, Math.max(0, at - 1)) + xn.slice(at + words.length),
        xn.slice(0, at) + xn.slice(at + words.length),
      ];
      if (now !== before && !cuts.some(at => without(at).includes(xb))) flag('returned-lost', { before, now, words });
      for (const [n, whole] of pastesBefore)
        if (!c.pastes.has(n) && ![...c.pastes.values()].includes(whole)) flag('returned-took-paste', { n, before, now });
      if (now === before) return;
      // Words the pane puts in the box make no shell line and no command of it…
      const kind = boxKind(now);
      if (before.trim() && before !== '!' && kind !== boxKind(before) && kind !== 'words')
        flag('returned-kind', { before, now });
      // …and where they made words of his shell line or of the name he was typing, a
      // line says so (24H3).
      const said = [v.error, c.error].filter(Boolean).join('\n');
      if (ran && kind === 'words' && !said.includes('What came back stands above what you typed'))
        flag('returned-unsaid', { before, now, said });
      // The places of the reads under way: the lines went in at the text's start, or
      // right below the messages that came back before (a line's start), or at its end;
      // a place at that very point is behind them (boxmarks.js `above`: `pushes`), but
      // for a bare cursor at the end of a box that holds only such messages.
      const by = now.length - before.length;
      const edits = [];
      for (let p = 0; by > 0 && p <= before.length; p += 1) {
        if (p > 0 && p < before.length && before[p - 1] !== '\n') continue;
        if (now.slice(0, p) !== before.slice(0, p) || now.slice(p + by) !== before.slice(p)) continue;
        const ins = now.slice(p, p + by);
        edits.push({ at: p, del: 0, ins, pushes: !(p > 0 && p === before.length && ins.startsWith('\n')) });
      }
      if (!edits.length) return void adrift();
      seen.push({ text: before, anchors: places() });
      changes += 1;
      hist = [];
      for (const p of pending)
        across(p, edits, (x, e) => {
          const n = e.ins.length;
          if (x.s > e.at || (x.s === e.at && (e.pushes || x.e > x.s))) ((x.s += n), (x.e += n));
          else if (x.e > e.at || (x.e === e.at && e.pushes && x.e > x.s)) ((x.e += n), (x.touched = true));
        });
      recall(now);
      for (const w of waits) w.dirty = true;
    },
    time: async a => {
      cx.elapse(a < 0.5 ? 200 : 700);
      await turns();
    },
    failNext: () => {
      world.fail = !world.fail;
    },
    frame: () => void v.render(cx),
  };

  for (const [i, [name, a, b]] of acts.entries()) {
    stepNo = i;
    // A read whose time has come answers before his next act.
    let landedNow = false;
    while (pending.length && pending[0].due <= 0) {
      await land();
      landedNow = true;
    }
    for (const p of pending) p.due -= 1;
    if (landedNow) last = T();
    const before = T();
    if (before !== last) {
      // The pane changed the text between two acts: only words coming back above what
      // the box holds may. (A box that emptied or filled by itself was forgiven until
      // pass 24: nothing in a walk does either between two acts.)
      const backs = last !== '' && before.endsWith(last);
      if (!backs) flag('text-changed-by-itself', { last, now: before });
      const by = before.length - last.length;
      for (const p of pending)
        p.alts = before.endsWith(last)
          ? p.alts.map(x => ({ ...x, s: x.s + by, e: x.e + by }))
          : [{ s: 0, e: before.length, touched: true }];
      changes += 1;
      hist = [];
      seen = [];
    }
    try {
      sawCard();
      priorSet = false;
      await DO[name](a, b);
      await turns(4);
      sawCard();
      // (A text the pane put in the box's place is no text "before his change".)
      if (!priorSet && T() !== before) prior = null;
    } catch (e) {
      flag('threw', {
        name,
        e: String(e?.stack ?? e)
          .split('\n')
          .slice(0, 4)
          .join(' / '),
      });
    }
    for (const n of c.pastes.keys())
      if (!pasteTokens(T()).some(t => t.n === n))
        flag('paste-without-token', { n, text: T() });
    last = T();
    // (BOX23_TRACE=1: every act with the box, the oracle's places and the pane's after it.)
    if (process.env.BOX23_TRACE)
      console.log(
        `${String(i).padStart(2)} ${name.padEnd(12)} ${a.toFixed(2)} ${b.toFixed(2)} ${JSON.stringify(T())} ${JSON.stringify(c.range())}`,
        `reads=${JSON.stringify(pending.map(p => [p.kind, p.due, p.alts.map(x => [x.s, x.e, x.touched ? 1 : 0])]))}`,
        `marks=${JSON.stringify(c.marks.landing.map(m => [m.start, m.end, m.was]))}`,
        `went=${JSON.stringify([...side.asked.filter(x => SENDS.includes(x.op)), ...mac.ran].map(x => x.response?.behavior ?? x.op))}`,
        `cards=${v.session.state.asks.length}`,
        flags.map(f => `${f.kind}@${f.step}`).join(' ')
      );
  }
  stepNo = acts.length;
  try {
    while (pending.length) await land();
    await turns();
    if (!c.pasting) await cx.settle();
  } catch (e) {
    flag('threw', {
      name: 'rest',
      e: String(e?.stack ?? e)
        .split('\n')
        .slice(0, 4)
        .join(' / '),
    });
  }
  if (waits.length) settle(waits);
  const stray = went(0, 0);
  if (stray.length)
    flag('sent-by-nobody', {
      went: stray.map(a => [
        a.op,
        a.text ?? a.command ?? a.response?.message ?? `${a.name} ${a.args}`,
      ]),
    });
  return flags;
}

// One walk (`plan`, or acts written out) on a fresh pane: its flags, [] for a clean one.
// `mode`: 'race' (each read answers as many acts later as its act says) or 'twin' (at once).
export async function once(acts, mode = 'race') {
  world.fail = false;
  const mac = await fresh();
  let flags;
  try {
    flags = await walk(mac, acts, mode);
  } catch (e) {
    flags = [
      {
        kind: 'harness',
        more: String(e?.stack ?? e)
          .split('\n')
          .slice(0, 5)
          .join(' / '),
        step: -1,
      },
    ];
  }
  await turns();
  mac.end();
  return flags;
}

// The shortest walk that still has a flag of `kind` (one act taken out at a time).
export async function shrunk(acts, kind, mode = 'race', until = Infinity) {
  const first = (await once(acts, mode)).find(f => f.kind === kind);
  if (!first) return null;
  let cur = acts.slice(0, first.step + 1 || acts.length);
  let flag = (await once(cur, mode)).find(f => f.kind === kind);
  if (!flag) [cur, flag] = [acts, first];
  for (let i = cur.length - 1; i >= 0 && performance.now() < until; i -= 1) {
    const less = [...cur.slice(0, i), ...cur.slice(i + 1)];
    const f = (await once(less, mode)).find(x => x.kind === kind);
    if (f) [cur, flag] = [less, f];
  }
  return { acts: cur, flag };
}

// A walk written out: each act with the two numbers that decide it.
export const show = acts =>
  acts.map(a => `${a[0]}(${a[1].toFixed(2)},${a[2].toFixed(2)})`).join(' ');

// …and read back: "pasteBang(0.16,0.91) bang(0.09,0.43)" (a test's own shortest walk).
export const walkOf = text =>
  text
    .trim()
    .split(/\s+/)
    .map(act => {
      const [, name, a, b] = /^(\w+)\(([\d.]+),([\d.]+)\)$/.exec(act);
      return [name, Number(a), Number(b), 0];
    });

// -- for a test that writes its own scene on the Mac stand-in (test/box23-h*.test.mjs)

// A far side that takes what is sent, run and answered.
export const FAR = {
  far: { ops: { user: { ok: true }, bash: { ok: true }, respond: { ok: true } } },
};
export const WAS_READ =
  'Not sent: the paste was still being read. Look at the box, then press Enter again.';
// What went to the far side by one door ('user', 'bash'): the words.
export const went = (m, op) =>
  m.side.asked.filter(a => a.op === op).map(a => a.text ?? a.command);
// The line over the box.
export const line = m => m.v.error ?? m.c.error ?? null;
// All that was started is done.
export const over = async m => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
  if (!m.c.pasting) await m.cx.settle();
};
// His undo, as the field says it: the text as it was, in one change, and what came
// back selected where it is more than one character (the module's head: seen live for
// a deletion of all). `at`: what is selected after it where the two texts do not say
// (the change had written a part of what it took again), or a bare cursor's place
// (a number: where the app was not seen, one character back or none).
export const undone = (m, text, at = null) => {
  const { head, tail } = changedSpan(m.c.text(), text);
  const back = { start: head, end: text.length - tail };
  m.c.input.set_value(m.c.bang ? text.slice(1) : text);
  m.c.setRange(
    typeof at === 'number'
      ? { start: at, end: at }
      : (at ?? (back.end - back.start > 1 ? back : { start: text.length, end: text.length }))
  );
  m.c.input.say('change', {});
};
// What is selected, typed over.
export const typedOver = (m, range, text) => {
  m.c.setRange(range);
  m.c.input.replace(text);
  m.c.input.say('change', {});
};
// A held Enter's repeat: its line break, the field's word of it, "submit".
export const repeat = async m => {
  m.c.input.replace('\n');
  m.c.input.say('change', {});
  m.c.input.say('submit', {});
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};
// A walk written out has no flag.
export const clean = async (walk, mode = 'race') => {
  const flags = await once(walkOf(walk), mode);
  if (flags.length) throw new Error(`${walk}\n${JSON.stringify(flags)}`);
};
