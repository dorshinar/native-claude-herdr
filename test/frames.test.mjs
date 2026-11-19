// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// What asks the pane for a frame, and what a frame reads: a pane nobody touches draws
// nothing, whatever it shows.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, holdClock, realPane } from './stubs/pane.mjs';

const clock = holdClock();
// (Before the first frame: the pane's choice of a prose font is made once.)
globalThis.__fonts = ['Inter', 'Comic Neue'];
const { default: MyClaude } = await import('../mod/main.js');
const { proseFont } = await import('../mod/ui.js');

// The app's part for a while: a frame whenever the pane asked for one. How many it drew.
function framesIn(v, cx, ms) {
  let frames = 0;
  let seen = cx.notified;
  for (let t = 0; t < ms; t += 50) {
    cx.elapse(50);
    for (let n = 0; cx.notified !== seen && n < 20; n += 1) {
      seen = cx.notified;
      v.render(cx);
      frames += 1;
    }
  }
  return frames;
}

// Rows that each take 5 ms of the held clock to draw: more of them than a frame's time.
const slowRows = n =>
  Array.from({ length: n }, (_, i) => ({
    id: `slow${i}`,
    kind: 'text',
    rev: 1,
    get text() {
      clock.now += 5;
      return `answer ${i}`;
    },
  }));

test('frames: an idle pane draws nothing', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.session.state.items.push({ id: 'a', kind: 'text', rev: 1, text: 'done' });
  v.render(cx);
  // (The first frames settle where the view is.)
  framesIn(v, cx, 5000);
  assert.equal(framesIn(v, cx, 60_000), 0);
});

test('frames: rows that do not fit a frame get a few more frames, not four for ever', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.session.state.items.push(...slowRows(60));
  v.render(cx);
  const first = v.pos.from ?? null;
  // The frame was cut short by its time: "Show earlier" stands above what it drew.
  const minute = framesIn(v, cx, 60_000);
  // (It was 96 a minute and more: every cut frame asked for four more. What is left are
  // the frames that settle the view, one round for the cut, and one frame for each step
  // further back: the rows a frame drew are their own views in the next one and cost it
  // nothing, so it draws the rows before them, until the window is whole.)
  assert.equal(minute <= 24, true, `${minute} frames in an idle minute`);
  assert.equal(v.rows.views.size, v.pos.limit, 'every row of the window was drawn');
  assert.equal(minute >= 1, true, 'a cut frame is given another go');
  // And none at all in the minute after.
  assert.equal(framesIn(v, cx, 60_000), 0, `first row drawn: ${first}`);
});

test('frames: a cut frame that reaches further back than the last is given more', async () => {
  farSide();
  const { v, cx } = await realPane();
  // Slow the first time they are read, as a row whose colours are then kept: each frame
  // gets a few rows further.
  const read = new Set();
  const rows = Array.from({ length: 40 }, (_, i) => ({
    id: `warm${i}`,
    kind: 'text',
    rev: 1,
    get text() {
      if (!read.has(i)) clock.now += 5;
      read.add(i);
      return `answer ${i}`;
    },
  }));
  v.session.state.items.push(...rows);
  v.render(cx);
  assert.equal(read.size < 40, true);
  framesIn(v, cx, 60_000);
  assert.equal(read.size, 40, 'the frames went on until every row was drawn');
  assert.equal(framesIn(v, cx, 60_000), 0);
});

test('frames: the clock draws the working line each second, and nothing while a card waits', async () => {
  farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  s.run.state = 'running';
  s.run.since = Date.now();
  v.render(cx);
  framesIn(v, cx, 5000);
  const working = framesIn(v, cx, 10_000);
  assert.equal(
    working >= 9 && working <= 11,
    true,
    `${working} frames in 10 s of work`
  );
  // A card left overnight: the working line is not drawn, nothing counts up.
  s.run.state = 'requires_action';
  s.asks.push({
    id: 'ask1',
    kind: 'permission',
    tool: 'Bash',
    input: { command: 'ls' },
    at: Date.now(),
  });
  v.render(cx);
  cx.elapse(2000); // the card's own first moments (it takes no key at once)
  v.render(cx);
  assert.equal(framesIn(v, cx, 60_000), 0);
});

test('frames: a pane opened without props stops looking for its tab once it has started', () => {
  farSide();
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  // (No clock of its own for the look: a frame asks for it, 5P8. The one it has is the
  // clock by which it speaks for other panes' stand-ins while it waits:
  // pane6-agent-pane.test.mjs.)
  assert.deepEqual(cx.every(), [1000]);
  // Not on screen yet: nothing looks.
  cx.elapse(1000);
  assert.equal(v.ready, false);
  assert.deepEqual(cx.every(), [1000]);
  // On screen, and the app does not name its tab yet (no space is listed): it looks
  // after the frame, and asks for another (5R4).
  const asked = cx.notified;
  v.render(cx);
  cx.elapse(120);
  assert.equal(v.ready, false);
  assert.equal(cx.notified, asked + 1);
  assert.deepEqual(cx.every(), [1000]);
  globalThis.__spaces = [{ id: 'sp', active: true, folder: '/w', tabs: [{ id: 'its-own', active: true }] }];
  v.render(cx);
  cx.elapse(120);
  globalThis.__spaces = undefined;
  assert.equal(v.ready, true);
  assert.equal(cx.every().includes(120), false, 'the 120 ms timer still runs');
});

