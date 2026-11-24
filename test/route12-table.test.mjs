// tools/test.sh node test/route12-table.test.mjs
// 7H1: what the pane does with a command where no Claude Code runs, as one table: every
// command the pane sends (down) by how the conversation stands (across), one word a cell.
// Each cell is held twice: by what is asked of the far side when the command is sent as
// the pane's own callers send it, and by the word the table itself answers.
// (6D6, 6D9, 6Q5, 6Q6 and 7C4 were each one cell of it; the cases of
// test/daemon11-wake, rewind11-wake and mention11-starts that said one cell are here.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';

import { allClosed } from './stubs/ends.mjs';
import { farSide } from './stubs/far.mjs';
import { settled } from './stubs/pane.mjs';

const { Session, route, ROUTES } = await import('../mod/transport.js');
const { apply } = await import('../mod/store.js');

// How a conversation stands, for a command that is about to be sent:
//   there     a daemon answers that takes commands as they are (this build's, or an
//             older one that is at work)
//   old       a daemon of an earlier build whose Claude Code does not run, left as it was
//   none      no daemon: the conversation sleeps
//   gone      a daemon that ends under the command (it says so, and is gone)
// and each of them with the conversation in a terminal ("+T"; for `gone`: it ended for
// one, which the pane learns under the command).
const STATES = [
  'there',
  'there+T',
  'old',
  'old+T',
  'none',
  'none+T',
  'gone',
  'gone+T',
];

// The words:
//   send     as it is: whatever answers is the answer, "nobody there" too
//   replace  this build's daemon first, then the command
//   wake     a start of the conversation, then the command
//   back     the conversation is taken back from its terminal, then the command
//   fresh    a start on a new conversation, then the command
//   hold     a daemon that starts no Claude Code by itself, then the command, which
//            starts it
//   refuse   a line that says where the conversation is
//   again    a line that asks for the same again (it went to a terminal under the command)
// A daemon that is started starts Claude Code on the conversation: a command that asks
// for that and nothing else is done by it ("!" behind the command's name below), and is
// not sent on.
const OWN = 'send send replace back wake back wake again';
const STARTS = 'send send replace send wake refuse wake refuse';
const NEEDS = 'send send send send wake refuse wake refuse';
// 7C4b. /resume of another conversation and /fork: the daemon that is started for them
// leaves the start to them (`ensure --hold`). They were rows of
// 'send send replace replace wake wake wake wake': Claude Code was started on the
// conversation the slot had, and ended a moment later for the other one, or the copy.
const ELSE = 'send send hold hold hold hold hold hold';
// …and "Go back" in the conversation alone, which was a row of STARTS: started whole,
// and ended at once to be started cut.
const BACK = 'send send hold send hold refuse hold refuse';
// 7C4. A new conversation was a row of ELSE: the conversation the slot had was started
// first (its history read back, whoever else had it open stopped), and ended a moment
// later for the new one: Claude Code started twice. It needs nothing of that one.
// /resume, /fork and "Go back" do (the daemon looks the other one up, copies this one,
// finds the message in it), and a daemon started on a new conversation has forgotten
// it: theirs is a daemon started without starting Claude Code (ELSE, BACK).
const NEW = 'send send fresh fresh fresh fresh fresh fresh';
const ASKS = 'send send send send wake send wake send';
const NEVER = 'send send send send send send send send';

