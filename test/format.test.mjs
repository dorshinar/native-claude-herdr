// How the pane says numbers, times, paths and text: one module, pure.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import {
  ago,
  baseName,
  bytes,
  cost,
  cut,
  duration,
  homeOf,
  money,
  oneLine,
  plural,
  shortPath,
  span,
  stripAnsi,
  tokens,
} from '../mod/format.js';

test('how long something took', () => {
  assert.deepEqual(
    [null, 0, 12.4, 999, 1000, 59499, 61000, 3599999, 5400000].map(duration),
    ['', '0ms', '12ms', '999ms', '1s', '59s', '1m 1s', '1h 0m', '1h 30m']
  );
});

test('a stretch of time has no part that is zero', () => {
  assert.deepEqual(
    [
      0,
      40e3,
      89e3,
      90e3,
      12 * 60e3,
      2 * 3600e3,
      125 * 60e3,
      48 * 3600e3,
      99 * 3600e3,
      608284511,
    ].map(span),
    ['0s', '40s', '89s', '2m', '12m', '2h', '2h 5m', '2d', '4d 3h', '7d']
  );
});

test('how long ago, from a given now', () => {
  const now = Date.parse('2026-11-18T12:00:00Z');
  assert.deepEqual(
    [30e3, 5 * 60e3, 3 * 3600e3, 12 * 86400e3, 40 * 86400e3].map(back =>
      ago(now - back, now)
    ),
    ['just now', '5m ago', '3h ago', '12d ago', '2026-10-09']
  );
  // No time known is nothing said, not a throw while a sheet draws.
  assert.deepEqual(
    [undefined, null, NaN, 'yesterday'].map(when => ago(when, now)),
    ['', '', '', '']
  );
});

test('tokens, cost, money, bytes', () => {
  assert.deepEqual(
    [0, null, 999, 1000, 9999, 10000, 999999, 2500000].map(tokens),
    ['0', '0', '999', '1.0k', '10.0k', '10k', '1000k', '2.5M']
  );
  assert.deepEqual([0, 0.004, 0.5, 2.345].map(cost), [
    '$0',
    '$0.0040',
    '$0.500',
    '$2.35',
  ]);
  assert.equal(money(1234, 'usd'), '$12.34');
  assert.equal(money(1234, 'eur'), '12.34 EUR');
  assert.equal(money(null), '$0.00');
  assert.deepEqual([0, 1023, 1024, 5e6].map(bytes), [
    '0 B',
    '1023 B',
    '1.0 KB',
    '4.8 MB',
  ]);
});

test('counts and cut text', () => {
  assert.equal(plural(1, 'file'), '1 file');
  assert.equal(plural(3, 'file'), '3 files');
  assert.equal(plural(2, 'match', 'matches'), '2 matches');
  assert.equal(cut('abcdef', 4), 'abc…');
  assert.equal(cut('a  b', 10), 'a  b'); // only cut: the spaces are the text's own
  assert.equal(oneLine('  a \n\n b  '), 'a b');
  assert.equal(oneLine('x'.repeat(300)).length, 160);
  assert.equal(oneLine('x'.repeat(300), 20), `${'x'.repeat(19)}…`);
  assert.equal(oneLine(null), '');
  assert.equal(oneLine(42), '42');
});

test('terminal codes go: colours, links, cursor moves', () => {
  assert.equal(stripAnsi('\x1b[1;31mred\x1b[0m plain'), 'red plain');
  assert.equal(stripAnsi('\x1b]8;;http://x\x07link\x1b]8;;\x07'), 'link');
  assert.equal(stripAnsi('\x1b[?25lgone\x1b[2K'), 'gone');
  assert.equal(stripAnsi(null), '');
});

test('terminal codes go: a character set switch, a saved cursor, a keypad mode', () => {
  // `tput sgr0` ends its colours with ESC ( B.
  assert.equal(stripAnsi('\x1b[1mbold\x1b(B\x1b[m plain'), 'bold plain');
  assert.equal(stripAnsi('\x1b)0lines\x1b(B'), 'lines');
  assert.equal(stripAnsi('\x1b7saved\x1b8 \x1b=keys\x1b>'), 'saved keys');
  // Text in brackets is text.
  assert.equal(stripAnsi('(B) and [m]'), '(B) and [m]');
});

test("a path's last part", () => {
  assert.deepEqual(
    ['/a/b.png', '/a/b/', 'name', '', null, 'a/b/c.txt'].map(baseName),
    ['b.png', 'b', 'name', '', '', 'c.txt']
  );
});

