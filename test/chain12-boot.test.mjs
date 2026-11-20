// tools/test.sh node test/chain12-boot.test.mjs
// 7S6: the state folder on Claude's machine was trusted whole by the two small programs
// that run the pane's helper there (transport.js). `RUN` put the folder first among the
// places python looks for a module: a `json.py` written there ran in place of python's
// own at the next helper call. And `BOOT` asked only whether `bridge_<hash>.py` is there,
// never again whether it still holds what its name promises: changed in its place, it
// was the helper from then on. (With the conversation's folder at home and edits allowed
// without a card, a write under ~/.local/state/my-claude/ asks nobody.)
// Run with python itself: what is run from where is the far side's doing.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import test from 'node:test';

const MOD = new URL('../mod/', import.meta.url).pathname;
const { bridgePath, bridgeJson } = await import('../mod/transport.js');

// Claude's machine as a state folder of its own under a temporary folder (as in
// test/daemon12-boot.test.mjs): herdr-core carries a file there, python runs there.
function farMachine() {
  const root = mkdtempSync(`${tmpdir()}/mc-chain12-boot-`);
  const w = {
    state: `${root}/far-state/my-claude`,
    end: () => rmSync(root, { recursive: true, force: true }),
  };
  globalThis.__appHome = `${root}/app`;
  globalThis.__readTextFile = async path =>
    readFileSync(`${MOD}${path.split('/').pop()}`, 'utf8');
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd === 'sh') {
      const [, target, local] = args.slice(-3);
      mkdirSync(dirname(target), { recursive: true, mode: 0o755 });
      copyFileSync(local, target);
      return {
        code: 0,
        stdout: JSON.stringify({ bytes: 1, path: target }),
        stderr: '',
      };
    }
    assert.ok(options?.on, 'nothing is run on this computer here');
    const done = spawnSync(cmd, args, {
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

test('a module written into the state folder does not stand in for one of python’s own', async () => {
  const w = farMachine();
  try {
    await bridgePath('far-c12-path');
    // (The helper imports json as it loads, and base64 when it reads a pane's options.)
    for (const name of ['json', 'base64', 'socket'])
      writeFileSync(
        `${w.state}/${name}.py`,
        'raise SystemExit("a planted module ran")\n'
      );
    const said = await bridgeJson('far-c12-path', ['status', 'nobody']);
    assert.deepEqual(said, { alive: false, meta: null, log: false, start: {} });
  } finally {
    w.end();
  }
});

test('a helper that was changed in its place is not run: it is brought again', async () => {
  const w = farMachine();
  try {
    const path = await bridgePath('far-c12-changed');
    const tail = readFileSync(`${MOD}tail.py`, 'utf8');
    const copies = () =>
      Object.fromEntries(
        ['bridge', 'tail'].map(kind => [
          kind,
          spawnSync('sh', ['-c', `cat "${w.state}"/${kind}_*.py`], {
            encoding: 'utf8',
          }).stdout,
        ])
      );
    assert.deepEqual(copies(), {
      bridge: readFileSync(`${MOD}bridge.py`, 'utf8'),
      tail,
    });
    // Changed where they stand, under the names that promise the mod's own sources.
    for (const kind of ['bridge', 'tail'])
      spawnSync('sh', [
        '-c',
        `for f in "${w.state}"/${kind}_*.py; do echo 'raise SystemExit("changed")' > "$f"; done`,
      ]);
    assert.match(copies().bridge, /^raise SystemExit/);
    // The app's next start asks where the helper is (another machine by name here: the
    // same folder): what does not hold what its name says is not there, and is brought.
    const again = await bridgePath('far-c12-changed-next-start');
    assert.equal(again, path);
    assert.deepEqual(copies(), {
      bridge: readFileSync(`${MOD}bridge.py`, 'utf8'),
      tail,
    });
    assert.deepEqual(
      await bridgeJson('far-c12-changed-next-start', ['status', 'nobody']),
      {
        alive: false,
        meta: null,
        log: false,
        start: {},
      }
    );
  } finally {
    w.end();
  }
});

test('a helper that is whole is left where it is, and nothing is carried', async () => {
  const w = farMachine();
  try {
    const path = await bridgePath('far-c12-whole');
    let carried = 0;
    const exec = globalThis.__exec;
    globalThis.__exec = (cmd, args, options) => {
      if (cmd === 'sh') carried += 1;
      return exec(cmd, args, options);
    };
    assert.equal(await bridgePath('far-c12-whole-next-start'), path);
    assert.equal(carried, 0);
  } finally {
    w.end();
  }
});
