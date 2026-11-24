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
  hc,
  panes,
  readTextFile,
  run as runApp,
  terminals,
} from 'herdr';

import { TERMINAL_ONLY, commandNamed, resumedIn } from './commands.js';
import { plainLine, unhidden } from './format.js';
import { MOD } from './transport.js';
import { namedAs } from './commands.js';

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
const LISTED_MS = 5000; // how long the app has to list the terminal it was asked to open, and its pane
const LIST_NAP_MS = 100; // …between two looks at its lists
const SAID_MS = 60000; // how long his "/" line waits for Claude Code's word that it does not start here
const GONE_LOOKS = 2; // looks in a row without the terminal before the conversation is taken back
const NAP_MS = 500; // between two looks for the prompt of the terminal's Claude Code (twice a look of the clock's)
const DRAW_MS = 3000; // a pane at rest asks to be drawn, to learn whether it is looked at: how often
// The word on a row of the "/" list, where a skill says "skill" and a plugin its name.
export const IN_TERMINAL = 'terminal';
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
    });
  }
  return out;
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
  return { rows, whole: !said?.reason };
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

// `text` typed into the prompt of the Claude Code that the terminal `address` runs, and
// NOT submitted. Answers null when it stands there, else why not, as the end of a
// sentence ("Not typed in the terminal: …"), or ENDED_THERE; then nothing was typed.
// `seen`: the terminal was in the app's list already (the address came from there).
//   - Only once the prompt is up: the terminal says "idle" (the app's list, `status`:
//     Claude Code reports it). Typed earlier, the keys would go to whatever is on the
//     screen: a question of Claude Code's own, where a digit picks an answer.
//   - By `hc keys`, which presses keys and no Enter. Never `hc send` (it pastes and
//     presses Enter), never the line as an argument of `claude` (that submits it too).
export async function typeInto(v, address, text, seen = false) {
  const { keys, odd } = keysFor(text);
  if (!keys)
    return `it has a character the pane cannot type there (${unhidden(odd)})`;
  const until = Date.now() + PROMPT_MS;
  const watch = { there: seen, gone: 0 };
  // (So many looks at the most, whatever the clock says.)
  for (let look = 0; ; look += 1) {
    const there = terminals().find(t => t.address === address);
    const live = there?.state === 'live';
    if (live && there.status === 'idle') break;
    if (endedBy(watch, live, GONE_LOOKS * 2)) return ENDED_THERE;
    if (Date.now() >= until || look >= PROMPT_MS / NAP_MS)
      return `Claude Code's prompt did not come up there within ${PROMPT_MS / 60000} minutes`;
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

// What follows `terminal.open` where a line is to stand in the new Claude Code's prompt
// (commands.js `openInTerminal`). `opened`: what the app answered, { pane, terminal }
// (Herdr 0.1.17; an app that answers nothing: the terminal is looked for in its list by
// the conversation it picks up). `said`: a line the hand-over itself left to say.
//   - The terminal takes the pane's place: its pane is zoomed (`pane.zoom`: "Show only
//     this pane of its tab, or all again"). When its Claude Code ends the app closes
//     that pane, the zoom ends, and the native pane is back whole with the keyboard.
//   - Then the line is typed (`typeInto`). Where it could not be, both panes are shown
//     again, and the pane says the line for him to type, with it on the clipboard.
// The terminal the app opened at the pane's ask, where no conversation names it (none
// yet): the live one that was not listed before the ask and runs what was asked, word
// for word. The first word, the program, also where the app lists it as the path it
// was found at ("/home/u/.local/bin/claude" for `claude`): by the path's last part,
// which is only ever a bare name that was asked for. A path that was asked for is
// compared whole (another program of that name is another), and so is every later word.
const sameProgram = (listed, asked) => listed === asked || listed.slice(listed.lastIndexOf('/') + 1) === asked;
const askedFor = asked =>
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

export async function typeThere(v, cx, opened, id, line, said = null, asked = null) {
  let address = typeof opened?.terminal === 'string' ? opened.terminal : null;
  let pane = typeof opened?.pane === 'string' ? opened.pane : null;
  // (An address the app answered has not been seen in its list yet.)
  let seen = false;
  // (The app answers a mod's `run` nothing: the terminal is the one that picks the
  // conversation up, listed a moment after the ask; its pane by the panes' list, which
  // may have it a look later than the terminals' list has the terminal. Both are
  // looked for, LISTED_MS in all and so many looks: looked for once, a pane listed
  // late was never shown alone, and the terminal stayed beside.)
  const until = Date.now() + LISTED_MS;
  for (let look = 0; look <= LISTED_MS / LIST_NAP_MS; look += 1) {
    if (!address) {
      address = (resumedIn(id) ?? askedFor(asked))?.address ?? null;
      seen = Boolean(address);
    }
    if (address) pane ??= panes().find(p => p.terminal === address)?.pane ?? null;
    if ((address && pane) || Date.now() >= until) break;
    await v.session.nap(LIST_NAP_MS);
  }
  if (pane) runApp('pane.zoom', { pane });
  const why = address ? await typeInto(v, address, line, seen) : null;
  if (address && !why) return true;
  // (Only where it is still shown alone: he may have shown both panes himself.)
  if (pane && panes().find(p => p.pane === pane)?.zoomed)
    runApp('pane.zoom', { pane });
  if (why === ENDED_THERE) {
    // Its Claude Code ended before the prompt came up: the app closed that terminal,
    // so there is nowhere to type the line and nothing to put on his clipboard for.
    // The line is his again: in the box where the box is empty (never over what he
    // typed meanwhile), under the pane's line for as long as it stands there.
    const ended = `${said ? `${said} ` : ''}Not typed: Claude Code ended in the terminal before its prompt came up. Your line: ${line}`;
    const box = v.composer;
    if (box.empty()) {
      box.setText(line, cx);
      v.errorWhile(ended, () => box.text() === line);
    } else v.error = ended;
    cx.notify();
    return false;
  }
  // On the clipboard by this alone, not as one of the pane's Copy buttons (main.js
  // `copy` tells the quote service that the text was copied from the conversation:
  // his command line would be offered as a quote).
  cx.write_to_clipboard(line);
  // (Where no terminal was found, the cause as it is: the app was asked, and its list
  // did not show one in time. One may have opened all the same.)
  const text = address
    ? `${said ? `${said} ` : ''}Not typed in the terminal: ${why}. Type it there yourself (it is on the clipboard): ${line}`
    : `${said ? `${said} ` : ''}Not typed in the terminal: ${id ? 'no terminal with this conversation' : 'no new terminal'} appeared in the app's list within ${LISTED_MS / 1000} seconds. If one opened, type the line there yourself (it is on the clipboard): ${line}`;
  // (While the conversation is there: a turn here is the past of this line.)
  if (v.session.handedOff) v.errorWhile(text, () => v.session.handedOff);
  else v.error = text;
  cx.notify();
  return false;
}

class Builtins {
  constructor() {
    this.commands = []; // what the program defines: [{ name, aliases, description, hint }]
    this.askedFor = null; // the version it was last asked for
    this.known = false; // …and that asking was answered
    this.asking = false;
    this.tries = 0;
    this.againAt = 0;
    this.kept = null; // the rows as last made: { key, rows, byName }
    this.free = () => false; // whether a name is neither the pane's nor the running Claude Code's (as `rows` last found)
    this.there = false; // a terminal that has the conversation was seen since it went to one
    this.gone = 0; // looks in a row that found no such terminal since
    this.drawAsked = 0;
    this.slash = null; // his last "/" line that went to Claude Code: { name, text, from, at }
  }

  // Each second: the program's commands are asked for where they are not known for the
  // version this conversation's Claude Code said it is. Once for a version, and again
  // for another; an asking that got no answer (the link) a minute later, three times.
  // Never by the list and never by a key: the list draws without these rows until
  // they are there.
  look(v, cx) {
    const s = v.session;
    if (v.p?.fixture || s.recorded || s.closed || checking() || this.asking)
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
    this.asking = true;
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
        if (found.whole || found.rows.length >= this.commands.length)
          this.commands = found.rows;
        this.known = found.whole;
        cx.notify();
      } catch {
        // (The list goes without them, and it is asked again: above.)
      } finally {
        this.asking = false;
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
    const rows = [];
    for (const c of this.commands) {
      if (free(c.name)) {
        rows.push({ ...c, aliases: c.aliases.filter(free), source: IN_TERMINAL, order: 9 });
        continue;
      }
      if (taken.has(c.name)) continue;
      // (Not a name that is another command's own: that command has its row.)
      const [name, ...aliases] = c.aliases.filter(a => free(a) && !own.has(a));
      if (!name) continue;
      const description = plainLine(`Claude Code's own /${c.name}${c.description ? `: ${c.description}` : ''}`, 200);
      rows.push({ ...c, name, aliases, description, source: IN_TERMINAL, order: 9 });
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
    // (What the command needs of a login is asked next, by the name alone: commands.js
    // `needsLogin` reads it from this row. The table's row says nothing of it.)
    namedAs(name, row);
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
  // sentence stands, and the pane promises nothing of a terminal.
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
    if (unfit(sent.text)) return;
    // (A line with a character the pane cannot type there is opened and not typed:
    // "/ship:steward" is a real command. The hint promises no more than that.)
    const { odd } = keysFor(sent.text);
    v.error = odd
      ? `/${sent.name} runs only in a terminal's Claude Code. /terminal ${sent.text} opens one on this conversation; the line has a character the pane cannot type there (${unhidden(odd)}): type it there yourself.`
      : `/${sent.name} runs only in a terminal's Claude Code. /terminal ${sent.text} opens one on this conversation with that typed, for you to press Enter there.`;
    v.failed.news = true;
    cx.notify();
  }

  // The conversation went to a terminal, and that terminal's Claude Code has ended:
  // the pane takes it back by itself, as its "Continue here" does, once it is looked
  // at. By the app's list of terminals (commands.js `resumedIn`): one that has the
  // conversation was there, and has been gone for two looks (a list that is empty for
  // a moment is no end). A pane at rest draws nothing and so does not know whether it
  // is looked at: it asks to be drawn, now and then. No terminal is closed from here.
  // (The daemon starts no Claude Code beside one a terminal still runs: bridge.py
  // `held_by`. The lines said in the terminal are read back from the conversation's
  // file by the start, as a resumed conversation's are: bridge.py `replay_history`.)
  back(v, looking, cx) {
    const s = v.session;
    if (!s.handedOff || v.p?.fixture || s.recorded || s.closed) {
      this.there = false;
      this.gone = 0;
      return;
    }
    // (`endedBy`: this object is the watch.)
    if (!endedBy(this, Boolean(resumedIn(s.state.session.id)), GONE_LOOKS)) return;
    if (!looking) {
      if (Date.now() - this.drawAsked >= DRAW_MS) {
        this.drawAsked = Date.now();
        cx.notify();
      }
      return;
    }
    this.there = false;
    this.gone = 0;
    cx.spawn(async cx => v.attempt('Could not start', () => s.wakeHere(), cx));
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

// What the pane's clock does for all of this, each second (main.js `everySecond`).
export function terminalLook(v, looking, cx) {
  const of = builtinsOf(v);
  of.look(v, cx);
  of.back(v, looking, cx);
  of.hint(v, cx);
}
