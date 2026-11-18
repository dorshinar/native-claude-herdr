// The sheet registry's own rules (mod/sheet.js), with nothing drawn.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { SHEETS, defineSheets, askSheet, sheetTick, wokeSince } = await import('../mod/sheet.js');

defineSheets({ probe: { title: 'Probe', ask: { subtype: 'get_probe' }, tells: 'this' } });

// A pane with a conversation whose Claude Code runs or not, counting what is asked.
function pane({ alive }) {
  const asked = [];
  const v = {
    alive,
    asked,
    sheet: null,
    session: {
      state: { run: { spawnedAt: null } },
      ask: async (request, options) => {
        asked.push({ request, options });
        return v.alive ? { data: { n: asked.length } } : { asleep: true, handedOff: false };
      },
    },
  };
  const jobs = [];
  const cx = { notify() {}, spawn: job => jobs.push(job(cx)) };
  return { v, cx, settle: () => Promise.all(jobs.splice(0)) };
}

test('a sheet that found the conversation asleep asks again once Claude Code runs, and only then', async () => {
  assert.ok(SHEETS.probe);
  const { v, cx, settle } = pane({ alive: false });
  const sheet = (v.sheet = { what: 'probe' });
  await askSheet(v, cx, sheet);
  assert.equal(sheet.asleep, true);
  assert.equal(v.asked.length, 1);
  assert.equal(v.asked[0].options.wake, false);

  // Second after second with nothing new: nothing is asked (no process per tick).
  for (let i = 0; i < 5; i += 1) sheetTick(v, cx);
  await settle();
  assert.equal(v.asked.length, 1);

  // Claude Code was started (a message was sent): asked once more, without waking.
  v.alive = true;
  v.session.state.run.spawnedAt = 1000;
  assert.equal(wokeSince(v, sheet), true);
  sheetTick(v, cx);
  await settle();
  assert.equal(v.asked.length, 2);
  assert.equal(v.asked[1].options.wake, false);
  assert.equal(sheet.asleep, false);
  assert.deepEqual(sheet.data, { n: 2 });

  // Answered: later ticks leave it alone.
  sheetTick(v, cx);
  await settle();
  assert.equal(v.asked.length, 2);
});

test('a conversation that slept, ran and sleeps again is not asked every second', async () => {
  const { v, cx, settle } = pane({ alive: false });
  v.session.state.run.spawnedAt = 500; // it ran before the sheet opened
  const sheet = (v.sheet = { what: 'probe' });
  await askSheet(v, cx, sheet);
  assert.equal(sheet.asleep, true);
  assert.equal(wokeSince(v, sheet), false);
  for (let i = 0; i < 5; i += 1) sheetTick(v, cx);
  await settle();
  assert.equal(v.asked.length, 1);
});
