// tools/test.sh node test/scroll26b-stream.test.mjs
// 26C5: the two walks had a stand-in stream of Claude Code each. The window's
// (test/stubs/scroll26-walk.mjs) wrote a call's result where the recordings have it,
// also while a later block of the same message is still open; the fold's
// (test/stubs/fold24-walk.mjs `streamed`) wrote every result after its message's stop.
// ONE stream now, test/stubs/stream26.mjs, and both walks write by it.
// Here: what the recordings say of that order; that the fold's walk's log has it; that
// neither walk writes a streamed line of its own; and a fault only that order reaches,
// planted: found by the fold's walk on the one stream, and by no walk on the order it had.
// (That the fold's walks are clean on the one stream: test/fold24-walk.test.mjs, its
// streamed kinds. By hand, 600 walks with his acts and 600 without: none flagged.)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { streamed } from './stubs/fold24-walk.mjs';

const text = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

// Of Claude's own lines (no agent's): the calls' results, and how many of them come
// while a block of a message is open.
function order(lines) {
  let open = false;
  const said = { results: 0, open: 0 };
  for (const d of lines) {
    if (d.parent_tool_use_id) continue;
    if (d.type === 'stream_event') {
      if (d.event?.type === 'content_block_start') open = true;
      if (d.event?.type === 'content_block_stop') open = false;
    }
    if (d.type !== 'user' || !Array.isArray(d.message?.content)) continue;
    for (const block of d.message.content) {
      if (block.type !== 'tool_result') continue;
      said.results += 1;
      if (open) said.open += 1;
    }
  }
  return said;
}

const recorded = name =>
  text(`../fixtures/${name}`)
    .split('\n')
    .filter(line => line.trim())
    .map(line => JSON.parse(line))
    .filter(env => env.k === 'c')
    .map(env => env.d);

for (const name of ['tools.jsonl', 'twoturns.jsonl'])
  test(`the recordings: in fixtures/${name} 11 of 22 results come while a block of the same message is open`, () => {
    assert.deepEqual(order(recorded(name)), { results: 22, open: 11 });
  });

test('the fold’s walk’s log has the recorded order: of sixty walks’ results one in five at the least comes while a block is open; `apart`, the order it had: none', () => {
  const all = { results: 0, open: 0 };
  let walks = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const said = order(streamed(seed).map(line => line.env.d));
    all.results += said.results;
    all.open += said.open;
    if (said.open) walks += 1;
    assert.equal(
      order(streamed(seed, { apart: true }).map(line => line.env.d)).open,
      0,
      `seed ${seed}, apart`
    );
  }
  assert.ok(all.results > 600, `${all.results} results`);
  assert.ok(
    all.open * 5 >= all.results,
    `${all.open} of ${all.results} while a block is open`
  );
  assert.ok(walks >= 50, `${walks} of 60 walks have one`);
});

test('a compaction in the fold’s walk’s log is followed by its `user` line, and a thought’s pieces by their token lines: the one stream’s', () => {
  let compactions = 0;
  let thoughts = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const lines = streamed(seed).map(line => line.env.d);
    for (const [at, d] of lines.entries()) {
      if (d.subtype === 'compact_boundary') {
        compactions += 1;
        assert.equal(lines[at + 1]?.isCompactSummary, true, `seed ${seed}`);
      }
      if (d.event?.delta?.type === 'thinking_delta') {
        thoughts += 1;
        assert.equal(lines[at + 1]?.subtype, 'thinking_tokens', `seed ${seed}`);
      }
    }
  }
  assert.ok(compactions > 5, `${compactions} compactions`);
  assert.ok(thoughts > 100, `${thoughts} pieces of thoughts`);
});

test('neither walk writes a streamed line of its own: both take stubs/stream26.mjs', () => {
  for (const name of ['fold24-walk.mjs', 'scroll26-walk.mjs']) {
    const source = text(`./stubs/${name}`);
    assert.match(
      source,
      /from '\.\/stream26\.mjs'|import\('\.\/stream26\.mjs'\)/,
      name
    );
    for (const own of [
      "'stream_event'",
      'content_block_start',
      'content_block_delta',
      "'message_stop'",
      "'thinking_tokens'",
    ])
      assert.equal(source.includes(own), false, `${name} has ${own}`);
  }
});

// The fold's walk with a fault planted (the stand-in's PLANTS), in a process of its own.
function planted(plant, how) {
  const out = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./stubs/fold24-walk.mjs', import.meta.url)),
      'from=6000',
      'seeds=60',
      'stream=1',
      'quiet=1',
      ...how,
    ],
    {
      env: { ...process.env, FOLD24_PLANT: plant },
      encoding: 'utf8',
      timeout: 27_000,
    }
  );
  assert.equal(out.status, 0, out.stderr);
  const found = JSON.parse(out.stdout);
  return { flagged: found.flagged, kinds: found.kinds };
}

// The fault: a call's result closes what is still being written of its message, so the
// next call, whose block is open, is "cut short" (mod/store.js, planted at load).
test('a fault only the recorded order reaches is found by the fold’s walk on the one stream (46 of 60 walks from seed 6000, by O2)…', () => {
  assert.deepEqual(planted('midends', []), { flagged: 46, kinds: { O2: 46 } });
});

test('…and by none on the order the fold’s walk had (every result after its message’s stop)', () => {
  assert.deepEqual(planted('midends', ['apart=1']), { flagged: 0, kinds: {} });
});
