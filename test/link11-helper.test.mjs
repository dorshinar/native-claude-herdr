// tools/test.sh node test/link11-helper.test.mjs
// How the pane's helper (bridge.py) and the log reader (tail.py) get to Claude's machine
// (transport.js `bridgePath`). They went packed into one argument of a command, and Linux
// refuses an argument of 131,072 bytes ("Argument list too long"): the helper was at
// 115,052. Now a source goes as a file (written here, carried by herdr-core where Claude's
// machine is another one), and the small program that puts it in place (`BOOT`) takes
// only what holds the hash its name promises: a copy that was dropped, cut, or whose
// writing broke leaves no `bridge_<hash>.py` behind.
// Run with python itself: what is put where is the far side's doing.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import test from 'node:test';

const MOD = new URL('../mod/', import.meta.url).pathname;
const TAIL = readFileSync(`${MOD}tail.py`, 'utf8');
const SEND = readFileSync(`${MOD}send.py`, 'utf8');
const ONE_ARGUMENT = 131072; // what Linux lets one argument hold

// A helper far longer than today's, of text that does not pack small: 400,000 characters
// (a third more than bridge.py), which packed is over twice what one argument holds.
const LONG = (() => {
  const lines = ['def main():', '    return 0', 'NOTE = "héllo"'];
  for (let n = 0; lines.join('\n').length < 400000; n += 1)
    lines.push(`# ${createHash('sha256').update(String(n)).digest('hex')}`);
  return `${lines.join('\n')}\n`;
})();
const hashOf = text =>
  createHash('sha256').update(text).digest('hex').slice(0, 16);

const { bridgePath } = await import('../mod/transport.js');

// Two machines under one temporary folder: this computer (its app's home, its state
// folder) and Claude's (its state folder). `carry(target, local, n)`: what herdr-core
// does with the n-th file it is given to copy (by default: it copies it).
// `python(args, on)`: how python is run there (by default: as it is).
function world({ source = LONG, carry = null, python = null } = {}) {
  const root = mkdtempSync(`${tmpdir()}/mc-link11-helper-`);
  const w = {
    root,
    here: `${root}/here-state/my-claude`,
    far: `${root}/far-state/my-claude`,
    app: `${root}/app`,
    calls: [],
    carried: 0,
    end: () => rmSync(root, { recursive: true, force: true }),
  };
  globalThis.__appHome = w.app;
  globalThis.__readTextFile = async path =>
    path.endsWith('/bridge.py') ? source : TAIL;
  const copy = (target, local) => {
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(local, target);
    return {
      code: 0,
      stdout: JSON.stringify({ bytes: statSync(target).size, path: target }),
      stderr: '',
    };
  };
  globalThis.__exec = async (cmd, args, options) => {
    const on = options?.on ?? null;
    w.calls.push({ cmd, args, on });
    if (cmd === 'sh') {
      // `hc file write --json --on MACHINE TARGET < LOCAL`
      assert.match(args[1], /hc file write/);
      const [machine, target, local] = args.slice(-3);
      assert.ok(machine, 'herdr-core carries a file only to another machine');
      w.carried += 1;
      return carry
        ? carry(target, local, w.carried, copy)
        : copy(target, local);
    }
    const env = {
      ...process.env,
      XDG_STATE_HOME: dirname(on === null ? w.here : w.far),
    };
    const done = python
      ? python(args, env)
      : spawnSync(cmd, args, { env, encoding: 'utf8' });
    // (The app's `exec` rejects where the program could not be started: an argument too
    // long for the system is that.)
    if (done.error) throw done.error;
    return { code: done.status, stdout: done.stdout, stderr: done.stderr };
  };
  return w;
}
const files = folder => (existsSync(folder) ? readdirSync(folder).sort() : []);
const helpers = folder =>
  files(folder).filter(name => name.startsWith('bridge_'));
// Everything one call carried in its arguments, in bytes.
const carriedBy = call =>
  call.args.reduce((sum, arg) => sum + Buffer.byteLength(arg), 0);

test('a helper of 400,000 characters is placed on this computer, by a file', async () => {
  const w = world();
  try {
    const path = await bridgePath(null);
    assert.equal(path, `${w.here}/bridge_${hashOf(LONG)}.py`);
    assert.equal(readFileSync(path, 'utf8'), LONG);
    assert.equal(
      readFileSync(`${w.here}/tail_${hashOf(TAIL)}.py`, 'utf8'),
      TAIL
    );
    // Asked where they are; then both were brought by one more call. Nothing was carried
    // by herdr-core: python reads the file where the pane wrote it.
    assert.deepEqual(
      w.calls.map(c => c.cmd),
      ['python3', 'python3']
    );
    for (const call of w.calls)
      assert.ok(
        carriedBy(call) < 4096,
        `${carriedBy(call)} bytes in one call's arguments`
      );
    // What was written for it here is gone, and nothing but the two copies is there
    // (and the folder a source is carried to, empty: see test/daemon12-boot.test.mjs).
    assert.deepEqual(files(`${w.app}/data/my-claude`), []);
    assert.deepEqual(
      files(w.here).filter(name => name !== '__pycache__'),
      [`bridge_${hashOf(LONG)}.py`, `tail_${hashOf(TAIL)}.py`, 'uploads']
    );
    assert.deepEqual(files(`${w.here}/uploads`), []);
    // The state folder is the person's own.
    assert.equal(statSync(w.here).mode & 0o777, 0o700);
  } finally {
    w.end();
  }
});

