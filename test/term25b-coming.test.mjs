// tools/test.sh node test/term25b-coming.test.mjs
// 25T3, 25R4 and what the truthful stand-in showed (test/stubs/term25.mjs: its daemon
// answers as mod/bridge.py does).
//
// 25R4. The daemon refuses a start of Claude Code beside a terminal's by finding that
// one's PROCESS (bridge.py `holder_of`). In the moment after the app was asked for the
// terminal there is none yet: a message, or "Continue here", in that moment started
// Claude Code here, and the terminal's came up beside it: two on one conversation.
// The hand-over's record knows that a terminal was asked for (builtins.js HandOver
// `coming`): until it was in the app's list, or its time to be listed is over, the
// table (transport.js `route`) takes his word as one that met the hand-over: "send
// that again". Nothing starts here.
//
// Seed 83 of the walk: a message refused while Claude Code was ending here ("send
// that again") and a line the door refused meanwhile meet in the box. Both are his:
// the message above the line (the box's one rule for words that come back), the pane
// says why it was not sent and that Enter now says all of it to Claude as words.
// Seed 123: …and where a line of the pane's that still holds stood there ("Type it
// there yourself (it is on the clipboard)"), the note about the box took its place in
// the moment it was said. Both are said (composer.js `sayNotes`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { world } from './stubs/term25.mjs';

const { HandOver, handOverOf } = await import('../mod/builtins.js');
const { route } = await import('../mod/transport.js');

const AGAIN =
  'this conversation just went to a terminal: send that again to bring it back (quit Claude Code there first)';
const ABOVE =
  'What came back stands above what you typed: Enter here says all of it to Claude as words, and does not take your line for a command or a shell command.';
// (A pane of the slot "t" closes with its test: a hand-over is its slot's.)
async function made(t, how) {
  const w = await world(t, how);
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  return w;
}
const sent = w => w.m.asked().filter(a => a.startsWith('user'));

// -- 25T3: the stand-in is held to bridge.py ---------------------------------------------

test("the stand-in's daemon says bridge.py's own sentences", () => {
  const bridge = readFileSync(
    new URL('../mod/bridge.py', import.meta.url),
    'utf8'
  );
  // (Both worlds: the refusal's sentence is term24.mjs's since 26C3, which the
  // small world's daemon says too, and term25.mjs imports it from there.)
  const stub = ['./stubs/term25.mjs', './stubs/term24.mjs']
    .map(name => readFileSync(new URL(name, import.meta.url), 'utf8'))
    .join('\n');
  const going = /^GOING = "([^"]+)"$/m.exec(bridge)[1];
  assert.equal(
    going,
    'this conversation is being put to sleep: send that again'
  );
  assert.ok(stub.includes(`const GOING = '${going}';`));
  const held =
    'this conversation is open in a terminal (claude, pid %d): quit Claude Code there, then send that again';
  assert.ok(bridge.includes(`self.elsewhere = "${held}" % pid`));
  assert.ok(stub.includes(`\`${held.replace('%d', '${pid}')}\``));
});

test('a message while Claude Code is being ended here is told to come again, and the pane sends it once more when the daemon is gone: "send that again"', async t => {
  const w = await made(t, { stopMs: 1500, plan: () => ({ promptMs: 2000 }) });
  await w.line('/ship high', '/ship high');
  await w.line('hello');
  assert.deepEqual(sent(w), ['user hello']);
  assert.deepEqual(w.told, [{ text: 'hello', ok: false }]);
  assert.equal(w.box(), '');
  await w.seconds(3);
  // (The daemon was gone when it came again: the same message does not take the
  // conversation back from the terminal it just went to.)
  assert.deepEqual(sent(w), ['user hello', 'user hello']);
  assert.equal(w.m.c.error, `Not sent: ${AGAIN}`);
  assert.equal(w.box(), 'hello');
  assert.equal(w.starts, 0);
  assert.equal(w.m.ran('terminal.open').length, 1);
  assert.deepEqual(w.flags, []);
});

test('a restart beside a terminal\'s Claude Code is refused in the daemon\'s sentence: "Continue here" says it', async t => {
  const w = await made(t, { plan: () => ({ promptMs: null }) });
  await w.line('/terminal');
  await w.seconds(2);
  assert.equal(w.lives().length, 1);
  // (Asked of a daemon that lives: the first start here was refused, and left one.)
  assert.equal(await w.continueHere(), true);
  await w.seconds(1);
  assert.equal(w.refused, 1);
  assert.equal(await w.continueHere(), true);
  assert.equal(w.refused, 2);
  assert.equal(w.starts, 0);
  assert.match(
    w.said() ?? '',
    /this conversation is open in a terminal \(claude, pid 4001\): quit Claude Code there/
  );
  assert.deepEqual(w.flags, []);
});

