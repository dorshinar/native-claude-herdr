// tools/test.sh node test/draw23-lines.test.mjs
// 23P1: a coloured line of code or of a diff was charged 45 to 60 calls of the kit
// whatever its length, and nothing cut a line before the colourer: a Write of a `.json`
// with one line of 30 KB was 42,733 calls, an Edit of a `.min.js` with 30 KB each side
// 77,537, a fence of 40 lines of 2,000 characters 103,793, where a frame takes about
// 12,000 and one over 37,000 is ended from outside. No frame of a pane with such a row
// came to its end.
// What holds now, counted in calls of the kit through the real row (the row's own view,
// test/drive.mjs; the pane's own frame, test/stubs/pane.mjs), never by a time:
// (a) no content makes a row's first drawing cost more than FIRST;
// (b) nor any later drawing more than ANY: unfolded, paged, with a find standing in it;
// (c) lines drawn plain show their text whole, in its place, with the number and the
//     sign; what a find, a copy and a quote read is what it was;
// (d) what a row says it cost is what it cost (but for a row's own line and frame, SLACK);
// (e) ordinary code keeps its colours: every row of the recordings, and the heavy rows
//     the other tests draw, are drawn as with the two new rules lifted.
// DRAW23_SAY=1 prints the counts of every drawing.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { farSide } from './stubs/far.mjs';
import {
  answer,
  callsOf,
  edit as heavyEdit,
  editor,
  read as heavyRead,
} from './stubs/heavy.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { watching } from './stubs/heavy.mjs';

await import('../mod/main.js');
const { CAPS, ids, pagesFor, rowTexts } = await import('../mod/rowparts.js');
const { applyLines, createState } = await import('../mod/store.js');
const { findCommand } = await import('../mod/findbar.js');
const { sheetView } = await import('../mod/sheet.js');

const SAY = Boolean(process.env.DRAW23_SAY);
const say = line => SAY && console.log(line);

// What one drawing of one row may cost, in calls of the kit. A frame takes about 12,000;
// the rows a frame of the pane draws itself share CAPS.row (6,000) of them, and a row's
// own view has its own time.
const FIRST = CAPS.row + 500; // a row as it shows by itself: its budget, its line, a frame
const ANY = CAPS.row + CAPS.rowAsked + 500; // and with all the person asked of it
const SLACK = 250; // what a row draws that it does not count: its own line, a block's frame

const fill = (unit, n) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
const JSONL =
  '{"s":1,"t":17,"k":"c","d":{"type":"assistant","id":"m-1","n":[2,3]}},';
const JS = 'const x=f(1,"y");if(a&&b){return c[0]}';
const lines = (unit, n, len) =>
  Array.from({ length: n }, (_, i) =>
    fill(`${unit.slice(i % 7)}${unit}`, len)
  ).join('\n');

// What the find of these tests looks for: the last letters of a content's first line, of
// its middle one and of its last.
const NEEDLE = 'Zq23';
function marked(text) {
  const all = text.split('\n');
  for (const i of new Set([0, all.length >> 1, all.length - 1]))
    all[i] = `${all[i].slice(0, -NEEDLE.length)}${NEEDLE}`;
  return all.join('\n');
}

// The contents: one line of 8 KB, of 30 KB, of 500 KB (the most the daemon passes on in
// one message), forty lines of 2,000 characters, 5,000 lines of 200.
const SHAPES = {
  '1 x 8 KB': unit => fill(unit, 8000),
  '1 x 30 KB': unit => fill(unit, 30000),
  '1 x 500 KB': unit => fill(unit, 500000),
  '40 x 2,000': unit => lines(unit, 40, 2000),
  '5,000 x 200': unit => lines(unit, 5000, 200),
};

