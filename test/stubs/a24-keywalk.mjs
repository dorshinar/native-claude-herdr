// A walk over the keyboard's way from a stand-in to its pane (agentkeys.js `Handover`),
// with real Agents in the fake core's world (pass 24's agent lens wrote it:
// /tmp/p24-agent/lines/keywalk.mjs; it runs here from now on, by
// test/a24-walk.test.mjs). Three native panes, each with its stand-in shown, and a
// shell of the person's own. He jumps to a pane's agent (the app gives the keyboard
// to its stand-in), clicks in a pane, goes to the shell, presses an agent key in a
// pane, waits, closes a pane; what was typed on the way is passed on; and the app's
// time for `pane.focus` changes under him (`lag`).
//
// `once(seed, acts)` walks the acts drawn from the seed (or those given) and answers
// { fails, acts }: what the oracle holds against the mod, in words. The oracle knows
// where the person is:
// - at the end the keyboard is in the pane he went to last;
// - the pane he jumped to took the keyboard into its box;
// - no pane took the keyboard after he went elsewhere, or after his click in it
//   (a click tells the pane of the press, as keyboard.js `pressed` does: `pressedAt`);
// - what was typed for one pane lands in no other's box, and never twice;
// - a closed pane takes nothing;
// - never more than five `pane.focus` to one pane within a second;
// - no command asked again while the one before it was on its way lands after his
//   next act (24A40: that one takes the keyboard back from where he went).
// He acts once the app has carried out what it was asked up to the moment he makes up
// his mind: its time for a command as it is then, and no sooner than the last command
// already asked lands (`world.focusLands`: the fake core lands none before one asked
// earlier, core.mjs, as splits.mjs has the app do; so a command asked while the app's
// time was longer holds back the ones after it). A command the mod asks WHILE he
// waits is not waited for: one asked again while the first is on its way still lands
// after his act, and is held against the mod.
// (He waited the app's time as it was at that moment alone: with the time made shorter
// under a command on its way, his own next key was pressed before the app had done
// what the key before it asked, and the first command of that coming, held back behind
// it, was held against the mod as "asked again": seed 25400870, one fresh run of the
// suite in forty.)
// What it does not hold against the mod: where the FIRST command of a coming (the one
// the mod has to ask) lands after his next act, the mod asked it while he was already
// waiting, and where the keyboard ends is not the mod's doing: such a walk is judged
// by the other lines alone (`overtaken`).
// What it does not draw: two panes of one conversation, a zoomed pane.
import { pane, shell, shown, standIn } from './agents.mjs';
import { world } from './core.mjs';

const { forgetAll } = await import('../../mod/agent.js');
const { Handover } = await import('../../mod/agentkeys.js');

const rng = seed => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Faults for the tests of the oracle: the real method with one thing left out.
// `press`: the looks after the command do not see a press of his in the pane.
// `again`: the keyboard is asked for again at every frame while it is on its way.
// `late`: nothing takes the keyboard once the app names the pane.
export const PLANTS = {
  press: () => {
    const real = Handover.prototype.arrived;
    Handover.prototype.arrived = function (cx, again) {
      const keyboard = this.agent.view.keyboard;
      this.agent.view.keyboard = undefined;
      try {
        return real.call(this, cx, again);
      } finally {
        this.agent.view.keyboard = keyboard;
      }
    };
    return () => {
      Handover.prototype.arrived = real;
    };
  },
  again: () => {
    const real = Handover.prototype.frame;
    Handover.prototype.frame = function (cx) {
      if (this.came && !this.came.over) this.came.againAt = 0;
      return real.call(this, cx);
    };
    return () => {
      Handover.prototype.frame = real;
    };
  },
  late: () => {
    const real = Handover.prototype.arrived;
    Handover.prototype.arrived = () => {};
    return () => {
      Handover.prototype.arrived = real;
    };
  },
};

