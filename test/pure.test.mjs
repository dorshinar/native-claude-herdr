// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
// The kit's stand-ins first: asks.js and transcript.js draw, and load only with them.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { highlight, languageOf } from '../mod/highlight.js';
import { figureRuns, segments } from '../mod/markdown.js';
import { apply, createState, partialJson } from '../mod/store.js';

const load = name => {
  const state = createState();
  for (const line of readFileSync(
    new URL(`../fixtures/${name}.jsonl`, import.meta.url),
    'utf8'
  ).split('\n')) {
    if (line) apply(state, JSON.parse(line));
  }
  return state;
};
const kinds = state => state.items.map(i => i.kind);

test('segments: prose, code, mermaid, alert', () => {
  const s = segments(
    'Hello\n\n```ts\nconst a = 1;\n```\nmid\n```mermaid\nflowchart TD\n A-->B\n```\n> [!WARNING]\n> careful\n> now\n\nend'
  );
  assert.deepEqual(
    s.map(x => x.type),
    ['md', 'code', 'md', 'mermaid', 'alert', 'md']
  );
  assert.equal(s[1].lang, 'ts');
  assert.equal(s[1].text, 'const a = 1;');
  assert.equal(s[1].open, false);
  assert.equal(s[4].level, 'WARNING');
  assert.equal(s[4].text, 'careful\nnow');
});

test('segments: a fence still streaming is open', () => {
  const s = segments('text\n```py\nprint(1)');
  assert.equal(s[1].open, true);
  assert.equal(s[1].text, 'print(1)');
});

test('figure runs', () => {
  assert.deepEqual(figureRuns('a {warn:disk full} b {ok:fine}'), [
    ['a ', null],
    ['disk full', 'warn'],
    [' b ', null],
    ['fine', 'ok'],
  ]);
  assert.deepEqual(figureRuns('{x:y} plain'), [['{x:y} plain', null]]);
});

test('highlight: javascript', () => {
  const lines = highlight('const x = "hi"; // note\nfoo(42)', 'ts');
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0][0], ['const', 'keyword']);
  assert.ok(lines[0].some(([t, k]) => t === '"hi"' && k === 'string'));
  assert.ok(lines[0].some(([t, k]) => t === '// note' && k === 'comment'));
  assert.ok(lines[1].some(([t, k]) => t === 'foo' && k === 'function'));
  assert.ok(lines[1].some(([t, k]) => t === '42' && k === 'number'));
  assert.equal(
    lines.map(l => l.map(([t]) => t).join('')).join('\n'),
    'const x = "hi"; // note\nfoo(42)'
  );
});

test('highlight keeps every character', () => {
  for (const [lang, code] of [
    ['py', 'def f(x):\n    """doc\n    more"""\n    return x # c\n'],
    ['json', '{"a": 1, "b": [true, null, "s"]}'],
    ['sh', 'echo "$HOME" && ls -la # list\nfor f in *; do echo ${f}; done'],
    ['html', '<div class="a"><!-- c --><b>x</b></div>'],
    ['diff', '--- a\n+++ b\n@@ -1 +1 @@\n-old\n+new\n ctx'],
    ['unknown-lang', 'whatever <> text'],
    ['yaml', 'key: value\nlist:\n  - a\n  - b # c\n'],
    ['sql', "SELECT a, b FROM t WHERE x = 'y' -- c"],
  ]) {
    assert.equal(
      highlight(code, lang)
        .map(l => l.map(([t]) => t).join(''))
        .join('\n'),
      code,
      lang
    );
  }
});

test('languageOf', () => {
  assert.equal(languageOf('/a/b/main.rs'), 'rust');
  assert.equal(languageOf('x.test.tsx'), 'js');
  assert.equal(languageOf('Dockerfile'), 'sh');
  assert.equal(languageOf('noext'), '');
});

