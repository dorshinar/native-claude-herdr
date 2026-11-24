// tools/test.sh node test/rows24-walk.test.mjs
// The walk over the store with the real recordings (stubs/rows24-walk.mjs: the
// sequences, the oracle, and what the oracle does not hold against the store): pass 24's
// bugs-rows lens wrote it, and it runs here from now on. A CHANGE TO THE STORE, OR TO
// WHAT A ROW SAYS, RUNS THIS. Every flag is a failure, said with its seed.
//
// The same events give the same rows and the same header however they come: in pieces
// cut at random lines, from the real tail.py's snapshot of a log that grows and then
// live, after a cut and a new start, with another recording's task lines between; and
// one field of the wire set to a value of the wrong kind throws nothing, writes to no
// prototype and loses nothing of the rest. (The lens ran 2,800 to 4,500 of each: 0.)
// Its three planted faults are the tests of the oracle: each is seen, by the seeds
// named, and the store as it is passes the same seeds.
//
// 24T5 (pass 24's tests lens): all of that holds a walk against the store's own reading
// of the whole recording, and five planted faults lived, each in ground no recording
// holds. So the walk writes lines of its own behind a recording (`scenes`: stubs/
// rows24-walk.mjs `SCENES`) and holds each scene to what a PERSON expects, read from
// the lines it wrote: a list that was refused is not the checklist; a task updated with
// no new words keeps its own; what a command wrote as its error is plain lines; an
// agent whose answer names it by no word is among the tasks; a record where a word
// stands is said by its word, never "[object Object]". Of the suite's 300 seeds the
// five plants are seen by 210 (S02, `todoOf`'s null), 300 (S04, a refused list), 300
// (S05, an error as output), 174 (S06, an agent's id that is no word) and 300 (S12,
// tools.js `asText`: planted in a copy of the tree, /tmp/mc-t24); the first four are
// tests here.
//
// More walks than the suite's: ROWS24_SEEDS=5000 tools/test.sh node test/rows24-walk.test.mjs
// (fresh seeds from ROWS24_FROM on, 100000 where none is given).
// The whole file is bounded to 15 s: each test stops drawing seeds after BUDGET.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { FIX, RAW, snapshots, storeWith, walker } from './stubs/rows24-walk.mjs';

const MORE = Number(process.env.ROWS24_SEEDS) || 0;
const FROM = Number(process.env.ROWS24_FROM) || 100000;
const BUDGET = 2000; // ms a test walks for, once its first `must` seeds are walked
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);

const own = walker();

// The walks of `kind` by those seeds over the store `w`: the ones with a flag.
function flagged(w, kind, seeds, more = null, must = seeds.length, budget = BUDGET) {
  const until = performance.now() + budget;
  const bad = [];
  const files = new Set(); // the recordings the walks drew
  let ran = 0;
  for (const seed of seeds) {
    if (ran >= must && performance.now() > until) break;
    const walk = w.once(kind, seed, more);
    if (!walk) continue;
    ran += 1;
    files.add(walk.f);
    if (walk.flags.length) bad.push({ seed, ...walk });
  }
  return { ran, bad, files };
}
const told = bad =>
  bad
    .slice(0, 3)
    .map(
      b =>
        `seed ${b.seed}: ${b.says}\n${b.flags
          .slice(0, 3)
          .map(f => `   [${f.flag}${f.at === undefined ? '' : ` @${f.at}`}] ${f.what}`)
          .join('\n')}`
    )
    .join('\n');
function walked(t, kind, seeds, must, more = null, budget = BUDGET) {
  const { ran, bad, files } = flagged(own, kind, seeds, more, must, budget);
  if (ran < seeds.length) t.diagnostic(`${ran} of ${seeds.length} ${kind} walks in ${budget / 1000} s`);
  // (All of them walked: they drew from every recording.)
  else if (kind === 'pieces') assert.equal(files.size, FIX.length, `${files.size} of ${FIX.length} recordings`);
  assert.ok(ran >= Math.min(must, seeds.length) * 0.9, `${ran} walks of ${kind}`);
  assert.equal(bad.length, 0, `${bad.length} of ${ran} ${kind} walks have a flag (seeds ${bad.map(b => b.seed).join(' ')}):\n${told(bad)}`);
}

test('the walk: 300 recordings read in pieces cut at random lines, a frame between: the same rows, the same header', t => {
  assert.ok(FIX.length >= 24, `${FIX.length} recordings`);
  walked(t, 'pieces', range(1, 300), 80);
});

test('the walk: 300 panes that open in mid-log: the real tail.py snapshot, pieces of the past while the log grows, then live', t => {
  walked(t, 'snap', range(1, 300), 80, snapshots(1, 301));
});

test('the walk: 300 recordings cut off at a random line, the daemon said gone, then a new start: nothing runs for it, and the new conversation is its own', t => {
  walked(t, 'died', range(1, 300), 80);
});

test("the walk: 200 recordings with another recording's task lines between their own: every row there, both recordings' tasks", t => {
  walked(t, 'mixed', range(1, 200), 60);
});

test('the walk: 300 recordings with one field of one line of a wrong kind: nothing throws, no prototype is written to, the rest is read', t => {
  walked(t, 'hostile', range(1, 300), 80);
  assert.equal({}.polluted, undefined);
});

test("the walk: 300 recordings read whole, then five scenes of the walk's own lines in an order of the seed's, each held to what a person expects of it", t => {
  walked(t, 'scenes', range(1, 300), 80);
});

