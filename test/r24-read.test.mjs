// tools/test.sh node test/r24-read.test.mjs
// 24R1: a read whose header parses and whose BODY IS CUT SHORT was taken whole: the
// place moved to the header's `o`, the half line was dropped without a row, and every
// line behind the cut was missing until the pane was loaded again (none at all where
// the first read of a log was the cut one). The rule now (transport.js `cameWhole`):
// a body that is not the bytes its header says is a read that failed, said in the
// words of a reader's answer that is none, and read again from the same place.
//
// What the body weighs against the header, in every kind of read of the REAL tail.py
// (the first test here runs it and pins each):
//
//   kind of read                          | body's bytes   | the header said so (before `n`)
//   a live read (plain, --client)         | o - from       | (it is the rule)
//   nothing new, an empty log             | 0 = o - from   |
//   "not your turn" (--client)            | 0, no place    | from, o: null
//   the log's start (offset 0)            | any, <= o-from | "snapshot": true, not by how much
//   a piece of the past (--past)          | any, <= o-from | NOTHING (the pane knows it asked)
//   a line too long for one answer        | one short line | NOTHING (the line itself: "left_out": N,
//                                         |                |  and N + 1 is o - from)
//
// So a log's start and a piece of the past could be held to their length only once the
// reader said it: a field `n` (the body's bytes) in the header, which `cameWhole` reads
// where it is a whole number. SINCE 24R1b tail.py SAYS IT, in every kind of read (the
// first test pins each), and a cut that falls on a line's end is refused like any
// other. A reader without it (an older one still installed on a machine) is held as
// before: to its last line being whole, and such a cut is taken (the cells say which).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { flush, holdClock, named, realPane } from './stubs/pane.mjs';

holdClock();
await import('../mod/main.js');
const { awaySays } = await import('../mod/states.js');
const { applyLines, createState } = await import('../mod/store.js');
const { tail, unexpected } = await import('../mod/transport.js');

const TAIL = new URL('../mod/tail.py', import.meta.url).pathname;
const FIXTURES = new URL('../fixtures/', import.meta.url).pathname;
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-r24-'));
process.on('exit', () => fs.rmSync(HOME, { recursive: true, force: true }));
const NEVER = new Promise(() => {});
const bytes = text => Buffer.byteLength(text);

// A slot's log on this machine, as a daemon leaves it: `lines` as objects (written as
// the daemon writes them) or as bytes of their own. The slot is the one the test's
// pane asks the reader for (`named('t')`: the test's own).
let slots = 0;
function slot(lines) {
  const home = path.join(HOME, `s${(slots += 1)}`);
  const dir = path.join(home, 'my-claude', 'slots', named('t'));
  fs.mkdirSync(dir, { recursive: true });
  const parts = lines.map(l =>
    Buffer.isBuffer(l)
      ? l
      : Buffer.from(typeof l === 'string' ? l : `${JSON.stringify(l)}\n`)
  );
  fs.writeFileSync(path.join(dir, 'events.jsonl'), Buffer.concat(parts));
  fs.writeFileSync(path.join(dir, 'gen'), '1');
  return {
    home,
    more(next) {
      for (const l of next)
        fs.appendFileSync(
          path.join(dir, 'events.jsonl'),
          Buffer.isBuffer(l) ? l : `${JSON.stringify(l)}\n`
        );
    },
  };
}

// One read by the real reader, as the pane asks for it (`args`: what stands behind the
// reader's source in the pane's call: the slot, the place, the flags), waiting for
// nothing: its output as the app's `exec` gives it, text.
function readReal(home, args) {
  const told = [...args];
  const wait = told.indexOf('--wait');
  if (wait >= 0) told[wait + 1] = '0';
  return execFileSync('python3', ['-I', '-S', TAIL, ...told], {
    env: { ...process.env, XDG_STATE_HOME: home },
    timeout: 60000,
    maxBuffer: 1 << 26,
  }).toString();
}
const parted = out => {
  const cut = out.indexOf('\n');
  return {
    header: JSON.parse(out.slice(0, cut)),
    body: out.slice(cut + 1),
    head: out.slice(0, cut),
  };
};
// (No daemon holds these logs. Where a test wants a log that is being written, the
// header says so: nothing of the body or the places changes.)
const alive = out => out.replace('"alive":false', '"alive":true');

