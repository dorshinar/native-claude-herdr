import assert from 'node:assert/strict';
import { after, test } from 'node:test';

// tools/test.sh node test/a18-split.test.mjs
// 18A3, where it was seen: a split key beside a lone native pane. That pane is the
// first of two now, so its Agent moves its stand-in's block to the front; where its
// tick falls inside the replace, its write meets the app's own (the close of the key's
// pane). Counted as a failure, Herdr did not hear the pane for some three seconds (the
// pane rang for itself) and the block stayed at the wrong end for a minute. The scenes
// are two of those the lens' random run met (`/tmp/p18-agent/probes/q1c.mjs`, seed 7).
// Both writers of the layout in one world (stubs/a18-both.mjs); case by case against
// the fake core: test/a18-conflict.test.mjs.
import { scene, world } from './stubs/a18-both.mjs';

let before = null;
function begin(sc) {
  before?.end();
  before = scene(sc);
  return before;
}
after(() => before?.end());

for (const [sc, phase] of [
  [{ lat: 65, readMs: 80, closeMs: 30, eps: 1 }, 925],
  [{ lat: 65, readMs: 30, closeMs: 80, eps: 1 }, 865],
]) {
  test(`the first pane's move of its block meets the close of the key's pane (${JSON.stringify(sc)}): heard all along, the block in front within seconds`, async () => {
    const w = begin(sc);
    const p1 = w.native(null, 'P1');
    await w.run(20000 + phase);
    assert.equal(
      p1.v.agent.speaks,
      true,
      'the test: the first pane is at rest'
    );
    assert.deepEqual(w.order(), ['P1', '[S:P1]']);
    const from = world.log.length;
    w.focus(p1.id);
    w.key();
    let deaf = 0;
    for (let i = 0; i < 500; i += 1) {
      await w.run(10);
      if (!p1.v.agent.speaks) deaf += 10;
    }
    const writes = world.log
      .slice(from)
      .filter(e => e.what === 'doc.set' && e.name === 'herdr-app')
      .map(e => (e.value ? 'written' : 'refused'));
    assert.equal(
      writes[0],
      'refused',
      "the test: its first write met the app's"
    );
    assert.equal(deaf, 0, `Herdr did not hear the pane for ${deaf} ms`);
    assert.equal(p1.v.agent.error, null);
    assert.equal(
      w.order()[0],
      '[S:P1]',
      `five seconds on: ${w.order().join(' ')}`
    );
    const open = w.P.filter(p => p.gone === null);
    assert.equal(open.length, 2);
    assert.ok(open.every(p => p.v.agent.speaks));
    assert.deepEqual(
      w
        .standIns()
        .map(s => s.for)
        .sort(),
      open.map(p => p.name).sort()
    );
  });
}
