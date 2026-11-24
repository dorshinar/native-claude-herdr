// node --test test/
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  FEED,
  SCRIPT,
  atItsEnd,
  bare,
  belongsFirst,
  isFirst,
  isPaneId,
  linesFor,
  machineOf,
  modPanes,
  named,
  orphans,
  paneAt,
  placeOf,
  terminalsOf,
  traded,
  withStandIn,
  withoutBlock,
} from '../mod/standin.js';

const MOD = 'my-claude';
// Ids as the app makes them (seen in a sandbox on Herdr 0.1.21): a letter or two and 32 hex.
const hex = n => n.toString(16).padStart(2, '0').repeat(16);
const SP = [`sp${hex(1)}`, `sp${hex(2)}`];
const TB = [`tb${hex(1)}`, `tb${hex(2)}`, `tb${hex(3)}`];
const P = [1, 2, 3, 4, 5, 6].map(n => `p${hex(n)}`);
const NEW = `p${hex(0xee)}`;

// A machine's layout document, copied in its shapes from real ones: a tab's root is a row
// with the tab's own id, a split is a row or column inside it, a block shows a terminal
// or a mod. Fields this code never reads (`color`, `keep`, `more`) stand for whatever
// else a document may carry: they must come through a write untouched.
const doc = () => ({
  more: { of: ['the', 'document'] },
  spaces: [
    {
      id: SP[0],
      name: 'agents',
      folder: '/tmp/mc-agents',
      color: 'ansi6',
      tabs: [
        {
          id: TB[0],
          name: '',
          root: {
            children: [
              { content: { terminal: 't1' }, id: P[0], type: 'block' },
            ],
            id: TB[0],
            type: 'row',
          },
        },
        {
          id: TB[1],
          name: 'claude',
          keep: [1, { two: null }],
          root: {
            children: [
              {
                content: {
                  mod: MOD,
                  props: {
                    cwd: '/tmp/mc-agents',
                    opts: { model: 'haiku' },
                    slot: 'a',
                  },
                },
                id: P[1],
                size: { weight: 0.5 },
                type: 'block',
              },
              {
                children: [
                  { content: { terminal: 't1k' }, id: P[2], type: 'block' },
                  {
                    content: { mod: MOD },
                    id: P[3],
                    type: 'block',
                    hidden: false,
                  },
                ],
                id: `s${hex(9)}`,
                size: { weight: 0.5 },
                type: 'column',
              },
            ],
            id: TB[1],
            type: 'row',
          },
        },
      ],
    },
    {
      id: SP[1],
      name: 'farspace',
      folder: '/tmp/mc-agents',
      tabs: [
        {
          id: TB[2],
          name: '',
          root: {
            children: [{ content: { mod: MOD }, id: P[4], type: 'block' }],
            id: TB[2],
            type: 'row',
          },
        },
      ],
    },
  ],
});
const tabOf = (d, id) => d.spaces.flatMap(s => s.tabs).find(t => t.id === id);

test('names of another machine, as the app and that machine write them', () => {
  // What the app showed for a space on machine "far" and what that machine's document held.
  const seen = [
    [
      'far/sp0a0b215d9a2f3a534e39efd478335a8a',
      'sp0a0b215d9a2f3a534e39efd478335a8a',
    ],
    [
      'far/tb0fab996221d3aa09ee0db9816d2d6a77',
      'tb0fab996221d3aa09ee0db9816d2d6a77',
    ],
    [
      'far/pe5fa6c9bc1f8a678646e64788f9f8b42',
      'pe5fa6c9bc1f8a678646e64788f9f8b42',
    ],
    ['far/t3', 't3'],
    ['far/t10', 't10'],
  ];
  for (const [app, own] of seen) {
    assert.equal(bare(app), own);
    assert.equal(machineOf(app), 'far');
    assert.equal(named('far', own), app);
    assert.equal(
      named('far', app),
      app,
      'a name already the app’s stays as it is'
    );
  }
  // This machine's are bare everywhere (addresses are "t" and letters or digits).
  for (const own of [
    't1',
    't19',
    't1b',
    't1g',
    'pc01a09001f0863151bfe7ca3870ca04a',
  ]) {
    assert.equal(bare(own), own);
    assert.equal(machineOf(own), null);
    assert.equal(named(null, own), own);
  }
  // `hc run --on far` answers "far/t5"; the document on far wants "t5".
  assert.equal(bare('far/t5'), 't5');
  assert.equal(bare(null), '');
  assert.equal(machineOf(undefined), null);
});