let serial = 0;
const line = (k, d) => ({ s: (serial += 1), t: 1700000000000 + serial, k, d });
const START = () => [
  line('b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }),
  line('c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' }),
  line('c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  }),
];
const said = (uuid, text) =>
  line('u', { type: 'user', uuid, text, images: [], files: [] });
const piece = event =>
  line('c', { type: 'stream_event', event, parent_tool_use_id: null });
const answer = text =>
  line('c', {
    type: 'assistant',
    message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text }] },
  });
// A turn whose pieces a log's start and a piece of the past leave out.
const TURN = () => [
  said('u1', 'a question'),
  piece({ type: 'message_start' }),
  piece({ type: 'content_block_start', index: 0 }),
  ...Array.from({ length: 12 }, () =>
    piece({
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: 'word '.repeat(8) },
    })
  ),
  piece({ type: 'content_block_stop', index: 0 }),
  piece({ type: 'message_stop' }),
  answer('word '.repeat(96)),
  line('c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  }),
];

// A pane whose read loop reads through `answers(args, n)`: the output of the n-th read
// (text), an Error, or NEVER. Every other call is answered by the stand-in far side.
async function reading(
  t,
  answers,
  {
    status = {
      alive: true,
      log: true,
      meta: { state: 'idle', session_id: 'S' },
    },
  } = {}
) {
  const { v, cx } = await realPane();
  const s = v.session;
  t.after(() => s.close());
  s.link = 'connecting';
  farSide({
    bridge: {
      ensure: () => ({
        started: false,
        meta: { state: 'idle', session_id: 'S' },
      }),
      status: () => status,
    },
  });
  const far = globalThis.__exec;
  const asked = []; // the place each read was asked from
  globalThis.__exec = async (program, args, options) => {
    if (!(args.includes('-S') && args.includes('--wait')))
      return far(program, args, options);
    asked.push(Number(args[5]));
    if (asked.length > 3000) {
      s.close();
      return NEVER;
    }
    const out = await answers(args.slice(4), asked.length);
    if (out instanceof Error)
      return { code: 1, stdout: '', stderr: out.message };
    return { code: 0, stdout: out, stderr: '' };
  };
  s.run(cx);
  const pass = async seconds => {
    for (let step = 0; step < seconds * 4; step += 1) {
      for (let turn = 0; turn < 6; turn += 1) await flush();
      cx.elapse(250);
    }
    for (let turn = 0; turn < 6; turn += 1) await flush();
  };
  const turns = async () => {
    for (let turn = 0; turn < 12; turn += 1) await flush();
  };
  return { v, cx, s, pass, turns, asked };
}
const rows = s =>
  JSON.stringify(
    s.state.items.map(i => [i.id, i.kind, i.text ?? null, i.delivery ?? null])
  );
const NOTE =
  /^Not reading the conversation: the log reader answered something unexpected: \{"from":\d+,"o":\d+,[^ ]*\}\. Trying again; what Claude does meanwhile shows once it is read again\.$/;

