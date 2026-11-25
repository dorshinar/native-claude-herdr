import * as fs from 'fs/promises';
import {
  h_flex,
  v_flex,
  Input,
  InputState,
  Popup,
  TextareaState,
  Textarea,
} from 'gpui-base';
// The box the person types in, and what belongs to it: the "/" and "@" lists, attached
// pictures and files, the prompts typed before, the mode and model controls, send and stop.
// Typing never leaves this machine; only a finished message goes to Claude's.
import { div, image } from 'gpui-kit';
import { appHome, checking, exec, window as appWindow } from 'herdr';

import {
  COMMANDS,
  boxKind,
  cardTakes,
  commandNamed,
  keyedOn,
  keysOn,
  namesCommand,
  LINE_KEPT,
  openInTerminal,
  reads,
  runsHere,
  runsTyped,
  needsLogin,
  saidHere,
} from './commands.js';
import { BoxMarks, applied, edit, moved, ownLines } from './boxmarks.js';
import { builtinsOf } from './builtins.js';
import { promptsWith } from './find.js';
import { kept, sendingOf } from './kept.js';
import { types } from './keyboard.js';
import { bound } from './keymap.js';
import { baseName, joined, modelName, oneLine, plainLine, plural, tokens } from './format.js';
import {
  MODES,
  NAME_MARKS,
  Picks,
  agentMention,
  applyMention,
  enterAt,
  enterSpan,
  extension,
  highlighted,
  isPicture,
  labelsOf,
  matches,
  changedSpan,
  deadTokens,
  expandPastes,
  foldable,
  insertedChunk,
  folderArgAt,
  folderParts,
  foldersNamed,
  ghostFor,
  ghosted,
  mentionAt,
  pasteToken,
  pasteTokens,
  tokenOf,
  modeOf,
  withoutEnter,
  keyword,
  namesSkill,
  needsConversion,
  nextMode,
  parseClipboard,
  skillNames,
  slashQuery,
  stepHistory,
  unnamed,
} from './input.js';
import { autoOff, cutOut, isBusy, modelInUse, shownMode } from './store.js';
import { upload, uploadName } from './transport.js';
import { MOD, SIZE, alpha, focusSoon, icon } from './ui.js';

// A text that is a "/" command, or names a file with "@" where Claude Code begins a
// name: where a word begins (a bracket or a quotation mark before it counts as that
// here), and after one of the four marks (input.js `NAME_MARKS`). See `suggestion`.
const NAMES_FILE = new RegExp(`^\\s*\\/|(^|[\\s(\\["'${NAME_MARKS}])@\\S`);
const ROWS = 8; // rows of a list before it scrolls
const MAX_ROWS = 14; // rows the box grows to
const SEARCH_MS = 90; // typing pauses this long before a file search goes out
// What the line under the "/" list's rows says of Enter (`keysSay`), by what Enter
// does there (`onEnter`): on the row that is picked, and, with no row picked, on his
// word as he typed it.
const ENTER_ON_ROW = {
  completes: '↵ or tab completes',
  runs: '↵ runs · tab completes',
  terminal: '↵ opens a terminal · tab completes',
  stays: '↵ says why it cannot run now · tab completes',
  trust: '↵ asks about the folder first · tab completes',
  file: '↵ sends it to Claude with the file · tab completes',
};
const ENTER_ON_WORD = {
  runs: word => `runs ${word} as typed`,
  terminal: word => `opens a terminal for ${word}`,
  stays: word => `says why ${word} cannot run now`,
  trust: () => 'asks about the folder first',
  file: word => `sends ${word} to Claude with the file`,
  sends: word => `sends ${word} as typed`,
};
const LIMBO_MS = 60000; // how long a paste whose token was deleted is there for an undo of that
// How long an Enter waits for a paste that is still being read (`submit`). The Mac's
// clipboard script takes a tenth of a second, half a second at its worst; an Enter that
// has done nothing for longer than this is one he no longer counts on, and what fires
// later is nobody's Enter (a read the app dropped ends only at its deadline, 12 s).
const ENTER_WAITS = 1500;
// What an Enter that waited says where it sent nothing: the read goes on past that; it
// is over, and the box is no longer what he pressed Enter on; the paste brought nothing.
// (Each is said over words, a "/" line and a shell line alike: the next Enter sends the
// one and runs the others, so none of them says which.)
const STILL_READ = 'Not sent: the paste is still being read. Press Enter again once it is in the box.';
const WAS_READ = 'Not sent: the paste was still being read. Look at the box, then press Enter again.';
const NOT_READ = 'Not sent: the paste could not be read. Press Enter again to go on without it.';
// What he typed as a shell line or a command stands under words that came back above it
// (`withAbove`, `underNote`): the other way round from a paste's token made of his "!".
const TYPED_UNDER =
  'What came back stands above what you typed: Enter here says all of it to Claude as words, and does not take your line for a command or a shell command.';
// (Where the paste put a file to a "/" line or a shell line: with a file such a line is
// words for Claude, `reads`, and "press Enter again" was the advice to send them.)
const WITH_FILE =
  'Not sent: the paste attached a file, and with a file this line goes to Claude as words. Take the file off to run it.';
// Enter on a command that only the terminal's Claude Code has (`inTerminal`), where the
// conversation does not go there: the Enter waited for a paste; Claude asks something;
// Claude works. (The hand-over's own refusals are /terminal's: commands.js.)
const TERMINAL_RACED =
  'Not opened in a terminal: a paste was still being read when you pressed Enter. Look at the box, then press Enter again.';
const terminalAsked = name =>
  `Not opened in a terminal: /${name} runs in a terminal, and Claude Code would end here with what it asks unanswered. Answer that first, then press Enter again.`;
const terminalBusy = name =>
  `Not opened in a terminal: /${name} runs in a terminal, and Claude Code would end here in the middle of its work. Stop Claude or wait, then press Enter again.`;
const OVER_WORDS_MS = 60000; // a line about his line, said over other words of his (`lineBack`): how long it stands
// Whether a paste only added to a "/" line or a shell line (`pressedOn`): nothing of the
// text it found is gone, and what it brought stands behind the first character he typed
// after the "/" or "!". (By the two texts: a paste over "help" that brought "help me"
// reads as one that added " me", and is the same line as that.)
function addedTo(before, after) {
  if (before === after) return true;
  const e = edit(before, after);
  return e.del === 0 && e.at > 1;
}
// The one splice that makes `next` ({ text, cursor }: input.js `applyMention`) of `text`,
// where a list's pick took the place of what was typed from `at` on: all up to the
// cursor is the pick, all behind it stayed. Null where that does not make it (Enter's
// line break over a selection, whose words `next` has again): that change is read.
function picked(text, at, next) {
  const e = { at, del: text.length - at - (next.text.length - next.cursor), ins: next.text.slice(at, next.cursor) };
  return e.del >= 0 && applied(text, e) === next.text ? e : null;
}
// Two answers of `boxNow` say the same box.
const sameBox = (a, b) => a.text === b.text && a.bang === b.bang && a.files === b.files;
// Where the cursor is in `now`, when it was at `at` in `was` and tokens of the text took
// other numbers. Token by token where that is all that differs: read as one rewritten
// stretch, two tokens that each grew a digit left a cursor between them one character
// off. Any other change is read as one stretch.
function shifted(was, now, at) {
  if (at === undefined || was === now) return at;
  const [old, next] = [pasteTokens(was), pasteTokens(now)];
  // (What stands before token `i`, or behind the last one.)
  const before = (text, tokens, i) => text.slice(tokens[i - 1]?.end ?? 0, tokens[i]?.at ?? text.length);
  const numbersOnly =
    old.length === next.length &&
    [...old, null].every((_, i) => before(was, old, i) === before(now, next, i));
  if (numbersOnly) {
    let by = 0; // how much longer the tokens before the place are
    for (const [i, token] of old.entries()) {
      if (at <= token.at) break;
      // (Inside a token: as far into the new one, and no further than its end.)
      if (at < token.end) return Math.min(next[i].at + at - token.at, next[i].end);
      by += next[i].token.length - token.token.length;
    }
    return at + by;
  }
  const { head } = changedSpan(was, now);
  return at > head ? Math.max(head, at + now.length - was.length) : at;
}
// The places where a message's files are, as the box and Claude's machine name them.
const placesOf = m => new Set([...(m.attached ?? []).flatMap(f => [f.path, f.there]), ...(m.images ?? []), ...(m.files ?? [])]);
// Under the "@" list's rows, when files that were found are not in it: how many, and why
// (input.js `unnamed`). '' for none.
function notListed(names) {
  if (!names.length) return '';
  const whys = [...new Set(names.map(unnamed))];
  if (whys.length > 1) return `${names.length} not listed (names Claude Code would misread)`;
  return `${names.length} not listed: ${names.length === 1 ? 'it' : 'each'} has ${whys[0]}`;
}
// Whether a message of the conversation is a command of the pane's that the pane sent
// as it was typed (main.js `say`: "/rename new name"), and no words for Claude: such a
// text with no file (commands.js `saidHere`). `m`: { text, images, files }.
const attached = m => Boolean(m.images?.length || m.files?.length);
// Whether words come back with a file of their own: said as a list of them, or as yes or no.
const withFile = files => Boolean(Array.isArray(files) ? files.length : files);

// Whether words that begin as a shell line or a pane command were typed so, as far as
// anyone knows: a "!" line a pane before left on its way (`line`: where it is all the
// box holds, `alone`), a kept draft as it stood (`pastes`), the words as the box
// showed them (`was`); and of words that came back with no word of how they stood,
// only those too short to have been a paste's token, with a file of their own (they
// went as words for the file: "!ls" and a picture).
const typedSo = (m, alone) =>
  m.line
    ? alone
    : m.pastes
      ? true
      : m.was != null
        ? runsTyped(m.was)
        : withFile(m.files) && !foldable(m.text);

const commandSaid = m => !attached(m) && saidHere(m.text);
// Whether a message that comes back is a command and no words to put other words
// under: the pane's (`commandSaid`), or one the person typed for Claude Code to carry
// out ("/deploy", "/compact"): above a draft, Enter sent both as one message, and
// Claude Code took the draft for the command's arguments. By its name (commands.js
// `namesCommand`: one Claude Code lists, or a name shaped as a command's is). A message that begins with a path ("/tmp/out.png looks wrong") is words, and so
// is whatever went with a file (it comes back with the file, into the box: `withAbove`).
const commandBack = (m, commands) => commandSaid(m) || (!attached(m) && namesCommand(m.text, commands));
// …and of what a pane that closed left on its way (`init`, `takeAside`): a message that
// was sent, not a draft, not the words of an answer to a card, not a "!" line.
// (Nor a line that was on its way into a terminal's prompt, `terminal`: it is in no
// log and on no ledger, so nothing would keep it for ↑: it lands in the box.)
const commandLeft = (m, commands) =>
  Boolean(m.text) && !m.draft && !m.card && !m.line && !m.terminal && commandBack({ text: m.text, files: m.files }, commands);
const FOLDERS = 1000; // the folders one listing of a folder brings; with that many it may hold more
const FOLDERS_MS = 60000; // how long such a listing is believed
const DATA = `data/${MOD}`; // in the app's home: pictures pasted or dropped
// The key contexts of the box, by where the table of keys says a key is taken (commands.js).
const CONTEXTS = { box: 'MyClaudeBox', list: 'MyClaudeList', bang: 'MyClaudeBang' };
let pictures = 0;

// What the box binds on a platform: the keys the table has for the box and for its list.
export function boxBindings(platform) {
  return Object.entries(CONTEXTS).flatMap(([place, context]) =>
    keysOn(place, platform).map(k => ({
      keystroke: k.keystroke,
      action: k.action,
      context: `${context} > Input`,
    }))
  );
}

function bindKeys(cx) {
  bound(cx, 'box', cx => cx.bind_keys(boxBindings(appWindow()?.platform)));
}

// What the line above the box says of a message that is in the box as the log's cut copy
// (bridge.py `shrink`), where nobody has it whole: brought back by "Go back" (main.js
// `doRewind`), or given back by a Stop (`takeReturned`). `lacks`: store.js `cutOut`.
export const notWhole = lacks =>
  `This message was too long to bring back whole: about ${tokens(lacks)} characters are missing from its middle. Fill the gap marked "characters cut" before you send it.`;

export class Composer {
  constructor(view) {
    // Every field of the box is made here, with what it holds: none appears later.
    this.v = view; // the pane
    this.input = null; // the field itself (made in `init`, with the draft)
    this.typed = ['', '']; // the box's text before the last change, and after it
    this.rewrote = false; // the last change of his left the text as it was (`changed`)
    this.mode = null; // what the text is: "slash" (a command's name is being typed), "bash" (a "!" line) or null
    this.sign = null; // what of the text the frame shows beside the field: a change of it is a frame
    this.tall = null; // how tall the box was drawn: a card over it is drawn again when that changes
    this.error = null; // the line under the box: why the last message did not go
    this.bang = false; // the box is a shell line: its "!" is the mark beside the field, not a character in it (`text`)
    this.files = []; // attached: { id, path, name, picture, show, there: Promise, error }
    this.saidOf = null; // the box's words written out, of the text it was asked for last (`said`)
    this.pastes = new Map(); // texts folded out of the box when they were pasted, by the number in their token: those whose token the box holds (`pastesNow`)
    this.pasteSeq = 0; // the last such number, and no smaller than any "[Pasted text #N …]" the box has shown
    this.counted = null; // the text the box's pastes were last counted for, where that is not the last text it reported (`typed`): the text without Enter's line break (`submitText`)
    this.fresh = new Set(); // the numbers the pane itself just folded or put back: their tokens come with the box's next text
    this.limbo = null; // the pastes the person's last change took out of the box, for an undo of it: { removed, pastes, at }
    this.cutFrom = null; // the text before his last change that left the box more than one character shorter (a selection deleted or typed over): that very text, arriving selected, is his undo of it from however far back (`cameSelected`)
    this.deadSaid = null; // the text Enter was last held back for: a token in it has no paste behind it (while the line that says so stands: `submitText`)
    this.lineWas = null; // the lines that stood over the box when his last key wrote a line break, which took them off: { text, broken, error, failed } (`changed`; a held Enter's repeat puts them back: `repeated`)
    this.lacking = null; // how much the box's words lack where they are the log's cut copy of a message, and the words that was counted for: { said, lacks } (`lacks`)
    this.pasting = null; // a paste whose clipboard is still being read (`paste`): a promise, over when the last one landed (where each goes in: `marks.landing`)
    this.underWay = []; // each such paste: { before, after, none, into, over }, the box as it found it and as it left it (`boxNow`; null until it landed), whether the read gave nothing, whether all it gave is in the box, where its text went in ({ start, end } of the box it found; null for none): a key that waits for them asks (`pressedOn`)
    this.unsent = null; // the box an Enter that waited sent nothing of, while the line that says so stands (`submit`)
    // The places that ride the box's text (boxmarks.js): which lines are which message's
    // copy (`copies`: [{ uuid, at, end }]; a copy is words that came back into the box
    // by the pane's doing, under the name the message was sent with), where the messages
    // the log gave back end (`came`), where a paste that is under way lands (`landing`).
    // All of one text, and moved by every change of it in one place: `pastesNow` for a
    // change nobody can say (the person's keys, a text put in the box's place), a
    // splice of the pane's own for the rest (`spliced`). Asked of the text,
    // "this message's words stand in the box" was a guess: two copies the pane itself
    // had joined were neither's, a short word inside other words was a message's.
    this.marks = new BoxMarks();
    this.failed = null; // which message the box's red line is about: { uuid, said } (`settleUnsent`)
    this.judged = null; // what `leftBox` last judged: { text, files, names }, and whose copy does not go out of that box (`stays`: `settleUnsent`)
    this.opening = false; // the box is being made: the file beside the draft is written once, at the end (`init`)
    this.draftDirty = false; // the text changed since the draft was kept (the pane's clock keeps it)
    // -- sending
    this.sending = 0; // messages on their way to the daemon
    this.keptSeq = 0; // the number of the last message kept beside the draft while on its way
    this.beside = null; // what is kept beside the draft that is no message of the session's ledger, by a name (`keepUnsent`; made with the first): a card's words, a message whose files are still being copied, what waits aside
    this.tokened = []; // words the person typed that `withAbove` made a paste's token of, until a line said so (`tokenNote`): { begins, token, name }
    this.under = null; // his first line, a shell line or a command until `withAbove` put words above it, until a line said so (`underNote`)
    this.aside = null; // messages a pane before this one left on their way, read too late for the start: they wait for an empty box (`late`)
    this.sent = []; // what was sent from here, newest first: the prompts to walk back through
    this.words = new Set(); // …and those of them that went to Claude as a message though they begin as a shell line or a command does (`recalled`)
    // The list over the box (commands, files or earlier prompts): its pick, its window
    // of rows, and which one Esc closed. One for all three: `menu` says which is on.
    this.picks = new Picks(ROWS);
    this.mention = null; // the "@" (or a command's folder) the cursor is in: { start, query, dir }
    this.fileKey = null; // the folder and what is typed after "@": which list is wanted
    this.fileItems = []; // the files or folders to pick from for it
    this.fileLeft = ''; // …and what the list says of those found that are not among them
    this.unlisted = new Map(); // those words, by the list's key
    this.listIsDirs = null; // …and whether they are folders
    this.fileLists = new Map(); // the lists that were read, by such a key
    this.folderLists = new Map(); // a folder's folders, by the folder (`folderListing`)
    this.fileSeq = 0; // the number of the last list asked for: an older answer is dropped
    this.past = null; // walking the prompts typed before: { at, text }
    this.prompts = null; // the folder's earlier prompts, once read from Claude's machine
    this.loadingPrompts = null; // the read of them while it is under way
    this.picker = null; // "mode" | "model": the open control
    this.search = null; // looking through earlier prompts (Ctrl+R): { input }
    this.searchInput = null; // its field, made when it first opens
  }

  init(cx) {
    let draft =
      (!checking() && this.keeps.draft.get()) || '';
    // Texts folded out of the box when they were pasted, by the number in their token.
    this.pastes = new Map();
    try {
      if (!checking())
        this.pastes = new Map(
          JSON.parse(this.keeps.pastes.get() ?? '[]')
        );
    } catch {
      this.pastes = new Map();
    }
    this.pasteSeq = Math.max(0, ...this.pastes.keys());
    const was = draft;
    // Messages that were on their way when the pane before this one closed (`keepUnsent`):
    // their words are the draft again, above what was typed since (as `above` puts them
    // there: the field is made below, with the text that makes).
    // A kept paste whose token the kept draft does not hold is no paste of this box (the
    // two files are written at different moments): it goes, here and from its file.
    // Not one whose words were in the draft already (`drafted`: its send got no answer,
    // or a pane before took it from the pane before that: `keepSending`). It is known
    // to this pane by its name and is said, and puts no words in the box: they are
    // there. Where the draft does not hold them (the person changed them since), it is over.
    // (Not one a pane of the conversation that runs holds: it is that pane's.)
    const kept = this.onWay.take(this.leftUnsent());
    this.onWay.join({
      entries: () => this.entries(),
      closed: () => this.session.closed,
      // (By its name on the ledger, or among what waits aside for an empty box: `late`.
      // That one was handed to a second pane that started meanwhile, and stood in two
      // boxes under one name.)
      knows: m =>
        m.uuid
          ? this.session.sent.has(m.uuid) || [...(this.beside?.values() ?? [])].some(mine => mine.uuid === m.uuid)
          : this.entries().some(mine => JSON.stringify(mine) === JSON.stringify(m)),
    });
    // (A command among them lands only where it is all the box holds; else it is where
    // ↑ brings it back: `leftPlaced`.)
    const [left, up] = this.leftPlaced(
      kept.filter(m => !m.drafted),
      !draft.trim()
    );
    this.marks = new BoxMarks(was, this.keptCopies(kept, was, this.pastes));
    const put = this.withAbove(left, draft);
    draft = this.pastesNow(this.marks.text, false, put);
    const held = this.draftedIn(kept, this.marks, this.pastes);
    if (left.length || draft !== was) this.keeps.draft.set(draft);
    // (The kept file is not emptied here and written again below: between the two the
    // disk held nothing, and where the second write was one the app dropped, a mod
    // saved in that time forgot the message's name. Written once, when the ledger has
    // what was left: at the end.)
    this.opening = true;
    // (A kept "!" line: the mark beside the field, the field without it: `text`.)
    this.bang = draft.startsWith('!');
    this.input = TextareaState.new({
      placeholder: 'Ask Claude…',
      value: this.bang ? draft.slice(1) : draft,
    });
    this.input.set_auto_grow(1, MAX_ROWS);
    // (A field made with a text has its cursor at the text's start: a key typed on the
    // pane, or a quote, would go in before the draft.)
    if (draft) this.setRange({ start: draft.length, end: draft.length });
    this.typed = [draft, draft];
    // (What the draft is, before any key: a "!" line that was kept shows as one at once.)
    this.mode = modeOf(draft);
    // (`person`: the field's own word of a change: his, not one the pane made.)
    this.input.on('change', (_e, cx) => this.changed(cx, { person: true }));
    this.input.on('submit', (e, cx) => {
      // Not the repeat of an Enter that is still down: one that went down elsewhere and
      // brought the keyboard here (it picked an earlier prompt, answered a card with a
      // draft in the box), or the box's own, which completed a list's row or sent a
      // message that came back. Its repeat sent what was only put in the box, or was the
      // next card's "no" (asks.js `repeat`). The line break it wrote is taken out; with
      // Shift it is a line break, held or not.
      const chord = e?.shift ? 'shift' : '';
      // The pane hears no other word of the box's Enter going down. It may still be down
      // when something takes the keyboard from the box (a card, a question, a list): its
      // repeats are no answer there. With Shift too.
      if (!this.v.asks.goesDown('enter', { sure: false, chord })) return e?.shift ? undefined : this.repeated(cx);
      if (!e?.shift) cx.spawn(async cx => this.submit(cx, { person: true, enter: true }));
    });
    // The box says when the keyboard is in it, and its edge shows it. While the prompt
    // search stands in for it, it is not on screen.
    this.v.keyboard.field(this.input, {
      place: 'box',
      drawn: () => !this.search,
      took: cx => cx.notify(),
      lost: cx => cx.notify(),
    });
    this.input.on('paste_other', (_e, cx) =>
      cx.spawn(async cx => this.paste(cx, undefined))
    );
    bindKeys(cx);
    this.keepUp(up);
    this.leftUp(up, left.length || held.length ? this.takeLeft([...held, ...left], cx) : null);
    this.sayTokens();
    this.opening = false;
    if (kept.length) this.keepSending(true);
  }

