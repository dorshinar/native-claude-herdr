import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/a17-news.test.mjs
// 17A1: a pane that fills its tab keeps a turn from Herdr while the person is before it
// (agent.js `say`). He changes tab, or the window loses focus, and the turn ends before
// the pane's next tick could say "working": Herdr never heard of a turn, so it rang for
// nothing, and the pane rang nothing because Herdr rings for it. The end was lost for
// good. Herdr now hears the turn after all at ring time, and then its end: once.
// 17A2: a pane kept out of Herdr's agents that no key or click reached since its copy
// began does not know which pane it is: it took its own zoom for another pane's, and a
// notification "until back" was raised over the pane he sat at (main.js `inView`).
// The real pane with its real Agent, in the fake core's world, fed the real run.
import {
  FRAMES,
  feed,
  frame,
  fresh,
  logged,
  pane,
  rang,
  seconds,
  showTab,
  standIn,
  told,
  world,
} from './stubs/a16-world.mjs';

const asked = FRAMES['frames when the pane asks'];
const says = (p, state) =>
  logged(p.v, p.cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state,
  });
const asks = (p, id, more = {}) => {
  says(p, 'requires_action');
  logged(p.v, p.cx, 'c', {
    type: 'control_request',
    request_id: id,
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      input: { command: 'echo hi' },
      tool_use_id: `toolu_${id}`,
      ...more,
    },
  });
};
const ends = p => {
  logged(p.v, p.cx, 'c', {
    type: 'result',
    subtype: 'success',
    is_error: false,
    duration_ms: 1,
    num_turns: 1,
    result: 'ok',
  });
  says(p, 'idle');
};
// Less than a second of the pane's clock: none of its ticks falls in it.
async function moment(p, ms) {
  p.cx.elapse(ms);
  world.app();
  await world.drain();
}

// A pane that fills its tab, Herdr hearing it, the person before it; past the turn
// that started the run. `p.other`: another tab to go to.
async function zoomed() {
  fresh();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  frame(p);
  await seconds(p, 20, asked);
  feed(p, 441, 461);
  await seconds(p, 3, asked);
  feed(p, 465, 468);
  await seconds(p, 120, asked);
  p.other = world.open(null, 2).tab;
  world.zoomed = p.pane;
  await seconds(p, 5, asked);
  assert.ok(p.v.agent.speaks, 'Herdr hears the pane');
  p.from = standIn(p).heard.length;
  globalThis.__notified = [];
  return p;
}
// …and a turn he started there, ten minutes in: kept from Herdr.
async function watched() {
  const p = await zoomed();
  says(p, 'running');
  await seconds(p, 600, asked);
  assert.deepEqual(
    news(p),
    [],
    'he is before it: Herdr hears nothing of the turn'
  );
  return p;
}
const news = p => told(standIn(p), p.from);
const LEAVES = {
  'changes tab': p => showTab(p.other),
  'leaves the window': () => (world.active = false),
};

for (const [how, leaves] of Object.entries(LEAVES))
  for (const gap of [0, 300, 900, 1100]) {
    test(`17A1: he ${how}, and the turn ends ${gap} ms later: Herdr hears the turn and its end, once`, async () => {
      const p = await watched();
      // (A turn under way is drawn all the time: its last frame is of this moment, and
      // for a second and a half the pane still reads as looked at, main.js `looking`.)
      frame(p);
      leaves(p);
      await moment(p, gap);
      ends(p);
      await seconds(p, 600);
      assert.deepEqual(news(p), ['working', 'idle']);
      assert.deepEqual(
        rang(),
        [],
        "the ring is Herdr's: none of the pane's own beside it"
      );
      assert.ok(p.v.agent.speaks);
    });
  }

test('17A1: he comes back before the turn ends: he saw it end, and nothing is told, then or when he leaves again', async () => {
  const p = await watched();
  showTab(p.other);
  await moment(p, 300);
  showTab(p.tab);
  await moment(p, 300);
  ends(p);
  await seconds(p, 30);
  assert.deepEqual(news(p), []);
  showTab(p.other);
  await seconds(p, 600);
  assert.deepEqual(news(p), []);
  assert.deepEqual(rang(), []);
});

test('17A1: he comes back in the moment between the end and the ring: nothing is told', async () => {
  const p = await watched();
  showTab(p.other);
  await moment(p, 200);
  ends(p);
  await moment(p, 300);
  showTab(p.tab);
  await seconds(p, 30);
  assert.deepEqual(news(p), []);
  showTab(p.other);
  await seconds(p, 600);
  assert.deepEqual(news(p), []);
  assert.deepEqual(rang(), []);
});

test('17A1: the agent has a job of its own out at ring time, and he is back before it can tell: nothing is told, then or when he leaves again', async () => {
  const p = await watched();
  showTab(p.other);
  await moment(p, 200);
  ends(p);
  p.v.agent.busy = true;
  await seconds(p, 3);
  assert.deepEqual(news(p), []);
  showTab(p.tab);
  p.v.agent.busy = false;
  await seconds(p, 30);
  assert.deepEqual(news(p), []);
  showTab(p.other);
  await seconds(p, 600);
  assert.deepEqual(news(p), []);
  assert.deepEqual(rang(), []);
});

test('17A1: …and where he stays away, it is told once the job is back', async () => {
  const p = await watched();
  showTab(p.other);
  await moment(p, 200);
  ends(p);
  p.v.agent.busy = true;
  await seconds(p, 3);
  p.v.agent.busy = false;
  await seconds(p, 600);
  assert.deepEqual(news(p), ['working', 'idle']);
  assert.deepEqual(rang(), []);
});

