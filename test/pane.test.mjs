// The pane itself, on a real view over a scripted far side: what its header says, and what
// it does with an answer that does not come.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

test("the header shortens the folder with the home of Claude's machine, not this computer's", async () => {
  farSide();
  // The app's own home is /home/x (the stand-in's): a cloudtop folder is not under it.
  const { v } = await realPane({ cwd: '/usr/local/google/home/dor/Code/proj', machine: 'cloudtop' });
  assert.ok(
    texts(v.header(theme)).includes('cloudtop · ~/Code/proj'),
    texts(v.header(theme)).join(' | ')
  );
  // What the daemon said its home is wins over the path's shape.
  v.session.state.session.cwd = '/data/people/dor/proj';
  v.session.state.session.home = '/data/people/dor';
  assert.ok(texts(v.header(theme)).includes('cloudtop · ~/proj'));
  assert.equal(texts(v.header(theme))[0], 'proj');
});

// -- an answer that does not come ------------------------------------------------------------------

const { LOST, REFUSED, TIMEOUT } = await import('./stubs/far.mjs');
const { stopTask } = await import('../mod/sheets.js');
const flush = () => new Promise(resolve => setImmediate(resolve));
const later = ms => Date.now() + ms;

test('a mode Claude Code never confirmed is not shown: the one before comes back', async () => {
  for (const [answer, words] of [
    [TIMEOUT, 'Mode not changed: no answer'],
    [REFUSED('not allowed here'), 'Mode not changed: not allowed here'],
  ]) {
    farSide({ control: { set_permission_mode: answer } });
    const { v, cx } = await realPane();
    v.session.state.session.mode = 'default';
    await v.setMode('plan', cx);
    assert.equal(v.session.state.session.mode, 'default');
    assert.equal(v.error, words);
  }
  farSide({ control: { set_permission_mode: {} } });
  const { v, cx } = await realPane();
  await v.setMode('plan', cx);
  assert.equal(v.session.state.session.mode, 'plan');
  assert.equal(v.error, null);
});

test('a model Claude Code never confirmed is not shown', async () => {
  farSide({ control: { set_model: TIMEOUT } });
  const { v, cx } = await realPane();
  v.session.state.session.model = 'claude-old';
  await v.setModel('opus', cx);
  assert.equal(v.session.state.session.model, 'claude-old');
  assert.equal(v.session.state.session.pendingModel, null);
  assert.equal(v.error, 'Model not changed: no answer');
  farSide({ control: { set_model: { model: 'claude-opus-9' } } });
  const ok = await realPane();
  await ok.v.setModel('opus', ok.cx);
  assert.equal(ok.v.session.state.session.model, 'claude-opus-9');
});

test('a mode or a model is the person asking: a sleeping conversation is woken for it', async () => {
  const far = farSide({ daemon: 'dead', control: { set_permission_mode: {} } });
  const { v, cx } = await realPane();
  await v.setMode('plan', cx);
  assert.equal(far.started(), true);
  assert.equal(v.session.state.session.mode, 'plan');
  // Not one that went to a terminal.
  const gone = farSide({ daemon: 'dead' });
  const pane = await realPane();
  pane.v.session.handedOff = true;
  pane.v.session.state.session.mode = 'default';
  await pane.v.setMode('plan', pane.cx);
  assert.equal(gone.started(), false);
  assert.equal(pane.v.session.state.session.mode, 'default');
  assert.match(pane.v.error, /Mode not changed: this conversation is in a terminal/);
});

test('stopping a task, moving one to the background: no answer is said, not taken for done', async () => {
  farSide({ control: { stop_task: TIMEOUT, background_tasks: TIMEOUT } });
  const { v, cx } = await realPane();
  await stopTask(v, 't1', cx);
  assert.equal(v.error, 'Could not stop it: no answer');
  v.error = null;
  await v.toBackground(null, cx);
  assert.equal(v.error, 'Could not move it to the background: no answer');
  // Neither starts a sleeping conversation: there is nothing running to act on.
  const far = farSide({ daemon: 'dead' });
  const asleep = await realPane();
  await asleep.v.toBackground(null, asleep.cx);
  await stopTask(asleep.v, 't1', asleep.cx);
  assert.equal(far.started(), false);
  assert.equal(asleep.v.error, 'Could not stop it: the conversation is asleep');
});

test('/export: no answer is "no answer", not "the conversation is empty"', async () => {
  farSide({ control: { export_conversation: TIMEOUT } });
  const { v, cx } = await realPane();
  await v.runLocal('export', '', cx);
  assert.equal(v.error, 'Could not export: no answer');
  farSide({ control: { export_conversation: { text: '  ' } } });
  const empty = await realPane();
  await empty.v.runLocal('export', '', empty.cx);
  assert.equal(empty.v.error, 'Could not export: the conversation is empty');
});

test('a queued message that could not be cancelled says so', async () => {
  farSide({ control: { cancel_async_message: REFUSED('already running') } });
  const { v, cx } = await realPane();
  await v.cancelQueued('m1', cx);
  assert.equal(v.error, 'Could not cancel: already running');
});

test('earlier conversations: a call the app dropped ends, and the sheet says there are none', async () => {
  farSide({ bridge: { sessions: LOST } });
  const { v, cx } = await realPane();
  await v.runLocal('resume', '', cx);
  await flush();
  v.session.tick(later(60000));
  await cx.settle();
  assert.match(v.error, /^Could not list sessions: no answer/);
});

test('prompts typed before: a call the app dropped does not leave Up dead', async () => {
  let answer = LOST;
  farSide({ bridge: { prompts: () => answer } });
  const { v, cx } = await realPane();
  const c = v.composer;
  c.sent = ['mine'];
  c.walkHistory(1, cx); // Up: the folder's prompts are asked for; nothing comes back
  await flush();
  assert.equal(c.text(), '');
  v.session.tick(later(60000)); // the pane's clock ends the call
  await cx.settle();
  // The walk went on with what the pane has itself.
  assert.equal(c.text(), 'mine');
  assert.equal(c.loadingPrompts, null);
  // And the folder's prompts are asked for again at the next walk from the box's own text.
  answer = { prompts: ['from the folder'] };
  c.walkHistory(-1, cx);
  assert.equal(c.text(), '');
  c.walkHistory(1, cx);
  await cx.settle();
  c.walkHistory(1, cx);
  assert.equal(c.text(), 'from the folder');
});

test('files for an "@": a call that fails leaves the list as it was, and nothing is thrown', async () => {
  farSide({ bridge: { files: new Error('ssh: connection lost') } });
  const { v, cx } = await realPane();
  const c = v.composer;
  cx.timer.after = (_ms, fn) => fn(cx); // the pause before a search goes out
  c.setText('@src', cx);
  await cx.settle();
  assert.deepEqual(c.fileItems, []);
});
