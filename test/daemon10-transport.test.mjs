// tools/test.sh node test/daemon10-transport.test.mjs
// How a command travels (transport.js `sendTo`) when the sender itself ends with an
// error: it says why on its output, as it says everything (send.py `say`), and the pane
// said "send exited 2" (5E2).
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { sendTo } = await import('../mod/transport.js');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-daemon10-'));
fs.mkdirSync(path.join(home, 'mods', 'my-claude'), { recursive: true });
fs.writeFileSync(path.join(home, 'mods', 'my-claude', 'send.py'), '# stand-in');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
globalThis.__appHome = home;

// One send whose sender ends this way: what the pane is told, or what it throws.
async function sent(ended) {
  globalThis.__exec = async () => ended;
  try {
    return await sendTo(null, 't', { op: 'status' });
  } catch (e) {
    return `throws: ${e.message}`;
  }
}
const said = error => `${JSON.stringify({ ok: false, error })}\n`;

test('a sender that ends with an error says why on its output: that is what the pane says', async () => {
  // (send.py ends with 2 for a command it cannot read, or a slot's name that is none.)
  assert.equal(
    await sent({
      code: 2,
      stdout: said('the command could not be read: no such file'),
      stderr: '',
    }),
    'throws: the command could not be read: no such file'
  );
  assert.equal(
    await sent({ code: 2, stdout: said('send <slot> <payload>'), stderr: '' }),
    'throws: send <slot> <payload>'
  );
  // Its own word, whatever else was printed beside it.
  assert.equal(
    await sent({
      code: 2,
      stdout: said('the command could not be read: x'),
      stderr: 'a warning of python\n',
    }),
    'throws: the command could not be read: x'
  );
});

test('one that says nothing of its own is told as before', async () => {
  // Python's last word, when it fell over.
  assert.equal(
    await sent({
      code: 1,
      stdout: '',
      stderr:
        'Traceback (most recent call last):\n  …\nOSError: no space left\n',
    }),
    'throws: OSError: no space left'
  );
  // Nothing at all, or an output that is no word of the sender's: how it ended.
  for (const stdout of [
    '',
    'not json',
    '[]',
    'null',
    '{"ok": false}',
    '{"error": 7}',
    '{"error": ""}',
  ])
    assert.equal(
      await sent({ code: 2, stdout, stderr: '' }),
      "throws: the pane's sender stopped (exit 2)",
      stdout
    );
  // An answer of the daemon's that says no is an answer: the sender ended well.
  assert.deepEqual(
    await sent({ code: 0, stdout: said('refused'), stderr: '' }),
    {
      ok: false,
      error: 'refused',
    }
  );
});
