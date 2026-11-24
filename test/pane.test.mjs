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
    [TIMEOUT, 'Mode not changed: Claude Code did not answer in time'],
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

test('Claude Code ending under a question is said as that, not as slowness', async () => {
  const { ENDED } = await import('./stubs/far.mjs');
  farSide({ control: { set_permission_mode: ENDED } });
  const { v, cx } = await realPane();
  v.session.state.session.mode = 'default';
  await v.setMode('plan', cx);
  assert.equal(v.session.state.session.mode, 'default');
  assert.equal(v.error, 'Mode not changed: Claude Code ended before it answered');
});

test('a model Claude Code never confirmed is not shown', async () => {
  farSide({ control: { set_model: TIMEOUT } });
  const { v, cx } = await realPane();
  v.session.state.session.model = 'claude-old';
  await v.setModel('opus', cx);
  assert.equal(v.session.state.session.model, 'claude-old');
  assert.equal(v.session.state.session.pendingModel, null);
  assert.equal(v.error, 'Model not changed: Claude Code did not answer in time');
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
  pane.v.session.wentToTerminal();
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
  assert.equal(v.error, 'Could not stop it: Claude Code did not answer in time');
  v.error = null;
  await v.toBackground(null, cx);
  assert.equal(v.error, 'Could not move it to the background: Claude Code did not answer in time');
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
  assert.equal(v.error, 'Could not export: Claude Code did not answer in time');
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
  // An answer that says "not cancelled" is not a yes: Claude has the message by then.
  farSide({ control: { cancel_async_message: { cancelled: false } } });
  const late = await realPane();
  await late.v.cancelQueued('m1', late.cx);
  assert.equal(late.v.error, 'Not cancelled: Claude has that message already');
  farSide({ control: { cancel_async_message: { cancelled: true } } });
  const done = await realPane();
  await done.v.cancelQueued('m1', done.cx);
  assert.equal(done.v.error, null);
});

test('the header counts the background work that is this conversation\'s own', async () => {
  farSide();
  const { v } = await realPane();
  const header = () => texts(v.header(theme));
  v.session.state.background = [
    { task_id: 'a', task_type: 'local_bash' },
    { task_id: 'b', task_type: 'local_agent', ambient: true },
    { task_id: 'c', task_type: 'remote_agent', off_host: true },
  ];
  // (With what works outside Claude Code: it is shown as running, pane6-tasks.test.mjs.)
  assert.ok(header().includes('2 running'), header().join(' | '));
  // What is part of the session's furniture is no background work here.
  v.session.state.background = v.session.state.background.slice(1, 2);
  assert.ok(!header().some(text => /running|in background/.test(text)), header().join(' | '));
});

test("the folder's file list is read ahead only where Claude Code was started: not in a folder nobody trusted yet", async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  const { apply } = await import('../mod/store.js');
  const logged = d => {
    apply(s, { s: s.seq + 1, t: 1, k: 'b', d });
    v.changed(cx);
  };
  const warmed = () => far.ran().filter(c => c.startsWith('files --warm'));
  // Before the log said anything of a start: the folder may hold what runs on a look.
  v.changed(cx);
  logged({ type: 'bridge' });
  await flush();
  assert.deepEqual(warmed(), []);
  logged({ type: 'untrusted', cwd: '/w', root: '/w' });
  await flush();
  assert.deepEqual(warmed(), []);
  // The person said yes, Claude Code was started.
  logged({ type: 'spawn', cwd: '/w' });
  await flush();
  assert.deepEqual(warmed(), ['files --warm --cwd /w']);
  logged({ type: 'spawn', cwd: '/w' });
  await flush();
  assert.equal(warmed().length, 1, 'once');
});

