// An agent's earlier steps, read when they are asked for.
//
// "Background work" shows an agent's steps from the log, and the log has only the last of
// them: after a start of the pane's helper the last 60 of each of the last 40 agents, long
// texts cut short, and of older agents none. What is before them is in the agent's own
// file on Claude's machine. The pane's helper reads it a page at a time (bridge.py
// `steps`): the page before the oldest step the pane has, then the page before that. The
// pages stand before the log's own steps in what the sheet draws, and are drawn as those
// are: the same rows, made by the same store.
//
// No drawing here. The sheet says which agent is open (`earlierFor`) and draws the row it
// gets (`withEarlier`); the steps' own drawing asks what the line over the first step
// says and does (`earlierSteps`).
//
// One agent of a workflow is read the same way. The log has nothing of it (no step, no
// call that started it): the call is made here as the store makes an Agent call's row
// (`flowCall`), every step of it is a page of its file (in the run's own folder: `run`),
// and the first page says what it was told (`told`). One that still runs is read again
// when asked, and once more when it ended (`readAgain`).
import { oneLine } from './format.js';
import { ids } from './rowparts.js';
import { apply, createState } from './store.js';
import { flowPrompt } from './workflow.js';

export const PAGE = 60; // steps asked for at a time
const WAIT_MS = 30000;
// A stretch of an agent's file with no step in it answers no step and the place where it
// got to: asked again from there, so many times for one click. (Each such answer is all
// the helper reads for one page: of an agent full of pictures, most of the half minute a
// call is given.)
const EMPTY_PAGES = 4;
// How much of agents' earlier steps a pane keeps, all agents of a conversation together:
// so many characters of the steps as they were answered (a page is up to 2 MB, so about
// four full pages; most are far smaller). See `keepEarlier`.
export const KEPT = 8_000_000;
let looks = 0; // every asking of `earlierFor`, counted: which agent was looked at last

// The rows of steps read that way (`steps`: each what the log has of an agent's step, the
// `d` of an "h" line, oldest first), made as the store makes an agent's steps from the
// log: under the call that started the agent, in a state of their own.
// `last`: nothing of the agent follows these steps (they were read from its file's end):
// a call among them with no answer was cut short, as at the end of a conversation read
// back. Before steps the pane has, such a call was answered in a step the pane does not
// have (its answer came after the first of those): it is done, with nothing to show.
// `live`: the agent still runs (one of a workflow, read from its file while it works): its
// last call is under way, and waits as it does in the conversation.
export function stepRows(toolId, steps, last = false, live = false) {
  const state = createState();
  const log = (k, d) => apply(state, { k, d });
  log('b', { type: 'history_begin' });
  log('h', {
    type: 'assistant',
    message: {
      id: 'call',
      content: [{ type: 'tool_use', id: toolId, name: 'Agent', input: {} }],
    },
  });
  for (const step of steps) log('h', { ...step, parent_tool_use_id: toolId });
  const rows = state.tools.get(toolId)?.children ?? [];
  for (const row of rows) {
    // A message of the agent's may begin in a page and go on in the log, and the store
    // names a message's parts by their number among the ones it saw: these are told apart
    // from the log's own. (A call is named by its own id.)
    if (row.kind !== 'tool') row.id = `earlier:${row.id}`;
    else if (!row.result && row.state === 'pending' && !(last && live))
      row.state = last ? 'interrupted' : 'done';
  }
  return rows;
}

