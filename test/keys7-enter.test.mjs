// tools/test.sh node test/keys7-enter.test.mjs
// The box's Enter is not the repeat of an Enter that went down elsewhere and is still
// held. Enter picked an earlier prompt in the search (Ctrl+R) and its repeat sent it;
// Enter answered a card with a draft in the box and its repeat sent the draft, or was the
// next card's "no"; Enter completed "@file" or "/name " and its repeat sent the message
// or ran the command bare; a form's field took the repeat for its own Enter. (The mirror
// of what cards do with a held key: asks.js `repeat`.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, keyboardAt, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const FIRST = 400; // a held key's first repeat comes about this long after it went down
const NEXT = 33; // and the ones after it this far apart

// The kit's own Enter in the box: it writes its line break at the cursor, says the text
// changed, then says "submit".
async function enter({ v, cx }, e = {}) {
  const box = v.composer.input;
  box.replace('\n');
  box.say('change', {});
  box.say('submit', e);
  await cx.settle();
}
// Enter is let go: the pane's root hears it wherever in the pane the keyboard is.
const up = ({ v, cx }) =>
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0](
    { key: 'enter', modifiers: {} },
    cx
  );
// The key is still down: its repeats, into what has the keyboard now (the box).
async function repeats(pane, times = 3) {
  pane.cx.elapse(FIRST);
  for (let i = 0; i < times; i += 1) {
    await enter(pane);
    pane.cx.elapse(NEXT);
  }
}
// What went to Claude: messages and shell lines.
const sent = far =>
  far.asked
    .filter(a => a.op === 'user' || a.op === 'bash')
    .map(a => a.text ?? a.command);

async function boxed() {
  const far = farSide();
  const pane = await realPane();
  pane.far = far;
  pane.v.composer.prompts = [];
  pane.v.composer.input.focus();
  return pane;
}

// -- (a) the search for earlier prompts ---------------------------------------------------------------

async function searching(earlier, words) {
  const pane = await boxed();
  const { v, cx } = pane;
  const c = v.composer;
  c.sent = earlier;
  c.openSearch(cx);
  cx.elapse(50);
  c.search.input.set_value(words);
  c.search.input.say('change', {});
  v.render(cx);
  assert.equal(
    keyboardAt(),
    c.search.input,
    'the keyboard is in the search field'
  );
  // Enter goes down in the search field: its pick is put in the box, not sent.
  c.search.input.say('submit', {});
  await cx.settle();
  cx.elapse(40);
  assert.equal(keyboardAt(), c.input, 'the keyboard is back in the box');
  return pane;
}

test('Enter that picked an earlier prompt, still down: its repeats send nothing, and the prompt stays in the box as picked', async () => {
  for (const [earlier, words, picked] of [
    [['!rm -rf build', 'deploy to staging'], 'rm', '!rm -rf build'],
    [['deploy to staging'], 'dep', 'deploy to staging'],
  ]) {
    const pane = await searching(earlier, words);
    const c = pane.v.composer;
    assert.equal(c.text(), picked);
    await repeats(pane);
    assert.deepEqual(
      sent(pane.far),
      [],
      `"${picked}" was put in the box, not sent`
    );
    assert.equal(c.text(), picked, 'without the line breaks of the repeats');
    // Let go, and pressed anew: the person's own Enter sends it.
    up(pane);
    pane.cx.elapse(150);
    await enter(pane);
    assert.deepEqual(sent(pane.far), [picked.replace(/^!/, '')]);
    assert.equal(c.text(), '');
  }
});

// -- (b) a card answered by Enter, a draft in the box -------------------------------------------------

const DRAFT = 'half a thought, not meant to go yet';

async function answeredByEnter({ more = false } = {}) {
  const pane = await askingPane();
  const { v, cx } = pane;
  v.composer.input.focus();
  v.composer.setText(DRAFT, cx);
  pane.draw();
  cx.elapse(1000);
  v.toCard(cx); // Ctrl+G
  pane.draw();
  cx.elapse(700);
  // A second call asks while the first card is still open: its card waits behind it.
  if (more) {
    const s = v.session.state;
    apply(s, {
      s: s.seq + 1,
      t: Date.now(),
      k: 'c',
      d: {
        type: 'control_request',
        request_id: 'keys7-second',
        request: {
          subtype: 'can_use_tool',
          tool_name: 'Bash',
          display_name: 'Bash',
          input: { command: 'rm -rf build', description: 'Remove the build' },
          description: 'Remove the build',
          tool_use_id: 'toolu_keys7',
        },
      },
    });
    v.changed(cx);
    assert.equal(s.asks.length, 2);
  }
  // Enter goes down on the card.
  given(v.render(cx), `${v.key}-asks`, 'on_key_down')[0](
    { key: 'enter', modifiers: {} },
    cx
  );
  await cx.settle();
  pane.far = pane.side;
  return pane;
}

