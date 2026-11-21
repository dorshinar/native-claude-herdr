// tools/test.sh node test/daemon13-helper.test.mjs
// 8S1: one write under the state folder on Claude's machine was still code in the next
// helper call. `BOOT` (transport.js) hashes the helper's source only when it is asked,
// once for a machine and a start of the app; every call after it imported the file as it
// stood (`RUN`, and `viaCopy` for the reader), and python loaded the compiled form it
// keeps beside it (`__pycache__/…pyc`), which nothing ever hashed. Now every call reads
// the source and holds it against its name, and what it runs is a compiled form whose
// own hash the pane was told by `BOOT`, which made it from the checked source.
// Run with python itself: what is run from where is the far side's doing.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import test from 'node:test';

const MOD = new URL('../mod/', import.meta.url).pathname;
const { bridge, bridgeJson, bridgePath, tail } =
  await import('../mod/transport.js');
const SOURCES = {
  bridge: readFileSync(`${MOD}bridge.py`, 'utf8'),
  tail: readFileSync(`${MOD}tail.py`, 'utf8'),
};
const hashOf = text =>
  createHash('sha256').update(text).digest('hex').slice(0, 16);
const NOBODY = { alive: false, meta: null, log: false, start: {} };

// Claude's machine as a state folder of its own under a temporary folder (as in
// test/chain12-boot.test.mjs): herdr-core carries a file there, python runs there.
// `ran`: a file that something planted writes when it is run. `calls`: what python was
// given, call by call.
function farMachine() {
  const root = mkdtempSync(`${tmpdir()}/mc-daemon13-helper-`);
  const w = {
    state: `${root}/far-state/my-claude`,
    ran: `${root}/planted-code-ran`,
    calls: [],
    carried: 0,
    end: () => rmSync(root, { recursive: true, force: true }),
  };
  w.copy = kind => `${w.state}/${kind}_${hashOf(SOURCES[kind])}.py`;
  w.compiled = () =>
    existsSync(`${w.state}/__pycache__`)
      ? readdirSync(`${w.state}/__pycache__`).sort()
      : [];
  // What a planted file holds: it says that it ran, and has the two names the pane's
  // small programs call.
  w.planted = [
    `open(${JSON.stringify(w.ran)},'w').close()`,
    'def main(): return 0',
    "def fast_tail(a): print('{}')",
    '',
  ].join('\n');
  // A compiled form of the planted lines where python itself looks for the module's (a
  // pyc that says it was made from the source as it stands: its time and its length),
  // and in place of every compiled form that is there.
  w.plantCompiled = kind => {
    const done = spawnSync(
      'python3',
      [
        '-I',
        '-c',
        [
          'import sys,os,marshal,importlib.util,importlib._bootstrap_external as b',
          'src,text=sys.argv[1:3]',
          "code=compile(text,src,'exec')",
          'st=os.stat(src)',
          'out=importlib.util.cache_from_source(src)',
          'os.makedirs(os.path.dirname(out),exist_ok=True)',
          "open(out,'wb').write(b._code_to_timestamp_pyc(code,st.st_mtime,st.st_size))",
          'stem=os.path.basename(src)[:-3]',
          'for n in os.listdir(os.path.dirname(out)):',
          "    if n.startswith(stem) and not n.endswith('.pyc'):",
          "        open(os.path.join(os.path.dirname(out),n),'wb').write(marshal.dumps(code))",
        ].join('\n'),
        w.copy(kind),
        w.planted,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(done.status, 0, done.stderr);
  };
  globalThis.__appHome = `${root}/app`;
  globalThis.__readTextFile = async path =>
    readFileSync(`${MOD}${path.split('/').pop()}`, 'utf8');
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd === 'sh') {
      const [, target, local] = args.slice(-3);
      mkdirSync(dirname(target), { recursive: true, mode: 0o755 });
      copyFileSync(local, target);
      w.carried += 1;
      return {
        code: 0,
        stdout: JSON.stringify({ bytes: 1, path: target }),
        stderr: '',
      };
    }
    assert.ok(options?.on, 'nothing is run on this computer here');
    w.calls.push(args);
    const done = spawnSync(cmd, args, {
      env: { ...process.env, XDG_STATE_HOME: dirname(w.state) },
      encoding: 'utf8',
    });
    return { code: done.status, stdout: done.stdout, stderr: done.stderr };
  };
  return w;
}

