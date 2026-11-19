// tools/test.sh node
// Where a scroll area stands is told by pointer events (the kit has no scroll position):
// one over the area names the box of what it scrolls, one over the element around it the
// box it scrolls in. The conversation, a card's body and the list of "Background work"
// each worked that out for themselves, and only the conversation heard a move, a press
// and a release. One owner now (mod/ui.js `ported`): every area hears all four.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

holdClock();

await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');
const { applyLines } = await import('../mod/store.js');
const { porter } = await import('../mod/ui.js');

// -- the one owner ---------------------------------------------------------------------------------

test('porter: the two boxes of a pointer event say how far down the area stands, for every kind of event', () => {
  const heard = [];
  const port = porter((kind, at) => heard.push([kind, at]));
  const over = (kind, e = {}) => {
    port.holds({
      ...e,
      bounds: { x: 0, y: 100 - 250, width: 600, height: 1000 },
    });
    port.says(kind)(
      { ...e, bounds: { x: 0, y: 100, width: 600, height: 400 } },
      {}
    );
  };
  over('wheel', { delta: { y: -30 } });
  over('move');
  over('press');
  over('release');
  const at = { top: 250, total: 1000, viewH: 400 };
  assert.deepEqual(heard, [
    ['wheel', { ...at, dy: -30 }],
    ['move', { ...at, dy: 0 }],
    ['press', { ...at, dy: 0 }],
    ['release', { ...at, dy: 0 }],
  ]);
  // An event that only the element around the area hears (over what floats above the
  // area) says nothing of where it stands; nor does one whose area was heard for the
  // event before.
  heard.length = 0;
  port.says('move')({ bounds: { x: 0, y: 100, width: 600, height: 400 } }, {});
  port.says('wheel')({ delta: { y: 12 } }, {});
  assert.deepEqual(heard, [
    ['move', null],
    ['wheel', null],
  ]);
});

// -- "Background work" -----------------------------------------------------------------------------

const lines = (fixture, until = Infinity, from = 0) =>
  fs
    .readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(line => {
      const seq = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
      return line && seq <= until && seq > from;
    })
    .join('\n');

// The recorded background agent while it runs (three steps so far), the sheet open on it.
const AGENT = 'ab724c41ed5f5ebbb';
async function watching() {
  farSide();
  const { v, cx } = await realPane({
    fixture: 'background.jsonl',
    until: 1139,
  });
  v.openTasks(cx, AGENT);
  await cx.settle();
  const more = (from, to) => {
    applyLines(v.session.state, lines('background.jsonl', to, from));
    v.changed();
  };
  return { v, cx, more };
}
// Where the sheet's list was sent to (the kit's `scroll_to_item`), all of it so far.
const sentTo = v =>
  elements(sheetView(v, theme))
    .find(el => el.kind === 'ScrollHandle.new')
    .calls.filter(([name]) => name === 'scroll_to_item')
    .map(([, args]) => args[0]);
