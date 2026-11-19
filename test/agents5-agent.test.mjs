// mod/agent.js and mod/agentabsent.js against the fake core, pass 4: nothing is started
// that could not be placed (4A1), one place writes a stand-in's block (4H9), what a pane
// held for all of them is let go when it closes (4A2).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';

import {
  absent,
  blockOf,
  layoutWrites,
  native,
  pane,
  readable,
  standIn,
  standIns,
  unreadable,
} from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

const unshown = (machine, n, props = {}, blocks = [native(n, props)]) => ({
  ...world.open(machine, n, { blocks }),
  machine,
});
const daemon = (state, more = {}) => ({
  alive: true,
  meta: { state, pending: [], ...more },
});
const runs = () => world.log.filter(e => e.what === 'hc run');
const lastState = terminal =>
  terminal.heard.findLast(line => line.startsWith('s '));

// The app drops the calls of a pane that closes: nothing comes back from them, ever
// (transport.js, Session.guard). `p.lost` says the pane is that far.
const loses = p => {
  p.view.session.guard = promise =>
    new Promise((resolve, reject) =>
      promise.then(
        value => p.lost || resolve(value),
        error => p.lost || reject(error)
      )
    );
};
// The person closes a pane's tab: its block leaves the layout, its clock stops, its calls
// are dropped. (Not awaited to its end: what it asks of the core on its way out is
// dropped like the rest.)
const closeTab = async p => {
  p.lost = true;
  world.agents.splice(world.agents.indexOf(p.agent), 1);
  world.closePane(p.pane);
  void p.agent.close(p.cx);
  await world.advance(300, 50);
};

beforeEach(() => {
  forgetAll();
  world.reset();
  world.machine('far');
});

// 4A1
test('no stand-in is started for a pane whose tab takes no block: it would live on with none', async () => {
  const p = pane(null, 1, {
    open: {
      blocks: [
        {
          type: 'stack',
          id: `s${'7'.repeat(32)}`,
          children: [native(1)],
        },
      ],
    },
  });
  await world.advance(600000);
  assert.equal(runs().length, 0);
  assert.equal(world.live().length, 0);
  assert.equal(layoutWrites(), 0);
  assert.equal(
    p.agent.error,
    'the tab is not in the layout document as expected'
  );
  assert.equal(p.agent.speaks, false, 'the pane rings for itself');
});

// 4A1
test('nor while the app does not read the layout: started and placed once it does', async () => {
  const p = pane('far', 1);
  unreadable('far');
  await world.advance(120000);
  assert.equal(world.machine('far').layout, 'unavailable');
  assert.equal(runs().length, 0);
  assert.equal(world.live().length, 0);
  assert.match(p.agent.error, /not ready/);
  readable('far');
  await world.advance(600000);
  assert.equal(runs().length, 1);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(p.agent.speaks, true);
});

// 4H9
test('a block for a pane that does not run is not written into a layout the app stopped reading meanwhile', async () => {
  pane(null, 1);
  const c = unshown(null, 3, { slot: 'slot-3' });
  await world.advance(1000);
  const own = layoutWrites();
  assert.equal(own, 1, "the pane's own");
  const release = world.hold('hc run');
  await world.advance(10000);
  assert.equal(runs().length, 2, 'its stand-in is being started');
  // While it starts, the app loses its reading of this machine's layout.
  unreadable(null);
  await world.advance(1000);
  assert.equal(world.machine(null).layout, 'unavailable');
  release();
  await world.advance(5000);
  assert.equal(layoutWrites(), own, 'not written');
  assert.equal(world.children(c.tab).length, 1);
  // Read again: the stand-in that was started is placed, and no second one made.
  readable(null);
  await world.advance(120000);
  assert.equal(standIns(c).length, 1);
  assert.ok(blockOf(c, standIn(c)));
  assert.equal(layoutWrites(), own + 1);
});