// 24B2: the checklist is taken at a TodoWrite's answer. Read live, in two pieces cut at
// every line, and from a snapshot at every seed, the recording's checklist is the same.
test('24B2: the checklist of todos.jsonl is the same read live, in pieces cut at every line, and from a snapshot', () => {
  const want = own.ref('todos.jsonl').head.todo;
  assert.match(want, /^\d+\/3 \S/, `the recording ends with a checklist: ${want}`);
  const raw = RAW.get('todos.jsonl');
  for (let cut = 1; cut < raw.length; cut += 1) {
    const state = own.live(
      raw.slice(0, cut).map(line => JSON.parse(line)),
      []
    );
    // (A frame between the two pieces, then the rest.)
    own.head(state, []);
    for (const line of raw.slice(cut)) own.apply(state, JSON.parse(line));
    assert.equal(own.head(state, []).todo, want, `cut at line ${cut}`);
  }
  const snaps = snapshots(1, 61, null, ['todos.jsonl']);
  const { ran, bad } = flagged(own, 'snap', range(1, 60), snaps);
  assert.equal(ran, 60);
  assert.equal(bad.length, 0, told(bad));
});

// -- the oracle's own tests: three planted faults ---------------------------------------------

test('the oracle sees a header kept past the lines that changed it (planted: `tasksShown` no longer asks whether a line came)', async () => {
  const planted = walker(await storeWith('    had.rev === state.rev &&\n', '    true &&\n'));
  const seeds = [69];
  const seen = flagged(planted, 'pieces', seeds).bad;
  assert.deepEqual(
    seen.map(b => [b.seed, [...new Set(b.flags.map(f => f.flag))]]),
    [[69, ['same-head']]]
  );
  assert.equal(flagged(own, 'pieces', seeds).bad.length, 0, 'the store as it is passes the same walk');
});

test("the oracle sees a call that runs for a daemon that is gone (planted: the daemon's end leaves a call's state)", async () => {
  const planted = walker(await storeWith("      tool.state = 'interrupted';\n      touch(tool);", '      tool.state = tool.state;\n      touch(tool);'));
  const seeds = [6, 39, 42];
  const seen = flagged(planted, 'died', seeds).bad;
  assert.deepEqual(
    seen.map(b => [b.seed, b.flags.some(f => f.flag === 'runs-dead')]),
    seeds.map(seed => [seed, true])
  );
  assert.equal(flagged(own, 'died', seeds).bad.length, 0, 'the store as it is passes the same walks');
});

test("the oracle sees a snapshot that begins inside a message (planted in tail.py: a block's start no longer begins what is kept)", () => {
  const tail = fs.readFileSync(new URL('../mod/tail.py', import.meta.url), 'utf8');
  const old = `began = b'"type":"message_start"' in line or b'"type":"content_block_start"' in line`;
  assert.equal(tail.split(old).length, 2, 'the line stands in tail.py once');
  const seeds = [127, 162, 198];
  const from = Math.min(...seeds);
  const to = Math.max(...seeds) + 1;
  const planted = snapshots(from, to, tail.replace(old, `began = b'"type":"message_start"' in line`));
  const seen = flagged(own, 'snap', seeds, planted).bad;
  assert.deepEqual(
    seen.map(b => [b.seed, b.flags.some(f => f.flag === 'same')]),
    seeds.map(seed => [seed, true])
  );
  assert.equal(flagged(own, 'snap', seeds, snapshots(from, to)).bad.length, 0, 'the helper as it is passes the same walks');
});

// 24T5: four of the lens' five plants (the fifth is in tools.js), each seen by the scenes
// of the suite's first forty seeds, by the scene that is about it, and the store as it
// is passes the same walks. `least`: how many of the forty must see it (a scene draws
// what it tells from the seed: a null for what is being done alone, or an agent named
// by a number, shows nothing of its plant).
for (const [what, old, put, flag, least] of [
  [
    'a to-do that loses its words to an update that has none (planted: `todoOf` keeps a null as an empty text)',
    'todo[key] === undefined || todo[key] === null',
    'todo[key] === undefined',
    'scene-kept',
    20,
  ],
  [
    'a list that was refused standing as the checklist (planted: `taskListFrom` no longer asks whether the answer is an error)',
    'row.result.isError || ',
    '',
    'scene-refused',
    40,
  ],
  [
    "a command's error drawn as markup (planted: what it wrote as its error is a note of what it printed)",
    "threw === null ? 'command_output' : 'command_error'",
    "'command_output'",
    'scene-error',
    40,
  ],
  [
    'an agent that is not among the tasks, or is there as "[object Object]" (planted: its id is whatever its answer names it by)',
    "typeof named === 'string' && named ? named : row.toolId",
    'named ?? row.toolId',
    'scene-agent',
    15,
  ],
])
  test(`the oracle sees ${what}`, async () => {
    const planted = walker(await storeWith(old, put));
    const seeds = range(1, 40);
    const seen = flagged(planted, 'scenes', seeds).bad;
    assert.ok(seen.length >= least, `${seen.length} of ${seeds.length} seeds see it`);
    const other = seen.filter(b => !b.flags.some(f => f.flag === flag));
    assert.equal(other.length, 0, `seen by another flag than ${flag}:\n${told(other)}`);
    assert.equal(flagged(own, 'scenes', seeds).bad.length, 0, 'the store as it is passes the same walks');
  });

if (MORE)
  test(`the walk: ${MORE} fresh walks of each kind from ${FROM}`, { timeout: 600000 }, t => {
    const seeds = range(FROM, MORE);
    walked(t, 'pieces', seeds, MORE);
    walked(t, 'snap', seeds, MORE, snapshots(FROM, FROM + MORE));
    walked(t, 'died', seeds, MORE);
    walked(t, 'mixed', seeds, MORE);
    walked(t, 'hostile', seeds, MORE);
    walked(t, 'scenes', seeds, MORE);
  });
