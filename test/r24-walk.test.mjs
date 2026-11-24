import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

// tools/test.sh node test/r24-walk.test.mjs
// The random walk over the pane's link (stubs/r24-walk.mjs: the far side, the acts, the
// oracle, and what the oracle does not hold against the pane, each with its reason):
// pass 24's robustness lens wrote it, and it runs here from now on. A CHANGE TO
// transport.js RUNS THIS. Every flag is a failure: a walk that fails is shrunk and
// written out in the message as a script, which `walkOf` reads back for a test of its
// own. (`asleep-on-older-log` was counted and not failed on until 24R5: it is a flag
// like any other now.)
//
// More walks than the suite's: R24_SEEDS=5000 tools/test.sh node test/r24-walk.test.mjs
// (fresh seeds from R24_FROM on, 3000000 where none is given). The far side's reader
// says how many bytes it sent, as tail.py does (24R1b); as a reader of before that (no
// `n`: one still installed on a machine): R24_READER=today, for the fresh walks.
//
// Red on main at c1abfcb, before 24R1 (a read whose body was cut short), 24R2 (a send
// believed on any answer) and 24R3 (`null` as a JS message under the box), by THIS
// oracle: 139 of the 310 seeds the lens' runs flagged (`lost-silently` 90,
// `rows-differ` 34, `raw-js-under-box` 16, `own-fault` 4, `arrived-and-still-in-box`
// 1). The other 171 were flags of the lens' earlier oracle ("stopped" taken for a link
// that is not back, any call after a close, a box that keeps what "may have run"),
// which this one judges otherwise: they are walked all the same.
import { once, show, shrunk, walkOf } from './stubs/r24-walk.mjs';

// The seeds the lens' runs flagged: `/tmp/p24-throws/flagged.tsv` (seeds 1 to 400 and
// 800 each from 100000 to 400000: 212) and its later runs (`out-c5` to `out-c8`: 800
// each from 500000 to 800000: 98).
const NAMED = {
  red: [
    11, 40, 42, 101, 125, 126, 158, 329, 349, 100006, 100040, 100056,
    100092, 100101, 100209, 100273, 100342, 100356, 100401, 100410, 100527, 100541, 100582, 100604,
    100631, 100699, 100721, 200092, 200123, 200125, 200189, 200192, 200219, 200308, 200347, 200433,
    200449, 200470, 200502, 200508, 200599, 200729, 300033, 300105, 300109, 300131, 300186, 300195,
    300347, 300383, 300390, 300410, 300489, 300536, 300657, 300760, 400015, 400075, 400167, 400186,
    400291, 400413, 400439, 400454, 400505, 400537, 400596, 400740, 400762, 400766, 400796, 500019,
    500099, 500133, 500137, 500163, 500171, 500246, 500247, 500381, 500492, 500527, 500617, 500629,
    500637, 500669, 500708, 500773, 500795, 600009, 600034, 600221, 600266, 600285, 600361, 600414,
    600420, 600451, 600504, 600556, 600762, 700012, 700036, 700159, 700163, 700184, 700191, 700194,
    700228, 700235, 700240, 700299, 700341, 700395, 700481, 700505, 700576, 700636, 700698, 700716,
    700770, 800043, 800069, 800108, 800121, 800197, 800215, 800335, 800424, 800493, 800534, 800587,
    800609, 800645, 800667, 800723, 800731, 800740, 800772,
  ],
  judged: [
    2, 5, 16, 17, 114, 172, 250, 334, 355, 358, 374, 377,
    387, 100004, 100032, 100044, 100046, 100070, 100096, 100099, 100143, 100250, 100275, 100345,
    100374, 100390, 100430, 100447, 100465, 100476, 100533, 100539, 100543, 100555, 100563, 100587,
    100640, 100736, 100740, 100743, 100749, 100756, 100774, 200047, 200087, 200094, 200126, 200140,
    200165, 200184, 200252, 200255, 200265, 200297, 200313, 200372, 200412, 200429, 200467, 200490,
    200493, 200516, 200552, 200553, 200555, 200561, 200600, 200693, 200740, 200747, 200748, 200759,
    200789, 200797, 300024, 300221, 300229, 300231, 300236, 300253, 300282, 300355, 300367, 300389,
    300411, 300461, 300477, 300506, 300513, 300520, 300530, 300534, 300555, 300556, 300587, 300640,
    300654, 300668, 300715, 300742, 300743, 300746, 300752, 300790, 400009, 400017, 400043, 400093,
    400111, 400118, 400131, 400136, 400139, 400140, 400189, 400225, 400253, 400277, 400310, 400358,
    400377, 400385, 400420, 400437, 400465, 400466, 400488, 400499, 400500, 400536, 400550, 400556,
    400587, 400682, 400696, 400704, 400707, 400719, 400725, 400779, 400797, 500003, 500057, 500090,
    500323, 500421, 500488, 500489, 500501, 600109, 600209, 600377, 600457, 600465, 600644, 600726,
    700160, 700237, 700317, 700437, 700507, 700791, 800038, 800211, 800212, 800280, 800368, 800383,
    800465, 800638, 800763,
  ],
};
// What the fixer's own fresh walks found (the engine's head says how each is judged):
// 500488 (a pane that sleeps while a daemon lives: he looks, and it reads on), 2000482
// (24R5: asleep on an older log).
const FOUND = [500488, 2000482];
// 24R5's walk at its shortest, as the shrinker gave it.
const ASLEEP = 'born; kill; jump; replace; mode send half 1; send 2; kill';
// The lens' planted fault (a send that failed written down as "the daemon has it") in
// the first sixty seeds: these eleven walks lose a message without a word.
const PLANTED = [3, 5, 11, 12, 19, 25, 35, 40, 42, 47, 54];
// The walk a resend under a new name is seen by. (No walk of the lens' drew it: the
// answer to a send must be lost AND the log not read, so that the box gets the words
// back while the daemon has them, and then Enter again: three acts in a row of 12.)
const RESEND = 'born; mode send lostsend 1; mode tail never 5; send 3; wait 50; again 3';

