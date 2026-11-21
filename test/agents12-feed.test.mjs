// tools/test.sh node test/agents12-feed.test.mjs
// 7A6: what tells a stand-in its lines (mod/standin.js, FEED) writes to a fifo whose
// reader reads it to the end and opens it anew. A feed that opened it in that moment
// writes to nobody: the shell died of PIPE (141) and its lines were unsaid, in a few of
// a hundred pairs of feeds at once. Under real shells: `sh`, and dash, bash as `sh` and
// busybox where this machine has them. Every process started here has a time limit of
// its own and is ended by its number when the file is done; the stand-in's script is
// as it was (its make is not raised for this).
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { FEED, SCRIPT } from '../mod/standin.js';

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

const where = name => {
  const found = spawnSync('sh', ['-c', `command -v ${name}`], {
    encoding: 'utf8',
    timeout: 10000,
  });
  return found.status === 0 ? found.stdout.trim() : null;
};
const links = mkdtempSync(join(tmpdir(), 'mc-agents12-feed-sh-'));
homes.push(links);
const SHELLS = [['sh', ['sh']]];
if (where('dash')) SHELLS.push(['dash', ['dash']]);
if (where('bash')) {
  symlinkSync(where('bash'), join(links, 'sh'));
  SHELLS.push(['bash as sh', [join(links, 'sh')]]);
}
if (where('busybox')) SHELLS.push(['busybox sh', ['busybox', 'sh']]);

const NAME = `p${'ab'.repeat(16)}`;
function scene() {
  const home = mkdtempSync(join(tmpdir(), 'mc-agents12-feed-'));
  homes.push(home);
  const folder = join(home, 'my-claude', 'agents');
  mkdirSync(folder, { recursive: true });
  return {
    env: { ...process.env, XDG_STATE_HOME: home },
    folder,
    fifo: join(folder, NAME),
  };
}
const started = (argv, options) => {
  const child = spawn(argv[0], argv.slice(1), { detached: true, ...options });
  groups.push(child.pid);
  return child;
};
const ended = child =>
  new Promise(resolve =>
    child.once('exit', (code, signal) => resolve({ code, signal }))
  );

for (const [shell, argv] of SHELLS) {
  // The moment itself, without waiting for chance: a reader that opens the fifo and
  // closes it at once, reading nothing, and opens it anew a little later. The lines are
  // more than a pipe holds, so the first write cannot end before the reader has gone.
  test(`7A6 under ${shell}: a feed whose reader went as it wrote does not die of PIPE: it writes again when the fifo is open anew, and answers 0`, async () => {
    const { env, fifo } = scene();
    execFileSync('mkfifo', ['-m', '600', fifo], { timeout: 10000 });
    const out = `${fifo}.heard`;
    const reader = started(
      [
        'sh',
        '-c',
        'exec 3< "$1"; exec 3<&-; sleep 0.3; exec cat "$1" > "$2"',
        'sh',
        fifo,
        out,
      ],
      { stdio: 'ignore' }
    );
    const read = ended(reader); // (asked for now: it may end before the feed has answered)
    // (The number beside the fifo names a process that lives: the plain write.)
    writeFileSync(`${fifo}.pid`, `${reader.pid}\n`);
    const lines = Array.from(
      { length: 100 },
      (_, n) => `t ${String(n).padStart(3, '0')} ${'x'.repeat(990)}`
    );
    const feed = started([...argv, '-c', FEED, 'sh', NAME, ...lines], {
      env,
      stdio: 'ignore',
    });
    const limit = setTimeout(() => feed.kill('SIGKILL'), 15000);
    const answer = await ended(feed);
    clearTimeout(limit);
    assert.deepEqual(answer, { code: 0, signal: null });
    await read;
    assert.deepEqual(
      readFileSync(out, 'utf8').split('\n').filter(Boolean),
      lines,
      'every line, once'
    );
  });

  test(`7A6 under ${shell}: sixty pairs of feeds at once for one stand-in: each answers 0 within its time`, async () => {
    const { env, fifo } = scene();
    const standIn = started(
      ['sh', '-c', SCRIPT, 'sh', NAME, 's state=idle:app=claude-code'],
      { env, stdio: 'ignore' }
    );
    const until = Date.now() + 10000;
    while (
      spawnSync('test', ['-p', fifo], { timeout: 5000 }).status !== 0 &&
      Date.now() < until
    )
      await new Promise(resolve => setTimeout(resolve, 10));
    const one = line => {
      const feed = started([...argv, '-c', FEED, 'sh', NAME, line], {
        env,
        stdio: 'ignore',
      });
      const limit = setTimeout(() => feed.kill('SIGKILL'), 10000);
      return ended(feed).finally(() => clearTimeout(limit));
    };
    const answers = [];
    for (let n = 0; n < 60; n += 1)
      answers.push(...(await Promise.all([one(`t a${n}`), one(`t b${n}`)])));
    assert.deepEqual(
      answers.filter(a => a.code !== 0),
      [],
      'none died of PIPE, none ran out of time'
    );
    process.kill(-standIn.pid, 'SIGTERM');
  });
}
