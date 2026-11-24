// tools/test.sh node test/enter17-reads.test.mjs
// 9H1: what Enter does with the box's words has one owner, commands.js `reads`. The
// decision was an inline chain in composer.js `submitText`, with six copies kept by hand
// "as Enter asks" (`runsHere`, `runsTyped`, `saidHere`, `modeOf`, `commandIn`, `plain`),
// and each copy that fell behind was a defect: 7C1, 7C10, 8C2, 8S4, 8C5, 8C6, 9C2, 9C4.
// One table: the inputs of those eight, and the cases where the copies gave two answers.
//   kind    what Enter does with the words now: 'shell' | 'pane' | 'claude' | 'words'
//   begins  what they begin as, whatever is behind them or attached with them (asked
//           where more may come behind them: words put above a draft, a quote)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { COMMANDS, commandNamed, reads, runsHere, runsTyped, saidHere } =
  await import('../mod/commands.js');
const { modeOf } = await import('../mod/input.js');

const TOKEN = '[Pasted text #1 +32 lines]';
const LOG = `!pip install x\n${'line\n'.repeat(30)}end`;
const CD = `/cd /tmp\n${'line\n'.repeat(30)}end`;
const COMPACT = `/compact\n${'line\n'.repeat(13)}end`;
const KNOWN = [
  { name: 'compact' },
  { name: 'context' },
  { name: 'review', aliases: ['rv'] },
];

