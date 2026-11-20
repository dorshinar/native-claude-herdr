// tools/test.sh node test/mention11-rewind.test.mjs
// 6Q7: which messages the conversation cannot go back to is the daemon's to say (by the
// session's file: what Claude Code picks up). The pane told it by where a row stands,
// before or after the last "Conversation compacted": wrong for a message typed before a
// compaction and taken in after it, and for the first message of all (the daemon
// allows both). The look before a rewind brings the daemon's answer (`kept`), for the
// message's sheet and for the list; where it gives none, the rows' places stand.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { logged, realPane, stood } from './stubs/pane.mjs';
import { OPS } from './stubs/sheet-data.mjs';
import { texts, theme } from './stubs/tree.mjs';

await import('../mod/main.js');
const { sheetKey, sheetView } = await import('../mod/sheet.js');
const { COMPACTED_AWAY, compactedAway, rewindChoices } = await import('../mod/sheets.js');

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

// A pane whose conversation was compacted between its second and third message, over a
// daemon that answers a look with `kept` (null: with nothing of it, as an earlier build).
async function compacted(kept) {
  const pane = {};
  const says = cmd => {
    const named = cmd.uuid ? [cmd.uuid] : (cmd.uuids ?? []);
    const about = kept && Object.fromEntries(named.filter(u => u in kept).map(u => [u, kept[u]]));
    return cmd.uuid ? { ...OPS.rewind, ...(about ? { kept: about } : {}) } : { ok: true, kept: about };
  };
  pane.far = farSide({ ops: { rewind: cmd => (cmd.dry ? says(cmd) : { ok: true }) } });
  Object.assign(pane, await realPane());
  const { v, cx } = pane;
  logged(v, cx, 'b', { type: 'bridge' });
  logged(v, cx, 'b', { type: 'history_begin', count: 7 });
  for (const line of [
    said('user', 'u1', 'first'),
    said('assistant', 'a1', 'one'),
    said('user', 'u2', 'second'),
    said('assistant', 'a2', 'two'),
    BOUNDARY,
    said('user', 'u3', 'third'),
    said('assistant', 'a3', 'three'),
  ])
    logged(v, cx, 'h', line);
  logged(v, cx, 'b', { type: 'history_end' });
  return pane;
}
const on = async (pane, uuid) => {
  pane.v.openRewind(pane.cx, pane.v.session.state.byId.get(`user:${uuid}`));
  await pane.cx.settle();
  return pane;
};
const off = pane =>
  rewindChoices(pane.v.sheet, pane.v.session.state)
    .filter(c => c.off)
    .map(c => c.key);
const looks = far => far.asked.filter(a => a.op === 'rewind' && a.dry).map(a => a.uuid ?? a.uuids);

test('6Q7 a message’s sheet goes by the daemon’s word, whichever side of the compaction its row stands on', async () => {
  // Its row stands before the compaction, and Claude Code took it in after: it can go back.
  const taken = await on(await compacted({ u2: true, u3: true }), 'u2');
  assert.deepEqual(off(taken), []);
  assert.ok(!texts(sheetView(taken.v, theme)).includes(COMPACTED_AWAY));
  sheetKey(stood(taken.v), { key: '2' }, taken.cx);
  await taken.cx.settle();
  assert.deepEqual(
    taken.far.asked.filter(a => a.op === 'rewind' && !a.dry).map(a => [a.uuid, a.conversation]),
    [['u2', true]]
  );
  // Its row stands after it, and Claude Code does not have what it came after: it cannot.
  const gone = await on(await compacted({ u2: false, u3: false }), 'u3');
  assert.deepEqual(off(gone), ['both', 'conversation', 'fork']);
  assert.ok(texts(sheetView(gone.v, theme)).includes(COMPACTED_AWAY));
  // A daemon that says nothing of it (an earlier build): by where the row stands.
  const old = await on(await compacted(null), 'u2');
  assert.deepEqual(off(old), ['both', 'conversation', 'fork']);
});

test('6Q7 the list asks once for all its messages and marks them by the answer', async () => {
  const pane = await compacted({ u1: true, u2: false, u3: true });
  const { v, cx } = pane;
  await v.runLocal('rewind', '', cx);
  await cx.settle();
  assert.deepEqual(looks(pane.far), [['u3', 'u2', 'u1']]);
  assert.deepEqual([...compactedAway(v.session.state, v.sheet.looked)], ['u2']);
  const shown = texts(sheetView(v, theme));
  const at = name => shown.findIndex(text => text.includes(name));
  assert.ok(at('third') < at('compact') && at('compact') < at('second'), shown.join(' | '));
  // (One below that line can be gone back to, by the daemon's word: the line says so.)
  assert.ok(
    shown.includes(
      'From before the last compaction: the conversation cannot go back to the dimmed ones'
    )
  );
  // None is away by the daemon's word: no such line, whatever the rows' places say.
  const all = await compacted({ u1: true, u2: true, u3: true });
  await all.v.runLocal('rewind', '', all.cx);
  await all.cx.settle();
  assert.ok(!texts(sheetView(all.v, theme)).some(text => text.includes('compact')));
  // A daemon of an earlier build is not asked what it does not know: the rows' places.
  const old = await compacted(null);
  old.v.session.stale = true;
  await old.v.runLocal('rewind', '', old.cx);
  await old.cx.settle();
  assert.deepEqual(looks(old.far), []);
  assert.deepEqual([...compactedAway(old.v.session.state, old.v.sheet.looked)], ['u1', 'u2']);
});

test('6Q7 an answer is of the conversation as it was compacted then: a later compaction takes it back', async () => {
  const pane = await on(await compacted({ u2: true, u3: true }), 'u3');
  assert.deepEqual(off(pane), []);
  logged(pane.v, pane.cx, 'c', {
    type: 'system',
    subtype: 'compact_boundary',
    uuid: 'cb2',
    compact_metadata: { trigger: 'auto', pre_tokens: 500000 },
  });
  assert.deepEqual(off(pane), ['both', 'conversation', 'fork']);
});
