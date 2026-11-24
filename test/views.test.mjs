// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// The rows' own views (mod/rowviews.js) against the kit's nested views as the stand-ins
// have them (stubs/views.mjs): what a frame of the pane draws again, when a row's view is
// told, when it is released, and whose call does what a click in a row asks for.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import fs from 'node:fs';

import { farSide } from './stubs/far.mjs';
import { context, fakePane, holdClock, realPane } from './stubs/pane.mjs';
import {
  click,
  element,
  elements,
  entities,
  ids,
  texts,
  theme,
} from './stubs/tree.mjs';
import { stateOf } from './stubs/views.mjs';

const clock = holdClock();
const { Opens, Rows } = await import('../mod/rowviews.js');
const { foldRuns, recentRows } = await import('../mod/transcript.js');
const { createState } = await import('../mod/store.js');

const KEY = 'mc-t';
const user = (id, text) => ({
  id,
  kind: 'user',
  rev: 1,
  uuid: `uuid-${id}`,
  text,
});
const text = (id, words) => ({ id, kind: 'text', rev: 1, text: words });
const bash = (id, output) => ({
  id: `tool:${id}`,
  kind: 'tool',
  toolId: id,
  name: 'Bash',
  rev: 1,
  state: 'done',
  input: { command: 'ls' },
  result: { content: output },
});

// The pane's part around the rows' views, as main.js has it: a frame describes the rows
// between `begin` and `end`, the log's news and a fold call `refresh`. What the rows ask
// of the pane is noted in `did`, with whose call it was done in.
function pane(rows, { budget = Infinity, limit = 40 } = {}) {
  const cx = context();
  cx.started = true;
  const v = fakePane({
    key: KEY,
    t: theme,
    open: new Opens(),
    session: { state: createState() },
    did: [],
    userScrolled: () => v.rows.refresh(),
    copy(id, words, cx) {
      v.did.push(['copy', id, cx.kit.running]);
      v.copied = id;
      cx.notify();
      cx.timer.after(1400, cx => {
        v.copied = null;
        cx.notify();
      });
    },
    openFile(cx, path) {
      v.did.push(['file', path, cx.kit.running]);
      cx.notify();
    },
  });
  v.rows = new Rows(v, budget);
  const p = {
    v,
    cx,
    rows,
    limit,
    floor: 0,
    look: 'dark',
    root: null,
    view: null,
  };
  p.frame = () => {
    p.root = cx.kit.frame(() => {
      v.rows.begin(p.look);
      p.view = recentRows(v, p.rows, {
        limit: p.limit,
        budget: 1e9,
        floor: p.floor,
        views: v.rows,
      });
      v.rows.end(cx);
      return element('div').children(p.view.elements);
    });
    cx.kit.paint(entities(p.root), entities);
    return p.root;
  };
  // The app's part until nothing asks for more: a frame of the pane when it asked for
  // one, else the views that were told; after each, the timers of no delay.
  let drawnAt = -1;
  p.step = () => {
    if (drawnAt !== cx.notified) {
      drawnAt = cx.notified;
      p.frame();
    } else cx.kit.paint(entities(p.root), entities);
    cx.elapse(0);
    return drawnAt !== cx.notified || cx.kit.waiting();
  };
  p.settle = () => {
    for (let n = 0; n < 60; n += 1) if (!p.step()) return p.root;
    throw new Error('the pane never stops asking for frames');
  };
  // How often each row's own view described it; null for a row without one.
  p.draws = (among = p.rows) =>
    among.map(row => {
      const rec = v.rows.views.get(row);
      return rec ? stateOf(rec.entity).draws : null;
    });
  return p;
}

// A drawing as what was built, without the handlers: [kind, call(args)…] per element.
const shape = root =>
  elements(root).map(el => [
    el.kind,
    ...el.calls.map(
      ([name, args]) =>
        `${name}(${args.filter(a => ['string', 'number', 'boolean'].includes(typeof a)).join(',')})`
    ),
  ]);

const conversation = () => [
  user('u1', 'Show me the folder'),
  text('a1', 'Here it is.\n\n```js\nconst a = 1;\nconst b = 2;\n```\n\nDone.'),
  bash('b1', 'one\ntwo\nthree'),
  text('a2', 'Three files.'),
];

