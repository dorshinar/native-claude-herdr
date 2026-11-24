// tools/test.sh node test/agents12-past.test.mjs
// 7A1: a log longer than one answer is read in pieces, and each piece ends where the
// conversation once stood: in a turn, at a card. Nothing of that is said to Herdr and
// nothing rung for: not under the shared key, not through the stand-in. The same for
// the moment between the last piece of a log nobody writes and the session's word on
// what became of the turn it ends in. The real pane and the real Session, over a
// scripted far side that answers the log piece by piece.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { holdClock, named, realPane, settled, until } from './stubs/pane.mjs';

holdClock();
const { STANDS, readToEnd, standsAs } = await import('../mod/states.js');

const recorded = name =>
  fs
    .readFileSync(new URL(`../fixtures/${name}.jsonl`, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean);
const TURNS = recorded('twoturns'); // at work from its line 10 to 765, at rest from 766
const CARD = recorded('permission'); // a card waits from its line 86 to 94

// A pane over a log the far side answers piece by piece: `first` is the answer to the
// read from the log's start, every later read waits in `open` for the test to answer.
// `said`: every word the pane wrote for itself under the shared key, in order;
// `acted`: how often its Agent set out to do something (find its pane, tell its stand-in).
async function reading(first) {
  const open = [];
  const said = [];
  globalThis.__notified = [];
  globalThis.__shared = new Proxy(
    {},
    {
      set(all, key, value) {
        if (key === 'my-claude.status')
          said.push(value?.[named('t')]?.status ?? null);
        all[key] = value;
        return true;
      },
    }
  );
  farSide({
    bridge: {
      status: {
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      },
    },
    tail: call =>
      call.offset === 0
        ? first
        : new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const { v, cx } = await realPane();
  let acted = 0;
  v.agent.work = () => {
    acted += 1;
  };
  v.session.run(cx);
  await until('the first piece was read', () => open.length === 1);
  const herdr = () => STANDS[standsAs(v.session, { link: false })].herdr;
  return {
    v,
    cx,
    open,
    said,
    herdr,
    acted: () => acted,
    rung: () =>
      globalThis.__notified.filter(([what]) => what === 'sound').length,
    end() {
      v.session.close();
      globalThis.__notified = undefined;
      globalThis.__shared = undefined;
    },
  };
}

test('a log read in pieces: nothing is said of a turn of the past its first piece ends in, by the log or by the clock', async () => {
  const p = await reading(piece(0, TURNS.slice(0, 300), { more: true }));
  const { v, cx, open } = p;
  try {
    assert.equal(v.session.behind, true);
    assert.equal(
      p.herdr(),
      'working',
      'the piece ends in the middle of a turn'
    );
    assert.equal(readToEnd(v.session), false);
    cx.elapse(2000);
    assert.deepEqual(p.said, [], 'nothing under the shared key');
    assert.equal(p.acted(), 0, 'and the Agent has not begun');
    // The rest: the conversation is at rest, and that is the first thing said of it.
    open[0].answer(piece(open[0].offset, TURNS.slice(300)));
    await until('the log was read to its end', () => open.length === 2);
    await settled();
    assert.equal(v.session.behind, false);
    assert.equal(readToEnd(v.session), true);
    assert.deepEqual(p.said, ['idle']);
    assert.ok(p.acted() >= 1, 'the Agent looks for its pane now');
    cx.elapse(3000);
    assert.deepEqual(p.said, ['idle']);
    assert.equal(p.rung(), 0, 'no sound for the end of a turn of the past');
    assert.ok(!v.unseenDone);
  } finally {
    p.end();
  }
});

test('a log read in three pieces that end in a turn, at a card and at rest: only the last is said', async () => {
  const p = await reading(piece(0, CARD.slice(0, 40), { more: true }));
  const { cx, open } = p;
  try {
    assert.equal(p.herdr(), 'working');
    open[0].answer(piece(open[0].offset, CARD.slice(40, 90), { more: true }));
    await until('the second piece was read', () => open.length === 2);
    await settled();
    assert.equal(
      p.herdr(),
      'blocked',
      'the second piece ends at a card of the past'
    );
    cx.elapse(2000);
    assert.deepEqual(p.said, []);
    assert.equal(p.acted(), 0);
    open[1].answer(piece(open[1].offset, CARD.slice(90)));
    await until('the log was read to its end', () => open.length === 3);
    await settled();
    cx.elapse(3000);
    assert.deepEqual(p.said, ['idle']);
    assert.equal(p.rung(), 0, 'no sound for a card of the past');
  } finally {
    p.end();
  }
});

test('a log nobody writes that ends in the middle of a turn: nothing is said between its last piece and the word on what became of the turn', async () => {
  const dead = { alive: false };
  const p = await reading(
    piece(0, TURNS.slice(0, 200), { more: true, ...dead })
  );
  const { v, cx, open } = p;
  try {
    // Its last piece: the log ends in a turn, and the session reads once more.
    open[0].answer(piece(open[0].offset, TURNS.slice(200, 400), dead));
    await until('it reads once more', () => open.length === 2);
    await settled();
    assert.equal(v.session.behind, false);
    assert.equal(
      p.herdr(),
      'working',
      'as the log has it: its daemon was ended in the middle of a turn'
    );
    assert.equal(
      readToEnd(v.session),
      false,
      'the session has not said what became of it'
    );
    cx.elapse(2000);
    assert.deepEqual(p.said, []);
    assert.equal(p.acted(), 0);
    // Nothing more: the daemon is gone, and so is the turn.
    open[1].answer(piece(open[1].offset, [], dead));
    await until('the conversation sleeps', () => v.session.link === 'stopped');
    await settled();
    assert.equal(standsAs(v.session, { link: false }), 'cut');
    assert.equal(readToEnd(v.session), true);
    cx.elapse(2000);
    assert.ok(!p.said.includes('working'), `never "working": ${p.said}`);
    assert.equal(p.said.length, 1);
    assert.ok(p.acted() >= 1);
    assert.equal(p.rung(), 0);
  } finally {
    p.end();
  }
});
