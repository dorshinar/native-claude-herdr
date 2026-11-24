// A far side for a test: what a slot's daemon and the bridge's one-shot commands answer,
// and what was asked of them, in order.
//   control: { <subtype>: answer | (request) => answer }   Claude Code's answers
//     (TIMEOUT: none came in time, and the wait the request was given has passed;
//     ENDED: none came because Claude Code ended, said at once; REFUSED(text, code): an
//     error answer)
//   bridge: { <verb>: answer | (args) => answer | Error }  `bridge.py <verb> …`
//     (`ensure`: what a start answers; without one, "it runs already", or how to start
//     one where the daemon is dead)
//   daemon: 'live' | 'dead' (no process: a send says so) | 'starting' (what an `ensure`
//     that answers with a start makes of a dead one: only a send that waits for the
//     socket, --wait-sock, reaches it) | 'going' (told to stop and still there: it takes
//     every caller and tells what would start or drive Claude Code to come again, as
//     bridge.py does until it shuts its door: `GOING_OPS`; its `status` says `stopping`;
//     the test makes it 'dead' when it likes)
//   The DEFAULT answers (no `bridge.status`, no `ops`) are held against the real
//   `bridge.py status`, `send.py` and `tail.py` by test/test_d26_far.py, which runs both:
//   for a daemon that is dead, one that is going, a slot that never was.
//   Every entry of `asked` and `tails` keeps the machine the call ran on (`on`), when it
//   is not this computer; a verb the bridge does not have exits 2. What a call is told
//   it has in time (`ensure --within <seconds>`) is kept beside its arguments
//   (`within`), not among them: every `ensure` is told it, whatever it asks.
//   ops: { <op>: reply | (cmd) => reply | LOST }            the daemon's own commands
//     (a reply may be a promise: the command is answered when the test lets it be).
//     Send now is the daemon's `interrupt` with send_now, asked of Claude Code and
//     answered by it: `control.interrupt`, unless `ops.interrupt` answers for the daemon.
//   A command too long for one argument comes as a file's name, as send.py takes it
//     ("@path"): read where the pane wrote it, or on Claude's machine where herdr-core
//     copied it (`files`: that machine's files, by their path there), and removed once
//     read. `byFile` lists the paths such commands came by.
//   tail: ({ offset, wait, client, gen, max? }) => [header, body] | header | Error | LOST
//     one read of the log (see `piece`), or a promise of one: a long poll the test answers
//     when it likes. Without it no read is ever answered: a loop that was started waits.
//   hc: (args) => { code, stdout, stderr }                   herdr-core's own commands
import * as fs from './fs-promises.mjs';

export const TIMEOUT = Symbol('timeout');
export const ENDED = Symbol('ended');
export const REFUSED = (error, code) => ({ refused: error, code });
// A call the app dropped: it never answers (the session's own deadline ends it).
export const LOST = Symbol('lost');

// What `ensure` answers where no daemon is there: how the pane is to start one.
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};

// What one read of the log answers: [header, body] for the lines from byte `from` on.
// `more`: what else the header says (alive: false, rewound: true, g: the log's generation).
// `n`: how many bytes the body has, which tail.py says in every header (the pane counts
// by it; without it, as an older reader's answer, by `o - from`).
export function piece(from, lines = [], more = {}) {
  const body = lines.map(line => `${typeof line === 'string' ? line : JSON.stringify(line)}\n`).join('');
  const n = Buffer.byteLength(body);
  return [{ from, o: from + n, n, alive: true, g: 1, ...more }, body];
}

// What send.py itself says where no daemon takes the command (its own words, which the
// pane shows: mod/send.py `say`), and what a daemon that is ending answers (bridge.py
// `GOING`; transport.js knows the sentence by `being put to sleep`).
export const DEAD = {
  ok: false,
  error: "the pane's helper is not running: [Errno 2] No such file or directory",
  dead: true,
};
export const GOING = {
  ok: false,
  error: 'this conversation is being put to sleep: send that again',
};
// The commands a daemon that is going tells to come again (test/test_d26_table.py holds
// the real one's whole table: "ending"); the others it answers as it does alive.
const GOING_OPS = new Set(['user', 'bash', 'cd', 'control', 'trust', 'restart', 'rewind', 'interrupt']);