test('views: a row is drawn by the pane for one frame, then by a view of its own: the same elements', () => {
  const p = pane(conversation());
  const first = p.frame();
  assert.equal(p.v.rows.views.size, 0);
  assert.deepEqual(entities(first), []);
  const before = shape(first);
  assert.ok(before.length > 40, `${before.length} elements`);
  // The timer the frame started makes the views, in a call of the pane's own.
  p.cx.elapse(0);
  assert.equal(p.v.rows.views.size, 4);
  const second = p.frame();
  assert.equal(entities(second).length, 4);
  assert.deepEqual(shape(second), before);
  assert.deepEqual(texts(second), texts(first));
  assert.deepEqual(p.draws(), [1, 1, 1, 1]);
});

test('views: a frame of the pane draws no row again; a row that changed is drawn again, alone', () => {
  const p = pane(conversation());
  p.settle();
  for (let frame = 0; frame < 60; frame += 1) p.frame();
  assert.deepEqual(p.draws(), [1, 1, 1, 1]);
  // The log brought more of the last answer: the pane's `changed` says so.
  const last = p.rows[3];
  last.text += ' And a folder.';
  last.rev += 1;
  p.v.rows.refresh();
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 1, 2]);
  assert.ok(texts(p.root).some(words => words.includes('And a folder.')));
  // A change nobody spoke of: the pane's next frame finds the view behind, and the timer
  // after it tells the view.
  last.text += ' Nothing else.';
  last.rev += 1;
  p.cx.notify();
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 1, 3]);
  assert.ok(texts(p.root).some(words => words.includes('Nothing else.')));
  // Told once, however often asked before it draws.
  let told = 0;
  p.cx.kit.woke = () => (told += 1);
  last.rev += 1;
  p.v.rows.refresh();
  p.v.rows.refresh();
  p.frame();
  p.v.rows.refresh();
  assert.equal(told, 1);
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 1, 4]);
});

test('views: what is unfolded in a row draws it again: a click in the row, and a change from outside', () => {
  const p = pane(conversation());
  p.settle();
  const head = `${KEY}-tool-tool:b1`;
  // (fold24: a command is one line until its head is clicked: the click unfolds it, and
  // what comes from outside folds it. It was the other way round.)
  assert.equal(texts(p.root).includes('three'), false, 'the output is behind its line');
  // A click on the call's line unfolds it: the click is the view's own call.
  click(p.root, head, p.cx);
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 2, 1]);
  assert.ok(texts(p.root).includes('three'));
  // A find, a scripted command: `open` changes with no word to the views.
  p.v.open.set(head, false);
  p.cx.notify();
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 3, 1]);
  assert.equal(texts(p.root).includes('three'), false);
  // Something unfolded that no row drawn reads: nothing is drawn again.
  p.v.open.set('some-other-row', true);
  p.cx.notify();
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 3, 1]);
});

test('views: the theme, the fonts, the folder and "everything open" draw every row again', () => {
  const p = pane(conversation());
  p.settle();
  let n = 1;
  const again = () => {
    p.cx.notify();
    p.settle();
    n += 1;
    assert.deepEqual(p.draws(), [n, n, n, n]);
  };
  p.look = 'light';
  again();
  p.v.font = 'other mono';
  again();
  p.v.prose = 'Inter';
  again();
  p.v.cwd = '/elsewhere';
  again();
  p.v.home = '/home/x';
  again();
  p.v.allOpen = true;
  p.v.userScrolled();
  p.settle();
  assert.deepEqual(p.draws(), [n + 1, n + 1, n + 1, n + 1]);
});

test("views: an agent's row is drawn again when one of its steps changes", () => {
  const step = bash('s1', 'step output');
  step.state = 'running';
  step.result = null;
  const agent = {
    id: 'tool:ag',
    kind: 'tool',
    toolId: 'ag',
    name: 'Agent',
    rev: 1,
    state: 'running',
    input: {
      description: 'look around',
      prompt: 'look',
      subagent_type: 'Explore',
    },
    children: [step],
  };
  const p = pane([user('u1', 'go'), agent]);
  p.settle();
  assert.deepEqual(p.draws(), [1, 1]);
  // The step's result arrives: the store touches the step, not the agent's row.
  step.state = 'done';
  step.result = { content: 'found it' };
  step.rev += 1;
  p.v.rows.refresh();
  p.settle();
  // (A moment later: an agent's row waits for what else the log brings, `gather`.)
  assert.deepEqual(p.draws(), [1, 1]);
  p.cx.elapse(300);
  p.settle();
  assert.deepEqual(p.draws(), [1, 2]);
  // A step more.
  agent.children.push(bash('s2', 'more'));
  agent.rev += 1;
  p.v.rows.refresh();
  p.settle();
  p.cx.elapse(300);
  p.settle();
  assert.deepEqual(p.draws(), [1, 3]);
});

