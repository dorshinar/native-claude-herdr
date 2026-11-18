// node --test test/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  createFinder,
  partsOf,
  promptsWith,
  search,
  searchSome,
  standAt,
  startSearch,
  stops,
} from '../mod/find.js';
import { apply, createState } from '../mod/store.js';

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
const finder = () => createFinder({ key: 'mc-t', cwd: '/tmp/mc-fx' });
const find = (state, query) => search(finder(), state.items, query);
const rowOf = (state, m) => state.items[m.index];

test('find: the person, Claude, a thought, whatever the case', () => {
  const s = load('tools');
  const user = find(s, 'ONE TOOL CALL AT A TIME');
  assert.equal(rowOf(s, user[0]).kind, 'user');
  assert.equal(user[0].part, 'text');
  assert.deepEqual(user[0].open, []);

  const said = find(s, 'step 2 done');
  assert.equal(said.length, 1);
  assert.equal(rowOf(s, said[0]).kind, 'text');

  // A thought shows only unfolded.
  const thought = find(s, 'the user wants me to do a series').find(
    m => m.part === 'thinking'
  );
  assert.equal(rowOf(s, thought).kind, 'thinking');
  assert.deepEqual(thought.open, [`mc-t-think-${thought.row}`]);

  assert.deepEqual(find(s, ''), []);
  assert.deepEqual(find(s, 'no such words anywhere'), []);
});

test('find: a tool call by title, detail, output, code and diff', () => {
  const s = load('tools');
  const byPart = (query, part) => find(s, query).filter(m => m.part === part);

  // The title and the detail show without a click.
  const title = byPart('execute hello.py', 'title');
  assert.equal(title.length, 1);
  assert.equal(rowOf(s, title[0]).name, 'Bash');
  assert.deepEqual(title[0].open, []);
  assert.equal(byPart('python3 hello.py', 'title').length > 0, true);

  // What the command printed is in its body.
  const out = byPart('hello, world!', 'output');
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].open, [`mc-t-tool-${out[0].row}`]);

  // A file that was read: its lines, without the numbers Claude Code puts before them.
  const code = byPart('if __name__ ==', 'code');
  assert.equal(code.length, 2);
  assert.equal(rowOf(s, code[0]).name, 'Read');

  // An edit: the lines it added.
  const diff = byPart('return a personalized greeting', 'diff');
  assert.equal(diff.length, 1);
  assert.equal(rowOf(s, diff[0]).name, 'Edit');
  assert.deepEqual(diff[0].open, [`mc-t-tool-${diff[0].row}`]);

  // A path is found the way the row shows it: relative to the folder.
  assert.equal(byPart('/tmp/mc-fx/hello.py', 'title').length, 0);
  assert.equal(byPart('hello.py', 'title').length > 3, true);
});

test('find: markdown is found by what shows of it', () => {
  const s = load('twoturns');
  // "Nothing more. **Done.**"
  assert.equal(find(s, 'nothing more. done.').length, 1);
  assert.equal(find(s, 'more. **done').length, 1);
  const sub = load('subagent');
  // "3 files: `a.txt`, `b.txt`, `hello.py`."
  assert.equal(find(sub, '3 files: a.txt, b.txt').length, 1);
});

test('find: inside an agent, the rows that hold it and what to open', () => {
  const s = load('subagent');
  const m = find(s, 'ls -la /tmp/mc-fx');
  assert.equal(m.length, 1);
  const agent = rowOf(s, m[0]);
  assert.equal(agent.name, 'Agent');
  assert.equal(m[0].row, agent.id);
  const kid = agent.children.find(c => c.id === m[0].in);
  assert.equal(kid.name, 'Bash');
  assert.deepEqual(m[0].open, [`mc-t-tool-${agent.id}`]);

  // The agent's prompt is one more fold down.
  const prompt = find(s, 'list all files and directories').filter(
    x => x.part === 'prompt'
  );
  assert.deepEqual(prompt[0].open, [
    `mc-t-tool-${agent.id}`,
    `mc-t-tool-${agent.id}:prompt`,
  ]);

  // One stop for the agent's row, however many rows inside it hold the text.
  const all = find(s, 'list');
  const st = stops(all);
  assert.equal(all.filter(x => x.row === agent.id).length > 2, true);
  assert.equal(st.filter(x => x.row === agent.id).length, 1);
  const stop = st.find(x => x.row === agent.id);
  assert.equal(stop.parts.length, all.filter(x => x.row === agent.id).length);
  assert.equal(stop.open.includes(`mc-t-tool-${agent.id}`), true);
  assert.equal(new Set(stop.open).size, stop.open.length);
});

