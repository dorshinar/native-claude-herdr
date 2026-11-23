// tools/test.sh node test/quote7-pane.test.mjs
// Quoting in the pane, on a real view: what pass 5 found (5S3, 5S4, 5R6, 5N4, 5W3, 5P5).
// The stand-ins play the kit and the system, as in test/feat3-pane.test.mjs.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock, storage } from './stubs/pane.mjs';
import { click, elements } from './stubs/tree.mjs';

holdClock();

const { keysOn } = await import('../mod/commands.js');
const { UNNAMED } = await import('../mod/quote.js');
const {
  HINT,
  chipWords,
  copier,
  drag,
  offered,
  press,
  release,
  sent,
  talked,
  typeOnPane,
} = await import('./quote7-pane.mjs');

const quoteKey = (v, cx) =>
  keysOn('pane', 'linux')
    .find(k => k.keystroke === 'ctrl-q')
    .run(v, cx);
// The toasts the app was asked for.
const toasts = () =>
  globalThis.__notified
    .filter(([kind]) => kind === 'notify')
    .map(([, toast]) => toast);

// -- 5S3 --------------------------------------------------------------------------------------

const NAMES = 'The key is in @~/.ssh/id_ed25519 as before.\n\nThe second one.';

test('5S3: a quote that names a file with "@" goes into the box in backticks by every way of quoting, and the pane says that no file is attached', async () => {
  const t = await talked({ answer: NAMES });
  const { v, cx } = t;
  const box = v.composer.input;
  // The button.
  offered(t, 'key is in @~/.ssh/id_ed25519 as');
  click(t.draw(), `${v.key}-quote`, cx);
  assert.equal(box.text, '> key is in `@~/.ssh/id_ed25519` as\n\n');
  assert.equal(v.quote.chip?.kind, 'said');
  assert.deepEqual(chipWords(t), [UNNAMED]);
  assert.match(UNNAMED, /"@" words/);
  assert.match(UNNAMED, /no file is attached/);
  // It is about what will be sent: it stays as long as the hint does, while he types on.
  box.replace('x');
  v.composer.changed(cx);
  cx.elapse(7000);
  assert.deepEqual(chipWords(t), [UNNAMED]);
  cx.elapse(1500);
  assert.equal(v.quote.chip, null);
  // Typing after the selection.
  v.composer.setText('', cx);
  offered(t, 'in @~/.ssh/id_ed25519');
  typeOnPane(t, 'h');
  assert.equal(box.text, '> in `@~/.ssh/id_ed25519`\n\nh');
  assert.deepEqual(chipWords(t), [UNNAMED]);
  // The key.
  v.composer.setText('', cx);
  quoteKey(v, cx);
  assert.equal(box.text, '> in `@~/.ssh/id_ed25519`\n\n');
  assert.deepEqual(chipWords(t), [UNNAMED]);
  // The whole answer, by the control under it.
  v.composer.setText('', cx);
  v.escape(cx);
  await t.click(`${v.key}-aquote-turn:5`);
  assert.equal(
    box.text,
    '> The key is in `@~/.ssh/id_ed25519` as before.\n>\n> The second one.\n\n'
  );
  assert.deepEqual(chipWords(t), [UNNAMED]);
  // One step of the box's undo takes it out, as any quote.
  box.undo();
  assert.equal(box.text, '');
  assert.deepEqual(sent(t), []);
  // A quote that names none says nothing.
  v.escape(cx);
  offered(t, 'The second one.');
  click(t.draw(), `${v.key}-quote`, cx);
  assert.equal(box.text, '> The second one.\n\n');
  assert.equal(v.quote.chip, null);
});

test('5S3: a long quote that names a file says both', async () => {
  const lines = Array.from(
    { length: 20 },
    (_, i) => `Line ${i + 1} of @notes/${i + 1}.md here.`
  );
  const t = await talked({ answer: lines.join('\n') });
  const { v } = t;
  await t.click(`${v.key}-aquote-turn:5`);
  assert.equal(
    v.composer.text().split('\n')[0],
    '> Line 1 of `@notes/1.md` here.'
  );
  assert.deepEqual(chipWords(t), [`Quoted 20 lines · ${UNNAMED}`]);
});

