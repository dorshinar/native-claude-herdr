// What covers the transcript for a moment: earlier conversations, the session's facts,
// background work, usage, what Claude Code knows, a file, keys and commands. Each is an
// entry of the sheets' registry (sheet.js): what it reads when it opens, what it shows
// and its keys. The screens of Claude Code's terminal UI are in screens.js.
import { h_flex, v_flex, Editor, EditorState } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { readTextFile, theme } from 'herdr';

import {
  ago,
  bytes,
  cost,
  duration,
  grouped,
  money,
  oneLine,
  plural,
  span,
  stripAnsi,
  tokens,
  unhidden,
} from './format.js';
import { MODES } from './input.js';
import { enterAlone } from './keyboard.js';
import {
  NO_EARLIER,
  askSheet,
  closeSheet,
  defineSheets,
  factRows,
  freshSheet,
  openSheet,
  picks,
  quiet,
  roomFor,
  walked,
} from './sheet.js';
import { limitNote, linkSays } from './states.js';
import {
  earlierFor,
  againSays,
  earlierLine,
  flowCall,
  keepEarlier,
  readAgain,
  readEarlier,
  withEarlier,
} from './steps.js';
import { notSent, ownBackground, tasksShown } from './store.js';
import { endWord, taskPaused, taskSince } from './tasks.js';
import { callKind, describe } from './tools.js';
import { agentBody, holdSteps } from './transcript.js';
import { whyNot } from './transport.js';
import { SIZE, alpha, colors, icon, ported, roomy, textButton, prose } from './ui.js';
import { AGENT_STATES, flowAgent, flowAgentId, flowEarlier, taskWaits, waitStands } from './workflow.js';

// The rows of a list of facts that have something to say.
const said = facts => facts.filter(([, value]) => value);

// -- earlier conversations -----------------------------------------------------------------------

async function loadSessions(v, _cx, sheet) {
  const cmd = ['sessions', '--limit', '60'];
  if (v.cwd) cmd.push('--cwd', v.cwd);
  const got = await v.session.far(cmd, 30000);
  sheet.sessions = got.data?.sessions ?? [];
  if (got.error) v.error = `Could not list the conversations: ${got.error}`;
}

function resumeSheet(v, t) {
  const s = v.session.state;
  const list = v.sheet.sessions ?? [];
  if (!list.length) return quiet(t, NO_EARLIER);
  return v_flex()
    .w_full()
    .children(
      list.map((item, index) => {
        const current = item.id === s.session.id;
        return h_flex()
          .id(`${v.key}-session-${index}`)
          .w_full()
          .min_h(44)
          .px(12)
          .py(6)
          .gap(10)
          .items_center()
          .cursor_pointer()
          .border_b(1)
          .border_color(alpha(t.line, 0.5))
          .when(index === v.sheet.pick, el => el.bg(t.selected))
          .hover(st => st.bg(t.hover))
          .on_click((_e, cx) =>
            cx.spawn(async cx => v.resumeSession(item.id, cx))
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(1)
              .child(
                div()
                  .truncate()
                  .text_size(SIZE.small)
                  .text_color(t.foreground)
                  .child(
                    oneLine(
                      item.title || item.first || item.last || item.id,
                      160
                    )
                  )
              )
              .child(
                div()
                  .truncate()
                  .text_size(SIZE.tiny)
                  .text_color(t.dim)
                  .child(
                    [
                      item.title && item.first ? oneLine(item.first, 90) : null,
                      item.branch && item.branch !== 'HEAD'
                        ? item.branch
                        : null,
                      // ("4+": the count has not reached the file's end yet.)
                      plural(item.more ? `${item.turns ?? 0}+` : (item.turns ?? 0), 'prompt'),
                      bytes(item.size),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  )
              )
          )
          .when(current, el =>
            el.child(
              div()
                .flex_none()
                .px(6)
                .h(18)
                .flex()
                .items_center()
                .rounded(4)
                .bg(alpha(t.accent, 0.15))
                .text_size(SIZE.tiny)
                .text_color(t.accent)
                .child('open here')
            )
          )
          .child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.muted)
              .child(ago(item.mtime))
          );
      })
    );
}

function resumeKey(v, e, cx) {
  const list = v.sheet.sessions ?? [];
  if (!list.length) return;
  if (walked(v, e, list.length, cx)) return cx.stop_propagation();
  if (e.key !== 'enter') return;
  const item = list[v.sheet.pick];
  cx.stop_propagation();
  if (item) cx.spawn(async cx => v.resumeSession(item.id, cx));
}

// -- the session's facts -------------------------------------------------------------------------

// What Claude Code's own /status says is asked of one that runs; without an answer the
// pane's own facts are shown all the same. Kept: it shows at once the next time.
async function loadStatus(v, _cx, sheet) {
  const got = await v.session.ask({ subtype: 'get_status' }, { wait: 15 });
  if (got.ok) sheet.kept.info = got.data;
}

// The kinds of message the pane did not know what to do with, and how often each came.
function unread(unknown) {
  const kinds = [...(unknown ?? [])];
  if (!kinds.length) return '';
  return `${plural(kinds.length, 'kind')} of message: ${kinds.map(([kind, count]) => `${kind} ×${count}`).join(', ')}`;
}

// The pane's own faults (its `faults`, store.js `faultNoted`: a part, a row or an agent
// that could not be drawn, the reading of the log that threw), as facts of the
// status sheet, where there is any: a line that says what to do with them, then each by
// its name, how often it threw and the first line of its message. The line in the
// fault's place on screen says the kind of fault and never the message; this is where
// the message is read. It is content (it can quote what a line of the log held): plain
// text, with what does not show written out. A click copies, as on every fact: a
// fault with its trace, the first line all of them.
function faultFacts(faults) {
  const all = [...(faults ?? [])];
  if (!all.length) return [];
  const whole = ([name, { fault, times }]) => `${name} ×${times}\n${fault}`;
  return [
    [
      'Faults',
      `${plural(all.length, 'fault')} of my-claude's own. Copy these lines into a report: a click on one copies it with its trace, a click here all of them.`,
      all.map(whole).join('\n\n'),
    ],
    ...all.map(entry => [
      unhidden(oneLine(entry[0], 60)),
      `×${grouped(entry[1].times)} · ${unhidden(oneLine(String(entry[1].fault).split('\n', 1)[0], 200))}`,
      whole(entry),
    ]),
  ];
}

function statusSheet(v, t) {
  const s = v.session.state;
  const u = s.usage;
  const mcp = (s.session.mcp ?? [])
    .map(m => `${m.name} (${m.status})`)
    .join(', ');
  const facts = [
    ['Conversation ID', s.session.id ?? 'not started'],
    ['Folder', v.cwd ?? ''],
    ['Added folders', (s.session.dirs ?? []).join(', ')],
    ['Machine', v.p.machine ?? 'this computer'],
    ['Model', s.session.model ?? ''],
    ['Mode', MODES[s.session.mode]?.label ?? s.session.mode ?? ''],
    ['Output style', s.session.outputStyle ?? ''],
    ['Claude Code', s.session.version ?? ''],
    ['Cost', cost(u.cost)],
    [
      'Context',
      u.window ? `${tokens(u.context)} of ${tokens(u.window)} tokens` : '',
    ],
    ['Tools', String(s.session.tools?.length ?? 0)],
    ['Skills', String(s.session.skills?.length ?? 0)],
    ['Agents', (s.session.agents ?? []).join(', ')],
    ['Plugins', (s.session.plugins ?? []).map(p => p.name).join(', ')],
    ['MCP servers', mcp],
    [
      'Background',
      tasksShown(s)
        .running.map(task => task.description ?? task.kind ?? task.id)
        .join(' · '),
    ],
    ['Helper', `mc-${v.slot} (hc read mc-${v.slot})`],
    [
      'Herdr agent',
      !v.agent.wanted
        ? v.agent.offWords
        : v.agent.speaks
          ? 'listed'
          : v.agent.error
            ? `not listed: ${v.agent.error}`
            : 'not listed yet',
    ],
    [
      'Link',
      `${linkSays(v.session)}${v.session.error ? `: ${v.session.error}` : ''}${v.session.phase ? ` (${v.session.phase})` : ''}`,
    ],
    ['Goal', s.goal ? `${s.goal.condition} (${plural(s.goal.checks, 'check')})` : ''],
    // Messages of Claude Code the pane has no reading for: here, so that a new kind is seen.
    ['Not understood', unread(s.unknown)],
    ...faultFacts(v.faults),
    // What Claude Code's own /status says, where the pane has not said it already.
    ...(v.sheet.kept.info?.sections ?? []).flatMap(section =>
      (section.rows ?? [])
        .filter(row => !['Version', 'Session ID', 'cwd', 'Model'].includes(row.label))
        .map(row => [row.label, row.value])
    ),
  ];
  return factRows(v, t, 'fact', said(facts), { name: 110, pad: 12 });
}

// -- background work -----------------------------------------------------------------------------

const TASK_KINDS = {
  local_bash: ['terminal', 'shell'],
  local_agent: ['bot', 'agent'],
  local_workflow: ['layers', 'workflow'],
  mcp_task: ['plug', 'MCP'],
  monitor: ['eye', 'monitor'],
};

// (What the sheet lists is worked out in the store, `tasksShown`: the header counts it too.)

// What the tasks sheet keeps while the pane lives (its `kept`, made when it first opens):
// the task that is unfolded, what was read of each task's output
// ({ text, total, truncated, live, error, at, asked, still }), when the pane last asked
// to be drawn for a read that was due (`drawAsked`), and whether the view goes after the
// newest step of a running agent (`follow`). By the pane, not by the open sheet: a read
// may come back after the sheet closed.
function tasksKept(v) {
  const kept = v.kept.tasks;
  kept.out ??= new Map();
  kept.sizes ??= new Map();
  // The tasks whose output is being read, by id. (One slot for all of them: the answer
  // for one emptied it while another's first read was out, and each tick then started
  // one more read of that one.)
  kept.reading ??= new Set();
  return kept;
}

const taskLive = (v, id) => ownBackground(v.session.state).some(b => b.task_id === id);

// Whether an entry's clock goes: it runs. (A paused task has ended: tasks.js.)
// (Not for a run that waits for the usage limit, nor for an agent of it that joined the
// wait: "waiting" there. workflow.js `taskWaits`; `waits`: such an agent, the run's wait.
// One whose row still runs is at work.)
// (Nor one that has not begun: an agent of a workflow that waits for a free place has
// no start to count from, and "running 0ms" stood in its line for as long as it waited.)
// The clock counts from `taskSince`: the start, later by the time the task was held.
const waitingFor = task => task.waits || taskWaits(task) || null;
const ticking = task =>
  Boolean(task.live || task.running) && taskSince(task) !== null && !waitingFor(task);

