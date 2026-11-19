// tools/test.sh node test/agents7-make.test.mjs
// The script's second make (5T2: HUP and TERM are no longer caught). A stand-in lives
// across installs and runs the script it was started with: one of the make before is
// ended and made anew when its pane next begins, once, with one layout write (the app
// takes the old block out with its terminal), as agents6 made it for the first make
// (test/agents6-make.test.mjs). Against the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  absent,
  blockOf,
  layoutWrites,
  standIn,
  standIns,
} from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { MADE, MAKE } = await import('../mod/standin.js');

const kills = () =>
  world.log.filter(e => e.what === 'hc kill').map(e => e.address);
function starts(p, slot) {
  const view = world.view({ tab: p.tab, slot });
  const agent = new Agent(view, world.cx());
  world.agents.push(agent);
  return { ...p, view, agent };
}

beforeEach(() => {
  forgetAll();
  world.reset();
});

test('5T2: a stand-in of the first make (the script that caught HUP and TERM) is ended and made anew when its pane next begins: once, one layout write, every other block of the document as it was', async () => {
  const old = absent(null, 3, 'slot-3', { said: 'idle', make: 1 });
  const kept = absent(null, 4, 'slot-4', { said: 'idle', make: MAKE });
  const before = JSON.parse(JSON.stringify(world.machine(null).doc.value));
  const p = starts(old, 'slot-3');
  starts(kept, 'slot-4');
  await world.advance(20000);
  assert.deepEqual(kills(), [old.terminal.address]);
  assert.equal(standIns(p).length, 1);
  assert.equal(standIn(p).labels[MADE], String(MAKE));
  assert.equal(layoutWrites(), 1);
  // The document block by block: in the pane's tab the old stand-in's block is gone
  // and a new one is in its place; everything else is as it was.
  const after = world.machine(null).doc.value;
  const mine = tab => tab.id === old.tab;
  const tabs = doc => doc.spaces.flatMap(s => s.tabs);
  assert.deepEqual(
    tabs(after).filter(t => !mine(t)),
    tabs(before).filter(t => !mine(t))
  );
  const [was] = tabs(before).filter(mine);
  const [is] = tabs(after).filter(mine);
  assert.deepEqual(is.root.children[0], was.root.children[0]);
  assert.equal(is.root.children.length, 2);
  const block = blockOf(p, standIn(p));
  assert.deepEqual(
    { ...block, id: null, content: null },
    { ...was.root.children[1], id: null, content: null }
  );
  assert.notEqual(block.id, was.root.children[1].id);
  // And that was all.
  const calls = world.log.length;
  await world.advance(600000);
  assert.equal(world.log.length, calls);
  assert.equal(MAKE, 2);
});
