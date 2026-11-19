// tools/test.sh node test/kept8-modes.test.mjs
// 5S7: drafts, pasted texts, a message on its way, exports, pictures and the stats file
// are under data/my-claude in the app's folder, made by the app's fs with whatever the
// umask gives (seen in a sandbox on Linux, umask 027: folders 750, files 640; under the
// usual 022 every account of the machine reads them), and the app's fs has no chmod.
// The mod's folder is made the person's own (700) through `exec`, once per run of the
// app; and the stats file, which other programs read, says how long the box's text is,
// not the text.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();
const { turns, world } = await import('./robust5-world.mjs');

// The world of the storage tests; `app.ran` is every `chmod` the mod ran on this
// computer, `app.chmod.code` what it answers.
function modes() {
  const app = world();
  const far = globalThis.__exec;
  app.ran = [];
  app.chmod = { code: 0 };
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd !== 'chmod') return far(cmd, args, options);
    app.ran.push([cmd, ...args, options?.on ?? null]);
    return { code: app.chmod.code, stdout: '', stderr: '' };
  };
  return app;
}

test("5S7: the first pane that begins makes the mod's folder under the app's data the person's own (chmod 700), once per run of the app", async () => {
  const app = modes();
  try {
    const folder = `${app.root}/data/my-claude`;
    await app.pane(app.copy(), 'A');
    await turns();
    assert.deepEqual(app.ran, [['chmod', '700', folder, null]]);
    // (`chmod` of a folder that is not there yet fails: at the mod's first run ever
    // nothing was written under it.)
    assert.ok(
      app.disk.calls.some(
        ([name, path]) => name === 'mkdir' && path === 'data/my-claude'
      ),
      'made first, where it was not there'
    );
    // Not again by the next pane, nor by the same one after a save of the mod's files…
    await app.pane(app.copy({ slot: 'own-slot', cwd: '/w' }), 'B');
    await turns();
    assert.equal(app.ran.length, 1);
    // …and again at the app's next run.
    app.again();
    await app.pane(app.copy(), 'A');
    await turns();
    assert.equal(app.ran.length, 2);
  } finally {
    app.over();
  }
});

test('5S7: where it did not work (chmod answers an error) the next pane that begins asks again', async () => {
  const app = modes();
  try {
    app.chmod.code = 1;
    await app.pane(app.copy(), 'A');
    await turns();
    assert.equal(app.ran.length, 1);
    app.chmod.code = 0;
    await app.pane(app.copy(), 'B');
    await turns();
    assert.equal(app.ran.length, 2);
    await app.pane(app.copy(), 'C');
    await turns();
    assert.equal(app.ran.length, 2, 'it worked: no more');
  } finally {
    app.over();
  }
});

test("5S7: the stats file says how long the box's text is, and has none of the text", async () => {
  const app = modes();
  try {
    const a = await app.pane(app.copy(), 'A');
    await a.types('a draft nobody else is to read');
    await a.v.writeStats();
    const text = app.disk.files.get(
      `${app.root}/data/my-claude/stats-${a.v.slot}.json`
    );
    assert.equal(JSON.parse(text).box, 'a draft nobody else is to read'.length);
    assert.equal(text.includes('nobody else'), false);
  } finally {
    app.over();
  }
});
