// The pane's commands, each in one place.
//
// COMMANDS: what the pane answers itself when it is typed after a "/":
//   { name, aliases, description, hint, keeps, run(v, args, cx, { person }) }
// `v` is the pane, `args` what was typed after the name, `person` whether the person ran
// it himself (true: Enter in the box; main.js `say`). `keeps`: what was typed behind the
// name stays in the box, to be sent next (/plan, /fork, /background): Enter takes only
// the name out and leaves the rest as it stands, a paste behind its token (composer.js
// `submitText`). The "/" list and /help
// read this table, and running one is a lookup here (`commandNamed`). Whatever else starts with "/"
// goes to Claude Code as typed, except, by his own Enter, a command of its terminal UI: that
// opens a terminal (builtins.js `named` says which those are; `needsLogin`, which it refuses).
//
// SCRIPTED: what a key binding or `herdr-app do` can ask of the pane
// (keys.json: "<key>": "my-claude.<name>", or "my-claude.<name>:<argument>").
//
// KEYS: the pane's own keys: what the box binds, what the pane takes when the keyboard is
// on it, and the rows /help draws of them.
import { focused, readTextFile, run as runApp, terminals } from 'herdr';

import { askedBack, handOverBegins, handOverOf, heldThere, hurryBack, listedBy, paneNow, typeThere, unfit } from './builtins.js';
import { closeFind, findCommand, findTyped, openFind, stepFind } from './findbar.js';
import { joined, plural } from './format.js';
import { MODES, commandOf, modeOf } from './input.js';
import { quoteAuto, quoteCopied } from './quote.js';
import { openRename, pickColor } from './screens.js';
import { NO_EARLIER, openSheet, sheetUnfolds, toggleSheet } from './sheet.js';
import { askAside, openChoice } from './sheets.js';
import { rebaseUsage } from './states.js';
import { going } from './transport.js';

// A command that only opens its sheet.
const sheet = what => (v, _args, cx) => void openSheet(v, what, {}, cx);

// What a terminal runs to go on with the conversation `id` (none: a new one), for a slot
// whose own Claude Code is started with `opts` (bridge.py `argv`, `ran_in`): the same
// environment over the shell's, the same program, model, mode, effort, name, folders and
// further arguments. Without them a conversation of a pane with a config folder of its
// own went on under the person's own config: its file was not found there, or his hooks
// and MCP servers ran for it.
// Words of an argv, never a command line: the app runs each word as one word, whatever
// is in it (a quote, a space, a line break), and `env` takes "NAME=value" whole. Only a
// name can break that (`-S…` is a switch of env's, "A=B" sets A): one that is no name
// throws, and nothing is opened under an environment the pane did not give. The
// program is such a word too where `env` stands before it (MY_CLAUDE_BIN, the pane's
// own option): with a "=" in it env takes it for one more assignment and runs the NEXT
// word as the program, and with none behind it prints the whole environment, tokens
// and all, into the terminal; with a "-" first it is a switch. It throws as well.
// Two things only a start without a terminal can be told, and a terminal is not opened
// while the slot keeps either (it throws, with the words for the pane): where "Go back"
// cut the conversation (`at`: Claude Code takes a cut in print mode only, so a terminal
// went on with all that was gone back from, and the next message here cut away what
// was said there), and that it is a copy which has not begun (`fork`: a terminal went
// on in the original, and a copy made there has a name the pane never learns). A turn
// here ends both. (A cut is said only while it still holds: bridge.py `started_with`.)
// What the terminal must NOT inherit (`drop_env`): the names of a Claude Code session's
// own markers that herdr-core's environment holds there, by the slot's word (bridge.py
// `markers_in`; the daemon takes the same names out for its own Claude Code). With
// them a terminal's Claude Code says "Transcript saving is off — inherited
// CLAUDE_CODE_CHILD_SESSION marker" and saves nothing said there. Taken out by `env -u
// NAME`, ahead of what is set (the one order GNU's and BSD's `env` both take). Only a
// plain name is put there, each once, DROP_MOST at most, and none the pane sets itself.
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const DROP_MOST = 32;
export function terminalArgv(opts, id) {
  const o = opts ?? {};
  // (A copy first: "Fork from here" keeps both, and that person never went back.)
  if (id && o.fork)
    throw new Error(
      'this copy has not begun, and a terminal would go on in the original. Send a message here first.'
    );
  if (id && o.at)
    throw new Error(
      'it would show this conversation as it was before "Go back". Send a message here first.'
    );
  const env = Object.entries(o.env ?? {}).map(([name, value]) => [name, String(value)]);
  const odd = env.find(([name, value]) => !ENV_NAME.test(name) || value.includes('\0'));
  if (odd)
    throw new Error(
      `the pane's options set an environment variable a terminal cannot be given (${JSON.stringify(odd[0])})`
    );
  const argv = [env.find(([name]) => name === 'MY_CLAUDE_BIN')?.[1] || 'claude'];
  if (id) argv.push('--resume', id);
  for (const [flag, key] of [
    ['--model', 'model'],
    ['--permission-mode', 'mode'],
    ['--effort', 'effort'],
    ['--name', 'name'],
  ])
    if (o[key]) argv.push(flag, String(o[key]));
  for (const folder of o.add_dirs ?? []) argv.push('--add-dir', String(folder));
  argv.push(...(o.args ?? []).map(String));
  const set = new Set(env.map(([name]) => name));
  const drop = [];
  for (const name of Array.isArray(o.drop_env) ? o.drop_env.slice(0, 4 * DROP_MOST) : []) {
    if (drop.length >= DROP_MOST) break;
    if (typeof name === 'string' && ENV_NAME.test(name) && !set.has(name) && !drop.includes(name)) drop.push(name);
  }
  const words = [...drop.flatMap(name => ['-u', name]), ...env.map(([name, value]) => `${name}=${value}`)];
  if (words.length && (argv[0].includes('=') || argv[0].startsWith('-')))
    throw new Error(
      `the pane's options name a program a terminal cannot be started with (MY_CLAUDE_BIN: ${JSON.stringify(argv[0])})`
    );
  // (With nothing to drop and nothing to add the shell itself finds `claude`, a function
  // of the person's too.)
  return words.length ? ['env', ...words, ...argv] : argv;
}

// The terminal of the app that has a conversation open now, or null: one whose program
// still runs and whose arguments pick the conversation up (`--resume ID`, as /terminal
// starts it: `terminalArgv`; the same words the daemon looks for among the processes,
// bridge.py `names_session`), a copy aside (it writes a file of its own). That a
// conversation went to a terminal is noted (`handedOff`, the slot's `handed_off`); that
// the terminal's Claude Code ended is noted nowhere, and the app's list is what says it:
// a terminal is in it, live, for as long as its program runs.
const PICKS_UP = ['--resume', '-r', '--session-id'];
export function resumedIn(id, listed = terminals()) {
  if (!id) return null;
  const names = argv =>
    argv.some(
      (word, i) =>
        (PICKS_UP.includes(word) && argv[i + 1] === id) ||
        word === `--resume=${id}` ||
        word === `--session-id=${id}`
    );
  return (
    listed.find(
      t =>
        t.state === 'live' &&
        Array.isArray(t.argv) &&
        names(t.argv) &&
        !t.argv.includes('--fork-session')
    ) ?? null
  );
}

// Where /terminal's terminal opens: beside the pane. (With a line to type, its pane then
// takes the tab: builtins.js `typeThere`.)
export const BESIDE = 'right';
// What a line that cannot be typed into a prompt is refused with.
export const NOT_ONE_LINE =
  'Not opened in a terminal: what is typed there is one line, and this has a line break or a character that does not show.';

// …where the conversation is in a terminal as far as the pane knows, and the app
// lists none with it. ("Tries": the daemon refuses the start beside a Claude Code
// that has the conversation.)
const NOT_HERE =
  "Not opened in a terminal: this conversation went to a terminal, and none with it is in the app's list. The pane tries to take the conversation back.";
// …and where the stop got no answer at all: nobody knows whether Claude Code ended
// here. (It said "could not be stopped" of a stop that had arrived, its answer lost.)
const NO_ANSWER =
  'Not opened in a terminal: no answer came when Claude Code was asked to end here. If it has ended, the pane tries to take the conversation back.';
const ALREADY_THERE =
  'Not opened in a terminal: this conversation is in one already, and Claude Code still runs there. Go on there, or quit Claude Code there first.';
