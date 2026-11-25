// What only the terminal's Claude Code can do, done there.
//
// The pane drives Claude Code without a terminal, and that Claude Code names the commands
// it has (the "/" list shows them). The commands of its terminal UI are not among them and
// do not run there ("/ship": "Nothing started. Claude Code's built-in /ship doesn't start
// in this kind of session. Run claude in a terminal, and type it there."). Nobody writes
// each of them again for the pane: this module
//   - asks Claude's machine which commands the program defines (builtins.py reads them
//     from the program's own text), once for each version a conversation runs (`look`);
//   - gives the "/" list those that neither the pane nor the running Claude Code has, as
//     rows that say "terminal" (`rows`);
//   - types a line into the prompt of the Claude Code a terminal runs, and does NOT press
//     Enter there (`typeInto`): the person does, in the real UI, for every command alike.
//     ("/ship" commits and pushes only where it can tell that he typed it himself: the
//     pane relays his line and leaves the deciding key to him.)
//   - takes the conversation back when that Claude Code has ended (`back`), and says how
//     to run a command that Claude Code said this kind of session cannot run (`hint`).
// The hand-over itself is /terminal's (commands.js `openInTerminal`).
import {
  appHome,
  checking,
  exec,
  focused,
  hc,
  panes,
  readTextFile,
  run as runApp,
  terminals,
} from 'herdr';

import { TERMINAL_ONLY, commandNamed, resumedIn } from './commands.js';
import { plainLine, unhidden } from './format.js';
import { MOD, terminalComingBy } from './transport.js';

const NAMED = /^[a-z][a-z0-9_:-]{0,48}$/; // a command's name as builtins.py says it
const LOGIN = /^[a-z][a-z0-9-]{0,39}$/; // a word of a command's `availability`, as builtins.py says it
const VERSION = /^\d+\.\d+\.\d+[0-9A-Za-z.+-]{0,24}$/;
const MOST = 300; // rows taken of one answer
const SCAN_MS = 20000; // what the reading is given there (it takes two seconds, and none where it is kept)
const AGAIN_MS = 60000; // an asking that got no answer: how soon it is asked again
const TRIES = 3; // …and how often in all, for one version
// How long the terminal's Claude Code has to show its prompt. It asks first where it has
// a question of its own (whether he trusts a folder, each time for an added one), and
// says no status until he answered: the terminal stays over the tab meanwhile.
const PROMPT_MS = 120000;
const KEYS_MS = 10000; // what herdr-core is given to press the keys
// How long the app has to list the terminal it was asked to open, where a line of
// his waits to be typed there (`typeThere`). Nothing is lost by that wait but time,
// and only where the app made no terminal: the line is held and comes back whole,
// and the conversation is taken back. Concluded early, a terminal that came up
// after all had not his line, and his next Enter opened a second one beside it.
// (It was five seconds. Nothing has shown how long the app can take.)
const LISTED_MS = 20000;
// What the wait was, kept where waiting longer loses something:
//   - plain /terminal: nothing of his waits, and nobody looks at the app's list but
//     the clock, once a second. A terminal that opened and ended within that second
//     ("No conversation found") was never seen: the pane would say "in a terminal"
//     for twenty seconds over a terminal that flashed and went. (A look of its own
//     for that, a tenth of a second apart, kept everything that waits for what the
//     pane spawned waiting with it.) What a conclusion that comes early costs there
//     is held another way: `unseen`, `Builtins.late`;
//   - the terminal's pane has so long once the terminal is known (without the pane
//     the line is typed all the same);
//   - from so long after the ask, a terminal that is not listed as it was asked for
//     is taken by the conversation and the program (`pickedUp`): not any more, that
//     one is asked at the last look alone;
//   - the way back, hurried by his Enter at the door (`Builtins.sooner`).
const SOON_MS = 5000;
const LIST_NAP_MS = 100; // …between two looks at its lists
// The way back asks the daemon for the start (`Builtins.back`), and where that did
// not bring the conversation here it asks again: RETAKE_MS later, then twice as long
// each time. Up to RETAKE_MOST_MS where the daemon was asked (it refused: a Claude
// Code has the conversation, and for as long as that one runs every asking starts a
// daemon that reads the conversation back and ends); up to LINK_MOST_MS where the
// asking itself failed (the link: nothing was started, and nothing says for how
// long). (It was six times, ten seconds apart, and then never again: a Claude Code
// the list never shows that outlived the minute left the pane "in a terminal" until
// his word.)
const RETAKE_MS = 10000;
const STATUS_MS = 4000; // what the daemon is given to say whether its Claude Code runs
const RETAKE_MOST_MS = 3600000;
const LINK_MOST_MS = 60000;
const DOUBLINGS = 16; // (the wait is doubled so often at the most, whatever the count)
const LATE_MS = 120000; // how long after its time a terminal that appears is still said to be late
const SAID_MS = 60000; // how long his "/" line waits for Claude Code's word that it does not start here
const GONE_LOOKS = 2; // looks in a row without the terminal before the conversation is taken back
const NAP_MS = 500; // between two looks for the prompt of the terminal's Claude Code (twice a look of the clock's)
const DRAW_MS = 3000; // a pane at rest asks to be drawn, to learn whether it is looked at: how often
// The word on a row of the "/" list, where a skill says "skill" and a plugin its name.
export const IN_TERMINAL = 'terminal';
// …and on the row of a command the program gates by a function the reading cannot
// evaluate (builtins.py "gated": an `isEnabled` or `isHidden` that is no constant;
// 27 of 2.1.331's 45 terminal names, /update among them): whether the terminal's
// Claude Code offers it is not known here, and the mark promises no more.
export const MAY_BE_TERMINAL = 'terminal?';
const OFF = 64; // names the helper says the program switched off, at most
// Claude Code's own word for a command this kind of session cannot run and its
// terminal can (`local_command_outcome.kind`, kept on the note: store.js). By the word,
// not by the words: 2.1.331 says "doesn't start in this kind of session" of four names
// and "/NAME isn't available in this environment." of every other, all under this.
export const UNAVAILABLE_HERE = 'unavailable_headless';
// …and its words, under the same word, for a command a setting turned off ("Nothing
// started. Claude Code's built-in /ship is turned off while CLAUDE_CODE_DISABLE_SHIP is
// set."): a terminal's Claude Code would not run that one either.
const TURNED_OFF = / is turned off while /;

