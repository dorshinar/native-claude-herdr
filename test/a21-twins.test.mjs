// tools/test.sh node test/a21-twins.test.mjs
// 21A3: a name the document gave a copy is taken back by a later read that has more
// than one pane the copy can be (agent.js `findOwn`, 20A2: see a20-twins). That read
// counted blocks, not panes: the copy's own block twice in one document (in two tabs,
// as a pane that is moved may stand for a moment) took back a name that was true, and
// the only one. The panes are counted by their ids.
// The scene is a20-twins' (the agent lens' probe `/tmp/p21-agent/src/test/p21-twins.test.mjs`).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { ids, scene, world } from './stubs/a18-both.mjs';

const { whichPanes } = await import('../mod/agent.js');

let before = null;
after(() => before?.end());

// R, opened with a slot, alone in its tab and sure of its pane; then a second tab in
// the document with one block of that slot, its id `other(R)`; R's Agent looks again.
async function secondTab(other) {
  before?.end();
  const w = (before = scene({ frames: 0 }));
  const open = () => w.P.filter(p => p.gone === null);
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
  const m = world.machine(null);
  m.doc.value.spaces[0].tabs.push({
    id: ids.tab(2),
    name: 'tab 2',
    root: {
      type: 'row',
      id: ids.tab(2),
      children: [
        {
          type: 'block',
          id: other(R),
          content: { mod: 'my-claude', props: { slot: 'ra', cwd: '/w' } },
        },
      ],
    },
  });
  world.changed(m, true);
  R.v.agent.letGo();
  await goes(6000);
  return R;
}

test('21A3: R’s own block twice in the document (a second tab has it too): one pane all the same, R keeps its name and its Agent finds it', async () => {
  const R = await secondTab(R => R.id);
  assert.deepEqual([R.v.keyboard.paneId, R.v.keyboard.sure], [R.id, true]);
  assert.equal(R.v.agent.paneId, R.id);
});

test('21A3: the test itself: another pane of R’s slot in that second tab takes the name back (20A2)', async () => {
  const R = await secondTab(() => ids.pane(0x2001));
  assert.deepEqual([R.v.keyboard.paneId, R.v.keyboard.sure], [null, false]);
  assert.equal(R.v.agent.paneId, R.id);
});

test('21A3: the copy’s first read counts so too (agent.js `whichPanes`): a slot’s one pane with its block in two tabs is one name, two panes of the slot are two', async () => {
  before?.end();
  before = scene({ frames: 0 });
  const block = (id, slot) => ({
    type: 'block',
    id,
    content: { mod: 'my-claude', props: { slot, cwd: '/w' } },
  });
  const [a, b] = [ids.pane(0x3001), ids.pane(0x3002)];
  world.open(null, 5, { blocks: [block(a, 'rz'), block(b, 'ry')] });
  world.open(null, 6, { blocks: [block(a, 'rz'), block(ids.pane(0x3003), 'ry')] });
  const copy = slot => ({
    p: { tab: null, machine: null },
    ownSlot: true,
    slot,
    session: { guard: p => p },
  });
  const asked = whichPanes(copy('rz'));
  await before.run(100);
  assert.deepEqual(await asked, [a]);
  const two = whichPanes(copy('ry'));
  await before.run(100);
  assert.deepEqual(await two, [b, ids.pane(0x3003)]);
});
