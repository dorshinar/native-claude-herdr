// tools/test.sh node test/w25-doors.test.mjs
// 25W6: the hand-over's sentences, each true where it shows, and saying what he can DO.
//
//   - "…Claude Code is still running here. Try /terminal again in a moment." where he
//     typed "/terminal /doctor now": a bare /terminal would type nothing, and his line
//     is back in the box: "Press Enter again in a moment." at both doors with a line;
//     "Run /terminal again in a moment." where he typed only /terminal (the box is empty).
//   - "…this pane did not get the keyboard back, and the terminal would open beside
//     another pane." said nothing to do: "Press Enter again." (or "Run /terminal again.").
//   - "one is being opened from this pane." also stood for two minutes while that
//     terminal was open and waited at a question of its own: "one was opened from this
//     pane and waits for its prompt." The record tells the two apart: its terminal was
//     in the app's list (`seen`).
//   - Enter on a command's name under a card or in a turn names the command he typed;
//     /terminal with words is his own word to end Claude Code here and is not refused so.
//
// And what the daemon half's lens left (d25b): the daemon answers GOING ("this
// conversation is being put to sleep: send that again") to `stop --handoff` and to
// `/add-dir` behind its last word (bridge.py, read: op "stop" and "adddir"). What the
// pane does then was read, not run:
//   - gone at the second asking: the pane tells the slot itself (`handed`), the
//     conversation is in a terminal, the terminal opens; /add-dir starts a daemon for it;
//   - STILL going after the pane's eight seconds: the daemon's sentence came through as
//     it is ("Claude Code could not be stopped here (… send that again)"; "Not added: …
//     send that again", where nothing was sent). Now each says what he can do.
// The stand-in answers what bridge.py's text says; that a daemon can stay on its last
// word for more than eight seconds is backed by nothing (a slow end over ssh).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './stubs/term25.mjs';

const GOING = 'this conversation is being put to sleep: send that again';
const STILL = 'Not opened in a terminal: Claude Code is still running here.';
const KEYBOARD =
  'Not opened in a terminal: this pane did not get the keyboard back, and the terminal would open beside another pane.';

// (A pane of the slot "t" closes with its test: a hand-over is its slot's.)
async function made(t, how) {
  const w = await world(t, how);
  t.after(() => w.m.v.session.close());
  return w;
}
const opened = w => w.m.ran('terminal.open').length;
const told = (w, verb) =>
  w.m.side.asked.filter(a => a.to === 'bridge' && a.verb === verb).length;
const sent = (w, op) =>
  w.m.side.asked.filter(a => a.to === 'daemon' && a.op === op).length;

