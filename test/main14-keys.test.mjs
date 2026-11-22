// tools/test.sh node test/main14-keys.test.mjs
// Pass 14, the key rule's other direction: a press that was eaten where it should act.
// 14H3: where no key-up is said under Shift, the time he took typing a line between two
// Shift+Enter was taken for how fast the key repeats, and his plain Enter was eaten.
// 14C3: a digit typed twice in the rename field was the first one's repeat to the sheet.
// 14H4: /cd's Enter, let go while the answer was on its way, was said down anew for the
// folder question.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

await import('../mod/main.js');
const { sheetKey } = await import('../mod/sheet.js');
const { SCRIPTED } = await import('../mod/commands.js');

holdClock();

async function enter({ v, cx }, e = {}) {
  const box = v.composer.input;
  box.replace('\n');
  box.say('change', {});
  box.say('submit', e);
  await cx.settle();
}
const keyUp = ({ v, cx }) =>
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0](
    { key: 'enter', modifiers: {} },
    cx
  );
// His words as the pane hears them with no sheet open (15H3): each printable key going
// down reaches the pane's root first, which puts it in the box (main.js `rootKey`,
// composer.js `type`), and the field's own word of the change comes after that call.
// (Put into the field with its word alone, the test held where the pane did not: the
// change was read by `type`, which did not say whose it was.)
const word = ({ v, cx }, text) => {
  for (const ch of text) {
    given(v.render(cx), `${v.key}-root`, 'on_key_down')[0](
      { key: ch, key_char: ch, modifiers: {} },
      cx
    );
    v.composer.input.say('change', {});
  }
};
const sent = far =>
  far.asked
    .filter(a => a.op === 'user' || a.op === 'bash')
    .map(a => a.text ?? a.command);

// (X11: no key-up is said for an Enter let go under Shift.)
for (const [gap, last] of [
  [600, 700],
  [900, 950],
  [400, 700],
  [1500, 900],
])
  test(`14H3: three lines by Shift+Enter ${gap} ms apart with no key-up heard, the last word typed in ${last} ms, Enter: sent at the first press`, async t => {
    const far = farSide();
    const pane = await realPane();
    const { v, cx } = pane;
    t.after(() => v.session.close());
    v.composer.prompts = [];
    v.composer.input.focus();
    cx.elapse(5000);
    word(pane, 'one');
    await enter(pane, { shift: true });
    cx.elapse(gap);
    word(pane, 'two');
    await enter(pane, { shift: true });
    cx.elapse(gap);
    word(pane, 'three');
    await enter(pane, { shift: true });
    cx.elapse(last);
    word(pane, 'ok?');
    await enter(pane);
    assert.deepEqual(sent(far), ['one\ntwo\nthree\nok?']);
  });

test('14H3: a held Shift+Enter still learns how fast it repeats, with nothing typed between: Shift let go under it sends nothing', async t => {
  const far = farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.prompts = [];
  v.composer.input.focus();
  cx.elapse(5000);
  word(pane, 'half a thought');
  await enter(pane, { shift: true });
  cx.elapse(400);
  // (A Mac's beat: 90 ms, past the 100 ms a person takes at the least only by what was learned.)
  for (let i = 0; i < 3; i += 1) {
    await enter(pane, { shift: true });
    cx.elapse(120);
  }
  await enter(pane);
  assert.deepEqual(sent(far), [], 'the plain repeat is the held key');
  assert.equal(v.asks.down?.typed, undefined);
});

async function renameSheet(t) {
  farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.prompts = [];
  v.composer.input.focus();
  v.render(cx);
  cx.elapse(1000);
  SCRIPTED.sheet(v, 'rename', cx);
  await cx.settle();
  v.render(cx);
  cx.elapse(1000);
  let stops = 0;
  const kcx = new Proxy(cx, {
    get: (o, k) => (k === 'stop_propagation' ? () => (stops += 1) : o[k]),
  });
  return { v, cx, kcx, stopped: () => stops };
}

