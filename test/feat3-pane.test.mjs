// tools/test.sh node test/feat3-pane.test.mjs
// Quoting in the pane, on a real view. The kit does not say what is selected and takes no
// order to copy it (mod/quote.js says what was tried), so the pane goes by what it can
// see: a drag or a double click that ended in a message, and what the clipboard holds
// after the person's own copy key. Here the stand-ins play both.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { field, holdClock, realPane } from './stubs/pane.mjs';
import { click, elements, ids, texts } from './stubs/tree.mjs';

holdClock();

const { apply } = await import('../mod/store.js');
const { commandNamed, keysOn, paneKey, runScripted } =
  await import('../mod/commands.js');
const { NOTHING } = await import('../mod/quote.js');

const ANSWER =
  'The **first** paragraph, with a [link](https://example.com/a).\n\nThe second one.';
const PROMPT = 'Tell me.\nSecond line.';

// A box that keeps its cursor, as the kit's does.
function boxWith(text, cursor = text.length) {
  const box = field(text);
  let at = cursor;
  box.selected_range = () => ({ start: at, end: at });
  box.set_selected_range = range => {
    at = range.start;
  };
  box.cursor = () => at;
  return box;
}

// A pane after one turn: the person's message ("user:u1"), Claude's answer ("msg_1:0"),
// the turn's end ("turn:5"). `draft`: what the box holds, the cursor at `cursor`.
async function talked({ answer = ANSWER, draft = '', cursor } = {}) {
  const far = farSide();
  const { v, cx } = await realPane();
  const say = (k, d) => {
    const s = v.session.state;
    apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  };
  say('c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    cwd: '/w',
  });
  say('u', { type: 'user', uuid: 'u1', text: PROMPT, images: [], files: [] });
  say('c', {
    type: 'user',
    uuid: 'u1',
    isReplay: true,
    session_id: 'S',
    parent_tool_use_id: null,
    message: { role: 'user', content: PROMPT },
  });
  if (answer !== null)
    say('c', {
      type: 'assistant',
      session_id: 'S',
      parent_tool_use_id: null,
      uuid: 'a1',
      message: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'm',
        content: [{ type: 'text', text: answer }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 2 },
      },
    });
  say('c', {
    type: 'result',
    subtype: 'success',
    is_error: false,
    duration_ms: 4000,
    duration_api_ms: 3000,
    num_turns: 1,
    result: '',
    session_id: 'S',
    total_cost_usd: 0.01,
    usage: { input_tokens: 1, output_tokens: 2 },
  });
  v.changed(cx);
  v.composer.input = boxWith(draft, cursor);
  v.viewBox = { x: 0, y: 100, width: 800, height: 500 };
  // The clipboard, as the test sets it; the pane's own Copy writes it too.
  cx.clipboard = 'what was there before';
  cx.read_from_clipboard = () => cx.clipboard ?? undefined;
  // The pane settles first: each row has its own view, and nothing asks for a frame.
  for (let i = 0; i < 4; i += 1) {
    cx.frame(v);
    cx.elapse(500);
  }
  const t = { v, cx, far, draw: () => cx.frame(v) };
  // A click in a row is done by the pane a frame later (rowviews.js `hand`).
  t.click = async id => {
    await click(t.draw(), id, cx);
    t.draw();
    cx.elapse(1);
    t.draw();
  };
  return t;
}

// The handlers of one kind on the element with this id, for the left button.
const heard = (root, id, name) =>
  elements(root)
    .filter(el => el.calls.some(([n, a]) => n === 'id' && a[0] === id))
    .flatMap(el =>
      el.calls
        .filter(([n, a]) => n === name && (a.length < 2 || a[0] === 'left'))
        .map(([, a]) => a[a.length - 1])
    );

// The boxes around the texts of a row that the kit draws from markdown.
const textBoxes = (root, row) =>
  elements(root).filter(el =>
    el.calls.some(([n, a]) => {
      const inside = n === 'child' ? elements(a[0])[0] : null;
      return (
        inside?.kind === 'TextView.markdown' && String(inside.args[0]).includes(`-md-${row}-`)
      );
    })
  );

