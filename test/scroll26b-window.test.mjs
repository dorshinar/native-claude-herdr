// tools/test.sh node test/scroll26b-window.test.mjs
// 26C2: the window's account (the head of mod/scroll.js) and the class beside it.
//   - `floor` said "none" by 0, and row 0 is a row: a find at the conversation's FIRST
//     row was not `kept`, so with the end in view the window went with the end again
//     and the view after it, away from the row the bar stood on;
//   - `skip` had a second writer (`keyRow`, by the frame's `until`), which changed it
//     0 times in 61,399 frames of the two walks: `fit` counts by the frame's own walk
//     (`heldFrom`), which holds what stands behind a run's line and what shows nothing;
//   - `rows()` wrote `start` and `limit`: the pane follows the end right after it
//     (main.js `sticky`), and the next `window()` says both.
// Held here: the first row; and the class's own fields against a list: each field of the
// window is in the account, and its writers are these methods and no other file's.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';

const { Scroll } = await import('../mod/scroll.js');
const { recentRows } = await import('../mod/transcript.js');

test('26C2: a find at the conversation’s first row is kept: rows that come do not take the view from it', async () => {
  // Three rows, all in view, Claude at work: the find goes by its own window.
  const d = drive(conversation(3, { words: { 0: 'the needle is first' } }));
  d.state.run.state = 'running';
  d.run(2000);
  assert.equal(d.atEnd(), true, 'the end is in view');
  await d.command('find:needle');
  d.run(1500);
  assert.equal(d.first(), 'u0');
  assert.equal(d.v.pos.kept, true, 'the find keeps the window');
  for (let n = 0; n < 12; n += 1) {
    d.news(
      conversation(1, { tag: `n${n}-`, every: 99 }).map(row => ({
        ...row,
        kind: 'text',
      }))
    );
    d.run(300);
    assert.equal(
      d.first(),
      'u0',
      `after ${n + 1} rows more the row found is at the top edge`
    );
  }
  void d.v.close(d.cx);
});

test('26C2: the first row is a row: a find’s window and a run folded from a later page of it are kept there too', () => {
  for (const [what, act] of [
    ['a find', s => s.holdAt(0, 5)],
    [
      'a run folded by the line over the page’s first row',
      s => s.put(0, 'line'),
    ],
  ]) {
    const s = new Scroll();
    s.window(30);
    assert.equal(s.kept, false);
    act(s);
    assert.equal(s.kept, true, what);
    assert.equal(s.floor, 0, what);
    // Following the end lets go of it.
    s.follow();
    assert.deepEqual([s.kept, s.floor], [false, null], what);
  }
  // None is none: nothing is kept at a window that only begins at the first row.
  const s = new Scroll();
  s.window(30);
  s.leave();
  s.start = 0;
  s.fit();
  assert.deepEqual([s.kept, s.floor], [false, null]);
  // A find's window at the first row is the find's: Ctrl+O leaves it while he reads
  // that row, and puts it around any other.
  s.holdAt(0, 5);
  s.release();
  assert.deepEqual([s.kept, s.floor], [false, null], 'the bar closed');
});

// -- the class's own fields ---------------------------------------------------------------------

const source = fs.readFileSync(
  new URL('../mod/scroll.js', import.meta.url),
  'utf8'
);

// The methods of the class, each with its text.
function methods() {
  const body = source.slice(source.indexOf('export class Scroll {'));
  const out = new Map();
  const head = /^ {2}(?:get |set )?([A-Za-z]+)\([^)]*\) \{$/gm;
  const found = [...body.matchAll(head)];
  found.forEach((m, i) => {
    const end = i + 1 < found.length ? found[i + 1].index : body.length;
    const name = m[0].trimStart().startsWith('get ') ? `get ${m[1]}` : m[1];
    out.set(name, (out.get(name) ?? '') + body.slice(m.index, end));
  });
  return out;
}

