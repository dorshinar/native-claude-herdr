// What the mod keeps from one start of the app to the next, and the one place that reads
// and writes it, for every pane: whatever its props, whenever it was made.
//
// The app's own storage for a mod (`localStorage`) cannot be that place (seen with a probe
// mod on 0.1.16). The app keeps one file of it per text of the props, gives each copy of
// the mod its own view of that file, as the file was when the copy was made, and writes
// the whole file from that view at every write. So a pane's write took out of the file
// what the panes made after it had written since: a newer tab's conversation, another
// pane's draft. (And a pane with props that the app brings back at its start is given
// another file than the one it wrote when it was made: the props' keys come back
// sorted.) Nothing here writes that storage any more. What it held is read where the
// places below have nothing, and taken over (`old`).
//
// Two places, by what is kept:
// - What every copy must read as it stands now, small and seldom written: the app's
//   shared state, one for all copies, saved by the app. `my-claude.tabs`: what a pane
//   opened without props goes by in its tab, and which of the tab's panes made with
//   `new` stay as they are (`stays`); `my-claude.kept`: the person's choices.
//   (Setting it draws every mod again, and a key never leaves it: so two keys, and
//   nothing the clock writes.)
// - What belongs to one conversation: the draft and what was pasted into it, written by
//   its pane, and the messages on their way, written for all the conversation's panes
//   at once (`sendingOf`: two panes of one slot each hold theirs) (`kept.of(slot)`; under the keys the old
//   storage had for them: `draft:<slot>`, `pastes:<slot>`, `sending:<slot>`). A file
//   per key under data/my-claude/kept/ (`draft-<slot>`, …), put in place whole
//   (`writeTextFile` replaces a file only while it holds what this run last saw there).
//   A file is not read at once: a pane starts when its conversation's were (`opened`).
import * as fs from 'fs/promises';
import {
  appHome,
  checking,
  exec,
  readTextFile,
  setShared,
  shared,
  spaces,
  writeTextFile,
} from 'herdr';

import { MOD } from './transport.js';

const DAY_MS = 24 * 3600 * 1000;
const TABS = 'my-claude.tabs';
const CHOICES = 'my-claude.kept';
const CHOSEN = ['quote:auto']; // the choices there are (quote.js)
const KINDS = ['draft', 'pastes', 'sending'];
const folder = () => `${appHome()}/data/${MOD}/kept`;
// Beside that folder, the pane's own notes of a conversation (main.js): how its opening
// went and what `stats` wrote, "opening-<slot>.json" and "stats-<slot>.json" (`sweep`).
const beside = () => `${appHome()}/data/${MOD}`;
const NOTE = /^(?:opening|stats)-(.+)\.json$/;
const clean = name => name.replace(/[^A-Za-z0-9_-]/g, '-');
const fileOf = key => `${folder()}/${clean(key)}`;

// This run of the app, for every copy (a module's code and what it holds are one for all
// copies; after a save of the mod's files they begin anew, from the files).
const values = new Map(); // key → its text as it stands now
const disk = new Map(); // key → what its file held when this run last read or wrote it (null: no file)
const taken = new Set(); // keys of the conversations that were opened (see `want`)
const read = new Set(); // slots whose files were read
const reading = new Set(); // the reads on their way: { since, work, end, over } (`open`)
const writing = new Map(); // key → the write on its way: { work, since }
const unwritten = new Set(); // keys whose write was out for LOST_MS and let go of: written again when the clock looks (`kept.look`)
const held = new Map(); // slot → how many panes that started have it now (`opened`, `leaving`)
const sendings = new Map(); // slot → the one writer of its `sending` file, while a pane of the conversation runs or something is held for the next (`sendingOf`)
let swept = false; // the files nobody uses any more were looked for (`sweep`)
let leftAt = 0; // when what calls left behind was last looked for (`sweepLeft`)
let own = false; // the mod's folder was made the person's own, or that is asked (`ownOnly`)
let keeps = true;
// A call that has not come back by then never will: the app drops the calls of a pane
// that closes, and what another pane's call was holding must not stay held.
const LOST_MS = 15000;
// Where the app is known to have dropped the mod's calls (`kept.again`): how long after
// that was learned a write that is still out is given up. Not at once: the pane's clock
// learns of it up to a second late, and a write asked in that second is on its way and
// answers; given up, another would write the same file beside it (in place, for a text
// too long for `writeTextFile`: a mix of both).
const AGAIN_MS = 1000;

