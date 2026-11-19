// tools/test.sh node test/tests4-quote.test.mjs
// mod/quote.js: lines that could be broken with every other test still green (the tests4
// table, rows Q..), on the parts that need no pane and on a real view (as
// test/feat3-pane.test.mjs drives one: its helpers, as far as these tests need them).
// Each test was seen to fail with its line broken.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { elsewhere, holdClock, realPane } from './stubs/pane.mjs';
import { elements, texts } from './stubs/tree.mjs';

holdClock();

const { apply } = await import('../mod/store.js');
const { NOTHING, Quote, answerOf, chipAt, quoteCopied, quoteText, saidIn } =
  await import('../mod/quote.js');

// -- without a pane --------------------------------------------------------------------------------

test('quote: two words stand together up to four hundred signs of markdown apart, and no further', () => {
  // (A table's rule, a row of dashes: drawn as nothing, written between the words.)
  const apart = n => `alpha${'|'.repeat(n)}beta`;
  assert.equal(saidIn('alpha beta', apart(399)), true);
  assert.equal(saidIn('alpha beta', apart(400)), true);
  assert.equal(saidIn('alpha beta', apart(401)), false);
});

// A hundred and fifty rows of Claude's own text, and what a selection from one row to
// another can hold: the numbers of the rows that are read for it.
const ROWS = Array.from({ length: 150 }, (_, n) => ({
  id: `r${n}`,
  kind: 'text',
  text: `Row ${n} says so.`,
}));
const read = (from, to, forward) => {
  const quote = new Quote({
    session: { state: { items: ROWS } },
    key: 'k',
    cwd: '/w',
    home: '/home/x',
  });
  return [...quote.prose(from, to, forward).matchAll(/Row (\d+)/g)].map(m =>
    Number(m[1])
  );
};
const range = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

test('quote: a selection is looked for in sixty rows before and after the one it began in, and no more', () => {
  assert.deepEqual(read('r100', 'r20', false), range(40, 100));
  assert.deepEqual(read('r20', 'r140', true), range(20, 80));
  // Ended outside the rows: on to the end, or back to the start, as far as that.
  assert.deepEqual(read('r100', null, false), range(40, 100));
  assert.deepEqual(read('r20', null, true), range(20, 80));
  assert.deepEqual(read('r145', null, true), range(145, 149));
});

test('quote: a selection that ended in a row the conversation does not have is looked for in the row it began in', () => {
  assert.deepEqual(read('r10', 'a-row-of-an-agent', true), [10]);
  assert.deepEqual(read('r10', 'a-row-of-an-agent', false), [10]);
  assert.deepEqual(read('nowhere', 'r10', true), []);
});

// -- in the pane -----------------------------------------------------------------------------------

const ANSWER =
  'The **first** paragraph, with a [link](https://example.com/a).\n\nThe second one.';
const PROMPT = 'Tell me.\nSecond line.';
const HINT = 'Ctrl+C, then type or press Quote';

// The pane's own box with a cursor (see feat3-pane.test.mjs `boxOf`).
function boxOf(v, cx) {
  const box = v.composer.input;
  let at = { start: 0, end: 0 };
  box.selected_range = () => ({ ...at });
  box.set_selected_range = next => {
    at = { start: next.start, end: next.end ?? next.start };
  };
  box.set_value = next => {
    box.text = next;
    at = { start: next.length, end: next.length };
  };
  box.replace = more => {
    box.text = box.text.slice(0, at.start) + more + box.text.slice(at.end);
    at = { start: at.start + more.length, end: at.start + more.length };
    box.say('change');
  };
  v.composer.setText('', cx, 0);
  return box;
}

// A pane after one turn: the person's message ("user:u1"), Claude's answer ("msg_1:0"),
// and then one more answer for each text in `more` ("msg_2:0", …).
async function talked(...more) {
  farSide();
  const { v, cx } = await realPane();
  const say = (k, d) => {
    const s = v.session.state;
    apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  };
  const answer = (n, text) =>
    say('c', {
      type: 'assistant',
      session_id: 'S',
      parent_tool_use_id: null,
      uuid: `a${n}`,
      message: {
        id: `msg_${n}`,
        type: 'message',
        role: 'assistant',
        model: 'm',
        content: [{ type: 'text', text }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 2 },
      },
    });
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
  [ANSWER, ...more].forEach((text, i) => answer(i + 1, text));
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
  boxOf(v, cx);
  v.viewBox = { x: 0, y: 100, width: 800, height: 500 };
  cx.clipboard = 'what was there before';
  cx.read_from_clipboard = () => cx.clipboard ?? undefined;
  for (let i = 0; i < 4; i += 1) {
    cx.frame(v);
    cx.elapse(500);
  }
  return { v, cx, draw: () => cx.frame(v) };
}

const heard = (root, id, name) =>
  elements(root)
    .filter(el => el.calls.some(([n, a]) => n === 'id' && a[0] === id))
    .flatMap(el =>
      el.calls
        .filter(([n, a]) => n === name && (a.length < 2 || a[0] === 'left'))
        .map(([, a]) => a[a.length - 1])
    );
