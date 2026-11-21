// Which terminals count as stand-ins (mod/agent.js, standIns): every live terminal that
// carries the stand-in's label is one, to be counted and ended; its label is taken for a
// name (of a fifo, of a pane) only where it is a pane's id of the app's make (2A7).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { SLOT, bare, pane, standIn } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

const labelled = (address, labels, more = {}) => {
  const machine = address.includes('/') ? address.split('/')[0] : null;
  const terminal = {
    address,
    machine,
    state: 'live',
    labels,
    heard: [],
    created_ms: world.now,
    fifo: true,
    ...more,
  };
  world.terms.set(address, terminal);
  return terminal;
};

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

test('a terminal with the stand-in label is a stand-in whatever the label says: with no pane of that name it ends', async () => {
  const p = pane(null, 1);
  await world.advance(3000);
  const odd = labelled('t40', { [LABEL]: 'not-a-pane' });
  await world.advance(25000);
  assert.equal(odd.state, 'gone');
  assert.ok(standIn(p));
});

test('/agent off ends such a one too, also on a machine where no pane runs', async () => {
  const p = pane(null, 1);
  await world.advance(30000);
  // (Made at this moment: one that is there for longer is ended by a pane of another
  // machine at its next sweep, test/agents20-sweep.test.mjs.)
  const odd = labelled('far/t40', { [LABEL]: 'not-a-pane' });
  await p.agent.turn('off');
  await world.advance(3000);
  assert.equal(odd.state, 'gone');
  assert.equal(world.live().length, 0);
});

test("a label that is no pane's id never names a fifo: nobody speaks for that stand-in", async () => {
  // A pane whose id is not of the app's make (a document written by hand), in a tab that
  // is not shown, and a stand-in for it that says working while its daemon rests.
  world.open(null, 5, {
    blocks: [
      {
        type: 'block',
        id: 'p-by-hand',
        content: { mod: 'my-claude', props: {} },
      },
    ],
  });
  labelled(
    't40',
    { [LABEL]: 'p-by-hand', [SLOT]: 'slot-5' },
    { heard: ['s state=working:app=claude-code'] }
  );
  world.daemons.set('|slot-5', {
    alive: true,
    meta: { state: 'idle', pending: [] },
  });
  const p = pane(null, 1);
  await world.advance(130000);
  assert.equal(world.count('status'), 0);
  assert.equal(
    world.count('feed', e => e.pane !== bare(p.pane)),
    0
  );
});

test('nor a pane: the keyboard is not handed on by it, and a closing pane does not end it as its own', async () => {
  const at = world.open(null, 1);
  labelled('t40', { [LABEL]: 'elsewhere', [SLOT]: 'slot-1' });
  // A pane that has not looked for its stand-in yet: it goes by the labels.
  const view = world.view({ tab: at.tab, slot: 'slot-1' });
  view.session.snapshotAt = 0;
  const cx = world.cx();
  const agent = new Agent(view, cx);
  world.focus = { pane: 'elsewhere', terminal: 't40' };
  agent.keys.frame(cx);
  assert.deepEqual(world.ran, []);
  world.closePane(at.pane);
  const closing = agent.close(cx);
  await world.advance(300, 50);
  await closing;
  assert.equal(world.count('hc kill'), 0);
});
