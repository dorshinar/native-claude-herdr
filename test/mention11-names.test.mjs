// tools/test.sh node test/mention11-names.test.mjs
// 6S1: a file is named to Claude Code as a mention, `@name` or `@"a name"`. Claude Code's
// scan of a message (stubs/mentions.mjs) takes the quoted name, and then ALSO every word
// of the message that begins with "@" (or has one after 。、？！), whatever quotes stand
// around: `@"README.md @/other/file"` reads both, the second with no card. So a name with
// a blank and such an "@" has no form that reads as one file: it is not written at all.
// Nor is a name Claude Code would read as another file: one with a "#" (read up to it)
// or with a blank at an end (read without it).
// The rule is one, in the pane (input.js `unnamed`, `mention`) and in the daemon
// (bridge.py, the same names): both are fed the same names here, and what each writes is
// scanned as Claude Code scans it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { agents, attached, fileOf } from './stubs/mentions.mjs';
import { realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const input = await import('../mod/input.js');

// The daemon's side, in one process: `Daemon.user_frame` itself (its `self` is nothing
// but what it reads and tells), and the rule's own two functions where asked for.
const DRIVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_bridge as tb
bridge = tb.bridge
ask = json.load(sys.stdin)

class Quiet:
    session_id = None

    def __init__(self):
        self.told = []

    def note(self, kind, **more):
        self.told.append(more.get("text"))

def frame(text, files):
    d = Quiet()
    made = bridge.Daemon.user_frame(d, {"text": text, "files": files})
    return {"text": made["message"]["content"][-1]["text"], "told": d.told}

out = {"frames": [frame(text, files) for text, files in ask.get("frames", [])]}
if "names" in ask:
    out["unnamed"] = [bridge.unnamed(name) for name in ask["names"]]
    out["mention"] = [bridge.mention(name) for name in ask["names"]]
    out["blanks"] = [c for c in range(0x10000) if bridge.BLANK.search(chr(c))]
print(json.dumps(out))
`;
const daemon = ask =>
  JSON.parse(
    execFileSync(
      'python3',
      ['-c', DRIVER, new URL('.', import.meta.url).pathname],
      {
        input: JSON.stringify(ask),
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        stdio: ['pipe', 'pipe', 'ignore'],
      }
    )
  );

// What the "@" list writes for a name picked while "look at @" is in the box.
const picked = (name, after = '') =>
  input.applyMention(`look at @${after}`, { start: 8, query: '' }, 9, name)
    .text;
// A folder is the same folder with or without its last "/".
const folder = name => (name.length > 1 ? name.replace(/\/$/, '') : name);
// What the "@" list writes a name as: one under a folder named "~" from the conversation's
// folder (6S5: "@~/…" is home to Claude Code; test/keep12-names.test.mjs).
const listed = name => (name === '~' || name.startsWith('~/') ? `./${name}` : name);
const read = text => [...new Set(attached(text).map(fileOf).map(folder))];

// 8S2: why a name with "@agent-…" after one of the four marks is not written.
const AGENT = 'an "@agent-" after 。、？ or ！ in its name';
// The agents a text names (stubs/mentions.mjs), but for the one a name is itself: the
// "@" list offers the session's agents as "agent-<name>", written bare to be read so.
const others = (text, name) => {
  const own = /^agent-[\w:.@-]+/.exec(name)?.[0];
  return agents(text).filter(one => one !== own);
};
// Names that read as two files however they are written, a harmless stand-in for the
// second (the lens's own shapes), and one whose blank Python's \s does not know.
const TWO = [
  'README.md @/tmp/other/secret.txt',
  'docs/a @/tmp/other/secret.txt b/readme.md',
  'notes @.env',
  '/dl/report\uFEFF@.env',
  '/dl/report\u00A0@.env',
  '/dl/a b。@.env',
  'a b @x',
];
// Names read as another file: up to the "#", without the blank at the end.
const OTHER = ['note#2.txt', 'docs/C#/a.cs', '.env#L1', 'sp ', ' sp', 'my notes\u00A0', '\uFEFFa b'];

test('6S1 the "@" list: a name with a blank and an "@" after a blank is written nowhere; any other is read as itself alone', () => {
  for (const name of [...TWO, ...OTHER]) {
    assert.deepEqual(read(picked(name)), [], JSON.stringify(name));
    assert.equal(picked(name), 'look at @', 'the box stays as it was');
  }
  for (const name of [
    'src/main.js',
    'my notes.md',
    'a@b c.txt',
    'x。@y',
    'notes.',
    'x (1).md',
    'docs/日本',
  ])
    assert.deepEqual(
      read(picked(name, ' and more')),
      [name],
      JSON.stringify(name)
    );
});

test('6S1 the daemon: such a file is left out of the message and the pane is told why; U+FEFF is a blank as in JavaScript', () => {
  const { frames } = daemon({
    frames: TWO.map(name => ['look', ['/w/a.txt', name, '/w/my notes.md']]),
  });
  frames.forEach((frame, n) => {
    assert.equal(
      frame.text,
      'look\n\n@/w/a.txt\n@"/w/my notes.md"',
      JSON.stringify(TWO[n])
    );
    assert.deepEqual(frame.told, [
      `Not attached: ${TWO[n]} has a blank and an "@" in its name. Rename it first.`,
    ]);
  });
});

test("6S1 one rule, twice: the pane and the daemon say the same of every name, and their blanks are JavaScript's", () => {
  // [name, the mention it is written as (null: none), why not]
  const CASES = [
    ['src/main.js', '@src/main.js', null],
    ['src/', '@src/', null],
    ['my notes.md', '@"my notes.md"', null],
    ['my docs/', '@"my docs/"', null],
    ['a\tb.txt', '@"a\tb.txt"', null],
    ['a\nb.txt', '@"a\nb.txt"', null],
    ['/tmp/x\uFEFFy', '@"/tmp/x\uFEFFy"', null],
    ['a@b c', '@"a@b c"', null], // an "@" inside a word names nothing
    ['@a b', '@"@a b"', null], // nor does the one the name begins with: the quote follows it
    ['x。@y', '@x。@y', null], // no blank: one word, one name
    ['a\x85@b', '@a\x85@b', null], // a blank to Python's \\s only: one word to Claude Code
    ['a\x1c@b', '@a\x1c@b', null],
    ['a\u200B@b', '@a\u200B@b', null], // (a zero-width space is no blank)
    // Written bare, a name is read up to its last letter, digit or "_": in quotes it is whole.
    ['notes.', '@"notes."', null],
    ['x(1)', '@"x(1)"', null],
    ['docs/日本', '@"docs/日本"', null],
    ['docs/日本/', '@"docs/日本/"', null],
    ['a"b', null, 'a " in its name'],
    ['a" @x "b', null, 'a " in its name'],
    ...TWO.map(name => [name, null, 'a blank and an "@" in its name']),
    ['note#2.txt', null, 'a "#" in its name'],
    ['docs/C#/a.cs', null, 'a "#" in its name'],
    ['#a', null, 'a "#" in its name'],
    ['sp ', null, 'a blank at an end of its name'],
    [' sp', null, 'a blank at an end of its name'],
    ['a b\n', null, 'a blank at an end of its name'],
    ['\uFEFFa b', null, 'a blank at an end of its name'],
    [' @x', null, 'a blank at an end of its name'],
    ['a\u2028@b', null, 'a blank and an "@" in its name'],
    ['a b！@c', null, 'a blank and an "@" in its name'],
    // (6S5, 7R8: the daemon has these rules of the pane's too.)
    ['notes (agent)', null, 'a name that ends in " (agent)"'],
    ['/w/docs/review (agent)', null, 'a name that ends in " (agent)"'],
    ['notes (agent).md', '@"notes (agent).md"', null],
    ['/w/a:b.txt', '@"/w/a:b.txt"', null],
    // (oracle14: a file whose name begins with "agent-" goes in quotation marks: bare it
    // is one of the session's agents too, if it has one called so.)
    ['agent-reviewer', '@"agent-reviewer"', null],
    ['agent-x/notes.md', '@"agent-x/notes.md"', null],
    ['agent-x:y', '@"agent-x:y"', null],
    // (oracle14: "@[" opens a reference that is no file to Claude Code, which blanks it
    // out: bare, a name that begins with "[" makes one; inside a name there is no form.)
    ['[id].tsx', '@"[id].tsx"', null],
    ['docs/[id]/page.tsx', '@docs/[id]/page.tsx', null],
    ['x@[y]z', null, 'an "@[" in its name'],
    ['a b@[c', null, 'an "@[" in its name'],
    // (oracle14: a word that begins with "/" between two blanks names a command or a
    // skill of the session, in quotation marks too.)
    ['a /deploy b', null, 'a word that begins with "/" in its name'],
    ['/w/my docs /x y.txt', null, 'a word that begins with "/" in its name'],
    ['/w/my docs /x.txt', '@"/w/my docs /x.txt"', null],
    ['/w/my docs/x y.txt', '@"/w/my docs/x y.txt"', null],
    // 8S2: Claude Code's scan for agents finds "@agent-…" after a mark inside a word,
    // and between quotation marks: the file and an agent. (After a blank: said above.)
    ['notes！@agent-x', null, AGENT],
    ['docs/a。@agent-reviewer.md', null, AGENT],
    ['x、@agent-:y', null, AGENT],
    ['a？@agent-.', null, AGENT],
    ['agent-a！@agent-b', null, AGENT],
    ['a b @agent-x', null, 'a blank and an "@" in its name'],
    ['notes！@agent-', '@"notes！@agent-"', null], // no name after it: no agent
    ['notes！@agent-é', '@"notes！@agent-é"', null],
    ['notes！@agent', '@notes！@agent', null],
    ['notes@agent-x', '@notes@agent-x', null], // an "@" inside a word begins nothing
    ['notes！agent-x', '@notes！agent-x', null],
  ];
  const names = CASES.map(([name]) => name);
  const far = daemon({ names });
  assert.deepEqual(
    names.map(input.mention),
    CASES.map(([, mention]) => mention)
  );
  assert.deepEqual(
    names.map(input.unnamed),
    CASES.map(([, , why]) => why)
  );
  assert.deepEqual(far.mention, names.map(input.mention));
  assert.deepEqual(far.unnamed, names.map(input.unnamed));
  // The blanks, one by one: Claude Code splits a message's words by JavaScript's \s.
  const blanks = [];
  for (let c = 0; c < 0x10000; c += 1)
    if (/\s/.test(String.fromCharCode(c))) blanks.push(c);
  assert.deepEqual(
    blanks.filter(c => !input.BLANK.test(String.fromCharCode(c))),
    []
  );
  for (let c = 0; c < 0x10000; c += 1)
    assert.equal(
      input.BLANK.test(String.fromCharCode(c)),
      blanks.includes(c),
      `U+${c.toString(16)}`
    );
  assert.deepEqual(far.blanks, blanks);
});

test('8S2 a name with "@agent-…" after a mark names an agent too: not written by the "@" list, left out by the daemon with the reason', () => {
  const BAD = ['notes！@agent-x', '/w/docs/a。@agent-reviewer.md', '/w/x、@agent-a:b'];
  // (The stand-in reads it as Claude Code does: the file, and the agent.)
  assert.deepEqual(read('look at @notes！@agent-x '), ['notes！@agent-x']);
  assert.deepEqual(agents('look at @notes！@agent-x '), ['agent-x']);
  assert.deepEqual(agents('@"my notes！@agent-x"'), ['agent-x'], 'between quotation marks too');
  for (const name of BAD) {
    assert.equal(picked(name), 'look at @', 'the box stays as it was');
    assert.equal(input.unnamed(name), AGENT);
  }
  const { frames } = daemon({
    frames: BAD.map(name => ['look', ['/w/a.txt', name]]),
  });
  frames.forEach((frame, n) => {
    assert.equal(frame.text, 'look\n\n@/w/a.txt', JSON.stringify(BAD[n]));
    assert.deepEqual(frame.told, [`Not attached: ${BAD[n]} has ${AGENT}. Rename it first.`]);
    assert.deepEqual(agents(frame.text), []);
  });
  // Among the random names below there are such ones: the run can fail for them.
  const met = names(COUNT, 11).filter(name => input.unnamed(name) === AGENT);
  assert.ok(met.length >= 20, `${met.length} of ${COUNT}`);
});

// Random names of the characters that matter, by a seed: the same names every run.
// MC_MENTION_FUZZ=1000000 for more (then run this file alone, with a longer time limit).
const COUNT = Number(process.env.MC_MENTION_FUZZ) || 20000;
const ALPHABET = [
  ...'@@@@""  \t\n..//~ab_-#():\'`\\[],',
  '\u00A0',
  '\uFEFF',
  '\u3000',
  '\u2028',
  '\x85',
  '\x1c',
  '\u200B',
  '。',
  '、',
  '？',
  '！',
  'é',
  '日',
  // (8S2: pieces, so that an agent's name after a mark comes up often enough.)
  'agent-',
  '@agent-',
  '！@agent-x',
];
function names(count, seed) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [];
  for (let n = 0; n < count; n += 1) {
    let name = '';
    for (let size = 1 + Math.floor(next() * 12); size > 0; size -= 1)
      name += ALPHABET[Math.floor(next() * ALPHABET.length)];
    out.push(name);
  }
  return out;
}

