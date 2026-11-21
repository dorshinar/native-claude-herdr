// tools/test.sh node
// The scroll area's children and what scroll.js is told of them. Each child says its
// height after a layout, and scroll.js keeps it under the child's name (what it is: the
// top, "Show earlier", a row, a message on its way, the working line, the end): a child
// told under another's name shifts every size the view is placed by. Read here from what
// a frame draws: what each child holds, against the name it was told under.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, outgoing, realPane } from './stubs/pane.mjs';
import { given, ids, texts } from './stubs/tree.mjs';

holdClock();

const rows = n =>
  Array.from({ length: n }, (_, i) =>
    i % 10
      ? { id: `a${i}`, kind: 'text', rev: 1, text: `answer ${i}` }
      : {
          id: `u${i}`,
          kind: 'user',
          rev: 1,
          uuid: `uuid-${i}`,
          text: `question ${i}`,
        }
  );

async function pane(n = 0) {
  farSide();
  const { v, cx } = await realPane();
  v.session.state.items.push(...rows(n));
  if (n) v.session.state.run.state = 'idle';
  return { v, cx };
}

// What a child of the scroll area is, by what it holds: the name scroll.js must have for it.
function whatItIs(v, kid) {
  const own = ids(kid);
  const said = texts(kid);
  const has = id => own.includes(`${v.key}-${id}`);
  // (With nothing said yet the note of a sleeping conversation is in the greeting's child.)
  if (said.includes('What should we build?') || said.includes('Starting Claude Code…'))
    return 'empty';
  if (has('top')) return 'top';
  if (has('end')) return 'end';
  if (has('earlier')) return 'earlier';
  if (has('later')) return 'later';
  if (has('working')) return 'working';
  if (has('stopped') || has('offline') || has('frozen')) return 'stopped';
  if (said.includes('Reading the conversation…')) return 'loading';
  const out = v.session.outbox.find(m => has(`user-${m.uuid}`));
  if (out) return `out-${out.uuid}`;
  const row = v.session.state.items.find(r => said.includes(r.text));
  return row ? `row-${row.id}` : `? ${own[0] ?? said[0]}`;
}

// One frame: the children as drawn, what each is, and what scroll.js was told.
function frame({ v, cx }) {
  const root = v.render(cx);
  const kids = given(root, `${v.key}-scroll`, 'children')[0];
  return {
    kids,
    are: kids.map(kid => whatItIs(v, kid)),
    // Each child's own id (the kit tells a child by it when it says its size).
    named: kids.map(kid => ids(kid)[0]),
  };
}

// The handler a child was given for its size, called as the kit would after a layout.
function sizeOf(root, v, i, px, cx) {
  const kids = given(root, `${v.key}-scroll`, 'children')[0];
  const id = ids(kids[i])[0];
  given(root, id, 'on_size_change')[0]({ width: 800, height: px }, cx);
}

function agrees(p, why) {
  const { v, cx } = p;
  const drawn = frame(p);
  assert.deepEqual(
    v.pos.keys,
    drawn.are,
    `${why}: the names told are what the children are`
  );
  assert.equal(
    v.pos.heights.length,
    drawn.kids.length,
    `${why}: as many heights as children`
  );
  // Every child has an id of its own, made of its name.
  drawn.named.forEach((id, i) => {
    const want =
      i === 0 || i === drawn.kids.length - 1
        ? `${v.key}-${drawn.are[i]}`
        : `${v.key}-kid-${drawn.are[i]}`;
    if (drawn.are[i] !== 'empty') assert.equal(id, want, `${why}: child ${i}`);
  });
  // The row a child draws is named at that child's place, and nowhere else.
  drawn.are.forEach((what, i) => {
    const row = what.startsWith('row-') ? what.slice(4) : undefined;
    assert.equal(
      v.pos.names[i] ?? undefined,
      row,
      `${why}: the row of child ${i} (${what})`
    );
  });
  // A height said by child i is kept under that child's name.
  const root = v.render(cx);
  drawn.are.forEach((what, i) => {
    if (what === 'empty') return;
    sizeOf(root, v, i, 300 + i, cx);
    assert.equal(
      v.pos.sizes.get(what),
      300 + i,
      `${why}: the size of child ${i} is ${what}'s`
    );
  });
  return drawn.are;
}

test('children: every child of the scroll area is told to scroll.js under the name of what it draws', async () => {
  // More rows than a frame draws, the history still being read, a message on its way and
  // one that did not go, the conversation asleep.
  const p = await pane(200);
  const { v } = p;
  v.session.state.history.loading = true;
  outgoing(v.session, {
    uuid: 'p1',
    text: 'on its way',
    images: [],
    files: [],
    at: Date.now(),
    failed: null,
  });
  outgoing(v.session, {
    uuid: 'f1',
    text: 'did not go',
    images: [],
    files: [],
    at: Date.now(),
    failed: 'no link',
  });
  v.session.link = 'stopped';
  const are = agrees(p, 'asleep');
  assert.deepEqual(are.slice(0, 3), ['top', 'earlier', 'loading']);
  assert.deepEqual(are.slice(-4), ['out-p1', 'out-f1', 'stopped', 'end']);
  assert.ok(are.filter(what => what.startsWith('row-')).length >= 6);
});

