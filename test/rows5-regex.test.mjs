// tools/test.sh node test/rows5-regex.test.mjs
// The pure modules read text that Claude or a tool wrote, on the app's own thread: a
// pattern that tries every place of a long line against the rest of it (a name looked
// for before "=", words looked for up to a "]" that is not there) froze the pane for
// seconds on one hostile line. Here each of them is given such lines at two lengths, one
// four times the other: work that grows with the text takes four times as long, work
// that grows with its square sixteen times.
//
// Only the two times are compared, each the best of several runs: the machine is shared,
// and how long anything takes on it says more about the neighbours.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  baseName,
  joined,
  oneLine,
  stripAnsi,
  unhidden,
} from '../mod/format.js';
import { highlight, languageOf } from '../mod/highlight.js';
import {
  figureRuns,
  fileTarget,
  hardBreaks,
  linkPaths,
  pictureLinks,
  segments,
} from '../mod/markdown.js';
import { bodyParts, inColumns, rowTexts } from '../mod/rowparts.js';
import {
  deniedReason,
  describe,
  errorText,
  mcpName,
} from '../mod/tools.js';

// By the process's own processor time, not the wall's: on a loaded machine a run that
// waited for a core took no longer by this clock (the wall's failed this test three times
// in a day of many agents, at loads of 33 to 45 on 24 cores).
const clock = run => {
  const before = process.cpuUsage();
  run();
  const spent = process.cpuUsage(before);
  return (spent.user + spent.system) / 1000;
};
const best = (run, times) => {
  let ms = Infinity;
  for (let i = 0; i < times; i += 1) ms = Math.min(ms, clock(run));
  return ms;
};

// Whether `run` on the text of `make(4 * n)` takes under ten times what it takes on
// `make(n)`: between the 4 of work that grows with the text and the 16 of work that
// grows with its square. The long text is read first, so that the short one is not
// timed in code the runtime has not made fast yet, and again until a run is under the
// bound: a run that was held up (by a neighbour, by the collector, by code still being
// made fast) says nothing, and the shortest of several was held up least. The whole
// question is asked up to three times: work that grows with the square fails each time.
// (A run too short to time counts as a quarter of a millisecond: its four-fold is then
// far under the bound, its square far over. A run of a second was not held up: nothing
// is tried again after one.)
const BOUND = 10;
function grows(run, make, n) {
  const small = make(n);
  const large = make(4 * n);
  let said = '';
  for (let asked = 0; asked < 3; asked += 1) {
    let took = clock(() => run(large));
    const base = Math.max(best(() => run(small), 5), 0.25);
    for (let i = 0; i < 6 && took >= base * BOUND && took < 1000; i += 1)
      took = Math.min(took, clock(() => run(large)));
    said = `${base.toFixed(2)} ms at ${n}, ${took.toFixed(2)} ms at ${4 * n}`;
    if (took < base * BOUND) return { ok: true, said };
    if (took >= 1000) break;
  }
  return { ok: false, said };
}

const N = 8000;
const call = (name, text, more = {}) => ({
  id: 'tool:t',
  kind: 'tool',
  toolId: 't',
  name,
  input: {},
  state: 'done',
  result: { content: text, isError: false, structured: null },
  children: null,
  ...more,
});
// Everything a call's row makes of it: its line, its body, what a find reads.
const drawn = row => {
  const d = describe(row, '/w', '/home/u');
  for (const part of bodyParts(row, d, 'k-tool').parts) part.texts?.();
  rowTexts(row, { key: 'k', cwd: '/w', home: '/home/u' });
};
const times = (piece, n) => piece.repeat(Math.ceil(n / piece.length));

