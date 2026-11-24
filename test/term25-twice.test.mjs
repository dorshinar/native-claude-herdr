// tools/test.sh node test/term25-twice.test.mjs
// 25R1: one hand-over at a time for a slot. Enter on "/ship high" clears the box and
// shows nothing while Claude Code ends here (a second or more over ssh). He pressed
// Enter again, or typed /terminal: the pane asked whether a terminal has the
// conversation once, before the stop was awaited, and nothing noted that a hand-over
// was under way. A second terminal opened: two Claude Codes on one conversation, his
// line twice in the first one's prompt, the zoom undone.
// Now the hand-over is ONE record (builtins.js HandOver), from his Enter until its
// terminal is in the app's list and has his line, or it failed: a second Enter or
// /terminal meanwhile is refused with a sentence, and opens and ends nothing.
// The world: test/stubs/term25.mjs (a daemon that takes its time to end Claude Code
// here, an app that lists a terminal late).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './stubs/term25.mjs';

const BEING_OPENED =
  'Not opened in a terminal: one is being opened for this conversation.';
const SHIP = ['/', 's', 'h', 'i', 'p', 'space', 'h', 'i', 'g', 'h'];
const opened = w => w.m.ran('terminal.open').length;

for (const [name, second, line] of [
  ['the same line again', '/ship high', '/ship high'],
  ['/terminal', '/terminal', null],
  ['/terminal with words', '/terminal /doctor', '/doctor'],
])
  test(`Enter on "/ship high", then ${name} while Claude Code is still ending here: refused, said, and one terminal`, async t => {
    const w = await world(t, { stopMs: 2000 });
    await w.line('/ship high', '/ship high');
    assert.equal(w.stops, 1);
    assert.equal(opened(w), 0, 'Claude Code is still ending here');
    assert.equal(w.box(), '');
    assert.equal(w.said(), null);
    await w.passes(500);
    await w.line(second, line);
    assert.equal(w.said(), BEING_OPENED);
    assert.equal(w.stops, 1, 'no second stop is asked of the daemon');
    // (His second line is his again, by either door (25C2: "/terminal /doctor" was
    // gone); plain /terminal is the pane's own command, and gone.)
    assert.equal(w.box(), second === '/terminal' ? '' : second);
    await w.seconds(3);
    assert.equal(opened(w), 1, 'one terminal for one conversation');
    assert.equal(w.lives().length, 1);
    w.prompt();
    await w.seconds(2);
    assert.deepEqual(
      w.typed.map(k => [k.address, ...k.keys]),
      [['t1', ...SHIP]],
      'his line once, in the one terminal'
    );
    assert.deepEqual(
      w.m.ran('pane.zoom'),
      [{ pane: 'p1' }],
      'and the zoom is not undone'
    );
    assert.deepEqual(w.flags, []);
  });

test('…and after Claude Code ended here, before the app lists the terminal', async t => {
  const w = await world(t, { plan: () => ({ listMs: 3000 }) });
  await w.line('/ship high', '/ship high');
  assert.equal(opened(w), 1);
  assert.equal(w.m.v.session.handedOff, true);
  await w.passes(500);
  await w.line('/ship high', '/ship high');
  assert.equal(w.said(), BEING_OPENED);
  assert.equal(w.box(), '/ship high');
  await w.passes(300);
  await w.line('/terminal');
  assert.equal(w.said(), BEING_OPENED);
  await w.seconds(4);
  assert.equal(opened(w), 1);
  // Once it is listed and has his line, the sentence is the one of a conversation that
  // is in a terminal. (He shows both panes again first: the terminal fills the tab.)
  assert.equal(w.typed.length, 1);
  w.unzoom();
  await w.line('/terminal');
  assert.equal(
    w.said(),
    'Not opened in a terminal: this conversation is in one already, and Claude Code still runs there. Go on there, or quit Claude Code there first.'
  );
  assert.equal(opened(w), 1);
  assert.deepEqual(w.flags, []);
});

test('plain /terminal, then Enter on a command before the app lists the terminal: the same', async t => {
  const w = await world(t, { plan: () => ({ listMs: 3000 }) });
  await w.line('/terminal');
  assert.equal(opened(w), 1);
  await w.passes(400);
  await w.line('/ship high', '/ship high');
  assert.equal(w.said(), BEING_OPENED);
  assert.equal(opened(w), 1);
  assert.equal(w.box(), '/ship high');
  await w.seconds(5);
  assert.deepEqual(
    w.typed,
    [],
    'nothing is typed into a terminal that was opened for nothing'
  );
  assert.deepEqual(w.flags, []);
});

test('with no conversation yet: a second Enter while the first line waits for its prompt opens no second terminal', async t => {
  const w = await world(t, { id: null, plan: () => ({ promptMs: 6000 }) });
  await w.line('/theme', '/theme');
  assert.equal(opened(w), 1);
  assert.equal(w.stops, 0, 'nothing ends here: there is no conversation');
  w.unzoom();
  await w.seconds(1);
  await w.line('/theme', '/theme');
  assert.equal(
    w.said(),
    // (25W6: "one is being opened": that terminal is in the list and stands open.)
    'Not opened in a terminal: one was opened from this pane and waits for its prompt.'
  );
  assert.equal(opened(w), 1);
  await w.seconds(7);
  assert.equal(w.typed.length, 1);
  // …and once that one has its line, the next Enter opens the next.
  await w.line('/theme', '/theme');
  assert.equal(opened(w), 2);
});

test('a hand-over that was refused is over: the next Enter is taken', async t => {
  let n = 0;
  const w = await world(t, {
    far: {
      ops: {
        stop: () =>
          (n += 1) === 1
            ? { ok: true, gone: false }
            : { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' },
      },
    },
  });
  await w.line('/ship high', '/ship high');
  assert.equal(
    w.said(),
    'Not opened in a terminal: Claude Code is still running here. Press Enter again in a moment.'
  );
  assert.equal(opened(w), 0);
  w.here = false;
  await w.line('/ship high', '/ship high');
  assert.equal(opened(w), 1);
});

test('a pane that closed in the middle of its hand-over holds nothing up: another pane of the slot opens one', async t => {
  const first = await world(t, { stopMs: Infinity });
  await first.line('/ship high', '/ship high');
  assert.equal(first.stops, 1);
  first.m.v.session.close();
  const w = await world(t);
  await w.line('/ship high', '/ship high');
  assert.equal(w.said(), null);
  assert.equal(opened(w), 1);
});
