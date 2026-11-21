// tools/test.sh node test/tests12-boot.test.mjs
// 6T2 and what 6T8 names of the small program that places the pane's helper on a machine
// (transport.js `BOOT`, `place`), each line of it broken with every test still passing:
// the helper is written beside its place and moved there whole; one that stands there
// whole is not written again; on this computer the file that was brought is removed
// also where the program that reads it never ran.
// Run with python itself, as test/chain12-boot.test.mjs does: what stands where on the
// far machine is that program's doing.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import test from 'node:test';

const MOD = new URL('../mod/', import.meta.url).pathname;
const { bridgePath } = await import('../mod/transport.js');

// In front of the program for one run: python is ended in the middle of the first file
// it writes (half of it written), as a machine that goes down then, or a `kill`.
const ENDED_WHILE_WRITING = [
  'import builtins,os',
  '_open=builtins.open',
  'class _Cut:',
  '    def __init__(s,f): s.f=f',
  '    def __enter__(s): return s',
  '    def __exit__(s,*a): s.f.close()',
  '    def write(s,b):',
  '        s.f.write(b[:len(b)//2]);s.f.flush();os._exit(9)',
  'def _cut(p,m="r",*a,**k):',
  '    f=_open(p,m,*a,**k)',
  '    return _Cut(f) if m=="wb" else f',
  'builtins.open=_cut',
  '',
].join('\n');

// A machine as a state folder of its own under a temporary folder. `how.ended`: the
// next run that places something is ended while it writes; `how.missing`: python is not
// there. `runs`: the programs that were run, by how many sources each was given.
function aMachine() {
  const root = mkdtempSync(`${tmpdir()}/mc-tests12-boot-`);
  const w = {
    state: `${root}/far-state/my-claude`,
    app: `${root}/app`,
    how: {},
    runs: [],
    end: () => rmSync(root, { recursive: true, force: true }),
  };
  globalThis.__appHome = w.app;
  globalThis.__readTextFile = async path =>
    readFileSync(`${MOD}${path.split('/').pop()}`, 'utf8');
  globalThis.__exec = async (cmd, args) => {
    if (cmd === 'sh') {
      // herdr-core carries a file there: a folder it has to make is open to others.
      const [, target, local] = args.slice(-3);
      mkdirSync(dirname(target), { recursive: true, mode: 0o755 });
      copyFileSync(local, target);
      return {
        code: 0,
        stdout: JSON.stringify({ bytes: 1, path: target }),
        stderr: '',
      };
    }
    const brought = args.slice(4).filter(Boolean).length;
    w.runs.push(brought);
    w.program = args[2];
    if (w.how.missing)
      return { code: 127, stdout: '', stderr: 'sh: 1: python3: not found' };
    const program =
      brought && w.how.ended ? ENDED_WHILE_WRITING + args[2] : args[2];
    if (brought) w.how.ended = false;
    const done = spawnSync(cmd, [args[0], args[1], program, ...args.slice(3)], {
      env: {
        ...process.env,
        XDG_STATE_HOME: dirname(w.state),
        PYTHONDONTWRITEBYTECODE: '1',
      },
      encoding: 'utf8',
    });
    return { code: done.status, stdout: done.stdout, stderr: done.stderr };
  };
  return w;
}

const named = (w, shape) =>
  readdirSync(w.state).filter(name => shape.test(name));

test('a python that is ended while it writes the helper leaves nothing under the helper’s name', async () => {
  const w = aMachine();
  try {
    w.how.ended = true;
    await assert.rejects(
      bridgePath('far-t12-cut'),
      /could not start its helper/
    );
    // What it had written is beside the place, half of it; the place itself is empty:
    // nothing that python would import as the helper.
    assert.deepEqual(named(w, /^(bridge|tail)_[0-9a-f]{16}\.py$/), []);
    const [beside] = named(w, /^bridge_[0-9a-f]{16}\.py\.tmp\d+$/);
    assert.ok(beside, readdirSync(w.state).join(' '));
    const whole = readFileSync(`${MOD}bridge.py`);
    assert.equal(
      statSync(`${w.state}/${beside}`).size,
      Math.floor(whole.length / 2)
    );
    // The next asking brings it again, and it stands there whole.
    const path = await bridgePath('far-t12-cut');
    assert.match(path, /\/bridge_[0-9a-f]{16}\.py$/);
    assert.ok(readFileSync(path).equals(whole));
  } finally {
    w.end();
  }
});

test('a helper that stands there whole is not written again by a placing that brings it', async () => {
  const w = aMachine();
  try {
    const path = await bridgePath('far-t12-twice');
    const before = statSync(path).ino;
    // Another app found it missing a moment before it was placed, and brings its own
    // copy now: the same names, the same sources.
    const names = ['bridge', 'tail'].map(kind =>
      named(w, new RegExp(`^${kind}_[0-9a-f]{16}\\.py$`))[0].replace('.py', '')
    );
    const brought = ['bridge.py', 'tail.py'].map((file, n) => {
      const target = `${w.state}/uploads/again-${n}.part`;
      copyFileSync(`${MOD}${file}`, target);
      return target;
    });
    const done = await globalThis.__exec('python3', ['-I', '-c', w.program, names.join(','), ...brought]);
    assert.equal(done.code, 0, done.stderr);
    assert.equal(done.stdout.split('\n')[0], path);
    // Not put in its place again, even with the same bytes: python may be reading it.
    // (A file moved into the place is another file: by its number.)
    assert.equal(statSync(path).ino, before);
    // What was brought is gone all the same.
    assert.deepEqual(brought.map(existsSync), [false, false]);
  } finally {
    w.end();
  }
});

test('on this computer what was brought is removed also where python never ran', async () => {
  const w = aMachine();
  try {
    // Where the helper is, is answered (nowhere yet); the placing finds no python.
    const exec = globalThis.__exec;
    globalThis.__exec = (cmd, args) => {
      w.how.missing = args.slice(4).some(Boolean);
      return exec(cmd, args);
    };
    await assert.rejects(
      bridgePath(null),
      /python3 is missing on this computer/
    );
    assert.deepEqual(w.runs, [0, 2]);
    assert.deepEqual(readdirSync(`${w.app}/data/my-claude`), []);
  } finally {
    w.end();
  }
});
