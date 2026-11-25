// A world for the hand-over of a conversation to a terminal and back
// (test/term25-*.test.mjs): the real pane of term24.mjs over an app and a daemon that
// take their time, and an oracle that knows only what a person expects.
//
// What term24.mjs did not do, and what hid 25R1 and 25R2: its app lists a terminal in
// the tick it is asked for, its daemon answers a stop at once, a terminal ends only
// when a test empties the list, and nothing refuses a start beside a terminal's Claude
// Code. Here:
//   the app   lists a terminal some time after it was asked for, or never (the open
//             failed: nothing runs); lists its pane later still; splits the pane that
//             HAS THE KEYBOARD (ref/AGENTS.md: `terminal.open` with a place names no
//             pane), and fails where a layout's terminal block has it; gives the new
//             pane the keyboard; takes an ended terminal off its lists, closes its
//             pane, ends its zoom and names the native pane again (seen live, LOG.md);
//             `pane.zoom` is a toggle; `pane.focus` lands after its time; a mod's `run`
//             is answered nothing.
//   the daemon ends Claude Code here after its time and is gone then (bridge.py
//             `stop`); a start beside a Claude Code that has the conversation open is
//             refused, with the log's `handed_off` line (bridge.py `holder_of`), whether
//             the app lists that terminal or not. As bridge.py answers (25T3: this
//             daemon was kinder, and what the kindness hid is in the ledger's "Left by
//             term25b2"):
//               - while it is being stopped, whatever would start Claude Code or is a
//                 word of the person's is told to come again (GOING: bridge.py `going`,
//                 `starts`, `woken`): a message, a restart;
//               - a message or a restart that reaches a daemon whose Claude Code is
//                 gone starts it (`woken`, `op_restart`), and where a Claude Code has
//                 the conversation that is REFUSED, in the daemon's sentence
//                 (`self.elsewhere`), not answered ok;
//               - a stop may be answered BEFORE Claude Code is gone (`refuses`:
//                 bridge.py's stop answers `gone: not self.running()` when it has
//                 done what it does to end Claude Code, `put_down`, and by then
//                 its log says where the conversation goes): Claude Code ends a
//                 while later and the daemon with it, and whatever needs Claude
//                 Code meanwhile is told to come again (GOING);
//               - the daemon sees a holder among the PROCESSES (`holder_of`): the
//                 terminal's Claude Code is one only some time after the app was
//                 asked for the terminal (`startMs`, drawn: 0 to 400 ms). Until then
//                 no rule of the daemon keeps a start here from running beside it:
//                 the pane's own record has to (25R4).
//   a terminal's Claude Code says no status (or "working") until its prompt is up,
//             then "idle"; it may end at any moment, by itself or by an act.
// What nothing in ref/ or the ledger's live facts backs, and the world does all the
// same, so that the pane is held to be safe either way (each is a look in the app, in
// the ledger's "Left by term25"): how long the app takes to list a terminal and its
// pane (here 0 to 26.5 s: later than the pane waits for one, builtins.js LISTED_MS);
// that this build's daemon ever answers a stop with Claude Code still running (an
// older build's says no `gone` at all, and the pane asks the slot for eight seconds:
// the same refusal); that a split of a zoomed pane is shown zoomed in its place
// (`carries`, both ways); that a list misses its terminals for a moment (`miss`); how
// long `pane.focus` takes and that it shows the pane's tab; how long the app takes to
// start the terminal's program, and that it lists a terminal as live no sooner than
// its program runs (`startMs`: "live" is the app's word for a program that runs).
// `pane.zoom` gives the pane it shows alone the keyboard, where its tab is the one
// shown (ref/AGENTS.md: "pane.zoom also makes the pane its tab's focused one (the tab
// isn't selected); on the zoomed pane it unzooms and focus stays"; 25T8: this app left
// the keyboard where it was).
//
// PASS 26, SECOND WAVE (26T1, 26T3, 26T4, 26T5, 26C1: the world was kinder than the
// real thing in five places, and a walk cannot meet what its world never does):
//   the link  failed in one way only: a daemon's command "never answered", a one-shot
//             command threw. An ssh that cannot connect ends AT ONCE with 255 and its
//             own words, for every call alike, and one whose connection dies under a
//             call ends so after the call was done there. `w.link` / `w.lose[name]`
//             now also: 'refused' (nothing arrives: 255 at once), 'dropped' (it
//             arrives and is done there, and the call ends with 255 at once: the
//             connection died under it), 'hung' (nothing arrives and no call ever
//             answers, a one-shot command neither), 'unreachable' (nothing arrives,
//             and the app's `exec` REJECTS with ssh's words: ref/herdr.d.ts "Rejects
//             when … the machine is unreachable"). The answers come from `exec`
//             itself (`wire`), in ssh's shape: { code: 255, stdout: '', stderr }.
//   the sender  mod/send.py answers in the daemon's place where the daemon was
//             reached and gave no word: `w.lose[name] = 'closed'` (the command
//             arrives and is done, the socket closes with nothing on it: a daemon
//             that ended under its caller): SENDER_NO_ANSWER, with send.py's own mark.
//             (Held against the real send.py by test/test_term26b_send.py.)
//   a start   was done in the tick it was asked. `takes(n)`: how long the n-th takes
//             (the daemon reads the conversation back, then looks for a holder:
//             bridge.py `start`). Meanwhile the daemon lives, its `status` says
//             `state: 'starting'` and no `claude_pid` (bridge.py `meta`), a restart is
//             answered at the start's end, an `ensure` beside it says "starting" and
//             starts nothing (bridge.py `cmd_ensure`), and at its end Claude Code runs
//             here or the start is refused beside a holder. `status` says a `state`
//             always ('starting' | 'idle' | 'stopped') and `stopping`.
//   the program's commands  were handed to every pane as read. `scan`: 'read' (so),
//             'answers' (the pane asks, builtins.js `look`, and is answered after
//             `scanMs`), 'hangs' (never answered), 'fails' (the helper ends with 1).
//   a holder the list does not show  (`w.holder()`: his own `claude --resume` in a
//             terminal that is not the app's) could only be put there by a test.
//             `w.taking`: he takes the conversation in such a terminal at the first
//             moment nothing has it; `w.quit()`: he quits there.
// And the oracle holds five more things a person (or whoever watches Claude's
// machine) would say:
//   untrue    what the pane says of a stop is so: "could not be stopped here" and "is
//             still running here" only while Claude Code runs here
//   ghost     a pane that opens says "waited to be typed in a terminal" of no line
//             that WAS typed; token: and such a line stands in a free box as he typed
//             it, not as a paste's token
//   twice     the pane asks the daemon nothing while its own asking is under way, and
//             tells it no start while it is starting
//   nag       the pane's own askings for the conversation come ever more rarely: the
//             k-th no sooner than 10 s, doubled each time, after the one before (a
//             minute at most where that one never reached the daemon's refusal); one
//             asking may come 10 s after the last for an Enter of his at the door
//   slow      a pane that says "in a terminal" with none listed, looked at, the link
//             up, has asked the daemon within 25 s (its own wait is twenty)
// What nothing in ref/ backs of these: how the app's `exec` ends when ssh ends with
// 255 (ref/herdr.d.ts says it "rejects when … the machine is unreachable": a test of
// the real sender holds both shapes, test/term26b-sender.test.mjs), and that a daemon
// ever ends under a caller it has taken.
//
// The clock is the pane's (pane.mjs `holdClock`, held by term24.mjs): `w.passes(ms)`
// moves it a tenth of a second at a time, and the world's lists are read at the
// clock's own moment, whoever asks.
import { LOST } from './far.mjs';
import { logged, realPane, settled, storage } from './pane.mjs';
import {
  GONE,
  PROGRAM,
  elsewhere,
  picksUp,
  terminalPane,
} from './term24.mjs';

const { builtinsOf, scanned } = await import('../../mod/builtins.js');

const { deadTokens, pasteTokens } = await import('../../mod/input.js');

const GRAIN = 100; // the clock's step
const NATIVE = 'p0';
const SECOND = 'pb'; // a second pane on the slot, beside the first in its tab
const TAB = 'tab1';
export const LONG = Array.from({ length: 14 }, (_, i) => `log line ${i}`).join(
  '\n'
);
// What `ensure` answers where no daemon is there: how the pane is to start one (far.mjs).
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
// What a daemon that is being stopped answers (bridge.py GOING). (One whose start
// found the conversation in a terminal's Claude Code: term24.mjs `elsewhere`.)
const GOING = 'this conversation is being put to sleep: send that again';
// What mod/send.py prints itself where the daemon's socket closed with no word (its
// `say("no answer", unanswered=True)`), and ssh's own words where it cannot connect
// and where its connection died under a call.
export const SENDER_NO_ANSWER = {
  ok: false,
  error: 'no answer',
  unanswered: true,
};
export const SSH_REFUSED =
  'ssh: connect to host far port 22: Connection refused';
export const SSH_DROPPED = 'Connection to far closed by remote host.';
// What `ensure` answers beside a daemon that is starting (bridge.py `cmd_ensure`).
const STARTING = { started: false, starting: true, meta: {} };
// The ways the link fails that `exec` itself answers (`wire`).
const AT_ONCE = new Set([
  'refused',
  'unreachable',
  'dropped',
  'hung',
  'closed',
]);
const SLOW_MS = 25000; // the oracle's "slow": the pane's own wait is LISTED_MS, 20 s
const RETAKE_MS = 10000; // …and its "nag": the pane's first wait between two askings
const KEY = { space: ' ' };
const spelled = keys =>
  keys
    .map(k => KEY[k] ?? (k.startsWith('shift+') ? k.slice(6).toUpperCase() : k))
    .join('');

const list = (name, get) =>
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get,
    // (Whoever puts a value there has it: term24.mjs clears these when its test ends.)
    set(value) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        writable: true,
        value,
      });
    },
  });