test('24R1: what the real reader sends against what its header says, by kind of read', () => {
  const log = slot([...START(), ...TURN()]);
  const first = bytes(
    `${JSON.stringify(JSON.parse(fs.readFileSync(path.join(log.home, `my-claude/slots/${named('t')}/events.jsonl`), 'utf8').split('\n')[0]))}\n`
  );
  const read = (...args) =>
    parted(readReal(log.home, [named('t'), ...args.map(String)]));
  const size = fs.statSync(
    path.join(log.home, `my-claude/slots/${named('t')}/events.jsonl`)
  ).size;
  const span = ({ header }) => header.o - header.from;
  // a live read: the bytes of the log from one place to the other
  for (const flags of [[], ['--client', 'abc']]) {
    const live = read(first, '--wait', 0, ...flags);
    assert.equal(bytes(live.body), span(live), `live ${flags}`);
    assert.equal(live.header.o, size);
    assert.equal(live.header.snapshot, undefined);
  }
  // nothing new
  const none = read(size, '--wait', 0);
  assert.deepEqual([none.body, span(none)], ['', 0]);
  // the log's start: shorter, and the header says that it is one, not by how much
  const start = read(0, '--wait', 0);
  assert.equal(start.header.snapshot, true);
  assert.ok(
    bytes(start.body) < span(start),
    'a snapshot leaves the pieces out'
  );
  // a piece of the past: shorter, and NOTHING in the header says so
  const past = read(first, '--wait', 0, '--past');
  assert.ok(bytes(past.body) < span(past), 'so does a piece of the past');
  assert.equal(past.header.snapshot, undefined);
  // whole lines, each time
  for (const got of [start, past, none])
    assert.ok(got.body === '' || got.body.endsWith('\n'));
  // The reader says how many bytes it sent (`n`), and it is the body's bytes, in every
  // kind of read (24R1b): the meaning `cameWhole` gives the field.
  const kinds = {
    start,
    past,
    none,
    live: read(first, '--wait', 0),
    client: read(first, '--wait', 0, '--client', 'abd'),
    raw: read(first, '--wait', 0, '--raw'),
    'a small piece': read(first, '--wait', 0, '--past', '--max', 300),
    'another log than the place is in': read(first, '--wait', 0, '--gen', 7),
    'no log': parted(readReal(log.home, ['nolog', '0', '--wait', '0'])),
  };
  for (const [kind, got] of Object.entries(kinds))
    assert.equal(got.header.n, bytes(got.body), kind);
  assert.ok(start.header.n < span(start) && past.header.n < span(past));
  assert.deepEqual(
    [kinds['no log'].header.n, kinds['another log than the place is in'].header.rewound],
    [0, true]
  );
});

test('24R1: a line too long for one answer, read live: the short line in its place says its length, and the read is taken', async t => {
  const log = slot(START());
  const outs = [];
  const { s, pass } = await reading(t, args => {
    const out = alive(readReal(log.home, args));
    outs.push(parted(out));
    return outs.length > 12 ? NEVER : out;
  });
  await pass(1);
  assert.equal(s.link, 'live');
  log.more([
    Buffer.from(
      `${JSON.stringify(answer('z'.repeat(8 * 1024 * 1024 + 4096)))}\n`
    ),
    said('u9', 'after it'),
  ]);
  await pass(3);
  const left = outs.find(o => /"left_out":\d+/.test(o.body));
  assert.ok(left, 'the reader left the line out');
  // (The reader's own fact the rule rested on, which still holds: the line's length
  // and its line break. It says how many bytes it sent now: that is the rule.)
  assert.equal(
    Number(/"left_out":(\d+)/.exec(left.body)[1]) + 1,
    left.header.o - left.header.from
  );
  assert.equal(left.header.n, bytes(left.body));
  assert.ok(bytes(left.body) < 400);
  assert.deepEqual([s.link, s.error], ['live', null]);
  assert.equal(
    s.offset,
    fs.statSync(path.join(log.home, `my-claude/slots/${named('t')}/events.jsonl`)).size
  );
  const drawn = JSON.stringify(s.state.items);
  assert.match(drawn, /too large to show/);
  assert.match(drawn, /after it/);
});