// A stop that is refused the first time and taken the second.
const refusedOnce = () => {
  let n = 0;
  return () =>
    (n += 1) === 1
      ? { ok: true, gone: false }
      : { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' };
};

test('25W6: Claude Code still runs here, a line in the box by either door: "Press Enter again in a moment.", and that Enter does it', async t => {
  for (const [typed, line] of [
    ['/ship high', '/ship high'],
    ['/terminal /ship high', '/ship high'],
  ]) {
    const w = await made(t, { far: { ops: { stop: refusedOnce() } } });
    await w.line(typed, line);
    assert.equal(w.said(), `${STILL} Press Enter again in a moment.`, typed);
    assert.equal(w.box(), typed, 'his line is in the box');
    assert.equal(opened(w), 0);
    // He does as it says.
    w.here = false;
    await w.enter();
    await w.seconds(3);
    assert.equal(opened(w), 1, typed);
    assert.deepEqual(
      w.typed.map(k => k.text),
      [line],
      typed
    );
    w.m.v.session.close();
  }
});

test('25W6: Claude Code still runs here, and he typed only /terminal: "Run /terminal again in a moment." (the box is empty: an Enter would do nothing)', async t => {
  const w = await made(t, { far: { ops: { stop: refusedOnce() } } });
  await w.line('/terminal');
  assert.equal(w.said(), `${STILL} Run /terminal again in a moment.`);
  assert.equal(w.box(), '');
  assert.equal(opened(w), 0);
  w.here = false;
  await w.line('/terminal');
  assert.equal(opened(w), 1);
});

test('25W6: the keyboard did not come back: the sentence says what to do, by what the box holds', async t => {
  // A line: it is in the box again.
  const w = await made(t, { stopMs: 1500, focusMs: Infinity });
  await w.line('/theme', '/theme');
  w.goTab();
  await w.seconds(6);
  assert.equal(
    w.said(),
    `${KEYBOARD} The pane takes the conversation back. Press Enter again.`
  );
  assert.equal(w.box(), '/theme');
  assert.equal(opened(w), 0);
  // He comes back and does as it says: the terminal opens beside this pane.
  w.home();
  await w.enter();
  await w.seconds(4);
  assert.equal(opened(w), 1);
  assert.equal(w.terms[0].beside, 'p0');
  w.m.v.session.close();
  // Only /terminal: the box is empty.
  const bare = await made(t, { stopMs: 1500, focusMs: Infinity });
  await bare.line('/terminal');
  bare.goTab();
  await bare.seconds(6);
  assert.equal(
    bare.said(),
    `${KEYBOARD} The pane takes the conversation back. Run /terminal again.`
  );
  assert.equal(bare.box(), '');
  bare.m.v.session.close();
  // With no conversation yet nothing left this pane.
  const none = await made(t, { id: null, focusMs: Infinity });
  none.type('/theme');
  none.entering('/theme', '/theme');
  await none.m.enter();
  none.goTab();
  await none.over('Enter', true);
  await none.seconds(2);
  if (opened(none) === 0)
    assert.equal(none.said(), `${KEYBOARD} Press Enter again.`);
});

test('25W6: a second Enter while one is under way: "is being opened" until its terminal is in the app\'s list, then "was opened … and waits for its prompt"', async t => {
  // Not in the list yet (the app takes three seconds).
  const early = await made(t, {
    id: null,
    plan: () => ({ listMs: 3000, promptMs: 6000 }),
  });
  await early.line('/theme', '/theme');
  await early.seconds(1);
  await early.line('/theme', '/theme');
  assert.equal(
    early.said(),
    'Not opened in a terminal: one is being opened from this pane.'
  );
  assert.equal(opened(early), 1);
  early.m.v.session.close();
  // In the list, its Claude Code not at its prompt (a question of its own, say).
  const w = await made(t, { id: null, plan: () => ({ promptMs: 6000 }) });
  await w.line('/theme', '/theme');
  w.unzoom();
  await w.seconds(1);
  assert.equal(w.lives().length, 1, 'the terminal stands open');
  await w.line('/theme', '/theme');
  assert.equal(
    w.said(),
    'Not opened in a terminal: one was opened from this pane and waits for its prompt.'
  );
  assert.equal(w.box(), '/theme');
  assert.equal(opened(w), 1);
  w.m.v.session.close();
  // With a conversation, Claude Code still ending here: nothing is in any list yet.
  const still = await made(t, { stopMs: 2000 });
  await still.line('/ship high', '/ship high');
  await still.line('/ship high', '/ship high');
  assert.equal(
    still.said(),
    'Not opened in a terminal: one is being opened for this conversation.'
  );
  // …and once the terminal has the conversation in the list, the door's own sentence.
  await still.seconds(4);
  still.unzoom();
  await still.line('/terminal');
  assert.match(
    still.said(),
    /^Not opened in a terminal: this conversation is in one already/
  );
  assert.equal(opened(still), 1);
});

test('25W6: Enter on a command of the terminal\'s in a turn or under a card names the command he typed; "/terminal /bug x" is his word to end Claude Code here', async t => {
  const w = await made(t);
  w.m.v.session.state.run.state = 'running';
  await w.line('/bug the list flickers', null);
  assert.equal(
    w.said(),
    'Not opened in a terminal: /bug runs in a terminal, and Claude Code would end here in the middle of its work. Stop Claude or wait, then press Enter again.'
  );
  assert.equal(w.box(), '/bug the list flickers');
  assert.equal(w.stops, 0);
  // Another name of the same command, as he typed it.
  await w.line('/share the list flickers', null);
  assert.match(
    w.said(),
    /^Not opened in a terminal: \/share runs in a terminal, /
  );
  // The other door: no sentence about a name, least of all "/terminal runs in a terminal".
  await w.line('/terminal /bug the list flickers', '/bug the list flickers');
  assert.ok(!/runs in a terminal/.test(w.said() ?? ''), w.said());
  assert.equal(w.stops, 1, 'Claude Code is asked to end here');
});

test('25W6: he typed something else while Claude Code was ending here: the sentence does not say "Press Enter" over other words: his line is kept for ↑', async t => {
  let answer;
  const w = await made(t, { far: { ops: { stop: () => new Promise(resolve => (answer = resolve)) } } });
  await w.line('/ship high', '/ship high');
  assert.equal(w.box(), '');
  w.type('typed meanwhile');
  answer({ ok: true, gone: false });
  await w.over('the stop is answered');
  assert.equal(w.said(), `${STILL} Your line is kept: ↑ in an empty box brings it back.`);
  assert.equal(w.box(), 'typed meanwhile', 'what he typed since is not written over');
  // …and it does.
  w.wipe();
  w.m.c.listKey('up', w.m.cx);
  await w.over('↑', true);
  assert.equal(w.box(), '/ship high');
});

// -- GOING ------------------------------------------------------------------------------------

// A daemon on its last word: it answers GOING to `op`, and is gone a moment later
// (`after`: so many askings; Infinity: it never goes). `note`: what the slot says of
// where the conversation went, once the daemon is gone.
function lastWord(op, after, note = null) {
  const at = { w: null, asked: 0 };
  const answer = () => {
    at.asked += 1;
    if (at.asked >= after) {
      at.w.m.side.daemon = 'dead';
      at.w.here = false;
      at.w.note = note;
    }
    return { ok: false, error: GOING };
  };
  return { at, ops: { [op]: answer } };
}

test('d25b: GOING to `stop --handoff`, the daemon gone at the second asking: the slot is told (`handed`), the conversation is in a terminal, the terminal opens with his line', async t => {
  const last = lastWord('stop', 1);
  const w = await made(t, { far: { ops: last.ops } });
  last.at.w = w;
  await w.line('/ship high', '/ship high');
  await w.seconds(4);
  assert.equal(sent(w, 'stop'), 2, 'asked once more when the daemon was gone');
  assert.equal(
    told(w, 'handed'),
    1,
    'the slot is told where the conversation went'
  );
  assert.equal(w.m.v.session.handedOff, true);
  assert.equal(opened(w), 1);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/ship high']
  );
  assert.equal(w.box(), '');
  assert.equal(w.starts, 0, 'nothing started Claude Code here');
});

