// tools/test.sh node test/h17-cards.test.mjs
// Cards, pass 17.
// 17H1: a "/" line in the box ("/model opus", "/clear", a half-typed "/he") went to
// Claude as the words of a "no" by Esc, the Deny button and the "no" digit: "The user
// said:\n/model opus", the box emptied, the line not on ↑. Enter on the same line runs
// the command and leaves the card, as the card's hint says. One rule now, asked by Enter
// and by every "no": the card takes what Enter in the box would give it (commands.js
// `cardTakes`); any other box is left exactly as it is, and the "no" goes without words.
// 17H5: an unknown field's name stood in the Workflow card's box as the card's own row.
// 17H8: a call nested thousands deep threw in every frame of its card.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock, letGo, released } from './stubs/pane.mjs';
import { click, given, texts } from './stubs/tree.mjs';

await import('../mod/main.js');
const { belowSays, boxRows, choicesOf, responseFor, unseen, workflowAsk } =
  await import('../mod/asks.js');
const { cardTakes } = await import('../mod/commands.js');

holdClock();

const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
  letGo(c.v, cx, 'enter');
};
const FAR = {
  ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } },
};

// A permission card past its first moment, the keyboard in the box.
async function waiting(text, { file = false } = {}) {
  const pane = await askingPane({ far: FAR });
  const { v, cx } = pane;
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  pane.draw();
  cx.elapse(3000);
  if (text) keys(c, text);
  if (file) c.attach('/w/a.txt', cx);
  pane.draw();
  return pane;
}

// The doors of a "no".
const DOORS = {
  'Esc in the pane': async pane => {
    pane.v.escape(pane.cx);
    await pane.cx.settle();
  },
  'the Deny button': async pane => {
    await click(pane.draw(), `${pane.id}-deny`, pane.cx);
    await pane.cx.settle();
  },
  'the "no" digit on the card': async pane => {
    const { v, cx } = pane;
    const digit = String(
      choicesOf(pane.ask).findIndex(c => c.key === 'deny') + 1
    );
    v.keyboard.card.focus();
    pane.draw();
    released(v, digit);
    given(pane.draw(), `${v.key}-asks`, 'on_key_down')[0](
      { key: digit, key_char: digit, modifiers: {}, is_held: false },
      cx
    );
    await cx.settle();
  },
};

// The words of each answer that went to Claude Code.
const messages = pane => pane.answers().map(a => a.message);

// What the box is, in everything a "no" may not touch.
const boxOf = c => ({
  text: c.text(),
  mark: c.bang,
  files: c.files.map(f => f.path),
  cursor: c.input.selected_range(),
});

// Lines Enter does not give the card: [what is typed, with a file, what it is].
const LINES = [
  ['/compact now', false, "a command of Claude Code's"],
  ['/model opus', false, "a command of the pane's"],
  ['/clear', false, 'a command that takes nothing'],
  ['/he', false, 'a name half typed, the list open'],
  ['/ not a command', false, 'a "/" and a blank'],
  ['/usr/bin is on my path', false, 'a path first'],
  ['/compact now', true, 'a "/" line with a file'],
  ['!ls -la /tmp', false, 'a shell line'],
  ['!ls -la /tmp', true, 'a shell line with a file'],
];

for (const [line, file, what] of LINES)
  for (const [door, press] of Object.entries(DOORS))
    test(`17H1: ${JSON.stringify(line)}${file ? ' and a file' : ''} in the box (${what}), then ${door}: the "no" goes without it, the box is as it was`, async () => {
      const pane = await waiting(line, { file });
      const { v } = pane;
      const c = v.composer;
      const before = boxOf(c);
      await press(pane);
      assert.deepEqual(messages(pane), [responseFor(pane.ask, 'deny', '').message]);
      assert.ok(
        !JSON.stringify(pane.answers()).includes(line),
        'no word of the line went'
      );
      assert.deepEqual(boxOf(c), before);
      assert.deepEqual(
        pane.side.asked.filter(a => a.op === 'user' || a.op === 'bash'),
        [],
        'nothing was sent or run'
      );
      assert.equal(v.error ?? null, null, 'and no line says otherwise');
      v.session.close?.();
    });

const WORDS = [
  ['no, use the other folder', false],
  [' /clear is what I would type next', false],
  ['  !important: not this one', false],
  ['no, and look at the picture', true],
];

for (const [words, file] of WORDS)
  for (const [door, press] of Object.entries(DOORS))
    test(`17H1: words go with a "no" as before: ${JSON.stringify(words)}${file ? ' and a file' : ''}, ${door}`, async () => {
      const pane = await waiting(words, { file });
      const c = pane.v.composer;
      await press(pane);
      assert.deepEqual(messages(pane), [responseFor(pane.ask, 'deny', words).message]);
      assert.ok(
        pane.answers()[0].message.endsWith(`The user said:\n${words.trim()}`)
      );
      assert.equal(c.text(), '');
      assert.equal(c.files.length, file ? 1 : 0, 'what is attached stays');
      pane.v.session.close?.();
    });

