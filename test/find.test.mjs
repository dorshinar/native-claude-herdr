// tools/test.sh node  (node --test with a time limit: a test that hangs is ended)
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
  // By how many pages of "show more" (10 lines show, then 100 a page): at least so many,
  // and at most so many (ten pages are drawn at once: with more, the line folds away above).
  assert.deepEqual(at('line 30 of').pages, { 'mc-t-tool-tool:x-out:all': [1, 10] });
  assert.deepEqual(at('line 3 of').pages, { 'mc-t-tool-tool:x-out:all': [0, 10] });
  assert.deepEqual(at('line 450 of').open, [
    'mc-t-tool-tool:x',
    'mc-t-tool-tool:x-out:all',
  ]);
  assert.deepEqual(at('line 450 of').pages, { 'mc-t-tool-tool:x-out:all': [5, 14] });
  assert.deepEqual(at('line 499 of').pages, { 'mc-t-tool-tool:x-out:all': [5, 14] });
  // A row stops once, opened as far as its deepest match.
  const both = stops([
    ...search(f, [row], 'line 30 of'),
    ...search(f, [row], 'line 450 of'),
  ]);
  assert.equal(both.length, 1);
  assert.deepEqual(both[0].pages, { 'mc-t-tool-tool:x-out:all': [5, 14] });

  const user = {
    id: 'u1',
    kind: 'user',
    rev: 1,
    text: lines.join('\n'),
  };
  assert.deepEqual(search(f, [user], 'line 5 of')[0].open, []);
  assert.deepEqual(search(f, [user], 'line 450 of')[0].open, [
    'mc-t-user-all-u1:all',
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
  // (With an end of its own: a search that never finishes would be read on for ever.)
  while (!searchSome(scan, 0) && rounds < 100000) {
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
  // How often a row is read for what it shows: its `kind` is looked at each time, and
  // not at all while what the row can be found by is still kept. (Counted, not timed: a
  // busy machine makes any search slow.)
  let reads = 0;
  const counted = row =>
    new Proxy(row, {
      get(target, name) {
        if (name === 'kind') reads += 1;
        return target[name];
      },
    });
  const rows = [];
  for (let n = 0; rows.length < 6000; n += 1)
    for (const row of s.items) rows.push(counted({ ...row, id: `${row.id}#${n}` }));
  const f = finder();
  const first = stops(search(f, rows, 'greet'));
  const cold = reads;
  const again = stops(search(f, rows, 'greeting'));
  assert.equal(first.length > 1000, true);
  assert.equal(again.length > 100, true);
  assert.equal(cold >= rows.length, true);
  // The second query reads nothing anew.
  assert.equal(reads, cold);
  // A row that changed is read again, and no other.
  const once = cold / rows.length;
  rows[7].rev = (rows[7].rev ?? 0) + 1;
  search(f, rows, 'greet');
  assert.equal(reads > cold && reads - cold <= 2 * once, true, `${reads - cold} reads`);
});

test('earlier prompts: the ones that hold the words, in their order', () => {
  const prompts = ['Fix the login bug', 'add tests\nfor Login', 'rename it'];
  assert.deepEqual(promptsWith(prompts, 'LOGIN'), prompts.slice(0, 2));
  assert.deepEqual(promptsWith(prompts, ''), prompts);
  assert.deepEqual(promptsWith(prompts, 'x y z'), []);
  assert.deepEqual(promptsWith(prompts, 'the login'), ['Fix the login bug']);
});

// -- found by what shows (rowparts.js is what the transcript draws from, too) ---------------

const toolRows = (state, name) =>
  state.items.filter(row => row.kind === 'tool' && row.name === name);

test('find: a call that shows nothing when unfolded is found by its line only', () => {
  const s = load('rows');
  // TaskUpdate rows: "Task started  #1 Buy milk". Their input is {"taskId": "1", "status":
  // "in_progress"} and their result "Updated task #1 status": neither is drawn.
  const updates = toolRows(s, 'TaskUpdate');
  assert.equal(updates.length >= 4, true);
  for (const row of updates)
    assert.deepEqual(
      partsOf(row, finder()).parts.map(p => p.part),
      ['title']
    );
  const inRows = (query, name) =>
    find(s, query).filter(m => rowOf(s, m).name === name);
  assert.equal(inRows('in_progress', 'TaskUpdate').length, 0);
  assert.equal(inRows('taskid', 'TaskUpdate').length, 0);
  assert.equal(inRows('updated task #1', 'TaskUpdate').length, 0);
  assert.equal(inRows('task started', 'TaskUpdate').length, 1);
  assert.equal(inRows('buy milk', 'TaskUpdate').length, 2);
  // The same in the conversations the other tests read.
  const two = load('twoturns');
  assert.equal(
    find(two, '"status"').filter(m => rowOf(two, m).name === 'TaskUpdate').length,
    0
  );
  // Once it failed, what it shows is the error.
  const failed = {
    ...updates[0],
    id: 'tool:failed',
    rev: 1,
    state: 'error',
    result: { content: 'Task not found', is_error: true },
  };
  const parts = partsOf(failed, finder()).parts;
  assert.deepEqual(
    parts.map(p => p.part),
    ['title', 'error']
  );
  assert.deepEqual(parts[1].open, ['mc-t-tool-tool:failed']);
  assert.equal(parts[1].more.id, 'mc-t-tool-tool:failed-err:all');
});

test('find: findings are found as the row words them', () => {
  const s = load('rows');
  const [row] = toolRows(s, 'ReportFindings');
  const parts = partsOf(row, finder()).parts;
  assert.deepEqual(
    parts.map(p => p.part),
    ['title', 'findings']
  );
  assert.deepEqual(parts[1].open, [`mc-t-tool-${row.id}`]);
  const here = query => find(s, query).filter(m => m.row === row.id);
  assert.equal(here('readme.md:5').length, 1);
  assert.equal(here('goes wrong when:').length, 1);
  assert.equal(here('correctness · confirmed').length, 1);
  // Not by the JSON the call was made with.
  assert.equal(here('failure_scenario').length, 0);
  assert.equal(here('"level": "high"').length, 0);
});

test('find: a web search by its answer and by the links that show', () => {
  const s = load('rows');
  const [row] = toolRows(s, 'WebSearch');
  const id = `mc-t-tool-${row.id}`;
  // What the search itself answered is drawn under the links.
  const answer = find(s, "here's what i found about the gpui").filter(
    m => m.row === row.id
  );
  assert.equal(answer.length, 1);
  assert.equal(answer[0].part, 'answer');
  assert.deepEqual(answer[0].open, [id]);

  // 70 results: 10 show, 60 after "show more", the rest after one more.
  const hits = Array.from({ length: 70 }, (_, i) => ({
    title: `Result number ${i + 1}.`,
    url: `https://example.org/page-${i + 1}/`,
  }));
  const many = {
    id: 'tool:search',
    kind: 'tool',
    name: 'WebSearch',
    rev: 1,
    state: 'done',
    input: { query: 'numbers' },
    result: {
      content: 'results',
      structured: { query: 'numbers', results: [{ content: hits }, 'So many.'] },
    },
  };
  const f = finder();
  const at = query => search(f, [many], query).find(m => m.part === 'links');
  const tool = 'mc-t-tool-tool:search';
  assert.deepEqual(at('result number 10.').open, [tool]);
  assert.deepEqual(at('page-10/').open, [tool]);
  assert.deepEqual(at('result number 11.').open, [tool, `${tool}:all`]);
  assert.deepEqual(at('page-12/').open, [tool, `${tool}:all`]);
  assert.deepEqual(at('result number 60.').open, [tool, `${tool}:all`]);
  // (A page at once past the first ones, as any block: 24P3. The list only grew.)
  assert.deepEqual(at('result number 10.').pages, { [`${tool}:all`]: [0, 1] });
  assert.deepEqual(at('result number 60.').pages, { [`${tool}:all`]: [1, 1] });
  assert.deepEqual(at('result number 61.').pages, { [`${tool}:all`]: [2, 2] });
  assert.equal(search(f, [many], 'so many').length, 1);
});

test('find: a turn that shows nothing is not a stop', () => {
  // Nobody logged in: the error is a row of its own, and the turn that ended with the
  // same words is not drawn.
  const s = load('logged-out-turn');
  const found = find(s, 'not logged in');
  assert.equal(found.length, 1);
  assert.equal(rowOf(s, found[0]).kind, 'error');
  assert.equal(stops(found).length, 1);
  for (const name of ['auth', 'limits', 'slash'])
    for (const row of load(name).items)
      if (row.kind === 'turn' && (row.echo || row.local))
        assert.deepEqual(partsOf(row, finder()).parts, [], `${name} ${row.id}`);
  // A turn that failed for a reason of its own says so, and is found by it.
  const failed = {
    id: 'turn:x',
    kind: 'turn',
    rev: 1,
    failed: true,
    subtype: 'error_max_turns',
    error: 'Reached 40 turns',
  };
  const f = finder();
  assert.equal(search(f, [failed], 'turn limit').length, 1);
  assert.equal(search(f, [failed], 'reached 40').length, 1);
  assert.equal(search(f, [{ ...failed, id: 'turn:y', echo: true }], 'reached 40').length, 0);
});

test('find: a match deep in a fenced block names its "show more", and how far', () => {
  const code = Array.from({ length: 500 }, (_, i) => `print("line ${i}")`);
  const row = {
    id: 'msg:1',
    kind: 'text',
    rev: 1,
    text: `Before it.\n\n\`\`\`python\n${code.join('\n')}\n\`\`\`\n\nAfter **it**.`,
  };
  const f = finder();
  const at = query => search(f, [row], query)[0];
  // The block is the row's second part: its first 40 lines show.
  assert.deepEqual(at('print("line 39")').open, []);
  assert.deepEqual(at('print("line 40")').open, ['mc-t-md-msg:1-1:all']);
  assert.deepEqual(at('print("line 399")').open, ['mc-t-md-msg:1-1:all']);
  // (At least so many pages, and at most: a page of coloured lines is drawn at a time,
  // and with one more open the line has folded away above.)
  assert.deepEqual(at('print("line 139")').pages, { 'mc-t-md-msg:1-1:all': [1, 1] });
  assert.deepEqual(at('print("line 140")').pages, { 'mc-t-md-msg:1-1:all': [2, 2] });
  // Its last line too: nothing is out of reach.
  assert.deepEqual(at('print("line 499")').pages, { 'mc-t-md-msg:1-1:all': [5, 5] });
  // The words around it are found as before, as markdown shows them.
  assert.equal(at('before it.').part, 'text');
  assert.deepEqual(at('after it.').open, []);
  // A block still being written counts the same.
  const open = { ...row, id: 'msg:2', text: `\`\`\`\n${code.join('\n')}` };
  assert.deepEqual(search(f, [open], 'line 77')[0].open, ['mc-t-md-msg:2-0:all']);
});

test('find: an agent shows its last steps; earlier ones are one more fold down', () => {
  const steps = Array.from({ length: 20 }, (_, i) => ({
    id: `step:${i}`,
    kind: 'text',
    rev: 1,
    text: `step number ${i}.`,
  }));
  const agent = {
    id: 'tool:agent',
    kind: 'tool',
    name: 'Agent',
    rev: 1,
    state: 'done',
    input: { description: 'Count', prompt: 'Count to twenty', subagent_type: 'x' },
    result: { content: 'step number 19.' },
    children: steps,
  };
  const f = finder();
  const at = query => search(f, [agent], query).find(m => m.in !== agent.id);
  const tool = 'mc-t-tool-tool:agent';
  assert.deepEqual(at('step number 5.').open, [tool]);
  assert.deepEqual(at('step number 4.').open, [tool, `${tool}:steps`]);
  assert.deepEqual(at('step number 19.').open, [tool]);
  // Its report is its last step's words: drawn once, found once.
  assert.equal(search(f, [agent], 'step number 19.').length, 1);
});

test('find: a to-do by what its line says, a refusal by who refused', () => {
  const s = load('todos');
  const [list] = toolRows(s, 'TodoWrite');
  const todos = partsOf(list, finder()).parts.find(p => p.part === 'todos');
  // The one being done says what is being done; the others what is to do.
  assert.equal(todos.hay, 'buy milk\nwalking the dog\nsleep');
  const d = load('denied');
  // (rows26, 26S2: the row says who refused in the pane's words, then what was said,
  // quoted: "Refused by the permission mode: …"; it was "Refused: …".)
  const refused = find(d, 'refused by');
  assert.equal(refused.length > 0, true);
  assert.equal(refused[0].part, 'title');
  assert.deepEqual(refused[0].open, []);
});

test('find: a window that starts inside a folded run draws its steps from there on', async () => {
  // The drawing code, against the kit's stand-ins (the find itself needs none).
  await import('./stubs/register.mjs');
  const { anything } = await import('./stubs/chain.mjs');
  const { fakePane } = await import('./stubs/pane.mjs');
  const { foldRuns, recentRows } = await import('../mod/transcript.js');
  const s = load('twoturns');
  const [run] = foldRuns(s.items);
  assert.deepEqual([run.start, run.end], [1, 10]);
  const draw = (floor, open = new Map()) => {
    const v = fakePane({ key: 'mc-t', cwd: '/tmp/mc-fx', open }, anything());
    return recentRows(v, s.items, { limit: 1e6, budget: 1e9, floor });
  };
  // No floor: the run is one line, drawn in the place of its ten rows.
  const all = draw(0);
  assert.equal(all.from, 0);
  assert.deepEqual(all.ids.slice(0, 3), [s.items[0].id, null, s.items[11].id]);
  // A find went to a thought in the middle of the run (row 3) and its bar closed, which
  // folds the run back: the window still starts at that row. Rows 3 to 10 themselves,
  // nothing from before the floor, no line that would stand for all ten.
  const thought = find(s, 'user wants me to do these steps in order')[0];
  assert.equal(thought.index, 3);
  // (scroll26: the run is its line there too, as on every page that begins inside a
  // run: one shape for one page. The bar closed puts the window around the row, and
  // an open find unfolds the run: test/scroll26-walk.test.mjs, clause F.)
  const part = draw(thought.index);
  assert.equal(part.from, 1);
  assert.deepEqual(part.ids.slice(0, 2), [null, s.items[11].id]);
  // A window that starts at the run's first row holds all of it: folded; or, once open,
  // its rows under its line.
  const whole = draw(1);
  assert.equal(whole.from, 1);
  assert.equal(whole.ids[0], null);
  const opened = draw(1, new Map([[run.id, true]]));
  assert.equal(opened.from, 1);
  assert.deepEqual(opened.ids.slice(0, 2), [null, s.items[1].id]);
  // Past it, the floor is where the rows begin.
  assert.equal(draw(11).from, 11);
});

test('find reads what is drawn: the help under an error, a turn\'s footer, a diagram\'s words', () => {
  const f = createFinder({
    key: 'k',
    cwd: '/w',
    // What the pane writes under a turn that ended well (mod/transcript.js turnFooter).
    footer: row => `Cooked for 5s · ${row.tokens} tokens`,
  });
  const error = {
    id: 'e1',
    kind: 'error',
    rev: 1,
    code: 'rate_limit',
    text: 'API Error: 429',
  };
  assert.equal(search(f, [error], '429').length, 1);
  assert.equal(search(f, [error], 'send the message again').length, 1);
  // A turn that ended well: its footer. Not for a finder that was told none.
  const turn = { id: 't1', kind: 'turn', rev: 1, at: 1, ms: 5000, tokens: 124 };
  assert.equal(search(f, [turn], '124 tokens').length, 1);
  assert.equal(search(f, [turn], 'cooked for').length, 1);
  assert.equal(search(finder(), [turn], '124 tokens').length, 0);
  // A diagram is a picture: its words are read, its source is not.
  const text = {
    id: 'a1',
    kind: 'text',
    rev: 1,
    text: 'Here:\n\n```mermaid\ngraph TD\n  A[Start here] --> B[Finish line]\n```\n',
  };
  assert.equal(search(f, [text], 'finish line').length, 1);
  assert.equal(search(f, [text], 'graph td').length, 0);
  assert.equal(search(f, [text], '-->').length, 0);
  // One that cannot be laid out is shown as its source, and read as such.
  const odd = { ...text, id: 'a2', text: '```mermaid\nnot a diagram at all\n```\n' };
  assert.equal(search(f, [odd], 'not a diagram').length, 1);
});