// -- 25R4 ----------------------------------------------------------------------------------

test('a message in the moment after the terminal was asked for, before its Claude Code is a process: nothing starts here, and the pane says to send it again', async t => {
  const w = await made(t, { plan: () => ({ startMs: 400, listMs: 1500 }) });
  await w.line('/theme', '/theme');
  assert.equal(w.m.ran('terminal.open').length, 1);
  assert.equal(handOverOf(w.m.v.session).coming(), true);
  await w.line('hello');
  assert.equal(
    w.starts,
    0,
    'no Claude Code is started here beside the one that comes up'
  );
  assert.equal(w.m.c.error, `Not sent: ${AGAIN}`);
  assert.equal(w.box(), 'hello');
  await w.seconds(6);
  assert.deepEqual(
    w.typed.map(k => k.text),
    ['/theme']
  );
  assert.equal(w.starts, 0);
  assert.deepEqual(w.flags, []);
});

test('…"Continue here" in that moment: the same', async t => {
  const w = await made(t, { plan: () => ({ startMs: 400, listMs: 1500 }) });
  await w.line('/theme', '/theme');
  assert.equal(await w.continueHere(), true);
  assert.equal(w.said(), `Could not start: ${AGAIN}`);
  assert.equal(w.starts, 0);
  await w.seconds(6);
  assert.equal(w.starts, 0);
  assert.deepEqual(w.flags, []);
});

test('…and with no log being read, where the button starts a daemon itself', async t => {
  const w = await made(t, { plan: () => ({ startMs: 400, listMs: 1500 }) });
  await w.line('/theme', '/theme');
  const s = w.m.v.session;
  const link = s.link;
  s.link = 'stopped';
  await assert.rejects(
    () => s.wakeHere(),
    new RegExp(AGAIN.replace(/[()]/g, '\\$&'))
  );
  s.link = link;
  assert.equal(w.starts, 0);
  assert.deepEqual(
    w.m.asked().filter(a => a === 'ensure'),
    []
  );
});

test('once the terminal is in the list the daemon answers for itself, as it did: his message asks for the conversation, and is refused beside the terminal', async t => {
  const w = await made(t, { plan: () => ({ promptMs: null }) });
  await w.line('/terminal');
  await w.seconds(2);
  assert.equal(handOverOf(w.m.v.session)?.coming() ?? false, false);
  await w.line('hello');
  await w.seconds(1);
  // (The start of the daemon for it, and the message's own: `woken`.)
  assert.equal(w.refused, 2);
  assert.equal(w.starts, 0);
  assert.match(
    w.m.c.error ?? '',
    /^Not sent: this conversation is open in a terminal \(claude, pid 4001\)/
  );
  assert.deepEqual(w.flags, []);
});

test('the app never lists the terminal: his message is told to come again for those five seconds, then the pane takes the conversation back by itself', async t => {
  const w = await made(t, { plan: () => ({ listMs: null }) });
  await w.line('/terminal');
  await w.line('hello');
  assert.equal(w.m.c.error, `Not sent: ${AGAIN}`);
  assert.equal(w.starts, 0);
  await w.seconds(8);
  assert.equal(w.starts, 1);
  assert.equal(w.here, true);
  assert.equal(w.m.v.session.handedOff, false);
  assert.deepEqual(w.flags, []);
});

test('`route`: while the terminal is coming up, a word that would start Claude Code here on the conversation stands as one that met the hand-over', () => {
  const at = { dead: true, handedOff: true };
  const own = { takeBack: true };
  assert.equal(route({ op: 'user' }, own, at), 'back');
  assert.equal(route({ op: 'user' }, own, { ...at, coming: true }), 'again');
  assert.equal(
    route({ op: 'restart', resume: true }, own, { ...at, coming: true }),
    'again'
  );
  // What starts nothing of this conversation here is as it was.
  for (const [cmd, how] of [
    [{ op: 'user' }, {}],
    [{ op: 'bash' }, {}],
    [{ op: 'restart', resume: false }, {}],
    [{ op: 'restart', resume: 'OTHER' }, {}],
    [{ op: 'status' }, {}],
    [{ op: 'control' }, { wake: true }],
  ])
    assert.equal(
      route(cmd, how, { ...at, coming: true }),
      route(cmd, how, at),
      JSON.stringify(cmd)
    );
  // …and whatever the asking pane says of where the conversation is (26R5: the
  // other pane of the slot handed it over, and this one had not read the log's line:
  // `handedOff` is a pane's own reading, the record is the slot's).
  assert.equal(
    route({ op: 'user' }, own, { dead: true, coming: true }),
    'again'
  );
  assert.equal(route({ op: 'user' }, own, { dead: true }), 'wake');
});

