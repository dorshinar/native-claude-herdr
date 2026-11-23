// tools/test.sh node test/tidy18-conflict.test.mjs
// 18C6. "A write that met another writer's change means read again, four writes in a
// row at most" was written five times in the agent code (test/a18-conflict.test.mjs has
// each place): two loops, two counts from tick to tick, and the block that comes out
// under the watch (agent.js `probe`), which had no bound at all. One rule now
// (agentlists.js `WRITES`, `readAgain`, `rewritten`): the loop itself, and `probe`
// bounded as the rest.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { pane } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { WRITES, readAgain, rewritten } = await import('../mod/agentlists.js');

const MET = 'the document changed';

// A document of a core: `changes` writes of another writer come ahead of the caller's.
function aCore(changes, fails = null) {
  const doc = { value: { n: 0 }, version: 1 };
  const asked = [];
  let left = changes;
  return {
    doc,
    asked,
    async core(method, params) {
      asked.push(method);
      if (method === 'doc.get')
        return { value: { ...doc.value }, version: doc.version };
      if (fails) throw new Error(fails);
      if (left > 0) {
        left -= 1;
        doc.value.n += 1;
        doc.version += 1;
      }
      if (params.version !== doc.version)
        throw Object.assign(new Error(MET), { kind: 'conflict' });
      doc.value = params.value;
      doc.version += 1;
      return {};
    },
  };
}
// One more on the document's count, written on the version it was read with.
const oneMore = core => async (doc, met) => {
  await core('doc.set', {
    name: 'd',
    on: null,
    value: { n: doc.value.n + 1 },
    version: doc.version,
  });
  return met;
};

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

test('the rule: a conflict is read again for, the fourth in a row is not, nothing else is', () => {
  assert.equal(WRITES, 4);
  const conflict = Object.assign(new Error(MET), { kind: 'conflict' });
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(met => readAgain(conflict, met)),
    [true, true, true, false, false]
  );
  assert.equal(readAgain(new Error('the core is busy'), 0), false);
  assert.equal(readAgain(null, 0), false);
});

test('the loop: read again after each write that met another, the change made on the newest document, what it answers answered', async () => {
  const c = aCore(2);
  assert.equal(await rewritten(c.core, 'd', null, oneMore(c.core)), 2);
  assert.deepEqual(c.doc.value, { n: 3 }, "the other writer's two and its own");
  assert.deepEqual(c.asked, [
    'doc.get',
    'doc.set',
    'doc.get',
    'doc.set',
    'doc.get',
    'doc.set',
  ]);
});

test('the loop: four writes at most, then the conflict is thrown; any other failure at once; a document read before is not read again first', async () => {
  const c = aCore(100);
  await assert.rejects(rewritten(c.core, 'd', null, oneMore(c.core)), {
    message: MET,
    kind: 'conflict',
  });
  assert.equal(c.asked.filter(m => m === 'doc.set').length, WRITES);
  assert.equal(c.asked.filter(m => m === 'doc.get').length, WRITES);
  const busy = aCore(0, 'the core is busy');
  await assert.rejects(rewritten(busy.core, 'd', null, oneMore(busy.core)), {
    message: 'the core is busy',
  });
  assert.deepEqual(busy.asked, ['doc.get', 'doc.set']);
  // (What the caller read already is what the first write is made on.)
  const had = aCore(0);
  const read = await had.core('doc.get', {});
  had.asked.length = 0;
  await rewritten(had.core, 'd', null, oneMore(had.core), read);
  assert.deepEqual(had.asked, ['doc.set']);
  // (A change that finds nothing to write writes nothing, and is asked once.)
  const none = aCore(0);
  assert.equal(
    await rewritten(none.core, 'd', null, async () => 'as it is'),
    'as it is'
  );
  assert.deepEqual(none.asked, ['doc.get']);
});

test('the block comes out under the watch and the layout changes ahead of every write: three looks are no failure, the fourth is one as any other, and the count begins again', async () => {
  // The app cannot read a layout with a stand-in's block in it.
  world.cannotRead = doc => JSON.stringify(doc).includes('"px":0');
  const p = pane('far', 1);
  await world.advance(3000);
  assert.equal(world.machine('far').layout, 'unavailable');
  // Another writer saves that machine's layout ahead of every write to it.
  world.before = (method, params) => {
    if (method !== 'doc.set' || params.name !== 'herdr-app') return;
    const m = world.machine('far');
    m.doc.value.spaces[0].name = `work ${world.count('doc.set')}`;
    world.changed(m, true);
  };
  const refused = () =>
    world.count('doc.set', e => e.name === 'herdr-app' && !e.value);
  // What the pane says of itself at each refused write.
  const said = [];
  for (let i = 0; i < 600 && said.length < 2 * WRITES; i += 1) {
    const before = refused();
    await world.advance(100);
    if (refused() > before) said.push(p.agent.error);
  }
  assert.deepEqual(said, [null, null, null, MET, null, null, null, MET]);
  assert.equal(world.children(p.tab).length, 2, 'the block is still in');
  // Once the layout rests it comes out, as before.
  world.before = null;
  for (let i = 0; i < 20 && world.children(p.tab).length > 1; i += 1)
    await world.advance(1000);
  assert.equal(world.children(p.tab).length, 1);
});
