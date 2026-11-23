// tools/test.sh node test/pane19-tab.test.mjs
// 19A2: a tab whose record is gone from the shared state goes by what the stand-in of
// the tab's pane says (main.js `standsFor`). A pane a split key made beside the tab's
// pane has a stand-in too, and its conversation's name is of the same make (`madeUp`):
// the tab's pane took the oldest such stand-in of its tab, opened the split pane's
// conversation, and kept it for the tab. Which panes of a tab go by the tab, the layout
// document says (agentabsent.js `ownPanes`: a block without a slot and without `new`):
// only what stands for one of those is taken, and where the tab has more than one
// native pane the pane waits for the document before it begins.
// The scene is the agent lens' probe (`/tmp/p19-agent/src/test/p19-tab.test.mjs`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { tabRecord } = await import('../mod/kept.js');
const { forgetAll } = await import('../mod/agent.js');
const { madeUp } = await import('../mod/newpane.js');

const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
const standIn = (address, pane, slot, created) => ({
  address,
  state: 'live',
  created_ms: created,
  labels: { 'my-claude.agent': pane, 'my-claude.slot': slot },
});
const block = (id, props) => ({
  type: 'block',
  id,
  content: { mod: 'my-claude', ...(props ? { props } : {}) },
});
const TABS = 'p0000000000a1'; // the tab's own conversation
const SPLIT = madeUp(); // the split pane's, as newpane.js names it
const MADE_UP = /^p[0-9a-f]{12}$/;

// A tab B nothing is kept of, with those blocks and those stand-ins, and a copy made
// for its pane pB, opened without props. `doc`: what herdr-core answers for the layout
// document: 'read' (after `readMs`), 'away' (it says no; with `awayMs`, for that long,
// and then it is read), 'deaf' (it never answers).
// → { v, looks(n): n frames of the pane, each with the look that follows it, asks: how
//   often the document was asked for, end() }
function tabB(
  blocks,
  standIns,
  { doc = 'read', readMs = 0, awayMs = Infinity } = {}
) {
  farSide();
  const app = appKeeps();
  const st = { asks: 0, at: [] };
  const t0 = held.now;
  globalThis.__spaces = [
    { id: 'sp', active: true, folder: '/w', tabs: [{ id: 'B', active: true }] },
  ];
  globalThis.__panes = blocks.map(b => ({
    pane: b.id,
    mod: 'my-claude',
    tab: 'B',
  }));
  globalThis.__shared = {};
  globalThis.__terminals = standIns;
  globalThis.__props = undefined;
  const far = globalThis.__exec;
  const due = [];
  globalThis.__exec = (program, args, options) => {
    if (program !== 'sh' || !String(args[1]).includes('hc connect'))
      return far(program, args, options);
    const { method, params } = JSON.parse(args[3]);
    assert.deepEqual(
      [method, params.name, params.on ?? null],
      ['doc.get', 'herdr-app', null]
    );
    // (Until the pane has started: from then on it asks which pane it is itself.)
    if (!st.v.ready) {
      st.asks += 1;
      st.at.push(held.now - t0);
    }
    const said = reply => ({
      code: 0,
      stdout: `${JSON.stringify(reply)}\n`,
      stderr: '',
    });
    if (doc === 'deaf') return new Promise(() => {});
    if (doc === 'away' && held.now - t0 < awayMs)
      return Promise.resolve(
        said({
          error: { message: 'the core is away', data: { kind: 'unavailable' } },
        })
      );
    const value = {
      spaces: [
        {
          id: 'sp',
          tabs: [{ id: 'B', root: { type: 'row', id: 'B', children: blocks } }],
        },
      ],
    };
    return new Promise(resolve =>
      due.push({
        at: held.now + readMs,
        f: () => resolve(said({ result: { value, version: 1 } })),
      })
    );
  };
  const copy = app.copy(null);
  const cx = context();
  cx.started = true;
  const v = new MyClaude();
  copy.run(() => v.init({}, cx));
  const happens = () => {
    for (const x of due.splice(0)) x.at <= held.now ? x.f() : due.push(x);
  };
  // A frame, and the look 120 ms after it; what was awaited meanwhile.
  st.looks = async (n = 1) => {
    for (let i = 0; i < n && !v.began; i += 1) {
      copy.run(() => {
        v.render(cx);
        cx.elapse(120);
      });
      happens();
      await turns();
    }
    await app.settled();
    await turns();
  };
  st.v = v;
  st.end = () => {
    v.session?.close();
    v.keyboard.close();
    v.care?.close();
    forgetAll();
    app.restart();
    app.end();
    globalThis.__exec = far;
    for (const name of ['__spaces', '__panes', '__shared', '__terminals'])
      globalThis[name] = undefined;
  };
  return st;
}
const both = [block('pB'), block('pS', { slot: SPLIT, cwd: '/w', from: 'pX' })];