// What he can do after a refusal that the next try may get past, by where his line is
// as the sentence is said: in the box again (composer.js `lineBack`, where the box
// is free: his Enter runs it), kept for ↑ where he typed something else meanwhile,
// or nowhere: he typed only /terminal, and the box is empty. (`box`: the box as he
// pressed Enter on it, null for plain /terminal. It said "Try /terminal again" of
// "/terminal /doctor now": a bare /terminal types nothing.) `soon`: not at once.
// (…and where it is kept for ↑: said by `again`, and by composer.js `lineBack` under
// every sentence that does not say where his line is.)
export const LINE_KEPT = 'Your line is kept: ↑ in an empty box brings it back.';
function again(v, box, soon) {
  const when = soon ? ' in a moment' : '';
  if (!box) return `Run /terminal again${when}.`;
  return v.composer.free() ? `Press Enter again${when}.` : LINE_KEPT;
}
const FOCUS_NAP_MS = 40; // between two looks for the keyboard back in this pane (a pause ends with the pane's clock: a second at most)
const FOCUS_LOOKS = 3; // …and how many

// The terminal opens beside THIS pane (`from`: builtins.js `paneNow`, at his Enter).
// `terminal.open` with a place names no pane: it splits the pane that has the keyboard
// (ref/AGENTS.md), and that is asked when Claude Code has ended here, a second or more
// after his Enter. He went to another tab meanwhile: the terminal split and zoomed over
// the pane he was at there, with his line typed. So where the app names another pane
// by then, this pane is asked the keyboard first (`pane.focus {pane}`: the way that
// names a pane; `pane.split {pane, argv}` names one too and takes no folder, and Claude
// Code finds a conversation by the folder it starts in), and the terminal is asked for
// once the app names this pane. False where it does not come to (with the keyboard in
// a layout's terminal block the open fails anyway): nothing is asked for.
async function besideThis(v, from) {
  if (!from) return true;
  for (let look = 0; ; look += 1) {
    if (focused()?.pane === from) return true;
    if (look >= FOCUS_LOOKS) return false;
    if (look === 0) runApp('pane.focus', { pane: from });
    await v.session.nap(FOCUS_NAP_MS);
  }
}

// /terminal, and Enter on a command only the terminal's Claude Code has (composer.js
// `toTerminal`): the conversation goes on in a terminal. True when one was asked for;
// else the pane's line says why not.
// One process per conversation: this pane's is gone before the terminal's starts
// (transport.js `handOff`). With no conversation yet (nobody logged in, say) the
// terminal starts a plain one. Either is started as this pane's own Claude Code is
// (`terminalArgv`): asked of the slot before anything ends here.
// Not beside a terminal that has the conversation already (`resumedIn`: by the app's
// list now; builtins.js `heldThere`: by the pane's own watch of that list): a second
// Claude Code on it would write the same file. Nothing is opened, and nothing ends.
// Asked again once Claude Code has ended here: that took its time.
// Not while a hand-over of this slot is under way (builtins.js HandOver, the one
// record of it): his second Enter, or /terminal, while Claude Code is still ending
// here opens nothing and ends nothing.
// And only for a conversation that is HERE (or asleep and never handed off): one the
// pane says is in a terminal, with none in the app's list, may be in a terminal the
// list does not show yet, or nowhere. This pane cannot tell, whatever it remembers
// (a pane loaded anew remembers nothing): the daemon can, by the start the way back
// asks of it (builtins.js `back`, hurried from here), and nothing opens meanwhile.
// (The record decided it: Enter, the mod loaded anew before the terminal was listed,
// Enter on the line again: a second terminal.)
// `line`: what is typed into the new Claude Code's prompt once it is up, and not
// submitted (builtins.js `typeThere`); null: nothing, the terminal stays beside the
// pane. A line that cannot stand in a prompt as one line of his is refused before
// anything ends here.
// `own`: he typed /terminal himself. (No sentence goes by it any more: what one tells
// him to do goes by where his line is, `again`.)
// `box`: the box as he pressed Enter on it ({ text, pastes }, composer.js `toTerminal`:
// both doors with a line), for where the line comes back later (`lineBack`).
// Where it is refused after Claude Code has ended here (the keyboard did not come back
// to this pane; a terminal took the conversation meanwhile), the record says that the
// conversation left, and the pane takes it back when nothing has it (builtins.js `back`).
export async function openInTerminal(v, cx, line = null, own = false, box = null) {
  const id = v.session.state.session.id;
  if (resumedIn(id) || heldThere(v)) {
    v.error = ALREADY_THERE;
    return false;
  }
  const under = handOverOf(v.session);
  if (under?.underWay()) {
    // Two states, two sentences: its terminal is not in the app's list yet; or it is
    // (`seen`), open, and its Claude Code has not shown its prompt: a question of its
    // own stands there, for two minutes at the most (builtins.js `typeInto`).
    const whose = id ? 'for this conversation' : 'from this pane';
    v.error = under.seen
      ? `Not opened in a terminal: one was opened ${whose} and waits for its prompt.`
      : `Not opened in a terminal: one is being opened ${whose}.`;
    return false;
  }
  // The conversation is not here: it went to a terminal, and none with it is in the
  // app's list. Its Claude Code may run all the same (a list that is late, a
  // terminal that is not the app's), and only the daemon can tell, by the start the
  // way back asks of it: sooner for this Enter. In the record's words where this
  // pane asked for that terminal itself (his line had come back with "no terminal …
  // appeared", he pressed Enter on it, and a second terminal opened beside the
  // first: two Claude Codes on one conversation).
  const notHere = () => {
    hurryBack(v);
    v.error = under?.unseen()
      ? `Not opened in a terminal: the one asked for before is not in the app's list, and the pane has not got the conversation back. ${again(v, box, true)}`
      : `${NOT_HERE} ${again(v, box, true)}`;
    return false;
  };
  // (But where this pane's own hand-over ended Claude Code here and asked for no
  // terminal, HandOver `bare`: the stop was answered early, or the keyboard did not
  // come back, and the pane told him to press Enter again. Until the way back has
  // asked the daemon for the conversation, builtins.js `askedBack`: what that came
  // to is the fact from then on, and a refusal says that a Claude Code has it.)
  const bare = Boolean(under?.bare()) && !askedBack(v);
  if (v.session.handedOff && !bare) return notHere();
  if (line !== null && unfit(line)) {
    v.error = NOT_ONE_LINE;
    return false;
  }
  const record = handOverBegins(v.session, { id, line, box, from: paneNow(v) });
  let followed = false;
  try {
    let argv, unruled;
    try {
      const start = await v.session.startedWith();
      argv = terminalArgv(start, id);
      unruled = start?.unruled === true;
    } catch (e) {
      v.error = `Not opened in a terminal: ${e?.message ?? e}`;
      return false;
    }
    // (The slot said, in that answer, that the conversation went to a terminal: this
    // pane had not read it. Another pane's hand-over, another computer's.)
    if (v.session.handedOff && !bare) return resumedIn(id) ? ((v.error = ALREADY_THERE), false) : notHere();
    if (id) {
      let gone;
      try {
        gone = await v.session.handOff();
      } catch (e) {
        // (The daemon was on its last word for longer than the send waits: its own
        // sentence, "… send that again", is for a message.)
        // Three things a failed stop can be. The daemon refused (`answered`: its
        // own word, transport.js `send`): Claude Code runs here as before. No answer
        // came (`unanswered`: none in time, or the daemon was reached and gave no
        // word, which the sender says in its place), or the asking itself failed
        // (the link, the helper): the stop may have arrived all the same, and the
        // pane goes by what it finds next: the log's word that the conversation
        // left, and no terminal with it in the list (builtins.js `back`).
        v.error = going(e)
          ? `Not opened in a terminal: this conversation is being put to sleep here. ${again(v, box, true)}`
          : e?.answered
            ? `Not opened in a terminal: Claude Code could not be stopped here (${e?.message ?? e})`
            : e?.unanswered
              ? `${NO_ANSWER} ${again(v, box, true)}`
              : `Not opened in a terminal: Claude Code could not be asked to end here (${e?.message ?? e}). If it has ended all the same, the pane tries to take the conversation back. ${again(v, box, true)}`;
        return false;
      }
      if (!gone) {
        // (The daemon goes on ending it, and its log says "terminal": the record
        // keeps that for `back`. It was forgotten here, and the pane said "in a
        // terminal" for good with none opened.)
        record.stillEnding();
        v.error = `Not opened in a terminal: Claude Code is still running here. ${again(v, box, true)}`;
        return false;
      }
      record.left = true;
      v.sticky();
      if (resumedIn(id)) {
        record.seen = true;
        v.error = ALREADY_THERE;
        return false;
      }
    }
    if (!(await besideThis(v, record.from))) {
      v.error = `Not opened in a terminal: this pane did not get the keyboard back, and the terminal would open beside another pane.${id ? ' The pane takes the conversation back.' : ''} ${again(v, box, false)}`;
      return false;
    }
    // (That wait is the one moment between Claude Code's end here and the ask: where
    // he had the conversation started here again meanwhile, nothing opens beside it.)
    if (record.takenBack()) {
      v.error = 'Not opened in a terminal: the conversation is here again.';
      return false;
    }
    record.asked = { argv, listed: listedBy(v), at: Date.now() };
    const opened = runApp('terminal.open', {
      argv,
      folder: v.cwd ?? undefined,
      place: BESIDE,
    });
    // (The daemon's rule goes along in the arguments (bridge.py `for_terminal`),
    // but not beside settings the conversation names itself: here it is a layer
    // given to the running Claude Code, and a terminal's takes none.)
    if (unruled)
      v.error =
        "In the terminal Claude Code runs under your own --settings alone: my-claude's rule that it may not write in my-claude's own folder does not go along.";
    // (Not waited for: the app lists the terminal a moment later, and the prompt there
    // takes seconds to come up. With no line nothing follows here: the record is over,
    // and the clock's look finds the terminal, builtins.js `back`.)
    if (line !== null) {
      followed = true;
      const said = unruled ? v.error : null;
      cx.spawn(async cx => {
        try {
          await typeThere(v, cx, record, opened, said);
        } finally {
          record.end();
          // (His line is typed, or in the box again, or said: no longer kept beside
          // the draft, composer.js `toTerminal`.)
          box?.release?.();
        }
      });
    }
    return true;
  } finally {
    if (!followed) record.end();
  }
}