// -- 5N4 --------------------------------------------------------------------------------------

test("5N4: a click that slips a few px selects nothing: after the pane's own key an unchanged clipboard is taken for the selection only after a double click or a drag of a word's width", async () => {
  const t = await talked();
  const { v, cx } = t;
  const at = { x: 100, y: 200 };
  // Earlier he selected "The second one.": copy on select left it in the clipboard, and
  // the offer went by itself.
  cx.clipboard = 'The second one.';
  // (Nothing is selected: when the key arrives the kit copies nothing.)
  const keys = copier(t, () => {});
  const slip = async to => {
    v.keyboard.pane.focus();
    press(t, 'msg_1:0', at);
    release(t, 'msg_1:0', to);
    await cx.settle();
    cx.elapse(1000);
  };
  // 5 px: a click on a trackpad.
  await slip({ x: 103, y: 204 });
  assert.equal(keys.length, 1);
  assert.equal(v.quote.chip, null, 'no Quote button for a click');
  typeOnPane(t, 'o');
  typeOnPane(t, 'k');
  assert.equal(
    v.composer.text(),
    'ok',
    'and what is typed is not quoted after'
  );
  v.composer.setText('', cx);
  // 11 px is no word yet.
  await slip({ x: 111, y: 200 });
  assert.equal(v.quote.chip, null);
  // 12 px is: the same words selected again are offered.
  v.escape(cx);
  await slip({ x: 112, y: 200 });
  assert.deepEqual(chipWords(t), ['Quote']);
  // And a double click, which selects a word without moving.
  v.escape(cx);
  v.keyboard.pane.focus();
  press(t, 'msg_1:0', at, { count: 2 });
  release(t, 'msg_1:0', at, { count: 2 });
  await cx.settle();
  cx.elapse(1000);
  assert.deepEqual(chipWords(t), ['Quote']);
  // A clipboard that did change after a drag of 4 px is the selection, as before.
  v.escape(cx);
  v.quote.copier = async () => {
    cx.clipboard = 'first';
  };
  await slip({ x: 103, y: 204 });
  assert.deepEqual(chipWords(t), ['Quote']);
  assert.equal(keys.length, 4);
});

// -- 5W3 --------------------------------------------------------------------------------------

test('5W3: /quote auto and /quote auto off say what they did as a success; only a failure is on the error line', async () => {
  const kept = storage();
  globalThis.__notified = [];
  try {
    const t = await talked();
    const { v, cx } = t;
    const keys = copier(t);
    // (A line of the quote's own from before goes: it is answered.)
    v.error = 'To quote without Ctrl+C: install xdotool, then /quote auto';
    await v.runLocal('quote', 'auto off', cx);
    assert.equal(v.error, null);
    assert.equal(toasts().length, 1);
    assert.equal(toasts()[0].level, 'success');
    assert.match(toasts()[0].title, /no longer copies/);
    assert.match(toasts()[0].body, /Ctrl\+C, then type or press Quote/);
    assert.equal(keys.length, 0);
    await v.runLocal('quote', 'auto', cx);
    assert.equal(keys.length, 1);
    assert.equal(v.error, null);
    assert.equal(toasts().length, 2);
    assert.equal(toasts()[1].level, 'success');
    assert.match(toasts()[1].title, /Selecting text in a message copies it/);
    // The key could not be sent: that is a failure, said where failures are.
    v.quote.copier = async () => {
      throw new Error('not allowed (1002)');
    };
    await v.runLocal('quote', 'auto', cx);
    assert.match(v.error, /^To quote without Ctrl\+C: install xdotool/);
    assert.equal(toasts().length, 2, 'no success is said of it');
    // (On again for the tests after this one.)
    copier(t);
    await v.runLocal('quote', 'auto', cx);
    assert.equal(v.error, null);
  } finally {
    globalThis.__notified = undefined;
    kept.end();
  }
});

// -- 5S4 --------------------------------------------------------------------------------------