// What stands in the clock's place for an entry that goes on and counts no time: why
// not, or its own word (`word`: an agent of a workflow, by its state: "queued"). One
// that waits for the usage limit says so and until when, in the words the run's row has
// for it ("waiting · resets in 1h 30m": workflow.js `waitStands`). The words change by
// themselves: the sheet's tick asks for a frame when they are others (`waitsSaid`).
function standing(task) {
  const wait = waitingFor(task);
  return wait ? waitStands(wait) : (task.word ?? 'running');
}
const waitsSaid = list =>
  list
    .filter(task => (task.live || task.running) && waitingFor(task))
    .map(standing)
    .join('\n');

// One agent of a workflow, as an entry: the one that was opened from the run's row
// (`kept.flow`: { task, agent }, said as the sheet opens). It opens to its steps as an
// agent of the conversation does: what it was told, what it did, how it ended, read from
// its own file (steps.js). `flow`: what names that file (workflow.js `flowAgent`); `row`:
// the call it is shown under (steps.js `flowCall`: no call of the conversation started
// it); `shows`: the run's row, where "Show in conversation" goes. Null while no such
// agent was opened, or the run is not this conversation's.
// The run's list may name the opened id no more: Claude Code starts an agent again
// under a new id, and puts a row with no id in its place while the run waits for the
// usage limit (workflow.js `flowEarlier`). The entry stays then, by what the list last
// said of that id (`was`), as an earlier try (`earlier`): the sheet showed only the run,
// and the try's steps, still in its file, could not be opened.
function flowEntry(v) {
  const kept = tasksKept(v);
  const s = v.session.state;
  const task = kept.flow ? s.tasks.get(kept.flow.task) : null;
  const call = task?.toolId ? s.tools.get(task.toolId) : null;
  if (!call) return null;
  // (The run's own id is in the call's answer: asked of the row once for each change of it.)
  const held = (kept.flowHeld ??= {});
  if (held.of !== call || held.rev !== call.rev)
    Object.assign(held, { of: call, rev: call.rev, run: describe(call, v.cwd, v.home).runId });
  const found = flowAgent(task, held.run, kept.flow.agent);
  if (found) held.was = found;
  const mine = held.was?.id === flowAgentId(task.id, kept.flow.agent) && held.was.run === held.run;
  const agent = found ?? (mine ? flowEarlier(task, held.was) : null);
  if (!agent) return null;
  if (held.id !== agent.id) Object.assign(held, { id: agent.id, told: null });
  let row = flowCall(held, agent, held.told);
  const back = earlierFor(v, row, agent.agent, agent.run);
  if (back && back.told !== held.told) {
    // (What its file says it was told, once the first page came: the row's prompt.)
    held.told = back.told;
    row = flowCall(held, agent, held.told);
    back.row = row;
  }
  return {
    id: agent.id,
    kind: 'local_agent',
    agent: agent.kind,
    description: agent.label,
    live: false,
    running: agent.running,
    waits: agent.running && agent.state === 'queued' ? taskWaits(task) : null,
    status: agent.status,
    // (How it ended as its line on the run's row says it, in that line's colour: of the
    // seven states `status` has four, and "skipped" read "stopped", "blocked" "failed".)
    ...AGENT_STATES[agent.state],
    earlier: agent.earlier ?? null,
    startedAt: agent.startedAt,
    usage: agent.usage,
    flow: agent,
    row,
    shows: call,
  };
}

// What the sheet lists: the conversation's background work (store.js `tasksShown`), and
// under its run the workflow's agent that was opened (first, where the run is not listed).
function listed(v) {
  const shown = tasksShown(v.session.state);
  const entry = flowEntry(v);
  if (!entry) return shown;
  const at = shown.list.findIndex(task => task.id === entry.flow.task);
  return { ...shown, list: [...shown.list.slice(0, at + 1), entry, ...shown.list.slice(at + 1)] };
}

// The entry that is unfolded, as the list has it now (`list`: the one a drawing already
// worked out), or null. What the sheet's body shows of it and what its head offers are
// both read from here. (The body told the head through fields it set while it was drawn.)
function openEntry(v, list = listed(v).list) {
  const id = tasksKept(v).open;
  return id ? (list.find(task => task.id === id) ?? null) : null;
}

// The call of the agent whose steps an entry opens to, or null: any other entry opens to
// text.
const stepsOf = entry => (entry?.kind === 'local_agent' && entry.row) || null;

// The kinds of task Claude Code has output for (`get_task_output`): a command it runs and
// a Monitor's. It refuses the request for any other (a server's long task, a workflow):
// such an entry opens to what it says of itself (`taskSays`), and nothing is asked.
const READ = new Set(['local_bash', 'monitor']);
const hasOutput = task => READ.has(task?.kind);

// How long after one read of a running task's output the next is asked for: a second
// after one that brought something else than the one before it, then twice as long each
// time while the output stands, up to half a minute. Each read is a process on Claude's
// machine and a request to Claude Code: a command that waits for an hour was asked
// 3,600 times, and then 900 (every four seconds, for as long as the sheet stayed open).
const READ_AFTER = [1000, 2000, 4000, 8000, 16000, 30000];
// (The sheet's clock ticks once a second, a little early or late.)
const readDue = (out, now = Date.now()) =>
  now - out.asked >= READ_AFTER[Math.min(out.still ?? 0, READ_AFTER.length - 1)] - 500;
// How often a pane with a read due asks to be drawn again, while it is not looked at.
const DRAW_AFTER = 5000;

// Whether the pane is looked at, for a read of `out` that is due (main.js `looking`:
// drawn a moment ago, in the window in front). Nobody is shown what a pane out of view
// reads: an Output sheet left open in a tab that was not shown went on asking, a process
// on Claude's machine every few seconds for hours. A pane that rests is not drawn either,
// in view or not, so it asks to be (one out of view is not), and knows at the next tick,
// as the pane does for a conversation that sleeps (main.js `lookAgain`); looked at again,
// the read that was due goes out at once.
function seen(v, kept, out, cx) {
  if (v.looking()) return true;
  const now = Date.now();
  const asked = kept.drawAsked ?? 0;
  if (asked < out.asked || now - asked >= DRAW_AFTER) {
    kept.drawAsked = now;
    cx.notify();
  }
  return false;
}

// The end of a shell task's output; an agent's steps and report are already in the state.
// A frame is asked for when the read brought something else than the one before it (it
// asked for one after every read: the pane's whole drawing each second for output that
// stood still).
async function readTask(v, id, cx) {
  const kept = tasksKept(v);
  // (As the list has it: what runs in the background is listed by Claude Code's own
  // word, also where the log began after the task started and has no more of it.)
  const s = v.session.state;
  const task = tasksShown(s).list.find(entry => entry.id === id) ?? s.tasks.get(id);
  if (!hasOutput(task) || kept.reading.has(id)) return;
  kept.reading.add(id);
  const live = taskLive(v, id);
  const asked = Date.now();
  // Read while the sheet is open: never a reason to start Claude Code.
  const got = await v.session.ask({ subtype: 'get_task_output', task_id: id }, { wait: 10 });
  const had = kept.out.get(id);
  const now = got.ok
    ? {
        text: got.data.output ?? '',
        total: got.data.total_bytes ?? 0,
        truncated: Boolean(got.data.truncated),
      }
    : had?.text
      ? null // (what was read before stays: an answer that failed takes nothing away)
      : { error: whyNot(got) };
  const same =
    !now ||
    (Boolean(had) &&
      had.text === now.text &&
      had.total === now.total &&
      Boolean(had.truncated) === Boolean(now.truncated) &&
      had.error === now.error);
  // `still`: how many reads in a row brought nothing new.
  kept.out.set(id, { ...(now ?? had), live, at: Date.now(), asked, still: same ? (had?.still ?? 0) + 1 : 0 });
  kept.reading.delete(id);
  if (!same) cx.notify();
}

// The agent's id, which names its own file on Claude's machine: its task's, or what the
// answer to its call said. An entry known by its call alone has none. (A workflow's agent:
// its own, and its file is in the run's folder: `runOf`.)
const agentOf = entry => entry.flow?.agent ?? (entry.id === entry.row?.toolId ? null : entry.id);
const runOf = entry => entry.flow?.run ?? null;

// The open entry is an agent's that ended with no step in the log (the log has the steps
// of the last agents only): its last steps are read by themselves, once (steps.js). What
// they are kept in when that is still to do, or null. The log never has a step of a
// workflow's agent: one that still runs is read too, as far as its file goes.
function stepsDue(v, entry) {
  const row = stepsOf(entry);
  if (!row || ((entry.live || entry.running) && !entry.flow) || row.children?.length) return null;
  const back = earlierFor(v, row, agentOf(entry), runOf(entry));
  return back && back.before === undefined && !back.reading && !back.failed ? back : null;
}
function readSteps(v, cx) {
  const entry = openEntry(v);
  const due = stepsDue(v, entry);
  if (!due) return;
  due.live = Boolean(entry.flow && entry.running);
  cx.spawn(async cx => readEarlier(v, due, cx));
}

// A workflow's agent whose steps were read while it worked: what was read of them, while
// they may be read again. By the person while it runs ("Read again"); by the sheet once,
// when it ended (`AGAIN` tries where the far side does not answer).
const AGAIN = 3;
function flowSteps(v, entry) {
  if (!entry?.flow) return null;
  const back = earlierFor(v, entry.row, agentOf(entry), runOf(entry));
  return back && (entry.running || back.live) && back.before !== undefined ? back : null;
}
function readFlow(v, entry, cx) {
  const back = flowSteps(v, entry);
  if (!back || back.reading) return;
  if (!entry.running) back.tries = (back.tries ?? 0) + 1;
  cx.spawn(async cx => readAgain(v, back, cx, Boolean(openEntry(v)?.running)));
}

function toggleTask(v, id, cx) {
  const kept = tasksKept(v);
  kept.open = kept.open === id ? null : id;
  kept.follow = true;
  if (kept.open) cx.spawn(async cx => readTask(v, id, cx));
  if (kept.open) readSteps(v, cx);
  cx.notify();
}

export async function stopTask(v, id, cx) {
  const got = await v.session.ask({ subtype: 'stop_task', task_id: id }, { wait: 10 });
  if (!got.ok) v.error = `Could not stop it: ${whyNot(got)}`;
  cx.notify();
}

// `show`: the task to unfold as the sheet opens. The list begins at that task, or at its
// top (what runs is first there): the kit keeps a scroll area where it was left.
async function loadTasks(v, cx, sheet) {
  const kept = tasksKept(v);
  kept.bring = sheet.show ?? '';
  // (Opened from a workflow's row at one of its agents: that agent is listed from here on.)
  if (sheet.agent) kept.flow = sheet.agent;
  // (What an earlier opening read of agents' earlier steps stays, within a bound.)
  keepEarlier(v, null, true);
  kept.plain = false;
  if (!sheet.show) return;
  kept.open = sheet.show;
  kept.follow = true;
  readSteps(v, cx);
  await readTask(v, sheet.show, cx);
}

