// tools/test.sh node test/list26-rank.test.mjs
// 26H5. A command is in the "/" list by its own name or by another name of it ("reset"
// and "new" for /clear, "quit" for /exit). The two stood as equals, and the row showed
// its own name alone: "/res" listed /clear before /restart and /resume and Enter ran
// it; "/q" ran /exit. A row was there, and was run, by a name nobody saw.
// What holds now:
//   - a row that is there for another name shows it: "/clear (reset)";
//   - the order (input.js `matches`): a name typed whole (its own, then another name);
//     then the rows he reads his word in, at the start of the name they are listed
//     under, then at the start of a word of it; only then the rows that another name
//     alone puts there; last, the word somewhere inside. So "/res" is /restart,
//     "/q" is /quote, and "/rese" is /deep-research before /clear;
//   - DECIDED, by the person: where the first row is one that only another name puts
//     there (nothing else begins with his word: "/qui", "/sett"), it is the list's pick
//     like any first row: highlighted, the name shown, Enter runs it and Tab completes
//     it, as "/ex" and "/conf" do. With no pick, Enter would say "/qui" to the model
//     as words and Tab keep "/qui": the list would hold the one row he is typing and
//     hand him neither key for it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KEYS, pane, seen } from './stubs/list26.mjs';
import { logged } from './stubs/pane.mjs';

const input = await import('../mod/input.js');

const ALL = { init: true, list: true, scan: true };
// The rows in sight as they read: "clear (reset)".
const rows = m =>
  seen(m).rows.map(row =>
    row.other ? `${row.name} (${row.other})` : row.name
  );

test('"/res": /restart and /resume first, /clear behind them and it says "(reset)"; Enter runs /restart', async t => {
  const m = await pane(t, ALL);
  m.type('/res');
  assert.deepEqual(rows(m).slice(0, 4), [
    'restart',
    'resume',
    'deep-research',
    'clear (reset)',
  ]);
  assert.equal(seen(m).high.name, 'restart');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['pane', 'restart']]);
});

test('"/q": /quote first, /exit behind it and it says "(quit)"; Enter runs /quote', async t => {
  const m = await pane(t, ALL);
  m.type('/q');
  assert.deepEqual(rows(m).slice(0, 2), ['quote', 'exit (quit)']);
  assert.equal(seen(m).high.name, 'quote');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['pane', 'quote']]);
});

test('"/rese": /deep-research, which has the word in its own name, before /clear (reset); "/n": /release-notes before /clear (new)', async t => {
  const m = await pane(t, ALL);
  m.type('/rese');
  assert.deepEqual(rows(m), ['deep-research', 'clear (reset)']);
  assert.equal(seen(m).high.name, 'deep-research');
  m.put('/n');
  assert.deepEqual(rows(m).slice(0, 3), [
    'release-notes',
    'clear (new)',
    'rename (name)',
  ]);
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['pane', 'release-notes']]);
});

test('…and a skill of his that begins so is before both: "/n" beside "notes"', async t => {
  const m = await pane(t, { init: true });
  logged(m.v, m.cx, 'c', {
    type: 'system',
    subtype: 'commands_changed',
    commands: [{ name: 'notes', description: 'A skill', argumentHint: '' }],
  });
  m.type('/n');
  assert.deepEqual(rows(m).slice(0, 4), [
    'notes',
    'release-notes',
    'clear (new)',
    'rename (name)',
  ]);
  assert.equal(seen(m).high.name, 'notes');
});

test('every row that only another name puts there says so, and stands behind every row that has the word at the start of its own name or of a word of it', async t => {
  const m = await pane(t, ALL);
  const plain = s => s.replace(/[:_-]/g, '');
  const begun = (name, word) =>
    name
      .split(/[:_-]+/)
      .some((_, i, parts) => plain(parts.slice(i).join('')).startsWith(word));
  for (const word of ['re', 'n', 's', 'c', 'b', 'u', 'p', 'co']) {
    m.put(`/${word}`);
    // (Every row of the list, not the eight in sight: ↓ brings each into sight.)
    const all = [];
    const count = seen(m).count;
    for (let i = 0; i < count; i += 1) {
      KEYS.down(m);
      const s = seen(m);
      all[s.high.at] = s.high;
    }
    assert.equal(all.filter(Boolean).length, count, word);
    let others = 0;
    for (const row of all) {
      const own = begun(row.name, word);
      const inside = plain(row.name).includes(word);
      if (own)
        assert.equal(
          others,
          0,
          `"/${word}": /${row.name} stands behind a row that another name put there`
        );
      else if (row.other && begun(row.other, word)) others += 1;
      // (The word somewhere inside a name, its own or another: the last rows.)
      else
        assert.ok(
          inside || (row.other && plain(row.other).includes(word)),
          `"/${word}": /${row.name} shows no name with the word`
        );
      if (own) assert.equal(row.other, null, `/${row.name}`);
    }
    assert.ok(others > 0, `"/${word}" has a row that another name put there`);
  }
});