export const COMMANDS = [
  {
    name: 'clear',
    aliases: ['new', 'reset'],
    description: 'Start a new conversation in this pane',
    hint: '',
    run: v => v.startOver({ resume: false, reason: 'clear' }),
  },
  {
    name: 'resume',
    description: 'Pick an earlier conversation of this folder',
    hint: '[conversation id]',
    run: (v, args, cx) =>
      args.trim()
        ? v.resumeSession(args.trim(), cx)
        : void openSheet(v, 'resume', {}, cx),
  },
  {
    name: 'continue',
    description: "Go on with the folder's most recent other conversation",
    hint: '',
    // The folder's most recent conversation other than this one, without the list.
    async run(v, _args, cx) {
      const cmd = ['sessions', '--limit', '5'];
      if (v.cwd) cmd.push('--cwd', v.cwd);
      const got = await v.session.far(cmd, 30000);
      const last = (got.data?.sessions ?? []).find(
        x => x.id !== v.session.state.session.id
      );
      if (last) return v.resumeSession(last.id, cx);
      v.error = got.error
        ? `Could not list the conversations: ${got.error}`
        : NO_EARLIER;
    },
  },
  {
    name: 'model',
    description: 'Choose the model',
    hint: '[model]',
    run(v, args, cx) {
      if (args.trim()) return v.setModel(args.trim(), cx);
      v.composer.picker = 'model';
    },
  },
  {
    name: 'mode',
    description: 'Choose how much Claude asks before acting',
    hint: '[mode]',
    run(v, args, cx) {
      const said = args.trim().toLowerCase();
      const wanted = Object.keys(MODES).find(
        k => k.toLowerCase() === said || MODES[k].short === said
      );
      if (wanted) return v.setMode(wanted, cx);
      v.composer.picker = 'mode';
    },
  },
  {
    name: 'plan',
    description: 'Plan mode: Claude reads and plans, changes nothing',
    hint: '[what to plan]',
    // As "/mode plan". What was typed after it stays in the box, to send in that mode.
    keeps: true,
    run: (v, _args, cx) => v.setMode('plan', cx),
  },
  {
    name: 'cd',
    description: 'Move this conversation to another folder',
    hint: '<folder>',
    run: (v, args, cx) => v.changeFolder(args.trim(), cx),
  },
  {
    name: 'add-dir',
    description: 'Let Claude work in one more folder',
    hint: '<folder>',
    run: (v, args, cx) => v.addFolder(args.trim(), cx),
  },
  {
    name: 'btw',
    description: 'Ask a side question without interrupting Claude',
    hint: '<question>',
    run(v, args, cx) {
      if (args.trim()) return askAside(v, args.trim(), cx);
      v.error = 'Usage: /btw <question>';
    },
  },
  {
    name: 'worktree',
    description: 'Start a new conversation in a git worktree of its own',
    hint: '[name]',
    // As `claude --worktree`: a new conversation, in a new worktree of this repository.
    run(v, args) {
      const wanted = args.trim();
      if (wanted && !/^[A-Za-z0-9][\w.-]*$/.test(wanted)) {
        v.error =
          'A worktree name starts with a letter or digit; then letters, digits, dots, dashes';
        return undefined;
      }
      return v.startOver({
        resume: false,
        worktree: wanted || true,
        reason: 'worktree',
      });
    },
  },
  {
    name: 'output-style',
    description: 'Choose how Claude writes',
    hint: '[style]',
    // Claude Code's own command takes a name; the list of names is the pane's part.
    run(v, args, cx, { person }) {
      const s = v.session.state;
      const styles = s.outputStyles ?? [];
      const set = (name, cx, { person }) =>
        v.say(`/output-style ${name}`, cx, { failed: 'Style not changed', person });
      if (args.trim()) return set(args.trim(), cx, { person });
      if (!styles.length) {
        v.error = 'The styles are known once Claude Code has started';
        return undefined;
      }
      return openChoice(
        v,
        'Output style',
        styles.map(key => ({
          key,
          label: key,
          current: key === (s.session.outputStyle ?? 'default'),
        })),
        // (Picked by his own key or click on the list.)
        (row, cx) => cx.spawn(async cx => set(row.key, cx, { person: true })),
        cx
      );
    },
  },
  {
    name: 'copy',
    description: "Copy Claude's last answer, or the nth from the end",
    hint: '[n]',
    run(v, args, cx) {
      const said = args.trim() || '1';
      if (!/^[1-9]\d*$/.test(said)) {
        v.error = 'Usage: /copy [n]: the nth answer from the end';
        return;
      }
      const answers = v.session.state.items.filter(row => row.kind === 'text');
      const answer = answers.at(-Number(said));
      if (answer) v.copy('last', answer.text, cx);
      else
        v.error = answers.length
          ? `Claude has given ${plural(answers.length, 'answer')} so far`
          : 'Nothing to copy yet';
    },
  },
  {
    name: 'quote',
    description: 'Quote what you selected in a message; "auto off": selecting does not copy',
    hint: '[auto | auto off]',
    run(v, args, cx) {
      const said = args.trim().toLowerCase().split(/\s+/).join(' ');
      if (said === 'auto' || said === 'auto on') return quoteAuto(v, true, cx);
      if (said === 'auto off') return quoteAuto(v, false, cx);
      return void quoteCopied(v, cx);
    },
  },
  {
    name: 'terminal',
    // (Under ninety characters, as every row of the list. Alone: beside the pane. With
    // words: the terminal takes the pane's place, the words stand in its prompt, and
    // nothing is sent: the row said "words after it are typed there", and neither.)
    description: 'Continue in a terminal beside the pane; with words: over the pane, typed there, not sent',
    hint: '[what to type there]',
    // With words behind it, those are typed into that Claude Code's prompt, for him to
    // press Enter on there: "/terminal /doctor" (`openInTerminal`). From the box that
    // is composer.js `toTerminal`'s, which keeps the box for where the line comes
    // back: only plain /terminal is run from here.
    run: (v, args, cx) => openInTerminal(v, cx, args.trim() || null, true),
  },
  {
    name: 'rewind',
    aliases: ['checkpoint', 'undo'],
    description:
      'Go back to before one of your messages: code, conversation or both',
    hint: '',
    run: (v, _args, cx) => v.openRewind(cx, null),
  },
  {
    name: 'fork',
    aliases: ['branch'],
    description:
      "Go on in a copy of this conversation (the terminal's /branch); this one stays in /resume",
    hint: '[what to say there]',
    // A copy of the conversation under a new id; the one so far stays in /resume. What
    // was typed after it stays in the box, to send in the copy (as /plan keeps it).
    keeps: true,
    run(v) {
      if (v.session.state.session.id)
        return v.startOver({ resume: true, fork: true, reason: 'fork' });
      v.error = 'The conversation has not started yet';
    },
  },
  {
    name: 'export',
    description: 'Copy the whole conversation as text, and save it to a file',
    hint: '[file name]',
    run: (v, args, cx) => v.exportConversation(cx, args),
  },
  {
    name: 'tasks',
    aliases: ['bashes'],
    description: "Background work and the conversation's agents: output, steps, stop",
    hint: '',
    run: (v, _args, cx) => v.openTasks(cx, null),
  },
  {
    name: 'background',
    aliases: ['bg'],
    description: 'Let what Claude waits for go on in the background',
    hint: '[what to say next]',
    // What was typed after it stays in the box: Claude is free for it now.
    keeps: true,
    run: (v, _args, cx) => v.toBackground(null, cx),
  },
  {
    name: 'diff',
    description: 'What changed in the folder (git)',
    hint: '',
    run: sheet('diff'),
  },
  {
    name: 'mcp',
    description: 'MCP servers: state, reconnect, turn off',
    hint: '',
    // "/mcp reconnect <server>" and the like are Claude Code's own to do.
    run: (v, args, cx, { person }) =>
      args.trim()
        ? v.say(`/mcp ${args.trim()}`, cx, { person })
        : void openSheet(v, 'mcp', {}, cx),
  },
  {
    name: 'permissions',
    aliases: ['allowed-tools'],
    description: 'The permission rules in force',
    hint: '',
    run: sheet('permissions'),
  },
  {
    name: 'hooks',
    description: 'The hooks in force',
    hint: '',
    run: sheet('hooks'),
  },
  {
    name: 'skills',
    description: 'The skills of this conversation and what they cost in context',
    hint: '',
    run: sheet('skills'),
  },
  {
    name: 'agents',
    description: 'The agents Claude can start here',
    hint: '',
    run: sheet('agents'),
  },
  {
    name: 'memory',
    description: 'Memory files: open one to read it',
    hint: '',
    run: sheet('memory'),
  },
  {
    name: 'context',
    description: 'What fills the context window',
    hint: '',
    run: sheet('context'),
  },
  {
    name: 'usage',
    aliases: ['cost'],
    description: 'Cost and tokens of this conversation, plan limits',
    hint: '',
    run: sheet('usage'),
  },
  {
    name: 'status',
    description: "Show this conversation's facts",
    hint: '',
    run: (v, _args, cx) => void toggleSheet(v, 'status', {}, cx),
  },
  {
    name: 'agent',
    description: "Claude panes among Herdr's agents: on or off, for every pane",
    hint: '<on|off>',
    // What there is to say about it is said; else /status shows where it stands.
    async run(v, args, cx) {
      v.error = await v.agent.turn(args.trim());
      if (!v.error) void openSheet(v, 'status', {}, cx);
    },
  },
  // What Claude Code draws as screens of its terminal: the pane's own sheets (screens.js).
  // With an argument, /config, /color and /rename are Claude Code's own to do: the text
  // goes to it as typed.
  {
    name: 'plugin',
    aliases: ['plugins', 'marketplace'],
    description: 'The plugins of this conversation: what each brings, reload',
    hint: '',
    // The sheet lists and reloads. Installing and the rest are `claude plugin …` in a
    // shell (the sheet says so too): words typed after the name are not carried out.
    run(v, args, cx) {
      openSheet(v, 'plugin', {}, cx);
      if (args.trim())
        v.error = `Not done from here. In a shell on Claude's machine: claude plugin ${args.trim()}, then Reload plugins`;
    },
  },
  {
    name: 'todos',
    description: "Claude's to-do list for this conversation",
    hint: '',
    run: sheet('todos'),
  },
  {
    name: 'tools',
    description: 'Tool calls folded to a line each, a run of them to one; "open": each shows what it did',
    hint: '[open | folded]',
    // The look of the conversation's calls, for this pane (main.js `showTools`). With no
    // word: the other one.
    run(v, args, cx) {
      const said = args.trim().toLowerCase();
      if (said && said !== 'open' && said !== 'folded') {
        v.error = 'Usage: /tools open, or /tools folded';
        return;
      }
      v.showTools(said ? said === 'open' : !v.toolsOpen, cx);
    },
  },
  {
    name: 'config',
    aliases: ['settings'],
    description: 'The settings in force; key=value sets one',
    hint: '[key=value]',
    run: (v, args, cx, { person }) =>
      args.trim()
        ? v.say(`/config ${args.trim()}`, cx, { person })
        : void openSheet(v, 'config', {}, cx),
  },
  {
    name: 'sandbox',
    description: 'How the commands Claude runs are sandboxed',
    hint: '',
    run: sheet('sandbox'),
  },
  {
    name: 'chrome',
    description: 'Claude in Chrome: installed, connected',
    hint: '',
    run: sheet('chrome'),
  },
  {
    name: 'release-notes',
    description: "What changed in Claude Code's versions",
    hint: '',
    run: sheet('release-notes'),
  },
  {
    name: 'stats',
    description:
      'Your Claude Code activity: conversations, messages, tokens by model',
    hint: '',
    run: sheet('stats'),
  },
  {
    name: 'color',
    description: "This conversation's color (the mark in the header)",
    hint: '[color]',
    run: (v, args, cx, { person }) =>
      args.trim() ? v.say(`/color ${args.trim()}`, cx, { person }) : pickColor(v, cx),
  },
  {
    name: 'rename',
    aliases: ['name'],
    description: 'Name this conversation',
    hint: '[name]',
    run: (v, args, cx, { person }) =>
      args.trim() ? v.say(`/rename ${args.trim()}`, cx, { person }) : openRename(v, cx),
  },
  {
    name: 'help',
    description: 'Keys and commands of this pane',
    hint: '',
    run: (v, _args, cx) =>
      void toggleSheet(v, 'help', { commands: COMMANDS, keys: keyRows() }, cx),
  },
  {
    name: 'stop',
    description: 'Stop Claude',
    hint: '',
    run: (v, _args, cx) => v.stop(cx),
  },
  {
    name: 'exit',
    aliases: ['quit'],
    description: 'Put the conversation to sleep: the next message wakes it',
    hint: '',
    // The session's process ends; the conversation stays, asleep, in this pane.
    run: v =>
      v.session.send({ op: 'stop' }, 30000).catch(() => {}),
  },
  {
    name: 'restart',
    description: 'Restart Claude Code and continue this conversation',
    hint: '',
    run: v => v.session.restart({ resume: true, reason: 'restart' }),
  },
];

