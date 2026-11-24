// What a permission card shows of the call it asks about, and what it says it does not
// show: read from the drawn card, on a real pane at the recorded permission request (as
// cards.test.mjs) with the request's input replaced.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { click, elements, ids, texts, theme } from './stubs/tree.mjs';

const { CAPS } = await import('../mod/rowparts.js');
const { askCard } = await import('../mod/asks.js');
const { cutChars } = await import('../mod/askwords.js');

holdClock();

async function card(request) {
  const { v, cx, ask, box } = await askingPane({ request });
  const pane = {
    v,
    cx,
    box,
    // The card as the pane draws it, with a theme whose colours are their names.
    draw: () => {
      v.t = theme;
      return askCard(v, ask);
    },
    // The words on the card, in order.
    said: () => texts(pane.draw()),
    // The box's paging lines ("more", "before", "less": the transcript's own, see
    // rowparts.test.mjs "pages"): whether one is there, and a click on it.
    can: name => ids(pane.draw()).includes(`${box}:${name}`),
    press: async name => {
      await click(pane.draw(), `${box}:${name}`, cx);
    },
    // The colour of the box's paging line `name`: of the line, which its words take.
    toneOf: name => {
      const el = elements(pane.draw()).find(e =>
        e.calls.some(([n, args]) => n === 'id' && args[0] === `${box}:${name}`)
      );
      return el?.calls.filter(([n]) => n === 'text_color').pop()?.[1][0] ?? null;
    },
    // The colour of the element that says `text`.
    colorOf: text => {
      const el = elements(pane.draw()).find(e =>
        e.calls.some(([name, args]) => name === 'child' && args[0] === text)
      );
      return el?.calls.filter(([name]) => name === 'text_color').pop()?.[1][0] ?? null;
    },
  };
  return pane;
}

const numbered = n => Array.from({ length: n }, (_, i) => `step${i + 1}`).join('\n');
const has = (pane, text) => pane.said().includes(text);
const note = (pane, pattern) => pane.said().find(text => pattern.test(text)) ?? null;

test('a long command: the card says how many lines it does not show, opened or not', async () => {
  const pane = await card({ tool_name: 'Bash', input: { command: numbered(1000) } });
  // Closed: the first lines, and how many more there are, in the words a row of the
  // transcript has for it.
  assert.equal(has(pane, `step${CAPS.card}`), true);
  assert.equal(has(pane, `step${CAPS.card + 1}`), false);
  const closed = note(pane, /not shown/);
  assert.equal(closed, `Show ${CAPS.cardPage} more lines (${1000 - CAPS.card} not shown)`);
  assert.equal(pane.toneOf('more'), 'warn');
  // Opened: a page more, and still a line that says what is left out, in the warning
  // colour.
  const first = CAPS.card + CAPS.cardPage;
  await pane.press('more');
  assert.equal(has(pane, `step${first}`), true);
  assert.equal(has(pane, `step${first + 1}`), false);
  const open = note(pane, /not shown/);
  assert.equal(open, `Show ${CAPS.cardPage} more lines (${1000 - first} not shown)`);
  assert.equal(pane.toneOf('more'), 'warn');
  assert.equal(has(pane, 'Show less'), true);
  await pane.press('less');
  assert.equal(has(pane, `step${CAPS.card + 1}`), false);
  assert.equal(note(pane, /not shown/), closed);
});

test('every line of a long command can be read on the card, a page at a time', async () => {
  const pane = await card({ tool_name: 'Bash', input: { command: numbered(1000) } });
  await pane.press('more');
  const seen = new Set();
  const read = () => {
    for (const text of pane.said()) if (/^step\d+$/.test(text)) seen.add(text);
  };
  read();
  assert.equal(pane.can('before'), false);
  let pages = 1;
  let most = 0;
  // (With an end of its own: a card that never runs out of pages would turn them for ever.)
  while (pane.can('more') && pages < 5000) {
    await pane.press('more');
    pages += 1;
    read();
    // One page at a time: the one before folds away, and the card says so.
    most = Math.max(most, pane.said().filter(text => /^step\d+$/.test(text)).length);
    assert.match(note(pane, /not shown/), /^Show \d+ lines before \(lines 1–\d+ not shown\)$/);
    assert.equal(pane.toneOf('before'), 'warn');
  }
  assert.equal(seen.size, 1000);
  assert.equal(pages, Math.ceil((1000 - CAPS.card) / CAPS.cardPage));
  assert.equal(most, CAPS.cardPage);
  const last = CAPS.card + (pages - 1) * CAPS.cardPage;
  assert.equal(note(pane, /not shown/), `Show ${CAPS.cardPage} lines before (lines 1–${last} not shown)`);
  // And back.
  await pane.press('before');
  assert.equal(has(pane, `step${last}`), true);
  assert.equal(has(pane, `step${last + 1}`), false);
  // Folded and opened again, it starts at the first line.
  await pane.press('less');
  await pane.press('more');
  assert.equal(has(pane, 'step1'), true);
});

