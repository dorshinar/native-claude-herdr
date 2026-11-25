// tools/test.sh node test/list26-moved.test.mjs
// 26H7. A pick he moved to was kept by its place in the list. The rows of a list change
// under one text: Claude Code's list of commands arrives, the reading of its program
// does, a search for files answers. He moved to /workflows, the list arrived, and the
// highlight stood on /mobile, which Enter then ran. Now the pick is the ROW (input.js
// `Picks`): a command by its name, a file or an earlier prompt by its text; where the
// row is gone the list picks as if he had moved to none.
// And beside it, found by the walk: a pick outlived its list. He moved to a row, typed
// a blank behind his word (no list) and took it off again: the old pick was back. A
// list that opens anew picks by itself; Enter's own line break is no such opening.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KEYS, pane, seen } from './stubs/list26.mjs';

const { Picks } = await import('../mod/input.js');

test('`Picks`: a pick he moved to is the row, wherever it stands when the list is asked again', () => {
  const picks = new Picks(8);
  const row = name => ({ name });
  const at = (items, first = 0) => ({
    id: 'a',
    items,
    ...picks.at('a', items, first),
  });
  const list = ['a', 'b', 'c', 'd'].map(row);
  picks.move(at(list), 1);
  picks.move(at(list), 1);
  assert.equal(at(list).pick, 2);
  // Rows come in above it, and go.
  assert.equal(at(['x', 'y', 'a', 'b', 'c', 'd'].map(row)).pick, 4);
  assert.equal(at(['c', 'd'].map(row)).pick, 0);
  // (The window follows it.)
  const long = [...Array.from({ length: 20 }, (_, i) => `x${i}`), 'c'].map(row);
  assert.deepEqual(picks.at('a', long, 0), { pick: 20, top: 13 });
  // The row is gone: the list's own pick, the first row or none.
  assert.equal(at(['a', 'b', 'd'].map(row)).pick, 0);
  assert.equal(at(['a', 'b', 'd'].map(row), -1).pick, -1);
  // …and it is his again when it is back.
  assert.equal(at(['a', 'c'].map(row)).pick, 1);
  // Files and earlier prompts are their own text; of two rows that read the same,
  // the one he stands on.
  const texts = new Picks(8);
  const of = items => ({ id: 'f', items, ...texts.at('f', items, 0) });
  const same = ['one', 'two', 'two', 'three'];
  texts.move(of(same), 1);
  texts.move(of(same), 1);
  assert.equal(of(same).pick, 2);
  texts.move(of(same), 1);
  assert.equal(of(same).pick, 3);
  assert.equal(of(['zero', 'one', 'two', 'three']).pick, 3);
});

test('he moves to the last row of "/", Claude Code\'s list arrives: the highlight is on the same command, in sight, and Enter runs it', async t => {
  const m = await pane(t, { init: true, scan: true });
  m.type('/');
  KEYS.up(m);
  const his = seen(m).high;
  assert.equal(his.name, 'workflows');
  m.arrive('list');
  const now = seen(m);
  assert.notEqual(now.count, his.at + 1, 'the list is another now');
  assert.equal(now.high?.name, 'workflows');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['terminal', 'workflows']]);
});

test('…and the reading of the program: "/re", two rows down, the program\'s rows come in', async t => {
  const m = await pane(t, { init: true, list: true });
  m.type('/re');
  KEYS.down(m);
  KEYS.down(m);
  const his = seen(m).high.name;
  const before = seen(m).listed;
  m.arrive('scan');
  assert.notDeepEqual(seen(m).listed, before);
  assert.equal(seen(m).high?.name, his);
  // (One row on from there, not from where the place would be.)
  KEYS.down(m);
  const listed = seen(m).listed;
  assert.equal(seen(m).high.name, listed[listed.indexOf(his) + 1]);
});

test("his row is no row any more (the program's /doctor once Claude Code's start names it): the list picks as it does by itself, here no row, and Enter does what his word says", async t => {
  const m = await pane(t, { scan: true });
  m.type('/doctor');
  KEYS.down(m);
  KEYS.up(m);
  assert.equal(seen(m).high.name, 'doctor');
  // (The program gates /doctor's row by a function the scan cannot run: "terminal?".)
  assert.equal(seen(m).high.source, 'terminal?');
  m.arrive('init');
  const now = seen(m);
  assert.deepEqual(now.listed, ['skill-doctor']);
  assert.equal(now.high, null);
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['claude', 'doctor']]);
});

test('found by the walk: a row he moved to, a blank typed behind the word and taken off: the list is new and picks by itself', async t => {
  const m = await pane(t, { init: true, list: true, scan: true });
  m.type('/re');
  KEYS.down(m);
  KEYS.down(m);
  assert.equal(seen(m).high.at, 2);
  m.type(' ');
  assert.equal(seen(m).drawn, false);
  KEYS.back(m);
  assert.equal(m.c.text(), '/re');
  assert.equal(seen(m).high.at, 0);
});

test("…and Enter's own line break is no new list: Enter takes the row he moved to", async t => {
  const m = await pane(t, { init: true, list: true, scan: true });
  m.type('/sta');
  const first = seen(m).high.name;
  KEYS.down(m);
  const his = seen(m).high.name;
  assert.notEqual(his, first);
  await KEYS.enter(m);
  assert.equal(m.did().at(-1)?.[1], his);
});

test('the "@" list by the same rules: a file he moved to stays picked when the list changes, and a list that opens anew picks its first row', async t => {
  const files = ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js'];
  const m = await pane(t, { init: true });
  const c = m.c;
  // (The list as a search for files left it: `searchFiles`.)
  const listed = items => {
    c.fileLists.set(c.fileKey, items);
    c.fileItems = items;
  };
  m.type('see @src');
  listed(files);
  assert.equal(c.menu().kind, 'file');
  KEYS.down(m);
  KEYS.down(m);
  assert.equal(c.menu().items[c.menu().pick], 'src/c.js');
  // Another answer for the same word: a file more, above his.
  listed(['src/0.js', ...files]);
  assert.equal(c.menu().items[c.menu().pick], 'src/c.js');
  // A blank behind the word and off again: the list is new.
  m.type(' ');
  assert.equal(c.menu(), null);
  KEYS.back(m);
  assert.equal(c.menu().kind, 'file');
  assert.equal(c.menu().pick, 0);
});
