// Panes that do not run. The app starts a mod's pane when its tab is first shown: until
// then the pane is in the layout, and no copy of the mod looks after its stand-in. So
// it is again after the mod's files were saved (an install): every copy is made anew,
// and only the one in the tab being shown is drawn and starts. A pane whose copy runs
// and never finds its pane is one of them too, after a while (ownCopy). A pane
// that runs does that for them (agent.js is the pane's own half; `agent` here is the
// Agent of the pane that runs, for the calls it can make):
// - a stand-in that says "working", or another state than its conversation's daemon
//   reports, is told how the conversation stands now (speakForAbsent);
// - a pane that has no stand-in gets one (standForAbsent): after `/agent on`, which ended
//   them all before, or after its machine started anew.
import { panes, terminals } from 'herdr';

import {
  BACK_MS,
  DOC,
  MOD,
  awayIn,
  backoff,
  byAge,
  daemonsSay,
  layoutOf,
  readAgain,
  standIns,
} from './agentlists.js';
import { agentSwitch } from './agentswitch.js';
import { tabRecord } from './kept.js';
import {
  bare,
  isPaneId,
  linesFor,
  machineOf,
  modPanes,
  named,
  paneAt,
  placeOf,
  stateOf,
  takesBlock,
  terminalsOf,
} from './standin.js';
import { bridge, slotName } from './transport.js';

const SPEAK_EVERY = 60000; // how often stand-ins of panes that do not run are spoken for
const HEAR_EVERY = 5000; // how often the app's lists are read for a daemon that says another state than its stand-in
const MAKE_EVERY = 5000; // how often a pane without a stand-in is looked for, while one was found
const OWN_SOON = 60000; // how long a copy that has not found its pane yet is left to do so

// The Agents that run in this app (a tab not shown since the app started has none yet),
// and what all of them need done once.
export const copies = new Set();
let speakAt = 0; // when stand-ins of panes that do not run are next spoken for
let hearAt = 0; // when the app's lists are next read for them
let speaking = null; // the Agent whose round of speaking for them is out
// What is known of such a stand-in's daemon, by its pane's name → { claude: the machine
// its Claude runs on, once a layout said it; pair: the two states that differed when its
// daemon was last asked for that; at: when }.
const heard = new Map();
let making = null; // the Agent that is making a stand-in for a pane that does not run: one at a time
let makingFor = null; // and the pane it is for, as the app names it
// Such a pane, by its name → { n: how often one was tried for it, at: not again before,
// not: the Agents that cannot know its conversation, for as long as each is there, met:
// how often in a row its block met another writer's change (see standFor) }.
const tried = new Map();
// The stand-in that was started for such a pane, by its name → its address as the app
// names it: from `hc run`'s answer until the app's list has the terminal. How long
// after the answer that is, nobody measured: a look in between (another copy's, a
// second later; the next one after a block's write met another writer's change) found
// none listed and started another, each with a block of its own, and Herdr named the
// pane two or three times until its tab was shown. So what was started is known here,
// and whether it lives is the core's word (agent.js `unlisted`), not a time.
const startedFor = new Map();
// A pane that does not run and whose conversation is in a terminal's Claude Code, by
// its name → { id: the conversation's, as its daemon said when it was asked; missed:
// since when the app's list has no such agent any more }. Nothing stands for it
// (agentlists.js `awayIn`, agent.js `elsewhere`), and while the app's list still has
// that terminal as an agent its daemon is not asked again: the list alone is read.
const awayFor = new Map();

// Everything from the start: at once after the switch came on again; and for tests, a new app.
export function absentAnew() {
  speakAt = 0;
  hearAt = 0;
  heard.clear();
  speaking = null;
  making = null;
  makingFor = null;
  tried.clear();
  startedFor.clear();
  awayFor.clear();
  for (const copy of copies) copy.absentAt = 0;
}

// A pane closes. The app drops the calls of a pane that closes: nothing comes back from
// them, and nothing after them runs (transport.js, Session.guard). So what the pane held
// for all the others is let go here, or nobody would speak or stand for the panes that
// do not run until the app is started again. The round it left unfinished is another's
// to make, at once.
export function absentLetGo(agent) {
  if (speaking === agent) {
    speaking = null;
    speakAt = 0;
    hearAt = 0;
    for (const known of heard.values()) known.at = 0;
  }
  if (making === agent) {
    making = null;
    makingFor = null;
  }
}