test('5S4: the script found another app in front and pressed nothing: the selection goes on with the hint, nothing is said, and the next selection has the key pressed again', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  // (The person went to another window between the release and the key.)
  const keys = copier(t, () => {
    globalThis.__window = { active: false };
    return false;
  });
  try {
    drag(t);
    await cx.settle();
  } finally {
    delete globalThis.__window;
  }
  assert.equal(keys.length, 1);
  assert.deepEqual(chipWords(t), [HINT]);
  assert.equal(v.error, null);
  // Nothing was pressed: the clipboard as it was is not the selection.
  cx.elapse(1000);
  assert.deepEqual(chipWords(t), [HINT]);
  // His own copy still brings the button.
  cx.clipboard = 'The second one.';
  cx.elapse(250);
  assert.deepEqual(chipWords(t), ['Quote']);
  // The same after a script that was long in coming back, whatever the app says of
  // itself by then: macOS was asking the person, and its question stood in front.
  v.escape(cx);
  cx.clipboard = 'old';
  const slow = copier(t, () => {
    cx.elapse(5000);
    return false;
  });
  drag(t);
  await cx.settle();
  assert.equal(slow.length, 1);
  assert.deepEqual(chipWords(t), [HINT]);
  assert.equal(v.error, null);
  v.escape(cx);
  cx.clipboard = 'old';
  const again = copier(t);
  drag(t);
  await cx.settle();
  assert.equal(again.length, 1);
  assert.deepEqual(chipWords(t), ['Quote']);
});

test('5S4: a script that says "another app" while the app itself is in front cannot tell: nothing is pressed from then on, and the pane says so once', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  const keys = copier(t, () => false);
  drag(t);
  await cx.settle();
  assert.equal(keys.length, 1);
  assert.deepEqual(chipWords(t), [HINT]);
  assert.equal(
    v.error,
    'Selecting does not copy here: the pane cannot tell which app is in front. To quote: Ctrl+C, then type or press Quote.'
  );
  // The way it was before copy on select is still there: his own copy, the button.
  cx.clipboard = 'The second one.';
  cx.elapse(250);
  assert.deepEqual(chipWords(t), ['Quote']);
  // No other is tried, and nothing more is said.
  v.escape(cx);
  v.error = null;
  for (let i = 0; i < 3; i += 1) {
    v.keyboard.pane.focus();
    drag(t);
    await cx.settle();
    assert.deepEqual(chipWords(t), [HINT]);
  }
  assert.equal(keys.length, 1);
  assert.equal(v.error, null);
  // /quote auto tries again, and says the same when the script still cannot tell.
  globalThis.__notified = [];
  try {
    await v.runLocal('quote', 'auto', cx);
    assert.equal(keys.length, 2);
    assert.match(v.error, /cannot tell which app is in front/);
    assert.equal(toasts().length, 0);
    // Once it can, selecting copies again.
    const again = copier(t);
    await v.runLocal('quote', 'auto', cx);
    assert.equal(v.error, null);
    assert.equal(toasts().length, 1);
    cx.clipboard = 'old';
    v.keyboard.pane.focus();
    drag(t);
    await cx.settle();
    assert.equal(again.length, 2);
    assert.deepEqual(chipWords(t), ['Quote']);
  } finally {
    globalThis.__notified = undefined;
  }
});

// -- 5P5 --------------------------------------------------------------------------------------