test('the mod’s panes of a document, in its order, each with its space, its tab and the props it was opened with; one of them by its id', () => {
  const opened = {
    cwd: '/tmp/mc-agents',
    opts: { model: 'haiku' },
    slot: 'a',
  };
  assert.deepEqual(
    [...modPanes(doc(), MOD)],
    [
      { space: SP[0], tab: TB[1], pane: P[1], props: opened },
      { space: SP[0], tab: TB[1], pane: P[3], props: {} },
      { space: SP[1], tab: TB[2], pane: P[4], props: {} },
    ]
  );
  assert.deepEqual([...modPanes(doc(), 'another-mod')], []);
  assert.deepEqual([...modPanes({}, MOD)], []);
  assert.deepEqual([...modPanes(null, MOD)], []);
  assert.deepEqual([...modPanes({ spaces: [{ tabs: 'x' }, null] }, MOD)], []);
  assert.deepEqual(paneAt(doc(), MOD, P[3]), {
    space: SP[0],
    tab: TB[1],
    pane: P[3],
    props: {},
  });
  // The app names a pane of another machine with the machine in front.
  assert.equal(paneAt(doc(), MOD, `far/${P[4]}`).tab, TB[2]);
  assert.equal(paneAt(doc(), MOD, P[0]), null, 'a terminal’s block');
  assert.equal(paneAt(doc(), MOD, `p${'0'.repeat(32)}`), null);
  assert.equal(paneAt(null, MOD, P[1]), null);
});

test('a stand-in is one block more in one tab, and nothing else in the document moves', () => {
  for (const tab of TB) {
    for (const asked of [tab, `far/${tab}`]) {
      const before = doc();
      const after = withStandIn(before, asked, 't9', NEW);
      assert.deepEqual(before, doc(), 'the document given is not changed');
      // Every field of the document, every other space and every other tab: as they were.
      assert.deepEqual(Object.keys(after), Object.keys(before));
      assert.deepEqual(after.more, before.more);
      assert.equal(after.spaces.length, before.spaces.length);
      after.spaces.forEach((space, s) => {
        const was = before.spaces[s];
        assert.deepEqual({ ...space, tabs: null }, { ...was, tabs: null });
        assert.equal(space.tabs.length, was.tabs.length);
        space.tabs.forEach((t, i) => {
          if (t.id !== tab) return assert.deepEqual(t, was.tabs[i]);
          // The tab itself: its own fields and its root's, and every child it had.
          assert.deepEqual(
            { ...t, root: null },
            { ...was.tabs[i], root: null }
          );
          assert.deepEqual(
            { ...t.root, children: null },
            { ...was.tabs[i].root, children: null }
          );
          assert.deepEqual(
            t.root.children.slice(0, -1),
            was.tabs[i].root.children
          );
          assert.deepEqual(t.root.children.at(-1), {
            type: 'block',
            id: NEW,
            content: { terminal: 't9' },
            size: { px: 0 },
            max: 0,
          });
        });
      });
      // And to the byte: without the block the result is the document that was given.
      tabOf(after, tab).root.children.pop();
      assert.equal(JSON.stringify(after), JSON.stringify(before));
    }
  }
  assert.equal(placeOf(withStandIn(doc(), TB[1], 't9', NEW), 't9').tab, TB[1]);
  assert.equal(placeOf(doc(), 't9'), null);
});

