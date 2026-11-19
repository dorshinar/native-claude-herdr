// node --test test/
// A picture in a tool's result (a Read of a PNG): the row names its pictures anew at every
// frame (tools.js `resultImages`), so what the pane knows of a picture (its copy, a read
// on its way, how often that failed) is the pane's, by the picture's path.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

holdClock();

const PATH = '/state/slots/s/blobs/shot.png';
const PNG = {
  code: 0,
  stdout: Buffer.from('a picture').toString('base64'),
  stderr: '',
};

// A far side that only keeps pictures (as in transport.test.mjs): the daemon's state
// folder there is /state, and the n-th read of a picture answers `read(n)`.
function picturesAt(read) {
  const asked = [];
  globalThis.__exec = async (cmd, args) => {
    if (cmd === 'python3' && !args.includes('-S'))
      return { code: 0, stdout: '/state/bridge_x.py', stderr: '' };
    // (A copy is moved into place once it is whole: see fetchBlob.)
    if (cmd === 'mv') {
      renameSync(args.at(-2), args.at(-1));
      return { code: 0, stdout: '', stderr: '' };
    }
    asked.push(args.at(-1));
    return read(asked.length);
  };
  return asked;
}

// A Read that answered with a picture, unfolded.
function readRow(v, path = PATH) {
  const row = {
    id: 'tool:r1',
    kind: 'tool',
    toolId: 'r1',
    name: 'Read',
    rev: 1,
    state: 'done',
    input: { file_path: '/w/shot.png' },
    result: {
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/png', path },
        },
      ],
    },
  };
  v.session.state.items.push(row);
  v.open.set(`${v.key}-tool-${row.id}`, true);
  return row;
}

// The pictures a frame draws, by where each is drawn from.
const drawn = root =>
  elements(root)
    .filter(el => el.kind === 'image')
    .map(el => el.args[0]);
const settle = async () => {
  for (let n = 0; n < 20; n += 1)
    await new Promise(resolve => setImmediate(resolve));
};
// Until `done()` holds: a read writes its copy with the real file system, in its own time.
const until = async (what, done) => {
  // (On a shared machine that can be long: 20 s of room, the suite's own limit bounds it.)
  for (let n = 0; n < 20000 && !done(); n += 1)
    await new Promise(resolve => setTimeout(resolve, 1));
  assert.ok(done(), what);
};

// The app's part for `ms`: a frame whenever the pane asked for one. How many it drew.
function framesIn(v, cx, ms) {
  let frames = 0;
  let seen = cx.notified;
  for (let t = 0; t < ms; t += 50) {
    cx.elapse(50);
    for (let n = 0; cx.notified !== seen && n < 20; n += 1) {
      seen = cx.notified;
      cx.frame(v);
      frames += 1;
    }
  }
  return frames;
}

test("a picture in a tool's result is read once, shows when its copy is there, and the pane then rests", async () => {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-rows3-pic-`);
  try {
    farSide();
    const { v, cx } = await realPane({ machine: 'far-a' });
    // The first read answers when the test says so.
    let land = null;
    const asked = picturesAt(() => new Promise(resolve => (land = resolve)));
    readRow(v);
    // Thirty frames while the read is out: one read, not one for each.
    for (let frame = 0; frame < 30; frame += 1) {
      assert.deepEqual(drawn(cx.frame(v)), []);
      await settle();
    }
    await until('the read was asked for', () => asked.length > 0);
    assert.deepEqual(asked, [PATH]);
    land(PNG);
    await until('the copy was made', () => v.pictures.get(PATH)?.local);
    // Its copy is there: the frames that follow draw it, and read nothing again.
    const frames = framesIn(v, cx, 20_000);
    assert.ok(frames >= 1, 'a frame was asked for when the picture arrived');
    const shown = drawn(cx.frame(v));
    assert.equal(shown.length, 1);
    assert.match(String(shown[0]), /^data\/my-claude\/blob-[0-9a-f]{20}\.png$/);
    await settle();
    assert.deepEqual(asked, [PATH]);
    // And then nothing: no frame in the minute after (it was 85 in 20 idle seconds).
    assert.equal(framesIn(v, cx, 60_000), 0);
    await settle();
    assert.equal(asked.length, 1);
    v.session.close();
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});

test('a picture that cannot be read is tried three times, each a while after the last, however many frames are drawn', async () => {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-rows3-pic-`);
  try {
    farSide();
    const { v, cx } = await realPane({ machine: 'far-a' });
    const asked = picturesAt(() => ({
      code: 1,
      stdout: '',
      stderr: 'No such file',
    }));
    readRow(v);
    for (let frame = 0; frame < 40; frame += 1) {
      cx.frame(v);
      await settle();
    }
    // Forty frames at once: one read, and no second one in the same moment.
    await until('the first read failed', () => v.pictures.get(PATH)?.tries === 1);
    assert.equal(asked.length, 1);
    for (let second = 0; second < 120; second += 1) {
      cx.elapse(1000);
      cx.frame(v);
      await settle();
    }
    assert.equal(asked.length, 3, 'reads of a picture that is gone');
    assert.deepEqual(drawn(cx.frame(v)), []);
    v.session.close();
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});

test("a message's own picture is still read once and drawn", async () => {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-rows3-pic-`);
  try {
    farSide();
    const { v, cx } = await realPane({ machine: 'far-a' });
    const asked = picturesAt(() => PNG);
    v.session.state.items.push({
      id: 'u1',
      kind: 'user',
      rev: 1,
      uuid: 'uuid-u1',
      text: 'look',
      images: [{ path: PATH, media: 'image/png' }],
    });
    cx.frame(v);
    await until('the copy was made', () => v.pictures.get(PATH)?.local);
    for (let frame = 0; frame < 5; frame += 1) {
      cx.frame(v);
      await settle();
    }
    assert.deepEqual(asked, [PATH]);
    assert.equal(drawn(cx.frame(v)).length, 1);
    v.session.close();
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});
