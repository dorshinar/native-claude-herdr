// One place for each thing: what was written twice or more and is now one, checked where
// the copies used to differ.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { modelName } = await import('../mod/format.js');
const { slotName } = await import('../mod/transport.js');
const { WINDOW } = await import('../mod/scroll.js');

const REFUSED = { ok: false, error: 'the socket closed' };

test("a model's short name: no maker, no date, no window mark, whichever way round", () => {
  assert.equal(modelName('claude-haiku-4-5-20251001'), 'haiku-4-5');
  assert.equal(modelName('claude-opus-4-5@20251101'), 'opus-4-5');
  // Both copies left the date on an id that also ends "[1m]".
  assert.equal(modelName('claude-sonnet-4-5-20250929[1m]'), 'sonnet-4-5');
  assert.equal(modelName('claude-opus-4-5[1m]'), 'opus-4-5');
  assert.equal(modelName('opus'), 'opus');
  assert.equal(modelName(null), '');
});

test('the box and the status line name the model the same way', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  v.session.state.session.model = 'claude-sonnet-4-5-20250929[1m]';
  assert.ok(texts(v.composer.render(v.t)).includes('sonnet-4-5'));
  v.refreshStatusLine();
  await cx.settle();
  await new Promise(resolve => setImmediate(resolve));
  const asked = far.asked.find(a => a.op === 'statusline');
  assert.equal(asked.input.model.display_name, 'sonnet-4-5');
  assert.equal(asked.input.model.id, 'claude-sonnet-4-5-20250929[1m]');
});

test("a slot's name is made one way, for the pane and for finding it in the layout", async () => {
  assert.equal(slotName('My Slot/1'), 'my-slot-1');
  assert.equal(slotName('x'.repeat(40)).length, 28);
  farSide();
  const { default: MyClaude } = await import('../mod/main.js');
  const { context } = await import('./stubs/pane.mjs');
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: 'My Slot/1', cwd: '/w' }, cx);
  assert.equal(v.slot, slotName('My Slot/1'));
});

test("the folder is the session's as soon as the log names it, with no frame drawn", async () => {
  farSide();
  const { v } = await realPane({ cwd: '/w' });
  assert.equal(v.cwd, '/w');
  v.session.state.session.cwd = '/w/packages/app';
  assert.equal(v.cwd, '/w/packages/app');
  // What reads it between frames: Herdr is told the folder, and files are looked for there.
  assert.equal(v.report().cwd, '/w/packages/app');
  assert.throws(() => {
    v.cwd = '/elsewhere';
  }, 'nothing sets it by hand');
});

test('a new conversation forgets how the last one was drawn, the size of its window too', async () => {
  for (const start of [
    v => v.startOver({ resume: false, reason: 'clear' }),
    (v, cx) => v.resumeSession('s-1', cx),
  ]) {
    farSide();
    const { v, cx } = await realPane();
    // Slow frames left the window short, and something was unfolded.
    for (let i = 0; i < 5; i += 1) v.pos.tighten();
    assert.ok(v.pos.limit < WINDOW);
    v.open.set('tool:1', true);
    v.cache.set('k', 1);
    await start(v, cx);
    assert.equal(v.pos.limit, WINDOW);
    assert.equal(v.open.size, 0);
    assert.equal(v.cache.size, 0);
  }
});

test('whatever fails is said one way: its label, then why; and true or false comes back', async () => {
  farSide();
  const { v, cx } = await realPane();
  const before = cx.notified;
  assert.equal(await v.attempt('Not done', async () => {}, cx), true);
  assert.equal(v.error, null);
  assert.equal(
    await v.attempt(
      'Not done',
      async () => {
        throw new Error('it broke');
      },
      cx
    ),
    false
  );
  assert.equal(v.error, 'Not done: it broke');
  assert.equal(
    await v.attempt(
      null,
      () => {
        throw new Error('bare');
      },
      cx
    ),
    false
  );
  assert.equal(v.error, 'bare');
  assert.equal(cx.notified, before + 3, 'drawn again each time');
});

