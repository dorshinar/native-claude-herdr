// tools/test.sh node test/agents8-feed.test.mjs
// What tells a stand-in its lines (mod/standin.js, FEED), under real shells (5A7):
// - a stand-in that is ended in its first moments leaves the name of its pipe behind
//   ("<pane>.end"), and where its pane closed with it no stand-in of that name starts
//   again to remove it: the next stand-in to start did, a day later or more. The feed
//   takes such names away once they are a minute old, whatever stand-in it speaks to;
// - where the number beside a fifo names no process that lives, the write gets a second:
//   the `sleep 1` that counted it lived on after the feed had answered.
// Under `sh`, and under dash, bash and busybox each where this machine has it (a feed
// that hangs under one of them would stop every status line there). Every process
// started here has a time limit of its own and is in a group that is ended by its
// number when the file is done. The script that runs as the stand-in is as it was (its
// make is not raised for this).
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { FEED, SCRIPT } from '../mod/standin.js';

// Every group of processes started here, ended at the latest when the file is done: a
// test that fails or is cut short leaves none.
const groups = [];
const homes = [];
const endAll = () => {
  for (const pid of groups.splice(0))
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      // Gone, as it should be.
    }
  for (const home of homes.splice(0))
    rmSync(home, { recursive: true, force: true });
};
after(endAll);
process.on('exit', endAll);

// The shells a feed may run under: [name, argv before `-c`]. `sh` is whatever this
// machine calls so; bash is run by the name `sh`, as a machine whose `sh` is bash runs it.
const where = name => {
  const found = spawnSync('sh', ['-c', `command -v ${name}`], {
    encoding: 'utf8',
    timeout: 10000,
  });
  return found.status === 0 ? found.stdout.trim() : null;
};
const links = mkdtempSync(join(tmpdir(), 'mc-agents8-feed-sh-'));
homes.push(links);
const SHELLS = [['sh', ['sh']]];
if (where('dash')) SHELLS.push(['dash', ['dash']]);
if (where('bash')) {
  symlinkSync(where('bash'), join(links, 'sh'));
  SHELLS.push(['bash as sh', [join(links, 'sh')]]);
}
if (where('busybox')) SHELLS.push(['busybox sh', ['busybox', 'sh']]);

