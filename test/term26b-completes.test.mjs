// tools/test.sh node test/term26b-completes.test.mjs
// 26C4. Whether Enter on the picked row of the "/" list only writes its name stood twice
// in mod/composer.js, word for word: `completes` (which the line under the rows asks,
// `onEnter`) and a copy inside `submitText` (which Enter is). Two deciders of one thing:
// the day one of them is changed, the line under the rows says one thing and Enter does
// another (26H8 was that). Held here by changing the ONE rule and looking at both.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KEYS, pane, seen } from './stubs/list26.mjs';

const ALL = { init: true, list: true, scan: true };
const foot = m => seen(m).foot;

test('the rule as it is: a row that takes arguments is completed, and the line under the rows says so', async t => {
  const m = await pane(t, ALL);
  m.type('/comp');
  assert.equal(seen(m).high.name, 'compact');
  assert.equal(foot(m), '↵ or tab completes · esc closes');
  await KEYS.enter(m);
  assert.equal(m.c.text(), '/compact ');
  assert.deepEqual(m.did(), []);
});

test('the rule changed in its one place ("never only completes"): the line under the rows AND Enter go by it', async t => {
  const m = await pane(t, ALL);
  m.c.completes = () => false;
  m.type('/comp');
  assert.equal(seen(m).high.name, 'compact');
  assert.equal(foot(m), '↵ runs · tab completes · esc closes');
  await KEYS.enter(m);
  // (Enter kept a copy of the rule: it wrote "/compact " under a line that said "runs".)
  assert.deepEqual(m.did(), [['claude', 'compact']]);
});

test('…and changed the other way ("always completes"): a name typed whole is completed too, as the line says', async t => {
  const m = await pane(t, ALL);
  m.c.completes = () => true;
  m.type('/recap');
  assert.equal(seen(m).high.name, 'recap');
  assert.equal(foot(m), '↵ or tab completes · esc closes');
  await KEYS.enter(m);
  assert.equal(m.c.text(), '/recap ');
  assert.deepEqual(m.did(), []);
});
