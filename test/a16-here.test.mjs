import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/a16-here.test.mjs
// 16A1's question, asked of the other things that go by main.js `looking` (a frame of
// the pane a moment ago): one had the same hole. A notification for later that is meant
// for a person who is away ("until back": dropped when he is here as it comes due, or
// came back before) took a pane that rests in view, which has no frames, for one nobody
// is at, and was raised over the pane he sat at. "Here" is also the app's word: its
// window is in front, it shows the pane's tab, and no other pane fills that tab.
// The real pane with its real Agent, in the fake core's world.
import {
  FRAMES,
  feed,
  frame,
  fresh,
  logged,
  pane,
  seconds,
  showTab,
  world,
} from './stubs/a16-world.mjs';

const asked = FRAMES['frames when the pane asks'];
const toasts = () =>
  globalThis.__notified
    .filter(([what]) => what === 'notify')
    .map(([, toast]) => toast.body);
const later = (p, text, ms) =>
  logged(p.v, p.cx, 'c', {
    type: 'system',
    subtype: 'ui_notify',
    plugin: 'x',
    text,
    delay_ms: ms,
    until_back: true,
  });

// A pane at rest in the tab the app shows, drawn when it asks to be.
async function atRest() {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  frame(p);
  await seconds(p, 20, asked);
  feed(p, 441, 476);
  await seconds(p, 60, asked);
  assert.equal(p.v.agent.paneId, p.pane, 'the pane knows which it is');
  assert.equal(p.v.p.tab, p.tab, 'and its tab');
  globalThis.__notified = [];
  return p;
}
// A terminal beside the pane in its tab, as the app names its pane.
function beside(p) {
  world.terms.set('t77', {
    address: 't77',
    machine: null,
    state: 'live',
    labels: {},
    heard: [],
  });
  world
    .children(p.tab)
    .push({ type: 'block', id: 'p-shell', content: { terminal: 't77' } });
  world.changed(world.machine(null), true);
  return 'p-shell';
}

test('a notification "until back" for a pane that rests in view: he is here when it comes due, and it is dropped', async () => {
  const p = await atRest();
  later(p, 'Still running', 60000);
  await seconds(p, 55, asked);
  assert.equal(p.v.looking(), false, 'no frame of the pane for a while');
  assert.equal(p.v.held.length, 1, 'kept until then: he may leave');
  await seconds(p, 35, asked);
  assert.deepEqual(toasts(), []);
  assert.equal(p.v.held.length, 0);
});

for (const [where, away] of [
  ['another tab is shown', p => showTab(world.open(null, 2).tab)],
  ['the window is not in front', () => (world.active = false)],
  ['another pane fills its tab', p => (world.zoomed = beside(p))],
]) {
  test(`…and where ${where}: nobody is at the pane, and it is raised when due`, async () => {
    const p = await atRest();
    away(p);
    later(p, 'Still running', 60000);
    await seconds(p, 90);
    assert.deepEqual(toasts(), ['Still running']);
  });
}

test('…the pane itself fills its tab: he is here', async () => {
  const p = await atRest();
  beside(p);
  world.zoomed = p.pane;
  later(p, 'Still running', 60000);
  await seconds(p, 90, asked);
  assert.deepEqual(toasts(), []);
});

test('…he was away and came back to the tab before it was due, to a pane that draws nothing: dropped, though he is away again by then', async () => {
  const p = await atRest();
  const other = world.open(null, 2).tab;
  showTab(other);
  later(p, 'Still running', 60000);
  await seconds(p, 10);
  assert.equal(p.v.held.length, 1);
  showTab(p.tab);
  await seconds(p, 2);
  assert.equal(p.v.held.length, 0, 'dropped at once');
  showTab(other);
  await seconds(p, 90);
  assert.deepEqual(toasts(), []);
});