const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const MORE = Number(process.env.R24_SEEDS) || 0;
const FROM = Number(process.env.R24_FROM) || 3000000;
const READER = process.env.R24_READER === 'today' ? 'today' : 'says';
// The suite gives a test 30 s; these have a limit of their own.
const LIMIT = 240000;
const kindsOf = flags => [...new Set(flags.map(f => f.kind))];

// Walks those seeds (the first `must` whatever the time, the rest until `budget` ms are
// over): none has a flag. The first three that have are shrunk.
async function walked(t, seeds, { must = seeds.length, budget = Infinity, how = {} } = {}) {
  const until = performance.now() + budget;
  const bad = [];
  let ran = 0;
  for (const seed of seeds) {
    if (ran >= must && performance.now() > until) break;
    const kinds = kindsOf((await once({ seed }, how)).flags);
    ran += 1;
    if (kinds.length) bad.push({ seed, kinds });
  }
  if (ran < seeds.length) t.diagnostic(`${ran} of ${seeds.length} walks in ${Math.round(budget / 1000)} s`);
  const told = [];
  for (const { seed, kinds } of bad.slice(0, 3)) {
    const kind = kinds[0];
    const less = await shrunk({ seed }, kind, how, performance.now() + 8000);
    told.push(`seed ${seed}: ${kinds.join(', ')}\n  ${less ? show(less.script) : '(not again)'}\n  ${JSON.stringify(less?.flag.more)}`);
  }
  assert.equal(bad.length, 0, `${bad.length} of ${ran} walks have a flag (seeds ${bad.map(b => b.seed).join(' ')}):\n${told.join('\n')}`);
  return ran;
}

test("the walk: the 139 named seeds that were red at the lens' HEAD", { timeout: LIMIT }, async t => {
  assert.equal(NAMED.red.length, 139);
  await walked(t, NAMED.red);
});

test("the walk: the 171 named seeds the lens' earlier oracle flagged, and what the fixer's walks found", { timeout: LIMIT }, async t => {
  assert.equal(NAMED.judged.length, 171);
  await walked(t, [...NAMED.judged, ...FOUND]);
});

test('the oracle sees a planted fault: a send that failed, written down as one the daemon has', { timeout: LIMIT }, async () => {
  const unseen = [];
  for (const seed of PLANTED) {
    const kinds = kindsOf((await once({ seed }, { plant: 'had' })).flags);
    if (!kinds.includes('lost-silently')) unseen.push(seed);
    // …and without the plant the same walk has no flag.
    assert.deepEqual(kindsOf((await once({ seed })).flags), [], `seed ${seed}, nothing planted`);
  }
  assert.deepEqual(unseen, [], 'planted and not seen');
});

test('the oracle sees a resend under a new name: one daemon takes the message twice', async () => {
  const walk = { seed: 7, script: walkOf(RESEND) };
  const planted = await once(walk, { plant: 'newname' });
  assert.deepEqual(
    planted.flags.map(f => [f.kind, f.more]),
    [['same-daemon-took-it-twice', 'm1-7@1']]
  );
  // (As the pane is: the same name, and the daemon knows it.)
  const real = await once(walk);
  assert.deepEqual(real.flags, []);
  assert.equal(show(real.trace), RESEND, 'every act of the script was done');
});

