// tools/test.sh node test/term25-beside.test.mjs
// 25A1, 25A2: where the terminal opens, and that it is shown alone once.
// 25A1: `terminal.open` with a place names no pane: it splits the pane that has the
// keyboard when it is asked (ref/AGENTS.md), and the pane asks when Claude Code has
// ended here, a second or more after his Enter. He went to another tab meanwhile: the
// terminal split and zoomed over the pane he was at there, with his line typed. With
// the keyboard in a layout's terminal block the open fails, after Claude Code already
// ended here. Now the pane notes which pane it is at his Enter (builtins.js `paneNow`),
// asks the keyboard back where the app names another pane by then (`pane.focus`), and
// asks for the terminal once the app names this pane; where that does not come, it
// says so, opens nothing, and takes the conversation back.
// 25A2: `pane.zoom` is a toggle. Where he had the native pane zoomed and the app shows
// the new terminal zoomed in its place, the pane's ask un-zoomed it. Asked now only
// where the terminal's pane is not shown alone already.
// The world: test/stubs/term25.mjs (the app splits the pane that has the keyboard).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './stubs/term25.mjs';

const asked = w => w.m.app.map(call => call[0]);
const here = w => w.here && !w.m.v.session.handedOff;

test('he goes to another tab while Claude Code ends here: the keyboard is asked back to this pane first, and the terminal opens beside it', async t => {
  const w = await world(t, { stopMs: 1500, focusMs: 100 });
  await w.line('/theme', '/theme');
  w.goTab();
  await w.seconds(4);
  assert.deepEqual(asked(w).slice(0, 2), ['pane.focus', 'terminal.open']);
  assert.deepEqual(w.m.ran('pane.focus'), [{ pane: 'p0' }]);
  assert.equal(w.terms.length, 1);
  assert.equal(
    w.terms[0].beside,
    'p0',
    'beside this pane, not the one he was at'
  );
  assert.equal(w.terms[0].tab, 'tab1');
  w.prompt();
  await w.seconds(2);
  assert.deepEqual(
    w.typed.map(k => [k.address, k.text]),
    [['t1', '/theme']]
  );
  assert.deepEqual(w.flags, []);
});

test('the keyboard in a terminal block of the layout by then: the same, where the open would have failed', async t => {
  const w = await world(t, { stopMs: 1500 });
  await w.line('/theme', '/theme');
  w.block();
  await w.seconds(4);
  assert.equal(w.failed, 0);
  assert.equal(w.terms[0]?.beside, 'p0');
  assert.deepEqual(w.flags, []);
});

test('the keyboard still here: nothing is asked of the app before the open', async t => {
  const w = await world(t, { stopMs: 1500 });
  await w.line('/theme', '/theme');
  await w.seconds(3);
  assert.equal(asked(w)[0], 'terminal.open');
  assert.deepEqual(w.m.ran('pane.focus'), []);
});

test('the keyboard does not come back: nothing is opened, the pane says so, his line is his again, and the conversation is taken back', async t => {
  const w = await world(t, { stopMs: 1500, focusMs: Infinity });
  await w.line('/theme', '/theme');
  w.goTab();
  await w.seconds(6);
  assert.deepEqual(w.m.ran('pane.focus'), [{ pane: 'p0' }], 'asked once');
  assert.equal(w.m.ran('terminal.open').length, 0);
  assert.equal(
    w.said(),
    'Not opened in a terminal: this pane did not get the keyboard back, and the terminal would open beside another pane. The pane takes the conversation back.'
  );
  assert.equal(w.box(), '/theme');
  assert.equal(w.starts, 0, 'not while nobody looks at the pane');
  // He comes back to the pane: it is looked at, and has the conversation again.
  w.home();
  await w.seconds(4);
  assert.ok(here(w), 'here again');
  assert.equal(w.starts, 1);
  assert.deepEqual(w.flags, []);
});

test('a send with the keyboard elsewhere at that moment: the pane does not say which pane it is, and the terminal opens where the keyboard is, as before', async t => {
  const w = await world(t, { id: null, focusMs: Infinity });
  w.goTab();
  // (A send nobody pressed Enter for in this pane's box: the keyboard is elsewhere, the
  // pane does not say which pane it is, and the terminal opens where the keyboard is,
  // as it always did.)
  w.m.type('/theme');
  await w.m.enter();
  await w.over('Enter', true);
  assert.deepEqual(w.m.ran('pane.focus'), []);
  assert.equal(w.m.ran('terminal.open').length, 1);
});

test('25A2: the native pane was zoomed and the app shows the new terminal zoomed in its place: pane.zoom is not asked, and the terminal stays shown alone', async t => {
  const w = await world(t, { carries: true });
  w.zoomNative();
  await w.line('/theme', '/theme');
  await w.seconds(1);
  assert.deepEqual(w.m.ran('pane.zoom'), []);
  assert.equal(w.terms[0].zoomed, true);
  w.prompt();
  await w.seconds(2);
  assert.equal(w.typed.length, 1);
  assert.equal(
    w.terms[0].zoomed,
    true,
    'typed into, the terminal still fills the tab'
  );
  assert.deepEqual(w.flags, []);
});

test('25A2: an app that shows the new terminal beside: asked once', async t => {
  for (const zoomedBefore of [false, true]) {
    const w = await world(t, { carries: false });
    if (zoomedBefore) w.zoomNative();
    await w.line('/theme', '/theme');
    await w.seconds(1);
    assert.deepEqual(w.m.ran('pane.zoom'), [{ pane: 'p1' }]);
    assert.equal(w.terms[0].zoomed, true);
    w.m.v.session.close();
  }
});

// (25T4: it was "…only where the pane's own ask showed the terminal alone": shown alone
// by the app in the place of his zoomed pane, the terminal was left over the pane that
// said "Type it there yourself". The walk's `hidden`, seeds 1685 and 2445.)
test('25A2: a line that is not typed shows both panes again, whoever showed the terminal alone: the pane that says so is seen', async t => {
  // Shown alone by the app (he had the tab zoomed): one ask, which shows both.
  const carried = await world(t, { carries: true });
  carried.zoomNative();
  await carried.line('/ship +bot', '/ship +bot');
  await carried.seconds(2);
  assert.deepEqual(carried.m.ran('pane.zoom'), [{ pane: 'p1' }]);
  assert.equal(carried.terms[0].zoomed, false);
  assert.equal(carried.covered(), false);
  assert.match(carried.said(), /Type it there yourself \(it is on the clipboard\): \/ship \+bot$/);
  assert.equal(carried.m.cx.clipboard, '/ship +bot');
  assert.deepEqual(carried.flags, []);
  carried.m.v.session.close();
  // Shown alone by the pane: both again.
  const w = await world(t, { carries: false });
  await w.line('/ship +bot', '/ship +bot');
  await w.seconds(2);
  assert.deepEqual(w.m.ran('pane.zoom'), [{ pane: 'p1' }, { pane: 'p1' }]);
  assert.equal(w.terms[0].zoomed, false);
  assert.match(
    w.said(),
    /^Not typed in the terminal: it has a character the pane cannot type there \(\+\)\. Type it there yourself/
  );
});
