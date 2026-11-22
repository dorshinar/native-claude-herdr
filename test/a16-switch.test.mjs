// tools/test.sh node test/a16-switch.test.mjs
// 16A4: a pane's own look for its stand-in (agent.js `attach`) asked the switch before
// it began and at none of its waits. `/agent off` that landed while the look was out
// (at the layout's read, at `hc run`, at the block's write) ended the stand-ins the app
// listed at that moment; the look went on, started one, and wrote its block once or
// twice, for the next tick to end. As 15A1 for a pane that does not run: the switch is
// asked again after each wait, and what the look holds by then ends there.
// On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { OWN, pane } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { LABEL } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  delete world.exec;
  world.reset();
});

const standIns = () => world.live().filter(t => t.labels[LABEL]);
const blocks = () => world.panes().filter(x => x.terminal);
const LAYOUT = 'herdr-app';
// What is asked of the core's API from here on, at the moment it is asked (the world's
// log has a call when it is carried out: one that is held, only then): [method, name].
// `gate(method, name)`: such calls wait until what it answers is called.
function coreAsked() {
  const asked = [];
  const gates = [];
  const exec = world.exec.bind(world);
  world.exec = async (command, args, options) => {
    if (String(args[1]).includes('hc connect') && !args[1].includes('<')) {
      const { method, params } = JSON.parse(args[3]);
      asked.push([method, params.name]);
      for (const g of gates)
        if (g.method === method && g.name === params.name) await g.open;
    }
    return exec(command, args, options);
  };
  const gate = (method, name) => {
    let release;
    const g = {
      method,
      name,
      open: new Promise(resolve => (release = resolve)),
    };
    gates.push(g);
    return () => {
      gates.splice(gates.indexOf(g), 1);
      release();
    };
  };
  const of = (method, name) =>
    asked.filter(a => a[0] === method && a[1] === name).length;
  return { asked, gate, of };
}

// A pane whose stand-in is there, and one that is just opened: its first look is held
// (`hold(core)` answers what lets it go on), and `/agent off` lands meanwhile. What the
// look does then, with no tick of the pane in between: `drain`.
async function offDuring(hold, { where = null } = {}) {
  const other = pane(where, 2);
  await world.advance(30000);
  assert.equal(standIns().length, 1);
  const core = coreAsked();
  const release = hold(core);
  const mine = pane(null, 1);
  await world.advance(5000);
  assert.equal(mine.agent.busy, true, 'its look is out');
  const before = {
    runs: world.count('hc run'),
    writes: core.of('doc.set', LAYOUT),
    own: core.of('doc.get', OWN),
  };
  await other.agent.turn('off');
  await world.advance(3000);
  assert.equal(mine.agent.busy, true, 'still');
  release();
  await world.drain();
  await world.drain();
  const since = () => ({
    runs: world.count('hc run') - before.runs,
    writes: core.of('doc.set', LAYOUT) - before.writes,
    own: core.of('doc.get', OWN) - before.own,
  });
  return { mine, other, since };
}
// Nothing is left of the look, at once and a minute on; and nothing was started or
// written with the switch off.
async function nothingLeft({ mine, since }) {
  assert.deepEqual(
    standIns().map(t => t.address),
    [],
    'no stand-in lives, before the pane ticks again'
  );
  assert.equal(mine.agent.address, null);
  await world.advance(60000);
  assert.deepEqual(
    since(),
    { runs: 0, writes: 0, own: 0 },
    'nothing started, written or asked with the switch off'
  );
  assert.deepEqual(standIns(), []);
  assert.deepEqual(blocks(), [], 'and Herdr lists none');
  assert.equal(mine.agent.speaks, false);
}

test("16A4: /agent off while the pane's own look reads the layout: nothing is started or written after it", async () => {
  const scene = await offDuring(() => world.hold('doc.get'));
  await nothingLeft(scene);
  assert.equal(world.count('hc run'), 1, "the other pane's, before");
});

test("16A4: …while it asks the machine's own switch: nothing is started after it", async () => {
  const scene = await offDuring(core => core.gate('doc.get', OWN));
  await nothingLeft(scene);
  assert.equal(world.count('hc run'), 1);
});

test('16A4: …while its stand-in is being started: that one ends there, and its block is not written', async () => {
  const scene = await offDuring(() => world.hold('hc run'));
  await nothingLeft(scene);
  assert.equal(world.count('hc run'), 2, 'the one that was out');
  assert.equal(world.count('hc kill'), 2, "ended, as the other pane's was");
});

test('16A4: …while its block is being written: the write that was out lands, and the stand-in ends there', async () => {
  // (The other pane on another machine: the end of its stand-in changes that layout.)
  const scene = await offDuring(() => world.hold('doc.set'), { where: 'far' });
  await nothingLeft(scene);
  const writes = world.log.filter(e => e.what === 'doc.set' && e.name === LAYOUT);
  assert.deepEqual(
    writes.map(e => [e.machine, Boolean(e.value)]),
    [
      ['far', true],
      [null, true],
    ],
    'one for each pane, both carried out: the app took the block out with its terminal'
  );
});

test('16A4: …while its block is being written, and another writer came first (the app took the ended one\'s block out): not written again', async () => {
  const scene = await offDuring(() => world.hold('doc.set'));
  await nothingLeft(scene);
  const writes = world.log.filter(e => e.what === 'doc.set' && e.name === LAYOUT);
  assert.deepEqual(
    writes.map(e => Boolean(e.value)),
    [true, false],
    'the one that was out met a newer document'
  );
});

test('16A4: …and that write fails: the stand-in ends there, with no next look to place it', async () => {
  const scene = await offDuring(() => {
    // (One the app's list does not have yet: no sweep of the list ends it.)
    world.onRun = terminal => {
      terminal.listed = false;
    };
    const release = world.hold('doc.set');
    return () => {
      world.before = method => {
        if (method === 'doc.set') throw new Error('the core says no');
      };
      release();
    };
  });
  world.before = null;
  await nothingLeft(scene);
});

test('16A4: …while it reads the layout again after another writer came first: it is not written again', async () => {
  // The pane's write meets a newer document; the switch goes off while it asks the
  // machine's own switch and reads the layout again.
  const scene = await offDuring(core => {
    let release = () => {};
    let met = false;
    world.before = (method, params) => {
      if (met || method !== 'doc.set' || params.name !== LAYOUT) return;
      met = true;
      world.changed(world.machine(null), true);
      const own = core.gate('doc.get', OWN);
      release = () => {
        world.before = null;
        own();
      };
    };
    return () => release();
  });
  await nothingLeft({ ...scene, since: () => ({ ...scene.since(), own: 0 }) });
});

test('16A4: on again, the pane gets its stand-in as before', async () => {
  const { mine, other } = await offDuring(() => world.hold('hc run'));
  await world.advance(10000);
  await other.agent.turn('on');
  await world.advance(60000);
  assert.equal(standIns().length, 2);
  assert.equal(blocks().length, 2);
  assert.equal(mine.agent.speaks, true);
  assert.equal(other.agent.speaks, true);
});