test('partialJson closes what is still being typed', () => {
  assert.deepEqual(partialJson('{"command": "ls -la'), { command: 'ls -la' });
  assert.deepEqual(partialJson('{"a": 1, "b": {"c": [1, 2'), {
    a: 1,
    b: { c: [1, 2] },
  });
  assert.deepEqual(partialJson('{"a": 1, "b'), { a: 1 });
  assert.deepEqual(partialJson('{"a": 1, "b":'), { a: 1, b: null });
  assert.equal(partialJson(''), null);
});

test('store: tools fixture', () => {
  const s = load('tools');
  assert.equal(s.items[0].kind, 'user');
  assert.equal(s.items.at(-1).kind, 'turn');
  const names = s.items.filter(i => i.kind === 'tool').map(i => i.name);
  for (const name of [
    'Write',
    'Read',
    'Edit',
    'Bash',
    'TaskCreate',
    'TaskUpdate',
  ])
    assert.ok(names.includes(name), name);
  assert.ok(
    s.items.filter(i => i.kind === 'tool').every(i => i.state === 'done')
  );
  assert.equal(s.todos.length, 7);
  assert.ok(s.todos.every(t => t.status === 'completed'));
  assert.equal(s.run.state, 'idle');
  assert.ok(s.usage.cost > 0);
  assert.equal(s.usage.window, 200000);
  assert.ok(s.commands.length > 50);
  assert.ok(s.models.length > 0);
  assert.equal(s.session.mode, 'bypassPermissions');
  const edit = s.items.find(i => i.kind === 'tool' && i.name === 'Edit');
  assert.ok(Array.isArray(edit.result.structured.structuredPatch));
  assert.ok(!s.items.some(i => i.streaming));
});

test('store: permission fixture ends with one denied tool and no pending ask', () => {
  const s = load('permission');
  assert.equal(s.asks.length, 0);
  const tools = s.items.filter(i => i.kind === 'tool');
  assert.deepEqual(
    tools.map(t => t.state),
    ['done', 'denied', 'done']
  );
});

test('store: a permission request is pending until answered', () => {
  const state = createState();
  let seen = false;
  for (const line of readFileSync(
    new URL('../fixtures/permission.jsonl', import.meta.url),
    'utf8'
  ).split('\n')) {
    if (!line) continue;
    const env = JSON.parse(line);
    apply(state, env);
    if (env.k === 'c' && env.d.type === 'control_request' && !seen) {
      seen = true;
      assert.equal(state.asks.length, 1);
      assert.equal(state.asks[0].kind, 'permission');
      assert.equal(state.run.state, 'requires_action');
      assert.equal(state.tools.get(state.asks[0].toolId).state, 'asking');
    }
  }
  assert.ok(seen);
});

test('store: question and plan asks are told apart', () => {
  for (const [name, kind] of [
    ['question', 'question'],
    ['plan', 'plan'],
  ]) {
    const state = createState();
    let found = null;
    for (const line of readFileSync(
      new URL(`../fixtures/${name}.jsonl`, import.meta.url),
      'utf8'
    ).split('\n')) {
      if (!line) continue;
      apply(state, JSON.parse(line));
      if (state.asks.length && !found) found = state.asks[0].kind;
    }
    assert.equal(found, kind);
    assert.equal(state.asks.length, 0);
  }
});

test('store: subagent rows nest under their tool', () => {
  const s = load('subagent');
  const agent = s.items.find(
    i => i.kind === 'tool' && (i.name === 'Agent' || i.name === 'Task')
  );
  assert.ok(agent.children.length >= 2);
  assert.ok(agent.children.some(c => c.kind === 'tool' && c.name === 'Bash'));
  assert.equal(agent.task.status, 'completed');
  assert.ok(!s.items.some(i => i.kind === 'tool' && i.name === 'Bash'));
});

