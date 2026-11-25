// tools/test.sh node test/scroll26-walk.test.mjs
// Pass 26, the conversation's window (26B1, 26B2, 26B3, 26B4, 26B5, 26H1, 26H2, 26H9,
// 26P1): nine findings on the same four fields of mod/scroll.js, each found by a
// reviewer's own walk and by none of the suite's. Here: ONE walk of the window
// (test/stubs/scroll26-walk.mjs: a real pane, its rows through the store from a log in
// Claude Code's shapes, a person's oracle that knows nothing of what the window is made
// of), the faults it must find planted in the window as it is now, and each finding by
// hand, as its reviewer ran it.
//   node test/stubs/scroll26-walk.mjs from=1 seeds=100     (more seeds, by hand)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { conversation, drive } from './drive.mjs';
import { call, failed, kids, person, words } from './stubs/fold24.mjs';
import { told, walks } from './stubs/scroll26-walk.mjs';

const { apply } = await import('../mod/store.js');

// -- the walk ---------------------------------------------------------------------------------

for (const at of [1, 17, 33, 49, 65])
  test(`the window's walk, seeds ${at} to ${at + 15}: what he reads stays, every page turns, "Latest" says where the end is, a find's hit is drawn`, async () => {
    const result = await walks(at, 16);
    assert.equal(result.failures.length, 0, told(result));
  });

// A fault planted in mod/scroll.js (the stand-in's PLANTS), in a process of its own: how
// many of sixteen walks flag it, each walked to its end, and by which sentences.
function planted(plant) {
  const out = spawnSync(
    process.execPath,
    [
      '--max-old-space-size=768',
      fileURLToPath(new URL('./stubs/scroll26-walk.mjs', import.meta.url)),
      'from=1',
      'seeds=16',
      'firsts=0',
      'through=1',
    ],
    {
      env: { ...process.env, SCROLL26_PLANT: plant },
      encoding: 'utf8',
      timeout: 60_000,
    }
  );
  assert.equal(out.status, 0, out.stderr);
  const found = JSON.parse(out.stdout);
  return { flagged: found.flagged, kinds: found.kinds };
}

const FAULTS = [
  // [the plant, what it is, flagged of 16 at the least, the sentence that names it]
  ['dead', '26B1: "Show earlier" moves nothing', 15, 'P1e'],
  [
    'rows',
    '25C1, 26B1: a page is turned by rows where the frame counts children',
    13,
    'P2e',
  ],
  [
    'slide',
    '26B2, 26B4: rows that come move the window’s first row',
    15,
    'Tlog',
  ],
  [
    'replace',
    '26B3, 26H1, 26H9: "Show later" replaces the page whole',
    5,
    'P4l',
  ],
  [
    'find',
    '26H1: a find whose row is not among the rows drawn leaves the window where it is',
    13,
    'F',
  ],
  [
    'ctrlo',
    '26H2, 26P1: Ctrl+O leaves the window the end’s last children',
    6,
    'Mlook',
  ],
  [
    'under',
    '26H9: a row that stood under the top edge is brought to the edge',
    15,
    'P6e',
  ],
  ['latest', '"Latest" by the rows left out alone', 16, 'L'],
];

for (const [plant, what, least, by] of FAULTS)
  test(`a planted fault is found: ${what} (${least} of 16 walks at the least, by ${by})`, () => {
    const found = planted(plant);
    assert.ok(
      found.flagged >= least && found.kinds[by] > 0,
      `${found.flagged} of 16: ${JSON.stringify(found.kinds)}`
    );
  });

// -- each finding by hand ---------------------------------------------------------------------

// px from the view's top edge down to a row; null when it is not drawn.
const yOf = (d, id) => {
  const child = d.v.pos.names.indexOf(id);
  return child < 0 ? null : d.area.topOf(child) - d.area.top;
};
const calls = (n, from = 1) =>
  Array.from({ length: n }, (_, i) => call(from + i));

test('26B1: every click on "Show earlier" brings rows, past a run that ends with a call that failed', () => {
  // (/tmp/mc-p26-b p26b-dead: the frame after the first click drew 79 children, the
  // window was held to that count, and every later click made it 80 and drew the same.)
  const d = drive(
    [
      ...conversation(40),
      person(900),
      call(1),
      call(2),
      call(3),
      failed(4),
      ...conversation(79, { every: 7, tag: 't' }),
    ],
    { rowH: 60 }
  );
  let clicks = 0;
  while (d.seen.earlier > 0) {
    const before = kids(d).join(' ');
    d.wheel(200000);
    d.run(300);
    d.click('earlier');
    d.run(300);
    d.draw();
    clicks += 1;
    assert.notEqual(
      kids(d).join(' '),
      before,
      `click ${clicks} on "Show earlier" changed nothing`
    );
    assert.ok(clicks < 20);
  }
  assert.equal(kids(d)[0], 'u0');
  void d.v.close(d.cx);
});