// True while a pane that runs is making that pane's stand-in (it took the pane for one
// with no copy of its own): the pane's own copy then starts none, and finds this one.
export const madeElsewhere = name => Boolean(making) && makingFor === name;

// True for a pane of its tab's conversation, by the props it was opened with: a pane
// opened without a slot is known by its tab (main.js `identity`). Not one a split key
// made (`new`: newpane.js): that pane holds no conversation, for as long as it is
// there (it is replaced by a pane with a slot of its own, or says that it could not be
// yet). So nothing stands for it (`standFor`), and no copy known by its tab takes its
// block for its own (agent.js `locate`).
export const tabsOwn = props => !props.slot && !props.new;

// Which pane am I: the panes of a machine's document that a copy of the mod can be, by
// the props each was made with, in the document's order: [{ space, tab, pane }] (ids).
// The app tells a copy nothing of its pane, and its list of panes says nothing of
// props; the document has every pane's block with its id and its props. A copy opened
// with a slot of its own (`slot`: its conversation's name) is a block with that slot,
// in `tab` where one is given; a copy known by its tab (no `slot`) is that tab's block
// without a slot and without `new` (`tabsOwn`).
// One pane, as a rule, and then that is the copy's own: what tells two native panes of
// one tab apart before a press in either. More where two panes were opened alike (two
// with one slot, two without props in one tab): nothing in a document tells those
// apart. Every rule that asks which pane a copy is goes by this: its Agent (agent.js
// `locate`, which shares such panes out among the copies), the keyboard (agent.js
// `whichPanes`: only where there is one), and what stands for the tab's pane where the
// tab's record is gone (main.js `standsFor`).
export const ownPanes = (doc, slot, tab = null) => {
  if (!slot && !tab) return [];
  const can = slot ? p => Boolean(p.slot) && slotName(p.slot) === slot : tabsOwn;
  return [...modPanes(doc, MOD)]
    .filter(at => (!tab || at.tab === bare(tab)) && can(at.props))
    .map(at => ({ space: at.space, tab: at.tab, pane: at.pane }));
};

// Whether a pane has a copy of its own that looks after its stand-in. `name`, `tab`:
// the pane and its tab as the app names them; `slot`: its conversation.
// That is a copy which found itself to be this pane in a layout (`paneId`): it makes,
// places and tells the stand-in from then on, and tries again where that fails. Until a
// copy has found its pane, it may be this one's if it goes by this pane's tab or runs
// this conversation: it is left to get there for a while (it looks once its log was
// read), and no longer. Not by the conversation alone: a copy that runs it from another
// pane (two panes on one conversation; a pane that took another tab for its own) looks
// after that pane's stand-in, and one whose pane is not this one any more (the app
// made the copy anew, and starts the new one when its tab is next shown) after none.
function ownCopy(name, tab, slot) {
  const now = Date.now();
  for (const copy of copies) {
    if (copy.closed) continue;
    if (copy.paneId) {
      if (copy.paneId === name) return true;
    } else if (
      now - copy.since < OWN_SOON &&
      (copy.view.slot === slot || (Boolean(tab) && copy.view.p.tab === tab))
    )
      return true;
  }
  return false;
}

// Who may take a "Needs you" away from a stand-in, and when. There are two kinds:
// - one with a word for what it waits for ("permission", "question") is a card's. A
//   card is the daemon's: the word goes with the card, or with the daemon when that
//   ends by itself, told by the pane or, for a pane that does not run, by whoever
//   speaks for it;
// - one with no such word is the pane's own: the folder question, a process that is
//   stopped, a turn that was cut off or a Claude Code that ended badly and that nobody
//   has looked at yet (states.js STANDS). The daemon knows none of these (at the folder
//   question it lives and reports nothing, a stopped process still says "working", one
//   that was cut off is gone), so nobody who goes by the daemon takes it away: only the
//   pane itself, when it runs and the person has looked, or the thing has passed. All
//   that is said over it is a card of the daemon's, which is "Needs you" still.
// True for a stand-in ({ status, kind }, as the app lists it) that says the second kind.
const ownWord = s => stateOf(s.status) === 'blocked' && !s.kind;

