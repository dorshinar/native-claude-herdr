// tools/test.sh node test/a26b-rule.test.mjs
// 26A7, and the family it is of. What the suite's own fresh walk found in the first
// whole run after pass 26's merges (two panes of one conversation, seed 67103061,
// shrunk to: newTab, pair, wait, wait, press, press, swap, close): a copy looked for
// its stand-in and found it, and BEFORE the first order of its tab that it saw he
// traded a pane with the stand-in's block and closed that pane there. The block
// stayed in the pane's place (sized by weight, `max: 0`) for good: an order was
// looked into only where the app's list showed that something had moved since the
// order before, and this copy had seen none. It is the fourth of its kind (26A4:
// the mod loaded anew just after; 26A5: two swaps on end; 26A6: a swap in the second
// after a move), each a hole in a guess, from a list that has no sizes, at what the
// document says. So the guess is gone (agent.js, "the layout"): EVERY order of its
// tab that a copy has not looked into is looked into by the document, and a look
// ends by the rule's own word (standin.js `breaches`, the one function that asks the
// layout's rule of a document): what breaks it for the pane is looked into again
// until it does not. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { once } from './stubs/a24-walk.mjs';
import {
  SLOT,
  layoutWrites,
  native,
  pane,
  shell,
  standIn,
} from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { LABEL, MADE, MAKE, breaches } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const MOD = 'my-claude';
const P = n => ids.pane(n);
// A stand-in's block as the mod writes it, and one in a pane's place (what a swap
// leaves: the size stays with the place, `max` goes with the block).
const own = (n, terminal) => ({
  type: 'block',
  id: P(n),
  content: { terminal },
  size: { px: 0 },
  max: 0,
});
const stray = (n, terminal, size) => ({
  type: 'block',
  id: P(n),
  content: { terminal },
  ...(size ? { size } : {}),
  max: 0,
});
const docOf = (...tabs) => ({
  spaces: [
    {
      id: ids.space(1),
      tabs: tabs.map((children, i) => ({
        id: ids.tab(i + 1),
        root: { type: 'row', id: ids.tab(i + 1), children },
      })),
    },
  ],
});
const said = (doc, asked) =>
  breaches(doc, MOD, asked).map(b => `${b.rule}: ${b.words}`);

// -- the rule, asked of a document ---------------------------------------------------------

test('the rule: a tab as the mod leaves it obeys (the block of the tab’s first pane first, the others’ last, none with room)', () => {
  const doc = docOf(
    [own(91, 't1'), native(1), native(2), shell(3, 't7'), own(92, 't2')],
    [native(4), own(94, 't4')]
  );
  const asked = {
    standIns: [
      { terminal: 't1', pane: P(1) },
      { terminal: 't2', pane: P(2) },
      { terminal: 't4', pane: P(4) },
    ],
    panes: [P(1), P(2), P(4)],
  };
  assert.deepEqual(said(doc, asked), []);
  // (Ids as the app names another machine's are the same block.)
  assert.deepEqual(
    said(doc, {
      standIns: [{ terminal: 'far/t1', pane: `far/${P(1)}` }],
      panes: [`far/${P(2)}`],
    }),
    []
  );
});

test('the rule, 1: a stand-in’s block in a pane’s place has room, whatever the size of that place; and it is in the document once, in its pane’s tab', () => {
  const asked = { standIns: [{ terminal: 't2', pane: P(2) }] };
  for (const [size, words] of [
    [undefined, 'undefined'],
    [{ weight: 2 }, '{"weight":2}'],
    [{ px: 40 }, '{"px":40}'],
  ])
    assert.deepEqual(
      said(docOf([native(1), native(2), stray(92, 't2', size)]), asked),
      [`1: a stand-in's block has room (${words}, max 0)`]
    );
  // (`px: 0` without `max: 0`: a drag in the gap beside it would show the terminal.)
  const bare = { ...own(92, 't2') };
  delete bare.max;
  assert.deepEqual(said(docOf([native(1), native(2), bare]), asked), [
    `1: a stand-in's block has room ({"px":0}, max undefined)`,
  ]);
  assert.deepEqual(
    said(docOf([native(1), native(2), own(92, 't2'), own(93, 't2')]), asked),
    ['1: the block of t2 is in the document 2 times']
  );
  assert.deepEqual(
    said(docOf([native(1), native(2)], [native(5), own(92, 't2')]), asked),
    ['1: the block of t2 is in another tab than its pane']
  );
});