test('earlier conversations: a call the app dropped ends, and the sheet says there are none', async () => {
  farSide({ bridge: { sessions: LOST } });
  const { v, cx } = await realPane();
  await v.runLocal('resume', '', cx);
  await flush();
  v.session.tick(later(60000));
  await cx.settle();
  assert.match(v.error, /^Could not list the conversations: no answer/);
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

// -- the controls under the box --------------------------------------------------------------------

test("a picker's list is built only while that picker is open", async () => {
  const { ids } = await import('./stubs/tree.mjs');
  farSide();
  const { v } = await realPane({ fixture: 'tools.jsonl' });
  const c = v.composer;
  // (The recording ran a model that names no effort levels: for that one the control is
  // not there at all. See box5-store.test.mjs.)
  Object.assign(v.session.state.session, { model: 'claude-opus-5-5', modelUsed: null });
  let built = [];
  const options = c.options.bind(c);
  c.options = (t, rows, onPick) => {
    built.push(rows.map(row => row.key));
    return options(t, rows, onPick);
  };
  const closed = c.render(theme);
  assert.deepEqual(built, []);
  assert.ok(!ids(closed).includes(`${v.key}-options`));
  // The three controls are there all the same.
  for (const id of ['ctl-mode', 'ctl-model', 'ctl-effort'])
    assert.ok(ids(closed).includes(`${v.key}-${id}`), id);
  for (const [picker, holds] of [
    ['mode', 'plan'],
    ['model', v.session.state.models[0].value],
    ['effort', 'high'],
  ]) {
    built = [];
    c.picker = picker;
    const drawn = c.render(theme);
    assert.equal(built.length, 1, picker);
    assert.ok(built[0].includes(holds), `${picker}: ${built[0]}`);
    assert.ok(ids(drawn).includes(`${v.key}-options`), picker);
  }
});

test('a pick from a list closes it and is carried out', async () => {
  const { click } = await import('./stubs/tree.mjs');
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'tools.jsonl' });
  const c = v.composer;
  c.picker = 'mode';
  const drawn = c.render(theme);
  const plan = Object.keys((await import('../mod/input.js')).MODES)
    .filter(key => key !== 'dontAsk')
    .indexOf('plan');
  click(drawn, `${v.key}-option-${plan}`, cx);
  await cx.settle();
  assert.equal(c.picker, null);
  assert.deepEqual(far.sent(), ['control set_permission_mode wait=15']);
});

test('a refused mode does not come back with the log: what was asked is not what is', async () => {
  const { apply } = await import('../mod/store.js');
  farSide({ control: { set_permission_mode: REFUSED('auto mode unavailable for this model'), set_model: REFUSED('no such model') } });
  const { v, cx } = await realPane();
  const s = v.session.state;
  s.session.mode = 'bypassPermissions';
  s.session.model = 'claude-old';
  await v.setMode('auto', cx);
  await v.setModel('opus', cx);
  // The daemon's log says the same a moment later: the requests, then the refusals.
  let seq = 0;
  const log = (k, d) => apply(s, { s: (seq += 1), t: seq, k, d });
  log('u', { type: 'control_request', request_id: 'a', request: { subtype: 'set_permission_mode', mode: 'auto' } });
  log('c', { type: 'control_response', response: { subtype: 'error', request_id: 'a', error: 'no' } });
  log('u', { type: 'control_request', request_id: 'b', request: { subtype: 'set_model', model: 'opus' } });
  log('c', { type: 'control_response', response: { subtype: 'error', request_id: 'b', error: 'no' } });
  assert.equal(s.session.mode, 'bypassPermissions');
  assert.equal(s.session.model, 'claude-old');
  assert.equal(s.session.pendingModel, null);
});

// -- the error line --------------------------------------------------------------------------------