test('an opened card stays cheap to draw, however long and however dense its text', async () => {
  // The pane has some 50 ms to describe a frame: all 600 lines of a long file at once
  // took longer, and the card stood still. A frame draws one page, and a page with too
  // many coloured pieces is drawn plain.
  const dense = Array.from({ length: 3000 }, (_, i) => `const a${i} = [${i}, "${i}", { k: ${i} }, f(${i}), g("${i}")];`);
  const long = await card({ tool_name: 'Write', input: { file_path: '/w/a.js', content: dense.join('\n') } });
  const closed = elements(long.draw()).length;
  await long.press('more');
  const opened = elements(long.draw()).length;
  assert.ok(opened < 1200, `${opened} elements in a frame of the opened card (${closed} closed)`);
  // Plain, the text is all there: a line is one piece.
  assert.equal(has(long, dense[0]), true);
  assert.equal(has(long, dense[CAPS.cardDiff + CAPS.cardPage - 1]), true);
  // A page of ordinary code keeps its colours.
  const plain = await card({ tool_name: 'Write', input: { file_path: '/w/a.js', content: numbered(300).replace(/step/g, 'const x = ') } });
  await plain.press('more');
  assert.equal(plain.colorOf('const'), 'ansi5');
  assert.ok(elements(plain.draw()).length < 1200);
});

test('a command that fits once opened is shown whole, and says nothing is left out', async () => {
  const pane = await card({ tool_name: 'Bash', input: { command: numbered(CAPS.cardPage) } });
  const closed = `Show ${CAPS.cardPage - CAPS.card} more lines`;
  assert.equal(note(pane, /more lines|not shown/), closed);
  assert.equal(pane.toneOf('more'), 'warn');
  await pane.press('more');
  assert.equal(has(pane, `step${CAPS.cardPage}`), true);
  assert.equal(note(pane, /more lines|not shown/), null);
  assert.equal(has(pane, 'Show less'), true);
  assert.equal(pane.can('more'), false);
  // A short one has no such line at all.
  const short = await card({ tool_name: 'Bash', input: { command: numbered(CAPS.card) } });
  assert.equal(note(short, /more lines|not shown|Show less/), null);
});

// What the daemon logs of a string over its limit: half the limit from each end, around
// a marker (here the smallest limit, 16,000, in long lines: the marker's row is on the
// card's first page). Only such a string counts as cut: test/rows12-cut.test.mjs.
const cutString = (left, n) =>
  `${left} ${'a'.repeat(8000 - left.length - 1)}\n… [${n} characters cut] …\n${'b'.repeat(7996)}\nend`;

test('a string the log cut in its middle: the card says how many characters it does not hold', async () => {
  const SAYS = '12,345 characters in the middle are not shown. Allowing covers them too.';
  for (const [name, request] of Object.entries({
    command: { tool_name: 'Bash', input: { command: cutString('echo', 12345) } },
    file: { tool_name: 'Write', input: { file_path: '/w/a.txt', content: cutString('text', 12345) } },
    edit: {
      tool_name: 'Edit',
      input: { file_path: '/w/a.txt', old_string: 'x', new_string: cutString('text', 12345) },
    },
    'a server\'s tool': {
      tool_name: 'mcp__files__put',
      input: { path: 'a', parts: [{ body: cutString('text', 12000) }, { body: cutString('more', 345) }] },
    },
  })) {
    const pane = await card(request);
    assert.equal(has(pane, SAYS), true, `${name}: closed`);
    assert.equal(pane.colorOf(SAYS), 'warn', name);
    // (A server's input is drawn as JSON, a string on one line: nothing to open there.)
    if (name !== "a server's tool") await pane.press('more');
    assert.equal(has(pane, SAYS), true, `${name}: opened`);
    // The marker is not drawn as if it were part of the text.
    assert.equal(note(pane, /characters cut\] …$/), null, name);
    if (name !== "a server's tool") assert.equal(has(pane, '⋯ 12,345 characters are not shown ⋯'), true, name);
  }
  // A string that was not cut says nothing.
  const whole = await card({ tool_name: 'Bash', input: { command: 'echo one' } });
  assert.equal(note(whole, /in the middle/), null);
});