test('Enter that answered a card, still down: its repeats do not send the draft the keyboard went back to', async () => {
  const pane = await answeredByEnter();
  const { v } = pane;
  assert.equal(pane.answers().length, 1);
  assert.equal(
    keyboardAt(),
    v.composer.input,
    'the keyboard is in the box, with the draft'
  );
  await repeats(pane);
  assert.deepEqual(sent(pane.far), []);
  assert.equal(
    v.composer.text(),
    DRAFT,
    'the draft as it was: no line break of a repeat in it'
  );
  assert.equal(
    v.composer.input.selected_range().start,
    DRAFT.length,
    'the cursor where it was'
  );
  up(pane);
  pane.cx.elapse(150);
  await enter(pane);
  assert.deepEqual(sent(pane.far), [DRAFT]);
});

test('with another card waiting, the repeats of the Enter that answered the first are not that card\'s "no"', async () => {
  const pane = await answeredByEnter({ more: true });
  const { v } = pane;
  assert.equal(pane.answers().length, 1, 'the first card was answered');
  assert.equal(v.session.state.asks.length, 1, 'the next one waits');
  await repeats(pane);
  assert.equal(pane.answers().length, 1, 'no "no" with the draft as its words');
  assert.equal(v.session.state.asks.length, 1);
  assert.equal(v.composer.text(), DRAFT);
});

// -- (c) a list's row completed by Enter ---------------------------------------------------------------

test('Enter that completed "@file", still down: its repeats do not send the message', async () => {
  const pane = await boxed();
  const { v, cx } = pane;
  const c = v.composer;
  c.fileLists.set(`${v.cwd ?? ''}|ma`, ['mod/main.js', 'mod/markdown.js']);
  c.setText('look at @ma', cx);
  await enter(pane);
  const completed = c.text();
  assert.match(
    completed,
    /^look at @mod\/main\.js ?$/,
    'Enter completed the path'
  );
  assert.deepEqual(sent(pane.far), []);
  await repeats(pane);
  assert.deepEqual(sent(pane.far), [], 'and its repeats sent nothing');
  assert.equal(c.text(), completed);
  up(pane);
  cx.elapse(150);
  await enter(pane);
  assert.deepEqual(sent(pane.far), [completed.trimEnd()]);
});

test('Enter that completed "/name ", still down: its repeats do not run the command bare', async () => {
  const pane = await boxed();
  const { v, cx } = pane;
  const c = v.composer;
  const ran = [];
  v.runLocal = async (name, args) => void ran.push([name, args]);
  c.setText('/add-d', cx);
  await enter(pane);
  assert.equal(
    c.text(),
    '/add-dir ',
    'Enter completed the name: it takes a folder'
  );
  await repeats(pane);
  assert.deepEqual(ran, [], 'not run without its folder');
  assert.equal(c.text(), '/add-dir ');
  up(pane);
  cx.elapse(150);
  c.setText('/add-dir /tmp/x', cx);
  await enter(pane);
  assert.deepEqual(ran, [['add-dir', '/tmp/x']]);
});

// -- a form's field ---------------------------------------------------------------------------------------

async function form() {
  const side = farSide();
  const { v, cx } = await realPane({ fixture: 'elicitation.jsonl' });
  v.changed(cx);
  const ask = v.session.state.asks[0];
  v.render(cx);
  const field = [...v.asks.state(ask).inputs.values()][0];
  for (const input of v.asks.state(ask).inputs.values()) input.set_value('x');
  field.focus();
  let forms = 0;
  v.asks.submitForm = async () => void (forms += 1);
  return { v, cx, ask, side, field, forms: () => forms };
}

test("a form's field does not take the repeat of an Enter that went down before the form came", async () => {
  const pane = await form();
  const { v, cx, field } = pane;
  // The Enter that answered the card before is still down.
  v.asks.pressed('enter');
  cx.elapse(700); // past the form's first moment: a held key repeats on
  for (let i = 0; i < 3; i += 1) {
    field.say('submit', {});
    await cx.settle();
    cx.elapse(NEXT);
  }
  assert.equal(pane.forms(), 0, 'the form was not sent with what it came with');
  up(pane);
  cx.elapse(150);
  field.say('submit', {});
  await cx.settle();
  assert.equal(pane.forms(), 1, 'pressed anew, Enter sends it');
});