test('17A1: the turn ends before him, and he leaves afterwards: still nothing', async () => {
  const p = await watched();
  ends(p);
  await seconds(p, 30, asked);
  showTab(p.other);
  await seconds(p, 600);
  assert.deepEqual(news(p), []);
  assert.deepEqual(rang(), []);
});

test('17A1: what was kept from Herdr and ended before him is forgotten at ring time: no later end is told for it (`hid`)', async () => {
  const p = await watched();
  assert.equal(p.v.agent.hid, true);
  ends(p);
  await seconds(p, 30, asked);
  assert.equal(p.v.agent.hid, false);
});

test('17A1: the pane is unzoomed and the turn ends in that second: its tab is shown, and nothing is told', async () => {
  const p = await watched();
  world.zoomed = null;
  await moment(p, 300);
  ends(p);
  await seconds(p, 600);
  assert.deepEqual(news(p), []);
  assert.deepEqual(rang(), []);
});

// (Claude Code's "requires_action" and the card are two lines of the log, and Herdr
// hears "working" between them, as it did: one "blocked" for the card.)
test('17A1: a card in that second, not an end: told once, as a card', async () => {
  const p = await watched();
  showTab(p.other);
  await moment(p, 300);
  asks(p, 'r1');
  await seconds(p, 600);
  assert.deepEqual(news(p), ['working', 'blocked(permission)']);
  assert.deepEqual(rang(), []);
});

test("17A1: a run's agent's card kept from Herdr, taken back in the second after he left: no turn ended, and Herdr hears of none", async () => {
  const p = await zoomed();
  asks(p, 'r2', { agent_id: 'a1' });
  await seconds(p, 60, asked);
  assert.deepEqual(news(p), []);
  showTab(p.other);
  await moment(p, 300);
  logged(p.v, p.cx, 'c', { type: 'control_cancel_request', request_id: 'r2' });
  says(p, 'idle');
  await seconds(p, 600);
  assert.deepEqual(news(p), []);
  assert.deepEqual(rang(), []);
});

// 17A2.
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
const off = () =>
  world.sharedState.set('my-claude.agent', {
    off: true,
    app: '*',
    why: 'test',
    at: 1,
  });
// A pane at rest in the tab the app shows, drawn when it asks to be, no key pressed in
// it; `first` runs before the pane begins (the switch).
async function atRest(first = () => {}) {
  fresh();
  first();
  const p = pane(1, { fixture: 'workflow.jsonl', until: 440 });
  showTab(p.tab);
  frame(p);
  await seconds(p, 20, asked);
  feed(p, 441, 476);
  await seconds(p, 60, asked);
  assert.equal(p.v.p.tab, p.tab, 'the pane knows its tab');
  globalThis.__notified = [];
  return p;
}
const own = p => p.v.agent.paneId ?? p.v.keyboard.paneId ?? null;
// The switch off, and the machine's layout document not to be read: with the switch off
// alone a pane still learns which pane it is, from the document (main.js `whoAmI`).
const offAndUnread = () => {
  off();
  world.before = method => {
    if (method === 'doc.get') throw new Error('the core is away');
  };
};
// A terminal beside the pane in its tab, as the app names its pane.
function terminalBeside(p) {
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
// A second native pane in the tab (Cmd+D), as the app names it.
function nativeBeside(p) {
  world.children(p.tab).push({
    type: 'block',
    id: 'p-two',
    content: { mod: 'my-claude', props: { slot: 'u' } },
  });
  world.changed(world.machine(null), true);
  return 'p-two';
}

test('17A2: `/agent off` and no layout document read, no key in the pane since its copy began, and it fills its tab: he is here, nothing is raised', async () => {
  const p = await atRest(offAndUnread);
  assert.equal(own(p), null, 'the pane does not know which pane it is');
  world.zoomed = p.pane;
  later(p, 'Still running', 60000);
  await seconds(p, 90, asked);
  assert.equal(p.v.inView(), true);
  assert.deepEqual(toasts(), []);
});

test('17A2: …a terminal fills the tab over it: nobody is at the pane, and it is raised when due', async () => {
  const p = await atRest(offAndUnread);
  assert.equal(own(p), null);
  world.zoomed = terminalBeside(p);
  later(p, 'Still running', 60000);
  await seconds(p, 90, asked);
  assert.deepEqual(toasts(), ['Still running']);
});

test('17A2: …two native panes in the tab, one zoomed, and the pane cannot tell which: taken as its own, nothing is raised', async () => {
  const p = await atRest(offAndUnread);
  assert.equal(own(p), null);
  world.zoomed = nativeBeside(p);
  later(p, 'Still running', 60000);
  await seconds(p, 90, asked);
  assert.deepEqual(toasts(), []);
});

test('19A1: `/agent off` alone: the pane knows which it is all the same, by its layout document; two native panes, the other zoomed: raised when due', async () => {
  const p = await atRest(off);
  assert.equal(p.v.agent.paneId, null, 'the test: no Agent holds a pane');
  assert.equal(own(p), p.pane, 'the document said which pane it is');
  assert.equal(p.v.keyboard.sure, true);
  world.zoomed = nativeBeside(p);
  later(p, 'Still running', 60000);
  await seconds(p, 90, asked);
  assert.deepEqual(toasts(), ['Still running']);
});

test('17A2: two native panes, the other zoomed, and the pane knows which it is: raised when due', async () => {
  const p = await atRest();
  assert.equal(own(p), p.pane);
  world.zoomed = nativeBeside(p);
  later(p, 'Still running', 60000);
  await seconds(p, 90, asked);
  assert.deepEqual(toasts(), ['Still running']);
});