test('a pane opened without props takes the tab its frame was drawn in, never the one shown a moment later', () => {
  farSide();
  const show = tab => {
    globalThis.__spaces = [
      {
        id: 'sp',
        active: true,
        folder: '/w',
        tabs: ['A', 'B'].map(id => ({ id, active: id === tab })),
      },
    ];
  };
  // What the app keeps for the mod: here, the conversation tab B's own pane made earlier.
  const kept = new Map([['tab:B', JSON.stringify({ slot: 'slot-of-b', cwd: '/b', machine: null })]]);
  const storage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: key => void kept.delete(key),
  };
  try {
    const cx = context();
    const v = new MyClaude();
    v.init({}, cx);
    // Its tab is shown for a frame, then the next tab is (two quick tab keys after the
    // app started): the pane is not B's, and waits until it is drawn again.
    show('A');
    v.render(cx);
    show('B');
    cx.elapse(120);
    assert.equal(v.ready, false);
    cx.elapse(1000);
    assert.equal(v.ready, false);
    assert.equal(globalThis.__shared?.['my-claude.tabs']?.A ?? null, null, 'nothing was made up meanwhile');
    // Shown again, and still shown a moment later: it is tab A's pane.
    show('A');
    v.render(cx);
    cx.elapse(120);
    assert.equal(v.ready, true);
    assert.equal(v.p.tab, 'A');
    assert.notEqual(v.slot, 'slot-of-b');
    assert.equal(globalThis.__shared['my-claude.tabs'].A.slot, v.slot, 'kept for every copy, at once');
    v.session.close();

    // What the app says of the shown tab may be a moment old at the first frame (it
    // still names the tab before): the pane asks to be drawn again and starts then.
    const late = new MyClaude();
    const cx2 = context();
    late.init({}, cx2);
    show('B');
    late.render(cx2);
    show('A');
    const asked = cx2.notified;
    cx2.elapse(120);
    assert.equal(late.ready, false);
    assert.ok(cx2.notified > asked, 'it asks for another frame');
    late.render(cx2);
    cx2.elapse(120);
    assert.equal(late.ready, true);
    assert.equal(late.p.tab, 'A');
    late.session.close();
  } finally {
    globalThis.__spaces = undefined;
    globalThis.__shared = undefined;
    globalThis.localStorage = storage;
  }
});

test('frames: the installed fonts are read once for a font that was asked for, not at every frame', () => {
  const before = globalThis.__fontsRead ?? 0;
  for (let frame = 0; frame < 50; frame += 1) assert.equal(proseFont('Comic Neue'), 'Comic Neue');
  assert.equal((globalThis.__fontsRead ?? 0) - before, 1);
  // One that is not installed: the pane's own choice, and that too is kept.
  for (let frame = 0; frame < 50; frame += 1) assert.equal(proseFont('Not Installed'), 'Inter');
  assert.equal((globalThis.__fontsRead ?? 0) - before, 2);
  assert.equal(proseFont(undefined), 'Inter');
});

test('frames: rows are described with the home folder the daemon said', async () => {
  farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  s.items.push({
    id: 'tool:r',
    kind: 'tool',
    toolId: 'r',
    name: 'Read',
    rev: 1,
    state: 'done',
    input: { file_path: '/data/people/dor/notes/a.md' },
    result: { content: 'x' },
  });
  v.render(cx);
  assert.equal(v.home, null);
  assert.equal(
    v.cache.get('tool:r|describe').value.detail,
    '/data/people/dor/notes/a.md'
  );
  // The daemon's word arrives: what was described without it is described again.
  s.session.home = '/data/people/dor';
  v.render(cx);
  assert.equal(v.home, '/data/people/dor');
  assert.equal(v.cache.get('tool:r|describe').value.detail, '~/notes/a.md');
});

test('background: one call asked to go on in the background, and Claude Code moved nothing: said', async () => {
  const far = farSide({
    control: {
      background_tasks: request =>
        request.tool_use_id
          ? { backgrounded: request.tool_use_id === 'toolu_1' }
          : {},
    },
  });
  const { v, cx } = await realPane();
  await v.toBackground('toolu_9', cx);
  assert.equal(
    v.error,
    'Not moved to the background: it is not running in the foreground any more'
  );
  v.error = null;
  await v.toBackground('toolu_1', cx);
  assert.equal(v.error, null);
  // All of them (Ctrl+B, /background): the answer is empty, and that is a yes.
  await v.toBackground(null, cx);
  assert.equal(v.error, null);
  assert.deepEqual(
    far.asked
      .filter(a => a.op === 'control')
      .map(a => a.request.tool_use_id ?? null),
    ['toolu_9', 'toolu_1', null]
  );
});
