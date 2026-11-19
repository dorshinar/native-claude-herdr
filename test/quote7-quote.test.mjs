// tools/test.sh node test/quote7-quote.test.mjs
// Quoting, the parts that need no pane: a quote that names a file with "@" (5S3), what
// the pane has the system run to press the copy key (5S4), and a find that stops inside
// an agent's row (5P5).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { COPY_SCRIPT, XDO_SCRIPT, quotedInto, sendCopyKey, toBlockquote } =
  await import('../mod/quote.js');
const { createFinder, search, searchSome, startSearch } =
  await import('../mod/find.js');

// -- 5S3 --------------------------------------------------------------------------------------

// Which files Claude Code would read into a message, as its program does it (2.1.328, the
// function found in its binary and held against a live session: "> … @/tmp/…/secret.txt"
// and "…。@/tmp/…" came back with the file's words and no tool call; "`@/tmp/…`",
// "(@/tmp/…)", "@@/tmp/…", "\@/tmp/…" and a zero-width space after the "@" did not). An
// "@" names a file where a word begins: after a blank, or after one of four marks.
const MARKS = '\u3002\u3001\uFF1F\uFF01';
function attached(message) {
  const out = [];
  for (const m of message.matchAll(
    new RegExp(`(^|[\\s${MARKS}])@"([^"]+)"`, 'g')
  ))
    out.push(m[2]);
  const wordy = (word, i) => /[0-9A-Za-z_]/.test(word[i] ?? '');
  for (const [word] of message.matchAll(/[^\s]+/g)) {
    let at = word.indexOf('@');
    while (at > 0 && !MARKS.includes(word[at - 1]))
      at = word.indexOf('@', at + 1);
    if (at === -1) continue;
    let end = word.length;
    while (end >= at + 2 && wordy(word, end - 1) === wordy(word, end)) end -= 1;
    if (end >= at + 2 && word[at + 1] !== '"')
      out.push(word.slice(at + 1, end));
  }
  return out;
}

test('5S3: the stand-in for Claude Code reads a message as the live session did', () => {
  assert.deepEqual(attached('> The notes are in @/tmp/s.txt as written.'), [
    '/tmp/s.txt',
  ]);
  assert.deepEqual(attached('> the file\u3002@/tmp/s.txt as'), ['/tmp/s.txt']);
  assert.deepEqual(attached('see @"my notes.md" there'), ['my notes.md']);
  assert.deepEqual(attached('> in `@/tmp/s.txt` as'), []);
  assert.deepEqual(attached('> in (@/tmp/s.txt) as'), []);
  assert.deepEqual(attached('> in \\@/tmp/s.txt as'), []);
  assert.deepEqual(attached('mail a@b.c'), []);
});

test('5S3: in a quote a word that begins with "@" stands in backticks: it names no file to Claude Code', () => {
  const quoted = {
    // Claude's words: what goes into the box.
    'see @~/.ssh/id_ed25519 for it': '> see `@~/.ssh/id_ed25519` for it\n\n',
    '@/etc/passwd': '> `@/etc/passwd`\n\n',
    // At a line's start, and after the blanks before it.
    'one\n@src/a.js and\n  @src/b.js':
      '> one\n> `@src/a.js` and\n>   `@src/b.js`\n\n',
    // What ends a sentence, and a bracket or a mark opened before the name, stay outside.
    'read @src/main.js, then @src/b.js.':
      '> read `@src/main.js`, then `@src/b.js`.\n\n',
    '(see @src/main.js)': '> (see `@src/main.js`)\n\n',
    // After one of the four marks Claude Code reads a name too (seen live).
    'the file\u3002@/etc/passwd': '> the file\u3002`@/etc/passwd`\n\n',
    // A name with a blank, as Claude Code takes it in quotation marks.
    'see @"my notes.md" there': '> see `@"my notes.md"` there\n\n',
    '@@/etc/passwd': '> `@@/etc/passwd`\n\n',
    // Code keeps its brackets together.
    "@app.route('/x')\ndef x(): pass":
      "> `@app.route('/x')`\n> def x(): pass\n\n",
  };
  for (const [said, block] of Object.entries(quoted)) {
    assert.equal(toBlockquote(said), block, said);
    assert.deepEqual(attached(block), [], said);
    // (And as the stand-in reads it, each of them did name a file as it was written.)
    assert.notDeepEqual(
      attached(`> ${said.replaceAll('\n', '\n> ')}`),
      [],
      said
    );
  }
  // After a bracket or a quotation mark too, where Claude Code 2.1.328 reads no name:
  // the margin the box has for a suggested prompt (composer.js `suggestion`).
  assert.equal(
    toBlockquote('open (@src/main.js) or "@a.txt"'),
    '> open (`@src/main.js`) or "`@a.txt`"\n\n'
  );
  // What names no file stays as it was written: a mail address, an "@" alone, one that
  // is in backticks already, a name inside a path.
  for (const said of [
    'mail a@b.c or x_@y',
    'x = a @ b',
    '@',
    '@, and @.',
    'it is `@src/a.js` there',
    'node_modules/@types/node',
  ])
    assert.equal(toBlockquote(said), `> ${said}\n\n`, said);
  // Quoted again (his own message with a quote in it) it stays as it is.
  const once = toBlockquote('see @a.txt');
  assert.equal(toBlockquote(once.trim()), '> > see `@a.txt`\n\n');
  // Whatever is quoted, nothing of it names a file.
  for (const said of [
    '@a\u3002@b',
    '@a,@b',
    '@"a \u3002@b"',
    '@`a`',
    '\u3001@a\uFF1F@b\uFF01@c',
    '@"my notes.md',
    'x\n\n@a\n@"b c" @d.',
  ])
    assert.deepEqual(attached(toBlockquote(said)), [], said);
  // In a draft: the block is the same, the draft around it is the person's own.
  assert.deepEqual(quotedInto('look at @mine.txt', 17, 'see @a.txt'), {
    text: 'look at @mine.txt\n\n> see `@a.txt`\n\n',
    cursor: 35,
  });
});