test('views: a view is released when its row leaves the frame, and all of them when the conversation starts over', () => {
  const p = pane(conversation());
  p.settle();
  const all = p.rows.map(row => p.v.rows.views.get(row).entity);
  assert.equal(p.cx.kit.made.size, 4);
  // The window is two rows now.
  p.limit = 2;
  p.cx.notify();
  p.settle();
  assert.equal(p.v.rows.views.size, 2);
  assert.deepEqual(p.draws(), [null, null, 1, 1]);
  assert.deepEqual(
    all.map(entity => stateOf(entity).released),
    [true, true, false, false]
  );
  // Back in the window: the pane's for a frame, then a new view.
  p.limit = 40;
  p.cx.notify();
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 1, 1]);
  // Another conversation: rows with the same ids are other rows.
  const old = p.rows;
  p.rows = conversation();
  p.cx.notify();
  p.settle();
  assert.deepEqual(p.draws(old), [null, null, null, null]);
  assert.deepEqual(p.draws(), [1, 1, 1, 1]);
  assert.equal(p.cx.kit.made.size, 4);
  p.rows = [];
  p.cx.notify();
  p.settle();
  assert.equal(p.v.rows.views.size, 0);
  assert.equal(p.cx.kit.made.size, 0);
  // The pane closes.
  p.rows = conversation();
  p.cx.notify();
  p.settle();
  p.v.rows.drop();
  assert.equal(p.cx.kit.made.size, 0);
});

test('views: never more views than the frame has rows, whatever the window does', () => {
  let seed = 7;
  const random = n => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const rows = Array.from({ length: 30 }, (_, i) =>
    i % 5 ? text(`a${i}`, `answer ${i}`) : user(`u${i}`, `question ${i}`)
  );
  const p = pane(rows, { limit: 12 });
  let most = 0;
  for (let round = 0; round < 300; round += 1) {
    const what = random(6);
    if (what === 0) p.limit = 4 + random(20);
    else if (what === 1) p.floor = random(p.rows.length);
    else if (what === 2) p.rows.push(text(`n${round}`, `news ${round}`));
    else if (what === 3) {
      const row = p.rows[random(p.rows.length)];
      row.rev += 1;
      p.v.rows.refresh();
    } else if (what === 4) p.rows = p.rows.slice(random(4));
    else p.floor = 0;
    p.cx.notify();
    // A frame that holds a released view throws, as the app fails it.
    p.settle();
    const drawn = p.view.elements.length;
    assert.ok(
      p.v.rows.views.size <= drawn,
      `${p.v.rows.views.size} views, ${drawn} rows`
    );
    assert.ok(drawn <= p.limit);
    assert.equal(
      p.cx.kit.made.size,
      p.v.rows.views.size,
      'a view nobody keeps'
    );
    assert.equal(
      entities(p.root).length,
      drawn,
      'every row in the frame is its view'
    );
    most = Math.max(most, p.v.rows.views.size);
  }
  assert.ok(most >= 20, `${most} views at most`);
});