// [what it is, typed, { files, commands, said }, what `reads` answers (the fields named)]
const TABLE = [
  // -- plain cases
  ['words', 'hello', {}, { kind: 'words', begins: null, text: 'hello' }],
  [
    'a shell line',
    '!ls -la',
    {},
    { kind: 'shell', begins: 'shell', line: '!ls -la' },
  ],
  [
    'a command of the pane',
    '/cd /tmp',
    {},
    { kind: 'pane', begins: 'pane', name: 'cd', args: '/tmp' },
  ],
  [
    '…by another name of it',
    '/new',
    {},
    { kind: 'pane', name: 'new', command: commandNamed('clear'), args: '' },
  ],
  [
    'a command of Claude Code',
    '/compact now',
    { commands: KNOWN },
    {
      kind: 'claude',
      begins: 'claude',
      name: 'compact',
      known: true,
      text: '/compact now',
    },
  ],
  [
    '…by another name of it',
    '/rv this',
    { commands: KNOWN },
    { kind: 'claude', name: 'rv', known: true },
  ],
  // -- 7C1: a long paste that begins with "!" (or a command's name) stood in the box as
  // a token: words, written out.
  [
    '7C1 a paste that begins with "!"',
    TOKEN,
    { said: LOG },
    { kind: 'words', begins: null, text: LOG },
  ],
  [
    '7C1 a paste that begins with a command of the pane',
    TOKEN,
    { said: CD },
    { kind: 'words', begins: null, text: ` ${CD}` },
  ],
  [
    '7C1 a "!" typed before a paste is a shell line',
    `!${TOKEN}`,
    { said: `!${LOG}` },
    { kind: 'shell', line: `!${LOG}` },
  ],
  // -- 7C10: written out, a paste that begins with "/" and a name is taken for that
  // command by Claude Code: it goes with a blank first. A name the person typed is his.
  [
    '7C10 a paste that begins with a command of Claude Code',
    TOKEN,
    { said: COMPACT, commands: KNOWN },
    { kind: 'words', text: ` ${COMPACT}` },
  ],
  [
    '7C10 the name typed, a paste behind it',
    `/compact ${TOKEN}`,
    { said: `/compact ${LOG}`, commands: KNOWN },
    { kind: 'claude', name: 'compact', text: `/compact ${LOG}` },
  ],
  [
    '7C10 a "/" typed, the name pasted behind it',
    `/${TOKEN}`,
    { said: COMPACT, commands: KNOWN },
    { kind: 'words', text: ` ${COMPACT}` },
  ],
  [
    '7C10 words that begin with a blank keep it, and get no second',
    ' /context is the word',
    { commands: KNOWN },
    { kind: 'words', begins: null, text: ' /context is the word' },
  ],
  // -- 8C2: what the pane sent as a command ("/rename new name") is one by its shape.
  [
    '8C2 a command the pane sends for Claude Code',
    '/rename new name',
    {},
    { kind: 'pane', begins: 'pane', name: 'rename', args: 'new name' },
  ],
  // -- 8S4: a name and its blank: what comes behind is the command's words.
  [
    '8S4 a name of the pane and a blank',
    '/rename ',
    {},
    { kind: 'pane', begins: 'pane', args: '' },
  ],
  ['8S4 the same of the aside', '/btw ', {}, { begins: 'pane' }],
  [
    '8S4 a name Claude Code listed',
    '/compact ',
    { commands: KNOWN },
    { begins: 'claude', known: true },
  ],
  [
    '8S4 a name nobody knows: sent as typed, and Claude Code reads it as words',
    '/nonsense is what',
    { commands: KNOWN },
    { kind: 'claude', begins: 'claude', known: false },
  ],
  // -- 8C5, 8C6: a blank before the "!" or the "/" makes words.
  [
    '8C5 a blank before a command of the pane',
    ' /cd /tmp',
    {},
    { kind: 'words', begins: null, text: ' /cd /tmp' },
  ],
  [
    '8C5 a blank before "!"',
    ' !ls',
    {},
    { kind: 'words', begins: null, text: ' !ls' },
  ],
  [
    '8C6 a line break before a command',
    '\n/clear',
    {},
    { kind: 'words', begins: null, text: '\n/clear' },
  ],
  // -- 9C2: /plan, /fork, /background keep what is behind their name in the box.
  [
    '9C2 /plan and a paste',
    `/plan ${TOKEN}`,
    { said: `/plan ${LOG}` },
    { kind: 'pane', name: 'plan', args: LOG, rest: 6 },
  ],
  [
    '9C2 /bg and words',
    '/bg  go on',
    {},
    {
      kind: 'pane',
      name: 'bg',
      command: commandNamed('background'),
      args: 'go on',
      rest: 5,
    },
  ],
  [
    '9C2 /fork alone',
    '/fork',
    {},
    { kind: 'pane', name: 'fork', args: '', rest: 5 },
  ],
  [
    '9C2 the words on the next line',
    '/plan\nlook here',
    {},
    { kind: 'pane', args: 'look here', rest: 6 },
  ],
  [
    'another command gets a paste written out',
    `/btw ${TOKEN}`,
    { said: `/btw ${LOG}` },
    { kind: 'pane', name: 'btw', args: LOG },
  ],
  // -- 9C4: a line break inside the words is theirs.
  [
    '9C4 a line break in the words',
    'foo\nbar',
    {},
    { kind: 'words', text: 'foo\nbar' },
  ],

  // -- Where the copies gave two answers.
  // A lone "!": `runsTyped` and `modeOf` said a shell line, `plain` said "not words",
  // `submitText` sent it to Claude as words. Enter's answer: words. It still begins a
  // shell line: with a draft under it, it would run the draft.
  ['a lone "!"', '!', {}, { kind: 'words', begins: 'shell', text: '!' }],
  ['a "!" and blanks', '!  ', {}, { kind: 'words', begins: 'shell' }],
  // With a file: `submitText` sends words with the file, whatever they begin with;
  // `plain` and `modeOf` did not know of files.
  [
    'a "!" line with a file',
    '!ls',
    { files: true },
    { kind: 'words', begins: 'shell', text: '!ls' },
  ],
  [
    'a command of the pane with a file: sent as typed',
    '/rename x',
    { files: true },
    {
      kind: 'claude',
      begins: 'pane',
      name: 'rename',
      text: '/rename x',
    },
  ],
  [
    'a screen of the terminal with a file: sent as typed',
    '/doctor',
    { files: true },
    { kind: 'claude' },
  ],
  // A screen of the terminal: read as any other name for Claude Code. (Whether a name
  // is a command of the terminal's is said in one place, for Enter: builtins.js
  // `named`, 24C2. `reads` said it too, as `screen`, by a table of its own.)
  // (`submitText` looked at the names only, `commandIn` at the other names too: a name
  // Claude Code lists as another name of a command is one it knows.)
  [
    'a screen of the terminal',
    '/doctor',
    {},
    { kind: 'claude', begins: 'claude', known: false },
  ],
  [
    '…that Claude Code listed',
    '/doctor',
    { commands: [{ name: 'doctor' }] },
    { kind: 'claude', known: true },
  ],
  [
    '…that Claude Code listed as another name',
    '/doctor',
    { commands: [{ name: 'checks', aliases: ['doctor'] }] },
    { kind: 'claude', known: true },
  ],
  // A "/" that names nothing: `plain` said "not words", `submitText` sent it as it is.
  [
    'a "/" and a blank',
    '/ foo',
    {},
    { kind: 'words', begins: null, text: '/ foo' },
  ],
  ['a "/" alone', '/', {}, { kind: 'words', begins: null, text: '/' }],
  ['nothing', '', {}, { kind: 'words', begins: null, text: '' }],
];

