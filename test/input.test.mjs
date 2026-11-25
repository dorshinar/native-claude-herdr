// What the text box decides (mod/input.js): the message Enter sends, what a "/" or "@"
// names, the picker's rows, the walk through earlier prompts.
import assert from 'node:assert/strict';
import test from 'node:test';

import * as input from '../mod/input.js';

test('Enter sends the text as it was before the key put a new line in', () => {
  // The box reports the new line first, then the submit: the message is the text before.
  assert.equal(input.withoutEnter('hello\n', 'hello'), 'hello');
  assert.equal(input.withoutEnter('he\nllo', 'hello'), 'hello');
  assert.equal(input.withoutEnter('\nhello', 'hello'), 'hello');
  // A selection replaced by the new line is the same key.
  assert.equal(input.withoutEnter('a\nc', 'abc'), 'abc');
  // Anything else is the message as it stands.
  assert.equal(input.withoutEnter('hello', 'hello'), 'hello');
  assert.equal(input.withoutEnter('hello\n\n', 'hello'), 'hello\n\n');
  assert.equal(input.withoutEnter('hello!', 'hello'), 'hello!');
  assert.equal(input.withoutEnter('hello\n', undefined), 'hello\n');
  // A new line the person typed on purpose (Shift+Enter) before stays.
  assert.equal(input.withoutEnter('a\nb\n', 'a\nb'), 'a\nb');
});

test('where Enter put its new line', () => {
  assert.equal(input.enterAt('hello\n', 'hello'), 5);
  assert.equal(input.enterAt('he\nllo', 'hello'), 2);
  assert.equal(input.enterAt('\nhello', 'hello'), 0);
  assert.equal(input.enterAt('hello', 'hello'), -1);
  assert.equal(input.enterAt('hello!', 'hello'), -1);
  assert.equal(input.enterAt('x', undefined), -1);
});

test('the message on Enter, from the last two texts the box reported', () => {
  // The submit arrives after the new line was reported: typed is [before, now].
  assert.equal(
    input.messageOnEnter('fix it\n', ['fix it', 'fix it\n']),
    'fix it'
  );
  // The submit arrives before the new line: typed[1] is still the text before the key.
  assert.equal(input.messageOnEnter('fix it\n', ['fix i', 'fix it']), 'fix it');
  // No new line at all (the box did not add one): the text itself, without its tail.
  assert.equal(input.messageOnEnter('fix it  \n', ['x', 'y']), 'fix it');
  assert.equal(
    input.messageOnEnter('two\nlines', ['two\nline', 'two\nlines']),
    'two\nlines'
  );
  // Only space: nothing to send.
  assert.equal(input.messageOnEnter(' \n', ['', ' ']), '');
});

test('the mention the cursor is in', () => {
  assert.deepEqual(input.mentionAt('see @src/ma', 11), {
    start: 4,
    query: 'src/ma',
  });
  assert.deepEqual(input.mentionAt('@', 1), { start: 0, query: '' });
  assert.equal(input.mentionAt('mail a@b', 8), null); // an address is no mention
  assert.equal(input.mentionAt('see @src then', 13), null); // the cursor left it
  assert.deepEqual(input.mentionAt('see @src then', 8), {
    start: 4,
    query: 'src',
  });
  assert.deepEqual(input.mentionAt('a\n@x', 4), { start: 2, query: 'x' });
});

test('a mention completed: a file ends it, a folder goes on', () => {
  const text = 'see @sr and more';
  const token = input.mentionAt(text, 7);
  assert.deepEqual(input.applyMention(text, token, 7, 'src/main.js'), {
    text: 'see @src/main.js and more',
    cursor: 17,
  });
  assert.deepEqual(input.applyMention(text, token, 7, 'src/'), {
    text: 'see @src/ and more',
    cursor: 9,
  });
  assert.deepEqual(
    input.applyMention('@sr', { start: 0, query: 'sr' }, 3, 'src/a.js'),
    {
      text: '@src/a.js ',
      cursor: 10,
    }
  );
});

test('what the first character makes of the box', () => {
  assert.equal(input.modeOf('!ls'), 'bash');
  assert.equal(input.modeOf('/mod'), 'slash');
  assert.equal(input.modeOf('/'), 'slash');
  assert.equal(input.modeOf('/model opus'), null); // past the name: no list
  assert.equal(input.modeOf('hello /x'), null);
  assert.equal(input.modeOf(''), null);
  assert.equal(input.slashQuery('/co'), 'co');
  assert.equal(input.slashQuery('/co '), null);
  assert.equal(input.slashQuery('co'), null);
});

test('the command a text starts with', () => {
  assert.deepEqual(input.commandOf('/model'), {
    name: 'model',
    args: '',
    bare: true,
  });
  assert.deepEqual(input.commandOf('  /model   opus 4  '), {
    name: 'model',
    args: 'opus 4',
    bare: false,
  });
  assert.deepEqual(input.commandOf('/btw why\nis it so'), {
    name: 'btw',
    args: 'why\nis it so',
    bare: false,
  });
  assert.deepEqual(input.commandOf('/cd   '), {
    name: 'cd',
    args: '',
    bare: true,
  });
  assert.equal(input.commandOf('model'), null);
  assert.equal(input.commandOf('/'), null);
});

