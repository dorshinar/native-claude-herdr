// A pane for the tests of the terminal's commands (test/term24-*.test.mjs): a real pane
// on the Mac stand-in (mac.mjs), its conversation "S" with a daemon that can be told to
// end, an app that opens terminals and answers as Herdr 0.1.17 does, and a far side that
// answers the reading of the program's commands (mod/builtins.py) when the test says.
// The clock is held (pane.mjs `holdClock`): `m.seconds(n)` is the pane's clock.
// What this app does NOT do, each of which the real one does: it lists a terminal in the
// tick it is asked for, its daemon answers a stop at once, a terminal ends only when a
// test empties the list, and the split is beside no pane in particular. A test of the hand-over's timing, of where
// the terminal opens or of the way back stands on term25.mjs (`world`), which is this
// pane over an app and a daemon that take their time. (25R1 and 25R2 lived here.)
// What its daemon does as bridge.py's does (pass 26: it answered a restart "ok" and
// its log said nothing, so the pane said "in a terminal" for good after its own start,
// and it answered `status` with no word of its Claude Code): a restart is told in the
// log (`spawn`), and `status` says whether its Claude Code runs (`meta.claude_pid`:
// gone after a stop, there again after a restart).
// And what the app does as it was SEEN to (pass 25's live facts; 26C3: it listed the
// terminal with `status: 'working'` from the tick of `terminal.open`, and its daemon
// answered a restart beside a terminal's Claude Code with "ok"):
//   - a terminal the app opens has NO `status` until its Claude Code's prompt is up
//     (`m.idle()`): a question of Claude Code's own before the prompt gives none either;
//   - a restart beside a terminal that has the conversation is REFUSED, in the
//     daemon's sentence, and its log says where the conversation is (bridge.py
//     `start`: `holder_of`, `elsewhere`, the `handed_off` line with the holder's pid),
//     as stubs/term25.mjs answers it.
import './register-tree.mjs';

import { onMac } from './mac.mjs';
import { holdClock, logged, looked, settled } from './pane.mjs';

await import('../../mod/main.js');
const { builtinsOf, scanned, switchedOff } =
  await import('../../mod/builtins.js');
holdClock();

// Whether a terminal's words pick the conversation up, as the daemon reads them
// (bridge.py `names_session`), a copy aside.
export const picksUp = (argv, id) =>
  Boolean(id) &&
  Array.isArray(argv) &&
  !argv.includes('--fork-session') &&
  argv.some(
    (word, i) =>
      (['--resume', '-r', '--session-id'].includes(word) &&
        argv[i + 1] === id) ||
      word === `--resume=${id}` ||
      word === `--session-id=${id}`
  );
// What a daemon answers whose start found the conversation in a terminal's Claude Code
// (bridge.py `start`, `elsewhere`).
export const elsewhere = pid =>
  `this conversation is open in a terminal (claude, pid ${pid}): quit Claude Code there, then send that again`;
const HOLDER_PID = 4009;

export const GONE = {
  ok: true,
  gone: true,
  session_id: 'S',
  handed_off: 'terminal',
};
// What builtins.py answers of a program, in short.
export const PROGRAM = {
  version: '2.1.331',
  commands: [
    {
      name: 'ship',
      aliases: [],
      kind: '',
      description:
        'Open a pull request if there is none, review it here, then watch it',
      hint: '[low|medium|high|xhigh|max] [<pr#>|<pr url>|stop|terms] [+bot ...]',
    },
    {
      name: 'doctor',
      aliases: ['checkup'],
      kind: '',
      description: 'Health-check your setup',
      hint: '',
    },
    {
      name: 'theme',
      aliases: [],
      kind: 'local-jsx',
      description: 'Change the theme',
      hint: '',
    },
    // (Names the pane has itself, by a name or another name of its own.)
    {
      name: 'config',
      aliases: ['settings'],
      kind: 'local-jsx',
      description: 'Open settings',
      hint: '[key=value]',
    },
    {
      name: 'hooks',
      aliases: [],
      kind: 'local-jsx',
      description: 'View hook configurations',
      hint: '',
    },
    {
      name: 'bug',
      aliases: ['share', 'quit'],
      kind: 'local-jsx',
      description: 'Report a bug',
      hint: '[report]',
    },
  ],
};