const on = () => keeps && !checking();

// For tests: a new app, which has read nothing yet. `on`: whether anything is kept under
// a key at all (the stand-in app of a test keeps nothing until the test asks for it:
// test/stubs/pane.mjs `storage`, test/stubs/keeps.mjs).
export function keptAnew(on = true) {
  keeps = on;
  swept = false;
  leftAt = 0;
  own = false;
  for (const all of [values, disk, taken, reading, read, writing, unwritten, held, sendings]) all.clear();
}

// A read or a write that has been out for LOST_MS is over: nothing waits for it.
function dropLost() {
  const now = Date.now();
  for (const mine of [...reading]) if (now - mine.since >= LOST_MS) mine.over();
  for (const [key, mine] of [...writing])
    if (now - mine.since >= LOST_MS) {
      writing.delete(key);
      unwritten.add(key); // (it never wrote: `kept.look`)
    }
}

// Every read and write that is on its way has come to its end: it answered, or the pane
// that asked gave up on it (`opened`), or it has been out for LOST_MS.
export async function settled() {
  for (;;) {
    dropLost();
    if (!reading.size && !writing.size) return;
    await Promise.all([
      ...[...reading].map(mine => mine.end),
      ...[...writing.values()].map(mine => mine.work),
    ]);
  }
}

// What the app's own storage holds under a key, as this copy has it. Asked in a copy's
// own turn only (when it is made, by its clock), never after a wait: the storage a task
// finds after one is not surely this copy's, or this mod's (LOG.md). (The app's storage
// reads a key that is not there as undefined.)
function old(key) {
  try {
    return localStorage.getItem(key) ?? null;
  } catch {
    return null;
  }
}

const parsed = text => {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
};

// -- what every copy reads as it stands now ----------------------------------------------------

// What a pane opened without props goes by in its tab ({ slot, cwd, machine }, see
// identity in main.js), by the tab as the app names it; the few hundred used last are
// kept (`at`: when it was told, or when a pane last began by it, to the day).
// A tab nobody has told of yet is looked up in the old storage, and told from there.
export function tabRecord(tab) {
  const told = shared(TABS)?.[tab];
  if (told?.slot) return told;
  const was = oldRecord(tab);
  if (!was) return null;
  tell({ [tab]: { ...stayIn(told), ...was } });
  return shared(TABS)[tab];
}

// What the old storage has of a tab, as this copy sees it: { slot, cwd, machine }, or null.
function oldRecord(tab) {
  const was = parsed(old(`tab:${tab}`));
  if (!was?.slot) return null;
  return { slot: was.slot, cwd: was.cwd ?? null, machine: was.machine ?? null };
}

// The one place that writes the records: `more` ({ tab: { slot, cwd, machine } }) is told
// as of now, in one telling (each draws every mod again), and the list is cut to the 300
// told or used last. (A tab told as null: its record goes.)
const TABS_KEPT = 300;
function tell(more) {
  const at = Date.now();
  const next = Object.entries({
    ...shared(TABS),
    ...Object.fromEntries(
      Object.entries(more).map(([tab, record]) => [tab, record && { ...record, at }])
    ),
  })
    .filter(([tab, record]) => record || !Object.hasOwn(more, tab))
    .sort((a, b) => (b[1]?.at ?? 0) - (a[1]?.at ?? 0))
    .slice(0, TABS_KEPT);
  setShared(TABS, Object.fromEntries(next));
}

