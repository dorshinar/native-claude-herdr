// tools/test.sh node
// What a frame of the pane costs, in calls of the kit (counted as the rows5b tests count):
// - a row with a picture was drawn by the pane at every frame, with the frame's sum as
//   all it had: "Show 60 more lines" on one step of an agent with a screenshot among its
//   steps showed 28 of the 60 and said "fold another block first" with no other block
//   paged, and every frame drew the whole row again. It has its own view now;
// - a row that draws a block's lines draws the block's frame too, which the frame's sum
//   did not count: a command's row with its output was 135 calls and counted as 95.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, countFrames, editor, says, words } from './stubs/heavy.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { CAPS, ids } = await import('../mod/rowparts.js');
const { frameCalls } = await import('../mod/transcript.js');
const frames = countFrames(MyClaude);

const shot = parent => ({
  id: 'tool:shot',
  kind: 'tool',
  toolId: 'shot',
  name: 'Read',
  rev: 1,
  state: 'done',
  parent,
  input: { file_path: '/w/shot.png' },
  result: {
    content: [
      {
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/png',
          path: '/state/blobs/shot.png',
        },
      },
    ],
  },
});

test('an agent with a screenshot among its steps: "Show 60 more lines" on one step shows the sixty, and the pane does not draw the row at every frame', () => {
  const agent = editor('ag0', 15, { state: 'done' });
  agent.children.unshift(shot('ag0'));
  const d = drive([...conversation(4), agent]);
  d.state.run.state = 'idle';
  d.v.open.set(ids.tool(d.v.key, agent), true);
  d.v.userScrolled();
  d.draw();
  d.run(600);
  assert.ok(d.v.rows.views.has(agent), 'the row has its own view');
  const step = agent.children.at(-8);
  const name = ids.all(ids.tool(d.v.key, step));
  const lines = () =>
    words(callsOf(d, agent)).filter(w => w.includes(`"text ${step.toolId}-`))
      .length;
  assert.equal(says(callsOf(d, agent), `${name}:more`), 'Show 60 more lines');
  d.clickOn(`${name}:more`);
  d.run(600);
  // (It showed 28 of them, and "32 more lines: fold another block first".)
  assert.equal(lines(), 60, 'every line of the step');
  assert.equal(
    words(callsOf(d, agent)).some(w => w.includes('fold another block first')),
    false,
    'nothing is held back: no other block is paged'
  );
  // A frame of the pane holds the row's view, and draws none of the row itself. (It drew
  // all of it, at every frame: 8,419 calls.)
  frames.clear();
  d.draw();
  assert.ok(
    frames.calls.at(-1) < 1500,
    `${frames.calls.at(-1)} calls for a frame of the pane`
  );
});

// A command that printed thirty lines: its row shows the first ten by itself.
const printed = i =>
  Array.from({ length: 30 }, (_, n) => `printed ${i}-${n}`).join('\n');
const bash = i => ({
  id: `tool:b${i}`,
  kind: 'tool',
  toolId: `b${i}`,
  name: 'Bash',
  rev: 1,
  state: 'done',
  input: { command: 'ls -la' },
  result: { content: printed(i), structured: { stdout: printed(i), stderr: '' } },
});

test("the first frame of a pane of rows that each draw a block: what it draws itself is about what a frame may, the blocks' frames counted", () => {
  frames.clear();
  const rows = Array.from({ length: 80 }, (_, i) => bash(i));
  const d = drive(rows);
  // (drive draws a first frame of the forty rows a window has: a pane told to draw
  // eighty starts over.)
  // (fold24: eighty commands in a row are one line, and a command no longer shows its
  // output by itself: the frame of eighty blocks is one of the look before.)
  d.v.toolsOpen = true;
  d.v.rows.drop();
  d.v.pos.rows(80);
  frames.clear();
  d.v.render(d.cx);
  const first = frames.calls[0];
  // What the pane draws besides its rows is under a thousand calls.
  // (Each row was counted as 95 calls and took 135: 63 rows, 9,400 calls.)
  assert.ok(
    first < frameCalls() * 1.25,
    `${first} calls for the first frame, of ${frameCalls()} it may draw of rows`
  );
  assert.ok(
    first > frameCalls() * 0.75,
    `${first}: it still draws what it may`
  );
  assert.equal(CAPS.row, frameCalls());
});