test("a command of Claude Code's own that does not get there says so above the box", async () => {
  for (const [run, words, sent] of [
    [
      (v, cx) => v.runLocal('mcp', 'reconnect files', cx),
      'Not sent',
      '/mcp reconnect files',
    ],
    [
      (v, cx) => v.runLocal('config', 'theme=dark', cx),
      'Not sent',
      '/config theme=dark',
    ],
    [
      (v, cx) => v.runLocal('output-style', 'terse', cx),
      'Style not changed',
      '/output-style terse',
    ],
    [(v, cx) => v.setEffort('high', cx), 'Effort not changed', '/effort high'],
  ]) {
    const far = farSide({ ops: { user: REFUSED } });
    const { v, cx } = await realPane();
    await run(v, cx);
    await cx.settle();
    assert.deepEqual(far.sent(), [`user ${sent}`]);
    assert.equal(v.error, `${words}: the socket closed`, sent);
    // And nothing is said when it did.
    const fine = farSide();
    const again = await realPane();
    await run(again.v, again.cx);
    await again.cx.settle();
    assert.deepEqual(fine.sent(), [`user ${sent}`]);
    assert.equal(again.v.error, null, sent);
  }
});

test('a daemon just started is given its moment, told one way', async () => {
  const { Session } = await import('../mod/transport.js');
  const session = new Session({
    slot: 't',
    machine: null,
    cwd: '/w',
    opts: {},
  });
  assert.equal(session.justLaunched, false);
  session.launchedAt = Date.now() - 24000;
  assert.equal(session.justLaunched, true);
  session.launchedAt = Date.now() - 26000;
  assert.equal(session.justLaunched, false);
});

// -- the list over the box: one for commands, files and earlier prompts -----------------------------

const { Picks } = await import('../mod/input.js');
const { field } = await import('./stubs/pane.mjs');

test('a list keeps its pick and its window for the text it answers, and starts over for another', () => {
  const picks = new Picks(8);
  const rows = Array.from({ length: 20 }, (_, i) => i);
  const at = (id = 'a', count = 20, first = -1) => ({ id, items: rows.slice(0, count), ...picks.at(id, count, first) });
  assert.deepEqual(picks.at('a', 20, -1), { pick: -1, top: 0 });
  picks.move(at(), 1); // from no pick, down takes the first row
  assert.deepEqual(picks.at('a', 20, -1), { pick: 0, top: 0 });
  for (let i = 0; i < 9; i += 1) picks.move(at(), 1);
  assert.deepEqual(picks.at('a', 20, -1), { pick: 9, top: 2 }, 'the window follows the pick');
  // Fewer rows than the pick: the last one.
  assert.equal(picks.at('a', 3, 0).pick, 2);
  // Another list: its own first row, from the top.
  assert.deepEqual(picks.at('b', 20, 0), { pick: 0, top: 0 });
  picks.turn('a');
  assert.equal(picks.at('a', 20, -1).pick, 9, 'the same list again keeps it');
  picks.turn('b');
  assert.deepEqual(picks.at('a', 20, -1), { pick: -1, top: 0 }, 'typed on, the pick is forgotten');
  // Up from the first row goes round to the last.
  picks.move(at('b', 20, 0), -1);
  assert.deepEqual(picks.at('b', 20, 0), { pick: 19, top: 12 });
  // A key pressed on a list of nothing leaves no pick: the first row once there are rows.
  picks.move({ id: 'c', items: [], pick: 0, top: 0 }, 1);
  assert.equal(picks.at('c', 5, 0).pick, 0);
});

