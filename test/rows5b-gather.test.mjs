// tools/test.sh node
// A running agent's row is drawn whole at each change of its steps (its last steps, their
// diffs: about 6,000 calls of the kit), and its steps change in bursts: a call, and its
// answer a moment later. Its view was told at every one of them. It is told once for
// what came within a moment (mod/rowviews.js `GATHER_MS`): the newest step still shows, a
// third of a second late at most; what the person does in the row is drawn at once.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { callsOf, countFrames, edit, editor, pieces } from './stubs/heavy.mjs';
import { stateOf } from './stubs/views.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const frames = countFrames(MyClaude);

const draws = (d, row) => stateOf(d.v.rows.views.get(row).entity).draws;
// The log brings news of the agent: a step more, or a step's answer.
function news(d, change) {
  change();
  d.state.rev += 1;
  d.v.changed();
  d.draw();
}
// A step begins (its call), and `ms` later its answer comes.
function step(d, agent, name, ms = 80) {
  const made = edit(name, {
    parent: agent.toolId,
    state: 'running',
    result: undefined,
  });
  const result = edit(name).result;
  news(d, () => agent.children.push(made));
  d.run(ms);
  news(d, () => {
    made.result = result;
    made.state = 'done';
    made.rev += 1;
  });
  return made;
}

function running(agents = 1) {
  const rows = Array.from({ length: agents }, (_, i) => editor(`ag${i}`));
  const d = drive([...conversation(4), ...rows]);
  d.state.run.state = 'running';
  d.draw();
  // (Past the moment a running agent's row gets its "background" button: that is a
  // change of what the row shows, and drawn at once.)
  d.run(5000);
  d.draw();
  d.run(500);
  return { d, rows };
}

test("a call and its answer a moment later are one drawing of the agent's row, with both in it", () => {
  const { d, rows } = running();
  const [agent] = rows;
  const before = draws(d, agent);
  step(d, agent, 'new1');
  // Not drawn yet at the answer: the row waits a moment for what else comes.
  assert.equal(
    draws(d, agent),
    before,
    'nothing is drawn while the burst lasts'
  );
  d.run(400);
  assert.equal(draws(d, agent), before + 1, 'one drawing for the two changes');
  const drawn = pieces(callsOf(d, agent));
  assert.ok(drawn.includes('new1.ts'), 'the new step is there');
  assert.ok(drawn.includes('"text new1-0"'), 'with its answer');
  // And then nothing more: an idle second draws nothing.
  d.run(1000);
  assert.equal(draws(d, agent), before + 1);
});

test('ten steps, a second apart, are ten drawings, not twenty; a burst of five changes is one', () => {
  const { d, rows } = running();
  const [agent] = rows;
  const before = draws(d, agent);
  for (let n = 0; n < 10; n += 1) {
    step(d, agent, `s${n}`);
    d.run(920);
  }
  assert.equal(draws(d, agent), before + 10);
  assert.ok(
    pieces(callsOf(d, agent)).includes('"text s9-0"'),
    'the newest answer shows'
  );
  const then = draws(d, agent);
  for (let n = 0; n < 5; n += 1) {
    news(d, () => agent.children.push(edit(`b${n}`, { parent: agent.toolId })));
    d.run(40);
  }
  d.run(600);
  assert.equal(draws(d, agent), then + 1);
  assert.ok(pieces(callsOf(d, agent)).includes('b4.ts'));
});

test('changes that keep coming do not put the drawing off for ever: the row is drawn every third of a second while they do', () => {
  const { d, rows } = running();
  const [agent] = rows;
  const before = draws(d, agent);
  // A change every 100 ms for three seconds.
  for (let n = 0; n < 30; n += 1) {
    news(d, () => agent.children.push(edit(`c${n}`, { parent: agent.toolId })));
    d.run(100);
  }
  const drawn = draws(d, agent) - before;
  assert.ok(
    drawn >= 8 && drawn <= 11,
    `${drawn} drawings in three seconds of changes`
  );
});

test('what the person does in the row is drawn at once, whatever the row waits for', () => {
  const { d, rows } = running();
  const [agent] = rows;
  news(d, () => agent.children.push(edit('late', { parent: agent.toolId })));
  const before = draws(d, agent);
  // A fold of one of its steps is clicked while the row waits for more news.
  d.clickOn(`${d.v.key}-tool-tool:ag0e14`);
  assert.equal(draws(d, agent), before + 1, 'the click is drawn now');
  const drawn = pieces(callsOf(d, agent));
  assert.equal(drawn.includes('"text ag0e14-0"'), false, 'the step is folded');
  assert.ok(drawn.includes('late.ts'), 'and what came is in the same drawing');
  d.run(1000);
  assert.equal(draws(d, agent), before + 1, 'which is not made again');
});

test('what the person does to the row from outside it (the keys fold a step) is drawn at once too', () => {
  const { d, rows } = running();
  const [agent] = rows;
  news(d, () => agent.children.push(edit('late', { parent: agent.toolId })));
  const before = draws(d, agent);
  d.v.open.set(`${d.v.key}-tool-tool:ag0e14`, false);
  d.v.userScrolled();
  d.draw();
  assert.equal(draws(d, agent), before + 1, 'drawn now');
  const drawn = pieces(callsOf(d, agent));
  assert.equal(drawn.includes('"text ag0e14-0"'), false, 'the step is folded');
  assert.ok(drawn.includes('late.ts'));
});