// A pointer event over the list: the area hears it, then the element around it. The list
// is 1,000 px tall in a box of 400, `top` px down.
function point(v, cx, name, top, e = {}) {
  const drawing = elements(sheetView(v, theme));
  const last = id =>
    drawing
      .find(el =>
        el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-${id}`)
      )
      .calls.filter(([n]) => n === name)
      .pop()[1]
      .at(-1);
  last('tasks-scroll')(
    { ...e, bounds: { x: 0, y: 100 - top, width: 600, height: 1000 } },
    cx
  );
  last('tasks')(
    { ...e, bounds: { x: 0, y: 100, width: 600, height: 400 } },
    cx
  );
}
// A press outside the element along the list's right edge, as one on the list's scrollbar
// is: `x` px from the left of the 600 the list is wide.
function pressOut(v, cx, x, y = 300) {
  const hears = elements(sheetView(v, theme)).filter(el =>
    el.calls.some(([n]) => n === 'on_mouse_down_out')
  );
  for (const el of hears)
    el.calls.find(([n]) => n === 'on_mouse_down_out')[1][0](
      { position: { x, y }, bounds: { x: 600, y: 100, width: 0, height: 400 } },
      cx
    );
  return hears.length;
}
// Whether the next frame sends the list after the newest step.
const follows = v => {
  const before = sentTo(v).length;
  return sentTo(v).length > before;
};

test('a drag of the scrollbar in "Background work": let go up the list, the view is the person\'s; let go at the end, it goes after the newest step again', async () => {
  const { v, cx } = await watching();
  assert.equal(follows(v), true);
  // The pointer comes over the list (at its end, where following keeps it), the thumb is
  // dragged up (which says nothing while it lasts) and let go 200 px down the list.
  point(v, cx, 'on_mouse_move', 600);
  point(v, cx, 'on_mouse_up', 200);
  assert.equal(v.kept.tasks.follow, false);
  // (The next frame took the list back to its end: the drag was not heard.)
  assert.equal(follows(v), false, 'nothing sends the list to its end');
  // Dragged back down to the end.
  point(v, cx, 'on_mouse_move', 200);
  point(v, cx, 'on_mouse_up', 598);
  assert.equal(follows(v), true);
  v.session.close();
});

test('a press on the scrollbar of "Background work" puts the list in the person\'s hand at once: no frame takes it back to the end while the drag lasts', async () => {
  const { v, cx } = await watching();
  point(v, cx, 'on_mouse_move', 600);
  // A press on the list itself, or anywhere else in the window, is no such thing.
  assert.equal(pressOut(v, cx, 300), 1, 'one element hears a press outside it');
  pressOut(v, cx, 700);
  pressOut(v, cx, 595, 50);
  assert.equal(follows(v), true);
  // On the strip at its right edge, the thumb is held. A running entry's clock draws a
  // frame every second: none of them may send the list anywhere. (Each did: the thumb
  // went back to the end under the pointer that dragged it.)
  pressOut(v, cx, 595);
  assert.equal(follows(v), false, 'while the thumb is held');
  cx.elapse(1000);
  assert.equal(follows(v), false, 'a second into the drag');
  // (The press itself, should the list hear it too, says the end is in view: it is, and
  // the thumb is held there.)
  point(v, cx, 'on_mouse_down', 600);
  assert.equal(follows(v), false, 'whatever the press says');
  // Let go up the list: the view stays the person's.
  point(v, cx, 'on_mouse_up', 200);
  assert.equal(follows(v), false);
  // Held again and let go at the end: after the newest step again.
  pressOut(v, cx, 595);
  point(v, cx, 'on_mouse_up', 598);
  assert.equal(follows(v), true);
  // Held and let go where it stands, at the end: the same, at once.
  pressOut(v, cx, 595);
  assert.equal(follows(v), false);
  point(v, cx, 'on_mouse_up', 598);
  assert.equal(follows(v), true);
  // The drag is over: a pointer that passes while the list is short of its end for a
  // moment (text grew after its frame) changes nothing again.
  point(v, cx, 'on_mouse_move', 540);
  assert.equal(follows(v), true, 'a move after the drag is only a move');
  // Held, and let go where the list does not hear it (outside the sheet), at the end:
  // the next move of the pointer over the list says so.
  pressOut(v, cx, 595);
  assert.equal(follows(v), false);
  point(v, cx, 'on_mouse_move', 599);
  assert.equal(follows(v), true);
  v.session.close();
});

test("a move of the mouse, or a click, while the list is not at its end yet does not make the view the person's", async () => {
  const { v, cx } = await watching();
  // Text grew after its frame and the list is not at its end for a moment: the pointer
  // moves, a button is pressed and let go where it stands (a click on a fold).
  point(v, cx, 'on_mouse_move', 560);
  point(v, cx, 'on_mouse_down', 560);
  point(v, cx, 'on_mouse_up', 560);
  assert.equal(follows(v), true, 'still after the newest step');
  // The other way, a look that shows the end is the end: after the wheel went up, a
  // drag that the list did not hear end (let go outside it) is known by the next move.
  point(v, cx, 'on_scroll_wheel', 600, { delta: { y: 300 } });
  assert.equal(follows(v), false);
  point(v, cx, 'on_mouse_move', 599);
  assert.equal(follows(v), true);
  v.session.close();
});

// The agent's row, with `n` steps more than the recording has: commands, numbered.
function longer(v, n) {
  const agent = [...v.session.state.tools.values()].find(
    row => row.name === 'Agent' || row.name === 'Task'
  );
  for (let i = 0; i < n; i += 1) {
    const step = {
      id: `tool:more${i}`,
      kind: 'tool',
      toolId: `more${i}`,
      name: 'Bash',
      rev: 1,
      state: 'done',
      parent: agent.toolId,
      input: { command: `echo ${i}`, description: `Numbered step ${i}` },
      result: { content: `${i}` },
    };
    agent.children.push(step);
    v.session.state.tools.set(step.toolId, step);
  }
  v.session.state.rev += 1;
  v.changed();
  return agent;
}
const numbered = v =>
  texts(sheetView(v, theme))
    .map(word => /^Numbered step (\d+)$/.exec(word)?.[1])
    .filter(Boolean)
    .map(Number);

test('scrolled up on a running agent, the steps the person reads stay: what comes is behind a line, until the view goes after the newest again', async () => {
  const { v, cx } = await watching();
  longer(v, 20);
  // Following: the last fifteen steps.
  assert.deepEqual(
    [Math.min(...numbered(v)), Math.max(...numbered(v))],
    [5, 19]
  );
  // The wheel goes up: the view is the person's, and a frame is asked for (which holds
  // the steps where they are).
  const asked = cx.notified;
  point(v, cx, 'on_scroll_wheel', 600, { delta: { y: 300 } });
  assert.equal(v.kept.tasks.follow, false);
  assert.ok(cx.notified > asked, 'a frame for it');
  const read = numbered(v);
  // Three steps more arrive. (The window of the last fifteen moved on with each: the
  // step being read went away under the eye.)
  longer(v, 0);
  const agent = [...v.session.state.tools.values()].find(
    row => row.name === 'Agent' || row.name === 'Task'
  );
  for (let i = 20; i < 23; i += 1) {
    const step = {
      id: `tool:more${i}`,
      kind: 'tool',
      toolId: `more${i}`,
      name: 'Bash',
      rev: 1,
      state: 'done',
      parent: agent.toolId,
      input: { command: `echo ${i}`, description: `Numbered step ${i}` },
      result: { content: `${i}` },
    };
    agent.children.push(step);
  }
  v.session.state.rev += 1;
  v.changed();
  assert.deepEqual(numbered(v), read, 'the same steps as before');
  assert.ok(
    texts(sheetView(v, theme)).includes('Show 3 later steps'),
    'and a line for what came'
  );
  // Back at the end (the wheel turned down to it): after the newest step again, the
  // window with it.
  point(v, cx, 'on_scroll_wheel', 580, { delta: { y: -30 } });
  assert.equal(v.kept.tasks.follow, true);
  assert.deepEqual(
    [Math.min(...numbered(v)), Math.max(...numbered(v))],
    [8, 22]
  );
  assert.ok(!texts(sheetView(v, theme)).some(word => /later step/.test(word)));
  v.session.close();
});

test('the line for what came, clicked, takes the view after the newest step again', async () => {
  const { v, cx } = await watching();
  longer(v, 20);
  point(v, cx, 'on_scroll_wheel', 600, { delta: { y: 300 } });
  sheetView(v, theme); // (the frame the wheel asked for)
  longer(v, 0);
  const agent = [...v.session.state.tools.values()].find(
    row => row.name === 'Agent' || row.name === 'Task'
  );
  agent.children.push({
    id: 'tool:late',
    kind: 'tool',
    toolId: 'late',
    name: 'Bash',
    rev: 1,
    state: 'done',
    parent: agent.toolId,
    input: { command: 'echo late', description: 'Numbered step 20' },
    result: { content: 'late' },
  });
  v.session.state.rev += 1;
  v.changed();
  const line = elements(sheetView(v, theme)).find(el =>
    el.calls.some(([n, a]) => n === 'id' && String(a[0]).endsWith(':later'))
  );
  line.calls.find(([n]) => n === 'on_click')[1][0]({}, cx);
  sheetView(v, theme); // (the frame the click asked for)
  assert.equal(v.kept.tasks.follow, true);
  assert.deepEqual(
    [Math.min(...numbered(v)), Math.max(...numbered(v))],
    [6, 20]
  );
  v.session.close();
});

test("the open entry's state and its Stop stay in the sheet's head while the list goes after its newest step", async () => {
  const { v, cx } = await watching();
  // The sheet's head is its first row: the title, then what the open entry adds.
  const head = () => {
    const drawing = elements(sheetView(v, theme));
    const at = drawing.findIndex(el =>
      el.calls.some(([n, a]) => n === 'child' && a[0] === 'Background work')
    );
    const end = drawing.findIndex(el =>
      el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-sheet-x`)
    );
    return drawing.slice(at, end);
  };
  const said = () =>
    head().flatMap(el =>
      el.calls
        .filter(([n, a]) => n === 'child' && typeof a[0] === 'string')
        .map(([, a]) => a[0])
    );
  assert.ok(
    said().some(word => /^running /.test(word)),
    `its state: ${said()}`
  );
  assert.ok(said().includes('Stop'));
  assert.ok(said().includes('Show in conversation'));
  // It ends: no clock and no Stop there any more.
  applyLines(v.session.state, lines('background.jsonl', Infinity, 1139));
  v.changed();
  assert.ok(!said().some(word => /^running /.test(word)));
  assert.ok(!said().includes('Stop'));
  void cx;
  v.session.close();
});
