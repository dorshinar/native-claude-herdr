// tools/test.sh node
// What the conversation has cost, in the header, over a Claude Code that lost its count:
// one that was killed wrote no cost into the session's file, the next one counts from
// nothing (or from an older word of the file), and its totals are below what the
// conversation had reached. The header then stood still until the new count had passed
// the old one, with everything spent meanwhile unseen.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const line = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
// A turn's end as the daemon writes it: Claude Code's own count, and what the turn cost.
const turn = (s, total, cost) =>
  line(s, 'c', {
    type: 'result',
    subtype: 'success',
    session_id: 'S',
    total_cost_usd: total,
    ...(cost === undefined ? {} : { turn_cost_usd: cost }),
  });
const near = (got, want) =>
  assert.ok(Math.abs(got - want) < 1e-6, `${got} is not ${want}`);

test('a count that goes on is the cost, to the digit', () => {
  const s = createState();
  turn(s, 1, 1);
  turn(s, 1.5, 0.5);
  assert.equal(s.usage.cost, 1.5);
});

test('a Claude Code that counts from nothing again adds to what the conversation cost', () => {
  const s = createState();
  turn(s, 0.034, 0.034);
  line(s, 'b', { type: 'spawn', argv: ['-p'] });
  turn(s, 0.03, 0.03);
  near(s.usage.cost, 0.064);
  turn(s, 0.05, 0.02);
  near(s.usage.cost, 0.084);
});

test("the file's older word does not take back what the turns read back had reached", () => {
  const s = createState();
  turn(s, 100, 100);
  turn(s, 112, 12);
  // Written when a Claude Code before the killed one left.
  line(s, 'b', { type: 'history_end', cost: 90 });
  assert.equal(s.usage.cost, 112);
  // The next one goes on from the file's word.
  turn(s, 91, 1);
  near(s.usage.cost, 113);
});

test("the file's newer word raises it: what was spent after the last turn", () => {
  const s = createState();
  turn(s, 5, 5);
  line(s, 'b', { type: 'history_end', cost: 6 });
  assert.equal(s.usage.cost, 6);
  turn(s, 6.5, 0.5);
  assert.equal(s.usage.cost, 6.5);
});

test('a turn read back from an older log names no cost of its own: its total counts, never less', () => {
  const s = createState();
  turn(s, 82.64);
  turn(s, 0.5);
  assert.equal(s.usage.cost, 82.64);
  turn(s, 0.9, 0.4);
  near(s.usage.cost, 83.04);
});

test('a zeroed result of a Claude Code that could not start changes nothing', () => {
  const s = createState();
  turn(s, 3, 3);
  turn(s, 0, 0);
  assert.equal(s.usage.cost, 3);
});