test('cutChars: every cut of every string of an input, however deep', () => {
  assert.equal(cutChars({ command: 'ls' }), 0);
  assert.equal(cutChars({ a: cutString('x', 10), b: [{ c: cutString('y', 5) }], d: 3, e: null }), 15);
  // Only the daemon's own marker, on a line of its own, where its cut leaves it.
  assert.equal(cutChars({ a: 'he said … [10 characters cut] … once' }), 0);
  assert.equal(cutChars({ a: `x\n… [10 characters cut] …\ny` }), 0);
});

test('a file to write: the card draws the diff as the transcript does, numbered and coloured', async () => {
  const pane = await card({
    tool_name: 'Write',
    input: { file_path: '/w/a.js', content: 'const one = 1;\nconst two = "2";\nreturn one;' },
  });
  const said = pane.said();
  // Line numbers, and a mark on every added line.
  for (const n of ['1', '2', '3']) assert.equal(said.includes(n), true, `line ${n}`);
  assert.equal(said.filter(text => text === '+').length, 3);
  // The language's own colours: a keyword and a string are not the plain text's.
  assert.equal(pane.colorOf('const'), 'ansi5');
  assert.equal(pane.colorOf('"2"'), 'ansi2');

  // An edit: what goes and what comes, marked.
  const edit = await card({
    tool_name: 'Edit',
    input: { file_path: '/w/a.js', old_string: 'const one = 1;', new_string: 'const one = 11;' },
  });
  assert.equal(edit.said().includes('−'), true);
  assert.equal(edit.said().includes('+'), true);
  assert.equal(edit.colorOf('const'), 'ansi5');
});

test('a long file: the diff on a card has its own cap, and says what is left out', async () => {
  const pane = await card({
    tool_name: 'Write',
    input: { file_path: '/w/a.txt', content: numbered(700) },
  });
  assert.equal(has(pane, `step${CAPS.cardDiff}`), true);
  assert.equal(has(pane, `step${CAPS.cardDiff + 1}`), false);
  assert.equal(note(pane, /not shown/), `Show ${CAPS.cardPage} more lines (${700 - CAPS.cardDiff} not shown)`);
  await pane.press('more');
  const first = CAPS.cardDiff + CAPS.cardPage;
  assert.equal(has(pane, `step${first}`), true);
  const says = `Show ${CAPS.cardPage} more lines (${700 - first} not shown)`;
  assert.equal(note(pane, /not shown/), says);
  assert.equal(pane.toneOf('more'), 'warn');
  // The numbers go on where the page before stopped.
  await pane.press('more');
  assert.equal(has(pane, String(first + 1)), true);
  assert.equal(has(pane, `step${first + 1}`), true);
  assert.equal(has(pane, `step${first}`), false);
});

test('a long line is shown to its end: it breaks on the card, it is not cut at the edge', async () => {
  // A card must show every character of what it asks about. (The transcript's rows show
  // it the same way: rowparts.test.mjs "long lines".)
  const kept = (pane, text) =>
    elements(pane.draw())
      .filter(el =>
        el.calls.some(([name, args]) => name === 'child' && typeof args[0] === 'string' && args[0].includes(text))
      )
      .map(el => el.calls.some(([name]) => name === 'whitespace_nowrap'));
  // (Under the length at which a card draws a line as several rows: cardseen.test.mjs.)
  const long = 'x'.repeat(200);
  const command = await card({ tool_name: 'Bash', input: { command: `run --flag=${long}` } });
  assert.equal(kept(command, long).length > 0, true, 'the long piece is drawn');
  assert.deepEqual(kept(command, long).filter(Boolean), []);
  const file = await card({ tool_name: 'Write', input: { file_path: '/w/a.txt', content: `one\n${long}` } });
  assert.equal(kept(file, long).length > 0, true);
  assert.deepEqual(kept(file, long).filter(Boolean), []);
});

test('what "Always allow" would allow is read whole: its button grows with the words', async () => {
  const rule = `pnpm exec vitest run ${'src/deep/'.repeat(20)}thing.spec.ts`;
  const pane = await card({
    tool_name: 'Bash',
    input: { command: rule },
    permission_suggestions: [
      { type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: rule }] },
    ],
  });
  const button = name => {
    const id = pane.box.replace(/:all$/, `-${name}`);
    const el = elements(pane.draw()).find(e => e.calls.some(([n, args]) => n === 'id' && args[0] === id));
    return Object.fromEntries(el.calls.filter(([n]) => ['h', 'min_h', 'max_w_full'].includes(n)).map(([n, a]) => [n, a[0] ?? true]));
  };
  assert.deepEqual(button('always'), { min_h: 30, max_w_full: true });
  assert.deepEqual(button('allow'), { h: 30 });
  assert.equal(has(pane, `in this project (local): Bash(${rule})`), true);
});
