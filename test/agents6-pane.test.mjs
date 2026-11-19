// tools/test.sh node test/agents6-pane.test.mjs
// Whether a pane was opened with a slot of its own (5A4): kept on the pane when its copy
// is made (main.js `init`), where its place among Herdr's agents reads it (agent.js). The
// pane starts later, once its kept files were read, and the app's word on props is not
// asked again then. On the real pane, against an app that keeps things (stubs/keeps.mjs).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll } = await import('../mod/agent.js');

const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};

// A pane as the app makes it in a copy of the mod, with `props`; then, before its kept
// files are read and it starts, the app's word on props becomes `later` (another copy's).
async function madeThenStarted(app, props, later) {
  const cx = context();
  cx.started = true;
  const copy = app.copy(props);
  const v = new MyClaude();
  globalThis.__props = props ?? undefined;
  copy.run(() => {
    v.init({}, cx);
    // (One opened without props starts once it was drawn in its tab.)
    if (!props) {
      v.render(cx);
      cx.elapse(120);
    }
  });
  const waited = v.ready === false;
  globalThis.__props = later ?? undefined;
  await app.settled();
  await turns();
  return { v, waited };
}

test('a pane opened with a slot of its own is one when it starts, whatever the app says of props by then; and one opened without stays known by its tab', async () => {
  farSide();
  const app = appKeeps();
  globalThis.__shared = {};
  globalThis.__panes = [{ pane: 'pA', mod: 'my-claude', tab: 'A' }];
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/w',
      tabs: [{ id: 'A', active: true }],
    },
  ];
  const made = [];
  try {
    const own = await madeThenStarted(app, { slot: 'mine', cwd: '/w' }, null);
    made.push(own.v);
    assert.equal(own.waited, true, 'it started after its kept files were read');
    assert.equal(own.v.ready, true);
    assert.equal(own.v.ownSlot, true);
    assert.equal(own.v.agent.ownSlot, true);
    const byTab = await madeThenStarted(app, null, { slot: 'another' });
    made.push(byTab.v);
    assert.equal(byTab.waited, true);
    assert.equal(byTab.v.ready, true);
    assert.equal(byTab.v.ownSlot, false);
    assert.equal(byTab.v.agent.ownSlot, false);
  } finally {
    for (const v of made) v.session?.close();
    forgetAll();
    app.end();
    for (const name of ['__panes', '__spaces', '__shared', '__props'])
      globalThis[name] = undefined;
  }
});