test('24R5: a pane asleep on an older log reads the newer one (seed 2000482 and its shortest walk); the pane of before is flagged', { timeout: LIMIT }, async () => {
  for (const walk of [{ seed: 2000482 }, { seed: 2000482, script: walkOf(ASLEEP) }]) {
    assert.deepEqual((await once(walk)).flags, [], JSON.stringify(walk));
    // …and with a pane that does not ask whether its log started over, the oracle says so.
    assert.deepEqual(kindsOf((await once(walk, { plant: 'asleep' })).flags), ['asleep-on-older-log'], JSON.stringify(walk));
  }
  const short = await once({ seed: 2000482, script: walkOf(ASLEEP) });
  assert.equal(show(short.trace), ASLEEP, 'every act of the script was done');
});

test("24R1b: the lens' seed 158 (a log's first read after a reload, cut on a line's end): refused and read again with the reader as it is, which says its length; taken by an older reader's word, and flagged", { timeout: LIMIT }, async () => {
  // The reader as it is says `n`: the walk's far side stands in for THAT one.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-r24-walk-'));
  try {
    const dir = path.join(home, 'my-claude', 'slots', 't');
    fs.mkdirSync(dir, { recursive: true });
    const log = '{"s":1,"t":1,"k":"b","d":{"type":"bridge"}}\n{"s":2,"t":1,"k":"u","d":{"type":"user","uuid":"u1","text":"x"}}\n';
    fs.writeFileSync(path.join(dir, 'events.jsonl'), log);
    for (const args of [['t', '0'], ['t', '44', '--past'], ['t', '44'], ['t', String(log.length)]]) {
      const out = execFileSync('python3', ['-I', '-S', new URL('../mod/tail.py', import.meta.url).pathname, ...args], {
        env: { ...process.env, XDG_STATE_HOME: home },
        timeout: 30000,
      }).toString();
      const cut = out.indexOf('\n');
      assert.equal(JSON.parse(out.slice(0, cut)).n, Buffer.byteLength(out.slice(cut + 1)), args.join(' '));
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  assert.deepEqual((await once({ seed: 158 })).flags, []);
  assert.deepEqual((await once({ seed: 158 }, { reader: 'says' })).flags, []);
  // (The limit that stays for a reader without the count: `cameWhole` cannot tell.)
  assert.deepEqual(kindsOf((await once({ seed: 158 }, { reader: 'today' })).flags), ['rows-differ']);
});

test('a walk run again from what it did (its script) is the same walk, and the shrinker makes it shorter with the flag still there', { timeout: LIMIT }, async () => {
  const how = { plant: 'had' };
  for (const seed of [3, 12, 40]) {
    const first = await once({ seed }, how);
    const again = await once({ seed, script: first.trace }, how);
    assert.equal(show(again.trace), show(first.trace), `seed ${seed}`);
    assert.deepEqual(again.flags, first.flags, `seed ${seed}`);
    assert.deepEqual(walkOf(show(first.trace)).map(String), first.trace.map(act => act.map(String)).map(String));
  }
  const whole = await once({ seed: 3 }, how);
  const less = await shrunk({ seed: 3 }, 'lost-silently', how, performance.now() + 15000);
  assert.ok(less, 'the flag is there');
  assert.equal(less.flag.kind, 'lost-silently');
  assert.ok(less.script.length < whole.trace.length, `${show(less.script)} of ${show(whole.trace)}`);
  assert.ok(less.script.length <= 6, show(less.script));
  // (Shorter, and it still has it.)
  assert.ok((await once({ seed: 3, script: less.script }, how)).flags.some(f => f.kind === 'lost-silently'));
  // A walk with no such flag is not shrunk.
  assert.equal(await shrunk({ seed: 3 }, 'lost-silently', {}, performance.now() + 5000), null);
});

test('the walk: fresh seeds from 2000000 on, as many as fit in 15 seconds', { timeout: LIMIT }, async t => {
  const ran = await walked(t, range(2000000, 2000), { must: 30, budget: 15000 });
  t.diagnostic(`${ran} fresh walks`);
});

if (MORE)
  test(`the walk: ${MORE} fresh walks from ${FROM} (the reader: ${READER})`, { timeout: 3600000 }, async t => {
    await walked(t, range(FROM, MORE), { how: { reader: READER } });
  });