// True where a stand-in that says `has` ({ status, kind }, as the app lists it) says
// another thing than its conversation's daemon: it is then told the daemon's word.
// `says`: { status, kind, cut }, by the daemon's own answer (daemonSays) or by what its
// own terminal reports in the app's list (differing). The one rule for both.
// From the pane's own "blocked" (`ownWord`) only a daemon that waits at a card differs.
function differs(has, says) {
  if (ownWord(has)) return says.status === 'blocked' && Boolean(says.kind);
  if (says.status !== stateOf(has.status)) return true;
  // Both wait: for another thing (a question after a permission; a stand-in told no
  // such word), or the card went with a daemon that was cut off.
  return says.kind
    ? says.kind !== has.kind
    : Boolean(says.cut) && Boolean(has.kind);
}

// How a conversation stands by its daemon's own word, as a stand-in on `machine` is told
// it: { status, kind, lines, cwd, cut, away }. `claude`: the machine its Claude runs on.
// `cut`: no daemon is there, and the slot's file still says a turn was under way or a
// card waited: it was ended from outside in the middle of it (a daemon that ends by
// itself says "stopped" last). That needs the person, as the pane itself would say it.
// `kind`: what it waits for, the one word that is told (in `lines`) and gone by; `had`:
// the word the stand-in has for that now, if any.
// `away`: the conversation's id where it is in a terminal's Claude Code that Herdr
// lists as an agent (agentlists.js `awayIn`), else null. That it was handed to a
// terminal is the slot's own word, in the answer already asked for here: its state
// file's `handed_off` (bridge.py: the daemon's note at its end, or `handed`'s where no
// daemon was there; a daemon that lives and starts nothing beside a terminal's Claude
// Code says it too), which is what the pane's own session reads from the log
// (transport.js `handedOff`); a copy that stands for a pane that does not run knows
// the slot and nothing else.
async function daemonSays(agent, claude, slot, machine, had = null) {
  const got = JSON.parse(
    await agent.guard(
      bridge(claude, ['status', slot], 20000),
      24000,
      "asking the pane's helper"
    )
  );
  const meta = got.meta ?? {};
  const cut =
    !got.alive &&
    (meta.state === 'running' || meta.state === 'requires_action');
  const status = !got.alive
    ? cut
      ? 'blocked'
      : 'idle'
    : meta.pending?.length || meta.state === 'requires_action'
      ? 'blocked'
      : meta.state === 'running' || meta.state === 'starting'
        ? 'working'
        : 'idle';
  const cwd = meta.cwd ?? null;
  // What it waits for, where it does (Herdr shows that word): the daemon's answer has
  // no word for it, its own terminal says it in the app's list. A daemon that lives
  // and waits, waits at a card. Where its own terminal does not say for what (it is
  // not in the app's list), the word the stand-in has stays, and one that has none is
  // told "permission": with no such word its "blocked" would read as the pane's own
  // (`ownWord`), and stand when the card was answered.
  const kind =
    status === 'blocked' && !cut
      ? ((daemonsSay().get(slot) ?? []).find(
          d => d.machine === claude && d.kind
        )?.kind ??
        had ??
        'permission')
      : null;
  const lines = linesFor({
    status,
    kind,
    title: meta.title ?? null,
    // Its folder means something only where Claude's folders are.
    cwd: claude === machine ? cwd : null,
  });
  const id = meta.session_id ?? null;
  const away =
    awayIn(meta.handed_off === 'terminal', id) === 'there' ? id : null;
  return { status, kind, lines, cwd, cut, away };
}

// The two states that differ, in one word, where a stand-in says another thing than its
// conversation's daemon reports in its own terminal (`differs`; `daemons`: daemonsSay);
// else null. By the app's lists alone. Until a layout said where the stand-in's Claude
// runs, a daemon of that name on any machine counts.
function differing(s, name, daemons) {
  const claude = heard.get(name)?.claude;
  const other = (daemons.get(s.slot) ?? []).find(
    d =>
      (claude === undefined || d.machine === claude) &&
      differs(s, { status: d.state, kind: d.kind })
  );
  return other
    ? `${stateOf(s.status)} ${s.kind} ${other.state} ${other.kind}`
    : null;
}