// Every command the pane sends, as its caller sends it: [the daemon's op, the row, how].
const COMMANDS = {
  // Enter in the box (composer.js `send`)
  message: [
    'user',
    OWN,
    s => s.user({ text: 'hi', takeBack: true, person: true }),
  ],
  // a command of Claude Code's, sent as typed (main.js `say`)
  // (Under an older daemon it went to that one, which started Claude Code by its own
  // rules: 6D9's cell for a message that is not the box's own. Chosen with 7H1.)
  said: ['user', STARTS, s => s.user({ text: '/compact', person: true })],
  'a "!" line': ['bash', STARTS, s => s.line('!ls').sent],
  '/restart!': [
    'restart',
    STARTS,
    s => s.restart({ resume: true, reason: 'restart' }),
  ],
  '/restart with another model': [
    'restart',
    STARTS,
    s => s.restart({ resume: true, reason: 'restart', model: 'haiku' }),
  ],
  // the button under a conversation that does not run (main.js `stoppedNote`)
  'Wake!': ['restart', OWN, s => s.wakeHere()],
  '/clear!': [
    'restart',
    NEW,
    s => s.restart({ resume: false, reason: 'clear' }),
  ],
  '/worktree': [
    'restart',
    NEW,
    s => s.restart({ resume: false, worktree: true, reason: 'worktree' }),
  ],
  '/resume <other>': [
    'restart',
    ELSE,
    s => s.restart({ resume: 'abc', reason: 'resume' }),
  ],
  '/fork': [
    'restart',
    ELSE,
    s => s.restart({ resume: true, fork: true, reason: 'fork' }),
  ],
  'Go back': [
    'rewind',
    BACK,
    s =>
      s.send(
        {
          op: 'rewind',
          uuid: 'u',
          code: false,
          conversation: true,
          fork: false,
        },
        90000
      ),
  ],
  // (Claude Code puts the files back: one is started for that, and then the cut one.)
  'Go back, the files too': [
    'rewind',
    STARTS,
    s =>
      s.send(
        {
          op: 'rewind',
          uuid: 'u',
          code: true,
          conversation: true,
          fork: false,
        },
        90000
      ),
  ],
  'Fork from here': [
    'rewind',
    BACK,
    s =>
      s.send(
        {
          op: 'rewind',
          uuid: 'u',
          code: false,
          conversation: true,
          fork: true,
        },
        90000
      ),
  ],
  'Go back, the files only': [
    'rewind',
    NEEDS,
    s =>
      s.send(
        {
          op: 'rewind',
          uuid: 'u',
          code: true,
          conversation: false,
          fork: false,
        },
        90000
      ),
  ],
  'which files would go back': [
    'rewind',
    NEVER,
    s => s.send({ op: 'rewind', uuid: 'u', dry: true }, 45000),
  ],
  'Trust this folder': [
    'trust',
    STARTS,
    s => s.send({ op: 'trust', cwd: '/w' }, 60000),
  ],
  '/cd': [
    'cd',
    NEEDS,
    s => s.send({ op: 'cd', path: '/x', trusted: null }, 45000),
  ],
  '/add-dir': [
    'adddir',
    NEEDS,
    s => s.send({ op: 'adddir', path: '/x' }, 30000),
  ],
  // a mode, a model, a question on the side: the person asked for the thing itself
  'a mode': [
    'control',
    ASKS,
    s =>
      s.ask(
        { subtype: 'set_permission_mode', mode: 'plan' },
        { wait: 15, wake: true }
      ),
  ],
  // what a sheet shows by itself
  'a question of a sheet': [
    'control',
    NEVER,
    s => s.ask({ subtype: 'get_context_usage' }),
  ],
  'Send now': ['interrupt', NEVER, s => s.sendNow('u')],
  Stop: ['interrupt', NEVER, s => s.interrupt()],
  'an answer to a card': [
    'respond',
    NEVER,
    s => s.respond('r1', { behavior: 'allow' }),
  ],
  'does it answer': ['status', NEVER, s => s.thawed()],
  'nobody looks': [
    'detach',
    NEVER,
    s => s.send({ op: 'detach' }, 2000),
  ],
  '/exit': [
    'stop',
    NEVER,
    s => s.send({ op: 'stop' }, 30000),
  ],
  // (`handOff`, without what it does about the answer)
  '/terminal': [
    'stop',
    NEVER,
    s => s.send({ op: 'stop', wait: true, handoff: 'terminal' }, 30000),
  ],
};