const tool = (name, input, structured, content = 'ok') => ({
  id: 'tool:x',
  kind: 'tool',
  toolId: 'x',
  name,
  rev: 1,
  state: 'done',
  input,
  result: { content, structured },
});
const hunk = (at, a, b) => ({
  oldStart: at,
  newStart: at,
  oldLines: a.split('\n').length,
  newLines: b.split('\n').length,
  lines: [
    ...a.split('\n').map(l => `-${l}`),
    ...b.split('\n').map(l => `+${l}`),
  ],
});
// The rows: [what it is, the letters its content is made of, the row of that content,
// the text a find reads in it (by its name in rowparts.js `rowTexts`)].
const ROWS = {
  'a Write of a .json': [
    JSONL,
    text =>
      tool(
        'Write',
        { file_path: '/w/a.json', content: text },
        {
          type: 'create',
          filePath: '/w/a.json',
          content: text,
          structuredPatch: [],
        }
      ),
    'diff',
  ],
  'an Edit of a .min.js, both sides': [
    JS,
    text =>
      tool(
        'Edit',
        { file_path: '/w/a.min.js', old_string: 'a', new_string: 'b' },
        { filePath: '/w/a.min.js', structuredPatch: [hunk(1, text, text)] }
      ),
    'diff',
  ],
  "a Read's result, a .jsonl": [
    JSONL,
    text =>
      tool(
        'Read',
        { file_path: '/w/rows.jsonl' },
        {
          type: 'text',
          file: {
            filePath: '/w/rows.jsonl',
            content: text,
            numLines: text.split('\n').length,
            startLine: 1,
            totalLines: text.split('\n').length,
          },
        },
        'file'
      ),
    'code',
  ],
  'a Bash output with colour': [
    JS,
    text => {
      const out = text.replace(/const/g, '\x1b[1;32mconst\x1b[0m');
      return tool(
        'Bash',
        { command: 'cat a.min.js' },
        { stdout: out, stderr: '', interrupted: false },
        out
      );
    },
    'output',
  ],
  'a fence with a language (js)': [
    JS,
    text => ({
      id: 'mm',
      kind: 'text',
      rev: 1,
      text: `Here:\n\n\`\`\`js\n${text}\n\`\`\`\n`,
    }),
    'block',
  ],
  'a fence with no language': [
    JS,
    text => ({
      id: 'mm',
      kind: 'text',
      rev: 1,
      text: `Here:\n\n\`\`\`\n${text}\n\`\`\`\n`,
    }),
    'block',
  ],
  'a MultiEdit of two edits, a .json': [
    JSONL,
    text =>
      tool(
        'MultiEdit',
        {
          file_path: '/w/a.json',
          edits: [
            { old_string: `${text}\nold`, new_string: `${text}\nnew` },
            { old_string: `a\n${text}`, new_string: `b\n${text}x` },
          ],
        },
        null
      ),
    'diff',
  ],
  'a patch of three hunks, a .ts': [
    JS,
    text =>
      tool(
        'Edit',
        { file_path: '/w/a.ts', old_string: 'a', new_string: 'b' },
        {
          filePath: '/w/a.ts',
          structuredPatch: [
            hunk(1, 'let a;', text),
            hunk(9000, text, 'let b;'),
            hunk(20000, text, text),
          ],
        }
      ),
    'diff',
  ],
};

// A row drawn by its own view, in a pane where `set` was done first: the calls of the kit
// its drawing made, how many, and what the row said it cost.
function drawn(row, set = null) {
  const d = drive([...conversation(3), row]);
  set?.(d.v, d);
  d.draw();
  d.run(500);
  const calls = callsOf(d, row);
  // (Drawn and read: closed, so the test's next pane has its slot and the same ids.)
  d.v.session.close();
  return { d, calls, real: calls.length, said: d.v.rows.views.get(row).cost };
}

// What can be read in a row and has a "show more": [{ name, more, open, lines }].
function blocks(v, row) {
  return rowTexts(row, { key: v.key, cwd: v.cwd, home: v.home })
    .texts.filter(text => text.more)
    .map(text => ({ ...text, lines: text.text.split('\n').length }));
}

const BEFORE = 'as it showed by itself before the calls folded';

