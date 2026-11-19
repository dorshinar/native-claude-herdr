// A picture's copy under the app's home (transport.js: fetchBlob) is there whole or not at
// all: each pane reads for itself, and two panes that show one conversation read the same
// picture at the same moment.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import {
  appendFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

const { bridgePath, fetchBlob } = await import('../mod/transport.js');

const OK = { code: 0, stdout: '', stderr: '' };

test('a pane does not take the half of a copy that another pane is still writing for the picture', async () => {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-blob-`);
  try {
    // This computer's own daemon keeps the picture; `cp` copies it. The first copy is
    // written in two halves, the second half when the test says.
    const copies = [];
    let begun;
    let rest;
    const halfWritten = new Promise(resolve => (begun = resolve));
    const theRest = new Promise(resolve => (rest = resolve));
    globalThis.__exec = async (cmd, args) => {
      if (cmd === 'python3') return { ...OK, stdout: '/state/bridge_x.py' };
      // (`mv` in one folder: the name is the whole file at once, or not there.)
      if (cmd === 'mv') {
        renameSync(args.at(-2), args.at(-1));
        return OK;
      }
      assert.equal(cmd, 'cp');
      copies.push(args[1]);
      if (copies.length > 1) writeFileSync(args[1], 'all of a picture');
      else {
        writeFileSync(args[1], 'all of ');
        begun();
        await theRest;
        appendFileSync(args[1], 'a picture');
      }
      return OK;
    };
    const state = (await bridgePath(null)).replace(/\/[^/]*$/, '');
    const path = `${state}/slots/s/blobs/big.png`;
    const read = at => readFileSync(`${globalThis.__appHome}/${at}`, 'utf8');
    const first = fetchBlob(null, path);
    await Promise.race([
      halfWritten,
      first.then(() => assert.fail('the first copy is not done')),
    ]);
    // Another pane asks for the same picture now: what it is given is the whole picture.
    const second = await fetchBlob(null, path);
    assert.equal(read(second), 'all of a picture');
    // The first one's copy takes its place when it is whole, and nothing else is left.
    rest();
    assert.equal(await first, second);
    assert.equal(read(second), 'all of a picture');
    assert.deepEqual(readdirSync(`${globalThis.__appHome}/data/my-claude`), [
      second.split('/').pop(),
    ]);
    assert.equal(copies.length, 2);
    assert.ok(
      copies.every(to => to !== `${globalThis.__appHome}/${second}`),
      'each copy is written under a name of its own'
    );
    assert.notEqual(copies[0], copies[1]);
    // The copy is there: a third asks nothing.
    assert.equal(await fetchBlob(null, path), second);
    assert.equal(copies.length, 2);
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});

test('a copy that could not be moved into place is said, and nothing is left under the picture’s name', async () => {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-blob-`);
  try {
    let moves = 0;
    globalThis.__exec = async (cmd, args) => {
      if (cmd === 'python3' && !args.includes('-S'))
        return { ...OK, stdout: '/state/bridge_x.py' };
      if (cmd === 'mv') {
        moves += 1;
        if (moves === 1)
          return { code: 1, stdout: '', stderr: 'mv: No space left on device' };
        renameSync(args.at(-2), args.at(-1));
        return OK;
      }
      return { ...OK, stdout: Buffer.from('a picture').toString('base64') };
    };
    const path = '/state/slots/s/blobs/far.png';
    await assert.rejects(() => fetchBlob('far-r4', path), /No space left/);
    assert.deepEqual(
      readdirSync(`${globalThis.__appHome}/data/my-claude`).filter(
        name => !name.endsWith('.part')
      ),
      []
    );
    // Whoever asks next reads again, and has it.
    const copy = await fetchBlob('far-r4', path);
    assert.equal(
      readFileSync(`${globalThis.__appHome}/${copy}`, 'utf8'),
      'a picture'
    );
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});