test('the rule, 2: the block stands at its end of the tab, with only stand-ins’ blocks beyond it', () => {
  const two = { standIns: [{ terminal: 't2', pane: P(2) }] };
  // A pane beyond it (he opened one at the tab’s edge).
  assert.deepEqual(
    said(docOf([native(1), native(2), own(92, 't2'), shell(3, 't7')]), two),
    ['2: the block of t2 is not at its end of the tab (the last)']
  );
  // Another stand-in’s block beyond it is none.
  assert.deepEqual(
    said(docOf([native(1), native(2), own(92, 't2'), own(91, 't1')]), two),
    []
  );
  // The other end: its pane is the tab’s first pane now, and not the only one.
  assert.deepEqual(said(docOf([native(2), native(1), own(92, 't2')]), two), [
    '2: the block of t2 is not at its end of the tab (the first)',
  ]);
  assert.deepEqual(said(docOf([own(92, 't2'), native(2), native(1)]), two), []);
  // …and no longer: first no more.
  assert.deepEqual(said(docOf([own(92, 't2'), native(1), native(2)]), two), [
    '2: the block of t2 is not at its end of the tab (the last)',
  ]);
  // Alone in its tab: last.
  assert.deepEqual(said(docOf([own(92, 't2'), native(2)]), two), [
    '2: the block of t2 is not at its end of the tab (the last)',
  ]);
});

test('the rule, 3: a pane of the mod in a stand-in’s place has no room; a place a drag gave a little room is his', () => {
  const asked = { panes: [P(2)] };
  assert.deepEqual(
    said(docOf([native(1), { ...native(2), size: { px: 0 } }]), asked),
    [`3: pane 002 has no room (it sits in a stand-in's place)`]
  );
  assert.deepEqual(said(docOf([native(1), { ...native(2), max: 0 }]), asked), [
    `3: pane 002 has no room (it sits in a stand-in's place)`,
  ]);
  assert.deepEqual(
    said(docOf([native(1), { ...native(2), size: { px: 30 } }]), asked),
    []
  );
  assert.deepEqual(
    said(docOf([native(1), { ...native(2), size: { weight: 3 } }]), asked),
    []
  );
});

test('the rule says nothing of a stand-in with no block, of one whose pane the document has no more, or of a pane nobody asked after', () => {
  const doc = docOf([
    native(1),
    { ...native(2), size: { px: 0 } },
    stray(93, 't3'),
  ]);
  assert.deepEqual(
    said(doc, {
      standIns: [
        { terminal: 't9', pane: P(1) },
        { terminal: 't3', pane: P(3) },
      ],
      panes: [P(1)],
    }),
    []
  );
  assert.deepEqual(said(doc, {}), []);
  assert.deepEqual(said({}, { panes: [P(1)] }), []);
});

// -- 26A7 ----------------------------------------------------------------------------------

test('26A7: the walk that found it (two panes of one conversation, seed 67103061, shrunk to eight acts): a stand-in’s block has no room of a pane’s', async () => {
  const fails = await once(
    [
      ['newTab', 0],
      ['pair', 1146492645],
      ['wait', 133102393],
      ['wait', 1390384580],
      ['press', 1174036316],
      ['press', 521264958],
      ['swap', 467527553],
      ['close', 559946345],
    ],
    { drop: false, lag: null }
  );
  assert.deepEqual(fails, []);
});

// The stand-in of pane 1 from before this copy.
function standsFor(n, address, slot) {
  world.terms.set(address, {
    address,
    machine: null,
    state: 'live',
    labels: { [LABEL]: P(n), [SLOT]: slot, [MADE]: String(MAKE) },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code', 't Claude Code'],
    fifo: true,
  });
}
const shape = tab =>
  world
    .children(tab)
    .map(
      b =>
        `${b.content.terminal ?? b.id.slice(-1)}${b.size ? JSON.stringify(b.size) : ''}${b.max === 0 ? ' max0' : ''}`
    );

test('26A7: a pane traded with the stand-in’s block and closed there, between the copy’s look for its stand-in and the first order it sees: the block is sized as its own again, by one write', async () => {
  standsFor(1, 't5', 'slot-1');
  const p = pane(null, 1, {
    open: { blocks: [native(1), shell(2, 't9'), own(905, 't5')] },
  });
  await world.advance(1000);
  assert.equal(p.agent.address, 't5', 'found, its block in its own place');
  assert.equal(p.agent.order, null, 'and no order looked into yet');
  world.swap(P(2), P(905));
  world.closePane(P(2));
  assert.deepEqual(shape(p.tab), ['1', 't5 max0']);
  const before = layoutWrites();
  await world.advance(12000);
  assert.deepEqual(shape(p.tab), ['1', 't5{"px":0} max0']);
  assert.equal(layoutWrites(), before + 1);
  // And at rest nothing more is read.
  const reads = world.count('doc.get');
  await world.advance(600000);
  assert.equal(world.count('doc.get'), reads);
});