const textBoxes = (root, row) =>
  elements(root).filter(el =>
    el.calls.some(([n, a]) => {
      const inside = n === 'child' ? elements(a[0])[0] : null;
      return (
        inside?.kind === 'TextView.markdown' &&
        String(inside.args[0]).includes(`-md-${row}-`)
      );
    })
  );
// A pointer event as the kit hands it over: to the text it is on, to the row's box, to
// the view, to the pane's root. `row`: the row it is over, null for none; `held`: the
// modifier keys that are down.
function pointer(t, name, row, at, held = {}) {
  const root = t.draw();
  if (row)
    for (const box of textBoxes(root, row))
      for (const [n, a] of box.calls)
        if (n === name && a[0] === 'left') a[1]({}, t.cx);
  const e = { button: 'left', click_count: 1, position: at, modifiers: held };
  const key = t.v.key;
  for (const id of [
    row ? `${key}-kid-row-${row}` : null,
    `${key}-view`,
    `${key}-root`,
  ])
    if (id) for (const handler of heard(root, id, name)) handler(e, t.cx);
}
const press = (t, row, at, held) => pointer(t, 'on_mouse_down', row, at, held);
const release = (t, row, at, held) => pointer(t, 'on_mouse_up', row, at, held);
const chipWords = t => {
  const chip = elements(t.draw()).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === `${t.v.key}-quote`)
  );
  return chip
    ? chip.calls
        .filter(([name]) => name === 'child')
        .flatMap(([, args]) =>
          typeof args[0] === 'string' ? [args[0]] : texts(args[0])
        )
    : null;
};
// The pane's press of the copy key, stood in for: the times it was sent. The press on
// the message's text brought the keyboard to this pane.
function copier(t, kit) {
  const keys = [];
  t.v.quote.copier = async () => {
    keys.push(Date.now());
    await kit();
  };
  t.v.keyboard.pane.focus();
  return keys;
}

test('quote: the pointer moved four px between press and release is a drag; three is a click', async () => {
  const t = await talked();
  const { v } = t;
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_1:0', { x: 103, y: 200 });
  assert.equal(v.quote.chip, null);
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_1:0', { x: 104, y: 200 });
  assert.equal(v.quote.chip?.kind, 'hint');
});

test('quote: a drag along one line goes forward: on to the end when it left the rows, the hint under the pointer', async () => {
  const t = await talked('A later answer, in a row of its own.');
  const { v, cx } = t;
  cx.clipboard = 'old';
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, null, { x: 400, y: 200 });
  assert.deepEqual(v.quote.chip?.at, { left: 408, top: 114 });
  cx.clipboard = 'The second one.\nA later answer';
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
});

test("quote: what was copied from the person's own message is not offered after a drag that passed it", async () => {
  // (His message is the pane's own drawing: the kit selects nothing in it.)
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  press(t, 'msg_1:0', { x: 300, y: 260 });
  release(t, 'user:u1', { x: 100, y: 150 });
  assert.equal(v.quote.chip?.kind, 'hint');
  cx.clipboard = 'Second line.';
  cx.elapse(500);
  assert.equal(v.quote.chip?.kind, 'hint', 'no button for it');
  cx.clipboard = 'The second one.';
  cx.elapse(250);
  assert.equal(v.quote.chip?.kind, 'offer');
});

test('quote: no copy key is sent while Alt or Fn is held: the key would be another one', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  const keys = copier(t, () => {
    cx.clipboard = 'The second one.';
  });
  for (const held of [{ alt: true }, { function: true }]) {
    v.keyboard.pane.focus();
    press(t, 'msg_1:0', { x: 100, y: 200 });
    release(t, 'msg_1:0', { x: 300, y: 260 }, held);
    await cx.settle();
    assert.equal(keys.length, 0, JSON.stringify(held));
    assert.deepEqual(chipWords(t), [HINT], JSON.stringify(held));
    v.escape(cx);
  }
  // With none held it is sent.
  v.keyboard.pane.focus();
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_1:0', { x: 300, y: 260 });
  await cx.settle();
  assert.equal(keys.length, 1);
});

test('quote: a copy key that could not be sent after the person went on brings no hint for a selection that is gone', async () => {
  const t = await talked();
  const { v, cx } = t;
  cx.clipboard = 'old';
  // (macOS may be asking the person meanwhile: the answer comes late.)
  let refuse;
  const keys = copier(
    t,
    () =>
      new Promise((_done, failed) => {
        refuse = () => failed(new Error('not allowed to send keystrokes'));
      })
  );
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_1:0', { x: 300, y: 260 });
  assert.equal(keys.length, 1);
  // The person presses somewhere else in the conversation: the selection is gone.
  elsewhere();
  press(t, null, { x: 400, y: 300 });
  release(t, null, { x: 400, y: 300 });
  refuse();
  await cx.settle();
  assert.equal(v.quote.chip, null);
  assert.equal(chipWords(t), null);
  assert.match(
    v.error,
    /^To quote without Ctrl\+C/,
    'what to allow is still said'
  );
  // (What could not be sent is remembered for every pane of the run: put right.)
  copier(t, () => {});
  await v.runLocal('quote', 'auto', cx);
});