// Each line that was slow, by the pattern that made it so: [what, the text at n, what
// reads it]. (Measured before the patterns changed, at 1,000 and 4,000 characters: 12 to
// 19 times as long for each, but for the fence of tildes, which took 0.6 s at 1,000, and
// for the two kinds of picture marked below, which are here for their new patterns.)
const FOUND = [
  [
    'markup: a long word with no "=" after it',
    n => times('a', n),
    t => highlight(t, 'xml'),
  ],
  [
    'markup: comments that never end',
    n => times('<!--', n),
    t => highlight(t, 'html'),
  ],
  [
    'code: a long capitalised word that ends otherwise',
    n => `A${times('a', n)}_`,
    t => highlight(t, 'js'),
  ],
  [
    'fence: a long name, then a backtick',
    n => `\`\`\`${times('a', n)}\``,
    segments,
  ],
  ['fence: tildes, then a backtick', n => `${times('~', n)}\``, segments],
  ['fence: blanks, then a backtick', n => `\`\`\`${times(' ', n)}\``, segments],
  [
    'alert: blanks, then a lone carriage return',
    n => `> [!NOTE]${times(' ', n)}\rx\ry`,
    segments,
  ],
  ['pictures: "![" with no "]"', n => times('![', n), pictureLinks],
  [
    'pictures: "![" with one "]" at the end',
    n => `${times('![', n)}]`,
    pictureLinks,
  ],
  [
    'pictures: addresses that never close',
    n => times('![a](', n),
    pictureLinks,
  ],
  // (These two were not slow: their patterns were written anew with the others.)
  [
    'pictures: linked ones that never close',
    n => times('[![a](b)](', n),
    pictureLinks,
  ],
  ['pictures: named ones with no name', n => times('![a][', n), pictureLinks],
  ['pictures: "<img" with no ">"', n => times('<img ', n), pictureLinks],
  [
    'an answer of such pictures',
    n => times('![', n),
    t => rowTexts({ id: 'm:0', kind: 'text', text: t }, { key: 'k' }),
  ],
  ['lines as one: blanks with no line break', n => times(' ', n), joined],
  ['a path: slashes, not at its end', n => `${times('/', n)}a`, baseName],
  ['a language by its file: slashes', n => `${times('/', n)}a.js`, languageOf],
  [
    'a search in an agent: blanks',
    n => `${times(' ', n)}x`,
    t => drawn(call('Grep', t)),
  ],
  [
    'a search in an agent: blank lines',
    n => `a${times('\n', n)}x`,
    t => drawn(call('Glob', t)),
  ],
  [
    'a skill: blank lines',
    n => `a${times('\n', n)}b`,
    t => drawn(call('Skill', '', { loaded: t })),
  ],
  [
    'a refusal: blanks',
    n => `Permission to use Bash has been denied because of${times(' ', n)}x`,
    t =>
      deniedReason(
        call('Bash', '', { state: 'denied', deniedBy: 'rule', deniedWhy: t })
      ),
  ],
  [
    'a refusal: dots',
    n => `${times('.', n)}x`,
    t => deniedReason(call('Bash', t, { state: 'denied', deniedBy: 'rule' })),
  ],
  [
    'a tool of a server: "__" and a line break',
    n => `mcp__${times('__', n)}\n`,
    mcpName,
  ],
  ['a link: "#" and a line break', n => `${times('#', n)}\n`, fileTarget],
];

for (const [what, make, run] of FOUND)
  test(`4Q3 ${what}: read in time that grows with the line, not with its square`, () => {
    const { ok, said } = grows(run, make, N);
    assert.ok(ok, said);
  });

// The same question of everything in these modules that reads such text, for a run of
// each character a pattern there begins or ends with (and one other character after
// it, so that nothing is found at the end).
const READERS = {
  ...Object.fromEntries(
    ['js', 'py', 'sh', 'yaml', 'html', 'diff'].map(lang => [
      `highlight ${lang}`,
      t => highlight(t, lang),
    ])
  ),
  segments,
  hardBreaks,
  pictureLinks,
  linkPaths,
  figureRuns,
  fileTarget,
  oneLine,
  joined,
  stripAnsi,
  unhidden,
  baseName,
  inColumns,
  mcpName: t => mcpName(`mcp__${t}`),
  errorText: t => errorText(call('Bash', t)),
  refusal: t =>
    deniedReason(call('Bash', t, { state: 'denied', deniedBy: 'rule' })),
  ...Object.fromEntries(
    [
      'Bash',
      'Read',
      'Glob',
      'Grep',
      'WebFetch',
      'Skill',
      'TaskStop',
      'Other',
    ].map(name => [
      `${name} answered`,
      t => drawn(call(name, t, { loaded: t })),
    ])
  ),
  'a call with it': t =>
    drawn(
      call('Bash', '', {
        input: { command: t, description: t },
        result: null,
        state: 'pending',
      })
    ),
  'a message': t =>
    rowTexts({ id: 'u', kind: 'user', text: t, files: [t] }, { key: 'k' }),
  'an answer': t =>
    rowTexts({ id: 'm:0', kind: 'text', text: t }, { key: 'k' }),
  'a command': t =>
    rowTexts({ id: 'b', kind: 'bash', stdout: t, stderr: '' }, { key: 'k' }),
};
const RUNS = [
  ' ',
  '\n',
  '\t',
  'a',
  'A',
  '`',
  '~',
  '[',
  ']',
  '(',
  '<',
  '"',
  "'",
  '/',
  '.',
  '-',
  '_',
  '*',
  '#',
  '$',
  ':',
  '\x1b',
];

test('4Q3 a run of one character costs no reader of these modules more than its length', () => {
  const slow = [];
  for (const [name, run] of Object.entries(READERS))
    for (const c of RUNS) {
      // (The first few say enough, and each of them takes its time.)
      if (slow.length >= 4) break;
      const { ok, said } = grows(run, n => `${c.repeat(n)}x`, 4000);
      if (!ok) slow.push(`${name} on ${JSON.stringify(c)}: ${said}`);
    }
  assert.deepEqual(slow, []);
});

