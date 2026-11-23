// tools/test.sh node test/a21-far.test.mjs
// 21A1: a copy opened with a slot of its own that does not know its tab yet asks the
// layout documents which pane it is (agent.js `whichPanes`, by `docsFor`): first the
// machines the app lists a pane of the mod on. In the list's order, a far machine listed
// ahead of this computer was asked ahead of it: with that link hanging a pane in a tab
// of THIS computer waited the far ask out (20 s each), and with the tab's own pane
// beside it no box had the keyboard for 20 to 40 s after every save. This computer's
// document is asked first among them: its ask needs no link.
// The walk and its rows are the agent lens' probe (`/tmp/p21-agent/src/test/p21-far.test.mjs`).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { scene, world } from './stubs/a18-both.mjs';

const { elsewhere, keyboardAt } = await import('./stubs/focus.mjs');
const { context } = await import('./stubs/pane.mjs');
const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll } = await import('../mod/agent.js');
const { bornAnew } = await import('../mod/newpane.js');

let before = null;
after(() => {
  before?.end();
  delete world.panes;
});

function copyFor(p) {
  const cx = context();
  const v = new MyClaude();
  world.paneProps = p.props ?? null;
  Object.assign(p, { v, cx, set: false });
  v.init({}, cx);
  world.paneProps = null;
}

