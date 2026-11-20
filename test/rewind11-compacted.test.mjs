// tools/test.sh node test/rewind11-compacted.test.mjs
// 6Q1, the pane: a message from before the conversation's last compaction. Claude Code
// picks a conversation up from that compaction on, so the conversation cannot go back to
// before such a message (the daemon refuses it: test/test_rewind11.py). The pane does not
// offer it: the message's sheet, reached from the arrow under its row and from the list
// alike, says why and leaves "Restore code".
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { logged, realPane, stood } from './stubs/pane.mjs';
import { OPS } from './stubs/sheet-data.mjs';
import { click, ids, texts, theme } from './stubs/tree.mjs';

await import('../mod/main.js');
const { sheetKey, sheetView } = await import('../mod/sheet.js');
const { COMPACTED_AWAY, compactedAway, rewindChoices, rewindTargets } =
  await import('../mod/sheets.js');

const said = (role, uuid, text) => ({
  type: role,
  uuid,
  timestamp: '2026-11-19T10:00:00.000Z',
  message: { role, content: [{ type: 'text', text }] },
});
const BOUNDARY = {
  type: 'system',
  subtype: 'compact_boundary',
  uuid: 'cb',
  compactMetadata: { trigger: 'manual', preTokens: 23000 },
};
const SUMMARY = {
  type: 'user',
  uuid: 'sum',
  isCompactSummary: true,
  message: {
    role: 'user',
    content: 'This session is being continued from a previous conversation…',
  },
};

// A pane whose conversation, read back, was compacted between its second and third turn.
// `rewind`: what the daemon answers to a rewind itself (the look before it is OPS').
async function compacted(rewind = () => ({ ok: true })) {
  const pane = {};
  pane.far = farSide({
    ops: { rewind: cmd => (cmd.dry ? OPS.rewind : rewind(cmd)) },
  });
  Object.assign(pane, await realPane());
  const { v, cx } = pane;
  logged(v, cx, 'b', { type: 'bridge' });
  logged(v, cx, 'b', { type: 'history_begin', count: 8 });
  for (const line of [
    said('user', 'u1', 'first'),
    said('assistant', 'a1', 'one'),
    said('user', 'u2', 'second'),
    said('assistant', 'a2', 'two'),
    BOUNDARY,
    SUMMARY,
    said('user', 'u3', 'third'),
    said('assistant', 'a3', 'three'),
  ])
    logged(v, cx, 'h', line);
  logged(v, cx, 'b', { type: 'history_end' });
  return pane;
}
const press = async ({ v, cx }, key) => {
  sheetKey(stood(v), { key }, cx);
  await cx.settle();
};
const rowOf = ({ v }, uuid) => v.session.state.byId.get(`user:${uuid}`);
const on = async (pane, uuid) => {
  pane.v.openRewind(pane.cx, rowOf(pane, uuid));
  await pane.cx.settle();
  assert.equal(pane.v.sheet.uuid, uuid);
  return pane;
};
// The rewinds asked for, without the looks before them.
const asked = far =>
  far.asked
    .filter(a => a.op === 'rewind' && !a.dry)
    .map(a => [a.uuid, a.code, a.conversation, a.fork]);
const off = pane =>
  rewindChoices(pane.v.sheet, pane.v.session.state)
    .filter(c => c.off)
    .map(c => c.key);

test('the messages from before the last compaction are known by their rows', async () => {
  const pane = await compacted();
  const { v, cx } = pane;
  assert.deepEqual(
    rewindTargets(v.session.state).map(r => r.uuid),
    ['u3', 'u2', 'u1']
  );
  assert.deepEqual([...compactedAway(v.session.state)], ['u1', 'u2']);
  // A turn compacted in its middle: its own message is from before it too.
  logged(v, cx, 'u', { type: 'user', uuid: 'u4', text: 'fourth' });
  logged(v, cx, 'c', {
    type: 'user',
    uuid: 'u4',
    message: { role: 'user', content: [{ type: 'text', text: 'fourth' }] },
  });
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'compact_boundary',
    uuid: 'cb2',
    compact_metadata: { trigger: 'auto', pre_tokens: 500000 },
  });
  assert.deepEqual(
    [...compactedAway(v.session.state)],
    ['u1', 'u2', 'u3', 'u4']
  );
  // And with no compaction, none is.
  const plain = await realPane({ fixture: 'background.jsonl' });
  assert.ok(rewindTargets(plain.v.session.state).length > 0);
  assert.equal(compactedAway(plain.v.session.state).size, 0);
});