// What the faster patterns changed in what is read, and what they did not.
test('4Q3 markup is coloured as before: a name is a property only before "="', () => {
  assert.deepEqual(
    highlight(
      '<a href="x" data-on=1 disabled>text a=b</a> <!-- no --> <!-- open',
      'html'
    ),
    [
      [
        ['<a', 'tag'],
        [' ', null],
        ['href', 'property'],
        ['=', null],
        ['"x"', 'string'],
        [' ', null],
        ['data-on', 'property'],
        ['=1 disabled', null],
        ['>', 'tag'],
        ['text ', null],
        ['a', 'property'],
        ['=b', null],
        ['</a', 'tag'],
        ['>', 'tag'],
        [' ', null],
        ['<!-- no -->', 'comment'],
        [' <!-- open', null],
      ],
    ]
  );
  assert.deepEqual(highlight('Widget HTTP_OK Ab_c x', 'js')[0], [
    ['Widget', 'type'],
    [' ', null],
    ['HTTP_OK', 'constant'],
    [' Ab_c x', null],
  ]);
});

test('4Q3 a fence is read as before, whatever follows its marks', () => {
  const fences = text =>
    segments(text).map(part => [part.type, part.lang ?? null, part.text]);
  assert.deepEqual(fences('```js title\nx\n```'), [['code', 'js', 'x']]);
  assert.deepEqual(fences('   ~~~~  PY \ny\n~~~~'), [['code', 'py', 'y']]);
  // Four spaces are code of another kind; a backtick after the marks is no fence.
  assert.deepEqual(fences('    ```\nx')[0][0], 'md');
  assert.deepEqual(fences('``` a`b\nx')[0][0], 'md');
  assert.deepEqual(fences('~~~ a`b\nx')[0][0], 'md');
  assert.deepEqual(fences('``\nx')[0][0], 'md');
});

test('4Q3 a picture is still a link with its words; brackets in its address pair up', () => {
  assert.equal(
    pictureLinks(
      '![a cat](cat.png "Tom") and [![badge](b.svg)](https://x.y/z)'
    ),
    '[a cat](cat.png) and [badge](https://x.y/z)'
  );
  assert.equal(
    pictureLinks('![tree](https://en.wikipedia.org/wiki/Tree_(graph).png)'),
    '[tree](https://en.wikipedia.org/wiki/Tree_(graph).png)'
  );
  assert.equal(pictureLinks('![a][b]\n\n[b]: x.png'), '[a][b]\n\n[b]: x.png');
  assert.equal(pictureLinks('<img alt="logo" src="l.png">'), '[logo](l.png)');
  // No picture: words with a "[" in them, an address with a bracket left open.
  assert.equal(pictureLinks('![a [b](c.png)'), '![a [b](c.png)');
  assert.equal(pictureLinks('![a](b(c.png)'), '![a](b(c.png)');
});

test('4Q3 lines are joined, paths named and notes cut as before', () => {
  assert.equal(joined('a  \n\n  b \t\n c  d\n'), 'a b c  d ');
  assert.equal(joined('  no break  '), '  no break  ');
  assert.equal(baseName('/a/b///'), 'b');
  assert.equal(baseName('///'), '');
  const grep = text => describe(call('Grep', text), '/w', '/home/u');
  assert.equal(
    grep(
      'Found 2 files\n/w/a.js\n/w/b.js\n\n[Showing results with pagination = limit: 2]  \n'
    ).meta,
    'first 2 files'
  );
  assert.deepEqual(
    grep('Found 1 file\n/w/a.js\n[Showing results with pagination = x]\nmore')
      .list,
    ['a.js', '[Showing results with pagination = x]', 'more']
  );
  assert.equal(
    describe(
      call('Skill', '', {
        loaded:
          'Base directory for this skill: /s\n\nDo it.\n\n\nARGUMENTS: a\nARGUMENTS: b',
      })
    ).text,
    'Do it.'
  );
  assert.equal(
    deniedReason(
      call('Bash', '', {
        state: 'denied',
        deniedBy: 'rule',
        deniedWhy:
          'Permission to use Bash with command rm -rf / has been denied because it is dangerous...  \n\n IMPORTANT: do not retry.',
      })
    ),
    // (rows26, 26S2: the pane's words for who refused, then what was said, quoted.)
    'Refused by a permission rule: "it is dangerous"'
  );
  assert.deepEqual(mcpName('mcp__plugin_docs__search__all'), {
    server: 'docs',
    tool: 'search__all',
  });
  assert.equal(mcpName('mcp__a__b\n'), null);
});