test('14C3: "11" typed fast in the rename field: the sheet stops neither key, and says no press of them', async t => {
  const { v, cx, kcx, stopped } = await renameSheet(t);
  assert.equal(v.keyboard.place(), 'field', 'the keyboard is in the field');
  sheetKey(v, { key: '1', key_char: '1', modifiers: {} }, kcx);
  cx.elapse(80);
  (v.letGo ??= {})['1'] = Date.now();
  cx.elapse(70);
  sheetKey(v, { key: '1', key_char: '1', modifiers: {} }, kcx);
  assert.equal(stopped(), 0);
  assert.notEqual(v.asks.down?.key, '1');
});

test("14C3: on a list with no field, a row's digit is still a press: its repeat picks nothing", async t => {
  farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  v.composer.input.focus();
  v.render(cx);
  cx.elapse(1000);
  SCRIPTED.sheet(v, 'help', cx);
  await cx.settle();
  v.render(cx);
  cx.elapse(1000);
  assert.notEqual(v.keyboard.place(), 'field');
  let stops = 0;
  const kcx = new Proxy(cx, {
    get: (o, k) => (k === 'stop_propagation' ? () => (stops += 1) : o[k]),
  });
  sheetKey(v, { key: '1', modifiers: {} }, kcx);
  assert.equal(v.asks.down?.key, '1');
  const before = stops;
  cx.elapse(33);
  sheetKey(v, { key: '1', modifiers: {} }, kcx);
  assert.equal(stops, before + 1, 'the repeat is stopped');
});

for (const [took, after, works] of [
  [1500, 1000, true],
  [1500, 2400, true],
  [50, 1000, true],
])
  test(`14H4: /cd, its Enter let go at once, the answer takes ${took} ms: Enter on the folder question ${after} ms after it appeared is an answer`, async t => {
    let answer;
    const far = farSide({
      ops: {
        cd: cmd =>
          cmd.trusted
            ? { ok: true, result: { status: 'ok' } }
            : new Promise(r => {
                answer = () =>
                  r({
                    ok: true,
                    result: {
                      status: 'needs_trust',
                      directory: '/x',
                      trust_root: '/x',
                    },
                  });
              }),
      },
    });
    const pane = await realPane();
    const { v, cx } = pane;
    t.after(() => v.session.close());
    const box = v.composer.input;
    box.focus();
    cx.elapse(5000);
    box.replace('/cd /x');
    box.say('change', {});
    v.composer.picks.closed = 'slash|/cd /x';
    box.replace('\n');
    box.say('change', {});
    box.say('submit', {});
    const flush = () => new Promise(resolve => setImmediate(resolve));
    for (let i = 0; i < 200 && !answer; i += 1) await flush();
    assert.ok(answer, 'the far side was asked');
    cx.elapse(80);
    keyUp(pane);
    cx.elapse(took - 80);
    answer();
    await cx.settle();
    assert.equal(v.sheet?.what, 'trust');
    cx.elapse(after);
    given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
      { key: 'enter', modifiers: {} },
      cx
    );
    await cx.settle();
    assert.deepEqual(
      far.asked.filter(a => a.op === 'cd').map(a => Boolean(a.trusted)),
      [false, works]
    );
  });

test('14H4: the same Enter still down when the question appears: its repeats are no answer', async t => {
  let answer;
  const far = farSide({
    ops: {
      cd: cmd =>
        cmd.trusted
          ? { ok: true, result: { status: 'ok' } }
          : new Promise(r => {
              answer = () =>
                r({
                  ok: true,
                  result: {
                    status: 'needs_trust',
                    directory: '/x',
                    trust_root: '/x',
                  },
                });
            }),
    },
  });
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const box = v.composer.input;
  box.focus();
  cx.elapse(5000);
  box.replace('/cd /x');
  box.say('change', {});
  v.composer.picks.closed = 'slash|/cd /x';
  box.replace('\n');
  box.say('change', {});
  box.say('submit', {});
  const flush = () => new Promise(resolve => setImmediate(resolve));
  for (let i = 0; i < 200 && !answer; i += 1) await flush();
  cx.elapse(300);
  answer();
  await cx.settle();
  assert.equal(v.sheet?.what, 'trust');
  for (let i = 0; i < 40; i += 1) {
    cx.elapse(33);
    given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
      { key: 'enter', modifiers: {} },
      cx
    );
    await cx.settle();
  }
  assert.deepEqual(
    far.asked.filter(a => a.op === 'cd').map(a => Boolean(a.trusted)),
    [false]
  );
});

