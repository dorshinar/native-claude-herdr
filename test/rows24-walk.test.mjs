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
// 25B2 (pass 25's bugs-rows lens): six more faults planted in store.js, each one a
// person would notice; five lived through every kind at the suite's seeds (0 of 1,400
// walks each), the sixth was seen by 33 `snap` walks of 300, 2 of them among the 80 a
// run of the suite always walks. So eight more scenes, one fact each (stubs/
// rows24-walk.mjs: failed, denied, printed, asks, thought, words, said, turn), some of
// it asked in the MIDDLE of a scene (`check`): a call answered with an error says
// "failed"; a refusal says "denied"; what a call printed is in its row; a call Claude
// Code asks him about says "needs you" while its card stands; a thought's message
// ends the thinking; finished words are the message's own. Each of the six is seen by
// all 300 of the suite's scene seeds now (all of the first 80).
// Then eleven faults of c25's own, by the pass's rule ("an oracle that takes the
// code's word finds nothing"): the walk as it was saw two of them (the checklist one
// to-do short: 300 of 300 by `refused`; a call that says only its name after a
// snapshot: 61 of 300 `snap` walks, 9 of the first 80) and none of the other nine (0
// of 1,400 each). Each of those has its scene or its clause now: his message twice
// (300 of 300, `said`), a note twice (300, `error`: ONE row), the cost counted again
// (293, `turn`), a turn that never ends (291, `turn`), an allowed call that still
// says "needs you" (300, `asks`), an answer that shows only its last piece (300,
// `words`), a call with no answer that keeps its spinner after the turn (300,
// `turn`), a turn's row with the whole conversation's cost (293, `turn`), a thought
// that came whole with no row (300, `thought`). All seventeen are tests of the oracle
// below, by the suite's first forty seeds.
// One thing a scene cannot take from its own lines: what the conversation cost and
// how many turns it had BEFORE the scene (two numbers the scene adds to); whether the
// pane rested before is not asked (a store in which no turn ends says it never did).
//
// 25T2 (pass 25's tests lens): three more plants lived every walk (0 of the suite's
// 300 scene seeds each): the card keeps none of the request's reason; a turn fails
// only by the permission check; a failed call keeps the word "failed" and none of the
// error's words. No scene's request said why it asks, every turn of the scenes ended
// well, `failed` asked for the word alone, and what a row "says" was a table from the
// store's own `row.state`. Now a row's word is read from the row as it is DRAWN (the
// real `toolRow`), `asks` carries a reason the card must say (askwords.js `whyLines`),
// `failed` holds the row to the error's own words, and a fourteenth scene, `broke`,
// is a turn that fails. Each of the three is seen by all 300 of the suite's scene
// seeds (the count: /tmp/mc-t25/plants.mjs; "Left by t25" in the ledger), and is a
// test of the oracle below.
//
// More walks than the suite's: ROWS24_SEEDS=5000 tools/test.sh node test/rows24-walk.test.mjs
// (fresh seeds from ROWS24_FROM on, 100000 where none is given).
// The whole file is bounded to about 16 s: each walk's test stops drawing seeds after
// BUDGET, and the oracle's tests walk forty seeds each.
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