// True where a stand-in that says "working" needs no asking about by the minute: its
// daemon's own terminal is in the app's list, and what that says is read there every few
// seconds (asked about only where the two differ). Only once a layout said where its
// Claude runs (the first time it is asked about, in a run of the app): a daemon of that
// name on another machine does not speak for it.
const heardOf = (s, known, daemons) =>
  known?.claude !== undefined &&
  (daemons.get(s.slot) ?? []).some(d => d.machine === known.claude);

// The same for a stand-in that says "blocked": no asking while a daemon's own terminal
// of its conversation's name is in the app's list. Until a layout said where its Claude
// runs, one of that name on any machine counts, as for the two states that differ: a
// card that waits is not asked about for that alone, not even once.
const waitsListed = (s, known, daemons) =>
  (daemons.get(s.slot) ?? []).some(
    d => known?.claude === undefined || d.machine === known.claude
  );

// Stand-ins of panes that do not run hear nothing: one that said "working" when the app
// ended says so for good, and the end of its turn, or its question, never reaches the
// person; one that said "idle" says so through a turn its daemon began by itself (a
// wake-up, the end of work in the background) and through that turn's question. A pane
// that runs speaks for them, by what each conversation's daemon says of itself:
// - once when the app has started, then every minute for as long as one still says
//   working and its daemon has no terminal of its own in the app's list (its daemon
//   ended, its machine is away); and every minute for as long as one says blocked at a
//   card with no such terminal listed (a card that waited when its daemon went. One
//   that ended by itself: nothing waits any more, and it is told "idle", or Herdr would
//   say "Needs you" of a conversation that is asleep. One that was ended from outside:
//   the turn was cut off, and it is told "blocked" with no word for what it waits for,
//   the pane's own, which stands until the pane has been looked at). Not one that says
//   the pane's own "blocked" (`ownWord`: nobody who goes by the daemon takes that away);
// - every few seconds the app's lists alone are read: a stand-in that says another
//   state than its daemon's own terminal is asked about at once, and after that once a
//   minute for as long as the same two states differ (a stand-in that cannot be told).
// So at rest, where every stand-in says what its daemon says, nothing is called.
// One call to the daemon's machine per such stand-in and round, and one read of the
// layout per machine. ("Does not run": has no copy of its own, see ownCopy.)
export function speakForAbsent(agent, now) {
  if (now < hearAt || speaking) return;
  hearAt = now + HEAR_EVERY;
  const round = now >= speakAt;
  if (round) speakAt = now + SPEAK_EVERY;
  const listed = terminals();
  const daemons = daemonsSay(listed);
  const tabs = new Map(panes().map(p => [p.pane, p.tab]));
  const theirs = standIns({}, listed)
    .filter(s => isPaneId(s.pane) && s.slot)
    .map(s => ({ ...s, name: named(s.machine, s.pane) }));
  // (What is known of a stand-in goes with it.)
  const names = new Set(theirs.map(s => s.name));
  for (const name of heard.keys()) if (!names.has(name)) heard.delete(name);
  const absent = theirs
    .map(s => ({ ...s, pair: differing(s, s.name, daemons) }))
    .filter(s => {
      const known = heard.get(s.name);
      const due =
        s.pair !== null &&
        (known?.pair !== s.pair || now - known.at >= SPEAK_EVERY);
      const asked =
        round &&
        (s.status === 'working'
          ? !heardOf(s, known, daemons)
          : s.status === 'blocked' &&
            !ownWord(s) &&
            !waitsListed(s, known, daemons));
      if (!due && !asked) return false;
      return !ownCopy(s.name, tabs.get(s.name) ?? null, s.slot);
    });
  if (!absent.length) return;
  speaking = agent;
  const docs = new Map();
  const one = async ({ machine, pane, slot, status, kind, name, pair, address }) => {
    // Its pane has started since the round's list was made (its tab was shown): the
    // pane tells its stand-in itself from then on, and what the daemon said a moment
    // ago must not be told over the pane's newer word (the pane would not say it again).
    const started = () =>
      agent.closed || ownCopy(name, tabs.get(name) ?? null, slot);
    // Asked about now, however this goes: not again for the same two states within the
    // minute (a layout that is not read, a daemon that does not answer).
    const known = { ...heard.get(name), pair, at: Date.now() };
    heard.set(name, known);
    if (!docs.has(machine))
      docs.set(machine, agent.core('doc.get', { name: DOC, on: machine }));
    const doc = (await docs.get(machine)).value;
    // Where its Claude runs: on the machine the pane was opened for; with none named,
    // a pane with a slot of its own runs it on this computer, and one known by its tab
    // on the machine of its space (see identity in main.js), which is the stand-in's.
    const opened = paneAt(doc, MOD, pane)?.props;
    if (!opened) return;
    const claude = opened.machine ?? (opened.slot ? null : machine);
    known.claude = claude;
    if (started()) return;
    const says = await daemonSays(agent, claude, slot, machine, kind);
    if (started()) return;
    // Its conversation is in a terminal's Claude Code: the stand-in is told nothing
    // and ends (as the pane's own copy would end it: agent.js `elsewhere`).
    if (says.away) {
      awayFor.set(name, { id: says.away, missed: 0 });
      await agent.end(address);
      return;
    }
    if (differs({ status, kind }, says))
      await agent.feed(machine, pane, says.lines);
  };
  // One after the other, and what fails waits for the next round.
  (async () => {
    for (const s of absent.slice(0, 12)) {
      // (Closed meanwhile: the round is another pane's by now, see absentLetGo.)
      if (agent.closed) return;
      await one(s).catch(() => {});
    }
  })().finally(() => {
    if (speaking === agent) speaking = null;
  });
}