// For how long an entry has run: the one thing in the sheet that changes by itself, each
// second. The sheet is the pane's own drawing, made whole with every frame of the pane:
// drawn by the pane, the clocks cost its whole frame each second while anything listed
// ran (6,346 calls of the kit with the sheet's costliest drawing open). Each is a view of
// its own (rowviews.js says how the kit has such views): the sheet's tick tells the
// clocks, about ten calls each, and the pane is not drawn.
const runningFor = since => `running ${duration(Date.now() - (since ?? Date.now()))}`;
const clockText = (t, since) =>
  div().flex_none().text_size(SIZE.tiny).text_color(t.accent).child(runningFor(since));

// Its props, the very object: { v, since }.
class Clock extends View {
  init(props) {
    this.p = props;
  }

  render() {
    return clockText(this.p.v.t, this.p.since);
  }
}

// The clock that stands at `key` ("list:<id>" in an entry's line, "head:<id>" in the
// sheet's head: a view is in a frame once), or the same words drawn by the pane while it
// has no view (until the next tick; where the kit takes none).
const clockAt = (v, t, key, since) =>
  tasksKept(v).clocks?.get(key)?.entity ?? clockText(t, since);

// The clocks, each second, from the sheet's tick: a timer of the pane's, the call in
// which the kit takes a view being made and being told. One is made for each entry that
// runs and for the open agent in the head (a frame of the pane takes the new ones in),
// each is told the time, and one whose entry no longer runs is released: taken out of
// what a frame reads first, a released view in a frame fails the frame.
// False where the kit refused: no view is kept then, and the pane draws the clocks.
function tendClocks(v, cx, list) {
  const kept = tasksKept(v);
  const wanted = new Map();
  for (const task of list)
    if (ticking(task)) wanted.set(`list:${task.id}`, taskSince(task));
  const open = openEntry(v, list);
  if (stepsOf(open) && ticking(open))
    wanted.set(`head:${open.id}`, taskSince(open));
  const clocks = (kept.clocks ??= new Map());
  let made = false;
  try {
    for (const [key, clock] of clocks) {
      if (wanted.has(key)) continue;
      clocks.delete(key);
      clock.entity.release();
    }
    if (kept.plain) return wanted.size === 0;
    for (const [key, since] of wanted) {
      const clock = clocks.get(key);
      if (clock) {
        clock.props.since = since;
        cx.notify(clock.entity);
        continue;
      }
      const props = { v, since };
      clocks.set(key, { props, entity: cx.new(Clock, props) });
      made = true;
    }
  } catch {
    // (For as long as this sheet is open: asked again each second, a view was made and
    // released each second.)
    kept.plain = true;
    for (const [key, clock] of clocks) {
      clocks.delete(key);
      try {
        clock.entity.release();
      } catch {
        // Gone already.
      }
    }
    return wanted.size === 0;
  }
  if (made) cx.notify();
  return true;
}

// The sheet follows the output of the task it shows, and its clocks, each second while an
// entry it lists runs (`tendClocks`). (It asked for a frame at every tick: sixty frames in
// an idle minute with nothing running; then for one each second while something ran.) A
// read draws what it brought by itself, when that is something new.
function tasksTick(v, cx) {
  const kept = tasksKept(v);
  const { list } = listed(v);
  const open = openEntry(v, list);
  const id = open?.id;
  const out = id ? kept.out.get(id) : null;
  const live = taskLive(v, id);
  // While it runs, as often as its output moves (`readDue`), and only while somebody
  // looks (`seen`). One read after the task ended brings its last lines, at once.
  if (hasOutput(open) && (!out || (live ? readDue(out) && seen(v, kept, out, cx) : out.live)))
    cx.spawn(async cx => readTask(v, id, cx));
  // (An agent's entry that the sheet found open as it opened.)
  if (stepsDue(v, open)) readSteps(v, cx);
  // (A workflow's agent that ended since its steps were read: its last ones, once.)
  const ended = open && !open.running ? flowSteps(v, open) : null;
  if (ended && (ended.tries ?? 0) < AGAIN) readFlow(v, open, cx);
  // (Until when an entry waits: drawn again when those words are no longer so.)
  const waits = waitsSaid(list);
  const stale = waits !== (kept.waits ?? '');
  kept.waits = waits;
  if (!tendClocks(v, cx, list) || stale) cx.notify();

}

// From an agent's entry to its call in the conversation: the sheet closes, the row comes
// into view as it is (folded, unless the person unfolded it). What is open in the sheet
// stays so for the next time.
function showInConversation(v, row, cx) {
  closeSheet(v, cx);
  v.showRow(cx, row);
}

const FOLLOW_PX = 40; // nearer to the end than this, the view goes after the newest step
const MOVED_PX = 4; // further than this from where it last stood, the list was moved

// A pointer event over the list said where it stands (`at`: ui.js `porter`; null when it
// did not say). Moved up by the person, the view is theirs; back at the end, it goes
// after the newest step again. The wheel says both ways. A drag of the scrollbar says
// nothing while it lasts: from its press (`grab`) the view is the person's (a running
// entry's clock draws every second, and each frame took the thumb back to the end), and
// where the button is let go says the rest: over the list, or by the next move over it
// when it was let go elsewhere. So does a button let go after the list moved with no
// turn of the wheel and no press that was heard. A move or a press says only that the
// end is in view: text that grew after its frame leaves the list short of its end for a
// moment, under a pointer that only passes. `dy`: what a wheel event turns by, also when
// it did not say where the list stands.
function tasksPointed(kept, kind, at, dy = 0) {
  if (kind === 'grab') {
    kept.grabbed = true;
    kept.follow = false;
    return;
  }
  if (!at) {
    if (kind === 'wheel' && dy > 0) kept.follow = false;
    return;
  }
  const top = at.top - at.dy;
  const atEnd = at.total - at.viewH - top < FOLLOW_PX;
  const dropped = kept.grabbed && (kind === 'release' || kind === 'move');
  if (dropped) kept.grabbed = false;
  const moved = kind === 'release' && Math.abs(at.top - (kept.stood ?? at.top)) > MOVED_PX;
  if (kind === 'wheel' ? at.dy : dropped || moved) kept.follow = atEnd;
  else if (atEnd && !kept.grabbed) kept.follow = true;
  kept.stood = top;
}