async function walk(seed, acts) {
  forgetAll();
  world.reset();
  const r = rng(seed);
  const pick = list => list[Math.floor(r() * list.length)];
  const ps = [1, 2, 3].map(n => pane(null, n));
  // (The mod's `pane.focus` commands, timed: when each was asked and when it lands,
  // and whether it is the first for that pane since his last act.)
  const ranAt = [];
  let acted = 0; // when he last acted
  const run = world.run.bind(world);
  world.run = (name, args) => {
    const done = run(name, args);
    if (name === 'pane.focus')
      ranAt.push({
        at: world.now,
        pane: args.pane,
        lands: world.focusLands,
        first: !ranAt.some(c => c.pane === args.pane && c.at >= acted),
        late: false,
      });
    return done;
  };
  // He acts: what is still on its way lands after this act.
  const acts_ = () => {
    for (const c of ranAt) if (c.lands > world.now) c.late = true;
    acted = world.now;
  };
  // A shell of the person's own, in a tab of its own.
  world.open(null, 9, { blocks: [shell(9, 't900')] });
  const SHELL = world.panes().find(p => p.terminal === 't900');
  await world.advance(6000);
  for (const p of ps)
    if (!standIn(p) || !shown(p)) return { skip: 'no stand-in shown' };
  // Frames of every open pane, as the app draws them, then the clock.
  const step = async ms => {
    for (const p of ps) if (!p.closed) p.agent.keys.frame(p.cx);
    await world.advance(ms, ms);
  };
  let want = null; // where the person is: { pane, jumped: the pane he jumped to the agent of }
  const fails = [];
  const tookAt = () => ps.map(p => p.view.took);
  let tookWhenLeft = null;
  const made = acts ?? [];
  const n = acts ? acts.length : 6 + Math.floor(r() * 10);
  for (let i = 0; i < n; i += 1) {
    const act = acts
      ? acts[i]
      : pick([
          ['jump', Math.floor(r() * 3)],
          ['jump', Math.floor(r() * 3)],
          ['click', Math.floor(r() * 3)],
          ['shell'],
          ['from', Math.floor(r() * 3), pick(['agent.next', 'agent.prev'])],
          ['wait', pick([10, 30, 50, 100, 170, 320, 1100])],
          ['wait', pick([10, 30, 50, 100, 170, 320, 1100])],
          ['lag', pick([0, 0, 30, 120])],
          ['close', Math.floor(r() * 3)],
          ['typed', Math.floor(r() * 3), pick(['ab', 'abc', 'a'])],
        ]);
    if (!acts) made.push(act);
    const [what, k, more] = act;
    const p = ps[k];
    if (what === 'lag') world.focusLag = k;
    if (what === 'wait')
      for (let left = k; left > 0; left -= 10) await step(Math.min(10, left));
    // The person acts only once what the app still owes (a pane.focus on its way) has
    // landed: what it owes NOW. (The count is taken before the first step.)
    if (['jump', 'click', 'shell', 'from'].includes(what)) {
      const owed = Math.max(world.focusLag, world.focusLands - world.now);
      for (let j = Math.ceil(owed / 10) + (owed > 0 ? 1 : 0); j > 0; j -= 1)
        await step(10);
    }
    if (what === 'jump' && !p.closed) {
      const at = world.panes().find(x => x.terminal === standIn(p)?.address);
      if (!at) continue;
      acts_();
      world.focus = { pane: at.pane, terminal: at.terminal };
      want = { pane: p.pane, jumped: p };
      tookWhenLeft = null;
    }
    if (what === 'click' && !p.closed) {
      acts_();
      world.focus = { pane: p.pane, terminal: null };
      // (The pane hears the press: keyboard.js `pressed`.)
      p.view.keyboard = { ...p.view.keyboard, pressedAt: world.now };
      want = { pane: p.pane };
      tookWhenLeft = tookAt();
    }
    if (what === 'shell') {
      acts_();
      world.focus = { pane: SHELL.pane, terminal: SHELL.terminal };
      want = { pane: SHELL.pane };
      tookWhenLeft = tookAt();
    }
    if (what === 'from' && !p.closed && world.focus?.pane === p.pane) {
      // A key of his in the pane: agent.next from the stand-in; the app's command
      // goes nowhere here.
      acts_();
      p.agent.keys.from([more]);
      want = { pane: p.pane, jumped: p };
      tookWhenLeft = null;
    }
    if (what === 'typed' && !p.closed) {
      const address = standIn(p)?.address;
      const boxes = ps.map(q => q.view.box);
      if (address)
        for (const q of ps)
          if (!q.closed) q.agent.keys.typed(`${address} 1 ${more}`, q.cx);
      ps.forEach((q, at) => {
        if (q !== p && q.view.box !== boxes[at])
          fails.push(`typed for ${k} landed in another pane's box`);
      });
      p.offered = (p.offered ?? '').length >= more.length ? p.offered : more;
      if (address && p.view.box.length > (p.offered ?? '').length)
        fails.push(
          `typed: the box has more than was offered: ${JSON.stringify(p.view.box)} of ${JSON.stringify(p.offered)}`
        );
    }
    if (
      what === 'close' &&
      !p.closed &&
      ps.filter(x => !x.closed).length > 1 &&
      want?.pane !== p.pane
    ) {
      p.closed = true;
      p.tookAtClose = p.view.took;
      world.closePane(p.pane);
      void p.agent.close(p.cx);
      world.agents.splice(world.agents.indexOf(p.agent), 1);
    }
  }
  // At rest: two seconds of frames with nothing more from the person.
  for (let j = 0; j < 220; j += 1) await step(10);
  for (const c of ranAt.filter(c => c.late && !c.first))
    fails.push(
      `asked again while on its way: a pane.focus asked ${c.lands - c.at} ms before landed after his next act`
    );
  // (The app carried the first command of a coming out after a later one: see above.)
  const overtaken = ranAt.some(c => c.late && c.first);
  if (want && !overtaken) {
    if (world.focus?.pane !== want.pane)
      fails.push(
        `the keyboard is in ${world.focus?.pane?.slice(-2)} and he is in ${want.pane.slice(-2)}`
      );
    if (want.jumped && !want.jumped.closed && want.jumped.view.took < 1)
      fails.push('the pane he jumped to never took the keyboard into its box');
    if (tookWhenLeft)
      tookAt().forEach((t, at) => {
        if (t !== tookWhenLeft[at])
          fails.push(
            `pane ${at + 1} took the keyboard ${t - tookWhenLeft[at]} time(s) after he went elsewhere`
          );
      });
  }
  for (const p of ps)
    if (p.closed && p.view.took !== p.tookAtClose)
      fails.push('a closed pane took the keyboard');
  for (let i = 0; i + 5 < ranAt.length; i += 1) {
    const same = ranAt
      .slice(i)
      .filter(c => c.pane === ranAt[i].pane && c.at - ranAt[i].at < 1000);
    if (same.length > 5) {
      fails.push(
        `more than five pane.focus to one pane in a second (${same.length})`
      );
      break;
    }
  }
  return { fails, acts: made };
}

// One walk: the acts drawn from the seed, or those given. `plant`: a fault of PLANTS
// put into the real class for this walk.
export async function once(seed, acts = null, plant = null) {
  const unplant = plant ? PLANTS[plant]() : null;
  const run = world.run;
  try {
    return await walk(seed, acts);
  } finally {
    world.run = run;
    unplant?.();
  }
}

// The kind of a failure: its words without the numbers.
export const kindOf = fail =>
  fail.replace(/pane \d|in \w\w and he is in \w\w|\d+/g, '…');

// The shortest list of acts that still fails, as far as it gets before `until`.
export async function shrunk(seed, acts, plant, until) {
  let best = acts;
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < best.length; i += 1) {
      if (performance.now() > until) return best;
      const fewer = best.filter((_, j) => j !== i);
      const got = await once(seed, fewer, plant);
      if (got.fails?.length) {
        best = fewer;
        again = true;
        break;
      }
    }
  }
  return best;
}