test(`6S1 ${COUNT} random names through the "@" list and through the daemon's message: only the one name is ever read`, () => {
  const all = names(COUNT, 11);
  let written = 0;
  for (const name of all) {
    for (const after of ['', ' and more']) {
      const got = read(picked(name, after));
      for (const one of got)
        assert.equal(
          one,
          folder(listed(name)),
          `the "@" list wrote ${JSON.stringify(picked(name, after))}`
        );
      if (!input.unnamed(name))
        assert.equal(got.length, 1, JSON.stringify(name));
      assert.deepEqual(
        others(picked(name, after), name),
        [],
        `the "@" list wrote ${JSON.stringify(picked(name, after))}: an agent too`
      );
    }
    written += input.unnamed(name) ? 0 : 1;
  }
  // (Each kind is met: names that can be written, and names that cannot.)
  assert.ok(
    written > COUNT / 4 && written < COUNT,
    `${written} of ${COUNT} can be written`
  );
  // The daemon: one file a message, then three at once.
  const alone = all.map(name => ['look', [name]]);
  const three = [];
  for (let n = 0; n + 2 < all.length; n += 3)
    three.push(['', all.slice(n, n + 3)]);
  const { frames } = daemon({ frames: [...alone, ...three] });
  [...alone, ...three].forEach(([, files], n) => {
    const got = read(frames[n].text);
    const may = files.map(folder);
    for (const one of got)
      assert.ok(
        may.includes(one),
        `the daemon wrote ${JSON.stringify(frames[n].text)}`
      );
    const whole = [
      ...new Set(files.filter(name => !input.unnamed(name)).map(folder)),
    ];
    assert.deepEqual(
      [...got].sort(),
      [...whole].sort(),
      JSON.stringify(frames[n].text)
    );
    assert.equal(
      frames[n].told.length,
      files.length - files.filter(name => !input.unnamed(name)).length
    );
    assert.deepEqual(
      files.reduce((left, name) => left.filter(one => others(one, name).length), agents(frames[n].text).map(one => `@${one}`)),
      [],
      `the daemon wrote ${JSON.stringify(frames[n].text)}: an agent too`
    );
  });
});