// R { slot } in a tab of this computer (beside the tab's own pane P1 where `twoNative`),
// its Claude on `claude` (null: here); `listed`: far machines the app lists a native
// pane on, each in a tab of its own; `farFirst`: the app's list has those panes ahead of
// this computer's; `away`: the app says those machines' layouts are "unavailable"; a far
// core, asked, answers as `how` says: 'hang' (the call ends after its 20 s), 'no' (it
// throws at once), or after that many ms. He is in R (`frontFar`: in the far tab at the
// save, back in R a second later), the mod's files are saved.
// → when R knew its pane and when its box had the keyboard (ms after the save), and
//   how often a far machine was asked for its layout document until it knew. (Only
//   that document: where the far core answers, the Agent of the copy before the save
//   is still at its own work for the far pane, and asks for the switch there.)
async function walk({
  how,
  twoNative,
  agentOff,
  listed,
  farFirst,
  away,
  claude,
  frontFar,
}) {
  before?.end();
  delete world.panes;
  const w = (before = scene({ frames: 0 }));
  if (agentOff)
    world.sharedState.set('my-claude.agent', {
      off: true,
      app: '*',
      why: 'test',
      at: 1,
    });
  let n = 40;
  const farTabs = listed.map(name =>
    world.open(name, (n += 1), {
      props: { slot: `s-${name}`, cwd: '/w', machine: name },
    })
  );
  if (!listed.length) world.machine('far'); // known to the app, no tabs of its own
  const inList = Object.getPrototypeOf(world).panes.bind(world);
  const isFar = x => farTabs.some(t => t.tab === x.tab);
  if (farFirst)
    world.panes = () => {
      const all = inList();
      return [...all.filter(isFar), ...all.filter(x => !isFar(x))];
    };
  const inner = world.exec;
  const dueFar = [];
  let farAsks = 0;
  world.exec = (command, args, options) => {
    const isCore = command === 'sh' && String(args[1]).includes('hc connect');
    if (!isCore || !/"on":"[^"]+"/.test(String(args[3])))
      return inner(command, args, options);
    if (/"method":"doc.get","params":\{"name":"herdr-app"/.test(String(args[3]))) farAsks += 1;
    if (how === 'no') return Promise.reject(new Error('unreachable'));
    return new Promise((resolve, reject) => {
      dueFar.push({
        at: w.held.now + (how === 'hang' ? 20000 : how),
        f: () =>
          how === 'hang'
            ? reject(new Error('timed out'))
            : inner(command, args, options).then(resolve, reject),
      });
    });
  };
  const open = () => w.P.filter(p => p.gone === null);
  const whose = () => {
    const at = keyboardAt();
    const p = open().find(p => p.v?.composer && p.v.composer.input === at);
    return p?.name ?? 'nothing';
  };
  const goes = async ms => {
    for (let left = ms; left > 0; left -= 10) {
      await w.run(10);
      for (let i = dueFar.length - 1; i >= 0; i -= 1)
        if (dueFar[i].at <= w.held.now) dueFar.splice(i, 1)[0].f();
      const shown = new Set(world.panes().map(x => x.pane));
      if ((w.held.now - w.T0) % 50 === 0)
        for (const p of open().filter(p => p.v && shown.has(p.id)))
          p.cx.frame(p.v);
      await world.drain();
    }
  };
  if (twoNative) {
    w.native(null, 'P1');
    await goes(3000);
  }
  const R = w.native(
    { slot: 'ra', cwd: '/w', ...(claude ? { machine: claude } : {}) },
    'R'
  );
  await goes(4000);
  w.focus(R.id);
  R.v.composer.focus();
  await goes(500);
  for (const p of open()) {
    p.v?.session?.close();
    p.v?.keyboard.close();
    p.v?.care?.close();
  }
  forgetAll();
  bornAnew();
  elsewhere();
  // (Its panes stay listed, as the app last read them: the fake app's too.)
  if (away) for (const name of listed) world.away(name, true);
  if (frontFar)
    world.focus = {
      pane: farTabs[0].pane,
      terminal: null,
      tab: farTabs[0].tab,
    };
  for (const p of open()) p.v = null;
  farAsks = 0;
  open().forEach(copyFor);
  const t0 = w.held.now;
  let tookAt = null;
  let knewAt = null;
  let farUntil = null;
  for (let t = 0; t < 70000 && tookAt === null; t += 10) {
    await goes(10);
    if (frontFar && t === 1000) w.focus(R.id);
    if (knewAt === null && R.v.keyboard.paneId) {
      knewAt = w.held.now - t0;
      farUntil = farAsks;
    }
    if (whose() === 'R') tookAt = w.held.now - t0;
  }
  return {
    knewAt,
    tookAt,
    farUntil,
    name: R.v.keyboard.paneId === R.id,
    sure: R.v.keyboard.sure,
  };
}

const cells = [
  {
    label:
      'no pane listed far off, Claude far off, its link hangs (a20’s cell)',
    listed: [],
    claude: 'far',
    how: 'hang',
  },
  {
    label:
      'a far pane listed behind this computer’s, Claude far off, the link hangs',
    listed: ['far'],
    claude: 'far',
    how: 'hang',
  },
  {
    label: 'a far pane listed FIRST, Claude far off, the link hangs',
    listed: ['far'],
    farFirst: true,
    claude: 'far',
    how: 'hang',
  },
  {
    label: 'a far pane listed FIRST, Claude here, the link hangs',
    listed: ['far'],
    farFirst: true,
    claude: null,
    how: 'hang',
  },
  {
    label: 'a far pane listed FIRST, Claude here, the far core says no',
    listed: ['far'],
    farFirst: true,
    claude: null,
    how: 'no',
  },
  {
    label:
      'a far pane listed FIRST, Claude here, the far core answers in 1500 ms',
    listed: ['far'],
    farFirst: true,
    claude: null,
    how: 1500,
  },
  {
    label: 'two far machines’ panes listed FIRST, Claude here, both links hang',
    listed: ['far', 'far2'],
    farFirst: true,
    claude: null,
    how: 'hang',
  },
  {
    label:
      'two far machines’ panes listed FIRST and the app says both are away, Claude here, both links hang',
    listed: ['far', 'far2'],
    farFirst: true,
    away: true,
    claude: null,
    how: 'hang',
  },
  {
    label:
      'a far pane listed behind this computer’s, Claude here, the link hangs',
    listed: ['far'],
    claude: null,
    how: 'hang',
  },
  {
    label:
      'a far pane listed behind this computer’s and in front at the save, Claude here, the link hangs',
    listed: ['far'],
    claude: null,
    how: 'hang',
    frontFar: true,
  },
];
for (const cell of cells)
  for (const twoNative of [false, true])
    for (const agentOff of [true, false])
      test(`21A1: ${twoNative ? 'P1 + R' : 'R alone'} in a tab of this computer, ${cell.label}, Agent ${agentOff ? 'off' : 'on'}: after a save R knows its pane by this computer's document and has the keyboard, no far machine asked for it`, async () => {
        const got = await walk({ ...cell, twoNative, agentOff });
        assert.deepEqual(
          [got.name, got.sure, got.farUntil],
          [true, true, 0],
          JSON.stringify(got)
        );
        assert.ok(
          got.knewAt >= 40 && got.knewAt <= 90,
          `knew its pane at ${got.knewAt} ms`
        );
        // (In front of the far tab he is back in R a second after the save.)
        const from = cell.frontFar ? 1000 : 0;
        assert.ok(
          got.tookAt >= from && got.tookAt <= from + 250,
          `had the keyboard at ${got.tookAt} ms`
        );
      });