// 15T2 (h02): the test above holds without `changeFolder` saying the Enter down: the
// question's first moment stops a repeat that comes within it. Not this one: the answer
// takes 4 s (the question's moment is measured from when it appeared, and a repeat every
// 600 ms falls past it), so only the Enter said down for the question makes them repeats.
test('15T2: /cd, its Enter held, the answer 4 s late, a repeat every 600 ms: none of them trusts the folder', async t => {
  let answer;
  const far = farSide({
    ops: {
      cd: cmd =>
        cmd.trusted
          ? { ok: true, result: { status: 'ok' } }
          : new Promise(r => {
              answer = () =>
                r({
                  ok: true,
                  result: {
                    status: 'needs_trust',
                    directory: '/x',
                    trust_root: '/x',
                  },
                });
            }),
    },
  });
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const box = v.composer.input;
  box.focus();
  cx.elapse(5000);
  box.replace('/cd /x');
  box.say('change', {});
  v.composer.picks.closed = 'slash|/cd /x';
  box.replace('\n');
  box.say('change', {});
  box.say('submit', {});
  const flush = () => new Promise(resolve => setImmediate(resolve));
  for (let i = 0; i < 200 && !answer; i += 1) await flush();
  assert.ok(answer, 'the far side was asked');
  cx.elapse(4000);
  answer();
  await cx.settle();
  assert.equal(v.sheet?.what, 'trust');
  for (let i = 0; i < 8; i += 1) {
    cx.elapse(600);
    given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
      { key: 'enter', modifiers: {} },
      cx
    );
    await cx.settle();
  }
  assert.deepEqual(
    far.asked.filter(a => a.op === 'cd').map(a => Boolean(a.trusted)),
    [false]
  );
  // Let go and pressed anew, it is an answer.
  keyUp(pane);
  cx.elapse(300);
  given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](
    { key: 'enter', modifiers: {} },
    cx
  );
  await cx.settle();
  assert.deepEqual(
    far.asked.filter(a => a.op === 'cd').map(a => Boolean(a.trusted)),
    [false, true]
  );
});

// 15T9 (e35): Enter in a sheet's field is a press, not only asked about as a character
// typed there is: its repeat is stopped, and it is down for whatever takes the keyboard
// when the field's Enter closed the sheet.
test("15T9: Enter in /rename's field is said down: held, its repeat is stopped", async t => {
  const { v, cx, kcx, stopped } = await renameSheet(t);
  assert.equal(v.keyboard.place(), 'field', 'the keyboard is in the field');
  sheetKey(v, { key: 'enter', modifiers: {} }, kcx);
  assert.equal(v.asks.down?.key, 'enter');
  const before = stopped();
  cx.elapse(33);
  sheetKey(v, { key: 'enter', modifiers: {} }, kcx);
  assert.equal(stopped(), before + 1, 'the repeat is stopped');
});

// (e32: held by pane15-box alone until now.)
test('15T: words typed while an Enter counts as down are noted on it, and its beat forgotten; with no Enter down nothing is noted', async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  v.asks.typed();
  assert.equal(v.asks.down ?? null, null);
  v.asks.pressed('enter', true);
  assert.equal(v.asks.down.typed, undefined);
  v.asks.typed();
  assert.deepEqual([v.asks.down.key, v.asks.down.typed, v.asks.down.gap], ['enter', true, null]);
  v.asks.pressed('1', true);
  v.asks.typed();
  assert.equal(v.asks.down.typed, undefined, 'of an Enter alone');
});