// A pointer event as the kit hands it over: to the text it is on, then to the row's
// box, then to the view, then to the pane's root. `row`: the row it is over, null for
// none; `beside`: over the row, but on none of its texts (a fenced block, the margin).
function pointer(
  t,
  name,
  row,
  at,
  { count = 1, shift = false, view = true, beside = false } = {}
) {
  const root = t.draw();
  if (row && !beside)
    for (const box of textBoxes(root, row))
      for (const [n, a] of box.calls) if (n === name && a[0] === 'left') a[1]({}, t.cx);
  const e = {
    button: 'left',
    click_count: count,
    position: at,
    modifiers: { shift },
  };
  const key = t.v.key;
  const path = [
    row ? `${key}-kid-row-${row}` : null,
    view ? `${key}-view` : null,
    `${key}-root`,
  ];
  for (const id of path)
    if (id) for (const handler of heard(root, id, name)) handler(e, t.cx);
}
const press = (t, row, at, how) => pointer(t, 'on_mouse_down', row, at, how);
const release = (t, row, at, how) => pointer(t, 'on_mouse_up', row, at, how);
function drag(t, row = 'msg_1:0', to = row) {
  press(t, row, { x: 100, y: 200 });
  release(t, to, { x: 300, y: 260 });
}
const chipWords = t => {
  const root = t.draw();
  const chip = elements(root).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === `${t.v.key}-quote`)
  );
  return chip
    ? chip.calls
        .filter(([name]) => name === 'child')
        .flatMap(([, args]) => (typeof args[0] === 'string' ? [args[0]] : texts(args[0])))
    : null;
};
const sent = t => [
  ...t.v.session.outbox.map(m => m.text),
  ...t.far.asked
    .filter(a => a.op === 'user' || a.op === 'bash')
    .map(a => a.text ?? a.command),
];

test('quote: a drag in a message brings the hint, the copy makes it the button, the button quotes at the cursor', async () => {
  const t = await talked({ draft: 'my draft', cursor: 3 });
  const { v, cx } = t;
  assert.equal(v.quote.chip, null);
  drag(t);
  assert.equal(v.quote.chip?.kind, 'hint');
  assert.deepEqual(chipWords(t), ['To quote it: Ctrl+C first']);
  // The hint is no button: it has nothing to quote yet.
  assert.throws(
    () => click(t.draw(), `${v.key}-quote`, cx),
    /nothing to click/
  );
  // Nothing copied yet: the hint stays what it is.
  cx.elapse(1000);
  assert.equal(v.quote.chip?.kind, 'hint');
  // The person's copy key: the clipboard now holds what the kit copied of the selection.
  cx.clipboard = 'first paragraph, with a link.\nThe second';
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
  assert.deepEqual(chipWords(t), ['Quote 2 lines']);
  click(t.draw(), `${v.key}-quote`, cx);
  assert.equal(
    v.composer.text(),
    'my \n\n> first paragraph, with a link.\n> The second\n\ndraft'
  );
  // The cursor after the block, the keyboard in the box, the button gone.
  assert.equal(v.composer.text().slice(v.composer.input.cursor()), 'draft');
  assert.equal(v.composer.input.focused, true);
  assert.equal(v.quote.chip, null);
  assert.equal(chipWords(t), null);
  // The draft is saved as usual, and nothing was sent.
  assert.equal(v.composer.draftDirty, true);
  assert.deepEqual(sent(t), []);
});

test('quote: on a Mac the hint names its copy key', async () => {
  globalThis.__window = { platform: 'macos' };
  try {
    const t = await talked();
    drag(t);
    assert.deepEqual(chipWords(t), ['To quote it: Cmd+C first']);
  } finally {
    globalThis.__window = undefined;
  }
});

test('quote: a clipboard that did not change, or changed to a text from elsewhere, is never offered', async () => {
  const t = await talked({ draft: 'kept' });
  const { v, cx } = t;
  // What the clipboard holds is in the message, and was there before the selection.
  cx.clipboard = 'The second one.';
  drag(t);
  cx.elapse(2000);
  assert.equal(v.quote.chip?.kind, 'hint');
  // The key finds nothing to quote, says so, and leaves the box alone.
  keysOn('pane', 'linux')
    .find(k => k.keystroke === 'ctrl-q')
    .run(v, cx);
  assert.equal(v.error, NOTHING);
  assert.equal(v.composer.text(), 'kept');
  // Copied since, in another program. (A new selection takes the line back: it spoke
  // of the one before.)
  drag(t);
  assert.equal(v.error, null);
  cx.clipboard = 'npm install left-pad';
  cx.elapse(2000);
  assert.equal(v.quote.chip?.kind, 'hint');
  await v.runLocal('quote', '', cx);
  assert.equal(v.error, NOTHING);
  assert.equal(v.composer.text(), 'kept');
  // A picture in the clipboard is no text at all.
  cx.clipboard = null;
  await v.runLocal('quote', '', cx);
  assert.equal(v.error, NOTHING);
  assert.equal(v.composer.text(), 'kept');
});

