// tools/test.sh node test/s20-box.test.mjs
// Pass 20's findings in the box, where an Enter comes inside a clipboard's read:
// 20S1 / 20H4: Enter over a selection that is exactly one line break changes nothing in
//   the text, and the text "before the Enter" was taken to be the one before his last
//   edit: the words that edit took out went with the message (seen live).
// 20H2: the box put back to what it was before the Enter's break lost the paste behind
//   a token the break had touched.
// 20S2 / 20H3: two pastes keyed over one selection: the second landed inside the first.
// 20S3: a file pasted into a "/" line or a shell line makes words for Claude of it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { onMac as paneOnMac } from './stubs/mac.mjs';
import { holdClock, released } from './stubs/pane.mjs';
import { click } from './stubs/tree.mjs';

await import('../mod/main.js');
const { keysOn } = await import('../mod/commands.js');

holdClock();

const WAS_READ = 'Not sent: the paste was still being read. Look at the box, then press Enter again.';
const WITH_FILE =
  'Not sent: the paste attached a file, and with a file this line goes to Claude as words. Take the file off to run it.';
const LONG = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n');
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
  const { v, cx, c } = mac;
  const box = name => keysOn('box', 'macos').find(k => k.keystroke === name);
  // A key of his in the field: what it writes goes in at the cursor, over what is
  // selected, and the field says so, also where the text is as it was (seen live).
  const keys = text => {
    c.input.replace(text);
    c.input.say('change', {});
  };
  cx.elapse(3000);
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
    async shiftEnter() {
      keys('\n');
      c.input.say('submit', { shift: true });
      await turns();
    },
  });
}

async function done(mac) {
  await turns();
  await mac.cx.settle();
}

test('20S1: Shift+Enter over a word, the break selected, Enter: the word that was taken out does not come back', async t => {
  for (const [text, sel, goes] of [
    ['!echo x y z', { start: 8, end: 9 }, 'bash:"echo x \\n z"'],
    ['send it to bob and NOT to alice ok', { start: 15, end: 31 }, 'user:"send it to bob \\n ok"'],
  ]) {
    const mac = await onMac(t);
    const { c, side } = mac;
    mac.put(text);
    c.setRange(sel);
    await mac.shiftEnter();
    const at = c.range().start;
    c.setRange({ start: at - 1, end: at });
    const from = side.asked.length;
    await mac.enter();
    await done(mac);
    assert.deepEqual(went(side, from), [goes], text);
    assert.equal(c.text(), '');
  }
});

test('20S1: a key that writes what stood there leaves no older text to go back to', async t => {
  const mac = await onMac(t);
  const { c, side } = mac;
  // "ab", then "c" typed, then "c" selected and typed over, then a break typed and
  // selected and Enter: nothing of an earlier text comes back, and nothing is lost.
  mac.put('ab');
  mac.type('c');
  c.setRange({ start: 2, end: 3 });
  mac.type('c');
  assert.deepEqual(c.typed, ['abc', 'abc']);
  assert.equal(c.rewrote, true);
  mac.type('d');
  assert.equal(c.rewrote, false);
  await mac.shiftEnter();
  c.setRange({ start: 4, end: 5 });
  const from = side.asked.length;
  await mac.enter();
  await done(mac);
  assert.deepEqual(went(side, from), ['user:"abcd"']);
});

for (const door of ['enter', 'button', 'ctrlEnter'])
  test(`20S1 / 20H4: a paste over a selection that is one line break, ${door} in the read: it takes the break's place`, async t => {
    for (const [text, sel, clip, goes] of [
      ['one\ntwo', { start: 3, end: 4 }, 'bar', 'user:"onebartwo"'],
      ['one\n\ntwo', { start: 4, end: 5 }, ' ', 'user:"one\\n two"'],
    ]) {
      const mac = await onMac(t);
      const { c, side } = mac;
      mac.put(text);
      c.setRange(sel);
      const from = side.asked.length;
      await mac.paste(clip);
      await mac[door]();
      await mac.lands();
      await done(mac);
      assert.deepEqual(went(side, from), [goes], text);
    }
    // In a shell line the paste took the place of something of his: nothing runs.
    const mac = await onMac(t);
    const { c, side, v } = mac;
    mac.put('!echo a\ntouch b');
    c.setRange({ start: 7, end: 8 });
    const from = side.asked.length;
    await mac.paste(' && echo ');
    await mac[door]();
    await mac.lands();
    await done(mac);
    assert.deepEqual(went(side, from), []);
    assert.equal(c.text(), '!echo a && echo touch b');
    assert.equal(v.error, WAS_READ);
  });

