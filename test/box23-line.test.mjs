// tools/test.sh node test/box23-line.test.mjs
// 12C4, 12C5: a "!" line is an entry of the ledger that left the box it was typed in
// (`box` false, as a message's), and goes to the daemon by the one hand a message goes
// by (transport.js `hand`). One thing is the line's own there, and no test held it: a
// message a box sent that got no answer is not written beside the draft at that moment
// (its box takes the words back and says so), a line is, because its box takes it back
// only while it is empty. With the box typed in since, the line is where ↑ brings it
// back, and nothing keeps it as "on its way" for the pane after.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { flush, holdClock, realPane, storage } from './stubs/pane.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');

holdClock();

const types = (v, cx, text) => {
  v.composer.setValue(text);
  v.composer.input.set_selected_range({ start: text.length, end: text.length });
  v.composer.changed(cx);
};
const keptIn = st => JSON.parse(st.get('sending:t') ?? '[]');

// A pane whose "!make test" is with the far side, which has not answered.
async function running(t) {
  const st = storage();
  t.after(() => st.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const calls = [];
  farSide({
    ops: { bash: cmd => new Promise(resolve => calls.push({ cmd, resolve })) },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  types(v, cx, '!make test');
  const going = v.composer.submit(cx, { person: true });
  await cx.settle();
  for (let i = 0; i < 80 && !calls.length; i += 1) await flush();
  assert.equal(calls[0].cmd.command, 'make test');
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.line, m.drafted ?? false]),
    [[calls[0].cmd.uuid, '!make test', true, false]],
    'on its way: kept beside the draft as the line it is'
  );
  const noAnswer = async () => {
    calls[0].resolve({ ok: false, error: 'no answer (sending)' });
    await going;
    await cx.settle();
  };
  return { st, v, cx, uuid: calls[0].cmd.uuid, noAnswer };
}

test('a "!" line that got no answer, the box typed in since: it is kept for ↑ and no longer as one on its way, and the pane after has the draft alone in its box', async t => {
  const { st, v, cx, uuid, noAnswer } = await running(t);
  types(v, cx, 'typed since');
  await noAnswer();
  assert.equal(v.composer.text(), 'typed since');
  assert.match(String(v.error), /^Not run: .*The shell command is kept: ↑ in an empty box brings it back\.$/);
  // (14R1: kept beside the draft as one for ↑, `up`: the walk back is the pane's memory,
  // and the pane after had nothing of what the line called kept.)
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.line, m.up, m.drafted ?? false]),
    [[uuid, '!make test', true, true, false]]
  );
  v.composer.saveDraft();
  v.session.close();
  const next = await realPane();
  t.after(() => next.v.session.close());
  assert.equal(next.v.composer.text(), 'typed since', 'not in the box, and no shell line of the draft');
  assert.equal(next.v.composer.sent[0], '!make test', 'where ↑ brings it back');
  assert.match(String(next.v.error), /^"!make test" was sent, and nothing said that it ran: look above\. It is kept: ↑/);
});

test('…the box still empty: the line is in it again, kept for its name', async t => {
  const { st, v, uuid, noAnswer } = await running(t);
  await noAnswer();
  assert.equal(v.composer.text(), '!make test');
  assert.deepEqual(
    keptIn(st).map(m => [m.uuid, m.text, m.line, m.drafted ?? false]),
    [[uuid, '!make test', true, true]]
  );
});