test('26B2: answers that stream while he reads further up push no row out of the page’s top', () => {
  // (p26b-slide: a row that exists before its first word is a child more with no row
  // more: the page's first row left, one for every answer.)
  const d = drive(conversation(100), { rowH: 60 });
  d.wheel(900);
  d.run(300);
  d.draw();
  const first = kids(d)[0];
  const read = d.place();
  const stood = yOf(d, read.id);
  const line = (k, data) =>
    apply(d.state, {
      s: d.state.seq + 1,
      t: 1_700_000_000_000 + d.state.seq,
      k,
      d: data,
    });
  const ev = event =>
    line('c', {
      type: 'stream_event',
      event,
      parent_tool_use_id: null,
      session_id: 'S',
    });
  const tick = () => {
    d.v.changed();
    d.draw();
    d.run(50);
  };
  for (let m = 1; m <= 30; m += 1) {
    const head = {
      model: 'claude-haiku',
      id: `msg_${m}`,
      type: 'message',
      role: 'assistant',
      stop_reason: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    };
    ev({ type: 'message_start', message: { ...head, content: [] } });
    ev({
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' },
    });
    tick();
    ev({
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: `Now step ${m}.` },
    });
    tick();
    line('c', {
      type: 'assistant',
      message: { ...head, content: [{ type: 'text', text: `Now step ${m}.` }] },
      parent_tool_use_id: null,
      session_id: 'S',
      uuid: `a${m}`,
    });
    ev({ type: 'content_block_stop', index: 0 });
    ev({
      type: 'message_delta',
      delta: { stop_reason: 'end_turn' },
      usage: { output_tokens: 5 },
    });
    ev({ type: 'message_stop' });
    tick();
    assert.equal(
      kids(d)[0],
      first,
      `after answer ${m} the page begins at another row`
    );
  }
  d.run(500);
  assert.equal(yOf(d, read.id), stood, 'the row he reads is where it was');
  void d.v.close(d.cx);
});

test('26B3, 26H1, 26H9: "Show later" after a find keeps the rows he reads, where they stand', async () => {
  // (p26b-later, p26f-later: the window's end moved alone: the page was another page
  // whole, 33 rows past the row he had read, with rows on neither page.)
  const d = drive(conversation(300, { words: { 150: 'needle one' } }));
  d.run(2000);
  await d.command('find:needle');
  d.run(1500);
  assert.ok(d.seen.later > 0, 'newer rows are left out');
  d.scroll(-100000);
  d.run(500);
  const read = d.place();
  const stood = yOf(d, read.id);
  const page = kids(d);
  d.click('later');
  d.run(500);
  d.draw();
  const now = kids(d);
  assert.equal(yOf(d, read.id), stood, `${read.id} is where he read it`);
  assert.deepEqual(
    now.slice(0, page.length),
    page,
    'the page is there still, the rows that came under it'
  );
  assert.ok(now.length > page.length);
  void d.v.close(d.cx);
});

test('26H1: finds from the top of a conversation folded to thirteen lines: each hit is drawn, in view', async () => {
  // (/tmp/mc-p26-h p26f-find, as its reviewer left it. Green on the tree as it was:
  // what found 26H1 there is the walk's F, a find whose row is not drawn, 7 of 240
  // walks, and the "Show later" after it, the test above.)
  const d = drive(
    [
      person(1000),
      words(1001),
      person(1002),
      ...calls(100, 1003),
      words(1103),
      person(1104),
      ...calls(130, 1105),
      words(1235),
      person(1236),
      ...calls(8, 1237),
      words(1245),
      person(1246),
      words(1247),
    ],
    { viewH: 500 }
  );
  d.run(300);
  d.v.scrollKey('top', d.cx);
  d.draw();
  d.run(300);
  for (const n of [1040, 1110, 1240]) {
    await d.command(`find:Say ${n}`);
    d.run(400);
    d.draw();
    d.run(300);
    const y = yOf(d, `tool:c${n}`);
    assert.notEqual(y, null, `the row found (tool:c${n}) is drawn`);
    assert.ok(y >= 0 && y < 500, `tool:c${n} stands ${y} px under the view's top`);
  }
  void d.v.close(d.cx);
});

test('26H2: Ctrl+O while he reads further up: the row he reads is on the page, where it was, and after a second Ctrl+O too', () => {
  // (p26f-ctrlo: the window stayed the conversation's last forty children: unfolded,
  // they were other rows, 25 rows past his; a second Ctrl+O left him at the end.)
  const talk = (n, from) =>
    Array.from({ length: n }, (_, i) => [
      person(from + 2 * i),
      words(from + 2 * i + 1),
    ]).flat();
  const d = drive(
    [
      ...talk(30, 1000),
      person(2000),
      ...calls(30, 2001),
      words(2100),
      ...talk(5, 3000),
    ],
    { viewH: 500 }
  );
  d.heights.set(null, 30);
  const settle = () => {
    d.run(300);
    d.draw();
    d.run(300);
  };
  settle();
  d.scroll(2500);
  settle();
  const read = d.place();
  const stood = yOf(d, read.id);
  for (const press of ['Ctrl+O', 'a second Ctrl+O']) {
    d.v.toggleDetails(d.cx);
    d.draw();
    settle();
    assert.equal(yOf(d, read.id), stood, `${press}: ${read.id} is where he read it`);
  }
  void d.v.close(d.cx);
});

test('26P1: Ctrl+O and Ctrl+O again within the same moment: the very next frame is a page, not two lines over "Show earlier"', () => {
  // (/tmp/mc-p26-p doors.mjs: the frame after the second Ctrl+O was the 5 children the
  // window had been held to, for 200 ms.)
  const d = drive(
    [
      ...conversation(30),
      person(1000),
      ...calls(100),
      words(1001),
      person(2000),
      words(2001),
    ],
    { viewH: 500, rowH: 30 }
  );
  d.run(500);
  d.wheel(120);
  d.run(300);
  d.v.toggleDetails(d.cx);
  d.draw();
  d.run(150);
  d.v.toggleDetails(d.cx);
  d.draw();
  const page = kids(d);
  if (d.seen.earlier > 0)
    assert.ok(
      page.length >= 12,
      `${page.length} lines over "Show earlier (${d.seen.earlier} more)": ${page.join(' ')}`
    );
  void d.v.close(d.cx);
});