// What a tab's record says of the tab's panes made with `new` (`stays`): whoever tells
// what the tab's pane goes by tells that along.
const stayIn = record => ({
  ...(record?.stay ? { stay: record.stay } : {}),
  ...(record?.unknown ? { unknown: record.unknown } : {}),
});

// The panes made with `new` that stay as they are (newpane.js). The machine's document
// has such a pane as any pane made with `new`, and only the module that left it so knew
// better: the module after it (the mod's files saved, the app's start) took it for a
// pane to replace, with the conversation it had begun. A pane's id is the same then
// (seen live, 0.1.16 to 0.1.17), so each is kept by its id, as the app names it, in its
// tab's record, which a tab no pane goes by has for this alone:
//   stay: { pane: 'tab' (it goes by its tab) | 'left' (its place is taken, and the app
//     did not close it) };
//   unknown: how many of them went on by the tab that no document had as such a pane
//     (it could not be read, or was behind): which ones a later document says.
// → { tab: { stay, unknown } }, of the records that say any of it.
export function stays() {
  const out = {};
  for (const [tab, record] of Object.entries(shared(TABS) ?? {}))
    if (record?.stay || record?.unknown)
      out[tab] = { stay: record.stay ?? {}, unknown: record.unknown ?? 0 };
  return out;
}

// What is kept of one pane (as the app names it) made with `new` that stays as it is:
// 'left' (its place is taken: it holds no conversation), 'tab' (it goes by its tab: it
// holds the tab's conversation, or says that it has none), or null: any other pane,
// and one made with `new` that is still to be replaced.
export function staysAs(pane) {
  for (const { stay } of Object.values(stays()))
    if (Object.hasOwn(stay, pane)) return stay[pane];
  return null;
}

// `more`: { tab: { stay, unknown } }, as those tabs have it from now on, in one telling.
// Told by what a document says or once by a pane that goes on, never by a clock.
export function keepStays(more) {
  const all = shared(TABS) ?? {};
  tell(
    Object.fromEntries(
      Object.entries(more).map(([tab, { stay = {}, unknown = 0 }]) => {
        const { stay: _stay, unknown: _unknown, at: _at, ...rest } = all[tab] ?? {};
        const record = {
          ...rest,
          ...(Object.keys(stay).length ? { stay } : {}),
          ...(unknown > 0 ? { unknown } : {}),
        };
        return [tab, Object.keys(record).length ? record : null];
      })
    )
  );
}

export function keepTabRecord(tab, { slot, cwd = null, machine = null }) {
  const all = shared(TABS) ?? {};
  const had = all[tab];
  // As it is told, and told within the day: nothing to tell (telling draws every mod
  // again). An older telling is told anew: the list is cut by `at`, and a tab that is
  // in use must not be among those that go.
  if (
    had &&
    had.slot === slot &&
    had.cwd === cwd &&
    had.machine === machine &&
    Date.now() - had.at < DAY_MS
  )
    return;
  tell({ [tab]: { ...stayIn(had), slot, cwd, machine } });
}

const chosen = key => {
  const all = shared(CHOICES);
  return all && Object.hasOwn(all, key) ? all[key] : undefined;
};

// A copy that was just made hands on what its view of the old storage has and the places
// above lack: what the panes of the tabs that exist go by, and the choices. (After a save
// of the mod's files every copy is made again and keeps the view it had. A pane whose
// tab is not shown tells what it goes by only when it is drawn, and the app may end
// before that: its view, the one place that surely has its conversation, would go with
// it.) One telling for all of it: each draws every mod again.
export function takeOver() {
  if (!on()) return;
  const tabs = shared(TABS) ?? {};
  const more = {};
  for (const space of spaces())
    for (const { id } of space.tabs ?? []) {
      if (tabs[id]?.slot) continue;
      const was = oldRecord(id);
      if (was) more[id] = { ...stayIn(tabs[id]), ...was };
    }
  if (Object.keys(more).length) tell(more);
  const choices = {};
  for (const key of CHOSEN) {
    const was = chosen(key) === undefined ? old(key) : null;
    if (was !== null) choices[key] = was;
  }
  if (Object.keys(choices).length)
    setShared(CHOICES, { ...shared(CHOICES), ...choices });
}