test('how well a query names a command', () => {
  assert.equal(input.rank('compact', 'compact'), 0);
  assert.equal(input.rank('compact', 'com'), 1);
  assert.equal(input.rank('compact', ''), 1);
  assert.equal(input.rank('add-dir', 'dir'), 2);
  assert.equal(input.rank('plugin:review-pr', 'pr'), 2);
  assert.equal(input.rank('plugin:review-pr', 'reviewpr'), 2);
  assert.equal(input.rank('compact', 'pac'), 3);
  assert.equal(input.rank('compact', 'xyz'), null);
  // Marks between words do not count, in the name or in what is typed.
  assert.equal(input.rank('add-dir', 'adddir'), 0);
  assert.equal(input.rank('add-dir', 'ADD_D'), 1);
});

test('the commands a query names: best first (a name of its own before another name), then their own order, then by name', () => {
  const commands = [
    { name: 'review' },
    { name: 'security-review' },
    { name: 'rewind', aliases: ['checkpoint'] },
    { name: 'resume', order: 1 },
    { name: 'clear', aliases: ['reset', 'new'] },
  ];
  const names = q => input.matches(commands, q).map(c => c.name);
  // (/clear is there for "reset": behind every row that has the word in its own name.
  // It stood second: 26H5.)
  assert.deepEqual(names('re'), [
    'resume',
    'review',
    'rewind',
    'security-review',
    'clear',
  ]);
  assert.deepEqual(names('review'), ['review', 'security-review']);
  assert.deepEqual(names('check'), ['rewind']);
  assert.deepEqual(names('new'), ['clear']);
  assert.deepEqual(names('zzz'), []);
  assert.equal(names('').length, commands.length);
  // An alias that is the whole word beats a name that only starts with it.
  assert.equal(input.matches(commands, 'reset')[0].rank, 0);
  // The list is new: the commands are not changed.
  assert.equal(commands[0].rank, undefined);
});

test('the row Enter runs', () => {
  assert.equal(input.highlighted([]), -1);
  assert.equal(input.highlighted([{ rank: 0 }]), 0);
  assert.equal(input.highlighted([{ rank: 2 }, { rank: 3 }]), 0);
  // Only somewhere inside a name: Enter sends the text as typed.
  assert.equal(input.highlighted([{ rank: 3 }]), -1);
});

test('the window of a list moves as little as it can', () => {
  // Shown already: stays.
  assert.equal(input.windowTop(0, 3, 20, 8), 0);
  assert.equal(input.windowTop(5, 12, 20, 8), 5);
  // Below the window: the pick becomes the last row.
  assert.equal(input.windowTop(0, 8, 20, 8), 1);
  assert.equal(input.windowTop(0, 19, 20, 8), 12);
  // Above it: the pick becomes the first.
  assert.equal(input.windowTop(5, 2, 20, 8), 2);
  // A list that got shorter: the window never starts past its end.
  assert.equal(input.windowTop(12, 2, 4, 8), 0);
  assert.equal(input.windowTop(12, 9, 10, 8), 2);
  // No pick: the top row is what it was, within the list.
  assert.equal(input.windowTop(3, -1, 20, 8), 3);
});

test('up and down go round a list', () => {
  assert.equal(input.step(0, 3, 1), 1);
  assert.equal(input.step(2, 3, 1), 0);
  assert.equal(input.step(0, 3, -1), 2);
  assert.equal(input.step(-1, 3, 1), 0);
  assert.equal(input.step(-1, 3, -1), 2);
  assert.equal(input.step(0, 0, 1), -1);
});

test('walking the prompts typed before', () => {
  // null is the box's own text; 0 the newest prompt.
  assert.equal(input.stepHistory(null, 3, 1), 0);
  assert.equal(input.stepHistory(null, 3, -1), null);
  assert.equal(input.stepHistory(0, 3, 1), 1);
  assert.equal(input.stepHistory(2, 3, 1), 2); // the oldest: stays
  assert.equal(input.stepHistory(0, 3, -1), null); // back to what was being typed
  assert.equal(input.stepHistory(1, 3, -1), 0);
  assert.equal(input.stepHistory(null, 0, 1), null);
});

test('Shift+Tab from a mode that is not in the walk starts it over', () => {
  assert.equal(input.nextMode('dontAsk'), 'default');
  assert.equal(input.nextMode(undefined), 'default');
  assert.equal(input.nextMode('plan', { bypass: false }), 'default');
  assert.equal(input.nextMode('plan', { bypass: false, auto: true }), 'auto');
  // Every mode the walk can land on has a label.
  for (const mode of [
    'default',
    'acceptEdits',
    'plan',
    'bypassPermissions',
    'auto',
  ])
    assert.ok(input.MODES[mode]?.short, mode);
});