const BY_NAME = new Map(
  COMMANDS.flatMap(c => [c.name, ...(c.aliases ?? [])].map(n => [n, c]))
);

// The pane's command of that name or alias, or undefined.
export function commandNamed(name) {
  return BY_NAME.get(name);
}

// What Enter does with the box's words: the one place that says it. composer.js
// `submitText` carries the answer out; whatever else has to know asks here too (`plain`,
// `commandIn`, `asMessage` there; `runsHere`, `runsTyped`, `saidHere` below). Each copy of
// this that was kept by hand fell behind once, and ran a pasted log as a shell line, or
// a command from a box that showed none.
//   typed     the text as the box shows it. What it is, is asked of this: a paste folded
//             into a token is words, whatever it begins with
//   said      the same written out, its pastes in full (from whoever has them)
//   files     something is attached: the words go to Claude with it, whatever they begin with
//   commands  what Claude Code said it knows: [{ name, aliases }]
// Answers { kind, begins, … }. `kind`, what Enter does now:
//   'shell'   a "!" first and something behind it: `line` runs in the session's folder
//   'pane'    a "/" first and the name of one of the pane's commands: `name` as typed,
//             `command` its entry, `args` what is behind the name, written out, `rest`
//             where that begins in `typed` (all that a command that `keeps` leaves there)
//   'claude'  a "/" first and any other name, typed by the person: `text` goes as it is,
//             for Claude Code to carry out. (A name it does not know, sent from here: it
//             gives the text to Claude with a note that no such command ran; a name
//             that is no command's by its shape, or a path that exists, is words to it.
//             Not given to Claude: a built-in it does not offer headless, a name its
//             policy holds back, a skill the person may not call. 2.1.328's text.)
//             `known`: Claude Code listed the name, or as another name of a command.
//             With a file, the pane's names too. (Whether it is a command of the
//             terminal's Claude Code is not said here: builtins.js `named` is the one
//             place that decides, for Enter: composer.js `terminalFor`.)
//   'words'   anything else. `text` is the message: with a blank first where, written
//             out, it begins with "/" and a name the person did not type (Claude Code
//             takes such a message for the command, the rest for its arguments: 2.1.328,
//             seen live, "/compact" and fourteen pasted lines compacted the conversation;
//             the same lines behind " /context" were read and answered)
// `begins`, what the words begin as, whatever is behind them or attached: 'shell',
// 'pane', 'claude' or null. A lone "!" is words here and begins a shell line (in the box
// it is a shell line with no command, and Enter sends nothing: composer.js `bare`); so
// does "!ls" with a file. This is what to ask where more may come behind the words or a file
// go again: words put above a draft, a quote, the suggested prompt.
// The first character decides, as the box shows it (`modeOf`): a blank before the "!" or
// the "/" makes words.
export function reads(typed, { files = false, commands = [], said } = {}) {
  const text = String(typed ?? '');
  const out = String(said ?? text);
  const words = { kind: 'words', begins: null, text: out };
  if (modeOf(text) === 'bash')
    return !files && out.trim().length > 1
      ? { kind: 'shell', begins: 'shell', line: out }
      : { ...words, begins: 'shell' };
  const found = text.startsWith('/') ? commandOf(text) : null;
  // (A "/" alone, or with a blank behind it, names nothing: it goes as it is.)
  if (!found) return out.startsWith('/') && !text.startsWith('/') ? { ...words, text: ` ${out}` } : words;
  const { name } = found;
  const command = commandNamed(name);
  if (command && !files)
    return {
      kind: 'pane',
      begins: 'pane',
      name,
      command,
      args: commandOf(out).args,
      rest: /^\/\S+\s*/.exec(text)[0].length,
    };
  const begins = command ? 'pane' : 'claude';
  // (Listed under the name, or as Claude Code spells two of its own: a plugin's skill
  // typed "/plugin skill …" is the command "plugin:skill", and a server's prompt typed
  // "/server:prompt (MCP) …" is listed with the " (MCP)" in its name. Neither matched,
  // and a quote went under them as under words.)
  const lists = n => commands.some(c => c.name === n || (c.aliases ?? []).includes(n));
  const [first = ''] = (commandOf(out)?.args ?? '').trim().split(/\s+/);
  const known =
    lists(name) || (first !== '' && lists(`${name}:${first}`)) || (first === '(MCP)' && lists(`${name} (MCP)`));
  // (A "/" typed and the name pasted behind it names none.)
  if (commandOf(out)?.name !== name) return { ...words, begins, known, text: ` ${out}` };
  return {
    kind: 'claude',
    begins,
    name,
    known,
    text: out,
  };
}

