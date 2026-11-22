// tools/test.sh node test/main13-keys.test.mjs
// Pass 13: a key that picked a row of a sheet may still be down when the box has the
// keyboard (13H2); the scripted send waits for a paste under way before it asks what
// the box holds (13H4).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { openSheet, sheetKey } = await import('../mod/sheet.js');
const { SCRIPTED } = await import('../mod/commands.js');

holdClock();

const FIRST = 400; // a held key's first repeat comes about this long after it went down
const NEXT = 33; // and the ones after it this far apart
// The kit's own Enter in the box: a line break, "change", "submit".
async function enter({ v, cx }) {
  const box = v.composer.input;
  box.replace('\n');
  box.say('change', {});
  box.say('submit', {});
  await cx.settle();
}
const sent = far => far.asked.filter(a => a.op === 'user' || a.op === 'bash').map(a => a.text ?? a.command);

test('13H2: Enter on a row of the earlier conversations, held: its repeats in the box send nothing of the draft', async t => {
  const far = farSide();
  const pane = await realPane();
  const { v, cx } = pane;
  t.after(() => v.session.close());
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  c.setText('half a thought, not meant to go yet', cx);
  v.render(cx);
  cx.elapse(1000);
  const sessions = [{ id: 'another-conversation', title: 'x', mtime: 1 }];
  openSheet(v, 'resume', { data: true, sessions }, cx);
  v.sheet.sessions = sessions;
  v.render(cx);
  cx.elapse(1000);
  sheetKey(v, { key: 'enter', modifiers: {} }, cx);
  await cx.settle();
  assert.equal(v.sheet ?? null, null, 'the list closed: the row was picked');
  cx.elapse(FIRST);
  for (let i = 0; i < 3; i += 1) {
    await enter(pane);
    cx.elapse(NEXT);
  }
  assert.deepEqual(sent(far), []);
  assert.equal(c.text(), 'half a thought, not meant to go yet');
});

test('13H4: the scripted send while a paste is under way waits for it, and sends no shell line the paste brought', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.input.focus();
  let land;
  c.pasting = new Promise(resolve => (land = resolve)).then(() => {
    c.input.replace('!touch /tmp/ran-by-send');
    c.changed(cx);
    c.pasting = null;
  });
  const going = SCRIPTED.send(v, null, cx);
  await cx.settle();
  land();
  await going;
  await cx.settle();
  assert.deepEqual(sent(far), []);
  assert.match(v.error ?? '', /^Not sent: press Enter in the pane/);
  assert.equal(c.text(), '!touch /tmp/ran-by-send');
});