test('store: interrupt shows as interrupted, not failed', () => {
  const s = load('interrupt');
  assert.ok(kinds(s).includes('interrupted'));
  const turns = s.items.filter(i => i.kind === 'turn');
  assert.ok(turns.some(t => t.interrupted));
  assert.ok(!turns.some(t => t.failed));
  assert.equal(s.queue.length, 0);
});

test('store: slash commands', () => {
  const s = load('slash');
  const users = s.items.filter(i => i.kind === 'user').map(i => i.text);
  assert.deepEqual(users, [
    'Reply with just: ok',
    '/context',
    '/usage',
    '/effort low',
    '/rename fixture session',
    '/compact',
  ]);
  // What a command printed is a note, as when the conversation is read back: nothing
  // Claude said.
  assert.ok(
    s.items.some(
      i => i.kind === 'notice' && i.subtype === 'command_output' && i.text.includes('Context Usage')
    )
  );
  assert.ok(!s.items.some(i => i.kind === 'text' && i.text.includes('Context Usage')));
  assert.equal(s.session.title, 'fixture session');
  const compact = s.items.filter(i => i.kind === 'compact');
  assert.equal(compact.length, 1);
  assert.ok(compact[0].summary);
  assert.equal(compact[0].preTokens, 24684);
  assert.ok(s.items.filter(i => i.kind === 'turn' && i.local).length >= 4);
});

test('store: image fixture', () => {
  const s = load('image');
  assert.equal(s.items[0].images.length, 1);
});

test('store: every fixture replays without unknown message types', () => {
  // Every recorded log in fixtures/, so that a new one is tried without being named here.
  const names = readdirSync(new URL('../fixtures/', import.meta.url))
    .filter(file => file.endsWith('.jsonl'))
    .map(file => file.slice(0, -6));
  assert.ok(names.length >= 9);
  for (const name of names) {
    const s = load(name);
    assert.deepEqual([...s.unknown.keys()], [], name);
    assert.ok(
      !s.items.some(i => i.kind === 'notice' && i.subtype === 'store'),
      name
    );
  }
});

test('file paths in prose become links; link targets are read', async () => {
  const md = await import('../mod/markdown.js');
  assert.equal(md.isPath('src/app.ts'), true);
  assert.equal(md.isPath('lib/x.py:42'), true);
  assert.equal(md.isPath('README.md:3:1'), true);
  assert.equal(md.isPath('README.md'), false, 'a bare name could be anything');
  assert.equal(md.isPath('1.2.3'), false);
  assert.equal(md.isPath('foo()'), false);
  assert.equal(md.isPath('a b/c.txt'), false);
  const out = md.linkPaths('See `src/app.ts` and `foo`, [`x/y.js`](x/y.js).');
  assert.equal(out, 'See [`src/app.ts`](mc-file:src/app.ts) and `foo`, [`x/y.js`](x/y.js).');
  assert.deepEqual(md.fileTarget('mc-file:src/app.ts:42'), { path: 'src/app.ts', line: 42 });
  assert.deepEqual(md.fileTarget('file:///tmp/a.txt'), { path: '/tmp/a.txt', line: null });
  assert.deepEqual(md.fileTarget('src/x.ts#L10-L20'), { path: 'src/x.ts', line: 10 });
  assert.equal(md.fileTarget('https://a.b/c'), null);
  assert.equal(md.fileTarget('mailto:x@y.z'), null);
  // Code blocks are left alone.
  const seg = md.segments('text `a/b.js`\n```js\nconst p = `a/b.js`;\n```');
  assert.match(seg[0].text, /mc-file:a\/b\.js/);
  assert.equal(seg[1].text, 'const p = `a/b.js`;');
});