test('quote: a plain click selects nothing; a double click does, and a click with Shift', async () => {
  const t = await talked();
  const { v } = t;
  const at = { x: 100, y: 200 };
  press(t, 'msg_1:0', at);
  release(t, 'msg_1:0', { x: 101, y: 201 });
  assert.equal(v.quote.chip, null);
  assert.equal(v.quote.known.sel, null);
  press(t, 'msg_1:0', at, { count: 2 });
  release(t, 'msg_1:0', at, { count: 2 });
  assert.equal(v.quote.chip?.kind, 'hint');
  press(t, 'msg_1:0', at);
  assert.equal(v.quote.chip, null, 'the next press takes the hint away');
  release(t, 'msg_1:0', at, { shift: true });
  assert.equal(v.quote.chip?.kind, 'hint');
  // A drag that begins outside the rows (the scrollbar, the margin) is no selection.
  press(t, null, { x: 790, y: 200 });
  release(t, 'msg_1:0', { x: 790, y: 400 });
  assert.equal(v.quote.chip, null);
  // His own message is the pane's drawing, not the kit's text: nothing can be selected
  // in it, and no hint says otherwise. (Its whole is quoted by the control under it.)
  drag(t, 'user:u1');
  assert.equal(v.quote.chip, null);
  t.cx.clipboard = 'Tell me.';
  t.cx.elapse(500);
  assert.equal(v.quote.chip, null);
  // A drag that began there, or beside the lines of Claude's answer (on a fenced
  // block), and ran into its text: the kit draws a selection, and its copy key then
  // copies nothing (the keyboard is not on the text). No hint asks for that key.
  const before = v.quote.known.sel;
  drag(t, 'user:u1', 'msg_1:0');
  assert.equal(v.quote.chip, null);
  press(t, 'msg_1:0', { x: 100, y: 200 }, { beside: true });
  release(t, 'msg_1:0', { x: 300, y: 260 });
  assert.equal(v.quote.chip, null);
  assert.equal(v.quote.known.sel, before, 'and nothing is taken for a selection');
  // The same drag begun on the text.
  drag(t);
  assert.equal(v.quote.chip?.kind, 'hint');
});

test('quote: the hint goes with a press, a scroll, Esc, a key typed in the box, and by itself', async () => {
  const t = await talked();
  const { v, cx } = t;
  const clocks = cx.every().length; // the pane's own
  const up = () => {
    cx.clipboard = 'old';
    drag(t);
    assert.equal(v.quote.chip?.kind, 'hint');
    assert.equal(cx.every().length, clocks + 1, 'one clock looks at the clipboard');
  };
  // With each of these the person went on to something else: a copy made afterwards
  // brings no button, and nothing looks at the clipboard any more.
  const gone = how => {
    assert.equal(v.quote.chip, null, how);
    cx.clipboard = 'The second one.';
    cx.elapse(500);
    assert.equal(v.quote.chip, null, `${how}: a copy afterwards`);
    assert.equal(cx.every().length, clocks, `${how}: the clock`);
  };
  up();
  press(t, null, { x: 400, y: 300 });
  gone('a press');
  up();
  for (const wheel of heard(t.draw(), `${v.key}-view`, 'on_scroll_wheel'))
    wheel({ delta: { y: -30 } }, cx);
  gone('a scroll');
  up();
  v.escape(cx);
  gone('Esc');
  up();
  v.composer.input.replace('x');
  v.composer.changed(cx);
  cx.elapse(250);
  gone('a key typed in the box');
});

test('quote: the hint goes by itself, and a copy made later still brings the button', async () => {
  const t = await talked();
  const { v, cx } = t;
  const clocks = cx.every().length;
  drag(t);
  cx.elapse(7900);
  assert.equal(v.quote.chip?.kind, 'hint');
  cx.elapse(400);
  assert.equal(v.quote.chip, null);
  assert.equal(chipWords(t), null);
  // Half a minute after the selection the person copies it.
  cx.elapse(30000);
  cx.clipboard = 'The second one.';
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
  assert.deepEqual(chipWords(t), ['Quote']);
  // Not for ever: a minute after a selection nothing looks at the clipboard any more.
  cx.clipboard = 'old';
  drag(t);
  cx.elapse(61000);
  assert.equal(cx.every().length, clocks);
  cx.clipboard = 'The second one.';
  cx.elapse(1000);
  assert.equal(v.quote.chip, null);
  // The key still quotes it: it was copied after the selection, from the message.
  keysOn('pane', 'linux')
    .find(k => k.keystroke === 'ctrl-q')
    .run(v, cx);
  assert.equal(v.composer.text(), '> The second one.\n\n');
});

