// tools/test.sh node
// A row with a picture (a Read of a PNG, a message with a screenshot, an agent with such
// a step) was the pane's to draw at every frame, because a picture's copy is read by the
// call that first draws it, and what a row's own view starts ends with the view. The kit
// paints a picture in a retained view as anywhere (seen in the sandbox), so such a row
// has its view like every other; what its view finds missing, the pane reads after the
// frame (rowviews.js `later`), and the view draws again when the copy is there.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements, entities } from './stubs/tree.mjs';

holdClock();

const PATH = '/state/slots/s/blobs/shot.png';
const PNG = {
  code: 0,
  stdout: Buffer.from('a picture').toString('base64'),
  stderr: '',
};

// A far side that only keeps pictures (as in rows3-pictures.test.mjs). `asked`: each
// read, with whose call it was started in: null for the pane's own, else the row's view.
function picturesAt(cx, read) {
  const asked = [];
  globalThis.__exec = async (cmd, args) => {
    if (cmd === 'python3' && !args.includes('-S'))
      return { code: 0, stdout: '/state/bridge_x.py', stderr: '' };
    if (cmd === 'mv') {
      renameSync(args.at(-2), args.at(-1));
      return { code: 0, stdout: '', stderr: '' };
    }
    asked.push({ path: args.at(-1) });
    return read(asked.length);
  };
  // Whose call starts a read: asked where the pane looks a picture up.
  return asked;
}

const picture = (path = PATH) => ({
  type: 'image',
  source: { type: 'base64', media_type: 'image/png', path },
});
const readRow = (id = 'r1', path = PATH) => ({
  id: `tool:${id}`,
  kind: 'tool',
  toolId: id,
  name: 'Read',
  rev: 1,
  state: 'done',
  input: { file_path: '/w/shot.png' },
  result: { content: [picture(path)] },
});
const words = n =>
  Array.from({ length: n }, (_, i) => ({
    id: `a${i}`,
    kind: 'text',
    rev: 1,
    text: `answer ${i}`,
  }));

// The pictures a frame shows: [{ from, owner }], `owner` the row's view that drew it (null
// for the pane's own drawing).
const drawn = root =>
  elements(root)
    .filter(el => el.kind === 'image')
    .map(el => ({ from: String(el.args[0]), owner: el.owner }));
const until = async (what, done) => {
  for (let n = 0; n < 20000 && !done(); n += 1)
    await new Promise(resolve => setTimeout(resolve, 1));
  assert.ok(done(), what);
};
// A frame of the pane; what it drew.
function draw(v, cx) {
  cx.drawnAt = cx.notified;
  cx.root = cx.frame(v);
  return cx.root;
}
// The app's part for `ms`: a frame of the pane when the pane asked for one, and never
// otherwise; a view it holds describes itself when it was told to. What the last frame
// drew.
function run(v, cx, ms) {
  for (let t = 0; t <= ms; t += 50) {
    for (let n = 0; n < 20; n += 1) {
      if (cx.notified !== cx.drawnAt) draw(v, cx);
      else if (cx.kit.waiting()) cx.kit.paint(cx.kit.mounted, entities);
      else break;
    }
    cx.elapse(50);
  }
  return cx.root;
}

