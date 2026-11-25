import * as fs from 'fs/promises';
import { h_flex, v_flex, ScrollHandle, Textarea } from 'gpui-base';
// my-claude: a native pane for Claude Code. The session runs headless on its machine behind
// bridge.py (see transport.js); this pane draws its transcript and takes what the person types.
//
// Opened as a pane or a tab with props:
//   { slot, cwd, machine, opts: { model, mode, effort, ... }, resume, fixture }
//   slot: the name of this pane's session daemon on that machine (made up when absent);
//   cwd: the folder Claude works in; machine: an hc machine, null for this one;
//   resume: a session id to continue; fixture: a recorded log to show (tests);
//   agent: false keeps the pane out of Herdr's agents (see agent.js);
//   new: true, what a split key gives: a new conversation beside the pane the person
//   was in (newpane.js).
//
// Commands (keys.json: "<key>": "my-claude.<command>"; they reach the shown panes) are the
// SCRIPTED table of commands.js: focus, send, sendnow, stop, new, resume, mode, bottom,
// paste, fill:<text>, typed:<text>, attach:<path>, open:<id>, sheet:<name>, scroll:…,
// details, file:<path>, stats, usage:<path>, find, find:<text>, history, history:<text>,
// quote.
// The slash commands the pane answers itself are the COMMANDS table there.
import { View, div } from 'gpui-kit';
import {
  appHome,
  checking,
  nextCommand,
  focused,
  notify,
  playSound,
  panes,
  props,
  readTextFile,
  setShared,
  shared,
  spaces,
  terminals,
  theme,
  window as appWindow,
} from 'herdr';

import { Agent, Caretaker, whichPanes } from './agent.js';
import { ownPanes } from './agentabsent.js';
import { DOC, awayIn, byAge, daemonsSay, layoutOf, leftLooks, standIns } from './agentlists.js';
import { Asks, askCard } from './asks.js';
import { escSays, serverAsks } from './askwords.js';
import { terminalLook } from './builtins.js';
import { commandNamed, keyAt, keySpelled, runScripted } from './commands.js';
import { Composer, notWhole } from './composer.js';
import {
  LEFT_AGAIN_MS,
  keepTabRecord,
  kept,
  leaving,
  opened,
  sweep as sweepKept,
  sweepLeft,
  tabRecord,
  takeOver,
} from './kept.js';
import { Keyboard, openPanes, types } from './keyboard.js';
import { keysLooked, keysWatched } from './keymap.js';
import {
  bringRow,
  closeFind,
  findBar,
  findMark,
  findProbe,
} from './findbar.js';
import { baseName, cost, duration, grouped, homeOf, notShown, oneLine, plainLine, shortPath, tokens, unhidden } from './format.js';
import { startFolder } from './input.js';
import { fileTarget } from './markdown.js';
import { Newcomer, madeUp } from './newpane.js';
import { authCard } from './notes.js';
import { STANDS, awaySays, exitHelp, exitedBadly, readToEnd, standsAs } from './states.js';
import {
  apply,
  applyLines,
  canSendNow,
  createState,
  cutOut,
  FAULT_LISTED,
  drawSays,
  faultNoted,
  isBusy,
  lastOf,
  tasksShown,
} from './store.js';
import { Quote, quoteChip } from './quote.js';
import { CAPS } from './rowparts.js';
import { Opens, Rows, pictureSeen } from './rowviews.js';
import { colorTone } from './screens-text.js';
import { Scroll, TOP } from './scroll.js';
import { bare, machineOf, named } from './standin.js';
import { closeSheet, focusSheet, openSheet, sheetTakes, sheetTick, sheetVeil } from './sheet.js';
import { asText, callKind, currentTodo, todoText, todosShown } from './tools.js';
import { frameCalls, recentRows, userBubble } from './transcript.js';
import {
  BACK_BY_MESSAGE,
  MOD,
  Session,
  fetchBlob,
  going,
  heldNotice,
  newUuid,
  sendNowLater,
  slotName,
  whyNot,
} from './transport.js';
import {
  COLUMN,
  SIZE,
  alpha,
  codeFont,
  proseFont,
  colors,
  icon,
  iconButton,
  noted,
  porter,
  overScrollbar,
  viewHeight,
} from './ui.js';
import { VERBS, verbFor } from './verbs.js';

const BUDGET_MS = 22; // of a frame's time for the transcript's rows
// How often a sleeping pane in view asks whether its conversation was woken elsewhere:
// each time is one process started on Claude's machine (two a minute at most).
const LOOK_AGAIN_MS = 30000;
// Characters of a name in a notification's title (a plugin's, the conversation's).
const NAMED = 60;
const FRAMES = ['✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳'];
// Under a conversation whose helper and Claude Code were ended from outside in the middle
// of a turn. "Asleep" would read as if it had come to rest by itself.
const CUT_OFF =
  "Claude was cut off in the middle of its work: the pane's helper was ended from outside (the machine was short of memory, or restarted). Nothing of the conversation is lost. Send a message to go on.";
// How far into its life a pane opened without props still waits for the app's list of
// terminals before it makes up a conversation for a tab nothing is kept of (`early`).
const LISTS_MS = 5000;
// While herdr-core says no, the document that says which panes go by a tab is asked
// for again this long after the first ask, then after twice that, and so on, a second
// apart at most (`awaitsOwn`): seven asks in LISTS_MS, the last in its last second.
const OWN_AGAIN_MS = 250;
const OWN_APART_MS = 1000;
// How long after the first of those asks the next is due, `asked` of them made.
const ownDue = asked => {
  let ms = 0;
  for (let i = 0; i < asked; i += 1) ms += Math.min(OWN_AGAIN_MS * 2 ** i, OWN_APART_MS);
  return ms;
};
// A pane opened without props looks for its tab this long after a frame drew it
// (`lookSoon`). While the app names no tab at all, it asks for its next frame at once
// for a second (the app's first moments), then each second for half a minute, then
// every five.
const LOOK_MS = 120;
// How far into a pane's life the files nobody uses any more are looked for (kept.js
// `sweep`, once per run of the app): the app's lists of tabs and terminals are in by then.
const SWEEP_AFTER_MS = 60000;
const UNNAMED_QUICK_MS = 1000;
const UNNAMED_SLOW_MS = 31000;
// A copy that started asks its machine's layout document which pane it is (`whoAmI`).
// A pane just made is in the document some ms after its copy began (seen: 14): while
// the document has no pane of the copy's it is asked again every WHO_MS, for the
// copy's first YOUNG_MS. After that, and where the document could not be read at all,
// at WHO_AT ms into the copy's life, and then no more.
const YOUNG_MS = 2000;
const YOUNG_LOOK_MS = 20; // how often a copy that young looks whether it is the pane the app names (`start`)
const WHO_MS = 60;
const WHO_AT = [4000, 8000, 16000, 32000, 60000];
// A waiting text's first word that can be a command's name, as Claude Code spells one
// ("/rename", "/plugin:skill"); "/tmp/x" is a path (`commandWaits`).
const COMMAND_NAME = /^\/[a-zA-Z0-9_][a-zA-Z0-9:_-]*$/;

// Pictures pasted, dropped or fetched for drawing are copies under the app's home: the ones
// older than two weeks go (one a conversation still shows is read again). Once per run
// of the app.
let swept = false;
function sweepPictures() {
  if (swept || checking()) return;
  swept = true;
  sweepCopies(`${appHome()}/data/${MOD}`).catch(() => {});
}

const COPIES = /^(blob-|paste-|pic-|drop-|command-)|\.(png|jpe?g|gif|webp)$/i;
const KEPT_MS = 14 * 24 * 3600 * 1000;
const SEEN = 'copies.json';
// How the last copies of each pane opened, the newest last (`opening`): after a save of
// the mod's files the app may make a pane's copy more than once, and the one that wrote
// last is not always the one that is drawn.
const OPENINGS = new Map();

// The app's fs says nothing of a file's age (it has no `stat`). A copy the pane named
// itself carries the time it was made in its name (`pic-<ms>-…`, `paste-<ms>-…`). The
// others are named by what they are (a picture read from Claude's machine, a command
// too long for one argument): of those the sweep notes when it first saw each, in a
// file beside them (`copies.json`: { name: ms }), and goes by that.
export async function sweepCopies(folder, now = Date.now()) {
  const names = (await fs.readdir(folder)).filter(name => COPIES.test(name));
  let seen = null;
  try {
    seen = JSON.parse(await fs.readFile(`${folder}/${SEEN}`, 'utf8'));
  } catch {
    seen = null; // (no note yet, or one that cannot be read: started again)
  }
  const next = {};
  for (const name of names) {
    const made = Number(/^(?:pic|paste)-(\d{13})-/.exec(name)?.[1] ?? 0);
    const noted = Number(seen?.[name]);
    const since = made || (noted > 0 ? noted : now);
    if (now - since > KEPT_MS) await fs.unlink(`${folder}/${name}`).catch(() => {});
    else if (!made) next[name] = since;
  }
  await fs.writeFile(`${folder}/${SEEN}`, JSON.stringify(next));
}

export default class MyClaude extends View {
  init(_props, cx) {
    const given = props() ?? {};
    // Every field of the pane is made here, with what it holds: none appears later.
    // -- who it is, and what it is made of
    this.ready = false; // started: it has its session, its box and its place among Herdr's agents (`start`)
    this.p = given; // who it is: { slot, cwd, machine, opts, resume, tab, fixture, shown, font } (`identity`)
    this.ownSlot = Boolean(given.slot); // it was opened with a slot of its own: else it is known by its tab (agent.js)
    this.slot = null; // its conversation's name on Claude's machine (from `start` on)
    this.key = 'mc-new'; // what the ids of its elements begin with: "mc-<slot>"
    this.session = null; // the conversation: its daemon, its log and the state read from it (transport.js)
    this.composer = null; // the box (composer.js)
    this.agent = null; // the pane's place among Herdr's agents (agent.js)
    this.care = null; // until it starts: what speaks for the stand-ins of panes that do not run (agent.js `Caretaker`)
    this.fresh = null; // a pane a split key made, for as long as it is there: it holds no conversation (newpane.js)
    this.madeAt = Date.now(); // when this copy was made (`early`)
    this.marks = { made: this.madeAt }; // when it came to each step of its opening (`opening`)
    this.seenAt = 0; // when a pane that has not started was last drawn (`seen`)
    this.seenTab = null; // …and the tab it took for its own in that frame
    this.began = false; // it knows who it is, and what is kept for it is being read (`begin`): it looks no more
    this.lookDue = null; // the look a frame asked for, until it comes (`lookSoon`)
    this.askDue = null; // the frame it will ask for later, while the app names no tab (`lookNow`)
    this.unnamedAt = 0; // since when its looks find no tab named (0: the last one found one)
    this.tabGuess = null; // the tab a pane with a slot of its own may be in, to be seen twice: { tab, at }
    this.tabsOwn = null; // the panes that go by a tab, as its machine's layout document was asked for them: { tab, since, out, asked, panes } (`awaitsOwn`)
    this.copies = null; // how many panes of the mod the app had at the clock's last look
    this.selfAsk = { at: 0, out: false, none: false, tries: 0, over: false }; // its machine's layout document, as it is asked which pane this is (`whoAmI`)
    // -- how the conversation is drawn
    this.perf = { apply: 0, render: 0, worst: 0, frames: 0 }; // ms the last change and the last frame took; the slowest frame; frames
    this.open = new Opens(); // what is unfolded or folded by hand, and how far a block is paged, by its id
    this.allOpen = false; // every call and thought unfolded (Ctrl+O)
    this.toolsOpen = false; // the look before: a call shows what it did by itself ("/tools open")
    this.rows = new Rows(this, BUDGET_MS); // the rows' own views
    this.cache = new Map(); // what a row worked out to draw itself, until the folder or the home changes
    this.tall = new Map(); // how tall the layout made a page of a long block (transcript.js `inPages`)
    this.pictures = new Map(); // what is known of each picture on Claude's machine, by its path (`imagePath`)
    this.pictured = null; // the last message with pictures that later frames were asked for (`refreshSoon`)
    this.budget = null; // while rows are worked out: what they may still draw (transcript.js `Budget`)
    this.copied = null; // the copy button that says "Copied" for a moment, by its id
    this.quote = new Quote(this); // what was copied from a message, and the button for it (quote.js)
    this.find = null; // the find bar while it is open: { query, stops, at, now, busy, … } (findbar.js)
    this.findInput = null; // its field, made when it first opens
    this.goal = null; // a row being brought into view with no find bar open, until it is there (findbar.js `bringRow`)
    this.pos = new Scroll(); // which rows are drawn and whether the view follows the end
    this.scroll = ScrollHandle.new(); // the kit's handle on the list of rows
    this.taskScroll = ScrollHandle.new(); // of the list in "Background work" (sheets.js)
    this.size = { width: 0, height: 0 }; // of the pane, as the layout last said
    this.viewH = null; // how tall the room for the rows is
    this.underH = null; // how tall the card, the lists and the box are together (asks.js `spare`)
    this.viewBox = null; // where on screen the room for the rows is (`pointed`)
    this.t = null; // the theme's colours, as of the last frame
    this.font = null; // the font for code, as of the last frame
    this.prose = null; // the font for prose when the person chose one, as of the last frame
    this.drawnCwd = undefined; // the folder the rows were last drawn for (undefined: no frame yet)
    this.home = null; // …and the home on Claude's machine they were drawn for
    this.lastRender = 0; // when the last frame began
    this.framing = false; // a frame began and has not come to its last line (the 250 ms clock)
    this.cutFrames = 0; // how many frames in a row the kit cut short
    this.lean = 0; // how many times over a frame draws half as much of rows that have no view yet
    this.cutSpan = null; // which rows the frames that ran out of time were to draw…
    this.cutFrom = Infinity; // …and the earliest row one of them reached
    this.refreshes = []; // when frames are still to come by themselves, ms from the first (`refreshSoon`)
    this.refreshAt = 0; // …and how far along those the 250 ms clock is
    this.trace = null; // the last frames, once the `stats` command asked for them
    this.faults = new Map(); // a part, a row or an agent that could not be drawn → { fault: the JS error, times } (store.js `faultNoted`): "/status" lists them
    // -- what stands over the conversation
    this.failed = null; // the line above the box: { text, spawnedAt, since, stays } (`error`)
    this.nowAsked = new Set(); // the waiting messages Send now was asked for, until the turn takes them
    this.nowGoing = false; // Send now is being asked of Claude Code
    this.sends = null; // the last send a command made from the box: the next waits for it (`inTurn`)
    this.sheet = null; // what covers the transcript: { what, …its own state } (sheet.js)
    this.kept = {}; // what each sheet keeps from one opening to the next, by its name
    this.escAt = 0; // when Esc was last pressed with nothing to stop (twice: back in time)
    this.letGo = null; // when each key was last let go, by the key (asks.js `repeat`)
    this.trustAsked = null; // the folder the trust question was last asked for by itself
    // -- what it tells the person and Herdr
    this.alert = null; // what to ring for unless somebody looks within a moment: { kind, at, turn }
    this.was = { busy: false, ask: null, turn: false }; // how the conversation stood at the last change (`turn`: see `changed`)
    this.unseenDone = false; // a turn ended while nobody looked
    this.unseenBreak = false; // a turn was cut off, or Claude Code ended badly, and nobody has looked since (`noteBreak`)
    this.wasBroke = null; // whether the conversation stood so when that was last looked into (null: not yet)
    this.published = undefined; // the word last said of the pane to Herdr (undefined: none, say it again)
    this.held = []; // notifications asked for later, until they are due
    this.toasted = 0; // how many of the conversation's notifications were dealt with
    this.warmed = false; // the folder's file list was read ahead of the first "@"
    // -- what its clock keeps
    this.thawAsked = 0; // when a daemon found stopped was last asked whether it goes on
    this.heldTold = new Set(); // what holds a daemon of an earlier build, as far as the pane has said it (`heldSaid`)
    this.lookedAt = 0; // when a conversation that sleeps was last asked about, or was last awake
    this.askedToDraw = 0; // when a sleeping pane last asked for a frame, to learn whether it is in view
    this.keyboard = new Keyboard(this, cx); // where the keyboard is (keyboard.js)
    this.asks = new Asks(this); // the cards of what Claude waits on (asks.js)
    takeOver(); // what this copy's view of the old storage has (kept.js)
    // A pane opened without props finds out which tab it is in a moment after it is made
    // (the app's own facts still name the tab before it until then).
    if (given.slot || given.fixture || checking()) this.begin(this.identity(given), cx);
    else {
      // A pane opened without props is known by its tab, and it can only tell which tab
      // that is while it is on screen: a copy that is not shown (another tab, or every
      // copy after the mod's files were saved) waits for its first frame, and looks a
      // moment after each frame until it knows (`lookSoon`).
      // While it waits it has a clock all the same, drawn or not: it speaks for the
      // stand-ins of panes that do not run (agent.js `Caretaker`), until it runs itself.
      this.care = new Caretaker();
      const tend = cx.timer.every(1000, () => (this.care ? this.care.tick() : tend.cancel()));
      // A pane a split key made (`new`) is replaced by one with a slot of its own, and
      // begins nothing, ever: where it cannot be replaced yet it says so (newpane.js).
      if (given.new) this.fresh = new Newcomer(this, given, cx);
    }
  }

  // A frame drew a pane that does not know its tab yet: it looks a moment later. Only
  // then: a copy that is never drawn has nothing to look at, and no clock that wakes it
  // for it (a clock of its own ran 8 times a second in every such copy, for as long as
  // the app did).
  lookSoon(cx) {
    if (this.began || this.lookDue) return;
    this.lookDue = cx.timer.after(LOOK_MS, cx => {
      this.lookDue = null;
      this.lookNow(cx);
    });
  }

