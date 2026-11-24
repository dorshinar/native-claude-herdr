// A walk over the store with the real recordings, and an oracle: pass 24's bugs-rows
// lens wrote it (`/tmp/p24-rows/walk.mjs`), and test/rows24-walk.test.mjs runs it from
// here on. A CHANGE TO THE STORE, OR TO WHAT A ROW SAYS, RUNS THIS.
//
// The sequences (`KINDS`), each drawn from a seed over `fixtures/*.jsonl`:
//   pieces   a recording read in pieces cut at random lines, a frame between two pieces
//            (every reader of the state is asked there, as a drawing does)
//   snap     what a pane that opens in mid-log is given: the REAL `mod/tail.py`
//            snapshot of the log's first lines (run in python: stubs/rows24-snaps.py),
//            `--past` pieces while the log grows, then the live rest line by line
//   died     a recording cut off at a random line, the pane's own word that the daemon
//            is gone, then a new start (another recording from its first line)
//   mixed    another recording's task lines between a recording's own lines
//   hostile  one field of one real line set to a value of the wrong kind (`HOW`)
//   scenes   a recording read whole, then five short scenes of the walk's own lines in
//            an order of the seed's (`SCENES`), each with what a person expects of it
// Not here: a line delivered twice (the lens' `twice`: a second row in about 7% of its
// walks, and nothing sends a line twice: transport.js applies a chunk only at its own
// offset).
//
// The oracle knows what a person expects, not the code's answer (a flag's kind):
//   same, same-head   the same events give the same rows however they were cut (what
//                     rowparts.js `rowTexts` says of each row, in order: the function
//                     the transcript and find read), and the same header (the
//                     checklist's count and its to-do, the tasks, busy or not)
//   twice             a row id twice
//   back              a call, a task or an answer that ended runs again with no new start
//   words             a row says "undefined", "[object Object]" or "NaN"
//   down              a turn's tokens or the cost go down
//   threw, threw-draw `apply` threw; a reader of a drawing threw
//   unread, rest-lost a line that could not be read has a row saying so, and the REST
//                     of the recording is read
//   runs-dead         something runs for a daemon that is gone
//   same-tasks        the tasks known are not both recordings'
//   polluted          Object.prototype was written to
//   scene-<name>      a scene of the walk's own lines did not end as a person expects
//                     (`SCENES`: read from the lines the walk wrote, not from the store)
// What a recording read whole and plain flags itself is its own, and is not held
// against a walk of it (`once`).
// Of a `hostile` walk only threw, rest-lost and polluted are held (`HELD`): its field is
// any field of the wire, Claude Code's own among them (a piece of an answer whose text
// is a record, the pane's own list of a message's files), and what a row says of such a
// value, or that its drawing throws inside the row's own boundary, is no fault of the
// store's. (The lens' list of them: seven kinds in 1,500 walks.) What a CALL's fields
// may hold is the other half's, below, where every flag counts.
//
// The other half (`fields`, `fieldRun`): EVERY field of every real call of the
// recordings (its input, its structured result, its result's content) set to each
// hostile value in turn, in a conversation of that call alone (its lines, and those of
// the agents it is inside): 22,000 runs, where a walk of the whole recording for each
// took four minutes.
import './register-core.mjs';

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const realStore = await import('../../mod/store.js');
const tools = await import('../../mod/tools.js');
const rp = await import('../../mod/rowparts.js');
const tasks = await import('../../mod/tasks.js');

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

// A generator that steps in whole numbers (one that multiplies in a double loses its
// low bits: draw23's note in the ledger).
export function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const FIX = fs
  .readdirSync(path.join(ROOT, 'fixtures'))
  .filter(f => f.endsWith('.jsonl'))
  .sort();
export const RAW = new Map();
for (const f of FIX)
  RAW.set(
    f,
    fs
      .readFileSync(path.join(ROOT, 'fixtures', f), 'utf8')
      .split('\n')
      .filter(Boolean)
  );
const parsed = (f, i) => JSON.parse(RAW.get(f)[i]);
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];

// What a `hostile` walk is held to.
const HELD = new Set(['threw', 'rest-lost', 'polluted', 'harness']);

export const BAD = /\bundefined\b|\[object Object\]|\bNaN\b/;

// The hostile values a field is given.
export const HOW = [
  'missing',
  'null',
  'num-as-string',
  'string-as-num',
  'array',
  'object',
  'big',
  'proto',
  'empty',
  'bool',
  'nested',
];
export function spoil(holder, key, how) {
  const was = holder[key];
  switch (how) {
    case 'missing':
      if (Array.isArray(holder)) holder.splice(key, 1);
      else delete holder[key];
      break;
    case 'null':
      holder[key] = null;
      break;
    case 'num-as-string':
      holder[key] = typeof was === 'number' ? String(was) : '12';
      break;
    case 'string-as-num':
      holder[key] = 7;
      break;
    case 'array':
      holder[key] = [was];
      break;
    case 'object':
      holder[key] = { was };
      break;
    case 'big':
      holder[key] = 'x'.repeat(1 << 20);
      break;
    case 'proto':
      holder[key] = JSON.parse(
        '{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"toString":"x"}'
      );
      break;
    case 'empty':
      holder[key] = '';
      break;
    case 'bool':
      holder[key] = true;
      break;
    case 'nested': {
      let deep = 'x';
      for (let n = 0; n < 3000; n += 1) deep = [deep];
      holder[key] = deep;
      break;
    }
    default:
      throw new Error(`no such way: ${how}`);
  }
}