  // From Enter until the daemon says it has the message, the message is nowhere but in
  // this pane's memory: the box was cleared, and the empty box is the draft a second
  // later. Over a link that hangs that lasts most of a minute, and an app that quits or
  // a mod that is saved meanwhile would take the message along. So it is written beside
  // the draft for that time: `kept` is this message's entry, null takes it out again.
  keepUnsent(id, kept) {
    if (checking()) return;
    this.beside ??= new Map();
    if (kept) this.beside.set(id, kept);
    else this.beside.delete(id);
    this.keepSending();
  }

  // The file beside the draft: what the box itself holds out (`beside`), and of the
  // session's ledger the messages nothing has settled (transport.js `unsettled`): one
  // of the box still on its way, and one whose send got no answer and whose words are
  // in the box again, kept for its name (`drafted`: the pane after this one takes its
  // name and says so, and never its words: `init`, `takeLeft`), with where its copy
  // stands in the draft while it has a mark (`at`, `end`), whether it was a "!" line
  // (`line`) and whether the log had shown it (`shown`).
  // The session calls this whenever its ledger changed: nobody else keeps it in step.
  // The file is the conversation's, and written for all its panes by one writer
  // (kept.js `sendingOf`), only where it changed. `anyway`: the file may hold what a
  // pane before this one wrote.
  keepSending(anyway = false) {
    if (checking() || this.opening) return;
    this.onWay.write(anyway);
  }

  // What this box holds out, as that file has it.
  entries() {
    let marks = null; // (taken once for all of them: `placed`)
    return [
      ...(this.beside?.values() ?? []),
      ...this.session.unsettled().map(m => {
        const mark = m.box ? this.copyOf(m.uuid, (marks ??= this.placed())) : null;
        return {
          text: m.text,
          uuid: m.uuid,
          files: m.attached,
          ...(m.box ? { drafted: true } : {}),
          ...(mark ? { at: mark.at, end: mark.end } : {}),
          ...(m.line ? { line: true } : {}),
          ...(m.up ? { up: true } : {}),
          ...(m.log === 'shown' ? { shown: true } : {}),
        };
      }),
    ];
  }

  // The one writer of that file, for all the panes of the conversation.
  get onWay() {
    return sendingOf(this.v.slot);
  }

  // The mark of a message's copy in the box as it stands now, null where it has none.
  copyOf(uuid, marks = null) {
    if (!uuid || !this.marks.copies.length) return null;
    return (marks ?? this.placed()).copyOf(uuid);
  }

  // The box's marks, of the text the box holds now: a change of it that the field has
  // not reported yet is the person's, and is read here before anyone asks. Whoever asks
  // of several messages takes them once: each asking of the field's text copies it out
  // of the kit.
  placed() {
    if (this.input) this.marksTo(this.text(), true);
    return this.marks;
  }

  // Where the messages the log gave back end in the box's text as it stands now, while
  // they stand at its start as they came; 0: none do (`above`).
  get cameEnd() {
    return this.placed().came;
  }

  // Where each paste that is under way goes in: { start, end } in the box's text (`paste`).
  get landing() {
    return this.marks.landing;
  }

  // The marks, brought to a text whose change nobody said (the person's keys: `own`; a
  // text the pane put in the box's place). A copy whose mark came back with the text
  // as it was before his change took it (his undo) is in the box again.
  // (Not one whose message is over: boxmarks.js `lapse`.)
  marksTo(now, own) {
    this.lapseMarks();
    // (The cursor, where the box holds this text and the change was his: it says where
    // his key ended. The end of what is selected: an undo leaves what it brought back
    // selected, seen live, and by where that begins "foo " back in front of "foo" was
    // read as put in behind it: a paste keyed inside the second landed in the first.)
    const caret = own && now === this.text() ? (this.range()?.end ?? null) : null;
    for (const m of this.marks.read(now, own, caret)) this.session.inBox(m);
  }

  lapseMarks() {
    this.marks.lapse(uuid => {
      const out = this.session.sent.get(uuid);
      return !out || (Boolean(out.log) && out.box !== true);
    });
  }

  // …and across a change whose maker says it (`e`: one splice of the text the marks are
  // of, boxmarks.js): who makes the change says the change, and nothing is read from the
  // two texts. Read so, a paste that begins as the text at its place does (a log that
  // begins with "!" keyed into the empty box, and a "!" typed before the read answered)
  // was a change behind the characters the two share: the paste was folded without
  // them, and they stood in front of its token as typed (a shell line). Answers `e` for
  // the count of the pastes (`pastesNow`); null where there is none: that change is
  // read, as one nobody said. (A splice that makes `now` of the marks' text, by whoever
  // says it: `changed` takes none that does not make the box's text of the text before,
  // `put` and `setText` bring the marks there first, `picked` asks of its own.)
  marksBy(e, now, own) {
    if (!e) return null;
    this.lapseMarks();
    for (const m of this.marks.across(e, { own, read: true, now })) this.session.inBox(m);
    return e;
  }

  // Whether the box has a message: its words stand in the box as the marks say it
  // (11H4; there were seven places that said so, and they disagreed: boxmarks.js
  // `holds` is the one, with the box's words that are no message's copy written out,
  // `unmarked`); one without words, while a file of its own is attached. `m`:
  // { uuid, text } with its files as the ledger has them (`attached`) or as the log
  // does (`images`, `files`).
  // Whoever asks of several messages gives the words and the marks, taken once.
  has(m, rest = null, marks = null) {
    if (m.text) {
      const placed = marks ?? this.placed();
      return placed.holds(m, rest ?? (() => this.unmarked(placed)));
    }
    const places = placesOf(m);
    return this.files.some(f => places.has(f.path));
  }

  // Whether a message's words are to be seen in the box, for a line over the box that
  // speaks of them and stays while they are there, typed at or not. So it is not `has`
  // (whose the lines are): the copy, or the words anywhere in what the box says; of a
  // message without words, as `has` says it: a file of its own is attached (any file
  // counted, and the line stood over another message's).
  shown(m) {
    if (!m.text) return this.has(m);
    if (this.copyOf(m.uuid)) return true;
    // (The box as it shows first: every key throws what `said()` remembers away, and
    // with a line standing over a message whose mark is gone each key wrote all the
    // box's pastes out again.)
    if (this.text().includes(m.text)) return true;
    const said = this.said();
    const { holds } = this.saidOf;
    if (!holds.has(m.text)) holds.set(m.text, said.includes(m.text));
    return holds.get(m.text);
  }

  // The box's words that are no named message's copy, as they go out (what was pasted
  // into them written out). (`marks`, `pastes`: of a draft that is in no box yet.)
  unmarked(marks = this.placed(), pastes = this.pastes) {
    return expandPastes(marks.rest, pastes).trimEnd();
  }

  // Whether the box is a message's words and nothing else: that is its copy, whoever
  // made it so (a pane before that kept no mark, or the person, who typed at it and
  // made it as it was again).
  alone(out) {
    return Boolean(out.text) && this.said().trimEnd() === out.text;
  }

  // The lines of the box that are a message's copy, for what takes them out when the
  // message arrived after all (`settleUnsent`, `cutCopy`): those of its mark; or all
  // of the box, where that is its copy with no mark (`alone`). null: it has none. (Not
  // `has`: words of his own that hold the message's are not taken out of his box.)
  copyLines(out) {
    return this.copyOf(out.uuid) ?? (this.alone(out) ? { at: 0, end: this.text().length } : null);
  }

  // A message the box had again, and no longer has (the person changed its words, sent
  // them, or took its file off): the pane after this one has nothing that is this
  // message. Asked when the draft was just kept, and before anyone asks the ledger
  // whether a box has a message (`settleUnsent`, `takeReturned`): at every frame and
  // every read of the log. So what it last judged is remembered (the text, the files,
  // which messages the ledger has in the box), and nothing is asked again while those
  // stand: for a message with no mark the whole box was written out and searched each
  // time.
  leftBox() {
    const boxed = [];
    for (const m of this.session.sent.values()) if (m.box === true) boxed.push(m);
    if (!boxed.length) return void (this.judged = null);
    const text = this.text();
    const names = list => list.map(m => m.uuid).join(' ');
    const was = this.judged;
    if (was && was.text === text && was.files === this.files && was.names === names(boxed)) return;
    this.marksTo(text, true);
    let rest = null;
    const words = () => (rest ??= this.unmarked(this.marks));
    const stay = boxed.filter(m => this.has(m, words, this.marks));
    for (const m of boxed) if (!stay.includes(m)) this.session.outOfBox(m.uuid);
    this.judged = { text, files: this.files, names: names(stay), stays: new Set() };
  }

  // The copies a pane before this one had marked in the draft it kept (`at`, `end` in
  // what it left: `entries`), where the draft still has them so: the two files are
  // written at different moments. Read by both starts (`init`, `late`): the one that
  // did not read them had the copy of a message that arrived stay under a line of his.
  keptCopies(left, draft, pastes) {
    return left
      .filter(
        m =>
          m.drafted &&
          m.uuid &&
          Number.isInteger(m.at) &&
          Number.isInteger(m.end) &&
          ownLines(draft, m.at, m.end) &&
          expandPastes(draft.slice(m.at, m.end), pastes) === m.text
      )
      .map(m => ({ uuid: m.uuid, at: m.at, end: m.end }))
      .sort((a, b) => a.at - b.at);
  }

  // Of what was left, the messages kept for their name alone whose words a draft holds,
  // as `has` says it: by the marks of that draft (`marks`: the box's at a start, those
  // of a draft that is in no box yet in `late`), with `pastes` behind its tokens. (One
  // without words is kept only while its file is attached, and that comes with it.)
  draftedIn(left, marks, pastes) {
    const drafted = left.filter(m => m.drafted);
    if (!drafted.length) return [];
    let rest = null;
    const words = () => (rest ??= this.unmarked(marks, pastes));
    return drafted.filter(m => !m.text || marks.holds(m, words));
  }

  // What a pane before this one left there: [{ text, uuid?, files: [{ path, there?, show? }] }].
  // (`card`: no message, but words the box gave to a card as its answer: asks.js `wordsUsed`.
  // `drafted`: a message whose words are in the kept draft already: `keepSending`.)
  leftUnsent(found = this.keeps.sending.get()) {
    if (checking()) return [];
    try {
      const left = JSON.parse(found ?? '[]');
      if (!Array.isArray(left)) return [];
      // (The file is data: an entry whose `files`, `pastes` or `copies` is no list, or a
      // file whose path is no text, made every start of the pane throw, and only a pane
      // that started writes the file again.)
      const whole = n => Number.isInteger(n) && n >= 0;
      return left
        .filter(m => m && typeof m.text === 'string')
        .map(m => ({
          ...m,
          files: Array.isArray(m.files)
            ? m.files.filter(f => f && typeof f === 'object' && (f.path == null || typeof f.path === 'string'))
            : [],
          pastes: Array.isArray(m.pastes) ? m.pastes.filter(p => Array.isArray(p)) : undefined,
          copies: Array.isArray(m.copies)
            ? m.copies.filter(c => c && typeof c === 'object' && whole(c.at) && whole(c.end))
            : undefined,
        }));
    } catch {
      return [];
    }
  }

  // The pane started with nothing kept (no read of its files was answered in time:
  // kept.js `opened`), and an answer came after all. `found`: what was kept then
  // ({ draft, pastes, sending }). Where the box is still empty it is as at a start:
  // the draft, and above it the messages that were on their way. Where the person has
  // typed since, the box is theirs: the draft that was kept gives way to it, but a
  // message that was on its way is in no other place. It stays in its file beside the
  // pane's own (under a name no send has), a line says so, and it comes to the box
  // when that is empty. So does the kept draft then (`draft`: no message that was being
  // sent): the pane's clock writes what was typed over its file a second later, and it
  // was in no other place either. With what was pasted into it written out: the box
  // has pastes of its own by now.
  late(found, cx) {
    const kept = this.onWay.take(this.leftUnsent(found.sending));
    const sent = kept.filter(m => !m.drafted);
    const empty = !this.text();
    let pasted = new Map();
    try {
      pasted = new Map(JSON.parse(found.pastes ?? '[]'));
    } catch {
      // (As it stands: its tokens say that something was pasted there.)
    }
    // (A message kept for its name alone goes with the kept draft that holds its words,
    // and is known to the pane when that is in the box: `takeAside`. The copies the
    // pane before had marked in that draft go into the box with it, as at a start:
    // `withAbove`.)
    const draft = found.draft ?? '';
    const copies = this.keptCopies(kept, draft, pasted);
    const held = this.draftedIn(kept, new BoxMarks(draft, copies), pasted);
    // (As it was kept, its pastes behind their tokens: when it comes to the box that is
    // empty, and they are the box's then (`restored`). Written out it began as a shell
    // line where its first line was the token of a paste that begins with "!", and went
    // into the box as one token of all of it, its copies without a mark.)
    const left = [
      ...held,
      ...sent,
      ...(!empty && draft ? [{ text: draft, pastes: [...pasted], draft: true, copies }] : []),
    ];
    if (empty && draft) {
      // The box is empty, and so has no pastes of its own (a paste goes with its token:
      // `pastesNow`): the kept ones are the box's, behind the kept draft's tokens. What
      // the box folds next is numbered past them, and they are kept again at once.
      this.above([{ text: draft, pastes: pasted, copies }], cx);
    }
    // (Nothing but a message kept for its name whose words that draft no longer holds:
    // it is over, and its file with it.)
    if (!left.length) return void (kept.length && this.keepSending(true));
    left.forEach((message, i) => this.keepUnsent(`late-${i}`, message));
    this.aside = left;
    if (empty) return this.takeAside(cx);
    this.v.errorWhile(
      sent.length
        ? 'A message was on its way when the pane closed. It is kept, and comes back when the box is empty.'
        : 'The draft that was kept for this conversation comes back when the box is empty.',
      () => Boolean(this.aside)
    );
  }

  // The box is empty (or was, when the files answered): what waited aside is the draft
  // now, above what is there, and said as at a start.
  takeAside(cx) {
    const left = this.aside;
    if (!left) return;
    this.aside = null;
    // The draft at once (`above`), then out of the other file: never in neither.
    // (But for one whose words the draft holds already: `drafted`.)
    const [words, up] = this.leftPlaced(
      left.filter(m => !m.drafted),
      this.free()
    );
    if (words.length) this.above(words, cx);
    this.keepUp(up);
    left.forEach((_, i) => this.keepUnsent(`late-${i}`, null));
    this.leftUp(
      up,
      this.takeLeft(
        left.filter(m => !up.includes(m)),
        cx
      )
    );
    this.sayTokens();
  }

  // Of what a pane that closed left on its way, what lands in the box and the commands
  // that do not (`commandsPlaced`). `free`: the box holds nothing. A command that lands
  // stands as it was typed (`typedSo`: its `pastes`).
  leftPlaced(left, free) {
    // (A line that waited to be typed in a terminal, where it is all there is: as he
    // typed it, for his Enter to run again. With anything else it is words above,
    // as a message that comes back, and the line that says so names it: `takeLeft`.)
    if (free && left.length === 1 && left[0].terminal) return [[{ ...left[0], pastes: [] }], []];
    const known = this.named();
    // (One a pane before kept for ↑ is for ↑ again, a "!" line too: `up`.)
    const commands = left.filter(m => m.up || commandLeft(m, known));
    const rest = left.filter(m => !commands.includes(m));
    const { lone, up } = this.commandsPlaced(commands, free && !rest.length);
    return [left.filter(m => !up.includes(m)).map(m => (m === lone ? { ...m, pastes: [] } : m)), up];
  }

  // Those are on the session's ledger from here on, as ones in no box that are kept for
  // ↑ (transport.js `found`, `up`): kept on beside the draft by that, for the pane
  // after this one, and sent again they are the same message. Before their own files
  // go (`takeAside`): never in neither.
  keepUp(up) {
    for (const m of up)
      this.session.found({
        uuid: m.uuid,
        text: m.text,
        images: [],
        files: [],
        attached: m.files ?? [],
        line: Boolean(m.line),
        shown: Boolean(m.shown),
        up: true,
      });
  }

