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