test('quote: a quote of twelve lines says nothing; one of thirteen says how many it has', async () => {
  const t = await talked();
  const { v, cx } = t;
  const lines = n =>
    Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n');
  quoteText(v, lines(12), cx);
  assert.equal(v.quote.chip, null);
  v.composer.setText('', cx, 0);
  quoteText(v, lines(13), cx);
  assert.deepEqual(chipWords(t), ['Quoted 13 lines']);
});

test('quote: a quote made while the search for earlier prompts is open closes the search: the draft that took it shows again', async () => {
  const t = await talked();
  const { v, cx } = t;
  v.composer.openSearch(cx);
  assert.ok(v.composer.search);
  assert.equal(quoteText(v, 'The second one.', cx), true);
  assert.equal(v.composer.search, null);
  assert.equal(v.composer.text(), '> The second one.\n\n');
});

test('quote: asked to quote with nothing copied from the conversation, the pane says so and the hint goes', async () => {
  const t = await talked();
  const { v, cx } = t;
  const clocks = cx.every().length;
  cx.clipboard = 'old';
  press(t, 'msg_1:0', { x: 100, y: 200 });
  release(t, 'msg_1:0', { x: 300, y: 260 });
  assert.deepEqual(chipWords(t), [HINT]);
  assert.equal(quoteCopied(v, cx), false);
  assert.ok(v.error.startsWith(NOTHING));
  assert.equal(chipWords(t), null);
  assert.equal(cx.every().length, clocks, 'and nothing looks at the clipboard any more');
});

test("quote: a turn that said nothing has no answer to quote, also one that began without a message of the person's", () => {
  const said = { kind: 'text', text: 'The answer of the turn before.' };
  const before = { kind: 'turn' };
  // (A turn the session began by itself: a wake-up, a task that ended.)
  const woke = { kind: 'notice', text: 'The loop woke up' };
  const silent = { kind: 'turn' };
  const items = [{ kind: 'user', text: 'go' }, said, before, woke, silent];
  assert.equal(answerOf(items, before), said.text);
  assert.equal(answerOf(items, silent), null);
  // A text of blanks alone (written before a call) is no answer: the one before it is.
  const blank = { kind: 'text', text: '\n\n' };
  const end = { kind: 'turn' };
  assert.equal(
    answerOf([{ kind: 'user', text: 'go' }, said, { kind: 'tool' }, blank, end], end),
    said.text
  );
});

test('quote: the button that just fits under the pointer stands there; one px less of room and it stands over it', () => {
  const box = height => ({ x: 0, y: 0, width: 800, height });
  // (Fourteen px under the pointer, twenty-six tall, six from the view's edge.)
  assert.equal(chipAt({ x: 100, y: 454 }, box(500), 96).top, 468);
  assert.equal(chipAt({ x: 100, y: 454 }, box(499), 96).top, 418);
});

test('quote: /quote auto presses no key while another window is in front, and does not call that a failure', async () => {
  const t = await talked();
  const { v, cx } = t;
  const keys = copier(t, () => {});
  globalThis.__window = { active: false };
  try {
    await v.runLocal('quote', 'auto', cx);
  } finally {
    delete globalThis.__window;
  }
  assert.equal(keys.length, 0);
  // (No line for errors: what was done is said as a success, test/quote7-pane.test.mjs.)
  assert.equal(v.error, null);
});

test('quote: on a Mac, what the system said without its number still names Automation as what to allow', async () => {
  const t = await talked();
  const { v, cx } = t;
  globalThis.__window = { platform: 'macos' };
  try {
    for (const said of [
      'Not authorized to send Apple events to System Events.',
      'not authorised to send Apple events to System Events.',
    ]) {
      copier(t, () => {
        throw new Error(said);
      });
      await v.runLocal('quote', 'auto', cx);
      assert.match(
        v.error,
        /Privacy & Security → Automation \(Herdr: System Events\), then \/quote auto$/,
        said
      );
    }
  } finally {
    delete globalThis.__window;
    // (What could not be sent is remembered for every pane of the run: put right.)
    copier(t, () => {});
    await v.runLocal('quote', 'auto', cx);
  }
});

test('quote: a row that left the conversation during the drag (a response Claude Code gave up) is no selection', async () => {
  const t = await talked();
  const { v } = t;
  press(t, 'msg_1:0', { x: 100, y: 200 });
  const items = v.session.state.items;
  items.splice(
    items.findIndex(row => row.id === 'msg_1:0'),
    1
  );
  release(t, null, { x: 300, y: 260 });
  assert.equal(v.quote.chip, null);
  assert.equal(v.quote.known.sel, null);
});