test("…and on Claude's machine: herdr-core carries the file, and what holds the promised hash is put in place", async () => {
  const w = world();
  try {
    const path = await bridgePath('far-1');
    assert.equal(path, `${w.far}/bridge_${hashOf(LONG)}.py`);
    assert.equal(readFileSync(path, 'utf8'), LONG);
    assert.equal(
      readFileSync(`${w.far}/tail_${hashOf(TAIL)}.py`, 'utf8'),
      TAIL
    );
    // The first call asks where they are and carries nothing but their names.
    const [first, ...rest] = w.calls;
    assert.deepEqual(first.args.slice(0, 2), ['-I', '-c']);
    assert.equal(first.args[3], `bridge_${hashOf(LONG)},tail_${hashOf(TAIL)}`);
    assert.equal(first.args.length, 4);
    // Then each source went as a file, into that machine's state folder, and one more
    // call placed them.
    assert.deepEqual(rest.map(c => c.cmd).sort(), ['python3', 'sh', 'sh']);
    assert.equal(rest.at(-1).cmd, 'python3');
    for (const call of rest.filter(c => c.cmd === 'sh')) {
      assert.equal(call.on, null); // (herdr-core is run here; it knows the way)
      assert.equal(call.args.at(-3), 'far-1');
      assert.match(
        call.args.at(-2),
        new RegExp(
          `^${w.far}/uploads/(bridge|tail)_[0-9a-f]{16}\\.[0-9a-f]+\\.part$`
        )
      );
    }
    assert.ok(w.calls.every(c => c.cmd === 'sh' || c.on === 'far-1'));
    for (const call of w.calls)
      assert.ok(
        carriedBy(call) < 4096,
        `${carriedBy(call)} bytes in one call's arguments`
      );
    // Nothing is left of the files that travelled, on either machine.
    assert.deepEqual(files(`${w.far}/uploads`), []);
    assert.deepEqual(files(`${w.app}/data/my-claude`), []);
    assert.deepEqual(files(w.here), []);

    // Asked again by a pane that knows nothing yet (another start of the app): one call,
    // as cheap as it ever was, and nothing travels.
    w.calls.length = 0;
    assert.equal(await bridgePath('far-1-again'), path);
    assert.equal(w.calls.length, 1);
    assert.equal(w.calls[0].args.length, 4);
  } finally {
    w.end();
  }
});

test('a copy that arrives cut is not put in place, and the next try places it', async () => {
  // herdr-core's copy of the helper ends in its middle, once (the link dropped).
  let helpersCarried = 0;
  const w = world({
    carry: (target, local, n, copy) => {
      if (!/bridge_/.test(target) || (helpersCarried += 1) > 1)
        return copy(target, local);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, readFileSync(local).subarray(0, 150000));
      return {
        code: 0,
        stdout: JSON.stringify({ bytes: 150000, path: target }),
        stderr: '',
      };
    },
  });
  try {
    await assert.rejects(
      () => bridgePath('far-2'),
      /could not start its helper on far-2: its copy did not arrive whole \(bridge_[0-9a-f]{16}, 150000 bytes\)/
    );
    assert.deepEqual(helpers(w.far), []);
    assert.deepEqual(files(`${w.far}/uploads`), []);
    const path = await bridgePath('far-2');
    assert.equal(readFileSync(path, 'utf8'), LONG);
    assert.deepEqual(helpers(w.far), [`bridge_${hashOf(LONG)}.py`]);
  } finally {
    w.end();
  }
});