test('large pastes fold into a token and come back on send', async () => {
  const input = await import('../mod/input.js');
  const big = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
  const chunk = input.insertedChunk('see: ', `see: ${big}`);
  assert.deepEqual(chunk, { at: 5, text: big });
  assert.equal(input.foldable(big), 30);
  assert.equal(input.foldable('a few\nlines'), 0);
  assert.equal(input.insertedChunk('abc', 'ab'), null);
  // In the middle of what is there.
  assert.deepEqual(input.insertedChunk('ab', 'aXYb'), { at: 1, text: 'XY' });
  const token = input.pasteToken(2, 30);
  const pastes = new Map([[2, big]]);
  assert.equal(input.expandPastes(`see: ${token} ok`, pastes), `see: ${big} ok`);
  assert.equal(input.expandPastes('[Pasted text #9 +3 lines]', pastes), '[Pasted text #9 +3 lines]');
});

test('elicitation: fields of a requested schema and the answer they make', async () => {
  const asks = await import('../mod/askwords.js');
  const req = {
    requested_schema: {
      properties: {
        b: { type: 'integer', minimum: 1 },
        a: { type: 'string', title: 'Name' },
        c: { type: 'string', enum: ['x', 'y'] },
        d: { type: 'boolean' },
      },
      required: ['a'],
    },
    property_order: ['a', 'b'],
  };
  const fields = asks.elicitFields(req);
  assert.deepEqual(fields.map(f => [f.key, f.type, f.required]), [
    ['a', 'string', true],
    ['b', 'integer', false],
    ['c', 'enum', false],
    ['d', 'boolean', false],
  ]);
  assert.match(asks.elicitAnswer(fields, new Map()).error, /Name is needed/);
  assert.match(asks.elicitAnswer(fields, new Map([['a', 'x'], ['b', '0']])).error, /at least 1/);
  assert.match(asks.elicitAnswer(fields, new Map([['a', 'x'], ['b', '1.5']])).error, /whole number/);
  assert.deepEqual(
    asks.elicitAnswer(fields, new Map([['a', ' Dor '], ['b', '3'], ['c', 'y'], ['d', false]])).content,
    { a: 'Dor', b: 3, c: 'y', d: false }
  );
});

test('terminal colours become runs', async () => {
  const tools = await import('../mod/tools.js');
  const runs = tools.ansiRuns(
    '\x1b[38;5;141mA\x1b[1m\x1b[38;5;75mB\x1b[0m \x1b]8;;https://x.y\x07\x1b[32mlink\x1b[0m\x1b]8;;\x07\x1b[2Kend'
  );
  assert.deepEqual(
    runs.map(r => [r.text, r.fg, r.bold, r.link]),
    [
      ['A', '#af87ff', false, null],
      ['B', '#5fafff', true, null],
      [' ', null, false, null],
      ['link', 'ansi2', false, 'https://x.y'],
      ['end', null, false, null],
    ]
  );
  assert.equal(tools.ansiRuns('plain').length, 1);
  // `tput sgr0` ends its colours with a character set switch: no "(B" is left behind.
  assert.deepEqual(
    tools.ansiRuns('\x1b[32mok\x1b(B\x1b[m done').map(r => [r.text, r.fg]),
    [
      ['ok', 'ansi2'],
      [' done', null],
    ]
  );
});

test('a folder argument after /cd or /add-dir is found; other text is not', async () => {
  const input = await import('../mod/input.js');
  assert.deepEqual(input.folderArgAt('/cd ~/Co', 8), { start: 4, query: '~/Co', dir: true });
  assert.deepEqual(input.folderArgAt('/add-dir ', 9), { start: 9, query: '', dir: true });
  assert.equal(input.folderArgAt('/cd', 3), null);
  assert.equal(input.folderArgAt('/cd a b', 7), null);
  assert.equal(input.folderArgAt('say /cd x', 9), null);
});