  // …and what is said of them: nobody knows whether they arrived, and the box does not
  // show them. `said`: the line `takeLeft` just said of the others, which stays too.
  // For as long as the box holds something else and the log has not spoken of them
  // (it stood on under the message's own row), nor were they sent again.
  leftUp(up, said) {
    const unsure = up.filter(m => !m.shown);
    if (!unsure.length) return;
    const one = unsure.length === 1;
    const named = unsure.map(m => `"${oneLine(m.text, 80)}"`);
    const lines = unsure.filter(m => m.line).length;
    const came = !lines ? 'arrived' : lines === unsure.length ? 'run' : 'arrived or run';
    const did = !lines ? 'arrived' : lines === unsure.length ? 'ran' : 'arrived or ran';
    // (One a pane before had kept for ↑ was on no way when that pane closed: its send
    // had got no answer, or a pane before that one left it.)
    const how = unsure.every(m => m.up)
      ? `${one ? 'was' : 'were'} sent, and nothing said that ${one ? 'it' : 'they'} ${did}`
      : `${one ? 'was on its way' : 'were on their way'} when the pane closed, and may or may not have ${came}`;
    const line = `${one ? named[0] : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`} ${how}: look above. ${
      one ? 'It is' : 'They are'
    } kept: ↑ in an empty box brings ${one ? 'it' : 'them'} back.`;
    const open = () => unsure.some(m => this.session.sent.get(m.uuid)?.open);
    // (Each half for as long as it holds: main.js `errorOf`.)
    this.v.errorOf([...(said ? [[said.text, said.stays]] : []), [line, () => !this.free() && open()]]);
  }

  // Nobody knows whether they arrived. Their files are attached again; sent again as they
  // are, they go under the same name (uuid), so a daemon that has one takes no second;
  // and when the log shows one, its copy leaves the box (`settleUnsent`). (A draft that
  // waited beside them was never on its way: nothing is said of it.)
  // Answers the line it said ({ text, stays }), null where it said none.
  takeLeft(all, cx) {
    const left = all.filter(m => !m.draft);
    if (!left.length) return null;
    for (const message of left)
      for (const file of message.files ?? [])
        if (file.there) this.reattach(file);
        else this.attach(file.path, cx);
    // Each is on the session's ledger from here on, as one whose send got no answer and
    // whose words the box holds: kept on beside the draft by that (`keepSending`), so
    // the pane after this one finds what this one found, however it was left.
    for (const m of left) {
      const there = picture => (m.files ?? []).filter(f => Boolean(f.picture) === picture).map(f => f.there);
      this.session.found({
        uuid: m.uuid,
        text: m.text,
        images: there(true),
        files: there(false),
        attached: m.files ?? [],
        line: Boolean(m.line),
        shown: Boolean(m.shown),
      });
    }
    // (Nothing is said of one the log had shown: it arrived, and its copy goes.)
    const unsure = left.filter(m => !m.shown);
    if (!unsure.length) return null;
    // For as long as the words of one are to be seen in the box (or the file of one
    // without words is attached: `shown`), and the log has not spoken of it.
    const there = m => {
      const out = m.uuid ? this.session.sent.get(m.uuid) : null;
      if (out?.log) return false;
      return this.shown(out ?? { text: m.text, attached: m.files ?? [] });
    };
    // (One whose words the draft held already was never taken out of a box by a pane
    // that closed: its send had failed, here or in a pane that still runs. No pane
    // closed over it, and nothing is "back".)
    // (A "!" line runs, it does not arrive; and where the box is no "!" line now (the
    // line stands behind a token above a kept draft, or inside one), Enter says its
    // words to Claude: said, since nothing else in the box shows it.)
    // (A line that waited to be typed in a terminal's prompt, `toTerminal`: it was
    // sent nowhere, and nothing above shows it. Said by itself, behind what is said
    // of the rest, and by its words: it may stand in the box as a token.)
    const waited = unsure.filter(m => m.terminal);
    const sent = unsure.filter(m => !m.terminal);
    const lines = sent.length > 0 && sent.every(m => m.line);
    const [came, again] = lines ? ['ran', 'running it again'] : ['arrived', 'sending it again'];
    // (Where the pane made a token of what he typed, that is what is said: `tokenNote`.)
    const note = this.tokenNote();
    // (…and where what stood in the box is under them now: `underNote`.)
    const under = this.underNote();
    const asWords = `${
      note
        ? ` ${note.text}`
        : lines && modeOf(this.text()) !== 'bash'
          ? ' Enter here says it to Claude as words, not as a shell command.'
          : ''
    }${under ? ` ${under.text}` : ''}`;
    const ofSent = !sent.length
      ? ''
      : sent.every(m => m.card)
        ? 'Back in the box: the pane closed while these words were your answer to a question of Claude Code. They may or may not have arrived: look above before sending them again.'
        : sent.every(m => m.drafted)
          ? `Still in the box: this was sent, and nothing said that it ${came}. Look above before ${again}.${asWords}`
          : `Back in the box: the pane closed while this was being sent. It may or may not have ${lines ? 'run' : 'arrived'}: look above before ${again}.${asWords}`;
    const ofWaited = !waited.length
      ? ''
      : `${sent.length ? 'And back' : 'Back'} in the box: the pane closed while this line waited to be typed in a terminal: ${waited.map(m => oneLine(m.text, 80)).join(', ')}. Look there before you run it again.${sent.length ? '' : asWords}`;
    const said = {
      text: [ofSent, ofWaited].filter(Boolean).join(' '),
      stays: () => unsure.some(there) || Boolean(note?.stays()) || Boolean(under?.stays()),
    };
    this.v.errorWhile(said.text, said.stays);
    return said;
  }

  // A file that is on Claude's machine already (it went with a message that came back):
  // attached as it is, with nothing to copy.
  reattach({ there, path: said = there, picture = isPicture(there), show = null }) {
    // (The chip shows a file's name, and Enter names `there` to Claude Code. A kept
    // entry says both, `path` here and `there` on Claude's machine: the same name, or
    // the upload's own for it, "…-<its name>" (transport.js `upload`). An entry whose
    // `there` is a file of another name is shown by that name.)
    const own = baseName(String(said));
    const far = baseName(String(there));
    // (Behind the stamp's "-" stands the whole name; of a name too long for that, its
    // end: asked by 100 characters of it, no name over 100 was the upload's own.)
    const named = uploadName(own);
    const path = far === own || far === named || far.endsWith(`-${named}`) ? said : there;
    if (!there || this.files.some(f => f.path === path)) return;
    const file = { id: (pictures += 1), path, name: baseName(path), picture, show, error: null };
    file.there = Promise.resolve(there);
    this.files = [...this.files, file];
  }

  get session() {
    return this.v.session;
  }

  // What outlives the box: its draft, what was pasted into it, a message on its way
  // (kept.js), by the conversation's name.
  get keeps() {
    return kept.of(this.v.slot);
  }

  focus() {
    (this.search?.input ?? this.input).focus();
  }

  // A key that types (keyboard.js `types`), pressed where the pane takes no typing (the
  // pane itself, a card, the folder question): it is meant for the field in use, and
  // the keyboard goes there with it. That is the box, or the prompt search's field while
  // it stands in for the box: the draft under it is not what the person sees. False for
  // a key that types nothing.
  type(e, cx) {
    if (!types(e)) return false;
    cx.stop_propagation();
    this.focus();
    const at = this.search ? null : this.range();
    (this.search?.input ?? this.input).replace(e.key_char);
    // (His own key, as the field's word of a change is: `person`. The field says its
    // change after this call, of a text that is read already: said without it here,
    // nothing told the cards that he typed, asks.js `typed`.)
    this.changed(cx, { person: true, said: at && { at: at.start, del: at.end - at.start, ins: e.key_char } });
    // (The search's field need not say that a call put a text there: its list is drawn
    // again for it from here.)
    if (this.search) cx.notify();
    return true;
  }

  // The box's text. A shell line's "!" is no character of the field: typed first, it
  // is taken out of it and stands as the mark beside it (`bang`, `swallow`), as in
  // Claude Code's own box; here it is the text's first character all the same, and
  // everything that reads the box goes by this (`modeOf`, commands.js `reads`, the
  // marks, the kept draft), and the cursor by `range`. The field alone is read and set
  // here below, and where a text goes into it: at its cursor (`type`, `newline`,
  // `pasted`), or at a place the pane names (`insert`, the one door for that: `put`,
  // `land`). What that made of the text is read by `changed`.
  text() {
    return (this.bang ? '!' : '') + this.input.value();
  }

  // The cursor, or what is selected, in that text: one further on than the field says
  // where the mark stands.
  range() {
    const at = this.input.selected_range();
    const by = this.bang ? 1 : 0;
    return at ? { start: at.start + by, end: at.end + by } : at;
  }

  setRange(range) {
    const by = this.bang ? 1 : 0;
    this.input.set_selected_range({ start: Math.max(0, range.start - by), end: Math.max(0, range.end - by) });
  }

  // That text, set: its "!" goes to the mark.
  setValue(text) {
    this.bang = text.startsWith('!');
    this.input.set_value(this.bang ? text.slice(1) : text);
  }

  // A "!" that came into the field as its first character (typed, pasted, put there)
  // while the box was no shell line: it is the mark from here on. (Asked before
  // anything reads a change: `changed`. The text is the same before and after.)
  swallow() {
    const raw = this.input.value();
    if (this.bang || !raw.startsWith('!')) return;
    const at = this.input.selected_range();
    this.bang = true;
    this.input.set_value(raw.slice(1));
    if (at) this.input.set_selected_range({ start: Math.max(0, at.start - 1), end: Math.max(0, at.end - 1) });
  }

  // The other way, for a change the pane itself makes before the "!" (`insert`: words
  // that go in at the text's very start, where the field has no place while the "!" is
  // its mark): a character of the field again, the text and the cursor in it the same.
  // The next `changed` takes it out again where it still stands first.
  unmark() {
    if (!this.bang) return;
    const at = this.range();
    this.bang = false;
    this.input.set_value(`!${this.input.value()}`);
    if (at) this.setRange(at);
  }

  // A text into the field in place of `range` of the box's text, as one step of the
  // field's own undo: the one door for a text that goes in at a place the pane names
  // (`put`, `land`). At the text's very start a shell line's "!" is a character again
  // first (`unmark`): put in behind the mark, the words stood in the shell line and
  // Enter ran them. Its caller reads the change (`changed`).
  insert(range, text) {
    if (range.start === 0) this.unmark();
    this.setRange(range);
    this.input.replace(text);
  }

  // A shell line with no command: the mark and nothing but blanks behind it. Nothing
  // to send (`submitText`, the send button). (By the mark, not by the text: " !" with
  // a blank before it is words, and goes to Claude.)
  bare() {
    return this.bang && !this.input.value().trim();
  }

  // The words that go with a card's "no" (Esc, its button, its digit; asks.js `answer`):
  // what Enter here would give the card (commands.js `cardTakes`), written out. '' where
  // Enter would do another thing with the box: a "/" line, a shell line, earlier prompts
  // being looked through (the draft is under the search, not what he looks at). The "no"
  // then goes without words, and the box stays exactly as it is.
  forNo() {
    if (this.search) return '';
    const said = this.said();
    return cardTakes(this.text(), said) ? said : '';
  }

  // Backspace, or Esc, in a shell line with nothing typed: a box for words again.
  // (Backspace is bound only while that holds: `render`, CONTEXTS.bang.)
  unbang(cx) {
    if (!this.bang || this.input.value()) return false;
    this.bang = false;
    this.changed(cx, { person: true, said: { at: 0, del: 1, ins: '' } });
    cx.notify();
    return true;
  }

  // That Backspace as it is bound. The binding is the last frame's: one that comes by
  // with something typed since deletes what the field would have (what is selected,
  // or the character before the cursor). (Handing the key on to the field from an
  // action's handler is no way: the app takes an action nobody took for a command of
  // its own, and says it knows none by that name.)
  backBang(cx) {
    if (this.unbang(cx) || !this.bang) return;
    const at = this.input.selected_range();
    if (!at) return;
    let { start } = at;
    if (start === at.end) {
      if (!start) return;
      start -= [...this.input.value().slice(0, start)].pop().length;
    }
    this.input.set_selected_range({ start, end: at.end });
    this.input.replace('');
    // (In the text's places: one further on than the field's, behind the mark.)
    this.changed(cx, { person: true, said: { at: start + 1, del: at.end - start, ins: '' } });
  }

  // The words in the box as they go out: what was folded away when it was pasted, in full.
  // (Remembered against the box's text and what is folded out of it: the lines over the
  // box ask at every key and at every read of the log, of each message they speak of.)
  said() {
    const text = this.text();
    const was = this.saidOf;
    const same =
      was?.text === text &&
      was.pastes.length === this.pastes.size &&
      was.pastes.every(([n, whole]) => this.pastes.get(n) === whole);
    if (!same)
      this.saidOf = { text, pastes: [...this.pastes], said: expandPastes(text, this.pastes), holds: new Map() };
    return this.saidOf.said;
  }

  // Words that went to Claude as a message, on their way back into the box by the pane's
  // own doing (a send that failed, a Stop, "Go back", a pane that closed): a message they
  // stay. Those that begin as a shell line or one of the pane's commands does were not
  // typed so (they stood in the box as a paste's token), and Enter on them written out
  // ran every line of a pasted log. They go in as such a token.
  // (Begin so as Enter reads the box, commands.js `reads` through `runsTyped`: words
  // with a blank before their "!" or their "/" went as words, and would again: shown as
  // they are. What they begin as is asked, not what Enter would do with them alone: a
  // lone "!" is nothing to Enter, and above a draft it makes a shell line of the draft.)
  // (Here: words nobody knows to have been typed so, put in a box of their own: "Go
  // back", an earlier prompt. What comes back above the box's words: `withAbove`.)
  asMessage(text) {
    return runsTyped(text) ? this.fold(text) : text;
  }

  // A line over the box is asked at every frame whether it still holds (main.js
  // `lineNow`). One whose answer is read out of the box's text looks at that text anew
  // only when it is another, or the log has gone on: between the two, the comparison.
  byText(holds) {
    let text = null;
    let seq = null;
    let held = false;
    return () => {
      const now = this.text();
      const at = this.session.state.seq;
      if (now !== text || at !== seq) {
        text = now;
        seq = at;
        held = Boolean(holds(now));
      }
      return held;
    };
  }

  // What is said of words the person typed that stand in the box as a paste's token
  // (`withAbove`: they begin as a shell line or a command, and something stands under
  // them): he pasted nothing, and Enter does another thing with them than when he
  // typed them. Said once, by whoever put them there, for as long as the token stands;
  // null where there is none.
  tokenNote() {
    const made = this.tokened.splice(0);
    if (!made.length) return null;
    const shell = made.some(m => m.begins === 'shell');
    return {
      text: shell
        ? 'What you typed with "!" stands in the box as a paste\'s token: Enter here says it to Claude as words, not as a shell command.'
        : `"${made[0].name}" stands in the box as a paste's token: Enter here says it to Claude as words, not as the command.`,
      stays: this.byText(text => made.some(m => text.includes(m.token))),
    };
  }

  // The other way round: what he typed as a shell line or a command (or the name of
  // one, its list drawn) stands under words that came back above it (`withAbove`). The
  // box is words now: the "!" is a character of its second line, the mark is gone, no
  // list is drawn, and Enter says all of it to Claude ("!make test" typed, a Stop gave
  // a queued message back: "fix the bug⏎!make test" went to Claude, and nothing had
  // said so). Said once, for as long as his line stands under other words; null where
  // there is none.
  underNote() {
    const line = this.under;
    this.under = null;
    if (line === null) return null;
    return { text: TYPED_UNDER, stays: this.byText(text => text.includes(`\n${line}`) && !this.runs(text)) };
  }

  // Both, as main.js `errorOf` takes them ([[text, stays]]): what is said of the box's
  // words once words came back into it, by whoever says a line then.
  backNotes() {
    return [this.tokenNote(), this.underNote()].filter(Boolean).map(note => [note.text, note.stays]);
  }

  // …said: each for as long as it holds, BESIDE what the pane's line says already of
  // something that still holds. (A line that was not typed in a terminal: "Type it
  // there yourself (it is on the clipboard): /ship +bot", said while the conversation
  // is there. A message that Claude Code's end had refused came back to the box in
  // that moment, and the note about the box's words took the sentence's place before
  // a frame showed it: his line was on the clipboard, and nothing said so.) Each
  // sentence once, however many times it is owed.
  sayNotes(notes) {
    if (!notes.length) return;
    const had = this.v.lineNow();
    const parts = had?.stays ? [[had.text, had.stays], ...notes] : notes;
    const holding = () => parts.filter(([, stays]) => stays());
    let held = holding();
    const said = () => [...new Set(held.map(([text]) => (typeof text === 'function' ? text() : text)).filter(Boolean))];
    this.v.errorWhile(
      () => said().join(' '),
      () => (held = holding()).length > 0
    );
  }

  // …and where nobody else says a line (a kept draft that came back above the box's
  // words: nothing was sent, and nothing else is said of it).
  sayTokens() {
    this.sayNotes(this.backNotes());
  }

  // The words of a message of the conversation that "Go back" brings to the box (main.js
  // `doRewind`): a message again, unless its row says that it was a command the pane
  // sent as typed (`commandSaid`). `row`: null where the pane has none for it.
  asSent(text, row) {
    return row && commandSaid({ ...row, text }) ? text : this.asMessage(text);
  }

  // How many characters are missing from the box's words where they hold the log's cut
  // copy of a message (store.js `cutOut`); 0 for words that are whole. Counted once for
  // the words as they stand: the line that says so asks at every frame (main.js
  // `lineNow`) for as long as it is there, and the count walks every character of what
  // may be half a million.
  lacks() {
    const said = this.said();
    if (this.lacking?.said !== said) this.lacking = { said, lacks: cutOut(said) };
    return this.lacking.lacks;
  }

  // A text is folded out of the box under the next number: its token, which stands in
  // the box from the box's next text on (`fresh`), and is kept with it (`pastesNow`).
  fold(text, lines = text.split('\n').length) {
    this.pasteSeq += 1;
    this.pastes.set(this.pasteSeq, text);
    this.fresh.add(this.pasteSeq);
    return pasteToken(this.pasteSeq, lines);
  }

  // Texts from outside the box are about to stand in it beside what the pane folds now
  // (messages that come back): the fold is numbered past every token they hold, so that
  // none of theirs reads as the fold's.
  numberPast(texts) {
    for (const text of texts)
      this.pasteSeq = Math.max(this.pasteSeq, ...pasteTokens(text ?? '').map(t => t.n));
  }

  // The pastes of the box, counted anew for the text the box holds from now on: asked
  // at every change of it, the person's own (`own`) and each text the pane puts there.
  // Answers that text: `now`, or `now` with a token of the box's under another number.
  //
  // A paste is the box's while its token stands in the box. One whose token a change
  // took out is gone, from here and from its kept file: it stayed until the next send,
  // and any text with the same token that reached the box later went out with it filled
  // in (a quote of Claude's words, the suggested prompt, an earlier prompt): a key pasted
  // by mistake and deleted. Only an undo of that very change brings it back (`limbo`):
  // the person's next change, putting in what the last one took out, within a minute.
  // Any other token is words: one that comes with a text from outside, one typed by
  // hand, one an undo brings back later (Enter says so before it sends it: `submitText`).
  // Where such a token is the same as one of the box's own, the box's own takes a new
  // number: which of two is the paste is told by where each stands (the box's own in
  // what the change left as it was, or, just folded, in what the change put in).
  // And the box's marks are brought to that text here (boxmarks.js): every place that
  // rides the text is a place of `now` from here on. Where the pane made the change by
  // a splice of its own (`e`: boxmarks.js `above`, `cut`, from whoever made it:
  // `spliced`, `init`) they are there already, and what the splice kept of the text is
  // known. No change is read then: that is for a text nobody can say it of (the
  // person's keys, a text put in the box's place).
  pastesNow(now, own, e = null) {
    const before = this.counted ?? this.typed[1];
    const marks = this.marks;
    if (!e) this.marksTo(now, own);
    const limbo = this.limbo;
    const fresh = this.fresh;
    this.counted = null;
    this.limbo = null;
    this.fresh = new Set();
    const tokens = pasteTokens(now);
    // (No paste and no token: every plain key.)
    if (!this.pastes.size && !tokens.length) return now;
    const told = e !== null;
    // (A splice says what it took out and put in, too: the person's own, for an undo
    // of it, `limbo`.)
    const front = told
      ? {
          head: e.at,
          tail: now.length - e.at - e.ins.length,
          removed: own ? before.slice(e.at, e.at + e.del) : undefined,
          inserted: e.ins,
        }
      : changedSpan(before, now);
    const { removed, inserted } = front;
    // Whether a token stands wholly in what the change left as it was. The change is read
    // from both ends: what was put in or taken out often begins as the text after it does
    // (every token with "[Pasted text #"; a "[" typed before one), and read from the front
    // alone the beginning the two texts share ran into that next token, whose paste was
    // then deleted. One of the box's own stays when either reading leaves it whole; one
    // that came with the change (`came`) is whole in neither, or in one only: where the
    // same token stands in the box already, as words, one reading has it for the old one.
    const readings = told ? [front] : [front, changedSpan(before, now, true)];
    const whole = t => r => t.end <= r.head || t.at >= now.length - r.tail;
    const stays = t => readings.some(whole(t));
    const came = t => !readings.every(whole(t));
    let saved = fresh.size > 0;
    if (own && limbo && inserted === limbo.removed && Date.now() - limbo.at < LIMBO_MS)
      for (const [n, whole] of limbo.pastes) {
        const token = tokenOf(n, whole);
        if (this.pastes.has(n) || !tokens.some(t => !stays(t) && t.token === token)) continue;
        this.pastes.set(n, whole);
        fresh.add(n);
        saved = true;
      }
    this.pasteSeq = Math.max(this.pasteSeq, ...tokens.map(t => t.n));
    const gone = new Map();
    const twice = []; // the box's own tokens that stand beside one like them: [{ n, at, end }]
    for (const [n, whole] of [...this.pastes]) {
      // (Once for the paste, not once for each token: it counts the paste's lines.)
      const token = tokenOf(n, whole);
      const all = tokens.filter(t => t.token === token);
      const mine = all.find(fresh.has(n) ? came : stays);
      if (!mine) {
        gone.set(n, whole);
        this.pastes.delete(n);
      } else if (all.length > 1) twice.push({ n, at: mine.at, end: mine.end });
    }
    let text = now;
    // (From the text's end on: a place before it stays where it is.)
    for (const { n, at, end } of twice.sort((a, b) => b.at - a.at)) {
      const whole = this.pastes.get(n);
      this.pastes.delete(n);
      this.pasteSeq += 1;
      this.pastes.set(this.pasteSeq, whole);
      const token = tokenOf(this.pasteSeq, whole);
      text = text.slice(0, at) + token + text.slice(end);
      marks.renumbered(at, end, token);
    }
    if (gone.size && own) this.limbo = { removed, pastes: gone, at: Date.now() };
    if (saved || gone.size || twice.length) this.savePastes();
    return text;
  }

  empty() {
    return !this.text().trim() && !this.files.length;
  }

  // …and nothing is on its way into it: a paste that was keyed into the empty box and
  // is still being read lands where its key found the cursor. A "!" line or a command
  // that came back meanwhile stood as typed, and the paste landed behind it on its
  // line: "!make test" and a pasted error ran in a shell as one.
  free() {
    return this.empty() && !this.pasting;
  }

  // -- what follows the text ------------------------------------------------------------------

  // What a change put in is what is selected now: the text around the selection is the
  // text before around what the change took (asked of the selection, not of where two
  // texts that share letters differ; an undo of a key over a selection takes the key).
  // And what is selected is no longer than what the change put in (`put` characters, as
  // the two texts say it), but for what an undo takes, which may be the first or the
  // last letters of what it brings back: one character, a key ("f" typed over all his
  // lines, which begin with "fix"; a letter more; two undos); more than one where the
  // box holds the very text his last cut left (`cutFrom`: "thanks" pasted over all
  // his lines, which end with it). Any other selection that covers more than came in
  // is no undo: "ab", fourteen lines came in behind it and all of the box stood
  // selected (whatever leaves the field so: a drop, an input method), and by the
  // selection that was "ab" taken and everything put in: five thousand lines stood in
  // the box unfolded. (Nothing the pane lands itself arrives selected: `land` and
  // `pasted` say their change, and leave a bare cursor where it is read.)
  cameSelected(was, text, put) {
    const at = this.range();
    if (!at || at.end === at.start) return false;
    const took = was.length - at.start - (text.length - at.end);
    if (took < 0) return false;
    if (at.end - at.start > put + Math.min(1, took) && text !== this.cutFrom) return false;
    return was.startsWith(text.slice(0, at.start)) && was.endsWith(text.slice(at.end));
  }

  // `said`: the change, where the pane made it itself: one splice of the text the box
  // held ({ at, del, ins }: `marksBy`). What it put in is its `ins`, whole: not what the
  // two texts differ by (`land`, `pasted`, `type`, `newline`, `unbang`, `backBang`).
  changed(cx, { person = false, said = null } = {}) {
    this.swallow();
    const text = this.text();
    const was = this.typed[1];
    this.lineWas = null;
    const rewritten = person && text === this.typed[1];
    if (text !== this.typed[1]) {
      this.rewrote = false;
      const told = said && applied(this.typed[1], said) === text ? said : null;
      // The repeat of a digit that is still down since it answered a card writes nothing
      // (asks.js `heldDigit`): the box is as it was before it.
      const one = !told ? insertedChunk(this.typed[1], text) : told.ins ? { at: told.at, text: told.ins } : null;
      // (His own change, and no line break of Enter's: asks.js `typed`. Asked of the
      // one reading of the change: the text is read against the last once per key.)
      if (person && one?.text !== '\n') this.v.asks.typed();
      if (one?.text.length === 1 && this.v.asks.heldDigit(one.text))
        return this.place(this.typed[1], cx, one.at);
      // While the Quote button is offered, the first text typed comes after the quote.
      if (this.v.quote.typing(this.typed[1], text, cx)) return;
      // (What his cut left: `cameSelected`. A key takes one character at most. By any
      // door: a paste the pane lands over what he selected, `pasted` and `land`, says
      // its change and is no change of the field's, and is his cut all the same. Kept
      // for the field's own changes alone, a word pasted over all his lines, a key and
      // two undos left them a paste's token.)
      if (text.length < was.length - 1) this.cutFrom = was;
      // A long text that arrived in one step (a paste) is folded into a token.
      // (Not the text the box held before his last change, coming back: his undo of
      // that change, or the same words pasted back. They stand as they stood, and a
      // paste among them is behind its token again, `pastesNow`. Folded, fourteen lines
      // he had typed by hand, all deleted and undone, were a token he could not read or
      // edit; and with a pasted log among them, one new paste whose words held the old
      // one's token and nothing behind it: Claude was sent "[Pasted text #1 +15 lines]"
      // for the log. And what a change took out with a paste in it, put in again at
      // another place, `limbo`: lines cut and pasted further up. And a text that arrives
      // SELECTED, from however far back: the field puts the selection back with what an
      // undo brings back, and leaves a bare cursor behind a paste (seen in the app).)
      const chunk = one;
      const back =
        chunk !== null &&
        (text === this.typed[0] ||
          (this.limbo !== null && chunk.text === this.limbo.removed) ||
          (!told && this.cameSelected(was, text, chunk.text.length)));
      const lines = chunk && !back ? foldable(chunk.text) : 0;
      if (lines) {
        const token = this.fold(chunk.text, lines);
        const next =
          text.slice(0, chunk.at) + token + text.slice(chunk.at + chunk.text.length);
        const at = chunk.at + token.length;
        // (One change of the person's for the count of pastes: the paste, as its token.)
        const held = this.pastesNow(next, true, this.marksBy(told && { ...told, ins: token }, next, true));
        return this.place(held, cx, shifted(next, held, at));
      }
      // What the change did to the box's pastes: a token that went takes its paste
      // along, one that came is words (`pastesNow`).
      const held = this.pastesNow(text, true, this.marksBy(told, text, true));
      if (held !== text)
        return this.place(held, cx, shifted(text, held, this.range()?.start));
      this.typed = [this.typed[1], text];
    }
    // His key wrote what stood there already (Enter over a selected line break; seen
    // live: the field says "change" of it too, before its "submit"). The text before
    // this change is this text, not the one before his last edit: Enter then took
    // `typed[0]` for the box before its break and sent the words that edit had taken
    // out ("x [y] z", Shift+Enter over "y", the break selected, Enter: "x y z" ran).
    if (rewritten) {
      this.typed = [text, text];
      this.rewrote = true;
      this.marks.rewritten(this.range()?.start ?? null);
    }
    this.draftDirty = true; // saved by the pane's clock, not at every key
    // (Not within this change: it may be the clearing of a message that is being sent.)
    if (this.aside && !text)
      cx.timer.after(0, cx => {
        if (this.text()) return;
        this.takeAside(cx);
        cx.notify();
      });
    // (His key wrote a line break under a line that stands: it may be a held Enter's
    // repeat, and that one leaves the line, `repeated`. Asked only where a line stands:
    // every other key reads nothing here.)
    if (person && (this.error || this.v.failed)) {
      const caret = this.range()?.start ?? null;
      const broke = rewritten ? text[caret - 1] === '\n' : Boolean(enterSpan(text, was, caret));
      if (broke) this.lineWas = { text: was, broken: text, error: this.error, failed: this.v.failed };
    }
    const hadError = Boolean(this.error);
    this.error = null;
    // A line over the box that spoke of a text no longer in it: asked now, since a key
    // in the box draws no frame of the pane (below).
    this.v.errorPassed(cx);
    if (this.past && text !== this.past.text) this.past = null;
    const mode = modeOf(text);
    // (A list that opens anew picks by itself: a row he had moved to came back as
    // the pick when a blank was typed behind the word and taken off again. Asked
    // where the list comes, not where it goes: Enter's own line break takes it off
    // for a moment, and Enter then asks for his pick, `submitText`.)
    if (mode === 'slash') {
      if (this.mode !== 'slash') this.picks.forget();
      this.picks.turn(`slash|${text}`);
    }
    this.mode = mode;
    const cursor = Math.min(this.range()?.start ?? text.length, text.length);
    const mention = mentionAt(text, cursor) ?? folderArgAt(text, cursor);
    if (mention) {
      this.fileKey = `${this.v.cwd ?? ''}|${mention.dir ? 'dir:' : ''}${mention.query}`;
      // (The "@" list too, by the same rule.)
      if (!this.mention) this.picks.forget();
      this.picks.turn(`file|${this.fileKey}`);
      this.mention = mention;
      this.searchFiles(cx);
    } else this.mention = null;
    // Typing plain words changes nothing the pane draws besides the text itself, which
    // the text field shows on its own: the whole pane is drawn again only when something
    // else changes with it (the box got its first character or lost its last, a list is
    // open, the kind of input changed, an error line went away).
    const sign = [
      mode,
      Boolean(text.trim()),
      // (A shell line with nothing typed binds Backspace: `unbang`.)
      text === '!',
      Boolean(mention),
      mode === 'slash' || mention ? text : '',
      Boolean(this.suggestion) && !text,
      // The dim words after a command's name and its space (`ghost`) come with a frame
      // and go with one; they stand after this very text. (While the "/" list is on,
      // every key is a frame already.)
      mode !== 'slash' && this.ghost(null) ? text : '',
    ].join('|');
    if (sign !== this.sign || hadError || this.picker) {
      this.sign = sign;
      cx.notify();
    }
  }

  // The draft, kept for the next time the pane opens. Called by the pane's clock.
  // (Which also lets go of what a deletion took out of the box a minute ago: `pastesNow`.)
  saveDraft() {
    if (this.limbo && Date.now() - this.limbo.at >= LIMBO_MS) this.limbo = null;
    if (!this.draftDirty || checking()) return;
    this.draftDirty = false;
    this.keeps.draft.set(this.text());
    this.leftBox();
    // (Where the copies stand in that draft: the file beside it says it.)
    this.keepSending();
  }

  savePastes() {
    if (checking()) return;
    if (this.pastes.size)
      this.keeps.pastes.set(JSON.stringify([...this.pastes]));
    else this.keeps.pastes.remove();
  }

  // A text the pane puts in the box, whatever it is from (the person's own words coming
  // back, an earlier prompt, a suggestion, a quote): the box's pastes are counted for
  // it, and a "[Pasted text #N …]" it brings is words (`pastesNow`).
  // `e`: the one splice that makes it of the box's text, where whoever puts it there
  // knows it (a list's pick: `picked`; `marksBy`).
  setText(text, cx, cursor, e = null) {
    // (The marks are of the text the box holds now, reported or not.)
    if (e) this.marksTo(this.text(), true);
    const held = this.pastesNow(text, false, this.marksBy(e, text, false));
    this.place(held, cx, shifted(text, held, cursor));
  }

  // Words that left the box and come back into it by themselves go above what the box
  // holds, on lines of their own. This is the one way in, for all of them: messages
  // that were on their way when a pane closed (`init`, `takeAside`), a message that was
  // not sent (`submitText`), the answer to a card that did not get through (`giveBack`),
  // a message a Stop gave back (`takeReturned`). `items`, in the order they were typed:
  //   text    the words as they went out
  //   was     …as the box showed them, where that is known (`asMessage`)
  //   files   they come back with a file of their own (`asMessage`): a list, or yes or no
  //   pastes  `text` is the box's own text as it stood, tokens and all (`taken`), and
  //           these are the pastes behind its tokens (`restored`)
  //   uuid    the message's name, where it has one here
  //   copies  `text` is a draft a pane before kept, and these are the copies it had
  //           marked there (`late`): [{ uuid, at, end }], places of `text`
  // What the box holds may be a draft the person is typing in at this very moment: the
  // cursor, or what is selected, stays where it is in those words of his (set with none,
  // the cursor went to the text's end, and the next key with it). In an empty box: at
  // the end. And the kept draft at once, not at the clock's next second: nothing else
  // holds the words from here on.
  // `below`: these are messages the log gave back (`takeReturned`): a Stop's come in the
  // order they were typed, and not always in one read, so they go below those the log
  // gave back before them that still stand at the box's start as they came, and above
  // the rest. Where those end is a mark in the text (`cameEnd`), as the `landing` marks
  // are, and every change of the text is asked whether it left them (`pastesNow`): where
  // the person changed those words there is none, and these go above them.
  // And this is the one place that knows a box has a message's words again: nothing
  // beside the box says them a second time as "Not sent" (transport.js `inBox`).
  above(items, cx, below = false) {
    this.spliced(
      cx,
      items.map(m => m.uuid),
      had => this.withAbove(items, had, below ? this.marks.came : 0, below)
    );
    for (const m of items) this.session.inBox(m);
    this.saveDraft();
  }

  // The pane changes lines of the box by one splice of its text: lines put above what
  // it holds (`above`), a message's copy taken out (`cutCopy`). `make` makes the splice
  // on the marks, which are of the text the box holds by then, and answers it
  // (boxmarks.js `above`, `cut`). The pastes are counted for the text it makes, and the
  // cursor, or what is selected, stays where it is in the words that stay. (It was
  // written once for each of the two, and the two disagreed once: about the red line.)
  // The box's red line is about one message (`failed`), whose words stay in the box. A
  // change the pane makes to other lines of the box (another message's copy cut, or
  // landed above) leaves the line: every change of the text takes it off (`changed`),
  // and "Not sent" went from a message that had not arrived when another's copy went,
  // or when a Stop gave another one back. `uuids`: whose lines the splice is about.
  spliced(cx, uuids, make) {
    const had = this.text();
    const range = this.range();
    // (The marks are of the text the box holds now, reported or not.)
    this.marksTo(had, true);
    const e = make(had);
    const now = this.marks.text;
    const text = this.pastesNow(now, false, e);
    if (text === had) return;
    const at = place => shifted(now, text, moved(e, Math.min(place ?? had.length, had.length)));
    const line =
      this.failed && !uuids.includes(this.failed.uuid) && this.error === this.failed.said ? this.error : null;
    this.place(text, cx, { start: at(range?.start), end: at(range?.end) });
    if (line) this.error = line;
  }

  // Those words above `had`, as one splice of the marks: what `above` puts in the box
  // (and `init` makes the field with, where there is none yet).
  // The words are a message again, or as they stood (`asMessage`, `restored`); the
  // pane's folds are numbered past every token in sight, so that none reads as a
  // fold's. `had` itself is not touched, so nothing is found out by reading a change:
  // its pastes stay, and a token above it is one the pane just made, or words.
  // `under`: the first so many characters of `had` stay above the words (`above`: the
  // messages the log gave back before); `came`: these are such messages.
  // It is one splice of the box's text (boxmarks.js `above`), which the marks are told:
  // each of the lines is its message's copy, every other place is where it was or as
  // much further on as the lines are long (a paste under way lands where its key found
  // the cursor: in the words it was typed into, not in those that came back above
  // them), and what the splice kept need not be read (`pastesNow`).
  // Answers the splice: whoever asked counts the pastes for the text it made.
  // Every command Claude Code has said it knows, as commands.js `reads` takes them: the
  // hello's list, and the names its start gave (skills, slash names: input.js
  // `skillNames`, which the quote's other half goes by). For whoever asks whether
  // words are a command for it: by the hello's list alone "/my-skill " took a quote.
  named() {
    const s = this.session.state;
    const more = [...(s.session?.skills ?? []), ...(s.session?.slashNames ?? [])];
    return [...(s.commands ?? []), ...more.map(name => ({ name }))];
  }

  // What words begin as, for the box's rule (`withAbove`, `opens`): a shell line, one
  // of the pane's commands, a command for Claude Code by its name, or null: words. (A
  // path is words: commands.js `namesCommand`. His sentence "/tmp/out.png looks wrong"
  // stood above his draft as a paste's token, named a command by the line over it.)
  beginsAs(text) {
    const { begins } = reads(text);
    return begins === 'claude' && !namesCommand(text, this.named()) ? null : begins;
  }

  // The same rule where the pane takes the box's first lines away (a copy whose message
  // arrived after all, the words of a "no" that got through): what stays is not made a
  // shell line or a command by that. Whether `rest`, left alone, would begin as one
  // where the box (`had`) does not: then the line break that set the lines apart stays
  // above it, and a box that begins with an empty line is words. ("look at the failing
  // test" came back, he typed "!important: …" under it, the message arrived: his line
  // was the box's first, and Enter ran it in a shell.)
  // (A "/" alone or a name still being typed is the list's, `modeOf`: Enter takes the
  // list's pick, where a moment before it sent both lines as words.)
  opens(had, rest) {
    return !this.runs(had) && this.runs(rest);
  }

  // Whether Enter would do another thing with a text than say it to Claude: it begins
  // as a shell line or a command, or is a name still being typed (the list's).
  runs(text) {
    return Boolean(this.beginsAs(text)) || modeOf(text) === 'slash';
  }

  // …and the line that says why the empty line is there, for as long as it is.
  sayOpened() {
    this.v.errorWhile(
      'An empty line stands above what you typed: without it, Enter would take your first line for a command or a shell command.',
      // (While the empty line is what keeps his first line from running: made plain
      // words since, the line under it needs none.)
      this.byText(text => text.startsWith('\n') && this.opens('', text.slice(1)))
    );
  }

  withAbove(items, had, under = 0, came = false) {
    this.numberPast([...items.map(m => m.text), had]);
    // Words the pane puts in the box are never a shell line or a command with what
    // stands under them, whoever typed that. Shown as they were typed they are one at
    // the box's top, and what is under them is the rest of it: a lone "!" whose send
    // failed came back above what he had typed since, and Enter ran his words in a
    // shell; "/deploy" took his draft for its arguments. Three rules, all here:
    // - Nothing goes under words that begin so: where the box begins as one, what
    //   would land below its first lines (`under`) lands above them.
    // - Words that begin so and have something under them are a paste's token: words.
    // - With nothing under them, a shell line or a pane command stands as typed only
    //   where it is known to have been typed so (`typedSo`); else a token, as ever (a
    //   pasted log that begins with "!").
    // (What they begin as, whatever is attached: commands.js `reads`. A file that
    // makes words of them now can be taken off.)
    // (A paste under way lands where its key found the cursor: it is under them too.)
    const coming = this.marks.landing.length > 0;
    const below = this.beginsAs(had) ? 0 : under;
    const rest = coming || Boolean(had.slice(below).trim());
    const alone = items.length === 1 && !had.trim() && !coming;
    const lines = items.map((m, i) => {
      const begins = this.beginsAs(m.text ?? '');
      const under = rest || items.slice(i + 1).some(later => later.text);
      const typed = !begins || (!under && (begins === 'claude' || typedSo(m, alone)));
      if (typed) return m.pastes ? this.restored(m.text, m.pastes) : m.text;
      const token = this.fold(m.pastes ? expandPastes(m.text, new Map(m.pastes)) : m.text);
      // (Words he typed, where anyone knows: he pasted nothing, and sees a paste.)
      if (m.line || m.pastes || (m.was != null ? reads(m.was).begins : !foldable(m.text)))
        this.tokened.push({ begins, token, name: begins === 'shell' ? '!' : `/${reads(m.text).name}` });
      return token;
    });
    // (A kept draft's own marks, where it goes in as it was kept.)
    const e = this.marks.above(
      lines.map((text, i) => ({
        uuid: items[i].uuid,
        text,
        copies: text === items[i].text ? items[i].copies : null,
      })),
      below,
      came
    );
    // (His shell line, his command or the name he was typing is no longer the box's
    // first line: words from here on, and a line says so, `underNote`.)
    if (e.ins && e.at === 0 && this.runs(had)) this.under = had.split('\n', 1)[0];
    return e;
  }

  // Words that were taken out of the box as they stood (`taken`), on their way back:
  // what was pasted into them is a paste of the box again, behind its token (which
  // comes with the box's next text: `fresh`). Where the box has given that number to
  // another paste meanwhile, this one takes the next, and its token says so: a paste
  // that came back under a number in use was dropped, and its token was words.
  restored(text, pastes) {
    let back = text;
    for (const [n, whole] of pastes) {
      let as = n;
      if (this.pastes.has(n)) {
        this.pasteSeq += 1;
        as = this.pasteSeq;
        back = back.replace(tokenOf(n, whole), () => tokenOf(as, whole));
      }
      this.pastes.set(as, whole);
      this.fresh.add(as);
    }
    return back;
  }

  // The box's text and cursor (or what is selected: { start, end }), set: no count of
  // the pastes (its callers have made it).
  place(text, cx, cursor) {
    this.typed = [text, text];
    this.setValue(text);
    const at = cursor ?? text.length;
    this.setRange(typeof at === 'number' ? { start: at, end: at } : at);
    this.changed(cx);
  }

  // The box as it was before the Enter that just wrote its line break (a held key's
  // repeat, which is nobody's Enter): the text, the cursor, and what was selected, which
  // the break stood in place of. (Selected again, as his eye had it: his next key goes
  // over it, not in front of it. A paste keyed over it that lands after this Enter
  // takes its place by what its mark remembers, `land`, not by this selection.)
  unbroken(cx) {
    const now = this.text();
    const before = now === this.typed[1] ? this.typed[0] : this.typed[1];
    const caret = this.range().start;
    const span = enterSpan(now, before, caret);
    if (!span) {
      // The break was written over a line break, the one thing selected (`rewrote`: the
      // text is as it was): that break is selected again.
      if (this.rewrote && now[caret - 1] === '\n') {
        this.setRange({ start: caret - 1, end: caret });
        // (…and a paste keyed over it still takes its place: boxmarks.js `unwritten`.)
        this.marks.unwritten();
      }
      return;
    }
    // (The break is no deletion: a token it fell inside, or stood in place of, is whole
    // again with its paste, as where Enter sends: `submitText`. Counted as a text put in
    // the box's place, the paste was dropped: the token read the same and was "only
    // these words" at the next Enter.)
    // (And the marks: the text before the break is one they remember, with the places
    // it had, boxmarks.js `spans`. Read from the two texts alone, a break that went in
    // right in front of a selected line break came out as that one: what two pastes
    // were keyed over was a bare cursor behind it, and they landed there.)
    const held = this.pastesNow(before, true);
    this.place(held, cx, shifted(before, held, span.at));
    if (span.over)
      this.setRange({
        start: this.range().start,
        end: shifted(before, this.text(), span.at + span.over),
      });
  }

  // A held Enter's repeat is nobody's Enter: the box is as it was before its line break
  // (`unbroken`), and so is the line over the box. The break's own "change" took the
  // line off, as every change of the text does: the line that says a token "is only
  // these words" was gone at the key's first repeat while `deadSaid` stayed, and the
  // next Enter sent the words with no line standing. (Any line: the one an Enter that
  // waited for a paste said went the same way.)
  repeated(cx) {
    const line = this.lineWas?.broken === this.text() ? this.lineWas : null;
    this.unbroken(cx);
    if (!line || this.text() !== line.text) return;
    this.error = line.error;
    // (The pane's own line, where the break's text took it off: it is asked again
    // whether it holds by whoever reads it, main.js `lineNow`.)
    if (line.failed && !this.v.failed) this.v.failed = line.failed;
    cx.notify();
  }

  // A text the pane itself puts in place of `range`, as one step of the box's own undo
  // (`set_value` is none: the person could not take it back). It is no paste: nothing
  // of it is folded.
  put(range, text, cx) {
    const now = this.text();
    const next = now.slice(0, range.start) + text + now.slice(range.end);
    // (The marks are of the text the box holds now, reported or not; then across this
    // splice as it is, `marksBy`.)
    this.marksTo(now, true);
    const e = this.marksBy({ at: range.start, del: range.end - range.start, ins: text }, next, false);
    // (A token in it that is the same as one of the box's own: that one is renumbered,
    // which is no single step of the undo. Seldom enough to go without one.)
    const held = this.pastesNow(next, false, e);
    if (held !== next) return this.place(held, cx, shifted(next, held, range.start + text.length));
    this.typed = [next, next];
    this.insert(range, text);
    this.changed(cx);
  }

  // Whether Enter on a text would run a command with what follows its name as that
  // command's words: one of the pane's, or one Claude Code has said it knows, by its
  // name or another name of it (commands.js `namesCommand`, `listed`: and while it has
  // listed none yet, any name shaped as a command's: "/deploy " took a quote under it
  // before the list came); the "/" is the text's first character (commands.js `reads`:
  // what the text begins as, whatever is attached).
  // Asked before Claude's own text goes into the box (quote.js); a name that is still
  // being typed is `modeOf`'s to say. Words that begin with "/" and name neither are words.
  commandIn(text) {
    return reads(text).begins === 'pane' || namesCommand(text, this.named(), { listed: true });
  }

  // The commands a "/" lists: Claude Code's own (as the live session reports them), then the pane's.
  // Not one of Claude Code's whose name holds a blank: a picked row is sent as "/name",
  // and "/mode bypass" is the pane's own command with an argument, carried out with no
  // question (a plugin or a project names its commands).
  // Behind both, those that Claude Code's program defines and neither has: the commands
  // of its terminal UI, read from the program itself (builtins.js `rows`). Their rows
  // say "terminal" where a skill's says "skill": Enter opens one (`inTerminal`). There
  // once the far side has answered; until then the list is the other two.
  commands() {
    const live = (this.session.state.commands ?? []).map(c => ({
      name: c.name,
      description: c.description ?? '',
      hint: c.argumentHint ?? '',
      aliases: c.aliases ?? [],
      source: c.plugin ? c.plugin : c.builtin ? 'claude' : 'skill',
    }));
    return [
      ...COMMANDS.map(c => ({ ...c, source: 'pane', order: 1 })),
      ...live.filter(c => /^\S+$/.test(c.name ?? '') && !commandNamed(c.name)),
      ...builtinsOf(this.v).rows(this.session.state),
    ];
  }

  // The command of the terminal's Claude Code that Enter's reading of the box names
  // (`read`: commands.js `reads`), or null: a "/" line for Claude Code whose name
  // neither the pane nor the running Claude Code has, and the program does (builtins.js
  // `named`); nothing attached (with a file the line is words for Claude).
  terminalFor(read) {
    if (read.kind !== 'claude' || read.known || this.files.length) return null;
    return builtinsOf(this.v).named(read.name, this.session.state);
  }

  // Enter on such a command ("/ship high"): the pane does what /terminal does, and the
  // real Claude Code comes up with HIS LINE TYPED INTO ITS PROMPT, NOT SUBMITTED: he
  // presses Enter there himself (builtins.js `typeInto` says why). For every such
  // command alike: the pane knows none of them.
  // Only on his own Enter on his own whole line: not where the Enter waited for a
  // paste (`raced`: what the paste brought is in the line he has not seen), not under
  // a card and not while Claude works (the hand-over ends Claude Code here: his word
  // for that is /terminal, and a command's name is not). The line stays in the box, and
  // the pane's line says why. A line that cannot be typed as one line, a conversation
  // that is in a terminal already and the rest: /terminal's own refusals, in its words.
  async inTerminal(read, typed, cx, raced) {
    const s = this.session.state;
    const why = raced
      ? TERMINAL_RACED
      : s.asks.length
        ? terminalAsked(read.name)
        : isBusy(s)
          ? terminalBusy(read.name)
          : null;
    if (why) {
      this.setText(typed, cx);
      // (No "/" list over the line that says why: `lineBack`.)
      this.picks.closed = `slash|${this.text()}`;
      this.v.errorWhile(why, () => this.text() === typed);
      cx.notify();
      return null;
    }
    return this.toTerminal(read.text, typed, read.text, false, cx);
  }

  // His line leaves the box for a terminal: THE ONE WAY, for both doors. Enter on a
  // command of the terminal's (`inTerminal`: the line is the box's own), and /terminal
  // with words behind it (`submitText`: the line is those words, "/terminal /ship
  // high"; the pane's own hint sends him to that door, builtins.js `hint`).
  //   line   what is typed into the terminal's prompt (commands.js `openInTerminal`)
  //   typed  the box as he pressed Enter on it; `said`: the same, its pastes written out
  //   own    he typed /terminal himself (a sentence names the command only then)
  // The box is kept as it stands, a paste behind its token, and comes back whole where
  // the door refuses and where the line fails later (`lineBack`): with its "/terminal "
  // where he typed that. (By /terminal the box was cleared as for any command of the
  // pane's and the line handed on alone: every refusal lost it, "/terminal /bug " with
  // a pasted log was always refused and the paste was gone, and what failed later came
  // back without the command he had typed.)
  // From his Enter until the line stands in the terminal's prompt (up to two minutes:
  // Claude Code may ask a question of its own first), or is his again, it is nowhere
  // but in the hand-over's memory: the box was cleared. So it is kept beside the draft
  // for that time, as a message on its way is (`keepUnsent`; `terminal`: what the next
  // pane says of it, `takeLeft`): the mod loaded anew meanwhile lost it with no word.
  // `box.release` takes it out again: here after a refusal, and by whoever follows the
  // open (commands.js `openInTerminal`) once the line is typed, back, or said.
  async toTerminal(line, typed, said, own, cx) {
    // (The box as it stands, a paste behind its token: `clear` empties the pastes.)
    const box = { text: typed, pastes: new Map(this.pastes) };
    this.clear(cx);
    const written = box.pastes.size ? said : typed;
    const kept = (this.keptSeq = (this.keptSeq ?? 0) + 1);
    this.keepUnsent(kept, { text: written, files: [], terminal: true });
    box.release = () => this.keepUnsent(kept, null);
    // (His line, for ↑: as he typed it, to run again by his own Enter. With a paste
    // folded in it, written out: ↑ keeps no paste, and the line may not come back
    // into a box he typed in meanwhile.)
    this.wentAs(written, false);
    this.v.error = null;
    // (Refused: his line is his again, under the pane's line that says why. In the box
    // first, then out of the kept file: never in neither.)
    if (!(await openInTerminal(this.v, cx, line, own, box))) {
      this.lineBack(box, this.v.error, cx);
      box.release();
    }
    cx.notify();
    return null;
  }

  // His line was taken out of the box for a terminal (`toTerminal`) and did not get
  // there: it is his again. The one way back, for a refusal and for what fails later
  // (builtins.js `typeThere`). `box`: as he pressed Enter on it ({ text, pastes },
  // above); `why`: what the pane's line says of it.
  //   - Whole: the box's own text with a paste behind its token (`giveBack`). (Put
  //     back as a text, "[Pasted text #1 +14 lines]" came back as words and the pasted
  //     text was gone: "/bug" with a pasted log and Enter, every time, since a folded
  //     paste is always refused as more than one line.)
  //   - Never over what he typed meanwhile: then `why` alone stands, for a minute (the
  //     line is where ↑ finds it; said plainly it went with the pane's next start,
  //     which may be seconds away).
  //   - With the "/" list closed for it, as after Esc: a name with nothing behind it
  //     opened the list over the line that says why. His next key opens it again.
  // The line stands for as long as his words stand in the box as they came back.
  lineBack(box, why, cx) {
    // (`free`: nor into a box a paste is on its way into, which would land behind it
    // on its line.)
    if (this.free()) {
      this.giveBack({ text: box.text, pastes: box.pastes ?? new Map() }, cx);
      const put = this.text();
      this.picks.closed = `slash|${put}`;
      if (why) this.v.errorWhile(why, () => this.text() === put);
    } else if (why) {
      // (Where the line is, in every sentence that does not say it: the ONE place.
      // The door's sentences that come at once never met a box he had typed in; one
      // that waited for the slot's answer over a link that hangs did, and "Not
      // opened in a terminal: no answer (status)" stood over other words with his
      // line nowhere he could see.)
      const said = /Your line/.test(why) ? why : `${why}${/[.!?]$/.test(why) ? '' : '.'} ${LINE_KEPT}`;
      const until = Date.now() + OVER_WORDS_MS;
      this.v.errorWhile(said, () => Date.now() < until);
    }
    cx.notify();
  }

  // The dim words drawn after the text (input.js `ghostFor`): what the command typed
  // takes, after the rest of the name the "/" list `m` has its pick on. Never in the
  // box's text: Enter sends, Tab completes and the draft keeps what was typed.
  ghost(m) {
    const text = this.text();
    if (this.search || !ghosted(text)) return '';
    const picked = m?.kind === 'slash' && m.pick >= 0 ? m.items[m.pick] : null;
    return ghostFor(text, picked, this.commands());
  }

  // A list as it stands now, or null when Esc closed it:
  //   { kind, id, items, pick, top, take(item, cx) }
  // `of`: the text it answers; `first`: the row picked while the person chose none;
  // `take`: what Tab or a click does with a row.
  listed(kind, of, items, first, take) {
    const id = `${kind}|${of}`;
    if (this.picks.closed === id) return null;
    return { kind, id, items, take, ...this.picks.at(id, items, first) };
  }

  // The "/" list for a text, or null.
  // The row it picks by itself is the one Enter runs (`submitText`), and what he sees
  // highlighted: the best row for the word typed (input.js `highlighted`). Not where
  // that word is the whole name of ANOTHER command (`namesOther`): no row is picked
  // then, Enter does what the name says, as with the list closed, ↓ moves to the first
  // row, and Tab keeps his word (`listKey`). A pick he moved to himself stands
  // (`Picks.at`).
  slash(text) {
    const query = slashQuery(text);
    if (query === null) return null;
    const items = matches(this.commands(), query);
    if (!items.length) return null;
    const best = highlighted(items);
    const first = best >= 0 && this.namesOther(query, items[best]) ? -1 : best;
    return this.listed('slash', text, items, first, (item, cx) => this.complete(item, cx));
  }

  // Whether `name`, typed whole behind the "/", is a command that Enter carries out
  // under that name and that is not `row`: one of the pane's, one the running Claude
  // Code said it has (`named`: its list, its skills, the names of its start), one of
  // the terminal's (`terminalFor`). Such a name has a row of its own, which is the
  // list's first, except in two moments: before Claude Code's own list has come the
  // names of its start are no rows yet, and before the program's commands are read the
  // terminal's are none. ("/doctor" and Enter in the first: the one row that held the
  // word was the program's /skill-doctor, which runs in a terminal: Claude Code ended
  // here, for a name it had said it has. "/theme" in the second, beside a skill
  // "theme-factory": the skill ran.)
  namesOther(name, row) {
    if (!name || row.name === name || (row.aliases ?? []).includes(name)) return false;
    const read = reads(`/${name}`, { files: this.files.length > 0, commands: this.named() });
    return read.kind === 'pane' || (read.kind === 'claude' && (read.known || Boolean(this.terminalFor(read))));
  }

  // What floats over the box now: earlier prompts while they are looked through, files
  // for an "@", commands for a "/", or nothing.
  menu() {
    if (this.search) return this.searchMenu();
    // (With nothing to pick, the list is there to say what it left out.)
    if (this.mention && (this.fileItems.length || this.fileLeft)) {
      const m = this.listed('file', this.fileKey, this.fileItems, 0, (item, cx) =>
        this.acceptFile(item, cx)
      );
      if (m) return { ...m, dir: Boolean(this.mention.dir), unlisted: this.fileLeft };
    }
    return this.mode === 'slash' ? this.slash(this.text()) : null;
  }

  // The listing of the folder a typed path is in (after /cd or /add-dir): asked for once,
  // by one process on Claude's machine, and every key typed after the path's last "/"
  // looks in the answer here (`foldersNamed`). Asked per key, a path typed at an ordinary
  // pace started a process for nearly every key.
  //   { at, items, there }: when it was asked, the folders (null until they come, and
  //   when they did not), a promise that is over once it is known which.
  folderListing(typed) {
    const { ask } = folderParts(typed);
    const id = `${this.v.cwd ?? ''}|${ask}`;
    const had = this.folderLists.get(id);
    if (had && Date.now() - had.at < FOLDERS_MS) return had;
    const args = ['dirs', '--prefix', ask, '--limit', String(FOLDERS)];
    if (this.v.cwd) args.push('--cwd', this.v.cwd);
    const listing = { at: Date.now(), items: null };
    listing.there = this.session.far(args, 15000).then(got => {
      listing.items = got.data?.items ?? null;
      // (No answer: asked again at the next key.)
      if (!listing.items && this.folderLists.get(id) === listing) this.folderLists.delete(id);
    });
    if (this.folderLists.size > 50) this.folderLists.clear();
    this.folderLists.set(id, listing);
    return listing;
  }

  // The folders a typed path names, where a listing that is here says so: null without
  // one, and for a folder with more folders than a listing brings.
  foldersKnown(typed) {
    const { ask } = folderParts(typed);
    const had = this.folderLists.get(`${this.v.cwd ?? ''}|${ask}`);
    const whole = had?.items && had.items.length < FOLDERS && Date.now() - had.at < FOLDERS_MS;
    return whole ? foldersNamed(had.items, typed) : null;
  }

  // The same once the listing came; a folder too large for one is asked for the typed
  // text itself, as every folder once was. Null when nothing answered.
  async folders(typed) {
    const listing = this.folderListing(typed);
    await listing.there;
    if (!listing.items || listing.items.length < FOLDERS)
      return listing.items && foldersNamed(listing.items, typed);
    const args = ['dirs', '--prefix', typed, '--limit', '40'];
    if (this.v.cwd) args.push('--cwd', this.v.cwd);
    return (await this.session.far(args, 15000)).data?.items ?? null;
  }

  searchFiles(cx) {
    const key = this.fileKey;
    const query = this.mention.query;
    const dir = Boolean(this.mention.dir);
    const had = dir ? this.foldersKnown(query) : this.fileLists.get(key);
    if (had) {
      this.fileItems = had;
      this.fileLeft = dir ? '' : (this.unlisted.get(key) ?? '');
      this.listIsDirs = dir;
      return;
    }
    // A folder list is exact for what is typed: the one before it must not be picked from
    // while the new one is on its way. The same when "@" files and folders change places.
    if (dir || this.listIsDirs !== dir) [this.fileItems, this.fileLeft] = [[], ''];
    this.listIsDirs = dir;
    if (checking()) return;
    const seq = (this.fileSeq += 1);
    cx.timer.after(SEARCH_MS, cx => {
      if (seq !== this.fileSeq) return;
      cx.spawn(async cx => {
        const args = ['files', '--query', query, '--limit', '40'];
        if (this.v.cwd) args.push('--cwd', this.v.cwd);
        let items = dir
          ? await this.folders(query)
          : ((await this.session.far(args, 15000)).data?.items ?? null);
        if (!items) return;
        // A name that cannot be written as one mention (input.js `unnamed`: Claude Code
        // would read another file with no card) is not offered, and the list says how
        // many are not, and why. (A folder after /cd is no mention.)
        const left = dir ? '' : notListed(items.filter(unnamed));
        if (!dir) items = items.filter(name => !unnamed(name));
        // The session's agents can be named the same way: @agent-<name> (`agentRows`).
        // A file of that very name is not listed beside its agent: the two rows would
        // read the same, and one word names both to Claude Code.
        const q = query.toLowerCase();
        const rows = dir ? [] : this.agentRows();
        if (rows.length) items = items.filter(name => !rows.includes(name));
        const agents = rows.filter(name => q && name.toLowerCase().includes(q));
        if (agents.length)
          items = q.startsWith('ag') ? [...agents, ...items] : [...items.slice(0, 30), ...agents];
        if (this.fileLists.size > 300) [this.fileLists, this.unlisted] = [new Map(), new Map()];
        // (A folder's list is kept by its folder: `folderListing`.)
        if (!dir) this.fileLists.set(key, items);
        if (!dir) this.unlisted.set(key, left);
        if (this.fileKey !== key) return;
        [this.fileItems, this.fileLeft] = [items, left];
        cx.notify();
      });
    });
  }

  acceptFile(path, cx) {
    const text = this.text();
    const cursor = Math.min(this.range()?.start ?? text.length, text.length);
    const folder = folderArgAt(text, cursor);
    if (folder) {
      // A folder argument is completed as typed in a shell: no "@", and one can go deeper.
      this.setText(
        text.slice(0, folder.start) + path + text.slice(cursor),
        cx,
        folder.start + path.length,
        { at: folder.start, del: cursor - folder.start, ins: path }
      );
      return this.input.focus();
    }
    const token = mentionAt(text, cursor);
    if (!token) return;
    const next = applyMention(text, token, cursor, path, this.agentRows());
    this.setText(next.text, cx, next.cursor, picked(text, token.start, next));
    this.input.focus();
  }

  // The session's agents as the "@" list offers them (`searchFiles`), each written as
  // it stands (input.js `applyMention`). Not one whose name Claude Code would not read
  // whole after "@agent-" (`agentMention`: a blank, a "+", a "/"): its row would name
  // another agent, or a file.
  agentRows() {
    return (this.session.state.session.agents ?? [])
      .filter(name => agentMention(name) !== null)
      .map(name => `agent-${name}`);
  }

  complete(command, cx) {
    // (In place of all that is typed: a paste under way that was keyed behind the name's
    // first letters lands behind the name, not inside it.)
    const name = `/${command.name} `;
    this.setText(name, cx, undefined, { at: 0, del: this.text().length, ins: name });
    this.input.focus();
  }

  // Whether Enter on the picked row only writes its name, for what the command takes:
  // one that takes arguments and is not typed whole (one of the pane's only where it
  // must have them: "<folder>"). `submitText` asks this of the row it takes.
  completes(picked, typed) {
    return Boolean(
      picked.hint &&
        (picked.source !== 'pane' || picked.hint.startsWith('<')) &&
        typed.trim() !== `/${picked.name}`
    );
  }

  // What Enter does on the "/" list `m` as it stands, for the line under its rows
  // (`keysSay`): { does, name }. Enter itself is `submitText`: these are its
  // questions in its order, asked of the picked row's name, or with no row picked of
  // his word (the walk and the table of test/list26-*.test.mjs hold the two together:
  // what the line said, and what Enter then did).
  //   completes  the row's name is written, for what it takes (`completes`)
  //   runs       the pane runs it, or it goes to Claude Code, which has it
  //   terminal   a terminal opens for it (`terminalFor`); `stays`: it would, and
  //              Enter says why not now: a login it lacks, Claude asks, Claude works
  //              (`inTerminal`)
  //   trust      the folder's question comes back first (main.js `askTrust`)
  //   file       something is attached: the line goes to Claude with it
  //   sends      a word no command is called: to Claude Code as typed
  onEnter(m) {
    const typed = this.text();
    const picked = m.pick >= 0 ? m.items[m.pick] : null;
    if (picked && this.completes(picked, typed)) return { does: 'completes', name: picked.name };
    const s = this.session.state;
    const files = this.files.length > 0;
    const read = reads(picked ? `/${picked.name}` : typed, { files, commands: s.commands ?? [] });
    const name = read.name ?? '';
    if (read.kind === 'pane') return { does: 'runs', name };
    const row = this.terminalFor(read);
    if (row) {
      const stays = Boolean(needsLogin(name, s.session.account, row)) || s.asks.length > 0 || isBusy(s);
      return { does: stays ? 'stays' : 'terminal', name };
    }
    if (s.run?.untrusted && !this.v.p.fixture) return { does: 'trust', name };
    if (files) return { does: 'file', name };
    // (A row is a command somebody has. His word: one Claude Code said, by its list
    // or at its start.)
    const known = Boolean(picked) || read.known || this.named().some(c => c.name === name);
    return { does: known ? 'runs' : 'sends', name };
  }

  // The line under the "/" list's rows: what the keys do as the list stands.
  // With a row picked, Enter and Tab are that row's. With none (`slash`), Enter is
  // his word's, which the line names, Tab keeps the word (`listKey`), ↓ takes the
  // first row. ("↵ runs · tab completes · esc closes" stood under every state: under
  // a row that Enter only completes, under one that opens a terminal, and under no
  // pick, where Enter sent his word.)
  keysSay(m) {
    const { does, name } = this.onEnter(m);
    if (m.pick >= 0) return `${ENTER_ON_ROW[does]} · esc closes`;
    return `↵ ${ENTER_ON_WORD[does](`/${plainLine(name, 24)}`)} · ↓ picks a row · esc closes`;
  }

  // -- keys -----------------------------------------------------------------------------------

  // ↑, ↓ and Tab, the same in every list: a row up or down, round; Tab takes the pick.
  // With no list on, they walk the earlier prompts and take the suggested one.
  // The "/" list with no row picked (`slash`): Tab takes none. His word stands, with
  // the blank Tab puts behind a name, as Enter there does what the word says. (It
  // took the first row: "/doctor", typed whole beside the program's /skill-doctor,
  // became "/skill-doctor ".)
  listKey(key, cx) {
    const m = this.menu();
    if (!m) {
      if (key === 'tab') return this.acceptSuggestion(cx);
      return this.walkHistory(key === 'up' ? 1 : -1, cx);
    }
    if (!m.items.length) return; // (a list that only says what it left out)
    if (key === 'tab') {
      if (m.kind === 'slash' && m.pick < 0) return this.keepWord(cx);
      return m.take(m.items[Math.max(m.pick, 0)], cx);
    }
    this.picks.move(m, key === 'down' ? 1 : -1);
    cx.notify();
  }

  // His word behind the "/" as he typed it, and a blank: what Tab makes of a list
  // that picks no row (`listKey`).
  keepWord(cx) {
    const typed = this.text();
    this.setText(`${typed} `, cx, undefined, { at: typed.length, del: 0, ins: ' ' });
    this.input.focus();
  }

  // Ctrl+J: a line break, as in the terminal. The search for earlier prompts is one line:
  // none is written into it.
  newline(cx) {
    if (this.search) return;
    const at = this.range();
    this.input.replace('\n');
    this.changed(cx, { said: at && { at: at.start, del: at.end - at.start, ins: '\n' } });
  }

  // Esc: closes what is open; else gives a pending prompt its "no"; else stops Claude.
  escape(cx) {
    if (this.picker) {
      this.picker = null;
      return cx.notify();
    }
    if (this.search) return this.closeSearch(cx);
    const m = this.menu();
    if (m) {
      this.picks.closed = m.id;
      return cx.notify();
    }
    // (A shell line with nothing typed: out of it, as Backspace there.)
    if (this.unbang(cx)) return;
    this.v.escape(cx);
  }

  // The prompt Claude Code suggests next, when it may be offered. It is the model's text,
  // and Tab then Enter sends it: never one that would do more than say words to Claude.
  // Not a shell line or one of the pane's own commands (another mode, model or folder,
  // with no card); not any other "/" command (a project's or a plugin's runs what its
  // file says); and none that names a file with "@", which is attached and read: where a
  // word begins, and after one of 。、？！ (Claude Code attaches there too: quote.js).
  // Nor one that names a command or a skill of the session as a word by itself, "/name":
  // in a turn with such a message Claude may run a skill that only the person may run
  // (input.js `namesSkill`). Nor one with a word Claude Code takes for the person's own
  // order of more effort or of many agents (input.js `keyword`).
  get suggestion() {
    const text = this.session.state.suggestion;
    if (!text || runsHere(text) || keyword(text)) return null;
    // (Nor any other "/" line, a command of the terminal's Claude Code among them: Enter
    // on that one opens a terminal. NAMES_FILE's first half: a "/" behind any blanks.)
    if (NAMES_FILE.test(text)) return null;
    return namesSkill(text, skillNames(this.session.state)) ? null : text;
  }

  // The suggested prompt where the box offers it: in an empty box, with Claude at rest
  // and no card. The drawing and Tab ask this one question: a prompt that is hidden
  // while Claude works or asks would be taken unseen, and at a card be the words of its
  // "no" or the answer to its question.
  offered() {
    const s = this.session.state;
    return !this.text() && !isBusy(s) && !s.asks.length ? this.suggestion : null;
  }

  acceptSuggestion(cx) {
    const s = this.offered();
    if (s) this.setText(s, cx);
  }

  // The folder's prompts from Claude Code's history file, read once; `then` when the
  // answer came. One that did not come (the call failed, or the app dropped it) leaves
  // the pane with its own prompts for now: the folder's are asked for again at the next
  // walk that starts from the box's own text.
  loadPrompts(cx, then) {
    if (this.prompts || this.loadingPrompts || checking()) return;
    const args = ['prompts', '--limit', '300'];
    if (this.v.cwd) args.push('--cwd', this.v.cwd);
    this.loadingPrompts = this.session.far(args, 15000);
    cx.spawn(async cx => {
      const got = await this.loadingPrompts;
      this.loadingPrompts = null;
      this.prompts = got.ok ? (got.data.prompts ?? []) : null;
      then?.(cx, !got.ok);
      cx.notify();
    });
  }

  // The prompts typed before, newest first: what this pane sent, this conversation's own
  // prompts (a headless session is not in Claude Code's history file), then the folder's
  // history.
  earlier() {
    const own = this.session.state.items
      .filter(row => row.kind === 'user' && row.text)
      .map(row => row.text)
      .reverse();
    const seen = new Set();
    return [...this.sent, ...own, ...(this.prompts ?? [])].filter(p =>
      seen.has(p) ? false : seen.add(p)
    );
  }

  // An earlier prompt as it goes back into the box. What went to Claude as a message is
  // one again, whatever it begins with (`asMessage`): a pasted log that began with "!"
  // came back written out, as a shell line, and Enter ran its lines. What it was is known
  // of what this pane sent (`sent`, `words`) and of the conversation's own lines (a "!"
  // line's row says `bash`; a command the pane sent for Claude Code to carry out is one
  // by its shape, `commandSaid`), in the order `earlier` has them; the folder's history
  // is Claude Code's terminal's, where what begins so was typed so.
  recalled(text) {
    const words = this.sent.includes(text)
      ? this.words.has(text)
      : this.session.state.items.some(
          row => row.kind === 'user' && row.text === text && !row.bash && !commandSaid(row)
        );
    return words ? this.asMessage(text) : text;
  }

  // What went from here, for the walk back: `words`, when it went to Claude as a message.
  wentAs(text, words) {
    this.sent = [text, ...this.sent.filter(p => p !== text)].slice(0, 50);
    if (words && runsHere(text)) this.words.add(text);
    else this.words.delete(text);
    // (Only of what the walk still has: a pasted log is long.)
    for (const said of this.words) if (!this.sent.includes(said)) this.words.delete(said);
  }

  // Up and down in an empty box walk the prompts typed before in this folder.
  // `unread`: the folder's prompts could not be read just now: this walk goes without them.
  walkHistory(by, cx, unread = false) {
    if (this.text() && !this.past) return;
    if (!this.prompts && !unread && !this.past) {
      this.loadPrompts(cx, (cx, failed) => this.walkHistory(by, cx, failed));
      return;
    }
    const list = this.earlier();
    const at = stepHistory(this.past?.at ?? null, list.length, by);
    if (at === (this.past?.at ?? null)) return;
    // (A message that was folded for the walk and is walked past takes its paste with it.)
    if (this.past?.paste) {
      this.pastes.delete(this.past.paste);
      this.savePastes();
    }
    const folded = this.pasteSeq;
    const text = at === null ? '' : this.recalled(list[at]);
    const paste = this.pasteSeq > folded ? this.pasteSeq : null;
    this.past = at === null ? null : { at, text, paste };
    // (An earlier prompt's own "[Pasted text #N …]" is words: `pastesNow`.)
    // (It stands in place of ALL the box held, and the pane says so, `marksBy`: read
    // from the two texts, a prompt that begins as the one before it does was "put in
    // behind" those letters, and a paste keyed at that one's end landed inside this one.)
    const had = this.text();
    this.marksTo(had, true);
    this.pastesNow(text, false, this.marksBy({ at: 0, del: had.length, ins: text }, text, false));
    this.typed = [text, text];
    this.setValue(text);
    this.setRange({ start: text.length, end: text.length });
    this.mode = modeOf(text);
    cx.notify();
  }

  // -- looking through earlier prompts (Ctrl+R) -------------------------------------------------

  // The box becomes a field to look through the prompts typed before: what is typed is
  // the words to look for, the list over the box shows the prompts that hold them. What
  // was being written stays in its own field, untouched, and is back when this closes.
  openSearch(cx, text = '') {
    // Again while it is open: the next one further back, as in a shell.
    if (this.search && !text) return this.listKey('down', cx);
    if (!this.searchInput) {
      const input = InputState.new({ placeholder: 'Search earlier prompts…' });
      // (Other words, another list: it starts from its first row.)
      input.on('change', (_e, cx) => {
        if (this.search) cx.notify();
      });
      // (Its Enter may still be down when the pick is in the box and the keyboard with
      // it: the box takes no repeat of it for its own Enter, see there. Said as the box
      // says its own: the field is gone before the key is let go, and the pane may not
      // hear that.)
      input.on('submit', (_e, cx) => {
        if (!this.v.asks.goesDown('enter', { sure: false })) return;
        this.acceptPrompt(cx);
      });
      // While the field has the keyboard, the pane must not take its keys for the box.
      // It lives while it has the keyboard. A click on one of the list's rows takes the
      // keyboard for a moment too: that is given time to land.
      this.v.keyboard.field(input, {
        drawn: () => Boolean(this.search),
        lost: cx =>
          cx.timer.after(250, cx => {
            if (this.search && !this.v.keyboard.holds(input)) this.closeSearch(cx, false);
          }),
      });
      this.searchInput = input;
    }
    this.searchInput.set_value(text);
    this.search = { input: this.searchInput };
    this.picks.forget();
    this.picker = null;
    this.loadPrompts(cx);
    focusSoon(cx, this);
    cx.notify();
  }

  // Back to the box as it was. `focus`: the keyboard goes back to it too.
  closeSearch(cx, focus = true) {
    if (!this.search) return;
    this.search = null;
    if (focus) {
      // The box is drawn again in the frame that follows.
      focusSoon(cx, this);
    }
    cx.notify();
  }

  // (Its pick is never below the first row: a key pressed while the prompts were still
  // coming found none to pick.)
  searchMenu() {
    const words = this.search.input.value();
    return this.listed('history', words, promptsWith(this.earlier(), words), 0, (item, cx) =>
      this.acceptPrompt(cx, item)
    );
  }

  // Puts an earlier prompt in the box, not sent: the list's pick, or `text`.
  acceptPrompt(cx, text) {
    if (!this.search) return;
    const m = this.menu();
    const picked = text ?? m.items[m.pick];
    if (picked === undefined) return;
    this.closeSearch(cx);
    // The draft it replaces takes its folded pastes with it: an earlier prompt may hold
    // a "[Pasted text #1 …]" of its own, which must not be filled with this pane's.
    this.pastes = new Map();
    this.savePastes();
    // (In place of all the draft: said, as where ↑ walks them. `walkHistory`.)
    const prompt = this.recalled(picked);
    this.setText(prompt, cx, undefined, { at: 0, del: this.text().length, ins: prompt });
  }

  // The model in use, as the store works it out (`modelInUse`): its row of the model list
  // (`entry`), its id, and what the control calls it.
  modelInUse() {
    return modelInUse(this.session.state, this.v.p.opts?.model);
  }

  // Whether auto mode is offered, in the walk and in the list alike: where the model in
  // use takes it (before one is known: where any does), and Claude Code has not refused
  // it for this model. Asked of another it is refused: the mode stays, and the walk
  // would never get past it.
  offersAuto() {
    const s = this.session.state;
    const current = this.modelInUse().entry;
    const taken = current
      ? Boolean(current.supportsAutoMode)
      : (s.models ?? []).some(m => m.supportsAutoMode);
    return taken && !autoOff(s);
  }

  // Shift+Tab: the next mode. `bypass: false` passes over the mode that asks nothing (a
  // scripted step never lands there).
  cycleMode(cx, { bypass = true } = {}) {
    return this.v.setMode(
      nextMode(shownMode(this.session.state), { bypass, auto: this.offersAuto() }),
      cx
    );
  }

  // -- pictures and files ---------------------------------------------------------------------

  // Attaches a file to the message being written. A picture gets a copy in the app's home
  // (where `image()` may read it); for a session on another machine the upload starts at
  // once, so Enter does not wait for it.
  attach(path, cx) {
    if (!path || this.files.some(f => f.path === path)) return;
    const picture = isPicture(path) || needsConversion(path);
    // A name that holds a double quote cannot be written into the message as one
    // mention (the daemon writes a name with a blank as @"…": the quote ends it, and what
    // follows can name any other file, which Claude Code then reads with no card). So
    // such a file is not taken where its own name would go: a picture goes as a copy the
    // pane names, and a file for another machine under the name its upload gives it.
    // The same for every name that has no form Claude Code reads as that file alone
    // (input.js `unnamed`).
    // (Said of the file by its name, or of a folder it is in: the rule reads the whole path.)
    const why = !picture && !this.session.machine && unnamed(path);
    if (why) {
      const name = baseName(path);
      this.error = unnamed(name)
        ? `Not attached: ${name} has ${why}. Rename it first.`
        : `Not attached: ${name} is in a folder that has ${why}.`;
      return void cx.notify?.();
    }
    const file = {
      id: (pictures += 1),
      path,
      name: baseName(path),
      picture,
      show: null,
      there: null,
      error: null,
      unkept: false, // no copy of the picture could be made on this computer
    };
    this.files = [...this.files, file];
    file.there = (async () => {
      let local = path;
      if (picture) {
        // (A copy that could not be made is said as that, not as a failed upload.)
        local = await this.keepPicture(path, file.id).catch(e => {
          file.unkept = true;
          throw e;
        });
        file.show = local.startsWith(`${appHome()}/`)
          ? local.slice(appHome().length + 1)
          : null;
        this.v.refreshSoon();
        cx.notify?.();
      }
      file.local = local;
      if (!this.session.machine) return local;
      // Under the session's deadline: a call the app dropped would otherwise leave the
      // file "sending" for ever, and the message waiting on it.
      return this.session.guard(
        upload(this.session.machine, local, `${Date.now()}-${file.id}-${baseName(local)}`),
        200000,
        'copying the file'
      );
    })().catch(e => {
      file.error = String(e?.message ?? e);
      return null;
    });
    cx.spawn(async cx => {
      await file.there;
      cx.notify();
    });
    cx.notify();
  }

  // A picture's copy under the app's home, as PNG when Claude cannot read its format.
  async keepPicture(path, id) {
    const home = appHome();
    if (path.startsWith(`${home}/${DATA}/`) && !needsConversion(path))
      return path;
    // Each call under the session's deadline: one the app dropped never answers, and the
    // message that waits for this picture (its box is cleared by then) waited for good.
    const within = (call, ms) => this.session.guard(call, ms, 'copying the picture');
    await within(fs.mkdir(`${home}/${DATA}`, { recursive: true }), 5000);
    if (needsConversion(path) && appWindow()?.platform === 'macos') {
      const out = `${home}/${DATA}/pic-${Date.now()}-${id}.png`;
      const r = await within(
        exec('sips', ['-s', 'format', 'png', path, '--out', out], { timeout: 20000 }),
        22000
      );
      if (r.code === 0) return out;
    }
    const out = `${home}/${DATA}/pic-${Date.now()}-${id}.${extension(path) || 'png'}`;
    // `cp`, not fs: a mod may read only under the home folder, and screenshots that are
    // dragged in come from the system's temporary folders.
    const copied = await within(exec('cp', [path, out], { timeout: 20000 }), 22000);
    if (copied.code !== 0)
      throw new Error(copied.stderr.trim() || `cannot copy ${path}`);
    return out;
  }

  detach(id, cx) {
    this.files = this.files.filter(f => f.id !== id);
    // (It may have been all there was in the box of a message without words.)
    this.leftBox();
    // (What a line over the box said of the file goes with it by itself: the frame asks,
    // main.js `lineNow`.)
    this.input.focus();
    cx.notify();
  }

  // Cmd+V: copied files and pictures are attached; anything else is pasted as text.
  // On a Mac a script reads the clipboard first, and takes a tenth of a second and more:
  // until it answered, the paste is under way (`pasting`). A send waits for it ("fix
  // this error: ⌘V ⏎" went without the paste, which then landed in the emptied box);
  // one paste lands after the one before it; and the text goes in where the cursor was
  // when the key was pressed (`mark`), whatever was typed since.
  paste(cx, text) {
    const asked = appWindow()?.platform === 'macos' && !checking();
    // (Where no script is asked the text is in the box before this returns.)
    if (!asked && !this.pasting) return void this.pasted([], text, null, cx);
    const mark = this.search ? null : this.placed().lands(this.range());
    // (What is selected at the key: the paste takes its place while it still stands.)
    if (mark) mark.was = this.text().slice(mark.start, mark.end);
    const job = { before: null, after: null, none: false, into: false, over: null };
    this.underWay.push(job);
    const run = async () => {
      const items = asked ? await this.copied() : [];
      job.before = this.boxNow();
      // (Where its text went in, in place of what: said by `land`, for `pressedOn`.)
      job.over = this.pasted(items ?? [], text, mark, cx) ?? null;
      job.after = this.boxNow();
      // (For `pressedOn`. Files are in the box where each is attached now, by this paste
      // or before it: `attach` takes a file once, and refuses some. A text where it
      // changed the box.)
      job.none = !items?.length && !text;
      job.into = items?.length
        ? items.every(item => this.files.some(f => f.path === item.path))
        : !sameBox(job.before, job.after);
      // Nothing was read, and the key brought no text (a picture, copied files): nothing
      // went in, and nothing said so.
      if (items === null && !text) {
        this.error = 'Not pasted: the clipboard could not be read. Paste again.';
        cx.notify();
      }
    };
    const done = (this.pasting ? this.pasting.then(run) : run())
      .catch(() => {})
      .then(() => {
        if (mark) this.marks.landed(mark);
        this.underWay = this.underWay.filter(other => other !== job);
        if (this.pasting !== done) return;
        this.pasting = null;
        // (A line that stood while a paste was being read, asks.js `answer`: no frame is
        // sure to follow a paste that brought nothing.)
        this.v.errorPassed(cx);
      });
    this.pasting = done;
    return done;
  }

  // What the Mac's clipboard holds besides text (clipboard.jxa): copied files, or a
  // picture written to a file of the app's; null where the script did not answer.
  // Under the session's deadline: a call the app dropped never answers, and the paste
  // stayed under way for good, with every Enter and every later paste waiting behind it.
  async copied() {
    const picture = `${appHome()}/${DATA}/paste-${Date.now()}-${pictures + 1}.png`;
    const read = async () => {
      await fs.mkdir(`${appHome()}/${DATA}`, { recursive: true });
      const args = ['-l', 'JavaScript', `${appHome()}/mods/${MOD}/clipboard.jxa`, picture];
      if (this.v.p.pasteboard) args.push(this.v.p.pasteboard);
      return parseClipboard((await exec('osascript', args, { timeout: 10000 })).stdout);
    };
    try {
      return await this.session.guard(read(), 12000, 'reading the clipboard');
    } catch {
      return null;
    }
  }

  // What a paste brought: `items` are attached; with none, `text` goes into the field
  // that has the keyboard, at `mark` when the box had it at the key.
  pasted(items, text, mark, cx) {
    if (items.length) for (const item of items) this.attach(item.path, cx);
    else if (text) {
      // (The search's field while it is open: one line.)
      if (this.search) this.search.input.replace(joined(text));
      else if (mark) return this.land(text, mark, cx);
      // (At the field's cursor, in place of what is selected there: said, as `land` says its own.)
      const at = this.search ? null : this.range();
      if (!this.search) this.input.replace(text);
      this.changed(cx, { said: at && { at: at.start, del: at.end - at.start, ins: text } });
      if (this.search) cx.notify(); // (as in `type`)
    }
  }

  // A pasted text into the box where the key found the cursor: in place of what was
  // selected then, while that still stands there (`mark.was`: the words; the mark has
  // moved with the text). Else the text goes in at the place and nothing gives way (he
  // typed over what was selected). The cursor, or what he selected meanwhile, stays
  // with its words and decides nothing; a paste that lands later moves on with the
  // text (a long one is folded: by its token).
  // (All of it in the text's places, as the mark is: `range`. A paste keyed into the
  // empty box, and a "!" typed since: it lands before the "!", and the box is words,
  // as when the "!" was a character of the field: `insert`.)
  // (It took the place of what was selected when it landed: one keyed over "foo", and
  // "bar" selected for a second paste before the first was read, went in before "foo",
  // which went out with the message. And only a bare cursor behind the place was put
  // back: one before it ended behind the pasted text, and what he had selected for a
  // second paste was selected no more.)
  land(text, mark, cx) {
    const now = this.range();
    const was = this.text();
    const stands = mark.end > mark.start && was.slice(mark.start, mark.end) === mark.was;
    const start = Math.min(mark.start, was.length);
    const over = stands ? { start: mark.start, end: mark.end } : { start, end: start };
    this.insert(over, text);
    // (The splice is this one, and the paste is all of `text`: read from the two texts,
    // a paste that begins as the text at its place does was folded short by what the
    // two share, `marksBy`.)
    this.changed(cx, { said: { at: over.start, del: over.end - over.start, ins: text } });
    const grew = this.text().length - was.length;
    const put = grew + (over.end - over.start);
    // (A place before what gave way is where it was; behind it, as much further on as
    // the text grew; in it, behind the paste. What begins at the paste's place is
    // behind the paste, what ends there ends before it.)
    const on = (at, ends) =>
      at < over.start || (ends && at === over.start) ? at : at >= over.end ? at + grew : over.start + put;
    const from = on(now.start, false);
    this.setRange({ start: from, end: Math.max(from, on(now.end, now.end > now.start)) });
    // (One keyed at this very place goes in behind this one: behind all that went in,
    // which is more than the text grew by where it took the place of what was selected.)
    this.marks.behind(mark, over.start, put);
    return over;
  }

  dropped(paths, cx) {
    for (const path of paths ?? []) this.attach(path, cx);
    this.input.focus();
  }

  // -- sending --------------------------------------------------------------------------------

  // Whether the box holds words for Claude, and nothing the pane would carry out itself
  // on Enter: no "/" command (a part of a name is completed from the list), no "!" shell
  // line. Enter's own answer (commands.js `reads`), of the text as the box shows it: a
  // paste folded into a token is words, whatever it begins with, and so is a text with a
  // blank before its "/" or "!" (read past the blank here, a command that sends the
  // box's words refused " /clear", which Enter sends as words), and a "!" line with a
  // file. (A lone "!" too, to `reads`: Enter and a scripted send send nothing of it,
  // `bare`.)
  plain() {
    // (A name still being typed is the list's: Enter there takes its pick. With a blank
    // behind it no list is drawn, and Enter reads the line without that blank.)
    const typed = this.text();
    if (modeOf(typed) === 'slash') return false;
    return reads(typed.trimEnd(), { files: this.files.length > 0, said: this.said() }).kind === 'words';
  }

  // The box as it stands, in all that Enter reads of it: the text, the mark of a shell
  // line, what is attached.
  boxNow() {
    return { text: this.text(), bang: this.bang, files: this.files.map(f => f.id).join(' ') };
  }

  // An Enter that waited for a paste is for the box of the moment it was pressed, and
  // that paste: asked when the wait is over. `press`: the box then and the pastes
  // that were under way; `over`: all of them have landed. Answers null where the box is
  // exactly that now: each of those pastes found the box as the one before left it (the
  // first: as it was at the press), all it brought is in the box, and nothing else has
  // changed it since; the box is the kind of thing it was at the press (below). (How
  // long the wait may be is `asPressed`'s: a read that goes on past it is STILL_READ.)
  // Else the line to say: NOT_READ where a paste brought nothing (the
  // clipboard could not be read, or held nothing), STILL_READ where the read goes on,
  // WAS_READ for everything else (he typed on, emptied the box, made it a shell line,
  // pasted again, took a file off; what was read is not in the
  // box: a file that was refused, a text that went into the search's field).
  // The kind (commands.js `boxKind`: words, a "/" line, a shell line): a paste adds to
  // what he pressed Enter on, and never makes another act of that Enter. He has not
  // seen what the read brings: a clipboard a web page filled with "/mode bypass",
  // pasted into the empty box with Enter in the same motion, was carried out a tenth
  // of a second later (so were "/clear", a project's own command, under a card too);
  // a paste that lands before the "!" makes words of a shell line. Words pasted into
  // an empty box, or behind his words, his "/" line or his shell line, go as before.
  // Into it: a "/" line or a shell line goes only where each paste added to the line he
  // pressed Enter on, behind what he began it with (`addedTo`). One the paste took the
  // place of (his "/help" selected, "/mode bypass" pasted over it, the send button in
  // the same motion) is a line he has not seen either, and so is one whose command the
  // paste wrote in front of his (a bare "!" too: nothing he typed is in what runs).
  // (NOT_READ by what the read gave, not by a box it left unchanged: a copied file that
  // was attached already changes nothing, and is in the box he pressed Enter on. That
  // Enter was told the paste could not be read.)
  pressedOn(press, over) {
    let at = press.box;
    let changed = false;
    let filed = false;
    let unread = false;
    const was = boxKind(press.box.text);
    for (const job of press.pastes) {
      // (Not landed though all are over: it threw, and brought nothing.)
      if (!job.after) unread ||= over;
      else {
        if (!sameBox(job.before, at) || !(job.none || job.into)) changed = true;
        // (Where the paste only put words in, the place is the one it says, `job.over`:
        // read from the two texts, a paste right behind his "!" that begins as his
        // command does was one "behind its first letter", and "lx -la; rm -rf ~; ls"
        // ran for his "!ls". One that took the place of words is read, as before.)
        const put = job.over && job.over.start === job.over.end && job.before.text !== job.after.text;
        const added = put ? job.over.start > 1 : addedTo(job.before.text, job.after.text);
        if (was !== 'words' && !added) changed = true;
        // (A file makes words for Claude of a "/" line or a shell line, `reads`: another
        // act than the one he pressed Enter on, with a file he has not seen attached.
        // Not where a file was attached at the key: that line was words for Claude
        // already, and one file more makes nothing else of it.)
        if (was !== 'words' && !press.box.files && job.before.files !== job.after.files) filed = true;
        if (job.none) unread = true;
        at = job.after;
      }
    }
    if (unread) return NOT_READ;
    if (!over) return STILL_READ;
    const now = this.boxNow();
    const kind = boxKind(now.text) !== was;
    if (filed) return WITH_FILE;
    return changed || kind || !sameBox(now, at) ? WAS_READ : null;
  }

  // The line of an Enter that waited and sent nothing: it stands while the box is as it
  // is now, and until his next Enter (`submit`). Answers that box; null for an empty one,
  // which needs no line (nothing is in it that did not go), unless the read goes on:
  // what he pressed Enter on is still on its way into the box, and lands there unsent.
  // (Said of nothing, it landed and sat there, and nothing told him his Enter was over.)
  notSent(why, cx) {
    cx.notify();
    if (this.empty() && why !== STILL_READ) return null;
    const box = (this.unsent = this.boxNow());
    this.v.errorWhile(why, () => this.unsent === box && sameBox(this.boxNow(), box));
    return box;
  }

  // A key that sends the box is for the box of the moment it was pressed, with the
  // pastes that were under way then, or for nothing (`pressedOn`): the one place that
  // holds this, for every door that sends from the box (`submit`: Enter, the send
  // button, Ctrl+Enter; a command that sends the box's words: commands.js `words`).
  // `act`: what the key does with the box. Carried out where the box is that now, at
  // once where no paste is under way, and what it answers is answered. Else null:
  // nothing is sent or run, the box stays as it is, and the line says why.
  // The wait ended and the box was read anew: a read the app dropped let the Enter go
  // twelve seconds later, on whatever the box held by then: other words, the paste
  // alone in a box he had emptied, a "!rm -rf bui" he was still typing (it ran), his
  // words without the picture that was not read. A key waits no longer than a person
  // does (ENTER_WAITS) and then says so.
  // (`act` begins in the very step that asked: of two keys that waited for one paste
  // the second asks of the box as the first left it. Asked of both before either
  // acted, the first Enter answered a card with the words and the second sent the
  // file that stayed, alone, as a message.)
  async asPressed(cx, act) {
    if (this.pasting) {
      const press = { box: this.boxNow(), pastes: [...this.underWay] };
      let over = false;
      const landed = (async () => {
        while (this.pasting) await this.pasting;
        over = true;
      })();
      let clock = null;
      await Promise.race([landed, new Promise(done => (clock = cx.timer.after(ENTER_WAITS, done)))]);
      clock?.cancel?.();
      const why = this.pressedOn(press, over);
      if (why) {
        const said = this.notSent(why, cx);
        // (A read that goes on is over later: "is still being read" is said no longer.
        // Where it brought nothing into the box he pressed Enter on, the line says that
        // from then on, and what Enter does now.)
        if (!over && said)
          landed.then(() => {
            // (A file the slow read attached to a "/" line or a shell line: the line
            // that stood said "Press Enter again once it is in the box", and that Enter
            // sent the line to Claude as words with the file.)
            if (this.unsent === said && this.pressedOn(press, true) === WITH_FILE)
              return void this.notSent(WITH_FILE, cx);
            if (this.unsent !== said || !sameBox(this.boxNow(), said)) return;
            this.unsent = null;
            this.v.errorPassed(cx);
            if (sameBox(said, press.box) && this.pressedOn(press, true) === NOT_READ) this.notSent(NOT_READ, cx);
          });
        return null;
      }
    }
    return act();
  }

  // Enter. Whatever goes wrong here is said in the box's own line, never lost.
  // `person`: the person pressed for it himself (the box's own Enter, the send button,
  // Ctrl+Enter): a command that sends the box's words does not say so, and what it sends
  // is not told to Claude Code as his own (transport.js `post`).
  // `enter`: it is the box's own Enter, which wrote its line break into the text.
  // Answers the uuid of the message that went to Claude, null when none did: a command
  // of the pane, an answer to a card, a list's pick, a send that failed.
  // (Which words a command may send is asked at the command's own door, in the step
  // that calls this: commands.js `words`, `refused`.)
  async submit(cx, { person = false, enter = false } = {}) {
    // (The line of an Enter that waited and sent nothing goes with the next Enter: its
    // `stays` asks for this.)
    this.unsent = null;
    // While earlier prompts are searched, "send" picks one: the draft underneath is not
    // what the person is looking at.
    if (this.search) {
      this.acceptPrompt(cx);
      return null;
    }
    // A paste that is under way belongs to this message (`paste`): the Enter's own line
    // break is taken out first, the text as it is then goes once the paste landed.
    let broke = enter;
    // …and the Enter is of the moment it was pressed: the card that stood first then
    // (`stood`: its id, null for none) is the one its words may answer. On a Mac the
    // read takes a tenth of a second and more, and a card that arrived meanwhile was
    // answered by an Enter pressed before it existed: a permission card got "no" with
    // his words. `submitText` asks.
    let stood;
    if (this.pasting) {
      if (enter) this.unbroken(cx);
      broke = false;
      stood = this.session.state.asks[0]?.id ?? null;
    }
    // …and so is the box: what goes is what he pressed Enter on, with the paste in it,
    // or nothing.
    return this.asPressed(cx, async () => {
      try {
        const sent = await this.submitText(cx, { person, enter: broke, stood });
        return typeof sent === 'string' ? sent : null;
      } catch (e) {
        this.error = `Not sent: ${e?.message ?? e}`;
        cx.notify();
        return null;
      }
    });
  }

  // `enter`: the box's own Enter wrote a line break, which is no part of the message.
  // Without it (the send button, a key of the pane) the last thing typed is the
  // person's: a line break put in with Shift+Enter went out of "foo⏎bar" as "foobar".
  // `stood`: the Enter waited for a paste, and this card stood first when it was pressed
  // (null: none did); undefined where it did not wait.
  async submitText(cx, { person, enter = false, stood = undefined }) {
    // Enter on an open "@" list completes the path and sends nothing.
    const now = this.text();
    const before = !enter ? null : now === this.typed[1] ? this.typed[0] : this.typed[1];
    const at = enterAt(now, before);
    const token = at >= 0 ? mentionAt(before, at) : null;
    if (token) {
      const key = `${this.v.cwd ?? ''}|${token.query}`;
      const items = this.fileLists.get(key);
      const m = items?.length ? this.listed('file', key, items, 0) : null;
      if (m) {
        const next = applyMention(before, token, at, items[m.pick], this.agentRows());
        this.setText(next.text, cx, next.cursor, picked(now, token.start, next));
        return;
      }
    }
    // (The box as he pressed Enter on it; the message is that without the blanks at its
    // end.)
    const pressed = withoutEnter(now, before);
    let text = pressed.trimEnd();
    // The Enter's own line break is no deletion: where it fell inside a token, the token
    // is whole again without it, and its paste with it (the undo of that change).
    if (text !== now) {
      this.pastesNow(pressed, true);
      this.counted = pressed;
    }
    // The "/" list's pick, where the list is drawn for the box he pressed Enter on
    // (`slash`, as `menu` asks it): a blank or a line break behind the name closes the
    // list, and the line goes as it is, a command where the name is one's whole name
    // (`reads`), else to Claude Code. (Asked of the text without the blanks at its end,
    // Enter took the pick of a list nobody saw: "/cl " restarted the conversation, "/e "
    // stopped it.)
    const s = this.slash(pressed);
    if (s && s.pick >= 0) {
      const picked = s.items[s.pick];
      // A command that takes arguments is completed for them; one that takes none runs
      // (`completes`: the one rule, which the footer's word for Enter asks too).
      if (this.completes(picked, text)) return this.complete(picked, cx);
      text = `/${picked.name}`;
    }
    const files = this.files;
    // (A shell line with no command is nothing to send either: the "!" is its mark.)
    // (By the text Enter was pressed on, not by the field: with the whole command
    // selected the field holds the key's break alone, and "!ls" did nothing, silently.)
    if ((!text.trim() && !files.length) || (this.bang && !text.replace(/^!/, '').trim())) {
      this.setText(text, cx);
      return;
    }
    const typed = text;
    // A "[Pasted text #N …]" with no paste behind it would go as those words, where the
    // person may take it for the text he pasted (an undo brought the token back after
    // its paste was gone; an earlier prompt held one). Said once: Enter again goes on
    // with the words as they stand. (Goes on: sends them, runs them as a shell line or
    // a command, answers a card with them, whatever the box is. The line said "send"
    // of all of those.)
    // (Once more: from under that line. Where a change of his took the line off and
    // left these words, a line break of his own, a letter typed and deleted, Enter says
    // it again: it sent them with no line standing. The line as it stood before this
    // Enter's own line break, which took it off like any change: `lineWas`.)
    const dead = deadTokens(typed, this.pastes);
    const only = dead.length
      ? `"${dead[0].token}" is only these words: the text that was pasted is not in the box. Paste it again, or press Enter again to go on with these words in its place.`
      : null;
    const under = enter && this.lineWas?.broken === now ? this.lineWas.error : this.error;
    if (dead.length && !(this.deadSaid === typed && under === only)) {
      this.deadSaid = typed;
      this.setText(typed, cx);
      this.error = only;
      cx.notify();
      return;
    }
    this.deadSaid = null;
    // What was folded away when it was pasted goes out in full. What the words are (a
    // shell line, a command, words for Claude) is asked of them as they were typed, as
    // the box shows them, in the one place that says it (commands.js `reads`): a pasted
    // log that begins with "!" stood there as a token, with no sign of a shell line, and
    // each of its lines ran; one that began with a command's name ran that command.
    const said = expandPastes(typed, this.pastes);
    const read = reads(typed, {
      files: files.length > 0,
      commands: this.session.state.commands ?? [],
      said,
    });
    // A prompt Claude waits on takes the text as its answer. The box is as it was typed
    // until the card took the words (a form takes none); what is attached stays.
    // Not a "/" line, and not a shell line: the box shows that as one (the mark, "shell
    // command"), and he wants to look at something before he answers. It runs under a
    // card as it does while Claude works (the daemon runs it and writes what came of it
    // to Claude Code, which keeps that until the turn goes on: bridge.py `shell`), and
    // the card waits on, a form and a question too. It was the card's "no" with the line
    // as his words ("The user said: !git status"), and nothing ran.
    // (Which words are a card's: `cardTakes`, the one answer for this Enter and a "no".)
    const asked = this.session.state.asks.length > 0;
    // An Enter pressed while a card stood is for that card (`stood`: the Enter waited
    // for its paste since, `submit`). The card went in the wait, answered in another
    // pane or taken back: its words answer no card that stands behind it (the line said
    // that one "arrived after you pressed Enter", and it stood there before), and with
    // none behind they are no message to Claude either (they went as one). They stay,
    // and the line says what is so while the box and the cards are as they are now.
    if (stood != null && cardTakes(typed, said) && !this.session.state.asks.some(a => a.id === stood)) {
      this.setText(typed, cx);
      const now = this.session.state.asks[0]?.id ?? null;
      this.v.errorWhile(
        'Not sent: what Claude asked was answered or taken back while the paste was being read. Your words are still in the box.',
        () => (this.session.state.asks[0]?.id ?? null) === now && this.text() === typed
      );
      cx.notify();
      return null;
    }
    if (asked && cardTakes(typed, said)) {
      this.setText(typed, cx);
      // Not the card that came while this Enter waited for its paste (`submit`): he has
      // not seen it, and answered nothing. The words stay, and the line says so while
      // that card waits and the box is as it was.
      const first = this.session.state.asks[0];
      if (stood !== undefined && first.id !== stood) {
        this.v.errorWhile(
          'Not sent: what Claude asks above arrived after you pressed Enter, while the paste was being read. Your words are still in the box.',
          () => this.session.state.asks[0]?.id === first.id && this.text() === typed
        );
        cx.notify();
        return null;
      }
      // Nor a card in its first moment (asks.js `fresh`: FRESH_MS from when it came
      // up, drawn yet or not): every other door of a "yes" refuses that, and this
      // one answered. (He sent his next message as a question card arrived: it
      // became the answer.) The words stay, and the line says so while that card
      // waits and the box is as it was: Enter again answers it with them.
      if (this.v.asks.fresh(first)) {
        this.v.errorWhile(
          'Not sent: what Claude asks above had only just come up when you pressed Enter. Your words are still in the box.',
          () => this.session.state.asks[0]?.id === first.id && this.text() === typed
        );
        cx.notify();
        return null;
      }
      await this.v.asks.answerWithText(said, cx);
      return null;
    }
    // (With a file a "!" line runs nothing: it goes to Claude as words, `reads`. No
    // answer to a card either, by what the box shows: it stays, and a line says why.)
    if (asked && read.begins === 'shell' && read.kind !== 'shell') {
      this.setText(typed, cx);
      // (For as long as it is so: the file taken off, the line runs at the next Enter.)
      this.v.errorWhile(
        'Not sent: a shell command with a file attached runs nothing, and it is no answer to what Claude asks. Take the file off to run it.',
        () => this.bang && this.files.length > 0 && this.v.session.state.asks.length > 0
      );
      cx.notify();
      return null;
    }
    if (read.kind === 'shell') return this.shellLine(read.line, cx);
    if (read.kind === 'pane') {
      // "/terminal LINE": his line goes to a terminal, by the way Enter on a command of
      // the terminal's takes (`toTerminal`: the box kept, and his again where it does
      // not get there). Plain /terminal is a command of the pane's as any other.
      const there = read.command.name === 'terminal' ? read.args.trim() : '';
      if (there) return this.toTerminal(there, typed, said, true, cx);
      // /plan, /fork, /background keep what is behind their name, to be sent next: only
      // the name goes, and the rest of the box stays as it stands, a paste behind its
      // token (put back written out, one that began with "!" made the box a shell line,
      // and the next Enter ran its lines). The kept draft at once, as when the box is
      // cleared: nothing else holds the words.
      if (read.command.keeps && read.rest < typed.length) {
        this.picks.closed = null;
        this.setText(typed.slice(read.rest), cx);
        this.saveDraft();
      } else this.clear(cx);
      // (A paste folded after the name is the command's words, written out.)
      return this.v.runLocal(read.name, read.args, cx, { person });
    }
    // A command of the terminal's Claude Code, by his own key: it runs there. (One
    // place says which those are: `terminalFor`.) Not one the terminal has only with a
    // login this conversation lacks: nothing ends here for it, and the pane says what
    // is missing.
    const row = person ? this.terminalFor(read) : null;
    if (row) {
      const lacks = needsLogin(read.name, this.session.state.session.account, row);
      if (!lacks) return this.inTerminal(read, typed, cx, stood !== undefined);
      // (As every refusal of a line for the terminal, `inTerminal`: his line stays,
      // no "/" list over the sentence, which stands while the box is as it was. The
      // box was cleared here, and the line was not on ↑ either: "/ultraplan" and a
      // prompt he had written, gone.)
      this.setText(typed, cx);
      this.picks.closed = `slash|${this.text()}`;
      this.v.errorWhile(lacks, () => this.text() === typed);
      cx.notify();
      return null;
    }
    // A folder nobody trusted yet takes no message: its question comes back instead, and
    // the words stay in the box for after it.
    if (this.v.askTrust(cx, { person })) return void this.setText(typed, cx);
    // (His "/" line for Claude Code: what it answers is looked at, builtins.js `hint`.)
    if (person && read.kind === 'claude') builtinsOf(this.v).sent(read.name, read.text, this.session.state);
    // Words for Claude, or a command of Claude Code's that the person typed. (With a
    // blank first where a paste, written out, begins with "/": `reads`. The words keep
    // the blank wherever they go from here: back into the box, the walk with ↑.)
    return this.toClaude(read.text, typed, files, cx, { person });
  }

  // "!" first: a shell command, run in the session's folder and told to Claude.
  async shellLine(text, cx) {
    this.clear(cx);
    this.v.sticky();
    const out = this.session.line(text);
    try {
      await out.sent;
      this.wentAs(text, false);
    } catch (e) {
      const why = `Not run: ${e?.message ?? e}`;
      if (this.free()) {
        // (As it stood, no message's token: `pastes`. The kept draft at once, and the
        // line's name beside it: the box has it again, `above`.)
        this.above([{ uuid: out.uuid, text, pastes: new Map() }], cx);
        this.error = why;
        this.failed = { uuid: out.uuid, said: why };
      } else {
        // The wait was most of a minute, and the box was typed in since: it is the
        // person's. The line is not put over those words, and not joined to them (they
        // would run as part of it, or the line go to Claude with a file): it is where ↑
        // brings it back, and a line says so while those words are there, until the
        // log shows that it ran after all.
        this.wentAs(text, false);
        this.session.keptUp(out.uuid);
        this.v.errorWhile(
          `${why}. The shell command is kept: ↑ in an empty box brings it back.`,
          () => !this.free() && out.open && !this.session.state.byId.has(`user:${out.uuid}`)
        );
      }
    }
    cx.notify();
  }

  // A message to Claude, with what is attached. `typed`: the words as the box showed
  // them (one that does not get there comes back so). Answers its uuid, null when it
  // did not go.
  async toClaude(text, typed, files, cx, { person }) {
    this.clear(cx);
    this.sending += 1;
    this.v.sticky();
    cx.notify();
    // Kept beside the draft until the daemon has it or the words are back in the box.
    const kept = (this.keptSeq = (this.keptSeq ?? 0) + 1);
    this.keepUnsent(kept, { text, files: files.map(f => ({ path: f.path })) });
    let sent = null;
    let entry = null;
    const theres = [];
    try {
      const images = [];
      const others = [];
      const shown = [];
      for (const file of files) {
        const there = await file.there;
        if (!there)
          throw new Error(
            file.unkept
              ? `${file.name} could not be copied on this computer (${file.error})`
              : `${file.name} was not copied to Claude's machine (${file.error})`
          );
        theres.push({ path: file.path, there, picture: file.picture, show: file.show });
        if (file.picture) {
          images.push(there);
          shown.push(file.show);
        } else others.push(there);
      }
      entry = this.session.post({
        text,
        images,
        files: others,
        local: { images: shown },
        takeBack: true, // the person's own message brings a handed-off conversation back
        person,
        box: false,
        attached: theres,
      });
      // (It has its name, and the session's ledger has it from here on: kept beside
      // the draft by that, with where its files are, until the daemon has it, the log
      // speaks of it, or the words are in a box again and that box lets go of them.)
      this.keepUnsent(kept, null);
      sent = await entry.sent;
      if (text.trim()) this.wentAs(text, true);
    } catch (e) {
      // Only where the log has said nothing of it. Where it gave the message back
      // meanwhile (it waited, a Stop took it back), the box had it by the log's word:
      // not a second time. And where the log shows it, it arrived: the answer was
      // lost, not the message. Its words stood in the box above what was typed since,
      // under a red "Not sent", and Enter sent them a second time with the draft.
      this.session.settle();
      const log = entry?.log ?? null;
      let up = '';
      if (!log) {
        this.files = [...files, ...this.files];
        // A command, where the box was typed in since: where ↑ brings it back
        // (`commandsBack`). Else a message again, above what was typed since: `above`.
        const item = { uuid: entry?.uuid, text, files };
        if (commandBack({ text, files }, this.named())) {
          if (this.commandsBack([item], cx).length)
            up = ` "${oneLine(text, 80)}" is kept: ↑ in an empty box brings it back.`;
        } else this.above([{ ...item, was: typed }], cx);
      }
      if (log === 'shown') {
        sent = entry.uuid;
        if (text.trim()) this.wentAs(text, true);
      } else if (log === 'adrift') {
        // Neither here nor there: the log started over under it, and the new one has
        // not spoken yet. The ledger gives it back to the box or shows it above: no
        // "Not sent" meanwhile, which stood on over a message that then arrived.
        this.v.errorWhile(
          "The pane's helper was started again while this was being sent: it shows above, or comes back to the box, once the conversation is read back.",
          () => entry.log === 'adrift'
        );
      } else if (!log?.back) {
        // (Not of one the log gave back: what is said of that is said where it lands,
        // `takeReturned`. The red line stood or went by which of the two came first.)
        const why = `Not sent: ${e?.message ?? e}`;
        const notes = this.backNotes();
        if (up) {
          // (Over the box, for as long as it speaks true: the box's own red line goes at
          // the next key, and this is said only where he is typing: nothing named the
          // command after it. As of a "!" line: `shellLine`.)
          this.v.errorWhile(`${why}.${up}`, () => !this.free() && Boolean(entry?.open && entry.up));
        } else {
          this.error = why;
          this.failed = entry ? { uuid: entry.uuid, said: this.error } : null;
          // (What is said of a token the pane made of his words stays while the token
          // does; of his line that the words went above, while it stands under them.)
          this.sayNotes(notes);
        }
      }
    }
    this.keepUnsent(kept, null);
    this.sending -= 1;
    cx.notify();
    return sent;
  }

  clear(cx) {
    this.files = [];
    this.clearText(cx);
  }

  // The words went somewhere that takes words only (the answer to a card): the box is
  // empty, and what is attached stays for the next message.
  clearText(cx) {
    this.picks.closed = null;
    this.past = null;
    this.pastes = new Map();
    this.savePastes();
    this.setText('', cx);
    // The kept draft at once, not at the clock's next second: an app that ended within
    // that second brought the message just sent back as a draft at its next start.
    this.saveDraft();
  }

  // The box's words as they stand, for what takes them out of it and may have to put
  // them back (`giveBack`): the text as typed, and what was pasted into it.
  taken() {
    return { text: this.text(), pastes: new Map(this.pastes) };
  }

  // Words that were taken out of the box are in it again (the answer to a card that took
  // them did not get through): as they stood, a folded paste behind its token, above
  // what was typed since (`above`). With no `pastes` they stood in no box (what was typed
  // in a form's fields): a message's words, as any that come back.
  giveBack({ text, pastes }, cx) {
    this.above([{ text, pastes }], cx);
    // (Above his shell line or his command: said here, where whoever gave them back
    // says no line of its own after this one. asks.js `wordsBack`.)
    const under = this.underNote();
    if (under) this.v.errorWhile(under.text, under.stays);
  }

  // Commands come back (a Stop gave them back; a send got no answer): the one place
  // that says where they go. Into the box where that is empty, one, as it was typed.
  // Any other is where ↑ brings it back: it is not put over the box's words, and not
  // made a token above them (Enter said it to Claude as words: 13H3 did that for a
  // send that failed, while a Stop's give-back went to ↑: two answers for one thing).
  // Answers those kept for ↑: whoever asked says so in its line.
  // (And a pane that closed left them on their way: `leftPlaced`, which has no box yet at
  // a pane's start and asks `commandsPlaced` itself.)
  commandsBack(commands, cx) {
    const { lone, up } = this.commandsPlaced(commands, this.free());
    // (As it stood, no message's token: `pastes`. Its row goes as a message's does.)
    if (lone) this.above([{ uuid: lone.uuid, text: lone.text, pastes: new Map() }], cx);
    return up;
  }

  // `free`: the box holds nothing, and nothing else lands in it. Answers the one that
  // lands (`lone`) and those kept for ↑ (`up`).
  commandsPlaced(commands, free) {
    const lone = free ? (commands[0] ?? null) : null;
    const up = commands.filter(m => m !== lone);
    for (const m of up) {
      this.wentAs(m.text, false);
      // (Kept beside the draft too, where the log has said nothing of it: the walk back
      // is this pane's memory, and a reload forgot what the line called kept.)
      this.session.keptUp(m.uuid);
    }
    return { lone, up };
  }

  // A queued message that was cancelled comes back to the box. Asked when the log
  // brought something (main.js `changed`), and by every frame (`drawing`: the box's text
  // is not set within a frame, but a moment after it).
  takeReturned(cx, drawing = false) {
    this.settleUnsent(cx, drawing);
    this.v.asks.settleWords(cx);
    // Every message a Stop gave back, in the order they were typed, above what is there.
    // Taken out of the list as they are taken: "newer than the last one" would have to
    // go by the log's numbers, and those start over with every daemon.
    const back = this.session.takeReturned();
    if (!back.length) return;
    // A command of the pane's that Claude Code carries out went to it as a message
    // (main.js `say`: "/rename new name") and waited behind the turn like one. It is no
    // words for Claude: made a message again like the others it stood in the box as a
    // paste's token, and Enter said " /rename new name" to Claude. It comes back as it
    // was typed, and alone: joined to other words, Enter would take those for its own.
    const known = this.named();
    const commands = back.filter(r => commandBack(r, known));
    const words = back.filter(r => r.text && !commands.includes(r));
    const texts = words.map(r => r.text);
    // Given back because the daemon died without a word: Claude Code may have carried
    // the message out before it ended. Waking the conversation shows what it did, and the
    // line that says so stays while the message is in the box: woken or not, sending it
    // again is still the person's to decide.
    const risky = back.filter(r => r.maybeRan && r.text);
    // (One whose send got no answer first is in the box already, by that: once.)
    const here = r => this.session.sent.get(r.uuid)?.box === true;
    const land = cx => {
      // (Whether a box has one, as the box stands now.)
      this.leftBox();
      // (Above what the box holds now, not at the frame that asked: `drawing`. The log
      // gives them back once: `above` keeps the draft at once.)
      // Below those that came back before them and still stand at the box's top, and
      // their "Not sent" rows go with them (`above`): a message of files alone too,
      // which has no words to put in and is attached again.
      const landed = back.filter(r => (words.includes(r) || !r.text) && !here(r));
      // With what was attached to them, which is on Claude's machine already. (To what
      // lands, and nothing else: a file of a message that went elsewhere stood with the
      // draft, and went with it.)
      for (const r of landed) {
        for (const img of r.images ?? [])
          this.reattach({ there: img.path, picture: true, show: img.local ?? null });
        for (const there of r.files ?? []) this.reattach({ there, picture: false });
      }
      // (…and the row the log left of it goes all the same: the box says it. Its copy
      // is a message the log gave back from here on: the next ones land below it.)
      for (const r of back.filter(here)) {
        this.marks.gaveBack(r.uuid);
        this.session.inBox(r);
      }
      if (landed.length)
        this.above(landed.map(r => ({ uuid: r.uuid, text: r.text, files: attached(r) })), cx, true);
      // What is said of them, each line for as long as what it speaks of is in the box.
      const notes = [];
      // A command: into the box where that is empty, as it was typed. Any other is where
      // ↑ brings it back, and a line says so while the box holds something else (as of a
      // "!" line that came back over words typed since: `submitText`).
      const left = this.commandsBack(commands, cx).map(r => r.text);
      if (left.length) {
        const one = left.length === 1;
        const named = left.map(text => `"${oneLine(text, 80)}"`);
        const cut = commands.some(r => r.maybeRan && left.includes(r.text));
        notes.push([
          `${one ? named[0] : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`} ${
            cut
              ? 'may have run already: Claude Code was cut off. Wake the conversation to see'
              : `${one ? 'was' : 'were'} not carried out`
          }. ${one ? 'It is' : 'They are'} kept: ↑ in an empty box brings ${one ? 'it' : 'them'} back.`,
          () => !this.free(),
        ]);
      }
      // (Not of one the helper's new start gave back, `anew`: the conversation is awake
      // by then, or is another one, and waking shows nothing. What was read back could
      // not say whether Claude Code took it: a long conversation is read back in part.)
      const there = risky.filter(r => !left.includes(r.text));
      for (const [those, text] of [
        [
          there.filter(r => !r.anew),
          'Back in the box, but it may have run already: Claude Code was cut off. Wake the conversation to see.',
        ],
        [
          there.filter(r => r.anew),
          "Back in the box: the pane's helper was started again, and what it read back cannot say whether Claude Code took this. Look above before sending it again.",
        ],
      ])
        if (those.length) notes.push([text, () => those.some(r => this.shown(r))]);
      // Still the log's cut copy: a message this pane did not send (its own it has whole,
      // transport.js `wholes`) that is over half a million characters, or that an older
      // helper logged. It stood in the box with "characters cut" in its middle, ready to
      // be sent so: said as "Go back" says it.
      const lacks = texts.reduce((n, text) => n + cutOut(text), 0);
      if (lacks) notes.push([notWhole(lacks), () => this.lacks() > 0]);
      // Claude Code would not have it (its session's rule on what it takes: it says no
      // more): said, or the words stand in the box as if nothing had become of them.
      const refused = words.filter(r => r.reason === 'refused');
      if (refused.length)
        notes.push([
          'Not sent: Claude Code refused this message, and will not run it in this conversation. It is back in the box.',
          () => refused.some(r => this.shown(r)),
        ]);
      // The pane's helper went and was started again under a message that waited
      // (transport.js `ashore`): he pressed no Stop, and its words stand above his draft.
      const anew = words.filter(r => r.anew && !r.maybeRan && r.reason !== 'refused');
      if (anew.length)
        notes.push([
          "Back in the box: the pane's helper was started again before Claude Code took this.",
          () => anew.some(r => this.shown(r)),
        ]);
      notes.push(...this.backNotes());
      if (notes.length) this.v.errorOf(notes);
      cx.notify();
    };
    if (drawing) cx.timer.after(0, land);
    else land(cx);
  }

  // A message that came back with "Not sent" and arrived all the same (the log shows it):
  // its copy leaves the box: the lines the pane put there (`copies`), with the files
  // that went with it, and nothing else: not what was typed under it since, not another
  // message's copy, not a file attached for the next try. The same for a "!" line that
  // came back with "Not run" (its row is a message's, under the name it was sent with).
  // A copy the person has typed at since has no mark and stays as it stands: it is his
  // words now, and the box has the message for as long as it holds them (`leftBox`), so
  // that a Stop's give-back does not land them a second time. (Unless the box is the
  // message's words and nothing else: that is the copy, whoever made it so.)
  // `drawing`: asked by a frame, within which the box's text is not set: a moment
  // later then. Else at once: what the same read of the log gives back lands right
  // after this (`takeReturned`), and cut a moment later, it went with the copy.
  settleUnsent(cx, drawing = false) {
    this.leftBox();
    // A copy that does not go (typed at since, and other words beside it) stays in the
    // session's list for as long as the box holds those words, and this is asked at
    // every frame and every read of the log: the "no" is remembered with what `leftBox`
    // just judged, the text, the files and the names (`judged`), and asked again when
    // one of those changed. (Each asking wrote the whole box out, with every paste.)
    const stays = this.judged?.stays;
    for (const out of this.session.gotThrough()) {
      const red = () => this.failed?.uuid === out.uuid && this.error === this.failed.said;
      // (One without words has its files for a copy: `cutCopy`.)
      const goes = () => {
        if (stays?.has(out.uuid)) return false;
        const yes = !out.text || Boolean(this.copyLines(out));
        if (!yes) stays?.add(out.uuid);
        return yes;
      };
      const settle = cx => {
        // (Asked again, the moment after a frame: a read of the log in between may have
        // given the message back, and the words in the box are that message then, no
        // copy. Said to be out of the box at the frame, they landed there a second time.)
        if (!this.session.gotThrough().includes(out)) return;
        // (The red line under the box said that it was not sent.)
        if (red()) {
          this.error = null;
          this.failed = null;
          cx.notify();
        }
        // (Of the box as it stands by now, not as it was judged.)
        if (!this.cutCopy(out, cx)) return;
        this.session.outOfBox(out.uuid);
        cx.notify();
      };
      if (!goes() && !red()) continue;
      if (drawing) cx.timer.after(0, settle);
      else settle(cx);
    }
  }

  // A message's copy goes out of the box: its lines (`copyLines`) with the line break
  // that set them apart, and the files that went with the message. The cursor, or what
  // is selected, stays where it is in the words that stay; the kept draft at once.
  // Answers whether it went: a message with words has a copy only while the box has
  // such lines.
  cutCopy(out, cx) {
    const mark = this.copyLines(out);
    if (!mark && out.text) return false;
    const places = placesOf(out);
    this.files = this.files.filter(f => !places.has(f.path));
    if (!mark) return true;
    // One splice (boxmarks.js `cut`): the marks behind it, and a paste's landing, move
    // up by it.
    // (At the box's top, what stays is not made a shell line or a command: `opens`.)
    let opened = false;
    this.spliced(cx, [out.uuid], had => {
      opened = mark.at === 0 && mark.end < had.length && this.opens(had, had.slice(mark.end + 1));
      return this.marks.cut(mark, opened);
    });
    if (opened) this.sayOpened();
    this.saveDraft();
    return true;
  }

  // -- drawing --------------------------------------------------------------------------------

  chips(t) {
    const labels = labelsOf(this.files);
    return h_flex()
      .id(`${this.v.key}-chips`)
      .w_full()
      .gap(6)
      .flex_wrap()
      .pb(6)
      .children(
        this.files.map((file, index) => {
          const close = div()
            .id(`${this.v.key}-chip-x-${file.id}`)
            .size(16)
            .flex()
            .items_center()
            .justify_center()
            .rounded(8)
            .cursor_pointer()
            .text_color(t.dim)
            .hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => this.detach(file.id, cx))
            .child(icon('x', 10));
          if (file.picture && file.show) {
            return h_flex()
              .id(`${this.v.key}-chip-${file.id}`)
              .h(48)
              .pr(4)
              .gap(6)
              .items_center()
              .rounded(8)
              .border_1()
              .border_color(file.error ? t.bad : t.line)
              .bg(t.background)
              .child(
                div()
                  .h(46)
                  .min_w(46)
                  .max_w(140)
                  .flex_none()
                  .rounded(7)
                  .overflow_hidden()
                  .child(image(file.show).h(46).flex_none())
              )
              .child(
                div()
                  .text_size(SIZE.tiny)
                  .text_color(file.error ? t.bad : t.muted)
                  .child(file.error ? 'not copied' : labels[index])
              )
              .child(close);
          }
          return h_flex()
            .id(`${this.v.key}-chip-${file.id}`)
            .h(24)
            .pl(8)
            .pr(4)
            .gap(5)
            .items_center()
            .rounded(6)
            .bg(t.selected)
            .text_size(SIZE.tiny)
            .text_color(file.error ? t.bad : t.muted)
            .child(icon(file.picture ? 'image' : 'clip', 11))
            .child(
              div()
                .max_w(260)
                .truncate()
                .child(
                  file.error
                    ? `${labels[index]}: ${oneLine(file.error, 60)}`
                    : labels[index]
                )
            )
            .child(close);
        })
      );
  }

  list(t, m) {
    const v = this.v;
    const agents = m.kind === 'file' ? this.agentRows() : [];
    const row = (item, offset) => {
      const index = m.top + offset;
      const line = h_flex()
        .id(`${v.key}-menu-${index}`)
        .w_full()
        .h(28)
        .px(8)
        .gap(10)
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .when(index === m.pick, el => el.bg(t.selected))
        .hover(s => s.bg(t.hover));
      if (m.kind === 'history') {
        const more = item.split('\n').length - 1;
        return line
          .on_click((_e, cx) => m.take(item, cx))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_color(t.foreground)
              .child(oneLine(item, 240))
          )
          .when(more > 0, el =>
            el.child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child(`+${plural(more, 'line')}`)
            )
          );
      }
      if (m.kind === 'file') {
        const cut = item.replace(/\/$/, '').lastIndexOf('/');
        return line
          .on_click((_e, cx) => m.take(item, cx))
          .child(
            icon(
              item.endsWith('/') ? 'folder' : agents.includes(item) ? 'bot' : 'file',
              12,
              t.dim
            )
          )
          .child(
            div()
              .flex_none()
              .max_w(360)
              .truncate()
              .font_family(v.font)
              .text_size(SIZE.code - 0.5)
              .text_color(t.foreground)
              .child(item.slice(cut + 1))
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .font_family(v.font)
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(cut > 0 ? item.slice(0, cut) : '')
          );
      }
      return line
        .on_click((_e, cx) => m.take(item, cx))
        .child(
          div()
            .flex_none()
            .font_family(v.font)
            .text_size(SIZE.code - 0.5)
            .text_color(t.foreground)
            .child(`/${item.name}`)
        )
        // (The other name the row is there for, where its own would not put it as
        // high: input.js `matches`. Without it the row was there, and was run, by a
        // name nobody saw. Claude Code's list names it for a plugin's command: one
        // plain line.)
        .when(Boolean(item.via), el =>
          el.child(
            div()
              .flex_none()
              .font_family(v.font)
              .text_size(SIZE.code - 0.5)
              .text_color(t.dim)
              .child(`(${plainLine(item.via, 40)})`)
          )
        )
        .when(Boolean(item.hint), el =>
          el.child(
            div()
              .flex_none()
              .max_w(220)
              .truncate()
              .font_family(v.font)
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(item.hint)
          )
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_color(t.muted)
            .child(oneLine(item.description, 200))
        )
        .child(
          div()
            .flex_none()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(item.source ?? '')
        );
    };
    const shown = m.items.slice(m.top, m.top + ROWS);
    const count =
      m.items.length > ROWS
        ? `${m.top + 1}–${m.top + shown.length} of ${m.items.length}`
        : null;
    const hint =
      m.kind === 'history'
        ? m.items.length
          ? '↵ puts it in the box · esc closes'
          : this.loadingPrompts
            ? 'Reading the prompts typed before…'
            : this.search.input.value()
              ? 'No earlier prompt has that'
              : 'No earlier prompts yet'
        : m.dir
        ? 'tab completes · ↵ runs the command'
        : m.kind === 'file'
        ? [m.items.length ? '↵ or tab to pick' : '', m.unlisted]
            .filter(Boolean)
            .join(' · ')
        : this.keysSay(m);
    return v_flex()
      .id(`${v.key}-menu`)
      .w_full()
      .p(4)
      .rounded(10)
      .bg(t.popover ?? t.surface)
      .border_1()
      .border_color(t.line)
      .shadow_md()
      .text_size(SIZE.small)
      .children(shown.map(row))
      .child(
        h_flex()
          .px(8)
          .pt(4)
          .pb(2)
          .gap(10)
          .justify_between()
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          // (One line in a narrow pane too: the words give way, the count stays.)
          .child(div().flex_1().min_w(0).truncate().child(hint))
          .child(div().flex_none().child(count ?? ''))
      );
  }

  options(t, rows, onPick) {
    const v = this.v;
    return v_flex()
      .id(`${v.key}-options`)
      .w(320)
      .p(4)
      .rounded(10)
      .bg(t.popover ?? t.surface)
      .border_1()
      .border_color(t.line)
      .shadow_md()
      .text_size(SIZE.small)
      .children(
        rows.map((row, index) =>
          h_flex()
            .id(`${v.key}-option-${index}`)
            .w_full()
            .min_h(34)
            .px(8)
            .py(4)
            .gap(8)
            .items_center()
            .rounded(6)
            .cursor_pointer()
            .hover(s => s.bg(t.hover))
            .when(Boolean(row.current), el => el.bg(t.selected))
            .on_click((_e, cx) => {
              this.picker = null;
              onPick(row, cx);
              cx.notify();
            })
            .child(
              row.glyph
                ? icon(row.glyph, 13, row.color ?? t.muted)
                : div().w(13)
            )
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .child(div().text_color(t.foreground).child(row.label))
                .when(Boolean(row.about), el =>
                  el.child(
                    div()
                      .text_size(SIZE.tiny)
                      .text_color(t.dim)
                      .truncate()
                      .child(row.about)
                  )
                )
            )
            .when(Boolean(row.current), el =>
              el.child(icon('check', 12, t.accent))
            )
        )
      );
  }

  // A control under the box. Its list is built only while it is open: `rows()` is called
  // then, and a list of nothing opens nothing.
  control(t, id, label, glyph, color, rows, onPick) {
    const v = this.v;
    const open = this.picker === id;
    const list = open ? rows() : [];
    const trigger = h_flex()
      .id(`${v.key}-ctl-${id}`)
      .h(24)
      .px(7)
      .gap(5)
      .items_center()
      .flex_none()
      .rounded(6)
      .cursor_pointer()
      .text_size(SIZE.tiny + 0.5)
      .text_color(color ?? t.muted)
      .hover(s => s.bg(t.hover))
      .when(open, el => el.bg(t.selected))
      .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        this.picker = this.picker === id ? null : id;
        cx.notify();
      })
      .child(icon(glyph, 12))
      .child(div().child(label))
      .child(icon('chevron-down', 9, t.dim));
    return Popup.new(`${v.key}-pop-${id}`, trigger)
      .anchor('bottom_left')
      .when(list.length > 0, el => el.content(this.options(t, list, onPick)));
  }

  // The words after a command, in the box: one dim line under the text field, in its
  // font and size, of the typed text and then the words. (The field has a placeholder
  // only for an empty box and says nothing of where its text ends.) The field has no
  // background, and its own text covers the line's copy of it: one run of text, so the
  // words begin exactly where the typed text ends (after a copy in a box of its own
  // they began up to a pixel later), and a hint longer than the box ends in "…" at the
  // box's edge. Under the field it takes no click either.
  ghostLine(t, ghost) {
    const v = this.v;
    return div()
      .id(`${v.key}-ghost`)
      .absolute()
      .top(0)
      .left(0)
      .w_full()
      .truncate()
      .text_size(SIZE.text)
      .text_color(t.dim)
      .when(this.mode === 'slash', el => el.font_family(v.font))
      .child(`${this.text()}${ghost}`);
  }

  render(t) {
    const v = this.v;
    const s = this.session.state;
    const busy = isBusy(s);
    const asking = s.asks.length > 0;
    const m = this.menu();
    const walks = !this.text() || Boolean(this.past);
    const listContext = Boolean(m) || walks;
    const modeKey = shownMode(s);
    const mode = MODES[modeKey] ?? MODES.default;
    const modeColor =
      mode.tone === 'muted' ? t.muted : (t[mode.tone] ?? t.muted);
    const bash = this.mode === 'bash';
    const edge = this.error
      ? t.bad
      : bash
        ? t.magenta
        : v.keyboard.place() === 'box' || this.search
          ? alpha(t.accent, 0.7)
          : t.line;
    // (Before anything names a model, and with no list to say what "default" is: "model".)
    const using = this.modelInUse();
    const model = modelName(using.shown) || 'model';
    // While earlier prompts are looked through, Enter picks one: nothing to send.
    // (A shell line with no command is nothing to send: `submitText`.)
    const said = this.text().trim();
    const hasText = !this.search && !this.bare() && (Boolean(said) || this.files.length > 0);

    // (The mode in force is always among them, whatever the list of models says of it.)
    const modeRows = () =>
      Object.entries(MODES)
        .filter(
          ([key]) => key !== 'dontAsk' && (key !== 'auto' || key === modeKey || this.offersAuto())
        )
        .map(([key, def]) => ({
          key,
          label: def.label,
          about: def.about,
          glyph: def.glyph,
          color: def.tone === 'muted' ? t.muted : t[def.tone],
          current: key === modeKey,
        }));
    const modelRows = () =>
      (s.models ?? []).map(x => ({
        key: x.value,
        label: x.displayName ?? x.value,
        about: x.description ?? '',
        glyph: 'cpu',
        current: x === using.entry,
      }));
    // Thinking effort, where the session's model takes one: the levels its row of the
    // model list names (none: no control). Before the model in use has a row there,
    // those of the first model that takes any.
    const current = using.entry;
    const levels =
      (current
        ? current.supportedEffortLevels
        : (s.models ?? []).find(x => x.supportsEffort)?.supportedEffortLevels) ?? [];
    const effort = s.session.effort ?? s.settings?.effort ?? null;
    const effortRows = () =>
      levels.map(level => ({
        key: level,
        label: level,
        glyph: 'zap',
        current: level === effort,
      }));

    const send = div()
      .id(`${v.key}-send`)
      .size(28)
      .flex()
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(14)
      .cursor_pointer()
      .bg(hasText ? t.accent : t.selected)
      .text_color(hasText ? (t.accent_foreground ?? t.background) : t.dim)
      .when(hasText, el => el.hover(st => st.opacity(0.85)))
      .on_click((_e, cx) => cx.spawn(async cx => this.submit(cx, { person: true })))
      .child(icon('arrow-up', 15));
    const stop = div()
      .id(`${v.key}-stop`)
      .size(28)
      .flex()
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(14)
      .cursor_pointer()
      .bg(alpha(t.bad, 0.16))
      .text_color(t.bad)
      .hover(st => st.bg(alpha(t.bad, 0.28)))
      .on_click((_e, cx) => v.stop(cx))
      .child(icon('stop', 13));
    const used = s.usage.window
      ? Math.min(1, s.usage.context / s.usage.window)
      : 0;

    const platform = appWindow()?.platform;
    const field = keyedOn(
      div().id(`${v.key}-field`).w_full().key_context(CONTEXTS.box),
      'box',
      platform,
      v
    )
      .child(
        keyedOn(
          div()
            .id(`${v.key}-field-list`)
            .w_full()
            .when(listContext, el => el.key_context(CONTEXTS.list)),
          'list',
          platform,
          v
        )
          .child(
            // (A shell line with nothing typed: Backspace there is the box's, `unbang`.
            // Bound in a context of its own, which the field is in only then: every
            // other Backspace is the field's.)
            keyedOn(
              div()
                .id(`${v.key}-field-bang`)
                .w_full()
                .when(this.bang && !this.search && !this.input.value(), el => el.key_context(CONTEXTS.bang)),
              'bang',
              platform,
              v
            ).child(
            // While earlier prompts are looked through, their field stands in for the box's.
            this.search
              ? Input.new(this.search.input)
                  .w_full()
                  .text_size(SIZE.text)
                  .text_color(t.foreground)
              : Textarea.new(this.input)
                  .w_full()
                  .text_size(SIZE.text)
                  .text_color(t.foreground)
                  .when(bash || this.mode === 'slash', el => el.font_family(v.font))
            )
          )
      );

    const ghost = this.ghost(m);
    const card = v_flex()
      .id(`${v.key}-box`)
      .w_full()
      .px(12)
      .pt(10)
      .pb(8)
      .rounded(14)
      .border_1()
      .border_color(edge)
      .bg(t.codeBg)
      .on_drop((e, cx) => this.dropped(e.paths, cx))
      .when(this.files.length > 0, el => el.child(this.chips(t)))
      .child(
        h_flex()
          .w_full()
          .items_start()
          .gap(6)
          .when(bash && !this.search, el =>
            el.child(
              div()
                .pt(1)
                .font_family(v.font)
                .font_bold()
                .text_color(t.magenta)
                .child('!')
            )
          )
          .when(Boolean(this.search), el =>
            el.child(div().pt(3).child(icon('history', 13, t.accent)))
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .when(Boolean(ghost), el => el.relative().child(this.ghostLine(t, ghost)))
              .child(field)
          )
      )
      // The box's own line (why the last message did not go), whole, in a row of its
      // own: it wraps. (In the row of the controls it was one line, cut where the mode
      // and the model left off, and its last words are often what to do.)
      .when(Boolean(this.error), el =>
        el.child(
          div()
            .id(`${v.key}-box-error`)
            .w_full()
            .pt(6)
            .text_size(SIZE.tiny)
            .text_color(t.bad)
            .child(this.error)
        )
      )
      .child(
        h_flex()
          .w_full()
          .pt(6)
          .gap(4)
          .items_center()
          .child(
            this.control(t, 'mode', mode.short, mode.glyph, modeColor, modeRows, (row, cx) =>
              v.setMode(row.key, cx)
            )
          )
          .child(
            this.control(t, 'model', model, 'cpu', t.muted, modelRows, (row, cx) =>
              v.setModel(row.key, cx)
            )
          )
          .when(levels.length > 0, el =>
            el.child(
              this.control(t, 'effort', effort ?? 'effort', 'zap', t.muted, effortRows, (row, cx) =>
                v.setEffort(row.key, cx, { person: true })
              )
            )
          )
          .when(bash, el =>
            el.child(
              div()
                .px(6)
                .text_size(SIZE.tiny)
                .text_color(t.magenta)
                .child('shell command')
            )
          )
          .child(div().flex_1())
          .when(this.sending > 0, el =>
            el.child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child('sending…')
            )
          )
          .when(used > 0, el =>
            el.child(
              h_flex()
                .id(`${v.key}-ctx`)
                .flex_none()
                .gap(5)
                .px(4)
                .items_center()
                .cursor_pointer()
                .text_size(SIZE.tiny)
                .text_color(used > 0.85 ? t.bad : used > 0.7 ? t.warn : t.dim)
                .tooltip(
                  `${tokens(s.usage.context)} of ${tokens(s.usage.window)} tokens in context`
                )
                .on_click((_e, cx) => v.runLocal('context', '', cx))
                .child(
                  div()
                    .w(34)
                    .h(4)
                    .rounded(2)
                    .bg(t.selected)
                    .child(
                      div()
                        .h(4)
                        .rounded(2)
                        .w(Math.max(2, Math.round(34 * used)))
                        .bg(used > 0.85 ? t.bad : used > 0.7 ? t.warn : t.muted)
                    )
                )
                .child(div().child(`${Math.round(used * 100)}%`))
            )
          )
          .when(busy && !asking, el => el.child(stop))
          .child(send)
      );

    const suggestion = this.offered();
    const notes = [...(s.pluginStatus?.entries?.() ?? [])];
    return v_flex()
      .w_full()
      // A card over the box takes the room the box leaves: it is drawn again when the
      // box grows or shrinks by itself (a line more typed is no frame of the pane).
      .on_size_change((size, cx) => {
        if (size.height !== this.tall && asking) cx.notify();
        this.tall = size.height;
      })
      .when(Boolean(suggestion), el =>
        el.child(
          h_flex()
            .id(`${v.key}-suggestion`)
            .w_full()
            .pb(6)
            .gap(6)
            .items_center()
            .cursor_pointer()
            .text_size(SIZE.small)
            .text_color(t.dim)
            .hover(st => st.text_color(t.foreground))
            .on_click((_e, cx) => {
              this.acceptSuggestion(cx);
              this.input.focus();
            })
            .child(
              div()
                .px(5)
                .h(17)
                .flex()
                .items_center()
                .rounded(4)
                .border_1()
                .border_color(t.line)
                .text_size(SIZE.tiny)
                .child('tab')
            )
            .child(div().flex_1().min_w(0).truncate().child(suggestion ?? ''))
        )
      )
      .child(
        Popup.new(`${v.key}-pop-list`, card)
          .w_full()
          .anchor('bottom_left')
          .when(Boolean(m), el =>
            el.content(
              div()
                .w(Math.max(320, Math.min((v.size.width || 800) - 48, 860)))
                .pb(6)
                .child(this.list(t, m))
            )
          )
      )
      .children(
        notes.map(([plugin, text], index) =>
          div()
            .id(`${v.key}-plugin-status-${index}`)
            .w_full()
            .pt(4)
            .px(4)
            .truncate()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            // (A plugin's name and its words: one plain line, format.js `plainLine`.)
            .child(`${plainLine(plugin, 60)}: ${plainLine(text, 400)}`)
        )
      );
  }
}