test("an Enter pressed in a form's first moment and held does not send the form when the moment is over", async () => {
  const pane = await form();
  const { cx, field } = pane;
  cx.elapse(100);
  field.say('submit', {});
  await cx.settle();
  assert.equal(pane.forms(), 0, 'not in its first moment');
  cx.elapse(600);
  field.say('submit', {});
  await cx.settle();
  assert.equal(pane.forms(), 0, 'nor by the same key, still down');
  up(pane);
  cx.elapse(150);
  field.say('submit', {});
  await cx.settle();
  assert.equal(pane.forms(), 1);
});

// -- what must stay ----------------------------------------------------------------------------------------

test('a plain Enter pressed anew sends at once: the first one, and the one after another Enter was let go', async () => {
  const pane = await boxed();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText('first', cx);
  await enter(pane);
  assert.deepEqual(sent(pane.far), ['first']);
  up(pane);
  cx.elapse(150);
  c.setText('second', cx);
  await enter(pane);
  assert.deepEqual(sent(pane.far), ['first', 'second']);
  // The pane never heard that one let go (the keyboard was elsewhere by then): a key
  // that has not repeated for this long was not down.
  cx.elapse(2500);
  c.setText('third', cx);
  await enter(pane);
  assert.deepEqual(sent(pane.far), ['first', 'second', 'third']);
});

test('Enter held in the box sends its message once, and a message that came back is not sent again by the repeats', async () => {
  const pane = await boxed();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText('only once', cx);
  await enter(pane);
  // (The words are in the box again while the key is still down: a send that failed puts
  // them back.)
  c.setText('only once', cx);
  await repeats(pane);
  assert.deepEqual(sent(pane.far), ['only once']);
  assert.equal(c.text(), 'only once');
});

test('Shift+Enter held goes on breaking lines: only a plain repeat is taken out', async () => {
  const pane = await boxed();
  const { v, cx } = pane;
  const c = v.composer;
  c.setText('a', cx);
  await enter(pane, { shift: true });
  cx.elapse(FIRST);
  await enter(pane, { shift: true });
  cx.elapse(NEXT);
  await enter(pane, { shift: true });
  assert.equal(c.text(), 'a\n\n\n');
  assert.deepEqual(sent(pane.far), []);
});

// -- Shift+Enter, then Enter ---------------------------------------------------------------------
// Seen live (X11, 2026-11-21): the kit says nothing of an Enter let go while Shift is
// down. The plain Enter behind a Shift+Enter was taken for that key still held, for as
// long as a held key may wait before it repeats: a second line typed fast, Enter: its
// line break was taken out and nothing was sent, and the next Enter sent it.

// The kit's Shift+Enter in the box: a line break, "change", "submit" with Shift.
async function shiftEnter({ v, cx }) {
  const box = v.composer.input;
  box.replace('\n');
  box.say('change', {});
  box.say('submit', { shift: true });
  await cx.settle();
}
const types = ({ v, cx }, text) => {
  v.composer.input.replace(text);
  v.composer.input.say('change', {});
  cx.elapse(60);
};

test('Enter a second after Shift+Enter, with no word that the first was let go: the two lines are sent', async () => {
  const pane = await boxed();
  types(pane, 'first line');
  await shiftEnter(pane);
  types(pane, 'second');
  pane.cx.elapse(900);
  await enter(pane);
  assert.deepEqual(sent(pane.far), ['first line\nsecond']);
  assert.equal(pane.v.composer.text(), '');
});

test('Shift+Enter held: its repeats are line breaks and send nothing, and the Enter after them sends', async () => {
  const pane = await boxed();
  types(pane, 'one');
  await shiftEnter(pane);
  pane.cx.elapse(FIRST);
  for (let i = 0; i < 3; i += 1) {
    await shiftEnter(pane);
    pane.cx.elapse(NEXT);
  }
  assert.deepEqual(sent(pane.far), []);
  types(pane, 'two');
  pane.cx.elapse(200);
  await enter(pane);
  assert.equal(sent(pane.far).length, 1);
  assert.match(sent(pane.far)[0], /^one\n+two$/);
});

test('Shift+Enter held until it repeats, Shift let go first: the plain repeats behind it send nothing', async () => {
  const pane = await boxed();
  types(pane, 'half a thought');
  await shiftEnter(pane);
  pane.cx.elapse(FIRST);
  for (let i = 0; i < 2; i += 1) {
    await shiftEnter(pane);
    pane.cx.elapse(NEXT);
  }
  // (Shift is up, Enter still down: the same key's repeats come without it.)
  for (let i = 0; i < 3; i += 1) {
    await enter(pane);
    pane.cx.elapse(NEXT);
  }
  assert.deepEqual(sent(pane.far), [], 'a repeat is nobody\'s Enter');
  assert.equal(pane.v.composer.text(), 'half a thought\n\n\n', 'and its line break is taken out');
  // Let go, and pressed anew: that one sends.
  up(pane);
  pane.cx.elapse(300);
  await enter(pane);
  assert.equal(sent(pane.far).length, 1);
});

