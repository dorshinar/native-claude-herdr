// What the second pass of reviews left open in the cards and the box, each on a real pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

holdClock();

// -- a tall card in a short pane --------------------------------------------------------------------

// A pane at the recorded permission request, asking about a command of `lines` lines.
async function tallCard(lines = 60) {
  farSide();
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 86 });
  const ask = v.session.state.asks[0];
  ask.request.input.command = Array.from(
    { length: lines },
    (_, i) => `echo ${i}`
  ).join('\n');
  const box = `${v.key}-ask-${ask.id}:all`;
  const pane = {
    v,
    cx,
    box,
    // What the drawn body is told: how tall it may be, and how tall it is when opened.
    body: (from = 0) => {
      const drawn = v.render(cx);
      const id = `${box}:box:${from}`;
      return {
        max: given(drawn, id, 'max_h')?.[0],
        height: given(drawn, id, 'h')?.[0] ?? null,
        scrolls: Boolean(given(drawn, id, 'overflow_y_scrollbar')),
        // The kit says how tall it drew the body, and how much the conversation has left.
        laid(height, view) {
          v.viewH = view;
          given(drawn, id, 'on_size_change')[0]({ height }, cx);
        },
      };
    },
  };
  return pane;
}

test('a tall card leaves the box on screen: its body takes the room the pane has left, and scrolls in it', async () => {
  const pane = await tallCard();
  const { v, cx } = pane;
  v.size = { width: 900, height: 460 };
  // Before the card the conversation had 330 px: the card's first frame goes by that and
  // a guess at its other parts.
  v.viewH = 330;
  let body = pane.body();
  assert.equal(body.max, 100);
  assert.equal(body.scrolls, true);
  // The kit says what came of it: the body 100 px, the conversation left with 90.
  const before = cx.notified;
  body.laid(100, 90);
  assert.ok(cx.notified > before, 'drawn again with the sizes');
  body = pane.body();
  assert.equal(
    body.max,
    150,
    'all but 40 px of what the conversation had to spare'
  );
  // Settled: the body as tall as allowed, 40 px of the conversation left.
  body.laid(150, 40);
  assert.equal(pane.body().max, 150);
  // The box under it grows (a draft of several lines) until the card stands over the
  // pane's edge: the body steps down, to its floor of three lines and no further.
  body = pane.body();
  body.laid(150, 0);
  assert.equal(pane.body().max, 70);
  pane.body().laid(70, 0);
  assert.equal(pane.body().max, 69);
  pane.body().laid(69, 0);
  assert.equal(pane.body().max, 69);
  // Room again (the draft was sent): the body takes it back.
  pane.body().laid(69, 200);
  assert.equal(pane.body().max, 229);
});

test('a card in a pane with room is drawn whole, and an opened one pages inside its room', async () => {
  const pane = await tallCard();
  const { v } = pane;
  v.size = { width: 900, height: 1000 };
  v.viewH = 800;
  let body = pane.body();
  assert.equal(body.max, 570);
  assert.equal(body.height, null, 'closed: as tall as its 24 lines');
  // Opened: a page of a hundred lines in a window of 22, or of what the room allows.
  v.open.set(pane.box, true);
  body = pane.body();
  assert.equal(body.height, 22 * 19 + 12);
  body.laid(22 * 19 + 12, 0);
  body = pane.body();
  assert.equal(body.height, 22 * 19 + 12 - 80, 'no room: the window is lower');
  assert.equal(body.max, body.height);
});

test('the box says when it grew or shrank under a card, and only then', async () => {
  const pane = await tallCard();
  const { v, cx } = pane;
  // The box's outermost element carries it: found as the handler of the drawing's root.
  const { elements } = await import('./stubs/tree.mjs');
  const root = elements(v.composer.render(v.t))[0];
  const handler = root.calls.find(([name]) => name === 'on_size_change')[1][0];
  handler({ height: 96 }, cx);
  const before = cx.notified;
  handler({ height: 96 }, cx);
  assert.equal(cx.notified, before, 'the same height: nothing to do');
  handler({ height: 140 }, cx);
  assert.equal(
    cx.notified,
    before + 1,
    'a line more: the card over it is drawn again'
  );
  // Without a card over it, the box growing is no reason to draw the pane.
  farSide();
  const plain = await realPane();
  const quiet = elements(plain.v.composer.render(plain.v.t))[0];
  quiet.calls.find(([name]) => name === 'on_size_change')[1][0](
    { height: 140 },
    plain.cx
  );
  assert.equal(plain.cx.notified, 0);
});

test('a plan card takes two fifths of the pane, or the room there is', async () => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'plan.jsonl' });
  const { createState, apply } = await import('../mod/store.js');
  const fs = await import('node:fs');
  // The recording goes on past its plan: stand at the card.
  const fresh = createState();
  for (const line of fs
    .readFileSync(new URL('../fixtures/plan.jsonl', import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)) {
    apply(fresh, JSON.parse(line));
    if (fresh.asks[0]?.kind === 'plan') break;
  }
  Object.assign(v.session.state, fresh);
  const ask = v.session.state.asks[0];
  assert.equal(ask.kind, 'plan');
  const id = `${v.key}-plan-${ask.id}`;
  const max = () => given(v.render(cx), id, 'max_h')[0];
  v.size = { width: 900, height: 1000 };
  v.viewH = 800;
  assert.equal(max(), 400);
  v.size = { width: 900, height: 400 };
  v.viewH = 300;
  assert.equal(max(), 70, 'a short pane: what is left, not two fifths of it');
  given(v.render(cx), id, 'on_size_change')[0]({ height: 70 }, cx);
  v.viewH = 110;
  assert.equal(max(), 140);
});
