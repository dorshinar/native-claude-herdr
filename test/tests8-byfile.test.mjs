// tools/test.sh node test/tests8-byfile.test.mjs
// A message too long for one argument goes to the daemon as a file (transport.js
// `sendTo`; send.py reads it and removes it). The tests' far side could not take one
// (5B9): here a real pane sends one through the real Session, on this computer and with
// Claude on another machine.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, storage } from './stubs/pane.mjs';

holdClock();

// 70 KB: one argument holds what is 60,000 characters as base64 at most.
const LONG = `${'a long line of the log, as it was pasted. '.repeat(1700)}the end`;
const COMMAND = /\/command-[0-9a-f-]+\.json$/;

// The box as the person fills it, and Enter.
async function sends(v, cx, text) {
  v.composer.input.text = text;
  v.composer.changed(cx);
  await v.composer.submit(cx, { person: true });
  await cx.settle();
}
const users = far => far.asked.filter(a => a.op === 'user');
// An app that keeps files (the long command is written under its folder), with the
// mod's own files in it, which the pane reads its sender from.
function app() {
  const kept = storage();
  for (const name of ['send.py', 'bridge.py', 'tail.py'])
    kept.app.disk.files.set(`${kept.app.root}/mods/my-claude/${name}`, '# stand-in');
  kept.app.disk.makeFolders(`${kept.app.root}/mods/my-claude`);
  return kept;
}
// The command files this computer still has under the app's folder.
const left = kept =>
  [...kept.app.disk.files.keys()].filter(path => COMMAND.test(path));

test('a message too long for one argument reaches the daemon whole, by a file that is gone once it was read', async () => {
  const kept = app();
  try {
    const far = farSide();
    const { v, cx } = await realPane();
    await sends(v, cx, LONG);
    assert.equal(v.composer.error ?? null, null);
    assert.equal(users(far).length, 1);
    assert.equal(users(far)[0].text, LONG);
    assert.equal(users(far)[0].person, true);
    assert.equal(far.byFile.length, 1);
    assert.match(
      far.byFile[0],
      /^\/app\/data\/my-claude\/command-[0-9a-f-]+\.json$/
    );
    assert.deepEqual(left(kept), [], 'removed once read');
    assert.equal(v.composer.text(), '');
    // A short one goes as one argument, as before.
    await sends(v, cx, 'and a short one');
    assert.deepEqual(
      users(far).map(a => a.text.length),
      [LONG.length, 15]
    );
    assert.equal(far.byFile.length, 1);
  } finally {
    kept.end();
  }
});

test('with Claude on another machine the file is copied there, read there, and this computer keeps none', async () => {
  const kept = app();
  try {
    const far = farSide();
    const { v, cx } = await realPane({ machine: 'cloudtop' });
    await sends(v, cx, LONG);
    assert.equal(v.composer.error ?? null, null);
    assert.deepEqual(
      users(far).map(a => [a.text, a.on]),
      [[LONG, 'cloudtop']]
    );
    // Where the pane's helper is on that machine, under uploads/.
    assert.equal(far.byFile.length, 1);
    assert.match(far.byFile[0], /^\/x\/uploads\/command-[0-9a-f-]+\.json$/);
    assert.equal(far.files.size, 0, 'removed there once read');
    assert.deepEqual(left(kept), [], 'and none is left here');
  } finally {
    kept.end();
  }
});

test('a file that is not where the sender is told to read it: the message is not sent, and stays in the box', async () => {
  const kept = app();
  try {
    const far = farSide();
    const { v, cx } = await realPane({ machine: 'cloudtop' });
    // herdr-core's copy did not land (the far side is told nothing of it).
    const exec = globalThis.__exec;
    globalThis.__exec = async (program, args, options) =>
      program === 'sh'
        ? { code: 0, stdout: '{}', stderr: '' }
        : exec(program, args, options);
    await sends(v, cx, LONG);
    assert.deepEqual(users(far), []);
    assert.deepEqual(far.byFile, []);
    // (The sender ended with what send.py ends with for a file it cannot read, and
    // says why: 5E2.)
    assert.match(v.composer.error, /^Not sent: the command could not be read: no such file/);
    assert.equal(v.composer.text(), LONG, 'back in the box in full');
    assert.deepEqual(left(kept), []);
  } finally {
    kept.end();
  }
});