async function withPane(body) {
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-rows7-pic-`);
  try {
    farSide();
    const { v, cx } = await realPane({ machine: 'far-a' });
    await body(v, cx);
    // (A read that is still out would answer into the next test's far side.)
    await until('every read ended', () =>
      [...v.pictures.values()].every(known => !known.fetching)
    );
    v.session.close();
  } finally {
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
}

test('a row with a picture has a view of its own: a Read of one, a message with one, an agent with such a step', async () => {
  await withPane(async (v, cx) => {
    picturesAt(cx, () => PNG);
    const read = readRow();
    const message = {
      id: 'u1',
      kind: 'user',
      rev: 1,
      uuid: 'uuid-u1',
      text: 'look',
      images: [{ path: PATH, media: 'image/png' }],
    };
    const agent = {
      id: 'tool:ag',
      kind: 'tool',
      toolId: 'ag',
      name: 'Agent',
      rev: 1,
      state: 'done',
      input: {
        description: 'Look',
        prompt: 'Do it',
        subagent_type: 'general-purpose',
      },
      result: { content: 'done' },
      children: [{ ...readRow('step'), parent: 'ag' }],
    };
    v.session.state.items.push(...words(3), message, read, agent);
    run(v, cx, 1000);
    for (const row of [message, read, agent])
      assert.ok(v.rows.views.has(row), `${row.id} is drawn by its own view`);
    assert.equal(v.rows.views.size, 6, 'as every row is');
  });
});

test("a picture that a row's own view finds missing is read by the pane, once, and drawn by the view when its copy is there", async () => {
  await withPane(async (v, cx) => {
    let land = null;
    const asked = picturesAt(
      cx,
      () => new Promise(resolve => (land = resolve))
    );
    // Whose call looks the picture up, each time, and whether a view is being described.
    const lookups = [];
    const imagePath = v.imagePath.bind(v);
    v.imagePath = img => {
      const before = asked.length;
      const out = imagePath(img);
      lookups.push({
        inView: v.rows.inView,
        started:
          asked.length > before || Boolean(v.pictures.get(img.path)?.fetching),
      });
      return out;
    };
    const row = readRow();
    v.session.state.items.push(...words(3), row);
    // Folded: nothing looks at its picture. The rows get their views.
    run(v, cx, 1000);
    assert.ok(v.rows.views.has(row));
    assert.equal(lookups.length, 0);
    assert.equal(asked.length, 0);
    // Unfolded: the row's own view draws it, and finds the picture missing.
    v.open.set(`${v.key}-tool-${row.id}`, true);
    v.userScrolled();
    draw(v, cx);
    assert.ok(lookups.length > 0, 'the view looked for it');
    assert.ok(
      lookups.every(l => l.inView),
      'in its own drawing'
    );
    assert.equal(v.pictures.get(PATH)?.fetching, false, 'which starts no read');
    assert.equal(v.rows.jobs.length, 1, 'it is left for the pane to do');
    // Nothing else draws the pane: the look that follows a view's drawing asks for the
    // frame after which the pane does it.
    // A moment later the pane has started it, in a call of its own.
    const lookedBy = [];
    const starts = v.session.guard.bind(v.session);
    v.session.guard = (...args) => {
      lookedBy.push({
        inView: v.rows.inView,
        owner: cx.kit.running,
        phase: cx.kit.phase,
      });
      return starts(...args);
    };
    run(v, cx, 500);
    await until('the read was asked for', () => asked.length > 0);
    assert.deepEqual(
      lookedBy,
      [{ inView: false, owner: null, phase: null }],
      'the pane started the read'
    );
    // Frames and drawings of the view while the read is out: no second read.
    for (let n = 0; n < 10; n += 1) {
      v.open.set(`${v.key}-tool-${row.id}`, n % 2 === 1);
      v.userScrolled();
      run(v, cx, 200);
    }
    assert.equal(asked.length, 1, 'one read');
    assert.deepEqual(drawn(draw(v, cx)), []);
    // The copy arrives: the row's view draws it, with nothing else happening.
    land(PNG);
    await until('the copy was made', () => v.pictures.get(PATH)?.local);
    const shown = drawn(run(v, cx, 3000));
    assert.equal(shown.length, 1);
    assert.match(shown[0].from, /^data\/my-claude\/blob-[0-9a-f]{20}\.png$/);
    assert.equal(
      shown[0].owner,
      v.rows.views.get(row).entity,
      "in the row's own view"
    );
    assert.equal(asked.length, 1);
    // And then the pane rests.
    const before = cx.notified;
    run(v, cx, 60_000);
    assert.equal(
      cx.notified,
      before,
      'no frame is asked for in the minute after'
    );
  });
});

test('a view that draws again and again before the pane gets to its picture leaves one thing to do, not one for each drawing', async () => {
  await withPane(async (v, cx) => {
    const asked = picturesAt(cx, () => PNG);
    const row = readRow();
    v.session.state.items.push(...words(3), row);
    run(v, cx, 1000);
    for (const open of [true, false, true, false, true]) {
      v.open.set(`${v.key}-tool-${row.id}`, open);
      v.userScrolled();
      draw(v, cx);
    }
    assert.equal(v.rows.jobs.length, 1);
    run(v, cx, 500);
    await until('the copy was made', () => v.pictures.get(PATH)?.local);
    assert.equal(asked.length, 1);
  });
});

test("an agent's new step has a picture, and nothing draws the pane after the agent's view drew it: the pane is asked for the frame after which it reads the picture", async () => {
  await withPane(async (v, cx) => {
    const asked = picturesAt(cx, () => PNG);
    const agent = {
      id: 'tool:ag',
      kind: 'tool',
      toolId: 'ag',
      name: 'Agent',
      rev: 1,
      state: 'running',
      at: Date.now(),
      input: { description: 'Look', prompt: 'Do it', subagent_type: 'general-purpose' },
      children: [{ id: 'said', kind: 'text', rev: 1, parent: 'ag', text: 'Looking.' }],
    };
    // (The turn is over and the agent works on in the background: while a turn runs
    // the pane draws each second anyway, for its clock.)
    v.session.state.items.push(...words(3), agent);
    // The step that is to come shows its picture: unfolded already.
    v.open.set(`${v.key}-tool-tool:step`, true);
    run(v, cx, 6000);
    // The view is the person's (the wheel went up): nothing asks the pane for frames
    // but what the rows do.
    v.pos.leave();
    run(v, cx, 3000);
    const rested = cx.notified;
    run(v, cx, 2000);
    assert.equal(cx.notified, rested, 'the pane is at rest');
    // The step comes. Its agent's view is told a moment later (it waits for more news),
    // by a timer, with no frame of the pane: its drawing finds the picture missing.
    agent.children.push({ ...readRow('step'), parent: 'ag' });
    v.session.state.rev += 1;
    v.changed();
    run(v, cx, 2000);
    const known = v.pictures.get(PATH);
    assert.ok(known, "the agent's view looked for the picture");
    assert.ok(known.fetching || known.local, 'and the pane started the read');
    await until('the copy was made', () => known.local);
    assert.equal(asked.length, 1);
  });
});

test('a picture in a message that comes is read at once: the pane draws a new row itself', async () => {
  await withPane(async (v, cx) => {
    const asked = picturesAt(cx, () => PNG);
    v.session.state.items.push(...words(3));
    run(v, cx, 500);
    v.session.state.items.push({
      id: 'u1',
      kind: 'user',
      rev: 1,
      uuid: 'uuid-u1',
      text: 'look',
      images: [{ path: PATH, media: 'image/png' }],
    });
    draw(v, cx);
    await until('the copy was made', () => v.pictures.get(PATH)?.local);
    const shown = drawn(run(v, cx, 3000));
    assert.equal(asked.length, 1);
    assert.equal(shown.length, 1);
    assert.notEqual(shown[0].owner, null, "drawn by the message's own view");
  });
});
