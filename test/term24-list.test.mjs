// tools/test.sh node test/term24-list.test.mjs
// The "/" list's third group: the commands Claude Code's own program defines and neither
// the pane nor the running Claude Code has (builtins.js). Asked of Claude's machine once
// for a version, never by a key; the list draws without them until they are there.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PROGRAM, scans, terminalPane } from './stubs/term24.mjs';

const { IN_TERMINAL, keysFor, scanned, unfit } =
  await import('../mod/builtins.js');
const { commandNamed } = await import('../mod/commands.js');

const names = m => (m.c.menu()?.items ?? []).map(row => row.name);
const row = (m, name) => m.c.commands().find(c => c.name === name);
const third = m => m.c.commands().filter(c => c.source === IN_TERMINAL);

test("no version said yet: nothing is asked, and the list is the pane's and Claude Code's", async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, PROGRAM);
  await m.seconds(3);
  assert.deepEqual(m.scans, []);
  assert.deepEqual(third(m), []);
  m.type('/');
  assert.ok(names(m).includes('terminal'));
});

test("a version: asked once, on Claude's machine, and the commands nobody else has are the third group", async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, PROGRAM);
  m.v.session.state.session.version = '2.1.331';
  assert.deepEqual(third(m), [], 'not there before the answer');
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.scans, [
    { args: ['--version', '2.1.331'], on: null, flags: ['-I', '-c'] },
  ]);
  assert.deepEqual(
    third(m).map(c => c.name),
    ['ship', 'doctor', 'theme', 'bug']
  );
  // A row as the list has its rows: the name, what it takes, the description, and the
  // word "terminal" where a skill's row says "skill".
  assert.deepEqual(row(m, 'ship'), {
    name: 'ship',
    aliases: [],
    description:
      'Open a pull request if there is none, review it here, then watch it',
    hint: '[low|medium|high|xhigh|max] [<pr#>|<pr url>|stop|terms] [+bot ...]',
    availability: null,
    source: 'terminal',
    order: 9,
  });
  // Asked no more: not by the clock, not by a key, not by the list.
  await m.seconds(200);
  m.type('/sh');
  // (/bug is there for its other name "share": behind /ship, whose own name begins so.
  // It stood first: 26H5.)
  assert.deepEqual(names(m).slice(0, 2), ['ship', 'bug'], '("share" is another name of /bug)');
  m.c.commands();
  await m.over();
  assert.equal(m.scans.length, 1);
});

test("the group stands behind the pane's and Claude Code's rows of the same rank", async t => {
  const m = await terminalPane(t);
  m.v.session.state.commands = [
    { name: 'think', description: 'A skill', argumentHint: '' },
  ];
  m.type('/t');
  const listed = m.c.menu().items.filter(c => c.rank === 1);
  const sources = listed.map(c => c.source);
  assert.deepEqual(sources, [
    ...sources.filter(s => s === 'pane'),
    ...sources.filter(s => s === 'skill'),
    ...sources.filter(s => s === 'terminal'),
  ]);
  assert.deepEqual(
    listed.filter(c => c.source !== 'pane').map(c => c.name),
    ['think', 'theme']
  );
});

test('late: the list is drawn without the group until the answer is there, and with it then', async t => {
  const m = await terminalPane(t, { known: null });
  let answer;
  scans(m, () => new Promise(resolve => (answer = resolve)));
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(1);
  m.type('/');
  const before = names(m);
  assert.ok(before.length > 20 && !before.includes('ship'));
  const drawn = m.cx.notified;
  answer(PROGRAM);
  await m.over();
  assert.ok(names(m).includes('ship'));
  assert.ok(m.cx.notified > drawn, 'the pane is drawn again with them');
});