test('a burst is one wait: one timer for its changes', () => {
  const { d, rows } = running();
  const [agent] = rows;
  const waits = d.v.rows.report().gathers;
  for (let n = 0; n < 5; n += 1) {
    news(d, () => agent.children.push(edit(`w${n}`, { parent: agent.toolId })));
    d.run(40);
  }
  d.run(1000);
  assert.equal(d.v.rows.report().gathers, waits + 1);
});

// A pane whose view is the person's (the wheel went up): nothing but the rows' views asks
// it for frames. (While it follows the end, it draws a few times after the rows changed.)
function scrolledUp(agents) {
  const { d, rows } = running(agents);
  for (const row of rows) d.heights.set(row.id, 600);
  d.draw();
  d.wheel(300);
  d.run(2000);
  d.draw();
  assert.equal(d.v.pos.following, false);
  frames.clear();
  d.run(2000);
  assert.equal(frames.calls.length, 0, 'the pane is at rest');
  return { d, rows };
}

test('views the timer could not all tell in one call are told in the next, with nothing else happening', () => {
  const { d, rows } = scrolledUp(3);
  d.v.rows.budget = 0; // (a call tells one view, as on a machine where each takes long)
  const before = rows.map(row => draws(d, row));
  news(d, () => {
    for (const row of rows) row.children.push(edit(`${row.toolId}x`, { parent: row.toolId }));
  });
  d.run(800);
  assert.deepEqual(
    rows.map((row, i) => draws(d, row) - before[i]),
    [1, 1, 1]
  );
});

for (const order of ['down', 'up']) {
  test(`agents whose news come a moment apart are each drawn a third of a second after their own (rows told ${order} the pane)`, () => {
    const { d, rows } = running(3);
    const turn = order === 'down' ? rows : [...rows].reverse();
    const before = turn.map(row => draws(d, row));
    const drawn = () => turn.map((row, i) => draws(d, row) - before[i]);
    // News of the first, 100 ms later of the second, 100 ms later of the third.
    for (const [i, row] of turn.entries()) {
      news(d, () => row.children.push(edit(`n${i}`, { parent: row.toolId })));
      d.run(100);
    }
    d.run(10);
    assert.deepEqual(drawn(), [1, 0, 0], '310 ms after the first news');
    d.run(100);
    assert.deepEqual(drawn(), [1, 1, 0], '410 ms');
    d.run(100);
    assert.deepEqual(drawn(), [1, 1, 1], '510 ms');
  });
}

test('a row that waits is drawn when its wait is over, whatever became of the row that waited first', () => {
  const { d, rows } = scrolledUp(2);
  const [first, second] = rows;
  news(d, () => first.children.push(edit('f', { parent: first.toolId })));
  d.run(200);
  news(d, () => second.children.push(edit('s', { parent: second.toolId })));
  d.run(50);
  // The person folds a step of the first: it is drawn now, and waits for nothing.
  d.clickOn(`${d.v.key}-tool-tool:ag0e14`);
  const before = draws(d, second);
  // Nothing else happens. (The timer of the first found nothing to tell, and no other
  // was made: the second showed its news when something next drew the pane.)
  d.run(500);
  assert.equal(draws(d, second), before + 1);
  assert.ok(pieces(callsOf(d, second)).includes('s.ts'));
});

test('a drawing the timer asked for that the kit cut short is made again a moment later, with nothing else happening', () => {
  const { d, rows } = scrolledUp(1);
  const [agent] = rows;
  const views = d.v.rows;
  const draw = views.draw;
  // The kit's part: the next drawing of a row's view does not come to its end. (The
  // view's record is left as a drawing leaves it that only began.)
  views.draw = function (rec) {
    views.draw = draw;
    const was = { ...rec };
    const el = draw.call(this, rec);
    const { stamp, reads, around, shown, since, told } = was;
    Object.assign(rec, { stamp, reads, around, shown, since, told, began: 'begun' });
    return el;
  };
  const cut = views.report().cut;
  const before = draws(d, agent);
  news(d, () => agent.children.push(edit('late', { parent: agent.toolId })));
  d.run(1000);
  assert.equal(views.report().cut, cut + 1, 'the cut drawing was seen');
  assert.equal(draws(d, agent), before + 2, 'and made again');
});

test('a row that is no agent is told at every piece, as before', () => {
  const answer = {
    id: 'writing',
    kind: 'text',
    rev: 1,
    streaming: true,
    text: 'One',
  };
  const d = drive([...conversation(4), answer]);
  d.state.run.state = 'running';
  d.draw();
  d.run(500);
  const before = draws(d, answer);
  for (let n = 0; n < 5; n += 1) {
    news(d, () => {
      answer.text += ` word${n}`;
      answer.rev += 1;
    });
    d.run(30);
  }
  assert.equal(draws(d, answer), before + 5);
});

test('eleven running agents, a step a second each: half the drawings', () => {
  const { d, rows } = running(11);
  const before = rows.map(row => draws(d, row));
  let calls = 0;
  const count = () => {
    for (const row of rows) calls += 0 * callsOf(d, row).length;
  };
  for (let second = 0; second < 5; second += 1) {
    for (const [i, row] of rows.entries()) {
      step(d, row, `r${i}s${second}`, 60);
      d.run(30);
    }
    d.run(10);
    count();
  }
  d.run(1000);
  const drawn = rows.map((row, i) => draws(d, row) - before[i]);
  // (Two for each step, a call and its answer: 110.)
  assert.deepEqual(
    drawn,
    Array.from({ length: 11 }, () => 5),
    `${drawn}`
  );
  for (const [i, row] of rows.entries())
    assert.ok(
      pieces(callsOf(d, row)).includes(`"text r${i}s4-0"`),
      `agent ${i} shows its newest answer`
    );
});