test('19A2: the test itself: a split pane is named as a tab’s first conversation is', () => {
  assert.match(SPLIT, MADE_UP);
  assert.match(TABS, MADE_UP);
});

for (const [what, standIns, opens] of [
  [
    'the tab’s pane has the older stand-in',
    [standIn('t3', 'pB', TABS, 3), standIn('t5', 'pS', SPLIT, 5)],
    TABS,
  ],
  [
    'the split pane has the older stand-in (the tab’s pane had its own made anew)',
    [standIn('t9', 'pB', TABS, 9), standIn('t5', 'pS', SPLIT, 5)],
    TABS,
  ],
  [
    'the tab’s pane has none (ended; `/agent off` and on; its machine started anew)',
    [standIn('t5', 'pS', SPLIT, 5)],
    null,
  ],
])
  test(`19A2: a split pane beside the tab’s pane, the tab’s record gone, ${what}: the tab’s pane opens ${opens ? 'its own conversation' : 'a new one'}, never the split pane’s`, async () => {
    const st = tabB(both, standIns);
    try {
      await st.looks(4);
      const { v } = st;
      assert.equal(v.began, true, 'the pane began');
      assert.notEqual(v.slot, SPLIT, 'not the split pane’s conversation');
      if (opens) assert.equal(v.slot, opens);
      else assert.match(v.slot, MADE_UP);
      assert.equal(tabRecord('B')?.slot, v.slot, 'kept for the tab');
      assert.equal(st.asks, 1, 'the document was asked for once');
    } finally {
      st.end();
    }
  });

test('19A2: the pane begins nothing until the document has said which panes are the tab’s own, and by the first look after that', async () => {
  const st = tabB(
    both,
    [standIn('t9', 'pB', TABS, 9), standIn('t5', 'pS', SPLIT, 5)],
    { readMs: 300 }
  );
  try {
    await st.looks(2);
    assert.deepEqual(
      [st.v.began, st.v.marks.held, tabRecord('B')],
      [false, 'early', null]
    );
    await st.looks(3);
    assert.deepEqual([st.v.began, st.v.slot, st.asks], [true, TABS, 1]);
  } finally {
    st.end();
  }
});

for (const doc of ['away', 'deaf'])
  test(`19A2: two native panes in the tab and a document that cannot be read (${doc === 'away' ? 'herdr-core says no' : 'no answer'}): the pane waits five seconds for it, then makes up a conversation; it never takes one that may be the split pane’s`, async () => {
    const st = tabB(
      both,
      [standIn('t9', 'pB', TABS, 9), standIn('t5', 'pS', SPLIT, 5)],
      { doc }
    );
    try {
      await st.looks(30);
      assert.equal(st.v.began, false, 'not within its first seconds');
      await st.looks(30);
      assert.equal(st.v.began, true);
      assert.match(st.v.slot, MADE_UP);
      assert.equal([TABS, SPLIT].includes(st.v.slot), false);
      // 20C2: asked again while it says no, further apart each time, not at every
      // look (42 asks, a process each). 21A2: a second apart at most, so the last
      // ask falls in the last second before the pane gives up: at the first look
      // that is 250, 750, 1750, 2750, 3750 and 4750 ms after the first ask.
      const first = st.at[0];
      assert.deepEqual(
        st.at.map(at => at - first),
        doc === 'deaf' ? [0] : [0, 360, 840, 1800, 2760, 3840, 4800]
      );
    } finally {
      st.end();
    }
  });

