// tools/test.sh node test/keep12-late.test.mjs
// 7R6: a kept draft that is read late into an empty box took its pastes into memory
// only: the kept draft's token had no paste after the next start. They are kept again
// at once. And on a Mac a paste of something that is no text (a picture, copied files)
// whose clipboard read never answered pasted nothing and said nothing: it says so.
// 6T1: after such a late draft the next long paste is numbered past the kept ones, and
// what is sent holds the kept paste.
// 6T3: words that come back from a "no" that did not get through keep their paste: the
// kept pastes hold it again, or the token would have none after the next start.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  holdClock,
  realPane,
  settled,
  storage,
  until,
} from './stubs/pane.mjs';

const { appHome } = await import('herdr');

holdClock();

const lines = word =>
  Array.from({ length: 20 }, (_, i) => `${word} ${i + 1}`).join('\n');
const KEPT = lines('kept');
const NEXT = lines('next');
const TOKEN = '[Pasted text #1 +20 lines]';
const DRAFT = `look at this: ${TOKEN} and say why`;
const found = {
  draft: DRAFT,
  pastes: JSON.stringify([[1, KEPT]]),
  sending: null,
};

test('7R6 a kept draft read late into an empty box: its pastes are kept again at once', async t => {
  const kept = storage();
  t.after(() => kept.end());
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  assert.equal(kept.get('pastes:t'), undefined);
  c.late(found, cx);
  assert.equal(c.text(), DRAFT);
  assert.deepEqual(JSON.parse(kept.get('pastes:t')), [[1, KEPT]]);
  await kept.app.settled();
  assert.deepEqual(
    JSON.parse(kept.app.file('pastes-t')),
    [[1, KEPT]],
    'in the file'
  );
});

test('6T1 after a late draft the next long paste is "#2", and what is sent holds the kept paste', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  assert.equal(c.pasteSeq, 0, 'a pane that has folded nothing yet');
  c.late(found, cx);
  // A long text pasted behind the draft.
  c.input.set_selected_range({ start: c.text().length, end: c.text().length });
  c.input.replace(NEXT);
  c.input.say('change', {});
  assert.equal(c.text(), `${DRAFT}[Pasted text #2 +20 lines]`);
  assert.equal(
    c.pastes.get(1),
    KEPT,
    'the kept paste is still behind its token'
  );
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    far.asked.filter(a => a.op === 'user').map(a => a.text),
    [`look at this: ${KEPT} and say why${NEXT}`]
  );
});

test('6T3 words that come back from a "no" that did not get through: the kept pastes hold their paste again', async t => {
  const kept = storage();
  t.after(() => kept.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  let answer = null;
  const pane = await askingPane({
    far: { ops: { respond: () => new Promise(resolve => (answer = resolve)) } },
  });
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.changed(cx);
  pane.draw();
  cx.elapse(1000);
  const c = v.composer;
  c.setText('no, run this instead: ', cx);
  c.input.replace(KEPT);
  c.input.say('change', {});
  const typed = `no, run this instead: ${TOKEN}`;
  assert.equal(c.text(), typed);
  assert.deepEqual(JSON.parse(kept.get('pastes:t')), [[1, KEPT]]);
  const going = c.submit(cx, { person: true });
  await settled();
  assert.equal(c.text(), '');
  assert.equal(kept.get('pastes:t'), undefined, 'gone with the words');
  await until('the answer is out', () => answer);
  answer({ ok: false, error: 'the socket closed' });
  await going;
  await cx.settle();
  assert.equal(c.text(), typed);
  assert.deepEqual(
    JSON.parse(kept.get('pastes:t')),
    [[1, KEPT]],
    'kept again with the draft'
  );
  assert.equal(kept.get('draft:t'), typed);
});

// A pane on a Mac whose clipboard script never answers.
async function onMac(t) {
  farSide();
  const base = globalThis.__exec;
  const home = mkdtempSync(`${tmpdir()}/mc-keep12-late-`);
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = home;
  const asked = [];
  globalThis.__exec = (cmd, args, options) => {
    asked.push(cmd);
    return cmd === 'osascript'
      ? new Promise(() => {})
      : base(cmd, args, options);
  };
  const { v, cx } = await realPane();
  t.after(() => {
    v.session.close();
    rmSync(home, { recursive: true, force: true });
    globalThis.__appHome = undefined;
    globalThis.__window = undefined;
    globalThis.__exec = base;
  });
  return {
    v,
    cx,
    c: v.composer,
    asked,
    async seconds(n) {
      for (let i = 0; i < n; i += 1) {
        cx.elapse(1000);
        await settled();
      }
    },
  };
}

test('7R6 a paste of a picture or files whose clipboard read never answers says that nothing was pasted', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.setText('look at ', cx);
  // The field's word for a paste that is no text.
  c.input.say('paste_other', {});
  await until('the clipboard is asked', () => mac.asked.includes('osascript'));
  assert.equal(c.error, null);
  await mac.seconds(20);
  assert.equal(c.pasting, null, 'no paste is under way any more');
  assert.equal(c.text(), 'look at ');
  assert.equal(c.files.length, 0);
  assert.equal(
    c.error,
    'Not pasted: the clipboard could not be read. Paste again.'
  );
});

test('7R6 …with text on the clipboard the text goes in, and nothing is said', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.setText('fix this: ', cx);
  c.paste(cx, 'TypeError');
  await mac.seconds(20);
  assert.equal(c.text(), 'fix this: TypeError');
  assert.equal(c.error, null);
});
