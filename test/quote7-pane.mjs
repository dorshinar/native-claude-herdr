// What the tests of quoting in a pane share (test/quote7-*.test.mjs): a pane after one
// turn, a pointer as the kit hands it over, keys typed in the box and on the pane. The
// same stand-ins as test/feat3-pane.test.mjs has for itself (other fixers work in that
// file: one copy can go once their work is merged). A test file that imports this has a
// clock of its own already (`holdClock`) and a register module imported.
import assert from 'node:assert/strict';

import { farSide } from './stubs/far.mjs';
import { elsewhere, realPane } from './stubs/pane.mjs';
import { click, elements, texts } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

export const ANSWER =
  'The **first** paragraph, with a [link](https://example.com/a).\n\nThe second one.';
export const PROMPT = 'Tell me.\nSecond line.';

// The pane's own box, made to keep a cursor and to undo as the kit's does (seen in the
// sandbox, app 0.1.16): `replace` puts a text in place of the selection, leaves the
// cursor after it, is one step of the box's undo, and says "change" once the call that
// made it is over; `set_value` is no step of the undo and says nothing.
export function boxOf(v, cx, text, cursor = text.length) {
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
export async function talked({ answer = ANSWER, draft = '', cursor } = {}) {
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
export const heard = (root, id, name) =>
  elements(root)
    .filter(el => el.calls.some(([n, a]) => n === 'id' && a[0] === id))
    .flatMap(el =>
      el.calls
        .filter(([n, a]) => n === name && (a.length < 2 || a[0] === 'left'))
        .map(([, a]) => a[a.length - 1])
    );

// The boxes around the texts of a row that the kit draws from markdown.
export const textBoxes = (root, row) =>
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
export function pointer(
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
export const press = (t, row, at, how) => pointer(t, 'on_mouse_down', row, at, how);
export const release = (t, row, at, how) => pointer(t, 'on_mouse_up', row, at, how);
export function drag(t, row = 'msg_1:0', to = row) {
  press(t, row, { x: 100, y: 200 });
  release(t, to, { x: 300, y: 260 });
}
export const chipWords = t => {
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
export function typeInBox(t, text) {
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
export function typeOnPane(t, ch, go = elsewhere) {
  go();
  const e = { key: ch, key_char: ch, keystroke: ch, modifiers: {} };
  for (const handler of heard(t.draw(), `${t.v.key}-root`, 'on_key_down')) handler(e, t.cx);
  t.v.composer.input.settle();
}
// A selection in Claude's answer, copied: the button is offered.
export function offered(t, copy = 'The second one.') {
  t.cx.clipboard = 'old';
  drag(t);
  t.cx.clipboard = copy;
  t.cx.elapse(250);
  assert.equal(t.v.quote.chip?.kind, 'offer');
}
export const sent = t => [
  ...t.v.session.outbox.map(m => m.text),
  ...t.far.asked
    .filter(a => a.op === 'user' || a.op === 'bash')
    .map(a => a.text ?? a.command),
];

export const HINT = 'Ctrl+C, then type or press Quote';
// The pane's press of the copy key, stood in for. `kit`: what the app does when the key
// arrives (the kit copies the selection); what it returns is what the script said (false:
// another program was in front, nothing was pressed). The times it was sent are returned.
export function copier(
  t,
  kit = () => {
    t.cx.clipboard = 'The second one.';
  }
) {
  const keys = [];
  t.v.quote.copier = async () => {
    keys.push(Date.now());
    return kit();
  };
  // The press on the message's text brought the keyboard to this pane.
  t.v.keyboard.pane.focus();
  return keys;
}
