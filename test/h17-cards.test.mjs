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
const { boxRows } = await import('../mod/asks.js');
const { belowSays, choicesOf, responseFor, unseen, workflowAsk } = await import('../mod/askwords.js');
const { cardTakes } = await import('../mod/commands.js');
const { DEEP, asJson, depthOf, flatJson, hiddenIn, walked } = await import('../mod/format.js');
const { cutChars, cutItems, deepSays } = await import('../mod/askwords.js');
const { ITEMS_CUT, cutMarks, describe } = await import('../mod/tools.js');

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

// -- 17H8 -----------------------------------------------------------------------------------------
// A call nested thousands deep: `cutChars` called itself once a level and threw "Maximum
// call stack size exceeded" in every frame of the card that asks about it; written out
// with a line for each level, 5,000 levels are 50 MB of blanks. Nothing bounds the
// nesting but the size of a line of the log.

const END = 'DEEP-END-MARK';
const nested = n => {
  let o = { leaf: END };
  for (let i = 0; i < n; i += 1) o = { [`k${i}`]: o };
  return o;
};
// A string as the daemon cuts one: half a limit, the line that says how much went, half a limit.
const CUT = `${'a'.repeat(8000)}\n… [1234 characters cut] …\n${'b'.repeat(8000)}`;
const listed = n => {
  let o = [END];
  for (let i = 0; i < n; i += 1) o = [o];
  return o;
};

// A value as a request may hold one, by a seed.
function made(seed) {
  let x = seed;
  const rand = () => {
    x = (x + 0x6d2b79f5) | 0;
    let y = Math.imul(x ^ (x >>> 15), 1 | x);
    y = (y + Math.imul(y ^ (y >>> 7), 61 | y)) ^ y;
    return ((y ^ (y >>> 14)) >>> 0) / 4294967296;
  };
  const make = depth => {
    const kind = Math.floor(rand() * (depth > 5 ? 5 : 8));
    if (kind === 0) return null;
    if (kind === 1) return rand() < 0.5;
    if (kind === 2) return Math.round(rand() * 1e6) / 100;
    if (kind === 3) return ['plain', 'with "quotes" and \\ and \n breaks', 'ünï — ☃ ‮', CUT, '… [7 items cut] …'][Math.floor(rand() * 5)];
    if (kind === 4) return `s${Math.floor(rand() * 100)}`;
    if (kind === 5 || kind === 6)
      return Object.fromEntries(Array.from({ length: Math.floor(rand() * 4) }, (_, i) => [`k${i}"\n`, make(depth + 1)]));
    return Array.from({ length: Math.floor(rand() * 4) }, () => make(depth + 1));
  };
  return make(0);
}

test('17H8: flatJson writes what JSON.stringify writes', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const value = made(seed);
    assert.equal(flatJson(value), JSON.stringify(value), `seed ${seed}`);
  }
  // What JSON has no word for: left out of an object, null in a list.
  const odd = { a: undefined, b: [undefined, () => 1, 1], c: () => 1, d: {}, e: [], f: [[]], g: [{}] };
  assert.equal(flatJson(odd), JSON.stringify(odd));
  for (const plain of [null, 1, 'x', true, [], {}]) assert.equal(flatJson(plain), JSON.stringify(plain));
  // A value that holds itself has no end: an error, as JSON.stringify says one.
  const self = { a: {} };
  self.a.b = self;
  assert.throws(() => flatJson(self), TypeError);
});

test('17H8: asJson: a line for each level up to DEEP levels, one line for what is deeper, and never a throw', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const value = made(seed);
    assert.equal(asJson(value, 2), JSON.stringify(value, null, 2));
    assert.equal(asJson(value), JSON.stringify(value));
  }
  assert.equal(depthOf(nested(DEEP - 1), DEEP), DEEP);
  assert.equal(asJson(nested(DEEP - 1), 2), JSON.stringify(nested(DEEP - 1), null, 2));
  assert.equal(asJson(nested(DEEP), 2), JSON.stringify(nested(DEEP)));
  // (Indented, 5,000 levels are 50 MB; from 8,000 on JSON.stringify throws in node.)
  const deep = nested(100000);
  const text = asJson(deep, 2);
  assert.equal(text.length, JSON.stringify(deep).length);
  assert.ok(text.includes(`"leaf":"${END}"`) && !text.includes('\n'));
  assert.equal(asJson(listed(100000), 2), `${'['.repeat(100000)}["${END}"]${']'.repeat(100000)}`);
  assert.equal(asJson(undefined), undefined);
  assert.equal(asJson('x'), '"x"');
});

// The two counts as they were written, a call for each level.
const oldChars = value => {
  if (typeof value === 'string') return cutMarks(value).reduce((n, cut) => n + cut.lacks, 0);
  if (!value || typeof value !== 'object') return 0;
  return Object.values(value).reduce((sum, inner) => sum + oldChars(inner), 0);
};
const oldItems = value => {
  if (!value || typeof value !== 'object') return 0;
  const own = Array.isArray(value)
    ? value.reduce((n, item) => n + (typeof item === 'string' ? Number(ITEMS_CUT.exec(item)?.[1] ?? 0) : 0), 0)
    : 0;
  return Object.values(value).reduce((sum, inner) => sum + oldItems(inner), own);
};

