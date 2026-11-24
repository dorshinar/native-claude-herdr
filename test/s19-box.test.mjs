// tools/test.sh node test/s19-box.test.mjs
// 19S1: something selected in the box, ⌘V over it, Enter before the clipboard answered:
// the Enter's line break stood in place of what was selected, the box was put back with
// a bare cursor, and the paste landed in front of what it was to replace:
// "!rm -rf build", "build" selected, "dist" pasted, ran "rm -rf distbuild".
// 19S4: a paste that took the place of his own "/" line or shell line kept the box's
// kind and was carried out by the key pressed before it was read.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { onMac as paneOnMac } from './stubs/mac.mjs';
import { holdClock, released } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

await import('../mod/main.js');
const { keysOn } = await import('../mod/commands.js');
const { enterAt, enterSpan, withoutEnter } = await import('../mod/input.js');

holdClock();

const WAS_READ = 'Not sent: the paste was still being read. Look at the box, then press Enter again.';
const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};
const went = (side, from) =>
  side.asked
    .slice(from)
    .filter(a => ['user', 'bash', 'control'].includes(a.op))
    .map(a => `${a.op}:${JSON.stringify(a.text ?? a.command ?? a.request)}`);

async function onMac(t) {
  const mac = await paneOnMac(t, {
    far: { ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } } },
  });
  const { v, cx } = mac;
  const box = name => keysOn('box', 'macos').find(k => k.keystroke === name);
  return Object.assign(mac, {
    async button() {
      click(v.render(cx), `${v.key}-send`, cx);
      await turns();
    },
    async ctrlEnter() {
      released(v, 'enter');
      box('ctrl-enter').run(v, cx);
      await turns();
    },
  });
}

// The box, what is selected in it, the clipboard; then the key in the read (`race`) or
// after the paste landed. What went, the box, the pane's line.
async function pasted(t, [text, sel, clip], door, race) {
  const mac = await onMac(t);
  const { cx, c, side, v } = mac;
  cx.elapse(3000);
  mac.put(text);
  c.setRange(sel);
  const from = side.asked.length;
  await mac.paste(clip);
  if (race) {
    await mac[door]();
    await mac.lands();
  } else {
    await mac.lands();
    await mac[door]();
  }
  await turns();
  await cx.settle();
  return { went: went(side, from), box: c.text(), line: v.error ?? null };
}

const WORDS = [
  ['fix the bug in foo', { start: 15, end: 18 }, 'bar', 'user:"fix the bug in bar"'],
  ['foo is the bug', { start: 0, end: 3 }, 'bar', 'user:"bar is the bug"'],
  ['one\ntwo\nthree', { start: 4, end: 7 }, '2', 'user:"one\\n2\\nthree"'],
  // What is selected begins, or ends, with a line break: by the texts alone the break
  // Enter wrote could be either one; the cursor says which.
  ['one\ntwo\nthree', { start: 3, end: 7 }, ' 2', 'user:"one 2\\nthree"'],
  ['one\ntwo\nthree', { start: 4, end: 8 }, '2 ', 'user:"one\\n2 three"'],
];
for (const [text, sel, clip, goes] of WORDS)
  for (const door of ['enter', 'button', 'ctrlEnter'])
    test(`19S1: ${JSON.stringify(text)} ${sel.start}-${sel.end} + ${JSON.stringify(clip)}, ${door} in the read: the paste takes the place of what was selected`, async t => {
      const race = await pasted(t, [text, sel, clip], door, true);
      const after = await pasted(t, [text, sel, clip], door, false);
      assert.deepEqual(race.went, [goes]);
      assert.deepEqual(after.went, [goes]);
      assert.equal(race.box, '');
      assert.equal(race.line, null);
    });

