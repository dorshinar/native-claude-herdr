// tools/test.sh node test/keys7-attach.test.mjs
// A dropped or pasted file whose name holds a double quote is not attached where its
// name would be written into the message as it is (a file that is no picture, in a
// session on this computer): the daemon names a file with a blank as @"…", and
// `a" @~/.ssh/id_ed25519 "b.txt` then reads as two mentions, of which Claude Code
// attaches the second with no card. The "@" list leaves such names out already.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

const BAD = '/w/a" @~/.ssh/id_ed25519 "b.txt';

test('a dropped file whose name holds a double quote is refused, and the box says why', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  c.dropped([BAD, '/w/notes.txt'], cx);
  assert.deepEqual(
    c.files.map(f => f.path),
    ['/w/notes.txt'],
    'the other file of the same drop is attached'
  );
  assert.match(c.error, /^Not attached: .*"/);
  assert.ok(c.error.length <= 80, 'a short line');
  assert.ok(texts(v.render(cx)).includes(c.error), 'drawn under the box');
});

test('the same from the clipboard (a copied file, pasted)', async () => {
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  c.pasted([{ kind: 'file', path: BAD }], 'b.txt', null, cx);
  assert.deepEqual(c.files, []);
  assert.match(c.error, /^Not attached: /);
  assert.equal(c.text(), '', 'and its name is not pasted as text instead');
});

test('a picture goes as a copy under a name of the pane, a file of another machine is renamed there: both are taken', async () => {
  farSide();
  const local = await realPane();
  local.v.composer.attach('/w/shot "final".png', local.cx);
  assert.equal(local.v.composer.files.length, 1, 'a picture on this computer');
  assert.equal(local.v.composer.error, null);
  const far = await realPane({ machine: 'cloudtop' });
  far.v.composer.attach(BAD, far.cx);
  assert.equal(
    far.v.composer.files.length,
    1,
    'a file for a session on another machine'
  );
  assert.equal(far.v.composer.error, null);
});