// The mod's folder under the app's data is the person's own: drafts, pasted texts, a
// message on its way, exports, pictures and the stats file are in it. The app's fs
// makes folders and files as the umask says (seen on Linux under 027: 750 and 640; under
// the usual 022 every account of the machine reads them) and has no chmod: `chmod` is
// run for the folder, which closes what is under it, when the first pane of a run
// begins. Where that did not work the next pane asks again.
function ownOnly() {
  if (own) return;
  own = true;
  const data = `${appHome()}/data/${MOD}`;
  fs.mkdir(data, { recursive: true })
    .then(() => exec('chmod', ['700', data]))
    .then(done => {
      if (done?.code !== 0) own = false;
    })
    .catch(() => {
      own = false;
    });
}

// -- what belongs to one conversation ----------------------------------------------------------

// What a file holds (null: there is none). readTextFile takes a megabyte and no more.
async function onDisk(path) {
  try {
    return await readTextFile(path);
  } catch {
    return fs.readFile(path, 'utf8').catch(() => null);
  }
}

// What a key's file is to hold: its text; no file where there is none. But a key of a
// conversation that was opened keeps an empty file: a file is what says the old storage
// was taken over, and without one the text of before would be back at the app's next
// start (a draft sent long ago). Whether this copy's view of the old storage has a text
// for the key says nothing of that: the file of the old storage is the whole view of
// whichever copy wrote it last, as old as that copy.
const want = key => values.get(key) || (taken.has(key) ? '' : null);

async function put(key, text) {
  const path = fileOf(key);
  if (text === null) {
    // (Asked only for a file not known to be gone: `save` calls this while what the
    // key is to hold differs from what its file holds.)
    await fs.unlink(path).catch(() => {});
    disk.set(key, null);
    return;
  }
  if (disk.get(key) === undefined) disk.set(key, await onDisk(path));
  try {
    await writeTextFile(path, text, disk.get(key));
  } catch {
    // It no longer holds what this run last saw there (a second window of the app, the
    // mod's code of before a save still writing), or the text is more than writeTextFile
    // takes. Read again and written over: this is the conversation's own pane, its text
    // the newest. In place, where it cannot be otherwise.
    try {
      await writeTextFile(path, text, await onDisk(path));
    } catch {
      await fs.mkdir(folder(), { recursive: true });
      await fs.writeFile(path, text);
    }
  }
  disk.set(key, text);
}

// One write of a file at a time (the app's writeFile writes in place: two at once leave
// a mix of both), and the text as it stands when a write begins. One that fails is left
// for the key's next change (a draft that changed is saved again a second later); one
// that never answers is given up by the pane's clock (`kept.look`).
function save(key) {
  const now = writing.get(key);
  if (now && Date.now() - now.since < LOST_MS) return;
  const mine = { since: Date.now(), work: null };
  writing.set(key, mine);
  mine.work = (async () => {
    try {
      while (writing.get(key) === mine && want(key) !== disk.get(key)) {
        mine.since = Date.now();
        await put(key, want(key));
      }
    } catch {
      // Left.
    } finally {
      if (writing.get(key) === mine) writing.delete(key);
    }
  })();
}

// A write that is on its way is given up for lost: its key is free for the next `save`.
// (Should it answer after all, from a slow disk, it wrote beside whatever took its
// place: what the file holds then is looked at once more.)
function giveUp(key) {
  const out = writing.get(key);
  if (!out) return;
  writing.delete(key);
  out.work.then(() => save(key));
}