// A pane that does not run and has no stand-in is on no agent list until its tab is
// shown. One at a time, a pane that runs makes it: only a pane whose own block the app
// shows (blocks of this make are read by this app), only while no write of its own is
// watched (the block written here is watched by it like its own), and with its own turn
// held (`aside`), so that nothing of its own is written beside it. A pane that cannot be
// stood for (a tab of another make, a daemon that does not answer) is tried again ever
// more rarely. Each pane that runs looks for itself (`absentAt`): not every one can know
// the conversation of every other (see standFor).
export function standForAbsent(agent, now) {
  if (now < agent.absentAt || making || agent.written || agent.busy) return;
  // What the app shows a stand-in's block for has one; one that is not shown yet is
  // looked into in the document (standFor).
  const shown = new Set(
    panes()
      .map(p => p.terminal)
      .filter(Boolean)
  );
  const listed = terminals();
  // (What was started for a pane is the list's from the moment the list has it.)
  for (const [name, address] of startedFor)
    if (listed.some(t => t.address === address)) startedFor.delete(name);
  // A pane's stand-in is the oldest the app lists for it, for everyone who looks
  // (`standFor`, agent.js `keepOldest`): with a younger one shown and the oldest not,
  // the oldest gets its block here and the younger ends (`oneTooMany`), and at no
  // moment is the pane on no list. And what was started for it and is not listed yet,
  // where its block is shown.
  const oldest = new Map();
  for (const s of standIns({}, listed).sort(byAge)) {
    const name = named(s.machine, s.pane);
    if (!oldest.has(name)) oldest.set(name, s.address);
  }
  const have = new Set(
    [...oldest, ...startedFor]
      .filter(([, address]) => shown.has(address))
      .map(([name]) => name)
  );
  const own = new Set([...copies].map(c => c.paneId));
  const when = p => tried.get(p.pane)?.at ?? 0;
  const all = panes();
  // A pane whose conversation is in a terminal's Claude Code (`awayFor`: its daemon
  // said so when one was last to be made for it) is left without, for as long as the
  // app's list has that terminal as an agent, and BACK_MS more (a list that misses
  // a terminal at one look is no end). Then its daemon is asked again (standFor).
  for (const name of [...awayFor.keys()])
    if (!all.some(p => p.pane === name) || own.has(name) || have.has(name))
      awayFor.delete(name);
  const away = p => {
    const known = awayFor.get(p.pane);
    if (!known) return false;
    if (awayIn(true, known.id, listed) === 'there') known.missed = 0;
    else known.missed ||= now;
    return !known.missed || now - known.missed < BACK_MS;
  };
  const lacking = all.filter(
    p =>
      p.mod === MOD &&
      isPaneId(bare(p.pane)) &&
      !have.has(p.pane) &&
      !own.has(p.pane) &&
      !agentSwitch(machineOf(p.pane)) &&
      layoutOf(machineOf(p.pane)) === 'ready' &&
      when(p) !== Infinity &&
      !tried.get(p.pane)?.not.has(agent) &&
      !away(p)
  );
  // While one is still to be made the look is short (it reads the app's lists alone).
  // So it is while a pane's conversation is away: its stand-in is made again some
  // seconds after the terminal's Claude Code ended, not a minute.
  agent.absentAt =
    now + (lacking.length || awayFor.size ? MAKE_EVERY : SPEAK_EVERY);
  const without = lacking.find(p => when(p) <= now);
  if (!without) return;
  // What a pane opened without props goes by: as that pane told every copy; from before
  // panes told it, as far as this copy's view of the mod's storage has it (read now,
  // before anything is awaited: after that the storage read is not surely this mod's).
  const record = tabRecord(without.tab);
  making = agent;
  makingFor = without.pane;
  agent.aside(() =>
    standFor(agent, without, record).finally(() => {
      if (making !== agent) return;
      making = null;
      makingFor = null;
    })
  );
}