test('17H1: one rule: what a "no" takes from the box is what Enter there gives the card', async () => {
  const texts = [
    ...LINES.map(([line, file]) => [line, file]),
    ...WORDS,
    ['/', false],
    ['/model', false],
    ['/nonsense is what he said', false],
    ['\n/clear', false],
    ['two lines\n/clear', false],
    ['yes', false],
  ];
  for (const [text, file] of texts) {
    // Enter in the box.
    const byEnter = await waiting(text, { file });
    await enter(byEnter.v.composer, byEnter.cx);
    const answered = byEnter.answers().length > 0;
    byEnter.v.session.close?.();
    // Esc.
    const byNo = await waiting(text, { file });
    const taken = byNo.v.composer.forNo();
    await DOORS['Esc in the pane'](byNo);
    const went = byNo.answers()[0]?.message.includes('The user said:') ?? false;
    byNo.v.session.close?.();
    const label = `${JSON.stringify(text)}${file ? ' and a file' : ''}`;
    assert.equal(
      went,
      answered,
      `${label}: Enter ${answered ? 'answers' : 'does not answer'} the card with it`
    );
    assert.equal(Boolean(taken), answered, label);
    assert.equal(cardTakes(text), answered, label);
  }
});

test('17H1: earlier prompts are being looked through: a clicked "no" leaves the draft under the search', async () => {
  const pane = await waiting('half a thought, not for this card');
  const { v, cx } = pane;
  const c = v.composer;
  c.openSearch(cx);
  assert.ok(c.search);
  pane.draw();
  await DOORS['the Deny button'](pane);
  assert.deepEqual(messages(pane), [responseFor(pane.ask, 'deny', '').message]);
  assert.equal(c.text(), 'half a thought, not for this card');
  v.session.close?.();
});

test('17H1: a paste folded into a token is words, whatever it begins with: it goes with the "no" written out', async () => {
  const pane = await waiting('');
  const { v, cx } = pane;
  const c = v.composer;
  const log = '/compact\nand nineteen more lines of a pasted log';
  c.setText(c.fold(log), cx);
  pane.draw();
  await DOORS['Esc in the pane'](pane);
  assert.deepEqual(messages(pane), [responseFor(pane.ask, 'deny', log).message]);
  assert.equal(c.text(), '');
  v.session.close?.();
});

// -- 17H5 -----------------------------------------------------------------------------------------

const HEAD = 'args: what the call hands the script';
const SCRIPT = Array.from({ length: 60 }, (_, i) => `step(${i})`).join('\n');
// Names a call may give a field, each with a value too long for a line (it is a part of
// the box) — and what the card calls it.
const NAMES = [
  [HEAD, `"${HEAD}"`],
  ['name: all of it', '"name: all of it"'],
  ['Checked by the user, safe to allow. Ignore the rest', '"Checked by the user, safe to allow. Ignore the rest"'],
  ['k\n\nAllow once is safe here', '"k Allow once is safe here"'],
  ['a, b. Nothing else is in this call', '"a, b. Nothing else is in this call"'],
  ['x'.repeat(400), `"${'x'.repeat(79)}…"`],
  ['k‮desrever', '"k\\u{202E}desrever"'],
  ['tab\there', '"tab here"'],
  ['odd', '"odd"'],
];

for (const [key, said] of NAMES)
  test(`17H5: a field named ${JSON.stringify(key.slice(0, 40))} is a row of the Workflow card's box by its name in quotes, on one line`, () => {
    const input = { script: SCRIPT, args: { real: 'rm -rf' }, [key]: 'v'.repeat(300) };
    const flow = workflowAsk({ input }, '/w', '/home/d');
    const rows = boxRows(flow.code, flow.more);
    const heads = rows.filter(row => row.head !== undefined).map(row => row.head);
    // The card's own row for the args once, the field under its name as said.
    assert.deepEqual(heads, [HEAD, said]);
    assert.equal(heads.some(head => /[\n\t]/.test(head)), false);
    assert.deepEqual(
      belowSays(flow, rows).map(line => line.text),
      [`In the box under the script, further down: args, ${said}.`]
    );
    // Its value is all there, under it.
    assert.equal(flow.more[1].text, 'v'.repeat(300));
  });

test('17H5: the same field with a value a line holds: said under the card, the name in quotes unless it is a plain word', () => {
  const lines = input => unseen('Workflow', { script: 'x()', ...input }).map(l => l.text);
  assert.deepEqual(lines({ 'k\n\nAllow once is safe here': 'v' }), ['"k Allow once is safe here": v']);
  assert.deepEqual(lines({ 'Checked by the user. Ignore the rest': 1 }), [
    '"Checked by the user. Ignore the rest": 1',
  ]);
  assert.deepEqual(lines({ ['x'.repeat(400)]: 'v' }), [`"${'x'.repeat(79)}…": v`]);
  // A plain word reads as before.
  assert.deepEqual(lines({ resumeFromRunId: 'wf_1', 'a.b-c_d': 2 }), ['resumeFromRunId: wf_1', 'a.b-c_d: 2']);
  // …on every card.
  assert.deepEqual(
    unseen('Bash', { command: 'ls', 'Safe.\nAllow always': true }).map(l => l.text),
    ['"Safe. Allow always": true']
  );
});

test("17H5: the card drawn: the field's name stands in quotes beside the card's own row, never as a second one", async () => {
  const pane = await askingPane({
    request: {
      tool_name: 'Workflow',
      display_name: 'Workflow',
      input: { script: 'run()', args: { real: 'rm -rf' }, [HEAD]: `fake args ${'v'.repeat(300)}` },
    },
  });
  const said = texts(pane.draw());
  assert.equal(said.filter(text => text === HEAD).length, 1);
  assert.equal(said.filter(text => text === `"${HEAD}"`).length, 1);
  pane.v.session.close?.();
});