function taskHead(v, t, task, index, open) {
  const [glyph, kind] = TASK_KINDS[task.kind] ?? ['layers', task.kind];
  const going = task.live || task.running;
  const steps = task.kind === 'local_agent' && Boolean(task.row);
  // (`word`, `tone`: an agent of a workflow, by its own state. `flowEntry`. `earlier`:
  // a try of one that was started again since: what it is, before how it ended.)
  // (How it ended: tasks.js `endWord`.)
  const state = task.earlier
    ? 'earlier try'
    : task.status === 'completed'
      ? endWord(task.status)
      : (task.word ?? endWord(task.status) ?? 'ended');
  // (A pause is the person's own doing, in the terminal: its word is no alarm.)
  const tone = going
    ? t.accent
    : task.earlier
      ? t.dim
      : task.status === 'completed'
        ? t.ok
        : ((task.tone && t[task.tone]) ?? (taskPaused(task.status) ? t.dim : t.bad));

  const detail = [
    task.agent ?? kind,
    task.usage?.tool_uses ? plural(task.usage.tool_uses, 'tool use') : null,
    task.usage?.total_tokens ? `${tokens(task.usage.total_tokens)} tokens` : null,
    // (Its work goes on somewhere else, a server's long task: nothing here waits for it.)
    task.elsewhere ? 'works outside Claude Code' : null,
    // (The tool it is at, as every place names a tool: tools.js `callKind`. It stood
    // here as the task's line of the log wrote it.)
    going && task.last ? `now: ${callKind(task.last)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return h_flex()
    .id(`${v.key}-task-${index}`)
    .w_full()
    .flex_none()
    .min_h(44)
    .px(12)
    .py(6)
    .gap(10)
    .items_center()
    .when(index > 0, el => el.border_t(1).border_color(alpha(t.line, 0.5)))
    .child(icon(glyph, 14, tone))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(1)
        .child(
          div()
            .truncate()
            .text_size(SIZE.small)
            .text_color(t.foreground)
            .child(oneLine(task.description ?? task.id, 140))
        )
        .child(div().truncate().text_size(SIZE.tiny).text_color(t.dim).child(detail))
    )
    .child(
      ticking(task)
        ? clockAt(v, t, `list:${task.id}`, taskSince(task))
        : div()
            .flex_none()
            .text_size(SIZE.tiny)
            .text_color(going ? t.dim : tone)
            .child(going ? standing(task) : state)
    )
    .child(
      textButton(
        `${v.key}-task-out-${index}`,
        steps ? 'Steps' : task.kind === 'local_agent' ? 'Report' : hasOutput(task) ? 'Output' : 'Summary',
        t,
        (_e, cx) => toggleTask(v, task.id, cx),
        { active: open }
      )
    )
    // (Not for what works outside Claude Code, as its line says: not stopped from here.)
    .when(Boolean(task.live) && !task.elsewhere, el =>
      el.child(
        textButton(
          `${v.key}-task-stop-${index}`,
          'Stop',
          t,
          (_e, cx) => cx.spawn(async cx => stopTask(v, task.id, cx)),
          { tone: t.bad }
        )
      )
    );
}

// Over the steps of an earlier try of a workflow's agent (`flowEntry`): that it is one
// and what became of the agent, and where the run's list names a later try, the way to
// it: the entry a click on the agent's line in the run's row opens.
function openTry(v, entry, cx) {
  const kept = tasksKept(v);
  kept.flow = { task: entry.flow.task, agent: entry.earlier.next };
  kept.open = flowAgentId(entry.flow.task, entry.earlier.next);
  kept.bring = kept.open;
  kept.follow = true;
  readSteps(v, cx);
  cx.notify();
}
function earlierTry(v, t, task, index) {
  return h_flex()
    .id(`${v.key}-task-try-${index}`)
    .w_full()
    .flex_none()
    .px(12)
    .pb(6)
    .gap(10)
    .items_center()
    .child(div().flex_1().min_w(0).text_size(SIZE.tiny).text_color(t.muted).child(task.earlier.says))
    .when(Boolean(task.earlier.next), el =>
      el.child(
        textButton(`${v.key}-task-try-open-${index}`, 'Open the new try', t, (_e, cx) => openTry(v, task, cx))
      )
    );
}

// What an agent's entry opens to: its steps as its row in the conversation has them
// (prompt, thoughts, calls with their output, what it wrote), and its report at the end.
// With what was read of its steps before the log's own (steps.js): the line that reads
// them stands over the first step, drawn with the steps. An agent with no step to draw
// has no such line: what there is to say of its steps stands here.
function agentSteps(v, t, task, index) {
  const back = earlierFor(v, task.row, agentOf(task), runOf(task));
  const row = withEarlier(back, task.row);
  const body = agentBody(v, row);
  const line = back && !row.children?.length ? earlierLine(v, back) : null;
  const says = line?.says ?? (body ? null : '(nothing yet)');
  // (A workflow's agent that could not be read again: the steps are not its newest.)
  const stale = againSays(back)?.says ?? null;
  return div()
    .id(`${v.key}-task-steps-${index}`)
    .w_full()
    .flex_none()
    .px(12)
    .pb(10)
    .when(Boolean(body), el => el.child(body))
    .when(Boolean(stale), el =>
      el.child(
        div()
          .id(`${v.key}-task-stale-${index}`)
          .pt(4)
          .text_size(SIZE.tiny)
          .text_color(t.warn)
          .child(stale)
      )
    )
    .when(Boolean(says), el =>
      el.child(
        line?.ask
          ? h_flex()
              .when(Boolean(body), box => box.pt(4))
              .child(textButton(`${v.key}-task-earlier-${index}`, says, t, line.ask))
          : div()
              .id(`${v.key}-task-earlier-${index}`)
              .when(Boolean(body), box => box.pt(4))
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(says)
      )
    );
}

// In the sheet's head, where it stays while the list goes after an agent's newest step:
// the open agent's state and its Stop (its own line scrolls away with the list), and the
// way to its row.
function tasksActions(v, t) {
  const sheet = v.sheet;
  const entry = sheet.error || sheet.asleep || sheet.loading ? null : openEntry(v);
  const row = stepsOf(entry);
  if (!row) return [];
  const going = entry.live || entry.running ? entry : null;
  const again = flowSteps(v, entry);
  const failed = againSays(again);
  return [
    going && ticking(going) ? clockAt(v, t, `head:${going.id}`, taskSince(going)) : null,

    failed
      ? div()
          .id(`${v.key}-task-again-failed`)
          .min_w(0)
          .truncate()
          .text_size(SIZE.tiny)
          .text_color(t.warn)
          .child(failed.why)
      : null,
    // (A workflow's agent says nothing of its steps while it works: its file is read.)
    again
      ? textButton(`${v.key}-task-again`, again.reading ? 'Reading…' : 'Read again', t, (_e, cx) =>
          readFlow(v, openEntry(v), cx)
        )
      : null,
    going?.live
      ? textButton(
          `${v.key}-task-stop-open`,
          'Stop',
          t,
          (_e, cx) => cx.spawn(async cx => stopTask(v, going.id, cx)),
          { tone: t.bad }
        )
      : null,
    textButton(`${v.key}-task-show`, 'Show in conversation', t, (_e, cx) =>
      showInConversation(v, entry.shows ?? row, cx)
    ),
  ].filter(Boolean);
}

// What an entry with no output and no report says of itself: its description, whole (its
// line has it cut to one), and the last summary Claude Code gave of it. (One that ended
// without any, a workflow read back whose end the conversation does not have, waits for
// none.)
const taskSays = task =>
  [
    task.description,
    task.summary === task.description
      ? null
      : (task.summary ?? (task.live || task.running ? '(no summary yet)' : null)),
  ]
    .filter(Boolean)
    .join('\n\n');

// What any other entry opens to: the end of a command's output, a report alone (an agent
// whose call is not among the conversation's rows), or what the task says of itself.
function taskText(v, t, task, index, out) {
  const shell = hasOutput(task);
  const body = shell
    ? out === null
      ? 'Reading…'
      : out.error
        ? out.error
        : stripAnsi(out.text ?? '').trimEnd() || '(no output yet)'
    : task.kind === 'local_agent'
      ? (task.report ?? task.summary ?? '(no report yet)')
      : taskSays(task);
  return div()
    .id(`${v.key}-task-body-${index}`)
    .w_full()
    .flex_none()
    .px(12)
    .pb(10)
    .child(
      div()
        .id(`${v.key}-task-text-${index}`)
        .w_full()
        .rounded(6)
        .border_1()
        .border_color(t.line)
        .bg(t.codeBg)
        .px(10)
        .py(8)
        .child(
          shell
            ? div()
                .font_family(v.font)
                .text_size(SIZE.code - 0.5)
                .line_height('17px')
                .text_color(out?.error ? t.bad : t.muted)
                .child(lastLines(body, task.live ? 14 : 200))
            : div().text_size(SIZE.small).child(prose(v, `${v.key}-task-md-${index}`, body))
        )
    )
    .when(Boolean(shell && out?.truncated), el2 =>
      el2.child(
        div()
          .pt(4)
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .child(`The end of ${bytes(out.total)} of output is shown.`)
      )
    );
}

// The list scrolls by itself (the sheet's own frame does not: `bare`): its entries and
// what the open one shows are the scroll area's own children, which is what the kit can
// bring into view. While the open entry is an agent that runs, the mark after its steps
// is brought into view with every frame: the newest step shows, until the person moves
// the list (`tasksPointed`).
function tasksSheet(v, t) {
  const kept = tasksKept(v);
  const { list, unlisted } = listed(v);
  // The agent whose steps were held where the person reads (`holdSteps`): let go of when
  // the view goes after the newest step again, and the other way round (a click on the
  // line for the later steps lets go of them).
  const held = stepsOf(openEntry(v, list));
  if (held && kept.holds && !holdSteps(v, held)) kept.follow = true;
  kept.holds = held ? holdSteps(v, held, kept.follow === false) : false;
  if (!list.length)
    return quiet(
      t,
      "Nothing runs in the background. Commands Claude starts in the background and the conversation's agents show here."
    );
  const kids = [];
  let end = -1;
  list.forEach((task, index) => {
    const open = kept.open === task.id;
    kids.push([`head:${task.id}`, taskHead(v, t, task, index, open)]);
    if (!open) return;
    if (stepsOf(task)) {
      if (task.earlier) kids.push([`try:${task.id}`, earlierTry(v, t, task, index)]);
      kids.push([`steps:${task.id}`, agentSteps(v, t, task, index)]);

      if (task.live || task.running) {
        end = kids.length;
        kids.push(['end', div().id(`${v.key}-task-end`).w_full().h(1).flex_none()]);
      }
    } else kids.push([`body:${task.id}`, taskText(v, t, task, index, kept.out.get(task.id) ?? null)]);
  });
  if (unlisted)
    kids.push([
      'unlisted',
      div()
        .id(`${v.key}-task-unlisted`)
        .w_full()
        .flex_none()
        .px(12)
        .py(8)
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child(`${plural(unlisted, 'earlier one')} that ended ${unlisted === 1 ? 'is' : 'are'} not listed.`),
    ]);
  if (kept.bring !== undefined) {
    const at = kids.findIndex(([key]) => key === `head:${kept.bring}`);
    v.taskScroll.scroll_to_item(Math.max(0, at));
    kept.bring = undefined;
  } else if (end >= 0 && kept.follow !== false) v.taskScroll.scroll_to_item(end);
  // The kit's scroll area scrolls only with a height of its own: each child says how
  // tall it is, and a list taller than the room gets the room as its height (sheet.js
  // `scrolled` does the same for the other sheets, around one child).
  const room = roomFor(v);
  const keys = kids.map(([key]) => key);
  const total = keys.reduce((all, key) => all + (kept.sizes.get(key) ?? 0), 0);
  const tall = total > room;
  // Where the list stands is said by the element around it (ui.js `ported`). A change of
  // whether the view goes after the newest step is drawn: the steps are held or let go.
  return ported(
    `${v.key}-tasks`,
    roomy(v_flex().id(`${v.key}-tasks-scroll`).w_full(), room, tall)
      .track_scroll(v.taskScroll)
      .children(
        kids.map(([key, kid]) =>
          kid.on_size_change((size, cx) => {
            if (kept.sizes.get(key) === size.height) return;
            kept.sizes.set(key, size.height);
            const now = keys.reduce((all, k) => all + (kept.sizes.get(k) ?? 0), 0);
            if (now > room !== tall) cx.notify();
          })
        )
      ),
    (kind, at, e, cx) => {
      const was = kept.follow;
      tasksPointed(kept, kind, at, e?.delta?.y ?? 0);
      if (kept.follow !== was) cx?.notify();
    }
  );
}

function lastLines(text, n) {
  const lines = String(text).split('\n');
  return lines.length > n ? lines.slice(-n).join('\n') : String(text);
}

// -- usage ---------------------------------------------------------------------------------------

const LIMITS = [
  ['five_hour', 'This 5 hour window'],
  ['seven_day', 'This week'],
  ['seven_day_opus', 'This week, Opus'],
  ['seven_day_sonnet', 'This week, Sonnet'],
  ['seven_day_oauth_apps', 'This week, apps'],
];

function until(iso) {
  const at = Date.parse(iso ?? '');
  if (!Number.isFinite(at)) return '';
  const ms = at - Date.now();
  if (ms <= 0) return 'resets now';
  return `resets in ${span(ms)}`;
}

function meter(v, t, key, label, used, note) {
  const share = Math.max(0, Math.min(1, (used ?? 0) / 100));
  const tone = share > 0.9 ? t.bad : share > 0.7 ? t.warn : t.accent;
  const width = 260;
  return h_flex()
    .id(`${v.key}-limit-${key}`)
    .w_full()
    .gap(12)
    .items_center()
    .text_size(SIZE.small)
    .child(div().w(150).flex_none().text_color(t.foreground).child(label))
    .child(
      div()
        .w(width)
        .h(6)
        .flex_none()
        .rounded(3)
        .bg(t.selected)
        .child(
          div()
            .h(6)
            .rounded(3)
            .w(Math.max(used ? 3 : 0, Math.round(width * share)))
            .bg(tone)
        )
    )
    .child(
      div()
        .w(40)
        .flex_none()
        .text_color(tone)
        .child(
          used === null || used === undefined ? '' : `${Math.round(used)}%`
        )
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child(note ?? '')
    );
}

function usageSheet(v, t) {
  const info = v.sheet.data ?? {};
  const session = info.session ?? {};
  const models = Object.entries(session.model_usage ?? {});
  const table = [
    '| Model | In | Out | Thinking | Cache read | Cache write | Cost |',
    '|---|--:|--:|--:|--:|--:|--:|',
    ...models.map(
      ([name, m]) =>
        `| ${m.canonicalModel ?? name} | ${tokens(m.inputTokens ?? 0)} | ${tokens(m.outputTokens ?? 0)} | ${tokens(m.thinkingTokens ?? 0)} | ${tokens(m.cacheReadInputTokens ?? 0)} | ${tokens(m.cacheCreationInputTokens ?? 0)} | ${cost(m.costUSD ?? 0)} |`
    ),
  ].join('\n');
  const limits = info.rate_limits ?? null;
  const bars = [];
  if (limits) {
    for (const [key, label] of LIMITS) {
      const w = limits[key];
      if (w && w.utilization !== null && w.utilization !== undefined)
        bars.push(meter(v, t, key, label, w.utilization, until(w.resets_at)));
    }
    (limits.model_scoped ?? []).forEach((w, index) => {
      if (w.utilization !== null && w.utilization !== undefined)
        bars.push(
          meter(
            v,
            t,
            `m${index}`,
            `This week, ${w.display_name}`,
            w.utilization,
            until(w.resets_at)
          )
        );
    });
    const extra = limits.extra_usage;
    if (extra?.is_enabled)
      bars.push(
        meter(
          v,
          t,
          'extra',
          'Extra usage',
          extra.utilization,
          extra.monthly_limit
            ? `${money(extra.used_credits, extra.currency)} of ${money(extra.monthly_limit, extra.currency)} this month`
            : extra.used_credits
              ? `${money(extra.used_credits, extra.currency)} this month`
              : ''
        )
      );
  }
  // What the stream last said of a limit, in the transcript's words; nothing once the
  // window it spoke of has reset.
  const last = v.session.state.rateLimit ?? null;
  const live =
    last?.resetsAt && last.resetsAt * 1000 <= Date.now() ? null : limitNote(last, null, Date.now());
  return v_flex()
    .w_full()
    .child(
      factRows(
        v,
        t,
        'fact',
        said([
        ['Cost', cost(session.total_cost_usd ?? 0)],
        ['Claude worked', duration(session.total_api_duration_ms ?? 0)],
        ['Conversation open', duration(session.total_duration_ms ?? 0)],
        [
          'Lines changed',
          session.total_lines_added || session.total_lines_removed
            ? `+${session.total_lines_added ?? 0}  −${session.total_lines_removed ?? 0}`
            : '',
        ],
        ['Plan', String(info.subscription_type ?? '').replace(/^./, c => c.toUpperCase())],
        ]),
        { name: 110, pad: 12 }
      )
    )
    .when(models.length > 0, el =>
      el.child(
        div()
          .px(12)
          .pb(8)
          .text_size(SIZE.small)
          .child(prose(v, `${v.key}-usage-models`, table))
      )
    )
    .child(
      v_flex()
        .w_full()
        .px(12)
        .pb(12)
        .gap(8)
        .child(
          div()
            .pt(4)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(
              bars.length
                ? 'Plan limits'
                : info.rate_limits_available
                  ? 'Plan limits: nothing reported yet.'
                  : 'Plan limits do not apply to this conversation (API key, Bedrock or Vertex).'
            )
        )
        .children(bars)
        .when(Boolean(live), el =>
          el.child(
            div()
              .text_size(SIZE.tiny)
              .text_color(live.level === 'error' ? t.bad : t.warn)
              .child(live.text)
          )
        )
    );
}

// -- rewind --------------------------------------------------------------------------------------

// The person's own messages a conversation can go back to, newest first. Not one that
// never reached Claude Code (its row says "Not sent" and has no arrow either): the
// conversation's file does not hold it (store.js `notSent`).
export function rewindTargets(state) {
  return state.items
    .filter(r => r.kind === 'user' && r.uuid && !r.slash && !r.bash && !notSent(r))
    .slice(-40)
    .reverse();
}

// Of the person's messages, those from before the conversation's last compaction, by
// uuid. Claude Code picks a conversation up from its last compaction on (bridge.py
// `picked_up`): told to end it before that it left at once, at every start after, and
// the conversation could not be started here any more. The daemon refuses such a rewind;
// the pane does not offer it. Such a message keeps its sheet, from the arrow under its
// row and from the list alike: the sheet says why (COMPACTED_AWAY), and leaves "Restore
// code", which a Claude Code that runs can still do.
// By where a row stands, until the daemon says it of a message itself (`looked`: what a
// look before a rewind answered, `looksAt`): it goes by the session's file, where a
// message typed before a compaction and taken in after it stands after it, and the first
// message of all has nothing before it to be kept. Its word is of the conversation as it
// was last compacted then: after another compaction the rows' places stand again.
export function compactedAway(state, looked = null) {
  const items = state.items;
  let last = items.length - 1;
  while (last >= 0 && items[last].kind !== 'compact') last -= 1;
  const away = new Set();
  for (let at = 0; at < last; at += 1)
    if (items[at].kind === 'user' && items[at].uuid) away.add(items[at].uuid);
  if (looked && looked.over === (items[last]?.id ?? null))
    for (const [uuid, kept] of Object.entries(looked.kept))
      if (kept) away.delete(uuid);
      else away.add(uuid);
  return away;
}
// What a look answered of the messages it named (`kept`: by uuid, whether the
// conversation can go back to before each), with the compaction it was true over; null
// where the daemon said nothing of it (it sleeps, or is of an earlier build).
function looksAt(state, reply) {
  const kept = reply?.kept;
  if (!kept || typeof kept !== 'object') return null;
  const over = state.items.filter(row => row.kind === 'compact').pop()?.id ?? null;
  return { kept, over };
}
export const COMPACTED_AWAY =
  'The conversation cannot go back to before this message: Claude Code keeps only what came after the last compaction.';

export const REWINDS = [
  ['both', 'Restore code and conversation', 'Files and conversation as they were before this message'],
  ['conversation', 'Restore conversation', 'Forget this message and what followed; files stay as they are'],
  ['code', 'Restore code', 'Undo the file changes since this message; the conversation stays'],
  ['fork', 'Fork from here', 'Continue from before this message in a copy; this conversation stays in /resume'],
];

// Which of the choices make sense for what the dry run found. A message that a running
// turn took in has no file checkpoint of its own (Claude Code keeps one where a turn
// begins): the message that began that turn has, and is offered after the others
// (`began`: its row). `state`: the conversation, by which a message from before its last
// compaction has only its code to go back to (see compactedAway). (Not left out: without
// it that rule was off, with no word.)
export function rewindChoices(r, state) {
  const changed = (r?.files?.filesChanged ?? []).length > 0;
  const can = Boolean(r?.files?.canRewind) && changed;
  const away = Boolean(r?.uuid && compactedAway(state, r.looked).has(r.uuid));
  const choices = REWINDS.map(([key, label, hint]) => ({
    key,
    label,
    hint,
    off: ((key === 'both' || key === 'code') && !can) || (key !== 'code' && away),
  }));
  if (r?.began)
    choices.push({
      key: 'began',
      label: "Go back to the turn's start",
      hint: `The message that began that turn: ${oneLine(r.began.text || '(pictures)', 120)}`,
      off: false,
    });
  return choices;
}

// A choice is carried out: the sheet of the turn's first message, or a rewind.
const choose = (v, choice, cx) =>
  choice.key === 'began'
    ? v.openRewind(cx, v.sheet.began)
    : cx.spawn(async cx => v.doRewind(choice.key, cx));

// With a message picked (`uuid`), what going back to it would change is asked for: of a
// Claude Code that runs. Looking starts none: a conversation that sleeps can still go
// back itself, only its files cannot.
async function loadRewind(v, _cx, sheet) {
  if (!sheet.uuid) {
    // The list: which of its messages the conversation can go back to, asked once for
    // all of them, where it was compacted at all. (Not of a daemon of an earlier build:
    // it knows no such question.)
    const uuids = rewindTargets(v.session.state).map(row => row.uuid);
    const compacted = v.session.state.items.some(row => row.kind === 'compact');
    if (!uuids.length || !compacted || v.session.stale) return;
    const reply = await v.session
      .send({ op: 'rewind', dry: true, uuids }, 45000)
      .catch(() => null);
    sheet.looked = looksAt(v.session.state, reply);
    return;
  }
  try {
    const reply = await v.session.send({ op: 'rewind', uuid: sheet.uuid, dry: true }, 45000);
    sheet.looked = looksAt(v.session.state, reply);
    sheet.files = reply.files ?? { canRewind: false };
    // (The daemon names the message that began the turn this one was taken into: offered
    // where the pane has that message's row.)
    sheet.began = (reply.began && v.session.state.byId.get(`user:${reply.began}`)) || null;
    sheet.filesError = reply.dead
      ? whyNot({ asleep: true, handedOff: v.session.handedOff })
      : (reply.files_error ?? reply.files?.error ?? null);
  } catch (e) {
    sheet.files = { canRewind: false };
    sheet.filesError = String(e?.message ?? e);
  }
}

function rewindKey(v, e, cx) {
  const r = v.sheet;
  cx.stop_propagation();
  if (r.uuid) {
    const choice = rewindChoices(r, v.session.state)[Number(e.key) - 1];
    if (choice && !choice.off) choose(v, choice, cx);
    else if (e.key === 'backspace' || e.key === 'left') v.openRewind(cx, null);
    return;
  }
  const list = rewindTargets(v.session.state);
  if (!list.length || walked(v, e, list.length, cx)) return;
  if (e.key === 'enter' && list[r.pick]) v.openRewind(cx, list[r.pick]);
}

function rewindSheet(v, t) {
  const r = v.sheet;
  if (!r.uuid) {
    const list = rewindTargets(v.session.state);
    if (!list.length) return quiet(t, 'Nothing to go back to yet.');
    // Where the conversation was last compacted, said above the first message from before it.
    const away = compactedAway(v.session.state, r.looked);
    const before = list.findIndex(row => away.has(row.uuid));
    // (By the daemon's word one below that line may still be gone back to: the first
    // message of all, before which a new conversation begins.)
    const some = before >= 0 && list.slice(before).some(row => !away.has(row.uuid));
    return v_flex()
      .w_full()
      .child(
        div()
          .px(12)
          .pt(10)
          .pb(6)
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .child('Go back to before which message?')
      )
      .children(
        list.flatMap((row, index) => [
          ...(index === before
            ? [
                div()
                  .px(12)
                  .py(5)
                  .text_size(SIZE.tiny)
                  .text_color(t.dim)
                  .border_b(1)
                  .border_color(alpha(t.line, 0.5))
                  .child(
                    some
                      ? 'From before the last compaction: only code can be restored for the dimmed ones'
                      : 'From before the last compaction: only code can be restored there'
                  ),
              ]
            : []),
          h_flex()
            .id(`${v.key}-rw-${index}`)
            .w_full()
            .min_h(34)
            .px(12)
            .py(5)
            .gap(10)
            .items_center()
            .cursor_pointer()
            .border_b(1)
            .border_color(alpha(t.line, 0.5))
            .when(index === r.pick, el => el.bg(t.selected))
            .hover(st => st.bg(t.hover))
            .on_click((_e, cx) => v.openRewind(cx, row))
            .child(icon('undo', 12, t.dim))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(SIZE.small)
                .text_color(away.has(row.uuid) ? t.muted : t.foreground)
                .child(oneLine(row.text || '(pictures)', 150))
            )
            .child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.muted)
                .child(row.at ? ago(row.at) : '')
            ),
        ])
      );
  }
  const files = r.files ?? null;
  const changed = files?.filesChanged ?? [];
  const cwd = v.cwd ? `${v.cwd}/` : '';
  const names = changed
    .slice(0, 6)
    .map(f => (cwd && f.startsWith(cwd) ? f.slice(cwd.length) : f))
    .join(', ');
  const found =
    files === null
      ? 'Looking at what changed since…'
      : r.filesError
        ? `Code cannot be restored: ${r.filesError}`
        : !files.canRewind
          ? 'There is no file checkpoint for this message.'
          : !changed.length
            ? 'No files changed since this message.'
            : `${plural(changed.length, 'file')} changed since: ${names}${changed.length > 6 ? '…' : ''}  (+${files.insertions ?? 0} −${files.deletions ?? 0})`;
  return v_flex()
    .w_full()
    .p(12)
    .gap(8)
    .child(
      v_flex()
        .w_full()
        .px(10)
        .py(6)
        .rounded(8)
        .bg(t.codeBg)
        .border_1()
        .border_color(t.line)
        .child(
          div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Back to before this message')
        )
        .child(
          div()
            .text_size(SIZE.small)
            .text_color(t.foreground)
            .child(oneLine(r.text || '(pictures)', 260))
        )
    )
    .child(
      div()
        .text_size(SIZE.tiny)
        .text_color(r.filesError ? t.warn : t.muted)
        .child(found)
    )
    .when(compactedAway(v.session.state, r.looked).has(r.uuid), el =>
      el.child(div().text_size(SIZE.tiny).text_color(t.warn).child(COMPACTED_AWAY))
    )
    .children(
      rewindChoices(r, v.session.state).map((c, index) =>
        h_flex()
          .id(`${v.key}-rw-do-${c.key}`)
          .w_full()
          .min_h(40)
          .px(10)
          .py(5)
          .gap(10)
          .items_center()
          .rounded(8)
          .border_1()
          .border_color(t.line)
          .when(c.off, el => el.opacity(0.45))
          .when(!c.off, el =>
            el
              .cursor_pointer()
              .hover(st => st.bg(t.hover))
              .on_click((_e, cx) => choose(v, c, cx))
          )
          .child(
            div()
              .size(18)
              .flex()
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(4)
              .bg(t.selected)
              .text_size(SIZE.tiny)
              .text_color(t.muted)
              .child(String(index + 1))
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(
                div()
                  .text_size(SIZE.small)
                  .text_color(t.foreground)
                  .child(c.label)
              )
              .child(
                div().text_size(SIZE.tiny).text_color(t.dim).child(c.hint)
              )
          )
          .when(r.busy === c.key, el =>
            el.child(icon('spinner', 13, t.accent).spin(900))
          )
      )
    );
}

// -- what fills the context ----------------------------------------------------------------------

// Who set the window Claude Code counts and compacts against, where it is not the model's
// own (`autocompactSource`; any other source is the model's default). `clientdata` is
// what Claude Code is handed by the service it runs against: its own word for where
// that window comes from is "server" (2.1.x), and nothing says whose setting it is.
const WINDOW_SET = {
  settings: 'in your settings (autoCompactWindow)',
  env: 'by an environment variable (CLAUDE_CODE_AUTO_COMPACT_WINDOW)',
  clientdata: "by Claude Code's server",
  experiment: "by an experiment of Claude Code's",
};

function contextSheet(v, t) {
  const info = v.sheet.data ?? {};
  const max = info.maxTokens || 1;
  const used = (info.categories ?? []).filter(
    c => c.kind === 'used' && c.tokens > 0
  );
  const later = (info.categories ?? []).filter(
    c => c.kind === 'deferred' && c.tokens > 0
  );
  const width = 300;
  const row = (c, index, dim) => {
    const share = Math.min(1, c.tokens / max);
    return h_flex()
      .id(`${v.key}-ctx-${dim ? 'd' : 'u'}${index}`)
      .w_full()
      .gap(12)
      .items_center()
      .text_size(SIZE.small)
      .child(
        div()
          .w(190)
          .flex_none()
          .truncate()
          .text_color(dim ? t.dim : t.foreground)
          .child(c.name)
      )
      .child(
        div()
          .w(width)
          .h(6)
          .flex_none()
          .rounded(3)
          .bg(dim ? alpha(t.selected, 0.5) : t.selected)
          .child(
            div()
              .h(6)
              .rounded(3)
              .w(Math.max(2, Math.round(width * share)))
              .bg(dim ? t.dim : t.accent)
          )
      )
      .child(
        div()
          .w(56)
          .flex_none()
          .text_color(dim ? t.dim : t.muted)
          .child(tokens(c.tokens))
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .child(dim ? '' : `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`)
      );
  };
  const share = Math.min(1, (info.totalTokens ?? 0) / max);
  const files = info.memoryFiles ?? [];
  return v_flex()
    .w_full()
    .p(12)
    .gap(6)
    .child(
      h_flex()
        .w_full()
        .gap(10)
        .items_center()
        .pb(4)
        .child(
          div()
            .flex_none()
            .text_size(SIZE.text)
            .font_medium()
            .text_color(
              share > 0.85 ? t.bad : share > 0.7 ? t.warn : t.foreground
            )
            .child(
              `${tokens(info.totalTokens ?? 0)} of ${tokens(max)} tokens (${Math.round(share * 100)}%)`
            )
        )
        .child(
          div()
            .flex_1()
            // (It wraps: with who set the window, the line is longer than the sheet is wide.)
            .min_w(0)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(
              [
                info.model,
                info.isAutoCompactEnabled && info.autoCompactThreshold
                  ? `compacts by itself at ${tokens(info.autoCompactThreshold)}`
                  : null,
                // Claude Code counts against the window something named for it, which may
                // be smaller than the model's own (a 1M model set to 600k reads "of 600k").
                WINDOW_SET[info.autocompactSource]
                  ? `window set ${WINDOW_SET[info.autocompactSource]}, not the model's`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')
            )
        )
    )
    .children(used.map((c, index) => row(c, index, false)))
    .when(later.length > 0, el =>
      el
        .child(
          div()
            .pt(8)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Loaded only when needed (not counted)')
        )
        .children(later.map((c, index) => row(c, index, true)))
    )
    .when(files.length > 0, el =>
      el
        .child(
          div()
            .pt(8)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Memory files')
        )
        .children(
          files.map((f, index) =>
            h_flex()
              .id(`${v.key}-ctx-f${index}`)
              .w_full()
              .gap(12)
              .text_size(SIZE.small)
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .font_family(v.font)
                  .text_size(SIZE.code - 0.5)
                  .text_color(t.muted)
                  .child(f.path ?? '')
              )
              .child(
                div()
                  .flex_none()
                  .text_color(t.dim)
                  .child(`${f.type ?? ''} · ${tokens(f.tokens ?? 0)}`)
              )
          )
        )
    );
}