// What the helper answered, as rows the pane can trust the shape of: each name one a
// person can type, each description and hint one plain line (a character that does not
// show is written out, format.js `plainLine`), capped as the list's other rows are.
// `availability`: the logins the program offers the command to (commands.js
// `needsLogin`), a list of at most eight plain words, or null: every login, and
// whatever else stands there (nothing is refused by what the pane cannot read).
// `gated`: true where the helper said so, and only then there (MAY_BE_TERMINAL).
export function scanned(said) {
  const out = [];
  const seen = new Set();
  const list = Array.isArray(said?.commands) ? said.commands : [];
  for (const c of list) {
    if (out.length >= MOST) break;
    if (
      !c ||
      typeof c !== 'object' ||
      typeof c.name !== 'string' ||
      !NAMED.test(c.name) ||
      seen.has(c.name)
    )
      continue;
    seen.add(c.name);
    const text = (value, max) =>
      typeof value === 'string' ? plainLine(value, max) : '';
    out.push({
      name: c.name,
      aliases: (Array.isArray(c.aliases) ? c.aliases : [])
        .filter(a => typeof a === 'string' && NAMED.test(a) && a !== c.name)
        .slice(0, 8),
      description: text(c.description, 200),
      hint: text(c.hint, 80),
      availability:
        Array.isArray(c.availability) && c.availability.length <= 8 && c.availability.every(word => typeof word === 'string' && LOGIN.test(word))
          ? [...c.availability]
          : null,
      ...(c.gated === true ? { gated: true } : {}),
    });
  }
  return out;
}

// The names the helper said the program switches off for everybody (builtins.py
// "off"): names a person can type, OFF at most. No rows: Claude Code answers such a
// name as "not available here", a terminal's has no such command either, and the pane
// says nothing of a terminal for it (`hint`).
export function switchedOff(said) {
  const list = Array.isArray(said?.off) ? said.off : [];
  return [...new Set(list.filter(name => typeof name === 'string' && NAMED.test(name)))].slice(0, OFF);
}

// One asking of Claude's machine: the commands of the program this conversation runs.
// The helper's source goes in one argument, as send.py's does (transport.js `sendTo`):
// it is small, and a file of its own in the state folder would be one more thing to
// place and to check. `version`: what Claude Code said it is. The program: the one the
// daemon said it started (its start line, store.js `spawn`: one answer to "which
// program is claude" for the daemon and for this reading; the helper's own search
// looks on herdr-core's PATH, the daemon's on the login shell's, and with two installs
// the pane listed the commands of the one that does not run). Where the start line
// names none: the one the pane's options name, else `claude` as the shell there finds
// it (builtins.py `program`). Whichever it comes to, the helper answers no command of
// a program that names another version than `version`.
async function scan(session, version) {
  const source = await readTextFile(`${appHome()}/mods/${MOD}/builtins.py`);
  if (!source) throw new Error("builtins.py is missing from the mod's folder");
  const args = ['-I', '-c', source, 'scan'];
  if (VERSION.test(version ?? '')) args.push('--version', version);
  const started = session.state.session.program;
  // (One line of a path, as an argument can carry it.)
  // eslint-disable-next-line no-control-regex
  const path = value => typeof value === 'string' && value !== '' && value.length <= 1024 && !/[\u0000-\u001F\u007F]/.test(value);
  const named = path(started) ? started : session.opts?.env?.MY_CLAUDE_BIN;
  if (path(named)) args.push('--bin', named);
  const call = exec('python3', args, { on: session.machine, timeout: SCAN_MS });
  const result = await session.guard(
    call,
    SCAN_MS + 6000,
    'reading the commands'
  );
  if (result.code !== 0) throw new Error(`python3 exited ${result.code}`);
  const said = JSON.parse(result.stdout);
  const rows = scanned(said);
  // builtins.py says `reason` where it could not read the program, and where its time
  // cut the reading short (a loaded machine). That is not the program's list: with no
  // command it is an asking that failed, and with some it is what there is until a
  // whole one comes (`look` asks again either way).
  if (said?.reason && !rows.length) throw new Error(String(said.reason));
  return { rows, whole: !said?.reason, off: switchedOff(said) };
}

// What `hc keys` presses, one word a character (seen with Herdr 0.1.17): a small letter,
// a digit, "space", "shift+a" for a capital, and these signs. Any other character (! " #
// $ % & ( ) * + : < > ? @ ^ _ { | } ~, a letter of another script) makes the whole call
// fail with "unknown key", nothing typed: such a line is not typed at all.
const AS_IS = new Set("abcdefghijklmnopqrstuvwxyz0123456789',-./;=[\\]`");
export function keysFor(text) {
  const keys = [];
  for (const ch of String(text)) {
    if (ch === ' ') keys.push('space');
    else if (AS_IS.has(ch)) keys.push(ch);
    else if (ch >= 'A' && ch <= 'Z') keys.push(`shift+${ch.toLowerCase()}`);
    else return { odd: ch };
  }
  return { keys };
}

// Whether a line cannot be typed into a prompt as one line of his: it has a line break,
// a control character (an escape begins a key of the terminal's own) or one that does
// not show.
export function unfit(line) {
  const text = String(line);
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u001F\u007F]/.test(text) || unhidden(text) !== text;
}