// Every path under `value`, a list's first `wide` items, `deep` keys down.
export function pathsOf(value, wide, deep) {
  const all = [];
  const walk = (v, p) => {
    if (p.length) all.push(p);
    if (p.length > deep) return;
    if (Array.isArray(v))
      v.slice(0, wide).forEach((x, k) => walk(x, [...p, k]));
    else if (v && typeof v === 'object')
      for (const k of Object.keys(v)) walk(v[k], [...p, k]);
  };
  walk(value, []);
  return all;
}

// The walk over one store (the mod's own; a test of the oracle hands it one with a
// fault planted in it).
export function walker(store = realStore) {
  const { apply, createState, reset, applyLines } = store;

  // -- what a person sees --------------------------------------------------------------
  const CWD = '/tmp/mc-fx';
  function rowSays(row, depth, out, flags) {
    let r;
    try {
      r = rp.rowTexts(row, { key: 'k', cwd: CWD, home: '/home/x' });
    } catch (e) {
      flags?.push({
        flag: 'threw-draw',
        what: `${row.kind} ${row.name ?? row.subtype ?? ''}: ${String(e?.message).slice(0, 120)}`,
      });
      out.push(`${'  '.repeat(depth)}${row.kind}|THREW`);
      return;
    }
    const said = r.texts.map(t => `${t.name}:${t.text}`).join(' ¦ ');
    let extra = '';
    if (row.kind === 'tool') extra = `|${row.state}|${row.task?.status ?? ''}`;
    if (row.kind === 'user') extra = `|${row.delivery ?? ''}`;
    if (row.kind === 'turn')
      extra = `|${rp.turnShows(row) ?? ''}|${row.ms ? 'ms' : ''}|${row.cost ?? ''}|${row.tokens ?? ''}`;
    if (row.kind === 'text' || row.kind === 'thinking')
      extra = `|${row.streaming ? 'streaming' : ''}`;
    if (row.kind === 'bash') extra = `|${row.running ? 'running' : ''}`;
    out.push(`${'  '.repeat(depth)}${row.kind}${extra}|${said}`);
    for (const child of r.nested?.rows ?? [])
      rowSays(child, depth + 1, out, flags);
  }
  const shows = row => {
    try {
      if (row.kind === 'text') return rp.textShows(row);
      if (row.kind === 'thinking') return rp.thinkingShows(row);
      return row.kind !== 'turn' || rp.turnShows(row) !== null;
    } catch {
      return true;
    }
  };
  function seen(state, flags) {
    const out = [];
    for (const row of state.items) if (shows(row)) rowSays(row, 0, out, flags);
    return out;
  }
  // (What "Background work" lists a task by is text: a record there is said as one.)
  const said = text =>
    text && typeof text === 'object' ? '[object Object]' : String(text ?? '');
  function head(state, flags) {
    let shown = null;
    try {
      shown = store.tasksShown(state);
    } catch (e) {
      flags?.push({
        flag: 'threw-draw',
        what: `tasksShown: ${String(e?.message).slice(0, 120)}`,
      });
    }
    let todo = '';
    try {
      const t = state.todos;
      if (t) {
        const cur = tools.currentTodo(t);
        todo = `${t.filter(x => x.status === 'completed').length}/${t.length} ${cur ? tools.todoText(cur) : ''}`;
      }
    } catch (e) {
      flags?.push({
        flag: 'threw-draw',
        what: `todos: ${String(e?.message).slice(0, 120)}`,
      });
    }
    return {
      busy: store.isBusy(state),
      run: state.run.state,
      cost: state.usage.cost,
      todo,
      tasks: shown
        ? shown.list
            .map(
              t =>
                `${said(t.id)}:${said(t.status)}:${t.live ? 'live' : ''}:${said(t.description).slice(0, 30)}`
            )
            .join(' ')
        : 'threw',
      running: shown ? shown.running.length : -1,
      known: shown ? shown.list.length + shown.unlisted : -1,
      queue: state.queue.length,
      asks: state.asks.map(a => `${a.id}:${a.kind}`).join(','),
    };
  }

  // -- the oracle that watches a state line by line ------------------------------------
  class Watch {
    constructor(state, flags) {
      this.state = state;
      this.flags = flags;
      this.ended = new WeakMap(); // a row → it ended
      this.taskEnded = new Map(); // task id → the task object that ended
      this.tokens = 0;
      this.cost = 0;
      this.items = state.items;
      this.n = state.touched.n;
    }

    flag(flag, what, at) {
      this.flags.push({ flag, what, at });
    }

    // `env`: the line just applied (for "a new start").
    after(env, at) {
      const s = this.state;
      const d = env?.d ?? {};
      const startsOver =
        env?.k === 'b' && (d.type === 'bridge' || d.type === 'reset');
      if (startsOver || s.items !== this.items) {
        this.items = s.items;
        this.taskEnded.clear();
        this.tokens = 0;
        this.cost = 0;
      }
      // back: calls
      const RUNS = new Set(['streaming', 'pending', 'running', 'asking']);
      for (const row of s.tools.values()) {
        const over = Boolean(row.result) || !RUNS.has(row.state);
        if (this.ended.get(row) && !over)
          this.flag(
            'back',
            `call ${row.name} ${row.toolId ?? row.id}: ended, now ${row.state} (line ${d.type}/${d.subtype ?? ''})`,
            at
          );
        if (over) this.ended.set(row, true);
      }
      // back: tasks (a task's runs are told by their names: a task_started is a new start)
      for (const t of s.tasks.values()) {
        const over = !tasks.taskRuns(t.status) && !tasks.taskPaused(t.status);
        const newStart =
          d.type === 'system' &&
          d.subtype === 'task_started' &&
          d.task_id === t.id;
        if (this.taskEnded.get(t.id) === t && !over && !newStart)
          this.flag(
            'back',
            `task ${t.id}: ended, now ${t.status} (line ${d.type}/${d.subtype ?? ''})`,
            at
          );
        if (over) this.taskEnded.set(t.id, t);
        else this.taskEnded.delete(t.id);
      }
      // back, words: the rows this line touched
      const ring = s.touched.rows;
      const upTo = s.touched.n;
      const from = Math.max(this.n, upTo - ring.length);
      for (let i = from; i < upTo; i += 1) {
        const row = ring[i % ring.length];
        if (!row) continue;
        const words = row.kind === 'text' || row.kind === 'thinking';
        if (words && this.ended.get(row) && row.streaming)
          this.flag('back', `${row.kind} ${row.id}: ended, streams again`, at);
        if (words && !row.streaming) this.ended.set(row, true);
        const out = [];
        rowSays(row, 0, out, this.flags);
        for (const line of out)
          if (BAD.test(line)) this.flag('words', line.slice(0, 200), at);
      }
      this.n = upTo;
      // twice
      if (s.items.length !== s.byId.size) {
        const ids = new Set();
        for (const row of s.items) {
          if (ids.has(row.id)) this.flag('twice', `row id ${row.id} twice`, at);
          ids.add(row.id);
        }
      }
      // down
      const r = s.run;
      if (
        r.tokens < this.tokens &&
        r.state === 'running' &&
        r.since === this.since
      )
        this.flag(
          'down',
          `tokens ${this.tokens} -> ${r.tokens} (line ${d.type}/${d.subtype ?? d.event?.type ?? ''})`,
          at
        );
      this.tokens = r.tokens;
      this.since = r.since;
      if (s.usage.cost < this.cost)
        this.flag(
          'down',
          `cost ${this.cost} -> ${s.usage.cost} (line ${env?.k} ${d.type}/${d.subtype ?? ''})`,
          at
        );
      this.cost = s.usage.cost;
    }
  }

  const threw = (flags, e, at) =>
    flags.push({
      flag: 'threw',
      what: String(e?.stack ?? e).slice(0, 300),
      at,
    });

  // One state fed line by line under the watch.
  function live(envs, flags) {
    const s = createState();
    const w = new Watch(s, flags);
    envs.forEach((env, at) => {
      try {
        apply(s, env);
      } catch (e) {
        threw(flags, e, at);
      }
      try {
        w.after(env, at);
      } catch (e) {
        flags.push({
          flag: 'threw-watch',
          what: String(e?.stack ?? e).slice(0, 300),
          at,
        });
      }
    });
    return s;
  }
  // Rows that say a line could not be read.
  const unread = s =>
    s.items.filter(r => r.kind === 'notice' && r.subtype === 'store').length;
  // A recording read whole and plain: what a walk of it is held against.
  const REF = new Map();
  function ref(f) {
    if (!REF.has(f)) {
      const flags = [];
      const s = live(
        RAW.get(f).map(l => JSON.parse(l)),
        flags
      );
      const more = [];
      REF.set(f, {
        rows: seen(s, more),
        head: head(s, more),
        flags: [...flags, ...more],
        unread: unread(s),
        state: s,
      });
    }
    return REF.get(f);
  }
  function sameRows(want, got) {
    if (want.length === got.length && want.every((x, i) => x === got[i]))
      return null;
    const i = want.findIndex((x, k) => x !== got[k]);
    const at = i < 0 ? want.length : i;
    return `rows ${want.length} vs ${got.length}; first differs at ${at}:\n      want: ${String(want[at]).slice(0, 220)}\n      got:  ${String(got[at]).slice(0, 220)}`;
  }
  function sameHead(want, got) {
    const off = Object.keys(want).filter(k => want[k] !== got[k]);
    return off.length
      ? off
          .map(
            k =>
              `${k}: want ${String(want[k]).slice(0, 100)} got ${String(got[k]).slice(0, 100)}`
          )
          .join('; ')
      : null;
  }
  // The end of a walk: the rows and the header are the recording's.
  function held(flags, want, s) {
    const rows = sameRows(want.rows, seen(s, flags));
    if (rows) flags.push({ flag: 'same', what: rows });
    const top = sameHead(want.head, head(s, flags));
    if (top) flags.push({ flag: 'same-head', what: top });
  }
  // A frame: everything a drawing asks.
  function frame(s, flags) {
    seen(s, flags);
    head(s, flags);
    store.ownBackground(s);
  }

  // -- what the walk tells the store itself: scenes a person knows the end of ----------
  // Five short scenes of lines the walk writes behind a recording (`KINDS.scenes`). What
  // each must end in is read from the lines the walk wrote, never from the store: the
  // rest of this oracle holds a walk against the store's own reading of the whole
  // recording (`same`), and a fault that reads every line wrongly in the same way is the
  // same on both sides (pass 24's tests lens: five such faults lived, each in ground no
  // recording holds: a list that was refused, an error a command wrote, a record or
  // nothing where a word stands).
  //   refused   a list Claude Code took, then one that was refused (by Claude Code, or
  //             by him): the checklist's count and its to-do are the first list's
  //   kept      a task made, then updated with no new words (null where they stand): the
  //             checklist still says the task by its words
  //   error     what a command wrote as its error has a row that says it as it was
  //             written, plain lines: no heading of its "#", no link of its brackets
  //   agent     an agent's call whose answer names its agent by nothing that is a word:
  //             it is among the tasks, once, and no task says "[object Object]"
  //   record    a call that holds a record where a word stands: its row says no
  //             "[object Object]", and says the record's own word
  // Each: { name, make(rnd, id) → { how, lines, before(state), expects(state) } };
  // `expects` answers null, or what is wrong.
  const called = (id, name, input) => ({
    type: 'assistant',
    message: {
      id: `msg_${id}`,
      type: 'message',
      role: 'assistant',
      content: [{ type: 'tool_use', id, name, input }],
    },
    parent_tool_use_id: null,
  });
  const answered = (id, content, { error = false, structured } = {}) => ({
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          tool_use_id: id,
          type: 'tool_result',
          content,
          ...(error ? { is_error: true } : {}),
        },
      ],
    },
    parent_tool_use_id: null,
    ...(structured === undefined ? {} : { tool_use_result: structured }),
  });
  const SCENES = [
    {
      name: 'refused',
      make(rnd, id) {
        const list = tag =>
          Array.from({ length: 2 + Math.floor(rnd() * 3) }, (_, i) => ({
            content: `${tag} to-do ${i} of ${id}`,
            status: pick(rnd, ['pending', 'in_progress', 'completed']),
            activeForm: `Doing the ${tag} ${i} of ${id}`,
          }));
        const [took, not] = [list('first'), list('second')];
        const how = pick(rnd, ['by Claude Code', 'by him']);
        // (As a person reads a list: how many are done of how many, and the one it is
        // at: the one being done, by what is being done; else the first not done.)
        const done = took.filter(t => t.status === 'completed').length;
        const cur =
          took.find(t => t.status === 'in_progress') ??
          took.find(t => t.status !== 'completed');
        const at = cur ? (cur.status === 'in_progress' ? cur.activeForm : cur.content) : '';
        const want = `${done}/${took.length} ${at}`;
        return {
          how,
          lines: [
            called(`${id}a`, 'TodoWrite', { todos: took }),
            answered(`${id}a`, 'Todos have been modified successfully.', {
              structured: { oldTodos: [], newTodos: took },
            }),
            called(`${id}b`, 'TodoWrite', { todos: not }),
            answered(
              `${id}b`,
              how === 'by him'
                ? "The user doesn't want to proceed with this tool use."
                : 'InputValidationError: TodoWrite failed',
              { error: true }
            ),
          ],
          expects(s) {
            const got = head(s, []).todo;
            return got === want
              ? null
              : `the checklist says "${got}" after a list that was refused; the list that was taken says "${want}"`;
          },
        };
      },
    },
    {
      name: 'kept',
      make(rnd, id) {
        const words = `Paint the fence ${id}`;
        const task = String(9000 + Math.floor(rnd() * 900));
        const how = pick(rnd, ['words', 'what is being done', 'either']);
        const input = { taskId: task, status: 'in_progress' };
        if (how !== 'what is being done') input.subject = null;
        if (how !== 'words') input.activeForm = null;
        return {
          how: `null for ${how}`,
          lines: [
            called(`${id}a`, 'TaskCreate', { subject: words, description: 'one line' }),
            answered(`${id}a`, `Task #${task} created successfully: ${words}`, {
              structured: { task: { id: task, subject: words, description: 'one line' } },
            }),
            called(`${id}b`, 'TaskUpdate', input),
            answered(`${id}b`, `Updated task #${task} status`, {
              structured: {
                success: true,
                taskId: task,
                updatedFields: ['status'],
                statusChange: { from: 'pending', to: 'in_progress' },
              },
            }),
          ],
          expects(s) {
            // (Each to-do as the checklist says it: tools.js `todoText`.)
            const said = (s.todos ?? []).map(t => `${t.status}: ${tools.todoText(t)}`);
            return said.includes(`in_progress: ${words}`)
              ? null
              : `a task updated with no new words lost its own: the checklist ends ${JSON.stringify(said.slice(-2))}`;
          },
        };
      },
    },
    {
      name: 'error',
      make(rnd, id) {
        const words = `# no such thing ${id} [see](http://x.invalid)\nits second line`;
        const subtype = pick(rnd, ['local_command', 'local_command_output']);
        return {
          how: subtype,
          lines: [
            {
              type: 'system',
              subtype,
              content: `<local-command-stderr>${words}</local-command-stderr>`,
            },
          ],
          expects(s) {
            const row = s.items.findLast(
              r => r.kind === 'notice' && String(r.text).includes(`no such thing ${id}`)
            );
            if (!row) return 'what a command wrote as its error has no row';
            if (String(row.text) !== words)
              return `what a command wrote as its error reads ${JSON.stringify(String(row.text).slice(0, 80))}`;
            return rp.plainNotice(row)
              ? null
              : 'what a command wrote as its error is drawn as markup: its "#" a heading, its brackets a link';
          },
        };
      },
    },
    {
      name: 'agent',
      make(rnd, id) {
        const how = pick(rnd, ['a record', 'an empty text', 'a number', 'no word of it']);
        const named = { 'a record': { id: 'x' }, 'an empty text': '', 'a number': 7 }[how];
        let known = 0;
        return {
          how: `its agent named by ${how}`,
          before(s) {
            known = head(s, []).known;
          },
          lines: [
            called(id, 'Agent', {
              description: `look around ${id}`,
              prompt: 'look',
              subagent_type: 'Explore',
            }),
            answered(id, 'done', {
              structured: {
                status: 'completed',
                prompt: 'look',
                content: [{ type: 'text', text: 'done' }],
                totalDurationMs: 5,
                ...(how === 'no word of it' ? {} : { agentId: named }),
              },
            }),
          ],
          expects(s) {
            const top = head(s, []);
            if (top.known !== known + 1)
              return `an agent's call that ended is not among the tasks: ${known} known before it, ${top.known} after`;
            return BAD.test(top.tasks) ? `the tasks say ${top.tasks.slice(-80)}` : null;
          },
        };
      },
    },
    {
      name: 'record',
      make(rnd, id) {
        const word = `word${id}`;
        const record = { text: word };
        // (Not a Read's path: its row says "Read" and the error, nothing of a path
        // that is a record. Seen by this scene; tools.js draws it so.)
        const [name, input, field] = pick(rnd, [
          ['Bash', { command: record, description: 'run it' }, 'command'],
          ['Bash', { command: 'ls', description: record }, 'description'],
          ['Grep', { pattern: record, path: '/w' }, 'pattern'],
          ['WebSearch', { query: record }, 'query'],
          ['TodoWrite', { todos: [{ content: record, status: 'pending' }] }, 'a to-do'],
        ]);
        return {
          how: `${name}'s ${field}`,
          lines: [
            called(id, name, input),
            answered(id, `InputValidationError: ${name} failed`, { error: true }),
          ],
          expects(s) {
            const out = [];
            const row = s.tools.get(id);
            if (row) rowSays(row, 0, out, []);
            const said = out.join('\n');
            if (BAD.test(said)) return `the row says ${said.slice(0, 160)}`;
            return said.includes(word)
              ? null
              : `the row of a call that holds a record where a word stands says nothing of it: ${said.slice(0, 160)}`;
          },
        };
      },
    },
  ];

  const KINDS = {
    pieces(seed) {
      const rnd = mulberry32(seed);
      const f = pick(rnd, FIX);
      const raw = RAW.get(f);
      const flags = [];
      const s = createState();
      let cuts = 0;
      for (let at = 0; at < raw.length; cuts += 1) {
        const n = 1 + Math.floor(rnd() ** 3 * 60);
        try {
          applyLines(s, `${raw.slice(at, at + n).join('\n')}\n`);
        } catch (e) {
          threw(flags, e, at);
        }
        at += n;
        frame(s, flags);
      }
      held(flags, ref(f), s);
      return { f, flags, says: `${f} in ${cuts} pieces` };
    },

    // `snaps`: what `snapshots` made, by seed.
    snap(seed, snaps) {
      const sn = snaps?.get(seed);
      if (!sn) return null;
      const f = sn.f;
      const raw = RAW.get(f);
      const flags = [];
      const s = createState();
      reset(s);
      for (const read of sn.reads) {
        const text = `${read.given.map(g => (typeof g === 'number' ? raw[g] : g)).join('\n')}\n`;
        try {
          applyLines(s, text);
        } catch (e) {
          threw(flags, e);
        }
        frame(s, flags);
      }
      // The live rest, line by line, watched.
      const w = new Watch(s, flags);
      for (let i = sn.level; i < raw.length; i += 1) {
        const env = JSON.parse(raw[i]);
        try {
          apply(s, env);
        } catch (e) {
          threw(flags, e, i);
        }
        w.after(env, i);
      }
      held(flags, ref(f), s);
      return {
        f,
        flags,
        says: `${f}: first ${sn.first}, reads ${sn.reads.map(r => `${r.from}-${r.to}:${r.given.length}`).join(',')}, live from ${sn.level} of ${raw.length}`,
      };
    },

    died(seed) {
      const rnd = mulberry32(seed);
      const f = pick(rnd, FIX);
      const g = pick(
        rnd,
        FIX.filter(x => parsed(x, 0).d?.type === 'bridge')
      );
      const raw = RAW.get(f);
      const n = 1 + Math.floor(rnd() * raw.length);
      const said = rnd() < 0.7; // the pane saw the daemon gone
      const flags = [];
      const envs = raw.slice(0, n).map(l => JSON.parse(l));
      const s = createState();
      const w = new Watch(s, flags);
      envs.forEach((env, at) => {
        apply(s, env);
        w.after(env, at);
      });
      if (said) {
        const env = {
          k: 'b',
          t: (envs[n - 1].t ?? 0) + 5,
          d: { type: 'bridge_exit' },
        };
        apply(s, env);
        w.after(env, n);
        // Nothing runs for a daemon that is gone.
        const more = [];
        const rows = seen(s, more);
        const top = head(s, more);
        flags.push(...more);
        const dead = what => flags.push({ flag: 'runs-dead', what });
        if (top.busy) dead(`busy after the daemon's end (run ${top.run})`);
        if (top.running > 0)
          dead(`tasks running after the daemon's end: ${top.tasks}`);
        for (const row of s.tools.values())
          if (
            !row.result &&
            ['streaming', 'pending', 'running', 'asking'].includes(row.state)
          )
            dead(`call ${row.name} is ${row.state} after the daemon's end`);
        for (const line of rows)
          if (/\|streaming\|/.test(line) || /^bash\|running/.test(line))
            dead(line.slice(0, 120));
        if (s.asks.length)
          dead(`a card stands after the daemon's end: ${top.asks}`);
      }
      RAW.get(g)
        .map(l => JSON.parse(l))
        .forEach((env, at) => {
          apply(s, env);
          w.after(env, n + 1 + at);
        });
      held(flags, ref(g), s);
      return {
        f,
        flags,
        says: `${f} cut at ${n}${said ? ', said' : ''}, then ${g}`,
      };
    },

    mixed(seed) {
      const rnd = mulberry32(seed);
      const TASKY = [
        'background.jsonl',
        'rows.jsonl',
        'subagent.jsonl',
        'workflow.jsonl',
        'interrupt.jsonl',
      ];
      const f = pick(rnd, TASKY);
      const g = pick(
        rnd,
        TASKY.filter(x => x !== f)
      );
      const base = RAW.get(f).map(l => JSON.parse(l));
      const isTask = env =>
        env.k === 'c' &&
        env.d?.type === 'system' &&
        [
          'task_started',
          'task_progress',
          'task_updated',
          'task_notification',
        ].includes(env.d.subtype);
      const extra = RAW.get(g)
        .map(l => JSON.parse(l))
        .filter(isTask);
      // The other recording's task lines, in their own order, at random places after the
      // first init.
      const first = base.findIndex(
        e => e.d?.type === 'system' && e.d?.subtype === 'init'
      );
      const places = extra
        .map(() => first + 1 + Math.floor(rnd() * (base.length - first)))
        .sort((a, b) => a - b);
      const envs = [];
      let k = 0;
      base.forEach((env, i) => {
        while (k < extra.length && places[k] <= i) envs.push(extra[k++]);
        envs.push(env);
      });
      while (k < extra.length) envs.push(extra[k++]);
      const flags = [];
      const s = live(envs, flags);
      // What the other recording's task lines give alone, in a conversation of nothing else.
      const alone = live([base[first], ...extra], []);
      const want = ref(f);
      // Every row of the recording alone is there, in its order.
      let j = 0;
      for (const line of seen(s, flags))
        if (j < want.rows.length && line === want.rows[j]) j += 1;
      if (j < want.rows.length)
        flags.push({
          flag: 'same',
          what: `a row of ${f} alone is not there (or changed) with ${g}'s task lines between: ${String(want.rows[j]).slice(0, 200)}`,
        });
      // The tasks known: both recordings' (by id and how each ended).
      const ends = st =>
        [...st.tasks.values()].map(t => `${t.id}:${t.status}`).sort();
      const both = [...new Set([...ends(want.state), ...ends(alone)])].sort();
      const have = ends(s);
      const shared = [...want.state.tasks.keys()].some(id =>
        alone.tasks.has(id)
      );
      if (!shared && JSON.stringify(both) !== JSON.stringify(have))
        flags.push({
          flag: 'same-tasks',
          what: `want ${both.join(' ')} got ${have.join(' ')}`,
        });
      return { f, flags, says: `${f} with ${extra.length} task lines of ${g}` };
    },

    hostile(seed) {
      const rnd = mulberry32(seed);
      const f = pick(rnd, FIX);
      const raw = RAW.get(f);
      const i = Math.floor(rnd() * raw.length);
      const env = JSON.parse(raw[i]);
      const paths = pathsOf(env.d, 4, 7);
      if (!paths.length) return { f, flags: [], says: 'no field' };
      const p = pick(rnd, paths);
      let holder = env.d;
      for (const key of p.slice(0, -1)) holder = holder[key];
      const how = pick(rnd, HOW);
      spoil(holder, p[p.length - 1], how);
      const envs = raw.map(l => JSON.parse(l));
      envs[i] = env;
      const flags = [];
      const s = live(envs, flags);
      const more = [];
      const got = seen(s, more);
      const top = head(s, more);
      flags.push(...more);
      if ({}.polluted !== undefined)
        flags.push({ flag: 'polluted', what: 'Object.prototype.polluted' });
      const want = ref(f);
      const cannot = unread(s) - want.unread;
      const line = parsed(f, i);
      const where = `${line.k} ${line.d?.type}/${line.d?.subtype ?? line.d?.event?.type ?? ''} .${p.join('.')} ${how}`;
      if (cannot > 0) {
        // The line could not be read, and a row says so (no flag: that is what should
        // happen). Is the REST read?
        const lost = want.rows.length - (got.length - cannot);
        if (lost > 3)
          flags.push({
            flag: 'rest-lost',
            what: `${lost} rows fewer than the recording's (${want.rows.length}) after a line that could not be read at ${i}`,
          });
        if (want.head.busy !== top.busy)
          flags.push({
            flag: 'rest-lost',
            what: `busy ${top.busy} at the end where the recording ends ${want.head.busy}`,
          });
      }
      return { f, flags, says: `${f} line ${i}: ${where}` };
    },

    // A recording read whole, then the walk's own scenes (`SCENES`), in an order of the
    // seed's: each is held to what a person expects of it as soon as its lines are read,
    // and at the end nothing the scenes brought says "[object Object]" and the like.
    scenes(seed) {
      const rnd = mulberry32(seed);
      const f = pick(rnd, FIX);
      const flags = [];
      const s = createState();
      const w = new Watch(s, flags);
      let at = 0;
      let last = { s: 0, t: 0 };
      const feed = env => {
        try {
          apply(s, env);
        } catch (e) {
          threw(flags, e, at);
        }
        w.after(env, at);
        at += 1;
      };
      for (const raw of RAW.get(f)) {
        last = JSON.parse(raw);
        feed(last);
      }
      // (What the recording says itself is its own.)
      const own = new Set(saidBy(s).map(x => `${x.flag}|${x.what}`));
      const order = [...SCENES];
      for (let i = order.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rnd() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const told = [];
      let n = 0;
      for (const scene of order) {
        const made = scene.make(rnd, `sc${seed}n${told.length}`);
        made.before?.(s);
        for (const d of made.lines) {
          n += 1;
          feed({ s: (last.s ?? 0) + n, t: (last.t ?? 0) + 10 * n, k: 'c', d });
        }
        told.push(`${scene.name} (${made.how})`);
        const off = made.expects(s);
        if (off) flags.push({ flag: `scene-${scene.name}`, what: off });
      }
      for (const x of saidBy(s)) if (!own.has(`${x.flag}|${x.what}`)) flags.push(x);
      return { f, flags, says: `${f}, then ${told.join(', ')}` };
    },
  };

  // One walk: { f, says, flags }, the flags without the recording's own; null where the
  // kind has no walk for the seed.
  function once(kind, seed, more) {
    let r;
    try {
      r = KINDS[kind](seed, more);
    } catch (e) {
      r = {
        f: '?',
        flags: [{ flag: 'harness', what: String(e?.stack ?? e).slice(0, 400) }],
        says: '',
      };
    }
    if (!r) return null;
    const own = new Set(
      (REF.get(r.f)?.flags ?? []).map(x => `${x.flag}|${x.what}`)
    );
    const held = x => kind !== 'hostile' || HELD.has(x.flag);
    return {
      ...r,
      flags: r.flags.filter(x => held(x) && !own.has(`${x.flag}|${x.what}`)),
    };
  }

  // -- every field of every real call --------------------------------------------------
  // The lines a call is told in, by recording: the message that holds it, the one that
  // answers it, and the agent's call each of those is inside.
  const INDEX = new Map();
  function indexOf(f) {
    if (!INDEX.has(f)) {
      const envs = RAW.get(f).map(l => JSON.parse(l));
      const asked = new Map(); // a call's id → the line of the message that holds it
      const answered = new Map(); // … → the line of its result
      envs.forEach((env, li) => {
        const blocks = env.d?.message?.content;
        if (!Array.isArray(blocks)) return;
        for (const block of blocks) {
          if (env.d.type === 'assistant' && block?.type === 'tool_use')
            asked.set(block.id, li);
          if (env.d.type === 'user' && block?.type === 'tool_result')
            answered.set(block.tool_use_id, li);
        }
      });
      const init = envs.findIndex(
        e => e.d?.type === 'system' && e.d?.subtype === 'init'
      );
      INDEX.set(f, { envs, asked, answered, init });
    }
    return INDEX.get(f);
  }
  // The conversation of the call told at line `li`: those lines, in the log's order.
  function around(f, li) {
    const { envs, asked, answered, init } = indexOf(f);
    const lines = new Set(init >= 0 && init < li ? [init, li] : [li]);
    const add = at => {
      if (at === undefined || lines.has(at)) return;
      lines.add(at);
      grow(at);
    };
    const grow = at => {
      const d = envs[at].d;
      for (const block of d.message?.content ?? []) {
        if (d.type === 'assistant' && block?.type === 'tool_use')
          add(answered.get(block.id));
        if (d.type === 'user' && block?.type === 'tool_result')
          add(asked.get(block.tool_use_id));
      }
      if (d.parent_tool_use_id) add(asked.get(d.parent_tool_use_id));
    };
    grow(li);
    return [...lines].sort((a, b) => a - b);
  }
  // [[recording, line, path]]: every field of a call's input, of its structured result
  // and of its result's content.
  function fields() {
    const out = [];
    for (const f of FIX)
      indexOf(f).envs.forEach((env, li) => {
        const d = env.d;
        if (d?.type !== 'assistant' && d?.type !== 'user') return;
        for (const p of pathsOf(d, 3, 8)) {
          const at = p.join('.');
          const call =
            d.type === 'assistant' &&
            /^message\.content\.\d+\.input(\.|$)/.test(at);
          const result =
            d.type === 'user' &&
            (/^tool_use_result(\.|$)/.test(at) ||
              /^message\.content\.\d+\.content(\.|$)/.test(at));
          if (call || result) out.push([f, li, p]);
        }
      });
    return out;
  }
  // What the rows and the header of a state say that they should not: flags.
  function saidBy(s) {
    const flags = [];
    for (const line of seen(s, flags))
      if (BAD.test(line))
        flags.push({ flag: 'words', what: line.slice(0, 200) });
    const top = head(s, flags);
    if (BAD.test(top.todo))
      flags.push({
        flag: 'words',
        what: `the checklist: ${top.todo.slice(0, 200)}`,
      });
    if (BAD.test(top.tasks))
      flags.push({
        flag: 'words',
        what: `the tasks: ${top.tasks.slice(0, 200)}`,
      });
    // (What the checklist over the box is given to draw is text.)
    for (const todo of s.todos ?? [])
      for (const key of ['content', 'activeForm'])
        if (todo[key] !== undefined && typeof todo[key] !== 'string')
          flags.push({
            flag: 'words',
            what: `the checklist holds a to-do whose ${key} is no text`,
          });
    if ({}.polluted !== undefined)
      flags.push({ flag: 'polluted', what: 'Object.prototype.polluted' });
    return flags;
  }
  const PLAIN = new Map(); // a recording's line → what its call's conversation flags as it is
  function fieldRun([f, li, p], how) {
    const { envs } = indexOf(f);
    const lines = around(f, li);
    const told = spoiled => {
      const flags = [];
      const s = createState();
      for (const at of lines) {
        try {
          apply(s, at === li && spoiled ? spoiled : structuredClone(envs[at]));
        } catch (e) {
          threw(flags, e, at);
        }
      }
      flags.push(...saidBy(s));
      return flags;
    };
    const key = `${f}|${li}`;
    if (!PLAIN.has(key))
      PLAIN.set(key, new Set(told(null).map(x => `${x.flag}|${x.what}`)));
    const env = structuredClone(envs[li]);
    let holder = env.d;
    for (const k of p.slice(0, -1)) holder = holder[k];
    spoil(holder, p[p.length - 1], how);
    return told(env).filter(x => !PLAIN.get(key).has(`${x.flag}|${x.what}`));
  }

  return { KINDS, once, ref, seen, head, live, apply, fields, fieldRun, around };
}

