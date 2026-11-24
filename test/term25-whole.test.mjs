// tools/test.sh node test/term25-whole.test.mjs
// 25H1, 24H5: a line that is put back comes back whole, never over what he typed, and
// without the "/" list over the sentence that says why.
// 25H1: Enter on a command of the terminal cleared the box before the hand-over, and
// the clear empties the pastes; on a refusal the line was put back as a text:
// "[Pasted text #1 +14 lines]" came back as words and the pasted text was gone. "/bug"
// with a pasted log and Enter: every time (a folded paste is more than one line, and
// refused for it).
// 24H5: the line put back opened the "/" list where it is a name with nothing behind
// it, and the list covered the pane's line: he saw his line and a list, not the reason.
// One put-back now (composer.js `lineBack`), for a refusal and for what fails later
// (builtins.js `typeThere`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LONG, world } from './stubs/term25.mjs';

const { deadTokens, pasteTokens } = await import('../mod/input.js');

const NOT_ONE_LINE =
  'Not opened in a terminal: what is typed there is one line, and this has a line break or a character that does not show.';
// (25W6: it ended "Try again in a moment.")
const STILL =
  'Not opened in a terminal: Claude Code is still running here. Press Enter again in a moment.';
// (25W6: where he typed something else meanwhile, "Press Enter" would be over other
// words: the sentence says where his line is.)
const KEPT =
  'Not opened in a terminal: Claude Code is still running here. Your line is kept: ↑ in an empty box brings it back.';
const said = w => w.m.side.asked.filter(a => a.op === 'user').map(a => a.text);

test('25H1: "/bug " and a pasted log, Enter: refused, and the box is as he pressed Enter on it, the paste behind its token', async t => {
  const w = await world(t);
  w.type('/bug ');
  await w.paste(LONG);
  const before = w.box();
  assert.match(before, /^\/bug \[Pasted text #1 \+14 lines\]$/);
  await w.enter();
  assert.equal(w.said(), NOT_ONE_LINE);
  assert.equal(w.box(), before);
  assert.equal(pasteTokens(w.box()).length, 1);
  assert.deepEqual(
    deadTokens(w.box(), w.m.c.pastes),
    [],
    'the token still has its paste'
  );
  assert.equal(w.stops, 0);
  // He takes the command's name off and sends the log to Claude: it goes whole.
  w.m.c.setRange({ start: 0, end: 5 });
  w.m.c.input.replace('');
  w.m.c.input.say('change', {});
  await w.enter();
  assert.deepEqual(said(w), [LONG]);
  assert.deepEqual(w.flags, []);
});

test('25H1: the same where the refusal comes late (Claude Code did not end here) and the line had no paste: his line, as typed', async t => {
  const w = await world(t, {
    far: { ops: { stop: { ok: true, gone: false } } },
  });
  await w.line('/ship high', '/ship high');
  assert.equal(w.said(), STILL);
  assert.equal(w.box(), '/ship high');
  assert.deepEqual(w.flags, []);
});

test('never over what he typed meanwhile: the line that says why stands for a minute, and ↑ has his line', async t => {
  let answer = null;
  const w = await world(t, {
    far: { ops: { stop: () => new Promise(resolve => (answer = resolve)) } },
  });
  await w.line('/ship high', '/ship high');
  assert.equal(w.box(), '');
  w.type('typed meanwhile');
  answer({ ok: true, gone: false });
  await w.over('the stop is answered');
  assert.equal(w.box(), 'typed meanwhile');
  assert.equal(w.said(), KEPT);
  w.type(' and more');
  assert.equal(w.said(), KEPT, 'a key of his does not take the line away');
  await w.seconds(59);
  assert.equal(w.said(), KEPT);
  await w.seconds(2);
  assert.equal(w.said(), null, 'a minute');
  assert.equal(w.m.c.sent[0], '/ship high');
  assert.deepEqual(w.flags, []);
});

test('24H5: a name with nothing behind it comes back with the "/" list closed, and the line that says why is seen', async t => {
  const w = await world(t, {
    far: { ops: { stop: { ok: true, gone: false } } },
  });
  await w.line('/theme', '/theme');
  assert.equal(w.box(), '/theme');
  assert.equal(w.said(), STILL);
  assert.equal(w.m.c.menu(), null, 'no list over the line');
  // His next key opens it again, as any key in a name does.
  w.wipe();
  w.type('/the');
  assert.equal(w.m.c.menu()?.kind, 'slash');
  assert.deepEqual(w.flags, []);
});

test('24H5: Enter on the line that came back runs it again', async t => {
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
  await w.line('/theme', '/theme');
  assert.equal(w.said(), STILL);
  assert.equal(w.m.c.menu(), null);
  w.here = false;
  w.entered.push({ text: '/theme', at: Date.now() });
  await w.enter();
  assert.equal(w.m.ran('terminal.open').length, 1);
  assert.equal(w.box(), '');
});

test('24H5: the same where the terminal ended before its prompt, where the app listed none, and where the door itself refuses', async t => {
  const ended = await world(t, { plan: () => ({ livesMs: 1500, promptMs: null }) });
  await ended.line('/theme', '/theme');
  await ended.seconds(8);
  assert.equal(ended.box(), '/theme');
  assert.equal(
    ended.said(),
    'Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /theme'
  );
  assert.equal(ended.m.c.menu(), null);

  const none = await world(t, { plan: () => ({ listMs: null }) });
  await none.line('/theme', '/theme');
  await none.seconds(22);
  assert.equal(none.box(), '/theme');
  assert.match(
    none.said(),
    /^Not typed in the terminal: no terminal with this conversation appeared/
  );
  assert.equal(none.m.c.menu(), null);

  const busy = await world(t);
  busy.m.v.session.state.run.state = 'running';
  await busy.line('/theme', '/theme');
  assert.equal(busy.box(), '/theme');
  assert.match(
    busy.said(),
    /^Not opened in a terminal: \/theme runs in a terminal, and Claude Code would end here in the middle of its work/
  );
  assert.equal(busy.m.c.menu(), null);
  assert.equal(busy.stops, 0);
});

test('a line that comes back later is not put into a box a paste is on its way into', async t => {
  const w = await world(t, { plan: () => ({ livesMs: 1500, promptMs: null }) });
  await w.line('/ship high', '/ship high');
  // (A paste keyed into the empty box, its text still being read.)
  await w.m.paste(LONG);
  assert.ok(w.m.c.pasting);
  await w.seconds(8);
  assert.equal(
    w.box(),
    '',
    'the paste lands where its key found the cursor: in an empty box'
  );
  assert.equal(
    w.said(),
    'Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /ship high'
  );
});