test('reads: the eight defects and the cases where the copies differed, one table', () => {
  for (const [what, typed, given, want] of TABLE) {
    const got = reads(typed, given);
    for (const [key, value] of Object.entries(want))
      assert.deepEqual(
        got[key],
        value,
        `${what} (${JSON.stringify(typed.slice(0, 40))}): ${key}`
      );
  }
});

test('reads: with nothing given it is the text alone, and anything but a string is no words', () => {
  assert.deepEqual(reads('hello'), {
    kind: 'words',
    begins: null,
    text: 'hello',
  });
  assert.equal(reads(null).kind, 'words');
  assert.equal(reads(undefined, {}).text, '');
});

test('the box shows a shell line exactly where the words begin as one (input.js `modeOf`)', () => {
  // (Each held against the rule itself, the first character: `reads` asks `modeOf`,
  // and compared with each other the two agreed whatever `modeOf` answered.)
  const texts = [
    ...TABLE.map(row => row[1]),
    '!',
    '! ls',
    '!\nls',
    ' !ls',
    '\n!ls',
    '\t!ls',
    'a!ls',
    '/!ls',
    '¡ls',
    '',
  ];
  assert.ok(texts.filter(text => text[0] === '!').length >= 4);
  for (const text of texts) {
    const what = JSON.stringify(text.slice(0, 40));
    assert.equal(modeOf(text) === 'bash', text[0] === '!', what);
    assert.equal(reads(text).begins === 'shell', text[0] === '!', what);
  }
});