test('the block goes first where the native pane is the first pane of its tab, and follows it', () => {
  const ids = d => tabOf(d, TB[1]).root.children.map(c => c.id);
  const split = `s${hex(9)}`;
  // P[1], a native pane, is the first pane of its tab; P[3] is not.
  assert.equal(belongsFirst(doc(), TB[1], P[1]), true);
  assert.equal(belongsFirst(doc(), `far/${TB[1]}`, `far/${P[1]}`), true);
  assert.equal(belongsFirst(doc(), TB[1], P[3]), false);
  assert.equal(belongsFirst(doc(), 'tb-none', P[1]), false);
  const front = withStandIn(doc(), TB[1], 't9', NEW, true);
  assert.deepEqual(ids(front), [NEW, P[1], split]);
  tabOf(front, TB[1]).root.children.shift();
  assert.equal(JSON.stringify(front), JSON.stringify(doc()), 'to the byte');
  // A stand-in's block is no pane: the first pane is still the one behind it.
  const made = withStandIn(doc(), TB[1], 't9', NEW, true);
  assert.equal(belongsFirst(made, TB[1], P[1]), true);
  assert.equal(isFirst(made, TB[1], NEW), true);
  assert.equal(isFirst(made, TB[1], P[1]), false);
  // Where it belongs, nothing moves: for the first pane's stand-in in front, for
  // another pane's at the end, and with only other stand-ins' blocks beyond it.
  assert.equal(atItsEnd(made, TB[1], 't9', P[1]), null);
  const last = withStandIn(doc(), TB[1], 't9', NEW);
  assert.equal(atItsEnd(last, TB[1], 't9', P[3]), null);
  const two = withStandIn(last, TB[1], 't8', `p${hex(0xed)}`);
  assert.equal(atItsEnd(two, TB[1], 't9', P[3]), null);
  assert.equal(atItsEnd(two, TB[1], 't8', P[3]), null);
  assert.equal(atItsEnd(doc(), TB[1], 't9', P[1]), null, 'no block of it');
  assert.equal(atItsEnd(last, TB[0], 't9', P[1]), null, 'not in that tab');
  // At the other end from its pane: moved, and nothing else in the document differs.
  for (const [from, pane, want] of [
    [last, P[1], [NEW, P[1], split]],
    [made, P[3], [P[1], split, NEW]],
  ]) {
    const before = JSON.stringify(from);
    const moved = atItsEnd(from, `far/${TB[1]}`, 't9', `far/${pane}`);
    assert.equal(JSON.stringify(from), before, 'the document given is not changed');
    assert.deepEqual(ids(moved.doc), want);
    assert.equal(moved.block, NEW);
    assert.equal(moved.first, pane === P[1]);
    assert.equal(
      JSON.stringify(withoutBlock(moved.doc, NEW)),
      JSON.stringify(doc())
    );
  }
  // A pane put beyond the block: the block goes to the end again, a block of no room.
  const beyond = withStandIn(doc(), TB[1], 't9', NEW);
  const kids = tabOf(beyond, TB[1]).root.children;
  kids.at(-1).size = { px: 14 };
  kids.push({ type: 'block', id: P[5], content: { terminal: 't7' } });
  const again = atItsEnd(beyond, TB[1], 't9', P[3]);
  assert.deepEqual(ids(again.doc), [P[1], split, P[5], NEW]);
  assert.deepEqual(tabOf(again.doc, TB[1]).root.children.at(-1).size, { px: 0 });
  // One that traded places with a pane has that pane's place: trading back comes first
  // (see traded), and a block is never moved out of a place that is not its own.
  // (24A1: for as long as the pane it traded with sits in the place of no room. That
  // pane closed there, nobody is left to trade with: the block goes to its end, sized
  // as its own again, and nothing else in the document differs.)
  const traded = withStandIn(doc(), TB[1], 't9', NEW);
  tabOf(traded, TB[1]).root.children.at(-1).size = { weight: 0.5 };
  tabOf(traded, TB[1]).root.children[0].size = { px: 0 };
  assert.equal(atItsEnd(traded, TB[1], 't9', P[1]), null);
  const stranded = withStandIn(doc(), TB[1], 't9', NEW);
  tabOf(stranded, TB[1]).root.children.at(-1).size = { weight: 0.5 };
  const home = atItsEnd(stranded, TB[1], 't9', P[1]);
  assert.deepEqual(ids(home.doc), [NEW, P[1], split]);
  assert.deepEqual(tabOf(home.doc, TB[1]).root.children[0].size, { px: 0 });
  assert.equal(
    JSON.stringify(withoutBlock(home.doc, NEW)),
    JSON.stringify(doc())
  );
  const atEnd = atItsEnd(stranded, TB[1], 't9', P[3]);
  assert.deepEqual(ids(atEnd.doc), [P[1], split, NEW], 'at its end, and sized again');
  assert.deepEqual(tabOf(atEnd.doc, TB[1]).root.children.at(-1).size, { px: 0 });
  // And never in a tab of an unknown make.
  const odd = withStandIn(doc(), TB[1], 't9', NEW);
  tabOf(odd, TB[1]).root.children[1].type = 'stack';
  assert.equal(atItsEnd(odd, TB[1], 't9', P[1]), null);
});