test('a line added to the helper after it was placed is not run by the next call: the helper is brought again', async () => {
  const w = farMachine();
  try {
    const path = await bridgePath('far-d13-line');
    assert.equal(path, w.copy('bridge'));
    assert.deepEqual(
      await bridgeJson('far-d13-line', ['status', 'nobody']),
      NOBODY
    );
    const carried = w.carried;
    // One line more, under the name that promises the mod's own source: the same app,
    // which asked where the helper is long ago.
    appendFileSync(path, `\nopen(${JSON.stringify(w.ran)},'w').close()\n`);
    assert.deepEqual(
      await bridgeJson('far-d13-line', ['status', 'nobody']),
      NOBODY
    );
    assert.equal(existsSync(w.ran), false, 'the added line ran');
    // Its source alone was carried again, and stands where the changed one stood.
    assert.equal(w.carried, carried + 1);
    assert.equal(readFileSync(path, 'utf8'), SOURCES.bridge);
    // And how to start the daemon is said by the helper as the mod has it.
    const said = await bridgeJson('far-d13-line', [
      'ensure',
      'd13-line',
      '--cwd',
      w.state,
    ]);
    assert.ok(said.start.argv.includes(path), JSON.stringify(said));
    assert.equal(existsSync(w.ran), false);
  } finally {
    w.end();
  }
});

test('a helper changed before its first call is not run either', async () => {
  const w = farMachine();
  try {
    const path = await bridgePath('far-d13-first');
    appendFileSync(path, `\nopen(${JSON.stringify(w.ran)},'w').close()\n`);
    assert.deepEqual(
      await bridgeJson('far-d13-first', ['status', 'nobody']),
      NOBODY
    );
    assert.equal(existsSync(w.ran), false, 'the added line ran');
    assert.equal(readFileSync(path, 'utf8'), SOURCES.bridge);
  } finally {
    w.end();
  }
});

test('a compiled form planted beside the helper is not run, with the source as it was', async () => {
  const w = farMachine();
  try {
    await bridgePath('far-d13-compiled');
    assert.deepEqual(
      await bridgeJson('far-d13-compiled', ['status', 'nobody']),
      NOBODY
    );
    w.plantCompiled('bridge');
    assert.deepEqual(
      await bridgeJson('far-d13-compiled', ['status', 'nobody']),
      NOBODY
    );
    assert.equal(existsSync(w.ran), false, 'the planted compiled form ran');
    assert.equal(readFileSync(w.copy('bridge'), 'utf8'), SOURCES.bridge);
    // Nothing was carried for it: the compiled form is made anew from the source there.
    assert.equal(w.carried, 2);
    assert.deepEqual(
      await bridgeJson('far-d13-compiled', ['status', 'nobody']),
      NOBODY
    );
    assert.equal(existsSync(w.ran), false);
  } finally {
    w.end();
  }
});

test('the reader changed after it was placed is not run by the next read, nor a compiled form planted for it', async () => {
  const w = farMachine();
  try {
    await bridgePath('far-d13-reader');
    const read = async () =>
      (await tail('far-d13-reader', 'd13-nobody', 0)).header;
    const first = await read();
    assert.equal(first.alive, false, JSON.stringify(first));
    // (From its copy: the read carried a few lines, not the reader's source.)
    assert.ok(w.calls.at(-1)[3].length < SOURCES.tail.length / 4);
    appendFileSync(
      w.copy('tail'),
      `\nopen(${JSON.stringify(w.ran)},'w').close()\n`
    );
    assert.deepEqual(await read(), first);
    assert.equal(existsSync(w.ran), false, 'the added line ran');
    // The copy is put back without the read waiting for it.
    await bridgePath('far-d13-reader');
    assert.equal(readFileSync(w.copy('tail'), 'utf8'), SOURCES.tail);
    assert.deepEqual(await read(), first);
    assert.ok(w.calls.at(-1)[3].length < SOURCES.tail.length / 4);
    w.plantCompiled('tail');
    assert.deepEqual(await read(), first);
    assert.equal(existsSync(w.ran), false, 'the planted compiled form ran');
    await bridgePath('far-d13-reader');
    assert.deepEqual(await read(), first);
    assert.equal(existsSync(w.ran), false);
  } finally {
    w.end();
  }
});