// Which methods write a field: `this.x = …`, `this.x += …`.
const writers = field =>
  [...methods()]
    .filter(([, text]) =>
      new RegExp(`this\\.${field} (?:[-+*]?=)(?!=)`).test(text)
    )
    .map(([name]) => name)
    .sort();

// The window's fields, as the head of mod/scroll.js names them, and who writes each.
const WINDOW_FIELDS = {
  start: [
    'around',
    'constructor',
    'fit',
    'follow',
    'hold',
    'holdAt',
    'put',
    'turn',
    'window',
  ],
  limit: [
    'around',
    'constructor',
    'follow',
    'hold',
    'holdAt',
    'put',
    'turn',
    'window',
  ],
  tail: ['constructor', 'rows'],
  more: ['constructor', 'follow', 'put', 'rows', 'turn'],
  // (Worked out, never kept: `fit`. None with the end: `follow`.)
  skip: ['constructor', 'fit', 'follow'],
  floor: ['constructor', 'fit', 'follow', 'holdAt', 'put', 'release'],
};
// Every other field of the class: said where the constructor makes it.
const OTHER_FIELDS = [
  'room',
  'extra',
  'following',
  'pinned',
  'resting',
  'sizedAt',
  'grabbed',
  'top',
  'viewH',
  'total',
  'sent',
  'stretch',
  'trail',
  'scale',
  'keyId',
  'walk',
  'bring',
  'into',
  'spot',
  'under',
  'fixes',
  'known',
  'userIds',
  'before',
  'cut',
  'asDrawn',
  'rowOf',
  'names',
  'marks',
  'wantEnd',
  'moves',
  'at',
  'heights',
  'keys',
  'sizes',
  'sizing',
  'count',
  'drawn',
  'settleDue',
  'settleArmed',
  'settling',
];

test('26C2: every field of the class is on the list, and the window’s are the account’s', () => {
  assert.deepEqual(Object.keys(new Scroll()), [
    ...Object.keys(WINDOW_FIELDS),
    ...OTHER_FIELDS,
  ]);
  // The account: the lines of the file's head that name a field of the window.
  const head = source.slice(0, source.indexOf('export const WINDOW'));
  const named = [...head.matchAll(/^\/\/ {3}([a-z]+) {2,}\S/gm)].map(m => m[1]);
  assert.deepEqual(named, Object.keys(WINDOW_FIELDS));
  // No field is made after the constructor.
  const made = new Set(
    [...source.matchAll(/this\.([A-Za-z]+) (?:[-+*]?=)(?!=)/g)].map(m => m[1])
  );
  assert.deepEqual(
    [...made].sort(),
    [...Object.keys(WINDOW_FIELDS), ...OTHER_FIELDS].sort()
  );
});

for (const [field, who] of Object.entries(WINDOW_FIELDS))
  test(`26C2: \`${field}\` is written by ${who.join(', ')} and by nothing else`, () => {
    assert.deepEqual(writers(field), who);
  });

test('26C2: no other file of the mod writes a field of the class', () => {
  const dir = new URL('../mod/', import.meta.url);
  const fields = [...Object.keys(WINDOW_FIELDS), ...OTHER_FIELDS].join('|');
  // `pos.x = …`, `pos.x += …`, and what changes a list or a map in place.
  const write = new RegExp(
    `\\bpos\\.(${fields})(?: (?:[-+*]?=)(?!=)|\\.(?:push|pop|shift|splice|set|delete|clear|length = )\\b)`
  );
  const found = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.js') || name === 'scroll.js') continue;
    const lines = fs.readFileSync(new URL(name, dir), 'utf8').split('\n');
    lines.forEach((line, n) => {
      if (write.test(line)) found.push(`${name}:${n + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, []);
});

test('26C2: a frame says nothing of where the window ends: the count the window is moved by holds what stands behind a line and what shows nothing', () => {
  const d = drive(conversation(3));
  const view = recentRows(d.v, d.state.items, { limit: 40, budget: Infinity });
  globalThis.__kit.calls.length = 0;
  assert.equal('until' in view, false);
  void d.v.close(d.cx);
});