// -- keys and commands ---------------------------------------------------------------------------

// v.sheet.keys, v.sheet.commands: the pane's keys (each row: the keys, what they do) and
// its own commands, as /help was opened with them (commands.js).
function helpSheet(v) {
  const help = [
    '| Key | Does |',
    '|---|---|',
    ...(v.sheet.keys ?? []).map(([keys, does]) => `| ${keys} | ${does} |`),
    '',
    "**This pane's own commands**",
    '',
    ...(v.sheet.commands ?? []).map(
      c => `- \`/${c.name}${c.hint ? ` ${c.hint}` : ''}\` ${c.description}${c.aliases?.length ? ` (also ${c.aliases.map(a => `/${a}`).join(', ')})` : ''}`
    ),
    '',
    'Everything else that starts with `/` goes to Claude Code as typed. A command that only its terminal has (the list says "terminal") opens Claude Code in a terminal with your line typed: press Enter there.',
  ].join('\n');
  return div()
    .p(12)
    .text_size(SIZE.small)
    .when(Boolean(v.prose), el => el.font_family(v.prose))
    .child(prose(v, `${v.key}-help`, help));
}

// -- what Claude Code knows: servers, rules, hooks, memory, the diff -----------------------------

const fence = text => `\`\`\`\n${String(text).replace(/\`\`\`/g, "'''")}\n\`\`\``;

