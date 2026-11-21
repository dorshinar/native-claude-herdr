// tools/test.sh node test/agents18-orders.test.mjs
// Two and three panes of ONE conversation (one slot), in one tab or over two, and random
// orders of what happens to them: a press (the pane learns its name), a jump to an
// agent, a wait, a failure's backoff, a log being read, a tab learned, a pane closed,
// the mod loaded anew. The real `Agent` objects on the fake core, from a fixed seed (the
// agent lens of pass 10 ran about 2,000 such orders by hand; this is that walk, bounded).
// What must hold once every gate is open and all is at rest:
// - a copy that knows its pane by name holds that pane, and every copy has a stand-in;
// - one stand-in for each pane that lives, none for one that was closed;
// - nothing is started, ended, written, read or told in the ten minutes after;
// - a jump to a pane's agent puts the keyboard into that pane's box and no other.
// And on the way: while a name is known on either side, the keyboard goes into no other
// box than the one meant.
// Left out, and known (8A6 in tools/reviews/findings.md): copies that know NO name and
// sit in one tab are told apart by nothing, and may hold each other's pane until a
// press in one of them. A run that ends so is not asked where the keyboard lands; a
// nameless copy on a pane of ANOTHER tab than its own is a failure all the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { native, standIns } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { Agent, forgetAll } = await import('../mod/agent.js');

const SLOT = 'both';
const short = pane => pane?.slice(-1) ?? 'none';