test('find: lines past "show more" name what opens them', () => {
  const lines = Array.from(
    { length: 500 },
    (_, i) => `line ${i} of the output`
  );
  const row = {
    id: 'tool:x',
    kind: 'tool',
    name: 'Bash',
    rev: 1,
    state: 'done',
    input: { command: 'seq 500', description: 'Count' },
    result: { content: lines.join('\n') },
  };
  const f = finder();
  const at = q => search(f, [row], q).find(m => m.part === 'output');
  assert.deepEqual(at('line 3 of').open, ['mc-t-tool-tool:x']);
  assert.deepEqual(at('line 30 of').open, [
    'mc-t-tool-tool:x',
    'mc-t-tool-tool:x-out:all',
  ]);
  // What no click can show is not found.
  assert.equal(at('line 450 of'), undefined);

  const user = {
    id: 'u1',
    kind: 'user',
    rev: 1,
    text: lines.join('\n'),
  };
  assert.deepEqual(search(f, [user], 'line 5 of')[0].open, []);
  assert.deepEqual(search(f, [user], 'line 450 of')[0].open, [
    'mc-t-user-all-u1',
  ]);
});

test('find: a row is read again only when it changed', () => {
  const s = load('tools');
  const f = finder();
  assert.equal(search(f, s.items, 'zebra').length, 0);
  const row = s.items.find(r => r.kind === 'text');
  // The same row object with other words and the same rev: still what was read before.
  const before = row.text;
  row.text = 'a zebra';
  assert.equal(search(f, s.items, 'zebra').length, 0);
  row.rev += 1;
  assert.equal(search(f, s.items, 'zebra').length, 1);
  row.text = before;
  row.rev += 1;

  const parts = partsOf(row, f);
  assert.equal(parts.parts[0].part, 'text');
  assert.equal(parts.nested, null);
});

test('find: in pieces gives what one go gives, newest rows first', () => {
  const s = load('twoturns');
  const whole = find(s, 'hello');
  const scan = startSearch(finder(), s.items, 'hello');
  let rounds = 0;
  // A piece of no time still reads one row.
  while (!searchSome(scan, 0)) {
    rounds += 1;
    if (scan.back.length)
      assert.equal(
        scan.back[0][0].index >= scan.back[scan.back.length - 1][0].index,
        true
      );
  }
  assert.equal(rounds, s.items.length - 1);
  assert.deepEqual(scan.matches, whole);
  for (let i = 1; i < whole.length; i += 1)
    assert.equal(whole[i].index >= whole[i - 1].index, true);
});

test('find: where a search stands first', () => {
  const found = [{ index: 3 }, { index: 9 }, { index: 20 }];
  assert.equal(standAt(found, 100), 2);
  assert.equal(standAt(found, 9), 1);
  assert.equal(standAt(found, 10), 1);
  assert.equal(standAt(found, 2), 0);
  assert.equal(standAt([], 5), -1);
});

test('find: thousands of rows', () => {
  const s = load('twoturns');
  const rows = [];
  for (let n = 0; rows.length < 6000; n += 1)
    for (const row of s.items) rows.push({ ...row, id: `${row.id}#${n}` });
  const f = finder();
  let began = performance.now();
  const first = stops(search(f, rows, 'greet'));
  const cold = performance.now() - began;
  began = performance.now();
  const again = stops(search(f, rows, 'greeting'));
  const warm = performance.now() - began;
  assert.equal(first.length > 1000, true);
  assert.equal(again.length > 100, true);
  // Loose bounds: the second query reads nothing anew.
  assert.equal(warm < cold, true);
  assert.equal(warm < 250, true);
});

test('earlier prompts: the ones that hold the words, in their order', () => {
  const prompts = ['Fix the login bug', 'add tests\nfor Login', 'rename it'];
  assert.deepEqual(promptsWith(prompts, 'LOGIN'), prompts.slice(0, 2));
  assert.deepEqual(promptsWith(prompts, ''), prompts);
  assert.deepEqual(promptsWith(prompts, 'x y z'), []);
  assert.deepEqual(promptsWith(prompts, 'the login'), ['Fix the login bug']);
});