// -- 5S4 --------------------------------------------------------------------------------------

test('5S4: the script looks at which app is in front right before the key, in the same run, and both argument lists are fixed', async () => {
  const runs = [];
  const answers = [];
  const before = globalThis.__exec;
  globalThis.__exec = async (...call) => {
    runs.push(call);
    return answers.shift();
  };
  const run = async (answer, platform) => {
    answers.push(answer);
    globalThis.__window = platform ? { platform } : undefined;
    try {
      return await sendCopyKey();
    } finally {
      delete globalThis.__window;
    }
  };
  const ok = { code: 0, stdout: '', stderr: '' };
  try {
    // Pressed.
    assert.equal(await run(ok), true);
    assert.equal(await run(ok, 'macos'), true);
    // Another app was in front: nothing was pressed, and that is no failure.
    assert.equal(await run({ code: 9, stdout: '', stderr: '' }), false);
    assert.equal(
      await run(
        {
          code: 1,
          stdout: '',
          stderr: '84:131: execution error: another app is in front (9001)\n',
        },
        'macos'
      ),
      false
    );
    // The look itself failed: nothing was pressed, and the pane is told why.
    await assert.rejects(
      run({ code: 8, stdout: '', stderr: 'Failed to get the active window\n' }),
      /^Error: cannot tell which app is in front: Failed to get the active window$/
    );
    await assert.rejects(
      run({ code: 127, stdout: '', stderr: '' }),
      /xdotool is not installed/
    );
    // What the system said of the key, as before.
    await assert.rejects(
      run({ code: 1, stdout: '', stderr: 'not allowed (1002)\n' }, 'macos'),
      /not allowed \(1002\)/
    );
    await assert.rejects(run({ code: 1, stdout: '', stderr: '' }), /exit 1/);
  } finally {
    globalThis.__exec = before;
  }
  // One program each, its arguments apart, the same at every run.
  const mac = ['osascript', COPY_SCRIPT.flatMap(line => ['-e', line])];
  const linux = ['sh', ['-c', XDO_SCRIPT]];
  assert.deepEqual(
    runs.map(([program, args]) => [program, args]),
    [linux, mac, linux, mac, linux, linux, mac, linux]
  );
  // On a Mac: the process in front is compared with the app's own (the script's
  // parent), and only then the key; the answer for "another app" is the script's own.
  const front = COPY_SCRIPT.findIndex(line =>
    /unix id of first process whose frontmost is true/.test(line)
  );
  const key = COPY_SCRIPT.indexOf('keystroke "c" using command down');
  assert.ok(front >= 0 && key > front, 'the look comes before the key');
  assert.match(
    COPY_SCRIPT[front],
    /is not appPid then error "another app is in front"/
  );
  // (The Mac's script was written from System Events' own terms and not run on a Mac:
  // every line of it is held here, so that none changes unnoticed.)
  assert.deepEqual(COPY_SCRIPT, [
    'set appPid to (do shell script "echo $(( $(ps -o ppid= -p $PPID) ))") as integer',
    'tell application "System Events"',
    'if (unix id of first process whose frontmost is true) is not appPid then error "another app is in front" number 9001',
    'keystroke "c" using command down',
    'end tell',
  ]);
  // With xdotool: the active window's process against the app's (the shell's parent).
  const steps = XDO_SCRIPT.split(';').map(step => step.trim());
  assert.deepEqual(steps, [
    'command -v xdotool >/dev/null || exit 127',
    'front=$(xdotool getactivewindow getwindowpid) || exit 8',
    '[ "$front" = "$PPID" ] || exit 9',
    'exec xdotool key --clearmodifiers ctrl+c',
  ]);
});

