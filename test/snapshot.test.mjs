// A pane that opens reads a snapshot of the log (tail.py leaves out what is only needed
// live); a pane that was open read every line as it came. Both must show the same
// conversation: the same rows, in the same order, saying the same.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';

import { applyLines, createState } from '../mod/store.js';

const folder = new URL('../fixtures/', import.meta.url);
const names = fs.readdirSync(folder).filter(name => name.endsWith('.jsonl'));

// tail.py's own snapshot of every recording, in one run of python: for each file a line
// with the snapshot's length, then the snapshot.
const DRIVER = [
  'import sys, importlib.util',
  'spec = importlib.util.spec_from_file_location("tail", sys.argv[1])',
  'tail = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(tail)',
  'for path in sys.argv[2:]:',
  '    lines, _ = tail.snapshot_lines(path)',
  '    body = b"".join(line + b"\\n" for line in lines)',
  '    sys.stdout.buffer.write(b"%d\\n" % len(body) + body)',
].join('\n');

let made = null;
function snapshots() {
  if (made) return made;
  const out = execFileSync(
    'python3',
    [
      '-I',
      '-S',
      '-c',
      DRIVER,
      new URL('../mod/tail.py', import.meta.url).pathname,
      ...names.map(name => new URL(name, folder).pathname),
    ],
    { maxBuffer: 256 * 1024 * 1024 }
  );
  const all = new Map();
  let at = 0;
  for (const name of names) {
    const cut = out.indexOf(10, at);
    const length = Number(out.subarray(at, cut).toString());
    all.set(name, out.subarray(cut + 1, cut + 1 + length).toString());
    at = cut + 1 + length;
  }
  made = all;
  return all;
}

// What a row shows, and the rows inside it (a subagent's).
const SHOWN = [
  'id',
  'kind',
  'text',
  'name',
  'state',
  'input',
  'result',
  'ms',
  'streaming',
  'final',
  'level',
  'subtype',
  'delivery',
];
const shown = row => ({
  ...Object.fromEntries(SHOWN.map(key => [key, row[key]])),
  children: row.children?.map(shown),
});
const read = text => {
  const state = createState();
  applyLines(state, text);
  return state;
};
// One row per line, for a difference that can be read.
const lines = state => state.items.map(row => JSON.stringify(shown(row)));

test('a pane that opens shows the rows a pane that was open shows, in the same order', () => {
  const snapshot = snapshots();
  let rows = 0;
  for (const name of names) {
    const live = read(fs.readFileSync(new URL(name, folder), 'utf8'));
    const opened = read(snapshot.get(name));
    assert.deepEqual(lines(opened), lines(live), name);
    // And what stands beside the rows: who waits for an answer, what waits to be sent.
    assert.deepEqual(opened.asks, live.asks, `${name}: asks`);
    assert.deepEqual(opened.queue, live.queue, `${name}: queue`);
    assert.equal(opened.run.state, live.run.state, `${name}: run`);
    assert.deepEqual(opened.todos, live.todos, `${name}: todos`);
    rows += live.items.length;
  }
  assert.ok(rows > 300, `rows compared: ${rows}`);
});

test('the snapshot is the smaller one: the pieces of finished messages are not in it', () => {
  const snapshot = snapshots();
  const pieces = text => text.split('"type":"content_block_delta"').length - 1;
  const live = fs.readFileSync(new URL('tools.jsonl', folder), 'utf8');
  assert.ok(pieces(live) > 100);
  assert.equal(pieces(snapshot.get('tools.jsonl')), 0);
  assert.ok(snapshot.get('tools.jsonl').length < live.length * 0.7);
});
