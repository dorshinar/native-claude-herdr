// The pane's own commands and the loop that takes scripted ones: a command that takes
// long does not hold back the ones behind it; what is typed after a command's name is
// used or said not to be; the error line over the box is read whole.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, realPane } from './stubs/pane.mjs';
import { elements, given, ids, texts } from './stubs/tree.mjs';

const { COMMANDS, TERMINAL_ONLY, commandNamed } =
  await import('../mod/commands.js');
const { default: MyClaude } = await import('../mod/main.js');

const flush = async (turns = 20) => {
  for (let turn = 0; turn < turns; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
const typed = async (text, { fixture, far = {} } = {}) => {
  const side = farSide(far);
  const { v, cx } = await realPane({ fixture });
  v.composer.setValue(text);
  await v.composer.submit(cx);
  await cx.settle();
  return { far: side, v, cx };
};

// -- the loop of scripted commands ---------------------------------------------------------------

// A pane as the app starts it, its tasks running: scripted commands come when the test
// hands them over (`say`), in order, as the app does.
async function listening(far) {
  const side = farSide(far);
  const waiting = [];
  const ready = [];
  globalThis.__nextCommand = () =>
    new Promise(resolve =>
      ready.length ? resolve(ready.shift()) : waiting.push(resolve)
    );
  const cx = context();
  cx.started = true;
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: 't', cwd: '/w' }, cx);
  v.session.link = 'live';
  const say = async command => {
    if (waiting.length) waiting.shift()(command);
    else ready.push(command);
    await flush();
  };
  return { side, v, cx, say };
}
const ops = side => side.asked.filter(a => a.to === 'daemon').map(a => a.op);

test('a scripted send over a link that hangs does not hold back the commands behind it', async () => {
  // The daemon never answers the message: the send is out for most of a minute.
  const { side, v, say } = await listening({
    ops: { user: () => new Promise(() => {}) },
  });
  try {
    await say('fill:run the tests');
    await say('send');
    assert.deepEqual(ops(side), ['user']);
    await say('stop');
    await say('fill:typed meanwhile');
    await say('focus');
    assert.deepEqual(
      ops(side),
      ['user', 'interrupt'],
      'Stop went out behind the send'
    );
    assert.equal(v.composer.text(), 'typed meanwhile');
    assert.equal(v.composer.input.focused, true);
  } finally {
    globalThis.__nextCommand = null;
    v.session.close();
  }
});

test('scripted sends go out in the order they came: the second waits for the first, and for nothing else', async () => {
  const answers = [];
  const { side, v, say } = await listening({
    ops: { user: () => new Promise(resolve => answers.push(resolve)) },
  });
  try {
    await say('fill:first');
    await say('send');
    await say('fill:second');
    await say('send');
    const sent = () => side.asked.filter(a => a.op === 'user').map(a => a.text);
    assert.deepEqual(sent(), ['first']);
    answers[0]({ ok: true });
    await flush();
    assert.deepEqual(sent(), ['first', 'second']);
    // One that failed does not end the line of them.
    answers[1]({ ok: false, error: 'no room' });
    await flush();
    await say('send');
    assert.deepEqual(sent(), ['first', 'second', 'second']);
  } finally {
    globalThis.__nextCommand = null;
    v.session.close();
  }
});

// -- what is typed after a command's name ----------------------------------------------------------