// 4H9
test('one place writes a block into a layout: what stands for other panes goes through it', () => {
  const source = name =>
    readFileSync(new URL(`../mod/${name}`, import.meta.url), 'utf8');
  assert.doesNotMatch(source('agentabsent.js'), /doc\.set|withStandIn/);
  assert.match(source('agentabsent.js'), /agent\.placeBlock\(/);
  assert.equal(source('agent.js').match(/withStandIn\(/g).length, 1);
});

// 4A2
test('the pane that was speaking for the others closes in the middle of it: another speaks for them from then on', async () => {
  const a = pane(null, 1);
  const b = pane(null, 2);
  loses(a);
  const c = absent(null, 3, 'slot-3');
  world.daemons.set('|slot-3', daemon('running'));
  // The first to look (a) reads the layout for the round, and the answer is on its way.
  const release = world.hold('doc.get');
  await world.advance(1000);
  await closeTab(a);
  release();
  // The conversation of the pane that does not run comes to rest.
  world.daemons.set('|slot-3', daemon('idle'));
  await world.advance(130000);
  assert.equal(lastState(c.terminal), 's state=idle:app=claude-code');
  assert.equal(b.agent.speaks, true);
});

// 4A2
test('the pane that was making a stand-in for another closes in the middle of it: the others go on making them', async () => {
  const a = pane(null, 1);
  const b = pane(null, 2);
  loses(a);
  const c = unshown(null, 3, { slot: 'slot-3' });
  const d = unshown(null, 4, { slot: 'slot-4' });
  await world.advance(1000);
  assert.equal(runs().length, 2, 'their own');
  const release = world.hold('hc run');
  await world.advance(10000);
  assert.equal(a.agent.busy, true, 'the first to look stands for one of them');
  assert.equal(b.agent.busy, false);
  await closeTab(a);
  release();
  await world.advance(300000);
  for (const p of [c, d]) {
    assert.equal(standIns(p).length, 1);
    assert.ok(blockOf(p, standIn(p)));
  }
  assert.equal(b.agent.speaks, true);
});

// 4A7
test("a pane with a slot of its own that took another pane's tab for its own finds itself by its slot, and puts its tab right", async () => {
  const other = pane(null, 1);
  // Opened with a slot, in a space of another machine; the tab it believes it is in is
  // the one that was shown a moment after its last frame.
  world.paneProps = { slot: 'mine' };
  const p = pane('far', 2, {
    open: { props: { slot: 'mine' } },
    view: { slot: 'mine', tab: other.tab },
  });
  world.paneProps = {};
  let told = null;
  p.view.tabIs = tab => {
    told = tab;
    p.view.p.tab = tab;
  };
  await world.advance(20000);
  assert.equal(p.agent.paneId, p.pane);
  assert.equal(told, p.tab);
  assert.equal(standIns(p).length, 1);
  assert.ok(blockOf(p, standIn(p)));
  assert.equal(p.agent.speaks, true);
  // The pane whose tab it had taken has its own, and each block is in its own tab.
  assert.equal(standIns(other).length, 1);
  assert.equal(world.children(other.tab).length, 2);
  assert.equal(world.children(p.tab).length, 2);
});

// 4W7: what /status shows in its row "Herdr agent" is the pane's `error` and the
// switch's `why`. The words of the code ("stand-in", "daemon") stay in the code.
test('what reaches /status says it in the words of the screen', async () => {
  const p = pane(null, 1);
  // Its terminal cannot be started.
  const hc = world.hc;
  world.hc = async args =>
    args[0] === 'run'
      ? { code: 1, stdout: '', stderr: 'no terminals left' }
      : hc.call(world, args);
  await world.advance(1000);
  assert.equal(
    p.agent.error,
    'could not start the terminal that stands for this pane: no terminals left'
  );
  world.hc = hc;
  await world.advance(10000);
  assert.equal(p.agent.error, null);
  // It does not take what it is told.
  world.feedFails = true;
  p.view.status = 'working';
  await world.advance(2000);
  assert.equal(
    p.agent.error,
    'the terminal that stands for this pane did not take its lines (1)'
  );
  // And no text in these modules that is not a comment has the code's words in it.
  for (const name of [
    'agent.js',
    'agentabsent.js',
    'agentkeys.js',
    'agentlists.js',
    'agentswitch.js',
  ]) {
    const texts = readFileSync(new URL(`../mod/${name}`, import.meta.url), 'utf8')
      .split('\n')
      .filter(line => !line.trim().startsWith('//'))
      .map(line => line.replace(/\s\/\/ .*$/, ''))
      .join('\n')
      .match(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|"(?:[^"\\\n]|\\.)*"/g);
    for (const text of texts ?? [])
      assert.doesNotMatch(text, /stand-in|daemon/i, `${name}: ${text}`);
  }
});