// The ways a row is drawn after its first drawing: unfolded by hand, each of its blocks
// paged once, twice, three times, to its middle and to its end, a find standing in it
// (on a word inside the long line), and everything open (Ctrl+O).
function states(row) {
  const probe = drive([...conversation(3), row]);
  const all = blocks(probe.v, row);
  const out = [['as it shows by itself', null]];
  // (fold24: a Write and an Edit are one line until they are unfolded, so that state is
  // their line alone. The first drawing of the diff they showed by themselves is still
  // drawn, and held to the same bound, in the look "/tools open" chooses.)
  out.push([BEFORE, v => void (v.toolsOpen = true)]);
  const opened = (v, block) => {
    for (const id of block.open ?? []) v.open.set(id, true);
  };
  out.push(['everything open', v => void (v.allOpen = true)]);
  // The real find bar, looking for a word that stands at the end of the first line, of
  // the middle one and of the last: it unfolds the row and pages each block to it.
  out.push(['a find standing in it', (v, d) => findCommand(v, NEEDLE, d.cx)]);
  for (const block of all) {
    out.push([`${block.name} unfolded`, v => opened(v, block)]);
    const last = pagesFor(block.more, block.lines - 1);
    const pages = [...new Set([1, 2, 3, Math.ceil(last / 2), last])].filter(
      n => n >= 1 && n <= last
    );
    for (const n of pages) {
      out.push([
        `${block.name} paged ${n}`,
        v => {
          opened(v, block);
          v.open.set(block.more.id, n);
        },
      ]);
    }
  }
  return out;
}

// The strings a drawing put there, with the colour of each where it was given one: the
// call after a piece's text. [[text, coloured]].
function texts(calls) {
  const out = [];
  calls.forEach(([name, args], i) => {
    if (name === 'child' && typeof args[0] === 'string')
      out.push([args[0], calls[i + 1]?.[0] === 'text_color']);
  });
  return out;
}

const digest = calls =>
  calls
    .map(
      ([name, args]) =>
        `${name}(${args.filter(a => typeof a !== 'object' && typeof a !== 'function').join(',')})`
    )
    .join('\n');