test("views: what a click in a row's view asks of the pane is done in a call of the pane's own", () => {
  const p = pane(conversation());
  const copy = `${KEY}-ucopy-u1`;
  // Drawn by the pane: the click's own context is the pane's, and it is done at once.
  click(p.frame(), copy, p.cx);
  assert.deepEqual(p.v.did, [['copy', 'u:u1', null]]);
  p.v.did.length = 0;
  p.cx.elapse(1400);
  p.settle();
  // Drawn by its view: handed to the pane, which does it after its next frame.
  const view = p.v.rows.views.get(p.rows[0]).entity;
  click(p.root, copy, p.cx);
  assert.deepEqual(p.v.did, []);
  p.settle();
  assert.deepEqual(
    p.v.did,
    [['copy', 'u:u1', null]],
    "not in the call of the row's view"
  );
  assert.equal(p.v.copied, 'u:u1');
  // The button says so: the view read what was copied.
  assert.deepEqual(p.draws(), [2, 1, 1, 1]);
  // A block of code in an answer has its own.
  const block = ids(p.root).find(id => id.endsWith(':copy'));
  click(p.root, block, p.cx);
  p.settle();
  assert.equal(p.v.copied, block);
  assert.deepEqual(p.draws(), [3, 2, 1, 1]);
  assert.ok(texts(p.root).includes('Copied'));
  // What the pane started for it outlives the row's view.
  p.limit = 2;
  p.cx.notify();
  p.settle();
  assert.equal(stateOf(view).released, true);
  p.cx.elapse(1400);
  assert.equal(p.v.copied, null);
});

test("views: a call of a row's view makes no view: the ones it would make would end with it", () => {
  const p = pane(conversation());
  p.settle();
  const made = p.v.rows.count.made;
  // A row arrives, and before the pane's next frame a fold is clicked in another row.
  p.rows.push(text('a3', 'One more.'));
  click(p.root, `${KEY}-tool-tool:b1`, p.cx);
  assert.equal(p.v.rows.count.made, made);
  p.settle();
  assert.equal(p.v.rows.count.made, made + 1);
  // The row that was clicked leaves: every other view is still there to be held.
  p.rows.splice(2, 1);
  p.cx.notify();
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 1, 1]);
  assert.deepEqual(
    [...p.cx.kit.made].map(entity => stateOf(entity).owner),
    [null, null, null, null]
  );
});

test('views: a row with pictures has its view as any other row', () => {
  // (It was the pane's to draw at every frame: test/rows7-pictures.test.mjs.)
  const shot = user('u2', 'look at this');
  shot.images = [{ path: '/tmp/a.png' }];
  const read = bash('r1', 'reading');
  const p = pane([user('u1', 'hello'), shot, read]);
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 1]);
  assert.equal(entities(p.root).length, 3);
  // A call that answers with a picture: its row keeps its view, which draws it.
  read.result = {
    content: [{ type: 'image', source: { path: '/tmp/b.png' } }],
  };
  read.rev += 1;
  p.v.rows.refresh();
  p.settle();
  assert.deepEqual(p.draws(), [1, 1, 2]);
  assert.equal(p.cx.kit.made.size, 3);
});

test("views: many views behind are told a frame's worth at a time, the newest rows first", () => {
  // Each row takes 5 ms of the held clock to draw.
  const rows = Array.from({ length: 20 }, (_, i) => ({
    id: `slow${i}`,
    kind: 'text',
    rev: 1,
    get text() {
      clock.now += 5;
      return `answer ${i}`;
    },
  }));
  const p = pane(rows, { budget: 22 });
  p.settle();
  assert.deepEqual(
    p.draws(),
    rows.map(() => 1)
  );
  p.look = 'light';
  p.cx.notify();
  const rounds = [];
  for (let n = 0; n < 40; n += 1) {
    const before = p.v.rows.count.draws;
    const more = p.step();
    rounds.push(p.v.rows.count.draws - before);
    if (!more) break;
  }
  assert.deepEqual(
    p.draws(),
    rows.map(() => 2)
  );
  // The theme changed: what a row took the last time says little of what it takes now,
  // and each counts as 8 ms at least. Three rows are told before 22 ms are past.
  assert.ok(Math.max(...rounds) <= 3, `rows drawn per frame: ${rounds}`);
  assert.ok(
    rounds.filter(n => n > 0).length >= 6,
    `rows drawn per frame: ${rounds}`
  );
  // The newest first: after the first round the last rows are the ones drawn twice.
  p.look = 'dark';
  p.cx.notify();
  p.step();
  p.step();
  assert.deepEqual(p.draws().slice(-3), [3, 3, 3]);
  assert.equal(p.draws()[0], 2);
  p.settle();
  // Rows that changed themselves count as what they took: five at 5 ms each.
  for (const row of rows) row.rev += 1;
  p.v.rows.refresh();
  const before = p.v.rows.count.draws;
  p.step();
  assert.equal(p.v.rows.count.draws - before, 5);
  p.settle();
});

