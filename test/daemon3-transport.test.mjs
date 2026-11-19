// The pane's line to Claude's machine where the daemon's state folder is not the usual
// one (XDG_STATE_HOME is set there): what the pane copies over must land where the
// daemon keeps such files, which is the only place a picture is read back from.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

const { fetchBlob, upload } = await import('../mod/transport.js');

test('a file copied to a machine whose state folder was moved lands in that folder, and is read back from there', async () => {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-upload-`);
  const written = [];
  const read = [];
  globalThis.__exec = async (cmd, args, options) => {
    // The pane's helper is put into the state folder of that machine: here a moved one.
    if (cmd === 'python3' && !args.includes('-S'))
      return {
        code: 0,
        stdout: '/moved/state/my-claude/bridge_x.py\n',
        stderr: '',
      };
    if (cmd === 'sh') {
      // `hc file write --on MACHINE PATH < LOCAL`: a path that is not absolute starts
      // at that machine's home folder.
      const [machine, target, local] = args.slice(-3);
      const path = target.startsWith('/') ? target : `/home/u/${target}`;
      written.push({ machine, path, local });
      return {
        code: 0,
        stdout: JSON.stringify({ bytes: 9, path }),
        stderr: '',
      };
    }
    // (A copy is moved into place once it is whole: see fetchBlob.)
    if (cmd === 'mv') {
      renameSync(args.at(-2), args.at(-1));
      return { code: 0, stdout: '', stderr: '' };
    }
    read.push({ path: args.at(-1), on: options?.on ?? null });
    return {
      code: 0,
      stdout: Buffer.from('a picture').toString('base64'),
      stderr: '',
    };
  };
  try {
    const there = await upload(
      'far-moved',
      '/app/data/my-claude/paste.png',
      '17-f1-paste.png'
    );
    assert.equal(there, '/moved/state/my-claude/uploads/17-f1-paste.png');
    assert.deepEqual(written, [
      {
        machine: 'far-moved',
        path: there,
        local: '/app/data/my-claude/paste.png',
      },
    ]);
    // The path goes with the message, and comes back in the log: read from there.
    assert.match(
      await fetchBlob('far-moved', there),
      /^data\/my-claude\/blob-[0-9a-f]{20}\.png$/
    );
    assert.deepEqual(read, [{ path: there, on: 'far-moved' }]);
    // A name is still only a name: it cannot leave the uploads.
    assert.equal(
      await upload('far-moved', '/app/x', '../../etc/cron.d/x y'),
      '/moved/state/my-claude/uploads/..-..-etc-cron.d-x-y'
    );
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});