for (const [what, [unit, make, named]] of Object.entries(ROWS)) {
  test(`23P1 (a) (b) (d): ${what}: no drawing costs more than its bound, and each says what it cost`, () => {
    for (const [shape, content] of Object.entries(SHAPES)) {
      const text = marked(content(unit));
      for (const [state, set] of states(make(text))) {
        const row = make(text);
        const began = performance.now();
        const { d, real, said } = drawn(row, set);
        if (state.startsWith('a find')) assert.equal(d.v.find.now?.row, row.id, `${shape}: the find stands in the row`);
        say(
          `${what} | ${shape} | ${state}: ${real} calls, said ${said}, ${(performance.now() - began).toFixed(0)} ms`
        );
        const bound = set && state !== BEFORE ? ANY : FIRST;
        assert.ok(
          real <= bound,
          `${shape}, ${state}: ${real} calls, over ${bound}`
        );
        assert.ok(
          said + SLACK >= real,
          `${shape}, ${state}: ${real} calls, and the row said ${said}`
        );
      }
      // (c) What a find, a copy and a quote read: the content, whole.
      const row = make(text);
      const read = rowTexts(row, {
        key: 'k',
        cwd: '/w',
        home: '/home/u',
      }).texts.find(t => t.name === named);
      const want = text.replace(/\x1b\[[0-9;]*m/g, '');
      assert.ok(
        read.text.includes(want.split('\n')[0]),
        `${shape}: the first line is read whole`
      );
      assert.ok(
        read.text.includes(want.split('\n').at(-1)),
        `${shape}: and the last`
      );
    }
  });
}

test('23P1 (a) (d): the sizes between: 1 to 100 lines of 50 to 4,000 characters, as a Write, an Edit, a Read unfolded, a fence', () => {
  let most = 0;
  for (const count of [1, 2, 5, 10, 20, 40, 100])
    for (const length of [50, 100, 200, 400, 1000, 2000, 4000])
      for (const what of [
        'a Write of a .json',
        'an Edit of a .min.js, both sides',
        "a Read's result, a .jsonl",
        'a fence with a language (js)',
      ]) {
        const [unit, make] = ROWS[what];
        const row = make(lines(unit, count, length));
        const hand = what.includes('Read');
        // (fold24: the Write and the Edit as they showed by themselves, which is the look
        // "/tools open" now: folded they are one line, and that bounds nothing.)
        const { real, said } = drawn(
          row,
          hand ? v => v.open.set(ids.tool(v.key, row), true) : v => void (v.toolsOpen = true)
        );
        most = Math.max(most, real);
        const bound = hand ? ANY : FIRST;
        assert.ok(real <= bound, `${what}, ${count} x ${length}: ${real} calls, over ${bound}`);
        assert.ok(said + SLACK >= real, `${what}, ${count} x ${length}: ${real} calls, said ${said}`);
      }
  say(`the sizes between: the costliest drawing ${most} calls`);
});

test('23P1 (c): a line drawn plain is the whole line, one piece, behind its number and its sign', () => {
  const long = fill(
    JSON.stringify({ name: 'a\tb', list: [1, 2, 3], on: true }),
    30000
  );
  // (fold24: the Write and the Edit are unfolded by hand, as the file that was read
  // below: neither shows its lines by itself any more.)
  const byHand = row => drawn(row, v => v.open.set(ids.tool(v.key, row), true));
  // A Write: the sign "+" and the number 1 before the line, tabs as two blanks as ever.
  const write = byHand(ROWS['a Write of a .json'][1](long));
  let said = texts(write.calls);
  let at = said.findIndex(([text]) => text === long.replace(/\t/g, '  '));
  assert.ok(at >= 2, 'the line is one piece');
  assert.deepEqual(
    said.slice(at - 2, at + 1).map(([text]) => text),
    ['1', '+', long.replace(/\t/g, '  ')]
  );
  assert.equal(said[at][1], false, 'in no colour');
  // An Edit: the old line under "−", the new under "+", each whole, each with its number.
  const edit = byHand(ROWS['an Edit of a .min.js, both sides'][1](long));
  said = texts(edit.calls).map(([text]) => text);
  at = said.indexOf(long.replace(/\t/g, '  '));
  assert.deepEqual(said.slice(at - 2, at + 4), [
    '1',
    '−',
    said[at],
    '1',
    '+',
    said[at],
  ]);
  // A file that was read, unfolded: every line behind its number, in order.
  const body = lines(JSONL, 40, 2000);
  const row = ROWS["a Read's result, a .jsonl"][1](body);
  const read = drawn(row, v => v.open.set(ids.tool(v.key, row), true));
  said = texts(read.calls).map(([text]) => text);
  at = said.indexOf(body.split('\n')[0]);
  assert.ok(at >= 1);
  assert.deepEqual(
    said.slice(at - 1, at - 1 + 80),
    body.split('\n').flatMap((line, i) => [String(i + 1), line])
  );
  // A fence: its lines, and Copy takes the whole of it.
  const fenced = lines(JS, 40, 2000);
  const answer = drawn(ROWS['a fence with a language (js)'][1](fenced));
  said = texts(answer.calls).map(([text]) => text);
  at = said.indexOf(fenced.split('\n')[0]);
  assert.deepEqual(said.slice(at, at + 40), fenced.split('\n'));
  answer.d.clickOn(`${ids.md(answer.d.v.key, { id: 'mm' }, 1)}:copy`);
  assert.equal(answer.d.cx.clipboard, fenced);
});

test('23P1 (c): a block that is paged shows the page plain, each line whole; the lines before keep their place', () => {
  const body = lines(JS, 300, 600);
  const row = ROWS["a Read's result, a .jsonl"][1](body);
  const all = body.split('\n');
  for (const pages of [1, 2, 3]) {
    const { calls } = drawn(row, v => {
      v.open.set(ids.tool(v.key, row), true);
      v.open.set(ids.all(ids.tool(v.key, row)), pages);
    });
    const said = texts(calls).map(([text]) => text);
    const from = pages > 1 ? CAPS.code + (pages - 1) * CAPS.page : 0;
    const to = Math.min(all.length, CAPS.code + pages * CAPS.page);
    const at = said.indexOf(all[from]);
    assert.deepEqual(
      said.slice(at - 1, at - 1 + 2 * (to - from)),
      all.slice(from, to).flatMap((line, i) => [String(from + i + 1), line]),
      `${pages} pages: lines ${from + 1} to ${to}`
    );
  }
});

test("23P1: the colourer is not given a text it would take a view's time to read; a shorter one it is", () => {
  // One string of 500 KB is three pieces: cheap to draw, 400 ms to read. Drawn plain.
  const long = `"${fill('ab ', 500000)}"`;
  let { calls } = drawn(ROWS['a fence with a language (js)'][1](long));
  let piece = texts(calls).find(([text]) => text === long);
  assert.deepEqual(
    piece,
    [long, false],
    'the line is there, whole, and nothing coloured it'
  );
  // One of 10 KB is read, and is a string.
  const short = `"${fill('ab ', 10000)}"`;
  ({ calls } = drawn(ROWS['a fence with a language (js)'][1](short)));
  piece = texts(calls).find(([text]) => text === short);
  assert.deepEqual(piece, [short, true]);
  // A language that is not read letter by letter has no such limit: a diff keeps its colours.
  const diff = Array.from(
    { length: 40 },
    (_, i) => `${i % 2 ? '+' : '-'}${fill('word ', 1000)}`
  ).join('\n');
  ({ calls } = drawn({
    id: 'mm',
    kind: 'text',
    rev: 1,
    text: `\`\`\`diff\n${diff}\n\`\`\`\n`,
  }));
  assert.equal(
    texts(calls).filter(
      ([text, coloured]) => coloured && /^[-+]word/.test(text)
    ).length,
    40
  );
});

test('23P1: lines of a few hundred characters keep their colours, alone and among others, and are paid for', () => {
  // One line of 500 characters, alone in its block.
  const one = fill(JS, 500);
  let got = drawn(ROWS['a fence with a language (js)'][1](one));
  let coloured = texts(got.calls).filter(([, c]) => c).length;
  assert.ok(coloured > 60, `${coloured} coloured pieces`);
  assert.ok(
    got.said + SLACK >= got.real && got.said > CAPS.codeLine * 4,
    `said ${got.said} for ${got.real}`
  );
  // Twenty usual lines with two of 300 characters among them.
  const usual = Array.from({ length: 20 }, (_, i) =>
    i % 9 === 4
      ? fill(JS, 300)
      : `  const value${i} = compute(${i}, "text"); // line ${i}`
  ).join('\n');
  got = drawn(ROWS['a fence with a language (js)'][1](usual));
  coloured = texts(got.calls).filter(([, c]) => c).length;
  assert.ok(coloured > 150, `${coloured} coloured pieces`);
  assert.ok(got.said + SLACK >= got.real, `said ${got.said} for ${got.real}`);
  // One line of 2,000 characters (where a Read cuts a line): 2,600 calls, in colour. An
  // unfolded Read of one of 8 KB had the two sums of its row for it, 11,485 calls for one
  // line: no block's lines cost more than CAPS.overLines over their charge.
  got = drawn(ROWS['a fence with a language (js)'][1](fill(JS, 2000)));
  assert.ok(texts(got.calls).filter(([, c]) => c).length > 300);
  assert.ok(got.real <= FIRST && got.said + SLACK >= got.real, `said ${got.said} for ${got.real}`);
  for (const [name, text] of [
    ['a Read of one line of 8 KB', fill(JSONL, 8000)],
    ['a Read of forty lines of 2,000', lines(JSONL, 40, 2000)],
  ]) {
    const row = ROWS["a Read's result, a .jsonl"][1](text);
    got = drawn(row, v => v.open.set(ids.tool(v.key, row), true));
    assert.equal(texts(got.calls).filter(([text, c]) => c && text.length > 1).length, 0, name);
    assert.ok(got.real < 1000, `${name}: ${got.real} calls`);
  }
});

test('23P1: a text figure with a line of very many runs is drawn as its words, and says what it cost', () => {
  const marks = fill('{warn:disk} {ok:fine} and ', 30000);
  const figure = text => ({
    id: 'mm',
    kind: 'text',
    rev: 1,
    text: `\`\`\`figure\n${text}\n\`\`\`\n`,
  });
  const { real, said, calls } = drawn(figure(`{strong:Disks}\n${marks}\nend`));
  assert.ok(real <= FIRST, `${real} calls`);
  assert.ok(said + SLACK >= real);
  const words = marks.replace(/\{[a-z]+:([^{}]*)\}/g, '$1');
  assert.deepEqual(
    texts(calls)
      .filter(([text]) => text === 'Disks' || text === words || text === 'end')
      .map(([text]) => text),
    ['Disks', words, 'end']
  );
  // A usual figure keeps its tones.
  const usual = drawn(
    figure('{strong:Disks}\n/dev/a {ok:fine}\n/dev/b {warn:full}')
  );
  assert.equal(texts(usual.calls).filter(([, c]) => c).length, 3);
});

test('23P1: "Background work" draws an agent whose steps wrote such files: every frame of the sheet under 6,000 calls', () => {
  // (The sheet is drawn with every frame of the pane: test/rows5b-sheet.test.mjs.)
  const step = (name, row) => ({ ...row, id: `tool:${name}`, toolId: name, parent: 'ag' });
  for (const [shape, content] of Object.entries(SHAPES)) {
    const { d } = watching(drive, conversation, [
      step('w', ROWS['a Write of a .json'][1](content(JSONL))),
      step('e', ROWS['an Edit of a .min.js, both sides'][1](content(JS))),
      step('r', ROWS["a Read's result, a .jsonl"][1](content(JSONL))),
    ]);
    const count = () => {
      const from = globalThis.__kit.calls.length;
      sheetView(d.v, d.v.t);
      return globalThis.__kit.calls.splice(from).length;
    };
    let most = count();
    const file = `${d.v.key}-tool-tool:r`;
    d.v.open.set(file, true);
    most = Math.max(most, count());
    for (const pages of [1, 2, 3]) {
      d.v.open.set(`${file}:all`, pages);
      most = Math.max(most, count());
    }
    say(`the sheet | ${shape}: the costliest drawing ${most} calls`);
    assert.ok(most < 6000, `${shape}: ${most} calls for a drawing of the sheet`);
  }
});

// -- the pane's own frames ------------------------------------------------------------------------

holdClock();

// A pane whose newest rows are `rows`, with the kit's part played: a frame that made more
// than `limit` calls is ended from outside (test/rows5b-cut.test.mjs). A minute of it:
// what each frame cost, and how many were ended.
async function minute(rows, limit) {
  const kit = globalThis.__kit; // (the driver's own: test/drive.mjs)
  kit.calls.length = 0;
  farSide();
  const { v, cx } = await realPane();
  v.session.state.items.push(
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `a${i}`,
      kind: 'text',
      rev: 1,
      text: `answer ${i}`,
    })),
    ...rows
  );
  const costs = [];
  const frames = [];
  let cut = 0;
  let seen = -1;
  for (let n = 0; n < 3000; n += 1) {
    if (cx.notified !== seen) {
      seen = cx.notified;
      const from = kit.calls.length;
      const end = v.rows.end;
      v.rows.end = function (...a) {
        if (kit.calls.length - from > limit)
          throw new Error('ended from outside');
        return end.apply(this, a);
      };
      try {
        cx.frame(v);
      } catch (e) {
        if (!/ended from outside/.test(String(e))) throw e;
        cut += 1;
      }
      v.rows.end = end;
      costs.push(kit.calls.length - from);
      frames.push(kit.calls.slice(from));
      kit.calls.length = 0;
    }
    cx.elapse(20);
  }
  const views = v.rows.views.size;
  v.session.close();
  kit.calls.length = 0;
  return { costs, frames, cut, views, rest: cx.notified === seen };
}