// The call a workflow's agent is shown under, in "Background work": a row as the store
// makes one of an Agent call, with what the agent was told as its prompt. No such call is
// in the conversation (the script started the agent, not Claude). `agent`: workflow.js
// `flowAgent`; `told`: what its file says it was told, once that was read. The same row
// for as long as nothing it shows changed (a drawing keeps what it made of a row by the
// row's id and `rev`: a row made anew counts on).
let made = 0;
export function flowCall(kept, agent, told = null) {
  const prompt = flowPrompt(told, agent.preview);
  const key = [agent.id, agent.run, agent.state, agent.label, agent.error, prompt].join('\u0000');
  if (kept.call?.key === key) return kept.call.row;
  const toolId = `flow:${agent.id}`;
  const state = createState();
  const log = (k, d) => apply(state, { k, d });
  log('b', { type: 'history_begin' });
  log('h', {
    type: 'assistant',
    message: {
      id: 'call',
      content: [
        {
          type: 'tool_use',
          id: toolId,
          name: 'Agent',
          input: { description: agent.label, prompt },
        },
      ],
    },
  });
  // How it ended: answered (what it said last is its last step), failed with a reason,
  // or cut short with its run. One that runs has no answer yet.
  if (agent.state === 'done' || agent.error)
    log('h', {
      type: 'user',
      message: {
        content: [
          {
            type: 'tool_result',
            tool_use_id: toolId,
            content: agent.error,
            is_error: agent.state !== 'done',
          },
        ],
      },
    });
  else if (!agent.running) log('b', { type: 'history_end' });
  const row = state.tools.get(toolId);
  row.rev = `flow:${(made += 1)}`;
  kept.call = { key, row };
  return row;
}

// What the sheet keeps of agents' earlier steps: by the name of the agent's steps (`ids`),
// for one conversation. Another conversation in the pane starts with none.
function shelf(v) {
  const kept = v.kept.tasks;
  if (!kept) return null;
  const session = v.session.state.session.id ?? null;
  if (kept.earlier?.session !== session)
    kept.earlier = { session, of: new Map() };
  return kept.earlier.of;
}

// What was read of the earlier steps of the agent that the call `row` started (`agent`:
// the agent's id, which names its file). Made when first asked for:
//   raw      the steps read so far, oldest first, as they were answered
//   rows     their rows
//   before   where the page before them ends: undefined while nothing was asked, the
//            place the last answer named, null when nothing is before them
//   last     the first page was read from the file's end (the log had no step)
//   reading  a page is being read
//   failed   the last question got no answer: why, in words (the line says it, and
//            offers the same again), else null
//   size     how much was read, in characters as it was answered; `at`: when the agent
//            was last looked at (`keepEarlier`)
//   unread   the last answer ended at what the helper reads for one page, with steps
//            still before it (large ones: an agent full of pictures or of very long
//            lines): it brought fewer steps than were asked for, or none
//   said     why nothing more can be read, in words for the line
//   run      the agent is one of this run of a workflow: its file is in the run's folder
//   told     what the first page said such an agent was told (workflow.js `flowPrompt`)
//   live     its steps were read while it ran: read again when it ended (`readAgain`)
//   stale    why the last such reading brought nothing (`againSays`); null when it worked
// Null where there is nothing to read from: a recorded conversation, one with no id yet,
// an agent whose id nothing said.
export function earlierFor(v, row, agent, run = null) {
  const of = v.session.recorded ? null : shelf(v);
  if (!of || !agent || !row?.toolId || !v.session.state.session.id) return null;
  const name = ids.steps(ids.tool(v.key, row));
  let rec = of.get(name);
  if (!rec) {
    rec = {
      agent,
      run,
      told: null,
      live: false,
      tool: row.toolId,
      raw: [],
      rows: [],
      before: undefined,
      last: false,
      reading: false,
      failed: null,
      stale: null,
      unread: false,
      said: null,
      shown: null,
      size: 0,
      at: 0,
    };
    of.set(name, rec);
  }
  rec.row = row;
  rec.at = looks += 1;
  return rec;
}

// What was read stays while the pane lives and its conversation is the same, from one
// opening of the sheet to the next (each opening let go of it: after "Show in
// conversation" and back, every page was read again). Within a bound: past KEPT the
// agents looked at longest ago are let go of, to be read anew when asked; never the one
// a page is being read for (`reading`: alone past the bound, it stays until another is
// read). `opens`: the sheet opens anew: an agent nothing was read of (a read that
// failed, a file with no step) is let go of too, and asked again when its entry opens.
export function keepEarlier(v, reading = null, opens = false) {
  const of = shelf(v);
  if (!of) return;
  const oldest = [...of].sort(([, a], [, b]) => a.at - b.at);
  let size = oldest.reduce((sum, [, rec]) => sum + rec.size, 0);
  for (const [name, rec] of oldest) {
    if (rec === reading || rec.reading) continue;
    if (size <= KEPT && (rec.raw.length || !opens)) continue;
    size -= rec.size;
    of.delete(name);
  }
}

