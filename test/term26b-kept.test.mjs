// tools/test.sh node test/term26b-kept.test.mjs
// 26T4: his line on its way into a terminal's prompt is kept beside the draft from his
// Enter until it is typed or his again (26H12: composer.js `toTerminal`), for the pane
// that opens if this one closes meanwhile. Two lines of that lived every test:
//   - commands.js `openInTerminal`: `box.release` once the line IS typed. Without it the
//     line stayed kept, and the next pane said "Back in the box: the pane closed while
//     this line waited to be typed in a terminal: /ship high" of a line that stood in
//     the terminal's prompt, with the line in its box for a second Enter.
//   - composer.js `leftPlaced`: such a line, where it is all there is and the box is
//     free, stands in the box AS HE TYPED IT. Without it a line that begins as a
//     command of the pane's own ("/terminal /doctor", the other door) came back as a
//     paste's token: "[Pasted text #1 +1 lines]" under a sentence that names the
//     line, and under the pane's own note that Enter says it to Claude as words.
//     (A line that begins as Claude Code's, "/ship high", stood as typed either way:
//     the first scenario here held nothing of that rule.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './stubs/term25.mjs';

const SHIP = '/ship high';
const WAITED =
  'Back in the box: the pane closed while this line waited to be typed in a terminal: /ship high. Look there before you run it again.';

async function made(t, how = {}) {
  const w = await world(t, { keeps: true, ...how });
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  return w;
}
const spoken = async w => (await w.ends()).map(f => `${f.name}: ${f.what}`);

test('a line that WAS typed into its terminal is kept no longer: the pane that opens after says nothing of it and has an empty box', async t => {
  const w = await made(t, { plan: () => ({ promptMs: 1000 }) });
  await w.line(SHIP, SHIP);
  await w.seconds(5);
  assert.deepEqual(
    w.typed.map(k => k.text),
    [SHIP],
    'typed there'
  );
  await w.reload();
  await w.seconds(2);
  assert.equal(w.box(), '');
  assert.doesNotMatch(w.said() ?? '', /waited to be typed/);
  assert.equal(w.said(), null);
  assert.deepEqual(await spoken(w), []);
});

test('…nor one that came back into the box, or was said: only one still on its way is', async t => {
  // (No terminal ever appears: the line is his again after the list's twenty seconds.)
  const w = await made(t, { plan: () => ({ listMs: null }) });
  await w.line(SHIP, SHIP);
  await w.seconds(22);
  assert.equal(w.box(), SHIP, 'back in the box');
  w.wipe();
  await w.reload();
  await w.seconds(2);
  assert.equal(w.box(), '');
  assert.doesNotMatch(w.said() ?? '', /waited to be typed/);
});

test("a line still on its way when the pane closes: in the next pane's free box AS HE TYPED IT, under the sentence that names it, and Enter runs it as the command it is", async t => {
  const w = await made(t, { stopMs: 4000, plan: () => ({ promptMs: 1000 }) });
  await w.line(SHIP, SHIP);
  await w.seconds(1);
  assert.equal(w.box(), '', 'on its way: Claude Code is ending here');
  await w.reload();
  await w.seconds(1);
  assert.equal(w.box(), SHIP, 'the line itself, no token of a paste');
  assert.equal(w.said(), WAITED);
  // Claude Code has ended here meanwhile, nobody opened a terminal, and the pane
  // takes the conversation back; then his Enter hands it over, his line typed there.
  await w.seconds(30);
  assert.equal(w.here, true);
  w.entering(w.box(), SHIP);
  await w.enter();
  await w.seconds(8);
  assert.deepEqual(
    w.typed.map(k => k.text),
    [SHIP]
  );
  assert.deepEqual(
    w.told.map(m => m.text),
    [],
    'nothing of it was said to Claude as words'
  );
  assert.deepEqual(await spoken(w), []);
});

test('…and by the other door ("/terminal /doctor"): the line as he typed it, no token of a paste, and Enter is /terminal again', async t => {
  const DOCTOR = '/terminal /doctor';
  const w = await made(t, { stopMs: 4000, plan: () => ({ promptMs: 1000 }) });
  await w.line(DOCTOR, '/doctor');
  await w.seconds(1);
  await w.reload();
  await w.seconds(1);
  assert.equal(w.box(), DOCTOR);
  assert.equal(
    w.said(),
    'Back in the box: the pane closed while this line waited to be typed in a terminal: /terminal /doctor. Look there before you run it again.'
  );
  await w.seconds(30);
  assert.equal(w.here, true);
  w.entering(w.box(), '/doctor');
  await w.enter();
  await w.seconds(8);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/doctor']
  );
  assert.deepEqual(
    w.told.map(m => m.text),
    []
  );
  assert.deepEqual(await spoken(w), []);
});