test('Enter held after it sent: its repeats on the empty box are still no Enter of the next message', async () => {
  const pane = await boxed();
  types(pane, 'hello');
  await enter(pane);
  assert.deepEqual(sent(pane.far), ['hello']);
  types(pane, 'typed under the held key');
  await repeats(pane);
  assert.deepEqual(sent(pane.far), ['hello'], 'the held Enter sends nothing more');
});

// 13H5. The same on a system that repeats slower than a person presses again (a Mac's
// default is about 90 ms between repeats, its slow settings 180 ms and more): the key
// is known to repeat by its own cadence, not by 100 ms.
for (const every of [90, 180, 400])
  test(`Shift+Enter held on a system that repeats every ${every} ms, Shift let go first: the plain repeats send nothing; let go and pressed anew, Enter sends`, async () => {
    const pane = await boxed();
    types(pane, 'half a thought');
    await shiftEnter(pane);
    pane.cx.elapse(500);
    for (let i = 0; i < 3; i += 1) {
      await shiftEnter(pane);
      pane.cx.elapse(every);
    }
    for (let i = 0; i < 3; i += 1) {
      await enter(pane);
      pane.cx.elapse(every);
    }
    assert.deepEqual(sent(pane.far), [], 'a repeat is nobody\'s Enter');
    // (No word that it was let go, as under Shift: by the time a person presses again
    // the key's own cadence has passed twice over.)
    pane.cx.elapse(2 * every + 50);
    await enter(pane);
    assert.equal(sent(pane.far).length, 1);
  });

test('a Shift+Enter that repeated once only tells no cadence: the Enter a moment later sends, as before', async () => {
  const pane = await boxed();
  types(pane, 'one');
  await shiftEnter(pane);
  pane.cx.elapse(FIRST);
  await shiftEnter(pane);
  types(pane, 'two');
  pane.cx.elapse(150);
  await enter(pane);
  assert.equal(sent(pane.far).length, 1);
});


// 13T3. A key that has repeated once has no cadence to go by yet: it is still known to
// repeat for as long as a person takes to press again (the floor under the beat).
test('13T3: Shift+Enter held, Shift let go right after its first repeat: the plain repeat a moment later sends nothing', async () => {
  const pane = await boxed();
  types(pane, 'half a thought');
  await shiftEnter(pane);
  pane.cx.elapse(FIRST);
  await shiftEnter(pane);
  pane.cx.elapse(NEXT);
  for (let i = 0; i < 3; i += 1) {
    await enter(pane);
    pane.cx.elapse(NEXT);
  }
  assert.deepEqual(sent(pane.far), [], 'a repeat is nobody\'s Enter');
  assert.equal(pane.v.composer.text(), 'half a thought\n\n', 'and its line break is taken out');
});

// 13T10 (a03, a09). And the beat has a ceiling: lines broken with Shift+Enter one by
// one, slowly, read as one key that repeats slowly (no word of a key let go under
// Shift), and the Enter that ends the message is not its next repeat for twice as long.
test('13T10: three lines broken with Shift+Enter 800 ms apart, then Enter 1.2 s later: the message is sent', async () => {
  const pane = await boxed();
  for (const line of ['one', 'two', 'three']) {
    types(pane, line);
    await shiftEnter(pane);
    pane.cx.elapse(740);
  }
  types(pane, 'four');
  pane.cx.elapse(400); // 1.2 s since the third line break
  await enter(pane);
  assert.deepEqual(sent(pane.far), ['one\ntwo\nthree\nfour']);
});

// 13T10 (a21). The card hears a field's Enter too, before the field does: it asks
// whether the key is a repeat and does not say it down, which is the field's to say
// (said by both, the field took its own Enter for the repeat of the card's).
test("13T10: Enter in a form's field, which the card hears first: the form is sent, once", async () => {
  const pane = await form();
  const { v, cx, field } = pane;
  cx.elapse(700); // past the form's first moment
  given(v.render(cx), `${v.key}-asks`, 'on_key_down')[0]({ key: 'enter', modifiers: {}, is_held: false }, cx);
  field.say('submit', {});
  await cx.settle();
  assert.equal(pane.forms(), 1);
});