// Reads what is kept for a conversation. A key that has no file yet has what the old
// storage holds for it, as this copy sees it (the pane's own view has its own writes),
// and a file from then on, text or none. Every caller reads for itself: a read on its way belongs to
// the pane that asked, and goes with it.
// What comes back: { work, over }. `work` answers what was kept when the read came in,
// by its kind ({ draft, pastes, sending }: a text or null), whatever was written
// meanwhile. `over()` ends the read for whoever waits on it (`settled`): the pane that
// asked gave up on it. One that answers after that is still taken.
function open(slot) {
  dropLost();
  const keys = KINDS.map(kind => `${kind}:${slot}`);
  const was = new Map(keys.map(key => [key, old(key)]));
  const mine = { since: Date.now(), work: null, end: null, over: null };
  mine.end = new Promise(resolve => {
    mine.over = () => {
      reading.delete(mine);
      resolve();
    };
  });
  mine.work = Promise.all(
    keys.map(async key => {
      const text = await onDisk(fileOf(key));
      const found = text ?? (was.get(key) || null);
      // (Another read of it answered first: what that one brought stands, and what was
      // written or taken out since. This one is as old as when the app read the file.)
      if (read.has(slot)) return found;
      if (!disk.has(key)) disk.set(key, text);
      taken.add(key);
      if (values.has(key)) save(key); // written meanwhile: newer than both
      else if (text !== null) values.set(key, text);
      else {
        if (found) values.set(key, found);
        save(key); // (an empty file where the pane's own view has nothing)
      }
      return found;
    })
  )
    .then(found => {
      read.add(slot);
      return Object.fromEntries(KINDS.map((kind, i) => [kind, found[i]]));
    })
    .finally(mine.over);
  reading.add(mine);
  return mine;
}

// A pane starts (`then`) when what is kept for its conversation was read: the box is
// made with it. At once where this run has read it already.
// A read that has not answered after READ_MS is asked again by the pane's clock, and
// once more after as long: the app drops a pane's first calls now and then (LOG.md,
// "Lost calls": nothing resolves, nothing rejects), and the pane stayed on its spinner.
// After the last try has had its time the pane starts with nothing kept rather than
// not at all. `then` runs once, whichever read answers; one that answers later still
// leaves what was written meanwhile as it is (`open`).
// A pane that started with nothing kept is told when a read answers after all
// (`late(cx, found)`, once; `found` as `open` answers): a message that was on its way
// when the pane before it closed is in no other place, and the pane's next send would
// write its own over it.
const READ_MS = 2000;
const READS = 3;
export function opened(slot, cx, then, late = null) {
  if (!on()) return then(cx);
  ownOnly();
  const start = cx => {
    held.set(slot, (held.get(slot) ?? 0) + 1);
    then(cx);
  };
  if (read.has(slot)) return start(cx);
  // (Its draft's file says by its time that the conversation was opened: `sweep`.)
  exec('touch', ['-c', fileOf(`draft:${slot}`)]).catch(() => {});
  let asked = 0;
  let begun = false;
  let without = false; // it began with nothing kept: no read had answered
  let last = null; // the read asked last
  const begin = cx => {
    if (begun) return;
    begun = true;
    again.cancel();
    start(cx);
  };
  const ask = cx => {
    asked += 1;
    last?.over(); // (the one before has had its time)
    const mine = open(slot);
    last = mine;
    cx.spawn(async cx => {
      const found = await mine.work;
      if (!begun) return begin(cx);
      if (!without) return;
      without = false;
      late?.(cx, found);
    });
  };
  const again = cx.timer.every(READ_MS, cx => {
    if (asked < READS) return ask(cx);
    last?.over();
    without = true;
    begin(cx);
  });
  ask(cx);
}

// -- when a conversation's files go --------------------------------------------------------------
//
// With the pane, when the person closes it: the box is gone, and its draft with it. Not
// when the app quits or the mod's files are saved: the pane comes back then. And once
// per run of the app, what was left behind all the same (a tab closed while its pane did
// not run, a removal the app dropped): the files nobody wrote or opened for a month,
// unless something still names their conversation. In doubt a file stays.