test('20H2: Enter inside a read that brings nothing, with the cursor in a paste\'s token or the token selected: the paste is still behind it', async t => {
  for (const where of ['inside', 'over', 'beside']) {
    const mac = await onMac(t);
    const { c, side } = mac;
    mac.put('see ');
    await mac.paste(LONG);
    await mac.lands('');
    mac.type(' and fix foo');
    const text = c.text();
    const at = text.indexOf('[Pasted');
    const end = text.indexOf(']', at) + 1;
    assert.ok(at >= 0 && end > at, text);
    const kept = [...c.pastes.keys()];
    assert.equal(kept.length, 1);
    c.setRange(
      where === 'inside' ? { start: at + 5, end: at + 5 } : where === 'over' ? { start: at, end } : { start: end, end }
    );
    await mac.paste('');
    await mac.enter();
    await mac.lands('');
    await done(mac);
    assert.equal(c.text(), text, where);
    assert.deepEqual([...c.pastes.keys()], kept, where);
    // The next Enter sends the paste written out.
    const from = side.asked.length;
    await mac.enter();
    await done(mac);
    assert.deepEqual(went(side, from), [`user:${JSON.stringify(`see ${LONG} and fix foo`)}`], where);
  }
});

test('20S2 / 20H3: two pastes keyed over one selection: the second goes in behind the first', async t => {
  for (const [text, sel, clips, box] of [
    ['say hello', { start: 4, end: 9 }, ['a', 'b'], 'say ab'],
    ['fix the bug in foo', { start: 15, end: 18 }, ['abcdef', 'abcdef'], 'fix the bug in abcdefabcdef'],
    ['whole', { start: 0, end: 5 }, ['x', 'y'], 'xy'],
    ['whole box', { start: 0, end: 9 }, ['a longer text', '!'], 'a longer text!'],
    // A bare cursor, as before.
    ['ab', { start: 1, end: 1 }, ['1', '2'], 'a12b'],
  ]) {
    const mac = await onMac(t);
    const { c } = mac;
    mac.put(text);
    c.setRange(sel);
    await mac.paste(clips[0]);
    await mac.paste(clips[1]);
    await mac.lands();
    await mac.lands();
    await done(mac);
    assert.equal(c.text(), box, text);
  }
});

test('20S2: a paste keyed over another selection that begins where the first went in takes that selection\'s place', async () => {
  const { BoxMarks, edit } = await import('../mod/boxmarks.js');
  const marks = new BoxMarks('abcdef');
  const first = marks.lands({ start: 2, end: 2 });
  const second = marks.lands({ start: 2, end: 5 });
  const caret = marks.lands({ start: 2, end: 2 });
  const far = marks.lands({ start: 6, end: 6 });
  // "XY" goes in at 2.
  marks.across(edit('abcdef', 'abXYcdef'), { read: true, now: 'abXYcdef' });
  marks.behind(first, 2, 2);
  assert.deepEqual(second, { start: 4, end: 7 });
  assert.deepEqual(caret, { start: 4, end: 4 });
  assert.deepEqual(far, { start: 8, end: 8 });
});

for (const door of ['enter', 'button', 'ctrlEnter'])
  test(`20S3: a file pasted into a shell line or a "/" line, ${door} in the read: nothing goes, the file is in the box`, async t => {
    for (const text of ['!cat ', '/clear']) {
      const mac = await onMac(t);
      const { c, side, v } = mac;
      mac.put(text);
      const from = side.asked.length;
      await mac.paste('name.txt');
      await mac[door]();
      await mac.lands('file\t/w/name.txt\n');
      await done(mac);
      assert.deepEqual(went(side, from), [], text);
      assert.equal(c.files.length, 1, text);
      assert.equal(v.error, WITH_FILE, text);
    }
    // Words with a file go as before.
    const mac = await onMac(t);
    const { side } = mac;
    mac.put('look at this');
    const from = side.asked.length;
    await mac.paste('name.txt');
    await mac[door]();
    await mac.lands('file\t/w/name.txt\n');
    await done(mac);
    assert.equal(went(side, from).length, 1);
  });