// Whether a text is a command for Claude Code by its name: one it listed, or a name
// shaped as a command's is. "/tmp/out.png looks wrong" names none (Claude Code reads
// it as words too). The one answer for whoever asks whether words that begin with "/"
// and no name of the pane's are a command: what comes back to the box (composer.js
// `commandBack`, `beginsAs`), what a quote may go under (`commandIn`). They asked
// three ways, and a path was a command to one and words to the next.
// `listed`: only a name Claude Code listed, once it has listed any (a name it does not
// know it reads as words: "/nonsense is what he said" takes a quote). Without it the
// shape is enough: what comes back over a draft is kept apart from it when in doubt,
// and at a pane's start the list has not come yet.
// (Claude Code's own test: `/^[a-zA-Z0-9_][a-zA-Z0-9:_-]*$/`, 2.1.328.)
const NAMED = /^\w[\w:-]*$/;
export function namesCommand(text, commands = [], { listed = false } = {}) {
  const read = reads(text, { commands });
  if (read.kind !== 'claude') return false;
  return read.known || (NAMED.test(read.name) && !(listed && commands.length));
}

// Whether the box's words are a card's to take: words for Claude as the box shows them.
// No "/" line of any kind (Enter runs it, completes its name from the list, or sends it
// to Claude beside the card: a path too, the card's own hint says "runs instead"), and
// no "!" line, with a file or without (`reads`: it begins a shell line). The one answer
// for Enter under a card (composer.js `submitText`) and for a card's "no" by Esc, its
// button or its digit (composer.js `forNo`, asks.js `answer`). They asked two ways:
// "/model opus" in the box ran by Enter, and by Esc went to Claude as "The user said:
// /model opus", the box emptied and the line nowhere.
//   typed, said   as `reads` has them
export function cardTakes(typed, said = typed) {
  return Boolean(String(said ?? '').trim()) && boxKind(typed) === 'words';
}

// What kind of thing the box's text is, by its first character as the box shows it: a
// shell line, a "/" line (a command of the pane or of Claude Code, a name still being
// typed, which Enter completes from the list, a path: whatever Enter makes of it, it
// is not his plain words), or words; an empty box is words. Coarser than `reads` on
// purpose: for whoever must not take one kind for another whatever follows the first
// character (`cardTakes`; composer.js `pressedOn`: a paste that lands after the key
// makes no other kind of the box that key was pressed on).
export function boxKind(typed) {
  const text = String(typed ?? '');
  if (modeOf(text) === 'bash') return 'shell';
  return text.startsWith('/') ? 'slash' : 'words';
}

// Whether a text as it stands in the box begins as something carried out here: a "!"
// shell line, or one of the pane's commands (`reads`: what it begins as, not what Enter
// does at this moment: a lone "!" put above a draft makes a shell line of the draft).
const HERE = new Set(['shell', 'pane']);
export function runsTyped(text) {
  return HERE.has(reads(text).begins);
}

// The stricter reading, with a blank before it or not: for what did not stand in the box
// yet. What the model suggests as the next prompt is offered only when it is neither
// (composer.js), and what went as words is remembered as words by it.
export function runsHere(text) {
  return runsTyped(String(text ?? '').trimStart());
}

// Whether a message that went to Claude Code is a command of the pane's, sent by the
// pane as that command (main.js `say`: "/rename new name"): it begins with the "/". The
// box sends no such message as words: words for Claude that begin so go with a blank
// before them (`reads`), unless a file went with them.
// (Only those the pane does send so, `v.say`, on one line as it sends them: a row
// that begins as another of the pane's commands ("/mode bypass", with whatever under
// it) was sent by nobody here, and is words wherever it comes back: put in the box as
// typed, Enter ran it.)
const SAID = new Set(['color', 'config', 'mcp', 'output-style', 'rename']);
export function saidHere(text) {
  const read = reads(text);
  return read.begins === 'pane' && SAID.has(read.command?.name ?? read.name) && !String(text).includes('\n');
}

// Commands of Claude Code that are screens of its terminal UI, which a session without a
// terminal does not offer and the pane has no sheet for (2.1.327's). The table for as
// long as the program's own commands are not read (builtins.js `named`: a pane's first
// seconds, a wrapper as the program, askings that got no answer): Enter on one opens a
// terminal with the line typed, as on any command of the program's own list. (Two
// tables answered the same Enter, by whichever had spoken: before the list was read
// the pane said "/theme opens a screen in the terminal. /terminal continues this
// conversation there." and cleared the box; after it, the terminal opened.)
// ONLY THE NAMES THAT ARE A TERMINAL'S IN EVERY VERSION SEEN (2.1.327 and 2.1.331):
// Enter on one ends Claude Code here, which a guess does not pay for. A name the
// versions differ on goes to Claude Code as typed, and what it answers says where the
// command runs (builtins.js `hint`): "doctor" and its "checkup" (2.1.331 runs it
// headless, as a skill) and "vim" (2.1.331 has no such command) are not here.
export const TERMINAL_ONLY = new Set([
  'android',
  'app',
  'artifacts',
  'bug',
  'cloud-plugins',
  'daemon',
  'desktop',
  'feedback',
  'ide',
  'install-github-app',
  'ios',
  'keybindings',
  'login',
  'logout',
  'mobile',
  'passes',
  'powerup',
  'privacy-settings',
  'rc',
  'remote-control',
  'remote-env',
  'scroll-speed',
  'setup-bedrock',
  'setup-vertex',
  'share',
  'statusline',
  'stickers',
  'subtask',
  'teleport',
  'terminal-setup',
  'theme',
  'tp',
  'tui',
  'ultraplan',
  'upgrade',
  'voice',
  'web-setup',
  'workflows',
]);

// Of those, the ones Claude Code offers only to some logins (their `availability` in
// 2.1.327): without that login the terminal has no such command either, so the pane says
// what is missing instead of opening one. "anthropic": claude.ai or an API key of the
// Console, not Bedrock or Vertex. The table for as long as the program's own commands
// are not read, as TERMINAL_ONLY is: a row of that reading says the `availability` its
// command has in the program that runs (`needsLogin`). (2.1.331 offers four more to a
// claude.ai login alone, /access among them, and three to a Console profile too.)
const NEEDS_LOGIN = {
  app: 'claude.ai',
  desktop: 'claude.ai',
  passes: 'claude.ai',
  'privacy-settings': 'claude.ai',
  rc: 'claude.ai',
  'remote-control': 'claude.ai',
  'remote-env': 'claude.ai',
  teleport: 'claude.ai',
  tp: 'claude.ai',
  ultraplan: 'claude.ai',
  upgrade: 'claude.ai',
  voice: 'claude.ai',
  'web-setup': 'claude.ai',
  'install-github-app': 'anthropic',
};