test('23P1: a pane whose newest row has long coloured lines draws: every frame ends, none near what the kit ends', async () => {
  const cases = {
    'a Write of one line of 30 KB': [
      ROWS['a Write of a .json'][1](fill(JSONL, 30000)),
    ],
    'an Edit of 30 KB each side': [
      ROWS['an Edit of a .min.js, both sides'][1](fill(JS, 30000)),
    ],
    'a fence of 40 lines of 2,000': [
      ROWS['a fence with a language (js)'][1](lines(JS, 40, 2000)),
    ],
    'a fence of one line of 500 KB': [
      ROWS['a fence with a language (js)'][1](fill(JS, 500000)),
    ],
    'six such rows at once': Array.from({ length: 6 }, (_, i) => ({
      ...ROWS['a fence with a language (js)'][1](lines(JS, 40, 2000)),
      id: `m${i}`,
    })),
  };
  for (const [name, rows] of Object.entries(cases)) {
    const { costs, cut, views, rest } = await minute(rows, 37000);
    say(
      `${name}: ${costs.length} frames, the costliest ${Math.max(...costs)} calls, ${cut} ended from outside`
    );
    assert.equal(cut, 0, `${name}: ${cut} frames ended from outside`);
    assert.ok(
      Math.max(...costs) <= ANY,
      `${name}: a frame of ${Math.max(...costs)} calls`
    );
    assert.equal(views, 6 + rows.length, `${name}: every row has its view`);
    assert.ok(rest, `${name}: and the pane is at rest`);
  }
});