test('nothing is written to a document or a tab of an unknown make', () => {
  const refused = (change, tab = TB[1], terminal = 't9', id = NEW) => {
    const d = doc();
    change(d);
    assert.equal(withStandIn(d, tab, terminal, id), null);
  };
  const root = d => tabOf(d, TB[1]).root;
  refused(() => {}, `tb${hex(7)}`); // no such tab
  refused(d => (root(d).type = 'column')); // a root that is not the row the app makes
  refused(d => (root(d).type = 'stack'));
  refused(d => (root(d).id = 'other'));
  refused(d => (root(d).children = []));
  refused(d => delete root(d).children);
  refused(d => (root(d).children[1].type = 'stack')); // a node the app may read and this does not know
  refused(d => (root(d).children[1].type = 'blok'));
  refused(d => delete root(d).children[0].content);
  refused(d => (root(d).children[0].content = { terminal: 't2', mod: MOD }));
  refused(d => (root(d).children[0].content = {}));
  refused(d => (root(d).children[0].size = { px: 'wide' }));
  refused(d => (root(d).children[0].size = 3));
  refused(d => delete root(d).children[1].children[0].id);
  refused(d => root(d).children.push(null));
  refused(d => d.spaces[1].tabs.push(tabOf(doc(), TB[1]))); // the tab's id twice
  refused(d => (d.spaces = 'no'));
  refused(d => delete d.spaces[1].tabs);
  refused(d => d.spaces.push(null));
  // A terminal that has a block already, and names that are not the app's.
  refused(() => {}, TB[1], 't1k');
  refused(() => {}, TB[1], 'far/t9');
  refused(() => {}, TB[1], 't9; rm');
  refused(() => {}, TB[1], 't9', 'p9');
  refused(() => {}, TB[1], 't9', `far/${NEW}`);
  refused(() => {}, TB[1], 't9', P[0]); // an id a block has already, in any tab
  refused(() => {}, TB[1], 't9', P[2]);
  assert.equal(withStandIn(null, TB[1], 't9', NEW), null);
  assert.equal(withStandIn([], TB[1], 't9', NEW), null);
  // What it does not read may be anything.
  const d = doc();
  d.spaces[0].tabs[0].root.children[0].content = { nothing: 'known' };
  assert.ok(withStandIn(d, TB[1], 't9', NEW));
});

