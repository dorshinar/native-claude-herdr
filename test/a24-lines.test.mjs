// tools/test.sh node test/a24-lines.test.mjs
// 24A41, 24A42: the lines a stand-in is told (mod/standin.js `linesFor`).
// - 24A41: the folder is told as it is named, to the character, or not at all. Its
//   blanks were folded like a title's (two spaces, a no-break space, U+3000, a blank
//   at its end, a tab: one space each, or none) and the stand-in's `cd` failed with
//   nothing said: Herdr showed the folder before. A folder that a line cannot carry
//   (a line break in its name) or that is longer than a thousand characters is not
//   told: cut or folded it names another folder.
// - 24A42: the title's cut at 80 never leaves half a character (a lone surrogate).
// The folder under real shells too (`sh`, and dash, bash as `sh`, busybox where this
// machine has them): the stand-in's own script, told by the feed, is asked where it
// is. Every process started here has a time limit and is ended by its number.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { FEED, SCRIPT, linesFor } from '../mod/standin.js';

const u = (...points) => String.fromCodePoint(...points);
const NAMES = {
  'two spaces': 'my  project',
  'a no-break space': `my${u(0xa0)}project`,
  'U+3000': `${u(0x8cc7, 0x6599, 0x3000, 0x6848)}`,
  'a blank at its end': 'work ',
  'a blank at its start': ' work',
  'a tab': 'a\tb',
  quotes: `it's "so" $(id) \`x\` $HOME \\`,
  'a line of the stand-in': 's state=blocked:app=claude-code',
  'a character of two halves': `a${u(0x1f600)}b`,
};
const told = cwd => linesFor({ status: 'idle', title: 'T', cwd });
const wellFormed = text => !/\p{Surrogate}/u.test(text);

// -- the pure half -----------------------------------------------------------------------

for (const [what, name] of Object.entries(NAMES))
  test(`24A41: a folder with ${what} in its name is told to the character`, () => {
    const cwd = `/work/${name}/repo`;
    assert.deepEqual(told(cwd), [
      's state=idle:app=claude-code',
      't T',
      `d ${cwd}`,
    ]);
  });

test('24A41: a folder that a line cannot carry, or that is too long to tell whole, is not told: never another folder', () => {
  const two = ['s state=idle:app=claude-code', 't T'];
  assert.deepEqual(told('/work/a\nb'), two, 'a line break');
  assert.deepEqual(told('/work\ns state=blocked:app=claude-code'), two);
  assert.deepEqual(told('/work/a\0b'), two, 'a NUL');
  assert.deepEqual(told(`/${'d'.repeat(1000)}`), two, 'a thousand and one');
  assert.deepEqual(told(`/${'d'.repeat(999)}`).length, 3, 'a thousand');
  // (As before: one that is no path from the root, or no text.)
  assert.deepEqual(told('relative'), two);
  assert.deepEqual(told({ toString: () => '/etc' }), two);
  assert.deepEqual(told(null), two);
});

test('24A41: the title is one line still: its blanks and line breaks fold to one space, and it is cut at 80', () => {
  const [, title] = linesFor({
    status: 'idle',
    title: `  a  b\n\ns state=blocked${u(0xa0)}c\t`,
  });
  assert.equal(title, 't a b s state=blocked c');
  assert.equal(
    linesFor({ status: 'idle', title: 'A'.repeat(200) })[1].length,
    82
  );
});

test('24A42: the cut at 80 never leaves half a character', () => {
  const face = u(0x1f600);
  for (let lead = 70; lead <= 81; lead += 1) {
    const [, title] = linesFor({
      status: 'idle',
      title: `${'a'.repeat(lead)}${face.repeat(8)}`,
    });
    assert.ok(
      wellFormed(title),
      `${lead} letters before: ${JSON.stringify(title)}`
    );
    assert.ok(title.length <= 82, `${lead}: ${title.length}`);
    assert.ok(
      title.length >= 81,
      `${lead}: no more is cut than half a character's room`
    );
  }
  // A title of such characters alone, and one that ends on the 80th.
  const [, all] = linesFor({ status: 'idle', title: face.repeat(100) });
  assert.equal(all, `t ${face.repeat(40)}`);
  const [, ends] = linesFor({
    status: 'idle',
    title: `${'a'.repeat(78)}${face}`,
  });
  assert.equal(ends, `t ${'a'.repeat(78)}${face}`);
});

// -- under real shells -------------------------------------------------------------------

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
const links = mkdtempSync(join(tmpdir(), 'mc-a24-lines-sh-'));
homes.push(links);
const SHELLS = [['sh', ['sh']]];
if (where('dash')) SHELLS.push(['dash', ['dash']]);
if (where('bash')) {
  symlinkSync(where('bash'), join(links, 'sh'));
  SHELLS.push(['bash as sh', [join(links, 'sh')]]);
}
if (where('busybox')) SHELLS.push(['busybox sh', ['busybox', 'sh']]);

const NAME = `p${'cd'.repeat(16)}`;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Where a process is (Linux: this machine's tests; elsewhere the shells are not asked).
const folderOf = pid => {
  try {
    return readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    return null;
  }
};
async function until(holds, ms = 3000) {
  for (let waited = 0; waited < ms; waited += 20) {
    if (holds()) return true;
    await sleep(20);
  }
  return holds();
}

for (const [shell, argv] of SHELLS)
  test(
    `24A41 under ${shell}: the stand-in is in the folder it was told, whatever blanks and quotes its name has; a folder with a line break in its name leaves it where it was`,
    { skip: !existsSync('/proc/self/cwd'), timeout: 60000 },
    async () => {
      const home = mkdtempSync(join(tmpdir(), 'mc-a24-lines-'));
      homes.push(home);
      const env = { ...process.env, XDG_STATE_HOME: home };
      const fifo = join(home, 'my-claude', 'agents', NAME);
      const dirs = Object.fromEntries(
        Object.entries(NAMES).map(([what, name]) => [
          what,
          join(home, 'dirs', name, 'repo'),
        ])
      );
      for (const dir of Object.values(dirs))
        mkdirSync(dir, { recursive: true });
      const broken = join(home, 'dirs', 'a\nb');
      mkdirSync(broken, { recursive: true });
      const first = join(home, 'dirs');
      const child = spawn(
        argv[0],
        [...argv.slice(1), '-c', SCRIPT, 'sh', NAME, ...told(first)],
        { detached: true, env, cwd: home, stdio: 'ignore' }
      );
      groups.push(child.pid);
      assert.ok(
        await until(() => existsSync(fifo)),
        'the test: its fifo is there'
      );
      assert.ok(
        await until(() => folderOf(child.pid) === first),
        'started in its folder'
      );
      const feed = lines =>
        spawnSync(
          argv[0],
          [...argv.slice(1), '-c', FEED, 'sh', NAME, ...lines],
          {
            env,
            timeout: 10000,
          }
        ).status;
      for (const [what, dir] of Object.entries(dirs)) {
        assert.equal(feed(told(dir)), 0, what);
        assert.ok(
          await until(() => folderOf(child.pid) === dir),
          `${what}: it is in ${JSON.stringify(folderOf(child.pid))}, told ${JSON.stringify(dir)}`
        );
      }
      // What a line cannot carry is not told: it stays, and lives.
      const last = folderOf(child.pid);
      assert.equal(feed(told(broken)), 0);
      await sleep(200);
      assert.equal(folderOf(child.pid), last);
      assert.equal(child.exitCode, null, 'the stand-in lives');
    }
  );