test('its sheet says why the conversation cannot go back there, and offers the code alone', async () => {
  const pane = await on(await compacted(), 'u2');
  assert.deepEqual(off(pane), ['both', 'conversation', 'fork']);
  const shown = texts(sheetView(pane.v, theme));
  assert.ok(shown.includes(COMPACTED_AWAY), shown.join(' | '));
  assert.match(COMPACTED_AWAY, /compact/);
  // Their keys ask nothing of the daemon, there is nothing to click on them, and the sheet stays.
  for (const key of ['1', '2', '4']) await press(pane, key);
  for (const name of ['both', 'conversation', 'fork']) {
    const id = `${pane.v.key}-rw-do-${name}`;
    assert.ok(ids(sheetView(pane.v, theme)).includes(id), name);
    assert.throws(() => click(sheetView(pane.v, theme), id, pane.cx), /nothing to click/, name);
  }
  assert.deepEqual(asked(pane.far), []);
  assert.equal(pane.v.sheet?.uuid, 'u2');
  assert.equal(pane.v.composer.text(), '');
  // The code alone goes back, as a running Claude Code can still do it.
  await press(pane, '3');
  assert.deepEqual(asked(pane.far), [['u2', true, false, false]]);
});

test('a message from after it goes back as before, and its sheet says nothing of it', async () => {
  const pane = await on(await compacted(), 'u3');
  assert.deepEqual(off(pane), []);
  assert.ok(!texts(sheetView(pane.v, theme)).includes(COMPACTED_AWAY));
  await press(pane, '2');
  assert.deepEqual(asked(pane.far), [['u3', false, true, false]]);
  assert.equal(pane.v.composer.text(), 'third');
});

test('the list marks where the compaction was, and a message below it opens the same sheet', async () => {
  const pane = await compacted();
  const { v, cx } = pane;
  await v.runLocal('rewind', '', cx);
  await cx.settle();
  const shown = texts(sheetView(v, theme));
  const at = name => shown.findIndex(text => text.includes(name));
  const mark = at('compact');
  assert.ok(mark >= 0, shown.join(' | '));
  assert.ok(
    at('third') < mark && mark < at('second') && at('second') < at('first'),
    shown.join(' | ')
  );
  // The keys walk the messages, not the mark: down once from the newest is the second.
  await press(pane, 'down');
  await press(pane, 'enter');
  assert.equal(v.sheet.uuid, 'u2');
  assert.deepEqual(off(pane), ['both', 'conversation', 'fork']);
  // Without a compaction the list has no such line.
  const plain = await realPane({ fixture: 'background.jsonl' });
  await plain.v.runLocal('rewind', '', plain.cx);
  await plain.cx.settle();
  assert.ok(
    !texts(sheetView(plain.v, theme)).some(text => text.includes('compact'))
  );
});

test('a compaction that comes while the sheet is open takes the choices away', async () => {
  const pane = await on(await compacted(), 'u3');
  assert.deepEqual(off(pane), []);
  logged(pane.v, pane.cx, 'c', {
    type: 'system',
    subtype: 'compact_boundary',
    uuid: 'cb2',
    compact_metadata: { trigger: 'auto', pre_tokens: 500000 },
  });
  assert.deepEqual(off(pane), ['both', 'conversation', 'fork']);
  await press(pane, '2');
  assert.deepEqual(asked(pane.far), []);
});