// The table's two words as the program writes them (`availability`).
const LOGINS_OF = { 'claude.ai': ['claude-ai'], anthropic: ['claude-ai', 'console'] };
// Where a token came from that may be a claude.ai subscriber's: Claude Code says the
// plan of a subscriber it knows as one, and of a token from the environment only this.
const MAY_BE_CLAUDE_AI = new Set(['claude.ai', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR', 'CCR_OAUTH_TOKEN_FILE']);
// Whether a login has what one word of `availability` asks, as far as what Claude Code
// said of the login tells (2.1.331 decides it so: "claude-ai" a claude.ai subscriber;
// "console" no subscriber, at Anthropic itself; "console-profile" signed in with a
// Console profile, of which the account says neither a plan nor where a token came
// from). false only where the pane knows it has not: the refusal ends nothing here,
// and a wrong one would keep him from a command he has.
const HAS_LOGIN = {
  'claude-ai': a => Boolean(a.subscriptionType) || MAY_BE_CLAUDE_AI.has(a.tokenSource),
  console: a => !a.subscriptionType && !(a.apiProvider && a.apiProvider !== 'firstParty'),
  'console-profile': a => !a.subscriptionType && !a.tokenSource && !(a.apiProvider && a.apiProvider !== 'firstParty'),
};

// What the pane says where a command of the terminal's needs a login this conversation
// has not; null where nothing lacks. `account`: what Claude Code said of the login when
// it started (`state.session.account`); null when it never did. `row`: the command's
// row, as builtins.js `named` found it for this Enter (composer.js `submitText` hands
// it over: it was left in this module between the two calls, for whoever asked next
// by the same name, whichever pane had asked `named` last); none: the table of before.
// By the row's `availability` where the reading of the program said one (a list: a
// login that has ONE of them; null: every login); by the table of before where the row
// says nothing of it (no reading is known). Asked before anything else of Enter on a
// terminal's command.
export function needsLogin(name, account, row = null) {
  const said = row?.availability;
  const needs = said !== undefined ? said : Object.hasOwn(NEEDS_LOGIN, name) ? LOGINS_OF[NEEDS_LOGIN[name]] : null;
  // (No list, an empty one, a word the pane does not know: the terminal's Claude Code
  // says what an account lacks.)
  if (!Array.isArray(needs) || !needs.length || !needs.every(word => Object.hasOwn(HAS_LOGIN, word))) return null;
  const only = needs.every(word => word === 'claude-ai');
  // (Nothing known of the login: a command for claude.ai alone is not opened.)
  if (!account) return only ? `/${name} needs a claude.ai login. With one, it opens in /terminal.` : null;
  if (needs.some(word => HAS_LOGIN[word](account))) return null;
  if (only) return `/${name} needs a claude.ai login; this conversation has none.`;
  if (!needs.includes('claude-ai')) return `/${name} needs another login than this conversation has.`;
  if (needs.includes('console')) return `/${name} needs a login at Anthropic; this conversation has none.`;
  return `/${name} needs a claude.ai login or a Console profile; this conversation has neither.`;
}

// -- scripted ------------------------------------------------------------------------------------

// run(v, arg, cx): `arg` is what follows the colon, null without one. A command reaches
// every native pane of the tab being shown, and a key the person bound in keys.json comes
// the same way as one sent with `herdr-app do`: the app hands a mod the bare text
// (`nextCommand()`), and nothing tells the two apart. So:
//   one(…)    what changes, sends or ends something is carried out by one pane: the one
//             alone in its tab, or the one with the keyboard (`aloneOrFocused`);
//   keyed(…)  another mode is set only with the keyboard in this pane (`hasKeyboard`),
//             as a key pressed there would be.
// Both are against accidents: a key that was meant for another pane. Neither is a wall
// against a program of the same person, which can send any command here and can start
// anything without this pane (`herdr-app do tab.new --argv …`). What a program must not do
// through the pane is therefore not in the table at all: no command answers a card (a card
// is answered by its own keys and buttons), and `send` sends words for Claude only.
const one = run => (v, arg, cx) =>
  v.aloneOrFocused() ? run(v, arg, cx) : undefined;
const keyed = run => (v, arg, cx) =>
  v.hasKeyboard() ? run(v, arg, cx) : undefined;
// The box's words, sent by a command: words for Claude only. A text the pane would carry
// out itself (a "/" command, a "!" shell line) goes by Enter in the pane only: `fill`
// puts any text in the box, and sent from here "/mode bypass" would set the mode no
// command may set, and a shell line would run with no card. Nor while Claude asks
// something: sent then the words would be the answer to its card, and no command
// answers a card. Nobody pressed for them either: they go as nobody's own (composer.js
// `submit`).
// They go out in the order the commands came (main.js `inTurn`): what the box holds
// when its turn comes is what is looked at, and sent.
// `refused`: why they do not go, said in the pane; false where they may. Asked once,
// by `words`, of the box as the command's turn finds it, a paste that was under way
// landed (composer.js `asPressed`), and the send begins in that very step: nothing
// lands between the asking and the send. (What such a paste brought makes no other
// kind of the box, "!touch …" or "/mode bypass" in a box that was empty: `pressedOn`
// lets nothing go then.)
export function refused(v) {
  // (Said of the box as it stands: the line goes when its text is another.)
  const text = v.composer.text();
  if (!v.composer.plain())
    v.errorWhile(
      'Not sent: press Enter in the pane for a command or a shell command',
      () => v.composer.text() === text
    );
  else if (v.session.state.asks.length && !v.composer.empty())
    // (The line goes with the card it speaks of.)
    v.errorWhile('Not sent: answer what Claude asks in the pane first', () => v.session.state.asks.length > 0);
  else return false;
  return true;
}
const words = send => (v, _arg, cx) =>
  v.inTurn(async () => {
    // A paste under way is part of what is asked about: the send is for the box as its
    // turn finds it, with that paste, as an Enter pressed now would be (composer.js
    // `asPressed`: the one rule for every door, and the one bound on the wait). Waited
    // out here by a loop of its own, a read the app dropped let the command go thirteen
    // seconds later on whatever the box held by then: words he had typed since, his
    // words without the picture that was not read.
    return v.composer.asPressed(cx, () => (refused(v) ? undefined : send(v, cx)));
  });

export const SCRIPTED = {
  // focus: the keyboard into the box. Taken by whichever pane it reaches, alone in its
  // tab or not: the app sends it to the one pane it moved onto (pane.go), which is not
  // alone there and has not the keyboard yet. One sent to every pane of a tab ends in
  // the last pane it reaches: each takes the keyboard from the one before, and the app's
  // own word may stay on another (keyboard.js `named`).
  focus: v => v.composer.focus(),
  // fill:<text>
  fill: one((v, text, cx) => {
    if (text === null) return;
    v.composer.setText(text, cx);
    v.composer.focus();
  }),
  // typed:<text>: what was typed while the keyboard was on its way here (see agentkeys.js,
  // which takes it only just after a jump to this pane, or in the pane that has the keyboard).
  typed: (v, text, cx) =>
    text === null ? undefined : void v.agent.keys.typed(text, cx),
  // send: the box's words, to Claude (`words`).
  send: one(words((v, cx) => v.composer.submit(cx))),
  // sendnow: as Ctrl+Enter in the box (the words in it, or what waits, reach Claude
  // now). The same words as `send` takes, and no others.
  sendnow: one(words((v, cx) => v.sendNowScripted(cx))),
  stop: one((v, _arg, cx) => v.stop(cx)),
  new: one((v, _arg, cx) => v.runLocal('clear', '', cx)),
  resume: one((v, _arg, cx) => v.runLocal('resume', '', cx)),
  // mode: the next one; mode:<mode>: that one. Never the mode that asks nothing: that is
  // chosen in the pane itself (Shift+Tab in the box, the list under it, /mode).
  mode: keyed((v, mode, cx) => {
    if (mode === null) return v.composer.cycleMode(cx, { bypass: false });
    if (mode === 'bypassPermissions') {
      v.error = 'Bypass is not set by a command: choose it in the pane (Shift+Tab, or /mode)';
      return undefined;
    }
    return v.setMode(mode, cx);
  }),
  bottom: v => v.sticky(),
  // attach:<path>
  attach: one((v, path, cx) =>
    path === null ? undefined : v.composer.attach(path, cx)
  ),
  // open:<id>: a row unfolded.
  open: (v, id) => (id === null ? undefined : void v.open.set(id, true)),
  // sheet:<name>: one of the pane's commands, by name.
  sheet: one((v, name, cx) =>
    name === null ? undefined : v.runLocal(name, '', cx)
  ),
  paste: one((v, _arg, cx) => v.composer.paste(cx, cx.read_from_clipboard?.())),
  // quote: what was copied from the conversation, into the box as a quote (quote.js).
  // Nothing is sent, and the clipboard's text goes in only when the pane knows it for
  // the conversation's own: no more than `paste` puts there.
  quote: one((v, _arg, cx) => void quoteCopied(v, cx)),
  // scroll:prev|next|top|bottom
  scroll: (v, what, cx) => (what === null ? undefined : v.scrollKey(what, cx)),
  details: (v, _arg, cx) => v.toggleDetails(cx),
  // file:<path>
  file: (v, path, cx) =>
    path === null ? undefined : v.openFile(cx, path, null),
  // How the stream arrived, written to a file (see writeStats).
  stats: v => v.writeStats(),
  // usage:<path>: the /usage sheet from a recorded answer to get_usage (a JSON file).
  // Plan limits are answered only to a claude.ai login: this shows the sheet without one.
  async usage(v, path, cx) {
    if (path === null) return;
    let state;
    try {
      state = {
        data: rebaseUsage(JSON.parse(await readTextFile(path)), Date.now()),
      };
    } catch (e) {
      state = { data: null, error: String(e?.message ?? e) };
    }
    openSheet(v, 'usage', state, cx);
  },
  // find, find:<text>, find:next|prev|close
  find: one((v, text, cx) => findCommand(v, text ?? '', cx)),
  // history, history:<text>: the prompts typed before.
  history: one((v, text, cx) => v.composer.openSearch(cx, text ?? '')),
};

export function runScripted(v, command, cx) {
  const at = command.indexOf(':');
  const name = at < 0 ? command : command.slice(0, at);
  if (!Object.hasOwn(SCRIPTED, name)) return undefined;
  return SCRIPTED[name](v, at < 0 ? null : command.slice(at + 1), cx);
}

// -- keys ------------------------------------------------------------------------------------------

// PgUp and PgDn first move what a card holds, while not all of it shows (asks.js `page`);
// with no such card, or at its end, the conversation. Not the conversation under a sheet
// (pressed in the box, which a sheet does not cover): it moved behind the sheet and lost
// its place at the end, as under the wheel (sheet.js `sheetVeil`).
const scrolls = what => (v, cx) => {
  const by = what === 'next' ? 1 : what === 'prev' ? -1 : 0;
  if ((!by || !v.asks.page(by, cx)) && !v.sheet) v.scrollKey(what, cx);
};
// The pane reads the clipboard itself: copied files and pictures are attached. Pressed
// off the box (on the pane itself, on a card), the keyboard goes to the box with it.
const pastes = (v, cx) => {
  v.composer.focus();
  const text = cx.read_from_clipboard?.();
  cx.spawn(async cx => v.composer.paste(cx, text));
};
// The same key where the pane does not take it (`instead`, below). With the keyboard in
// a field that is not the box (a form's, the name in /rename, the find bar's) the text
// goes into that field at its cursor, on one line as the field is. A picture or copied
// files are not attached from there: they would go to the box, which is not where the
// person is. On a sheet with no such field: nothing.
const pastesThere = (v, cx) => {
  const input = v.keyboard.typed();
  const text = joined(cx.read_from_clipboard?.() ?? '');
  if (!input || !text) return;
  input.replace(text);
  // (The find bar looks for what its field holds at the field's word of a change.
  // Whether the kit says that word of a text put in here is not seen on a Mac: asked
  // for here as well. It looks only for a text that is not the one it looked for last,
  // so the field's own word after this finds nothing to do.)
  if (input === v.find?.input) findTyped(v, cx);
  cx.notify();
};
// Esc on the pane itself: under a sheet and beside a field in use too (`instead`). A
// sheet whose button was clicked has lost the keyboard to the pane, and Esc still
// closes it.
const escapes = (v, cx) => v.escape(cx);
// Ctrl+O: every tool call and thought unfolded, or back. On a sheet that unfolds by it
// too ("Background work"); under any other sheet nothing, by whichever door: pressed in
// the box, which a sheet does not cover, it unfolded the conversation behind the sheet.
const unfoldsOn = (v, cx) => void (sheetUnfolds(v) && v.toggleDetails(cx));
const unfolds = (v, cx) => (v.sheet ? unfoldsOn(v, cx) : v.toggleDetails(cx));

// One entry is one row of /help: { keys: [{ key, on, name, run(v, cx) }], label, help }.
//   key:   the keystroke as a binding spells it; { mac, other } where the two differ (with
//          one of them absent it is no key of the pane there).
//   on:    where the pane takes it. "box": bound while the keyboard is in the box; "list":
//          bound there only while a list is open or the box walks the earlier prompts;
//          "bang": bound there only in a shell line with nothing typed (composer.js
//          binds the three). "find": bound while the keyboard is in the find bar's
//          field (findbar.js binds them). "pane": pressed with the keyboard on the
//          pane itself and in no field (main.js `rootKey` looks it up here). "card":
//          pressed with the keyboard on a card (main.js `cardKey`). One of these two
//          that has a name is bound in the place's own key context as well
//          (keyboard.js): a chord the app binds for itself never comes as a key going
//          down. By either door it is one decision (keyboard.js `does`). A key with
//          no `on` is taken by the code of the place it is pressed in (the text field,
//          a card, a sheet): its row only says what it does.
//   name:  of the action a bound key runs ("my_claude_<name>").
//   instead:  what a key of the pane or of a card is where the place does not take
//          it (keyboard.js `takes`: the keyboard is in a field of a form or of a sheet,
//          or a sheet covers the conversation). Without one: nothing, and a bound key
//          ends there (one with no name is the field's own then: keyboard.js `down`).
//          A bound key cannot be handed on to the field: the kit matches the
//          pane's binding before the field sees the key, and an action a handler hands
//          on (`cx.propagate()`) is carried out by the app as a command of the mod by
//          the action's name (seen live: Shift+Tab in a field of a server's form changed
//          the mode, Ctrl+R in /rename's field opened the earlier prompts under it).
//   label: the row's keys in /help, where spelling `keys` out would not say it.
//   help:  what /help says they do.
// The keys of Herdr's agents are the person's own (keys.json; agentkeys.js reads them): they
// have a row of words only.
export const KEYS = [
  {
    // The text field says when it was pressed (composer.js `submit`).
    keys: [{ key: 'enter' }],
    help: 'send; in a list, take its pick',
  },
  {
    // Ctrl on a Mac too, as Claude Code has it (Cmd+Enter is the text field's own Enter).
    keys: [
      {
        key: 'ctrl-enter',
        on: ['box', 'pane', 'card'],
        name: 'send_now',
        // (An Enter going down like any other: asks.js `goesDown`.)
        run: (v, cx) => {
          if (v.asks.goesDown('enter', { sure: false, chord: 'ctrl' })) cx.spawn(async cx => v.sendNowKey(cx));
        },
      },
    ],
    help: "send now, while Claude works: the box's message, or with an empty box the waiting ones, reach Claude at once. What Claude waits for goes on in the background; an answer it is writing is cut",
  },
  {
    keys: [
      { key: 'shift-enter' }, // the text field's own
      { key: 'ctrl-j', on: ['box'], name: 'newline', run: (v, cx) => v.composer.newline(cx) },
    ],
    help: 'new line',
  },
  {
    keys: [
      { key: 'escape', on: ['box'], name: 'escape', run: (v, cx) => v.composer.escape(cx) },
      // (On a card too, and in a field of its form: Esc there was the card's own key,
      // and said "no" or cancelled the form, with all that was typed in it, under a sheet
      // that stayed open.)
      { key: 'escape', on: ['pane', 'card'], run: escapes, instead: escapes },
      { key: 'escape', on: ['find'], name: 'find_close', run: (v, cx) => closeFind(v, cx) },
    ],
    help: 'close what is open; else say no to what Claude asks; else stop Claude. Twice on an empty box: the rewind list',
  },
  {
    keys: [
      {
        key: 'shift-tab',
        on: ['box', 'pane', 'card'],
        name: 'mode',
        run: (v, cx) => v.composer.cycleMode(cx),
        // (In a field of a form: the form's field before; in any other field nothing.)
        instead: v => v.keyboard.fieldBefore(),
      },
    ],
    help: 'next permission mode',
  },
  {
    label: '↑ ↓',
    keys: [
      { key: 'up', on: ['list'], name: 'up', run: (v, cx) => v.composer.listKey('up', cx) },
      { key: 'down', on: ['list'], name: 'down', run: (v, cx) => v.composer.listKey('down', cx) },
    ],
    help: 'earlier prompts (empty box), or move in a list',
  },
  {
    keys: [
      { key: 'tab', on: ['list'], name: 'tab', run: (v, cx) => v.composer.listKey('tab', cx) },
    ],
    help: "complete the list's pick; take the suggested prompt (empty box)",
  },
  {
    // Typed, not keys of their own: the box reads its text (input.js). (But for the way
    // out of a shell line with nothing typed: composer.js `unbang`.)
    label: '/ @ !',
    keys: [{ key: 'backspace', on: ['bang'], name: 'unbang', run: (v, cx) => v.composer.backBang(cx) }],
    help: 'commands and skills; files of the folder; (first character) a shell command: Backspace or Esc on an empty one leaves it',
  },
  {
    // Bound in the box on a Mac only (Ctrl+V as Claude Code has it there for pictures):
    // elsewhere the text field pastes by itself. On the pane itself and on a card
    // nothing pastes by itself: there the pane reads the key on every platform.
    // (The Linux key has no name and nothing `instead`: in a field of a form or of a
    // sheet it is that field's own paste, and the pane leaves the key alone.)
    label: 'Cmd+V or Ctrl+V, drop',
    keys: [
      { key: { mac: 'cmd-v' }, on: ['box', 'pane', 'card'], name: 'paste', run: pastes, instead: pastesThere },
      { key: { mac: 'ctrl-v' }, on: ['box', 'pane', 'card'], name: 'paste', run: pastes, instead: pastesThere },
      { key: { other: 'ctrl-v' }, on: ['pane', 'card'], run: pastes },
    ],
    help: 'attach pictures and files; a long pasted text folds',
  },
  {
    // On a card (asks.js `key`).
    label: '1 2 3, or ← → then Enter',
    keys: [],
    help: 'answer what Claude asks',
  },
  {
    // A card takes the keyboard by itself only from an empty box: with a draft there
    // this is the way to it without the mouse, and the way back to the draft.
    keys: [
      { key: 'ctrl-g', on: ['box', 'pane'], name: 'card', run: (v, cx) => v.toCard(cx) },
      // (Bound on the card too: the pane's binding of the chord would take it first.)
      { key: 'ctrl-g', on: ['card'], name: 'box', run: v => v.composer.focus() },
    ],
    help: 'the keyboard to the card of what Claude asks, and back to the box: with a draft in the box the card does not take it by itself',
  },
  {
    // In the box Home and End are the text's own.
    label: 'PgUp PgDn (Mac: fn+↑ fn+↓)',
    keys: [
      { key: 'pageup', on: ['box', 'pane'], name: 'scroll_prev', run: scrolls('prev') },
      { key: 'pagedown', on: ['box', 'pane'], name: 'scroll_next', run: scrolls('next') },
      { key: 'shift-pageup', on: ['box', 'pane'], name: 'scroll_top', run: scrolls('top') },
      { key: 'shift-pagedown', on: ['box', 'pane'], name: 'scroll_bottom', run: scrolls('bottom') },
      { key: 'home', on: ['pane'], run: scrolls('top') },
      { key: 'end', on: ['pane'], run: scrolls('bottom') },
      { key: 'shift-home', on: ['pane'], run: scrolls('top') },
      { key: 'shift-end', on: ['pane'], run: scrolls('bottom') },
    ],
    help: 'your message before, after; with Shift: the top, the end. Home, End (Mac: fn+← fn+→) too, while the keyboard is not in the box. While a card waits with more than it shows: PgUp PgDn read the card',
  },
  {
    keys: [
      {
        key: 'ctrl-o',
        on: ['box', 'pane'],
        name: 'details',
        run: unfolds,
        instead: unfoldsOn,
      },
    ],
    help: 'unfold every tool call and thought, or fold them back',
  },
  {
    keys: [
      {
        key: 'ctrl-b',
        on: ['box', 'pane', 'card'],
        name: 'background',
        run: (v, cx) => cx.spawn(async cx => v.toBackground(null, cx)),
      },
    ],
    help: 'what Claude waits for goes on in the background',
  },
  {
    // In the bar's own field the key that opens it goes back to the field, and the
    // others step through what was found. /help names the first; the others are in its
    // words.
    get label() {
      return spelled(this.keys[0].key);
    },
    keys: [
      {
        key: { mac: 'cmd-f', other: 'ctrl-f' },
        on: ['box', 'pane', 'find'],
        name: 'find',
        run: (v, cx) => openFind(v, cx),
      },
      { key: 'enter', on: ['find'], name: 'find_next', run: (v, cx) => stepFind(v, 1, cx) },
      { key: 'down', on: ['find'], name: 'find_next', run: (v, cx) => stepFind(v, 1, cx) },
      { key: 'shift-enter', on: ['find'], name: 'find_prev', run: (v, cx) => stepFind(v, -1, cx) },
      { key: 'up', on: ['find'], name: 'find_prev', run: (v, cx) => stepFind(v, -1, cx) },
    ],
    help: 'find in the conversation: Enter or ↓ next, Shift+Enter or ↑ the one before',
  },
  {
    keys: [
      {
        key: 'ctrl-r',
        on: ['box', 'pane', 'card'],
        name: 'history',
        run: (v, cx) => v.composer.openSearch(cx),
      },
    ],
    help: 'search earlier prompts: Enter or Tab puts one in the box; Ctrl+R again, the next older',
  },
  {
    // The kit does not say what is selected, and takes no order to copy it (quote.js):
    // the person's own copy is what tells the pane.
    keys: [
      { key: 'ctrl-q', on: ['box', 'pane'], name: 'quote', run: (v, cx) => void quoteCopied(v, cx) },
    ],
    help: 'quote into the box what you selected in a message: select text there (the pane copies it; after /quote auto off, copy it yourself: Cmd+C, on Linux Ctrl+C), then type (the quote goes in first, while the Quote button shows), or use this key, /quote, or the Quote button by the selection',
  },
  {
    label: "Herdr's agent keys (next, the one before, whoever needs you)",
    keys: [],
    help: 'as keys.json binds them, count from this pane',
  },
];

const SPELLED = {
  escape: 'Esc',
  enter: 'Enter',
  tab: 'Tab',
  up: '↑',
  down: '↓',
  pageup: 'PgUp',
  pagedown: 'PgDn',
  home: 'Home',
  end: 'End',
  backspace: 'Backspace',
  ctrl: 'Ctrl',
  shift: 'Shift',
  cmd: 'Cmd',
  alt: 'Alt',
};

// A keystroke as /help writes it: "shift-tab" is "Shift+Tab"; one that differs by
// platform names both.
export function spelled(key) {
  const one = stroke =>
    stroke
      .split('-')
      .map(part => SPELLED[part] ?? part.toUpperCase())
      .join('+');
  if (typeof key === 'string') return one(key);
  if (!key.mac || !key.other) return one(key.mac ?? key.other);
  return `${one(key.mac)} (${one(key.other)} on Linux)`;
}

// A key of the table by the name of its action, as /help spells it: "Ctrl+Enter".
export function keySpelled(name) {
  const key = KEYS.flatMap(row => row.keys).find(k => k.name === name)?.key;
  return key ? spelled(key) : '';
}

// The rows of /help's table of keys: [the keys, what they do].
export function keyRows() {
  return KEYS.map(row => [
    row.label ?? [...new Set(row.keys.map(k => spelled(k.key)))].join(', '),
    row.help,
  ]);
}

const TAKEN = new Map();

// The keys taken in one place ("box", "list", "bang", "find", "pane" or "card") on a
// platform, as that platform spells them: [{ keystroke, action, run, instead }].
export function keysOn(place, platform) {
  const mac = platform === 'macos';
  const id = `${place}|${mac}`;
  if (!TAKEN.has(id))
    TAKEN.set(
      id,
      KEYS.flatMap(row => row.keys)
        .filter(k => k.on?.includes(place))
        .map(k => ({
          keystroke: typeof k.key === 'string' ? k.key : mac ? k.key.mac : k.key.other,
          action: k.name ? `my_claude_${k.name}` : null,
          run: k.run,
          instead: k.instead ?? null,
        }))
        .filter(k => k.keystroke)
    );
  return TAKEN.get(id);
}

// An element with what the table's keys of a place do there (each action once: two keys
// may run one). The place binds the keys (composer.js, findbar.js, keyboard.js); this is
// what each then does. `act(key, cx)`: of a place that does not always take its keys
// (the pane, a card: keyboard.js `act`): the key runs, or is what its row says instead,
// or nothing. Either way it ends here: no handler hands an action on (the table's
// `instead` says why).
export function keyedOn(el, place, platform, v, act = null) {
  const keys = new Map(keysOn(place, platform).map(k => [k.action, k]));
  for (const [action, key] of keys)
    if (action) el = el.on_action(action, (_e, cx) => (act ? act(key, cx) : key.run(v, cx)));
  return el;
}

// The key of the table that a key event is in a place where the pane reads the keys
// itself ("pane", "card"), or undefined: the same chord as a binding would take, no
// modifier more and none less.
export function keyAt(place, e, platform) {
  const m = e.modifiers ?? {};
  const down = [m.control && 'ctrl', m.alt && 'alt', m.platform && 'cmd', m.shift && 'shift']
    .filter(Boolean)
    .sort()
    .join('-');
  return keysOn(place, platform).find(k => {
    const parts = k.keystroke.split('-');
    return parts.pop() === e.key && parts.sort().join('-') === down;
  });
}