function walk(seed) {
  let state = seed;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const pick = list => list[Math.floor(rnd() * list.length)];
  const shuffled = list => [...list].sort(() => rnd() - 0.5);

  function copyOf(pane, tab, knowsTab) {
    world.paneProps = { slot: SLOT };
    const view = world.view({ tab: knowsTab ? tab : null, slot: SLOT });
    world.paneProps = {};
    const cx = world.cx();
    const agent = new Agent(view, cx);
    world.agents.push(agent);
    return { view, agent, cx, pane, tab, alive: true };
  }
  // Every second: the clock, then a frame of each pane, in any order.
  async function seconds(n, copies) {
    for (let second = 0; second < n; second += 1) {
      await world.advance(1000);
      for (const copy of shuffled(copies))
        if (copy.alive) copy.agent.keys.frame(copy.cx);
      await world.advance(200, 100);
    }
  }
  const standInShown = pane => {
    const [standsIn] = standIns({ machine: null, pane });
    return standsIn
      ? world.panes().find(x => x.terminal === standsIn.address)
      : null;
  };
  function closes(copy) {
    world.closePane(copy.pane);
    copy.alive = false;
    world.agents.splice(world.agents.indexOf(copy.agent), 1);
    void copy.agent.close(copy.cx);
  }
  const counts = () =>
    ['hc run', 'hc kill', 'doc.set', 'doc.get', 'feed'].map(what =>
      world.count(what)
    );

  // One order of events; answers what was wrong with it, in words.
  async function one(run) {
    forgetAll();
    world.reset();
    const trace = [];
    const wrong = [];
    const say = what =>
      wrong.push(`run ${run}: ${what}\n    ${trace.join(' | ')}`);
    const kind = pick(['2one', '3one', '2two', '3two']);
    const tabs = {
      '2one': [[1, 2]],
      '3one': [[1, 2, 3]],
      '2two': [[1], [2]],
      '3two': [[1, 2], [3]],
    }[kind];
    // (Half of the runs: the focus moves a moment after pane.focus, as the app's does.)
    world.focusLag = pick([0, 20]);
    const panes = [];
    for (const [i, list] of tabs.entries()) {
      const at = world.open(null, 10 + i, {
        blocks: list.map(n => native(n, { slot: SLOT })),
      });
      for (const n of list) panes.push({ pane: ids.pane(n), tab: at.tab });
    }
    trace.push(`layout ${kind}, focus lag ${world.focusLag}`);
    const copies = [];
    for (const p of shuffled(panes)) {
      const knows = rnd() < 0.5;
      copies.push(copyOf(p.pane, p.tab, knows));
      trace.push(`copy of ${short(p.pane)}${knows ? ' (knows its tab)' : ''}`);
      const wait = pick([0, 0, 1000, 3000, 8000]);
      if (wait) await world.advance(wait);
    }
    const living = () => copies.filter(c => c.alive);
    const named = c => Boolean(c.view.keyboard);
    const events = 3 + Math.floor(rnd() * 10);
    for (let e = 0; e < events; e += 1) {
      const alive = living();
      const c = pick(alive);
      const what = pick([
        'press',
        'press',
        'jump',
        'jump',
        'wait',
        'wait',
        'gate',
        'behind',
        'tab',
        'close',
        'reload',
        'ungate',
      ]);
      const n = short(c.pane);
      if (what === 'press') {
        c.view.keyboard = { paneId: c.pane };
        trace.push(`press ${n}`);
      } else if (what === 'jump') {
        const target = pick(alive);
        const shown = standInShown(target.pane);
        if (!shown) continue;
        world.focus = { pane: shown.pane, terminal: shown.terminal };
        trace.push(`jump ${short(target.pane)}`);
        const took = alive.map(x => x.view.took);
        await seconds(3, copies);
        const got = alive.filter((x, i) => x.view.took > took[i]);
        if (got.some(x => x !== target && (named(x) || named(target))))
          say(
            `on the way: a jump to ${short(target.pane)}'s agent went into ${got.map(x => short(x.pane)).join(',')} with a name known`
          );
        if (
          named(target) &&
          !got.includes(target) &&
          !target.view.session.behind &&
          target.agent.retryAt <= world.now
        )
          say(
            `on the way: ${short(target.pane)} knows its name, may look, and did not get its keyboard in 3 s`
          );
      } else if (what === 'wait') {
        const ms = pick([1000, 2000, 5000, 9000, 25000, 70000]);
        trace.push(`wait ${ms}`);
        await seconds(Math.min(3, ms / 1000), copies);
        if (ms > 3000) await world.advance(ms - 3000);
      } else if (what === 'gate') {
        c.agent.retryAt = world.now + 240000;
        trace.push(`gate ${n}`);
      } else if (what === 'ungate') {
        c.agent.retryAt = 0;
        c.view.session.behind = false;
        trace.push(`ungate ${n}`);
      } else if (what === 'behind') {
        c.view.session.behind = true;
        trace.push(`behind ${n}`);
      } else if (what === 'tab') {
        if (c.view.p.tab) continue;
        c.view.p.tab = c.tab;
        trace.push(`tab ${n}`);
      } else if (what === 'close') {
        if (alive.length < 2) continue;
        closes(c);
        trace.push(`close ${n}`);
        await world.advance(300, 100);
      } else if (what === 'reload') {
        for (const x of alive) {
          x.alive = false;
          world.agents.splice(world.agents.indexOf(x.agent), 1);
          void x.agent.close(x.cx);
        }
        await world.advance(300, 100);
        for (const x of shuffled(alive)) {
          copies.push(copyOf(x.pane, x.tab, rnd() < 0.5));
          const wait = pick([0, 0, 1000, 3000]);
          if (wait) await world.advance(wait);
        }
        trace.push('reload');
      }
    }
    // One run in four ends with every pane closed, moments apart, whatever its copy
    // holds at that time (10A2): nothing may be left.
    if (rnd() < 0.25) {
      for (const c of shuffled(living())) {
        closes(c);
        await world.advance(pick([100, 300, 2000]), 100);
      }
      trace.push('all closed');
      await world.advance(300, 100);
      const before = counts();
      await world.advance(600000, 10000);
      for (const p of panes) {
        const left = standIns({ machine: null, pane: p.pane }).length;
        if (left)
          say(
            `every pane closed, and ${short(p.pane)} keeps ${left} stand-in(s)`
          );
      }
      const after = counts();
      if (after[0] !== before[0])
        say('a stand-in was made after every pane had closed');
      return wrong;
    }
    // Settle: every gate opens, every tab is learned.
    for (const c of living()) {
      c.agent.retryAt = Math.min(c.agent.retryAt, world.now);
      c.view.session.behind = false;
      c.view.p.tab ??= c.tab;
    }
    world.focus = null;
    await world.advance(30000);
    await world.advance(670000, 10000);
    const alive = living();
    let crossedInOneTab = false; // 8A6: see the top
    for (const c of alive) {
      const holds = c.agent.paneId;
      if (!c.agent.address)
        say(
          `the copy of ${short(c.pane)} has no stand-in (holds ${short(holds)}, ${c.agent.error})`
        );
      if (holds === c.pane) continue;
      if (named(c))
        say(
          `${short(c.pane)} knows its name and holds ${short(holds)} (${c.agent.error})`
        );
      else if (panes.find(p => p.pane === holds)?.tab === c.tab)
        crossedInOneTab = true;
      else
        say(
          `the copy of ${short(c.pane)} holds ${short(holds)}, a pane of another tab`
        );
    }
    for (const p of panes) {
      const count = standIns({ machine: null, pane: p.pane }).length;
      const lives = alive.some(c => c.pane === p.pane);
      if (count !== (lives ? 1 : 0))
        say(
          `${short(p.pane)} (${lives ? 'lives' : 'closed'}) has ${count} stand-ins`
        );
    }
    const before = counts();
    await world.advance(600000, 10000);
    const after = counts();
    if (String(after) !== String(before))
      say(
        `not at rest: started, ended, written, read, told ${before} -> ${after}`
      );
    if (crossedInOneTab) return wrong;
    for (const target of alive) {
      const shown = standInShown(target.pane);
      if (!shown) continue;
      const took = alive.map(c => c.view.took);
      world.focus = { pane: shown.pane, terminal: shown.terminal };
      await seconds(3, copies);
      const got = alive.filter((c, i) => c.view.took > took[i]);
      if (got.length !== 1 || got[0] !== target)
        say(
          `at rest: a jump to ${short(target.pane)}'s agent went into ${got.map(c => short(c.pane)).join(',') || 'no box'}`
        );
    }
    return wrong;
  }
  return one;
}

for (const [seed, runs] of [
  [1, 80],
  [2, 80],
  [3, 80],
])
  test(`${runs} random orders of two and three panes of one conversation, seed ${seed}: every named copy on its own pane, one stand-in for each living pane, at rest, the keyboard where it is meant`, async () => {
    const one = walk(seed);
    const wrong = [];
    try {
      for (let run = 0; run < runs; run += 1) wrong.push(...(await one(run)));
    } finally {
      forgetAll();
      world.reset();
    }
    assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} wrong`);
  });
