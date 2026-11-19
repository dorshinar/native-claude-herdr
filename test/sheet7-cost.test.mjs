// tools/test.sh node test/sheet7-cost.test.mjs
// What "Background work" costs a frame with steps that were read from the agent's file
// (mod/steps.js): a page of sixty steps with long diffs is paged and paid as the log's own
// steps are, a screen at a time under the sheet's budget. Counted as
// test/rows5b-sheet.test.mjs counts: every call of the kit for one drawing of the sheet.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { code, edit, read, watching, words } from './stubs/heavy.mjs';
import { stateOf } from './stubs/views.mjs';

const { ids } = await import('../mod/rowparts.js');
const { sheetTick, sheetView } = await import('../mod/sheet.js');
const { earlierFor, tookPage } = await import('../mod/steps.js');

function sheetCalls(d) {
  const kit = globalThis.__kit;
  const from = kit.calls.length;
  sheetView(d.v, d.v.t);
  return kit.calls.splice(from);
}
// The edits `from` up to but not `to`, as rows of the log (stubs/heavy.mjs)…
const rows = (from, to) =>
  Array.from({ length: to - from }, (_, i) =>
    edit(`e${from + i}`, { parent: 'ag' })
  );
// …and as an agent's file has them: the call, and its answer with the diff of sixty lines.
const filed = (from, to) =>
  Array.from({ length: to - from }, (_, i) => {
    const name = `e${from + i}`;
    return [
      {
        type: 'assistant',
        uuid: `${name}-a`,
        message: {
          id: `m-${name}`,
          content: [
            {
              type: 'tool_use',
              id: name,
              name: 'Edit',
              input: {
                file_path: `/w/src/${name}.ts`,
                old_string: 'a',
                new_string: 'b',
              },
            },
          ],
        },
      },
      {
        type: 'user',
        uuid: `${name}-r`,
        message: {
          content: [{ type: 'tool_result', tool_use_id: name, content: 'ok' }],
        },
        toolUseResult: {
          filePath: `/w/src/${name}.ts`,
          structuredPatch: [
            {
              oldStart: 10,
              newStart: 10,
              oldLines: 30,
              newLines: 30,
              lines: code(60, `${name}-`).map((l, k) =>
                k % 3 === 0 ? `-${l}` : k % 3 === 1 ? `+${l}` : ` ${l}`
              ),
            },
          ],
        },
      },
    ];
  }).flat();
// Which edits a drawing shows, by the files only they name.
const shown = calls => {
  const all = words(calls);
  const out = [];
  for (let n = 0; n < 80; n += 1)
    if (all.some(w => w.endsWith(`src/e${n}.ts`))) out.push(n);
  return out;
};

// An agent that ended, its last fifteen edits in the log, and (`read`) the sixty before
// them read from its file; or with all seventy-five in the log.
function agents() {
  const whole = watching(drive, conversation, rows(0, 75), { running: false });
  const paged = watching(drive, conversation, rows(60, 75), { running: false });
  // (The driver's pane shows a recording: here it is a conversation with a file.)
  paged.d.v.session.recorded = false;
  paged.d.state.session.id = 'sess';
  const rec = earlierFor(paged.d.v, paged.agent, 'agent1');
  assert.ok(rec);
  return { whole, paged, rec };
}
const backOf = d =>
  ids.stepsBack(ids.steps(ids.tool(d.v.key, { id: 'tool:ag' })));

test('a page of sixty edits read from the file costs the sheet nothing until it is paged to', () => {
  const { paged, rec } = agents();
  const before = sheetCalls(paged.d);
  assert.deepEqual(
    shown(before),
    Array.from({ length: 15 }, (_, i) => 60 + i)
  );
  assert.ok(words(before).includes('Show earlier steps'));
  tookPage(rec, { steps: filed(0, 60), before: 4096 });
  const after = sheetCalls(paged.d);
  assert.deepEqual(shown(after), shown(before), 'the same steps show');
  assert.ok(words(after).includes('Show 15 earlier steps (60 not shown)'));
  // (One paging line in the place of the other.)
  assert.ok(
    Math.abs(after.length - before.length) <= 4,
    `${before.length} calls before, ${after.length} after`
  );
  assert.ok(after.length < 6000, `${after.length} calls`);
});

