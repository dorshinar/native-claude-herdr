// mod/standin.js: one test for each of its lines that could be broken with every other
// test still green (its rows in tools/reviews/mutations-pass3.tsv, 3Y2). Each was seen to
// fail with its line broken. The script and the feed run under a real `sh`.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { FEED, SCRIPT, traded, withStandIn } from '../mod/standin.js';

const MOD = 'my-claude';
const hex = n => n.toString(16).padStart(2, '0').repeat(16);
const TAB = `tb${hex(1)}`;
const NATIVE = `p${hex(1)}`;
const OTHER = `p${hex(2)}`;
const OWN = `p${hex(0xee)}`;
const THEIRS = `p${hex(0xed)}`;

// A tab of two native panes, each half of it, and this pane's stand-in (terminal t9).
const doc = () =>
  withStandIn(
    {
      spaces: [
        {
          id: `sp${hex(1)}`,
          tabs: [
            {
              id: TAB,
              root: {
                type: 'row',
                id: TAB,
                children: [
                  {
                    type: 'block',
                    id: NATIVE,
                    content: { mod: MOD },
                    size: { weight: 0.5 },
                  },
                  {
                    type: 'block',
                    id: OTHER,
                    content: { mod: MOD },
                    size: { weight: 0.5 },
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    TAB,
    't9',
    OWN
  );
const kids = d => d.spaces[0].tabs[0].root.children;
// pane.swap as the app does it: the size stays with the place, the rest goes with the block.
const swap = (d, a, b) => {
  const all = kids(d);
  const [i, j] = [a, b].map(id => all.findIndex(c => c.id === id));
  const place = n => (all[n].size === undefined ? {} : { size: all[n].size });
  const rest = n => {
    const { size: _size, ...other } = all[n];
    return other;
  };
  [all[i], all[j]] = [
    { ...rest(j), ...place(i) },
    { ...rest(i), ...place(j) },
  ];
  return d;
};
const theirBlock = () => ({
  type: 'block',
  id: THEIRS,
  content: { terminal: 't8' },
  size: { px: 0 },
  max: 0,
});

// N07
test("another stand-in's block of no room is no pane that lost its room, in the list of stand-ins or not", () => {
  const d = swap(doc(), NATIVE, OWN);
  assert.deepEqual(traded(d, TAB, 't9'), { standIn: OWN, other: NATIVE });
  // The other pane's stand-in, which the app's list of terminals does not have yet (a
  // pane of another window made it): the pane that lost its room is still known.
  kids(d).push(theirBlock());
  assert.deepEqual(traded(d, TAB, 't9', []), { standIn: OWN, other: NATIVE });
});

// N18
test('a stand-in in its own place trades with nobody, whoever else has no room', () => {
  const d = doc();
  kids(d).push(theirBlock());
  // The other pane traded places with its own stand-in: that is theirs to put right.
  swap(d, OTHER, THEIRS);
  assert.deepEqual(
    kids(d).map(c => [c.id, c.size]),
    [
      [NATIVE, { weight: 0.5 }],
      [THEIRS, { weight: 0.5 }],
      [OWN, { px: 0 }],
      [OTHER, { px: 0 }],
    ]
  );
  assert.equal(traded(d, TAB, 't9', ['t8']), null);
  assert.deepEqual(traded(d, TAB, 't8', ['t9']), {
    standIn: THEIRS,
    other: OTHER,
  });
});

// The script and the feed, each run with a state folder of its own.
function scene() {
  const home = mkdtempSync(join(tmpdir(), 'mc-agents4-standin-'));
  const env = { ...process.env, XDG_STATE_HOME: home };
  const folder = join(home, 'my-claude', 'agents');
  // (A real `sh` on a shared machine: room enough, the suite's own limit bounds it.)
  const until = async (what, why, ms = 20000) => {
    const end = Date.now() + ms;
    while (!what() && Date.now() < end)
      await new Promise(r => setTimeout(r, 20));
    assert.ok(what(), `timed out: ${why}`);
  };
  return { home, env, folder, until };
}

// N10, N23
test('the feed says nothing where there is no fifo, and answers 3 (which the pane reads)', () => {
  const { home, env, folder } = scene();
  try {
    const feed = name =>
      spawnSync('sh', ['-c', FEED, 'sh', name, 's state=working'], { env });
    assert.equal(feed('p-none').status, 3);
    assert.ok(!existsSync(join(folder, 'p-none')));
    // A plain file where the fifo was: nobody reads it, and nothing is written into it.
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'p-file'), 'kept\n');
    assert.equal(feed('p-file').status, 3);
    assert.equal(readFileSync(join(folder, 'p-file'), 'utf8'), 'kept\n');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// N12
test("the stand-in's fifo is its owner's alone, whatever the umask", async () => {
  const { home, env, folder, until } = scene();
  const child = spawn('sh', ['-c', `umask 000\n${SCRIPT}`, 'sh', 'p1'], {
    env,
    cwd: home,
    stdio: 'ignore',
  });
  try {
    const fifo = join(folder, 'p1');
    await until(() => existsSync(fifo), 'the fifo was not made');
    assert.equal(statSync(fifo).mode & 0o777, 0o600);
  } finally {
    child.kill('SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});

// N22
test('a plain file in place of its fifo ends the stand-in: it is not read as one', async () => {
  const { home, env, folder, until } = scene();
  const fifo = join(folder, 'p1');
  const child = spawn('sh', ['-c', SCRIPT, 'sh', 'p1'], { env, cwd: home });
  let out = '';
  child.stdout.on('data', chunk => (out += chunk));
  let ended = null;
  child.on('exit', code => (ended = { code }));
  let writer = null;
  try {
    await until(() => existsSync(fifo), 'the fifo was not made');
    // Someone feeds it and keeps the fifo open: the script is reading.
    writer = spawn(
      'sh',
      ['-c', 'exec 3>"$1"; echo "t held open" >&3; read gone', 'sh', fifo],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    await until(() => out.includes('held open'), 'the script did not read');
    rmSync(fifo);
    writeFileSync(fifo, 't from a plain file\n');
    writer.stdin.end('\n');
    await until(() => ended, 'the script went on without its fifo');
    assert.deepEqual(ended, { code: 0 });
    assert.ok(!out.includes('from a plain file'), out);
  } finally {
    writer?.kill('SIGKILL');
    child.kill('SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});