// What a pane is given by the real `tail.py` for each seed from `from` up to but not
// `to` (stubs/rows24-snaps.py, in python): a Map by seed, for the walk's `snap`.
// `tail`: the helper's source, where it is not the mod's own (a test of the oracle).
// `only`: the recordings the seeds draw from, where not all.
export function snapshots(from, to, tail = null, only = FIX) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-rows24-'));
  try {
    const helper = path.join(tmp, 'tail.py');
    fs.writeFileSync(
      helper,
      tail ?? fs.readFileSync(path.join(ROOT, 'mod/tail.py'), 'utf8')
    );
    const out = path.join(tmp, 'snaps.jsonl');
    execFileSync(
      'python3',
      [
        '-I',
        fileURLToPath(new URL('./rows24-snaps.py', import.meta.url)),
        helper,
        tmp,
        out,
        String(from),
        String(to),
        ...only.map(f => path.join(ROOT, 'fixtures', f)),
      ],
      { timeout: 20000, stdio: ['ignore', 'ignore', 'pipe'] }
    );
    const snaps = new Map();
    for (const line of fs
      .readFileSync(out, 'utf8')
      .split('\n')
      .filter(Boolean)) {
      const snap = JSON.parse(line);
      snaps.set(snap.seed, snap);
    }
    return snaps;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// The store with a fault planted in it: `old` (which stands in its source once) is
// `put` there. Loaded as a module of its own, beside the mod's.
let planted = 0;
export async function storeWith(old, put) {
  const file = path.join(ROOT, 'mod/store.js');
  const source = fs.readFileSync(file, 'utf8');
  if (source.split(old).length !== 2)
    throw new Error(`not once in store.js: ${old}`);
  const { registerHooks } = await import('node:module');
  const mark = `rows24-planted-${(planted += 1)}`;
  const hooks = registerHooks({
    load(url, context, next) {
      if (!url.endsWith(`?${mark}`)) return next(url, context);
      return {
        format: 'module',
        source: source.replace(old, put),
        shortCircuit: true,
      };
    },
  });
  try {
    return await import(
      `${new URL('../../mod/store.js', import.meta.url).href}?${mark}`
    );
  } finally {
    hooks.deregister();
  }
}