// A pane of the conversation closes (main.js `leaves`): asked as the close begins, in
// the copy's own turn (the old storage is read here). What comes back is to be called
// once it is known that the person closed the pane: it removes what is kept for the
// conversation and answers when that is done. Not while another pane has the
// conversation; and not a message that was on its way: it is in no other place, and the
// next pane of the conversation offers it. Where the old storage (as this copy has it)
// still holds a text for a key, an empty file stays in the key's place: without one the
// text of before would be back when the conversation is opened again (see `want`).
export function leaving(slot) {
  if (!on()) return null;
  held.set(slot, Math.max(0, (held.get(slot) ?? 0) - 1));
  const keys = KINDS.map(kind => `${kind}:${slot}`);
  const stale = new Set(keys.filter(key => old(key)));
  return () => {
    if (held.get(slot)) return null;
    for (const key of keys) {
      if (key === `sending:${slot}` && values.get(key)) continue;
      values.delete(key);
      if (!stale.has(key)) taken.delete(key);
      // (A write of the key that is still out is the closing pane's own, asked before
      // it closed, as its draft's is: main.js `close`. The app dropped it with the
      // pane, and it held the key against this removal, which is asked once: the file
      // stayed, and the draft was back when the conversation was next opened.)
      giveUp(key);
      save(key);
    }
    read.delete(slot);
    return Promise.all(keys.map(key => writing.get(key)?.work));
  };
}

// Once per run of the app: the files of conversations nobody uses any more go. A
// conversation's files go together, and only when each of them is older than SWEEP_DAYS
// (a pane that begins touches its draft's file: `opened`), no tab's record names the
// conversation, no pane of this run has opened it, and `named()` does not have it: the
// conversations a daemon is listed for (main.js). The app's fs tells no file's age:
// `find` does, here and on a Mac. Where it cannot be asked nothing is removed.
// The pane's notes of a conversation (`NOTE`: one small file per conversation, written
// beside the folder and never removed) are files of the conversation here: they go with
// the rest, and one of them that is newer keeps the rest.
const SWEEP_DAYS = 30;
export async function sweep(named = () => []) {
  if (swept || !on()) return;
  swept = true;
  try {
    const names = await fs.readdir(folder());
    const notes = (await fs.readdir(beside())).filter(name => NOTE.test(name));
    // (The files right under the two folders, by their paths as `find` prints them.)
    const found = await exec(
      'find',
      [folder(), beside(), '-maxdepth', '1', '-type', 'f', '-mtime', `+${SWEEP_DAYS}`],
      { timeout: 20000 }
    );
    if (found?.code !== 0) return;
    const aged = new Set(found.stdout.split('\n'));
    const inUse = new Set(
      [
        ...Object.values(shared(TABS) ?? {}).map(record => record?.slot),
        ...[...taken].map(key => key.slice(key.indexOf(':') + 1)),
        ...named(),
      ]
        .filter(Boolean)
        .map(clean)
    );
    // By conversation, as the files' names have it: "<kind>-<slot>", and a note's.
    const bySlot = new Map();
    const add = (slot, path) => bySlot.set(slot, [...(bySlot.get(slot) ?? []), path]);
    for (const name of names) {
      const kind = KINDS.find(kind => name.startsWith(`${kind}-`));
      if (kind) add(name.slice(kind.length + 1), `${folder()}/${name}`);
    }
    for (const name of notes) add(NOTE.exec(name)[1], `${beside()}/${name}`);
    for (const [slot, files] of bySlot) {
      if (inUse.has(slot) || !files.every(path => aged.has(path))) continue;
      for (const path of files) await fs.unlink(path).catch(() => {});
    }
  } catch {
    // (No folder yet, or the app does not answer: nothing to remove in this run.)
  }
}