// A button of the servers' sheet: the request, then the sheet again with what changed.
async function mcpAction(v, request, cx) {
  const sheet = v.sheet;
  const got = await v.session.ask(request, { wait: 30 });
  if (got.error) v.error = `That did not work: ${got.error}`;
  if (v.sheet === sheet) await askSheet(v, cx, sheet);
}

function mcpRows(v, t, data) {
  const servers = data.mcpServers ?? [];
  if (!servers.length) return quiet(t, 'No MCP servers in this conversation.');
  return v_flex()
    .w_full()
    .children(
      servers.map((server, index) => {
        const status = server.status ?? 'unknown';
        const tone =
          status === 'connected'
            ? t.ok
            : status === 'failed'
              ? t.bad
              : status === 'disabled'
                ? t.dim
                : t.warn;
        const off = status === 'disabled';
        return h_flex()
          .id(`${v.key}-mcp-${index}`)
          .w_full()
          .min_h(44)
          .px(12)
          .py(6)
          .gap(10)
          .items_center()
          .border_b(1)
          .border_color(alpha(t.line, 0.5))
          .child(div().size(8).flex_none().rounded(4).bg(tone))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(1)
              .child(
                div()
                  .truncate()
                  .text_size(SIZE.small)
                  .text_color(off ? t.dim : t.foreground)
                  .child(server.serverInfo?.title ?? server.name)
              )
              .child(
                div()
                  .truncate()
                  .text_size(SIZE.tiny)
                  .text_color(t.dim)
                  .child(
                    [
                      server.name,
                      server.transport ?? server.config?.type,
                      server.tools ? plural(server.tools.length, 'tool') : null,
                      server.source ?? server.scope,
                      server.error ? oneLine(server.error, 80) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  )
              )
          )
          .child(div().flex_none().text_size(SIZE.tiny).text_color(tone).child(status))
          .when(status !== 'connected' && !off, el =>
            el.child(
              textButton(`${v.key}-mcp-re-${index}`, 'Reconnect', t, (_e, cx) =>
                cx.spawn(async cx =>
                  mcpAction(v, { subtype: 'mcp_reconnect', serverName: server.name }, cx)
                )
              )
            )
          )
          .child(
            textButton(`${v.key}-mcp-tg-${index}`, off ? 'Enable' : 'Disable', t, (_e, cx) =>
              cx.spawn(async cx =>
                mcpAction(
                  v,
                  { subtype: 'mcp_toggle', serverName: server.name, enabled: off },
                  cx
                )
              )
            )
          );
      })
    );
}

function rulesText(data) {
  const rules = data.state?.rules ?? data.rules ?? [];
  if (!rules.length) return 'No permission rules.';
  const out = [];
  for (const [behavior, title] of [
    ['deny', 'Deny'],
    ['ask', 'Ask'],
    ['allow', 'Allow'],
  ]) {
    const mine = rules.filter(r => r.behavior === behavior);
    if (!mine.length) continue;
    const bySource = new Map();
    for (const r of mine) {
      const list = bySource.get(r.source) ?? [];
      list.push(r.rule);
      bySource.set(r.source, list);
    }
    out.push(`**${title}** (${mine.length})`);
    for (const [source, list] of bySource)
      out.push(`*${String(source).replace(/Settings$/, ' settings')}*`, fence(list.join('\n')));
  }
  const dirs = data.state?.workspaceDirectories ?? [];
  if (dirs.length) out.push('**More folders**', fence(dirs.join('\n')));
  return out.join('\n\n');
}