const LINES = [
  ['!rm -rf build', { start: 8, end: 13 }, 'dist', '!rm -rf dist'],
  ['!git push origin main', { start: 17, end: 21 }, 'feature', '!git push origin feature'],
  ['/model sonnet', { start: 7, end: 13 }, 'opus', '/model opus'],
  // 19S4: all of his line selected: nothing he typed is in what would run.
  ['/help', { start: 0, end: 5 }, '/mode bypass', '/mode bypass'],
  ['!ls', { start: 1, end: 3 }, 'touch x', '!touch x'],
  // …and a paste that wrote the command in front of what he typed, or behind a bare
  // "!" or "/".
  ['/help', { start: 0, end: 0 }, '/mode bypass ', '/mode bypass /help'],
  ['/help', { start: 1, end: 1 }, 'mode bypass ', '/mode bypass help'],
  ['!ls', { start: 1, end: 1 }, 'rm -rf x; ', '!rm -rf x; ls'],
  ['!', { start: 1, end: 1 }, 'touch x', '!touch x'],
];
for (const [text, sel, clip, box] of LINES)
  for (const door of ['enter', 'button', 'ctrlEnter'])
    test(`19S1/19S4: ${JSON.stringify(text)} ${sel.start}-${sel.end} + ${JSON.stringify(clip)}, ${door} in the read: nothing runs, the box holds what the paste made`, async t => {
      const race = await pasted(t, [text, sel, clip], door, true);
      assert.deepEqual(race.went, []);
      assert.equal(race.box, box);
      assert.equal(race.line, WAS_READ);
    });

const BEHIND = [
  ['/model ', { start: 7, end: 7 }, 'opus', 'control:{"subtype":"set_model","model":"opus"}'],
  ['!echo ', { start: 6, end: 6 }, 'hi', 'bash:"echo hi"'],
  // Where the cursor was when the key was pressed, inside his line.
  ['!echo  there', { start: 6, end: 6 }, 'hi', 'bash:"echo hi there"'],
  ['/model s', { start: 7, end: 7 }, 'opu', 'control:{"subtype":"set_model","model":"opus"}'],
  ['/m', { start: 2, end: 2 }, 'odel opus', 'control:{"subtype":"set_model","model":"opus"}'],
];
for (const [text, sel, clip, goes] of BEHIND)
  for (const door of ['enter', 'button', 'ctrlEnter'])
    test(`19S4: ${JSON.stringify(text)} + ${JSON.stringify(clip)} added to it at ${sel.start}, ${door} in the read: goes as before`, async t => {
      const race = await pasted(t, [text, sel, clip], door, true);
      assert.deepEqual(race.went, [goes]);
      assert.equal(race.line, null);
    });

test('19S1: Enter alone over what is selected sends the box as it stood, whatever was selected', async t => {
  for (const sel of [
    { start: 4, end: 7 },
    { start: 3, end: 7 },
    { start: 4, end: 8 },
    { start: 0, end: 13 },
    { start: 7, end: 13 },
  ]) {
    const mac = await onMac(t);
    const { cx, c, side } = mac;
    cx.elapse(3000);
    mac.put('one\ntwo\nthree');
    c.setRange(sel);
    const from = side.asked.length;
    await mac.enter();
    await turns();
    await cx.settle();
    assert.deepEqual(went(side, from), ['user:"one\\ntwo\\nthree"'], JSON.stringify(sel));
  }
});