test('the compiled forms are made once, by the call that places the helper, and python keeps none of its own', async () => {
  const w = farMachine();
  try {
    await bridgePath('far-d13-once');
    const made = w.compiled();
    assert.equal(made.length, 2, made.join(' '));
    assert.match(
      made[0],
      new RegExp(
        `^bridge_${hashOf(SOURCES.bridge)}\\.[\\w-]+\\.[0-9a-f]{16}\\.mc$`
      )
    );
    assert.match(
      made[1],
      new RegExp(`^tail_${hashOf(SOURCES.tail)}\\.[\\w-]+\\.[0-9a-f]{16}\\.mc$`)
    );
    await bridge('far-d13-once', ['status', 'nobody']);
    await tail('far-d13-once', 'd13-nobody', 0);
    // Another start of the app (another machine by name here: the same folder).
    await bridgePath('far-d13-once-next-start');
    await bridge('far-d13-once-next-start', ['status', 'nobody']);
    assert.deepEqual(w.compiled(), made);
    assert.equal(w.carried, 2);
    // Each is named after the python that made it too (the number it marks its compiled
    // forms with): another python finds none under its own name. The pane then asks
    // where the helper is again, as it does when the compiled forms are gone, and they
    // are made anew from the source that is there: nothing is carried.
    const magic = spawnSync(
      'python3',
      ['-I', '-c', 'import importlib.util as u;print(u.MAGIC_NUMBER.hex())'],
      { encoding: 'utf8' }
    ).stdout.trim();
    assert.match(magic, /^[0-9a-f]{8}$/);
    assert.ok(made.every(name => name.includes(`-${magic}.`)), made.join(' '));
    rmSync(`${w.state}/__pycache__`, { recursive: true });
    assert.deepEqual(await bridgeJson('far-d13-once', ['status', 'nobody']), NOBODY);
    assert.deepEqual(w.compiled(), made);
    assert.equal(w.carried, 2);
  } finally {
    w.end();
  }
});

// -- without python: what the pane does with an answer ------------------------------------------

const said = stdout => ({ code: 0, stdout, stderr: '' });

test('a far side that names no compiled form is still asked with every argument in its place', async () => {
  const calls = [];
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-daemon13-app-`);
  try {
    globalThis.__exec = async (_cmd, args) => {
      calls.push(args);
      return said(
        calls.length === 1
          ? '/s/my-claude/bridge_0000000000000000.py\n/s/my-claude/tail_0123456789abcdef.py\n/s/my-claude\n'
          : '{}'
      );
    };
    await bridge('far-d13-plain', ['status', 'slot']);
    const [, run] = calls;
    assert.deepEqual(
      [...run.slice(0, 2), ...run.slice(3)],
      ['-I', '-c', '/s/my-claude/bridge_0000000000000000.py', 'status', 'slot']
    );
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
  }
});

test('a helper that says it is not there as it was placed is asked for again, once', async () => {
  const calls = [];
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-daemon13-app-`);
  try {
    const where = `/s/my-claude/bridge_0000000000000000.py\n/s/my-claude/tail_0123456789abcdef.py\n/s/my-claude\n${'ab'.repeat(32)}\n${'cd'.repeat(32)}\n`;
    globalThis.__exec = async (_cmd, args) => {
      calls.push(args);
      if (/^bridge_[0-9a-f]{16},tail_[0-9a-f]{16}$/.test(String(args[3])))
        return said(where);
      return {
        code: 1,
        stdout: '',
        stderr:
          "the pane's helper is not there as it was placed: bridge_0000000000000000\n",
      };
    };
    await assert.rejects(
      () => bridge('far-d13-gone', ['status', 'slot']),
      /not there as it was placed/
    );
    const boots = calls.filter(args => /^bridge_/.test(String(args[3])));
    assert.deepEqual([calls.length, boots.length], [4, 2]);
    // What it is to run is named in the few lines python is given, by its hash.
    assert.ok(calls[1][2].includes('ab'.repeat(32)));
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
  }
});