test('23P1: the rows one frame of the pane draws itself share what the colourer is given', async () => {
  // Three answers, each one string of 10 KB: three pieces a row, cheap by any count of
  // calls, 30 ms of reading together. One frame colours one; each has its colours at rest.
  const long = i => `"${fill(`s${i} `, 10000)}"`;
  const rows = [0, 1, 2].map(i => ({
    id: `m${i}`,
    kind: 'text',
    rev: 1,
    text: `\`\`\`js\n${long(i)}\n\`\`\`\n`,
  }));
  const { frames, cut, views } = await minute(rows, 37000);
  assert.equal(cut, 0);
  assert.equal(views, 9);
  for (const calls of frames) {
    const read = texts(calls).filter(
      ([text, coloured]) => coloured && text.length > 10000
    );
    assert.ok(
      read.length <= 1,
      `a frame coloured ${read.length} lines of 10 KB`
    );
  }
});

// -- (e) ordinary code -----------------------------------------------------------------------------

// A drawing with the two new rules lifted is what it was before them: lines paid as lines
// alone, every block coloured.
function lifted(f) {
  const kept = { linePieces: CAPS.linePieces, colourChars: CAPS.colourChars, overLines: CAPS.overLines };
  CAPS.linePieces = Infinity;
  CAPS.colourChars = Infinity;
  CAPS.overLines = Infinity;
  try {
    return f();
  } finally {
    Object.assign(CAPS, kept);
  }
}

