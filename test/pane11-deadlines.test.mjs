// tools/test.sh node test/pane11-deadlines.test.mjs
// A call the app dropped never answers (it cancels a mod's calls when one of its panes
// closes). On a Mac every Cmd+V waited for two such calls with no deadline: the paste
// stayed "under way" for good, and Enter and every later paste did nothing, with no line.
// A picture's copy was waited for the same way, after the box was cleared. Each wait has
// a deadline now: a paste with no answer goes in as plain text, a picture that could not
// be copied is said so with the words back in the box.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, settled, until } from './stubs/pane.mjs';

const { keysOn } = await import('../mod/commands.js');

holdClock();

// A pane on a Mac. `lost`: the programs whose call never answers ('osascript', 'cp',
// 'sips'), and 'mkdir' for the folder the pane keeps pictures in.
async function onMac(t, lost) {
  const far = farSide();
  const base = globalThis.__exec;
  const runs = [];
  const home = mkdtempSync(`${tmpdir()}/mc-pane11-deadlines-`);
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = home;
  globalThis.__exec = (cmd, args, options) => {
    runs.push(cmd);
    return lost.has(cmd) ? new Promise(() => {}) : base(cmd, args, options);
  };
  const { v, cx } = await realPane();
  // (After the pane was made: what it keeps of its box is read and written as ever.)
  globalThis.__disk = {
    covers: path => lost.has('mkdir') && path === `${home}/data/my-claude`,
    mkdir: () => new Promise(() => runs.push('mkdir')),
  };
  t.after(() => {
    rmSync(home, { recursive: true, force: true });
    globalThis.__appHome = undefined;
    globalThis.__window = undefined;
    globalThis.__disk = undefined;
    globalThis.__exec = base;
  });
  const c = v.composer;
  c.input.focus();
  cx.read_from_clipboard = () => cx.clipboard;
  const key = keysOn('box', 'macos').find(k => k.keystroke === 'cmd-v');
  return {
    v,
    cx,
    c,
    runs,
    async paste(text) {
      cx.clipboard = text;
      key.run(v, cx);
      await settled();
    },
    // The pane's clock, a second at a time: it is what ends a call that has no answer.
    async seconds(n) {
      for (let i = 0; i < n; i += 1) {
        cx.elapse(1000);
        await settled();
      }
    },
    async enter() {
      c.input.replace('\n');
      c.input.say('change', {});
      c.input.say('submit', {});
      await settled();
    },
    sent: () => far.asked.filter(a => a.op === 'user').map(a => a.text),
  };
}

for (const what of ['osascript', 'mkdir'])
  test(`6R1 a paste whose ${what} call the app dropped goes in as plain text, and the box goes on`, async t => {
    const mac = await onMac(t, new Set([what]));
    const { c, cx } = mac;
    c.setText('fix this error: ', cx);
    await mac.paste('TypeError: x is undefined');
    await until(`the ${what} call`, () => mac.runs.includes(what));
    assert.equal(c.text(), 'fix this error: ', 'and has no answer');
    await mac.seconds(20);
    assert.equal(
      c.text(),
      'fix this error: TypeError: x is undefined',
      'the copied text is in the box'
    );
    assert.equal(c.pasting, null, 'no paste is under way any more');
    // Enter sends, and the next paste lands (its own call is dropped too).
    await mac.enter();
    assert.deepEqual(mac.sent(), ['fix this error: TypeError: x is undefined']);
    await mac.seconds(3); // (the Enter was let go)
    c.setText('and: ', cx);
    await mac.paste('second');
    await mac.seconds(20);
    assert.equal(c.text(), 'and: second');
  });

// (17R1: it sent them, twelve seconds after the Enter, with whatever the box held by
// then. An Enter that waited longer than a person does is nobody's: nothing goes, the
// words stay, and the copied text lands in them when the read gives up.)
test('6R1, 17R1 Enter pressed over a paste that never answers waits for no deadline: the words stay, and the copied text lands in them', async t => {
  const mac = await onMac(t, new Set(['osascript']));
  const { c, cx } = mac;
  c.setText('fix this error: ', cx);
  await mac.paste('TypeError: x is undefined');
  await mac.enter();
  assert.deepEqual(mac.sent(), [], 'Enter waits for the paste');
  await mac.seconds(20);
  assert.deepEqual(mac.sent(), []);
  assert.equal(c.text(), 'fix this error: TypeError: x is undefined');
  assert.equal(c.pasting, null, 'no paste is under way any more');
  assert.equal(c.error, null);
});

for (const what of ['cp', 'mkdir'])
  test(`6R1 a picture whose ${what} call the app dropped: the message comes back to the box and says so`, async t => {
    const mac = await onMac(t, new Set([what]));
    const { c, cx } = mac;
    c.attach('/somewhere/else/shot.png', cx);
    c.setText('what is wrong in this picture?', cx);
    // (Not waited for: before the deadline it never came back.)
    c.submit(cx, { person: true });
    await settled();
    await until(`the ${what} call`, () => mac.runs.includes(what));
    assert.equal(c.text(), '', 'the box was cleared for the send');
    assert.equal(c.sending, 1);
    await mac.seconds(30);
    assert.equal(c.sending, 0, 'nothing is on its way for ever');
    assert.equal(
      c.text(),
      'what is wrong in this picture?',
      'the words are back'
    );
    assert.deepEqual(
      c.files.map(f => f.name),
      ['shot.png'],
      'with the picture'
    );
    assert.match(
      c.error,
      /^Not sent: shot\.png could not be copied on this computer \(no answer/
    );
    assert.deepEqual(mac.sent(), []);
  });

test('6R1 /export whose file the app never wrote says so', async t => {
  const far = farSide({ control: { export_conversation: { text: 'the conversation' } } });
  const home = mkdtempSync(`${tmpdir()}/mc-pane11-export-`);
  globalThis.__appHome = home;
  const { v, cx } = await realPane();
  let asked = 0;
  globalThis.__disk = {
    covers: path => path.startsWith(`${home}/data/my-claude/exports`),
    mkdir: () => new Promise(() => (asked += 1)),
  };
  t.after(() => {
    rmSync(home, { recursive: true, force: true });
    globalThis.__appHome = undefined;
    globalThis.__disk = undefined;
  });
  v.exportConversation(cx, '');
  await until('the folder is asked for', () => asked > 0);
  assert.equal(v.error, null);
  for (let i = 0; i < 12; i += 1) {
    cx.elapse(1000);
    await settled();
  }
  assert.equal(v.error, 'Could not export: no answer (writing the file)');
  assert.equal(cx.clipboard, null, 'nothing is said to be copied');
  assert.ok(far.sent().some(line => line.startsWith('control export_conversation')));
});

test('6R1 a picture in a format Claude cannot read whose conversion never answers is said the same way', async t => {
  const mac = await onMac(t, new Set(['sips']));
  const { c, cx } = mac;
  c.attach('/somewhere/else/photo.heic', cx);
  c.setText('and this one?', cx);
  c.submit(cx, { person: true });
  await settled();
  await until('the sips call', () => mac.runs.includes('sips'));
  await mac.seconds(30);
  assert.equal(c.sending, 0);
  assert.equal(c.text(), 'and this one?');
  assert.match(
    c.error,
    /^Not sent: photo\.heic could not be copied on this computer \(no answer/
  );
});
