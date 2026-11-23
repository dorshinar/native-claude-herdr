// 21T1, 21T2 (the tests lens' mutants that lived): `unbroken` selects again what an
// Enter's break stood in place of while a paste is read; `land`'s two ways for a
// selection made during the read (one that ends at the paste's place, a cursor inside
// the words the paste took the place of).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { onMac as paneOnMac } from './stubs/mac.mjs';
import { holdClock } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};
async function onMac(t) {
  const mac = await paneOnMac(t, {
    far: {
      ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } },
    },
  });
  mac.cx.elapse(3000);
  return mac;
}
async function done(mac) {
  await turns();
  await mac.cx.settle();
}

test('21T1: Enter in a read over a word: the box is as before the key, the word selected again', async t => {
  const mac = await onMac(t);
  const { c } = mac;
  mac.put('fix foo and bar');
  c.setRange({ start: 15, end: 15 });
  await mac.paste(' now');
  c.setRange({ start: 4, end: 7 });
  await mac.enterDown();
  assert.equal(c.text(), 'fix foo and bar');
  assert.deepEqual(c.range(), { start: 4, end: 7 });
});

test('21T1: Enter in a read over a line break alone: that break is selected again', async t => {
  const mac = await onMac(t);
  const { c } = mac;
  mac.put('one\ntwo');
  c.setRange({ start: 7, end: 7 });
  await mac.paste(' x');
  c.setRange({ start: 3, end: 4 });
  await mac.enterDown();
  assert.equal(c.text(), 'one\ntwo');
  assert.deepEqual(c.range(), { start: 3, end: 4 });
});

test("21T2: what he selected up to the paste's place while it was read ends before the paste", async t => {
  const mac = await onMac(t);
  const { c } = mac;
  mac.put('fix the bug in foo and bar');
  c.setRange({ start: 15, end: 15 });
  await mac.paste('PASTE ');
  c.setRange({ start: 12, end: 15 }); // "in "
  await mac.lands();
  await done(mac);
  assert.deepEqual(c.range(), { start: 12, end: 15 });
  mac.type('y');
  assert.equal(c.text(), 'fix the bug yPASTE foo and bar');
});

test('21T2: a cursor inside the words the paste took the place of stands behind the paste', async t => {
  const mac = await onMac(t);
  const { c } = mac;
  mac.put('fix the bug in foo and bar');
  c.setRange({ start: 15, end: 18 }); // "foo"
  await mac.paste('PASTE');
  c.setRange({ start: 16, end: 16 });
  await mac.lands();
  await done(mac);
  mac.type('y');
  assert.equal(c.text(), 'fix the bug in PASTEy and bar');
});

// 21C2: a "!" or "/" line with a file attached at the key is words for Claude already: a
// second file pasted, Enter inside its read, is sent as those words with both files (it
// was refused with the advice to take the file off "to run it").
for (const text of ['!ls', '/clear', 'look at this'])
  test(`21C2: ${JSON.stringify(text)} with a file, a second file pasted, Enter in the read: sent as words`, async t => {
    const mac = await onMac(t);
    const { c, side, v } = mac;
    mac.put(text);
    await mac.paste('one.png');
    await mac.lands('file\t/w/one.png\n');
    await done(mac);
    assert.equal(c.files.length, 1);
    const from = side.asked.length;
    await mac.paste('two.png');
    await mac.enter();
    await mac.lands('file\t/w/two.png\n');
    await done(mac);
    const went = side.asked.slice(from).filter(a => ['user', 'bash', 'control'].includes(a.op));
    assert.deepEqual(went.map(a => a.op), ['user'], v.error ?? '');
    assert.equal(v.error ?? null, null);
  });