test('/copy n copies the nth answer from the end; a number past the first, or no number, says so', async () => {
  const fixture = 'tools.jsonl';
  const last = await typed('/copy', { fixture });
  assert.match(last.cx.clipboard, /^## Summary/);
  assert.equal(last.v.copied, 'last');
  assert.match(
    (await typed('/copy 1', { fixture })).cx.clipboard,
    /^## Summary/
  );
  const second = await typed('/copy 2', { fixture });
  assert.equal(
    second.cx.clipboard,
    'Step 7: finish. Create summary with all parts.'
  );
  assert.equal(second.v.copied, 'last');
  assert.equal(
    (await typed('/copy 8', { fixture })).cx.clipboard,
    'Step 1 done. Now step 2.'
  );
  // Nothing is copied, and no tick shows, where the words name no answer.
  for (const [text, said] of [
    ['/copy 9', 'Claude has given 8 answers so far'],
    ['/copy 0', 'Usage: /copy [n]: the nth answer from the end'],
    ['/copy the plan', 'Usage: /copy [n]: the nth answer from the end'],
  ]) {
    const got = await typed(text, { fixture });
    assert.deepEqual(
      [got.cx.clipboard, got.v.copied, got.v.error],
      [null, null, said],
      text
    );
  }
  assert.equal(commandNamed('copy').hint, '[n]');
});

test('/export name.md saves under that name, and the note says where; a path keeps only its last part', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-box5-'));
  globalThis.__appHome = home;
  globalThis.__notified = [];
  try {
    const far = {
      control: {
        export_conversation: {
          text: 'the words',
          default_filename: 'conv.txt',
        },
      },
    };
    const folder = path.join(home, 'data/my-claude/exports');
    await typed('/export', { far });
    await typed('/export notes.md', { far });
    await typed('/export ~/Desktop/for dor.md', { far });
    assert.deepEqual(fs.readdirSync(folder).sort(), [
      'conv.txt',
      'for-dor.md',
      'notes.md',
    ]);
    assert.equal(
      fs.readFileSync(path.join(folder, 'notes.md'), 'utf8'),
      'the words'
    );
    const notes = globalThis.__notified
      .filter(n => n[0] === 'notify')
      .map(n => n[1].body);
    assert.match(notes[0], /^Copied to the clipboard\. Saved in /);
    assert.match(notes[1], /^Copied to the clipboard\. Saved as notes\.md in /);
    assert.match(notes[2], /Saved as for-dor\.md in /);
    assert.equal(commandNamed('export').hint, '[file name]');
  } finally {
    globalThis.__appHome = undefined;
    globalThis.__notified = undefined;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('/plugin with words opens the sheet and says the words were not carried out; "marketplace" is its alias', async () => {
  const plain = await typed('/plugin');
  assert.deepEqual([plain.v.sheet?.what, plain.v.error], ['plugin', null]);
  const install = await typed('/plugin install x@y');
  assert.equal(install.v.sheet?.what, 'plugin');
  assert.equal(
    install.v.error,
    "Not done from here. In a shell on Claude's machine: claude plugin install x@y, then Reload plugins"
  );
  assert.deepEqual(install.far.sent(), []);
  assert.equal(commandNamed('marketplace'), commandNamed('plugin'));
  assert.equal((await typed('/marketplace')).v.sheet?.what, 'plugin');
});

test('screens of the terminal the pane has not: tui, daemon, subtask, artifacts, cloud-plugins, scroll-speed', async () => {
  // (24C2: each is in the table that says which commands are the terminal's while the
  // program's own are not read; his Enter on one opens a terminal:
  // test/term24b-one.test.mjs. The pane said "/NAME opens a screen in the terminal…"
  // to any send; one that nobody pressed for goes as typed, as every such line.)
  for (const name of [
    'tui',
    'daemon',
    'subtask',
    'artifacts',
    'cloud-plugins',
    'scroll-speed',
  ]) {
    assert.ok(TERMINAL_ONLY.has(name), name);
    const got = await typed(`/${name}`);
    assert.deepEqual(got.far.sent(), [`user /${name}`], name);
    assert.equal(got.v.composer.error, null, name);
  }
  // None of them is also a command of the pane.
  for (const name of TERMINAL_ONLY)
    assert.equal(commandNamed(name), undefined, name);
  assert.ok(COMMANDS.length > 30);
});

// -- the error line ----------------------------------------------------------------------------------

test('the error line over the box is not cut: a long one wraps, whole', async () => {
  farSide();
  const { v, cx } = await realPane();
  const long =
    'Back in the box: the pane closed while this was being sent. It may or may not have arrived: look above before sending it again.';
  v.error = long;
  const drawn = v.render(cx);
  assert.ok(ids(drawn).includes(`${v.key}-error`));
  const said = elements(drawn).find(el =>
    el.calls.some(([n, a]) => n === 'child' && a[0] === long)
  );
  assert.ok(said, 'the words are drawn whole');
  assert.equal(
    said.calls.some(([n]) => n === 'truncate'),
    false
  );
  // The box's own line is whole too, in a row of its own (keys7-words.test.mjs).
  v.error = null;
  v.composer.error = `Not sent: ${long}`;
  const box = v.composer.render(v.t);
  assert.ok(texts(box).includes(v.composer.error));
  assert.equal(given(box, `${v.key}-box-error`, 'truncate'), null);
});
