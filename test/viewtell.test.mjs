// node --test test/
// A pane opened fresh: the app takes "draw again" for a row's view from a timer of the
// pane and refuses it in the task that reads the log (seen in the app, 2026-11-19: every
// row stayed as its view first drew it: "Thinking", the first words of an answer, a call
// still running). The news must reach the view all the same, a frame later.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const words = seen =>
  seen.calls.slice(seen.own).flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string'
      ? [args[0]]
      : name === 'markdown'
        ? [args[1]]
        : []
  );
const view = (d, row) => d.v.rows.views.get(row)?.entity ?? null;

test('fresh pane: a row being written is drawn again with each piece, though the news may not tell its view', () => {
  const d = drive(conversation(6), { strict: true });
  const row = { id: 'a-new', kind: 'text', rev: 1, text: 'One', streaming: true };
  d.news([row]);
  const its = view(d, row);
  assert.ok(its, 'the row has a view');
  for (const piece of [' two', ' three', ' four']) {
    row.text += piece;
    row.rev += 1;
    d.state.rev += 1;
    // The reader's call: refused, and nothing is thrown at it.
    assert.doesNotThrow(() => d.v.changed());
    assert.equal(stateOf(its).dirty, false, 'not told from this call');
    d.draw();
    assert.ok(words(d.seen).includes(row.text), `drawn: ${row.text}`);
    assert.equal(view(d, row), its, 'the same view');
  }
  assert.equal(stateOf(its).draws, 4);
  assert.equal(d.v.rows.count.lost, 0);
  // Done: its last state is drawn, and then nothing asks for frames.
  row.streaming = false;
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  assert.equal(stateOf(its).draws, 5);
  const before = d.v.rows.count.draws;
  for (let n = 0; n < 20; n += 1) d.draw();
  assert.equal(d.v.rows.count.draws, before);
});

test('fresh pane: a thought that ended reads "Thought", not "Thinking", and a call that ended is not left running', () => {
  const d = drive(conversation(4), { strict: true });
  const thought = { id: 'th', kind: 'thinking', rev: 1, text: 'Let me see', streaming: true };
  const call = {
    id: 'tool:b1',
    kind: 'tool',
    toolId: 'b1',
    name: 'Bash',
    rev: 1,
    state: 'running',
    input: { command: 'make' },
    result: null,
  };
  d.news([thought, call]);
  assert.ok(words(d.seen).includes('Thinking'));
  thought.streaming = false;
  thought.ms = 2000;
  thought.rev += 1;
  call.state = 'done';
  call.result = { content: 'built' };
  call.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw();
  const now = words(d.seen);
  assert.equal(now.includes('Thinking'), false, now.join(' | '));
  assert.ok(now.some(w => /^Thought/.test(w)), now.join(' | '));
  assert.equal(stateOf(view(d, call)).draws, 2);
});

test('a view that even the pane\'s own timer cannot tell is given up: the pane draws its row, once, and no frame loop follows', () => {
  const d = drive(conversation(4), { strict: true });
  const row = { id: 'a-new', kind: 'text', rev: 1, text: 'One', streaming: true };
  d.news([row]);
  const its = view(d, row);
  assert.ok(its);
  // From here the kit takes it from nobody.
  d.kit.fromNobody = true;
  row.text += ' two';
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  d.draw(); // (throws "the pane never stops asking for frames" if it loops)
  assert.equal(d.v.rows.count.lost, 1);
  assert.equal(view(d, row), null, 'its view is gone');
  assert.equal(stateOf(its).released, true);
  const own = d.seen.calls
    .slice(0, d.seen.own)
    .flatMap(([name, args]) => (name === 'markdown' ? [args[1]] : []));
  assert.ok(own.includes('One two'), "the pane's own frame draws the row");
});
