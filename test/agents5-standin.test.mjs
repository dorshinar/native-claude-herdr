// mod/standin.js, pass 4: a split with nothing in it (4A6), and a stand-in that was ended
// outright (4A5). The feed runs under a real `sh`. (The script in a terminal of its own,
// with the keyboard's signals: test/test_standin_pty.py.)
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  FEED,
  SCRIPT,
  atItsEnd,
  takesBlock,
  withStandIn,
  withoutBlock,
} from '../mod/standin.js';

const MOD = 'my-claude';
const hex = n => n.toString(16).padStart(2, '0').repeat(16);
const TAB = `tb${hex(1)}`;
const NATIVE = `p${hex(1)}`;
const SHELL = `p${hex(2)}`;
const SPLIT = `s${hex(9)}`;
const OWN = `p${hex(0xee)}`;

// A tab of a native pane and a column beside it: `inside` is what the column holds.
const doc = inside => ({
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
              { type: 'block', id: NATIVE, content: { mod: MOD } },
              { type: 'column', id: SPLIT, children: inside },
            ],
          },
        },
      ],
    },
  ],
});
const shell = () => ({ type: 'block', id: SHELL, content: { terminal: 't2' } });
const standIn = () => ({
  type: 'block',
  id: OWN,
  content: { terminal: 't9' },
  size: { px: 0 },
  max: 0,
});

// 4A6
test('a split with nothing in it is of no make this code knows: no block is written into its tab', () => {
  assert.ok(withStandIn(doc([shell()]), TAB, 't9', OWN));
  assert.equal(takesBlock(doc([shell()]), TAB), true);
  assert.equal(withStandIn(doc([]), TAB, 't9', OWN), null);
  assert.equal(takesBlock(doc([]), TAB), false);
  // Deeper too.
  const deep = doc([{ type: 'row', id: `s${hex(8)}`, children: [] }, shell()]);
  assert.equal(withStandIn(deep, TAB, 't9', OWN), null);
});

// 4A6
test('a block is not taken out where that leaves its split, or its tab, with nothing in it', () => {
  // The app moved the block into the column, beside the shell: out it comes.
  assert.deepEqual(
    withoutBlock(doc([shell(), standIn()]), OWN),
    doc([shell()])
  );
  // Alone in the column: what would be written is a split with no children, which
  // tools/standin-clean.py refuses to write too.
  assert.equal(withoutBlock(doc([standIn()]), OWN), null);
  // Alone in its tab (the native pane left it): a tab with no pane is not written either.
  const alone = doc([]);
  alone.spaces[0].tabs[0].root.children = [standIn()];
  assert.equal(withoutBlock(alone, OWN), null);
  // And so it is not moved from there.
  assert.equal(atItsEnd(doc([standIn()]), TAB, 't9', NATIVE), null);
});

// The script and the feed, each run with a state folder of its own.
function scene() {
  const home = mkdtempSync(join(tmpdir(), 'mc-agents5-standin-'));
  const env = { ...process.env, XDG_STATE_HOME: home };
  const folder = join(home, 'my-claude', 'agents');
  // (A real `sh` on a shared machine: room enough, the suite's own limit bounds it.)
  const until = async (what, why, ms = 20000) => {
    const end = Date.now() + ms;
    while (!what() && Date.now() < end)
      await new Promise(r => setTimeout(r, 20));
    assert.ok(what(), `timed out: ${why}`);
  };
  const feed = (name, ...lines) =>
    spawnSync('sh', ['-c', FEED, 'sh', name, ...lines], { env, timeout: 15000 });
  return { home, env, folder, until, feed };
}

// 4A5
test('a stand-in that was ended outright leaves its fifo behind: the feed says so at once, and writes to nobody', async () => {
  const { home, env, folder, until, feed } = scene();
  const fifo = join(folder, 'p1');
  // (In a group of its own: what ends it here ends every process of it.)
  const child = spawn('sh', ['-c', SCRIPT, 'sh', 'p1'], {
    env,
    cwd: home,
    detached: true,
  });
  let out = '';
  child.stdout.on('data', chunk => (out += chunk));
  try {
    await until(() => existsSync(fifo), 'the fifo was not made');
    // It lives: its number is written beside the fifo, and it is fed.
    assert.equal(Number(readFileSync(`${fifo}.pid`, 'utf8')), child.pid);
    assert.equal(feed('p1', 't told while it lives').status, 0);
    await until(() => out.includes('told while it lives'), 'not fed');
    // No signal it could answer: its machine went down under it, and under the
    // process that tidies up after it (which a KILL of the script alone leaves).
    process.kill(-child.pid, 'SIGKILL');
    await new Promise(r => child.on('exit', r));
    assert.ok(existsSync(fifo), 'nothing tidied up');
    const began = Date.now();
    const told = feed('p1', 's state=working:app=claude-code');
    assert.equal(told.error, undefined, 'the feed waited for a reader');
    assert.equal(told.status, 3);
    assert.ok(Date.now() - began < 2000);
  } finally {
    child.kill('SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});

// 4A5
test('a stand-in of an earlier build wrote no number: it is fed as before; and one that ends takes its number with it', async () => {
  const { home, env, folder, until, feed } = scene();
  const fifo = join(folder, 'p1');
  const child = spawn('sh', ['-c', SCRIPT, 'sh', 'p1'], { env, cwd: home });
  let out = '';
  child.stdout.on('data', chunk => (out += chunk));
  let ended = false;
  child.on('exit', () => (ended = true));
  try {
    await until(() => existsSync(fifo), 'the fifo was not made');
    rmSync(`${fifo}.pid`);
    assert.equal(feed('p1', 't no number beside it').status, 0);
    await until(() => out.includes('no number beside it'), 'not fed');
    child.kill('SIGTERM');
    await until(() => ended, 'it did not end');
    // (A moment after it ended: the tidying up is a second process's.)
    await until(() => !existsSync(fifo), 'its fifo stayed');
    // A number that names no process, and no fifo: nothing is left to take for one.
    const second = spawn('sh', ['-c', SCRIPT, 'sh', 'p2'], { env, cwd: home });
    let gone = false;
    second.on('exit', () => (gone = true));
    try {
      await until(() => existsSync(join(folder, 'p2')), 'no second fifo');
      second.kill('SIGHUP');
      await until(() => gone, 'the second did not end');
      await until(() => !existsSync(join(folder, 'p2')), 'its fifo stayed');
      await until(
        () => !existsSync(join(folder, 'p2.pid')),
        'its number goes with it'
      );
    } finally {
      second.kill('SIGKILL');
    }
  } finally {
    child.kill('SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});