test('17H8: what a request lacks is counted however deep it is nested, and as before where it is not', () => {
  let chars = 0;
  let items = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const value = made(seed);
    assert.equal(cutChars(value), oldChars(value), `seed ${seed}`);
    assert.equal(cutItems(value), oldItems(value), `seed ${seed}`);
    chars += cutChars(value);
    items += cutItems(value);
  }
  assert.ok(chars > 0 && items > 0, 'the values hold cuts of both kinds');
  const cut = CUT;
  assert.equal(cutMarks(cut).length, 1, 'the daemon\'s mark');
  let deep = { text: cut, list: ['a', '… [7 items cut] …', 'z'] };
  for (let i = 0; i < 50000; i += 1) deep = i % 2 ? { k: deep } : [deep];
  assert.equal(cutChars(deep), 1234);
  assert.equal(cutItems(deep), 7);
  // (A field's name that reads as the daemon's mark is no cut: the daemon cuts no name.)
  assert.equal(cutChars({ [cut]: 'x' }), 0);
  assert.equal(cutItems({ a: '… [7 items cut] …' }), 0, 'only an item of a list');
});

test('17H8: a character that does not show is found however deep, the first as the call is written, in a name too', () => {
  assert.equal(hiddenIn(nested(50000)), null);
  let deep = { 'na‮me': 'x' };
  for (let i = 0; i < 50000; i += 1) deep = { k: deep };
  assert.equal(hiddenIn(deep), '\\u{202E}');
  assert.equal(hiddenIn({ a: 'x​', b: 'y‮' }), '\\u{200B}');
  assert.equal(hiddenIn({ a: { b: ['p', 'q‮'] }, c: 'x​' }), '\\u{202E}');
  assert.equal(hiddenIn({ 'a​': 'y‮' }), '\\u{200B}', 'the name stands before its value');
  // 18S2: every code point Unicode says is drawn as nothing, and the braille blank.
  for (const point of [0x34f, 0x2800, 0xfff0, 0xfff8, 0x1bca0, 0x1bca3, 0x1d173, 0x1d17a, 0xe0001, 0xe0400, 0xe0fff])
    assert.equal(
      hiddenIn({ command: `ls ${String.fromCodePoint(point)}x` }),
      `\\u{${point.toString(16).toUpperCase()}}`
    );
  for (const shown of ['\u2714\uFE0F', '\u280B working', 'a\u{1D172}b', '\u00E9', '\u65E5\u672C'])
    assert.equal(hiddenIn(shown), null, shown);
  // `walked` tells each string once, in the order it is written.
  const seen = [];
  walked({ a: ['b', { c: 'd' }], e: 'f' }, (text, name) => void seen.push(name ? `${text}:` : text));
  assert.deepEqual(seen, ['a:', 'b', 'c:', 'd', 'e:', 'f']);
});

for (const [what, tool, input] of [
  ['a Workflow whose args are nested 3,200 deep', 'Workflow', n => ({ script: 'run()', args: nested(n) })],
  ['a Workflow by name', 'Workflow', n => ({ name: 'review', args: nested(n) })],
  ["a server's tool", 'mcp__x__y', n => ({ payload: listed(n) })],
  ['Bash with a field it does not know', 'Bash', n => ({ command: 'ls', extra: nested(n) })],
])
  test(`17H8: the card of ${what} is drawn, says that it is deep, and holds all of the call`, async () => {
    for (const depth of [3200, 20000]) {
      const pane = await askingPane({ request: { tool_name: tool, display_name: tool, input: input(depth) } });
      const { v, cx } = pane;
      pane.draw();
      cx.elapse(3000);
      const said = texts(cx.frame(v));
      assert.ok(said.includes(deepSays(input(depth))), `depth ${depth}: the card says so`);
      v.session.close?.();
    }
    assert.match(deepSays(input(3200)), /^This call is nested more than 64 levels deep: /);
    assert.equal(deepSays(input(10)), null);
    assert.equal(deepSays({ command: 'ls' }), null);
  });

test('17H8: the Workflow card: all of the deep args are in the box, to their last word', () => {
  const args = nested(3200);
  const flow = workflowAsk({ input: { script: 'run()', args } });
  assert.equal(flow.more[0].text, JSON.stringify(args));
  const rows = boxRows(flow.code, flow.more);
  assert.ok(rows.map(row => row.text).join('').includes(`"leaf":"${END}"`));
  // By name the args are the box.
  assert.equal(workflowAsk({ input: { name: 'r', args } }).code, JSON.stringify(args));
  // A field the pane has no word for.
  assert.equal(workflowAsk({ input: { script: 'x', odd: listed(9000) } }).more[0].text, JSON.stringify(listed(9000)));
  assert.deepEqual(unseen('Bash', { command: 'ls', extra: nested(9000) }).length, 1);
});

test("17H8: the call's row is described too, deep as it is", () => {
  const args = nested(9000);
  const d = describe({ name: 'Workflow', input: { script: 'run()', args }, status: 'running' }, '/w', null);
  assert.equal(d.args, JSON.stringify(args));
  const other = describe({ name: 'mcp__x__y', input: { payload: listed(9000) }, status: 'running' }, '/w', null);
  assert.equal(typeof other.title, 'string');
});
