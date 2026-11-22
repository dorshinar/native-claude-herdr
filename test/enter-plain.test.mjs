// Enter answers a card, or the folder question, only when pressed alone. The waiting row
// says "Send now Ctrl+Enter" wherever the keyboard is; with the keyboard on a card that
// key approved the call instead (the card read Enter whatever was held with it), and on
// the pane it did nothing (found by the fifth pass, 2026-11-19).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, letGo, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { keyAt } = await import('../mod/commands.js');

holdClock();

const HELD = [['control'], ['platform'], ['shift'], ['alt'], ['control', 'shift']];
const enter = held => ({
  key: 'enter',
  modifiers: Object.fromEntries(held.map(m => [m, true])),
});

// A pane at a permission card a second old, the keyboard on the card.
async function atCard() {
  const pane = await askingPane();
  pane.draw();
  pane.cx.elapse(1000);
  return pane;
}

test('Enter with another key held answers no card; alone it answers', async () => {
  for (const held of HELD) {
    const pane = await atCard();
    pane.v.cardKey(enter(held), pane.cx);
    await pane.cx.settle();
    assert.deepEqual(pane.answers(), [], `${held.join('+')}+Enter`);
    assert.equal(pane.v.session.state.asks.length, 1, 'the card still waits');
    // Not through the card's own reading of keys either (a place that does not bind it).
    pane.v.asks.key(enter(held), pane.cx);
    await pane.cx.settle();
    assert.deepEqual(pane.answers(), [], `${held.join('+')}+Enter, the card's own`);
  }
  const pane = await atCard();
  pane.v.cardKey(enter([]), pane.cx);
  await pane.cx.settle();
  assert.deepEqual(
    pane.answers().map(r => r.behavior),
    ['allow']
  );
});

test('Ctrl+Enter is Send now wherever the waiting row offers it: the box, the pane, a card', () => {
  for (const platform of ['macos', 'linux'])
    for (const place of ['box', 'pane', 'card'])
      assert.equal(
        keyAt(place, enter(['control']), platform)?.action ?? `none on ${place}`,
        keyAt('box', enter(['control']), platform).action,
        `${place} on ${platform}`
      );
});

test('with a message waiting, Ctrl+Enter on the card asks Send now and answers nothing', async () => {
  const pane = await atCard();
  let asked = 0;
  pane.v.sendNowKey = async () => void (asked += 1);
  pane.v.cardKey(enter(['control']), pane.cx);
  await pane.cx.settle();
  assert.equal(asked, 1);
  assert.deepEqual(pane.answers(), []);
});

const FOLDER = '/w/new';
test('the folder question takes Enter alone too', async () => {
  const side = farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k: 'b', d: { type: 'untrusted', cwd: FOLDER } });
  v.changed(cx);
  v.render(cx);
  assert.equal(v.sheet?.what, 'trust');
  cx.elapse(5000);
  const trusted = () => side.asked.filter(a => a.op === 'trust').map(a => a.cwd);
  const press = async e => {
    given(v.render(cx), `${v.key}-sheet`, 'on_key_down')[0](e, cx);
    await cx.settle();
    letGo(v, cx, e.key);
  };
  for (const held of HELD) {
    await press(enter(held));
    assert.deepEqual(trusted(), [], `${held.join('+')}+Enter`);
    assert.equal(v.sheet?.what, 'trust');
  }
  await press(enter([]));
  assert.deepEqual(trusted(), [FOLDER]);
});