// The world. `how`:
//   id        the conversation ('S'; null: none yet)
//   plan(n)   what the n-th terminal the app is asked for is, each in ms from the ask:
//             { listMs (0; null: the open fails, nothing runs), startMs (when its
//             program is a process: 0; it is listed no sooner), paneMs (after it is
//             listed: 0), promptMs (null: its prompt never comes), livesMs (null: until
//             an act ends it), before (its status until the prompt: undefined, or
//             'working'), stranger: { argv, status, afterMs } (another terminal that
//             appears beside it), listedAs(argv) (the words the app lists for it,
//             where they are not the words asked) }
//   stopMs    how long Claude Code takes to end here: a number, or (n) => number for
//             the n-th stop; Infinity: until `w.release()`
//   refuses(n) whether the n-th stop, where Claude Code takes time to end, is
//             answered at once: not gone, and the log says "terminal"
//   focusMs   how long `pane.focus` takes to land
//   carries   a terminal split off a zoomed pane is shown zoomed in its place
//   olds      terminals listed from the start: [{ argv, status }]
//   keys(args) what herdr-core answers to `hc keys` (default: done)
//   keeps     the app keeps the mod's files (a draft, a message on its way: kept.js),
//             as it does: what a pane kept is there for the pane after it (`reload`).
//             Without it nothing is kept under a key, as in every test that does not
//             ask (keeps.mjs).
//   takes(n)  how long the n-th start of Claude Code here takes (0)
//   scan      the reading of the program's commands: 'read' (handed to every pane as
//             read, the default) | 'answers' | 'hangs' | 'fails'; scanMs (2000)
// Answers the pane of term24.mjs (`w.m`) and what a person does and sees, below.
export async function world(t, how = {}) {
  const {
    id = 'S',
    plan = () => ({}),
    stopMs = 0,
    refuses = () => false,
    focusMs = 0,
    carries = true,
    olds = [],
    keys = null,
    keeps = false,
    takes = () => 0,
    scan = 'read',
    scanMs = 2000,
  } = how;
  const w = {
    id,
    terms: [], // every terminal the app was asked for by the pane, in order
    others: [], // those nobody here asked for: listed from the start, or appearing beside
    here: Boolean(id), // Claude Code runs here with the conversation
    note: null, // what the slot says of where the conversation went
    native: { zoomed: false },
    focus: { pane: NATIVE, tab: TAB, terminal: null },
    looked: true,
    missUntil: 0,
    missFrom: 0,
    stopping: null,
    stops: 0, // stops asked of the daemon
    starts: 0, // starts of Claude Code here that began
    refused: 0, // …and those the daemon refused beside a terminal's
    failed: 0, // `terminal.open` asks that made nothing
    typed: [], // what herdr-core was asked to press: { at, address, keys, … }
    entered: [], // the terminal lines he pressed Enter on: { text, at }
    his: [], // …each to its end: { box, text, at, fate } (`fate`: 'typed' | 'box' | 'said', null: not yet)
    words: [], // the messages he pressed Enter on, by their words
    told: [], // what the daemon answered each message that reached it: { text, ok }
    lines: [], // log lines on their way: { at, d }
    focusing: [], // `pane.focus` on its way: { at, pane }
    flags: [],
    step: 0,
    unzoomed: 0, // when he last showed both panes himself
    second: { zoomed: false, tab: TAB, address: null }, // the second pane, as the app has it
    doors: [], // the panes he pressed Enter on a "/" line in, since the last terminal was asked for
    marks: new Set(), // what the link lost, by the call's name: "stop-after", "ensure-before" (to read a walk by)
    starting: null, // a start of Claude Code here that is under way: { at, up, finish }
    begun: 0, // starts that were begun
    asks: [], // the way back's askings, as they left a pane: { at, pane: 'A' | 'B' }
    ranAt: -1, // when the daemon was last asked whether its Claude Code runs
    scans: 0, // readings of the program's commands that were asked for
    timers: [], // what the far side answers later: { at, done }
    taking: false, // he takes the conversation in a terminal of his own when nothing has it
    freeAt: null, // since when nothing has the conversation
    turned: 0, // starts the daemon refused since Claude Code last ran here
    acting: 0, // he is doing something right now (an Enter, "Continue here")
  };
  olds.forEach((old, i) =>
    w.others.push({
      address: `o${i}`,
      pane: `po${i}`,
      argv: old.argv,
      status: old.status,
      listAt: -Infinity,
      old: true,
      openedAt: -Infinity,
      endAt: Infinity,
      ended: null,
    })
  );
  const now = () => Date.now();
  const bOpen = () => Boolean(w.b && !w.b.v.session.closed);
  const alive = (x, at = now()) =>
    !x.failed &&
    at >= x.openedAt &&
    at < Math.min(x.endAt, x.ended ?? Infinity);
  const has = x => picksUp(x.argv, id);
  // (Whom the daemon finds with the conversation: a process, which a terminal's
  // program is `startMs` after the app was asked for the terminal.)
  const holders = at =>
    [...w.terms, ...w.others].filter(
      x => alive(x, at) && has(x) && at >= (x.heldAt ?? x.openedAt)
    );
  // What time alone has done since the last look: a terminal whose Claude Code ended is
  // off the lists, its pane closed, its zoom over, and the native pane is named again.
  const sync = () => {
    const at = now();
    for (const x of w.terms) {
      if (x.failed || x.ended !== null || at < x.endAt) continue;
      x.ended = x.endAt;
      x.zoomed = false;
      // (The native pane it was split from is named again, where that is still there.)
      if (w.focus.pane === x.pane)
        w.focus = {
          pane: x.beside === SECOND && bOpen() ? SECOND : NATIVE,
          tab: TAB,
          terminal: null,
        };
    }
  };
  const statusOf = (x, at) => (at >= x.idleAt ? 'idle' : x.before);
  // (The lists miss, for a moment, the terminals they had: one first listed meanwhile
  // is listed.)
  const missed = (x, at) => at < w.missUntil && x.listAt < w.missFrom;
  const terminals = () => {
    sync();
    const at = now();
    return [
      ...w.others
        .filter(o => at >= o.listAt && !missed(o, at))
        .map(o => ({
          address: o.address,
          state: 'live',
          argv: o.argv,
          status: o.status,
        })),
      ...w.terms
        .filter(x => alive(x, at) && at >= x.listAt && !missed(x, at))
        .map(x => ({
          address: x.address,
          state: 'live',
          argv: x.listedAs ?? x.argv,
          status: statusOf(x, at),
        })),
    ];
  };
  const panes = () => {
    sync();
    const at = now();
    const named = pane => w.focus.pane === pane;
    return [
      {
        pane: NATIVE,
        terminal: null,
        mod: 'my-claude',
        tab: TAB,
        focused: named(NATIVE),
        zoomed: w.native.zoomed,
      },
      ...(bOpen()
        ? [
            {
              pane: SECOND,
              terminal: null,
              mod: 'my-claude',
              tab: TAB,
              focused: named(SECOND),
              zoomed: w.second.zoomed,
            },
          ]
        : []),
      {
        pane: 'q1',
        terminal: 'tq',
        tab: 'tab2',
        focused: named('q1'),
        zoomed: false,
      },
      ...w.others
        .filter(o => at >= o.listAt)
        .map(o => ({
          pane: o.pane,
          terminal: o.address,
          tab: 'tab3',
          focused: false,
          zoomed: false,
        })),
      ...w.terms
        .filter(x => alive(x, at) && at >= x.paneAt && !missed(x, at))
        .map(x => ({
          pane: x.pane,
          terminal: x.address,
          tab: x.tab,
          focused: named(x.pane),
          zoomed: x.zoomed,
        })),
    ];
  };
  const focused = () => {
    sync();
    return {
      space: 's1',
      shown: null,
      agent: null,
      cwd: null,
      selection: null,
      ...w.focus,
    };
  };

  // -- the daemon ---------------------------------------------------------------------
  // Its note of where the conversation goes, in its log once for a stop: after
  // Claude Code's own end, or before the answer that says it still runs (bridge.py
  // `put_down`). A line of the log arrives a moment after it was written, in the
  // order it was written: behind the line of the start before. (The world wrote no
  // such line. Seed 1372: "Continue here" and, in the same tenth of a second,
  // Enter on a command for the terminal: the start's line arrived after the pane
  // had heard the stop's answer, and the pane showed a conversation that was
  // nowhere as one that runs here.)
  const noted = stopping => {
    if (stopping.noted) return;
    stopping.noted = true;
    w.note = 'terminal';
    w.lines.push({
      at: now() + GRAIN,
      d: { type: 'handed_off', to: 'terminal', session_id: id },
    });
  };
  const stop = () => {
    w.stops += 1;
    if (!w.stopping) {
      // (p26b: a daemon with no Claude Code to end is gone at once, bridge.py `stop`:
      // `gone: not self.running()`. This one took its time over nothing, and one stop
      // in five was answered "still running here" of a Claude Code that was not.)
      const runs = w.here || Boolean(w.starting);
      const drawn = typeof stopMs === 'function' ? stopMs(w.stops) : stopMs;
      const ms = runs ? drawn : 0;
      const stopping = { at: now() + ms };
      stopping.gone = new Promise(resolve => {
        stopping.finish = () => {
          w.stopping = null;
          w.here = false;
          noted(stopping);
          w.m.side.daemon = 'dead';
          resolve(GONE);
        };
      });
      w.stopping = stopping;
      // (Told to end while a start was under way: that start comes to nothing, and
      // whoever waits for it is told to come again. bridge.py `start`, `starts`.)
      if (w.starting) {
        const abandoned = w.starting;
        w.starting = null;
        abandoned.done({ ok: false, error: GOING });
      }
      if (ms <= 0) stopping.finish();
      else if (refuses(w.stops)) {
        noted(stopping);
        return {
          ok: true,
          gone: false,
          session_id: id,
          handed_off: 'terminal',
        };
      }
      return stopping.gone;
    }
    // (A second stop while the first is under way is answered when Claude Code is gone.)
    return w.stopping.gone;
  };
  // A start of Claude Code here is asked for (`how`: by a new daemon, 'ensure', or of
  // one that lives, 'restart'). Beside a Claude Code that has the conversation open it
  // is refused: the daemon lives on with nothing started, and its log says where the
  // conversation is.
  // What a start comes to, at its end: Claude Code runs here, or the start is refused
  // beside a holder. What a living daemon answers the command that asked for it.
  const started = () => {
    sync();
    const holder = holders(now())[0];
    if (holder) {
      w.refused += 1;
      w.turned += 1;
      // (Whose asking the daemon refused: the pane whose asking is out now.)
      for (const pv of [w.m?.v, w.b?.v]) {
        const st = pv ? watches.get(pv) : null;
        if (st?.out > 0 && st.seq.length) st.seq.at(-1).refused = true;
      }
      w.note = 'terminal';
      w.lines.push({
        at: now() + GRAIN,
        d: {
          type: 'handed_off',
          to: 'terminal',
          session_id: id,
          pid: 4000 + (holder.n ?? 0),
        },
      });
      return { ok: false, error: elsewhere(4000 + (holder.n ?? 0)) };
    }
    w.starts += 1;
    w.turned = 0;
    w.here = true;
    w.note = null;
    // (Its log says so: until then a pane that asked a living daemon knows nothing.)
    w.lines.push({
      at: now() + GRAIN,
      d: { type: 'spawn', argv: ['--resume', id], cwd: '/w', resume: id },
    });
    return { ok: true };
  };
  const start = by => {
    sync();
    w.m.side.daemon = 'live';
    const ms = takes((w.begun += 1));
    // (A start that takes no time is over in the tick it was asked, as it always was
    // in this world.)
    if (ms <= 0 && !w.starting) {
      const said = started();
      return by === 'ensure' ? START : said;
    }
    // A start under way. Told to start again meanwhile, the daemon ends the Claude
    // Code it was starting and starts over (bridge.py `start_over`): the one start
    // takes that much longer.
    const starting = w.starting ?? {};
    if (!w.starting) {
      starting.up = new Promise(resolve => {
        starting.done = resolve;
      });
      starting.finish = () => {
        w.starting = null;
        starting.done(started());
      };
      w.starting = starting;
    }
    starting.at = now() + ms;
    return by === 'ensure' ? START : starting.up;
  };
  // What a daemon answers to a word that needs Claude Code here (bridge.py `starts`):
  // being stopped, to come again; with Claude Code gone, it is started for it, or the
  // start is refused.
  const taken = () => {
    if (w.stopping) return { ok: false, error: GOING };
    // (A word that comes while a start is under way waits for that start, and is
    // taken by the Claude Code it brought or refused as the start was: bridge.py
    // `starts`, under the one lock every start takes.)
    if (w.starting)
      return w.starting.up.then(said =>
        said.ok === false ? said : { ok: true }
      );
    return w.here ? { ok: true } : start('restart');
  };
  // (p26) The ssh link: 'up'; 'before': what is asked of the far side never arrives and
  // is never answered; 'after': it arrives, is done there, and the answer is lost.
  w.link = 'up';
  // `w.lose`: { <name>: 'before' | 'after' }, for the next call of that name alone.
  // A command for the daemon that is lost never answers (the session's deadline ends
  // it); a one-shot command of the bridge's fails (ssh says so).
  w.lose = {};
  const DOWN = 'ssh: connect to host far port 22: Connection timed out';
  const linked =
    (f, name, verb = false) =>
    arg => {
      const how = w.lose[name] ?? w.link;
      delete w.lose[name];
      if (how !== 'up') w.marks.add(`${name}-${how}`);
      const lost = () => {
        if (verb) throw new Error(DOWN);
        return LOST;
      };
      if (how === 'before') return lost();
      const reply = typeof f === 'function' ? f(arg) : f;
      // (A message the daemon took, whose answer never came: the pane cannot know.)
      if (how === 'after' && name === 'user' && w.told.length)
        w.told.at(-1).heard = false;
      return how === 'after' ? lost() : reply;
    };
  // (p26) A pane of a module that is loaded no more: its calls never answer (LOG.md:
  // the app cancels a mod's pending calls when the mod is saved).
  const dead = new WeakSet();
  const mortal = pv => {
    const s = pv.session;
    const guard = s.guard.bind(s);
    s.guard = (p, ms, what) =>
      guard(
        new Promise((resolve, reject) =>
          Promise.resolve(p).then(
            x => void (dead.has(pv) || resolve(x)),
            e => void (dead.has(pv) || reject(e))
          )
        ),
        ms,
        what
      );
  };
  const farOf = () => ({
    hc: args => {
      if (args[0] !== 'keys' && args[0] !== 'send') return undefined;
      sync();
      const at = now();
      const [verb, address, ...pressed] = args;
      const term = w.terms.find(x => x.address === address) ?? null;
      const other = w.others.find(o => o.address === address) ?? null;
      w.typed.push({
        at,
        verb,
        address,
        keys: pressed,
        text: spelled(pressed),
        term,
        other,
        live: term ? alive(term, at) && at >= term.listAt : Boolean(other),
        idle: term ? statusOf(term, at) === 'idle' : other?.status === 'idle',
        here: w.here,
        zoomed: term?.zoomed ?? null,
      });
      return keys?.(args) ?? { code: 0, stdout: '', stderr: '' };
    },
    ops: {
      stop: linked(stop, 'stop'),
      restart: linked(() => {
        if (w.stopping) return { ok: false, error: GOING };
        // (The way back's own: it asks `status` first, in the same moment. Told to
        // start while it is starting, the daemon ends that Claude Code and starts
        // over: nobody asks that of it unless he pressed for it.)
        if (w.starting && !w.acting && now() === w.ranAt)
          flag(
            'twice',
            'the daemon was told to start Claude Code while it was starting it: it ends that one and starts again'
          );
        return start('restart');
      }, 'restart'),
      user: linked(cmd => {
        const reply = taken();
        const told = { text: cmd.text, ok: reply.ok !== false };
        w.told.push(told);
        // (Answered at the end of a start that is under way: taken, or refused.)
        if (typeof reply?.then === 'function')
          return reply.then(said => {
            told.ok = said.ok !== false;
            return said;
          });
        return reply;
      }, 'user'),
      // (bridge.py `meta`: `claude_pid` where its Claude Code runs, `handed_off`, and
      // how it stands, `state`: "starting" from the start's first moment, before
      // there is a process to name; `stopping` while it is being ended.)
      status: linked(() => {
        w.ranAt = now();
        return {
          ok: true,
          meta: {
            session_id: id,
            claude_pid: w.here ? 4242 : null,
            state: w.starting ? 'starting' : w.here ? 'idle' : 'stopped',
            handed_off: w.note,
            stopping: Boolean(w.stopping),
          },
        };
      }, 'runs'),
      ...how.far?.ops,
    },
    bridge: {
      status: linked(
        () => ({
          alive: w.m.side.daemon !== 'dead',
          log: true,
          meta: { session_id: id, ...(w.note ? { handed_off: w.note } : {}) },
          start: how.start ?? { cwd: '/w' },
        }),
        'status',
        true
      ),
      // (Beside a daemon that is starting nothing is started: bridge.py `cmd_ensure`.)
      ensure: linked(
        () => (w.starting ? STARTING : start('ensure')),
        'ensure',
        true
      ),
      handed: linked({ ok: true }, 'handed', true),
      ...how.far?.bridge,
    },
  });
  // The app's own folder, for every pane of this world: the mod's files are in it,
  // and what the mod keeps (asked for before the first pane is made: a pane joins
  // what is kept when it starts). A Mac of the tests makes a folder of its own for
  // each pane it is asked for: the world's is named again once the pane stands.
  const kept = keeps ? storage() : null;
  const home = kept ? kept.app.root : null;
  if (kept) {
    t.after(() => kept.end());
    for (const name of ['send.py', 'bridge.py', 'tail.py', 'builtins.py'])
      globalThis.__disk.files.set(`${home}/mods/my-claude/${name}`, 'pass');
  }
  // (p26b) What the far side answers later, by the world's clock (`due`).
  const later = (ms, value) =>
    new Promise(resolve => {
      w.timers.push({ at: now() + ms, done: () => resolve(value) });
    });
  // (p26b) The link, beneath EVERY call to Claude's machine: `exec` itself answers
  // where ssh would (`AT_ONCE`), for a daemon's command, a one-shot command of the
  // bridge's and the reading of the program's commands alike. (A read of the log is
  // never answered in this world: its lines arrive by `due`.)
  const calls = args => {
    if (args[3] === 'scan') return { kind: 'scan', name: 'scan' };
    if (args.includes('-S')) {
      if (args.includes('--wait')) return { kind: 'tail', name: 'tail' };
      let op = '?';
      try {
        op = JSON.parse(Buffer.from(args[5], 'base64').toString()).op ?? '?';
      } catch {
        // (A command that came as a file: by no name.)
      }
      return { kind: 'op', name: op === 'status' ? 'runs' : op };
    }
    if (String(args[3] ?? '').endsWith('.py'))
      return { kind: 'verb', name: args[4] };
    return { kind: 'other', name: 'other' };
  };
  const ssh = words => ({ code: 255, stdout: '', stderr: `${words}\n` });
  const wire = () => {
    const far = globalThis.__exec;
    const linkOver = (program, args, options) => {
      const { kind, name } = program === 'python3' ? calls(args) : {};
      if (!kind || kind === 'tail' || kind === 'other')
        return far(program, args, options);
      if (kind === 'scan') {
        w.scans += 1;
        if (w.link === 'refused') return Promise.resolve(ssh(SSH_REFUSED));
        if (w.link === 'unreachable')
          return Promise.reject(new Error(SSH_REFUSED));
        if (w.link !== 'up' || scan === 'hangs') return new Promise(() => {});
        if (scan === 'fails')
          return Promise.resolve({
            code: 1,
            stdout: '',
            stderr: "python3: can't find the program\n",
          });
        return later(scanMs, {
          code: 0,
          stdout: JSON.stringify(PROGRAM),
          stderr: '',
        });
      }
      const how = w.lose[name] ?? w.link;
      if (!AT_ONCE.has(how)) return far(program, args, options);
      delete w.lose[name];
      w.marks.add(`${name}-${how}`);
      if (how === 'hung') return new Promise(() => {});
      if (how === 'refused') return Promise.resolve(ssh(SSH_REFUSED));
      if (how === 'unreachable') return Promise.reject(new Error(SSH_REFUSED));
      // It arrives and is done there (or goes on being done). The connection dies
      // under it, and the call ends at once ('dropped'); or the daemon's socket
      // closes with no word when the daemon is through with it, and the sender
      // says so ('closed').
      const done = Promise.resolve(far(program, args, options));
      // (A message the daemon took, whose answer never came: the pane cannot know.)
      if (name === 'user' && w.told.length) w.told.at(-1).heard = false;
      if (how === 'dropped' || kind !== 'op') {
        done.catch(() => {});
        return Promise.resolve(ssh(SSH_DROPPED));
      }
      const said = {
        code: 0,
        stdout: JSON.stringify(SENDER_NO_ANSWER),
        stderr: '',
      };
      return done.then(
        () => said,
        () => said
      );
    };
    globalThis.__exec = (program, args, options) => {
      const answer = linkOver(program, args, options);
      // (A stop that is out: the pane that asked waits for its answer, or for the
      // call's own deadline, before it concludes anything. `stopOut`: since when.)
      if (program === 'python3' && calls(args).name === 'stop') {
        const mine = { at: now() };
        w.stopOut = mine;
        const over = () => {
          if (w.stopOut === mine) w.stopOut = null;
        };
        Promise.resolve(answer).then(over, over);
      }
      return answer;
    };
  };
  // (p26b) What a pane asks by itself for the conversation (builtins.js `back`: the
  // daemon's `status`, then the start), noted as it leaves the pane, and held: never
  // while its own asking is under way, and ever more rarely.
  const watches = new WeakMap(); // a pane's view → { name, out, seq, hurry, since, asked, line }
  const watchOf = (pv, name = 'A') => {
    if (!watches.has(pv))
      watches.set(pv, {
        name,
        out: 0,
        seq: [],
        hurry: false,
        since: null,
        asked: false,
        line: null,
      });
    return watches.get(pv);
  };
  const asking = pv => {
    const st = watchOf(pv);
    const at = now();
    w.asks.push({ at, pane: st.name });
    if (st.out > 0)
      flag(
        'twice',
        `pane ${st.name} asked the daemon whether Claude Code runs while its own asking before was still under way`
      );
    const before = st.seq.at(-1);
    if (before) {
      const k = st.seq.length;
      // (An hour at most after the daemon's own refusal of that asking; a minute
      // where it came to none: the link, or a start whose end the pane only reads
      // of in the log.)
      const most = before.refused ? 3600000 : 60000;
      const need = Math.min(RETAKE_MS * 2 ** (k - 1), most) - 1000;
      const gap = at - before.at;
      if (gap < need) {
        if (st.hurry && gap >= RETAKE_MS - 1000) st.hurry = false;
        else
          flag(
            'nag',
            `pane ${st.name} asked the daemon for the conversation ${gap / 1000} s after its asking before, the ${k + 1}th in a row: no sooner than ${need / 1000} s`
          );
      }
    }
    st.hurry = false;
    st.seq.push({ at, refused: false });
    st.asked = true;
  };
  const watched = (pv, name = 'A') => {
    const s = pv.session;
    const st = watchOf(pv, name);
    const out = promise => {
      st.out += 1;
      const over = () => {
        st.out -= 1;
      };
      Promise.resolve(promise).then(over, over);
      return promise;
    };
    const send = s.send.bind(s);
    s.send = (cmd, ms, told) => {
      if (cmd?.op !== 'status') return send(cmd, ms, told);
      asking(pv);
      return out(send(cmd, ms, told));
    };
    const wake = s.wakeHere.bind(s);
    // (His own "Continue here" is no asking of the pane's.)
    s.wakeHere = () => (w.acting ? wake() : out(wake()));
  };
  let m = await terminalPane(t, {
    id,
    far: farOf(),
    known: scan === 'read' ? PROGRAM : null,
  });
  if (home) globalThis.__appHome = home;
  wire();
  w.m = m;
  let { v, cx, c } = m;
  // (Claude Code said which version it is: the pane asks for that one's commands.)
  if (scan !== 'read') v.session.state.session.version = PROGRAM.version;
  mortal(v);
  watched(v);
  // (Looked at only where it is drawn: its tab is the one shown, and no terminal
  // fills the tab. main.js `looking` goes by the pane's last frame.)
  const looking = () =>
    w.looked &&
    w.focus.tab === TAB &&
    !w.terms.some(x => alive(x) && x.zoomed && x.tab === TAB);
  v.looking = looking;
  // (p26) A second pane on the slot, where the walk makes one: { v, cx }.
  w.b = null;

  // -- the app ------------------------------------------------------------------------
  list('__terminals', terminals);
  list('__panes', panes);
  list('__focused', focused);
  t.after(() => {
    globalThis.__focused = undefined;
  });
  const paneNamed = pane =>
    pane === NATIVE
      ? w.native
      : pane === SECOND
        ? bOpen()
          ? w.second
          : null
        : (w.terms.find(x => x.pane === pane && alive(x)) ?? null);
  const runs = (name, args) => {
    sync();
    const at = now();
    if (name === 'terminal.open') {
      const n = w.terms.length + 1;
      const made = plan(n) ?? {};
      // (With the keyboard in a layout's terminal block the open fails, ref/AGENTS.md;
      // and so does one the plan says fails: an invalid folder, say.)
      if (w.focus.pane === null || made.listMs === null) {
        w.failed += 1;
        w.terms.push({
          n,
          failed: true,
          argv: args.argv,
          openedAt: at,
          beside: w.focus.pane,
          tab: w.focus.tab,
          ended: at,
          endAt: at,
          lines: w.entered.splice(0),
          doors: w.doors.splice(0),
        });
        return null;
      }
      const split = paneNamed(w.focus.pane);
      const zoomed = Boolean(carries && split?.zoomed);
      if (split?.zoomed) split.zoomed = false;
      // (Listed as live no sooner than its program runs.)
      const startMs = made.startMs ?? 0;
      const listAt = at + Math.max(made.listMs ?? 0, startMs);
      const x = {
        n,
        address: `t${n}`,
        pane: `p${n}`,
        argv: args.argv,
        folder: args.folder,
        openedAt: at,
        heldAt: at + startMs,
        listAt,
        paneAt: listAt + (made.paneMs ?? 0),
        idleAt:
          made.promptMs === null ? Infinity : at + (made.promptMs ?? 1000),
        endAt: made.livesMs == null ? Infinity : at + made.livesMs,
        ended: null,
        before: made.before,
        listedAs: made.listedAs?.(args.argv) ?? null,
        beside: w.focus.pane,
        tab: w.focus.tab,
        zoomed,
        // (The lines he pressed Enter on since the terminal before: one of them is this one's.)
        lines: w.entered.splice(0),
        doors: w.doors.splice(0),
      };
      w.terms.push(x);
      if (made.stranger)
        w.others.push({
          address: `x${n}`,
          pane: `px${n}`,
          argv: made.stranger.argv,
          status: made.stranger.status,
          listAt: at + (made.stranger.afterMs ?? 0),
          old: false,
          openedAt: at,
          endAt: Infinity,
          ended: null,
        });
      // (The new pane has the keyboard: seen live.)
      w.focus = { pane: x.pane, tab: x.tab, terminal: x.address };
      return null;
    }
    if (name === 'pane.zoom') {
      const pane = paneNamed(args?.pane);
      if (!pane) return null;
      const on = !pane.zoomed;
      if (on)
        for (const each of [w.native, w.second, ...w.terms])
          each.zoomed = false;
      pane.zoomed = on;
      // (Shown alone, it is its tab's focused pane; the tab is not selected for it.
      // Shown with the others again, the keyboard stays where it is.)
      const tab = pane === w.native ? TAB : pane.tab;
      if (on && w.focus.tab === tab)
        w.focus = {
          pane: args.pane,
          tab,
          terminal: pane === w.native ? null : pane.address,
        };
      return null;
    }
    if (name === 'pane.focus')
      w.focusing.push({ at: at + focusMs, pane: args?.pane });
    return null;
  };
  globalThis.__runs = runs;
  // (p26) What a pane that starts learns of the slot: the conversation, the program's
  // commands as read, and where the conversation is (the log's last word of it, or the
  // slot's own: transport.js `inTerminal`).
  const learns = (pv, pcx) => {
    if (id) pv.session.state.session.id = id;
    const of = builtinsOf(pv);
    pv.session.state.session.version = PROGRAM.version;
    // (Handed to it as read only in a world that says so: `scan`. Else it asks.)
    if (scan === 'read') {
      of.commands = scanned(PROGRAM);
      of.askedFor = PROGRAM.version;
      of.known = true;
    }
    if (!id || w.note !== 'terminal') return;
    const d = { type: 'handed_off', to: 'terminal', session_id: id };
    // (With the link down it reads nothing: the log's word comes when the link does.)
    if (w.link === 'up') logged(pv, pcx, 'b', d);
    else w.lines.push({ at: now(), d });
  };

  // What has come due by the clock: a stop is answered, a `pane.focus` lands, a line of
  // the daemon's log arrives.
  const due = () => {
    sync();
    const at = now();
    if (w.stopping && at >= w.stopping.at) w.stopping.finish();
    if (w.starting && at >= w.starting.at) w.starting.finish();
    for (const timer of w.timers.filter(each => at >= each.at)) {
      w.timers.splice(w.timers.indexOf(timer), 1);
      timer.done();
    }
    // (He takes the conversation in a terminal of his own, which the app does not
    // list, once nothing has had it for five seconds: a person, not a race with the
    // terminal the pane asks for in the moments after Claude Code ended here (up to
    // three looks for the keyboard). And not once a pane has told him to press Enter
    // "again in a moment", until the conversation has come to be somewhere since: he
    // does as he was told, and does not take it elsewhere in between. (The door goes
    // on by memory for a conversation whose stop was answered early, builtins.js
    // `bare`, until the way back has asked the daemon; nothing the pane can ask
    // before that says that a Claude Code elsewhere took it meanwhile: left, known,
    // in the ledger.)
    const free =
      Boolean(id) &&
      w.note === 'terminal' &&
      !w.here &&
      !w.starting &&
      !w.stopping &&
      !holders(at).length &&
      !w.terms.some(x => alive(x, at) && has(x));
    if (!free) w.freeAt = null;
    else w.freeAt ??= at;
    const told = [v, w.b?.v].some(
      pv =>
        pv &&
        !pv.session.closed &&
        /again in a moment/.test(pv.error ?? pv.composer.error ?? '')
    );
    const somewhere = !free;
    if (told && !w.toldBefore) w.promised = true;
    else if (somewhere && !w.somewhereBefore) w.promised = false;
    w.toldBefore = told;
    w.somewhereBefore = somewhere;
    if (
      w.taking &&
      w.freeAt !== null &&
      at - w.freeAt >= 5000 &&
      !told &&
      !w.promised
    ) {
      w.taking = false;
      w.holder();
    }
    for (const ask of w.focusing.filter(f => at >= f.at)) {
      w.focusing.splice(w.focusing.indexOf(ask), 1);
      const pane = paneNamed(ask.pane);
      if (pane)
        w.focus = {
          pane: ask.pane,
          tab: pane === w.native ? TAB : pane.tab,
          terminal: pane === w.native ? null : pane.address,
        };
    }
    // (The log is read over the link: with it down no line arrives, and every line
    // written meanwhile arrives when it is up again.)
    for (const line of w.link === 'up' ? w.lines.filter(l => at >= l.at) : []) {
      w.lines.splice(w.lines.indexOf(line), 1);
      logged(v, cx, 'b', line.d);
      if (w.b && !w.b.v.session.closed) logged(w.b.v, w.b.cx, 'b', line.d);
    }
  };

  // -- what a person sees -------------------------------------------------------------
  const said = () => m.line();
  const box = () => c.text();
  // Whether the pane is hidden: a terminal fills its tab, or he is in another tab.
  const covered = () =>
    w.terms.some(x => alive(x) && x.zoomed && x.tab === TAB);
  const away = () => w.focus.tab !== TAB || w.focus.pane === null;
  const lives = () => w.terms.filter(x => alive(x));
  const newest = () => lives().at(-1) ?? null;

  // -- the oracle: what a person holds, by the world alone ------------------------------
  const flag = (name, what) => {
    if (!w.flags.some(f => f.name === name))
      w.flags.push({ name, what, step: w.step });
  };
  const seen = { typed: 0, clip: cx.clipboard, box: '', put: null, view: '' };
  const check = (where, own = false) => {
    sync();
    const at = now();
    // (For reading a seed, TERM25_TRACE=2: every change of what he sees.)
    if (process.env.TERM25_TRACE === '2') {
      const view = `box ${JSON.stringify(box())}, line ${JSON.stringify(said())}, terminals ${lives()
        .map(x => `${x.address}${x.zoomed ? ' alone' : ''}`)
        .join(' ')}, here ${w.here}, typed ${w.typed.length}`;
      if (view !== seen.view) console.log(`    ${where}: ${view}`);
      seen.view = view;
    }
    // Never two Claude Codes with the conversation.
    const with_ = holders(at).length + (w.here ? 1 : 0);
    if (with_ > 1)
      flag(
        'two',
        `${where}: ${with_} Claude Codes have the conversation (here: ${w.here}, terminals: ${holders(at).map(x => x.address)})`
      );
    // The terminal opens beside the pane he pressed Enter in (the first, where the
    // walk has one pane).
    for (const x of w.terms)
      if (!(x.doors?.length ? x.doors : [NATIVE]).includes(x.beside))
        flag(
          'elsewhere',
          `${where}: terminal ${x.n} was asked for with the keyboard in ${x.beside ?? 'a terminal block'}`
        );
    // His line: typed once for an Enter, whole, with no Enter, into the live idle
    // terminal that was opened for it, and never once the conversation is here again.
    for (const k of w.typed.slice(seen.typed)) {
      if (k.verb !== 'keys')
        flag('submitted', `${where}: hc ${k.verb} pastes and presses Enter`);
      if (k.keys.some(key => /enter|return|ctrl|tab|\n|\r/i.test(key)))
        flag('submitted', `${where}: a key that submits (${k.keys.join(' ')})`);
      if (!k.live || !k.idle)
        flag(
          'typed',
          `${where}: keys into ${k.address}, which is ${k.live ? 'not at its prompt' : 'not there'}`
        );
      // (Of a conversation: with none yet, a message of his starts a new one here,
      // and the terminal's plain Claude Code has another.)
      if (k.here && id)
        flag('late', `${where}: typed with the conversation here again`);
      if (k.other?.old)
        flag(
          'wrong',
          `${where}: typed into ${k.address}, listed before he pressed Enter`
        );
      if (id && k.live && !picksUp((k.term ?? k.other).argv, id))
        flag(
          'wrong',
          `${where}: typed into ${k.address}, which has another conversation`
        );
      // (One nobody here asked for: only where the one asked for never was in the list
      // before, and nothing the app says tells the two apart.)
      const asked = w.terms.at(-1);
      if (k.other && asked && !asked.failed && k.at >= asked.listAt)
        flag(
          'wrong',
          `${where}: typed into ${k.address} (${k.other.argv.join(' ')}) with the terminal asked for in the list`
        );
      const lines = (k.term ?? asked)?.lines ?? [];
      if (!lines.some(line => line.text === k.text))
        flag(
          'typed',
          `${where}: typed ${JSON.stringify(k.text)}, his lines were ${JSON.stringify(lines.map(l => l.text))}`
        );
      if (k.term) {
        k.term.typings = (k.term.typings ?? 0) + 1;
        if (k.term.typings > 1)
          flag(
            'typed',
            `${where}: typed ${k.term.typings} times into ${k.address}`
          );
        // Typed into, the terminal fills the tab, unless he showed both panes himself
        // (its pane in the list for two seconds by then: the pane had its time).
        if (
          !k.zoomed &&
          at - k.term.paneAt >= 2000 &&
          w.unzoomed < k.term.openedAt
        )
          flag(
            'beside',
            `${where}: the line was typed into ${k.address} with the terminal not shown alone`
          );
      }
    }
    seen.typed = w.typed.length;
    if (w.typed.length > w.terms.length + w.others.length)
      flag(
        'typed',
        `${where}: ${w.typed.length} typings for ${w.terms.length} terminals`
      );
    // His clipboard is written only where a terminal is there to type into.
    if (cx.clipboard !== seen.clip) {
      const there = lives().some(x =>
        x.lines.some(line => line.text === cx.clipboard)
      );
      if (!there)
        flag(
          'clip',
          `${where}: the clipboard was written (${JSON.stringify(cx.clipboard)}) with no terminal there for it`
        );
      seen.clip = cx.clipboard;
    }
    // Nothing but his own act changes words that stand in the box. One thing may come
    // to stand ABOVE them, on lines of its own, with his words whole under it: a
    // message of his that the daemon did not take (the box's one rule for words that
    // come back, composer.js `above`), and then the pane says that it was not sent.
    // (A message refused while Claude Code was ending here, and a line the door
    // refused meanwhile: both are his, the message above the line.)
    if (!own && seen.box.trim() && box() !== seen.box) {
      const now = box();
      const above = now.endsWith(`\n${seen.box}`)
        ? now.slice(0, -seen.box.length - 1).split('\n')
        : null;
      const owed = text =>
        w.words.filter(word => word === text).length -
        w.told.filter(m => m.ok && m.heard !== false && m.text === text)
          .length;
      const back =
        above !== null &&
        above.every(
          line => owed(line) >= now.split('\n').filter(l => l === line).length
        );
      if (!back)
        flag(
          'over',
          `${where}: the box held ${JSON.stringify(seen.box)}, now ${JSON.stringify(now)}`
        );
      else if (!/Not sent/.test(`${c.error ?? ''} ${v.error ?? ''}`))
        flag(
          'over',
          `${where}: ${JSON.stringify(above.join(' / '))} came back above ${JSON.stringify(seen.box)} and nothing says that it was not sent (line: ${JSON.stringify(said())})`
        );
    }
    // A line the pane put into the box does not open the "/" list over what says why.
    if (!own && box() !== seen.box) seen.put = box();
    if (seen.put !== null && box() !== seen.put) seen.put = null;
    if (seen.put !== null && said() && c.menu())
      flag(
        'list',
        `${where}: the "/" list is open over the line (${JSON.stringify(said())})`
      );
    seen.box = box();
    // (p26b) What the pane says of a stop is so, when it says it: "could not be
    // stopped" is the daemon's refusal, and Claude Code runs here as before; "is
    // still running here" likewise. (Said of a stop that had arrived, its answer lost
    // or never given, the conversation was nowhere under a sentence that said "here".)
    for (const pv of [v, w.b?.v])
      if (pv && !pv.session.closed) {
        const st = watchOf(pv);
        const line = pv.error ?? pv.composer.error ?? null;
        if (line !== st.line) {
          st.line = line;
          if (
            /Claude Code (could not be stopped here|is still running here)/.test(
              line ?? ''
            ) &&
            !w.here
          )
            flag(
              'untrue',
              `${where}: pane ${st.name} says ${JSON.stringify(line)}, and no Claude Code runs here (stops ${w.stops}, lost ${[...w.marks].join(' ')})`
            );
          // What a pane that opened says of a line that "waited to be typed in a
          // terminal": never of one that WAS typed (it stayed kept beside the draft
          // after its typing), and where the box holds nothing else the line stands
          // in it as he typed it, for his Enter to run: not as a paste's token,
          // which Enter says to Claude as words.
          const waited =
            /waited to be typed in a terminal: (.*)\. Look there before you run it again/.exec(
              line ?? ''
            );
          if (waited) {
            const open = w.his.filter(
              each => each.text !== null && each.fate !== 'typed'
            );
            if (
              w.his.some(
                each =>
                  each.fate === 'typed' &&
                  waited[1].includes(each.text) &&
                  !open.some(other => other.text === each.text)
              )
            )
              flag(
                'ghost',
                `${where}: pane ${st.name} says ${JSON.stringify(line)} of a line that was typed into its terminal`
              );
            if (
              /^Back in the box/.test(line) &&
              /^\[Pasted text #\d+[^\]]*\]$/.test(pv.composer.text().trim()) &&
              open.some(each => waited[1].includes(each.text))
            )
              flag(
                'token',
                `${where}: his line came back as a paste's token (${JSON.stringify(pv.composer.text())}) under ${JSON.stringify(line)}: Enter says it to Claude as words`
              );
          }
        }
        // (p26b) "In a terminal", none with the conversation in the app's list, the
        // pane looked at, the link up, nothing under way: it asks the daemon, within
        // its own twenty seconds (and has asked nothing since the conversation was
        // last here or in the list: later askings are the ever rarer ones).
        const listed = terminals().some(term => picksUp(term.argv, id));
        const asked = w.terms.at(-1);
        if (w.here || listed) {
          st.asked = false;
          st.since = null;
          st.seq.length = 0;
        } else {
          const quiet =
            Boolean(id) &&
            pv.session.handedOff &&
            looking() &&
            w.link === 'up' &&
            !w.stopping &&
            !w.starting &&
            !(w.stopOut && at - w.stopOut.at < 37000) &&
            !(asked && at - asked.openedAt < 21000);
          if (!quiet) st.since = null;
          else st.since ??= at;
          if (st.since !== null && !st.asked && at - st.since > SLOW_MS)
            flag(
              'slow',
              `${where}: pane ${st.name} has said "in a terminal" for ${(at - st.since) / 1000} s with none listed, looked at, the link up, and has not asked the daemon for the conversation`
            );
        }
      }
    // Every line he entered for a terminal comes to an end he can see: typed there
    // (once: `typed`, above), or in the box again, or said in a sentence of the
    // pane's that names it. Looked at from his Enter on, whenever anything changed;
    // one that has come to none when the walk is over is lost (`ends`).
    for (const line of w.his) {
      if (line.fate) continue;
      const key =
        line.text === null
          ? null
          : w.typed.find(
              k => !k.for && k.text === line.text && k.at >= line.at
            );
      if (key) {
        key.for = line;
        line.fate = 'typed';
      } else if (box().includes(line.box) || w.bBox().includes(line.box))
        line.fate = 'box';
      // (The pane says where it is, and the end of the walk looks there: `ends`.)
      else if (/Your line is kept: ↑ in an empty box brings it back/.test(`${said() ?? ''} ${w.bSaid() ?? ''}`))
        line.up = true;
      else if (
        line.text !== null &&
        `${said() ?? ''} ${w.bSaid() ?? ''}`.includes(line.text)
      )
        line.fate = 'said';
    }
    // The zoom, whenever a terminal of this pane is live. With his line typed into it
    // the terminal fills the tab for as long as it lives, unless he showed both panes
    // himself; and where the pane says that the line was NOT typed ("Type it there
    // yourself"), the pane that says so is not hidden behind the terminal.
    for (const x of w.terms) {
      if (!alive(x, at) || x.tab !== TAB) continue;
      if (
        (x.typings ?? 0) > 0 &&
        !x.zoomed &&
        at - x.paneAt >= 2000 &&
        w.unzoomed < x.openedAt
      )
        flag(
          'beside',
          `${where}: his line is typed into ${x.address}, and the terminal is not shown alone any more`
        );
      if (x.zoomed && /Type it there yourself/.test(said() ?? ''))
        flag(
          'hidden',
          `${where}: the pane says ${JSON.stringify(said())} behind ${x.address}, which fills the tab`
        );
    }
  };
  // A line he presses Enter on for a terminal. `text`: what stands in the terminal's
  // prompt for it (null: nothing can, a paste folded in it).
  const entering = (inBox, text) => {
    w.his.push({ box: inBox, text, at: now(), fate: null });
    if (text !== null) w.entered.push({ text, at: now() });
  };

  Object.assign(w, {
    said,
    box,
    covered,
    away,
    alive,
    lives,
    flag,
    check,
    due,
    // Time passes, a tenth of a second at a time.
    async passes(ms, where = 'time') {
      for (let left = ms; left > 0; left -= GRAIN) {
        cx.elapse(Math.min(GRAIN, left));
        if (w.b && !w.b.v.session.closed) w.b.cx.elapse(0);
        due();
        await settled(6);
        check(where);
      }
      await settled();
      check(where);
    },
    seconds: n => w.passes(1000 * n),
    // Everything started has gone as far as it can without the clock.
    async over(where = 'act', own = false) {
      due();
      await m.over();
      due();
      await settled();
      check(where, own);
    },
    // He copies something of his own.
    copy(text) {
      cx.clipboard = text;
      seen.clip = text;
    },
    // He clicks into the pane (where he can see it).
    home() {
      if (covered()) return false;
      w.focus = { pane: NATIVE, tab: TAB, terminal: null };
      // (One keyboard: the second pane's box may have had it.)
      if (bOpen()) c.input.focus();
      return true;
    },
    // He goes to another tab; he clicks a terminal block of the layout.
    goTab() {
      w.focus = { pane: 'q1', tab: 'tab2', terminal: 'tq' };
    },
    block() {
      w.focus = { pane: null, tab: TAB, terminal: 'tb' };
    },
    // He zooms the native pane (the app's own key), where it is the one he is in.
    zoomNative() {
      if (covered() || away()) return;
      w.native.zoomed = !w.native.zoomed;
    },
    // He shows both panes again where a terminal fills the tab.
    unzoom() {
      const x = w.terms.find(each => alive(each) && each.zoomed);
      if (!x) return;
      x.zoomed = false;
      w.unzoomed = now();
    },
    // Letters typed in the box, where he can: the pane is not hidden.
    type(text) {
      if (!w.home()) return false;
      m.type(text);
      seen.box = box();
      seen.put = seen.put === box() ? seen.put : null;
      return true;
    },
    wipe() {
      if (!w.home()) return false;
      m.put('');
      seen.box = box();
      return true;
    },
    // A long paste lands behind what the box holds.
    async paste(text = LONG) {
      if (!w.home()) return false;
      await m.paste(text);
      await m.answer('');
      await m.over();
      seen.clip = cx.clipboard;
      seen.box = box();
      return true;
    },
    // Enter in the box. What he sees of it is judged here too: a paste folded in the
    // box he pressed Enter on went out or is still behind its token; an Enter on words
    // did something, or the pane says why not.
    async enter() {
      if (!w.home()) return false;
      const before = box();
      if (before.startsWith('/')) {
        w.doors.push(NATIVE);
        watchOf(v).hurry = true;
      }
      const folded =
        pasteTokens(before).length > 0 && !deadTokens(before, c.pastes).length;
      const asked = m.side.asked.length + m.app.length + m.hc().length;
      w.acting += 1;
      try {
        await m.enter();
        await w.over('Enter', true);
      } finally {
        w.acting -= 1;
      }
      const after = box();
      if (folded) {
        const out = m.side.asked.some(a =>
          JSON.stringify(a).includes('log line 13')
        );
        const held =
          pasteTokens(after).length > 0 && !deadTokens(after, c.pastes).length;
        if (!out && !held)
          flag(
            'paste',
            `Enter on ${JSON.stringify(before)}: the pasted text is gone (box ${JSON.stringify(after)}, line ${JSON.stringify(said())})`
          );
      }
      const did = m.side.asked.length + m.app.length + m.hc().length > asked;
      if (
        before.trim() &&
        !did &&
        after.trimEnd() === before.trimEnd() &&
        !said() &&
        !c.menu()
      )
        flag(
          'silent',
          `Enter on ${JSON.stringify(before)}: nothing happened and nothing is said`
        );
      if (said() && c.menu()?.kind === 'slash')
        flag(
          'list',
          `Enter on ${JSON.stringify(before)}: the "/" list is open over the line (${JSON.stringify(said())})`
        );
      seen.put = said() && after ? after : null;
      seen.box = after;
      return true;
    },
    // A whole line of his, and Enter. `line`: what stands in a terminal's prompt for it
    // (null: nothing, as for plain /terminal and for words to Claude).
    async line(text, line = null) {
      if (!w.wipe()) return false;
      m.type(text);
      seen.box = box();
      if (line !== null) entering(text, line);
      else if (!text.startsWith('/')) w.words.push(text);
      return w.enter();
    },
    entering,
    // "Continue here", where the pane shows it.
    async continueHere() {
      if (covered() || away() || !v.session.handedOff) return false;
      w.acting += 1;
      try {
        v.attempt('Could not start', () => v.session.wakeHere(), cx);
        await w.over('Continue here');
      } finally {
        w.acting -= 1;
      }
      return true;
    },
    // The newest terminal's Claude Code is at its prompt now; it ends now; all end.
    prompt() {
      const x = newest();
      if (x) x.idleAt = Math.min(x.idleAt, now());
    },
    end(x = newest()) {
      if (!x || !alive(x)) return;
      x.endAt = now();
      sync();
    },
    endAll() {
      for (const x of lives()) w.end(x);
      w.others = w.others.filter(o => o.old);
    },
    // The app's lists miss their terminals for so long.
    miss(ms) {
      w.missFrom = now();
      w.missUntil = now() + ms;
    },
    // A stop that waits for this is answered.
    release() {
      w.stopping?.finish();
    },
    // (p26) The mod is loaded anew: the pane closes, its calls never answer, and a new
    // module instance's pane opens over the same slot. (One module here: the record of
    // a closed pane is none, builtins.js `handOverOf`, which is what a new module knows.)
    async reload() {
      const old = m;
      const daemon = old.side.daemon;
      const slot = old.v.session.slot;
      // (Every pane of the mod is loaded anew, the second one too: left open, it kept
      // the slot, and the first came back on another.)
      const both = bOpen();
      dead.add(old.v);
      old.v.close(old.cx).catch(() => {});
      if (both) {
        dead.add(w.b.v);
        w.b.v.close(w.b.cx).catch(() => {});
        w.b = null;
      }
      await settled();
      // (A new pane reads the log from its start: what was on its way to the old one
      // is in what it learns, `learns`.)
      w.lines.length = 0;
      m = await terminalPane(t, {
        id,
        far: { ...farOf(), daemon },
        pane: { slot },
        known: scan === 'read' ? PROGRAM : null,
      });
      if (home) globalThis.__appHome = home;
      wire();
      w.m = m;
      ({ v, cx, c } = m);
      mortal(v);
      watched(v);
      v.looking = looking;
      list('__terminals', terminals);
      list('__panes', panes);
      list('__focused', focused);
      globalThis.__runs = runs;
      learns(v, cx);
      w.reloads = (w.reloads ?? 0) + 1;
      seen.clip = cx.clipboard;
      seen.box = box();
      seen.put = null;
      await settled();
      if (both) await w.second();
    },
    // (p26) A second pane on the slot, beside the first in its tab.
    async second() {
      if (w.b && !w.b.v.session.closed) return false;
      const made = await realPane({ slot: v.session.slot });
      mortal(made.v);
      watched(made.v, 'B');
      made.v.looking = looking;
      learns(made.v, made.cx);
      w.b = made;
      await settled();
      return true;
    },
    closeB() {
      if (!w.b || w.b.v.session.closed) return;
      w.b.v.close(w.b.cx).catch(() => {});
      w.closedB = true;
    },
    // The first pane closes (its tab is closed): what it had asked never answers.
    closeA() {
      dead.add(v);
      v.close(cx).catch(() => {});
    },
    // A Claude Code that has the conversation and that the app's list does not show
    // (his own `claude --resume` in a terminal that is not the app's): the daemon
    // finds it among the processes. `quit()` ends it.
    holder(argv = ['claude', '--resume', id]) {
      const held = {
        address: `h${w.others.length}`,
        pane: `ph${w.others.length}`,
        argv,
        status: 'idle',
        listAt: Infinity,
        old: true,
        held: true,
        openedAt: -Infinity,
        endAt: Infinity,
        ended: null,
      };
      w.others.push(held);
      w.heldOnce = true;
      return { quit: () => void (held.endAt = now()) };
    },
    // (p26b) He quits Claude Code in every terminal of his own that the app does not
    // list. Whether one of them had the conversation.
    quit() {
      const mine = w.others.filter(o => o.held && alive(o));
      for (const each of mine) each.endAt = now();
      return mine.length > 0;
    },
    // He presses Enter on a terminal's line in the second pane.
    async bLine(text, line) {
      const b = w.b;
      if (!b || b.v.session.closed || covered() || away()) return false;
      if (b.v.composer.text()) return false;
      // (He clicked into it: the app names it, and its box has the keyboard.)
      w.focus = { pane: SECOND, tab: TAB, terminal: null };
      b.v.composer.input.focus();
      w.doors.push(SECOND);
      watchOf(b.v, 'B').hurry = true;
      entering(text, line);
      b.v.composer.setText(text, b.cx);
      w.acting += 1;
      try {
        b.v.composer
          .submit(b.cx, { person: true })
          .catch(e => flag('threw', `B submit: ${e?.message ?? e}`));
        await w.over('Enter in B');
      } finally {
        w.acting -= 1;
      }
      return true;
    },
    async bContinue() {
      const b = w.b;
      if (
        !b ||
        b.v.session.closed ||
        covered() ||
        away() ||
        !b.v.session.handedOff
      )
        return false;
      w.focus = { pane: SECOND, tab: TAB, terminal: null };
      b.v.composer.input.focus();
      w.acting += 1;
      try {
        b.v.attempt('Could not start', () => b.v.session.wakeHere(), b.cx);
        await w.over('Continue here in B');
      } finally {
        w.acting -= 1;
      }
      return true;
    },
    bSaid: () => (w.b ? (w.b.v.error ?? w.b.v.composer.error ?? null) : null),
    bBox: () => (w.b ? w.b.v.composer.text() : ''),
    look(yes) {
      w.looked = yes;
    },
    // The end of every walk: what is under way has its time, every terminal ends, and
    // the pane is looked at for thirty seconds (the pane's own wait for a terminal it
    // asked for is twenty). Then the conversation is here again,
    // and the pane does not say it is in a terminal.
    async ends() {
      w.release();
      w.look(true);
      w.missUntil = 0;
      // (p26) The link is up from here on, and what was out on it has its deadline.
      const was = w.link;
      w.link = 'up';
      w.lose = {};
      // (p26b: a one-shot command that never answers ends at its own deadline, the
      // start's after 81 s.)
      if (was !== 'up' || w.cuts) await w.seconds(w.hangs ? 100 : 70);
      await w.over('the end');
      // (p26b) A Claude Code the app does not list still has the conversation: he
      // leaves it so for a while (the pane asks, is refused, asks again ever more
      // rarely), then quits there.
      w.taking = false;
      if (w.others.some(o => o.held && alive(o))) {
        await w.seconds(100);
        w.quit();
      }
      for (let quiet = 0, turn = 0; quiet < 3 && turn < 20; turn += 1) {
        quiet = lives().length || w.stopping ? 0 : quiet + 1;
        w.release();
        w.endAll();
        await w.seconds(1);
      }
      w.unzoom();
      w.home();
      // (p26b) The daemon refused the pane's last start beside a Claude Code the list
      // never showed: the next asking is the pane's ever rarer one, minutes away. He
      // quit there, as the pane's line told him, and says so: "Continue here".
      if (w.heldOnce && w.turned > 0 && v.session.handedOff)
        await w.continueHere();
      await w.seconds(30);
      // (p26b: a start that is under way has its time, 15 s at the most here.)
      if (w.starting) await w.seconds(16);
      await w.over('the end');
      if (id && (v.session.handedOff || !w.here))
        flag(
          'back',
          `every terminal ended 30 s ago, the pane is looked at, and ${v.session.handedOff ? 'it still says the conversation is in a terminal' : 'no Claude Code runs here'} (line: ${JSON.stringify(said())})`
        );
      // A line the pane said is kept for ↑: ↑ in an empty box brings it back.
      for (const line of w.his.filter(each => !each.fate && each.up)) {
        w.wipe();
        for (let press = 0; press < 12 && !line.fate; press += 1) {
          // (A line that came back opens the "/" list, where ↑ moves the pick: Esc.)
          if (c.menu()) c.escape(cx);
          c.listKey('up', cx);
          await w.over('↑', true);
          if (box() === line.box) line.fate = 'up';
        }
        w.wipe();
      }
      // A line he entered in a pane he then closed is kept beside the draft, for
      // the next pane of the conversation: he opens it again, and it is in the box.
      if (kept && w.closedB && w.his.some(line => !line.fate)) {
        await w.reload();
        await w.seconds(2);
      }
      for (const line of w.his)
        if (!line.fate)
          flag(
            'lost',
            `his line ${JSON.stringify(line.box)} was not typed in a terminal, is not in the box (${JSON.stringify(box())}), and no sentence of the pane's named it (line now: ${JSON.stringify(said())})`
          );
      return w.flags;
    },
  });
  return w;
}

// -- the walk -------------------------------------------------------------------------

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// What he does, and what the world does by itself, one act each. (Weighted by how often
// it stands in the bag.)
const BAG = [
  ...Array(5).fill('ship'),
  ...Array(2).fill('theme'),
  ...Array(3).fill('terminal'),
  ...Array(2).fill('doctor'),
  ...Array(2).fill('pasted'),
  'odd',
  ...Array(2).fill('again'),
  ...Array(2).fill('x'),
  'wipe',
  ...Array(2).fill('hello'),
  ...Array(3).fill('continue'),
  ...Array(4).fill('ms100'),
  ...Array(4).fill('ms300'),
  ...Array(6).fill('sec'),
  ...Array(3).fill('sec5'),
  'long',
  ...Array(4).fill('prompt'),
  ...Array(5).fill('end'),
  ...Array(2).fill('miss'),
  'unzoom',
  ...Array(3).fill('tab'),
  'block',
  ...Array(2).fill('home'),
  'zoom',
  'away',
  'look',
];
const pick = (r, from) => from[Math.floor(r() * from.length)];

// A walk's plan from its seed: the world and the acts.
export function planOf(seed, acts = null) {
  const r = rng(seed);
  const stops = Array.from({ length: 12 }, () =>
    pick(r, [0, 0, 300, 1500, 4000])
  );
  const terms = Array.from({ length: 16 }, () => ({
    listMs: pick(r, [0, 0, 0, 100, 400, 1500, 3000, 6500, null]),
    paneMs: pick(r, [0, 0, 0, 200, 1200]),
    promptMs: pick(r, [300, 1000, 2000, 8000, 30000, null]),
    livesMs: pick(r, [null, null, null, null, 200, 800, 2500, 20000]),
    before: pick(r, [undefined, 'working']),
  }));
  const late = rng(seed ^ 0x5bd1e995);
  for (const term of terms) term.startMs = pick(late, [0, 0, 100, 300, 400]);
  // (By a third stream, so that a seed draws what it drew: a stop that is answered
  // before Claude Code is gone; and a terminal the app lists later than the pane
  // waits for one, as 6.5 s was while the pane waited five.)
  const more = rng(seed ^ 0x2545f491);
  const refused = stops.map(ms => ms > 0 && more() < 0.2);
  for (const term of terms)
    if (term.listMs === 6500 && more() < 0.5) term.listMs = 26500;
  const world = {
    id: r() < 0.85 ? 'S' : null,
    focusMs: pick(r, [0, 0, 100, 400]),
    carries: r() < 0.6,
    olds: [
      [],
      [],
      [{ argv: ['zsh'] }],
      [
        { argv: ['claude'], status: 'idle' },
        { argv: ['claude', '--resume', 'OTHER'], status: 'idle' },
      ],
    ][Math.floor(r() * 4)],
    stops,
    refused,
    terms,
  };
  const n = 5 + Math.floor(r() * 12);
  // (The second door with a paste: every other "pasted", by the other stream, so that
  // a seed's walk is otherwise the one it was.)
  const drawn = Array.from({ length: n }, () => pick(r, BAG)).map(act =>
    act === 'pasted' && late() < 0.5 ? 'pastedterm' : act
  );
  return { seed, world, acts: acts ?? drawn };
}

// The same walk with what pass 26's robustness lens added to the world, drawn between
// its acts by a stream of its own (a seed's walk is otherwise the one `planOf` draws):
//   reload   the mod is loaded anew: the pane closes, its calls never answer, a new
//            pane opens over the slot and knows what the log and the slot say
//   second   a second pane on the slot, and what he does in it (Enter on a terminal's
//            line, "Continue here", closing it)
//   link     the link to Claude's machine drops: what is asked never arrives, or
//            arrives and its answer is lost; one stop's answer alone is lost
// `mode`: which of them ('all', or one of the three; 'none': `planOf`'s own).
const MORE = {
  reload: ['reload', 'reload', 'reload'],
  second: ['second', 'second', 'bship', 'bship', 'bcontinue', 'bclose'],
  link: ['cutbefore', 'cutafter', 'linkup', 'linkup', 'losestop'],
};
export function planWith(seed, mode = 'all') {
  const drawn = planOf(seed);
  const bag = mode === 'all' ? Object.values(MORE).flat() : (MORE[mode] ?? []);
  if (!bag.length) return drawn;
  // (What a pane kept is there for the pane after it: his line, a draft.)
  const plan = { ...drawn, world: { ...drawn.world, keeps: true } };
  const r = rng(seed ^ 0x9e3779b9);
  const acts = [];
  // (A second pane is there from the start in half the walks that may have one.)
  if (bag.includes('second') && r() < 0.5) acts.push('second');
  for (const act of plan.acts) {
    acts.push(act);
    if (r() < 0.3) acts.push(bag[Math.floor(r() * bag.length)]);
  }
  return { ...plan, acts };
}

// PASS 26, SECOND WAVE: the same walk again (with the three acts as `planWith`
// draws them), in a world that is no kinder than the real thing where this file's
// head says so, drawn by a stream of its own:
//   link      it fails at once in ssh's words, for every call ('cutrefused'), dies
//             under a call that was done ('cutdropped'), or hangs for every call
//             ('cuthung'); one stop alone is refused, dropped, or taken by a daemon
//             that closes its socket with no word ('closestop': send.py's "no answer")
//   held      he takes the conversation in a terminal of his own that the app does not
//             list as soon as nothing has it ('takes'), quits there ('quits'), and
//             lets time pass ('sec30', 'long')
//   the world a start of Claude Code here takes 0 to 15 s (`takes`), and the reading
//             of the program's commands is handed over as read, answers after two
//             seconds, hangs or fails (`scan`)
const WAVE2 = [
  'cutrefused',
  'cutdropped',
  'cuthung',
  'linkup',
  'linkup',
  'linkup',
  'refusestop',
  'dropstop',
  'dropstop',
  'closestop',
  'closestop',
  'takes',
  'takes',
  'takes',
  'quits',
  'sec30',
  'sec30',
  'long',
];
export function planMore(seed) {
  const drawn = planWith(seed);
  const r = rng(seed ^ 0x7f4a7c15);
  const acts = [];
  // (He means to take the conversation himself from the start, in one walk in four.)
  if (r() < 0.25) acts.push('takes');
  for (const act of drawn.acts) {
    acts.push(act);
    if (r() < 0.3) acts.push(WAVE2[Math.floor(r() * WAVE2.length)]);
  }
  const takes = Array.from({ length: 8 }, () =>
    pick(r, [0, 0, 300, 2000, 15000])
  );
  const scan = pick(r, ['read', 'read', 'answers', 'hangs', 'fails']);
  return { ...drawn, acts, world: { ...drawn.world, takes, scan } };
}

// One walk: the flags a person would raise, by name ([{ name, what, step }]).
// `plant(w)`: a fault put into the pane before the walk, for the oracle to find.
export async function walk({ world: how, acts }, plant = null) {
  const ends = [];
  const t = { after: f => ends.push(f) };
  let w;
  try {
    w = await world(t, {
      id: how.id,
      focusMs: how.focusMs,
      carries: how.carries,
      olds: how.olds,
      stopMs: n => how.stops[(n - 1) % how.stops.length],
      refuses: n => how.refused?.[(n - 1) % how.refused.length] ?? false,
      plan: n => how.terms[(n - 1) % how.terms.length],
      keeps: how.keeps ?? false,
      takes: n => how.takes?.[(n - 1) % how.takes.length] ?? 0,
      scan: how.scan ?? 'read',
    });
    plant?.(w);
    // (The pane has had two looks of its clock before he acts.)
    await w.seconds(2);
    // (p26b) Where the program's commands are not handed over as read, the lines of
    // this walk are of a command that is the terminal's by the table of before too
    // (commands.js TERMINAL_ONLY: "/ship" is none of them, and goes to Claude Code as
    // typed until the program is read, 26H11): what Enter does with it is the same
    // whether the reading has answered or not.
    const SHIP = (how.scan ?? 'read') === 'read' ? '/ship' : '/theme';
    const does = {
      ship: () => w.line(`${SHIP} high`, `${SHIP} high`),
      theme: () => w.line('/theme', '/theme'),
      terminal: () => w.line('/terminal'),
      doctor: () => w.line('/terminal /doctor', '/doctor'),
      // (A character herdr-core cannot press: opened, not typed, on the clipboard.)
      odd: () => w.line(`${SHIP} +bot`, `${SHIP} +bot`),
      // "/bug " and a pasted log: more than one line, refused, and his again whole.
      pasted: async () => {
        if (!w.wipe()) return;
        w.type('/bug ');
        await w.paste();
        w.entering(w.box(), null);
        await w.enter();
      },
      // The same by the other door: "/terminal /bug " and the pasted log.
      pastedterm: async () => {
        if (!w.wipe()) return;
        w.type('/terminal /bug ');
        await w.paste();
        w.entering(w.box(), null);
        await w.enter();
      },
      // ↑ and Enter: the line he sent last, again.
      again: async () => {
        if (!w.wipe()) return;
        w.m.c.listKey('up', w.m.cx);
        await w.over('↑', true);
        const text = w.box();
        // (A line recalled with what was a paste written out is more than one line:
        // nothing of it can stand in a prompt.)
        const one = !text.includes('\n');
        if (/^\/(ship|theme|bug)/.test(text))
          w.entering(text, one ? text.trim() : null);
        else if (/^\/terminal \S/.test(text))
          w.entering(
            text,
            one ? text.replace(/^\/terminal\s+/, '').trim() : null
          );
        else if (text.trim() && !text.startsWith('/')) w.words.push(text);
        await w.enter();
      },
      x: () => void w.type('x'),
      wipe: () => void w.wipe(),
      hello: () => w.line('hello'),
      continue: () => w.continueHere(),
      ms100: () => w.passes(100),
      ms300: () => w.passes(300),
      sec: () => w.seconds(1),
      sec5: () => w.seconds(5),
      long: () => w.seconds(125),
      prompt: () => w.prompt(),
      end: () => w.end(),
      miss: () => w.miss(1000),
      unzoom: () => w.unzoom(),
      tab: () => w.goTab(),
      block: () => w.block(),
      home: () => void w.home(),
      zoom: () => w.zoomNative(),
      away: () => w.look(false),
      look: () => w.look(true),
      // (p26) The mod loaded anew; a second pane on the slot and what he does in it;
      // the link down for a while (lost on the way there, or on the way back).
      // (A pane that starts has had two looks of its clock before he acts in it,
      // as the walk's first pane has.)
      reload: async () => {
        await w.reload();
        await w.seconds(2);
      },
      second: async () => {
        if (await w.second()) await w.seconds(2);
      },
      bship: () => w.bLine(`${SHIP} high`, `${SHIP} high`),
      bcontinue: () => w.bContinue(),
      bclose: () => w.closeB(),
      cutbefore: () => void ((w.cuts = true), (w.link = 'before')),
      cutafter: () => void ((w.cuts = true), (w.link = 'after')),
      linkup: () => void (w.link = 'up'),
      losestop: () => void ((w.cuts = true), (w.lose.stop = 'after')),
      // (p26b) The link as ssh fails; one stop alone; a holder the list does not show.
      cutrefused: () => void ((w.cuts = true), (w.link = 'refused')),
      cutdropped: () => void ((w.cuts = true), (w.link = 'dropped')),
      cuthung: () => void ((w.cuts = w.hangs = true), (w.link = 'hung')),
      refusestop: () => void ((w.cuts = true), (w.lose.stop = 'refused')),
      dropstop: () => void ((w.cuts = true), (w.lose.stop = 'dropped')),
      closestop: () => void ((w.cuts = true), (w.lose.stop = 'closed')),
      takes: () => void (w.taking = true),
      quits: () => void w.quit(),
      sec30: () => w.seconds(30),
    };
    for (const [i, act] of acts.entries()) {
      w.step = i;
      await does[act]();
      await w.over(`act ${i} ${act}`, ['x', 'wipe'].includes(act));
      // (For reading a seed: what he sees after each act.)
      if (process.env.TERM25_TRACE)
        console.log(
          `  ${i} ${act}: box ${JSON.stringify(w.box())}, line ${JSON.stringify(w.said())}, terminals ${w
            .lives()
            .map(x => `${x.address}${x.zoomed ? ' alone' : ''}`)
            .join(
              ' '
            )}, here ${w.here}, typed ${JSON.stringify(w.typed.map(k => k.text))}`
        );
    }
    w.step = acts.length;
    await w.ends();
  } catch (e) {
    (w?.flags ?? []).push({
      name: 'threw',
      what: String(e?.stack ?? e)
        .split('\n')
        .slice(0, 4)
        .join(' | '),
      step: w?.step ?? -1,
    });
    if (!w) throw e;
  } finally {
    for (const end of ends.reverse()) {
      try {
        end();
      } catch {
        // (The pane's own end.)
      }
    }
  }
  Object.defineProperty(w.flags, 'world', { value: w, enumerable: false });
  return w.flags;
}

// The shortest walk of a plan that still raises `name`: acts taken out one at a time.
export async function shrunk(plan, name, plant = null) {
  let best = plan.acts;
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < best.length; i += 1) {
      const fewer = best.filter((_, at) => at !== i);
      if (
        (await walk({ ...plan, acts: fewer }, plant)).some(f => f.name === name)
      ) {
        best = fewer;
        again = true;
        break;
      }
    }
  }
  return best;
}