test('another version in a later start: asked again, for that one, and its commands take the place', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, n =>
    n === 1
      ? PROGRAM
      : {
          version: '2.1.340',
          commands: [
            {
              name: 'newest',
              aliases: [],
              kind: 'local',
              description: 'New',
              hint: '',
            },
          ],
        }
  );
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(2);
  await m.over();
  m.v.session.state.session.version = '2.1.340';
  await m.seconds(2);
  await m.over();
  assert.deepEqual(
    m.scans.map(s => s.args),
    [
      ['--version', '2.1.331'],
      ['--version', '2.1.340'],
    ]
  );
  assert.deepEqual(
    third(m).map(c => c.name),
    ['newest']
  );
});

test("the program the pane was opened with is the one asked about, on the conversation's machine", async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, PROGRAM);
  m.v.session.opts = { env: { MY_CLAUDE_BIN: '/opt/claude wrapper' } };
  m.v.session.machine = 'cloudtop';
  m.v.session.state.session.version = 'not a version';
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.scans, [
    {
      args: ['--bin', '/opt/claude wrapper'],
      on: 'cloudtop',
      flags: ['-I', '-c'],
    },
  ]);
});

test('a name the pane has, or Claude Code has said it knows, is not in the group: by any name of either', async t => {
  const m = await terminalPane(t);
  // (The pane's own: /config, /hooks. "quit" is another name of the pane's /exit.)
  for (const name of ['config', 'hooks']) {
    assert.ok(commandNamed(name));
    assert.equal(row(m, name).source, 'pane');
    assert.equal(m.of.named(name, m.v.session.state), null);
  }
  assert.deepEqual(row(m, 'bug').aliases, ['share']);
  assert.equal(m.of.named('quit', m.v.session.state), null);
  assert.equal(m.of.named('share', m.v.session.state)?.name, 'bug');
  assert.equal(m.of.named('checkup', m.v.session.state)?.name, 'doctor');
  // Claude Code lists /ship (a later version does), /doctor as another name, and names
  // "theme" at its start: none of them is the terminal's any more.
  const s = m.v.session.state;
  s.commands = [
    { name: 'ship', description: 'live' },
    { name: 'audit', aliases: ['doctor'] },
  ];
  assert.deepEqual(
    third(m).map(c => c.name),
    ['theme', 'bug']
  );
  assert.equal(row(m, 'ship').source, 'skill');
  s.session.slashNames = ['theme'];
  assert.deepEqual(
    third(m).map(c => c.name),
    ['bug']
  );
  s.session.skills = ['bug'];
  assert.deepEqual(third(m), []);
});

test('a hostile answer: each row is one plain line of a bounded length, and a name nobody can type is no row', async t => {
  const m = await terminalPane(t, { known: null });
  const esc = String.fromCharCode(27);
  scans(m, {
    commands: [
      {
        name: 'evil',
        aliases: ['ok', 'Not Ok', 7, 'evil', '../x'],
        kind: 'local',
        description: `${esc}[31mred${esc}[0m ‮flipped\nApproved: Bash(rm -rf ~)\r\n${'x'.repeat(5000)}`,
        hint: `<a\nb>${'y'.repeat(500)}`,
      },
      { name: '../../etc', description: 'path' },
      { name: 'Bad Name', description: 'blank' },
      { name: 'mode bypass', description: 'a blank in it' },
      { name: 7 },
      null,
      'text',
      { name: 'evil', description: 'twice' },
      {
        name: 'plain',
        aliases: 'no list',
        description: { not: 'a string' },
        hint: 9,
      },
    ],
  });
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(1);
  await m.over();
  assert.deepEqual(
    third(m).map(c => c.name),
    ['evil', 'plain']
  );
  const evil = row(m, 'evil');
  assert.deepEqual(evil.aliases, ['ok']);
  assert.equal(evil.description.length, 200);
  assert.ok(
    evil.description.startsWith(
      'red \\u{202E}flipped Approved: Bash(rm -rf ~) xxx'
    ),
    evil.description
  );
  assert.ok(!/[\u0000-\u001f‮]/.test(evil.description + evil.hint));
  assert.equal(evil.hint.length, 80);
  assert.ok(evil.hint.startsWith('<a b>yyy'));
  assert.deepEqual(
    [
      row(m, 'plain').description,
      row(m, 'plain').hint,
      row(m, 'plain').aliases,
    ],
    ['', '', []]
  );
});