// -- the hand-over ---------------------------------------------------------------------------
//
// BY THE FACT, NOT THE MEMORY. Where a conversation is has two facts, and both outlive
// a pane:
//   the app's list of terminals   whether one that has this conversation is in it
//                                 (commands.js `resumedIn`);
//   the daemon                    whether it handed the conversation off (its log's
//                                 word, `session.handedOff`: every pane of the slot
//                                 reads it, a pane loaded anew too), and whether a
//                                 Claude Code holds the conversation (bridge.py
//                                 `holder_of`, asked by a start: beside a holder the
//                                 start is refused, and the log says so again).
// What a pane remembers of a hand-over (the record below, the watch of `Builtins`) is
// lost when the mod is loaded anew, unknown to a second pane's module, and wrong after
// an answer the link lost. It used to decide: a pane loaded anew while Claude Code
// ended here, a stop whose answer was lost, a second Enter over a stop that was
// answered early, the pane that pressed Enter closing in the middle: each left "in a
// terminal" for good with none opened; a reload before the terminal was listed let a
// second one open. So the two rules that keep a conversation in one place go by the
// facts:
//   THE WAY BACK (`Builtins.back`). A pane that says "in a terminal" while NO terminal
//     with the conversation is in the app's list asks the daemon for the start,
//     whatever it remembers: once the list has had the time it can be late (LISTED_MS,
//     from this pane's first look that found it so), and only while it is looked at.
//     The daemon judges. Beside a Claude Code that has the conversation the start is
//     refused: the pane says so in the daemon's words and asks again, ever more rarely
//     (RETAKE_MS, doubled each time). An asking the link lost is asked again too.
//   THE DOOR (commands.js `openInTerminal`). A terminal is opened only for a
//     conversation that is here (or asleep and never handed off). One the pane says is
//     in a terminal has a terminal in the list ("in one already"), or has none: the
//     door opens nothing then, and the way back is hurried (`sooner`): the daemon's
//     answer to that start is what says whether a Claude Code still has it. (One
//     exception, by memory: `bare`, below.) Before it opens anything it asks the slot
//     where the conversation is (transport.js `startedWith`): a pane that has not read
//     the log's line of another pane's hand-over learns it there.
//   A MESSAGE (transport.js `route`, `send`) goes by the same word: before anything
//     is started for a daemon that is gone, a pane that has read no word of a hand-over
//     asks the slot (26R5: `handedOff` of the asking pane alone let a message start
//     Claude Code here beside the terminal another pane had opened).
// What the memory still decides, each with the fact that corrects it:
//   - HIS LINE and the box it stood in: what is typed into the terminal, and what
//     comes back. Nothing else holds it, so it is kept beside the draft from his Enter
//     until it is typed or his again (composer.js `toTerminal`): a pane loaded anew
//     has it in its box.
//   - "A TERMINAL WAS ASKED FOR A MOMENT AGO" (`asked`, until `settled`): the list may
//     not have it yet and its program may be no process yet, so neither fact can say
//     it. For that time nothing else opens (`underWay`), nothing starts Claude Code
//     here (`coming`: transport.js `route`), and the way back waits. Corrected by the
//     list within LISTED_MS, and after that by the daemon's refusal of the start.
//   - which terminal is the one asked for (`asked.argv`, `asked.listed`): for the
//     typing alone. Forgotten, nothing is typed, and the line is in the box.
//   - "a terminal with it was in the list" (`Builtins.there`): the daemon is asked two
//     looks after it left the list, not LISTED_MS after. Corrected by its answer.
//   - "Claude Code was told to end here, and the terminal asked for is not there"
//     (`early`: none was asked for, or its time is over): the same, sooner. Corrected
//     by the daemon's answer.
//   - "this pane's own hand-over ended Claude Code here and asked for NO terminal"
//     (`bare`: the stop was answered early, the keyboard did not come back): the one
//     conversation "in a terminal" that the door goes on with, since the pane told
//     him to press Enter again. Corrected by the list (a terminal with it: "in one
//     already", looked at again once Claude Code has ended here), and by the daemon
//     once the way back has asked it (`askedBack`: ten seconds and two looks after
//     the stop's answer): from then on the door is shut as for any conversation
//     that is not here. (A Claude Code started on it from elsewhere that the list
//     does not show: the daemon refused the pane's start beside it, the pane said so,
//     and two minutes later /terminal opened a terminal beside it all the same.)
//   - that the pane said "no terminal appeared" (`said`, `missed`, `here`): only to
//     say of one that appears afterwards that it is late.
//
// ONE record for a slot, from his Enter (or /terminal) until the terminal is in the
// app's list and has his line, or the hand-over failed:
//   - commands.js `openInTerminal` makes it, and opens nothing while one is under way.
//     (Enter on "/ship high" clears the box and shows nothing while Claude Code ends
//     here, a second or more over ssh. He pressed Enter again, or typed /terminal: a
//     second terminal opened, two Claude Codes on one conversation, his line twice in
//     the first one's prompt.)
//   - `typeThere` finds the terminal by what the record says was asked, and which
//     terminals were listed then (`openedFor`); `typeInto` types nothing while the
//     conversation is here again.
//   - `back` learns from it that a terminal was opened from here whose time is over:
//     it need not wait for the list.
// For a slot, not a pane: two panes may show one conversation. Kept in this module:
// a pane that was loaded anew knows nothing of it, and goes by the facts.
const HANDOVERS = new Map(); // the slot (`slotKey`) → its HandOver
const slotKey = session => JSON.stringify([session.machine ?? null, session.slot ?? null]);

export class HandOver {
  constructor(session, { id, line, box, from }) {
    this.by = session; // the session it began in
    this.id = id; // the conversation (null: none yet, a plain Claude Code opens)
    this.line = line; // what is typed there (null: nothing, the terminal stays beside)
    this.box = box; // the box as he pressed Enter on it, { text, pastes } (null: he typed /terminal)
    this.from = from; // this pane as the app names it (`paneNow`; null: not known)
    this.left = false; // Claude Code has ended here for it
    this.asked = null; // what the app was asked to open: { argv, listed, at } (the terminals listed then; when)
    this.seen = false; // its terminal was in the app's list
    this.over = false; // nothing more is done for it: typed, or beside, or failed
    this.said = false; // that the app never listed one has been said
    this.notBefore = 0; // the daemon is not asked for the start before (`stillEnding`)
    this.here = false; // the conversation was here again since its terminal was missed (kept only to say a late one: `kept`)
  }

  // Whether the terminal asked for has had its time: it was in the app's list, or the
  // look for it is over. With a line that look is the typing's (`typeThere`, which
  // ends the record); with none (plain /terminal) nobody types, the record is over
  // once the app was asked, and the clock's look (`back`) has SOON_MS to find it.
  settled() {
    if (this.seen) return true;
    if (!this.over) return false;
    return this.line !== null || !this.asked || Date.now() - this.asked.at >= SOON_MS;
  }

  // Whether nothing else may be opened for the slot: it is still under way. (With a
  // line, until that is typed or given back: its terminal is in the list long before.)
  underWay() {
    return !this.over || !this.settled();
  }

  // What `back` asks: whether, as far as this record knows, the conversation left
  // this pane for a terminal that the list need not be waited for: none was asked
  // for (the stop was answered early, the keyboard did not come back), or the one
  // asked for has had its time (it was in the list, or the look for it is over).
  // Either way, where no terminal has the conversation now, nothing has it, and the
  // daemon is asked two looks later. (Memory: without it the pane asks all the same,
  // LISTED_MS after it first found no terminal in the list.)
  early() {
    return this.left && !this.here && this.settled() && Date.now() >= this.notBefore;
  }

  // The stop was answered with Claude Code still running here (commands.js
  // `openInTerminal` opens nothing then). The daemon goes on ending it, and its log
  // says "terminal" already (bridge.py `put_down`): the conversation left this pane
  // for a terminal nobody asked for, and `back` takes it back, not at once (the
  // daemon is still ending).
  stillEnding() {
    this.left = true;
    this.notBefore = Date.now() + RETAKE_MS;
  }

  // Whether Claude Code ended here for it and no terminal was asked for: the
  // conversation is "in a terminal" by the daemon's word, and by this record nothing
  // has it. The door goes on with such a one (commands.js `openInTerminal`).
  bare() {
    return this.left && !this.asked && !this.here;
  }

  // Whether the pane said that the app listed no terminal, and none has been in the
  // list since: one that appears now is late (`back` says so).
  missed() {
    return this.said && !this.seen;
  }

  // Whether the terminal asked for a conversation that left this pane has never been
  // in the app's list though its time is over: its Claude Code may run all the same.
  // (For the door's sentence alone, commands.js `openInTerminal`: that nothing opens
  // for a conversation that is not here is the door's rule, with a record or none.)
  unseen() {
    return this.left && Boolean(this.asked) && this.over && !this.seen && !this.here;
  }

  // Whether it is kept though it is over and the conversation is here: a terminal
  // that was missed may still appear (LATE_MS past its time: kept to say so, and
  // for nothing else, `here`), and the log's word of a stop that was answered early
  // may not have been read yet.
  kept() {
    if (Date.now() < this.notBefore) return true;
    return this.missed() && Boolean(this.asked) && Date.now() - this.asked.at < LISTED_MS + LATE_MS;
  }

  // Whether the conversation it took from here is here again: nothing is typed then.
  takenBack() {
    return this.left && !this.by.handedOff;
  }

  // Whether the terminal was asked of the app for a conversation that left this pane,
  // and nobody can know yet whether its Claude Code runs: it has not been in the app's
  // list, and its time to be listed is not over. Nothing starts Claude Code here on
  // the conversation meanwhile (transport.js `route` asks, for every pane of the slot).
  coming() {
    return this.left && Boolean(this.asked) && !this.settled();
  }