test('d25b: GOING to `stop --handoff` for longer than the pane waits: his line back, no terminal, and a sentence that says what to do', async t => {
  for (const [typed, line, tail] of [
    ['/ship high', '/ship high', 'Press Enter again in a moment.'],
    ['/terminal /ship high', '/ship high', 'Press Enter again in a moment.'],
    ['/terminal', null, 'Run /terminal again in a moment.'],
  ]) {
    const last = lastWord('stop', Infinity);
    const w = await made(t, { far: { ops: last.ops } });
    last.at.w = w;
    await w.line(typed, line);
    await w.seconds(30);
    assert.equal(
      w.said(),
      `Not opened in a terminal: this conversation is being put to sleep here. ${tail}`,
      typed
    );
    assert.equal(w.box(), line === null ? '' : typed, typed);
    assert.equal(opened(w), 0, typed);
    assert.equal(
      told(w, 'handed'),
      0,
      'the slot is told nothing: nothing went anywhere'
    );
    assert.equal(w.m.v.session.handedOff, false);
    assert.ok(!/send that again/.test(w.said()), 'nothing was sent');
    w.m.v.session.close();
  }
});

test('d25b: GOING to /add-dir, the daemon gone at the second asking: a daemon is started for it, and the folder goes to that one', async t => {
  const last = lastWord('adddir', 1);
  let added = 0;
  const w = await made(t, {
    far: {
      ops: {
        adddir: cmd => {
          // (The daemon that was started takes it.)
          if (last.at.asked >= 1 && last.at.w.m.side.daemon === 'live') {
            added += 1;
            return { ok: true, dirs: [cmd.path], path: cmd.path };
          }
          return last.ops.adddir();
        },
      },
    },
  });
  last.at.w = w;
  await w.line('/add-dir /w/more');
  await w.seconds(4);
  assert.equal(w.starts, 1, 'a daemon was started for it');
  assert.equal(added, 1, 'and the folder went to it');
  assert.equal(w.said(), null);
});

test('d25b: GOING to /add-dir for longer than the pane waits: "run /add-dir again" (nothing was sent)', async t => {
  const last = lastWord('adddir', Infinity);
  const w = await made(t, { far: { ops: last.ops } });
  last.at.w = w;
  await w.line('/add-dir /w/more');
  await w.seconds(30);
  assert.equal(
    w.said(),
    'Not added: this conversation is being put to sleep: run /add-dir again.'
  );
  assert.equal(w.starts, 0);
});

test("d25b: GOING to /add-dir from a daemon that ended for a terminal: the table's word for a conversation that is in one", async t => {
  const last = lastWord('adddir', 1, 'terminal');
  const w = await made(t, { far: { ops: last.ops } });
  last.at.w = w;
  await w.line('/add-dir /w/more');
  await w.seconds(4);
  assert.equal(
    w.said(),
    'Not added: this conversation is in a terminal: a message here brings it back (quit Claude Code there first)'
  );
  assert.equal(w.starts, 0, 'nothing is started beside the terminal');
});