// -- the pane ---------------------------------------------------------------------------------

// A text typed into the box, and its file search answered (the pause before a search
// goes out is not waited for; the pane's other clocks are left as they are).
async function typed(c, cx, text) {
  const after = cx.timer.after;
  cx.timer.after = (_ms, fn) => fn(cx);
  c.setText(text, cx);
  await cx.settle();
  cx.timer.after = after;
}

test('6S1 the "@" list leaves such a file out and says so under its rows, also when it was the only one found', async () => {
  farSide({
    bridge: {
      files: args =>
        args[args.indexOf('--query') + 1] === 'read'
          ? { items: ['docs/a @/tmp/other/secret.txt b/readme.md'] }
          : {
              items: [
                'src/a.js',
                'docs/a @/tmp/other/secret.txt b/readme.md',
                'x" @/tmp/y "z.md',
                'my notes.txt',
              ],
            },
    },
  });
  const { v, cx } = await realPane();
  const c = v.composer;
  await typed(c, cx, '@');
  assert.deepEqual(c.fileItems, ['src/a.js', 'my notes.txt']);
  assert.ok(
    texts(v.render(cx)).includes(
      '↵ or tab to pick · 2 not listed (names Claude Code would misread)'
    ),
    'the list says that two are not in it, and why'
  );
  // The only file found is such a one: the list is there to say so, and no key takes a row.
  await typed(c, cx, '@read');
  assert.deepEqual(c.fileItems, []);
  assert.ok(
    texts(v.render(cx)).includes('1 not listed: it has a blank and an "@" in its name')
  );
  c.listKey('down', cx);
  c.listKey('tab', cx);
  assert.equal(c.text(), '@read');
  // Esc closes it as any list.
  c.escape(cx);
  assert.equal(c.menu(), null);
  // Nothing left out, nothing said.
  farSide({ bridge: { files: { items: ['src/a.js'] } } });
  const plain = await realPane();
  await typed(plain.v.composer, plain.cx, '@');
  assert.deepEqual(plain.v.composer.fileItems, ['src/a.js']);
  assert.ok(
    !texts(plain.v.render(plain.cx)).some(text => /not listed/.test(text))
  );
});

test('6S1 a dropped file with such a name is refused with the reason; a picture and a file for another machine go under another name', async () => {
  const BAD = '/w/notes @.env';
  farSide();
  const { v, cx } = await realPane();
  const c = v.composer;
  c.dropped([BAD, '/w/notes.txt'], cx);
  assert.deepEqual(
    c.files.map(f => f.path),
    ['/w/notes.txt']
  );
  assert.equal(
    c.error,
    'Not attached: notes @.env has a blank and an "@" in its name. Rename it first.'
  );
  // The rule reads the whole path: a folder's name is said as the folder's.
  c.dropped(['/w/a #b/readme.md'], cx);
  assert.equal(c.error, 'Not attached: readme.md is in a folder that has a "#" in its name.');
  assert.ok(c.error.length <= 80, 'a short line');
  const far = await realPane({ machine: 'cloudtop' });
  far.v.composer.attach(BAD, far.cx);
  far.v.composer.attach('/w/shot @.env.png', far.cx);
  assert.equal(far.v.composer.files.length, 2);
  assert.equal(far.v.composer.error, null);
});
