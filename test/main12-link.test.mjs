// tools/test.sh node test/main12-link.test.mjs
// Pass 12, the main session's fixes in the link: what `ashore` gives back is read by the
// ledger whatever the log's counts say (12P1), and the ledger asks a row once (12P3).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { holdClock, outgoing, realPane, until } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const INIT = { type: 'system', subtype: 'init', session_id: 'S' };
const WORKING = { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } };
const AWAKE = { alive: true, log: true, meta: { state: 'idle', session_id: 'S' } };
const typed = (uuid, text) => ['u', { type: 'user', uuid, text, images: [], files: [] }];
const BRIDGE = ['b', { type: 'bridge', version: 1, pid: 9, cwd: '/w' }];
const SPAWN = ['b', { type: 'spawn', cwd: '/w' }];
const readBack = (has, of = 'S') => [
  ['b', { type: 'history_begin', session_id: of, count: has.length }],
  ...has.map(([uuid, text]) => ['h', { type: 'user', uuid, message: { role: 'user', content: text } }]),
  ['b', { type: 'history_end', session_id: of }],
];
const BUSY = [['c', INIT], ['c', WORKING]];

// 12P1. `ashore` pushes what it gives back onto the log's list by no line of the log,
// and the ledger read the log only when its counts had moved: one give-back taken and
// one pushed left the count as it was, the message stayed adrift on the ledger though
// its words were in the box, and the next log gave it back a second time.
test('12P1: a message adrift, given back when the next daemon dies without a word, is given back once: not again by the log after it', async t => {
  let seq = 0;
  let gen = 1;
  const lines = list => list.map(([k, d]) => ({ s: (seq += 1), t: 1, k, d }));
  const { v, cx } = await realPane({});
  const s = v.session;
  s.link = 'connecting';
  const given = [];
  const take = s.takeReturned.bind(s);
  s.takeReturned = () => { const back = take(); given.push(...back); return back; };
  const open = [];
  const starts = [piece(0, lines(BUSY))];
  farSide({
    bridge: { status: () => AWAKE },
    tail: call => {
      if (call.offset === 0 && starts.length) return starts.shift();
      return new Promise(resolve => open.push({ ...call, answer: resolve }));
    },
  });
  s.run(cx);
  await until('it reads on', () => open.length >= 1);
  const here = () => open.findIndex(read => read.offset === s.offset);
  const next = async () => { await until('a read waits', () => here() >= 0); return open.splice(here(), 1)[0]; };
  const more = async list => { const read = await next(); const before = s.polls; read.answer(piece(read.offset, lines(list), { g: gen })); await until('the lines are read', () => s.polls > before); };
  const over = async (list, header = {}) => {
    const read = await next(); const before = s.polls; gen += 1; seq = 0;
    starts.push(piece(0, lines(list), { g: gen, ...header })); open.length = 0;
    read.answer([{ from: 0, o: 0, alive: true, g: gen, rewound: true }]);
    await until('the new log is read', () => s.polls > before && starts.length === 0 && (open.length >= 1 || s.link === 'stopped'));
  };
  const dead = async () => { const read = await next(); read.answer(piece(read.offset, [], { g: gen, alive: false })); await until('it sleeps', () => s.link === 'stopped'); };
  const moment = async () => { await cx.settle(); cx.elapse(10); await cx.settle(); cx.frame(v); cx.elapse(0); await cx.settle(); };
  t.after(() => s.close());

  // A waits behind a turn; the log starts over under the pane: A is adrift.
  outgoing(s, { uuid: 'A', text: 'do this next', answer: 'had', box: false });
  await more([typed('A', 'do this next')]);
  await over([BRIDGE]);
  assert.equal(s.sent.get('A').log, 'adrift');
  // He sends B to the new daemon, which has not read the conversation back yet…
  outgoing(s, { uuid: 'B', text: 'and this', answer: 'had', box: false });
  await more([typed('B', 'and this')]);
  // …and that daemon is gone without a word.
  await dead();
  await moment();
  assert.deepEqual(given.map(r => r.uuid).sort(), ['A', 'B']);
  assert.notEqual(s.sent.get('A').log, 'adrift', 'the ledger has read that it came back');
  assert.deepEqual(s.unsettled().filter(m => m.log === 'adrift'), [], 'and keeps it as adrift no longer');
  // He takes the words out of the box. The next log reads its conversation back.
  v.composer.input.text = '';
  v.composer.changed(cx);
  await moment();
  const n = given.length;
  starts.push(piece(0, lines([BRIDGE, ...readBack([['x', 'earlier']]), SPAWN]), { g: (gen += 1) }));
  seq = 0;
  s.offset = 0;
  s.wake?.();
  await until('the new log is read', () => starts.length === 0 && open.length >= 1);
  await moment();
  assert.deepEqual(given.slice(n).map(r => r.uuid), [], 'nothing is given back a second time');
  assert.equal(v.composer.text(), '');
});