test('quote: the button goes too, and what was copied is still quoted by the key', async () => {
  const t = await talked();
  const { v, cx } = t;
  drag(t);
  cx.clipboard = 'The second one.';
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
  cx.elapse(29000);
  assert.equal(v.quote.chip?.kind, 'offer');
  cx.elapse(1500);
  assert.equal(v.quote.chip, null);
  const key = paneKey({ key: 'q', modifiers: { control: true } }, 'macos');
  assert.ok(key, 'Ctrl+Q is the key, on a Mac too');
  key.run(v, cx);
  assert.equal(v.composer.text(), '> The second one.\n\n');
});

test('quote: watching for the copy draws no frame, and typing quotes nothing by itself', async () => {
  const t = await talked();
  const { v, cx } = t;
  drag(t);
  t.draw();
  const frames = cx.notified;
  cx.elapse(2000);
  assert.equal(cx.notified, frames, 'eight looks at the clipboard, no frame');
  // Copied: one frame, for the button.
  cx.clipboard = 'The second one.';
  cx.elapse(250);
  assert.equal(cx.notified, frames + 1);
  // A key typed on the pane (the keyboard is on the selected text) goes to the box as
  // it is: the copy may have been made for something else.
  v.rootKey({ key: 'h', key_char: 'h', keystroke: 'h', modifiers: {} }, cx);
  assert.equal(v.composer.text(), 'h');
  v.composer.input.replace('i');
  v.composer.changed(cx);
  assert.equal(v.composer.text(), 'hi');
  // Typing took the button away, in one frame; the keys after it cost none.
  cx.elapse(250);
  assert.equal(v.quote.chip, null);
  const after = cx.notified;
  for (const ch of ' there') {
    v.composer.input.replace(ch);
    v.composer.changed(cx);
  }
  cx.elapse(1000);
  assert.equal(cx.notified, after);
  assert.deepEqual(sent(t), []);
});

test('quote: /quote and my-claude.quote quote what was copied, each as the key does', async () => {
  const t = await talked({ draft: 'so:' });
  const { v, cx } = t;
  const command = commandNamed('quote');
  assert.ok(command, "/quote is one of the pane's commands");
  assert.match(command.description, /copied/);
  drag(t);
  cx.clipboard = 'The second one.';
  await v.runLocal('quote', '', cx);
  assert.equal(v.composer.text(), 'so:\n\n> The second one.\n\n');
  assert.equal(v.error, null);
  // The box binds the key as well, by the name of its action.
  assert.equal(
    keysOn('box', 'macos').find(k => k.keystroke === 'ctrl-q')?.action,
    'my_claude_quote'
  );
  // The scripted command is one pane's to carry out, as `send` is.
  v.aloneOrFocused = () => false;
  await runScripted(v, 'quote', cx);
  assert.equal(v.composer.text(), 'so:\n\n> The second one.\n\n');
  v.aloneOrFocused = () => true;
  await runScripted(v, 'quote', cx);
  assert.equal(
    v.composer.text(),
    'so:\n\n> The second one.\n\n> The second one.\n\n'
  );
  assert.deepEqual(sent(t), []);
});

test("quote: what one of the pane's Copy buttons copied is quoted by the key", async () => {
  const t = await talked();
  const { v, cx } = t;
  v.copy('some-block:copy', 'const x = 1;\n  return x;', cx);
  assert.equal(cx.clipboard, 'const x = 1;\n  return x;');
  keysOn('pane', 'linux')
    .find(k => k.keystroke === 'ctrl-q')
    .run(v, cx);
  assert.equal(v.composer.text(), '> const x = 1;\n>   return x;\n\n');
  // Not what another program put there afterwards.
  cx.clipboard = 'something else';
  keysOn('pane', 'linux')
    .find(k => k.keystroke === 'ctrl-q')
    .run(v, cx);
  assert.equal(v.error, NOTHING);
  assert.equal(v.composer.text(), '> const x = 1;\n>   return x;\n\n');
});

