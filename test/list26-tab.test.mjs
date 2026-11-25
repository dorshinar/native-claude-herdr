// tools/test.sh node test/list26-tab.test.mjs
// 26H6. With no row highlighted the "/" list picks none (25Q5: he typed the whole name
// of another command; or no row's name begins with his word), and Enter does what his
// word says. Tab took the first row all the same: "/doctor", typed whole beside the
// program's /skill-doctor, became "/skill-doctor ": his word replaced by a command the
// list had not highlighted. Now Tab takes no row there: his word stands, with the
// blank Tab puts behind a name.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KEYS, pane, seen } from './stubs/list26.mjs';

test('"/doctor" before Claude Code\'s list, /skill-doctor the one row, none highlighted: Tab writes "/doctor ", and Enter then sends /doctor to Claude Code', async t => {
  const m = await pane(t, { init: true, scan: true });
  m.type('/doctor');
  const s = seen(m);
  assert.deepEqual(
    s.rows.map(row => row.name),
    ['skill-doctor']
  );
  assert.equal(s.high, null);
  KEYS.tab(m);
  assert.equal(m.c.text(), '/doctor ');
  assert.deepEqual(m.did(), []);
  assert.equal(seen(m).drawn, false);
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['claude', 'doctor']]);
});

test('"/theme" while the program is not read, beside a skill "theme-factory": Tab writes "/theme ", and Enter opens the terminal for /theme', async t => {
  const m = await pane(t, { init: true, list: true, extra: true });
  m.type('/theme');
  assert.deepEqual(
    seen(m).rows.map(row => row.name),
    ['theme-factory']
  );
  assert.equal(seen(m).high, null);
  KEYS.tab(m);
  assert.equal(m.c.text(), '/theme ');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['terminal', 'theme']]);
});

test('no row\'s name begins with his word ("/onf": /config has it inside): none highlighted, and Tab writes "/onf "', async t => {
  const m = await pane(t, { init: true, list: true, scan: true });
  m.type('/onf');
  const s = seen(m);
  assert.equal(s.rows[0].name, 'config');
  assert.equal(s.high, null);
  KEYS.tab(m);
  assert.equal(m.c.text(), '/onf ');
});

test('…↓ takes the first row, and Tab then completes that one: his own choice', async t => {
  const m = await pane(t, { init: true, scan: true });
  m.type('/doctor');
  KEYS.down(m);
  assert.equal(seen(m).high.name, 'skill-doctor');
  KEYS.tab(m);
  assert.equal(m.c.text(), '/skill-doctor ');
});

test('a highlighted row is completed as before: "/doct" is "/skill-doctor "', async t => {
  const m = await pane(t, { init: true, scan: true });
  m.type('/doct');
  assert.equal(seen(m).high.name, 'skill-doctor');
  KEYS.tab(m);
  assert.equal(m.c.text(), '/skill-doctor ');
});

test('the blank is typed at the end of his word, wherever the cursor stands, and the cursor goes behind it', async t => {
  const m = await pane(t, { init: true, scan: true });
  m.type('/doctor');
  m.c.setRange({ start: 3, end: 3 });
  KEYS.tab(m);
  assert.equal(m.c.text(), '/doctor ');
  assert.deepEqual(m.c.range(), { start: 8, end: 8 });
});
