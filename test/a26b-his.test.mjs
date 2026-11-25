// tools/test.sh node test/a26b-his.test.mjs
// 26A8 (a26 found it and left it; the walk holds it since the layout's rule is asked
// of the terminals he has too, and found it on the sixth fresh seed of its table
// "p26", 81100149, shrunk to: newTab, newTab, closeLost, toTerminal, swap). He hands
// a conversation to a terminal and trades the terminal's pane with the stand-in's
// block (pane.swap toward the tab's edge) in the second in which the terminal's
// prompt comes up: the stand-in is retired there (25A6: one agent for a
// conversation), the app takes its block out, and the terminal he is to type in sits
// in the stand-in's place, no room, for good. Only a native pane's own room was looked
// after. Now a pane that is nobody's to look after gets its room from whichever copy
// of its tab looks: the size of that place is given up, as for the pane's own
// (standin.js `stranded`, agent.js `settle`). On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { once } from './stubs/a24-walk.mjs';
import { SLOT, layoutWrites, native, pane, shell } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const standin = await import('../mod/standin.js');
const { LABEL, MADE, MAKE } = standin;

beforeEach(() => {
  forgetAll();
  world.reset();
});

const P = n => ids.pane(n);
const own = (n, terminal) => ({
  type: 'block',
  id: P(n),
  content: { terminal },
  size: { px: 0 },
  max: 0,
});
const docOf = children => ({
  spaces: [
    {
      id: ids.space(1),
      tabs: [
        { id: ids.tab(1), root: { type: 'row', id: ids.tab(1), children } },
      ],
    },
  ],
});
const sizes = doc =>
  doc.spaces[0].tabs[0].root.children.map(
    b =>
      `${b.content.terminal ?? b.id.slice(-1)}${b.size ? JSON.stringify(b.size) : ''}${b.max === 0 ? ' max0' : ''}`
  );

test('stranded: a terminal’s pane in a place of no room, with no stand-in’s block in a pane’s place: its size is given up, and nothing else changes', () => {
  const doc = docOf([
    native(1),
    shell(2, 't9', { size: { px: 0 } }),
    { ...native(3), size: { weight: 2 } },
    own(905, 't5'),
  ]);
  const before = JSON.stringify(doc);
  const got = standin.stranded(doc, ids.tab(1), ['t5']);
  assert.deepEqual(sizes(got.doc), [
    '1',
    't9',
    '3{"weight":2}',
    't5{"px":0} max0',
  ]);
  assert.equal(
    JSON.stringify(doc),
    before,
    'the document given is not touched'
  );
  // Every such pane of the tab at once: another mod's, a native pane's.
  const more = standin.stranded(
    docOf([
      { ...native(1), size: { px: 0 } },
      shell(2, 't9', { size: { px: 0 } }),
      { type: 'block', id: P(4), content: { mod: 'files' }, size: { px: 0 } },
    ]),
    ids.tab(1)
  );
  assert.deepEqual(sizes(more.doc), ['1', 't9', '4']);
});

test('stranded: nothing while a stand-in’s block is in a pane’s place (a trade is due), for a place a drag gave a little room, for a stand-in’s own block, or in a tree of an unknown make', () => {
  const lost = shell(2, 't9', { size: { px: 0 } });
  const tab = ids.tab(1);
  // A trade is due: the stand-in's block has the pane's place.
  assert.equal(
    standin.stranded(
      docOf([native(1), { ...own(905, 't5'), size: undefined }, lost]),
      tab,
      ['t5']
    ),
    null
  );
  // (Also one of an older make, known by the app's list alone.)
  assert.equal(
    standin.stranded(
      docOf([
        native(1),
        { type: 'block', id: P(905), content: { terminal: 't5' } },
        lost,
      ]),
      tab,
      ['t5']
    ),
    null
  );
  assert.equal(
    standin.stranded(
      docOf([native(1), shell(2, 't9', { size: { px: 30 } })]),
      tab
    ),
    null
  );
  assert.equal(standin.stranded(docOf([native(1), shell(2, 't9')]), tab), null);
  // A stand-in's own block is no pane: by `max: 0`, or by the app's list.
  assert.equal(standin.stranded(docOf([native(1), own(905, 't5')]), tab), null);
  assert.equal(
    standin.stranded(
      docOf([native(1), shell(905, 't5', { size: { px: 0 } })]),
      tab,
      ['t5']
    ),
    null
  );
  // Nothing is written to a tree with anything this does not know.
  assert.equal(
    standin.stranded(
      docOf([native(1), lost, { type: 'stack', id: 'x', children: [] }]),
      tab
    ),
    null
  );
  assert.equal(standin.stranded(docOf([native(1), lost]), ids.tab(9)), null);
  assert.equal(standin.stranded({}, tab), null);
});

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

test('26A8: his terminal’s pane traded with the stand-in’s block, and the stand-in ends in that second: the terminal has room again, by one write, and the new stand-in’s block goes to its end', async () => {
  standsFor(1, 't5', 'slot-1');
  const p = pane(null, 1, {
    open: { blocks: [native(1), shell(2, 't9'), own(905, 't5')] },
  });
  await world.advance(10000);
  assert.deepEqual(shape(p.tab), ['t5{"px":0} max0', '1', 't9']);
  // He trades the terminal's pane with the block (the block is the first of the tab
  // here: its pane is the first of two), and the stand-in ends in that second.
  world.swap(P(2), P(905));
  world.terms.get('t5').state = 'gone';
  assert.deepEqual(shape(p.tab), ['t9{"px":0}', '1', 't5 max0']);
  // (The app takes the dead terminal's block out, and the terminal's pane is left.)
  await world.advance(120000);
  // (The terminal's pane is the tab's first pane now: the new block goes last.)
  assert.deepEqual(shape(p.tab), ['t9', '1', 't1{"px":0} max0']);
  // (One moved the block as the copy began, one for the new stand-in's block, one
  // for the terminal's room.)
  assert.equal(layoutWrites(), 3);
  const reads = world.count('doc.get');
  await world.advance(600000);
  assert.equal(world.count('doc.get'), reads, 'and nothing is read at rest');
});

test('26A8: the walk that found it (the table "p26", seed 81100149, shrunk to five acts): the terminal his conversation went to has room', async () => {
  const fails = await once(
    [
      ['newTab', 0],
      ['newTab', 922449251],
      ['closeLost', 1052749257],
      ['toTerminal', 670319181],
      ['swap', 2015304323],
    ],
    { drop: false, lag: null }
  );
  assert.deepEqual(fails, []);
});