test('the home a path lies under, by its shape', () => {
  assert.equal(homeOf('/Users/dor/x'), '/Users/dor');
  assert.equal(homeOf('/home/dor'), '/home/dor');
  assert.equal(
    homeOf('/usr/local/google/home/dor/Code/x'),
    '/usr/local/google/home/dor'
  );
  assert.equal(homeOf('/root/x'), '/root');
  assert.equal(homeOf('/rooted/x'), null);
  assert.equal(homeOf('/tmp/x'), null);
  assert.equal(homeOf(null), null);
});

test('a path is short under the folder, and under the home of the machine it is on', () => {
  assert.equal(shortPath('/w/src/a.js', '/w'), 'src/a.js');
  assert.equal(shortPath('/w2/src/a.js', '/w'), '/w2/src/a.js');
  // The home the daemon told: nothing is guessed.
  assert.equal(
    shortPath('/data/people/dor/x', null, '/data/people/dor'),
    '~/x'
  );
  assert.equal(
    shortPath('/home/other/x', null, '/data/people/dor'),
    '/home/other/x'
  );
  // Not told: the path's own shape. A cloudtop's folder is short on a Mac too.
  assert.equal(
    shortPath('/usr/local/google/home/dor/Code/x', null),
    '~/Code/x'
  );
  assert.equal(shortPath('/Users/dor/x', '/elsewhere'), '~/x');
  assert.equal(shortPath('/home/dor', null), '/home/dor');
  assert.equal(shortPath('', '/w'), '');
  assert.equal(shortPath(null, '/w'), '');
  assert.equal(shortPath({ not: 'a path' }, '/w'), '');
});

test('no other module keeps a formatter of its own', () => {
  // The helpers that were copied around, by the names the copies had.
  const copies =
    /^(?:export )?(?:const|function) (short|flat|count|cut|span|baseName|strip|stripAnsi|duration|tokens|cost|bytes|ago|oneLine|shortPath|plural|money)\b/m;
  const folder = new URL('../mod/', import.meta.url);
  for (const name of fs.readdirSync(folder)) {
    if (!name.endsWith('.js') || name === 'format.js') continue;
    const found = copies.exec(fs.readFileSync(new URL(name, folder), 'utf8'));
    assert.equal(found, null, `${name} defines ${found?.[1]}`);
  }
});

test('a text loses the line breaks at its end, and takes no time over blank lines in its middle', async () => {
  const { endTrimmed } = await import('../mod/format.js');
  assert.equal(endTrimmed(''), '');
  assert.equal(endTrimmed(null), '');
  assert.equal(endTrimmed('a'), 'a');
  assert.equal(endTrimmed('a\n'), 'a');
  assert.equal(endTrimmed('a\r\n\r\n'), 'a');
  assert.equal(endTrimmed('\n\n\n'), '');
  assert.equal(endTrimmed('a  \n'), 'a  '); // spaces are the text's own
  assert.equal(endTrimmed('a\n\n\nb\n'), 'a\n\n\nb');
  // The pattern this replaced looked at every blank line once for each one before it:
  // seconds of work on such a text. Counted, not timed (a clock, the processor's too,
  // said "slow" of a busy machine): what the function asks of the text while it runs.
  // No pattern is run over it, and its middle is not read at all: 40,000 blank lines
  // before an "x" cost what the "x" costs.
  const short = asked(() => endTrimmed('x'));
  assert.deepEqual(short.patterns, [], 'a pattern is run over the text');
  const long = `${'\n'.repeat(40000)}x`;
  assert.equal(endTrimmed(long), long);
  assert.deepEqual(asked(() => endTrimmed(long)), short);
  // The line breaks at its end are each looked at once.
  const ends = asked(() => endTrimmed(`a${'\n'.repeat(1000)}`));
  assert.deepEqual(ends.patterns, []);
  assert.ok(ends.calls >= 1000 && ends.calls <= 1010, `${ends.calls} calls for 1,000 line breaks`);
});

// What a call asks of text while it runs: how many calls of a string's own methods, and
// which of them (and of a pattern's) are a pattern at work.
function asked(run) {
  const seen = { calls: 0, patterns: [] };
  const put = [];
  const counted = (proto, name, pattern) => {
    const real = proto[name];
    if (typeof real !== 'function' || name === 'constructor') return;
    put.push(() => (proto[name] = real));
    proto[name] = function (...args) {
      seen.calls += 1;
      if (pattern) seen.patterns.push(String(name));
      return real.apply(this, args);
    };
  };
  const BY_PATTERN = new Set(['replace', 'replaceAll', 'match', 'matchAll', 'search', 'split']);
  for (const name of Reflect.ownKeys(String.prototype)) counted(String.prototype, name, BY_PATTERN.has(name));
  for (const name of Reflect.ownKeys(RegExp.prototype)) counted(RegExp.prototype, name, true);
  try {
    run();
  } finally {
    for (const back of put) back();
  }
  return seen;
}
