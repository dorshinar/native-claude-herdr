// tools/test.sh node test/a20-far.test.mjs
// 20A1: a copy opened with a slot of its own that does not know its tab yet asks the
// layout documents which pane it is (agent.js `whichPanes`, by `docsFor`). Its pane's
// document is its TAB's machine's, and it asked Claude's machine's first: a pane in a
// tab of this computer whose Claude runs far off ({ slot, cwd, machine }) had the
// keyboard only after the far core's answer, and with that link hanging and a second
// native pane in the tab no box had it for 20 s. The app's list names every native pane
// with its machine: those machines' documents are asked first.
// The walk is the agent lens' probe (`/tmp/p20-agent/src/test/p20-far.test.mjs`).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { scene, world } from './stubs/a18-both.mjs';

const { elsewhere, keyboardAt } = await import('./stubs/focus.mjs');
const { context } = await import('./stubs/pane.mjs');
const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll } = await import('../mod/agent.js');
const { bornAnew } = await import('../mod/newpane.js');

let before = null;
after(() => before?.end());

function copyFor(p) {
  const cx = context();
  const v = new MyClaude();
  world.paneProps = p.props ?? null;
  Object.assign(p, { v, cx, set: false });
  v.init({}, cx);
  world.paneProps = null;
}

// R { slot, machine: far } in a tab of this computer (beside the tab's own pane P1
// where `twoNative`); he is in R, the mod's files are saved. The far machine's core
// answers `farMs` after it was asked (Infinity: never, the call ends after its 20 s).
// → when R knew its pane and when its box had the keyboard (ms after the save), and
//   how often the far machine was asked until then.
async function walk({ farMs, twoNative, agentOff }) {
  before?.end();
  const w = (before = scene({ frames: 0 }));
  if (agentOff)
    world.sharedState.set('my-claude.agent', {
      off: true,
      app: '*',
      why: 'test',
      at: 1,
    });
  world.machine('far'); // known to the app, no tabs of its own
  const inner = world.exec;
  const dueFar = [];
  let farAsks = 0;
  world.exec = (command, args, options) => {
    const isCore = command === 'sh' && String(args[1]).includes('hc connect');
    if (isCore && /"on":"far"/.test(String(args[3]))) {
      farAsks += 1;
      return new Promise((resolve, reject) => {
        const ms = Number.isFinite(farMs) ? farMs : 20000;
        dueFar.push({
          at: w.held.now + ms,
          f: () =>
            Number.isFinite(farMs)
              ? inner(command, args, options).then(resolve, reject)
              : reject(new Error('timed out')),
        });
      });
    }
    return inner(command, args, options);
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
      const listed = new Set(world.panes().map(x => x.pane));
      if ((w.held.now - w.T0) % 50 === 0)
        for (const p of open().filter(p => p.v && listed.has(p.id)))
          p.cx.frame(p.v);
      await world.drain();
    }
  };
  if (twoNative) {
    w.native(null, 'P1');
    await goes(3000);
  }
  const R = w.native({ slot: 'ra', cwd: '/w', machine: 'far' }, 'R');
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
  for (const p of open()) p.v = null;
  farAsks = 0;
  open().forEach(copyFor);
  const t0 = w.held.now;
  let tookAt = null;
  let knewAt = null;
  let farUntil = null;
  for (let t = 0; t < 30000 && tookAt === null; t += 10) {
    await goes(10);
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

for (const agentOff of [true, false])
  for (const twoNative of [false, true])
    for (const farMs of [30, 300, 1500, Infinity]) {
      test(`20A1: ${twoNative ? 'P1 + R' : 'R alone'}, R { machine: far } in a tab of this computer, the far core answers in ${farMs} ms, Agent ${agentOff ? 'off' : 'on'}: after a save R knows its pane by this computer's document and has the keyboard, the far machine not asked for it`, async () => {
        const got = await walk({ farMs, twoNative, agentOff });
        assert.deepEqual(
          [got.name, got.sure, got.farUntil],
          [true, true, 0],
          JSON.stringify(got)
        );
        assert.ok(got.knewAt <= 150, `knew its pane at ${got.knewAt} ms`);
        assert.ok(got.tookAt <= 250, `had the keyboard at ${got.tookAt} ms`);
      });
    }