  // It is over. What it knows stays where a conversation left this pane, until that
  // is here again, and where the terminal asked for has not had its time (`back`
  // forgets it then). (With no conversation yet it was forgotten at once: /terminal,
  // and Enter on a line for the terminal before the app had listed the first one,
  // opened a second, and the line was typed into the first.)
  end() {
    this.over = true;
    if (!this.left && this.settled()) this.forget();
  }

  forget() {
    const key = slotKey(this.by);
    if (HANDOVERS.get(key) === this) HANDOVERS.delete(key);
  }
}

// The slot's hand-over, under way or over, or null. (One whose pane closed is none: its
// looks ended with the pane's clock.)
export function handOverOf(session) {
  const had = HANDOVERS.get(slotKey(session)) ?? null;
  if (had?.by.closed) had.forget();
  return had?.by.closed ? null : had;
}

terminalComingBy(session => handOverOf(session)?.coming() ?? false);

// The slots whose conversation a pane of this module is asking the daemon for right
// now (`Builtins.back`): the slot (`slotKey`) → the session that asks. ONE asking at
// a time for a slot, whichever pane's. (Two panes on one conversation come due in the
// same second: both saw the terminal leave the list. Each asked the daemon's `status`
// before the other's start had arrived, and both told it to start: the daemon ended
// the Claude Code it was starting and started over.) A session that closed asks
// nothing any more: what it had out never answers.
const RETAKING = new Map();

// A hand-over begins (commands.js `openInTerminal`, which asked `handOverOf` first).
export function handOverBegins(session, what) {
  const record = new HandOver(session, what);
  HANDOVERS.set(slotKey(session), record);
  return record;
}

// This pane as the app names it, at his Enter: the pane the app calls focused, where
// that is this pane as far as the pane knows (keyboard.js `own`: by a press in it, or
// by its Agent's place in the layout; else the keyboard is in one of this pane's own
// places and the focused pane is one of the mod's). Null where that cannot be said (a
// send nobody pressed for, with the keyboard elsewhere; an app that names no pane): the
// terminal then opens where the keyboard is, as it always did.
export function paneNow(v) {
  const at = focused();
  const keyboard = v.keyboard;
  if (!at?.pane || !keyboard?.own) return null;
  const own = keyboard.own();
  if (own) return own === at.pane ? own : null;
  return keyboard.place() !== null && panes().some(p => p.pane === at.pane && p.mod === MOD) ? at.pane : null;
}

// The one rule by which a terminal's Claude Code "has ended", for whoever watches one
// (`typeInto`: the terminal a line is to be typed into; `back`: the one that has the
// conversation): it was in the app's list, live, and has not been for `looks` looks in
// a row. The app takes an ended terminal off its list and closes its pane; a list that
// misses one for a moment is no end, and one that was never listed has not begun.
// `watch`: { there, gone }, kept by who looks. (They decided it two ways: `typeInto`
// only by a listed terminal's state, which an ended one does not have: it is not
// listed. He quit Claude Code at its trust question; the pane took the conversation
// back in seconds, and two minutes later his clipboard was written over under "Type
// it there yourself".)
function endedBy(watch, listed, looks) {
  if (listed) {
    watch.there = true;
    watch.gone = 0;
    return false;
  }
  if (!watch.there) return false;
  watch.gone += 1;
  return watch.gone >= looks;
}
// What `typeInto` answers where it ended before its prompt came up: nowhere to type.
export const ENDED_THERE = 'Claude Code ended there';
// …and where the conversation is here again when the prompt is up: nothing is typed.
export const TAKEN_BACK = 'the conversation is here again';

// `text` typed into the prompt of the Claude Code that the terminal `address` runs, and
// NOT submitted. Answers null when it stands there, else why not, as the end of a
// sentence ("Not typed in the terminal: …"), or ENDED_THERE; then nothing was typed.
// `seen`: the terminal was in the app's list already (the address came from there).
//   - Only once the prompt is up: the terminal says "idle" (the app's list, `status`:
//     Claude Code reports it). Typed earlier, the keys would go to whatever is on the
//     screen: a question of Claude Code's own, where a digit picks an answer.
//   - By `hc keys`, which presses keys and no Enter. Never `hc send` (it pastes and
//     presses Enter), never the line as an argument of `claude` (that submits it too).
//   - Not while the conversation is here again (`record`: the hand-over, `takenBack`):
//     a prompt that comes up then is waited past, and TAKEN_BACK is the answer where
//     the time runs out so. (A list that missed the terminal for two looks made `back`
//     ask for the conversation, and the line was typed afterwards all the same.)
//   - A line with a character that cannot be pressed is said so once the terminal
//     is in the list, not before: said at once, "type it there yourself" stood over a
//     terminal that had ended meanwhile, with his clipboard written for it.
export async function typeInto(v, address, text, seen = false, record = null) {
  const { keys, odd } = keysFor(text);
  const until = Date.now() + PROMPT_MS;
  const watch = { there: seen, gone: 0 };
  // (So many looks at the most, whatever the clock says.)
  for (let look = 0; ; look += 1) {
    const there = terminals().find(t => t.address === address);
    const live = there?.state === 'live';
    if (live && record) record.seen = true;
    const taken = record?.takenBack() ?? false;
    if (live && !keys) return `it has a character the pane cannot type there (${unhidden(odd)})`;
    if (live && there.status === 'idle' && !taken) break;
    if (endedBy(watch, live, GONE_LOOKS * 2)) return ENDED_THERE;
    if (Date.now() >= until || look >= PROMPT_MS / NAP_MS)
      return taken ? TAKEN_BACK : `Claude Code's prompt did not come up there within ${PROMPT_MS / 60000} minutes`;
    await v.session.nap(NAP_MS);
  }
  let done;
  try {
    done = await v.session.guard(
      hc(['keys', address, ...keys]),
      KEYS_MS,
      'hc keys'
    );
  } catch (e) {
    return `herdr-core did not type it (${plainLine(e?.message ?? e, 120)})`;
  }
  if (done?.code === 0) return null;
  return `herdr-core did not type it (${plainLine(done?.stderr || done?.stdout || `exit ${done?.code}`, 120)})`;
}

// The terminal the app opened at the pane's ask (`asked`: the hand-over's { argv, listed
// }): the live one that was not listed before the ask and runs what was asked, word
// for word. The first word, the program, also where the app lists it as the path it
// was found at ("/home/u/.local/bin/claude" for `claude`): by the path's last part,
// which is only ever a bare name that was asked for. A path that was asked for is
// compared whole (another program of that name is another), and so is every later word.
// THE way a terminal to type into is found, with a conversation and without one. (With
// one it was looked for first by the conversation alone, commands.js `resumedIn`, which
// asks neither that the terminal is new nor what it runs: a new terminal listed a look
// before the asked one got his line once it said idle.)
const sameProgram = (listed, asked) => listed === asked || listed.slice(listed.lastIndexOf('/') + 1) === asked;
const openedFor = asked =>
  asked
    ? (terminals().find(
        t =>
          t.state === 'live' &&
          !asked.listed.has(t.address) &&
          Array.isArray(t.argv) &&
          t.argv.length === asked.argv.length &&
          t.argv.every(
            (word, i) => typeof word === 'string' && (i === 0 ? sameProgram(word, asked.argv[0]) : word === asked.argv[i])
          )
      ) ?? null)
    : null;