// The stand-ins of a machine that are one too many, as the app names them: of a pane
// that no copy of this app holds, all but the oldest the app lists. A pane's own copy
// ends those of its pane (agent.js `keepOldest`, and by the same rule: the oldest
// stays, for everyone who looks); a pane with no copy had nobody to. One too many is
// what an `hc run` leaves that answered after its asker was gone (the mod's files were
// saved, its pane closed, its deadline passed): nobody has its address, it gets no
// block, and where the pane was stood for meanwhile it lived on beside that one until
// the pane's tab was shown. Asked by a pane that runs, at its sweep (agent.js).
export function oneTooMany(machine) {
  const held = new Set([...copies].map(c => c.paneId));
  const first = new Set();
  const more = [];
  for (const s of standIns({ machine }).sort(byAge)) {
    const name = named(machine, s.pane);
    if (held.has(name)) continue;
    if (first.has(name)) more.push(s.address);
    else first.add(name);
  }
  return more;
}

// `name`, `tab`: the pane and its tab as the app names them; `record`: what a pane
// without props goes by in its tab ({ slot, cwd, machine }, or null).
async function standFor(agent, { pane: name, tab }, record) {
  const machine = machineOf(name);
  const pane = bare(name);
  const was = tried.get(name) ?? { n: 0, at: 0, not: new WeakSet() };
  const now = { n: was.n + 1, at: backoff(15000, was.n), not: was.not };
  tried.set(name, now);
  // Not this one, as long as the app runs: it is to have none (a recording, `agent:
  // false`). (Never for a pane because a copy of it runs: that copy may go, or never
  // get to look, and the pane would be on no agent list until its tab is shown.)
  const never = () => {
    now.at = Infinity;
  };
  const doc = await agent.core('doc.get', { name: DOC, on: machine });
  const at = paneAt(doc.value, MOD, pane);
  if (!at || at.props.fixture || at.props.agent === false) return never();
  // Nor a pane a split key made: it holds no conversation (`tabsOwn`).
  if (!at.props.slot && !tabsOwn(at.props)) return never();
  const slot = slotName(at.props.slot ?? record?.slot ?? '');
  if (!slot) {
    // A pane opened without a slot is known by its tab. It has not told what it goes by
    // (it did not run since panes tell that), and this copy's view of the mod's storage
    // does not have it (the app keeps a store per set of props, and gives each copy its
    // own view of it, see kept.js). Another pane that runs may have it (not
    // counted as a try); none does for a pane that was never shown.
    was.not.add(agent);
    tried.set(name, was);
    return;
  }
  // A copy of its own may be about to look after it: left to that, and looked at again
  // soon (not counted as a try).
  if (ownCopy(name, tab, slot)) {
    tried.set(name, { n: was.n, at: Date.now() + 3 * MAKE_EVERY, not: was.not });
    return;
  }
  // One that lives without a block is taken (an earlier try met a newer document); one
  // with a block, here or elsewhere, is for its own pane to look into. The oldest the
  // app lists; with none listed, one the core has all the same (the app's list comes
  // after `hc run`'s answer): the terminal of a block in the pane's tab (written before
  // the mod's files were saved: the module began anew since), or what was started here
  // and has no block yet. Never a second one while the first lives.
  let address = standIns({ machine, pane }).sort(byAge)[0]?.address ?? null;
  if (!address) {
    // (Not what the app lists: such a terminal is known, and is not this pane's.)
    const listed = new Set(terminals().map(t => t.address));
    const may = [
      ...terminalsOf(doc.value, at.tab).map(t => named(machine, t)),
      ...[startedFor.get(name)].filter(Boolean),
    ].filter(a => !listed.has(a));
    address = (await agent.unlisted([...new Set(may)], pane))?.address ?? null;
    if (agent.closed) return;
    if (!address) startedFor.delete(name);
  }
  if (address && placeOf(doc.value, bare(address))) return;
  // Before anything is started: a tab that takes a block, in a layout the app reads, on
  // a machine that is not switched off.
  if (!takesBlock(doc.value, at.tab) || layoutOf(machine) !== 'ready') return;
  if (await agent.switchedOff(machine)) return;
  const claude = at.props.machine ?? record?.machine ?? null;
  const says = await daemonSays(agent, claude, slot, machine);
  if (agent.closed) return;
  // Its conversation is in a terminal's Claude Code, which Herdr lists: nothing
  // stands for the pane (agent.js `elsewhere` is the same rule for a pane that runs;
  // Herdr listed two agents for one conversation otherwise, and this is the door a
  // pane goes through whose tab is not shown). One that lives without a block ends.
  // No try that failed: looked at again by the app's list alone (standForAbsent).
  if (says.away) {
    awayFor.set(name, { id: says.away, missed: 0 });
    tried.set(name, was);
    if (address) await agent.end(address);
    return;
  }
  awayFor.delete(name);
  // The switch was asked when this look began, several waits ago, and is asked again
  // after each wait from here on: `/agent off` that came meanwhile ended the stand-ins
  // the app listed then, once for all copies (agent.js `retire`), and one made after
  // that would be nobody's to end ("working" in Herdr's list for good).
  if (agentSwitch(machine)) return;
  let started = null;
  if (!address) {
    // Where Claude works when that is on this machine, else the space's own folder.
    const folder =
      claude === machine
        ? (says.cwd ?? at.props.cwd ?? record?.cwd ?? null)
        : (doc.value.spaces?.find(s => s.id === at.space)?.folder ?? null);
    address = await agent.start(says.lines, folder, { machine, pane, slot });
    started = address;
    startedFor.set(name, address);
  }
  if (agent.closed) return;
  // (What was started here ends here; one that was found is the list's, as it was.)
  if (agentSwitch(machine)) {
    if (started) await agent.end(started);
    return;
  }
  // Written as a pane's own is (agent.js, placeBlock). A layout the app stopped reading
  // meanwhile, or another writer in between: the next try reads again.
  const where = { machine, tab: at.tab, pane };
  let placed = null;
  let failed = null;
  try {
    placed = await agent.placeBlock(doc, where, bare(address));
  } catch (error) {
    failed = error;
  }
  // With the switch off meanwhile it ends, started here or found. Its block written
  // here: the app takes a dead terminal's block out itself. No block (the write met a
  // newer document: the app took out the blocks of those the switch ended): there is no
  // next try to take it, and it would live on as a terminal on no list.
  if (agentSwitch(machine)) {
    await agent.end(address);
    return;
  }
  // Another writer came first (the app, at any change of a tab): the document's way of
  // saying "read again", and no try that failed. Read again at the next look, a few
  // times in a row; a document that keeps changing waits as any other failure does.
  if (readAgain(failed, was.met ?? 0))
    tried.set(name, { ...was, met: (was.met ?? 0) + 1 });
  if (failed) throw failed;
  // Watched by this pane; should it have closed meanwhile, by another that runs.
  const watcher = agent.closed
    ? [...copies].find(c => !c.closed && !c.written && !c.busy)
    : agent;
  watcher?.wrote(machine, at.tab, placed.id);
  tried.delete(name);
}