test('20C2: herdr-core says no for the pane’s first half second: the document is asked again and read within the next, and the pane opens its own conversation', async () => {
  const st = tabB(
    both,
    [standIn('t9', 'pB', TABS, 9), standIn('t5', 'pS', SPLIT, 5)],
    { doc: 'away', awayMs: 500 }
  );
  try {
    await st.looks(4);
    assert.deepEqual([st.v.began, st.asks], [false, 2]);
    await st.looks(6);
    assert.deepEqual([st.v.began, st.v.slot, st.asks], [true, TABS, 3]);
    assert.ok(st.at[2] < 1200, `read ${st.at[2]} ms into the pane's life`);
  } finally {
    st.end();
  }
});

// 21A2: the asks came 250, 750, 1750 and 3750 ms after the first, and the pane waits
// five seconds: a core that came back between the last ask and the fifth second was not
// asked again, and the tab's pane made up a NEW conversation and kept it for the tab.
for (const awayMs of [1000, 2000, 3700, 4000, 4500, 4800, 6000])
  test(`21A2: herdr-core says no for the pane’s first ${awayMs / 1000} s: ${awayMs < 5000 ? 'it is asked within the next second, and the pane opens its own conversation' : 'the pane makes up a conversation at its fifth second, as before'}`, async () => {
    const st = tabB(
      both,
      [standIn('t9', 'pB', TABS, 9), standIn('t5', 'pS', SPLIT, 5)],
      { doc: 'away', awayMs }
    );
    const t0 = held.now;
    try {
      let beganAt = null;
      for (let i = 0; i < 70 && beganAt === null; i += 1) {
        await st.looks(1);
        if (st.v.began) beganAt = held.now - t0;
      }
      assert.equal(tabRecord('B')?.slot, st.v.slot, 'kept for the tab');
      if (awayMs >= 5000) {
        assert.match(st.v.slot, MADE_UP);
        assert.equal([TABS, SPLIT].includes(st.v.slot), false);
        assert.ok(beganAt >= 5000 && beganAt <= 5240, `began at ${beganAt} ms`);
        return;
      }
      assert.equal(st.v.slot, TABS);
      // (A second to the next ask, a look to the ask and a look to the beginning.)
      assert.ok(
        beganAt > awayMs && beganAt <= awayMs + 1240,
        `began at ${beganAt} ms: ${beganAt - awayMs} ms after the core was back`
      );
    } finally {
      st.end();
    }
  });

test('19A2: the tab’s only native pane, its record gone: what its stand-in says, at its first look and with no document, as before', async () => {
  const st = tabB([block('pB')], [standIn('t3', 'pB', TABS, 3)], {
    doc: 'away',
  });
  try {
    await st.looks(1);
    assert.deepEqual(
      [st.v.began, st.v.slot, tabRecord('B')?.slot, st.asks],
      [true, TABS, TABS, 0]
    );
  } finally {
    st.end();
  }
});

test('19A2: two panes opened without props in the tab: both go by the tab, and the older stand-in of the two is taken', async () => {
  const other = 'p0000000000b2';
  const st = tabB(
    [block('pB'), block('pC'), block('pS', { slot: SPLIT })],
    [
      standIn('t9', 'pB', TABS, 9),
      standIn('t7', 'pC', other, 7),
      standIn('t5', 'pS', SPLIT, 5),
    ]
  );
  try {
    await st.looks(4);
    assert.deepEqual([st.v.began, st.v.slot], [true, other]);
  } finally {
    st.end();
  }
});

test('19A2: a pane made with `new` is none of the tab’s own either: what stands for one is not taken', async () => {
  const st = tabB(
    [block('pB'), block('pN', { new: true })],
    [standIn('t5', 'pN', SPLIT, 5), standIn('t9', 'pB', TABS, 9)]
  );
  try {
    await st.looks(4);
    assert.deepEqual([st.v.began, st.v.slot], [true, TABS]);
  } finally {
    st.end();
  }
});