// The pane. `far`: what its far side answers (far.mjs); `pane`: what `realPane` takes;
// `id`: its conversation (null: none yet); `known`: the program's commands as if they
// had been read (null: not read). `app`: what the app answers to `terminal.open`
// (null, the default: nothing, as the app answers a mod: `run` is null in herdr.d.ts and
// was seen so in the app; an object: as `herdr-app do` answers a script).
export async function terminalPane(
  t,
  {
    far = {},
    pane = {},
    id = 'S',
    known = PROGRAM,
    app = null,
    start = { cwd: '/w' },
  } = {}
) {
  // (The daemon's Claude Code, and the pane its log is read by, once that stands.)
  const daemon = { runs: true, pane: null };
  const spawned = () => {
    daemon.runs = true;
    const at = daemon.pane;
    if (at)
      Promise.resolve().then(() =>
        logged(at.v, at.cx, 'b', {
          type: 'spawn',
          argv: ['--resume', id],
          cwd: '/w',
          resume: id,
        })
      );
  };
  // (Whatever a test answers a stop with: its Claude Code is gone, or going.)
  const stop = far.ops?.stop ?? GONE;
  const m = await onMac(t, {
    far: {
      daemon: 'live',
      ...far,
      ops: {
        user: { ok: true },
        restart: () => {
          // (Beside a Claude Code that has the conversation nothing is started.)
          const at = daemon.pane;
          const held = at?.terminals.some(
            term => term.state === 'live' && picksUp(term.argv, id)
          );
          if (held) {
            Promise.resolve().then(() =>
              logged(at.v, at.cx, 'b', {
                type: 'handed_off',
                to: 'terminal',
                session_id: id,
                pid: HOLDER_PID,
              })
            );
            return { ok: false, error: elsewhere(HOLDER_PID) };
          }
          spawned();
          return { ok: true };
        },
        // (A conversation the log says went to a terminal is not run by this
        // daemon: a test that writes that line says what the daemon said.)
        status: () => ({
          ok: true,
          meta: {
            session_id: id,
            claude_pid:
              daemon.runs && !daemon.pane?.v.session.handedOff ? 4242 : null,
          },
        }),
        ...far.ops,
        stop: cmd => {
          daemon.runs = false;
          return typeof stop === 'function' ? stop(cmd) : stop;
        },
      },
      bridge: {
        status: { alive: true, log: true, meta: { session_id: id }, start },
        ...far.bridge,
      },
    },
    pane,
  });
  const { v } = m;
  daemon.pane = m;
  if (id) v.session.state.session.id = id;
  globalThis.__ran = m.app = [];
  globalThis.__terminals = m.terminals = [];
  globalThis.__panes = m.panes = [];
  // The app opens the terminal: it is in its lists from then on, its Claude Code not
  // yet at its prompt, and its pane is zoomed or not as `pane.zoom` says.
  globalThis.__runs = (name, args) => {
    if (name === 'terminal.open') {
      m.terminals.push({
        address: 't9',
        state: 'live',
        argv: args.argv,
      });
      m.panes.push({ pane: 'p9', terminal: 't9', zoomed: false });
      return app;
    }
    if (name === 'pane.zoom')
      for (const p of m.panes) if (p.pane === args.pane) p.zoomed = !p.zoomed;
    return undefined;
  };
  t.after(() => {
    globalThis.__ran =
      globalThis.__terminals =
      globalThis.__panes =
      globalThis.__runs =
        undefined;
  });
  if (known) {
    const of = builtinsOf(v);
    v.session.state.session.version = known.version;
    of.commands = scanned(known);
    of.off = new Set(switchedOff(known));
    of.askedFor = known.version;
    of.known = true;
  }
  return Object.assign(m, {
    of: builtinsOf(v),
    // What the pane ran as commands of the app, by name.
    ran: name => m.app.filter(call => call[0] === name).map(call => call[1]),
    // What herdr-core was asked.
    hc: () => m.side.hc,
    // The far side's commands, in short: "status", "stop", "user /x".
    asked: () =>
      m.side.asked.map(a =>
        a.to === 'bridge' ? a.verb : a.op === 'user' ? `user ${a.text}` : a.op
      ),
    // The terminal's Claude Code is at its prompt.
    idle() {
      for (const term of m.terminals) term.status = 'idle';
    },
    // The terminal's Claude Code has ended: the app lists the terminal no more.
    ended() {
      m.terminals.length = 0;
      m.panes.length = 0;
    },
    line: () => v.error ?? m.c.error ?? null,
    looked: () => looked(v),
    // All that was started has gone as far as it can without the clock. (Not
    // `cx.settle()`: the typing waits for the terminal's prompt by the pane's clock.)
    async over() {
      for (let turn = 0; turn < 4; turn += 1) await settled();
    },
  });
}

// The far side answers the reading of the program's commands: `answer(n)` for the nth
// asking (a record: what builtins.py prints; a string: printed as it is; an Error: the
// call fails; a promise: answered when the test lets it). Notes each asking in
// `m.scans`: { args, on } (the arguments behind "scan").
export function scans(m, answer) {
  const rest = globalThis.__exec;
  m.scans = [];
  globalThis.__exec = (cmd, args, options) => {
    if (cmd !== 'python3' || args[3] !== 'scan')
      return rest(cmd, args, options);
    m.scans.push({
      args: args.slice(4),
      on: options?.on ?? null,
      flags: args.slice(0, 2),
    });
    const said = typeof answer === 'function' ? answer(m.scans.length) : answer;
    const shaped = value =>
      value instanceof Error
        ? Promise.reject(value)
        : typeof value === 'string'
          ? { code: 0, stdout: value, stderr: '' }
          : value && typeof value.code === 'number'
            ? value
            : { code: 0, stdout: JSON.stringify(value), stderr: '' };
    return Promise.resolve(said).then(shaped);
  };
}
