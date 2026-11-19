// tools/test.sh node test/keys7-words.test.mjs
// Words the pane shows. The box's own line (why the last message did not go) was one line
// in the row of the controls, cut at about 75 characters: of "Not sent: another Claude
// Code (pid N …) still works on this conversation: `kill N` there, then send that again"
// the part cut was what to do. It has a row of its own and wraps, as the pane's line does.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements, texts } from './stubs/tree.mjs';

holdClock();

const LONG =
  'Not sent: another Claude Code (pid 41234, started 14:02 in a terminal) still works on this conversation: `kill 41234` there, then send that again';

// The element with this id, and the names of what was called on it.
const named = (root, id) => {
  const el = elements(root).find(one =>
    one.calls.some(([n, a]) => n === 'id' && a[0] === id)
  );
  return el ? { el, calls: el.calls.map(([n]) => n) } : null;
};

test("the box's own error line is not cut: it wraps in a row of its own, the instruction at its end on screen", async () => {
  farSide();
  const { v } = await realPane();
  v.composer.error = LONG;
  const box = v.composer.render(v.t);
  const line = named(box, `${v.key}-box-error`);
  assert.ok(line, 'the line is drawn');
  assert.ok(
    line.el.calls.some(([n, a]) => n === 'child' && a[0] === LONG),
    'with all its words'
  );
  assert.ok(texts(box).includes(LONG));
  for (const cut of ['truncate', 'max_w', 'line_clamp', 'whitespace_nowrap'])
    assert.equal(line.calls.includes(cut), false, cut);
  assert.ok(line.calls.includes('w_full'), 'as wide as the box');
  // A row of the box itself: not in the row of the controls, where the mode and the
  // model stand beside it and leave it what room there is.
  const rows = named(box, `${v.key}-box`)
    .el.calls.filter(([n]) => n === 'child')
    .map(([, a]) => elements(a[0])[0]);
  assert.ok(
    rows.some(row => row.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-box-error`)),
    'one of the box\'s own rows'
  );
});

test('without an error the box draws no such line', async () => {
  farSide();
  const { v } = await realPane();
  assert.equal(named(v.composer.render(v.t), `${v.key}-box-error`), null);
});

// -- /help ------------------------------------------------------------------------------------------

test('/help names the Mac keys for Home and End, as it does for PgUp and PgDn', async () => {
  const { KEYS } = await import('../mod/commands.js');
  const row = KEYS.find(k => /^PgUp PgDn/.test(k.label ?? ''));
  assert.match(row.label, /\(Mac: fn\+↑ fn\+↓\)/);
  assert.match(row.help, /Home, End \(Mac: fn\+← fn\+→\) too, while the keyboard is not in the box/);
});