// The program among the words that were asked for (commands.js `terminalArgv`: behind
// `env`, its `-u NAME` and its `NAME=value`).
function programOf(argv) {
  if (argv[0] !== 'env') return argv[0];
  let at = 1;
  while (argv[at] === '-u') at += 2;
  while (/^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[at] ?? '')) at += 1;
  return argv[at] ?? argv[0];
}
// …and where none is listed as it was asked for by the time the app's time to list one
// is over: the live one that was not listed before the ask, picks the conversation up
// (`resumedIn`) and has the asked program among its words. Nothing has shown the app
// listing a terminal's words other than as they were asked; this is for an app that
// does, and it is asked at the LAST look alone, never first: see `openedFor`. (The
// twenty seconds are for the terminal that was ASKED for. Asked at every look from
// the fifth second on, this took whatever picked the conversation up meanwhile: his
// own `claude -r ID`, typed in a shell beside the pane fifteen seconds after his
// Enter, got the line.)
function pickedUp(id, asked) {
  if (!id || !asked) return null;
  const program = programOf(asked.argv);
  const fresh = terminals().filter(
    t =>
      !asked.listed.has(t.address) &&
      Array.isArray(t.argv) &&
      t.argv.some(word => typeof word === 'string' && sameProgram(word, program))
  );
  return resumedIn(id, fresh);
}

// A look other than the clock's found the hand-over's terminal in the app's list (the
// typing's): the record says so, and the pane's own watch has the terminal from this
// look, as from a look of the clock's (`Builtins.has`, which the door asks). The
// record alone ends what keeps the door shut (`underWay`), and the clock looks once
// a second: a typing that is over at once (a line with a character the pane cannot
// type) left the door to a watch that had not looked yet.
function sawThere(v, record) {
  record.seen = true;
  if (!record.id || v.session.state.session.id !== record.id) return;
  const watch = builtinsOf(v);
  watch.of = record.id;
  watch.there = true;
  watch.gone = 0;
}

// The app was asked for a terminal, and its list showed none in time. (`left`: Claude
// Code ended here for it, and `back` asks for the conversation back. "Tries": the
// daemon refuses the start where a Claude Code has the conversation, and one the app
// lists late has it. It said "The pane takes the conversation back.")
const NOT_LISTED = (id, left, ms = LISTED_MS) =>
  `${id ? 'no terminal with this conversation' : 'no new terminal'} appeared in the app's list within ${ms / 1000} seconds.${left ? ' The pane tries to take the conversation back.' : ''}`;
const capital = text => text[0].toUpperCase() + text.slice(1);

// His line did not get into a terminal's prompt, and is his again (composer.js
// `lineBack`: whole, never over what he typed since). `text`: what the pane says of
// it, his line in it.
function lineBack(v, cx, record, text) {
  v.composer.lineBack(record.box ?? { text: record.line, pastes: new Map() }, text, cx);
}

// What follows `terminal.open` (commands.js `openInTerminal`), for the hand-over
// `record`: the terminal is looked for, and where a line is to stand in the new Claude
// Code's prompt it is typed there. `opened`: what the app answered, { pane, terminal }
// (`herdr-app do` answers so; a mod's `run` is answered nothing: the terminal is then
// the one the app lists as it was asked for, `openedFor`). `said`: a line the hand-over
// itself left to say. The record is over when this returns.
//   - The terminal is looked for LISTED_MS and so many looks, and its pane SOON_MS
//     from the look that knew the terminal: the panes' list may have the pane a look
//     later than the terminals' list has the terminal (looked for once, a pane
//     listed late was never shown alone).
//   - No terminal in the list by then: there is nowhere to type and nothing to put on
//     his clipboard for. The line is his again, and where a conversation left this
//     pane for that terminal, `back` takes it back (the record says so).
//   - With a line the terminal takes the pane's place: its pane is zoomed (`pane.zoom`:
//     "Show only this pane of its tab, or all again"), asked only where the app does
//     not show it alone already: the command is a toggle, and where he had the native
//     pane zoomed the app shows the new pane in its place, zoomed. When its Claude Code
//     ends the app closes that pane, the zoom ends, and the native pane is back whole
//     with the keyboard.
//   - Then the line is typed (`typeInto`). Where it could not be, both panes are shown
//     again, and the pane says the line for him to type, with it on the clipboard.
//     Whoever had shown the terminal alone: where the app showed it in the place of a
//     native pane he had zoomed, it was left so, and "Type it there yourself (it is on
//     the clipboard)" stood in a pane behind it, with nothing in the terminal to say
//     that a line was meant to be there. Where the terminal's Claude Code ended first,
//     or the conversation is here again: no clipboard, the line is his again.
// (With no line, plain /terminal, nothing is typed and nothing follows here: the
// clock's look, `back`, finds the terminal or says that none came.)
export async function typeThere(v, cx, record, opened, said = null) {
  const { id, line } = record;
  const first = said ? `${said} ` : '';
  let address = typeof opened?.terminal === 'string' ? opened.terminal : null;
  let pane = typeof opened?.pane === 'string' ? opened.pane : null;
  // (An address the app answered has not been seen in its list yet.)
  let seen = false;
  const until = Date.now() + LISTED_MS;
  let known = null; // the terminal is known since: { look, at }
  for (let look = 0; ; look += 1) {
    const last = look >= LISTED_MS / LIST_NAP_MS || Date.now() >= until;
    if (!address) {
      address = (openedFor(record.asked) ?? (last ? pickedUp(id, record.asked) : null))?.address ?? null;
      seen = Boolean(address);
      if (seen) sawThere(v, record);
    }
    if (address) {
      known ??= { look, at: Date.now() };
      pane ??= panes().find(p => p.terminal === address)?.pane ?? null;
    }
    const paneless = known && (look - known.look >= SOON_MS / LIST_NAP_MS || Date.now() - known.at >= SOON_MS);
    if ((address && pane) || last || paneless) break;
    await v.session.nap(LIST_NAP_MS);
  }
  if (!address) {
    // (The cause as it is: the app was asked, and its list did not show one in time.)
    record.end();
    record.said = true;
    lineBack(v, cx, record, `${first}Not typed in the terminal: ${NOT_LISTED(id, record.left)} Your line: ${line}`);
    cx.notify();
    return false;
  }
  const shown = () => panes().find(p => p.pane === pane)?.zoomed === true;
  const zoomed = Boolean(pane) && !shown();
  if (zoomed) runApp('pane.zoom', { pane });
  const why = await typeInto(v, address, line, seen, record);
  record.end();
  if (!why) return true;
  // (Only where it is still shown alone: he may have shown both panes himself.)
  if (shown()) runApp('pane.zoom', { pane });
  if (why === ENDED_THERE || why === TAKEN_BACK) {
    // Its Claude Code ended before the prompt came up: the app closed that terminal,
    // so there is nowhere to type the line and nothing to put on his clipboard for.
    // (Or the conversation is here again: what the terminal's prompt takes now is not
    // this conversation's.) The line is his again: in the box where the box is empty
    // (never over what he typed meanwhile), under the pane's line for as long as it
    // stands there.
    const how =
      why === ENDED_THERE
        ? 'Not typed: Claude Code ended in the terminal before its prompt came up.'
        : 'Not typed in the terminal: the conversation is here again.';
    lineBack(v, cx, record, `${first}${how} Your line: ${line}`);
    cx.notify();
    return false;
  }
  // On the clipboard by this alone, not as one of the pane's Copy buttons (main.js
  // `copy` tells the quote service that the text was copied from the conversation:
  // his command line would be offered as a quote).
  cx.write_to_clipboard(line);
  const text = `${first}Not typed in the terminal: ${why}. Type it there yourself (it is on the clipboard): ${line}`;
  // (While the conversation is there: a turn here is the past of this line.)
  if (v.session.handedOff) v.errorWhile(text, () => v.session.handedOff);
  else v.error = text;
  cx.notify();
  return false;
}