test('19S1: where Enter wrote its break, and over what', () => {
  // A bare cursor.
  assert.deepEqual(enterSpan('a\nb', 'ab'), { at: 1, over: 0 });
  assert.deepEqual(enterSpan('ab\n', 'ab'), { at: 2, over: 0 });
  assert.deepEqual(enterSpan('\nab', 'ab'), { at: 0, over: 0 });
  assert.deepEqual(enterSpan('\n', ''), { at: 0, over: 0 });
  // Over what was selected.
  assert.deepEqual(enterSpan('a\nc', 'abbbc'), { at: 1, over: 3 });
  assert.deepEqual(enterSpan('\n', 'abc'), { at: 0, over: 3 });
  // It began or ended with a line break: the cursor picks.
  assert.deepEqual(enterSpan('a\n\nb', 'a\nfoo\nb', 2), { at: 1, over: 4 });
  assert.deepEqual(enterSpan('a\n\nb', 'a\nfoo\nb', 3), { at: 2, over: 4 });
  assert.equal(withoutEnter('a\n', 'a\nfoo'), 'a\nfoo');
  assert.equal(withoutEnter('a\n b', 'a\nfoo b'), 'a\nfoo b');
  assert.equal(enterAt('a\n b', 'a\nfoo b'), 1);
  // A cursor that fits no break: by the texts.
  assert.deepEqual(enterSpan('a\nb', 'ab', 0), { at: 1, over: 0 });
  assert.deepEqual(enterSpan('a\nb', 'ab', 99), { at: 1, over: 0 });
  assert.deepEqual(enterSpan('a\nb', 'ab', null), { at: 1, over: 0 });
  // Not `before` with one span turned into a break.
  assert.equal(enterSpan('ab', 'ab'), null);
  assert.equal(enterSpan('abc', 'ab'), null);
  assert.equal(enterSpan('a\n\nb', 'ab'), null);
  assert.equal(enterSpan('x\nb', 'ab'), null);
  assert.equal(enterSpan('a\nx', 'ab'), null);
  assert.equal(enterSpan('a b', 'ab'), null);
  assert.equal(enterSpan('a\nb', undefined), null);
  assert.equal(enterAt('ab', 'ab'), -1);
  assert.equal(withoutEnter('abc', 'ab'), 'abc');
  // Every span of a text, every cursor: found, and `before` is `now` with it put back.
  const before = 'a\n\nbc\n';
  for (let start = 0; start <= before.length; start += 1)
    for (let end = start; end <= before.length; end += 1) {
      const now = `${before.slice(0, start)}\n${before.slice(end)}`;
      const span = enterSpan(now, before, start + 1);
      if (now === before) {
        assert.equal(span, null);
        continue;
      }
      assert.deepEqual(span, { at: start, over: end - start }, `${start}-${end}`);
      const blind = enterSpan(now, before);
      assert.equal(blind.over, end - start);
      assert.equal(now.slice(0, blind.at) + before.slice(blind.at, blind.at + blind.over) + now.slice(blind.at + 1), before);
    }
});

test('19S1: the same text has the same landing places (boxmarks.js `spans`)', async () => {
  const { BoxMarks, edit } = await import('../mod/boxmarks.js');
  const T = 'one\ntwo\nthree';
  const to = (marks, now) => marks.across(edit(marks.text, now), { read: true, now });
  // A break over "⏎two" and the text put back: the span is the one it was.
  const marks = new BoxMarks(T);
  const mark = marks.lands({ start: 3, end: 7 });
  const other = marks.lands({ start: 13, end: 13 });
  to(marks, 'one\n\nthree');
  assert.deepEqual(mark, { start: 3, end: 4 });
  assert.deepEqual(other, { start: 10, end: 10 });
  assert.equal(marks.spans.text, T);
  to(marks, T);
  assert.deepEqual(mark, { start: 3, end: 7 });
  assert.deepEqual(other, { start: 13, end: 13 });
  // (The text before the way back is remembered as any is, for the way forward again.
  // Turned by 23C2: a text that was the box's again let go of all remembered after it.)
  assert.equal(marks.spans.text, 'one\n\nthree');
  // Every edit across the marks remembers the text before it, also one that reaches
  // into nothing selected. (Turned by 23C2: only an edit that reached into a place
  // was remembered, and whether "the same text has the same places" held depended on
  // which edits had come between.)
  to(marks, `${T}!`);
  assert.equal(marks.spans.text, T);
  to(marks, `x${T}!`);
  assert.equal(marks.spans.text, `${T}!`);
  assert.deepEqual(mark, { start: 4, end: 8 });
  // Each text is remembered, the last first (pass 23: the first alone was, and one undo
  // of two edits was back at a text with no places); a paste that landed is no longer
  // set back; the last one landed: nothing is kept.
  to(marks, 'xone\ntw\nthree!');
  to(marks, 'xone\nt\nthree!');
  assert.equal(marks.spans.text, 'xone\ntw\nthree!');
  assert.equal(marks.spans.older.text, `x${T}!`);
  marks.landed(mark);
  assert.notEqual(marks.spans, null);
  to(marks, `x${T}!`);
  assert.deepEqual(mark, { start: 4, end: 6 });
  assert.equal(marks.spans.text, 'xone\nt\nthree!');
  to(marks, 'x!');
  marks.landed(other);
  assert.equal(marks.spans, null);
  const last = new BoxMarks(T);
  const only = last.lands({ start: 4, end: 7 });
  to(last, 'one\n\nthree');
  assert.notEqual(last.spans, null);
  last.landed(only);
  assert.equal(last.spans, null);
});