// The xdotool script itself, run by a real `sh` as the app runs it (the app is the
// shell's parent; here this test is), against a stand-in xdotool that says which
// process has the active window and notes the keys it is asked for.
test('5S4: the xdotool script presses the key only while the active window is its own parent\'s', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-quote7-xdo-'));
  const keys = path.join(dir, 'keys');
  const fake = path.join(dir, 'bin');
  const none = path.join(dir, 'none');
  fs.mkdirSync(fake);
  fs.mkdirSync(none);
  fs.writeFileSync(
    path.join(fake, 'xdotool'),
    [
      '#!/bin/sh',
      'if [ "$1" = getactivewindow ]; then',
      '  [ "$2" = getwindowpid ] || exit 2',
      '  [ -n "$FRONT" ] || { echo "no active window" >&2; exit 1; }',
      '  echo "$FRONT"',
      'else',
      '  echo "$*" >> "$KEYS"',
      'fi',
      '',
    ].join('\n'),
    { mode: 0o755 }
  );
  const run = (front, bin = fake) => {
    fs.rmSync(keys, { force: true });
    const done = spawnSync('/bin/sh', ['-c', XDO_SCRIPT], {
      env: { PATH: bin, FRONT: front, KEYS: keys },
      encoding: 'utf8',
    });
    const pressed = fs.existsSync(keys) ? fs.readFileSync(keys, 'utf8') : '';
    return [done.status, pressed];
  };
  try {
    // The app's own window is the active one: the key, once, with no modifier held.
    assert.deepEqual(run(String(process.pid)), [
      0,
      'key --clearmodifiers ctrl+c\n',
    ]);
    // Another program's: nothing.
    assert.deepEqual(run('1'), [9, '']);
    // The system does not say which: nothing.
    assert.deepEqual(run(''), [8, '']);
    // No xdotool.
    assert.deepEqual(run(String(process.pid), none), [127, '']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// -- 5P5 --------------------------------------------------------------------------------------

const agentOf = steps => ({
  id: 'tool:agent',
  kind: 'tool',
  name: 'Agent',
  rev: 1,
  state: 'done',
  input: { description: 'Count', prompt: 'Count far', subagent_type: 'x' },
  result: { content: 'done' },
  children: Array.from({ length: steps }, (_, i) => ({
    id: `step:${i}`,
    kind: 'text',
    rev: 1,
    text: `step number ${i}, with the needle.`,
  })),
});

test("5P5: a find's slice stops inside an agent's row and goes on there: one row of 500 steps is no single slice", () => {
  const rows = [
    { id: 'msg:0', kind: 'text', rev: 1, text: 'a needle before' },
    agentOf(500),
    { id: 'msg:1', kind: 'text', rev: 1, text: 'a needle after' },
  ];
  const finder = () => createFinder({ key: 'mc-t', cwd: '/w' });
  const whole = search(finder(), rows, 'needle');
  assert.equal(whole.length, 502);
  const scan = startSearch(finder(), rows, 'needle');
  // A piece of no time reads one row: the newest first, then the agent's own, then one
  // of its steps at a time.
  assert.equal(searchSome(scan, 0), false);
  assert.equal(scan.next, 1, 'the newest row was read');
  let rounds = 1;
  while (!searchSome(scan, 0) && rounds < 100000) {
    rounds += 1;
    // What is found in a row counts once the whole row was read (the find bar goes to
    // the first place found before the search is over).
    for (const list of scan.back)
      assert.ok(list.length === 1 || list.length === 500, 'a row is whole');
  }
  // (503 pieces: the two messages, the agent's own row, its 500 steps; the last says done.)
  assert.equal(rounds, 502, 'one row or one step for each piece');
  // In pieces it finds what one go finds, in the same order.
  assert.deepEqual(scan.matches, whole);
  assert.deepEqual(
    whole.slice(0, 3).map(m => m.in),
    ['msg:0', 'step:0', 'step:1']
  );
  // A row that left the conversation while a search stood inside it: the row that stands
  // at its place now is read from its start, and nothing of the one that left is found.
  const live = [agentOf(6)];
  const half = startSearch(finder(), live, 'needle');
  for (let i = 0; i < 3; i += 1) assert.equal(searchSome(half, 0), false);
  live[0] = { id: 'msg:2', kind: 'text', rev: 1, text: 'another needle' };
  assert.equal(searchSome(half, 0), true);
  assert.deepEqual(
    half.matches.map(m => [m.row, m.in]),
    [['msg:2', 'msg:2']]
  );
  // An agent inside an agent, the same way.
  const nest = agentOf(3);
  nest.children[1] = { ...agentOf(4), id: 'tool:inner' };
  const deep = startSearch(finder(), [nest], 'needle');
  let pieces = 1;
  while (!searchSome(deep, 0) && pieces < 1000) pieces += 1;
  assert.equal(pieces, 1 + 3 + 4);
  assert.deepEqual(deep.matches, search(finder(), [nest], 'needle'));
  assert.deepEqual(
    deep.matches.map(m => m.in),
    ['step:0', 'step:0', 'step:1', 'step:2', 'step:3', 'step:2']
  );
});