// What a call that never came back left beside that folder: a request to herdr-core too
// long for one argument ("core-<id>.json": agent.js `core`), a command too long for one
// ("command-<id>.json": transport.js `sendTo`, a long message among them), and a file
// on its way to its place ("….part": the helper's source, a picture; transport.js
// `bring`, `fetchBlob`). Each is removed by its own call when that is done; the app
// drops the calls of a pane that closes, and of every copy when the mod's files are
// saved: nothing after them runs, and the file stayed for good.
// They go once they are LEFT_MIN minutes old: when a pane begins, and once more
// LEFT_AGAIN_MS later, when what the copies before it left has come of age (main.js
// `begin`); one look a minute at most, for all the panes that begin together.
// The age: no call may still need the file. The longest way from a file's writing to
// its reading is a command's for another machine whose helper has to be put there
// first: 20 s to ask for it, three minutes to carry it, 30 s to place it (transport.js
// `bridgePath`, `upload`). The app's fs tells no file's age: `find` does (see `sweep`).
const LEFT = /^(?:core|command)-.*\.json$|\.part$/;
const LEFT_MIN = 10;
export const LEFT_AGAIN_MS = (LEFT_MIN + 1) * 60000;
export async function sweepLeft() {
  if (!on() || Date.now() - leftAt < 60000) return;
  leftAt = Date.now();
  try {
    const names = (await fs.readdir(beside())).filter(name => LEFT.test(name));
    if (!names.length) return;
    const found = await exec(
      'find',
      [beside(), '-maxdepth', '1', '-type', 'f', '-mmin', `+${LEFT_MIN}`],
      { timeout: 20000 }
    );
    if (found?.code !== 0) return;
    const aged = new Set(found.stdout.split('\n'));
    for (const name of names) {
      const path = `${beside()}/${name}`;
      if (aged.has(path)) await fs.unlink(path).catch(() => {});
    }
  } catch {
    // (No folder yet, or the app does not answer: nothing to remove now.)
  }
}

// What is kept for one conversation, asked by the conversation's name: its draft, what
// was pasted into it, a message on its way ({ draft, pastes, sending }). Each is a text:
// `get()` (null: nothing is kept, or its files are not read yet: `opened`), `set(text)`,
// `remove()`; written to its file from here.
const entry = key => ({
  get: () => (on() ? (values.get(key) ?? null) : null),
  set(text) {
    if (!on()) return;
    values.set(key, String(text));
    save(key);
  },
  remove() {
    if (!on()) return;
    values.delete(key);
    save(key);
  },
});
// A message on its way, for all the panes of one conversation. `sending:<slot>` is one
// file, and each pane wrote it whole from what it alone held: of two panes with a
// message out the file had the second's only, and the first's answer took the file away
// under the second (the mod saved then: the message was gone, words and name). So it has
// one writer: what every pane of the conversation that runs holds out, and what a pane
// that closed held then (in no other place until a pane that starts takes it).
// `box`: { entries(): what it holds out, as the file has them; closed(); knows(m):
// whether an entry of the file is one of its own }.
// One object per conversation, made when its first pane asks (every write of every
// pane asks: the three functions were made anew each time), and let go of when the
// last pane of the conversation has closed and nothing is held (`write`): it stayed
// for every conversation a pane had opened in this run of the app.
export function sendingOf(slot) {
  const made = sendings.get(slot);
  if (made) return made;
  const file = entry(`sending:${slot}`);
  const all = { boxes: new Set(), left: [], said: undefined };
  // (A pane that closed says no more: what it held is kept as it stood.)
  const running = () => {
    for (const box of [...all.boxes]) {
      if (!box.closed()) continue;
      all.boxes.delete(box);
      all.left.push(...box.entries());
    }
    return [...all.boxes];
  };
  const one = {
    join(box) {
      if (on()) all.boxes.add(box);
    },
    // Written whole, and only where it changed (`anyway`: the file may hold what a
    // pane of before wrote).
    write(anyway = false) {
      if (!on()) return;
      const boxes = running();
      const seen = new Set();
      const held = [...all.left, ...boxes.flatMap(box => box.entries())].filter(m => {
        const key = m.uuid ?? JSON.stringify(m);
        return !seen.has(key) && Boolean(seen.add(key));
      });
      const said = held.length ? JSON.stringify(held) : null;
      // (Nobody runs and nothing is held: the next pane of the conversation begins as
      // its first did.)
      if (!boxes.length && !said && sendings.get(slot) === one) sendings.delete(slot);
      if (said === all.said && !anyway) return;
      all.said = said;
      if (said) file.set(said);
      else file.remove();
    },
    // Of what the file held when a pane starts (`found`: its entries), what is that
    // pane's to take: nothing a pane that runs holds. What a closed pane left is the
    // taker's from here on.
    take(found) {
      const boxes = running();
      all.left = [];
      if (!found.length && all.said === undefined) all.said = null;
      // (One kept for its name alone, `drafted`, is known to every pane whose draft
      // holds its words: the draft is the conversation's too, one for all its panes.)
      return found.filter(m => m.drafted || !boxes.some(box => box.knows(m)));
    },
  };
  // (Where nothing is kept, nothing is written and so nothing ever let go of.)
  if (on()) sendings.set(slot, one);
  return one;
}