test('a copy that never arrives leaves nothing: the call the app dropped, the file that is not there', async () => {
  const dropped = new Promise(() => {});
  const wrote = target => ({
    code: 0,
    stdout: JSON.stringify({ bytes: 1, path: target }),
    stderr: '',
  });
  let w = world({
    carry: (target, local, n, copy) =>
      /bridge_/.test(target) ? dropped : copy(target, local),
  });
  try {
    let over = false;
    bridgePath('far-3').then(
      () => (over = true),
      () => (over = true)
    );
    // (Until herdr-core was given both files: the helper's is the one never answered.)
    for (let n = 0; n < 2000 && w.carried < 2; n += 1)
      await new Promise(resolve => setTimeout(resolve, 5));
    for (let n = 0; n < 50; n += 1)
      await new Promise(resolve => setImmediate(resolve));
    assert.equal(w.carried, 2);
    assert.equal(over, false); // (the session's own deadline ends the wait: `guard`)
    assert.deepEqual(helpers(w.far), []);
    w.end();
    // herdr-core said it wrote the files, and none is there. (Asked of another machine
    // from here on: the copy that was dropped is on its way to far-3 for a minute more,
    // and an asking waits for it. transport.js `underWay`, test/link12-helper.test.mjs.)
    w = world({ carry: wrote });
    await assert.rejects(
      () => bridgePath('far-3b'),
      /could not start its helper on far-3b: its copy did not arrive \(bridge_[0-9a-f]{16}\)/
    );
    assert.deepEqual(helpers(w.far), []);
    w.end();
    // herdr-core could not write it: its own word is passed on.
    w = world({
      carry: () => ({
        code: 1,
        stdout: '',
        stderr: '{"error":{"message":"no route to far-3"}}',
      }),
    });
    await assert.rejects(() => bridgePath('far-3b'), /no route to far-3/);
    // (The helper's failure is said at once; the reader's copy, carried beside it, is
    // removed when its own carrying is over, a moment later: looked for at once, it
    // was still there in one run of six under an OS sandbox.)
    for (let n = 0; n < 2000 && files(`${w.app}/data/my-claude`).length; n += 1)
      await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(files(`${w.app}/data/my-claude`), []);
    w.end();
    // Only the reader's copy is lost: the helper is placed, and reads carry the source.
    w = world({
      carry: (target, local, n, copy) =>
        /tail_/.test(target) ? wrote(target) : copy(target, local),
    });
    assert.equal(readFileSync(await bridgePath('far-3b'), 'utf8'), LONG);
    assert.deepEqual(files(w.far).filter(name => name.endsWith('.py')), [
      `bridge_${hashOf(LONG)}.py`,
    ]);
  } finally {
    w.end();
  }
});

test('a write that breaks half-way leaves no helper and no half of one', async () => {
  // The far machine lets a file grow to some tens of kilobytes (a disk that is full):
  // the helper's 400,000 characters do not fit.
  const w = world({
    python: (args, env) =>
      spawnSync(
        'sh',
        ['-c', 'ulimit -f 64; exec python3 "$@"', 'sh', ...args],
        { env, encoding: 'utf8' }
      ),
    // (herdr-core's own copy is not under that limit here: only the placing is.)
  });
  try {
    await assert.rejects(
      () => bridgePath('far-4'),
      /could not (start|write) its helper on far-4: .*File too large/
    );
    assert.deepEqual(
      files(w.far).filter(name => name.startsWith('bridge_')),
      []
    );
  } finally {
    w.end();
  }
});

test('a copy for another name is not taken for the helper', async () => {
  // What arrives whole but is not what the name promises (the mod was saved between the
  // reading of its source and the copy; a file of another build under the same path).
  const w = world({
    carry: (target, local, n, copy) => {
      if (!/bridge_/.test(target)) return copy(target, local);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, `${LONG}# one more line\n`);
      return {
        code: 0,
        stdout: JSON.stringify({ bytes: LONG.length + 16, path: target }),
        stderr: '',
      };
    },
  });
  try {
    await assert.rejects(() => bridgePath('far-5'), /did not arrive whole/);
    assert.deepEqual(helpers(w.far), []);
  } finally {
    w.end();
  }
});

// -- what still rides in an argument ------------------------------------------------------------
// Unverified is whether a command for another machine travels with each argument apart or
// as one line: so each whole call stays far under what one argument holds.

test('what still rides in an argument is small: the placing, a read with its source, a send', async () => {
  const w = world({ source: readFileSync(`${MOD}bridge.py`, 'utf8') });
  try {
    await bridgePath('far-6');
    const most = Math.max(...w.calls.map(carriedBy));
    assert.ok(most < 4096, `${most} bytes in one call that places the helper`);
  } finally {
    w.end();
  }
  // A read of the log carries the reader's source until its copy is there (and where it
  // could not be written): as it is, not packed.
  assert.ok(
    Buffer.byteLength(TAIL) < 40000,
    `tail.py is ${Buffer.byteLength(TAIL)} bytes`
  );
  // A send carries send.py and the command, which goes as a file past 60,000 bytes
  // (transport.js BIG_ARG).
  assert.ok(
    Buffer.byteLength(SEND) + 60000 < ONE_ARGUMENT - 30000,
    `send.py is ${Buffer.byteLength(SEND)} bytes`
  );
});

test("the helper's source is well under what the app reads of one file", () => {
  // The next limit on the way, far off: the app's `readTextFile` gives up to 1 MiB of a
  // file, and what it does with a longer one is not known. bridge.py is a third of that.
  const size = statSync(`${MOD}bridge.py`).size;
  assert.ok(size < 900000, `bridge.py is ${size} bytes: read it another way before it reaches 1 MiB`);
});