test('attached files: what is a picture, what is shown for each', () => {
  assert.equal(input.extension('/a/b.tar.GZ'), 'gz');
  assert.equal(input.extension('/a/.bashrc'), '');
  assert.equal(input.extension('/a.d/file'), '');
  assert.ok(input.isPicture('/x/Shot.PNG'));
  assert.ok(!input.isPicture('/x/shot.heic'));
  assert.ok(input.needsConversion('/x/shot.heic'));
  assert.ok(!input.needsConversion('/x/notes.txt'));
  assert.deepEqual(
    input.labelsOf([
      { path: '/a/one.png', picture: true },
      { path: '/a/notes.txt' },
      { path: '/a/two.png', picture: true },
    ]),
    ['Image #1', 'notes.txt', 'Image #2']
  );
  assert.deepEqual(
    input.parseClipboard(
      'image\t/tmp/a b.png\r\nfile\t/x/y\nnoise\nother\t/z\nfile\t\n'
    ),
    [
      { kind: 'image', path: '/tmp/a b.png' },
      { kind: 'file', path: '/x/y' },
    ]
  );
});

// `changedSpan` (11P2 made it two plain loops): how one text differs from another, read
// from the front (what both begin with is taken as long as it goes, the end has the
// rest) and from the end (`fromEnd`: the end first). By table, both directions.
test('changedSpan by table: the beginning first, and the end first', () => {
  for (const [before, now, front, back] of [
    // before, now, [head, tail, removed, inserted] from the front, the same from the end
    ['', '', [0, 0, '', ''], [0, 0, '', '']],
    ['', 'x', [0, 0, '', 'x'], [0, 0, '', 'x']],
    ['x', '', [0, 0, 'x', ''], [0, 0, 'x', '']],
    ['abc', 'abc', [3, 0, '', ''], [0, 3, '', '']],
    ['abc', 'abXc', [2, 1, '', 'X'], [2, 1, '', 'X']],
    ['abXc', 'abc', [2, 1, 'X', ''], [2, 1, 'X', '']],
    ['abcXdef', 'abcYYdef', [3, 3, 'X', 'YY'], [3, 3, 'X', 'YY']],
    // A character put into a run of the same: the front has it at the run's end, the end at its start.
    ['aaa', 'aaaa', [3, 0, '', 'a'], [0, 3, '', 'a']],
    ['aaaa', 'aaa', [3, 0, 'a', ''], [0, 3, 'a', '']],
    ['xaay', 'xaaay', [3, 1, '', 'a'], [1, 3, '', 'a']],
    // "[b]" out of "[a][b]": the beginning is "[" and the end "b]", or the end is all that is left.
    ['[a][b]', '[b]', [1, 2, 'a][', ''], [0, 3, '[a]', '']],
    ['[b]', '[a][b]', [1, 2, '', 'a]['], [0, 3, '', '[a]']],
    // What was put in begins as the text after it does.
    ['one\ntwo', 'one\ntwo\ntwo', [7, 0, '', '\ntwo'], [3, 4, '', '\ntwo']],
    ['ab', 'ba', [0, 0, 'ab', 'ba'], [0, 0, 'ab', 'ba']],
    ['abab', 'ab', [2, 0, 'ab', ''], [0, 2, 'ab', '']],
  ]) {
    const said = (r, [head, tail, removed, inserted], how) =>
      assert.deepEqual(r, { head, tail, removed, inserted }, `${JSON.stringify(before)} → ${JSON.stringify(now)}, ${how}`);
    said(input.changedSpan(before, now), front, 'from the front');
    said(input.changedSpan(before, now, false), front, 'from the front');
    said(input.changedSpan(before, now, true), back, 'from the end');
  }
});

test('changedSpan over every pair of short texts: what it says makes the one text of the other, and neither end takes of the other\'s', () => {
  const texts = [''];
  for (let from = 0, n = 0; n < 4; n += 1)
    for (let i = from, end = texts.length; i < end; from = end, i += 1) texts.push(`${texts[i]}a`, `${texts[i]}b`);
  // What two texts begin with, at most `most` characters; and end with.
  const begins = (a, b, most) => {
    let n = 0;
    while (n < most && a[n] === b[n]) n += 1;
    return n;
  };
  const ends = (a, b, most) => begins([...a].reverse().join(''), [...b].reverse().join(''), most);
  let asked = 0;
  for (const before of texts)
    for (const now of texts) {
      const most = Math.min(before.length, now.length);
      for (const fromEnd of [false, true]) {
        const r = input.changedSpan(before, now, fromEnd);
        const what = `${JSON.stringify(before)} → ${JSON.stringify(now)}${fromEnd ? ', from the end' : ''}`;
        const head = fromEnd ? begins(before, now, most - ends(before, now, most)) : begins(before, now, most);
        const tail = fromEnd ? ends(before, now, most) : ends(before, now, most - head);
        assert.deepEqual([r.head, r.tail], [head, tail], what);
        assert.equal(r.removed, before.slice(head, before.length - tail), what);
        assert.equal(r.inserted, now.slice(head, now.length - tail), what);
        assert.equal(before.slice(0, r.head) + r.inserted + before.slice(before.length - r.tail), now, what);
        asked += 1;
      }
    }
  assert.equal(asked, 31 * 31 * 2);
});