test('the block is taken out again, and only a block of that make', () => {
  const placed = withStandIn(doc(), TB[1], 't9', NEW);
  assert.deepEqual(withoutBlock(placed, NEW), doc());
  assert.deepEqual(
    placed,
    withStandIn(doc(), TB[1], 't9', NEW),
    'the document given is not changed'
  );
  // The app may have moved it into a split.
  const moved = doc();
  tabOf(moved, TB[1]).root.children[1].children.push(
    placed.spaces[0].tabs[1].root.children.at(-1)
  );
  assert.deepEqual(withoutBlock(moved, NEW), doc());
  // One written before the block had `max`; and one whose place a drag gave a size (the
  // app writes numbers as 0.0): both are the stand-in's make.
  for (const make of [{ size: { px: 0 } }, { size: { px: 364.5 }, max: 0.0 }]) {
    const old = doc();
    tabOf(old, TB[1]).root.children.push({
      type: 'block',
      id: NEW,
      content: { terminal: 't9' },
      ...make,
    });
    assert.deepEqual(withoutBlock(old, NEW), doc());
  }
  // Not there; or a pane of the person's with that id: nothing is taken out.
  assert.equal(withoutBlock(doc(), NEW), null);
  assert.equal(withoutBlock(doc(), P[0]), null);
  assert.equal(withoutBlock(doc(), P[1]), null);
  assert.equal(withoutBlock({ spaces: 'no' }, NEW), null);
});

test('a pane that traded places with a stand-in is found, and only then', () => {
  // As seen in a sandbox (0.1.16): after pane.swap the size stays with the place, `max`
  // goes with the block; the app writes its numbers as 0.0.
  const swapped = () => {
    const d = withStandIn(doc(), TB[1], 't9', NEW);
    const kids = tabOf(d, TB[1]).root.children;
    const [native, , standIn] = kids;
    kids[0] = { ...standIn, size: native.size };
    kids[2] = { ...native, size: { px: 0.0 } };
    delete kids[2].max;
    return d;
  };
  assert.deepEqual(traded(swapped(), TB[1], 't9'), { standIn: NEW, other: P[1] });
  assert.deepEqual(traded(swapped(), `far/${TB[1]}`, 't9'), { standIn: NEW, other: P[1] });
  // In its place of no room: nothing to trade, wherever other panes are.
  const placed = withStandIn(doc(), TB[1], 't9', NEW);
  assert.equal(traded(placed, TB[1], 't9'), null);
  const kids = tabOf(placed, TB[1]).root.children;
  kids.push(kids.shift());
  assert.equal(traded(placed, TB[1], 't9'), null);
  // A drag in the gap gave its place a size (in px, as the app writes it there; nothing
  // shows, the block has `max` 0): still its own place, nothing to trade.
  const dragged = withStandIn(doc(), TB[1], 't9', NEW);
  tabOf(dragged, TB[1]).root.children.at(-1).size = { px: 364 };
  assert.equal(traded(dragged, TB[1], 't9'), null);
  // And a swap after that drag: the pane sits in the place of 364 px, the stand-in in
  // the pane's, sized by weight like every place but the stand-in's.
  const both = swapped();
  tabOf(both, TB[1]).root.children[2].size = { px: 364.0 };
  assert.deepEqual(traded(both, TB[1], 't9'), { standIn: NEW, other: P[1] });
  // Two panes with no room: not clear which traded. Another stand-in in its own place
  // (one made before blocks had `max`) is not a pane that lost its room.
  const two = swapped();
  tabOf(two, TB[1]).root.children.push({
    type: 'block',
    id: P[5],
    content: { terminal: 't7' },
    size: { px: 0 },
  });
  assert.equal(traded(two, TB[1], 't9'), null);
  assert.deepEqual(traded(two, TB[1], 't9', ['t7']), { standIn: NEW, other: P[1] });
  // Not in that tab, no such tab, no such terminal.
  assert.equal(traded(swapped(), TB[0], 't9'), null);
  assert.equal(traded(swapped(), `tb${hex(7)}`, 't9'), null);
  assert.equal(traded(swapped(), TB[1], 't8'), null);
});

test('a pane id is the app\'s make of one, and nothing else', () => {
  for (const id of [NEW, P[0], 'p' + '0123456789abcdef'.repeat(2)]) assert.ok(isPaneId(id));
  for (const id of [`far/${NEW}`, 'p1', `${NEW}0`, `P${NEW.slice(1)}`, '../../x', `${NEW}/..`, '', null, undefined, 7])
    assert.equal(isPaneId(id), false);
});

