// tools/test.sh node test/r24-faults.test.mjs
// 24R4: the pane keeps the faults of FAULTS_MOST names (store.js `faultNoted`), and the
// line in place of what could not be drawn ended "/status lists the fault." whether or
// not this one was kept: the forty-first name was not, and /status had no word of it.
// `faultNoted` now answers whether the fault is kept, and the phrase stands only where
// it is: the forty-first's line says what could not be drawn and what stays possible,
// and stops there. For a part of the frame (main.js `part`), a row and an agent
// (transcript.js `rowOrError`, `agentBody`): the same writer, the same phrase.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { ANSWERS, BRIDGE, OPS } from './stubs/sheet-data.mjs';
import { texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');
const { FAULTS_MOST, FAULT_LISTED, faultNoted } =
  await import('../mod/store.js');
const { agentBody } = await import('../mod/transcript.js');

const badRow = id => ({
  id,
  kind: 'text',
  rev: 1,
  get text() {
    throw new TypeError("Cannot read properties of null (reading 'secret')");
  },
});
async function pane(t) {
  farSide({ control: ANSWERS, bridge: BRIDGE, ops: OPS });
  const made = await realPane({});
  t.after(() => made.v.session.close());
  return made;
}
const full = v => {
  for (let i = 0; i < FAULTS_MOST; i += 1)
    faultNoted(v.faults, `row old-${i}`, new Error('x'));
  assert.equal(v.faults.size, FAULTS_MOST);
};
const could = drawn => drawn.filter(text => /could not be drawn/.test(text));
const status = async (v, cx) => {
  await v.runLocal('status', '', cx);
  await cx.settle();
  return texts(sheetView(v, theme));
};

test('24R4: `faultNoted` answers whether the fault is kept', () => {
  const faults = new Map();
  assert.equal(faultNoted(faults, 'a', new Error('x')), true, 'a new name');
  assert.equal(
    faultNoted(faults, 'a', new Error('y')),
    true,
    'a name that is kept: counted'
  );
  assert.equal(faults.get('a').times, 2);
  for (let i = 1; i < FAULTS_MOST; i += 1)
    assert.equal(faultNoted(faults, `n${i}`, new Error('x')), true);
  assert.equal(
    faultNoted(faults, 'one too many', new Error('x')),
    false,
    'the forty-first'
  );
  assert.equal(faults.has('one too many'), false);
  assert.equal(
    faultNoted(faults, 'a', new Error('z')),
    true,
    'one that is kept goes on counting past the cap'
  );
  assert.equal(faults.get('a').times, 3);
  assert.equal(
    faultNoted(null, 'a', new Error('x')),
    false,
    'nowhere to keep it'
  );
});

test('24R4: a part that throws while forty names are kept: its line does not say /status lists it, and /status does not', async t => {
  const { v, cx } = await pane(t);
  full(v);
  v.todos = () => {
    throw new RangeError('deep');
  };
  v.changed(cx);
  const drawn = could(texts(cx.frame(v)));
  assert.deepEqual(drawn, [
    'The checklist could not be drawn: what it shows is too large or nested too deep.',
  ]);
  assert.equal(v.faults.has('todos'), false);
  const lines = await status(v, cx);
  assert.ok(!lines.includes('todos'));
  assert.ok(lines.includes('row old-0'));
});

test('24R4: the same part with room for its name: the line says where to look, and it is there', async t => {
  const { v, cx } = await pane(t);
  for (let i = 0; i < FAULTS_MOST - 1; i += 1)
    faultNoted(v.faults, `row old-${i}`, new Error('x'));
  v.todos = () => {
    throw new RangeError('deep');
  };
  v.changed(cx);
  // (At every frame: the name is kept, and counted.)
  for (let frame = 0; frame < 3; frame += 1)
    assert.deepEqual(could(texts(cx.frame(v))), [
      `The checklist could not be drawn: what it shows is too large or nested too deep. ${FAULT_LISTED}`,
    ]);
  assert.equal(v.faults.size, FAULTS_MOST);
  assert.ok(v.faults.get('todos').times >= 3);
  assert.ok((await status(v, cx)).includes('todos'));
});

test('24R4: a row and an agent that cannot be drawn while forty names are kept: the same', async t => {
  const { v, cx } = await pane(t);
  full(v);
  v.session.state.items.push(badRow('bad'));
  v.changed(cx);
  const drawn = could(texts(cx.frame(v)));
  assert.deepEqual(drawn, [
    'This row could not be drawn (text): what it shows has a shape my-claude does not know.',
  ]);
  assert.equal(v.faults.has('row bad'), false);
  v.t = theme;
  const agent = texts(
    agentBody(v, {
      id: 'a1',
      kind: 'tool',
      name: 'Agent',
      rev: 1,
      get input() {
        throw new TypeError('x');
      },
    })
  );
  assert.deepEqual(could(agent), [
    'This agent could not be drawn: what it shows has a shape my-claude does not know.',
  ]);
  // …and one of the forty, thrown again, still says where it is listed.
  v.faults.delete('row old-0');
  v.session.state.items.push(badRow('kept'));
  v.changed(cx);
  assert.ok(
    could(texts(cx.frame(v))).includes(
      `This row could not be drawn (text): what it shows has a shape my-claude does not know. ${FAULT_LISTED}`
    )
  );
});