test("the walk: 300 recordings read whole, then fourteen scenes of the walk's own lines in an order of the seed's, each held to what a person expects of it", t => {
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

// 25B2: the lens' six plants and c25's own, each seen by the scenes of the suite's
// first forty seeds, by the scene that is about it, and the store as it is passes the
// same walks. `least`: how many of the forty must see it (the cost's two are not seen
// where the recording cost nothing and the turn's scene is the first that costs).
for (const [what, old, put, flag, least] of [
  [
    'a call that failed read as one that ended well (the lens: an answer that is an error leaves the call "done")',
    "  row.state = isError ? 'error' : 'done';\n",
    "  row.state = 'done';\n",
    'scene-failed',
    40,
  ],
  [
    'a call he refused read as one that failed (the lens: the words of a refusal are not read)',
    "    if (REFUSED.test(content)) row.state = 'denied';\n",
    "    if (false) row.state = 'denied';\n",
    'scene-denied',
    40,
  ],
  [
    'what a call printed dropped (the lens: an answer keeps no words)',
    "    content: content ?? '',\n",
    "    content: '',\n",
    'scene-printed',
    40,
  ],
  [
    'a call that asks him never marked (the lens: a request names no call)',
    "  if (tool) {\n    tool.state = 'asking';\n    touch(tool);\n    inLine(state, tool, at);\n  }\n  state.run.state = 'requires_action';\n}\n\n// An ask is over",
    "  if (false) {\n    tool.state = 'asking';\n    touch(tool);\n    inLine(state, tool, at);\n  }\n  state.run.state = 'requires_action';\n}\n\n// An ask is over",
    'scene-asks',
    40,
  ],
  [
    "finished words that keep the stream's letters, never the message's own (the lens)",
    '      row.text = wholeText(row.text, block.text);\n      shownCut',
    '      row.text = row.text.slice(0, 5);\n      shownCut',
    'scene-words',
    40,
  ],
  [
    'a thought that goes on being thought after its message came (the lens)',
    '    row.final = true;\n    row.streaming = false;\n',
    "    row.final = true;\n    row.streaming = row.kind === 'thinking';\n",
    'scene-thought',
    40,
  ],
  [
    'a checklist one to-do short (planted: a list is taken without its first to-do)',
    "    state.todos = todos\n      .filter(t => t && typeof t === 'object')\n",
    "    state.todos = todos\n      .slice(1)\n      .filter(t => t && typeof t === 'object')\n",
    'scene-refused',
    40,
  ],
  [
    "his message twice (planted: its echo is a row of its own, by the line's number)",
    '  const id = `user:${m.uuid ?? `${state.seq}`}`;\n  const had = state.byId.get(id);\n',
    '  const id = `user:${state.seq}`;\n  const had = state.byId.get(id);\n',
    'scene-said',
    40,
  ],
  [
    'a note shown twice (planted: every note is added again under another name)',
    '  const id = `note:${state.seq}:${state.items.length}`;\n  return add(state, {\n',
    "  const id = `note:${state.seq}:${state.items.length}`;\n  add(state, { id: `${id}:again`, kind: 'notice', level, text: String(text), subtype: subtype ?? null, at, ...(extra ?? {}) });\n  return add(state, {\n",
    'scene-error',
    40,
  ],
  [
    "a cost that counts every turn's total again (planted: the total is added, not taken)",
    '    u.cost = sum > d.total_cost_usd + 1e-6 ? sum : Math.max(u.cost, d.total_cost_usd);\n',
    '    u.cost = sum > d.total_cost_usd + 1e-6 ? sum : u.cost + d.total_cost_usd;\n',
    'scene-turn',
    34,
  ],
  [
    "a turn that never ends (planted: a turn's result no longer ends the run)",
    '  settle(state, null, at);\n  if (!local) unanswered(state);\n  end(state);\n',
    '  settle(state, null, at);\n  if (!local) unanswered(state);\n',
    'scene-turn',
    34,
  ],
  [
    'a call he allowed that goes on saying "needs you" (planted: an answered card leaves its call as it was)',
    "    tool.state = why === 'allow' ? 'running' : 'pending';\n",
    '    tool.state = tool.state;\n',
    'scene-asks',
    40,
  ],
  [
    'an answer being written that shows only its last piece (planted: a piece replaces what came)',
    "      row.text += delta.text ?? '';\n",
    "      row.text = delta.text ?? '';\n",
    'scene-words',
    40,
  ],
  [
    "a call with no answer that keeps its spinner after the turn ended (planted: the turn's end leaves it)",
    "    if (call.state !== 'pending' && call.state !== 'running') continue;\n    call.state = 'interrupted';\n",
    "    if (call.state !== 'pending' && call.state !== 'running') continue;\n    continue;\n",
    'scene-turn',
    40,
  ],
  [
    "a turn's row that says the whole conversation's cost as the turn's (planted)",
    '    cost: u.turnCost,\n',
    '    cost: u.cost,\n',
    'scene-turn',
    34,
  ],
  [
    'a thought that came whole, with no stream, and has no row (planted: a message read back makes no row of a thought)',
    '      row = blockRow(state, id, block, parent, at, false);\n',
    "      if (block.type === 'thinking') continue;\n      row = blockRow(state, id, block, parent, at, false);\n",
    'scene-thought',
    40,
  ],
])
  test(`25B2: the oracle sees ${what}`, async () => {
    const planted = walker(await storeWith(old, put));
    const seeds = range(1, 40);
    const seen = flagged(planted, 'scenes', seeds).bad;
    assert.ok(seen.length >= least, `${seen.length} of ${seeds.length} seeds see it`);
    const other = seen.filter(b => !b.flags.some(f => f.flag === flag));
    assert.equal(other.length, 0, `seen by another flag than ${flag}:\n${told(other)}`);
    assert.equal(flagged(own, 'scenes', seeds).bad.length, 0, 'the store as it is passes the same walks');
  });

// 25T2: the tests lens' three plants (R3 in both its forms: the error's words dropped
// where the answer is kept, and after it), each seen by the scene that is about it in
// every one of the suite's first forty seeds.
for (const [what, old, put, flag] of [
  [
    "a card without its why (planted: the ask keeps none of the request's reason)",
    '    request: req,\n',
    '    request: { ...req, decision_reason: undefined, decision_reason_type: undefined },\n',
    'scene-asks',
  ],
  [
    'a turn that failed read as one that ended well (planted: a turn fails only by the permission check)',
    "    (checked || Boolean(d.is_error) || Boolean(d.subtype && d.subtype !== 'success'));\n",
    '    checked;\n',
    'scene-broke',
  ],
  [
    'a failed call that says "failed" and nothing of what went wrong (planted: an error keeps no words)',
    "    content: content ?? '',\n    isError: Boolean(isError),\n",
    "    content: isError ? '' : (content ?? ''),\n    isError: Boolean(isError),\n",
    'scene-failed',
  ],
  [
    "the same, planted behind the row's state (the error's words taken out after they were kept)",
    "  row.state = isError ? 'error' : 'done';\n",
    "  row.state = isError ? 'error' : 'done';\n  if (isError) row.result.content = '';\n",
    'scene-failed',
  ],
])
  test(`25T2: the oracle sees ${what}`, async () => {
    const planted = walker(await storeWith(old, put));
    const seeds = range(1, 40);
    const seen = flagged(planted, 'scenes', seeds).bad;
    assert.equal(seen.length, seeds.length, `${seen.length} of ${seeds.length} seeds see it`);
    const other = seen.filter(b => !b.flags.some(f => f.flag === flag));
    assert.equal(other.length, 0, `seen by another flag than ${flag}:\n${told(other)}`);
    assert.equal(flagged(own, 'scenes', seeds).bad.length, 0, 'the store as it is passes the same walks');
  });

// The seventeenth is seen by the snapshot's own walk, with no scene: after a snapshot
// that begins inside a message, the call's own message is not found by the call's name.
test("25B2: the oracle sees a call that says only its name after a snapshot (planted: a message's block is not looked up by its call's id)", async () => {
  const planted = walker(
    await storeWith(
      '    if (!row && block.id) row = state.tools.get(block.id);\n    if (!row) {\n      row = blockRow(state, id, block, parent, at, false);\n',
      '    if (!row) {\n      row = blockRow(state, id, block, parent, at, false);\n'
    )
  );
  const seeds = [3, 8, 16, 24, 25];
  const snaps = snapshots(3, 26);
  const seen = flagged(planted, 'snap', seeds, snaps).bad;
  assert.deepEqual(
    seen.map(b => [b.seed, b.flags.some(f => f.flag === 'same')]),
    seeds.map(seed => [seed, true])
  );
  assert.equal(flagged(own, 'snap', seeds, snaps).bad.length, 0, 'the store as it is passes the same walks');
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