  lookNow(cx) {
    if (this.began) return;
    const marks = this.marks;
    marks.looks = (marks.looks ?? 0) + 1;
    // (A look that came late, under load: the frame is too old to go by. Another.)
    if (!this.seen || Date.now() - this.seen > 400) {
      marks.late = (marks.late ?? 0) + 1;
      return void cx.notify();
    }
    // Another tab is shown by now than at the frame (two quick tab keys after the app
    // started, or the app's word on the shown tab was a moment old): that one is
    // not this pane's, and its conversation not this pane's to take. It asks to be
    // drawn again, which happens only where it is shown.
    // Nor does it begin in a tab the app does not name yet ("none": no space is
    // listed in the app's first moments; the conversation made up then was kept
    // under that, and the pane stayed with it), or before the tab's stand-in can
    // have said which conversation the pane has (`early`): another frame, and
    // another look, for as long as that takes.
    const tab = this.tabNow();
    if (tab === this.seenTab && tab !== 'none' && !this.early(tab))
      return this.begin(this.identity(this.p), cx);
    // (What held the last look back, for the record of the opening.)
    marks.held = tab === 'none' ? 'no tab named' : tab !== this.seenTab ? 'another tab' : 'early';
    this.seen = 0;
    this.unnamedAt = tab === 'none' ? this.unnamedAt || Date.now() : 0;
    const unnamed = this.unnamedAt ? Date.now() - this.unnamedAt : 0;
    if (unnamed < UNNAMED_QUICK_MS) return void cx.notify();
    // No tab is named for longer than the app's first moments: it asks less often (a
    // frame every 120 ms, with no end, for nothing). A frame the app draws for reasons
    // of its own is still looked at 120 ms later: the pane waits no longer for it.
    if (this.askDue) return;
    const wait = unnamed < UNNAMED_SLOW_MS ? 1000 : 5000;
    this.askDue = cx.timer.after(wait, cx => {
      this.askDue = null;
      cx.notify();
    });
  }

  // What is kept for the pane's conversation (its draft, what was pasted into it, a
  // message that was on its way: kept.js) is read first: the box is made with it.
  begin(p, cx) {
    this.began = true;
    this.marks.began = Date.now();
    const start = cx => {
      this.start(p, cx);
      cx.notify();
    };
    // (An answer that comes after the pane started without it: composer.js `late`.)
    opened(slotName(p.slot), cx, start, (cx, found) => {
      this.composer?.late(found, cx);
      cx.notify();
    });
    // What no conversation uses any more goes, but not the files of one whose daemon
    // is listed among the app's terminals.
    if (!p.fixture) cx.timer.after(SWEEP_AFTER_MS, () => void sweepKept(() => daemonsSay().keys()));
    // And what calls that never came back left behind: what is old enough now, and
    // later what the copies before this one left (kept.js `sweepLeft`).
    if (!p.fixture) {
      void sweepLeft();
      cx.timer.after(LEFT_AGAIN_MS, () => void sweepLeft());
    }
  }