// A row in the four ways the recordings' rows are looked at: by itself, unfolded, and
// every block paged once and three times.
function ways(row) {
  const open = (v, pages) => {
    const walk = (r, depth) => {
      const { texts: all, nested } = rowTexts(r, {
        key: v.key,
        cwd: v.cwd,
        home: v.home,
        depth,
      });
      for (const text of all) {
        for (const id of text.open ?? []) v.open.set(id, true);
        if (text.more && pages) v.open.set(text.more.id, pages);
      }
      if (nested) {
        v.open.set(nested.open, true);
        for (const kid of nested.rows) walk(kid, depth + 1);
      }
    };
    walk(row, 0);
  };
  return [
    ['by itself', null],
    ['unfolded', v => open(v, 0)],
    ['paged', v => open(v, 1)],
    ['paged three times', v => open(v, 3)],
  ];
}

test('23P1 (e): every row of the recordings is drawn as it was: the same calls, the same cost said', () => {
  let rows = 0;
  let drawings = 0;
  for (const file of fs.readdirSync(new URL('../fixtures/', import.meta.url))) {
    if (!file.endsWith('.jsonl')) continue;
    const state = createState();
    applyLines(
      state,
      fs.readFileSync(new URL(`../fixtures/${file}`, import.meta.url), 'utf8')
    );
    for (const row of state.items) {
      rows += 1;
      for (const [way, set] of ways(row)) {
        const d = drive([...conversation(3), row]);
        set?.(d.v);
        d.draw();
        d.run(500);
        const view = d.v.rows.views.get(row);
        const now = view ? { calls: digest(callsOf(d, row)), said: view.cost } : null;
        d.v.session.close();
        if (!now) continue;
        const was = lifted(() => {
          const { calls, said } = drawn(row, set);
          return { calls: digest(calls), said, real: calls.length };
        });
        drawings += 1;
        // (A row the old rule drew past what a row may cost is the one this is about.)
        if (was.real > ANY) continue;
        assert.equal(
          now.said,
          was.said,
          `${file} ${row.id}, ${way}: says another cost`
        );
        assert.ok(
          now.calls === was.calls,
          `${file} ${row.id}, ${way}: drawn otherwise`
        );
      }
    }
  }
  say(`${rows} rows of the recordings, ${drawings} drawings`);
  assert.ok(
    rows > 300 && drawings > 1000,
    `${rows} rows, ${drawings} drawings`
  );
});