test('the terminals of a tab', () => {
  assert.deepEqual(terminalsOf(doc(), TB[1]), ['t1k']);
  assert.deepEqual(
    terminalsOf(withStandIn(doc(), `far/${TB[1]}`, 't9', NEW), TB[1]),
    ['t1k', 't9']
  );
  assert.deepEqual(terminalsOf(doc(), `tb${hex(7)}`), []);
});

test('stand-ins whose pane is gone are found', () => {
  // On this machine and on another: panes as the app names them, labels as that machine does.
  assert.deepEqual(
    orphans(
      [P[1], P[3]],
      [
        { address: 't7', pane: P[1] },
        { address: 't9', pane: P[5] },
      ]
    ),
    ['t9']
  );
  assert.deepEqual(
    orphans(
      [`far/${P[4]}`],
      [
        { address: 'far/t3', pane: P[4] },
        { address: 'far/t5', pane: 'pdeadbeefdeadbeefdeadbeefdeadbeef' },
      ]
    ),
    ['far/t5']
  );
  assert.deepEqual(orphans([], []), []);
});

test('what a stand-in is told', () => {
  assert.deepEqual(
    linesFor({
      status: 'working',
      title: 'Fix the\nlogin\u001b bug',
      cwd: '/w',
    }),
    ['s state=working:app=claude-code', 't Fix the login bug', 'd /w']
  );
  // Untitled, it is titled as its program.
  assert.deepEqual(linesFor({ status: 'blocked', kind: 'question' }), [
    's state=blocked:app=claude-code:kind=question',
    't Claude Code',
  ]);
  // Herdr decides between done and idle itself, by whether the person looked.
  assert.deepEqual(
    linesFor({ status: 'done', kind: 'question', cwd: 'relative' }),
    ['s state=idle:app=claude-code', 't Claude Code']
  );
});

test('the script says what it is told, follows its fifo, and tidies up', async () => {
  const home = mkdtempSync(join(tmpdir(), 'mc-standin-'));
  const env = { ...process.env, XDG_STATE_HOME: home };
  const fifo = join(home, 'my-claude', 'agents', 'p1');
  const child = spawn(
    'sh',
    ['-c', SCRIPT, 'sh', 'p1', 's state=idle:app=claude-code'],
    {
      env,
      cwd: home,
    }
  );
  let out = '';
  child.stdout.on('data', chunk => (out += chunk));
  // (A real `sh` on a shared machine: room enough, the suite's own limit bounds it.)
  const until = async (what, ms = 20000) => {
    const end = Date.now() + ms;
    while (!what() && Date.now() < end)
      await new Promise(r => setTimeout(r, 20));
    assert.ok(what(), `timed out; the script wrote ${JSON.stringify(out)}`);
  };
  try {
    await until(() =>
      out.includes('\u001b]7501;state=idle:app=claude-code\u001b\\')
    );
    await until(() => existsSync(fifo));
    const feed = (...lines) =>
      execFileSync('sh', ['-c', FEED, 'sh', 'p1', ...lines], { env });
    feed(
      's state=working:app=claude-code',
      't Fix 100% of it',
      `d ${tmpdir()}`
    );
    await until(() =>
      out.includes('\u001b]7501;state=working:app=claude-code\u001b\\')
    );
    await until(() => out.includes('\u001b]2;Fix 100% of it\u001b\\'));
    // A second writer after the first one closed: the script opened its fifo again.
    feed('s state=blocked:app=claude-code:kind=permission');
    await until(() =>
      out.includes('state=blocked:app=claude-code:kind=permission')
    );
    // Nobody is fed through a fifo that is not there.
    assert.throws(() =>
      execFileSync('sh', ['-c', FEED, 'sh', 'p2', 's x'], {
        env,
        stdio: 'pipe',
      })
    );
    assert.ok(!existsSync(join(home, 'my-claude', 'agents', 'p2')));
    child.kill('SIGHUP');
    await new Promise(r => child.on('exit', r));
    // The fifo goes with the script (a moment after: a second process takes it away).
    await until(() => !existsSync(fifo));
  } finally {
    child.kill('SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});