test('paged into, the steps that were read cost what the same steps cost from the log', () => {
  const { whole, paged, rec } = agents();
  tookPage(rec, { steps: filed(0, 60), before: null });
  paged.d.draw();
  const costs = [];
  // A page back at a time, down to the agent's first steps.
  for (let page = 1; page <= 4; page += 1) {
    for (const { d } of [whole, paged]) d.clickOn(`${backOf(d)}:earlier`);
    const [log, read] = [whole, paged].map(({ d }) => sheetCalls(d));
    assert.deepEqual(shown(read), shown(log), `page ${page}`);
    // (Thirty edits' own lines, with one page open: what test/feat1-tasks-cost.test.mjs
    // holds a page of earlier steps to.)
    assert.ok(read.length < 7000, `${read.length} calls at page ${page}`);
    // At the first steps the line that says nothing is earlier is all that differs.
    assert.ok(
      read.length - log.length <= (page === 4 ? 20 : 0),
      `page ${page}: ${read.length} calls with the page read, ${log.length} from the log`
    );
    costs.push(read.length);
  }
  assert.deepEqual(
    shown(sheetCalls(paged.d)),
    Array.from({ length: 15 }, (_, i) => i)
  );
  assert.ok(
    words(sheetCalls(paged.d)).includes(
      'No earlier steps: the agent began here.'
    )
  );
  // (Counted: 6,127 calls with thirty edits showing, 4,126 and 4,114 with fifteen: as
  // from the log.)
  assert.ok(Math.max(...costs) < 6200, `${costs}`);
});

test("a step that was read and is unfolded by hand is held to the sheet's sums as any", () => {
  const { paged, rec } = agents();
  tookPage(rec, { steps: filed(0, 60), before: null });
  const d = paged.d;
  d.draw();
  d.clickOn(`${backOf(d)}:earlier`);
  d.clickOn(`${backOf(d)}:earlier`);
  // The newest of the steps that show (edit 44) is paged: "Show 32 more lines".
  d.clickOn(`${d.v.key}-tool-tool:e44:all:more`);
  const calls = sheetCalls(d);
  assert.ok(calls.length < 6000, `${calls.length} calls`);
  assert.ok(shown(calls).includes(44));
});

// -- a second with the sheet open ---------------------------------------------------------------------

test("a second with the sheet open on a running agent costs the clocks' own drawing, not the pane's frame", () => {
  // The sheet's costliest drawing (test/rows5b-sheet.test.mjs): fourteen edits and a file
  // that was read, paged; the agent runs in the background, the turn is at rest.
  const { d } = watching(drive, conversation, [
    ...rows(0, 14),
    read('r', { parent: 'ag' }),
  ]);
  const file = `${d.v.key}-tool-tool:r`;
  d.clickOn(file);
  d.clickOn(`${file}:all:more`);
  d.draw();
  // What each second cost: a frame of the pane, the sheet's whole drawing in it.
  const frame = d.seen.own;
  assert.ok(frame > 6000 && frame < 6600, `${frame} calls for the pane's frame`);
  // The pane's frames that are asked for, from here on.
  let asked = 0;
  const notify = d.cx.notify;
  d.cx.notify = target => {
    if (target === undefined) asked += 1;
    return notify(target);
  };
  // What the app does between two frames of the pane: the views that were told describe
  // themselves.
  const paint = () => {
    d.cx.timer.after(0, () => {});
    d.run(0);
  };
  // The first second: the clocks are made (the agent's in its line, and in the head),
  // and one frame of the pane takes them in.
  sheetTick(d.v, d.cx);
  assert.equal(asked, 1);
  d.draw();
  asked = 0;
  const clocks = d
    .mounted()
    .filter(entity => stateOf(entity).view.constructor.name === 'Clock');
  assert.equal(clocks.length, 2);
  // Ten seconds: no frame of the pane, and each second the clocks alone.
  const drawn = clocks.map(entity => stateOf(entity).draws);
  let calls = 0;
  for (let n = 0; n < 10; n += 1) {
    sheetTick(d.v, d.cx);
    paint();
    for (const entity of clocks) calls += stateOf(entity).calls.length;
  }
  assert.equal(asked, 0, 'no frame of the pane');
  assert.deepEqual(
    clocks.map(entity => stateOf(entity).draws),
    drawn.map(n => n + 10)
  );
  // (Counted: 6,346 calls a second before, 10 after: five for each clock.)
  assert.equal(calls / 10, 10, `${calls / 10} calls of the kit a second`);
});
