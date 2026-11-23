// tools/test.sh node test/d17-lists.test.mjs
// 17B1: a workflow's list longer than a line of the log holds uncut (a megabyte: 4,000
// agents that wait are 1.1 MB) was cut in its middle like a tool's long answer, whole or
// as the rows that changed: 200 rows, "… [3600 items cut] …", 200 rows. The row read
// "0/400 agents done" for a run of 4,000, and the rows that had been cut out came behind
// the others when they next changed. And 40,000 are 11 MB, more than one answer of the
// reader carries: such a line never reaches the pane.
// The daemon now puts a long list into several lines, each a part of the rows (bridge.py
// `on_task_progress`, `rows_in_lines`; `lists_whole` keeps `Log.line` from cutting one).
// Here the real handler writes through the real `Log` into a slot's log, the real tail.py
// (`fast_tail`, as the pane calls it) reads it, a pane that read along and a pane that
// opens after each word, and the real store is fed what each was sent: it holds every
// row, in the order Claude Code said them, and the row counts them all.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { applyLines, createState } = await import('../mod/store.js');
const { describe } = await import('../mod/tools.js');

const MOD = name => new URL(`../mod/${name}`, import.meta.url).pathname;
const TASK = 'w1';
const TOOL = 't1';
// A row of the real run for an agent that waits: what the made-up lists are made of.
const QUEUED = fs
  .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line).d)
  .flatMap(d =>
    d.subtype === 'task_progress' ? (d.workflow_progress ?? []) : []
  )
  .find(row => row.type === 'workflow_agent' && !('agentId' in row));

// A list of so many agents behind one phase, those of `began` at work; the same in the
// python below (`rows`), which is told only the numbers.
const rows = ({ agents, began = [] }) => [
  { type: 'workflow_phase', index: 1, title: 'Read' },
  ...Array.from({ length: agents }, (_, n) => ({
    ...QUEUED,
    index: n + 1,
    label: `review file number ${n}`,
    ...(began.includes(n + 1)
      ? { state: 'progress', agentId: `a${n + 1}`, startedAt: 5 }
      : {}),
  })),
];

// The words of one run, each a whole list as Claude Code says it, through the daemon's
// handler into a real log; after each, what a pane that had read up to the word before is
// sent from there (`along`), and what a pane that opens now is sent (`opens`), each answer
// of the reader a file. `fresh`: another Claude Code says this word (its list goes whole).
const DRIVER = `
import importlib.util, io, json, os, sys, types
def load(path):
    name = os.path.basename(path)[:-3]
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module
bridge, tail, out = load(sys.argv[1]), load(sys.argv[2]), sys.argv[3]
said = json.load(sys.stdin)
slot = os.path.join(tail.STATE, "slots", "d17")
os.makedirs(slot)
log = bridge.Log(os.path.join(slot, "events.jsonl"), os.path.join(slot, "blobs"))
d = types.SimpleNamespace(lists={}, flows={}, proc="claude 1", log=log)

def rows(word):
    began = set(word.get("began") or [])
    return [{"type": "workflow_phase", "index": 1, "title": "Read"}] + [
        dict(said["queued"], index=n + 1, label="review file number %d" % n,
             **({"state": "progress", "agentId": "a%d" % (n + 1), "startedAt": 5} if n + 1 in began else {}))
        for n in range(word["agents"])]

def answer(*argv):
    kept, sys.stdout = sys.stdout, types.SimpleNamespace(buffer=io.BytesIO(), write=lambda text: None)
    try:
        tail.fast_tail(["d17", *argv])
        head, _, body = sys.stdout.buffer.getvalue().partition(b"\\n")
    finally:
        sys.stdout = kept
    return json.loads(head), body

count = 0
def kept(body):
    global count
    count += 1
    with open(os.path.join(out, "%d.jsonl" % count), "wb") as f:
        f.write(body)
    return count

def along(place):
    files = []
    while place < log.size:
        head, body = answer(str(place))
        assert head["o"] > place and len(body) <= tail.ANSWER_MOST, head
        files.append(kept(body))
        place = head["o"]
    return files

def opens():
    head, body = answer("0")
    files = [kept(body)]
    while head.get("more"):
        head, body = answer(str(head["o"]), "--past", "--max", str(tail.MAX_SNAPSHOT))
        assert len(body) <= tail.ANSWER_MOST, head
        files.append(kept(body))
    assert head["o"] == log.size, head
    return files

log.append("b", {"type": "bridge", "slot": "d17"})
log.append("c", {"type": "assistant", "uuid": "a", "message": {"id": "m", "role": "assistant", "content": [
    {"type": "tool_use", "id": said["tool"], "name": "Workflow", "input": {"script": "x()"}}]}})
log.append("c", {"type": "system", "subtype": "task_started", "task_id": said["task"], "tool_use_id": said["tool"],
                 "task_type": "local_workflow", "description": "d"})
told = [{"along": along(0), "opens": opens(), "lines": log.seq, "longest": 0}]
for n, word in enumerate(said["words"]):
    if word.get("fresh"):
        d.proc = "claude %d" % (n + 2)
    place, first = log.size, log.seq
    msg = {"type": "system", "subtype": "task_progress", "task_id": said["task"], "tool_use_id": said["tool"],
           "description": "word %d" % n, "usage": {"tool_uses": n}, "workflow_progress": rows(word), "uuid": "u%d" % n}
    log.append("c", bridge.Daemon.on_task_progress(d, msg)[0])
    with open(log.path, "rb") as f:
        f.seek(place)
        longest = max(len(line) for line in f.read().split(b"\\n"))
    told.append({"along": along(place), "opens": opens(), "lines": log.seq - first, "longest": longest})
json.dump({"told": told, "dropped": log.dropped, "line": bridge.LINE_MOST, "answer": tail.ANSWER_MOST}, sys.stdout)
`;