function hooksText(data) {
  const hooks = data.hooks ?? [];
  if (!hooks.length) return 'No hooks.';
  const out = [];
  const events = [...new Set(hooks.map(h => h.event))];
  for (const event of events) {
    const summary = (data.events ?? []).find(e => e.name === event)?.summary;
    out.push(`**${event}**${summary ? `: ${summary}` : ''}`);
    for (const h of hooks.filter(x => x.event === event))
      out.push(
        `- ${h.matcher ? `\`${h.matcher}\` ` : ''}${h.sourceLabel ?? h.source ?? ''}${h.timeout ? `, ${h.timeout}s` : ''}`,
        fence(oneLine(h.displayText ?? h.commandText ?? h.type ?? '', 400))
      );
  }
  return out.join('\n\n');
}

const cell = text => String(text ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function skillsText(data) {
  const skills = data.skills ?? [];
  if (!skills.length) return 'No skills.';
  const total = skills.reduce((sum, x) => sum + (x.tokens ?? 0), 0);
  return [
    `${plural(skills.length, 'skill')}, about ${tokens(total)} tokens of descriptions in the context.`,
    '',
    '| Skill | From | Tokens | What for |',
    '|---|---|--:|---|',
    ...skills.map(
      x =>
        `| \`${cell(x.display_name ?? x.name)}\`${x.state && x.state !== 'on' ? ` (${x.state})` : ''} | ${cell(x.source ?? '')} | ${x.tokens ?? ''} | ${cell(oneLine(x.description ?? '', 110))} |`
    ),
  ].join('\n');
}

function agentsText(data) {
  const agents = data.agents ?? [];
  if (!agents.length) return 'No agents.';
  return agents
    .map(a => `**${a.name ?? a}**  \n${oneLine(a.description ?? '', 400)}`)
    .join('\n\n');
}

function memoryRows(v, t, data) {
  const files = [...(data.files ?? []), ...(data.memories ?? [])];
  const auto = data.auto_memory;
  return v_flex()
    .w_full()
    .children(
      files.map((f, index) =>
        h_flex()
          .id(`${v.key}-mem-${index}`)
          .w_full()
          .min_h(40)
          .px(12)
          .py(5)
          .gap(10)
          .items_center()
          .border_b(1)
          .border_color(alpha(t.line, 0.5))
          .when(f.exists !== false, el =>
            el
              .cursor_pointer()
              .hover(st => st.bg(t.hover))
              .on_click((_e, cx) => cx.spawn(async cx => v.openFile(cx, f.path, null)))
          )
          .child(icon('book', 13, f.exists === false ? t.dim : t.muted))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(
                div()
                  .text_size(SIZE.small)
                  .text_color(f.exists === false ? t.dim : t.foreground)
                  .child(f.label ?? f.name ?? f.path)
              )
              .child(
                div()
                  .truncate()
                  .font_family(v.font)
                  .text_size(SIZE.tiny)
                  .text_color(t.dim)
                  .child(f.path ?? '')
              )
          )
          .child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(f.exists === false ? 'not there yet' : 'open')
          )
      )
    )
    .when(Boolean(auto), el =>
      el.child(
        div()
          .px(12)
          .py(8)
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .child(
            `Auto memory is ${auto.status ?? (auto.enabled ? 'on' : 'off')}${(data.folders ?? [])[0]?.path ? `: ${data.folders[0].path}` : ''}`
          )
      )
    );
}

