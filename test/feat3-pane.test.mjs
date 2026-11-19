// tools/test.sh node test/feat3-pane.test.mjs
// Quoting in the pane, on a real view. The kit does not say what is selected and takes no
// order to copy it (mod/quote.js says what was tried), so the pane goes by what it can
// see: a drag or a double click that ended in a message, and what the clipboard holds
// after the person's own copy key. Here the stand-ins play both.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, holdClock, realPane, storage } from './stubs/pane.mjs';
import { click, elements, ids, texts } from './stubs/tree.mjs';

holdClock();

const { apply } = await import('../mod/store.js');
const { KEYS, commandNamed, keysOn, paneKey, runScripted } =
  await import('../mod/commands.js');
const { closeFind, openFind } = await import('../mod/findbar.js');
const { NOTHING, COPY_SCRIPT, XDO_SCRIPT, sendCopyKey } = await import('../mod/quote.js');

const ANSWER =
  'The **first** paragraph, with a [link](https://example.com/a).\n\nThe second one.';
const PROMPT = 'Tell me.\nSecond line.';

// The pane's own box, made to keep a cursor and to undo as the kit's does (seen in the
// sandbox, app 0.1.16): `replace` puts a text in place of the selection, leaves the
// cursor after it, is one step of the box's undo, and says "change" once the call that
// made it is over; `set_value` is no step of the undo and says nothing.
function boxOf(v, cx, text, cursor = text.length) {
  const box = v.composer.input;
  let range = { start: 0, end: 0 };
  const steps = [];
  const words = []; // the "change" the kit has yet to say
  box.selected_range = () => ({ ...range });
  box.set_selected_range = next => {
    range = { start: next.start, end: next.end ?? next.start };
  };
  box.set_value = next => {
    box.text = next;
    range = { start: next.length, end: next.length };
  };
  box.replace = more => {
    steps.push([box.text, range]);
    box.text = box.text.slice(0, range.start) + more + box.text.slice(range.end);
    const at = range.start + more.length;
    range = { start: at, end: at };
    words.push(() => box.say('change'));
  };
  // The kit says what it has to say.
  box.settle = () => {
    // (With an end of its own: a box that changes its text at every change would never be done.)
    for (let n = 0; words.length; n += 1) {
      if (n >= 10000) throw new Error('the box never stops changing its own text');
      words.shift()();
    }
  };
  // The box's own undo (Ctrl+Z; Cmd+Z on a Mac): one step back.
  box.undo = () => {
    const step = steps.pop();
    if (!step) return;
    [box.text, range] = step;
    box.say('change');
  };
  box.cursor = () => range.start;
  v.composer.setText(text, cx, cursor);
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
  boxOf(v, cx, draft, cursor);
  v.viewBox = { x: 0, y: 100, width: 800, height: 500 };
  // The clipboard, as the test sets it; the pane's own Copy writes it too.
  cx.clipboard = 'what was there before';
  cx.read_from_clipboard = () => cx.clipboard ?? undefined;
  // The pane settles first: each row has its own view, and nothing asks for a frame.
  for (let i = 0; i < 4; i += 1) {
    cx.frame(v);
    cx.elapse(500);
  }
  const t = { v, cx, far, say, draw: () => cx.frame(v) };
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
// Keys typed with the keyboard in the box: the kit puts each character in at the
// cursor, then says so.
function typeInBox(t, text) {
  const box = t.v.composer.input;
  box.focus();
  for (const ch of text) {
    box.replace(ch);
    box.settle();
  }
}
// A key typed with the keyboard on the pane (on the text that was just selected, which
// is none of the pane's places): the pane's root hears it.
// `go`: where the keyboard is instead (the pane's own handle: a click on the background).
function typeOnPane(t, ch, go = elsewhere) {
  go();
  const e = { key: ch, key_char: ch, keystroke: ch, modifiers: {} };
  for (const handler of heard(t.draw(), `${t.v.key}-root`, 'on_key_down')) handler(e, t.cx);
  t.v.composer.input.settle();
}
// A selection in Claude's answer, copied: the button is offered.
function offered(t, copy = 'The second one.') {
  t.cx.clipboard = 'old';
  drag(t);
  t.cx.clipboard = copy;
  t.cx.elapse(250);
  assert.equal(t.v.quote.chip?.kind, 'offer');
}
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
  assert.deepEqual(chipWords(t), ['Ctrl+C, then type or press Quote']);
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
  // One step of the box's own undo takes the block out again.
  v.composer.input.undo();
  assert.equal(v.composer.text(), 'my draft');
});

