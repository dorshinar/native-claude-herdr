// /rewind with a message picked: what each of its four choices asks of the daemon, and what
// the pane does once that is done.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { letGo, realPane, stood } from './stubs/pane.mjs';
import { OPS } from './stubs/sheet-data.mjs';

await import('../mod/main.js');
const { sheetKey } = await import('../mod/sheet.js');
const { REWINDS, rewindTargets } = await import('../mod/sheets.js');

// A pane whose rewind sheet shows the choices for the newest message of the person.
// `rewind`: what the daemon answers to the rewind itself (the look before it is OPS').
async function picked(rewind = () => ({ ok: true })) {
  const pane = {};
  pane.far = farSide({
    ops: { rewind: cmd => (cmd.dry ? OPS.rewind : rewind(cmd, pane)) },
  });
  Object.assign(pane, await realPane({ fixture: 'background.jsonl' }));
  await pane.v.runLocal('rewind', '', pane.cx);
  await pane.cx.settle();
  pane.message = rewindTargets(pane.v.session.state)[0];
  sheetKey(stood(pane.v), { key: 'enter' }, pane.cx);
  await pane.cx.settle();
  assert.equal(pane.v.sheet.uuid, pane.message.uuid);
  return pane;
}
const press = async ({ v, cx }, key) => {
  sheetKey(stood(v), { key }, cx);
  await cx.settle();
  letGo(v, cx, key);
};
// The rewinds asked for, without the looks before them.
const asked = far =>
  far.asked
    .filter(a => a.op === 'rewind' && !a.dry)
    .map(({ uuid, code, conversation, fork }) => ({
      uuid,
      code,
      conversation,
      fork,
    }));

test('each of the four choices asks for its own thing', async () => {
  const wanted = {
    both: { code: true, conversation: true, fork: false },
    conversation: { code: false, conversation: true, fork: false },
    code: { code: true, conversation: false, fork: false },
    fork: { code: false, conversation: true, fork: true },
  };
  assert.deepEqual(
    REWINDS.map(([name]) => name),
    Object.keys(wanted)
  );
  for (const [at, [name, label]] of REWINDS.entries()) {
    const pane = await picked();
    await press(pane, String(at + 1));
    assert.deepEqual(
      asked(pane.far),
      [{ uuid: pane.message.uuid, ...wanted[name] }],
      label
    );
    assert.equal(pane.v.sheet, null, label);
    assert.equal(pane.v.error, null, label);
    // The conversation went back to before the message: its words are in the box again.
    // With the code alone it stands, and the box is left as it is.
    assert.equal(
      pane.v.composer.text(),
      name === 'code' ? '' : pane.message.text,
      label
    );
  }
});

test('words already in the box stay when the conversation goes back', async () => {
  const pane = await picked();
  pane.v.composer.input.text = 'half a thought';
  await press(pane, '2');
  assert.equal(pane.v.composer.text(), 'half a thought');
});

test('a choice pressed again while the first is out asks once', async () => {
  let again = 0;
  const pane = await picked((_cmd, p) => {
    // The answer is on its way: the same key once more.
    if ((again += 1) === 1) sheetKey(p.v, { key: '2' }, p.cx);
    return { ok: true };
  });
  await press(pane, '2');
  assert.equal(asked(pane.far).length, 1);
  assert.equal(again, 1);
});

test('a rewind the daemon refused is said, and the choices stay', async () => {
  const pane = await picked(() => ({
    ok: false,
    error: "that message is not in the conversation's file yet",
  }));
  await press(pane, '1');
  assert.equal(
    pane.v.error,
    "Could not rewind: that message is not in the conversation's file yet"
  );
  assert.equal(pane.v.sheet?.what, 'rewind');
  assert.equal(pane.v.sheet.busy, null);
  assert.equal(pane.v.composer.text(), '');
  // Asked again, it goes.
  pane.far.asked.length = 0;
  await press(pane, '1');
  assert.equal(asked(pane.far).length, 1);
});