test('quote: a selection is looked for in every row the drag passed, and to the end when it left the rows', async () => {
  const t = await talked();
  const { v, cx } = t;
  const say = (k, d) => {
    const s = v.session.state;
    apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  };
  say('c', {
    type: 'assistant',
    session_id: 'S',
    parent_tool_use_id: null,
    uuid: 'a2',
    message: {
      id: 'msg_2',
      type: 'message',
      role: 'assistant',
      model: 'm',
      content: [{ type: 'text', text: 'A later answer, in a row of its own.' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 2 },
    },
  });
  v.changed(cx);
  t.draw();
  const across = 'The second one.\nA later answer';
  // Ended in the first row: the text that runs into the next is not that row's.
  drag(t, 'msg_1:0', 'msg_1:0');
  cx.clipboard = across;
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'hint');
  // Ended in the later row.
  cx.clipboard = 'old';
  drag(t, 'msg_1:0', 'msg_2:0');
  cx.clipboard = across;
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
  // Ended under the last row, over no row at all.
  cx.clipboard = 'old';
  drag(t, 'msg_1:0', null);
  cx.clipboard = across;
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
  // Ended outside the transcript (over the box): the pane's root still hears it.
  cx.clipboard = 'old';
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, null, { x: 300, y: 640 }, { view: false });
  cx.clipboard = across;
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
});

test('quote: the button stands by the pointer, inside the view', async () => {
  const t = await talked();
  const { v } = t;
  const placed = at => {
    press(t, 'msg_1:0', { x: 100, y: 150 });
    release(t, 'msg_1:0', at);
    return v.quote.chip.at;
  };
  // (The view's box starts 100 px down the window, and is 800 by 500.)
  assert.deepEqual(placed({ x: 300, y: 260 }), { left: 308, top: 174 });
  // At the bottom it goes over the pointer, at the right edge it stays inside.
  const low = placed({ x: 300, y: 590 });
  assert.ok(
    low.top < 490 - 26 && low.top + 26 <= 500,
    `over the pointer: ${low.top}`
  );
  const right = placed({ x: 795, y: 260 });
  assert.ok(right.left + 190 <= 800 - 16, `inside the view: ${right.left}`);
  const top = placed({ x: 5, y: 101 });
  assert.ok(top.left >= 8 && top.top >= 6);
  // A drag that went up selected what is under the pointer: the button goes over it.
  press(t, 'msg_1:0', { x: 300, y: 400 });
  release(t, 'msg_1:0', { x: 200, y: 300 });
  assert.deepEqual(v.quote.chip.at, { left: 208, top: 164 });
  // With no word yet on where the view is, it stands over the end.
  v.viewBox = null;
  assert.equal(placed({ x: 300, y: 260 }), null);
  assert.ok(ids(t.draw()).includes(`${v.key}-quote`));
});

test("quote: his own message and Claude's answer are quoted whole by the control under each", async () => {
  const t = await talked({ draft: 'see' });
  const { v } = t;
  const drawn = t.draw();
  assert.ok(texts(drawn).includes('Quote this message'));
  assert.ok(texts(drawn).includes("Quote Claude's answer"));
  await t.click(`${v.key}-uquote-user:u1`);
  assert.equal(v.composer.text(), 'see\n\n> Tell me.\n> Second line.\n\n');
  assert.equal(v.composer.input.focused, true);
  // Claude's, as it was written: nothing of its markdown is drawn or dropped.
  await t.click(`${v.key}-aquote-turn:5`);
  assert.equal(
    v.composer.text(),
    'see\n\n> Tell me.\n> Second line.\n\n> The **first** paragraph, with a [link](https://example.com/a).\n>\n> The second one.\n\n'
  );
  // Short ones say nothing more: they are there to see.
  assert.equal(v.quote.chip, null);
  assert.deepEqual(sent(t), []);
});

test('quote: a long message says how many lines were quoted', async () => {
  const lines = Array.from(
    { length: 20 },
    (_, i) => `Line ${i + 1} of the answer.`
  );
  const t = await talked({ answer: lines.join('\n') });
  const { v, cx } = t;
  await t.click(`${v.key}-aquote-turn:5`);
  assert.equal(
    v.composer
      .text()
      .split('\n')
      .filter(line => line.startsWith('> ')).length,
    20
  );
  assert.equal(v.quote.chip?.kind, 'said');
  assert.deepEqual(chipWords(t), ['Quoted 20 lines']);
  // It stays while the person types on, and goes by itself.
  v.composer.input.replace('x');
  v.composer.changed(cx);
  cx.elapse(500);
  assert.equal(v.quote.chip?.kind, 'said');
  cx.elapse(2500);
  assert.equal(v.quote.chip, null);
});

test('quote: a turn in which Claude said nothing has no control', async () => {
  const t = await talked({ answer: null });
  const drawn = t.draw();
  assert.ok(
    texts(drawn).some(word => / for 4s · /.test(word)),
    "the turn's end is drawn"
  );
  assert.equal(
    ids(drawn).some(id => id.startsWith(`${t.v.key}-aquote-`)),
    false
  );
  assert.equal(texts(drawn).includes("Quote Claude's answer"), false);
});
