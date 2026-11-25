// tools/test.sh node test/term25-back.test.mjs
// 25R2 (= 25H2), 25R3: the way back, whoever learned that the terminal ended.
// Two watchers of one terminal: the typing (builtins.js `typeInto`, twice a second while
// a line waits for its prompt) and `back` (the pane's clock, each second). A Claude Code
// that ended within a second of opening ("No conversation found", not on the PATH, a
// refused flag), or a terminal the app never listed, was never seen by `back`'s look:
// the pane said "Not typed: Claude Code ended…" and stayed "in a terminal" for good;
// after a plain /terminal it said nothing at all. And his clipboard was written "for
// the terminal" where none was.
// Now `back` asks the hand-over's one record (HandOver `wasOpened`): a terminal was
// opened from here, whether a look ever found it or not. And nothing is typed once the
// conversation is here again (25R3).
// The world: test/stubs/term25.mjs, with the daemon's rule that a start beside a Claude
// Code that has the conversation open is refused.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './stubs/term25.mjs';

const ENDED =
  'Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /ship high';
const NOT_LISTED =
  "Not typed in the terminal: no terminal with this conversation appeared in the app's list within 20 seconds. The pane tries to take the conversation back. Your line: /ship high";
// (It was "The terminal did not open, or closed again at once: the app listed none
// with this conversation within 5 seconds. The pane takes the conversation back.":
// nobody knows the first of a terminal the app may list late, and the daemon may
// refuse the second. The typing's words; plain /terminal keeps its five seconds.
// w25, test/w25-late.test.mjs.)
const PLAIN_NOT_LISTED =
  "No terminal with this conversation appeared in the app's list within 5 seconds. The pane tries to take the conversation back.";
const here = w => w.here && !w.m.v.session.handedOff;

// Second by second until the conversation is here again: how many seconds, or null.
async function untilHere(w, most) {
  for (let s = 1; s <= most; s += 1) {
    await w.seconds(1);
    if (here(w)) return s;
  }
  return null;
}

test('a terminal that lives 300 ms ("No conversation found"): the line is his again, and the pane has the conversation again within seconds', async t => {
  const w = await world(t, { plan: () => ({ livesMs: 300 }) });
  w.copy('MINE');
  await w.line('/ship high', '/ship high');
  assert.equal(w.m.v.session.handedOff, true);
  const at = await untilHere(w, 30);
  assert.ok(at !== null && at <= 12, `here again after ${at} s`);
  // (The typing counts its own looks: its line may come two seconds after the clock's.)
  await w.seconds(3);
  assert.equal(w.said(), ENDED);
  assert.equal(w.box(), '/ship high');
  assert.equal(w.m.cx.clipboard, 'MINE');
  assert.deepEqual(w.typed, []);
  assert.equal(w.starts, 1);
  await w.seconds(130);
  assert.equal(w.starts, 1, 'once');
  assert.equal(w.m.cx.clipboard, 'MINE', 'nothing follows at two minutes');
  assert.deepEqual(w.flags, []);
});

test('the same after a plain /terminal: said, and taken back', async t => {
  const w = await world(t, { plan: () => ({ livesMs: 300 }) });
  await w.line('/terminal');
  assert.equal(w.m.v.session.handedOff, true);
  assert.equal(w.said(), null);
  const at = await untilHere(w, 30);
  assert.ok(at !== null && at <= 12, `here again after ${at} s`);
  assert.equal(w.said(), PLAIN_NOT_LISTED);
  assert.equal(w.starts, 1);
  assert.deepEqual(w.flags, []);
});

test('the app never lists a terminal (the open failed): no clipboard, the line is his again, the conversation is taken back', async t => {
  const w = await world(t, { plan: () => ({ listMs: null }) });
  w.copy('MINE');
  await w.line('/ship high', '/ship high');
  assert.equal(w.failed, 1);
  await w.seconds(19);
  assert.equal(w.said(), null, 'the app has twenty seconds to list one');
  assert.equal(w.starts, 0, 'and nothing is taken back before');
  const at = await untilHere(w, 30);
  assert.ok(at !== null && at <= 4, `here again after ${at + 19} s`);
  assert.equal(w.said(), NOT_LISTED);
  assert.equal(w.box(), '/ship high');
  assert.equal(w.m.cx.clipboard, 'MINE');
  assert.deepEqual(w.m.ran('pane.zoom'), []);
  assert.deepEqual(w.flags, []);
});

test('…and after a plain /terminal: said after five seconds, and taken back', async t => {
  const w = await world(t, { plan: () => ({ listMs: null }) });
  await w.line('/terminal');
  await w.seconds(4);
  assert.equal(w.said(), null);
  assert.equal(w.starts, 0);
  const at = await untilHere(w, 30);
  assert.ok(at !== null && at <= 8, `here again after ${at + 4} s`);
  assert.equal(w.said(), PLAIN_NOT_LISTED);
  assert.deepEqual(w.flags, []);
});

test('a terminal the app lists late is waited for: nothing is taken back while it is looked for, nor once it is there', async t => {
  for (const typed of ['/ship high', '/terminal']) {
    const w = await world(t, {
      plan: () => ({ listMs: 3000, promptMs: 60000 }),
    });
    await w.line(typed, typed === '/terminal' ? null : typed);
    await w.seconds(30);
    assert.equal(
      w.starts + w.refused,
      0,
      `${typed}: no start is asked for beside a terminal that lives`
    );
    assert.equal(w.said(), null, typed);
    assert.equal(w.m.v.session.handedOff, true);
    // …and when it ends, the conversation comes back as ever.
    w.end();
    const at = await untilHere(w, 20);
    assert.ok(at !== null && at <= 6, `${typed}: here again after ${at} s`);
    assert.deepEqual(w.flags, [], typed);
  }
});