// The call `row` as the sheet draws it: with the steps read before the log's own. The
// same row for as long as neither changed.
export function withEarlier(rec, row) {
  if (!rec?.rows.length) return row;
  const own = row.children ?? [];
  const had = rec.shown;
  if (
    had?.of === row &&
    had.own === own &&
    had.count === own.length &&
    had.rows === rec.rows
  )
    return had.row;
  const shown = Object.create(row, {
    children: { value: [...rec.rows, ...own], enumerable: true },
    // What a drawing keeps of a row it keeps by the row's id and count of changes
    // (transcript.js `cached`): this one counts apart from the conversation's own row,
    // which has other steps (an agent's tool uses are counted from them).
    rev: { get: () => `${row.rev}+`, enumerable: true },
  });
  rec.shown = { of: row, own, count: own.length, rows: rec.rows, row: shown };
  return shown;
}

// Whether the agent has a step to show, its own or one that was read.
const any = rec => rec.rows.length > 0 || Boolean(rec.row.children?.length);

const GONE = "The agent's own file is gone from Claude's machine";
const NOT_YET = 'Nothing written yet: the agent has only begun.';

// An answer of the far side (bridge.py `steps_page`), taken into what is kept. True when
// the same is to be asked again from where this answer got to. (A member this does not
// know is not read.)
export function tookPage(rec, data) {
  rec.unread = Boolean(data?.unread);
  if (data?.missing || data?.unknown) {
    rec.before = null;
    rec.said = !data.missing
      ? "The agent's own file does not have the step these begin at: earlier steps cannot be found."
      : rec.run && rec.live
        ? // (A workflow's agent at work: its file is made with its first step, and it is
          // asked for again, by the person or when the agent ends.)
          NOT_YET
        : `${GONE}: its ${any(rec) ? 'earlier ' : ''}steps cannot be shown.`;
    return false;
  }
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  rec.before = typeof data?.before === 'number' ? data.before : null;
  if (Array.isArray(data?.told)) rec.told = data.told.filter(text => typeof text === 'string');
  if (!steps.length) return rec.before !== null;
  rec.size += JSON.stringify(steps).length;
  rec.raw = [...steps, ...rec.raw];
  rec.rows = stepRows(rec.tool, rec.raw, rec.last, rec.live);
  return false;
}

// One page of an agent's file, asked of the far side: the one that ends at `before` (a
// place the last answer named, the uuid of the oldest step the pane has, or null: the
// file's end).
const askPage = (v, rec, session, before) =>
  v.session.far(
    [
      'steps',
      '--session',
      session,
      '--agent',
      rec.agent,
      ...(rec.run ? ['--run', rec.run] : []),
      ...(before === null ? [] : ['--before', String(before)]),
      '--limit',
      String(PAGE),
      '--tool',
      rec.tool,
    ],
    WAIT_MS
  );

// The page before what is there is read: asked of the far side, which reads the agent's
// file. The first question names the oldest step the pane has by its uuid (no step: the
// file's end), each one after it the place the answer before named. Nothing is thrown:
// what went wrong is said by the line itself, where the person asked, and the line
// offers the same again (`earlierLine`; it stood in the pane's error line, over the box,
// beside a line in the sheet that said nothing of it).
export async function readEarlier(v, rec, cx) {
  if (rec.reading || rec.before === null) return;
  const session = v.session.state.session.id;
  if (rec.before === undefined) rec.last = !any(rec);
  rec.reading = true;
  cx.notify();
  let got = null;
  try {
    for (let again = true, n = 0; again && n < EMPTY_PAGES; n += 1) {
      const before =
        rec.before ??
        (rec.row.children ?? []).find(step => step.wire)?.wire ??
        null;
      got = await askPage(v, rec, session, before);
      // (Another conversation by now: this answer is nobody's.)
      if (v.session.state.session.id !== session) return;
      again = got.ok ? tookPage(rec, got.data) : false;
    }
  } catch (e) {
    got = { error: String(e?.message ?? e) };
  } finally {
    rec.reading = false;
  }
  rec.failed = got?.error ? oneLine(String(got.error), 200) : null;
  keepEarlier(v, rec);
  cx.notify();
}

