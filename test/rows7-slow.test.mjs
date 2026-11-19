// tools/test.sh node
// A row whose view the kit cut short twice says "This row took too long to draw." in
// its place (test/rows3-views.test.mjs). The line had no way back: what the person had
// opened in the row (a block paged far, a large diagram asked for all the same) was what
// made it slow, and the line that folds it again was gone with the row until the pane was
// loaded again. The line has a button now: what was opened in the row folds, and the row
// is drawn as it shows by itself.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { ids } = await import('../mod/rowparts.js');
const { diagram, diagramCost } = await import('../mod/mermaid-layout.js');

const SAID = 'This row took too long to draw.';
const callsOf = (d, row) => stateOf(d.v.rows.views.get(row).entity).calls;
const wordsOf = calls =>
  calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );

// The kit's part when a view takes longer than it may: the call is ended from outside,
// and nothing more of it runs (as rows3-views.test.mjs has it).
function cutShort(run) {
  try {
    vm.runInContext('run()', vm.createContext({ run }), { timeout: 250 });
  } catch (e) {
    if (e.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
    return true;
  }
  return false;
}

const flow = nodes =>
  [
    'flowchart TD',
    ...Array.from(
      { length: nodes },
      (_, i) => `  N${i}[Node ${i} of the chart]`
    ),
    ...Array.from(
      { length: nodes - 1 },
      (_, i) => `  N${Math.floor(i / 2)} --> N${i + 1}`
    ),
  ].join('\n');

// A pane whose last row is an answer with a large diagram. The row's own view never
// comes to the end of a drawing while `slow()` says so (the pane's own drawing does):
// it stops where it reads the row's text, unless `where` says where else.
function withRow(slow, where = 'text') {
  const said = `A chart:\n\n\`\`\`mermaid\n${flow(300)}\n\`\`\`\n`;
  const d = drive(conversation(6));
  const row = {
    id: 'a-chart',
    kind: 'text',
    rev: 1,
    get text() {
      for (; where === 'text' && d.drawing && slow(d);) {}
      return said;
    },
  };
  d.drawing = false;
  d.cuts = 0;
  d.news([row]);
  const rows = d.v.rows;
  const draw = rows.draw.bind(rows);
  rows.draw = rec => {
    // (Only a drawing that is to be slow has the kit's limit here: on a loaded machine
    // an ordinary one of this row, a diagram of 300 nodes, may take as long.)
    if (rec.row !== row || !slow(d)) return draw(rec);
    let el = null;
    d.drawing = true;
    const cut = cutShort(() => (el = draw(rec)));
    d.drawing = false;
    if (!cut) return el;
    d.cuts += 1;
    return null;
  };
  d.run(500);
  return { d, row, block: ids.md(d.v.key, row, 1) };
}

// The same, slow where the picture of the diagram is drawn while `slow()` says so: the
// row's view comes that far (it has read what is unfolded) and no further.
function withSlowPicture(slow) {
  const made = withRow(() => slow(), 'picture');
  const { d, block } = made;
  // (A source this long is laid out when its picture is asked for: it is here already.)
  const known = d.v.cache.get(`${block}:diagram`);
  const laid = diagram(known.text);
  known.value = laid;
  known.cost = diagramCost(laid);
  const groups = laid.groups;
  Object.defineProperty(laid, 'groups', {
    get() {
      for (; d.drawing && slow(); ) {}
      return groups;
    },
  });
  return made;
}

test('a large diagram asked for all the same, and its drawing is cut short twice: the line that says so folds the row back, and the diagram is its source again', () => {
  const { d, row, block } = withSlowPicture(() => true);
  assert.ok(
    wordsOf(callsOf(d, row)).includes('Draw it anyway'),
    'shown as its source'
  );
  d.clickOn(`${block}:source`);
  d.run(2000);
  assert.equal(d.cuts, 2, 'cut short twice');
  const stuck = wordsOf(callsOf(d, row));
  assert.ok(stuck.includes(SAID));
  // (There was that line and nothing else: the row stayed so.)
  assert.ok(stuck.includes('Fold it'), `the way back: ${stuck}`);
  d.clickOn(`${d.v.key}-slow-${row.id}`);
  d.run(500);
  const back = wordsOf(callsOf(d, row));
  assert.equal(back.includes(SAID), false, 'the row is drawn again');
  assert.ok(
    back.includes('Draw it anyway'),
    'the diagram as its source, as it shows by itself'
  );
  assert.equal(
    d.v.open.has(`${block}:source`),
    false,
    'what was asked for is taken back'
  );
  assert.equal(d.cuts, 2, 'and nothing was cut short again');
});

test("…and when the row's view is new and never came to the end of a drawing (the row came back into the window): what the cut drawing read is what folds", () => {
  let slow = false;
  const { d, row, block } = withSlowPicture(() => slow);
  // Asked for while the machine had time: the picture is drawn.
  d.clickOn(`${block}:source`);
  d.run(500);
  assert.equal(d.cuts, 0);
  assert.ok(wordsOf(callsOf(d, row)).includes('Source'));
  // Every view goes, as a row's does that leaves the window; the pane draws the rows
  // itself for a frame, and the row's new view is too slow from its first drawing on.
  slow = true;
  d.v.rows.drop();
  d.draw();
  d.run(2000);
  assert.equal(d.cuts, 2);
  const stuck = wordsOf(callsOf(d, row));
  assert.ok(stuck.includes(SAID));
  assert.ok(stuck.includes('Fold it'), `${stuck}`);
  d.clickOn(`${d.v.key}-slow-${row.id}`);
  d.run(500);
  assert.ok(wordsOf(callsOf(d, row)).includes('Draw it anyway'));
  assert.equal(d.v.open.has(`${block}:source`), false);
});

test('a row cut short twice with nothing open in it offers to try again, and is tried at the click, not five seconds later', () => {
  let slow = false;
  const { d, row } = withRow(() => slow);
  slow = true;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(2000);
  assert.equal(d.cuts, 2);
  const stuck = wordsOf(callsOf(d, row));
  assert.ok(stuck.includes(SAID));
  assert.ok(stuck.includes('Try again'), `${stuck}`);
  assert.equal(stuck.includes('Fold it'), false);
  // The machine has time again.
  slow = false;
  d.clickOn(`${d.v.key}-slow-${row.id}`);
  d.run(200);
  assert.equal(
    wordsOf(callsOf(d, row)).includes(SAID),
    false,
    'drawn at the click'
  );
});

test('a block paged far by hand in a row that is then cut short: the fold takes the pages back', () => {
  let slow = false;
  const { d, row, block } = withRow(() => slow);
  // The diagram's source, paged three times.
  const name = ids.all(block);
  for (let page = 0; page < 3; page += 1) {
    d.clickOn(`${name}:more`);
    d.run(300);
  }
  assert.equal(d.v.open.get(name), 3);
  slow = true;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  d.run(2000);
  assert.ok(wordsOf(callsOf(d, row)).includes('Fold it'));
  slow = false;
  d.clickOn(`${d.v.key}-slow-${row.id}`);
  d.run(500);
  assert.equal(d.v.open.has(name), false, 'the block is folded again');
  const back = wordsOf(callsOf(d, row));
  assert.ok(
    back.includes('Show 100 more lines (560 not shown)'),
    `${back.filter(w => w.startsWith('Show'))}`
  );
});
