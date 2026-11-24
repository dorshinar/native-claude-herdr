// tools/test.sh node test/t24-cards.test.mjs
// 24T6 (pass 24's tests lens): a choice of a server's form that he picked by mistake is
// let go by a second click where the field is not needed (asks.js `pickChoice`: one
// choice of a list, a yes-or-no). No test clicked twice: with the second click doing
// nothing, the only way to leave an optional field empty again was to decline the form.
// A needed field keeps its pick: there is no "none" to send.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardPane, form } from './stubs/cards24-pane.mjs';

const KIND = { type: 'string', title: 'Kind', enum: ['alpha', 'beta'] };
const SURE = { type: 'boolean', title: 'Sure' };

test('24T6: one choice of a list, not needed: a second click on the picked one lets it go, and the answer is without the field', async t => {
  const pane = await cardPane(
    t,
    form({ kind: KIND, note: { type: 'string' } })
  );
  await pane.click('-kind-0');
  assert.equal(pane.v.asks.state(pane.ask).values.get('kind'), 'alpha');
  await pane.click('-kind-0');
  assert.equal(pane.v.asks.state(pane.ask).values.get('kind'), undefined);
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [{ action: 'accept', content: {} }]);
});

test('24T6: …a click on another choice takes its place, and a click on that one lets go of it', async t => {
  const pane = await cardPane(t, form({ kind: KIND }));
  await pane.click('-kind-0');
  await pane.click('-kind-1');
  assert.equal(pane.v.asks.state(pane.ask).values.get('kind'), 'beta');
  await pane.click('-kind-1');
  await pane.click('-kind-1');
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { kind: 'beta' } },
  ]);
});

test('24T6: a yes-or-no that is not needed: "Yes" clicked twice is no answer; "No" once is false', async t => {
  const pane = await cardPane(t, form({ sure: SURE, other: SURE }));
  await pane.click('-sure-0');
  await pane.click('-sure-0');
  await pane.click('-other-1');
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { other: false } },
  ]);
});

test('24T6: a needed field keeps its pick at a second click: the form goes with it', async t => {
  const pane = await cardPane(
    t,
    form({ kind: KIND, sure: SURE }, { required: ['kind', 'sure'] })
  );
  await pane.click('-kind-0');
  await pane.click('-kind-0');
  await pane.click('-sure-1');
  await pane.click('-sure-1');
  assert.equal(pane.error(), null);
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [
    { action: 'accept', content: { kind: 'alpha', sure: false } },
  ]);
});

test("24T6: what the form began with (the server's default) is let go the same way", async t => {
  const pane = await cardPane(t, form({ kind: { ...KIND, default: 'beta' } }));
  await pane.click('-kind-1');
  await pane.click('-send');
  assert.deepEqual(pane.answers(), [{ action: 'accept', content: {} }]);
});