test('views: the "background" button comes to a call that has run for four seconds, in its view too', () => {
  const call = bash('b1', '');
  call.state = 'running';
  call.result = null;
  call.startedAt = clock.now;
  const p = pane([user('u1', 'sleep'), call]);
  p.v.session.state.run.state = 'running';
  p.v.toBackground = () => {};
  p.settle();
  const button = `${KEY}-tool-tool:b1-to-bg`;
  assert.equal(ids(p.root).includes(button), false);
  // The pane's clock asks for a frame each second while Claude works.
  for (let second = 0; second < 5; second += 1) {
    p.cx.elapse(1000);
    p.cx.notify();
    p.settle();
  }
  assert.equal(ids(p.root).includes(button), true);
  assert.deepEqual(p.draws(), [1, 2]);
  // The turn ends: the button goes.
  p.v.session.state.run.state = 'idle';
  p.cx.notify();
  p.settle();
  assert.equal(ids(p.root).includes(button), false);
});

test('views: a row that cannot be drawn says so in its place, in its view as in the pane', () => {
  const bad = {
    id: 'bad',
    kind: 'text',
    rev: 1,
    get text() {
      throw new Error('no words');
    },
  };
  const p = pane([text('a1', 'fine'), bad]);
  // (23R4: the kind of row and of fault, not the JS message.)
  const said = 'This row could not be drawn (text): my-claude ran into a fault of its own. /status lists the fault.';
  assert.ok(texts(p.frame()).includes(said));
  p.settle();
  assert.deepEqual(p.draws(), [1, 1]);
  assert.ok(texts(p.root).includes(said));
  assert.ok(texts(p.root).includes('fine'));
});

test("views: what is unfolded says what was asked of it only while a row's view draws", () => {
  const open = new Opens([['a', true]]);
  const asked = [];
  assert.equal(open.get('a'), true);
  open.watch = (...what) => asked.push(what);
  assert.equal(open.get('a'), true);
  assert.equal(open.has('b'), false);
  open.watch = null;
  open.get('c');
  assert.deepEqual(asked, [
    ['open', 'a', true],
    ['open', 'b', undefined],
  ]);
});

test("views: every recorded conversation is the same drawing by the pane and by its rows' own views", async () => {
  farSide();
  const folder = new URL('../fixtures/', import.meta.url);
  let rows = 0;
  let views = 0;
  for (const name of fs.readdirSync(folder).filter(n => n.endsWith('.jsonl'))) {
    const { v, cx } = await realPane({ fixture: name });
    // The pane's own drawing of every row, then the frame in which each is its view.
    const first = cx.frame(v);
    assert.equal(v.rows.views.size, 0, name);
    const before = shape(first);
    cx.elapse(0);
    const second = cx.frame(v);
    const held = entities(second).length;
    assert.equal(held, v.rows.views.size, name);
    assert.deepEqual(shape(second), before, name);
    assert.deepEqual(texts(second), texts(first), name);
    // (fold24: Ctrl+O unfolds a run of calls too, and the pane this is held against
    // draws every row itself, with one frame's sum for all of them: a run with a plan's
    // four calls is cut short there. The runs stay folded here, by hand, in both: what
    // Ctrl+O does to a run is in test/fold24-runs.test.mjs.)
    const runs = foldRuns(v.session.state.items, v.session.state);
    for (const run of runs) v.open.set(run.id, false);
    // Everything unfolded (Ctrl+O), in the views: a few of them at each frame.
    v.toggleDetails(cx);
    for (let n = 0; n < 40; n += 1) {
      cx.frame(v);
      cx.elapse(0);
    }
    const open = cx.frame(v);
    rows += v.session.state.items.length;
    views += held;
    // The same, drawn by a pane that has no views at all. (The first is closed: the
    // next pane has its slot, and so the same ids.)
    v.session.close();
    const plain = await realPane({ fixture: name });
    for (const run of runs) plain.v.open.set(run.id, false);
    plain.v.allOpen = true;
    plain.v.rows.begin = () => {};
    plain.v.rows.mount = () => null;
    plain.v.rows.want = () => {};
    assert.deepEqual(shape(open), shape(plain.cx.frame(plain.v)), `${name}, unfolded`);
    plain.v.session.close();
  }
  assert.ok(rows > 300 && views > 200, `${views} views for ${rows} rows`);
});
