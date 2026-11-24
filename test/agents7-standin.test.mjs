// tools/test.sh node test/agents7-standin.test.mjs
// The stand-in's script (mod/standin.js, SCRIPT) and its end (5T2). It used to catch HUP
// and TERM, to take its fifo away before it ended: a shell takes a caught signal only
// between two commands, and one that came just as the script went to open its fifo was
// not taken until the fifo had a writer: the stand-in lived on (5 of 600 under bash, 1 of
// 600 under dash, each signalled the moment its fifo was there). Now the two signals end
// it as they end any program, and a second process, which they do not end, takes the
// fifo and the number away once the script is gone. Under a real `sh`; every stand-in
// here is started in a group of its own and ended by that group's number.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { FEED, SCRIPT } from '../mod/standin.js';

const HUP = 1;
const TERM = 15;

function scene() {
  const home = mkdtempSync(join(tmpdir(), 'mc-agents7-standin-'));
  const env = { ...process.env, XDG_STATE_HOME: home };
  const folder = join(home, 'my-claude', 'agents');
  const started = [];
  // (A real `sh` on a shared machine: room enough, the suite's own limit bounds it.)
  const until = async (what, why, ms = 20000) => {
    const end = Date.now() + ms;
    while (!what() && Date.now() < end)
      await new Promise(r => setTimeout(r, 5));
    assert.ok(what(), `timed out: ${why}`);
  };
  // A stand-in in a group of its own: { child, ended: how it ended, once it has }.
  const start = (name, ...lines) => {
    const child = spawn('sh', ['-c', SCRIPT, 'sh', name, ...lines], {
      env,
      cwd: home,
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const s = { child, out: '', ended: null, fifo: join(folder, name) };
    child.stdout.on('data', chunk => (s.out += chunk));
    child.on('exit', (code, signal) => (s.ended = { code, signal }));
    started.push(child.pid);
    return s;
  };
  const feed = (name, ...lines) =>
    spawnSync('sh', ['-c', FEED, 'sh', name, ...lines], {
      env,
      timeout: 15000,
    });
  // True while a process of that stand-in's group runs.
  const lives = pid => running(pid);
  const over = () => {
    for (const pid of started)
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        // Gone, as it should be.
      }
    rmSync(home, { recursive: true, force: true });
  };
  return { home, env, folder, until, start, feed, lives, over };
}

// True while a process of that group RUNS. One that has ended and waits to be collected
// (state Z) is no process of it any more: it holds no file, takes no signal, and the
// stand-in's script promises nothing about who collects it. Its parent is whoever collects
// orphans above the test: init at once; a pane's daemon (a subreaper: the suite run from a
// conversation in a pane) at its next look, up to two seconds later. `kill(-pid, 0)` says
// "there" for those two seconds, and twenty-four stand-ins then take 48 s.
// Linux says a process's group and state in /proc; elsewhere `ps` does.
function running(group) {
  try {
    process.kill(-group, 0);
  } catch {
    return false;
  }
  let rows;
  try {
    rows = readdirSync('/proc')
      .filter(name => /^\d+$/.test(name))
      .map(name => {
        try {
          const stat = readFileSync(`/proc/${name}/stat`, 'utf8');
          // "pid (name) state parent group …": the name may hold blanks and brackets.
          const [state, , pgrp] = stat
            .slice(stat.lastIndexOf(')') + 2)
            .split(' ');
          return { group: Number(pgrp), state };
        } catch {
          return null; // gone between the two looks
        }
      });
    if (!rows.some(Boolean)) throw new Error('no /proc here');
  } catch {
    rows = execFileSync('ps', ['-A', '-o', 'pgid=,stat='], { encoding: 'utf8' })
      .split('\n')
      .map(line => line.trim().split(/\s+/))
      .map(([pgid, state]) => ({ group: Number(pgid), state: state ?? '' }));
  }
  return rows.some(r => r && r.group === group && !r.state.startsWith('Z'));
}

// The signals a process catches, as a set of numbers. Linux says it in /proc; elsewhere
// `ps` does (a mask in hex).
function caught(pid) {
  let mask;
  try {
    mask = /^SigCgt:\s*([0-9a-f]+)/m.exec(
      readFileSync(`/proc/${pid}/status`, 'utf8')
    )[1];
  } catch {
    mask = execFileSync('ps', ['-o', 'caught=', '-p', String(pid)], {
      encoding: 'utf8',
    }).trim();
  }
  const bits = BigInt(`0x${mask}`);
  return n => Boolean((bits >> BigInt(n - 1)) & 1n);
}

test('25A5: a process that has ended and is not collected yet is no process of the group; one that runs is, and so is one that was stopped', async () => {
  // A parent that collects nothing, and its child in a group of its own: the child ends
  // at once (a zombie for as long as the parent lives), or sleeps.
  const parent = how =>
    spawn(
      'python3',
      [
        '-c',
        [
          'import os, sys, time',
          'pid = os.fork()',
          'if pid == 0:',
          '    os.setpgid(0, 0)',
          `    ${how}`,
          '    os._exit(0)',
          'print(pid, flush=True)',
          'time.sleep(20)',
        ].join('\n'),
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
  const pidOf = async child => {
    let out = '';
    child.stdout.on('data', chunk => (out += chunk));
    const end = Date.now() + 10000;
    while (!out.includes('\n') && Date.now() < end)
      await new Promise(r => setTimeout(r, 5));
    assert.match(out, /^\d+\n$/);
    return Number(out);
  };
  const stateOf = pid => {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      return stat.slice(stat.lastIndexOf(')') + 2)[0];
    } catch {
      return null;
    }
  };
  const ended = parent('pass');
  const sleeps = parent('time.sleep(20)');
  try {
    const gone = await pidOf(ended);
    const there = await pidOf(sleeps);
    const end = Date.now() + 10000;
    while (existsSync('/proc/self/stat') && stateOf(gone) !== 'Z' && Date.now() < end)
      await new Promise(r => setTimeout(r, 5));
    // (The system still knows the group: what the test asked before.)
    assert.doesNotThrow(() => process.kill(-gone, 0));
    assert.equal(running(gone), false, 'an ended process counted as running');
    assert.equal(running(there), true, 'a sleeping process not counted');
    process.kill(there, 'SIGSTOP');
    assert.equal(running(there), true, 'a stopped process not counted');
    process.kill(there, 'SIGKILL');
    // Ended by KILL, its parent collects nothing: a zombie again.
    const until = Date.now() + 10000;
    while (running(there) && Date.now() < until)
      await new Promise(r => setTimeout(r, 5));
    assert.equal(running(there), false);
    assert.equal(running(2 ** 22 + 12345), false, 'a group that is not there');
  } finally {
    ended.kill('SIGKILL');
    sleeps.kill('SIGKILL');
  }
});

test('5T2: the script catches neither HUP nor TERM: they end it as they end any program, wherever it stands', async () => {
  const s = scene();
  try {
    const a = s.start('p1');
    await s.until(() => existsSync(a.fifo), 'the fifo was not made');
    // (It is in its first read by now: what it catches from here on is what it catches.)
    await s.until(() => a.out.includes('Nothing runs here.'), 'not started');
    const catches = caught(a.child.pid);
    assert.equal(catches(HUP), false, 'HUP is caught: it can be lost');
    assert.equal(catches(TERM), false, 'TERM is caught: it can be lost');
    a.child.kill('SIGTERM');
    await s.until(() => a.ended, 'TERM did not end it');
    assert.deepEqual(a.ended, { code: null, signal: 'SIGTERM' });
  } finally {
    s.over();
  }
});

test('5T2: stand-ins signalled the moment their fifo is there, and just after a line was fed (between two reads), all end', async () => {
  const s = scene();
  try {
    for (let n = 0; n < 24; n += 1) {
      const name = `p${n}`;
      const a = s.start(name);
      // (No waiting between the looks: the signal is to come while the script is on
      // its way to its read.)
      const end = Date.now() + 20000;
      while (!existsSync(a.fifo) && Date.now() < end)
        await new Promise(r => setImmediate(r));
      assert.ok(existsSync(a.fifo), 'the fifo was not made');
      if (n % 3 === 2) {
        assert.equal(s.feed(name, `t fed ${n}`).status, 0);
      }
      a.child.kill(n % 2 ? 'SIGHUP' : 'SIGTERM');
      await s.until(
        () => a.ended,
        `stand-in ${n} lived on after its signal`,
        5000
      );
      await s.until(
        () => !s.lives(a.child.pid),
        `a process of stand-in ${n} stayed`,
        5000
      );
    }
    await s.until(
      () => readdirSync(s.folder).length === 0,
      `left behind: ${readdirSync(s.folder)}`
    );
  } finally {
    s.over();
  }
});

test('5T2: whatever ends the script, its fifo and its number go a moment later and no process of it stays: HUP, TERM, and a KILL of the script alone', async () => {
  const s = scene();
  try {
    for (const [name, signal] of [
      ['p1', 'SIGHUP'],
      ['p2', 'SIGTERM'],
      ['p3', 'SIGKILL'],
    ]) {
      const a = s.start(name);
      await s.until(() => existsSync(a.fifo), 'the fifo was not made');
      assert.equal(
        Number(readFileSync(`${a.fifo}.pid`, 'utf8')),
        a.child.pid,
        "the number is the script's own"
      );
      assert.equal(s.feed(name, 't it lives').status, 0);
      await s.until(() => a.out.includes('it lives'), 'not fed');
      a.child.kill(signal);
      await s.until(() => a.ended, `${signal} did not end it`);
      await s.until(
        () => !existsSync(a.fifo) && !existsSync(`${a.fifo}.pid`),
        `after ${signal} its fifo or its number stayed`
      );
      await s.until(() => !s.lives(a.child.pid), 'a process of it stayed');
      assert.equal(s.feed(name, 't to nobody').status, 3);
    }
    assert.deepEqual(readdirSync(s.folder), []);
  } finally {
    s.over();
  }
});

test('5T2: `hc kill` sends HUP to every process of the terminal: the one that tidies up is not ended by it, nor by the TERM that follows', async () => {
  const s = scene();
  try {
    const a = s.start('p1');
    await s.until(() => existsSync(a.fifo), 'the fifo was not made');
    process.kill(-a.child.pid, 'SIGHUP');
    process.kill(-a.child.pid, 'SIGTERM');
    await s.until(() => a.ended, 'it did not end');
    await s.until(
      () => !existsSync(a.fifo) && !existsSync(`${a.fifo}.pid`),
      'the fifo or the number stayed: what tidies up was ended with the script'
    );
    await s.until(() => !s.lives(a.child.pid), 'a process of it stayed');
  } finally {
    s.over();
  }
});

test('5T2: ended in its first moments, before its fifo is there, a stand-in leaves neither fifo nor number nor process', async () => {
  const s = scene();
  try {
    for (let n = 0; n < 12; n += 1) {
      const a = s.start(`p${n}`);
      // At another moment of its start each time: from at once to some 30 ms in.
      await new Promise(r => setTimeout(r, n * 3));
      a.child.kill(n % 2 ? 'SIGHUP' : 'SIGTERM');
      await s.until(() => a.ended, 'it did not end');
      await s.until(() => !s.lives(a.child.pid), 'a process of it stayed');
      await s.until(
        () => !existsSync(a.fifo) && !existsSync(`${a.fifo}.pid`),
        'its fifo or its number stayed'
      );
    }
    // (The name of the pipe by which its end is known may stay, where the signal came
    // in the instant it was made: see the next test.)
    const left = existsSync(s.folder) ? readdirSync(s.folder) : [];
    assert.deepEqual(
      left.filter(name => !name.endsWith('.end')),
      []
    );
  } finally {
    s.over();
  }
});

test("5T2: the name of an ended stand-in's pipe that was left behind is removed by the next stand-in to start, once it is a day old; one just made is another's, and stays", async () => {
  const s = scene();
  try {
    mkdirSync(s.folder, { recursive: true });
    const old = join(s.folder, 'p8.end');
    const fresh = join(s.folder, 'p9.end');
    const plain = join(s.folder, 'p7.end');
    execFileSync('mkfifo', [old, fresh]);
    const days = n => new Date(Date.now() - n * 86400000);
    utimesSync(old, days(2), days(2));
    // (Only a fifo of that name is one of these.)
    writeFileSync(plain, 'kept\n');
    utimesSync(plain, days(2), days(2));
    const a = s.start('p1');
    await s.until(() => existsSync(a.fifo), 'the fifo was not made');
    await s.until(() => !existsSync(old), 'the old name stayed');
    assert.ok(existsSync(fresh), 'a name just made was removed');
    assert.ok(existsSync(plain));
    // Its own is gone as soon as it has started.
    await s.until(() => !existsSync(`${a.fifo}.end`), 'its own name stayed');
    assert.equal(s.feed('p1', 't still fed').status, 0);
    await s.until(() => a.out.includes('still fed'), 'not fed');
  } finally {
    s.over();
  }
});

test('a stand-in that cannot make its fifo ends with 1, and no process of it stays', async () => {
  const s = scene();
  try {
    // A folder where its fifo is to be: not taken away, and no fifo made over it.
    mkdirSync(join(s.folder, 'p1', 'kept'), { recursive: true });
    const a = s.start('p1');
    await s.until(() => a.ended, 'it went on without a fifo');
    assert.deepEqual(a.ended, { code: 1, signal: null });
    await s.until(() => !s.lives(a.child.pid), 'a process of it stayed');
    assert.deepEqual(readdirSync(s.folder), ['p1']);
    assert.equal(a.out.includes('Nothing runs here.'), false);
  } finally {
    s.over();
  }
});

test("the feed looks for the fifo and then writes: a stand-in that ends in between leaves no plain file of its name with the lines in it, and the feed answers 3", async () => {
  const s = scene();
  try {
    mkdirSync(s.folder, { recursive: true });
    const fifo = join(s.folder, 'p1');
    execFileSync('mkfifo', [fifo]);
    writeFileSync(`${fifo}.pid`, `${process.pid}\n`);
    // The feed reads the number with `cat`: one of the test's own, first on its PATH,
    // takes the fifo away at that moment, as a stand-in that ends just then does.
    const bin = join(s.home, 'bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'cat'),
      '#!/bin/sh\nmv "${1%.pid}" "${1%.pid}.was"\nexec /bin/cat "$@"\n',
      { mode: 0o755 }
    );
    const told = spawnSync('sh', ['-c', FEED, 'sh', 'p1', 't nobody hears'], {
      env: { ...s.env, PATH: `${bin}:${process.env.PATH}` },
      timeout: 15000,
    });
    assert.equal(existsSync(`${fifo}.was`), true, 'the fifo was not taken away');
    assert.equal(existsSync(fifo), false, 'a plain file of its name stayed');
    assert.equal(told.status, 3);
  } finally {
    s.over();
  }
});

test('a feed whose write fails while the fifo is there (it may not write to it) answers what the shell said of it: neither "told" nor "no fifo"', async () => {
  const s = scene();
  try {
    mkdirSync(s.folder, { recursive: true });
    const fifo = join(s.folder, 'p1');
    execFileSync('mkfifo', ['-m', '400', fifo]);
    writeFileSync(`${fifo}.pid`, `${process.pid}\n`);
    const told = s.feed('p1', 't not written');
    assert.equal(told.error, undefined);
    assert.notEqual(told.status, 0);
    assert.notEqual(told.status, 3);
    assert.equal(existsSync(fifo), true);
  } finally {
    s.over();
  }
});

test("the script itself is its terminal's first process throughout: it is the one that changes folder, and the one its number names", async t => {
  if (!existsSync('/proc/self/cwd')) return t.skip('no /proc here');
  const s = scene();
  try {
    const a = s.start('p1');
    await s.until(() => existsSync(a.fifo), 'the fifo was not made');
    const into = realpathSync(mkdtempSync(join(s.home, 'folder-')));
    assert.equal(s.feed('p1', `d ${into}`, 't moved').status, 0);
    await s.until(() => a.out.includes('moved'), 'not fed');
    // Herdr reads a terminal's folder from the first process of the terminal (seen on
    // 0.1.16: `hc get`, "foreground"): a folder changed in a child of it is not shown.
    assert.equal(readlinkSync(`/proc/${a.child.pid}/cwd`), into);
    assert.equal(Number(readFileSync(`${a.fifo}.pid`, 'utf8')), a.child.pid);
  } finally {
    s.over();
  }
});