// Time that went by on the far side while a call waited there: the caller's clock has
// moved on by as much (a held clock moves, a real one is read that much later from now on).
export function passes(ms) {
  if (globalThis.__held) globalThis.__held.now += ms;
  else {
    const now = Date.now;
    Date.now = () => now() + ms;
  }
}

export function farSide({
  control = {},
  bridge = {},
  daemon = 'live',
  ops = {},
  tail = null,
  hc = null,
} = {}) {
  // `tails`: the reads of the log that were asked for; `hc`: herdr-core's commands;
  // `on`: the machine each call of any kind was run on (null: this computer), in order.
  // `waits`: how long the app was told to let each read of the log run (ms).
  const far = {
    asked: [],
    tails: [],
    waits: [],
    hc: [],
    on: [],
    daemon,
    requests: 0,
    files: new Map(),
    byFile: [],
  };
  const out = value => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
  // What the bridge's own verbs answer when there is nothing to tell. A verb the bridge
  // does not have prints its usage and exits 2, as the real one does.
  const NOTHING = {
    sessions: { cwd: null, sessions: [] },
    prompts: { prompts: [] },
    files: { items: [] },
    dirs: { items: [], cwd: null },
    plugins: {},
    notes: { missing: true },
    stats: { missing: true },
    todos: { tasks: [] },
    handed: { ok: false },
    list: { slots: [] },
    version: { version: 2 },
  };
  const answer = (from, key, arg) => {
    const value = typeof from[key] === 'function' ? from[key](arg) : from[key];
    return value;
  };
  globalThis.__hc = async args => {
    far.hc.push(args);
    return (await hc?.(args)) ?? { code: 0, stdout: '{}', stderr: '' };
  };
  globalThis.__exec = async (program, args, options) => {
    // Where the call runs: without `on` it is this computer, whatever the session's is.
    const on = options?.on ?? null;
    far.on.push(on);
    const where = on === null ? {} : { on };
    const option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
    // herdr-core copies a file of this computer to Claude's machine (transport.js
    // `upload`: `hc file write --on <machine> <path there> < <file here>`): what the file
    // holds at this moment is that machine's file from here on. (Answered below, as
    // before: no word of a path, so the pane goes by the one it asked for.)
    if (program === 'sh' && String(args[1]).includes('hc file write')) {
      const held = await fs.readFile(args[5], 'utf8').catch(() => null);
      if (held !== null) far.files.set(args[4], held);
    }
    if (args.includes('-S')) {
      if (args.includes('--wait')) {
        const call = {
          offset: Number(args[5]),
          wait: Number(option('--wait')),
          client: option('--client'),
          gen: option('--gen') === null ? null : Number(option('--gen')),
          ...where,
        };
        if (option('--max') !== null) call.max = Number(option('--max'));
        far.tails.push(call);
        far.waits.push(options?.timeout ?? null);
        // Never "nothing, at offset 0": on that a loop reads from 0 again at once, for
        // ever, and nothing else in the test gets to run.
        if (!tail) return new Promise(() => {});
        const said = await tail(call);
        if (said === LOST) return new Promise(() => {});
        if (said instanceof Error) return { code: 1, stdout: '', stderr: said.message };
        const [header, body = ''] = Array.isArray(said) ? said : [said];
        return { code: 0, stdout: `${JSON.stringify(header)}\n${body}`, stderr: '' };
      }
      let cmd = null;
      if (String(args[5]).startsWith('@')) {
        const path = args[5].slice(1);
        const text =
          on === null
            ? await fs.readFile(path, 'utf8').catch(() => null)
            : (far.files.get(path) ?? null);
        if (text === null)
          return {
            code: 2,
            stdout: '{"ok": false, "error": "the command could not be read: no such file"}',
            stderr: '',
          };
        if (on === null) await fs.unlink(path).catch(() => {});
        else far.files.delete(path);
        far.byFile.push(path);
        cmd = JSON.parse(text);
      } else cmd = JSON.parse(Buffer.from(args[5], 'base64').toString());
      // (`waitSock`: how long this send waits for a daemon's socket to appear.)
      const waits = option('--wait-sock') === null ? {} : { waitSock: Number(option('--wait-sock')) };
      far.asked.push({ to: 'daemon', ...cmd, ...where, ...waits });
      // A daemon that was just started has no socket yet: only a send that waits for it
      // (--wait-sock) reaches it; any other finds nobody, as one sent a moment too early.
      if (far.daemon === 'starting' && option('--wait-sock') !== null) far.daemon = 'live';
      if (far.daemon === 'going') {
        if (GOING_OPS.has(cmd.op)) return out(GOING);
      } else if (far.daemon !== 'live') return out(DEAD);
      // What the daemon passes on to Claude Code: a request as it is, or its own Send now.
      const sendNow = cmd.op === 'interrupt' && cmd.send_now === true && !Object.hasOwn(ops, 'interrupt');
      const request = sendNow
        ? {
            subtype: 'interrupt',
            send_now: true,
            ...(cmd.message_uuid ? { message_uuid: cmd.message_uuid } : {}),
          }
        : cmd.request;
      if (cmd.op === 'control' || sendNow) {
        const said = answer(control, request?.subtype, request);
        if (said === LOST) return new Promise(() => {});
        if (said === TIMEOUT) passes((cmd.wait ?? 0) * 1000);
        // (The daemon numbers its requests to Claude Code, and names the number.)
        const request_id = `mc-1-${(far.requests += 1)}`;
        if (said === TIMEOUT || said === ENDED)
          return out({
            ok: true,
            request_id,
            response: null,
            timeout: true,
          });
        if (said?.refused)
          return out({
            ok: true,
            request_id,
            response: {
              subtype: 'error',
              error: said.refused,
              error_code: said.code,
            },
          });
        return out({
          ok: true,
          request_id,
          response: { subtype: 'success', response: said ?? {} },
        });
      }
      const reply = await answer(ops, cmd.op, cmd);
      if (reply === LOST) return new Promise(() => {});
      return out(reply ?? { ok: true });
    }
    // The bridge itself: `python3 -I -c <runner> <path> <verb> …`; before that, its install.
    if (!String(args[3] ?? '').endsWith('.py'))
      return { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
    const verb = args[4];
    const told = args.slice(5);
    const within = told.indexOf('--within');
    const given = within < 0 ? {} : { within: Number(told.splice(within, 2)[1]) };
    far.asked.push({ to: 'bridge', verb, args: told, ...given, ...where });
    if (verb === 'ensure') {
      // Without an answer of the test's own: how to start one where none is there, "it
      // runs already" where one is.
      const said =
        answer(bridge, 'ensure', args.slice(5)) ??
        (far.daemon === 'dead' ? START : { started: false, meta: {} });
      // A daemon is on its way only where the answer says how to start one (the pane
      // then starts it). Any other answer starts nothing: one that sleeps stays dead,
      // and a send to it says so. (Every `ensure` made a dead daemon a starting one,
      // whatever was answered: a message "reached" a daemon nobody had started.)
      if (far.daemon === 'dead' && said?.start) far.daemon = 'starting';
      return out(said);
    }
    // `status` as the real one says it: always what the next start is given (`start`:
    // nothing kept here), and of a daemon that is going that it is (`meta.stopping`).
    const said =
      answer(bridge, verb, args.slice(5)) ??
      (verb === 'status'
        ? {
            alive: far.daemon !== 'dead',
            meta: far.daemon === 'going' ? { stopping: true } : {},
            log: true,
            start: {},
          }
        : NOTHING[verb]);
    if (said === LOST) return new Promise(() => {});
    if (said instanceof Error)
      return { code: 1, stdout: '', stderr: said.message };
    if (said === undefined) return { code: 2, stdout: '', stderr: `bridge.py: no such command: ${verb}` };
    return out(said);
  };
  // What went to the daemon, in short: "control get_usage wait=25", "restart", "user /x".
  far.sent = () =>
    far.asked
      .filter(a => a.to === 'daemon')
      .map(a =>
        a.op === 'control'
          ? `control ${a.request?.subtype} wait=${a.wait}`
          : a.op === 'user'
            ? `user ${a.text}`
            : a.op === 'restart'
              ? `restart ${JSON.stringify({ ...a, to: undefined, op: undefined })}`
              : a.op
      );
  // (In short: without the conversation each short command is told it is for, which
  // ends every one of them: `--slot <slot>`. `far.asked` has the arguments whole.)
  const short = args => (args.at(-2) === '--slot' ? args.slice(0, -2) : args);
  far.ran = () =>
    far.asked
      .filter(a => a.to === 'bridge')
      .map(a => [a.verb, ...short(a.args)].join(' '));
  far.started = () =>
    far.asked.some(a => a.to === 'bridge' && a.verb === 'ensure');
  return far;
}