test('not looked at: it waits, and takes the conversation back when it is looked at', async t => {
  const w = await world(t, { plan: () => ({ livesMs: 300 }) });
  w.look(false);
  await w.line('/terminal');
  await w.seconds(40);
  assert.equal(w.starts, 0);
  assert.equal(w.m.v.session.handedOff, true);
  w.look(true);
  await w.seconds(2);
  assert.equal(w.starts, 1);
  assert.ok(here(w));
});

// (It asked once: seed 2269 of the walk, a terminal listed late that ended before a
// look found it, and the pane said "in a terminal" for good. w25.)
// (26R4: by the fact. Six times, ten seconds apart, and then never again: a Claude
// Code the list never shows that outlived the minute left the pane "in a terminal"
// until his word. Now for as long as the pane is looked at, ever more rarely.)
test('a Claude Code the app does not list still has the conversation: the pane asks again ten seconds later, then twice as long each time, the daemon refuses, and it is asked no oftener', async t => {
  // (Nothing shows the app failing to list a terminal that runs; where it does, the
  // daemon is asked so often: builtins.js `Builtins.wait`.)
  const w = await world(t, { plan: () => ({ listMs: 600000 }) });
  await w.line('/terminal');
  await w.seconds(12);
  assert.equal(w.refused, 1, 'one start asked for, and refused');
  await w.seconds(92);
  assert.equal(w.refused, 4, 'again after 10, 20 and 40 seconds');
  await w.seconds(60);
  assert.equal(w.refused, 5, 'and after 80');
  await w.seconds(120);
  assert.equal(w.refused, 5, 'and no oftener');
  assert.equal(w.starts, 0);
  assert.equal(
    w.m.v.session.handedOff,
    true,
    'the conversation is where it is'
  );
  assert.deepEqual(w.flags, []);
});

test("25R3: a list that misses the terminal for two looks: the daemon refuses the pane's start, and the line is typed where the conversation is", async t => {
  const w = await world(t, { plan: () => ({ promptMs: 8000 }) });
  await w.line('/ship high', '/ship high');
  await w.seconds(2);
  // (He shows both panes: the pane is looked at, and its clock may take the
  // conversation back.)
  w.unzoom();
  w.miss(2500);
  await w.seconds(5);
  assert.equal(
    w.refused,
    1,
    'the pane asked for the conversation, and the daemon said where it is'
  );
  assert.equal(w.m.v.session.handedOff, true);
  await w.seconds(4);
  assert.deepEqual(
    w.typed.map(k => k.address),
    ['t1']
  );
  assert.equal(w.said(), null);
  assert.deepEqual(w.flags, []);
});

test('25R3: a start that did begin here (no daemon rule held it): nothing is typed into the terminal afterwards', async t => {
  // The stand-in without the daemon's rule, as the lens ran it: the start succeeds
  // beside a terminal that lives. Two Claude Codes then, by the world's doing; what the
  // pane still owes is that it types nothing.
  let w = null;
  w = await world(t, {
    plan: () => ({ promptMs: 8000 }),
    far: {
      ops: {
        restart: () => {
          w.here = true;
          w.m.side.daemon = 'live';
          return { ok: true };
        },
      },
      bridge: {
        ensure: () => {
          w.here = true;
          w.m.side.daemon = 'live';
          return {
            start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
            name: 'mc-t',
            cwd: '/w',
            meta: {},
          };
        },
      },
    },
  });
  await w.line('/ship high', '/ship high');
  await w.seconds(2);
  w.unzoom();
  await w.continueHere();
  assert.equal(w.here, true);
  assert.equal(w.m.v.session.handedOff, false);
  await w.seconds(130);
  assert.deepEqual(
    w.typed,
    [],
    'nothing typed once the conversation is here again'
  );
  assert.equal(
    w.said(),
    'Not typed in the terminal: the conversation is here again. Your line: /ship high'
  );
  assert.equal(w.box(), '/ship high');
  assert.equal(w.m.cx.clipboard, null);
});

test('he continues here while the keyboard is brought back for the open: nothing opens beside the conversation', async t => {
  const w = await world(t, { stopMs: 1500, focusMs: 400 });
  await w.line('/ship high', '/ship high');
  w.goTab();
  await w.passes(1600);
  assert.equal(w.m.v.session.handedOff, true, 'Claude Code has ended here');
  assert.equal(
    w.m.ran('terminal.open').length,
    0,
    'the keyboard is asked back first'
  );
  w.home();
  await w.continueHere();
  assert.equal(w.here, true);
  await w.seconds(3);
  assert.equal(w.m.ran('terminal.open').length, 0);
  assert.equal(
    w.said(),
    'Not opened in a terminal: the conversation is here again.'
  );
  assert.equal(w.box(), '/ship high');
  assert.deepEqual(w.flags, []);
});

test('the door asks the same watch: a list that misses the terminal at his Enter opens no second one', async t => {
  const w = await world(t, { plan: () => ({ promptMs: 600000 }) });
  await w.line('/terminal');
  await w.seconds(3);
  w.miss(900);
  await w.line('/terminal /doctor', '/doctor');
  assert.equal(
    w.said(),
    'Not opened in a terminal: this conversation is in one already, and Claude Code still runs there. Go on there, or quit Claude Code there first.'
  );
  assert.equal(w.m.ran('terminal.open').length, 1);
  assert.equal(w.stops, 1);
  assert.deepEqual(w.flags, []);
});