test('a row that is there by its own name shows no other: "/cl" is "/clear", "/cle" too', async t => {
  const m = await pane(t, ALL);
  for (const word of ['/cl', '/cle', '/clear', '/ex', '/rew']) {
    m.put(word);
    const first = seen(m).rows[0];
    assert.equal(first.other, null, `${word}: /${first.name}`);
    assert.ok(first.name.startsWith(word.slice(1)), `${word}: /${first.name}`);
  }
});

test('another name typed whole: its row is first and highlighted, it shows the name, and Enter runs the command', async t => {
  for (const [typed, row, did] of [
    ['/reset', 'clear (reset)', ['pane', 'clear']],
    ['/new', 'clear (new)', ['pane', 'clear']],
    ['/quit', 'exit (quit)', ['pane', 'exit']],
    ['/undo', 'rewind (undo)', ['pane', 'rewind']],
    ['/review', 'code-review (review)', null],
  ]) {
    const m = await pane(t, ALL);
    m.type(typed);
    assert.equal(rows(m)[0], row, typed);
    assert.equal(seen(m).high.at, 0, typed);
    await KEYS.enter(m);
    // (/code-review takes arguments: Enter writes its name for them.)
    if (did) assert.deepEqual(m.did(), [did], typed);
    else assert.equal(m.c.text(), '/code-review ', typed);
  }
});

test('decided: where only another name begins with his word, its row is the pick, and says by which: "/qui" highlights "/exit (quit)", Tab writes "/exit ", Enter runs /exit', async t => {
  const m = await pane(t, ALL);
  m.type('/qui');
  assert.deepEqual(rows(m), ['exit (quit)']);
  assert.equal(seen(m).high.name, 'exit');
  // (No letters of another name behind his word in the box.)
  assert.equal(m.c.ghost(m.c.menu()), '');
  KEYS.tab(m);
  assert.equal(m.c.text(), '/exit ');
  m.put('/qui');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['pane', 'exit']]);
});

test('`matches`: `via` is the other name a row is there for, and a row that has the word in its own name goes first', () => {
  const named = (commands, query) =>
    input
      .matches(commands, query)
      .map(c => (c.via ? `${c.name} via ${c.via}` : c.name));
  const review = [{ name: 'code-review', aliases: ['review'] }];
  assert.deepEqual(named(review, 'review'), ['code-review via review']);
  // (A word of its own name begins so: it is there by its own name.)
  assert.deepEqual(named(review, 'rev'), ['code-review']);
  assert.deepEqual(named(review, 'code'), ['code-review']);
  assert.deepEqual(named(review, ''), ['code-review']);
  assert.deepEqual(named(review, 'vie'), ['code-review']);
  assert.deepEqual(named([{ name: 'doctor', aliases: ['doc-x'] }], 'do'), [
    'doctor',
  ]);
  // Its own name before another's other name, whatever the pane's order says…
  assert.deepEqual(
    named(
      [
        { name: 'clear', aliases: ['reset'], order: 1 },
        { name: 'restart', order: 9 },
        { name: 'resume' },
        { name: 'deep-research', order: 9 },
      ],
      'res'
    ),
    ['resume', 'restart', 'deep-research', 'clear via reset']
  );
  // …but another name typed whole is before a name that only begins so,
  assert.deepEqual(
    named(
      [{ name: 'new-feature' }, { name: 'clear', aliases: ['new'] }],
      'new'
    ),
    ['clear via new', 'new-feature']
  );
  // and behind a command called so.
  assert.deepEqual(
    named(
      [{ name: 'clear', aliases: ['new'], order: 1 }, { name: 'new' }],
      'new'
    ),
    ['new', 'clear via new']
  );
  // The word inside a name is last, its own before another.
  assert.deepEqual(
    named(
      [
        { name: 'config', aliases: ['settings'] },
        { name: 'plugin' },
        { name: 'status' },
      ],
      'in'
    ),
    ['plugin', 'config via settings']
  );
  // The first of two other names that name it equally well.
  assert.deepEqual(
    named([{ name: 'usage', aliases: ['cost', 'costs'] }], 'co'),
    ['usage via cost']
  );
  // `rank` is how well the name it is there for is named, as before.
  assert.equal(
    input.matches([{ name: 'clear', aliases: ['reset'] }], 'reset')[0].rank,
    0
  );
  assert.equal(
    input.matches([{ name: 'clear', aliases: ['reset'] }], 'res')[0].rank,
    1
  );
  assert.equal(
    Object.hasOwn(input.matches([{ name: 'clear' }], 'cl')[0], 'place'),
    false
  );
});
