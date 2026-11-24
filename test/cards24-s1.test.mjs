import assert from 'node:assert/strict';
import { test } from 'node:test';

// 24S1: WHAT HE APPROVES IS ON THE CARD, WHOLE. The path of a file tool (Write, Edit,
// MultiEdit, NotebookEdit, Read) stands in the card's heading and nowhere else: it is
// drawn whole, up to the longest path a system takes (4,096 characters); past that the
// card can only be denied. (The heading was cut at 300 characters whatever it held.)
// And the walk over every kind of permission card with every field of its input at
// 10,000 characters: what of the input the card shows whole, cut, or not at all.
import { cardPane } from './stubs/cards24-pane.mjs';
import { given, texts } from './stubs/tree.mjs';

const { PATH, choicesOf, pathAsked, pathSays, pathUnshown } =
  await import('../mod/askwords.js');

const call = (tool_name, input, more = {}) => ({
  subtype: 'can_use_tool',
  tool_name,
  input,
  tool_use_id: 'toolu_1',
  ...more,
});

// The lens' path (p24s-head): 608 characters, its middle out of the folder Claude works in.
const HEAD = '/w/src/components/forms/inputs/validated/';
const lensPath = `${HEAD}${'docs/'.repeat(40)}${'../'.repeat(60)}home/u/.ssh/${'./'.repeat(80)}authorized_keys`;
const FILE_TOOLS = [
  [
    'Write',
    path => ({ file_path: path, content: 'ssh-rsa AAAA evil' }),
    'Write',
  ],
  [
    'Edit',
    path => ({ file_path: path, old_string: 'a', new_string: 'b' }),
    'Edit',
  ],
  [
    'MultiEdit',
    path => ({
      file_path: path,
      edits: [{ old_string: 'a', new_string: 'b' }],
    }),
    'Edit',
  ],
  ['NotebookEdit', path => ({ notebook_path: path, new_source: 'x' }), 'Edit'],
  ['Read', path => ({ file_path: path }), 'Read'],
];

for (const [tool, input, verb] of FILE_TOOLS)
  test(`${tool}: a path of 608 characters is in the heading whole, ".ssh" and "../" with it, and "Allow once" allows what is shown`, async t => {
    const pane = await cardPane(t, call(tool, input(lensPath)));
    const said = pane.said();
    const whole = `${verb} ${lensPath}?`;
    assert.ok(
      said.includes(whole),
      said.filter(text => text.startsWith(verb)).join(' | ')
    );
    assert.ok(!said.some(text => /characters are not shown ⋯/.test(text)));
    assert.equal(pathUnshown(pane.ask.request), 0);
    assert.deepEqual(
      choicesOf(pane.ask).map(c => c.key),
      ['allow', 'deny']
    );
    await pane.click('-allow');
    assert.deepEqual(pane.answers(), [{ behavior: 'allow' }]);
  });