function diffRows(v, t, data) {
  const diff = data.diff;
  if (!diff)
    return quiet(
      t,
      data.noDiffReason === 'no-repository'
        ? 'This folder is not a git repository.'
        : `Nothing to show${data.noDiffReason ? ` (${data.noDiffReason})` : ''}.`
    );
  const files = diff.perFileStats ?? [];
  if (!files.length) return quiet(t, 'No changes.');
  const hunksOf = new Map((diff.hunks ?? []).map(h => [h.path, h.hunks ?? []]));
  let budget = 260; // lines drawn in all
  const blocks = files.map((f, index) => {
    const lines = [];
    for (const hunk of hunksOf.get(f.path) ?? []) {
      if (budget <= 0) break;
      lines.push({ text: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`, kind: 'hunk' });
      for (const line of hunk.lines ?? []) {
        if (budget <= 0) break;
        budget -= 1;
        lines.push({
          text: line,
          kind: line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'same',
        });
      }
    }
    return v_flex()
      .id(`${v.key}-diff-${index}`)
      .w_full()
      .border_b(1)
      .border_color(alpha(t.line, 0.5))
      .child(
        h_flex()
          .id(`${v.key}-diff-head-${index}`)
          .w_full()
          .h(30)
          .px(12)
          .gap(8)
          .items_center()
          .cursor_pointer()
          .hover(st => st.bg(t.hover))
          .on_click((_e, cx) => cx.spawn(async cx => v.openFile(cx, f.path, null)))
          .child(icon(f.status === 'added' ? 'file-plus' : 'file', 12, t.muted))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .font_family(v.font)
              .text_size(SIZE.code - 0.5)
              .text_color(t.foreground)
              .child(f.path)
          )
          .child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(f.isUntracked ? 'new' : (f.status ?? ''))
          )
          .child(div().flex_none().font_family(v.font).text_size(SIZE.tiny).text_color(t.ok).child(`+${f.added ?? 0}`))
          .child(div().flex_none().font_family(v.font).text_size(SIZE.tiny).text_color(t.bad).child(`−${f.removed ?? 0}`))
      )
      .when(lines.length > 0, el =>
        el.child(
          v_flex()
            .w_full()
            .pb(6)
            .font_family(v.font)
            .text_size(SIZE.code - 0.5)
            .line_height('18px')
            .children(
              lines.map(line =>
                div()
                  .w_full()
                  .px(12)
                  .min_h(18)
                  .whitespace_nowrap()
                  .overflow_hidden()
                  .when(line.kind === 'add', d => d.bg(alpha(t.ok, 0.13)))
                  .when(line.kind === 'del', d => d.bg(alpha(t.bad, 0.13)))
                  .text_color(line.kind === 'hunk' ? t.dim : line.kind === 'same' ? t.muted : t.foreground)
                  .child(line.text.replace(/\t/g, '  ') || ' ')
              )
            )
        )
      );
  });
  const stats = diff.stats ?? {};
  return v_flex()
    .w_full()
    .child(
      div()
        .px(12)
        .py(8)
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child(
          `${plural(stats.filesCount ?? files.length, 'file')}, +${stats.linesAdded ?? 0} −${stats.linesRemoved ?? 0}${diff.source?.kind === 'working-tree' ? ', against the last commit' : diff.source?.baseRef ? `, against ${diff.source.baseRef}` : ''}${budget <= 0 ? ' · the first lines are shown' : ''}`
        )
    )
    .children(blocks);
}

// A sheet that is words: what Claude Code answered (or `from` the pane), said as markdown.
const told =
  (text, from = v => v.sheet.data ?? {}) =>
  (v, t) =>
    div()
      .p(12)
      .text_size(SIZE.small)
      .when(Boolean(v.prose), el => el.font_family(v.prose))
      .child(prose(v, `${v.key}-info-${v.sheet.what}`, text(from(v))));

// -- one of a few ----------------------------------------------------------------------------------

// A short list to pick one of: rows are { key, label, about, current, tone }; the pick
// goes to onPick(row, cx) once the sheet has closed.
export function openChoice(v, title, rows, onPick, cx) {
  openSheet(
    v,
    'choice',
    { title, rows, onPick, pick: Math.max(0, rows.findIndex(r => r.current)) },
    cx
  );
}

function pickChoice(v, index, cx) {
  const { rows, onPick } = v.sheet;
  if (!rows[index]) return;
  closeSheet(v, cx);
  onPick(rows[index], cx);
}

// Picked by a key meant for it, as a card is answered: none in the list's first moment
// (one on its way was meant for what was there before), and none that is held: both are
// dropped before they come here, as in every sheet (sheet.js `sheetKey`, which also
// says that the key that picked may still be down when the next thing takes the keyboard).
function choiceKey(v, e, cx) {
  const n = v.sheet.rows.length;
  cx.stop_propagation();
  if (walked(v, e, n, cx)) return;
  if (!picks(e)) return;
  if (e.key === 'enter') pickChoice(v, v.sheet.pick, cx);
  else if (Number(e.key) <= n) pickChoice(v, Number(e.key) - 1, cx);
}

function choiceSheet(v, t) {
  const rows = v.sheet.rows ?? [];
  return v_flex()
    .w_full()
    .p(4)
    .children(
      rows.map((row, i) =>
        h_flex()
          .id(`${v.key}-choice-${i}`)
          .w_full()
          .min_h(32)
          .px(10)
          .gap(10)
          .items_center()
          .rounded(6)
          .cursor_pointer()
          .text_size(SIZE.small)
          .when(i === v.sheet.pick, el => el.bg(t.selected))
          .hover(st => st.bg(t.hover))
          .on_click((_e, cx) => pickChoice(v, i, cx))
          .child(
            div()
              .w(12)
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(i < 9 ? String(i + 1) : '')
          )
          .when(Boolean(row.tone), el =>
            el.child(div().size(8).flex_none().rounded(4).bg(row.tone))
          )
          .child(div().flex_1().min_w(0).text_color(t.foreground).child(row.label))
          .when(Boolean(row.about), el =>
            el.child(div().text_size(SIZE.tiny).text_color(t.dim).child(row.about))
          )
          .when(Boolean(row.current), el => el.child(icon('check', 12, t.accent)))
      )
    );
}

// -- a side question, a folder to trust -----------------------------------------------------------

// /btw: answered from the conversation so far, beside it: nothing of it is added to what
// Claude remembers. While the sheet stays open the questions before are handed on, so one
// can follow up.
export function askAside(v, question, cx) {
  const thread = v.sheet?.what === 'btw' ? v.sheet : openSheet(v, 'btw', { items: [] }, cx);
  const history = thread.items
    .filter(x => x.response)
    .map(x => ({ question: x.question, response: x.response }));
  const item = { question, response: null, error: null };
  thread.items.push(item);
  cx.notify();
  cx.spawn(async cx => {
    // A question is the person asking: a sleeping conversation is woken for it.
    const got = await v.session.ask(
      { subtype: 'side_question', question, history },
      { wait: 90, wake: true }
    );
    // Answered with nothing (Claude Code had no answer to give): said, not an empty line.
    if (!got.ok) item.error = `Not answered: ${whyNot(got)}`;
    else if (typeof got.data.response === 'string' && got.data.response.trim())
      item.response = got.data.response;
    else item.none = true;
    cx.notify();
  });
}

// What an unanswered side question waits for: the API is asked again when it fails.
function asideWaits(state) {
  const again = state.aside;
  if (!again) return 'Thinking…';
  return `Retrying${again.attempt ? ` (${again.attempt}/${again.max ?? '?'})` : ''}${again.error ? `: ${again.error}` : ''}…`;
}

function btwSheet(v, t) {
  const items = v.sheet.items ?? [];
  if (!items.length) return quiet(t, 'Type /btw and a question.');
  return v_flex()
    .w_full()
    .p(12)
    .gap(12)
    .children(
      items.map((item, i) =>
        v_flex()
          .w_full()
          .gap(4)
          .child(
            div()
              .text_size(SIZE.small)
              .font_medium()
              .text_color(t.foreground)
              .child(item.question)
          )
          .child(
            item.error
              ? div().text_size(SIZE.small).text_color(t.bad).child(item.error)
              : item.response === null
                ? div()
                    .text_size(SIZE.small)
                    .text_color(t.dim)
                    .child(item.none ? 'No answer available.' : asideWaits(v.session.state))
                : div()
                    .text_size(SIZE.small)
                    .when(Boolean(v.prose), el => el.font_family(v.prose))
                    .child(
                      prose(v, `${v.key}-btw-${i}`, item.response)
                    )
          )
      )
    )
    .child(
      div()
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child('Not added to the conversation. /btw again follows up; Esc closes.')
    );
}

// v.sheet: { path, directory, root, start } (start: the folder a pane starts in).
function trustSheet(v, t) {
  const ask = v.sheet;
  // Enter is its "yes" only while it has the keyboard: the button says so only then.
  const enter = v.keyboard.place() === 'sheet' ? '  ⏎' : '';
  return v_flex()
    .w_full()
    .p(12)
    .gap(10)
    .text_size(SIZE.small)
    .child(
      div()
        .text_color(t.foreground)
        .child(
          'Claude Code has not worked in this folder before. In a trusted folder it reads the project settings, hooks and instructions found there, and may run them.'
        )
    )
    .child(
      // (As a card draws what it asks a yes for: a character that does not show, or that
      // turns the ones after it around, is written out.)
      div()
        .font_family(v.font)
        .text_color(t.foreground)
        .child(unhidden(ask.directory))
    )
    .when(Boolean(ask.root), el =>
      el.child(
        div()
          .text_color(t.dim)
          .child(`Trusting it trusts the whole repository at ${unhidden(ask.root)}.`)
      )
    )
    .child(
      h_flex()
        .gap(8)
        .child(
          textButton(
            `${v.key}-trust-yes`,
            `${ask.start ? 'Trust and start' : 'Trust and move'}${enter}`,
            t,
            // (Not in the question's first moment, as its Enter: a click on its way was
            // aimed at what was there before.)
            (_e, cx) => {
              if (!freshSheet(v)) cx.spawn(async cx => v.acceptTrust(cx));
            },
            { active: true }
          )
        )
        .child(
          textButton(`${v.key}-trust-no`, 'Cancel', t, (_e, cx) => closeSheet(v, cx))
        )
    );
}

// -- a file --------------------------------------------------------------------------------------

// Languages the kit's code view knows under another name.
const FILE_LANG = {
  ts: 'js', tsx: 'js', mts: 'js', cts: 'js', jsx: 'js', mjs: 'js', cjs: 'js',
  toml: 'yaml', yml: 'yaml', jsonc: 'json', svelte: 'html', vue: 'html', htm: 'html',
};

// v.sheet: { path, line, state (the code view's) }. The file is read on Claude's machine.
// The code view before this one is let go here: one lives at a time, kept by the sheet.
async function loadFile(v, _cx, sheet) {
  if (sheet.kept.editor) v.keyboard.release(sheet.kept.editor);
  sheet.kept.editor = null;
  let text;
  try {
    // (Under the session's deadline: a read the app dropped never answers, and the sheet
    // said "Reading the file…" for good.)
    text = await v.session.guard(
      readTextFile(sheet.path, { on: v.session.machine }),
      20000,
      'reading the file'
    );
  } catch (e) {
    throw new Error(`Cannot show this file: ${String(e?.message ?? e).slice(0, 160)}`);
  }
  if (text === null || text === undefined) throw new Error('This file is not there.');
  if (text.includes('\0')) throw new Error('A binary file: nothing to read here.');
  // Another file was opened meanwhile, or the sheet closed: this one is not shown, and
  // no view is made for it. (Made and kept, a late answer's view took the place of the
  // reference to the view that is shown, which the next file then never let go.)
  if (v.sheet !== sheet) return;
  const t = v.t ?? colors(theme());
  const ext = /\.([A-Za-z0-9]+)$/.exec(sheet.path)?.[1]?.toLowerCase() ?? 'txt';
  const shown = text.length > 400000 ? `${text.slice(0, 400000)}\n… (cut here)` : text;
  const state = EditorState.new({
    language: FILE_LANG[ext] ?? ext,
    readonly: true,
    value: shown,
    font_family: v.font,
    font_size: 12,
    syntax: {
      keyword: t.ansi5,
      string: t.ansi2,
      comment: t.dim,
      function: t.ansi4,
      type: t.ansi3,
      number: t.ansi1,
      constant: t.ansi6,
    },
  });
  // A field of the pane like any other, though nothing is typed in it: clicked into, it
  // has the keyboard (for its selection), and the pane must know the keyboard is here.
  v.keyboard.field(state, { drawn: () => v.sheet?.state === state, typed: false });
  // (Kept for the next file's sheet to let go: one view at a time.)
  sheet.kept.editor = state;
  sheet.state = state;
  if (sheet.line && sheet.line > 1) {
    // The cursor on that line brings it into view.
    let at = 0;
    for (let n = 1; n < sheet.line && at >= 0; n += 1) at = shown.indexOf('\n', at) + 1 || -1;
    if (at > 0) {
      const end = shown.indexOf('\n', at);
      state.set_selected_range({ start: at, end: end < 0 ? shown.length : end });
    }
  }
}

function fileTitle(v) {
  const { path = '', line } = v.sheet;
  const cwd = v.cwd ? `${v.cwd}/` : '';
  return `${cwd && path.startsWith(cwd) ? path.slice(cwd.length) : path}${line ? `:${line}` : ''}`;
}

// -- the registry --------------------------------------------------------------------------------

defineSheets({
  resume: {
    title: 'Earlier conversations',
    waiting: 'Reading the conversations…',
    load: loadSessions,
    body: resumeSheet,
    key: resumeKey,
  },
  status: { title: 'Conversation', load: loadStatus, body: statusSheet },
  tasks: {
    title: 'Background work',
    load: loadTasks,
    tick: tasksTick,
    // Ctrl+O, as in the conversation: every thought and call unfolded, or back to their
    // own. By the table's key alone (commands.js KEYS, `unfoldsOn`): the pane binds the
    // chord, which then never comes as a key going down, and a second reader of it here
    // would unfold and fold back at one press wherever it did.
    unfolds: true,
    actions: tasksActions,
    bare: () => true,
    body: tasksSheet,
  },
  usage: {
    title: 'Usage',
    ask: { subtype: 'get_usage', skip_behaviors: true },
    wait: 25,
    waiting: 'Reading usage…',
    failed: 'Usage is not available',
    tells: 'its usage',
    body: usageSheet,
  },
  context: {
    title: 'Context',
    ask: { subtype: 'get_context_usage' },
    wait: 30,
    waiting: 'Measuring the context…',
    failed: 'Context is not available',
    tells: 'what fills its context',
    // The bar under the box shows the same numbers.
    took(v, sheet) {
      const u = v.session.state.usage;
      if (!sheet.data.maxTokens) return;
      u.context = sheet.data.totalTokens ?? u.context;
      u.window = sheet.data.maxTokens;
    },
    body: contextSheet,
  },
  rewind: { title: 'Rewind', load: loadRewind, body: rewindSheet, key: rewindKey },
  file: {
    title: fileTitle,
    wide: true,
    waiting: 'Reading the file…',
    failed: '',
    load: loadFile,
    bare: v => Boolean(v.sheet.state),
    actions: (v, t) => [
      textButton(
        `${v.key}-file-copy`,
        v.copied === 'file-path' ? 'Copied' : 'Copy path',
        t,
        (_e, cx) => v.copy('file-path', v.sheet.path, cx)
      ),
    ],
    body: v => Editor.new(v.sheet.state).w_full().h(roomFor(v)),
  },
  // The keyboard stays in the box: "/btw" again follows up.
  btw: { title: 'Side question', keyboard: false, body: btwSheet },
  trust: {
    title: 'Trust this folder?',
    body: trustSheet,
    // Answered only by a key meant for it, as a card is: no Enter in its first moment (one
    // on its way was meant for what was there before), none that is held down (the Enter
    // that ended a message repeats past that moment): both are dropped before they come
    // here, as in every sheet (sheet.js `sheetKey`). Typing goes to the box, where its
    // Enter is the box's.
    key(v, e, cx) {
      if (e.key === 'enter') {
        cx.stop_propagation();
        if (enterAlone(e)) cx.spawn(async cx => v.acceptTrust(cx));
        return;
      }
      v.composer.type(e, cx);
    },
  },
  help: { title: 'Keys and commands', body: helpSheet },
  choice: { title: v => v.sheet.title ?? '', body: choiceSheet, key: choiceKey },
  // What Claude Code knows: servers, rules, hooks, memory files, the folder's diff.
  mcp: {
    title: 'MCP servers',
    ask: { subtype: 'mcp_status' },
    wait: 30,
    tells: 'its servers',
    body: (v, t) => mcpRows(v, t, v.sheet.data ?? {}),
  },
  permissions: {
    title: 'Permission rules',
    ask: { subtype: 'list_permission_rules' },
    wait: 30,
    tells: 'its rules',
    body: told(rulesText),
  },
  hooks: {
    title: 'Hooks',
    ask: { subtype: 'get_hooks_listing' },
    wait: 30,
    tells: 'its hooks',
    body: told(hooksText),
  },
  memory: {
    title: 'Memory',
    ask: { subtype: 'get_memory_dialog' },
    wait: 30,
    tells: 'its memory files',
    body: (v, t) => memoryRows(v, t, v.sheet.data ?? {}),
  },
  diff: {
    title: 'Changes in the folder',
    wide: true,
    ask: { subtype: 'get_workspace_diff' },
    wait: 30,
    tells: 'what changed',
    body: (v, t) => diffRows(v, t, v.sheet.data ?? {}),
  },
  skills: {
    title: 'Skills',
    ask: { subtype: 'get_skills_dialog' },
    wait: 30,
    tells: 'its skills',
    body: told(skillsText),
  },
  // Known since the session said hello: nothing to ask.
  agents: {
    title: 'Agents',
    body: told(agentsText, v => ({ agents: v.session.state.agentsInfo ?? [] })),
  },
});
