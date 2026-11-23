// tools/test.sh node test/tests18-box.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), the rows of the
// box's Enter that waited for a paste (composer.js `pressedOn`, `asPressed`) which
// test/box18-box.test.mjs and test/h17-box.test.mjs left green:
// 18T4 (c03): a paste whose landing threw brought nothing: the Enter that waited for it
//   says NOT_READ and sends nothing. (`copied` catches all of the read today; this is
//   the one guard if what puts the paste into the box throws.)
// 18T5 (c14): he typed on while the Enter waited, the line "still being read" stood
//   over that box, and the read then ended with nothing: NOT_READ is not said over a
//   box that is not the box of the press.
// 18T12 (c16): the clock of the wait (1.5 s) is taken back when the wait is over
//   earlier: no timer is left behind an Enter that was carried out or refused.
// The pane on a Mac is the stand-in of test/box18-box.test.mjs (`onMac`, not exported
// there), copied small: what these tests key, and no card.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, letGo, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { keysOn } = await import('../mod/commands.js');

holdClock();

const STILL_READ = 'Not sent: the paste is still being read. Press Enter again once it is in the box.';
const WAS_READ = 'Not sent: the paste was still being read. Look at the box, then press Enter again.';
const NOT_READ = 'Not sent: the paste could not be read. Press Enter again to go on without it.';
const ENTER_WAITS = 1500;
const copied = (...paths) => paths.map(path => `file\t${path}\n`).join('');

const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};

// A pane on a Mac whose clipboard script answers when the test lets it.
async function onMac(t) {
  const side = farSide({ ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } } });
  const far = globalThis.__exec;
  const runs = [];
  const home = mkdtempSync(`${tmpdir()}/mc-tests18-box-`);
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = home;
  globalThis.__exec = (cmd, args, options) =>
    cmd === 'osascript' ? new Promise((resolve, reject) => runs.push({ args, resolve, reject })) : far(cmd, args, options);
  const { v, cx } = await realPane();
  t.after(() => {
    v.session.close();
    rmSync(home, { recursive: true, force: true });
    globalThis.__appHome = undefined;
    globalThis.__window = undefined;
    globalThis.__exec = far;
  });
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  cx.read_from_clipboard = () => cx.clipboard;
  const box = name => keysOn('box', 'macos').find(k => k.keystroke === name);
  // Every clock the pane asks for from here on: for how long, and the task it got.
  const clocks = [];
  const after = cx.timer.after;
  cx.timer.after = (ms, f) => {
    const task = after(ms, f);
    clocks.push({ ms, task });
    return task;
  };
  const mac = {
    v,
    cx,
    c,
    side,
    // The clocks of a waiting Enter that are still set.
    waits: () => clocks.filter(clock => clock.ms === ENTER_WAITS && !clock.task.is_done()).length,
    asked: () => clocks.filter(clock => clock.ms === ENTER_WAITS).length,
    // ⌘V with `text` on the clipboard ('': a picture or copied files, no text).
    async paste(text) {
      cx.clipboard = text;
      box('cmd-v').run(v, cx);
      await turns();
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      assert.ok(c.pasting && runs.length === 1, 'a paste is under way, its script asked');
    },
    // The script answers (`out`: what it prints): the paste lands.
    async lands(out = '') {
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      runs.shift().resolve({ code: 0, stdout: out, stderr: '' });
      await turns();
      if (!c.pasting) await cx.settle();
    },
    // Time passes, the script still silent.
    async passes(ms) {
      cx.elapse(ms);
      await turns();
    },
    put(text) {
      c.setValue(text);
      c.setRange({ start: text.length, end: text.length });
      c.changed(cx, { person: true });
    },
    type(text) {
      for (const ch of text) keys(c, ch);
    },
    async enter() {
      keys(c, '\n');
      c.input.say('submit', {});
      await turns();
      letGo(v, cx, 'enter');
    },
    went: () =>
      side.asked.map(a =>
        a.op === 'user' ? `user: ${a.text}${a.files.length ? ` + ${a.files.join(' ')}` : ''}` : `${a.op ?? a.verb ?? 'asked'}: ${JSON.stringify(a)}`
      ),
  };
  return mac;
}

// -- 18T4 -----------------------------------------------------------------------------------------

for (const [what, wait] of [
  ['in time', 200],
  ['after the Enter gave up on it', 2000],
])
  test(`18T4 (c03): a paste whose landing threw, ${what}: the Enter says the paste could not be read and sends nothing; his next Enter goes on without it`, async t => {
    const mac = await onMac(t);
    const { v, c } = mac;
    mac.put('fix this:');
    // What puts a paste into the box throws, once (nothing does today: `copied` answers
    // null for a read that failed).
    const pasted = c.pasted;
    let threw = 0;
    c.pasted = () => {
      c.pasted = pasted;
      threw += 1;
      throw new Error('the box refused it');
    };
    await mac.paste('');
    await mac.enter();
    await mac.passes(wait);
    await mac.lands(copied('/Users/x/shot.png'));
    assert.equal(threw, 1);
    assert.equal(c.pasting, null, 'the paste is over');
    assert.deepEqual(c.underWay, []);
    assert.deepEqual(mac.went(), [], 'the words do not go without what he pasted');
    assert.deepEqual([c.text(), c.files.length], ['fix this:', 0]);
    assert.equal(v.error, NOT_READ);
    // His next Enter is on the box he sees.
    await mac.enter();
    await mac.cx.settle();
    assert.deepEqual(mac.went(), ['user: fix this:']);
    assert.equal(v.error, null);
  });