// The log's start read whole, then `news`: what the pane holds once all of it is read.
const NEWS = () => [
  said('u1', 'héllo ✓ 你好'),
  line('c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  }),
];

test('24R1: a live read cut at every byte: not taken, the place not moved, the line said; the next good read brings every row and the line goes', async t => {
  const log = slot(START());
  const first = alive(readReal(log.home, [named('t'), '0', '--wait', '0']));
  const at = parted(first).header.o;
  log.more(NEWS());
  const whole = alive(readReal(log.home, [named('t'), String(at), '--wait', '0']));
  const { header, body, head } = parted(whole);
  assert.equal(header.o - header.from, bytes(body));
  // (What a pane that read it whole holds.)
  const twin = await reading(t, (_args, n) =>
    n === 1 ? first : n === 2 ? whole : NEVER
  );
  await twin.pass(1);
  assert.equal(twin.s.offset, header.o);
  const want = rows(twin.s);
  assert.match(want, /héllo ✓ 你好/);
  const raw = Buffer.from(body);
  const wrong = [];
  let refused = 0;
  for (let k = 0; k < raw.length; k += 1) {
    const cut = `${head}\n${raw.subarray(0, k).toString()}`;
    const { s, pass, turns, asked } = await reading(t, (_args, n) =>
      n === 1 ? first : n === 2 ? cut : n === 3 ? whole : NEVER
    );
    await turns();
    // Only the last line break missing: every line is whole, and the read is taken.
    if (k === raw.length - 1) {
      if (s.offset !== header.o || rows(s) !== want || s.link !== 'live')
        wrong.push(`${k}: a body without its last line break is whole`);
      s.close();
      continue;
    }
    refused += 1;
    const note = awaySays(s).note;
    if (s.offset !== at) wrong.push(`${k}: the place moved to ${s.offset}`);
    else if (s.link !== 'offline' || s.away !== 'answer')
      wrong.push(`${k}: ${s.link} ${s.away}`);
    else if (s.error !== unexpected('the log reader', head) || !NOTE.test(note))
      wrong.push(`${k}: says ${note}`);
    await pass(3);
    if (asked[2] !== at) wrong.push(`${k}: read again from ${asked[2]}`);
    if (rows(s) !== want) wrong.push(`${k}: rows ${rows(s)}`);
    if (s.link !== 'live' || s.away !== null || s.error !== null)
      wrong.push(`${k}: the line stays: ${s.link} ${s.away} ${s.error}`);
    if (s.offset !== header.o) wrong.push(`${k}: ends at ${s.offset}`);
    s.close();
  }
  assert.equal(refused, raw.length - 1);
  assert.deepEqual(
    wrong.slice(0, 6),
    [],
    `${wrong.length} faults over ${raw.length} cuts`
  );
});

// The first read of a log, cut at every byte. `told`: whether the reader says how many
// bytes it sent ('real': the reader's header as it stands). `lines`: the log.
async function startCut(t, told, lines = [...START(), ...NEWS()]) {
  const log = slot(lines);
  const out = alive(readReal(log.home, [named('t'), '0', '--wait', '0']));
  const real = parted(out);
  // (The real reader's header, with its length or without: an older reader that is
  // still installed on a machine has none, and both are walked.)
  const { n: _said, ...bare } = real.header;
  const head =
    told === 'real'
      ? real.head
      : JSON.stringify(told ? { ...bare, n: bytes(real.body) } : bare);
  const whole = `${head}\n${real.body}`;
  const twin = await reading(t, (_args, n) => (n === 1 ? whole : NEVER));
  await twin.pass(1);
  const want = rows(twin.s);
  assert.match(want, /héllo ✓ 你好/);
  const raw = Buffer.from(real.body);
  const wrong = [];
  const taken = [];
  for (let k = 0; k < raw.length; k += 1) {
    const cut = `${head}\n${raw.subarray(0, k).toString()}`;
    const { v, s, pass, turns, asked } = await reading(t, (_args, n) =>
      n === 1 ? cut : n === 2 ? whole : NEVER
    );
    await turns();
    if (s.offset !== 0) {
      taken.push(k);
      s.close();
      continue;
    }
    if (s.state.items.length)
      wrong.push(`${k}: rows of a read that was not taken`);
    if (
      s.link !== 'offline' ||
      s.away !== 'answer' ||
      s.error !== unexpected('the log reader', head)
    )
      wrong.push(`${k}: ${s.link} ${s.away} ${s.error}`);
    const says = awaySays(s);
    if (
      says.title !== 'Cannot read the conversation' ||
      says.detail !== s.error
    )
      wrong.push(`${k}: the greeting ${says.title}`);
    await pass(3);
    if (asked[1] !== 0) wrong.push(`${k}: read again from ${asked[1]}`);
    if (rows(s) !== want) wrong.push(`${k}: rows ${rows(s)}`);
    if (s.link !== 'live' || s.away !== null || s.error !== null)
      wrong.push(`${k}: the line stays`);
    void v;
    s.close();
  }
  // Where each line of the body ends: a cut there leaves whole lines.
  // (Before its line break or behind it: the last line reads either way.)
  const ends = [0];
  for (let i = 0; i < raw.length - 1; i += 1)
    if (raw[i] === 10) ends.push(i, i + 1);
  return { wrong, taken, ends, last: raw.length - 1, cuts: raw.length, real };
}

test("24R1: a log's first read cut at every byte, the reader saying its length (`n`): none taken but the one that lacks only its last line break", async t => {
  const { wrong, taken, last, cuts } = await startCut(t, true);
  assert.deepEqual(
    wrong.slice(0, 6),
    [],
    `${wrong.length} faults over ${cuts} cuts`
  );
  assert.deepEqual(taken, [last]);
});

test("24R1: a log's first read cut at every byte, a reader that does not say its length (tail.py before 24R1b, as an older one still installed): a cut inside a line is not taken; one on a line's end still is", async t => {
  const { wrong, taken, ends, last, cuts } = await startCut(t, false);
  assert.deepEqual(
    wrong.slice(0, 6),
    [],
    `${wrong.length} faults over ${cuts} cuts`
  );
  // (What stays open for a reader without `n`: these cuts lose the lines behind them.)
  assert.deepEqual(taken, [...ends, last]);
});

// A short turn whose pieces a log's start and a piece of the past leave out.
const SHORT = () => [
  said('u0', 'a question'),
  piece({ type: 'message_start' }),
  piece({
    type: 'content_block_start',
    index: 0,
    content_block: { type: 'text', text: '' },
  }),
  piece({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text: 'word ' },
  }),
  piece({ type: 'content_block_stop', index: 0 }),
  piece({ type: 'message_stop' }),
  answer('word '),
  line('c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  }),
];

test("24R1b: a log's first read as the reader sends it (its own header, shorter than the places are apart), cut at every byte: none taken but the one that lacks only its last line break", async t => {
  const { wrong, taken, ends, last, cuts, real } = await startCut(t, 'real', [
    ...START(),
    ...SHORT(),
    ...NEWS(),
  ]);
  // (The reader's own word, and the case the count is for: pieces were left out.)
  assert.equal(real.header.n, bytes(real.body));
  assert.ok(real.header.n < real.header.o - real.header.from);
  assert.equal(real.header.snapshot, true);
  assert.ok(ends.length > 12, 'cuts on line ends among them');
  assert.deepEqual(
    wrong.slice(0, 6),
    [],
    `${wrong.length} faults over ${cuts} cuts`
  );
  assert.deepEqual(taken, [last]);
});

test("24R1b: a piece of the past as the reader sends it, cut at every byte: `tail` takes the whole one and the one that lacks only its last line break; by an older reader's header a cut on a line's end is still taken", async () => {
  const log = slot([...START(), ...SHORT(), ...NEWS()]);
  const file = fs.readFileSync(
    path.join(log.home, `my-claude/slots/${named('t')}/events.jsonl`)
  );
  const at = file.indexOf(10) + 1;
  const { header, body, head } = parted(
    readReal(log.home, [named('t'), String(at), '--wait', '0', '--past'])
  );
  assert.equal(header.n, bytes(body));
  assert.ok(header.n < header.o - header.from, 'pieces were left out');
  assert.equal(header.snapshot, undefined);
  const raw = Buffer.from(body);
  const { n: _said, ...bare } = header;
  const ends = [0];
  for (let i = 0; i < raw.length - 1; i += 1)
    if (raw[i] === 10) ends.push(i, i + 1);
  let calls = 0;
  const takes = async (first, k) => {
    globalThis.__exec = async () => ({
      code: 0,
      stdout: `${first}\n${raw.subarray(0, k).toString()}`,
      stderr: '',
    });
    // (A slot of its own each: what a slot's reads were short by before is the rule's too.)
    return tail(null, `past${(calls += 1)}`, at, { past: true }).then(
      () => true,
      e => (e.unshaped ? false : `threw ${e.message}`)
    );
  };
  const taken = { says: [], older: [] };
  for (let k = 0; k <= raw.length; k += 1) {
    const says = await takes(head, k);
    const older = await takes(JSON.stringify(bare), k);
    assert.equal(typeof says, 'boolean', `${k}: ${says}`);
    assert.equal(typeof older, 'boolean', `${k}: ${older}`);
    if (says) taken.says.push(k);
    if (older) taken.older.push(k);
  }
  assert.deepEqual(taken.says, [raw.length - 1, raw.length]);
  assert.deepEqual(taken.older, [...ends, raw.length - 1, raw.length]);
  assert.ok(ends.length > 8);
});

test('24R1: a letter that is no text in a line (a write that broke in half a letter), read live: the read is taken at once', async t => {
  const log = slot(START());
  const outs = [];
  const { s, pass, asked } = await reading(t, args => {
    const out = alive(readReal(log.home, args));
    outs.push(parted(out));
    return out;
  });
  await pass(1);
  log.more([
    Buffer.concat([
      Buffer.from('{"s":90,"t":1,"k":"u","d":{"type":"user","uuid":"u5","text":"caf'),
      Buffer.from([0xc3]),
      Buffer.from('","images":[],"files":[]}}\n'),
    ]),
    said('u6', 'and on'),
  ]);
  await pass(2);
  // (As text it weighs more than the bytes that were sent: U+FFFD for the half letter.)
  const live = outs.find(o => o.body.includes('caf'));
  assert.equal(bytes(live.body), live.header.o - live.header.from + 2);
  assert.deepEqual([s.link, s.error], ['live', null]);
  assert.ok(!s.phases.some(([what]) => what.startsWith('failed')));
  assert.ok(asked.every((a, i) => !i || a >= asked[i - 1]));
  assert.match(JSON.stringify([s.state.items, s.state.queue]), /and on/);
});

test('24R1: a body that differs by the same count at every read of one place, whole lines each time: three are not taken, the fourth is (a conversation is not closed for good by one line)', async t => {
  const log = slot(START());
  const first = alive(readReal(log.home, [named('t'), '0', '--wait', '0']));
  const at = parted(first).header.o;
  log.more([said('u1', 'two  blanks'), said('u2', 'and on')]);
  // (A far side that loses a byte inside a line, the same one each time.)
  const less = () =>
    alive(readReal(log.home, [named('t'), String(at), '--wait', '0'])).replace(
      'two  blanks',
      'two blanks'
    );
  const { s, pass, asked } = await reading(t, (_args, n) =>
    n === 1 ? first : Number(_args[1]) === at ? less() : NEVER
  );
  await pass(1);
  assert.deepEqual([s.link, s.away, s.offset], ['offline', 'answer', at]);
  await pass(60);
  assert.deepEqual([s.link, s.away, s.error], ['live', null, null]);
  assert.equal(
    asked.filter(a => a === at).length,
    4,
    'three refused, the fourth taken'
  );
  assert.match(rows(s), /two blanks/);
  assert.match(JSON.stringify(s.state.queue), /and on/);
});

test('24R1: a body cut at another byte at every read is never taken, and the reads are paced: a handful a minute, not one a second', async t => {
  const log = slot(START());
  const first = alive(readReal(log.home, [named('t'), '0', '--wait', '0']));
  const at = parted(first).header.o;
  log.more(NEWS());
  const { head, body } = parted(
    alive(readReal(log.home, [named('t'), String(at), '--wait', '0']))
  );
  const raw = Buffer.from(body);
  let n = 0;
  const { s, pass, asked } = await reading(t, (_args, read) =>
    read === 1
      ? first
      : `${head}\n${raw.subarray(0, 5 + ((n += 7) % 60)).toString()}`
  );
  await pass(300);
  assert.deepEqual(
    [s.link, s.away, s.offset, s.state.items.length],
    ['offline', 'answer', at, 0]
  );
  const reads = asked.filter(a => a === at).length;
  assert.ok(reads >= 15 && reads <= 30, `${reads} reads in five minutes`);
});

test('24R1 (the same pace for 23R5): a reader that names no place at every read from a place is asked a handful of times a minute', async t => {
  const log = slot(START());
  const first = alive(readReal(log.home, [named('t'), '0', '--wait', '0']));
  const at = parted(first).header.o;
  const { s, pass, asked } = await reading(t, (_args, read) =>
    read === 1 ? first : '{"from":0,"alive":true,"g":1}\n'
  );
  await pass(300);
  assert.deepEqual([s.link, s.away, s.offset], ['offline', 'answer', at]);
  const reads = asked.filter(a => a === at).length;
  assert.ok(reads >= 15 && reads <= 30, `${reads} reads in five minutes`);
});

// `tail` itself, one answer each: the cells of the rule.
test('24R1: the rule, cell by cell (`tail`)', async () => {
  const one = '{"s":1,"t":1,"k":"b","d":{"type":"x"}}\n';
  const two = one + one;
  const HALF = `{"s":1,"t":1,"k":"b","d":{"text":"caf${String.fromCharCode(0xfffd)}"}}\n`;
  const cells = [
    // [what, the header, the body, past?, taken?]
    [
      'a live read, its bytes',
      { from: 10, o: 10 + two.length },
      two,
      false,
      true,
    ],
    [
      'a live read, a line short',
      { from: 10, o: 10 + two.length },
      one,
      false,
      false,
    ],
    [
      'a live read, cut in a line',
      { from: 10, o: 10 + two.length },
      two.slice(0, -9),
      false,
      false,
    ],
    [
      'a live read, nothing of it',
      { from: 10, o: 10 + two.length },
      '',
      false,
      false,
    ],
    [
      'a live read, more than it says',
      { from: 10, o: 10 + one.length },
      two,
      false,
      false,
    ],
    [
      'a live read, only its last line break missing',
      { from: 10, o: 10 + two.length },
      two.slice(0, -1),
      false,
      true,
    ],
    ['nothing new', { from: 10, o: 10 }, '', false, true],
    ['not its turn: no place', { from: null, o: null }, '', false, true],
    [
      'no place, and a body (the loop says "no place")',
      { from: 0 },
      one,
      false,
      true,
    ],
    [
      "a log's start, shorter",
      { from: 0, o: 500, snapshot: true },
      two,
      false,
      true,
    ],
    [
      "a log's start, cut in a line",
      { from: 0, o: 500, snapshot: true },
      two.slice(0, -9),
      false,
      false,
    ],
    ['a piece of the past, shorter', { from: 10, o: 500 }, two, true, true],
    [
      'a piece of the past, cut in a line',
      { from: 10, o: 500 },
      two.slice(0, -9),
      true,
      false,
    ],
    ['a piece of the past, all left out', { from: 10, o: 500 }, '', true, true],
    [
      "a log's start that says its length",
      { from: 0, o: 500, snapshot: true, n: two.length },
      two,
      false,
      true,
    ],
    [
      "a log's start that says its length, a line short",
      { from: 0, o: 500, snapshot: true, n: two.length },
      one,
      false,
      false,
    ],
    [
      'a piece of the past that says its length, nothing of it',
      { from: 10, o: 500, n: two.length },
      '',
      true,
      false,
    ],
    [
      'a piece of the past that says its length: none',
      { from: 10, o: 500, n: 0 },
      '',
      true,
      true,
    ],
    [
      'a length that is no number: as without one',
      { from: 10, o: 10 + two.length, n: 'x' },
      two,
      false,
      true,
    ],
    [
      'a line left out',
      { from: 10, o: 10 + 9000001 },
      '{"s":4,"t":1,"k":"b","d":{"type":"error","text":"Something here is too large to show (9.0 MB) and was left out.","left_out":9000000}}\n',
      false,
      true,
    ],
    [
      'a line left out, of another length than the places say',
      { from: 10, o: 10 + 9000001 },
      '{"s":4,"t":1,"k":"b","d":{"type":"error","text":"Something here is too large to show (9.0 MB) and was left out.","left_out":8000000}}\n',
      false,
      false,
    ],
    [
      'half a letter, as text: three bytes for the one',
      { from: 10, o: 10 + bytes(HALF) - 2 },
      HALF,
      false,
      true,
    ],
    [
      'longer than it says, and no such letter in it',
      { from: 10, o: 10 + two.length - 2 },
      two,
      false,
      false,
    ],
  ];
  const wrong = [];
  let n = 0;
  for (const [what, header, body, past, taken] of cells) {
    globalThis.__exec = async () => ({
      code: 0,
      stdout: `${JSON.stringify(header)}\n${body}`,
      stderr: '',
    });
    // (A slot of its own each: what a slot's reads were short by before is the rule's too.)
    const got = await tail(null, `cell${(n += 1)}`, header.from ?? 0, {
      past,
    }).then(
      () => true,
      e =>
        e.unshaped &&
        e.message === unexpected('the log reader', JSON.stringify(header))
          ? false
          : `threw ${e.message}`
    );
    if (got !== taken) wrong.push(`${what}: ${got}`);
  }
  assert.deepEqual(wrong, []);
});

// The twin: every recording, as a slot's log, read by the real reader in pieces through
// the real loop: the rows are those of the same answers taken as they came, no read is
// refused, no place is asked for twice.
test(
  '24R1, the twin: every recording read in pieces by the real reader gives the rows it gave, and no read is refused',
  { timeout: 120000 },
  async t => {
    const names = fs
      .readdirSync(FIXTURES)
      .filter(name => name.endsWith('.jsonl'));
    assert.ok(names.length >= 20);
    const wrong = [];
    let pieces = 0;
  let total = 0;
    for (const name of names) {
      const log = slot([fs.readFileSync(path.join(FIXTURES, name))]);
      const size = fs.statSync(
        path.join(log.home, `my-claude/slots/${named('t')}/events.jsonl`)
      ).size;
      const bodies = [];
      const made = await reading(
        t,
        args => {
          const out = readReal(log.home, args);
          bodies.push(parted(out));
          return out;
        },
        {
          status: {
            alive: false,
            log: true,
            meta: { state: 'exited', session_id: 'S' },
          },
        }
      );
      const { s, asked } = made;
      // (In pieces: a twentieth of the recording at a time, 4,000 bytes at the least.)
      s.catchUp = Math.max(4000, Math.ceil(size / 20));
      for (let i = 0; i < 400 && s.link !== 'stopped'; i += 1)
        await made.turns();
      pieces += bodies.length;
    total += s.state.items.length;
      const twin = createState();
      for (const { body } of bodies) applyLines(twin, body);
      const have = JSON.stringify(
        s.state.items.map(i => [i.id, i.kind, i.text ?? null])
      );
      const want = JSON.stringify(
        twin.items.map(i => [i.id, i.kind, i.text ?? null])
      );
      if (s.link !== 'stopped' || s.error)
        wrong.push(`${name}: ${s.link} ${s.error}`);
      else if (s.offset !== size)
        wrong.push(`${name}: read to ${s.offset} of ${size}`);
      else if (asked.some((a, i) => i && a <= asked[i - 1] && a !== size))
        wrong.push(`${name}: a place asked for twice: ${asked}`);
      else if (have !== want)
        wrong.push(
          `${name}: ${s.state.items.length} rows, ${twin.items.length} as they came`
        );
      s.close();
    }
    t.diagnostic(`${names.length} recordings in ${pieces} reads`);
    assert.ok(pieces > names.length * 3, 'read in pieces');
  assert.ok(total > 300, `${total} rows in all`);
    assert.deepEqual(wrong, []);
  }
);