test('children: the working line, and the page before the newest rows', async () => {
  const p = await pane(200);
  const { v } = p;
  v.session.state.run.state = 'running';
  v.session.state.run.since = Date.now();
  outgoing(v.session, {
    uuid: 'f1',
    text: 'did not go',
    images: [],
    files: [],
    at: Date.now(),
    failed: 'no link',
  });
  const working = agrees(p, 'working');
  assert.deepEqual(working.slice(-3), ['out-f1', 'working', 'end']);
  assert.equal(working.includes('later'), false);
  // Paged back past what a frame draws: "Show later" under the rows, and no working
  // line there (the end is not among the rows drawn).
  // (With an end of its own: a view that never leaves the end would be paged for ever.)
  for (let n = 0; !v.pos.skip && n < 1000; n += 1) {
    v.pos.page('earlier');
    v.render(p.cx);
  }
  const paged = agrees(p, 'paged back');
  assert.deepEqual(paged.slice(-3), ['out-f1', 'later', 'end']);
  assert.equal(paged.includes('working'), false);
});

test('children: a folded run of steps is a child by its own name, and draws no row', async () => {
  const p = await pane(0);
  const { v } = p;
  const step = i => ({
    id: `tool:r${i}`,
    kind: 'tool',
    toolId: `r${i}`,
    name: 'Read',
    rev: 1,
    state: 'done',
    input: { file_path: `/w/f${i}.js` },
    result: { content: 'x' },
  });
  v.session.state.items.push(
    { id: 'u0', kind: 'user', rev: 1, uuid: 'uuid-0', text: 'question 0' },
    ...[1, 2, 3, 4, 5, 6].map(step),
    { id: 'a7', kind: 'text', rev: 1, text: 'answer 7' },
    { id: 'turn8', kind: 'turn', rev: 1, ms: 1000, cost: 0.1 },
    { id: 'u9', kind: 'user', rev: 1, uuid: 'uuid-9', text: 'question 9' },
    { id: 'a10', kind: 'text', rev: 1, text: 'answer 10' }
  );
  v.session.state.run.state = 'idle';
  const root = v.render(p.cx);
  const kids = given(root, `${v.key}-scroll`, 'children')[0];
  const run = v.pos.keys.find(key => /^row-.*(run|fold)/.test(key)) ?? null;
  assert.ok(run, `a run's line among ${v.pos.keys}`);
  const at = v.pos.keys.indexOf(run);
  assert.equal(ids(kids[at])[0], `${v.key}-kid-${run}`);
  assert.equal(
    v.pos.names[at] ?? null,
    null,
    'its line draws no row of the conversation'
  );
  assert.equal(v.pos.heights.length, kids.length);
});

test('children: an empty pane has the greeting and the end, and names no row', async () => {
  const p = await pane(0);
  const { v, cx } = p;
  const drawn = frame(p);
  assert.deepEqual(drawn.are, ['empty', 'end']);
  assert.deepEqual(v.pos.keys, ['empty', 'end']);
  assert.equal(v.pos.names.some(name => name != null), false);
  assert.equal(v.pos.heights.length, 2);
  // (Its end is a line of 1 px: nothing is under a greeting.)
  assert.deepEqual(given(v.render(cx), `${v.key}-end`, 'h'), [1]);
  // Asleep with nothing said yet: the note stands under the greeting, in the same child.
  v.session.link = 'stopped';
  const asleep = frame(p);
  assert.deepEqual(asleep.are, ['empty', 'end']);
  assert.ok(ids(asleep.kids[0]).includes(`${v.key}-stopped`));
  assert.deepEqual(v.pos.keys, ['empty', 'end']);
});

test('children: a row brought to the top with part of it above the edge: the child before it is that much taller', async () => {
  // The first row drawn: the top itself grows.
  const first = await pane(20);
  first.v.render(first.cx);
  first.v.pos.bring = { id: 'u0', into: 40 };
  let root = first.v.render(first.cx);
  assert.deepEqual(given(root, `${first.v.key}-top`, 'h'), [56]);
  assert.equal(first.v.pos.keys[1], 'row-u0');
  // A later row: the row before it has as much room under it, and keeps its own name.
  const later = await pane(20);
  later.v.render(later.cx);
  later.v.pos.bring = { id: 'u10', into: 40 };
  root = later.v.render(later.cx);
  const at = later.v.pos.keys.indexOf('row-u10');
  assert.ok(at > 1);
  assert.deepEqual(given(root, `${later.v.key}-top`, 'h'), [16]);
  assert.deepEqual(
    given(root, `${later.v.key}-kid-${later.v.pos.keys[at - 1]}`, 'pb'),
    [40]
  );
  // The row itself is as tall as the view for this frame.
  assert.deepEqual(given(root, `${later.v.key}-kid-row-u10`, 'h'), [500]);
  assert.equal(later.v.pos.names[at], 'u10');
});