test('every order of its tab that a copy has not looked into is looked into by the document: once, once more two seconds later, and no more while the document obeys', async () => {
  standsFor(1, 't5', 'slot-1');
  const p = pane(null, 1, {
    open: { blocks: [native(1), own(905, 't5')] },
  });
  await world.advance(1000);
  const reads = () => world.count('doc.get');
  const begun = reads();
  await world.advance(600000);
  assert.equal(reads() - begun, 2, 'the first order it sees');
  // He opens a terminal at the tab's edge, beyond the block: the native pane is the
  // first of two panes now, and the block belongs first. Looked into, and moved.
  world.children(p.tab).push(shell(2, 't9'));
  world.changed(world.machine(null), true);
  const before = layoutWrites();
  const then = reads();
  await world.advance(600000);
  assert.deepEqual(shape(p.tab), ['t5{"px":0} max0', '1', 't9']);
  assert.equal(layoutWrites(), before + 1);
  // (The order he made: two reads, the second writes; the order the write made: two.)
  assert.ok(reads() - then <= 5, `${reads() - then} reads`);
  const rest = reads();
  await world.advance(600000);
  assert.equal(reads(), rest);
});

test('"nothing to do now" is not "fine": while the document breaks the rule for the pane it is looked into again, ever more rarely, and mended when it can be', async () => {
  standsFor(1, 't5', 'slot-1');
  // The stand-in's block in a pane's place, and TWO panes of other mods in places
  // sized in px: not clear whom to trade with (standin.js `traded`), and the block
  // is not moved while a pane sits in a stand-in's place (`atItsEnd`).
  const other = n => ({
    type: 'block',
    id: P(n),
    content: { mod: 'files' },
    size: { px: 0 },
  });
  const p = pane(null, 1, {
    open: { blocks: [native(1), stray(905, 't5'), other(2), other(3)] },
  });
  await world.advance(5000);
  assert.deepEqual(shape(p.tab), ['1', 't5 max0', '2{"px":0}', '3{"px":0}']);
  assert.equal(world.ran.filter(([name]) => name === 'pane.swap').length, 0);
  const reads = world.count('doc.get');
  await world.advance(600000);
  const more = world.count('doc.get') - reads;
  assert.ok(more >= 3 && more <= 6, `${more} reads in ten minutes`);
  assert.equal(layoutWrites(), 0);
  // One of the two gets a size of its own (he drags its divider): the tab's order is
  // as it was, and the list says nothing. The next look trades the block with the
  // pane that is left in a place of no room, and then puts it at its end (the first:
  // its pane is the first of the tab's three).
  world.children(p.tab)[3].size = { weight: 1 };
  world.changed(world.machine(null), true);
  await world.advance(700000);
  assert.deepEqual(shape(p.tab), [
    't5{"px":0} max0',
    '1',
    '2',
    '3{"weight":1}',
  ]);
  const rest = world.count('doc.get');
  await world.advance(600000);
  assert.equal(world.count('doc.get'), rest, 'and nothing is read at rest');
});

test('while the conversation is on its way to a terminal only a move to the tab’s other end is held: a block in a pane’s place is sized as its own again at once', async () => {
  standsFor(1, 't5', 'slot-1');
  const p = pane(null, 1, {
    open: { blocks: [native(1), stray(905, 't5')] },
  });
  // (Handed to a terminal that never came: "going" for good.)
  const report = p.view.report;
  p.view.report = () => ({ ...report(), away: 'going' });
  await world.advance(12000);
  assert.deepEqual(shape(p.tab), ['1', 't5{"px":0} max0']);
  assert.equal(layoutWrites(), 1);
  // A terminal opens beyond the block: the block belongs first now, and stays where it
  // is while the conversation is on its way (the write is saved: agent.js `heldMove`).
  world.children(p.tab).push(shell(2, 't9'));
  world.changed(world.machine(null), true);
  await world.advance(300000);
  assert.deepEqual(shape(p.tab), ['1', 't5{"px":0} max0', 't9']);
  assert.equal(layoutWrites(), 1);
  // Here again: moved.
  p.view.report = report;
  await world.advance(5000);
  assert.deepEqual(shape(p.tab), ['t5{"px":0} max0', '1', 't9']);
  assert.equal(layoutWrites(), 2);
});

test('a new state is told before the order is looked into (the look waits for the core, the card does not), and a look that is due is put off once, not for as long as the state changes', async () => {
  const p = pane(null, 1);
  await world.advance(10000);
  const terminal = standIn(p);
  const says = () => terminal.heard.findLast(line => line.startsWith('s '));
  // A pane opens at the tab's edge in the second in which the turn begins, and the
  // core does not answer a read.
  const release = world.hold('doc.get');
  const reads = world.count('doc.get');
  world.children(p.tab).push(shell(2, 't9'));
  world.changed(world.machine(null), true);
  p.view.status = 'working';
  await world.advance(1000);
  assert.equal(says(), 's state=working:app=claude-code');
  assert.equal(p.agent.busy, false, 'the look is the next tick’s');
  // The state changes again at that tick: the look comes first now.
  p.view.status = 'blocked';
  await world.advance(1000);
  assert.equal(p.agent.busy, true, 'the look is out, waiting for the core');
  assert.equal(says(), 's state=working:app=claude-code');
  release();
  await world.advance(3000);
  assert.ok(world.count('doc.get') > reads);
  assert.equal(says(), 's state=blocked:app=claude-code');
  assert.deepEqual(shape(p.tab), ['t1{"px":0} max0', '1', 't9']);
});
