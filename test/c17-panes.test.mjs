import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/c17-panes.test.mjs
// 17P3: agent.js `say` asks whether the pane is zoomed and in front (a16), and read the
// app's list of panes for it: a third reading of all the panes each second for every
// pane at rest (the agent's own look, the count of copies, and this). `tick` read the
// list a few lines above: `say` is handed it. Held by a count, in the fake core's world.
import { FRAMES, feed, frame, fresh, pane, seconds, showTab, standIn, world } from './stubs/a16-world.mjs';

const asked = FRAMES['frames when the pane asks'];

// A pane at rest in the tab the app shows, one of Herdr's agents, told "idle".
async function atRest() {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  frame(p);
  await seconds(p, 20, asked);
  feed(p, 441, 476);
  await seconds(p, 60, asked);
  assert.ok(standIn(p) && p.v.agent.speaks, 'the test: the pane is one of the agents');
  assert.equal(p.v.agent.toldStatus, 'idle', 'the test: and at rest');
  return p;
}
// Who reads the app's list of panes while `during` runs, and how often: by the function
// that asked (the stack's own word for it).
async function reads(during) {
  const by = {};
  const panes = world.panes.bind(world);
  world.panes = () => {
    const asker = /at (?:\w+\.)?(\w+) /.exec(new Error().stack.split('\n')[3])?.[1] ?? '?';
    by[asker] = (by[asker] ?? 0) + 1;
    return panes();
  };
  try {
    await during();
  } finally {
    world.panes = panes;
  }
  return by;
}

test("17P3: a pane at rest reads the app's list of panes twice a second (the agent's look, the count of copies): `say` reads none", async () => {
  const p = await atRest();
  const by = await reads(() => seconds(p, 30));
  assert.equal(by.say ?? 0, 0, JSON.stringify(by));
  assert.deepEqual([by.tick, by.watchLoop], [30, 30], JSON.stringify(by));
  // (And what looks after the panes that do not run, every five seconds: no more.)
  const { tick: _tick, watchLoop: _watchLoop, ...others } = by;
  assert.deepEqual(others, { speakForAbsent: 6 });
  p.v.session.close?.();
});

test('17P3: asked with no list in hand, `say` reads one itself, and says the same', async () => {
  const p = await atRest();
  let said;
  assert.deepEqual(
    await reads(() => {
      said = p.v.agent.say();
    }),
    { say: 1 }
  );
  const all = world.panes();
  let handed;
  assert.deepEqual(
    await reads(() => {
      handed = p.v.agent.say(all);
    }),
    {}
  );
  assert.deepEqual(handed, said);
  assert.equal(said.status, 'idle');
  // A zoomed pane in front keeps a turn from Herdr by the list it is handed, too.
  world.zoomed = p.pane;
  const zoomed = world.panes();
  assert.equal(zoomed.find(x => x.pane === p.pane)?.zoomed, true, 'the test: the list says it is zoomed');
  p.v.session.state.run.state = 'running';
  p.v.session.state.run.since = Date.now();
  assert.equal(p.v.agent.say(zoomed).status, 'idle', 'kept from Herdr');
  world.zoomed = null;
  assert.equal(p.v.agent.say(world.panes()).status, 'working');
  p.v.session.close?.();
});