function scene(shell) {
  const home = mkdtempSync(join(tmpdir(), 'mc-agents8-feed-'));
  homes.push(home);
  const env = { ...process.env, XDG_STATE_HOME: home };
  const folder = join(home, 'my-claude', 'agents');
  const until = async (what, why, ms = 15000) => {
    const end = Date.now() + ms;
    while (!what() && Date.now() < end)
      await new Promise(r => setTimeout(r, 5));
    assert.ok(what(), `timed out: ${why}`);
  };
  // A stand-in in a group of its own: { child, out, fifo }.
  const start = (name, ...lines) => {
    const child = spawn('sh', ['-c', SCRIPT, 'sh', name, ...lines], {
      env,
      cwd: home,
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    groups.push(child.pid);
    const s = { child, out: '', fifo: join(folder, name) };
    child.stdout.on('data', chunk => (s.out += chunk));
    return s;
  };
  const [program, ...first] = shell;
  const argv = (name, lines) => [...first, '-c', FEED, 'sh', name, ...lines];
  const feed = (name, ...lines) =>
    spawnSync(program, argv(name, lines), { env, timeout: 15000 });
  // The feed in a group of its own, so that what it leaves running can be asked after:
  // { code: its answer (null: it was ended, after ten seconds), at, left(): true while a
  // process of its group lives }.
  const feeding = (name, ...lines) =>
    new Promise(resolve => {
      const child = spawn(program, argv(name, lines), {
        env,
        detached: true,
        stdio: 'ignore',
      });
      groups.push(child.pid);
      const limit = setTimeout(() => {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // Gone.
        }
      }, 10000);
      child.on('exit', code => {
        clearTimeout(limit);
        resolve({
          code,
          at: Date.now(),
          left: () => {
            try {
              process.kill(-child.pid, 0);
              return true;
            } catch {
              return false;
            }
          },
        });
      });
    });
  const minutes = n => new Date(Date.now() - n * 60000);
  // The name a stand-in ended in its first moments leaves: a fifo, made `age` minutes ago.
  const leftover = (name, age) => {
    mkdirSync(folder, { recursive: true });
    const path = join(folder, `${name}.end`);
    execFileSync('mkfifo', [path], { timeout: 10000 });
    utimesSync(path, minutes(age), minutes(age));
    return path;
  };
  return { home, env, folder, until, start, feed, feeding, leftover, minutes };
}

// A number no process has: one that just ended.
const deadPid = () => spawnSync('true', { timeout: 10000 }).pid;

for (const [shell, argv] of SHELLS) {
  test(`5A7 (${shell}): the name a stand-in left behind when it was ended in its first moments is taken away by the next lines told to any stand-in there, once it is a minute old`, async () => {
    const s = scene(argv);
    const a = s.start('p1');
    await s.until(() => existsSync(a.fifo), 'the fifo was not made');
    await s.until(() => !existsSync(`${a.fifo}.end`), 'its own name stayed');
    const old = s.leftover('p8', 3);
    // One just made is a stand-in's that is starting at this moment: it stays.
    const fresh = s.leftover('p9', 0);
    // Only a fifo of that name is one of these.
    const plain = join(s.folder, 'p7.end');
    writeFileSync(plain, 'kept\n');
    utimesSync(plain, s.minutes(3), s.minutes(3));
    assert.equal(s.feed('p1', 't first').status, 0);
    assert.equal(existsSync(old), false, 'the old name stayed');
    assert.ok(existsSync(fresh), 'a name just made was removed');
    assert.ok(existsSync(plain), 'a plain file was removed');
    await s.until(() => a.out.includes('first'), 'not fed');
    // The stand-in's own fifo and number are as they were, and it is fed again.
    assert.ok(existsSync(a.fifo) && existsSync(`${a.fifo}.pid`));
    assert.equal(s.feed('p1', 't second').status, 0);
    await s.until(() => a.out.includes('second'), 'not fed again');
  });

  test(`5A7 (${shell}): lines for a stand-in that is not there take such a name away all the same, and answer 3`, () => {
    const s = scene(argv);
    const old = s.leftover('p8', 3);
    assert.equal(s.feed('p1', 't nobody').status, 3);
    assert.equal(existsSync(old), false, 'the old name stayed');
  });

  test(`5A7 (${shell}): a write that is given its second and taken within it leaves nothing running behind the answer`, async () => {
    const s = scene(argv);
    const a = s.start('p1');
    await s.until(() => existsSync(a.fifo), 'the fifo was not made');
    await s.until(() => a.out.includes('Nothing runs here.'), 'not started');
    // The number beside the fifo names no process that lives (a machine that hides its
    // processes from this shell): the stand-in lives all the same and takes the lines.
    writeFileSync(`${a.fifo}.pid`, `${deadPid()}\n`);
    const began = Date.now();
    const fed = await s.feeding('p1', 't heard');
    assert.equal(fed.code, 0);
    assert.ok(fed.at - began < 900, `answered after ${fed.at - began} ms`);
    await s.until(() => a.out.includes('heard'), 'not fed');
    // (The `sleep 1` that counted the second lived on for the rest of it.)
    await s.until(() => !fed.left(), 'a process of the feed stayed', 5000);
    const stayed = Date.now() - fed.at;
    assert.ok(
      stayed < 500,
      `a process of the feed lived ${stayed} ms after its answer`
    );
  });

  test(`5A7 (${shell}): thirty such writes in a row are each taken, and each answers 0`, async () => {
    const s = scene(argv);
    const a = s.start('p1');
    await s.until(() => existsSync(a.fifo), 'the fifo was not made');
    await s.until(() => a.out.includes('Nothing runs here.'), 'not started');
    writeFileSync(`${a.fifo}.pid`, `${deadPid()}\n`);
    for (let n = 0; n < 30; n += 1)
      assert.equal(s.feed('p1', `t line ${n}.`).status, 0, `line ${n}`);
    await s.until(() => a.out.includes('line 29.'), 'the last was not heard');
    for (let n = 0; n < 30; n += 1)
      assert.ok(a.out.includes(`line ${n}.`), `line ${n} was not heard`);
  });

  test(`5A7 (${shell}): a write that nobody takes is still given up after its second, with 3, and leaves nothing running either`, async () => {
    const s = scene(argv);
    // A fifo a stand-in left when it was ended outright, with its number: no reader.
    mkdirSync(s.folder, { recursive: true });
    const fifo = join(s.folder, 'p1');
    execFileSync('mkfifo', [fifo], { timeout: 10000 });
    writeFileSync(`${fifo}.pid`, `${deadPid()}\n`);
    const began = Date.now();
    const fed = await s.feeding('p1', 't nobody hears');
    assert.equal(fed.code, 3);
    assert.ok(fed.at - began >= 900, `given up after ${fed.at - began} ms`);
    assert.ok(fed.at - began < 5000, `given up after ${fed.at - began} ms`);
    await s.until(() => !fed.left(), 'a process of the feed stayed', 5000);
  });
}