class Builtins {
  constructor() {
    this.commands = []; // what the program defines: [{ name, aliases, description, hint }]
    this.off = new Set(); // …and the names it switches off for everybody (`switchedOff`)
    this.askedFor = null; // the version the program's commands were last asked for (no terminal: `openedFor`)
    this.known = false; // …and that asking was answered
    this.reading = false; // …and one is under way (`look`)
    this.tries = 0;
    this.againAt = 0;
    this.kept = null; // the rows as last made: { key, rows, byName }
    this.free = () => false; // whether a name is neither the pane's nor the running Claude Code's (as `rows` last found)
    this.lately = []; // the terminals the app listed at the clock's last looks, newest first (`listedBy`)
    this.of = null; // the conversation the watch below is of
    this.there = false; // a terminal that has the conversation was there (in the list, or opened from here)
    this.gone = 0; // looks in a row that found no such terminal since
    this.none = null; // since when the pane says "in a terminal" with no such terminal in the list
    this.asks = 0; // how often the daemon was asked for the start since (`back`)
    this.askedAt = 0; // …and when last
    // …and one asking is under way. (A name of its own: this and the reading of the
    // program's commands were ONE field, `asking`, and each waited for the other. A
    // pane loaded anew over a link that drops calls: the reading hung for its 26
    // seconds, and the way back did not ask the daemon meanwhile.)
    this.retaking = false;
    this.byLink = false; // …and the last one failed with no word of the daemon's
    this.hurried = null; // the conversation he pressed Enter at the door for meanwhile (`sooner`)
    this.spawned = null; // the last start of Claude Code here that the log told of
    this.told = null; // the hand-over whose word "opened from here" was taken (HandOver `early`)
    this.drawAsked = 0;
    this.slash = null; // his last "/" line that went to Claude Code: { name, text, from, at }
  }

  // Whether a terminal has the conversation `id` as far as this watch knows (`back`):
  // one was there, and has not been missed for so many looks in a row (`endedBy`).
  has(id) {
    return this.of === id && this.there && this.gone < GONE_LOOKS;
  }

  // Each second: the program's commands are asked for where they are not known for the
  // version this conversation's Claude Code said it is. Once for a version, and again
  // for another; an asking that got no answer (the link) a minute later, three times.
  // Never by the list and never by a key: the list draws without these rows until
  // they are there.
  look(v, cx) {
    const s = v.session;
    if (v.p?.fixture || s.recorded || s.closed || checking() || this.reading)
      return;
    const version = s.state.session.version;
    if (!version) return;
    const same = this.askedFor === version;
    if (
      same &&
      (this.known || this.tries >= TRIES || Date.now() < this.againAt)
    )
      return;
    if (!same) this.tries = 0;
    this.askedFor = version;
    this.known = false;
    this.tries += 1;
    this.againAt = Date.now() + AGAIN_MS;
    this.reading = true;
    cx.spawn(async cx => {
      try {
        const found = await scan(s, version);
        // (Not for a version the conversation runs no more: another Claude Code
        // started while this was read. The next look asks for that one.)
        if (this.askedFor !== version || s.state.session.version !== version) {
          this.askedFor = null;
          return;
        }
        // (A reading that was cut short is not known: asked again as one that failed.
        // Its rows stand meanwhile, unless one that came further stands already.)
        if (found.whole || found.rows.length >= this.commands.length) {
          this.commands = found.rows;
          this.off = new Set(found.off);
        }
        this.known = found.whole;
        cx.notify();
      } catch {
        // (The list goes without them, and it is asked again: above.)
      } finally {
        this.reading = false;
      }
    });
  }

  // The rows of the "/" list's third group: the program's commands that neither the
  // pane has (commands.js) nor the running Claude Code has said it knows (its list, its
  // skills, the names of its start: composer.js `named`), by any name of theirs. Made
  // again only when one of those lists is another: the list asks at every key.
  // A command whose NAME the pane has for a command of its own (the program's
  // `restart`, which runs only in its terminal, beside the pane's /restart) is still
  // the program's under its other names that nobody has: they are a row ("/update"),
  // which says whose command it is. (The whole command was dropped: "/update" had no
  // row and went to the headless Claude Code, which knows no such command.) Not a
  // command whose name the running Claude Code said: it runs that one itself, under
  // its other names too.
  rows(state) {
    const session = state.session ?? {};
    const key = [
      state.commands,
      session.skills,
      session.slashNames,
      this.commands,
    ];
    if (this.kept && key.every((part, i) => part === this.kept.key[i]))
      return this.kept.rows;
    const taken = new Set([
      ...(session.skills ?? []),
      ...(session.slashNames ?? []),
    ]);
    for (const c of state.commands ?? [])
      for (const name of [c?.name, ...(c?.aliases ?? [])]) taken.add(name);
    const free = name => !taken.has(name) && !commandNamed(name);
    this.free = free;
    const own = new Set(this.commands.map(c => c.name));
    // (Not a name that is another command's own: that command has its row. 2.1.331's
    // "routines" is a command and another name of /schedule: it stood in both rows,
    // and which of the two Enter went by was the order of the program's list.)
    const others = c => c.aliases.filter(a => free(a) && !own.has(a));
    const rows = [];
    for (const c of this.commands) {
      const source = c.gated ? MAY_BE_TERMINAL : IN_TERMINAL;
      if (free(c.name)) {
        rows.push({ ...c, aliases: others(c), source, order: 9 });
        continue;
      }
      if (taken.has(c.name)) continue;
      const [name, ...aliases] = others(c);
      if (!name) continue;
      const description = plainLine(`Claude Code's own /${c.name}${c.description ? `: ${c.description}` : ''}`, 200);
      rows.push({ ...c, name, aliases, description, source, order: 9 });
    }
    const byName = new Map(
      rows.flatMap(row => [row.name, ...row.aliases].map(name => [name, row]))
    );
    this.kept = { key, rows, byName };
    return rows;
  }

