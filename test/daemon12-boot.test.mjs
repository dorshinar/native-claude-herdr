// tools/test.sh node test/daemon12-boot.test.mjs
// 7D7: the small program that puts the pane's helper in place (`BOOT`, transport.js) made
// the state folder alone. A helper that is missing on Claude's machine is carried into
// `<state>/uploads/`, which only a daemon makes, and a machine that needs the helper never
// ran one: herdr-core's `hc file write` then makes the folder itself, open to every
// account of the machine (755) inside a folder that is the person's own (700), until the
// first daemon tightens it. `BOOT` makes it, and tightens one that is there wider.
// Run with python itself: what is made where is the far side's doing.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import test from 'node:test';

const MOD = new URL('../mod/', import.meta.url).pathname;
const { bridgePath } = await import('../mod/transport.js');

// Claude's machine as a state folder of its own under a temporary folder. herdr-core
// carries a file as `hc file write` does: missing folders are made as any program makes
// them (tried with hc 0.1.21: mode 755), and each folder's mode is noted as the file
// arrives.
function farMachine() {
  const root = mkdtempSync(`${tmpdir()}/mc-daemon12-boot-`);
  const w = {
    state: `${root}/far-state/my-claude`,
    arrivedIn: [],
    end: () => rmSync(root, { recursive: true, force: true }),
  };
  globalThis.__appHome = `${root}/app`;
  globalThis.__readTextFile = async path =>
    readFileSync(`${MOD}${path.split('/').pop()}`, 'utf8');
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd === 'sh') {
      const [, target, local] = args.slice(-3);
      mkdirSync(dirname(target), { recursive: true, mode: 0o755 });
      w.arrivedIn.push(statSync(dirname(target)).mode & 0o777);
      copyFileSync(local, target);
      return {
        code: 0,
        stdout: JSON.stringify({ bytes: statSync(target).size, path: target }),
        stderr: '',
      };
    }
    assert.ok(options?.on, 'nothing is run on this computer here');
    const done = spawnSync(cmd, args, {
      env: { ...process.env, XDG_STATE_HOME: dirname(w.state) },
      encoding: 'utf8',
    });
    return { code: done.status, stdout: done.stdout, stderr: done.stderr };
  };
  return w;
}
const mode = path => statSync(path).mode & 0o777;

test('on a machine that never ran a daemon the helper arrives in a folder that is the person’s own', async () => {
  const w = farMachine();
  try {
    const path = await bridgePath('far-d12-new');
    assert.equal(dirname(path), w.state);
    // Both sources were carried, each into a folder nobody else can read.
    assert.deepEqual(w.arrivedIn, [0o700, 0o700]);
    assert.deepEqual([mode(w.state), mode(`${w.state}/uploads`)], [0o700, 0o700]);
  } finally {
    w.end();
  }
});

test('one that an earlier build left open to others is tightened before anything is carried into it', async () => {
  const w = farMachine();
  try {
    mkdirSync(`${w.state}/uploads`, { recursive: true, mode: 0o700 });
    chmodSync(`${w.state}/uploads`, 0o755);
    await bridgePath('far-d12-wide');
    assert.deepEqual(w.arrivedIn, [0o700, 0o700]);
    assert.equal(mode(`${w.state}/uploads`), 0o700);
  } finally {
    w.end();
  }
});