// The pane's commands that go to Claude Code as typed, read from where they are sent
// (`v.say`, `this.say`): `saidHere` knows a row for one of the pane's by this list.
const SAID = await (async () => {
  const { readFile } = await import('node:fs/promises');
  const names = new Set();
  for (const file of ['commands.js', 'main.js', 'sheets.js', 'composer.js'])
    for (const [, name] of (await readFile(new URL(`../mod/${file}`, import.meta.url), 'utf8')).matchAll(/\.say\(`\/([a-z-]+)/g))
      names.add(name);
  return [...names].sort();
})();

test('the commands the pane says to Claude Code are the ones `saidHere` knows, and no other of its commands', () => {
  assert.deepEqual(SAID, ['color', 'config', 'effort', 'mcp', 'output-style', 'rename']);
  // ("/effort" is Claude Code's own command, said by the pane's control: no command of the pane's.)
  for (const name of SAID) assert.equal(saidHere(`/${name} x`), Boolean(commandNamed(name)), name);
  assert.equal(commandNamed('effort'), undefined);
  // 13S4: a row that begins as another of the pane's commands was sent by nobody here.
  for (const text of ['/mode bypass', '/add-dir /', '/terminal', '/clear', '/rename x\n\nplease go on'])
    assert.equal(saidHere(text), false, text);
});

test('the predicates are that one answer, asked', () => {
  for (const [what, typed, given] of TABLE) {
    const { begins } = reads(typed, given);
    assert.equal(
      runsTyped(typed),
      begins === 'shell' || begins === 'pane',
      what
    );
    // (Of the pane's commands only those it sends to Claude Code as typed, on one line.)
    const read = reads(typed);
    assert.equal(
      saidHere(typed),
      read.begins === 'pane' && SAID.includes(read.command?.name ?? read.name) && !typed.includes('\n'),
      what
    );
  }
  // (What the model suggests is held to the stricter reading: a blank before it or not.)
  for (const text of [' /rename x', '\n!ls', '!ls', '/clear', '!'])
    assert.equal(runsHere(text), true, text);
  for (const text of ['hello', ' /compact', '/compact', '/ foo', ''])
    assert.equal(runsHere(text), false, text);
  assert.equal(runsHere(null), false);
});

test('/plan, /fork and /background are the commands that keep the words behind their name', () => {
  assert.deepEqual(
    COMMANDS.filter(c => c.keeps).map(c => c.name),
    ['plan', 'fork', 'background']
  );
});

// -- the pane carries that answer out -------------------------------------------------------

const { farSide } = await import('./stubs/far.mjs');
const { holdClock, realPane, storage } = await import('./stubs/pane.mjs');
const { appHome } = await import('herdr');
await import('../mod/main.js');

holdClock();

const users = far => far.asked.filter(a => a.op === 'user').map(a => a.text);
const types = (c, cx, text) => {
  c.setValue(text);
  c.changed(cx);
};
async function pane(t) {
  const kept = storage();
  t.after(() => kept.end());
  const far = farSide();
  // (The app's folder of a test that keeps files has no sender.)
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  return { far, v, cx, c: v.composer };
}
const FILE = { name: 'a.txt', path: '/w/a.txt', there: Promise.resolve('/there/a.txt') };

test('/plan takes only its name out of the box: the words behind it stay as they stand, a paste behind its own token, and are the kept draft at once', async t => {
  const { v, cx, c } = await pane(t);
  const pasted = `${'a line of the paste\n'.repeat(20)}its end`;
  const token = c.fold(pasted);
  const n = [...c.pastes.keys()][0];
  types(c, cx, `/plan  look at ${token} first`);
  await c.submit(cx, { person: true });
  assert.equal(c.text(), `look at ${token} first`, 'the token is the one that stood there');
  assert.deepEqual([...c.pastes], [[n, pasted]], 'and its paste is the one behind it');
  assert.equal(c.said(), `look at ${pasted} first`);
  assert.equal(c.keeps.draft.get(), `look at ${token} first`, 'kept at once');
  assert.equal(v.error ?? null, null);
});

test('…the same from the box\'s own Enter, whose line break is no part of what stays', async t => {
  const { cx, c } = await pane(t);
  const token = c.fold(`!ls\n${'more\n'.repeat(20)}end`);
  types(c, cx, `/bg ${token}`);
  types(c, cx, `/bg ${token}\n`);
  await c.submit(cx, { person: true, enter: true });
  assert.equal(c.text(), token);
  assert.equal(c.pastes.size, 1);
  assert.equal(c.mode, null, 'no shell line in the box');
});

test('…and with nothing behind the name the box is empty, as after any command', async t => {
  const { cx, c } = await pane(t);
  types(c, cx, '/plan');
  await c.submit(cx, { person: true });
  assert.equal(c.text(), '');
  assert.equal(c.keeps.draft.get() ?? '', '');
});

test('a shell line in the box is run by the daemon on Enter, and Claude is sent none of it', async t => {
  const { far, v, cx, c } = await pane(t);
  types(c, cx, '!ls -la');
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    far.asked.filter(a => a.op === 'bash').map(a => a.command),
    ['ls -la']
  );
  assert.deepEqual(users(far), []);
  assert.equal(c.text(), '');
  assert.equal(v.error ?? null, null);
});

test('a command that sends the box\'s words reads the box as Enter does: a "/" that names nothing, a "!" line with a file are words', async t => {
  for (const [text, files] of [
    ['/ foo', []],
    ['!ls', [FILE]],
  ]) {
    const { far, v, cx, c } = await pane(t);
    types(c, cx, text);
    c.files = files;
    assert.equal(c.plain(), true, text);
    await v.command('send', cx);
    await cx.settle();
    assert.deepEqual(users(far), [text], text);
    assert.equal(far.asked.filter(a => a.op === 'bash').length, 0, text);
    assert.equal(v.error ?? null, null, text);
  }
});

test('…a lone "!" is an empty shell line to it as to Enter: nothing is sent, and nothing is said', async t => {
  for (const files of [[], [FILE]]) {
    const { far, v, cx, c } = await pane(t);
    types(c, cx, '!');
    c.files = files;
    await v.command('send', cx);
    await cx.settle();
    assert.deepEqual(far.asked.filter(a => a.op === 'user' || a.op === 'bash'), []);
    assert.equal(v.error ?? null, null);
    assert.equal(c.text(), '!');
    assert.equal(c.files.length, files.length);
  }
});

test('…and takes none of what Enter carries out, nor a name the list may still complete', async t => {
  for (const text of ['!ls', '/clear', '/cd /tmp', '/compact now', '/', '/cle', '/nonsense']) {
    const { far, v, cx, c } = await pane(t);
    types(c, cx, text);
    assert.equal(c.plain(), false, text);
    await v.command('send', cx);
    await cx.settle();
    assert.deepEqual(far.asked, [], text);
    assert.match(v.error, /press Enter in the pane/, text);
  }
});

test('Enter on a lone "!" sends nothing; one that comes back above a draft is behind a token, and runs nothing', async t => {
  const { far, cx, c } = await pane(t);
  types(c, cx, '!');
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(far.asked.filter(a => a.op === 'user' || a.op === 'bash'), []);
  assert.equal(c.text(), '!');
  types(c, cx, 'rm -rf build');
  c.above([{ text: '!' }], cx);
  assert.match(c.text(), /^\[Pasted text #\d+[^\]]*\]\nrm -rf build$/);
  assert.equal(c.mode, null, 'no shell line made of the draft');
});

test('a screen of the terminal that Claude Code lists as another name of a command is sent, not refused', async t => {
  // (With words behind the name: for the name alone the "/" list is open, and Enter
  // takes its pick, the command by its first name.)
  // (26H11: "/theme", where this said "/doctor": 2.1.331 runs /doctor headless, and
  // the table of before the program is read has it no more.)
  const { far, v, cx, c } = await pane(t);
  v.session.state.commands = [{ name: 'looks', aliases: ['theme'] }];
  types(c, cx, '/theme now');
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(users(far), ['/theme now']);
  assert.equal(c.error, null);
  // (Not listed: it is the terminal's, and his Enter is for a terminal. 24C2: the
  // pane said "/theme opens a screen in the terminal…" and cleared the box. This
  // test's app folder has no helper to ask how the conversation is started, so the
  // hand-over is refused in /terminal's words, and the line is his again.)
  v.session.state.commands = [];
  types(c, cx, '/theme now');
  await c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(users(far), ['/theme now'], 'nothing more went');
  assert.match(String(v.error ?? c.error), /^Not opened in a terminal: /);
  assert.equal(c.text(), '/theme now');
});

test('a quote is refused behind a command\'s name as before: the pane\'s, one Claude Code listed; not behind a name nobody knows', async t => {
  const { v, c } = await pane(t);
  v.session.state.commands = [{ name: 'compact' }, { name: 'review', aliases: ['rv'] }];
  for (const text of ['/rename ', '/btw what', '/compact ', '/rv this', '/cd'])
    assert.equal(c.commandIn(text), true, text);
  for (const text of ['/nonsense is', ' /rename x', '/ foo', '/', 'hello', '!ls', ''])
    assert.equal(c.commandIn(text), false, JSON.stringify(text));
});