  // The row of that group a name is, by its name or another name of it; null for a
  // name the pane or the running Claude Code has, and for one nobody knows.
  // THE ONE PLACE that says whether a name is a command of the terminal's Claude Code
  // (composer.js `terminalFor`: Enter). By the program's own commands once they are
  // read; until then, and where the reading found none (a wrapper as the program) or
  // never answered, by the table of before (commands.js TERMINAL_ONLY), under the same
  // rule of whose name it is. Such a name is no row of the list (its rows are the
  // program's), and Enter on it opens the terminal as on any other.
  named(name, state) {
    this.rows(state);
    let row = this.kept.byName.get(name) ?? null;
    if (!row && !(this.known && this.commands.length) && TERMINAL_ONLY.has(name) && this.free(name))
      row = { name, aliases: [], description: '', hint: '', source: IN_TERMINAL, order: 9 };
    // (The table holds only what is a terminal's in every version seen: a name one
    // version runs headless, "/doctor", goes to Claude Code as typed, and its answer
    // says where it runs: `hint`.)
    // (What the command needs of a login is asked of this row: commands.js `needsLogin`.
    // The table's row says nothing of it.)
    return row;
  }

  // His "/" line went to Claude Code as it is (composer.js `submitText`): what comes
  // back for it is looked at (`hint`).
  sent(name, text, state) {
    this.slash = { name, text, from: state.items.length, at: Date.now() };
  }

  // Claude Code answered his "/" line with its word for a command that only its
  // terminal UI runs (UNAVAILABLE_HERE): the pane says, in its line, how to run it.
  // (For a name the program's text did not give, or while that text is not read: the
  // others never get here, Enter on them opens the terminal.) News, not a failure.
  // Not where the answer says a setting turned the command off: Claude Code's own
  // sentence stands, and the pane promises nothing of a terminal. Nor for a name the
  // program itself switches off for everybody (`off`: "/version" in 2.1.331; Claude
  // Code says the same word of it, and its terminal has no such command: following
  // the hint ended Claude Code here for nothing).
  // WHAT THE SENTENCE SAYS IS WHAT THE PANE KNOWS: "runs only in a terminal's Claude
  // Code" where the program's text, read since, gives the name as a command that
  // nothing gates; for every other name (no row: the answer is all the pane has; a
  // gated row) "may run" there, and no more.
  hint(v, cx) {
    const sent = this.slash;
    if (!sent) return;
    if (Date.now() - sent.at > SAID_MS) return void (this.slash = null);
    const said = v.session.state.items
      .slice(sent.from)
      .some(
        row =>
          row.kind === 'notice' &&
          row.subtype === 'command_output' &&
          row.outcome === UNAVAILABLE_HERE &&
          !TURNED_OFF.test(String(row.text))
      );
    if (!said) return;
    this.slash = null;
    if (unfit(sent.text) || this.off.has(sent.name)) return;
    this.rows(v.session.state);
    const row = this.kept.byName.get(sent.name);
    const runs = row && !row.gated ? 'runs only' : 'may run';
    // (A line with a character the pane cannot type there is opened and not typed:
    // "/ship:steward" is a real command. The hint promises no more than that.)
    const { odd } = keysFor(sent.text);
    v.error = odd
      ? `/${sent.name} ${runs} in a terminal's Claude Code. /terminal ${sent.text} opens one on this conversation; the line has a character the pane cannot type there (${unhidden(odd)}): type it there yourself.`
      : `/${sent.name} ${runs} in a terminal's Claude Code. /terminal ${sent.text} opens one on this conversation with that typed, for you to press Enter there.`;
    v.failed.news = true;
    cx.notify();
  }

  // The way back, BY THE FACT (the head of the hand-over's part): the pane says "in a
  // terminal", and no terminal with the conversation is in the app's list (commands.js
  // `resumedIn`). Then nothing may have it, and the pane asks the daemon for the
  // start, as its "Continue here" does, once it is looked at. The daemon judges: it
  // starts no Claude Code beside one that has the conversation (bridge.py `held_by`),
  // lists it or not, and says so. (The lines said in the terminal are read back from
  // the conversation's file by the start, as a resumed conversation's are: bridge.py
  // `replay_history`.)
  // When: two looks after a terminal that was there left the list (a list that is
  // empty for a moment is no end; "was there": a look found one, or the pane's own
  // hand-over says one was opened from here whose time is over: HandOver `early`);
  // else LISTED_MS after this pane first found it so, whatever it remembers: a pane
  // that was loaded anew, a second pane, one whose stop was never answered. (It
  // waited for a memory that such a pane does not have, and said "in a terminal"
  // for good.) Asked again where that did not bring the conversation here, ever more
  // rarely (`wait`); sooner where he pressed Enter at the door (`sooner`).
  // The watch is kept at every look, whether the conversation is here or there: the
  // door asks it too (`has`), and what a look knew is not forgotten in the moment
  // between his "Continue here" and the daemon's word that a terminal still has it.
  // A pane at rest draws nothing and so does not know whether it is looked at: it
  // asks to be drawn, now and then. No terminal is closed from here.
  back(v, looking, cx) {
    const s = v.session;
    const forget = () => {
      this.there = false;
      this.gone = 0;
    };
    // (Nothing is asked of the daemon, and nothing counted: the conversation is
    // here by the daemon's word, or a terminal has it by the list's.)
    const rest = () => {
      this.none = null;
      this.asks = 0;
      this.askedAt = 0;
      this.byLink = false;
      this.hurried = null;
    };
    if (v.p?.fixture || s.recorded || s.closed) return void (forget(), rest());
    const id = s.state.session.id;
    // (Another conversation: nothing was seen of it. But his Enter at the door for
    // this one, before the pane's first look, is still his word.)
    if (id !== this.of) {
      const hurried = this.hurried === id ? id : null;
      forget();
      rest();
      this.hurried = hurried;
    }
    this.of = id;
    const record = handOverOf(s);
    const listed = Boolean(resumedIn(id));
    if (listed && record) {
      if (record.missed()) this.late(v, record, cx);
      record.seen = true;
    }
    if (!s.handedOff) {
      // (`endedBy`: this object is the watch. Here there is nothing to take back.)
      if (endedBy(this, listed, GONE_LOOKS)) forget();
      // A start of Claude Code here that the log tells of (the daemon's `spawn`)
      // ends the asking. Not the pane's own word that it asked (`taken_back`, which
      // says "here" from the asking to the daemon's answer): where the answer is a
      // refusal the next asking is later still, not as soon as the first.
      const spawned = s.state.run.spawnedAt ?? null;
      if (spawned !== null && spawned !== this.spawned) rest();
      this.spawned = spawned ?? this.spawned;
      this.none = null;
      // (Here again: what a hand-over that is over knew is the past, but for a
      // terminal that may still appear: HandOver `kept`.)
      if (record?.over && record.settled()) {
        if (!record.kept()) record.forget();
        else if (record.asked) record.here = true;
      }
      return;
    }
    if (listed) {
      // A terminal has it: there is nothing to ask.
      endedBy(this, true, GONE_LOOKS);
      rest();
      return;
    }
    this.none ??= Date.now();
    if (record) {
      // A hand-over of this slot still looks for the terminal it asked for: the app
      // has its time to list one, and nothing is concluded before.
      if (!record.settled()) return void (this.gone = 0);
      // …and from then on a terminal was opened from here, whether a look ever found
      // it in the list or not (HandOver `early`). Taken once: said at every look,
      // the watch held "a terminal has it" (`has`) through every later asking, and
      // the door said "in one already, and Claude Code still runs there" of a
      // terminal nobody had seen.
      if (record.early() && this.told !== record) {
        this.told = record;
        this.there = true;
      }
      // (None ever was in the list, and no typing said so: plain /terminal. Said once,
      // for a minute: the pane's next start is seconds away, and takes a plain line.)
      if (record.asked && !record.seen && !record.said) {
        record.said = true;
        const until = Date.now() + SAID_MS;
        // (It began "The terminal did not open, or closed again at once:": nobody
        // knows that of a terminal the app may list late. The typing's words.)
        v.errorWhile(capital(NOT_LISTED(id, true, SOON_MS)), () => Date.now() < until);
        cx.notify();
      }
    }
    // (Never a second asking while one is under way: this pane's, or another pane's
    // of the slot, `RETAKING`.)
    const key = slotKey(s);
    const asker = RETAKING.get(key);
    if (this.retaking || (asker && asker !== s && !asker.closed)) return;
    const now = Date.now();
    const ended = endedBy(this, false, GONE_LOOKS);
    const due =
      this.asks === 0
        ? ended || now - this.none >= (this.hurried ? SOON_MS : LISTED_MS)
        : now - this.askedAt >= (this.hurried ? RETAKE_MS : this.wait());
    if (!due) return;
    if (!looking) {
      if (now - this.drawAsked >= DRAW_MS) {
        this.drawAsked = now;
        cx.notify();
      }
      return;
    }
    forget();
    this.asks += 1;
    this.askedAt = now;
    this.hurried = null;
    this.byLink = false;
    this.retaking = true;
    RETAKING.set(key, s);
    cx.spawn(async cx => {
      try {
        const start = async () => {
          try {
            // A daemon whose Claude Code runs, or is being started, is not told to
            // start it: it would end that one first (bridge.py `start_over`). What
            // this pane says of the conversation is behind the log then (an asking
            // before this one arrived and its answer was lost; another pane woke
            // the conversation): the log says so once it is read.
            if (await this.runsHere(s)) return;
            await s.wakeHere();
          } catch (e) {
            // (`answered`: the daemon's own word, transport.js `send`. Any other
            // failure started nothing as far as anybody knows: the link, the helper,
            // a daemon that was reached and gave no word.)
            this.byLink = e?.answered !== true;
            throw e;
          }
        };
        await v.attempt('Could not start', start, cx);
      } finally {
        this.retaking = false;
        if (RETAKING.get(key) === s) RETAKING.delete(key);
      }
    });
  }