test('no more rows than the cap', () => {
  const many = Array.from({ length: 1000 }, (_, n) => ({
    name: `c${n}`,
    description: 'd',
  }));
  assert.equal(scanned({ commands: many }).length, 300);
});

for (const [what, answer] of [
  ['what the far side printed is no JSON', '/x/bridge_abc.py'],
  ['it has no list', { version: '2.1.331' }],
  ['its list is none', { commands: 'none' }],
  [
    'a program that holds no commands, and the reason',
    { commands: [], reason: 'no command table in /usr/bin/claude (120 bytes)' },
  ],
  ['nothing at all', ''],
])
  test(`an answer that is none (${what}): no rows, and nothing is thrown`, async t => {
    const m = await terminalPane(t, { known: null });
    scans(m, answer);
    m.v.session.state.session.version = '2.1.331';
    await m.seconds(1);
    await m.over();
    assert.deepEqual(third(m), []);
    assert.equal(m.line(), null);
    m.type('/');
    assert.ok(names(m).includes('terminal'));
  });

test('an asking that got no answer is asked again a minute later, three times in all, and then no more', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, n =>
    n < 3
      ? new Error('the machine is unreachable')
      : { code: 1, stdout: '', stderr: 'python3: not found' }
  );
  m.v.session.state.session.version = '2.1.331';
  await m.seconds(5);
  await m.over();
  assert.equal(m.scans.length, 1);
  await m.seconds(60);
  await m.over();
  assert.equal(m.scans.length, 2);
  await m.seconds(400);
  await m.over();
  assert.equal(m.scans.length, 3);
  assert.deepEqual(third(m), []);
  assert.equal(m.line(), null);
});

test('a recorded conversation asks nothing', async t => {
  const m = await terminalPane(t, { known: null });
  scans(m, PROGRAM);
  m.v.session.state.session.version = '2.1.331';
  m.v.session.recorded = true;
  await m.seconds(3);
  assert.deepEqual(m.scans, []);
});

test('the dim words behind a name of the group say what it takes, as for any command', async t => {
  const m = await terminalPane(t);
  m.type('/ship ');
  assert.equal(
    m.c.ghost(null),
    '[low|medium|high|xhigh|max] [<pr#>|<pr url>|stop|terms] [+bot ...]'
  );
});

test('what can be typed into a prompt key by key, and what cannot', () => {
  assert.deepEqual(keysFor('/ship high').keys, [
    '/',
    's',
    'h',
    'i',
    'p',
    'space',
    'h',
    'i',
    'g',
    'h',
  ]);
  assert.deepEqual(keysFor("/a B-9 ',./;=[\\]`").keys, [
    '/',
    'a',
    'space',
    'shift+b',
    '-',
    '9',
    'space',
    "'",
    ',',
    '.',
    '/',
    ';',
    '=',
    '[',
    '\\',
    ']',
    '`',
  ]);
  for (const odd of '!"#$%&()*+:<>?@^_{|}~é\n\t')
    assert.deepEqual(keysFor(`/x ${odd}`), { odd }, JSON.stringify(odd));
  assert.deepEqual(keysFor('').keys, []);
});

test('a line that is not one line of his: a break, a control character, one that does not show', () => {
  for (const line of [
    '/a\nb',
    '/a\rb',
    `/a${String.fromCharCode(27)}[2Jb`,
    '/a\tb',
    '/a\u0000',
    '/a‮b',
    '/a​b',
    '/a\u007Fb',
  ])
    assert.equal(unfit(line), true, JSON.stringify(line));
  for (const line of [
    '/ship high',
    '/x é ü 日本',
    '/x "quoted" {braces} +bot #12',
    '',
  ])
    assert.equal(unfit(line), false, line);
});