test('`coming`: from the ask until the terminal was in the list, or its time to be listed is over', () => {
  const session = { handedOff: true, machine: null, slot: 'x' };
  const record = new HandOver(session, {
    id: 'S',
    line: null,
    box: null,
    from: null,
  });
  assert.equal(record.coming(), false, 'Claude Code has not ended here');
  record.left = true;
  assert.equal(record.coming(), false, 'the app was not asked yet');
  record.asked = { argv: ['claude'], listed: new Set(), at: Date.now() };
  assert.equal(record.coming(), true);
  record.over = true;
  assert.equal(
    record.coming(),
    true,
    'plain /terminal: the app has its five seconds'
  );
  record.seen = true;
  assert.equal(record.coming(), false);
  record.seen = false;
  record.asked.at = Date.now() - 5000;
  assert.equal(record.coming(), false);
  // With a line: until the typing found it, or gave up.
  const typed = new HandOver(session, {
    id: 'S',
    line: '/x',
    box: null,
    from: null,
  });
  typed.left = true;
  typed.asked = { argv: ['claude'], listed: new Set(), at: Date.now() - 60000 };
  assert.equal(typed.coming(), true);
  typed.over = true;
  assert.equal(typed.coming(), false);
});

// -- what the walk met with the daemon's true answers -----------------------------------

test('seed 83: a message refused while Claude Code was ending here, and a line the door refused meanwhile: both in the box, the message above, and the pane says both', async t => {
  const w = await made(t, { stopMs: 1500, plan: () => ({ promptMs: 2000 }) });
  await w.line('/terminal /doctor', '/doctor');
  await w.line('hello');
  await w.line('/ship +bot', '/ship +bot');
  assert.equal(w.box(), '/ship +bot');
  assert.equal(
    w.said(),
    'Not opened in a terminal: one is being opened for this conversation.'
  );
  await w.seconds(3);
  assert.equal(w.box(), 'hello\n/ship +bot');
  assert.equal(w.m.c.error, `Not sent: ${AGAIN}`);
  assert.equal(w.m.v.error, ABOVE);
  assert.equal(w.starts, 0);
  assert.equal(w.m.ran('terminal.open').length, 1);
  assert.deepEqual(w.flags, []);
});

test('seed 123: "Type it there yourself (it is on the clipboard)" and the note about the box in one moment: both are said', async t => {
  const w = await made(t, {
    stopMs: 1500,
    plan: () => ({ promptMs: 8000, startMs: 300 }),
  });
  await w.line('/ship +bot', '/ship +bot');
  await w.line('hello');
  await w.line('/theme', '/theme');
  assert.equal(w.box(), '/theme');
  await w.seconds(3);
  assert.equal(w.box(), 'hello\n/theme');
  assert.equal(w.m.cx.clipboard, '/ship +bot');
  const untyped =
    'Not typed in the terminal: it has a character the pane cannot type there (+). Type it there yourself (it is on the clipboard): /ship +bot';
  assert.equal(w.said(), `${untyped} ${ABOVE}`);
  assert.equal(w.covered(), false);
  // The note goes with what it speaks of; the sentence stays while the conversation is there.
  w.wipe();
  await w.over('wiped', true);
  assert.equal(w.said(), untyped);
  assert.deepEqual(w.flags, []);
});

test('a note owed twice is said once, beside what stood', async t => {
  const w = await made(t, {
    stopMs: 1500,
    plan: () => ({ promptMs: 8000, startMs: 300 }),
  });
  await w.line('/ship +bot', '/ship +bot');
  await w.line('hello');
  await w.line('hello');
  await w.line('/theme', '/theme');
  await w.seconds(3);
  assert.equal(w.box(), 'hello\nhello\n/theme');
  const said = w.said();
  assert.equal(said.split(ABOVE).length - 1, 1, said);
  assert.ok(
    said.includes('Type it there yourself (it is on the clipboard): /ship +bot')
  );
});