  // Whether the slot's daemon says that its Claude Code runs or is being started (its
  // `status`: bridge.py `meta`, `claude_pid`, `state`). Nobody there: no. No answer:
  // it throws, and nothing is started on a guess.
  async runsHere(session) {
    const said = await session.send({ op: 'status' }, STATUS_MS);
    return Boolean(said?.meta?.claude_pid) || said?.meta?.state === 'starting';
  }

  // How long after an asking that did not bring the conversation here the next one
  // comes: RETAKE_MS, twice as long each time (the constants say up to what).
  wait() {
    const most = this.byLink ? LINK_MOST_MS : RETAKE_MOST_MS;
    return Math.min(RETAKE_MS * 2 ** Math.min(this.asks - 1, DOUBLINGS), most);
  }

  // He pressed Enter at the door for a conversation that is in a terminal with none
  // in the list (commands.js `openInTerminal`): his word that he wants it here. The
  // next asking comes SOON_MS after the pane first found it so (a terminal asked for
  // by a pane that is gone has become a process by then, and the daemon finds it),
  // or RETAKE_MS after the last asking.
  sooner(id) {
    this.hurried = id;
  }

  // A terminal with the conversation is in the app's list after the pane said that
  // none appeared (HandOver `missed`): said, in place of that sentence. Where the
  // conversation is still away (the daemon refused the start beside that terminal's
  // Claude Code, or it was not asked yet), it is there, as he wanted, without his
  // line. Where the pane has it again (the terminal's program started later than
  // the pane's start here: no rule of the daemon's saw it), two Claude Codes have
  // one conversation, and the pane closes no terminal: it says so for as long as
  // that terminal is in the list.
  late(v, record, cx) {
    const s = v.session;
    const { id } = record;
    if (s.handedOff) {
      const until = Date.now() + SAID_MS;
      v.errorWhile(
        `A terminal with this conversation appeared in the app's list after all: the conversation is there.${record.line === null ? '' : ' Your line was not typed there.'}`,
        () => s.handedOff && Date.now() < until
      );
    } else
      v.errorWhile(
        "A terminal with this conversation appeared in the app's list after the pane took the conversation back. Quit Claude Code there: this pane has the conversation again.",
        () => !s.handedOff && Boolean(resumedIn(id))
      );
    cx.notify();
  }
}

const OF = new WeakMap();

// What a pane knows of the program's commands and of the terminal its conversation
// went to: one for each pane, made when it is first asked for.
export function builtinsOf(v) {
  let had = OF.get(v);
  if (!had) OF.set(v, (had = new Builtins()));
  return had;
}

// The door met a conversation that is in a terminal with none in the app's list: the
// way back is hurried (`Builtins.sooner`).
export const hurryBack = v => builtinsOf(v).sooner(v.session.state.session.id);

// Whether this pane has asked the daemon for the conversation since it last was here
// or in the app's list (`Builtins.back`), and it did not come back: from then on the
// daemon's answer is the fact, for the door too (commands.js `openInTerminal`: `bare`).
export const askedBack = v => builtinsOf(v).asks > 0;

// Whether a terminal has this pane's conversation by the pane's own watch, whatever the
// app's list says at this very look (commands.js `openInTerminal` asks both): a list
// that missed its terminals at the moment of his Enter let a second terminal open on
// the conversation.
export const heldThere = v => builtinsOf(v).has(v.session.state.session.id);

// The terminals that are not new at an ask (the hand-over's `asked.listed`): those the
// app lists now, and those it listed at the clock's last looks. (By the list of that
// moment alone, a list that missed its terminals just then made every one of them
// new: with no conversation yet, an older plain `claude` ran what was asked, word for
// word, and got his line.)
const LATELY = 3;
export function listedBy(v) {
  return new Set([...builtinsOf(v).lately.flat(), ...terminals().map(t => t.address)]);
}

// What the pane's clock does for all of this, each second (main.js `everySecond`).
export function terminalLook(v, looking, cx) {
  const of = builtinsOf(v);
  of.lately = [terminals().map(t => t.address), ...of.lately].slice(0, LATELY);
  of.look(v, cx);
  of.back(v, looking, cx);
  of.hint(v, cx);
}