test('18T4: of two pastes the second threw as it landed: the same, though the first is in the box', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  mac.put('see ');
  const pasted = c.pasted;
  let calls = 0;
  c.pasted = function (...args) {
    calls += 1;
    if (calls === 2) throw new Error('the box refused it');
    return pasted.apply(this, args);
  };
  t.after(() => (c.pasted = pasted));
  await mac.paste('one');
  mac.cx.clipboard = '';
  keysOn('box', 'macos')
    .find(k => k.keystroke === 'cmd-v')
    .run(v, mac.cx);
  await turns();
  await mac.enter();
  await mac.lands('');
  await mac.lands(copied('/Users/x/shot.png'));
  assert.equal(calls, 2);
  assert.equal(c.pasting, null);
  assert.deepEqual(mac.went(), []);
  assert.equal(c.text(), 'see one');
  assert.equal(v.error, NOT_READ);
});

// -- 18T5 -----------------------------------------------------------------------------------------

test('18T5 (c14): he typed on while the Enter waited, "still being read" stood over that box, and the read ends with nothing: the line goes, and "could not be read" is not said over a box he did not press Enter on', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  mac.put('fix this');
  await mac.paste('');
  await mac.enter();
  await mac.passes(500);
  mac.type('!');
  await mac.passes(1100);
  assert.equal(c.text(), 'fix this!');
  assert.equal(v.error, STILL_READ);
  // The clipboard held nothing.
  await mac.lands('');
  assert.equal(c.pasting, null);
  assert.equal(v.error, null, 'no line over the box he typed on');
  assert.equal(c.unsent, null);
  assert.deepEqual(mac.went(), []);
  assert.equal(c.text(), 'fix this!');
});

test('18T5: the same read over the box of the press: "could not be read" is said from then on (the half c14 leaves)', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  mac.put('fix this');
  await mac.paste('');
  await mac.enter();
  await mac.passes(1600);
  assert.equal(v.error, STILL_READ);
  await mac.lands('');
  assert.equal(v.error, NOT_READ);
  assert.deepEqual(mac.went(), []);
  assert.equal(c.text(), 'fix this');
});

// -- 18T12: the wait's clock ----------------------------------------------------------------------

test('18T12 (c16): an Enter that waited and was carried out leaves no clock behind: the 1.5 s timer is taken back when the paste lands', async t => {
  const mac = await onMac(t);
  const { v, c, cx } = mac;
  mac.put('fix this: ');
  await mac.paste('TypeError: x is undefined');
  assert.equal(mac.asked(), 0);
  await mac.enter();
  assert.deepEqual([mac.asked(), mac.waits()], [1, 1], 'the Enter waits, by its clock');
  await mac.passes(200);
  await mac.lands();
  await cx.settle();
  assert.deepEqual(mac.went(), ['user: fix this: TypeError: x is undefined']);
  assert.deepEqual([mac.asked(), mac.waits()], [1, 0], 'no clock of the wait is left');
  // … and the moment it would have rung brings nothing: no frame, no line.
  const frames = cx.notified;
  await mac.passes(ENTER_WAITS);
  assert.equal(cx.notified, frames);
  assert.equal(v.error, null);
  assert.equal(c.error, null);
  assert.equal(mac.went().length, 1);
});

test('18T12 (c16): an Enter that waited and was refused (he typed on) leaves none either, and the line it said is not touched when the clock would have rung', async t => {
  const mac = await onMac(t);
  const { v, c, cx } = mac;
  mac.put('fix this: ');
  await mac.paste('TypeError: x is undefined');
  await mac.enter();
  assert.equal(mac.waits(), 1);
  await mac.passes(200);
  mac.type('?');
  await mac.lands();
  assert.deepEqual(mac.went(), []);
  assert.equal(v.error, WAS_READ);
  assert.equal(mac.waits(), 0, 'no clock of the wait is left');
  const frames = cx.notified;
  await mac.passes(ENTER_WAITS);
  assert.equal(cx.notified, frames);
  assert.equal(v.error, WAS_READ);
  assert.equal(c.pasting, null);
});

test('18T12: a wait the clock ended has none left either, and one Enter asks for one clock', async t => {
  const mac = await onMac(t);
  await mac.paste('');
  await mac.enter();
  assert.deepEqual([mac.asked(), mac.waits()], [1, 1]);
  await mac.passes(1600);
  assert.equal(mac.v.error, STILL_READ);
  assert.deepEqual([mac.asked(), mac.waits()], [1, 0]);
  await mac.lands('');
  assert.deepEqual([mac.asked(), mac.waits()], [1, 0]);
});