test('store: workflow progress lands on the tool row; a scheduled turn is noted', async () => {
  const { createState, apply } = await import('../mod/store.js');
  const state = createState();
  const ev = (d, k = 'c') => apply(state, { s: (state.seq ?? 0) + 1, t: 1, k, d });
  ev({
    type: 'assistant',
    message: { id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Workflow', input: {} }] },
  });
  ev({ type: 'system', subtype: 'task_started', task_id: 'w1', tool_use_id: 't1', task_type: 'local_workflow', workflow_name: 'flow' });
  ev({
    type: 'system',
    subtype: 'task_progress',
    task_id: 'w1',
    workflow_progress: [
      { type: 'workflow_phase', index: 1, title: 'Greet' },
      { type: 'workflow_agent', index: 1, phaseIndex: 1, label: 'hi', state: 'done' },
    ],
  });
  const tool = state.tools.get('t1');
  assert.equal(tool.task.workflowName, 'flow');
  assert.equal(tool.task.workflow.length, 2);
  ev({ type: 'command_lifecycle', command_uuid: 'x', state: 'started', wakeup_source: 'schedule_wakeup' });
  assert.ok(state.items.some(r => r.kind === 'notice' && /scheduled/.test(r.text)));
});

test('store: a watch event is a note and does not end its task', async () => {
  const { createState, apply } = await import('../mod/store.js');
  const state = createState();
  const ev = d => apply(state, { s: (state.seq ?? 0) + 1, t: 1, k: 'c', d });
  ev({ type: 'system', subtype: 'task_started', task_id: 'm1', task_type: 'local_bash', description: 'Watch x' });
  const told = n =>
    ev({
      type: 'user',
      message: {
        role: 'user',
        content: `<task-notification>\n<task-id>m1</task-id>\n<summary>Monitor event: "Watch x"</summary>\n<event>tick ${n}</event>\n</task-notification>`,
      },
    });
  told(2);
  told(4);
  const notes = state.items.filter(r => r.kind === 'notice' && r.status === 'event');
  assert.deepEqual(notes.map(r => r.text), ['Watch x: tick 2', 'Watch x: tick 4']);
  assert.equal(state.tasks.get('m1').status, 'running');
  assert.equal(state.tasks.get('m1').events, 2);
});

test('a notebook cell added or deleted has no phantom line', async () => {
  const { diffLines } = await import('../mod/tools.js');
  const added = diffLines({ name: 'NotebookEdit', input: { edit_mode: 'insert', new_source: 'x = 1' }, result: null });
  assert.deepEqual(added.map(l => l.type), ['add']);
  const gone = diffLines({
    name: 'NotebookEdit',
    input: { edit_mode: 'delete' },
    result: { structured: { old_source: 'a\nb' } },
  });
  assert.deepEqual(gone.map(l => l.type), ['del', 'del']);
});

test('a pane without a folder starts where the terminal beside it is', async () => {
  const { startFolder } = await import('../mod/input.js');
  const space = { folder: '/repo', tabs: [{ id: 'lone' }, { id: 'a' }, { id: 'b' }, { id: 'new' }] };
  const all = [
    { tab: 'a', terminal: 't1', cwd: '/repo/first', focused: true },
    { tab: 'b', terminal: 't2', cwd: '/repo/web', focused: false },
    { tab: 'b', terminal: 't3', cwd: '/repo/api', focused: true },
    { tab: 'new', mod: 'my-claude', terminal: null, cwd: null, focused: true },
  ];
  // A new tab: the focused terminal of the tab before it.
  assert.equal(startFolder(space, 'new', all), '/repo/api');
  // Split into a tab that has a terminal: that one, not the tab before.
  assert.equal(startFolder(space, 'b', all), '/repo/api');
  assert.equal(startFolder(space, 'a', all), '/repo/first');
  // No terminal in it or before it: the space's folder; a space without one: its first terminal's.
  assert.equal(startFolder(space, 'lone', all), '/repo');
  assert.equal(startFolder({ folder: '', tabs: space.tabs }, 'lone', all), '/repo/first');
  assert.equal(startFolder(null, 'x', []), null);
});

test('Shift+Tab walks the modes in Claude Code order', async () => {
  const { nextMode } = await import('../mod/input.js');
  const walk = opts => {
    const seen = ['default'];
    for (let i = 0; i < 5; i += 1) seen.push(nextMode(seen[seen.length - 1], opts));
    return seen.join(' ');
  };
  assert.equal(walk({ bypass: true, auto: true }), 'default acceptEdits plan bypassPermissions auto default');
  assert.equal(walk({ bypass: true, auto: false }), 'default acceptEdits plan bypassPermissions default acceptEdits');
  assert.equal(walk({ bypass: false, auto: false }), 'default acceptEdits plan default acceptEdits plan');
  // A mode outside the walk (dontAsk) goes to the first.
  assert.equal(nextMode('dontAsk', {}), 'default');
});

test('the line number column fits the longest number shown', async () => {
  const transcript = await import('../mod/transcript.js');
  assert.ok(transcript.gutterWidth(['258', '259'], 1) > transcript.gutterWidth(['8', '9'], 1));
  assert.equal(transcript.gutterWidth([null, '12'], 1), transcript.gutterWidth(['12'], 1));
});

test('a picture in an answer shows as a link, since the view draws none', async () => {
  const { pictureLinks, segments } = await import('../mod/markdown.js');
  assert.equal(pictureLinks('see ![the chart](https://x.test/a.png) here'), 'see [the chart](https://x.test/a.png) here');
  assert.equal(pictureLinks('![](shots/a.png "title")'), '[picture](shots/a.png)');
  assert.equal(pictureLinks('two ![a](1.png) and ![b](2.png)'), 'two [a](1.png) and [b](2.png)');
  // Text about markdown stays as written, and so does a link.
  assert.equal(pictureLinks('write `![alt](url)` for one'), 'write `![alt](url)` for one');
  assert.equal(pictureLinks('[a link](https://x.test)'), '[a link](https://x.test)');
  assert.equal(pictureLinks('wow![not one] (x)'), 'wow![not one] (x)');
  assert.equal(pictureLinks('![chart][one]\n\n[one]: a.png'), '[chart][one]\n\n[one]: a.png');
  assert.equal(pictureLinks('<img src="https://x.test/a.png" alt="A chart" width="10">'), '[A chart](https://x.test/a.png)');
  assert.equal(pictureLinks("<IMG SRC='a.png'>"), '[picture](a.png)');
  assert.equal(pictureLinks('<img alt="no address">'), '<img alt="no address">');
  // A picture that is a link: one link, to where it led.
  assert.equal(pictureLinks('[![build](https://x.test/b.svg)](https://x.test/ci)'), '[build](https://x.test/ci)');
  assert.equal(pictureLinks('[![](b.svg "t")](ci)'), '[picture](ci)');
  // Not a picture: no "[b]:" line names it; code of a language that writes "!![".
  assert.equal(pictureLinks('x![a][b] stays'), 'x![a][b] stays');
  assert.equal(pictureLinks('val v = a!![0][1]'), 'val v = a!![0][1]');
  assert.equal(pictureLinks('![chart][]\n\n[chart]: a.png'), '[chart][]\n\n[chart]: a.png');
  assert.equal(pictureLinks('![Chart][ONE]\n\n[one]: a.png'), '[Chart][ONE]\n\n[one]: a.png');
  // An indented block is code: as written. A continued line of a list is not.
  assert.equal(pictureLinks('text\n\n    ![kept](a.png)\n    more\n\nafter ![x](b.png)'), 'text\n\n    ![kept](a.png)\n    more\n\nafter [x](b.png)');
  assert.equal(pictureLinks('- item\n    ![x](a.png)'), '- item\n    [x](a.png)');
  assert.equal(pictureLinks('no pictures here'), 'no pictures here');
  const [md, code] = segments('![shot](a.png)\n```md\n![kept](b.png)\n```');
  assert.equal(md.text, '[shot](a.png)');
  assert.equal(md.raw, '![shot](a.png)');
  assert.equal(code.text, '![kept](b.png)');
});