// 21H2: only a cursor BEHIND the paste's place was put back when the paste landed
// elsewhere: one before it ended behind the pasted text. 21H3: what he had selected for
// a second paste was selected no more after the first landed, and the second went in
// before the words it was to replace.
test('21H2: he typed on before the paste\'s place while it was read: the cursor stays with what he typed', async t => {
  for (const [at, typed, box] of [
    [3, 'x', 'fixxy the bug in PASTE foo and bar'],
    [0, 'x', 'xyfix the bug in PASTE foo and bar'],
    // …and behind it, as before.
    [19, 'x', 'fix the bug in PASTE foo xyand bar'],
  ]) {
    const mac = await onMac(t);
    const { c } = mac;
    mac.put('fix the bug in foo and bar');
    c.setRange({ start: 15, end: 15 });
    await mac.paste('PASTE ');
    c.setRange({ start: at, end: at });
    mac.type(typed);
    await mac.lands();
    await done(mac);
    mac.type('y');
    assert.equal(c.text(), box, String(at));
  }
});

test('21H3: a second paste keyed over another selection while the first is read takes that selection\'s place', async t => {
  const TEXT = 'fix the bug in foo and bar';
  for (const [first, second] of [
    // The second selection begins where the first paste goes in, ends there, lies
    // before it, lies behind it.
    [{ start: 15, end: 15 }, { start: 15, end: 18 }],
    [{ start: 15, end: 15 }, { start: 8, end: 15 }],
    [{ start: 15, end: 15 }, { start: 4, end: 7 }],
    [{ start: 15, end: 15 }, { start: 23, end: 26 }],
    [{ start: 15, end: 18 }, { start: 23, end: 26 }],
    [{ start: 15, end: 18 }, { start: 0, end: 3 }],
  ]) {
    const both = async race => {
      const mac = await onMac(t);
      const { c } = mac;
      mac.put(TEXT);
      c.setRange(first);
      await mac.paste('AA');
      if (!race) await mac.lands();
      // (After the first landed the text moved: the twin selects the same words.)
      const by = !race && second.start >= first.start ? 2 - (first.end - first.start) : 0;
      c.setRange({ start: second.start + by, end: second.end + by });
      await mac.paste('BB');
      await mac.lands();
      if (race) await mac.lands();
      await done(mac);
      return c.text();
    };
    assert.equal(await both(true), await both(false), JSON.stringify([first, second]));
  }
});

test('21H3: a paste keyed over a selection takes its place while the words still stand, wherever the cursor went; typed over, nothing gives way', async t => {
  for (const [after, box] of [
    // He only moved the cursor, or selected other words.
    [c => c.setRange({ start: 0, end: 0 }), 'fix AA and bar'],
    [c => c.setRange({ start: 12, end: 15 }), 'fix AA and bar'],
    // He typed over what was selected: the paste goes in at the place, before it.
    [(c, mac) => mac.type('x'), 'fix AAx and bar'],
    // …but where he typed the same words again, the box is the box of the key: the
    // same text has the same places, and the paste takes the place it was keyed over.
    // (Turned by 23C2. It was "fix AAfoo and bar", his typing kept, by a short way the
    // reading took, and only while no second paste waited: with one keyed at the
    // text's end it was "fix AA and barBB". test/box23b-c2.test.mjs.)
    [(c, mac) => (mac.type('f'), mac.type('o'), mac.type('o')), 'fix AA and bar'],
  ]) {
    const mac = await onMac(t);
    const { c } = mac;
    mac.put('fix foo and bar');
    c.setRange({ start: 4, end: 7 });
    await mac.paste('AA');
    after(c, mac);
    await mac.lands();
    await done(mac);
    assert.equal(c.text(), box, String(after));
  }
});