export const kept = {
  of: slot =>
    Object.fromEntries(KINDS.map(kind => [kind, entry(`${kind}:${slot}`)])),
  // The app dropped the calls of this mod (a copy of it closed: the pane's clock sees
  // that, main.js `watchLoop`). A write among them never answers. It held its key for
  // LOST_MS, in which `save` returned at once, and after that nothing saved the key
  // until its text next changed: a draft typed on and then left alone stayed on disk
  // as it was before, a message on its way was never written, and the last write of
  // the pane that closed kept its own files from going (`leaving`). A moment later
  // (AGAIN_MS: `cx`'s timer) every write that was on its way when this was said and
  // still is, is given up, and each key whose text is not its file's is saved.
  again(cx) {
    if (!on()) return;
    const at = Date.now();
    cx.timer.after(AGAIN_MS, () => {
      const keys = new Set([...values.keys(), ...taken, ...disk.keys()]);
      for (const [key, mine] of [...writing]) {
        if (mine.since > at) continue;
        giveUp(key);
        keys.add(key);
      }
      for (const key of keys) if (want(key) !== disk.get(key)) save(key);
    });
  },
  // Asked by the pane's clock (main.js `watchLoop`). The app also drops calls with no
  // copy of the mod closing (a pane's first ones), and nothing says so: such a write
  // held its key for LOST_MS, and after that nothing saved the key until its text next
  // changed (a message on its way: never). A write that has been out that long is given
  // up here, and its key saved where its text is not its file's: once per LOST_MS for
  // as long as the app goes on dropping it. (One that failed is no such write: it is
  // left for the key's next change, as before.)
  look() {
    if (!on()) return;
    const now = Date.now();
    for (const [key, mine] of [...writing]) {
      if (now - mine.since < LOST_MS) continue;
      giveUp(key);
      unwritten.add(key);
    }
    for (const key of unwritten) if (want(key) !== disk.get(key)) save(key);
    unwritten.clear();
  },
};

// The person's choices, read and written by key as the app's own storage was (CHOSEN:
// the choices there are), in the shared state. A choice that is taken back stays there
// as null: it is not asked of the old storage again.
export const keep = {
  getItem(key) {
    if (!on()) return null;
    return chosen(key) ?? null;
  },
  setItem(key, value) {
    if (!on()) return;
    setShared(CHOICES, { ...shared(CHOICES), [key]: String(value) });
  },
  removeItem(key) {
    if (!on()) return;
    if (chosen(key) !== null)
      setShared(CHOICES, { ...shared(CHOICES), [key]: null });
  },
};