// A pane with one of the three lists on, each opened the way a person does.
const LISTS = {
  async slash() {
    farSide();
    const pane = await realPane();
    pane.v.composer.setText('/c', pane.cx);
    return pane;
  },
  async file() {
    farSide({ bridge: { files: { items: ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js'] } } });
    const pane = await realPane();
    pane.cx.timer.after = (_ms, f) => f(pane.cx); // the pause before a search goes out
    pane.v.composer.setText('see @src', pane.cx);
    await pane.cx.settle();
    return pane;
  },
  async history() {
    farSide({ bridge: { prompts: { prompts: [] } } });
    const pane = await realPane();
    pane.v.composer.sent = ['first prompt', 'second prompt', 'third prompt', 'fourth prompt'];
    pane.v.composer.searchInput = field();
    pane.v.composer.openSearch(pane.cx);
    await pane.cx.settle();
    return pane;
  },
};
// What Tab leaves in the box for the row that was picked.
const TAKEN = {
  slash: item => `/${item.name} `,
  file: item => `see @${item} `,
  history: item => item,
};

test('↑, ↓ and Tab do the same in each of the three lists', async () => {
  for (const [kind, open] of Object.entries(LISTS)) {
    const { v, cx } = await open();
    const c = v.composer;
    const first = c.menu();
    assert.equal(first.kind, kind);
    assert.ok(first.items.length >= 4, `${kind}: ${first.items.length} rows`);
    const start = Math.max(first.pick, 0);
    c.listKey('down', cx);
    c.listKey('down', cx);
    assert.equal(c.menu().pick, start + 2, `${kind}: two rows down`);
    c.listKey('up', cx);
    assert.equal(c.menu().pick, start + 1, `${kind}: one back up`);
    // Up from the first row goes round to the last.
    c.listKey('up', cx);
    c.listKey('up', cx);
    assert.equal(c.menu().pick, first.items.length - 1, `${kind}: round`);
    c.listKey('down', cx);
    c.listKey('down', cx);
    const picked = c.menu().items[1];
    c.listKey('tab', cx);
    assert.equal(c.text(), TAKEN[kind](picked), `${kind}: Tab takes the pick`);
  }
});

test('a click on a row takes it, in each list', async () => {
  const { elements } = await import('./stubs/tree.mjs');
  for (const [kind, open] of Object.entries(LISTS)) {
    const { v, cx } = await open();
    const c = v.composer;
    const m = c.menu();
    const row = elements(c.list(v.t, m)).find(el =>
      el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-menu-2`)
    );
    row.calls.find(([n]) => n === 'on_click')[1][0]({}, cx);
    assert.equal(c.text(), TAKEN[kind](m.items[2]), kind);
  }
});

test('Esc closes the list that is on, for that text; a pick is for the text it was made at', async () => {
  for (const [kind, other] of [
    ['slash', '/co'],
    ['file', 'see @sr'],
  ]) {
    const { v, cx } = await LISTS[kind]();
    const c = v.composer;
    const text = c.text();
    c.listKey('down', cx);
    c.listKey('down', cx);
    const moved = c.menu().pick;
    // Typed on and back: the list starts from its own first row again.
    c.setText(other, cx);
    await cx.settle();
    c.setText(text, cx);
    await cx.settle();
    assert.notEqual(c.menu().pick, moved, `${kind}: the pick was for the other text`);
    c.escape(cx);
    assert.equal(c.menu(), null, `${kind}: closed`);
    c.setText(other, cx);
    await cx.settle();
    assert.equal(c.menu()?.kind, kind, `${kind}: another text lists again`);
    c.setText(text, cx);
    await cx.settle();
    assert.equal(c.menu(), null, `${kind}: still closed for the text it was closed at`);
    // The message went (or was cleared): the next one lists as any other.
    c.clear(cx);
    c.setText(text, cx);
    await cx.settle();
    assert.equal(c.menu()?.kind, kind, `${kind}: listed again in the next message`);
  }
});

test('other words in the prompt search start its list from the first row', async () => {
  const { v, cx } = await LISTS.history();
  const c = v.composer;
  c.listKey('down', cx);
  c.listKey('down', cx);
  assert.equal(c.menu().pick, 2);
  c.search.input.text = 'prompt';
  assert.equal(c.menu().pick, 0);
  // Opened again, it starts from the first row too.
  c.listKey('down', cx);
  c.closeSearch(cx);
  c.openSearch(cx, 'prompt');
  assert.equal(c.menu().pick, 0);
});