// The steps of a workflow's agent from its file's end, anew: what it did since they were
// last read (`running`: it still works). What was read stays in sight until an answer
// brought steps, and stays if none does (it was emptied before the page came, and a page
// of no steps that named a place to ask again from left an empty sheet); the pages
// before it are let go of then (they are asked for again from where the new page begins).
// The answer is taken into a record of its own first, asked again as `readEarlier` asks
// where it says so. A reading that brought nothing says why (`stale`, `againSays`).
export async function readAgain(v, rec, cx, running) {
  if (rec.reading) return;
  const session = v.session.state.session.id;
  rec.reading = true;
  cx.notify();
  const fresh = { ...rec, raw: [], rows: [], size: 0, last: true, live: running, said: null };
  fresh.before = undefined;
  let got = null;
  try {
    for (let again = true, n = 0; again && n < EMPTY_PAGES; n += 1) {
      got = await askPage(v, rec, session, fresh.before ?? null);
      if (v.session.state.session.id !== session) return;
      again = got.ok ? tookPage(fresh, got.data) : false;
    }
  } catch (e) {
    got = { error: String(e?.message ?? e) };
  } finally {
    rec.reading = false;
  }
  const { raw, rows, size, last, live, said, before, unread, told } = fresh;
  if (!got?.ok) rec.stale = oneLine(String(got?.error ?? 'no answer'), 200);
  else if (raw.length)
    Object.assign(rec, { raw, rows, size, last, live, said, before, unread, told, stale: null });
  // (Nothing was read before either: what the answer says of the file as it is now.)
  else if (!rec.raw.length) Object.assign(rec, { live, said, before: before ?? null, unread, stale: null });
  else rec.stale = said === NOT_YET || said?.startsWith(GONE) ? 'its file is not there' : 'no step came';
  keepEarlier(v, rec);
  cx.notify();
}

// What is said of an agent whose steps could not be read again, for as long as that is so
// (a "Read again" that failed, the tries at its end): `why` beside the button, `says` with
// the steps, which are older than they look. Null where the last reading worked.
export function againSays(rec) {
  if (!rec?.stale || rec.reading) return null;
  const why = `could not be read again: ${oneLine(rec.stale, 80)}`;
  return {
    why,
    says: any(rec) ? `These steps are as of the last read that worked: they ${why}.` : null,
  };
}

// What the line over an agent's first step says, and what a click on it does (`ask`:
// none where a click would bring nothing). `count`: how many rows were read before the
// log's own.
export function earlierLine(v, rec) {
  const count = rec.rows.length;
  if (rec.reading) return { count, says: 'Reading…', ask: null };
  if (rec.before === null)
    return {
      count,
      says:
        rec.said ??
        (rec.unread
          ? 'Some earlier steps were too large to read.'
          : any(rec)
            ? 'No earlier steps: the agent began here.'
            : 'No steps of this agent were found.'),
      ask: null,
    };
  const ask = (_e, cx) => cx.spawn(async cx => readEarlier(v, rec, cx));
  if (rec.failed)
    return {
      count,
      // (What a click does comes first: the line is one row, and a long reason pushed
      // "Try again" out of it.)
      says: `Try again: could not read the ${any(rec) ? 'earlier ' : ''}steps (${oneLine(rec.failed, 80)})`,
      ask,
    };
  // (After a page that came back short: why a click brought few steps or none, with the
  // next page still offered from where that one got to.)
  return {
    count,
    says: any(rec)
      ? `Show earlier steps${rec.unread ? ' (the ones before are large: few come at a time)' : ''}`
      : `Show its steps${rec.unread ? ' (they are large: few come at a time)' : ''}`,
    ask,
  };
}

// The same for a drawing of the steps named `name`; null where nothing reads that
// agent's earlier steps (the sheet did not say so: `earlierFor`).
export function earlierSteps(v, name) {
  const rec = shelf(v)?.get(name);
  return rec ? earlierLine(v, rec) : null;
}