  start(p, cx) {
    this.care?.close(); // (an Agent of its own from here on)
    this.care = null;
    this.p = p;
    this.marks.started = Date.now();
    sweepPictures();
    if (p.shown) this.pos.rows(p.shown);
    this.slot = slotName(p.slot);
    this.key = `mc-${this.slot}`;
    this.session = new Session({
      slot: this.slot,
      machine: p.machine ?? null,
      cwd: p.cwd ?? null,
      opts: p.opts ?? {},
      resume: p.resume ?? null,
    });
    this.session.onChange = cx => this.changed(cx);
    this.session.onFault = e => faultNoted(this.faults, 'reading the log', e);
    this.session.recorded = Boolean(p.fixture);
    this.composer = new Composer(this);
    // (What the session's ledger holds unsettled is kept beside the draft: composer.js `keepSending`.)
    this.session.keeper = () => this.composer.keepSending();
    this.composer.init(cx);
    this.agent = new Agent(this, cx); // the pane's place among Herdr's agents
    this.ready = true;
    // A pane that was just opened has the keyboard where it is the pane the app calls
    // focused: it goes to where it belongs in the pane, the box as a rule. Which pane
    // this copy is, its machine's layout document says some ms from now (`whoAmI`), and
    // a pane a split key made is named by the app some 80 ms after its copy began: both
    // are looked for at every moment of the copy's first two seconds. Until the copy
    // knows that it is the focused one it takes nothing; when it finds that it is, it
    // takes the keyboard as a pane the app names by itself does (`handKeyboard`), once.
    // By the app's word alone: the pane he pressed a split key in may still have the
    // keyboard in its box. A copy that learns its pane later than that is given the
    // keyboard by the look of the pane's clock (`keyboardCame`).
    // (It took the keyboard where ANY native pane was the focused one: of two native
    // panes in a tab the last copy to start had it, the tab's own pane as a rule,
    // with the app's word on the other; what he typed next went to the other
    // conversation.)
    if (!checking() && !p.fixture) {
      this.whoAmI();
      const young = cx.timer.every(YOUNG_LOOK_MS, cx => {
        this.whoAmI();
        const front = this.keyboard.inFront();
        if (front && this.keyboard.loose(true)) this.handKeyboard(cx, true);
        if (front || Date.now() - this.marks.started >= YOUNG_MS) young.cancel();
      });
    }

    cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        // Not waited for: a `send` over a link that hangs is out for most of a minute,
        // and what comes behind it (a Stop, the text of an agent jump, the keyboard) is
        // not its to hold back. Each begins in the order it came; what commands send
        // from the box also arrives in that order (`inTurn`).
        this.attempt(null, () => this.command(command, cx), cx);
      }
    });
    if (checking()) return;
    if (p.fixture) cx.spawn(async cx => this.loadFixture(p.fixture, cx));
    else cx.spawn(async cx => this.session.run(cx));
    cx.spawn(async cx => keysWatched(cx));
    cx.timer.every(250, cx => {
      // A frame that began and did not come to its end: the kit cut it short (a view has
      // about 50 ms, and the first frame under load can take longer; no `finally` of it
      // runs). The app then says "This view could not be re-rendered" over a pane that
      // may be blank, and nothing in the frame asked for another: it stayed so until
      // something else drew it. It is drawn again, with half of what it may draw of rows
      // that have no view yet (`lean`), three times at most. (And with eight rows fewer
      // each time, which nothing gave back: see where a frame's time is looked at.)
      if (this.framing) {
        this.framing = false;
        this.cutFrames += 1;
        if (this.cutFrames <= 3) {
          this.lean += 1;
          cx.notify();
        }
      }
      if (this.refreshes.length) {
        this.refreshAt += 250;
        if (this.refreshAt >= this.refreshes[0]) {
          this.refreshes.shift();
          if (!this.refreshes.length) this.refreshAt = 0;
          cx.notify();
        }
      }
    });
    cx.timer.every(1000, cx => this.everySecond(cx));
  }

  // What the pane's clock does each second, drawn or not: one thing after the other,
  // each under its name.
  everySecond(cx) {
    this.ringDue();
    const looking = this.looking();
    this.raiseHeld();
    this.session.tick();
    this.askThawed(cx);
    this.agent.tick(true);
    // The keyboard is handed on from the stand-in in every frame of the pane. Where no
    // frame comes it is handed on here: with a pane zoomed, a jump to the agent zooms
    // the stand-in in this pane's place, and what is typed would go to its terminal.
    this.agent.keys.frame(cx);
    // (The keyboard may leave a text of the conversation with no word to the pane: a card
    // that named the key to it is drawn again.)
    if (this.keyboard.text && !this.keyboard.onText()) cx.notify();
    if (!this.p.fixture) this.whoAmI();
    this.keyboardCame(cx);
    this.session.renew();
    this.heldSaid(cx);
    this.composer.saveDraft();
    this.learnTab(cx);
    this.seenAgain(looking);
    // (Said every second: who speaks for the pane, itself or its stand-in, changes
    // without a word from the log.)
    this.publish(this.standing());
    this.watchLoop(cx);
    if (!this.p.fixture) this.lookAgain(looking, cx);
    terminalLook(this, looking, cx);
    if (this.sheet) sheetTick(this, cx);
    this.countSeconds(cx);
    this.stood();
  }

  // Whoever is to be rung for had a moment to look first (`changed` notes the alert).
  ringDue() {
    if (this.alert && Date.now() - this.alert.at > 900) this.fireAlert();
  }

  // Notifications asked for later are raised when due. One meant for a person who is
  // away ("until back") is dropped when they came back first, or are here when it is due.
  // (He is here also before a pane that rests in view, which has no frame, `here`:
  // by frames alone such a notification was raised over the pane he sat at. Asked of
  // the app only while one is kept.)
  raiseHeld() {
    if (!this.held.length) return;
    const here = this.here();
    for (const toast of this.held) {
      if (toast.untilBack && !here) toast.away = true;
      else if (toast.untilBack && (toast.away || toast.due <= Date.now())) toast.cancelled = true;
      if (toast.due <= Date.now()) this.raise(toast);
    }
    if (this.held.length) this.held = this.held.filter(x => !x.cancelled && x.due > Date.now());
  }

  // The daemon of an earlier build stays for something that is no turn (transport.js
  // `held`: what a "!" line left running, work in the background, a schedule), for as
  // long as that lives: days, for a server. Nothing said so: Send now was off, and
  // whatever else the update brought to the daemon was not there. Said once for each
  // thing that holds it, in the line above the box and over no line that stands there;
  // what the clock asks later (`renew`, once a minute while it is held) says nothing.
  // It is news, and nothing went wrong: drawn so (`news`), where every other line of
  // that place is something that failed.
  heldSaid(cx) {
    const held = this.session.held;
    if (!held) return void this.heldTold.clear();
    // (Not before the log's start is read: its first line of this Claude Code took a
    // line said earlier for one of a Claude Code before it, and dropped it for good.
    // And each thing once while the daemon is held, not the last one named: a loop and
    // a "!" command now and then said their two lines in turn at every ask.)
    // (Nor while the log is still being read, piece by piece: a later piece's start of
    // Claude Code does the same to a line said after the first.)
    if (!this.session.snapshotAt || this.session.behind || this.heldTold.has(held) || this.error) return;
    this.heldTold.add(held);
    this.error = heldNotice(held);
    this.failed.news = true;
    cx.notify();
  }

  // A process that was found stopped is asked now and then whether it goes on.
  askThawed(cx) {
    if (this.session.frozen && Date.now() - this.thawAsked >= 10000) {
      this.thawAsked = Date.now();
      cx.spawn(async cx => {
        if (await this.session.thawed()) cx.notify();
      });
    }
  }

  // A pane opened with a slot of its own learns its tab the first time it is on
  // screen: the tab being shown is the one it is drawn in. Not at the first look:
  // drawn up to a second and a half ago, the pane may be in the tab that was shown
  // before this one (and would hold another pane's tab for good). It asks to be
  // drawn, which happens only where it is shown, and takes the tab at the next look
  // when that frame came and the same tab is still shown.
  learnTab(cx) {
    if (!this.p.tab && !this.p.fixture && Date.now() - this.lastRender < 1500) {
      const shown = this.tabShown();
      if (shown && panes().some(x => x.mod === MOD && x.tab === shown)) {
        const guess = this.tabGuess;
        const now = Date.now();
        if (guess?.tab === shown && this.lastRender >= guess.at && now - guess.at < 1500) this.tabIs(shown);
        else {
          this.tabGuess = { tab: shown, at: now };
          cx.notify();
        }
      }
    }
  }

  // Which pane of the app this copy is: asked of its machine's layout document (agent.js
  // `whichPanes`), when the copy starts and until the document has said (the times:
  // WHO_MS, WHO_AT). One pane there that this copy can be: that is its name from here
  // on (keyboard.js `known`), and where the app names it the keyboard is this pane's
  // (`keyboardCame` takes it, at its next look). More than one (two panes opened
  // alike): no document tells those apart, and it is not asked again; such a pane goes
  // by what its Agent holds, or by a press. Called at every look of a young copy and by
  // the pane's clock: one ask at a time.
  whoAmI() {
    const ask = this.selfAsk;
    if (ask.over || ask.out) return;
    const now = Date.now();
    const age = now - this.marks.started;
    if (ask.at) {
      if (ask.none && age < YOUNG_MS) {
        if (now - ask.at < WHO_MS) return;
      } else if (ask.tries === WHO_AT.length) return void (ask.over = true);
      else if (age < WHO_AT[ask.tries]) return;
      else ask.tries += 1;
    }
    Object.assign(ask, { at: now, out: true, none: false });
    whichPanes(this).then(
      mine => {
        ask.out = false;
        ask.none = mine.length === 0;
        if (mine.length) ask.over = true;
        if (mine.length === 1) this.keyboard.known(mine[0]);
      },
      () => {
        ask.out = false;
      }
    );
  }

  // The tab the app shows now, or null.
  tabShown() {
    return spaces().find(x => x.active)?.tabs.find(t => t.active)?.id ?? null;
  }

  // A frame of a pane that guessed its tab and has not taken it yet: drawn while another
  // tab is shown, the pane is not in the one it guessed. (Guessed with another pane's
  // tab shown, drawn in its own for a moment, and the other tab shown again at the next
  // look: the frame came after the guess, and the pane took the other pane's tab; only
  // the agent's own look into the layout put that right, and a pane kept out of Herdr's
  // agents has none.)
  drawnWhile() {
    // (Once the tab is taken the guess is let go of, and no frame asks the app again.)
    if (this.tabGuess && (this.p.tab || this.tabGuess.tab !== this.tabShown())) this.tabGuess = null;
  }

  // Looked at again: what finished unseen is not news any more.
  seenAgain(looking) {
    if (this.unseenDone && looking) this.unseenDone = false;
    this.noteBreak();
  }

  // A turn cut off from outside, or a Claude Code that ended with an error (states.js
  // STANDS, `unseen`): nothing goes on until the person does something, and to Herdr
  // that is "Needs you" until they have looked at the pane. Then they know, and the
  // conversation is at rest. It is news where this copy of the pane saw it happen. A
  // copy that opens on a conversation that broke off before knows nothing of who saw
  // it: it says so only where what stood for the pane has not been told the end of that
  // turn (`stoodBusy`), or every start of the app and every install would say "Needs
  // you" again of a turn cut off days ago. Looked into by the pane's clock and at every
  // change of the log, once the log was read to its end (a piece of a long log may end
  // on a cut turn of the past).
  // (He has looked where he is before the pane, `here`: at one that rests in view too,
  // which has no frame. Asked of the app only where something broke off.)
  noteBreak() {
    if (!readToEnd(this.session)) return;
    const broke = Boolean(STANDS[standsAs(this.session, { link: false })].unseen);
    const here = broke && this.here();
    if (broke && this.wasBroke === false && !here) this.unseenBreak = true;
    this.wasBroke = broke;
    if (!broke || here) this.unseenBreak = false;
  }

  // The pane's stand-in was found saying that a turn runs or waits, by a copy of the
  // pane that has told it nothing yet (agent.js `attach`): it has said so since before
  // this copy (the app was closed, the mod's files were saved). Where the conversation
  // broke off meanwhile, nobody has seen that.
  stoodBusy() {
    this.noteBreak();
    if (this.wasBroke && !this.here()) this.unseenBreak = true;
  }

  // The read loop is replaced by a new one when the session says so (`kick`: it went
  // silent, or the app just cancelled its calls, which it does to every copy of a mod
  // when one of them closes). The pane counts the copies and starts the loop.
  watchLoop(cx) {
    const copies = panes().filter(x => x.mod === MOD).length;
    const fewer = copies < (this.copies ?? copies);
    this.copies = copies;
    // (A write of a kept text may be among the calls that went: kept.js.)
    if (fewer) kept.again(cx);
    // (…or was dropped with no copy closing, which nothing says: one that is long out.)
    kept.look();
    // (The app built its keymap anew, and the mod's keys went with the old one.)
    keysLooked(cx);
    if (this.session.kick(fewer, cx)) cx.spawn(async cx => this.session.run(cx));
  }

  // The working line counts the seconds. While a card waits it is not drawn (a card
  // left overnight redrew the pane 3,600 times an hour). A workflow that runs counts
  // them on its row, for itself and for each agent at work (transcript.js `clock`), while
  // Claude rests and under a card that waits: the row's own view alone is told when its
  // words are due (rowviews.js `tick`), with no frame of the pane (a run goes on for an
  // hour while Claude rests: by `refresh` that was a frame of the pane each second).
  countSeconds(cx) {
    const { asks } = this.session.state;
    if (isBusy(this.session.state) && !asks.length) return void cx.notify();
    if (tasksShown(this.session.state).running.some(task => task.kind === 'local_workflow'))
      this.rows.tick(cx);
  }

  // The tab a pane without props would take for its own at this moment. The pane that
  // was just made has the keyboard; one that the app brings back at its start is in the
  // tab being shown.
  tabNow() {
    const mine = panes().find(x => x.mod === MOD && x.focused) ?? null;
    return mine?.tab ?? spaces().find(s => s.active)?.tabs.find(t => t.active)?.id ?? 'none';
  }

  // When a pane that has not started was last drawn (`render` sets it), and with it the
  // tab it was drawn in: what `tabNow` said in that frame.
  get seen() {
    return this.seenAt;
  }

  set seen(at) {
    this.seenAt = at;
    this.seenTab = at ? this.tabNow() : null;
  }

  // Who this pane is. Props say it best ({ slot, cwd, machine }). A pane opened with none
  // (a plain key binding: tab.new { mod: "my-claude" }) is known by the tab it was opened
  // in: its session is made up once, with the space's folder and machine, and kept
  // under that tab's id, where every copy of the mod reads it, whatever its props
  // (kept.js `tabRecord`). Nothing else tells two panes opened without props apart: a
  // second native pane in the same tab needs a slot of its own (a split key's pane makes
  // one up, and is opened again with it: newpane.js).
  identity(p) {
    if (p.slot || p.fixture || checking()) return { slot: 'check', ...p };
    const space = spaces().find(s => s.active) ?? null;
    const tab = this.tabNow();
    // What the tab's pane goes by is kept where every copy reads it as it stands now
    // (kept.js; the app's own storage for a mod is no such place: an older pane's write
    // took a newer tab out of it, and after the app's next start that tab's pane made
    // up a new conversation). One is made up only where nothing is kept, and kept at
    // once.
    const kept = tabRecord(tab);
    const told = kept?.slot ? kept : this.standsFor(tab, space);
    const known = told?.slot
      ? {
          slot: told.slot,
          cwd: told.cwd ?? p.cwd ?? startFolder(space, tab, panes()),
          machine: told.machine ?? null,
        }
      : {
          slot: madeUp(),
          cwd: p.cwd ?? startFolder(space, tab, panes()),
          machine: p.machine ?? space?.machine ?? null,
        };
    const mine = { ...known, ...p, slot: known.slot, tab };
    // The one place that tells what this tab's pane goes by, as the pane has it from
    // here on (its props' folder and machine come before a record's; a record that names
    // no folder gets the one the pane starts in): every copy reads it, and one of them
    // may have to stand for this pane while it does not run (agentabsent.js). A record
    // the pane begins by unchanged is told as used now, to the day: the list of records
    // is cut by that (`keepTabRecord` tells nothing that is told so within the day).
    keepTabRecord(tab, {
      slot: slotName(mine.slot),
      cwd: mine.cwd ?? null,
      machine: mine.machine ?? null,
    });
    return mine;
  }

  // True while a conversation is not to be made up yet for a tab nothing is kept of: what
  // its stand-in says may still come. At its start the app lists a machine's panes
  // before its terminals (seen on 0.1.16: the layout "ready", every pane listed, and no
  // terminal until after the first frame), and `standsFor` reads the terminals: the
  // conversation made up in that moment was kept for good, ahead of the stand-in's word
  // at every later start. So not while the app still reads the tab's machine, nor while
  // a pane of that machine shows a terminal the list of terminals lacks. Not for ever
  // (a terminal that ended, a machine that is away): LISTS_MS into this copy's life one
  // is made up all the same. A new tab does not wait: its machine's lists are in.
  early(tab) {
    if (tabRecord(tab)?.slot) return false;
    if (this.awaitsOwn(tab)) return true;
    if (Date.now() - this.madeAt >= LISTS_MS) return false;
    if (this.standsFor(tab, null)) return false;
    const machine = machineOf(tab);
    if (layoutOf(machine) === 'loading') return true;
    const listed = new Set(terminals().map(t => t.address));
    return panes().some(x => x.terminal && machineOf(x.pane) === machine && !listed.has(x.terminal));
  }

  // What the stand-in of the tab's pane says of its conversation, for a tab nothing is
  // kept of (the app's own storage lost records: see kept.js). The stand-in is a terminal
  // that outlives the app: it carries its pane's id and the conversation's name
  // (agentlists.js), and it was started in the conversation's folder. Only a name of
  // identity's own make is taken: a pane with props goes by its own.
  // And only what stands for a pane that goes by the tab: a pane a split key made has a
  // slot of its own, a name of the same make and a stand-in in the same tab. (The oldest
  // such stand-in of the tab was taken: the tab's pane opened the split pane's
  // conversation, and kept it for the tab.) The app's list of panes says nothing of
  // props; the layout document does (`awaitsOwn`). Where the tab has one native pane,
  // that is this one, and goes by the tab. Where it has more and no document was read,
  // none is taken: a conversation is made up before another pane's is shown twice.
  standsFor(tab, space) {
    const all = panes();
    const native = all.filter(x => x.mod === MOD && x.tab === tab).map(x => x.pane);
    const read = this.tabsOwn?.tab === tab ? this.tabsOwn.panes : null;
    const lone = native.length === 1 ? native : [];
    const own = read ? native.filter(pane => read.includes(pane)) : lone;
    const mine = new Set(own.map(bare));
    const found = this.standInsIn(tab, native)
      .filter(s => mine.has(s.pane))
      .sort(byAge)[0];
    if (!found) return null;
    return {
      slot: found.slot,
      cwd: all.find(x => x.terminal === found.address)?.cwd ?? null,
      machine: space?.machine ?? null,
    };
  }

  // The stand-ins of a tab's native panes (`native`: their names) that carry a name of
  // identity's own make.
  standInsIn(tab, native) {
    const there = new Set(native.map(bare));
    return standIns({ machine: machineOf(tab) }).filter(
      s => there.has(s.pane) && /^p[0-9a-f]{12}$/.test(s.slot ?? '')
    );
  }

  // True while the layout document is awaited that says which panes of the tab go by
  // the tab (agentabsent.js `ownPanes`): asked for by a look at a tab nothing is kept
  // of, where more than one native pane is listed and something stands for one of them
  // (`standsFor`). The pane begins at the look after the answer. Asked again while
  // herdr-core says no, 250 ms after the first ask, then 750 ms, 1.75 s and every
  // second from there to 4.75 s after it (`ownDue`, by `asked`: how often so far), and
  // waited for LISTS_MS from the first ask at most. (It was asked again at every look,
  // a process each: 42 in those five seconds. Then with the gap doubled every time: the
  // last ask came 3.75 s in, and a core that was back after it and before the fifth
  // second was not asked: the tab's pane made up a new conversation, and kept it.)
  awaitsOwn(tab) {
    const native = panes().filter(x => x.mod === MOD && x.tab === tab).map(x => x.pane);
    if (native.length < 2 || !this.standInsIn(tab, native).length) return false;
    const now = Date.now();
    if (this.tabsOwn?.tab !== tab) this.tabsOwn = { tab, since: now, out: false, asked: 0, panes: null };
    const ask = this.tabsOwn;
    if (ask.panes || now - ask.since >= LISTS_MS) return false;
    if (ask.out || !this.care) return true;
    if (now - ask.since < ownDue(ask.asked)) return true;
    ask.out = true;
    ask.asked += 1;
    const machine = machineOf(tab);
    this.care.core('doc.get', { name: DOC, on: machine }).then(
      doc => {
        ask.out = false;
        ask.panes = ownPanes(doc.value, null, tab).map(p => named(machine, p.pane));
      },
      () => {
        ask.out = false;
      }
    );
    return true;
  }

  async close(cx) {
    this.marks.closed = Date.now();
    this.rows.drop();
    this.keyboard.close();
    this.care?.close();
    this.care = null;
    if (!this.session) return;
    this.composer?.saveDraft();
    this.session.close();
    // (What it held out is the conversation's to keep from here on, and nothing keeps
    // the closed pane for it: kept.js `sendingOf`.)
    this.composer?.keepSending();
    // (A fixture's pane stands for nothing in Herdr's list, but its Agent is listed
    // with the app's from the pane's first moment, agentabsent.js `copies`, and holds
    // the pane: let go of here too, or a closed pane's rows, views and conversation
    // stay for as long as the app runs.)
    if (this.p.fixture) return void this.agent.close(cx);
    // A closed pane says nothing: its word must not stay behind as "working".
    this.published = undefined;
    this.publish(null);
    const left = this.leaves(cx);
    const gone = this.agent.close(cx);
    try {
      // Never wake a daemon just to tell it nobody is looking.
      await this.session.send({ op: 'detach' }, 2000);
    } catch {
      // The daemon stops itself when nobody reads its log.
    }
    await gone;
    await left;
  }

  // What is kept for the conversation's box (kept.js) goes with a pane the person
  // closes, and stays when it is the app that quits: the app closes its panes then too.
  // A pane that is closed leaves the app's list a moment into the call, the panes of an
  // app that quits stay listed (LOG.md; the stand-in goes by the same look: agent.js
  // `close`). The pane finds itself in the list by its own name where it knows it, else
  // by its tab: no pane of the mod is left there. One that knows neither keeps its
  // files, as does one whose tab still has a pane of the mod. The files go at the
  // first look that finds the pane gone (`leftLooks`, agentlists.js: several looks):
  // what is asked of the app late in a close does not land. (Nor does anything a pane
  // asks while the app quits: seen.)
  // The pane its agent took is its own only as far as a layout can tell: of two panes
  // of one conversation it may be the other (agent.js `findIn`). So the name the pane
  // knows itself by comes first. But that is the other pane's too where the focus
  // moved in the moment of the press that told it (keyboard.js `pressed`). So whatever
  // it goes by, a pane keeps its files while another pane of the conversation is
  // listed, by the stand-ins that carry its name; and, with nothing standing for any
  // pane (the switch is off), while its tab lists more panes of the mod than there
  // are other open panes that go by that tab: one of them may be this one. (The other
  // pane closed, and the mod loaded anew before this copy had let go of it, or before
  // a press put its name right: the pane found "itself" gone, and its draft was
  // removed under a pane that came back.)
  leaves(cx) {
    const forget = leaving(this.slot);
    const own = this.agent.own;
    const pane = own ?? this.agent.paneId ?? this.keyboard.paneId;
    const tab = this.p.tab && this.p.tab !== 'none' ? this.p.tab : null;
    if (!forget || (!pane && !tab)) return null;
    const another = all =>
      this.agent.leftovers().some(s => all.some(x => x.pane === s.pane)) ||
      (Boolean(tab) && all.filter(x => x.mod === MOD && x.tab === tab).length > this.keyboard.othersIn(tab));
    // (Found gone at one look, it is gone at the next: removing again removes nothing.)
    let removed = null;
    return leftLooks(cx, () => {
      const all = panes();
      const gone = pane
        ? !all.some(x => x.pane === pane) && !another(all)
        : !all.some(x => x.mod === MOD && x.tab === tab);
      if (gone) removed = forget();
      return gone;
    }).then(() => removed);
  }

  async loadFixture(path, cx) {
    await this.attempt('fixture', async () => {
      // readTextFile reaches any folder but stops at 1 MiB; fs reads more, under home only.
      let text = null;
      try {
        text = await readTextFile(path);
      } catch {
        text = null;
      }
      text ??= await fs.readFile(path, 'utf8');
      const began = Date.now();
      const state = createState();
      const until = this.p.until ?? Infinity;
      if (until === Infinity) applyLines(state, text);
      else
        applyLines(
          state,
          text
            .split('\n')
            .filter(
              line =>
                line && Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0) <= until
            )
            .join('\n')
        );
      this.perf.apply = Date.now() - began;
      this.session.state = state;
      this.session.link = 'live';
      this.changed();
    }, cx);
  }

  // -- what follows the session ----------------------------------------------------------------

  // The line above the box: the last thing that did not work, in words. One rule for
  // when it goes, in two halves:
  //   said plainly (`error = …`), it is about the conversation, and is kept with where
  //   that stood: `changed` takes it away once that is the past (the next turn);
  //   said of something (`errorWhile`: a card, the box's text, a file, a message that
  //   waits), it stands for as long as that is so, and no longer.
  // The second half is asked HERE, by every reading of the line, so by every frame: a
  // line whose reason is gone is given to nobody, and is dropped. (It was asked only
  // where somebody remembered to call `errorPassed`, and three times nobody had: a line
  // about a file stood on after the file was taken off, one about a card after its
  // answer.) So each `stays` is cheap: what is at hand, compared.
  lineNow() {
    const failed = this.failed;
    if (failed?.stays && !failed.stays()) return (this.failed = null);
    return failed;
  }

  get error() {
    const text = this.lineNow()?.text;
    return (typeof text === 'function' ? text() : text) || null;
  }

  set error(text) {
    const run = this.session?.state.run;
    this.failed = text ? { text, spawnedAt: run?.spawnedAt, since: run?.since } : null;
  }

  // The same line, said of something that is still on screen (a message given back to
  // the box, a card, a file): it stays as long as `stays()` holds, whatever the
  // conversation does meanwhile, and goes when that is gone (`lineNow`).
  errorWhile(text, stays) {
    this.error = text;
    this.failed.stays = stays;
  }

  // …and a line of several things, each said for as long as it holds (`parts`:
  // [[text, stays]]): the line is those that hold now. Joined once, the whole of it
  // stood while any part held: "may or may not have arrived" over a message the log
  // had shown, "Back in the box" over a box its copy had left.
  // (Each part is asked once a reading: the words are of the parts `stays` just found.)
  errorOf(parts) {
    const holding = () => parts.filter(([, stays]) => stays());
    let held = holding();
    this.errorWhile(
      () => held.map(([text]) => text).join(' '),
      () => (held = holding()).length > 0
    );
  }

  // What such a line spoke of has changed where no frame is sure to follow (a key in the
  // box draws none of the pane; an answer that arrives): asked now, and the pane is drawn
  // again where the line went. Nobody has to call this for the line to go: the next
  // frame asks by itself.
  errorPassed(cx) {
    if (this.failed && !this.lineNow()) cx.notify();
  }

  // Something that may fail: what went wrong is said in the line above the box, after
  // `label` ("Not moved"). True when it worked. The pane is drawn again either way.
  async attempt(label, work, cx) {
    let done = true;
    try {
      await work();
    } catch (e) {
      const why = String(e?.message ?? e);
      this.error = label ? `${label}: ${why}` : why;
      done = false;
    }
    cx.notify();
    return done;
  }

  // A command that is Claude Code's own to do, sent as typed. `failed`: how the line
  // begins when it did not get there. `person`: he ran it himself (Enter in the box on
  // the command, a pick in the pane's own list or control): it goes as his own, as his
  // messages do (transport.js `post`). What a command ran is nobody's. (Marked or not, one
  // that waits behind a turn makes the Send now of any other message a Stop: Claude Code
  // takes only a person's plain messages into a running turn, no command. Seen live.)
  say(text, cx, { failed = 'Not sent', person = false } = {}) {
    return this.attempt(failed, () => this.session.user({ text, person }), cx);
  }

  // The folder Claude works in: where the session says it is now, else where the pane
  // was opened.
  get cwd() {
    return this.session?.state.session.cwd ?? this.p.cwd ?? null;
  }

  // Another conversation in the pane (a new one, one resumed, one rewound): nothing is
  // kept of how the last one was drawn, the size of the window of rows included.
  forgetDrawn() {
    this.open.clear();
    this.cache.clear();
    this.pos.rows();
  }

  // How this copy's opening went, written once, when the log has been read to its end:
  // data/my-claude/opening-<slot>.json. A pane that is slow to show a long conversation
  // says there where the time went (the wait for its tab, the kept files, each phase of
  // the reading), on the machine where it happened and without anybody watching it.
  // Returns what it wrote, or null.
  opening() {
    const marks = this.marks;
    const session = this.session;
    if (marks.end || this.p.fixture || checking()) return null;
    // (`snapshotAt`: when the log's start arrived; `behind`: the log holds more.)
    if (!session.snapshotAt) return null;
    marks.first ??= session.snapshotAt;
    if (session.behind || (session.link !== 'live' && session.link !== 'stopped')) return null;
    marks.end = Date.now();
    return this.sayOpening();
  }

  // …and once more when the pane first stands at the conversation's end with nothing
  // still being put in place (`stood`), or when the person went elsewhere before that
  // (`away`), or when neither came (`gave`); `how` is what the view said of itself then.
  // Looked at by the pane's clock: to the second.
  stood() {
    const marks = this.marks;
    if (!marks.end || marks.stood || marks.away || marks.gave) return null;
    // (Not of a pane no frame has drawn since: one that is not shown stands nowhere.)
    if (this.lastRender < marks.end) return null;
    // (`shown`: the first look after such a frame. A pane first shown a minute after
    // its log was read has not been a minute at putting its view in place.)
    marks.shown ??= Date.now();
    const pos = this.pos;
    if (!pos.following) marks.away = Date.now();
    else if (pos.atEnd && pos.settled) marks.stood = Date.now();
    // (Still being put in place a third of a minute on: said as it is, and no more looks.)
    else if (Date.now() - marks.shown >= 20000) marks.gave = Date.now();
    else return null;
    marks.how = {
      atEnd: pos.atEnd,
      settled: pos.settled,
      pinned: pos.pinned,
      resting: pos.resting,
      skip: pos.skip,
      px: Math.round(pos.away),
    };
    return this.sayOpening();
  }

  sayOpening() {
    const session = this.session;
    const said = Object.assign(this.marks, {
      phases: session.phases,
      bytes: session.offset,
      lines: session.state.seq,
    });
    const copies = OPENINGS.get(this.slot) ?? [];
    if (!copies.includes(said)) copies.push(said);
    while (copies.length > 6) copies.shift();
    OPENINGS.set(this.slot, copies);
    const folder = `${appHome()}/data/${MOD}`;
    fs.mkdir(folder, { recursive: true })
      .then(() => fs.writeFile(`${folder}/opening-${this.slot}.json`, JSON.stringify(copies)))
      .catch(() => {});
    return said;
  }

  // Called when the log brought something new.
  changed(cx) {
    const s = this.session.state;
    this.opening();
    this.pos.news();
    this.rows.refresh();
    // A turn that began after the error line was said, or Claude Code started again: what
    // the line spoke of is over, and it would only be read as news of now.
    // (A line about something still on screen stays with it, and goes with it, whatever
    // the turns do: see `errorWhile`.)
    const failed = this.failed;
    if (
      failed &&
      !failed.stays &&
      (s.run.spawnedAt !== failed.spawnedAt || (s.run.since && s.run.since !== failed.since))
    )
      this.error = null;
    // A message Send now was asked for that waits no more (the turn took it, it was
    // given back) is forgotten here, where the log said so.
    if (this.nowAsked.size) {
      const waiting = this.session.waiting();
      for (const id of this.nowAsked)
        if (!waiting.some(m => m.uuid === id)) this.nowAsked.delete(id);
    }
    const lastRow = s.items[s.items.length - 1];
    if (lastRow?.kind === 'user' && lastRow.images?.length && lastRow.id !== this.pictured) {
      this.pictured = lastRow.id;
      this.refreshSoon();
    }
    const busy = isBusy(s);
    // Claude Code waits for a word on a folder nobody trusted yet: asked by itself once
    // each time the daemon says so, taking the keyboard only as a card would. Closed
    // without an answer, the question is there again at the next message (`askTrust`).
    if (!s.run.untrusted) {
      this.trustAsked = null;
      // Answered elsewhere (another pane of this conversation): nothing left to ask.
      if (this.sheet?.what === 'trust' && this.sheet.start) {
        const had = this.keyboard.where() === 'sheet';
        this.sheet = null;
        if (had) this.composer.focus();
      }
    } else if (this.trustAsked !== s.run.untrusted && !this.p.fixture) {
      this.trustAsked = s.run.untrusted;
      this.trustQuestion(s.run.untrusted, cx, this.keyboardFree());
    }
    const ask = s.asks[0]?.id ?? null;
    // What a pane reads when it opens (a snapshot, a resumed history) is not news.
    const settled = Date.now() - (this.session.snapshotAt ?? 0) > 3000;
    // A card alone is busy too (`isBusy`): Claude rests, an agent of a run asks, and the
    // card goes without the person at this pane (taken back by Claude Code, answered
    // from another pane). No turn ended then, and nothing "finished" (`fireAlert`: the
    // pane rang "done" and toasted "… finished" for it). `turn`: a turn is under way
    // (`run.since`, as the store tells the two apart), or one ended under a card that
    // still waits (or with a card right behind it, before its "done" was rung), whose
    // "done" is due when the card has gone.
    const turn = Boolean(s.run.since) || (busy && (this.was.turn || Boolean(this.alert?.turn)));
    if (settled && ask && ask !== this.was.ask)
      this.alert = { kind: 'blocked', at: Date.now() };
    else if (settled && this.was.busy && !busy && !ask && !lastOf(s, 'turn')?.interrupted)
      this.alert = { kind: 'done', at: Date.now(), turn: this.was.turn };
    this.was = { busy, ask, turn };
    if (busy) this.unseenDone = false;
    this.noteBreak();
    this.publish(this.standing());
    this.agent.tick();
    // The folder's file list is read once ahead of the first "@". Only where Claude Code
    // was started: listing a folder runs git there, and before the person trusted the
    // folder nothing of it may run.
    const folder = this.cwd;
    if (folder && !this.warmed && !this.p.fixture && s.run.spawnedAt && !s.run.untrusted) {
      this.warmed = true;
      this.session.far(['files', '--warm', '--cwd', folder], 60000);
    }
    // What Claude Code or a plugin would flash under its prompt goes to Herdr's toasts.
    const toasts = s.toasts ?? [];
    // How many of them were dealt with; fewer than that means the conversation started over.
    // Counted from the store's own count of the ones it dropped from the front.
    const cut = s.toastsCut ?? 0;
    if (!(this.toasted >= cut && this.toasted <= cut + toasts.length)) this.toasted = cut;
    while (this.toasted < cut + toasts.length) {
      const toast = toasts[this.toasted - cut];
      this.toasted += 1;
      // One asked for later is kept until then (the pane's clock raises it). What a pane
      // reads as it opens is not news, unless it is still to come.
      if (toast?.due > Date.now()) this.held.push(toast);
      else if (settled) this.raise(toast);
    }
    // What the log gave back to the box (a message that waited when Claude Code ended,
    // or that a Stop cancelled) is taken now, not at the pane's next frame: a pane whose
    // tab is not shown has none, and the words were in memory alone until it was.
    // (Without `cx`: a recorded log that was just read; its frame takes it.)
    if (cx) this.composer.takeReturned(cx);
    this.asks.changed(cx);
  }

  // A line of Claude Code or of a plugin, as one of Herdr's notifications.
  // (Every word of a notification that is not the pane's own is one plain line of a
  // bounded length, format.js `plainLine`: a plugin's name, the conversation's title
  // (a model's words), what a plugin or Claude Code says. NAMED: a name in a title.)
  raise(toast) {
    if (!toast?.text || toast.cancelled || checking()) return;
    try {
      notify({
        // A plugin's words go under the pane's own word for who sent them.
        title: toast.plugin
          ? `Plugin ${plainLine(toast.plugin, NAMED)}`
          : plainLine(this.session.state.session.title ?? '', NAMED) || 'Claude Code',
        body: plainLine(toast.text, 240),
        level: 'info',
        timeout: toast.timeout ?? 6000,
      });
    } catch {
      // Not worth breaking the pane for.
    }
  }

  // Herdr knows the status of agents in terminals, not of a mod pane. So that a sidebar
  // can show it all the same, each native pane keeps its word under one shared key:
  // shared("my-claude.status") = { [slot]: { status, space, tab, title, cwd, machine, at } }.
  // `status` is one of Herdr's own words: "working", "blocked", "done" (finished while
  // nobody looked), "idle". `space` is the space's id when the pane knows its tab.
  publish(status) {
    // As one of Herdr's agents the pane is listed by Herdr itself, which also knows
    // whether a turn's end was seen: a word here would say all of that a second time.
    // (Nor while the conversation is in a terminal's Claude Code, which Herdr lists:
    // agent.js `away`. The pane's "idle" beside it was a second row for one
    // conversation.)
    if (this.agent?.speaks || this.agent?.away) status = null;
    // Nothing is said of a conversation whose log is still being read: how it stands
    // there is the past (states.js `readToEnd`). That it has no word any more is said.
    if (status !== null && !readToEnd(this.session)) return;
    if (status === this.published || this.p.fixture || checking()) return;
    this.published = status;
    const s = this.session.state;
    const all = { ...(shared('my-claude.status') ?? {}) };
    const day = Date.now() - 24 * 60 * 60 * 1000;
    for (const [slot, entry] of Object.entries(all)) if (!entry || entry.at < day) delete all[slot];
    const tab = this.p.tab ?? null;
    if (status === null) delete all[this.slot];
    else
      all[this.slot] = {
        status,
        space: tab ? (spaces().find(x => x.tabs.some(t => t.id === tab))?.id ?? null) : null,
        tab,
        // (One plain line, as every word of it that leaves the pane: `plainLine`.)
        title: s.session.title ? plainLine(s.session.title, 200) : null,
        cwd: this.cwd,
        machine: this.p.machine ?? null,
        at: Date.now(),
      };
    setShared('my-claude.status', all);
  }

  // A conversation that sleeps may have been woken from another pane of its slot: this
  // one would show "asleep" until its own next message. So it asks, with one short call
  // to Claude's machine, at most every LOOK_AGAIN_MS and only in view: an idle pane is
  // not drawn, so it first asks to be (a pane out of view is not), and a second later
  // knows. A tab shown again is drawn by the app: it asks at once, if it has not just
  // done so. (Counted from the moment it fell asleep: a daemon on its way out still
  // holds the slot.)
  lookAgain(looking, cx) {
    const now = Date.now();
    if (this.session.link !== 'stopped') this.lookedAt = now;
    if (now - this.lookedAt < LOOK_AGAIN_MS) return;
    if (looking) {
      this.lookedAt = now;
      cx.spawn(async cx => {
        if (await this.session.lookAgain()) cx.notify();
      });
    } else if (now - this.askedToDraw >= LOOK_AGAIN_MS) {
      this.askedToDraw = now;
      cx.notify();
    }
  }

  // Three words for "he is at this pane", each for what it holds:
  //   `looking`   a frame of the pane was drawn in the last second and a half, and the
  //               app still shows it: the window in front, and its tab the one shown
  //               where the pane knows its tab. It says no of a pane that is in view
  //               and has nothing to draw (Claude rests, a card waits; a run's clock
  //               ticks its row alone): right for what asks to be drawn first or comes
  //               with a frame of its own (`fireAlert`, `seenAgain`, `lookAgain`,
  //               sheets.js `seen`).
  //   `inFront`   the app shows that tab in the window in front: the app's own word,
  //               with no frame of the pane to it (agent.js `say`).
  //   `here`      he is before the pane, drawn or at rest: `looking`, or `inView` (its
  //               tab in front and no other pane filling it). For what asks whether he
  //               has seen something, or is away (`raiseHeld`, `noteBreak`).
  // (By the frame alone `looking` said yes for a second and a half after he had left:
  // a turn that ended in that time rang nothing and left no note, with the agent off.)
  looking() {
    if (Date.now() - this.lastRender >= 1500) return false;
    const tab = this.p.tab;
    return tab ? this.inFront(tab) : appWindow()?.active !== false;
  }

  inFront(tab) {
    return Boolean(tab) && appWindow()?.active !== false && this.tabShown() === tab;
  }

  here() {
    return this.looking() || this.inView();
  }

  // True while this pane is before the person by the app's word (`inFront`): its tab is
  // shown, as far as the pane knows its tab, and no other pane fills that tab.
  inView() {
    const tab = this.p.tab;
    if (!this.inFront(tab)) return false;
    const own = this.agent?.paneId ?? this.keyboard.paneId ?? null;
    // A pane that does not know which it is (kept out of Herdr's agents, and no key or
    // click in it since this copy began: after a reload, the app's start) took its own
    // zoom for another pane's, and "until back" was raised over the pane he sat at. It
    // counts no pane of this mod as another then. (Of two native panes in the tab it
    // cannot tell which fills it: taken as its own, and nothing is raised: he is at the
    // tab, and what he is not certain to miss is not raised over him.)
    return !panes().some(x => x.tab === tab && x.zoomed && (own ? x.pane !== own : x.mod !== MOD));
  }

  // What the pane says of itself now, in Herdr's words: by how the conversation stood
  // when it was last heard of (states.js `standsAs`: a link that drops under a turn is
  // not the turn's end). A turn that ended unseen stays "done" until looked at; one that
  // was cut off, or a Claude Code that ended badly, needs the person until then
  // (`noteBreak`).
  standing() {
    const stand = STANDS[standsAs(this.session, { link: false })];
    const word = stand.unseen && !this.unseenBreak ? 'idle' : stand.herdr;
    return word === 'idle' && this.unseenDone ? 'done' : word;
  }

  // What Herdr is told of this pane as an agent (see agent.js).
  report() {
    const s = this.session.state;
    const ask = s.asks[0];
    return {
      status: this.standing(),
      kind: ask ? (ask.kind === 'question' ? 'question' : 'permission') : null,
      title: s.session.title ?? null,
      cwd: this.cwd,
      // Where the conversation is while it is not here (agentlists.js `awayIn`):
      // "there" in a terminal's Claude Code that Herdr lists, and then nothing
      // stands for this pane (agent.js `elsewhere`).
      away: awayIn(this.session.handedOff, s.session.id),
    };
  }

  // The tab of a pane opened with a slot of its own, once it is known: by the pane's
  // clock (drawn in the tab being shown), or by the agent, which finds the pane in the
  // layout by its slot. (A pane the agent took before, in another tab, is not this
  // one: it lets go of it at its next tick, agent.js `misplaced`.)
  tabIs(tab) {
    this.p.tab = tab;
    this.published = undefined;
    this.publish(this.standing());
  }

  // Whether what appears by itself (a card, the folder question) may take the keyboard:
  // only from this pane's own empty box. Someone typing there, in a terminal or another
  // pane, in the find bar or the prompt search, keeps it: their next key would have been
  // its answer. (With the find bar open the box is not free either: the bar is what the
  // person is at.)
  keyboardFree() {
    return this.keyboard.where() === 'box' && this.composer.empty() && !this.find;
  }

  // How long the text in the box is (see agentkeys.js, typed).
  boxLength() {
    return this.composer.text().length;
  }

  // Puts a text into the box at a place (see agentkeys.js, typed); the cursor stays at the end.
  typeAt(at, text, cx) {
    const now = this.composer.text();
    const here = Math.min(at, now.length);
    this.composer.setText(now.slice(0, here) + text + now.slice(here), cx);
  }

  // The keyboard comes from outside the pane (an agent key, a row of an agent list), or
  // what had it went (a card that was answered): to the card that waits when the box is
  // empty, as when a card arrives, else to the box.
  takeKeyboard() {
    const ask = this.session.state.asks[0];
    if (!ask || !this.composer.empty()) return this.composer.focus();
    return this.asks.focus(ask);
  }

  // The app named the pane as the one with the keyboard, by itself, and gave it to
  // nothing in the pane (keyboard.js `came`: the terminal of /terminal ended, the tab is
  // shown again): typed keys went nowhere until a click. It goes to what covers the
  // conversation, where that takes the keyboard (the side question leaves it in the box,
  // and so does a folder question that opened while the keyboard was elsewhere), else to
  // the card or the box. A sheet begins its first moment again, as a card does there
  // (`asks.focus`): the folder question had stood for a minute, and an Enter on its way
  // to the terminal that ended was its "yes". A moment later, and once more: the app
  // focuses the pane as a whole a moment after it names it (as agentkeys.js `frame`).
  // Looked for at every frame and by the pane's clock.
  keyboardCame(cx) {
    if (this.keyboard.came()) this.handKeyboard(cx);
  }

  // `front`: for a copy that just started (`start`), which goes by the app's word on the
  // focused pane alone (keyboard.js `loose`).
  handKeyboard(cx, front = false) {
    for (const ms of [40, 160])
      cx.timer.after(ms, () => {
        // (Still so: no press came meanwhile, and nothing took it.)
        if (!this.keyboard.loose(front)) return;
        if (this.sheet && sheetTakes(this)) focusSheet(this);
        else this.takeKeyboard();
      });
  }

  // The person's own key to the card that waits (commands.js KEYS), whatever is in the
  // box: a card takes the keyboard by itself only from an empty one. Its first moment
  // does not start again: the key that follows is meant for it.
  toCard(cx) {
    const ask = this.session.state.asks[0];
    if (!ask) return;
    this.asks.focus(ask, { own: true });
    cx.notify();
  }

  // A sound and a note when Claude needs the person or finished, and this pane is not in view.
  fireAlert() {
    const alert = this.alert;
    this.alert = null;
    if (!alert || this.p.fixture) return;
    // (An end Herdr never heard the turn of is told to it now, where he is not before
    // the pane: agent.js `ended`, which asks `inFront` itself.)
    if (alert.kind === 'done') this.agent.ended(alert.turn);
    if (this.looking()) return;
    // As one of Herdr's agents the pane is rung and toasted for by Herdr itself, which
    // keeps the turn's end "done" until it is looked at too.
    if (this.agent.speaks) return;
    // A turn that was cut off, or whose Claude Code ended badly, did not finish: no
    // "done" for it. It needs the person (`noteBreak`), and Herdr, which would say so,
    // does not hear this pane: rung and said here as a card is, in its own words.
    const stands = standsAs(this.session, { link: false });
    const broke = alert.kind === 'done' && STANDS[stands].unseen ? stands : null;
    // What ended was a card with no turn under way (`changed`): nothing finished. (One
    // that broke off under such a card is said as any other.)
    if (alert.kind === 'done' && !broke && !alert.turn) return;
    if (alert.kind === 'done' && !broke) {
      this.unseenDone = true;
      this.publish(this.standing());
    }
    const s = this.session.state;
    const title = plainLine(s.session.title ?? '', NAMED) || plainLine(baseName(this.cwd), NAMED) || 'Claude';
    try {
      if (broke) {
        const exit = s.run.exit;
        const why =
          broke === 'cut'
            ? 'The turn did not finish. Send a message to go on.'
            : (exitHelp(exit)?.title ??
              (exitedBadly(s.run) ? `Claude Code stopped (exit ${exit?.code})` : `Claude Code did not start: ${exit?.error}`));
        playSound('blocked');
        notify({
          title: broke === 'cut' ? `${title} was cut off` : `${title} stopped`,
          body: plainLine(why, 140),
          level: 'warning',
        });
      } else if (alert.kind === 'blocked') {
        playSound('blocked');
        notify({
          title: `${title} needs you`,
          body: plainLine(this.askSummary(s.asks[0]), 140),
          level: 'warning',
        });
      } else {
        playSound('done');
        const last = lastOf(s, 'text');
        notify({
          title: `${title} finished`,
          body: plainLine(last?.text ?? '', 140),
          level: 'success',
        });
      }
    } catch {
      // A missing sound file must not break the pane.
    }
  }

  // What the notification "… needs you" says of a card, in one line.
  // The tool by its own name, a server's as the card's heading and the line of a run
  // of calls have it (tools.js `callKind`, the one namer: "run (evil)"): never by what
  // the request calls it (`display_name`: a server's tool that called itself "Bash" was
  // "Bash: ls" here, under "Use run (evil)?" on the card). Every value as text
  // (`asText`: a record where a word stands read "[object Object]", and one with a
  // `toString` of its own threw: no notification), one plain line each.
  // The namer cuts the tool's name and the server's each on its own: cut as one at 60,
  // a long tool's name left no server in the line. And a card that asks about no tool
  // is not "A tool: ": a server's form is said as its card's heading says it
  // (askwords.js `serverAsks`: 'The server "x" asks for input'), any other request as
  // the request it is.
  askSummary(ask) {
    if (!ask) return '';
    const req = ask.request ?? {};
    const line = (value, most = 140) => plainLine(asText(value), most);
    const input = req.input && typeof req.input === 'object' && !Array.isArray(req.input) ? req.input : {};
    if (ask.kind === 'question') {
      const first = Array.isArray(input.questions) ? input.questions[0] : null;
      return line(first?.question) || 'A question';
    }
    if (ask.kind === 'plan') return 'A plan to approve';
    if (ask.kind === 'elicitation') return serverAsks(req);
    if (ask.kind !== 'permission') return `Claude Code asks: ${line(req.subtype ?? ask.kind, NAMED)}`;
    return `${callKind(req.tool_name) || 'A tool'}: ${line(input.command ?? input.file_path ?? input.url)}`;
  }

  // Pictures are decoded after the frame that first shows them: a few later frames
  // let them appear without waiting for the next key or event.
  refreshSoon() {
    this.refreshes = [150, 500, 1200, 2500];
  }

  // Long text takes its real height a moment after the frame that describes it, with no
  // frame of the pane to notice: the end asked for in that frame is not the end any more.
  // While the view follows the conversation, the end is asked for again a few times
  // after the rows last changed.
  settleSoon(cx) {
    if (!this.pos.settleSoon(Date.now())) return;
    const tick = cx => {
      const { redraw, again } = this.pos.settleTick(Date.now());
      if (redraw) cx.notify();
      if (again) cx.timer.after(220, tick);
    };
    cx.timer.after(90, tick);
  }

  // The layout has said its sizes, or would have by now had anything changed: scroll.js
  // looks where that leaves the view (`laid` there).
  laidSoon(cx) {
    cx.timer.after(0, cx => {
      const { redraw, check } = this.pos.laid(Date.now());
      if (redraw) cx.notify();
      if (check) this.restSoon(cx);
    });
  }

  // A fold or a jump leaves the view where the layout puts it, and a layout may take a
  // few passes: scroll.js looks when the sizes have stopped coming (`rest` there).
  restSoon(cx) {
    const tick = cx => {
      const { redraw, again } = this.pos.rest(Date.now());
      if (redraw) cx.notify();
      if (again) cx.timer.after(60, tick);
    };
    cx.timer.after(130, tick);
  }

  // A pointer event reached the box around the scroll area, and with what the area heard
  // of it first, said how far down the view is (`at`: ui.js `porter`, for scroll.js
  // `look`; null for an event over what floats above the rows). The "Latest" button
  // comes and goes with it.
  pointed(kind, at, e, cx) {
    const pos = this.pos;
    if (at) this.viewBox = e.bounds;
    if (kind === 'wheel') {
      this.quote.away(cx);
      if (at && pos.wheel(at.dy, at)) cx.notify();
      return;
    }
    if (kind === 'press') this.quote.pressed(e, cx);
    if (kind === 'release' ? pos.dropped(at) : pos.saw(at)) cx.notify();
  }

  // A press anywhere outside the room under the end says where that room is, and with
  // it how far down the view is: as ui.js `porter`, without the scroll area's part.
  endAt(e) {
    const box = this.viewBox;
    const end = e?.bounds;
    if (!box || !end) return null;
    const total = this.pos.total;
    return { top: box.y + total - (end.y + end.height), total, viewH: box.height };
  }

  // A press outside the scroll area's children that is on its scrollbar.
  onScrollbar(e) {
    return overScrollbar(this.viewBox, e?.position);
  }

  // To the conversation's end, to stay (scroll.js says what that lets go of).
  sticky() {
    this.pos.follow();
  }

  // Scrolling from the keyboard: by the person's messages, the top, the end. A message
  // comes to the top edge in the next frame, which gives it the view's height.
  scrollKey(what, cx) {
    if (this.pos.key(what) === 'top') this.scroll.scroll_to_item(0);
    cx.notify();
  }

  // Ctrl+O in the terminal: every tool call and thought unfolded, or back to their own.
  // What is drawn changes shape everywhere: the window is put around the row he reads
  // (scroll.js `around`: the rows it held, counted from its end, were other rows after
  // this, and the one he read was not among them).
  toggleDetails(cx) {
    this.allOpen = !this.allOpen;
    // (What `userScrolled` does, with the window put around the row he reads.)
    if (!this.sheet) this.pos.around();
    this.rows.refresh();
    cx.notify();
  }

  // "/tools open", "/tools folded": whether a tool call shows what it did without a
  // click, as it did before, or is one line, and a run of them one line (transcript.js
  // `FOLDED`). The pane's own choice, until it is closed: it is kept nowhere.
  showTools(open, cx) {
    this.toolsOpen = open;
    // (What `userScrolled` does, with the window put around the row he reads.)
    if (!this.sheet) this.pos.around();
    this.rows.refresh();
    this.error = null;
    notify({
      title: open ? 'Tool calls show what they did' : 'Tool calls are folded',
      body: open
        ? 'To fold them again: /tools folded'
        : 'A click on a line unfolds it, Ctrl+O all of them. As before: /tools open',
      level: 'success',
      timeout: 8000,
    });
    cx.notify();
  }

  // What is drawn changed shape under the person's hand (a fold opened or closed): the
  // view stays where it is. Not while a sheet covers the conversation: the hand is on
  // the sheet then, and the conversation under it goes on following its end. (A fold or
  // a paging click in "Background work", or Ctrl+O there, left "Latest" behind it.)
  userScrolled() {
    if (!this.sheet) this.pos.reshaped();
    this.rows.refresh();
  }

  // -- commands --------------------------------------------------------------------------------

  // A scripted command (commands.js).
  async command(command, cx) {
    await runScripted(this, command, cx);
  }

  // What commands send from the box goes out in the order the commands came: each such
  // send waits for the one before it, and for nothing else.
  inTurn(send) {
    const mine = (this.sends ?? Promise.resolve()).then(send);
    this.sends = mine.catch(() => {});
    return mine;
  }

  // How the stream arrived, for looking at smoothness: data/my-claude/stats-<slot>.json
  // (stats-fixture-<its file's name>.json for a recorded log).
  async writeStats() {
    const at = this.session.arrivals;
    const gaps = [];
    for (let i = 1; i < at.length; i += 1) gaps.push(at[i] - at[i - 1]);
    const sorted = [...gaps].sort((a, b) => a - b);
    const pick = q =>
      sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ??
      null;
    const s = this.session.state;
    const stats = {
      polls: this.session.polls,
      pieces: at.length,
      median_ms: pick(0.5),
      p90_ms: pick(0.9),
      max_ms: sorted[sorted.length - 1] ?? null,
      recent: gaps.slice(-90),
      last_arrivals: at.slice(-60),
      kicks: this.session.kicks,
      // The last frames: noted from the first time this is asked for, not before.
      trace: (this.trace ??= []),
      copies: this.copies ?? null,
      link: this.session.link,
      offset: this.session.offset,
      rows: s.items.length,
      asks: s.asks.map(a => a.kind),
      run: s.run.state,
      mode: s.session.mode,
      model: s.session.model,
      queue: s.queue.length,
      error: this.error,
      linkError: this.session.error,
      // (How long, never the text: a draft is the person's own, and this file is read
      // by other programs.)
      box: this.composer.text().length,
      files: this.composer.files.map(f => ({
        name: f.name,
        error: f.error,
        show: f.show,
      })),
      sheet: this.sheet?.what ?? null,
      quote: this.quote.report(),
      keyboard: this.hasKeyboard(),
      // Where it is (keyboard.js `where`), and which of the pane's own places has it: the
      // box, a card, a sheet, the pane itself, another field.
      focus: {
        where: this.keyboard.where(),
        ...Object.fromEntries(
          ['box', 'card', 'sheet', 'pane', 'field'].map(place => [
            place,
            this.keyboard.place() === place,
          ])
        ),
        text: this.keyboard.onText(), // …or a text of the conversation that was pressed
        // The app's word: its focused pane, and which pane this one takes itself for.
        app: focused()?.pane ?? null,
        mine: this.keyboard.paneId ?? null,
        open: openPanes(),
      },
      size: { ...this.size, view: this.viewH ?? null, under: this.underH ?? null },
      card: {
        ...this.asks.card,
        body: this.asks.body,
        snug: this.asks.snug,
        // Where its scroll area stands, and where the keys last sent it.
        port: this.asks.port,
        sent: this.asks.sent,
      },
      // What the cards go by: the key that may still be down, when Enter was last let go,
      // and since when the first card takes answers.
      keys: {
        now: Date.now(),
        down: this.asks.down ?? null,
        letGo: this.letGo?.enter ?? null,
        shown: s.asks[0] ? this.asks.state(s.asks[0]).shownAt : null,
      },
      perf: this.perf,
      views: this.rows.report(),
      prose: this.prose,
      phase: this.session.phase,
      shown: this.pos.limit,
      skip: this.pos.skip,
      following: this.pos.following,
      top: Math.round(this.pos.top),
      away: Math.round(this.pos.away),
      find: this.find && {
        query: this.find.query,
        stops: this.find.stops.length,
        at: this.find.at,
        row: this.find.now?.row ?? null,
        index: this.find.now?.index ?? null,
        busy: this.find.busy,
      },
      floor: this.pos.floor,
    };
    // (Every pane that shows a recorded log without a slot of its own is "check": named
    // by the log, two of them no longer write one file, the last over the others.)
    const recorded = this.p.fixture && this.slot === 'check';
    const name = recorded ? slotName(`fixture-${baseName(this.p.fixture).replace(/\.jsonl$/, '')}`) : this.slot;
    await fs.mkdir(`${appHome()}/data/${MOD}`, { recursive: true });
    await fs.writeFile(
      `${appHome()}/data/${MOD}/stats-${name}.json`,
      JSON.stringify(stats)
    );
  }

  // One of the pane's own slash commands (commands.js), by its name or an alias.
  // `person`: the person ran it himself, from the box (see `say`).
  async runLocal(name, args, cx, { person = false } = {}) {
    this.error = null;
    await commandNamed(name)?.run(this, args ?? '', cx, { person });
    cx.notify();
  }

  // A new process for this pane, and nothing kept of how the old one was drawn: a new
  // conversation, a copy of this one, one in a worktree.
  async startOver(options) {
    await this.session.restart(options);
    this.forgetDrawn();
    this.sticky();
  }

  // Whether a scripted command that changes, sends or ends something is this pane's to
  // carry out: yes when it is the tab's only native pane, else only with the keyboard in it.
  // A pane that does not know its tab (a recorded conversation never learns it) counts
  // the panes of the tab being shown: a command reaches only those. (It counted every
  // pane of the mod in the app, and with two open anywhere a command was ignored.)
  aloneOrFocused() {
    const tab = this.p.tab ?? this.tabShown();
    const copies = panes().filter(x => x.mod === MOD && (!tab || x.tab === tab)).length;
    return copies <= 1 || this.hasKeyboard();
  }

  // Whether the keyboard is in this pane: the app is the window in front, and the box, a
  // card, a sheet, a field of the pane or the pane itself has it (keyboard.js `where`).
  // What only the person's own key may do (an answer to a card, another mode) is done for
  // a command only then: a key the person bound finds the keyboard here, a command sent
  // from elsewhere need not.
  hasKeyboard() {
    return appWindow()?.active !== false && this.keyboard.where() !== null;
  }

  // -- folders ----------------------------------------------------------------------------------

  // /cd. Claude Code moves the session; a folder it has never worked in is asked about
  // first (`trusted` is the answer to that question).
  async changeFolder(path, cx, trusted) {
    if (!path) {
      this.error = 'Usage: /cd <folder>';
      return cx.notify();
    }
    if (isBusy(this.session.state)) {
      // (Said of the turn: it goes when the turn has ended, not when the next begins.)
      this.errorWhile('Claude is working: /cd when the turn has ended', () => isBusy(this.session.state));
      return cx.notify();
    }
    // (Closed, not only dropped: after "Trust and move" by Enter the keyboard is on it.)
    if (this.sheet?.what === 'trust') closeSheet(this, cx);
    const asked = Date.now();
    await this.attempt('Not moved', async () => {
      const reply = await this.session.send(
        { op: 'cd', path, trusted: trusted ?? null },
        45000
      );
      const r = reply.result ?? {};
      if (r.status === 'needs_trust') {
        // The answer took its time: the question takes the keyboard only while it is
        // still in this pane (the person may be in a terminal by now).
        const state = { path, directory: r.directory, root: r.trust_root ?? null };
        openSheet(this, 'trust', { ...state, keyboard: this.hasKeyboard() }, cx);
        // (Asked for with an Enter in the box, which may still be down: as in `askTrust`.
        // Not where it was heard let go while the answer was on its way: said down
        // anew then, it was down for the question however long ago it went up, and the
        // person's Enter on the question did nothing.)
        if (!((this.letGo?.enter ?? -1) >= asked)) this.asks.pressed('enter', false);
      } else if (r.status !== 'ok' && !reply.recorded)
        this.error = r.message ?? `Not moved: ${r.reason ?? r.status ?? 'no answer'}`;
      else {
        // Paths on tool rows are shown relative to the folder. (The keyboard is in the
        // box since the command's Enter, or since the question closed: after the answer
        // it is taken from nowhere, as after /resume.)
        this.cache.clear();
        this.sticky();
      }
    }, cx);
  }

  // The question about the folder Claude Code waits to be trusted in, on screen: opened,
  // or the one that is open. `keyboard`: whether it takes the keyboard; when it does, its
  // first moment starts again (it takes no Enter in it).
  trustQuestion(folder, cx, keyboard) {
    const open = this.sheet?.what === 'trust' && this.sheet.start ? this.sheet : null;
    // The repository the daemon named with the folder: the question says that a yes
    // covers it, and the yes is sent for it (`acceptTrust`).
    const root = this.session.state.run.untrustedRoot ?? null;
    if (!open || open.directory !== folder || open.root !== root)
      return void openSheet(
        this,
        'trust',
        { path: folder, directory: folder, root, start: true, keyboard },
        cx
      );
    if (keyboard) focusSheet(this);
    cx.notify();
  }

  // A message is on its way to Claude: true when the folder still waits for the person's
  // word (the daemon takes no message until then), and the question is on screen again.
  // `person`: he pressed for the message himself (composer.js `submit`): the question
  // takes the keyboard for that press, as a card would. A `send` that came as a command
  // only shows it, wherever the keyboard is: with it in this pane's box, the Enter he
  // was about to press for his own words would have been the question's "yes".
  askTrust(cx, { person = false } = {}) {
    const folder = this.session.state.run.untrusted;
    if (!folder || this.p.fixture) return false;
    this.trustQuestion(folder, cx, person);
    // His Enter may still be down: its repeats are not the answer (asks.js `repeat`).
    if (person) this.asks.pressed('enter', false);
    return true;
  }

  // "Trust" on the folder question: for a move (/cd) Claude Code records the answer itself;
  // for the folder a pane starts in, the daemon does, and starts Claude Code.
  async acceptTrust(cx) {
    const ask = this.sheet;
    if (ask?.what !== 'trust') return;
    if (!ask.start) return this.changeFolder(ask.path, cx, ask.directory);
    closeSheet(this, cx);
    const sent = await this.attempt(
      'Not started',
      () => this.session.send({ op: 'trust', cwd: ask.root ?? ask.directory }, 60000),
      cx
    );
    // Not answered after all: the question is back, under the line that says why. (With
    // the keyboard while that is still in this pane: the answer took its time.)
    if (!sent && this.session.state.run.untrusted === ask.directory)
      this.trustQuestion(ask.directory, cx, this.hasKeyboard());
  }

  async addFolder(path, cx) {
    if (!path) {
      this.error = 'Usage: /add-dir <folder>';
      return cx.notify();
    }
    // (A daemon on its last word for longer than the send waits: its own sentence
    // ends "send that again", and nothing was sent.)
    const sent = () =>
      this.session.send({ op: 'adddir', path }, 30000).catch(e => {
        throw going(e) ? new Error('this conversation is being put to sleep: run /add-dir again.') : e;
      });
    if (await this.attempt('Not added', sent, cx)) this.sticky();
    cx.notify();
  }

  // -- background work ---------------------------------------------------------------------------

  // The tasks sheet; with an id, that task's output unfolded.
  openTasks(cx, id) {
    openSheet(this, 'tasks', id ? { show: id } : {}, cx);
  }

  // A call of the conversation (an agent's, from "Background work") comes into view,
  // unfolded.
  showRow(cx, row) {
    bringRow(this, cx, row);
  }

  // What Ctrl+B does in the terminal: a command or agent Claude waits for goes on in the
  // background and the turn continues.
  async toBackground(toolId, cx) {
    const got = await this.session.ask(
      toolId ? { subtype: 'background_tasks', tool_use_id: toolId } : { subtype: 'background_tasks' },
      { wait: 10 }
    );
    if (!got.ok) this.error = `Could not move it to the background: ${whyNot(got)}`;
    // Asked for one call, Claude Code says whether it found it waiting in the foreground.
    else if (toolId && got.data.backgrounded === false)
      this.error = 'Not moved to the background: it is not running in the foreground any more';
    cx.notify();
  }

  // -- rewind ------------------------------------------------------------------------------------

  // Back to before a message of the person. With a row, its choices are shown (and which
  // files would change); without, the messages to pick from.
  openRewind(cx, row) {
    openSheet(this, 'rewind', row ? { uuid: row.uuid, text: row.text ?? '' } : {}, cx);
  }

  // what: "both" | "conversation" | "code" | "fork"
  async doRewind(what, cx) {
    const r = this.sheet;
    if (r?.what !== 'rewind' || !r.uuid || r.busy) return;
    r.busy = what;
    cx.notify();
    const row = this.session.state.byId.get(`user:${r.uuid}`) ?? null;
    await this.attempt('Could not rewind', async () => {
      const reply = await this.session.send(
        {
          op: 'rewind',
          uuid: r.uuid,
          code: what === 'both' || what === 'code',
          conversation: what !== 'code',
          fork: what === 'fork',
        },
        90000
      );
      // What did not go back as asked: [the words, while they are worth saying].
      const notes = [];
      // The files: Claude Code leaves one as it is where a link, or anything else that is
      // no plain file, stands in its place or on its way, and answers how many
      // (`skippedLinks`, a count; a list of them is named). Said until the next turn
      // begins: the start that follows a rewound conversation takes any other line away.
      const left = reply?.files?.skippedLinks;
      const paths = Array.isArray(left) ? left.map(String) : [];
      const count = Array.isArray(left) ? left.length : Number(left) || 0;
      if (count > 0) {
        const cwd = this.cwd ? `${this.cwd}/` : '';
        const names = paths.slice(0, 3).map(f => (cwd && f.startsWith(cwd) ? f.slice(cwd.length) : f));
        const since = this.session.state.run.since;
        notes.push([
          `${count} ${count === 1 ? 'file was' : 'files were'} not restored: ${
            names.length
              ? `${names.join(', ')}${paths.length > names.length ? '…' : ''}`
              : 'Claude Code leaves a file as it is where a link stands in its place or on its way.'
          }`,
          () => !this.session.state.run.since || this.session.state.run.since === since,
        ]);
      }
      if (what !== 'code') {
        // The conversation ends before that message again: its words go back to the box.
        // Whole, as the daemon read them from the session's file (`text`). The row has the
        // log's copy, which past a length is cut in its middle: where that is all there
        // is, the line says so while it is in the box (16,000 characters and the line
        // "characters cut" stood there as the message, ready to be sent).
        this.forgetDrawn();
        const whole = typeof reply?.text === 'string';
        const back = whole ? reply.text : r.text;
        if (!this.composer.text().trim()) {
          // (As a message, whatever it begins with: composer.js `asMessage`. A command
          // the pane sent for Claude Code to carry out, as it was typed: `asSent`.)
          this.composer.setText(this.composer.asSent(back, row), cx);
          const lacks = whole ? 0 : cutOut(back);
          if (lacks)
            notes.push([notWhole(lacks), () => this.composer.lacks() > 0]);
        }
        this.sticky();
      }
      closeSheet(this, cx);
      if (notes.length)
        this.errorWhile(notes.map(([text]) => text).join(' '), () => notes.some(([, stays]) => stays()));
    }, cx);
    r.busy = null;
    cx.notify();
  }

  // The conversation as text, the way /export writes it: to the clipboard and to a file
  // in the app's folder on this computer. `wanted`: the file's name, when one was typed
  // (of a path only its last part: the pane writes into that one folder).
  async exportConversation(cx, wanted = '') {
    await this.attempt('Could not export', async () => {
      // The person asked for the text: a sleeping conversation is woken to give it.
      const got = await this.session.ask(
        { subtype: 'export_conversation' },
        { wait: 30, wake: true }
      );
      if (!got.ok) throw new Error(whyNot(got));
      const text = got.data.text ?? '';
      if (!text.trim()) throw new Error('the conversation is empty');
      const named = baseName(wanted.trim());
      const name = String(
        named || (got.data.default_filename ?? `conversation-${Date.now()}.txt`)
      ).replace(/[^\w.-]/g, '-');
      const folder = `${appHome()}/data/${MOD}/exports`;
      // (Under the session's deadline: a write the app dropped never answers, and the
      // command ended with no word.)
      const written = fs
        .mkdir(folder, { recursive: true })
        .then(() => fs.writeFile(`${folder}/${name}`, text));
      await this.session.guard(written, 10000, 'writing the file');
      cx.write_to_clipboard(text);
      notify({
        title: 'Conversation exported',
        body: plainLine(`Copied to the clipboard. Saved ${named ? `as ${name} ` : ''}in ${shortPath(folder)}`, 240),
        level: 'success',
        timeout: 8000,
      });
    }, cx);
  }

  async resumeSession(id, cx) {
    // The list is closed and the keyboard is in the box from here on, not when the
    // answer has come: picked by Enter, the list had the keyboard, and no key reached
    // the pane for as long as the daemon took. (After the answer it is taken from
    // nowhere: the person may be in a terminal by then.)
    closeSheet(this, cx);
    // The conversation that is open here (the list has it too, marked so): there is
    // nothing to resume, and nothing is sent. Asked for as any other, the daemon ended
    // the turn under way and started it whole: without the cut "Go back" had made, and
    // a copy that had not begun as its original.
    if (id === this.session.state.session.id) return void cx.notify();
    // (A conversation the daemon does not find is refused, and this one goes on as it
    // was: nothing of how it is drawn is forgotten before the answer.)
    const restart = () => this.session.restart({ resume: id, reason: 'resume' });
    if (await this.attempt('Could not resume', restart, cx)) this.forgetDrawn();
    this.sticky();
    cx.notify();
  }

  // What the pane asks of Claude Code, and what came of it, said to the store in the
  // log's own words: what a request and its answer change is the reducer's alone
  // (store.js), so it shows at once, and what did not get there does not stay on screen.
  // The log's own copies of both lines arrive too and say the same.
  // `request`: answers the name the request goes by here (`mine`: the person's own in
  // this pane, as against the log's copy of a request).
  request(request) {
    const id = `pane-${newUuid()}`;
    const d = { type: 'control_request', request_id: id, request, mine: true };
    apply(this.session.state, { k: 'u', d });
    return id;
  }

  // `response`: { subtype: 'success', response } | { subtype: 'error', error }.
  reply(id, response) {
    const d = { type: 'control_response', response: { ...response, request_id: id } };
    apply(this.session.state, { k: 'c', d });
  }

  async stop(cx) {
    const id = this.request({ subtype: 'interrupt' });
    cx.notify();
    await this.attempt('Could not stop', async () => {
      try {
        const reply = await this.session.interrupt(true);
        // (A conversation that sleeps: nothing ran, nothing is being stopped.)
        if (reply.dead) this.reply(id, { subtype: 'error', error: 'asleep' });
      } catch (e) {
        // It did not get there: the line says why, and nothing is said to be stopping.
        this.reply(id, { subtype: 'error', error: String(e?.message ?? e) });
        throw e;
      }
    }, cx);
  }

  // Esc from the box with nothing open: a pending prompt gets its "no", else Claude is stopped.
  escape(cx) {
    this.quote.away(cx); // (the button by a selection goes with any Esc)
    if (this.sheet) return closeSheet(this, cx);
    if (this.find) return closeFind(this, cx);
    const s = this.session.state;
    const ask = s.asks[0];
    if (ask) return this.asks.deny(ask, cx);
    if (isBusy(s)) return void cx.spawn(async cx => this.stop(cx));
    // Esc twice with nothing to stop and an empty box: back in time, as in the terminal.
    const now = Date.now();
    if (now - this.escAt < 600 && this.composer.empty()) {
      this.escAt = 0;
      return this.openRewind(cx, null);
    }
    this.escAt = now;
  }

  // A mode or a model the person picked, which Claude Code has to confirm: said to the
  // store as asked, then as answered (`request`, `reply`), so the pick shows at once,
  // stays as Claude Code confirmed it and goes when it refused or did not answer. (A
  // recorded conversation has nobody to confirm: there the pick stands as asked.)
  async choose(request, wait, cx) {
    this.error = null; // (what an earlier try said is not left above this one's answer)
    const id = this.request(request);
    cx.notify();
    const got = await this.session.ask(request, { wait, wake: true });
    const response =
      got.ok || got.recorded
        ? { subtype: 'success', response: got.data ?? {} }
        : { subtype: 'error', error: whyNot(got) };
    // (A model change that failed can name the model in force, and a refusal says why
    // in a word: the store keeps both.)
    if (got.model) response.model = got.model;
    if (got.code) response.error_code = got.code;
    // (The daemon's name for this request: the log's copy of the answer is the same one.)
    if (got.id) response.same_as = got.id;
    this.reply(id, response);
    return got;
  }

  async setMode(mode, cx) {
    const got = await this.choose({ subtype: 'set_permission_mode', mode }, 15, cx);
    if (!got.ok && !got.recorded) this.error = `Mode not changed: ${whyNot(got)}`;
    cx.notify();
  }

  // Effort is set as Claude Code's own command, so the conversation shows the change.
  // The level under the box follows the log (store.js reads the command once it ran):
  // one that was not sent leaves it as it was.
  async setEffort(level, cx, { person = false } = {}) {
    await this.say(`/effort ${level}`, cx, { failed: 'Effort not changed', person });
  }

  async setModel(model, cx) {
    const before = this.session.state.session.model;
    const got = await this.choose(
      { subtype: 'set_model', model: model === 'default' ? null : model },
      30,
      cx
    );
    // A failure can follow a switch that was applied: Claude Code names the model in
    // force with it, and the line says whether that is a new one.
    if (!got.ok && !got.recorded)
      this.error = !got.model
        ? `Model not changed: ${whyNot(got)}`
        : got.model === before
          ? `Model not changed, still ${before}: ${got.error}`
          : `Model changed to ${got.model}, but Claude Code said: ${got.error}`;
    cx.notify();
  }

  // A key that reaches the pane itself (it was clicked somewhere that takes no typing):
  // one of the pane's keys does what the table says (commands.js KEYS), text goes to
  // the box.
  rootKey(e, cx) {
    if (!this.ready) return;
    // (What the key is here now is the keyboard's to say, as for its bound action:
    // keyboard.js `down`. A sheet whose button was clicked has lost the keyboard to the
    // pane: Esc still closes it, and the keyboard goes back to the box. Beside a field
    // in use, too, only Esc is the pane's.)
    const key = keyAt('pane', e, appWindow()?.platform);
    if (key && this.keyboard.down('pane', key, e, cx)) return;
    if (this.sheet || this.keyboard.where() === 'field' || !types(e)) return;
    // A digit answers what Claude asks only where the card shows its digits (asks.js
    // `digits`: the pane itself has the keyboard and the box holds no draft). Anywhere
    // else it is a letter: the app hands the pane the keys typed in the box too, "use v1"
    // is not a yes, and after a press on a message's text (the kit's text has the
    // keyboard, the card shows no key) "2 things…" is the start of a reply, not "Always
    // allow". (Nor is Option+1 an answer.)
    const ask = this.session.state.asks[0];
    if (ask && /^[1-9]$/.test(e.key) && !e.modifiers?.alt && this.asks.digits(ask))
      return this.asks.key(e, cx);
    this.composer.type(e, cx);
  }

  // A key on the card that has the keyboard: one of the table's keys for a card is
  // what the table says it is there now (keyboard.js `down`: in a field of the card's
  // form it is not what it is on the card); any other is the card's own (asks.js `key`).
  cardKey(e, cx) {
    const key = keyAt('card', e, appWindow()?.platform);
    if (!key || !this.keyboard.down('card', key, e, cx)) return this.asks.key(e, cx);
  }

  // -- small services for the rows --------------------------------------------------------------

  copy(id, text, cx) {
    cx.write_to_clipboard(text);
    this.quote.copied(text);
    this.copied = id;
    cx.notify();
    cx.timer.after(1400, cx => {
      if (this.copied === id) this.copied = null;
      cx.notify();
    });
  }

  openLink(url, cx) {
    if (/^https?:\/\//.test(url)) return cx.open_url(url);
    const target = fileTarget(url);
    if (target) cx.spawn(async cx => this.openFile(cx, target.path, target.line));
  }

  // A file of Claude's machine, to look at: read there and shown over the transcript.
  openFile(cx, path, line) {
    let abs = String(path);
    const folder = this.cwd ?? '';
    if (abs.startsWith('~/')) {
      const home = this.session.state.session.home ?? homeOf(folder);
      if (home) abs = `${home}${abs.slice(1)}`;
    } else if (!abs.startsWith('/')) abs = `${folder}/${abs.replace(/^\.\//, '')}`;
    openSheet(this, 'file', { path: abs, line: line ?? null }, cx);
  }

  // Where a picture can be drawn from: its copy in the app's home.
  // What is known of one (its copy, a read on its way, how often that failed) is kept
  // here by its path, not on `img`: a tool's result names its pictures anew at every
  // frame (tools.js `resultImages`), and each frame then started a read of its own,
  // whose answer asked for the next frame, without end and without ever drawing it.
  imagePath(img) {
    if (!img) return null;
    if (img.local) return img.local;
    if (!img.path || this.p.fixture) return null;
    let known = this.pictures.get(img.path);
    if (!known) this.pictures.set(img.path, (known = { local: null, fetching: false, tries: 0, after: 0 }));
    // (A row's own view draws again when the copy is there, or a read of it failed.)
    noted(this, 'picture', img.path, pictureSeen(known));
    if (known.local) return known.local;
    if (known.fetching || known.tries >= 3) return null;
    // (After a read that failed: the view draws again when the next one is due.)
    if (known.after && !noted(this, 'past', known.after, Date.now() > known.after)) return null;
    // Never from a row's own view: what its call starts ends with the view. The pane
    // starts the read after a frame (rowviews.js `later`): one asked for now, for a
    // first read; whichever comes, for one that failed (as ever: no frame is asked
    // for to read a picture that is gone again).
    if (this.rows.inView) {
      if (!known.wanted) {
        known.wanted = true;
        this.rows.later(() => {
          known.wanted = false;
          this.imagePath(img);
        }, known.tries === 0);
      }
      return null;
    }
    // Under the session's deadline: a read the app dropped would leave the picture
    // "on its way" for good. One that failed is tried again at a frame a while later,
    // twice: three reads of a picture that is gone, however many frames are drawn.
    known.fetching = true;
    this.session
      .guard(fetchBlob(this.session.machine, img.path), 70000, 'reading a picture')
      .then(
        local => {
          known.local = local;
          this.refreshSoon();
        },
        () => {
          known.tries += 1;
          known.after = Date.now() + 5000 * known.tries;
        }
      )
      .then(() => {
        known.fetching = false;
      });
    return null;
  }

  verbs() {
    const custom = this.session.state.settings?.spinnerVerbs;
    if (custom?.verbs?.length)
      return custom.mode === 'replace'
        ? custom.verbs
        : [...VERBS, ...custom.verbs];
    return VERBS;
  }

  // -- drawing ---------------------------------------------------------------------------------

  header(t) {
    const s = this.session.state;
    // (A folder's name and a branch's are the repository's words, not the person's: a
    // character that does not show, or turns the ones after it around, is written out,
    // as the folder question does.)
    const folder = unhidden(shortPath(this.cwd ?? '', null, s.session.home));
    // (The title too: a model's words over what the conversation holds.)
    const title = unhidden(s.session.title ?? '') || baseName(folder) || folder || 'Claude';
    const background = tasksShown(s).running.length;
    // How the conversation stands (states.js `standsAs`): the dot's colour and the word
    // beside it. Green says "it goes on by itself here": not of one in a terminal, of a
    // folder that waits for the person's word, of a turn that was cut.
    const stands = standsAs(this.session);
    const { says: state, tone } = STANDS[stands];
    const dot = t[tone] ?? (tone === 'blocked' ? t.warn : t.accent);
    return h_flex()
      .id(`${this.key}-head`)
      .w_full()
      .h(34)
      .flex_none()
      .px(12)
      .gap(8)
      .items_center()
      .border_b(1)
      .border_color(t.line)
      .text_size(SIZE.small)
      // The colour /color gave the conversation, as the terminal tints its prompt.
      .child(icon('spark', 14, colorTone(s.session.color, t) ?? t.spark))
      .child(
        div()
          .flex_none()
          .max_w(320)
          .truncate()
          .font_medium()
          .text_color(t.foreground)
          .child(title)
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .child(
            [this.p.machine, folder, s.session.branch ? `⎇ ${unhidden(s.session.branch)}` : null]
              .filter(Boolean)
              .join(' · ')
          )
      )
      .when(Boolean(state), el =>
        el.child(
          div().flex_none().text_size(SIZE.tiny).text_color(dot).child(state)
        )
      )
      .child(
        div()
          .size(7)
          .flex_none()
          .rounded(4)
          .bg(dot)
          .when(stands === 'working', el =>
            el.loop('opacity', { from: 0.35, to: 1, period: 1300 })
          )
      )
      .when(background > 0, el =>
        el.child(
          h_flex()
            .id(`${this.key}-bg`)
            .flex_none()
            .h(20)
            .px(6)
            .gap(5)
            .items_center()
            .rounded(5)
            .cursor_pointer()
            .bg(alpha(t.accent, 0.14))
            .text_size(SIZE.tiny)
            .text_color(t.accent)
            .tooltip('Background work of this conversation')
            .on_click((_e, cx) => this.openTasks(cx, null))
            .child(icon('layers', 11))
            .child(div().child(`${background} running`))
        )
      )
      .when(s.usage.cost > 0, el =>
        el.child(
          div()
            .flex_none()
            .pl(4)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(cost(s.usage.cost))
        )
      )
      .child(
        iconButton(`${this.key}-btn-new`, 'plus', t, (_e, cx) =>
          cx.spawn(async cx => this.runLocal('clear', '', cx))
        ).tooltip('New conversation')
      )
      .child(
        iconButton(
          `${this.key}-btn-resume`,
          'history',
          t,
          (_e, cx) => cx.spawn(async cx => this.runLocal('resume', '', cx)),
          { active: this.sheet?.what === 'resume' }
        ).tooltip('Earlier conversations')
      )
      .child(
        iconButton(
          `${this.key}-btn-status`,
          'info',
          t,
          (_e, cx) => cx.spawn(async cx => this.runLocal('status', '', cx)),
          { active: this.sheet?.what === 'status' }
        ).tooltip('Conversation')
      );
  }

  working(t) {
    const s = this.session.state;
    const run = s.run;
    if (!isBusy(s) || s.asks.length) return null;
    const elapsed = run.since ? Date.now() - run.since : 0;
    let label = `${verbFor(run.verb ?? 0, this.verbs())}…`;
    if (run.stopping) label = 'Stopping…';
    else if (run.status === 'compacting')
      label = 'Compacting the conversation…';
    else if (run.retry)
      label = `Retrying${run.retry.attempt ? ` (${run.retry.attempt}/${run.retry.max ?? '?'})` : ''}…`;
    const parts = [];
    if (elapsed >= 1000) parts.push(duration(elapsed));
    if (run.tokens) parts.push(`↓ ${tokens(run.tokens)} tokens`);
    else if (run.thinkingTokens)
      parts.push(`thinking ${tokens(run.thinkingTokens)}`);
    if (run.hook) parts.push(`${run.hook.name} hook`);
    parts.push('esc to interrupt');
    return h_flex()
      .id(`${this.key}-working`)
      .w_full()
      .pt(12)
      .gap(8)
      .items_center()
      .text_size(SIZE.small)
      .child(
        div()
          .w(14)
          .flex_none()
          .text_color(t.spark)
          .text_size(14)
          .frames(FRAMES, 130)
      )
      .child(div().flex_none().text_color(t.spark).child(label))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .child(`(${parts.join(' · ')})`)
      )
      .when(Boolean(run.retry?.error), el =>
        el.child(
          div()
            .flex_none()
            .max_w(320)
            .truncate()
            .text_color(t.warn)
            .child(String(run.retry.error))
        )
      );
  }

  async cancelQueued(uuid, cx) {
    const got = await this.session.ask(
      { subtype: 'cancel_async_message', message_uuid: uuid },
      { wait: 10 }
    );
    if (!got.ok) this.error = `Could not cancel: ${whyNot(got)}`;
    // (Answered, and not cancelled: it was taken out of the queue for the turn already.)
    else if (got.data.cancelled === false)
      this.error = 'Not cancelled: Claude has that message already';
    cx.notify();
  }

  // "Send now": the waiting message under this uuid (a click on its row), or every one
  // that waits (the key: no uuid), is to reach Claude now. Claude Code decides how the
  // turn makes way and says which (transport.js `sendNow`): where that worked nothing is
  // said here, the conversation shows it. Nothing is taken off the rows over the box by
  // the press: a message leaves them when the log says the turn took it in.
  async sendNow(uuid, cx) {
    // One request at a time: a press while Claude Code is being asked adds nothing (the
    // key repeats while it is held, and what is asked takes along all that waits).
    if (this.nowGoing) return;
    this.nowGoing = true;
    try {
      await this.askNow(uuid, cx);
    } finally {
      this.nowGoing = false;
    }
  }

  async askNow(uuid, cx) {
    // One still on its way to Claude's machine is delivered first: Claude Code acts only
    // on a message it has.
    await this.session.delivered();
    const waits = () => this.session.waiting().filter(m => !uuid || m.uuid === uuid);
    const asked = waits().map(m => m.uuid);
    // (Taken in meanwhile, or not sent after all: nothing waits.)
    if (!asked.length) return;
    // A Claude Code that does not know the request would stop the turn: that is Stop's.
    // (A recorded conversation has nobody to ask, and nothing is said of it, as of a send.)
    if (!this.sendsNow()) {
      // (Said of what waits: it goes when the turn took it, or he cancelled it.)
      if (!this.session.recorded)
        this.errorWhile(
          this.session.stale
            ? sendNowLater(this.session.held)
            : 'This Claude Code has no Send now: the message waits for the turn to end',
          () => waits().length > 0
        );
      return void cx.notify();
    }
    // A command waits too: asked now, Claude Code would stop the turn (`commandWaits`).
    // (What only begins like one, a path, is not called a command.)
    const command = this.commandWaits();
    if (command) {
      const why = COMMAND_NAME.test(command)
        ? `a command waits (${command}): Claude Code would stop the turn for it`
        : 'a message that begins with "/" waits: Claude Code reads it as a command and would stop the turn';
      this.errorWhile(`No Send now while ${why}. What waits goes when the turn ends.`, () =>
        Boolean(this.commandWaits())
      );
      return void cx.notify();
    }
    for (const id of asked) this.nowAsked.add(id);
    cx.notify();
    const got = await this.session.sendNow(uuid);
    const did = got.ok ? (got.data.send_now ?? null) : null;
    // Nothing was done: the rows are as they were, to be pressed again.
    if (!got.ok || did === 'nothing_waiting') for (const id of asked) this.nowAsked.delete(id);
    // What was done takes along everything that waited: the answer lists it.
    else for (const id of got.data.still_queued ?? []) this.nowAsked.add(id);
    if (!got.ok) this.error = `Could not send now: ${whyNot(got)}`;
    // (Said only while a row still looks as if it waited: the log is a moment behind.)
    else if (did === 'nothing_waiting' && waits().length)
      this.errorWhile('Nothing was waiting: Claude already has it', () => waits().length > 0);
    cx.notify();
  }

  // Ctrl+Enter in the box. Empty: what waits is sent now. With words: they are sent, and
  // while Claude works they are then asked for by name, so that they reach it now (sent
  // with priority "now" they would wait for a running call to end, and a turn cut for
  // them would look like one that ended by itself). While Claude rests it is Enter.
  async sendNowKey(cx) {
    // While earlier prompts are looked through it is the search's Enter: the draft under
    // it is not what the person sees, and neither it nor what waits is sent.
    if (this.composer.search) return this.composer.submit(cx);
    // (Empty, and no paste on its way into it: that one is this key's, as it is Enter's:
    // composer.js `asPressed`. It landed in the box and sat there unsent.)
    if (this.composer.free()) {
      if (isBusy(this.session.state)) await this.sendNow(null, cx);
      return;
    }
    await this.sendThenNow(cx, { person: true });
  }

  // The same asked by a command (`my-claude.sendnow`): nobody pressed. Its words go as
  // nobody's own (transport.js `post`), so Claude Code cuts the running turn for them
  // where it lets the person's in: a command's words must not count as his.
  async sendNowScripted(cx) {
    if (this.composer.empty()) return this.sendNowKey(cx);
    return this.sendThenNow(cx, { person: false });
  }

  // The box's words are sent, and asked for by name when they then wait behind a turn.
  // `person`: he pressed for it himself.
  async sendThenNow(cx, { person }) {
    const uuid = await this.composer.submit(cx, { person });
    // (None: nothing went to Claude: a command of the pane, an answer to a card, a send
    // that failed. Not waiting: it opened a turn. Nothing to do.)
    if (uuid && this.session.waiting().some(m => m.uuid === uuid)) await this.sendNow(uuid, cx);
  }

  // Whether Send now is offered: Claude Code says it knows it, and there is one to ask
  // who knows it too (the daemon of an earlier build would stop the turn).
  sendsNow() {
    return canSendNow(this.session.state) && !this.session.recorded && !this.session.stale;
  }

  // The command that waits behind the turn, by its name ("/rename"), or null: one of the
  // pane's own that Claude Code carries out (/rename, /effort from a control), or one
  // typed in the box. Claude Code takes only the person's plain messages into a running
  // turn: with a command among those that wait it answers Send now by stopping the turn,
  // and the call the turn waited for with it (seen live). So Send now is not offered
  // while one waits (`queue`), and its key says why (`askNow`). Claude Code counts as a
  // command there every waiting text that begins with "/", a path too ("/tmp/x is the
  // file": asked for Send now with that waiting, 2.1.328 stopped the turn), so this does.
  commandWaits() {
    const held = this.session.waiting().find(m => (m.text ?? '').trim().startsWith('/'));
    return held ? held.text.trim().split(/\s/)[0] : null;
  }

  // The messages waiting behind the running turn.
  queue(t) {
    const waiting = this.session.waiting();
    if (!waiting.length) return null;
    const offered = this.sendsNow() && !this.commandWaits();
    return v_flex()
      .id(`${this.key}-queue`)
      .w_full()
      .gap(3)
      .pb(6)
      .children(
        waiting.map((m, index) =>
          h_flex()
            .id(`${this.key}-queued-${index}`)
            .w_full()
            .h(26)
            .px(10)
            .gap(8)
            .items_center()
            .rounded(8)
            .bg(t.codeBg)
      .border_1()
      .border_color(t.line)
            .text_size(SIZE.small)
            .child(icon('clock', 12, t.dim))
            .child(div().flex_none().text_color(t.dim).child('Waiting'))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(oneLine(m.text, 200))
            )
            .when(offered && this.nowAsked.has(m.uuid), el =>
              el.child(div().flex_none().italic().text_color(t.dim).child('Sending now…'))
            )
            .when(offered && !this.nowAsked.has(m.uuid), el =>
              el.child(
                h_flex()
                  .id(`${this.key}-queued-now-${index}`)
                  .flex_none()
                  .h(18)
                  .px(6)
                  .gap(6)
                  .items_center()
                  .rounded(9)
                  .cursor_pointer()
                  .text_color(t.accent)
                  .hover(st => st.bg(t.hover))
                  .tooltip(
                    'Claude takes it now: what it waits for goes on in the background, an answer it is writing is cut'
                  )
                  .on_click((_e, cx) => cx.spawn(async cx => this.sendNow(m.uuid, cx)))
                  .child('Send now')
                  // (The key sends all that wait: said once, on the row nearest the box.)
                  .when(index === waiting.length - 1, el =>
                    el.child(div().text_color(t.dim).child(keySpelled('send_now')))
                  )
              )
            )
            .child(
              div()
                .id(`${this.key}-queued-x-${index}`)
                .size(18)
                .flex()
                .items_center()
                .justify_center()
                .rounded(9)
                .cursor_pointer()
                .text_color(t.dim)
                .hover(st => st.bg(t.hover).text_color(t.foreground))
                .on_click((_e, cx) => cx.spawn(async cx => this.cancelQueued(m.uuid, cx)))
                .child(icon('x', 10))
            )
        )
      );
  }

  // The checklist Claude keeps, pinned over the box while there is unfinished work.
  // Open, it shows the to-dos around the one the list is at (tools.js `todosShown`), and
  // says how many there are above and below: AT MOST 500 CALLS OF THE KIT WHATEVER THE
  // LIST (its line, twenty to-dos at 17, the two lines of what is not shown). It is drawn
  // in the pane's own frame, at every frame, and it drew every to-do: 648 of them were
  // what a frame takes, 2,119 what the kit ends a frame for, and a TaskCreate adds to
  // the list for a whole conversation. The counts of its line are of the whole list.
  todos(t) {
    const todos = this.session.state.todos;
    if (!todos?.length) return null;
    const done = todos.filter(x => x.status === 'completed').length;
    if (done === todos.length && !isBusy(this.session.state)) return null;
    const id = `${this.key}-todos`;
    const open = this.open.get(id) ?? false;
    const current = currentTodo(todos);
    const head = h_flex()
      .id(id)
      .w_full()
      .h(26)
      .px(10)
      .gap(8)
      .items_center()
      .rounded(8)
      .cursor_pointer()
      .bg(t.codeBg)
      .border_1()
      .border_color(t.line)
      .text_size(SIZE.small)
      .hover(st => st.bg(t.hover))
      .on_click((_e, cx) => {
        this.open.set(id, !open);
        cx.notify();
      })
      .child(icon('checklist', 12, t.accent))
      .child(
        div().flex_none().text_color(t.muted).child(`${done}/${todos.length}`)
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.foreground)
          .child(current ? todoText(current) : 'All done')
      )
      .child(icon(open ? 'chevron-down' : 'chevron-up', 10, t.dim));
    if (!open) return div().w_full().pb(6).child(head);
    const { from, to } = todosShown(todos, CAPS.checklist);
    const cut = (n, name) =>
      div().id(`${id}-${name}`).min_h(22).text_size(SIZE.small).text_color(t.dim).child(`… ${notShown(n, 'more to-do')}`);
    // (A list that shows whole is drawn with not a call more than its to-dos.)
    const over = el => (from > 0 ? el.child(cut(from, 'above')) : el);
    const under = el => (to < todos.length ? el.child(cut(todos.length - to, 'below')) : el);
    return v_flex()
      .w_full()
      .pb(6)
      .gap(4)
      .child(
        under(
          over(v_flex().w_full().px(10).py(6).gap(2).rounded(8).bg(t.codeBg)).children(
            todos.slice(from, to).map((todo, at) => {
              const index = from + at;
              const isDone = todo.status === 'completed';
              const active = todo.status === 'in_progress';
              return h_flex()
                .id(`${id}-${index}`)
                .gap(8)
                .min_h(22)
                .items_center()
                .text_size(SIZE.small)
                .child(
                  icon(
                    isDone ? 'square-check' : active ? 'circle-dot' : 'square',
                    13,
                    isDone ? t.ok : active ? t.accent : t.dim
                  )
                )
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_color(
                      isDone ? t.dim : active ? t.foreground : t.muted
                    )
                    .child(todo.content ?? '')
                );
            })
          )
        )
      )
      .child(head);
  }

  emptyState(t) {
    const s = this.session.state;
    // (A conversation that is in a terminal is not being started, whatever its daemon's
    // first line left the state at: `standsAs` says "terminal" of it.)
    const stands = standsAs(this.session);
    const offline = stands === 'offline';
    const starting = stands === 'connecting' || stands === 'starting';
    const away = offline ? awaySays(this.session) : null;
    const text = offline
      ? away.title
      : starting
        ? 'Starting Claude Code…'
        : 'What should we build?';
    const detail =
      offline
        ? away.detail
        : s.history.loading
          ? 'Reading the conversation…'
          : this.cwd
            ? unhidden(shortPath(this.cwd, null, s.session.home))
            : '';
    return v_flex()
      .w_full()
      .max_w(COLUMN)
      .px(20)
      .pt(90)
      .gap(8)
      .items_center()
      .child(
        starting
          ? div().text_color(t.spark).text_size(26).frames(FRAMES, 130)
          : icon('spark', 28, offline ? t.bad : t.spark)
      )
      .child(
        div()
          .text_size(15)
          .text_color(offline ? t.bad : t.muted)
          .child(text)
      )
      .when(Boolean(detail), el =>
        el.child(
          div()
            .max_w(560)
            .text_size(SIZE.small)
            .text_color(t.dim)
            .child(String(detail))
        )
      );
  }

  // Claude Code is not running: why, and a way back.
  stoppedNote(t) {
    const s = this.session.state;
    if (standsAs(this.session) === 'offline' && s.items.length)
      return v_flex()
        .id(`${this.key}-offline`)
        .w_full()
        .mt(12)
        .px(12)
        .py(8)
        .rounded(8)
        .border_1()
        .border_color(t.line)
        .text_size(SIZE.small)
        .text_color(t.muted)
        .child(div().child(awaySays(this.session).note));
    // What the link itself says is the header's and the greeting's: the note goes by how
    // the conversation stood when it was last heard of.
    const stands = standsAs(this.session, { link: false });
    // The daemon's process is stopped (`Session.ensure` found it so): nothing sent to it
    // arrives, and the pane would only look as if Claude did not answer.
    const frozen = this.session.frozen;
    if (stands === 'frozen')
      return v_flex()
        .id(`${this.key}-frozen`)
        .w_full()
        .mt(12)
        .px(12)
        .py(8)
        .rounded(8)
        .border_1()
        .border_color(alpha(t.warn, 0.4))
        .text_size(SIZE.small)
        .text_color(t.muted)
        .child(
          div().child(
            frozen.pid
              ? `This conversation's process is stopped (pid ${frozen.pid} on Claude's machine): nothing reaches it until it is continued. There: kill -CONT ${frozen.pid}`
              : "This conversation's process is stopped on Claude's machine: nothing reaches it until it is continued."
          )
        );
    // In a terminal: said for as long as the log says so, whatever the link is. A
    // take-back while the terminal's Claude Code still runs leaves a daemon that starts
    // none beside it and lives on: its log is read, nothing in it ended, and the line
    // over the box was all that said why no message went.
    if (!['terminal', 'failed', 'cut', 'asleep'].includes(stands)) return null;
    const code = s.run.exit?.code;
    // (Of the two ways to fail, the one with an exit code has last words and a Restart.)
    const failed = stands === 'failed' && exitedBadly(s.run);
    const lines = failed ? (s.run.exit?.stderr ?? []).slice(-6) : [];
    // Its last words may say why (nobody logged in, credentials gone): then so does the note.
    const why = failed ? exitHelp(s.run.exit) : null;
    const text = why
      ? why.title
      : failed
        ? `Claude Code stopped (exit ${code})`
        : {
            failed: `Claude Code did not start: ${s.run.exit?.error}`,
            terminal: `This conversation went to a terminal. ${BACK_BY_MESSAGE}`,
            cut: CUT_OFF,
            asleep: 'This conversation is asleep. Send a message to wake it.',
          }[stands];
    return v_flex()
      .id(`${this.key}-stopped`)
      .w_full()
      .mt(12)
      .px(12)
      .py(8)
      .gap(4)
      .rounded(8)
      .border_1()
      .border_color(stands === 'failed' ? alpha(t.bad, 0.4) : t.line)
      .bg(stands === 'failed' ? alpha(t.bad, 0.06) : t.codeBg)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .text_size(SIZE.small)
          .child(icon(failed ? 'alert' : 'clock', 13, failed ? t.bad : t.muted))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(failed ? t.bad : t.muted)
              .child(text)
          )
          .child(
            h_flex()
              .id(`${this.key}-wake`)
              .h(24)
              .px(10)
              .items_center()
              .rounded(6)
              .cursor_pointer()
              .bg(t.selected)
              .text_color(t.foreground)
              .hover(st => st.bg(t.hover))
              .on_click((_e, cx) =>
                cx.spawn(async cx =>
                  this.attempt('Could not start', () => this.session.wakeHere(), cx)
                )
              )
              .child(
                div().child(failed ? 'Restart' : stands === 'terminal' ? 'Continue here' : 'Wake')
              )
          )
      )
      .when(Boolean(why), el =>
        el.child(div().text_size(SIZE.small).text_color(t.muted).child(why.help))
      )
      .when(lines.length > 0, el =>
        el.child(
          v_flex()
            .font_family(this.font)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .children(lines.map(line => div().child(oneLine(line, 220))))
        )
      );
  }

  // What a frame puts together that is no row (the heading, the card, the lists over
  // the box, the box, what covers the conversation) is drawn inside a boundary of its
  // own, as a row is (transcript.js `rowOrError`): a part that throws leaves a line in
  // its place, which says what could not be drawn and what stays possible, and the
  // frame goes on with the conversation and the box. (There was none: a card whose
  // request had a shape nothing expected threw out of every frame, and again at every
  // start of that conversation, which then showed nothing at all.)
  // `name`: the part, in the id of its line and in the pane's note of the fault
  // (`faults`: the JS message, which "/status" lists; the line says the kind of fault in
  // a person's words, store.js `drawSays`, and where to look). `says(why)`: the line. `shape(el)`: what
  // the line's element needs to stand where the part would (a height, a place).
  // `failed()`: told when the part threw.
  part(name, draw, says, { shape = el => el, failed = null } = {}) {
    try {
      return draw();
    } catch (e) {
      const listed = faultNoted(this.faults, name, e);
      failed?.();
      return shape(
        div()
          .id(`${this.key}-fault-${name}`)
          .w_full()
          .py(4)
          .text_size(SIZE.tiny)
          .text_color(this.t.bad)
      ).child(`${says(drawSays(e))}${listed ? ` ${FAULT_LISTED}` : ''}`);
    }
  }

  // The box, or, where it could not be drawn, its field alone: what is typed there and
  // Enter still go (the field's own events), the controls under it are not there.
  boxOr(t) {
    return this.part(
      'box',
      () => this.composer.render(t),
      why => `The box's controls could not be drawn: ${why}. Typing and Enter still work.`,
      {
        shape: line =>
          v_flex()
            .id(`${this.key}-box`)
            .w_full()
            .px(12)
            .pt(10)
            .pb(8)
            .rounded(14)
            .border_1()
            .border_color(t.bad)
            .bg(t.codeBg)
            .child(Textarea.new(this.composer.input).w_full().text_size(SIZE.text).text_color(t.foreground))
            .child(line),
      }
    );
  }

  render(cx) {
    this.framing = this.ready; // until this frame's last line (see the pane's clock)
    const t = colors(theme());
    this.t = t;
    this.font = codeFont();
    this.prose = proseFont(this.p.font);
    this.lastRender = Date.now();
    // (How many frames the opening took, for its record.)
    if (!this.marks.stood && !this.marks.away && !this.marks.gave)
      this.marks.frames = (this.marks.frames ?? 0) + 1;
    if (!this.ready) {
      // (A pane a split key made: it looks for no tab, and begins nothing.)
      if (this.fresh) return this.fresh.draw(t);
      this.seen = Date.now();
      this.marks.frame ??= this.seen;
      this.lookSoon(cx);
      return v_flex()
        .id('mc-starting')
        .size_full()
        .items_center()
        .justify_center()
        .bg(t.background)
        .child(div().text_color(t.spark).text_size(24).frames(FRAMES, 130));
    }
    this.drawnWhile();
    const began = Date.now();
    const s = this.session.state;
    const folderNow = this.cwd;
    const homeNow = s.session.home ?? null;
    // Rows show paths relative to the folder, and "~/…" under the home on Claude's
    // machine: a new folder or home, a new description of each.
    if ((folderNow !== this.drawnCwd && this.drawnCwd !== undefined) || homeNow !== (this.home ?? null))
      this.cache.clear();
    this.drawnCwd = folderNow;
    this.home = homeNow;
    this.agent.keys.frame(cx);
    this.keyboardCame(cx);
    this.composer.takeReturned(cx, true);
    const all = s.items;
    const pos = this.pos;
    const { limit, floor, until } = pos.window(all.length);
    // Each row is drawn by a view of its own, which the kit asks again only when the row
    // changed (rowviews.js).
    const views = this.rows;
    views.begin(JSON.stringify(theme()));
    const view = recentRows(this, all, {
      limit,
      budget: BUDGET_MS,
      floor,
      until,
      views,
      calls: frameCalls(this.lean),
    });
    views.end(cx);
    // Every row it holds is drawn: the next row that comes is drawn with all a frame has.
    if (!view.cut) this.lean = 0;
    const rows = view.elements;
    const from = view.from;
    // A frame its time cut short is given a few more: what the rows derive is kept, so the
    // next one reaches further back. Only while it does: frames that stop where the last
    // did would be asked for without end (96 a minute, in a pane nobody touches).
    const span = `${until}|${all.length}`;
    if (span !== this.cutSpan) this.cutFrom = Infinity;
    this.cutSpan = span;
    if (!view.cut) this.cutFrom = Infinity;
    else if (from < this.cutFrom) {
      this.cutFrom = from;
      if (!this.refreshes.length) this.refreshSoon();
    }
    const busy = isBusy(s);
    const outbox = this.session.outbox;
    const pending = outbox.filter(m => !m.failed && !busy);
    const failed = outbox.filter(m => m.failed);
    const ask = s.asks[0] ?? null;
    if (ask) this.asks.arrive(ask, cx);
    const working = this.part(
      'working',
      () => this.working(t),
      why => `The line that says what Claude is doing could not be drawn: ${why}.`
    );
    const stopped = this.part(
      'stopped',
      () => this.stoppedNote(t) ?? authCard(this, t),
      why => `The note of how the conversation stands could not be drawn: ${why}.`
    );
    const empty = !all.length && !pending.length && !failed.length;
    // The scroll area's own children, one per row: the kit scrolls to a direct child, so
    // the keys can bring a message into view. Each is described once, { key, row, el }:
    // `key` is what the child is, the same from frame to frame (scroll.js keeps its
    // height under it, and the kit tells an element by its id when it says its size: one
    // without is told by its place, and a child that took another's place with the same
    // height says nothing); `row` is the id of the row it draws, null for what is no row.
    // `name`: what it is where the person reads it (scroll.js `spot`): the row's id, a
    // run's line by its own name; null for what is neither.
    // What scroll.js hears and what the kit is given are both read from this one list.
    const wrap = el => div().w_full().max_w(COLUMN).px(20).child(el);
    const kids = [];
    const add = (key, el, row = null, name = row) => kids.push({ key, row, name, el });
    const top = (more = 0) => div().id(`${this.key}-top`).w_full().h(16 + more).flex_none();
    add('top', top());
    // The line over the rows that are drawn and the one under them (`way`: 'earlier' or
    // 'later'): a click moves the window of rows a page that way. Each says how many
    // LINES are that way, as a page is counted (a folded run is one: transcript.js
    // `linesOf`), and stands only where there is one: rows that show nothing are no
    // page to turn to. A frame its time cut short says no number: the count reads
    // every row that way, and the frame after it reaches further anyway.
    const counted = (way, a, b) => {
      if (view.cut) return `Show ${way}`;
      const n = view.lines(a, b);
      return n > 0 ? `Show ${way} (${grouped(n)} ${way === 'earlier' ? 'more' : 'newer'})` : null;
    };
    const pager = (way, words) =>
      wrap(
        h_flex()
          .id(`${this.key}-${way}`)
          .w_full()
          .h(28)
          .when(way === 'earlier', el => el.mb(8))
          // (Room under "Show later": with the view at the bottom of the rows the line
          // sat under the "Latest" button, which floats 10 px over the area's bottom edge
          // and is 26 high, and the room under the end is 20.)
          .when(way === 'later', el => el.mt(10).mb(24))
          .justify_center()
          .items_center()
          .rounded(6)
          .cursor_pointer()
          .text_size(SIZE.tiny)
          .text_color(t.muted)
          .hover(st => st.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => {
            pos.page(way);
            cx.notify();
          })
          .child(div().child(words))
      );
    // The conversation's last child: the room under its end.
    const endLine = height => div().id(`${this.key}-end`).w_full().h(height).flex_none();
    const earlier = from > 0 ? counted('earlier', 0, from) : null;
    if (earlier) add('earlier', pager('earlier', earlier));
    if (s.history.loading)
      add(
        'loading',
        wrap(
          div()
            .pb(8)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Reading the conversation…')
        )
      );
    // The kit brings a child into sight with the smallest scroll, so a message already in
    // view would not move. For the frame that asks, the message's box is made as tall as
    // the view: bringing that into sight puts the message at the top edge. The next frame
    // gives the box its own height back.
    const keyed = pos.keyRow(view);
    if (keyed === TOP) this.scroll.scroll_to_item(0);
    // The find bar brings a row to the top edge the same way. The box is exactly as tall
    // as the view, not at least: its row may be taller than the view. It also marks the
    // rows that hold its text, by the box's own style: an element more around a row would
    // change the shape of what the scroll area holds (see findbar.js).
    const stretch = keyed >= 0 ? keyed : findProbe(this, view, cx);
    const tall = Math.max(120, Math.round(viewHeight(this)));
    // Which row a press or a release is over: its box says so before the pane hears
    // the event itself (quote.js).
    const over = (box, id) =>
      box
        .on_mouse_down('left', () => this.quote.over(id))
        .on_mouse_up('left', () => this.quote.over(id));
    rows.forEach((row, index) => {
      const box = over(
        this.find ? findMark(this, wrap(row), view.ids[index], index === stretch) : wrap(row),
        view.ids[index]
      );
      // (A folded run's line draws no row; it is a child by the run's own name.)
      const key = `row-${view.names[index]}`;
      const name = view.marks[index] ?? null;
      if (index !== stretch) return void add(key, box, view.ids[index], name);
      // With `into` px of the row above the edge (the view goes back to where it was
      // read): the child before it is as much taller for this frame, so the box starts
      // that much lower, and the view stays there when both have their own height back.
      // With the row `-into` px UNDER the edge (it stood under the room over the page's
      // first row, and a page was turned): the box is that much less tall than the
      // view, so the kit, which moves by the least that shows it and comes from above,
      // puts its bottom at the view's. (It came to the edge itself: the row he read
      // went up by the height of the line he had clicked and the room over it.)
      const into = index === keyed ? pos.into : 0;
      if (into > 0) {
        const before = kids[kids.length - 1];
        before.el = kids.length > 1 ? before.el.pb(into) : top(into);
      }
      this.scroll.scroll_to_item(kids.length);
      pos.atTop(kids.length, true);
      add(key, box.h(tall + Math.min(0, into)).flex_none().overflow_hidden(), view.ids[index], name);
      cx.timer.after(30, cx => cx.notify());
    });
    for (const m of pending)
      add(
        `out-${m.uuid}`,
        wrap(
          div()
            .w_full()
            .pt(22)
            .child(
              this.part(
                `out-${m.uuid}`,
                () => userBubble(this, { ...m, id: `out-${m.uuid}` }, { pending: true }),
                why => `A message on its way could not be drawn: ${why}.`
              )
            )
        )
      );
    for (const m of failed)
      add(
        `out-${m.uuid}`,
        wrap(
          div()
            .w_full()
            .pt(22)
            .child(
              this.part(
                `out-${m.uuid}`,
                () => userBubble(this, { ...m, id: `out-${m.uuid}`, delivery: 'cancelled' }, {}),
                why => `A message that was not sent could not be drawn: ${why}.`
              )
            )
        )
      );
    const later = pos.skip > 0 ? counted('later', all.length - pos.skip, all.length) : null;
    if (later) add('later', pager('later', later));
    if (working && !pos.skip) add('working', wrap(working));
    // An element has one place: with nothing said yet the note goes under the greeting.
    if (stopped && !empty) add('stopped', wrap(stopped));
    add(
      'end',
      endLine(pos.endHeight(tall))
        // A drag of the scrollbar says nothing while it lasts; its press is one outside
        // every child of the scroll area. Any other press is a look at where the view is
        // (the button of a drag may have been let go where the pane does not hear it).
        .on_mouse_down_out((e, cx) => {
          this.quote.otherPress(e);
          const at = this.endAt(e);
          if (this.onScrollbar(e) ? pos.grab(at) : pos.saw(at)) cx.notify();
        })
    );
    // With nothing said yet: the greeting, and a line for the end.
    const shownKids = empty
      ? [
          {
            key: 'empty',
            row: null,
            el: v_flex()
              .w_full()
              .items_center()
              .child(
                this.part('empty', () => this.emptyState(t), why => `The greeting could not be drawn: ${why}.`)
              )
              .when(Boolean(stopped), el => el.child(wrap(stopped))),
          },
          { key: 'end', row: null, el: endLine(1) },
        ]
      : kids;
    const endIndex = shownKids.length - 1;
    pos.children(
      shownKids.length,
      shownKids.map(kid => kid.row),
      shownKids.map(kid => kid.key),
      shownKids.map(kid => kid.name ?? null)
    );
    // What this frame holds, in a word: while the view follows the conversation, a frame
    // that differs from the last one asks for the end again.
    const last = all[all.length - 1];
    const drawn = `${shownKids.length}|${from}|${view.cut}|${last?.id}|${last?.rev}|${Boolean(working)}|${s.asks.length}`;
    const end = pos.drew(drawn);
    if (end.ask) this.scroll.scroll_to_item(endIndex);
    if (end.redraw) cx.timer.after(0, cx => cx.notify());
    if (end.settle) this.settleSoon(cx);
    if (end.check) this.restSoon(cx);
    // Frames are noted once the `stats` command asked for them (how the end was followed).
    if (this.trace) {
      // (The last field: ms the rows' own views drew since the frame before.)
      this.trace.push([
        Date.now() % 100000,
        drawn,
        end.ask ? 1 : 0,
        endIndex,
        Date.now() - began,
        this.rows.spent(),
      ]);
      if (this.trace.length > 60) this.trace.shift();
    }
    const queue = this.part(
      'queue',
      () => this.queue(t),
      why => `The messages that wait could not be drawn: ${why}. They still go in their turn.`
    );
    const todos = this.part('todos', () => this.todos(t), why => `The checklist could not be drawn: ${why}.`);
    this.perf.render = Date.now() - began;
    // A frame that came close to the kit's limit: the next ones draw half as much of
    // rows that have no view yet, while there are such rows (`lean`). One that drew none
    // anew is left as it is: its rows are their views', a box each in the frame, and
    // fewer of them make no frame faster. (Such a frame took eight rows out of the
    // window, and so did every frame the kit cut short, and nothing gave them back:
    // three of them on a loaded machine and the pane showed sixteen rows until "Show
    // earlier".)
    if (this.perf.render > 36 && view.anew && view.cut) this.lean += 1;
    this.perf.worst = Math.max(this.perf.worst, this.perf.render);
    this.perf.frames += 1;
    this.framing = false;
    this.cutFrames = 0;
    const port = porter((kind, at, e, cx) => this.pointed(kind, at, e, cx));
    // Where the line of a part that covers the conversation stands, when that part
    // could not be drawn (`part`): over its top, as the part would be over it.
    const atop = el => el.absolute().top(0).left(0).px(12).bg(t.background);
    // (Read once a frame: the line's text may be a function of the box, `errorOf`.)
    const said = this.error;
    const news = Boolean(said && this.failed?.news); // (it says no failure: `heldSaid`)
    const root = v_flex()
      .id(`${this.key}-root`)
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .track_focus(this.keyboard.pane)
      .when(true, el => this.agent.keys.keyed(el))
      .on_key_down((e, cx) => this.rootKey(e, cx))
      // A key let go is heard here wherever in the pane the keyboard is (a key going
      // down is not: the box keeps its Enter). See asks.js `repeat`.
      .on_key_up(e => {
        (this.letGo ??= {})[e.key] = Date.now();
      })
      .on_mouse_down('left', (e, cx) => {
        this.quote.otherPress(e);
        this.keyboard.pressed(cx);
      })
      // (A drag that selects text may end anywhere in the pane: quote.js.)
      .on_mouse_up('left', (e, cx) => this.quote.released(e, cx))
      .on_size_change((size, cx) => {
        this.size = size;
        cx.notify();
      })
      .on_drop((e, cx) => this.composer.dropped(e.paths, cx))
      .child(
        this.part('head', () => this.header(t), why => `The pane's heading could not be drawn: ${why}.`, {
          // (As tall as the heading: a card counts with that, asks.js `HEAD`.)
          shape: el => el.h(34).flex_none().px(12).py(0).flex().items_center(),
        })
      )
      .child(
        div()
          .id(`${this.key}-view`)
          .relative()
          .flex_1()
          .min_h(0)
          .w_full()
          .on_size_change((size, cx) => {
            this.viewH = size.height;
            if (pos.view(size.height)) this.laidSoon(cx);
          })
          // Where the view is (`pointed`).
          .on_scroll_wheel(port.says('wheel'))
          .on_mouse_move(port.says('move'))
          .on_mouse_down('left', port.says('press'))
          .on_mouse_up('left', port.says('release'))
          .child(
            v_flex()
              .id(`${this.key}-scroll`)
              .size_full()
              .items_center()
              .overflow_y_scrollbar()
              .track_scroll(this.scroll)
              .on_scroll_wheel(port.holds)
              .on_mouse_move(port.holds)
              .on_mouse_up('left', port.holds)
              .on_mouse_down('left', (e, cx) => {
                port.holds(e);
                if (this.composer.picker) {
                  this.composer.picker = null;
                  cx.notify();
                }
              })
              .children(
                shownKids.map(({ key, el }, i) =>
                  // The first and the last have their ids already.
                  (i && i < endIndex ? el.id(`${this.key}-kid-${key}`) : el).on_size_change(
                    (size, cx) => {
                      if (pos.sized(i, size.height)) this.laidSoon(cx);
                    }
                  )
                )
              )
          )
          .when(pos.latest && !empty, el =>
            el.child(
              h_flex()
                .absolute()
                .bottom(10)
                .left(0)
                .w_full()
                .justify_center()
                .child(
                  h_flex()
                    .id(`${this.key}-latest`)
                    .h(26)
                    .px(10)
                    .gap(6)
                    .items_center()
                    .rounded(13)
                    .cursor_pointer()
                    .bg(t.popover ?? t.surface)
                    .border_1()
                    .border_color(t.line)
                    .shadow_md()
                    .text_size(SIZE.tiny)
                    .text_color(t.muted)
                    .hover(st => st.text_color(t.foreground))
                    // (The button floats over the rows: what is under it does not hear
                    // the click. A "Show later" line there turned the page instead.)
                    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      this.sticky();
                      cx.notify();
                    })
                    .child(icon('arrow-down', 11))
                    .child(div().child(busy ? 'New output' : 'Latest'))
                )
            )
          )
          .when(Boolean(this.quote.chip), el =>
            el.child(
              this.part('quote', () => quoteChip(this, t), why => `The Quote button could not be drawn: ${why}.`, {
                shape: atop,
              })
            )
          )
          .when(Boolean(this.find), el =>
            el.child(
              this.part('find', () => findBar(this, t), why => `The find bar could not be drawn: ${why}. Esc closes it.`, {
                shape: atop,
              })
            )
          )
          .when(Boolean(this.sheet), el =>
            el.child(
              this.part(
                'sheet',
                () => sheetVeil(this, t),
                why => `What is open over the conversation could not be drawn: ${why}. Esc closes it.`,
                { shape: atop }
              )
            )
          )
      )
      .child(
        h_flex()
          .id(`${this.key}-under`)
          .w_full()
          .flex_none()
          .justify_center()
          .px(12)
          .pb(10)
          // How tall the card, the lists and the box are together: a card is bound by
          // what the pane has beside them (asks.js `spare`).
          .on_size_change((size, cx) => {
            if (size.height === this.underH) return;
            this.underH = size.height;
            if (ask) cx.notify();
          })
          .child(
            v_flex()
              .w_full()
              .max_w(COLUMN)
              .when(Boolean(said), el =>
                el.child(
                  h_flex()
                    .id(`${this.key}-error`)
                    .w_full()
                    .pb(6)
                    .gap(6)
                    .items_center()
                    .text_size(SIZE.tiny)
                    .text_color(news ? t.muted : t.bad)
                    .child(icon(news ? 'info' : 'alert', 11))
                    // (Not cut: a long line wraps, its last words are often what to do.)
                    .child(div().flex_1().min_w(0).child(String(said)))
                    .child(
                      div()
                        .id(`${this.key}-error-x`)
                        .cursor_pointer()
                        .text_color(t.dim)
                        .on_click((_e, cx) => {
                          this.error = null;
                          cx.notify();
                        })
                        .child(icon('x', 10))
                    )
                )
              )
              .when(Boolean(ask), el =>
                el.child(
                  div()
                    .id(`${this.key}-asks`)
                    .w_full()
                    .pb(6)
                    .track_focus(this.keyboard.card)
                    .when(true, el => this.keyboard.keyed('card', el))
                    .on_key_down((e, cx) => this.cardKey(e, cx))
                    // (Whether it could be drawn is the cards' to know: no key says yes to
                    // a card that is not on screen, asks.js `drew`. Its "no" is the pane's
                    // Esc, which reads nothing of the card.)
                    .child(
                      this.part(
                        'card',
                        () => {
                          const card = askCard(this, ask);
                          this.asks.drew(ask, true);
                          return card;
                        },
                        why => `This card could not be drawn: ${why}. ${escSays(ask)}.`,
                        { failed: () => this.asks.drew(ask, false) }
                      )
                    )
                )
              )
              .when(Boolean(todos), el => el.child(todos))
              .when(Boolean(queue), el => el.child(queue))
              .child(this.boxOr(t))
          )
      );
    // Around it, the key context of the pane's own bound keys (keyboard.js `keyed`): the
    // root's own context is the agent keys'. (With an id: while the pane's outermost
    // element had none, the first frame that drew something new after a press on a
    // message's text (the Quote hint, a card's "Ctrl+G" line) lost what the kit's text
    // held: its selection, and the keyboard, which was nowhere until the next click. Seen
    // in the sandbox with real keys, app 0.1.16.)
    return this.keyboard.keyed('pane', div().id(`${this.key}-keys`).size_full()).child(root);
  }
}
