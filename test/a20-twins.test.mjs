// tools/test.sh node test/a20-twins.test.mjs
// 20A2: a copy knows which pane it is where its machine's layout document has ONE pane
// it can be (main.js `whoAmI`, keyboard.js `known`: `sure`), from one read. A second
// pane opened with a slot another pane has reads the document before its own block is
// in it (seen live: 14 ms after the split's command returned), finds one pane, the
// other's, and took that name for good: no press mended it, and its Agent went by it.
// A later read that has more than one pane the copy can be takes such a name back
// (agent.js `findOwn`, keyboard.js `unsure`): the copy is found as one of two panes
// opened alike are, each Agent holding one.
// The scene is the agent lens' probe (`/tmp/p20-agent/src/test/p20-walk.test.mjs`, "twins").
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { ids, scene, world } from './stubs/a18-both.mjs';

const { elsewhere, keyboardAt } = await import('./stubs/focus.mjs');

let before = null;
after(() => before?.end());

// R, opened with a slot, alone in its tab and sure of its pane; then R2 with R's slot,
// whose block is in the document `lag` ms after its copy began (null: no second pane).
async function twins(lag) {
  before?.end();
  const w = (before = scene({ frames: 0 }));
  const open = () => w.P.filter(p => p.gone === null);
  const whose = () => {
    const at = keyboardAt();
    const p = open().find(p => p.v?.composer && p.v.composer.input === at);
    return p?.name ?? 'nothing';
  };
  const goes = async ms => {
    for (let left = ms; left > 0; left -= 50) {
      await w.run(50);
      const listed = new Set(world.panes().map(x => x.pane));
      for (const p of open().filter(p => p.v && listed.has(p.id)))
        p.cx.frame(p.v);
      await world.drain();
    }
  };
  const R = w.native({ slot: 'ra', cwd: '/w' }, 'R');
  await goes(6000);
  assert.deepEqual([R.v.keyboard.paneId, R.v.keyboard.sure], [R.id, true]);
  assert.equal(R.v.agent.paneId, R.id, 'R’s Agent holds R');
  if (lag === null) return { w, R, goes, whose };
  const held = structuredClone(world.machine(null).doc.value);
  const R2 = w.native({ slot: 'ra', cwd: '/w' }, 'R2');
  const whole = structuredClone(world.machine(null).doc.value);
  if (lag) {
    world.machine(null).doc.value = held;
    await w.run(lag);
    world.machine(null).doc.value = whole;
  }
  return { w, R, R2, goes, whose };
}

for (const lag of [0, 14, 40, 100])
  test(`20A2: a second pane with R’s slot, the document ${lag} ms behind its making: it does not go by R’s name once its Agent has looked; each Agent holds its own pane, and the keyboard goes to the pane the app names`, async () => {
    const { w, R, R2, goes, whose } = await twins(lag);
    await goes(100);
    // (What the item is about: the read that came before its block names it R.)
    if (lag >= 40)
      assert.deepEqual(
        [R2.v.keyboard.paneId, R2.v.keyboard.sure],
        [R.id, true],
        'the test itself: the early read gave it R’s name'
      );
    await goes(6000);
    assert.notEqual(R2.v.keyboard.paneId, R.id, 'R’s name taken back');
    assert.equal(R2.v.keyboard.sure, false);
    assert.deepEqual(
      [R.v.agent.paneId, R2.v.agent.paneId],
      [R.id, R2.id],
      'each Agent holds its own pane'
    );
    // R was alone in the document when it read it: that name stands.
    assert.deepEqual([R.v.keyboard.paneId, R.v.keyboard.sure], [R.id, true]);
    // The app names R and gives the keyboard to nothing (its tab shown again): R's
    // box takes it; then the second pane: its box.
    for (const p of [R, R2, R]) {
      elsewhere();
      world.focus = { pane: p.id, terminal: null, tab: w.tab };
      await goes(2000);
      assert.equal(whose(), p.name, `the app names ${p.name}`);
    }
    // A press in the second pane names it, as it names any pane no document tells apart.
    world.focus = { pane: R2.id, terminal: null, tab: w.tab };
    R2.v.keyboard.pressed(R2.cx);
    await goes(500);
    assert.equal(R2.v.keyboard.paneId, R2.id);
  });

test('20A2: R’s own name was right, and its Agent looks again with the second pane in the document: no document says so any more, R goes by what its Agent holds, and that is R', async () => {
  const { w, R, R2, goes, whose } = await twins(40);
  await goes(6000);
  assert.deepEqual([R.v.keyboard.paneId, R.v.keyboard.sure], [R.id, true]);
  R.v.agent.letGo();
  await goes(6000);
  assert.deepEqual([R.v.keyboard.paneId, R.v.keyboard.sure], [null, false]);
  assert.deepEqual([R.v.agent.paneId, R2.v.agent.paneId], [R.id, R2.id]);
  for (const p of [R, R2, R]) {
    elsewhere();
    world.focus = { pane: p.id, terminal: null, tab: w.tab };
    await goes(2000);
    assert.equal(whose(), p.name, `the app names ${p.name}`);
  }
  // A press in R names it again: the name the read took back is not held against it.
  R.v.keyboard.pressed(R.cx);
  await goes(500);
  assert.equal(R.v.keyboard.paneId, R.id);
  assert.equal(R.v.agent.own, R.id);
});

test('20A2: the second pane with R’s slot is in another tab: counted as the copy’s first read counts (the whole document), and R’s name is taken back at its Agent’s next look', async () => {
  const { R, goes } = await twins(null);
  // (No copy of its own: a copy in a tab not shown starts when its tab is first shown.)
  const m = world.machine(null);
  const other = ids.pane(0x2001);
  m.doc.value.spaces[0].tabs.push({
    id: ids.tab(2),
    name: 'tab 2',
    root: {
      type: 'row',
      id: ids.tab(2),
      children: [
        {
          type: 'block',
          id: other,
          content: { mod: 'my-claude', props: { slot: 'ra', cwd: '/w' } },
        },
      ],
    },
  });
  world.changed(m, true);
  R.v.agent.letGo();
  await goes(6000);
  assert.deepEqual([R.v.keyboard.paneId, R.v.keyboard.sure], [null, false]);
  assert.equal(R.v.agent.paneId, R.id, 'found in its own tab all the same');
});