test('the error line goes when what it spoke of is over: the next turn, Claude Code started again, the same thing done again', async () => {
  const { apply } = await import('../mod/store.js');
  farSide({ control: { set_permission_mode: {} } });
  const { v, cx } = await realPane();
  const state = v.session.state;
  let at = 1000;
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: (at += 1000), k, d });
    v.changed(cx);
  };
  const turn = () => logged('c', { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  const ends = () => logged('c', { type: 'result', subtype: 'success', num_turns: 1, duration_api_ms: 5 });
  logged('b', { type: 'spawn', cwd: '/w' });
  logged('c', { type: 'system', subtype: 'init' });
  // Said while a turn runs: it stays through that turn's news and its end (nobody may
  // have read it yet), and goes when the next turn begins.
  turn();
  v.error = 'Could not cancel: Claude Code did not answer in time';
  logged('c', { type: 'tool_use_summary', summary: 'still at it' });
  ends();
  assert.equal(v.error, 'Could not cancel: Claude Code did not answer in time');
  turn();
  assert.equal(v.error, null);
  ends();
  // Said at rest: Claude Code started again is another conversation with the machine.
  v.error = 'Could not resume: no answer (sending)';
  logged('b', { type: 'branch', name: 'main' });
  assert.equal(v.error, 'Could not resume: no answer (sending)');
  logged('b', { type: 'spawn', cwd: '/w' });
  assert.equal(v.error, null);
  // What a line said of a turn that began meanwhile stands: it is newer than that turn.
  turn();
  v.error = 'Usage: /add-dir <folder>';
  logged('c', { type: 'tool_use_summary', summary: 'at it' });
  assert.equal(v.error, 'Usage: /add-dir <folder>');
  // A mode or a model asked for again: the old failure is not left above the new answer.
  v.error = 'Mode not changed: Claude Code did not answer in time';
  await v.setMode('plan', cx);
  assert.equal(v.error, null);
});

// -- a question nobody waits for any more ------------------------------------------------------------

test('a Question row says it waits for an answer only while Claude Code does', async () => {
  const { apply } = await import('../mod/store.js');
  farSide();
  const { v, cx } = await realPane();
  const state = v.session.state;
  let at = 1000;
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: (at += 1000), k, d });
    v.changed(cx);
  };
  const row = () => texts(v.render(cx)).filter(text => /answer|interrupted/.test(text));
  logged('b', { type: 'spawn', cwd: '/w' });
  logged('c', { type: 'system', subtype: 'init' });
  logged('c', { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  logged('c', {
    type: 'assistant',
    uuid: 'A1',
    message: {
      id: 'm',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_q',
          name: 'AskUserQuestion',
          input: { questions: [{ question: 'Red or blue?', header: 'Colour', options: [{ label: 'Red' }, { label: 'Blue' }] }] },
        },
      ],
    },
  });
  assert.deepEqual(row(), ['waiting for your answer…']);
  // Claude Code ended under the question (its daemon was killed, the turn was stopped).
  logged('b', { type: 'exit', code: 143 });
  assert.deepEqual(row(), ['interrupted', '(no answer)']);
});

// -- a picture of the conversation -------------------------------------------------------------------

test('a picture whose read never answers is not "on its way" for good: it ends at a deadline and is tried again, three times in all', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-pane-`);
  // (The copy is looked for on the disk first: a real moment, not a turn of the loop.)
  const moment = () => new Promise(resolve => setTimeout(resolve, 40));
  // (And as long as it takes on a busy machine: until what is waited for is so.)
  const until = async done => {
    for (let n = 0; n < 500 && !done(); n += 1) await moment();
  };
  // (A read that failed is tried again a while later: the clock is moved on by hand.)
  const now = Date.now;
  let later = 0;
  Date.now = () => now() + later;
  try {
    farSide();
    const { v } = await realPane();
    // Every read of a picture is dropped by the app (it does that when a pane closes).
    const exec = globalThis.__exec;
    let reads = 0;
    globalThis.__exec = (cmd, args, options) => {
      if (cmd !== 'cp') return exec(cmd, args, options);
      reads += 1;
      return new Promise(() => {});
    };
    const img = { path: '/x/slots/t/blobs/shot.png' };
    for (let tries = 1; tries <= 3; tries += 1) {
      assert.equal(v.imagePath(img), null);
      await until(() => reads === tries);
      assert.equal(reads, tries);
      // Asked again in the frames meanwhile: the same read, not another.
      v.imagePath(img);
      await moment();
      assert.equal(reads, tries);
      v.session.tick(Date.now() + 71000);
      await until(() => v.pictures.get(img.path).tries === tries);
      assert.equal(v.pictures.get(img.path).tries, tries, `after ${tries}`);
      // Not at the very next frame: a while after it failed.
      v.imagePath(img);
      await moment();
      assert.equal(reads, tries);
      later += 60_000;
    }
    v.imagePath(img);
    await moment();
    assert.equal(reads, 3, 'given up');
  } finally {
    Date.now = now;
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});
