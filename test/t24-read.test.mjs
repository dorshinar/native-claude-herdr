// tools/test.sh node test/t24-read.test.mjs
// 24T6 (pass 24's tests lens): what a read was short by is counted for ONE place and ONE
// count, in a row (transport.js `cameWhole`, `lacking`). SHORT_MOST reads of a place that
// each lack the same bytes and are made of whole lines are how those bytes arrive, and
// the next is taken as it came; a link that cuts drops another count each time, and such
// a read is never taken, however many there are. Each half of that identity could go and
// every test passed: a count kept across counts took the fourth of four cuts whole (the
// place moved, the lines behind the cut were missing until the pane was loaded again:
// 24R1 once more), one kept across places took a piece of the past short, one kept
// across a whole read took the second cut of a log that started over.
// And the leave a letter that is no text has: two bytes for each, not three.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, flush, holdClock } from './stubs/pane.mjs';

holdClock();
const { Session, tail } = await import('../mod/transport.js');

const bytes = text => Buffer.byteLength(text);
const LINE = '{"s":1,"t":1,"k":"b","d":{"type":"x"}}\n';
const lines = n => LINE.repeat(n);

// One read of `slot` from `from`, answered with `header` and `body`: taken (true) or
// refused as a reader's answer that is none (false).
async function takes(slot, header, body, past = false) {
  globalThis.__exec = async () => ({
    code: 0,
    stdout: `${JSON.stringify(header)}\n${body}`,
    stderr: '',
  });
  return tail(null, slot, header.from, { past }).then(
    () => true,
    e => (e.unshaped ? false : `threw ${e.message}`)
  );
}
// A read whose header says `said` lines from `from` and whose body holds `came` of them.
const short = (slot, from, said, came, more = {}) =>
  takes(
    slot,
    { from, o: from + bytes(lines(said)), n: bytes(lines(said)), ...more },
    lines(came)
  );

test('24T6: reads of one place that are short by ANOTHER count each time, whole lines each time, are never taken: eight in a row; the whole one is', async () => {
  const got = [];
  // (Five lines said; four came, then three, and so on: a link that cuts where it drops.)
  for (let n = 0; n < 8; n += 1)
    got.push(await short('t24-a', 10, 5, n % 2 ? 3 : 4));
  assert.deepEqual(got, Array(8).fill(false));
  assert.equal(await short('t24-a', 10, 5, 5), true);
});

test('24T6: …and the same count three times is how the bytes arrive: the fourth is taken (the twin: the count is what differs above)', async () => {
  const got = [];
  for (let n = 0; n < 4; n += 1) got.push(await short('t24-b', 10, 5, 4));
  assert.deepEqual(got, [false, false, false, true]);
});

test('24T6: three short reads of one place, then a read of ANOTHER place short by the same count (a piece of the past, while the live read is cut): not taken, the count is of one place', async () => {
  const got = [];
  for (let n = 0; n < 3; n += 1) got.push(await short('t24-c', 900, 5, 4));
  got.push(await short('t24-c', 40, 5, 4, {}));
  assert.deepEqual(got, [false, false, false, false]);
  // (Of that other place it is the first: two more, and the fourth is taken.)
  got.length = 0;
  for (let n = 0; n < 3; n += 1) got.push(await short('t24-c', 40, 5, 4));
  assert.deepEqual(got, [false, false, true]);
});

test("24T6: a log's start short twice, then whole; the log starts over and its start is short again by as much: counted anew, three are refused and the fourth taken", async () => {
  const start = came => short('t24-d', 0, 5, came, { snapshot: true });
  assert.deepEqual([await start(4), await start(4)], [false, false]);
  assert.equal(await start(5), true);
  const got = [];
  for (let n = 0; n < 4; n += 1) got.push(await start(4));
  assert.deepEqual(got, [false, false, false, true]);
});

test('24T6: a letter that is no text weighs two bytes more at most: a body three bytes longer than its header says, one such letter in it, is not that letter', async () => {
  const half = `{"s":1,"t":1,"k":"b","d":{"text":"caf${String.fromCharCode(0xfffd)}"}}\n`;
  const said = less => ({ from: 10, o: 10 + bytes(half) - less });
  assert.equal(await takes('t24-e1', said(2), half), true);
  assert.equal(await takes('t24-e2', said(3), half), false);
  // (Two such letters: four bytes, not five.)
  const two = half + half;
  const of = less => ({ from: 10, o: 10 + bytes(two) - less });
  assert.equal(await takes('t24-e3', of(4), two), true);
  assert.equal(await takes('t24-e4', of(5), two), false);
});

// -- the same, as a person meets it: through the pane's own loop ------------------------------

let seq = 0;
const line = (k, d) => ({ s: (seq += 1), t: 1, k, d });
const INIT = () =>
  line('c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' });
const said = (uuid, text) =>
  line('u', { type: 'user', uuid, text, images: [], files: [] });
const text = list => list.map(l => `${JSON.stringify(l)}\n`).join('');
const users = s =>
  JSON.stringify([s.state.items, s.state.queue]).match(
    /"text":"(line \w+)"/g
  ) ?? [];

test('24T6, in the pane: a link that cuts each read of the news at another line is read again and again and nothing of a cut read is drawn; the first whole read brings every line', async () => {
  const first = text([INIT(), said('u0', 'line zero')]);
  const news = [
    said('u1', 'line one'),
    said('u2', 'line two'),
    said('u3', 'line three'),
  ];
  const at = bytes(first);
  const whole = text(news);
  let cuts = true;
  const asked = [];
  farSide({
    daemon: 'live',
    bridge: {
      ensure: () => ({
        started: false,
        meta: { state: 'idle', session_id: 'S' },
      }),
      status: {
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      },
    },
    tail: call => {
      asked.push(call.offset);
      if (asked.length > 400) return new Promise(() => {});
      if (call.offset === 0)
        return [
          { from: 0, o: at, alive: true, g: 1, snapshot: true, n: at },
          first,
        ];
      if (call.offset !== at) return new Promise(() => {});
      const header = {
        from: at,
        o: at + bytes(whole),
        alive: true,
        g: 1,
        n: bytes(whole),
      };
      if (!cuts) return [header, whole];
      // (Its last line gone, or its last two: whole lines each time.)
      const n = asked.filter(a => a === at).length;
      return [header, text(news.slice(0, n % 2 ? 2 : 1))];
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const cx = context();
  const pass = async seconds => {
    for (let step = 0; step < seconds * 4; step += 1) {
      for (let turn = 0; turn < 6; turn += 1) await flush();
      cx.elapse(250);
    }
    for (let turn = 0; turn < 6; turn += 1) await flush();
  };
  s.run(cx);
  await pass(240);
  const reads = asked.filter(a => a === at).length;
  assert.ok(reads >= 8, `${reads} reads of the place in four minutes`);
  assert.deepEqual([s.offset, s.link, s.away], [at, 'offline', 'answer']);
  assert.deepEqual(users(s), ['"text":"line zero"']);
  cuts = false;
  await pass(60);
  assert.deepEqual(
    [s.offset, s.link, s.away, s.error],
    [at + bytes(whole), 'live', null, null]
  );
  assert.deepEqual(users(s), [
    '"text":"line zero"',
    '"text":"line one"',
    '"text":"line two"',
    '"text":"line three"',
  ]);
  s.close();
});