test('quote: on a Mac the hint names its copy key', async () => {
  globalThis.__window = { platform: 'macos' };
  try {
    const t = await talked();
    drag(t);
    assert.deepEqual(chipWords(t), ['Cmd+C, then type or press Quote']);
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
  assert.ok(v.error.startsWith(NOTHING));
  assert.equal(v.composer.text(), 'kept');
  // Copied since, in another program. (A new selection takes the line back: it spoke
  // of the one before.)
  drag(t);
  assert.equal(v.error, null);
  cx.clipboard = 'npm install left-pad';
  cx.elapse(2000);
  assert.equal(v.quote.chip?.kind, 'hint');
  await v.runLocal('quote', '', cx);
  assert.ok(v.error.startsWith(NOTHING));
  assert.equal(v.composer.text(), 'kept');
  // A picture in the clipboard is no text at all.
  cx.clipboard = null;
  await v.runLocal('quote', '', cx);
  assert.ok(v.error.startsWith(NOTHING));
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
  typeInBox(t, 'x');
  cx.elapse(250);
  gone('a key typed in the box');
  // (Nothing was copied: the key is all that went into the box.)
  assert.equal(v.composer.text(), 'x');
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

test('quote: watching for the copy draws no frame; with nothing copied, typing quotes nothing', async () => {
  const t = await talked();
  const { v, cx } = t;
  drag(t);
  t.draw();
  const frames = cx.notified;
  cx.elapse(2000);
  assert.equal(cx.notified, frames, 'eight looks at the clipboard, no frame');
  // A key typed on the pane (the keyboard is on the selected text) goes to the box as
  // it is: the pane knows of no copy, and the clipboard is not looked at for it.
  cx.clipboard = 'The second one.';
  typeOnPane(t, 'h');
  assert.equal(v.composer.text(), 'h');
  typeInBox(t, 'i');
  assert.equal(v.composer.text(), 'hi');
  // Typing took the hint away, in one frame; the keys after it cost none.
  cx.elapse(250);
  assert.equal(v.quote.chip, null);
  t.draw();
  const after = cx.notified;
  typeInBox(t, ' there');
  cx.elapse(1000);
  assert.equal(cx.notified, after);
  assert.equal(v.composer.text(), 'hi there');
  assert.deepEqual(sent(t), []);
});

test('quote: while the button is offered, what is typed on the pane comes after the quote', async () => {
  const t = await talked({ draft: 'my draft', cursor: 3 });
  const { v } = t;
  const box = v.composer.input;
  offered(t);
  // The keyboard is on the text he selected: the key reaches the pane, which hands
  // it to the box.
  typeOnPane(t, 'h');
  assert.equal(box.text, 'my \n\n> The second one.\n\nhdraft');
  assert.equal(box.text.slice(box.cursor()), 'draft', 'the cursor after his character');
  assert.equal(box.focused, true);
  assert.equal(v.quote.chip, null, 'the button went');
  assert.equal(chipWords(t), null);
  // Once: what he types next is typed as it is.
  typeInBox(t, 'i');
  typeOnPane(t, '!');
  assert.equal(box.text, 'my \n\n> The second one.\n\nhi!draft');
  // The box's own undo drops the quote and leaves what he typed: the two keys after
  // it first, then the block, one step.
  box.undo();
  box.undo();
  box.undo();
  assert.equal(box.text, 'my hdraft');
  assert.equal(v.composer.draftDirty, true);
  assert.deepEqual(sent(t), []);
});

test('quote: a click into the box keeps the offer, and what is typed there comes after the quote', async () => {
  const t = await talked({ draft: 'Yes. ' });
  const { v } = t;
  const box = v.composer.input;
  offered(t);
  // He clicks into the box to write his reply: no press in the conversation.
  press(t, null, { x: 400, y: 650 }, { view: false });
  assert.equal(v.quote.chip?.kind, 'offer');
  typeInBox(t, 'So');
  assert.equal(box.text, 'Yes. \n\n> The second one.\n\nSo');
  assert.equal(box.cursor(), box.text.length);
  assert.equal(v.quote.chip, null);
  // Right after the first key, one undo is enough to drop the quote.
  box.undo();
  box.undo();
  assert.equal(box.text, 'Yes. S');
  // A long one says how many lines went in, as the button does.
  const lines = Array.from({ length: 20 }, (_, i) => `Line ${i + 1} of the answer.`);
  const long = await talked({ answer: lines.join('\n') });
  offered(long, lines.join('\n'));
  typeInBox(long, 'x');
  assert.equal(long.v.composer.text().split('\n').filter(line => line.startsWith('> ')).length, 20);
  assert.ok(long.v.composer.text().endsWith('\n\nx'));
  assert.deepEqual(chipWords(long), ['Quoted 20 lines']);
});

test('quote: after Esc, a scroll, a press in the conversation or half a minute, typing quotes nothing; the key still does', async () => {
  const t = await talked();
  const { v, cx } = t;
  const box = v.composer.input;
  const ways = {
    Esc: () => v.escape(cx),
    'a scroll': () => {
      for (const wheel of heard(t.draw(), `${v.key}-view`, 'on_scroll_wheel'))
        wheel({ delta: { y: -30 } }, cx);
    },
    'a press in the conversation': () => press(t, null, { x: 400, y: 300 }),
    'half a minute': () => {
      cx.elapse(29000);
      assert.equal(v.quote.chip?.kind, 'offer', 'not before');
      cx.elapse(1500);
    },
  };
  for (const [how, way] of Object.entries(ways)) {
    v.composer.setText('', cx);
    offered(t);
    way();
    assert.equal(v.quote.chip, null, how);
    typeOnPane(t, 'a');
    typeInBox(t, 'b');
    assert.equal(box.text, 'ab', how);
    // What he copied is still the conversation's: the key quotes it where the cursor is.
    keysOn('box', 'linux')
      .find(k => k.keystroke === 'ctrl-q')
      .run(v, cx);
    assert.equal(box.text, 'ab\n\n> The second one.\n\n', how);
  }
});

// A card comes to wait while the Quote button is offered.
function asked(t) {
  t.say('c', {
    type: 'control_request',
    request_id: 'r1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      display_name: 'Bash',
      input: { command: 'echo one > a.txt', description: 'Write "one" to a.txt' },
      description: 'Write "one" to a.txt',
      tool_use_id: 'toolu_1',
    },
  });
  t.v.changed(t.cx);
  t.draw();
  t.cx.elapse(1000);
  assert.equal(t.v.session.state.asks.length, 1, 'a card waits');
  assert.equal(t.v.quote.chip?.kind, 'offer');
}

// The selection left the keyboard on the kit's text: the card shows no digit there, and
// "2 things…" is the start of the reply (it answered the card: "Always allow").
test('quote: a digit typed after the selection while a card waits is the first letter of the reply, after the quote', async () => {
  const t = await talked();
  const { v, cx } = t;
  offered(t);
  asked(t);
  typeOnPane(t, '2');
  await cx.settle();
  assert.equal(t.far.asked.filter(a => a.op === 'respond').length, 0, 'no card was answered');
  assert.equal(v.session.state.asks.length, 1, 'the card still waits');
  assert.equal(v.composer.input.text, '> The second one.\n\n2');
});

test('quote: a digit that answers a waiting card answers the card and quotes nothing', async () => {
  const t = await talked();
  const { v, cx } = t;
  const box = v.composer.input;
  offered(t);
  asked(t);
  // On the pane itself (a click on the conversation's background) the digit is the card's.
  typeOnPane(t, '1', () => v.keyboard.pane.focus());
  await cx.settle();
  assert.equal(t.far.asked.filter(a => a.op === 'respond').length, 1, 'the card was answered');
  assert.equal(box.text, '');
  assert.equal(v.quote.chip?.kind, 'offer', 'and the offer stands');
  // In the box the same digit is a letter of his message: it comes after the quote.
  typeInBox(t, '1');
  assert.equal(box.text, '> The second one.\n\n1');
});

test('quote: keys typed in the find bar or the search for earlier prompts quote nothing', async () => {
  const t = await talked();
  const { v, cx } = t;
  const box = v.composer.input;
  offered(t);
  openFind(v, cx);
  v.find.input.focus();
  // (The app hands the pane's root the keys typed in a field too.)
  const e = { key: 'x', key_char: 'x', keystroke: 'x', modifiers: {} };
  for (const handler of heard(t.draw(), `${v.key}-root`, 'on_key_down')) handler(e, cx);
  v.find.input.replace('x');
  v.find.input.say('change');
  assert.equal(box.text, '');
  closeFind(v, cx);
  v.composer.openSearch(cx);
  v.composer.type({ key: 'y', key_char: 'y', modifiers: {} }, cx);
  assert.equal(v.composer.search.input.value(), 'y');
  assert.equal(box.text, '');
  v.composer.closeSearch(cx);
  // The offer is still good for the box.
  assert.equal(v.quote.chip?.kind, 'offer');
  typeInBox(t, 'z');
  assert.equal(box.text, '> The second one.\n\nz');
});

test('quote: a paste, a selection typed over and the first key of a command end the offer and quote nothing', async () => {
  const t = await talked();
  const { v, cx } = t;
  const box = v.composer.input;
  const ends = (how, act, expected, draft = '', after = `${expected}x`) => {
    v.composer.setText(draft, cx);
    offered(t);
    box.focus();
    act();
    box.settle();
    assert.equal(box.text, expected, how);
    assert.equal(v.quote.chip, null, `${how}: the offer went`);
    // And the next key is typed as it is.
    typeInBox(t, 'x');
    assert.equal(box.text, after, how);
  };
  // He pastes what he copied: he wants the words themselves.
  ends('a paste', () => box.replace('The second one.'), 'The second one.');
  ends(
    'a selection typed over',
    () => {
      box.set_selected_range({ start: 0, end: 5 });
      box.replace('n');
    },
    'n words',
    'three words',
    'nx words'
  );
  ends('a command', () => box.replace('/'), '/');
  ends('a shell line', () => box.replace('!'), '!');
  // In a draft "/" is a character like any other.
  v.composer.setText('either', cx);
  offered(t);
  typeInBox(t, '/');
  assert.equal(box.text, 'either\n\n> The second one.\n\n/');
  // /quote itself still quotes what was copied.
  v.composer.setText('', cx);
  offered(t);
  typeInBox(t, '/quote');
  assert.equal(box.text, '/quote');
  await v.composer.submit(cx);
  assert.equal(box.text, '> The second one.\n\n');
});

test('quote: a blank or a deletion leaves the offer, and the first text after it quotes', async () => {
  const t = await talked({ draft: 'Yes.x' });
  const { v, cx } = t;
  const box = v.composer.input;
  offered(t);
  box.focus();
  // Backspace over a stray letter, a line break (Ctrl+J), a space.
  box.set_selected_range({ start: 4, end: 5 });
  box.replace('');
  box.settle();
  v.composer.newline(cx);
  box.settle();
  typeInBox(t, ' ');
  assert.equal(box.text, 'Yes.\n ');
  cx.elapse(500);
  assert.equal(v.quote.chip?.kind, 'offer', 'the button stays');
  typeInBox(t, 'So');
  assert.equal(box.text, 'Yes.\n \n\n> The second one.\n\nSo');
  assert.equal(v.quote.chip, null);
  // The same letter twice in a row says no place by itself: the cursor does.
  v.composer.setText('aaa', cx, 1);
  offered(t);
  typeInBox(t, 'a');
  assert.equal(box.text, 'a\n\n> The second one.\n\naaa');
  assert.equal(box.cursor(), box.text.length - 2);
});

test('quote: the copy made for another window does not quote: the clipboard is read again at the key', async () => {
  const t = await talked();
  const { v, cx } = t;
  offered(t);
  // Something else was copied since, elsewhere.
  cx.clipboard = 'npm install left-pad';
  typeInBox(t, 'x');
  assert.equal(v.composer.text(), 'x');
  assert.equal(v.quote.chip, null);
});

test("quote: the key's row in /help says that typing after the copy quotes too", () => {
  const row = KEYS.find(r => r.keys.some(k => k.name === 'quote'));
  assert.match(row.help, /then type/);
  assert.match(row.help, /this key, \/quote, or the Quote button/);
});

test('quote: /quote and my-claude.quote quote what was copied, each as the key does', async () => {
  const t = await talked({ draft: 'so:' });
  const { v, cx } = t;
  const command = commandNamed('quote');
  assert.ok(command, "/quote is one of the pane's commands");
  assert.match(command.description, /selected/);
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
  assert.ok(v.error.startsWith(NOTHING));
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

// -- copy on select: the pane presses the copy key itself ------------------------------------------

const HINT = 'Ctrl+C, then type or press Quote';
// The pane's press of the copy key, stood in for. `kit`: what the app does when the key
// arrives (the kit copies the selection). The times it was sent are returned.
function copier(
  t,
  kit = () => {
    t.cx.clipboard = 'The second one.';
  }
) {
  const keys = [];
  t.v.quote.copier = async () => {
    keys.push(Date.now());
    await kit();
  };
  // The press on the message's text brought the keyboard to this pane.
  t.v.keyboard.pane.focus();
  return keys;
}
const refused = () => {
  throw new Error('System Events got an error: osascript is not allowed to send keystrokes. (1002)');
};

test('quote: selecting copies: the button comes without his copy key, and typing quotes', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  const keys = copier(t);
  drag(t);
  assert.equal(chipWords(t), null, 'no hint about the copy key');
  await cx.settle();
  assert.equal(keys.length, 1);
  assert.deepEqual(chipWords(t), ['Quote']);
  assert.equal(cx.clipboard, 'The second one.', 'the selection stays in the clipboard');
  assert.equal(v.error, null);
  typeOnPane(t, 'h');
  assert.equal(v.composer.text(), '> The second one.\n\nh');
  assert.deepEqual(sent(t), [], 'nothing went to Claude');
  // The same words selected again leave the clipboard as it was: the pane's own copy is
  // believed, a moment after the key (it may still be on its way).
  v.composer.setText('', cx);
  v.keyboard.pane.focus();
  drag(t);
  await cx.settle();
  assert.equal(v.quote.chip, null);
  cx.elapse(250);
  assert.equal(keys.length, 2);
  assert.equal(v.quote.chip?.kind, 'offer');
  // What the rows do not say is not offered for it either.
  v.escape(cx);
  v.quote.copier = async () => {
    cx.clipboard = 'npm install left-pad';
  };
  v.keyboard.pane.focus();
  drag(t);
  await cx.settle();
  cx.elapse(500);
  assert.equal(v.quote.chip, null);
});

test('quote: when the key cannot be sent, the drag goes on as before, the pane says once what to allow, and no other is tried', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  const keys = copier(t, refused);
  drag(t);
  await cx.settle();
  assert.equal(keys.length, 1);
  assert.deepEqual(chipWords(t), [HINT]);
  assert.match(v.error, /^To quote without Ctrl\+C: install xdotool, then \/quote auto/);
  // His own copy still brings the button.
  cx.clipboard = 'The second one.';
  cx.elapse(250);
  assert.deepEqual(chipWords(t), ['Quote']);
  // The next drags send nothing and say nothing: the hint at once.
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
  // /quote with nothing to quote says how things stand.
  v.escape(cx);
  cx.clipboard = '';
  await v.runLocal('quote', '', cx);
  assert.match(v.error, /install xdotool, then \/quote auto/);
  // On a Mac the line names what to allow, by what the system said.
  globalThis.__window = { platform: 'macos' };
  try {
    await v.runLocal('quote', 'auto', cx);
    assert.equal(keys.length, 2, '/quote auto tries again');
    assert.equal(
      v.error,
      'To quote without Cmd+C: allow Herdr in System Settings → Privacy & Security → Accessibility, then /quote auto'
    );
    v.quote.copier = async () => {
      throw new Error('Not authorized to send Apple events to System Events. (-1743)');
    };
    await v.runLocal('quote', 'auto', cx);
    assert.match(v.error, /Privacy & Security → Automation \(Herdr: System Events\), then \/quote auto$/);
  } finally {
    delete globalThis.__window;
  }
  // Once it can be sent, /quote auto says so, and the next drag copies.
  const again = copier(t);
  await v.runLocal('quote', 'auto', cx);
  assert.equal(again.length, 1);
  // (Said as a success, not on the line for errors: test/quote7-pane.test.mjs.)
  assert.equal(v.error, null);
  cx.clipboard = 'old';
  v.keyboard.pane.focus();
  drag(t);
  await cx.settle();
  assert.equal(again.length, 2);
  assert.deepEqual(chipWords(t), ['Quote']);
});

test('quote: /quote auto off: nothing is sent, the hint as before; the choice is kept; /quote auto turns it on again', async () => {
  const kept = storage();
  try {
    const t = await talked();
    const { v, cx } = t;
    cx.clipboard = 'old';
    const keys = copier(t);
    await v.runLocal('quote', 'auto off', cx);
    assert.equal(kept.get('quote:auto'), 'off');
    assert.equal(v.error, null);
    assert.equal(keys.length, 0, 'no key for turning it off');
    v.keyboard.pane.focus();
    drag(t);
    await cx.settle();
    assert.equal(keys.length, 0);
    assert.deepEqual(chipWords(t), [HINT]);
    cx.clipboard = 'The second one.';
    cx.elapse(250);
    assert.deepEqual(chipWords(t), ['Quote']);
    v.escape(cx);
    cx.clipboard = '';
    await v.runLocal('quote', '', cx);
    assert.match(v.error, /\/quote auto: selecting copies/);
    await v.runLocal('quote', 'auto', cx);
    assert.equal(kept.get('quote:auto') ?? null, null);
    assert.equal(keys.length, 1, 'tried once, to say what it found');
    cx.clipboard = 'old';
    v.keyboard.pane.focus();
    drag(t);
    await cx.settle();
    assert.equal(keys.length, 2);
    assert.deepEqual(chipWords(t), ['Quote']);
  } finally {
    kept.end();
  }
});

test('quote: no key is sent while the app is not in front, the keyboard is not on the pane, a modifier is held, or one is on its way', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  const keys = copier(t);
  const asBefore = how => {
    assert.equal(keys.length, 0, how);
    assert.deepEqual(chipWords(t), [HINT], how);
    assert.equal(v.error, null, how);
    v.escape(cx);
  };
  // Another program's window is in front: the key would go there.
  globalThis.__window = { active: false };
  try {
    drag(t);
    asBefore('another window is in front');
  } finally {
    delete globalThis.__window;
  }
  // The box has the keyboard: the key would copy what is selected in it.
  v.composer.input.focus();
  drag(t);
  asBefore('the keyboard is in the box');
  // Another pane has it.
  elsewhere();
  drag(t);
  asBefore('the keyboard is elsewhere');
  // Shift is down (a click with Shift selects): the key would be another one.
  v.keyboard.pane.focus();
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_1:0', { x: 300, y: 260 }, { shift: true });
  asBefore('Shift is held');
  // None of that counted as "cannot": the next drag sends the key. While it is on its
  // way, a second selection sends no other.
  let arrive;
  v.quote.copier = async () => {
    keys.push(Date.now());
    await new Promise(done => {
      arrive = done;
    });
    cx.clipboard = 'The second one.';
  };
  v.keyboard.pane.focus();
  drag(t);
  drag(t);
  assert.equal(keys.length, 1);
  assert.deepEqual(chipWords(t), [HINT]);
  arrive();
  await cx.settle();
  cx.elapse(250);
  assert.deepEqual(chipWords(t), ['Quote']);
});

test('quote: the copy key is one program run with its arguments apart, on a Mac System Events', async () => {
  const runs = [];
  const before = globalThis.__exec;
  globalThis.__exec = async (...call) => {
    runs.push(call);
    return { code: runs.length === 3 ? 1 : 0, stdout: '', stderr: 'not allowed (1002)\n' };
  };
  try {
    await sendCopyKey();
    globalThis.__window = { platform: 'macos' };
    await sendCopyKey();
    await assert.rejects(sendCopyKey(), /not allowed \(1002\)/);
  } finally {
    globalThis.__exec = before;
    delete globalThis.__window;
  }
  // (What each script does before the key: test/quote7-quote.test.mjs.)
  assert.equal(COPY_SCRIPT.at(-2), 'keystroke "c" using command down');
  const mac = ['osascript', COPY_SCRIPT.flatMap(line => ['-e', line])];
  assert.deepEqual(
    runs.map(([program, args]) => [program, args]),
    [['sh', ['-c', XDO_SCRIPT]], mac, mac]
  );
});