test('23P1 (e): the heavy rows of usual code are drawn as they were: files read, edits, answers of many blocks, an agent of edits', () => {
  // (The mod's own source as well: real lines, as a Read and as an Edit show them.)
  const source = fs.readFileSync(
    new URL('../mod/highlight.js', import.meta.url),
    'utf8'
  );
  const real = source.split('\n').slice(200, 520);
  const made = {
    'a file of 400 lines': () => heavyRead('r'),
    'an edit of 60 lines': () => heavyEdit('e'),
    'an edit of 400 lines': () => heavyEdit('e4', {}, 400),
    'an answer of eight blocks': () => answer('big'),
    'an answer of thirty blocks': () => answer('more', 30, 60),
    'an agent of fifteen edits': () => editor('ag'),
    "the mod's own source, read": () =>
      tool(
        'Read',
        { file_path: '/w/mod/highlight.js' },
        {
          type: 'text',
          file: {
            filePath: '/w/mod/highlight.js',
            content: real.join('\n'),
            numLines: 320,
            startLine: 201,
            totalLines: 445,
          },
        },
        'file'
      ),
    "the mod's own source, edited": () =>
      tool(
        'Edit',
        { file_path: '/w/mod/highlight.js', old_string: 'a', new_string: 'b' },
        {
          filePath: '/w/mod/highlight.js',
          structuredPatch: [
            {
              oldStart: 201,
              newStart: 201,
              oldLines: 160,
              newLines: 160,
              lines: real.map((l, k) =>
                k % 4 === 0 ? `-${l}` : k % 4 === 1 ? `+${l}` : ` ${l}`
              ),
            },
          ],
        }
      ),
    "the mod's own source, in an answer": () => ({
      id: 'src',
      kind: 'text',
      rev: 1,
      text: `\`\`\`js\n${real.join('\n')}\n\`\`\`\n`,
    }),
  };
  for (const [name, make] of Object.entries(made)) {
    for (const [way, set] of ways(make())) {
      const now = drawn(make(), set);
      const was = lifted(() => drawn(make(), set));
      // (Thirty blocks each paged by hand keep the lines each shows folded, whatever the
      // row has left: test/rows5b-budget.test.mjs. Past what a row may cost, colours go.)
      if (was.real > ANY) continue;
      say(`${name}, ${way}: ${now.real} calls, said ${now.said}`);
      assert.equal(now.said, was.said, `${name}, ${way}: says another cost`);
      assert.ok(
        digest(now.calls) === digest(was.calls),
        `${name}, ${way}: drawn otherwise`
      );
      assert.ok(
        texts(now.calls).some(([, c]) => c) || !['unfolded', 'paged'].includes(way),
        `${name}, ${way}: in colour`
      );
    }
  }
});

// -- a card ----------------------------------------------------------------------------------------

test("23P1: a card's code and diff: a frame of the pane with the card open on the same contents stays under what a frame takes", async () => {
  const kit = globalThis.__kit; // (the driver's own: test/drive.mjs)
  kit.calls.length = 0;
  const requests = {
    Write: text => ({ file_path: '/w/a.json', content: text }),
    Edit: text => ({
      file_path: '/w/a.min.js',
      old_string: text,
      new_string: `${text}x`,
    }),
    Bash: text => ({
      command: `echo '${text}' > a.json`,
      description: 'Write it',
    }),
  };
  for (const [name, input] of Object.entries(requests)) {
    for (const [shape, content] of Object.entries(SHAPES)) {
      farSide();
      const { v, cx } = await realPane({
        fixture: 'permission.jsonl',
        until: 86,
      });
      const ask = v.session.state.asks[0];
      Object.assign(ask.request, {
        tool_name: name,
        display_name: name,
        input: input(content(JSONL)),
      });
      const box = `${v.key}-ask-${ask.id}:all`;
      let most = 0;
      for (const pages of [false, 1, 2, 3, 40]) {
        if (pages) v.open.set(box, pages);
        for (let n = 0; n < 3; n += 1) {
          kit.calls.length = 0;
          cx.frame(v);
          most = Math.max(most, kit.calls.length);
          cx.elapse(20);
        }
      }
      say(`a card of ${name} | ${shape}: the costliest frame ${most} calls`);
      assert.ok(
        most <= ANY,
        `a card of ${name}, ${shape}: a frame of ${most} calls`
      );
      v.session.close();
    }
  }
  kit.calls.length = 0;
});