const ASLEEP = {
  started: false,
  stale: true,
  asleep: true,
  meta: { state: 'exited' },
};
const START = {
  start: { argv: ['python3', 'bridge.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
const GOING = {
  ok: false,
  error: 'this conversation is being put to sleep: send that again',
};

// A session whose conversation stands so, and its far side. Claude Code ran and has
// ended in every one of them (the button is under it).
async function standing(state, op) {
  const [daemon, terminal] = state.split('+');
  const slot = () => ({
    alive: far.daemon !== 'dead',
    log: true,
    meta: daemon === 'gone' && terminal ? { handed_off: 'terminal' } : {},
  });
  const bridge = {
    there: { status: slot },
    old: {
      status: slot,
      ensure: args => (args.includes('--wake') ? START : ASLEEP),
    },
    none: { status: slot, ensure: START },
    gone: { status: slot, ensure: START },
  }[daemon];
  let told = 0;
  // (It says that it is ending, once, and is gone a moment later.)
  const ending = () => {
    if ((told += 1) > 1) return { ok: true };
    far.daemon = 'dead';
    return GOING;
  };
  const far = farSide({
    daemon: daemon === 'none' ? 'dead' : 'live',
    bridge,
    ops: daemon === 'gone' ? { [op]: ending } : {},
  });
  // (A row of the table: the session of the row before is over.)
  allClosed();
  const s = new Session({ slot: 't', cwd: '/w' });
  for (const d of [
    { type: 'bridge' },
    { type: 'spawn', argv: ['-p'] },
    { type: 'exit', code: 0 },
  ])
    apply(s.state, { k: 'b', t: 1, d });
  s.link = daemon === 'none' ? 'stopped' : 'live';
  if (daemon === 'old') await s.ensure();
  assert.equal(s.unwoken, daemon === 'old');
  if (terminal && daemon !== 'gone') s.wentToTerminal();
  far.asked.length = 0;
  return { far, s };
}

// What was asked of the far side, in order: the bridge's short commands with their
// flags, the daemon's ops ("…": that send waited for the daemon's socket).
const asked = far =>
  far.asked.map(a =>
    a.to === 'bridge'
      ? [
          a.verb,
          ...a.args.filter(arg => arg.startsWith('--') && arg !== '--cwd'),
        ].join(' ')
      : `${a.op}${a.waitSock ? '…' : ''}`
  );

// One command sent where the conversation stands so: what was asked, and what came of it.
async function sent(state, op, send) {
  const { far, s } = await standing(state, op);
  // What the command is, as `send` was handed it: [cmd, how].
  let handed = null;
  const real = s.send.bind(s);
  s.send = (cmd, timeout, how) => {
    handed = [cmd, how ?? {}];
    return real(cmd, timeout, how);
  };
  let came = null;
  send(s).then(
    value => (came = { value }),
    error => (came = { error: String(error?.message ?? error) })
  );
  // (The pane's clock: a daemon that ends is waited for.)
  for (let round = 0; round < 8 && !came; round += 1) {
    await settled();
    if (!came) s.tick(Date.now() + 2000);
  }
  assert.ok(came, 'it came to an end');
  return {
    asked: asked(far),
    runs: far.hc.filter(args => args[0] === 'run').length,
    came,
    handed,
    s,
  };
}

// What a word asks of the far side for the daemon's op `op`, where the conversation
// stands so. `does`: a daemon that is started has done what the command asks. `knows`:
// the pane knows that nobody is there (its reading of the log sleeps), and asks nobody.
function asks(word, state, op, does, knows) {
  const [daemon] = state.split('+');
  // What was asked before the pane knew that nobody is there.
  const first = knows
    ? []
    : { there: [], old: [], none: [op], gone: [op, 'status', op] }[daemon];
  const start = flags => [`ensure --wake${flags}`, ...(does ? [] : [`${op}…`])];
  switch (word) {
    case 'send':
    case 'refuse':
    case 'again':
      return first.length ? first : [op];
    case 'replace':
    case 'wake':
    case 'back':
      return [...first, ...start('')];
    case 'fresh':
      return [...first, ...start(' --fresh')];
    case 'hold':
      return [...first, ...start(' --hold')];
    default:
      throw new Error(`no such word: ${word}`);
  }
}

for (const [at, state] of STATES.entries())
  test(`where the conversation stands "${state}": what each command asks of the far side`, async () => {
    for (const [name, [op, row, send]] of Object.entries(COMMANDS)) {
      const word = row.split(' ')[at];
      // (Only what would start Claude Code is told that the daemon is ending.)
      if (
        state.startsWith('gone') &&
        !['user', 'bash', 'restart', 'rewind', 'trust'].includes(op)
      )
        continue;
      const got = await sent(state, op, send);
      const where = `${name}, ${state}: ${word}`;
      // (The button is the one thing that goes by what the pane itself knows.)
      const knows = name === 'Wake!' && got.s.link !== 'live';
      const expected = asks(word, state, op, name.endsWith('!'), knows);
      assert.deepEqual(got.asked, expected, where);
      // The table's own word for it. (A daemon that ends under the command: asked
      // again once it is gone.)
      const [daemon, terminal] = state.split('+');
      const stands = {
        unwoken: daemon === 'old',
        handedOff: Boolean(terminal),
        dead: daemon === 'none' || daemon === 'gone',
        ended: daemon === 'gone',
      };
      if (!knows) assert.equal(route(...got.handed, stands), word, where);
      const starts = ['replace', 'wake', 'back', 'fresh', 'hold'].includes(word);
      assert.equal(got.runs, starts ? 1 : 0, `${where}: daemons started`);
      if (word === 'refuse')
        assert.match(got.came.error, /is in a terminal: a message here/, where);
      else if (word === 'again')
        assert.match(
          got.came.error,
          /just went to a terminal: send that again/,
          where
        );
      else if (starts) assert.equal(got.came.error, undefined, where);
      // His own word takes the conversation back; nothing else does.
      if (state.endsWith('+T') && !starts)
        assert.equal(got.s.handedOff, true, `${where}: still in its terminal`);
      if (word === 'back')
        assert.equal(got.s.handedOff, false, `${where}: taken back`);
      // The older daemon is gone once another was started in its place: the next
      // command goes to the one that is there. What starts nothing leaves it.
      if (state.startsWith('old'))
        assert.equal(got.s.unwoken, !starts, `${where}: the older daemon`);
    }
  });

test('the button under a conversation nobody reads starts it, and sends nothing', async () => {
  for (const state of ['none', 'none+T']) {
    const got = await sent(state, 'restart', s => s.wakeHere());
    assert.deepEqual(
      [got.asked, got.runs, got.s.handedOff],
      [['ensure --wake'], 1, false],
      state
    );
  }
  // A daemon that is there after all (another pane woke the conversation) is read on: it
  // is not told to start Claude Code again.
  const far = farSide({
    bridge: { ensure: { started: false, meta: { state: 'running' } } },
  });
  allClosed();
  const s = new Session({ slot: 't', cwd: '/w' });
  s.link = 'stopped';
  await s.wakeHere();
  assert.deepEqual(asked(far), ['ensure --wake']);
});

// -- the table against the pane's callers and against the daemon ----------------------------------

// The daemon's own commands (bridge.py `Daemon.handle`), and those it will not take while
// it ends because they would start Claude Code (`STARTING`; a message says the same by
// its own door).
const daemon = JSON.parse(
  execFileSync(
    'python3',
    [
      '-c',
      `import inspect, json, re, sys
sys.path.insert(0, sys.argv[1])
import bridge
print(json.dumps({"ops": sorted(set(re.findall(r'op == "([a-z_]+)"', inspect.getsource(bridge.Daemon.handle)))), "starting": sorted(bridge.STARTING + ("user",))}))`,
      new URL('../mod/', import.meta.url).pathname,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  )
);

test('every command the daemon takes, and every one the pane sends, has its row', () => {
  const rows = Object.keys(ROUTES).sort();
  assert.deepEqual(rows, daemon.ops);
  // What the pane's code sends: `op: '<name>'` wherever it stands in mod/.
  const sends = new Set();
  const mod = new URL('../mod/', import.meta.url);
  for (const name of fs.readdirSync(mod).filter(name => name.endsWith('.js')))
    for (const found of fs.readFileSync(new URL(name, mod), 'utf8').matchAll(/\bop: '([a-z_]+)'/g))
      sends.add(found[1]);
  assert.deepEqual([...sends].sort(), rows);
  // …and every row is tried above, as the pane sends it.
  assert.deepEqual([...new Set(Object.values(COMMANDS).map(([op]) => op))].sort(), rows);
  // A command nobody gave a row starts nothing.
  for (const at of [{ unwoken: true }, { dead: true }, { dead: true, handedOff: true }])
    assert.equal(route({ op: 'something new' }, {}, at), 'send');
});

test('what starts Claude Code for the daemon has this build’s daemon put in place first: one list on both sides', () => {
  // A command starts Claude Code at the person's word where the table has an older
  // daemon replaced for it.
  const starting = new Set();
  const old = STATES.indexOf('old');
  for (const [op, row] of Object.values(COMMANDS))
    if (row.split(' ')[old] !== 'send') starting.add(op);
  assert.deepEqual([...starting].sort(), daemon.starting);
});

test('7C4 a start that was under way already is no start on a new conversation: the /clear is sent to it', async () => {
  const far = farSide({ daemon: 'dead', bridge: { ensure: START } });
  // The pane's own start, asked plainly (its loop connects), and not answered yet.
  const exec = globalThis.__exec;
  let answer = null;
  const held = new Promise(resolve => (answer = resolve));
  globalThis.__exec = async (program, args, options) => {
    if (args[4] === 'ensure') await held;
    return exec(program, args, options);
  };
  const s = new Session({ slot: 't', cwd: '/w' });
  const plain = s.ensure();
  const cleared = s.restart({ resume: false, reason: 'clear' });
  await settled();
  answer();
  await Promise.all([plain, cleared]);
  // (That daemon started Claude Code on the conversation the slot had.)
  assert.deepEqual(asked(far), ['restart', 'ensure', 'restart…']);
});