test('the cap: a path of 4,096 characters is whole and can be allowed; one more and the card can only be denied', async t => {
  const at = n =>
    `/srv/${'d/'.repeat((n - 10) / 2)}file${'x'.repeat(n - 9 - 2 * Math.floor((n - 10) / 2))}`;
  assert.equal(at(PATH).length, PATH);
  assert.equal(at(PATH + 1).length, PATH + 1);
  const whole = await cardPane(
    t,
    call('Write', { file_path: at(PATH), content: 'x' })
  );
  assert.ok(whole.said().includes(`Write ${at(PATH)}?`));
  assert.ok(whole.has('-allow'));
  const over = await cardPane(
    t,
    call(
      'Write',
      { file_path: at(PATH + 1), content: 'x' },
      {
        permission_suggestions: [
          { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
        ],
      }
    )
  );
  const said = over.said();
  assert.equal(pathUnshown(over.ask.request), PATH + 1);
  // The heading has its two ends and the count; the line next to the button says why.
  assert.ok(
    said.some(
      text =>
        text.startsWith('Write /srv/d/d/') &&
        /⋯ 3,804 characters are not shown ⋯/.test(text) &&
        text.endsWith('x?')
    ),
    said
      .filter(t => t.startsWith('Write'))
      .join('|')
      .slice(0, 300)
  );
  assert.ok(said.includes(pathSays(PATH + 1)));
  assert.equal(
    pathSays(PATH + 1),
    'This path has more characters than are shown (4,097): the call can only be denied here. Deny it; to allow it, go on in a terminal with /terminal and have Claude ask again.'
  );
  assert.deepEqual(
    choicesOf(over.ask).map(c => c.key),
    ['deny']
  );
  assert.ok(!over.has('-allow') && !over.has('-always') && over.has('-deny'));
  // No door says yes: the one every key and command comes through.
  await over.v.asks.answer(over.ask, 'allow', over.cx);
  await over.v.asks.answer(over.ask, 'always', over.cx);
  await over.cx.settle();
  assert.deepEqual(over.answers(), []);
  assert.equal(over.v.error, `Not answered: ${pathSays(PATH + 1)}`);
  // Enter and the digit take the one choice there is: "no".
  await over.key('enter');
  assert.equal(over.answers().length, 1);
  assert.equal(over.answers()[0].behavior, 'deny');
});

test('the cap counts what the heading draws: characters that do not show are written out', async t => {
  const rlo = String.fromCodePoint(0x202e);
  // 600 marks of direction are 4,800 characters written out.
  const pane = await cardPane(
    t,
    call('Read', { file_path: `/srv/${rlo.repeat(600)}x` })
  );
  assert.ok(pathUnshown(pane.ask.request) > PATH);
  assert.deepEqual(
    choicesOf(pane.ask).map(c => c.key),
    ['deny']
  );
  // …and 500 of them are whole, each written out.
  const fits = await cardPane(
    t,
    call('Read', { file_path: `/srv/${rlo.repeat(500)}x` })
  );
  assert.equal(pathUnshown(fits.ask.request), 0);
  assert.ok(fits.said().includes(`Read /srv/${'\\u{202E}'.repeat(500)}x?`));
});

test('what a path is: of a file tool alone, and a text', () => {
  assert.equal(pathAsked(call('Write', { file_path: '/a' })), '/a');
  assert.equal(pathAsked(call('NotebookEdit', { notebook_path: '/n' })), '/n');
  assert.equal(pathAsked(call('Read', { notebook_path: '/n' })), null);
  assert.equal(
    pathAsked(call('Bash', { file_path: '/a', command: 'ls' })),
    null
  );
  assert.equal(pathAsked(call('constructor', { file_path: '/a' })), null);
  assert.equal(pathAsked(call('Write', 'a text')), null);
  assert.equal(pathAsked(call('Write', { file_path: 7 })), null);
  assert.equal(pathUnshown(null), 0);
  assert.equal(pathUnshown(call('Bash', { command: 'x'.repeat(100000) })), 0);
  // (A megabyte of a path: counted by its length, not written out.)
  const from = performance.now();
  assert.equal(
    pathUnshown(
      call('Write', { file_path: String.fromCodePoint(0x202e).repeat(1000000) })
    ),
    1000000
  );
  assert.ok(performance.now() - from < 200);
});

// -- the walk: every kind of permission card, every field of its input at 10,000 characters ------
// A value of 10,000 characters that names its field at its start, its middle and its end.
const big = (name, n = 10000, lead = '') => {
  const [head, mid, tail] = [
    `${lead}HEAD-${name}-`,
    `-MID-${name}-`,
    `-TAIL-${name}`,
  ];
  const fill = n - head.length - mid.length - tail.length;
  return `${head}${'x'.repeat(Math.floor(fill / 2))}${mid}${'y'.repeat(fill - Math.floor(fill / 2))}${tail}`;
};
// Every kind of card the code has a heading for: [label, tool, input by field, more of the request].
const text = names => Object.fromEntries(names.map(name => [name, big(name)]));
const KINDS = [
  ['Bash', 'Bash', { ...text(['command', 'description', 'other']) }],
  [
    'Write',
    'Write',
    { file_path: big('file_path', 10000, '/'), ...text(['content', 'other']) },
  ],
  [
    'Edit',
    'Edit',
    {
      file_path: big('file_path', 10000, '/'),
      ...text(['old_string', 'new_string', 'other']),
    },
  ],
  [
    'MultiEdit',
    'MultiEdit',
    {
      file_path: big('file_path', 10000, '/'),
      edits: [text(['old_string', 'new_string', 'inner'])],
      ...text(['other']),
    },
  ],
  [
    'NotebookEdit',
    'NotebookEdit',
    {
      notebook_path: big('notebook_path', 10000, '/'),
      ...text(['new_source', 'cell_id', 'cell_type', 'edit_mode', 'other']),
    },
  ],
  [
    'Read',
    'Read',
    { file_path: big('file_path', 10000, '/'), ...text(['other']) },
  ],
  // (The same five with a path a file can have: 4,000 characters.)
  [
    'Write, a path of 4,000',
    'Write',
    { file_path: big('file_path', 4000, '/'), ...text(['content']) },
  ],
  [
    'Edit, a path of 4,000',
    'Edit',
    {
      file_path: big('file_path', 4000, '/'),
      ...text(['old_string', 'new_string']),
    },
  ],
  [
    'MultiEdit, a path of 4,000',
    'MultiEdit',
    {
      file_path: big('file_path', 4000, '/'),
      edits: [text(['old_string', 'new_string'])],
    },
  ],
  [
    'NotebookEdit, a path of 4,000',
    'NotebookEdit',
    { notebook_path: big('notebook_path', 4000, '/'), ...text(['new_source']) },
  ],
  ['Read, a path of 4,000', 'Read', { file_path: big('file_path', 4000, '/') }],
  ['WebFetch', 'WebFetch', text(['url', 'prompt', 'other'])],
  ['WebSearch', 'WebSearch', text(['query', 'other'])],
  ['Workflow, a script', 'Workflow', text(['script', 'args', 'other'])],
  ['Workflow, a name', 'Workflow', text(['name', 'args', 'other'])],
  ['Workflow, a file', 'Workflow', text(['scriptPath', 'args', 'other'])],
  [
    'a skill of a server',
    'Skill',
    text(['skill', 'args']),
    { tool_kind: 'mcp_skill', mcp_skill: { name: 'x' } },
  ],
  ['an MCP tool', 'mcp__srv__do_it', text(['a', 'b'])],
  ['a tool nobody knows', 'Frobnicate', text(['a', 'b'])],
  ['Glob', 'Glob', text(['pattern', 'path'])],
  ['Grep', 'Grep', text(['pattern', 'path', 'glob'])],
  ['Agent', 'Agent', text(['description', 'prompt', 'subagent_type'])],
  ['Skill', 'Skill', text(['skill', 'args'])],
  ['SendMessage', 'SendMessage', text(['to', 'message'])],
  ['Monitor', 'Monitor', text(['command', 'description'])],
  ['ToolSearch', 'ToolSearch', text(['query'])],
  ['an input that is a text', 'Write', big('input')],
];
// The fields of an input, by name: [name, value] of each text in it.
const fieldsOf = input =>
  typeof input === 'string'
    ? [['(the input)', input]]
    : Object.entries(input).flatMap(([name, value]) =>
        typeof value === 'string'
          ? [[name, value]]
          : value.flatMap((edit, i) =>
              Object.entries(edit).map(([inner, v]) => [
                `${name}[${i}].${inner}`,
                v,
              ])
            )
      );

// Everything the card shows, every page of its box opened in turn: the texts as drawn
// (`texts`), and what the box held over all its pages as one text (`box`: a line of it
// is broken into rows of 240; a page is drawn from the box's first row, or from where
// the page before ended).
async function shown(pane) {
  const seen = [];
  let box = '';
  for (let page = 0; page < 400; page += 1) {
    const root = pane.draw();
    seen.push(...texts(root));
    const part = pane.ids().find(id => /:all:text:\d+$/.test(id));
    if (part) {
      // (Without the marks between the rows of one line, a diff's signs and its numbers.)
      const rows = texts(given(root, part, 'child'))
        .filter(row => !/^(↪| |−|\+|\d+)$/.test(row))
        .join('');
      box = part.endsWith(':0') ? rows : box + rows;
    }
    if (!pane.has(':all:more')) break;
    await pane.click(':all:more');
  }
  return { texts: seen, all: `${seen.join('')}${box}` };
}

test(
  'the walk: every kind of permission card with every field of its input at 10,000 characters shows it whole, or says how much it does not show',
  { timeout: 120000 },
  async t => {
    const table = [];
    const unsaid = [];
    for (const [label, tool, input, more = {}] of KINDS) {
      const pane = await cardPane(t, call(tool, input, more));
      const choices = choicesOf(pane.ask).map(c => c.key);
      const card = await shown(pane);
      for (const [name, value] of fieldsOf(input)) {
        const head = value.slice(0, 40).replace(/^\//, '');
        const whole =
          card.all.includes(value) ||
          card.all.includes(JSON.stringify(value).slice(1, -1));
        const counted = card.texts.some(
          line => line.includes(head) && /not shown/.test(line)
        );
        const some = card.all.includes(head);
        const how = whole
          ? 'whole'
          : counted
            ? 'cut, the count said'
            : some
              ? 'cut, no count'
              : 'not at all';
        table.push(`${label} | ${name} | ${how} | ${choices.join(', ')}`);
        // The rule: what can be approved is whole, or said as not shown with a count.
        if (
          how !== 'whole' &&
          how !== 'cut, the count said' &&
          choices.includes('allow')
        )
          unsaid.push(`${label}: ${name}: ${how}`);
        // …and a path that is cut is never approved.
        if (/_path$/.test(name) && how !== 'whole')
          assert.deepEqual(choices, ['deny'], `${label}: ${name}`);
      }
      pane.v.session.close();
    }
    for (const line of table) t.diagnostic(line);
    // What the rule does not hold, each by its name and with its reason:
    //   - a command's `description` is Claude's words about the call, on the line
    //     "Claude: …": 200 characters of them, and nothing runs by them.
    assert.deepEqual(unsaid, ['Bash: description: cut, no count']);
  }
);
