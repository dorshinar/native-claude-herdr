// tools/test.sh node
// What a card takes the pane and the conversation to be tall before the layout has said:
// one guess, kept in one place (ui.js), read by the card's room and by a plan's height.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

const { paneHeight, viewGuess, viewHeight } = await import('../mod/ui.js');

holdClock();

test('heights: before the layout said how tall the pane is, a card takes it for 700 px: 550 of them the conversation, a plan two fifths', async () => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'plan.jsonl', until: 89 });
  const ask = v.session.state.asks[0];
  assert.equal(ask.kind, 'plan');
  const id = `${v.key}-plan-${ask.id}`;
  // Nothing was laid out yet.
  v.size = { width: 0, height: 0 };
  v.viewH = undefined;
  assert.equal(v.asks.spare(), 550);
  // (Room enough for the plan: its two fifths are what bounds it.)
  v.viewH = 2000;
  assert.equal(given(v.render(cx), id, 'max_h')[0], 280);
  // The pane's height is known, the view's not yet.
  v.size = { width: 900, height: 1000 };
  v.viewH = undefined;
  assert.equal(v.asks.spare(), 850);
  v.viewH = 2000;
  assert.equal(given(v.render(cx), id, 'max_h')[0], 400);
  // A view that got no room at all is 0, not a guess: the card and the box stand over the
  // pane's edge by what the kit says they are tall together.
  v.size = { width: 900, height: 500 };
  v.viewH = 0;
  v.underH = 600;
  assert.equal(v.asks.spare(), 500 - 34 - 600);
  v.underH = 0;
  assert.equal(v.asks.spare(), null, 'not said yet');
});

test('heights: the guess is one: the pane, the view by a guess, the view', () => {
  const pane = (height, viewH) => ({ size: { width: 0, height }, viewH });
  assert.equal(paneHeight(pane(0)), 700);
  assert.equal(paneHeight(pane(900)), 900);
  assert.equal(viewGuess(pane(0)), 550);
  assert.equal(viewGuess(pane(900)), 750);
  assert.equal(viewGuess(pane(100)), 0, 'never below nothing');
  assert.equal(viewHeight(pane(900, 420)), 420, 'what the layout said');
  assert.equal(viewHeight(pane(900, 0)), 750, 'a view with no room: the guess');
  assert.equal(viewHeight(pane(0, undefined)), 550);
});