// What the python wrote and read, and each answer's text by its number, given to `read`
// (the answers are files, which go when it is done).
function through(words, read) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-d17-'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-d17-out-'));
  try {
    const got = JSON.parse(
      execFileSync(
        'python3',
        ['-I', '-S', '-c', DRIVER, MOD('bridge.py'), MOD('tail.py'), out],
        {
          env: { ...process.env, XDG_STATE_HOME: home },
          input: JSON.stringify({
            queued: QUEUED,
            task: TASK,
            tool: TOOL,
            words,
          }),
          timeout: 80000,
          maxBuffer: 1 << 24,
        }
      ).toString()
    );
    const text = n => fs.readFileSync(path.join(out, `${n}.jsonl`), 'utf8');
    return read({ ...got, text });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
}

const list = state => state.tasks.get(TASK)?.workflow;
const says = state =>
  String(describe(state.tools.get(TOOL), '/w', null).meta);
const errors = state =>
  state.items.filter(row => row.kind === 'note' && row.level === 'error');

// The store, fed what each pane was sent, against the list as it was said.
function holdsAll(agents, words) {
  return through(words, ({ told, text, dropped, line, answer }) =>
    held(agents, words, { told, text, dropped, line, answer })
  );
}

function held(agents, words, { told, text, dropped, line, answer }) {
  assert.equal(dropped, 0);
  const along = createState();
  told.forEach((step, n) => {
    for (const file of step.along) applyLines(along, text(file));
    const opened = createState();
    for (const file of step.opens) applyLines(opened, text(file));
    if (!n) return;
    const truth = rows(words[n - 1]);
    for (const [who, state] of [
      ['a pane that read along', along],
      ['a pane that opens', opened],
    ]) {
      const has = list(state);
      const where = `${agents} agents, word ${n - 1}, ${who}`;
      assert.equal(has.length, truth.length, where);
      // (In order: by each row's name first, which says where a difference is.)
      assert.deepEqual(
        has.map(row => `${row.type}:${row.index}`),
        truth.map(row => `${row.type}:${row.index}`),
        where
      );
      assert.deepEqual(has, truth, where);
      assert.deepEqual(errors(state), [], where);
      if (words[n - 1].agents)
        assert.ok(
          says(state).includes(`0/${words[n - 1].agents} agents done`),
          `${where}: ${says(state)}`
        );
    }
    // No line longer than the log holds uncut.
    assert.ok(step.longest < line, `${step.longest}`);
  });
  return { told, answer };
}

test('17B1: 4,000 agents queued at once: the store holds every row, in order, live and opened', () => {
  const { told } = holdsAll(4000, [
    { agents: 0 },
    // All of them queued at once: the rows that changed.
    { agents: 4000 },
    { agents: 4000, began: [700] },
    // Whole again (another Claude Code's first word), with one more and another at work.
    { agents: 4001, began: [700, 2], fresh: true },
    { agents: 4001, began: [700, 2, 4001] },
  ]);
  // The long words in three lines each (1.1 MB of rows), the others in one.
  assert.deepEqual(
    told.slice(1).map(step => step.lines),
    [1, 3, 1, 3, 1]
  );
});

// (Six seconds on a quiet machine, most of it python's: the limit is for a busy one.)
test('17B1: 40,000 agents, more than one answer of the reader carries: the same', { timeout: 120000 }, () => {
  const { told, answer } = holdsAll(40000, [
    { agents: 0 },
    { agents: 40000 },
    { agents: 40001, began: [700, 2], fresh: true },
    { agents: 40001, began: [700, 2, 40001] },
  ]);
  assert.deepEqual(
    told.slice(1).map(step => step.lines > 20),
    [false, true, true, false]
  );
  // (11 MB of rows: a pane that reads along takes them in many answers, one that opens in several.)
  assert.ok(
    told[2].along.length > 10 && told[2].opens.length > 2,
    JSON.stringify(told[2])
  );
  assert.ok(answer < 11_000_000);
});