test("5P5: what can be selected is read within bounds: of an agent's steps the last ones, however many it has", async () => {
  const t = await talked();
  const { v } = t;
  const items = v.session.state.items;
  const steps = Array.from({ length: 5000 }, (_, i) => ({
    id: `step:${i}`,
    kind: 'text',
    rev: 1,
    text: `Step number ${i} says so.`,
  }));
  let read = 0;
  for (const step of steps) {
    const text = step.text;
    Object.defineProperty(step, 'text', {
      enumerable: true,
      get() {
        read += 1;
        return text;
      },
    });
  }
  const agent = {
    id: 'tool:agent',
    kind: 'tool',
    name: 'Agent',
    rev: 1,
    state: 'done',
    input: { description: 'Count', prompt: 'Count far', subagent_type: 'x' },
    result: { content: 'done' },
    children: steps,
  };
  items.push(agent);
  const source = v.quote.prose('msg_1:0', agent.id, true);
  // The answer before it, the agent's last steps in their order, none of its first.
  assert.ok(source.includes('The second one.'));
  assert.ok(source.includes('Step number 4999 says so.'));
  assert.ok(
    source.indexOf('Step number 4998 says so.') <
      source.indexOf('Step number 4999 says so.')
  );
  assert.equal(source.includes('Step number 0 says so.'), false);
  const kept = source.match(/Step number \d+ says so\./g).length;
  assert.ok(kept >= 60 && kept <= 200, `${kept} steps were read into it`);
  assert.ok(read <= 1000, `the steps' texts were read ${read} times`);
  // The steps that show with an agent's row (its last ones) are read of every agent the
  // selection passed, also of one after an agent that used up what is read of the rest.
  const later = {
    ...agent,
    id: 'tool:later',
    children: Array.from({ length: 300 }, (_, i) => ({
      id: `late:${i}`,
      kind: 'text',
      rev: 1,
      text: `Later step ${i} says so.`,
    })),
  };
  items.push(later);
  const both = v.quote.prose('msg_1:0', later.id, true);
  assert.ok(both.includes('Step number 4999 says so.'));
  assert.ok(both.includes('Later step 299 says so.'));
  assert.equal(both.match(/Later step \d+ says so\./g).length, 15);
  assert.equal(both.includes('Later step 0 says so.'), false);
});

// -- 5R6 (last: it leaves a key out, as a closed pane does) ------------------------------------

test('5R6: a key that never came back (its pane closed while it was out) holds the others for 35 s, not until the app starts again', async () => {
  const gone = await talked();
  gone.cx.clipboard = 'old';
  let out = 0;
  let back;
  gone.v.quote.copier = () => {
    out += 1;
    return new Promise(done => {
      back = done;
    });
  };
  gone.v.keyboard.pane.focus();
  drag(gone);
  assert.equal(out, 1);
  const since = Date.now();
  // Another pane: one key at a time, so its selection goes on with the hint.
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  const keys = copier(t);
  drag(t);
  assert.equal(keys.length, 0);
  assert.deepEqual(chipWords(t), [HINT]);
  v.escape(cx);
  cx.elapse(34000 - (Date.now() - since));
  v.keyboard.pane.focus();
  drag(t);
  assert.equal(keys.length, 0, 'macOS may still be asking the person');
  v.escape(cx);
  // Past the longest a key is given: it is over, whatever became of it.
  cx.elapse(1500);
  v.keyboard.pane.focus();
  drag(t);
  await cx.settle();
  assert.equal(keys.length, 1);
  assert.deepEqual(chipWords(t), ['Quote']);
  assert.equal(v.quote.report().auto, 'on');
  // The old key comes back at last (the person answered macOS's question) while a newer
  // one is out: that is not the newer one's end.
  v.escape(cx);
  let slow = 0;
  let arrive;
  v.quote.copier = () => {
    slow += 1;
    return new Promise(done => {
      arrive = done;
    });
  };
  v.keyboard.pane.focus();
  drag(t);
  assert.equal(slow, 1);
  back();
  await gone.cx.settle();
  v.escape(cx);
  v.keyboard.pane.focus();
  drag(t);
  assert.equal(slow, 1, 'one key at a time');
  arrive();
  await cx.settle();
});

// -- FB7 --------------------------------------------------------------------------------------

test('FB7: the Quote button keeps its own background under the pointer: the hover colour (see-through) lies on a layer inside it', async () => {
  const t = await talked({ answer: NAMES });
  const { v } = t;
  offered(t, 'key is in @~/.ssh/id_ed25519 as');
  const withId = id =>
    elements(t.draw()).find(el => el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-${id}`));
  const says = (el, call) => el.calls.some(([n]) => n === call);
  const [pill, inside] = [withId('quote'), withId('quote-inside')];
  assert.deepEqual([says(pill, 'bg'), says(pill, 'hover'), says(pill, 'on_click')], [true, false, true]);
  assert.deepEqual([says(inside, 'bg'), says(inside, 'hover')], [false, true]);
  // (The layer is the pill's child: the pill's colour is under it.)
  assert.equal(
    elements(pill.calls.filter(([n]) => n === 'child').map(([, a]) => a)).some(el =>
      el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-quote-inside`)
    ),
    true
  );
});
