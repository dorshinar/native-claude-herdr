// tools/test.sh node test/w23-away.test.mjs
// 23W2: the three ways a conversation is not being read, in the two places that say so
// (the note under a pane's rows, the greeting of an empty pane), each through the
// pane's real read loop. The note read "Not connected: my-claude could not go on
// reading the log: it has a shape my-claude does not know. It tries again.. Trying
// again; …" for a fault of the pane's own: the link is fine there, the retry was said
// twice with a double stop, "it" named nothing, and an empty pane titled the same
// state "Cannot reach Claude Code".
//
//   what keeps it from being read  | under rows                         | empty pane
//   the link is down               | Not connected: <the link's words>. | Cannot reach Claude Code
//                                  | Trying again; … when the link is   |   <the link's words>
//                                  | back.                              |
//   the reader answered, and not   | Not reading the conversation: the  | Cannot read the conversation
//   with a place in the log (23R5) | log reader answered …. Trying      |   the log reader answered …
//                                  | again; … once it is read again.    |
//   a fault of the pane's own code | Not reading the conversation:      | Cannot read the conversation
//                                  | my-claude ran into a fault of its  |   my-claude ran into a fault
//                                  | own. /status lists the fault.      |   of its own. /status lists
//                                  | Trying again; … once it is read    |   the fault.
//                                  | again.                             |
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { flush, holdClock, realPane } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');

const SECRET = 'secret words of the line';
const line = (s, d, k = 'c') => ({ s, t: 1, k, d });
const START = [
  line(1, { type: 'bridge', version: 1, pid: 9, cwd: '/w' }, 'b'),
  line(2, { type: 'system', subtype: 'init', session_id: 'S', model: 'm' }),
  line(3, { type: 'system', subtype: 'session_state_changed', state: 'idle' }),
];
const SAID = line(
  4,
  {
    type: 'user',
    uuid: 'u1',
    text: 'a message that is fine',
    images: [],
    files: [],
  },
  'u'
);
const IDLE = { type: 'system', subtype: 'session_state_changed', state: 'idle' };
const NEVER = new Promise(() => {});
const LINK = 'ssh: connect to host box port 22: Connection timed out';

// A pane whose read loop runs against `tail(call, n)`.
async function reading(t, tail, telling = null) {
  const { v, cx } = await realPane();
  const s = v.session;
  t.after(() => s.close());
  if (telling) s.onChange = telling(v);
  s.link = 'connecting';
  let reads = 0;
  farSide({
    bridge: {
      ensure: () => ({
        started: false,
        meta: { state: 'idle', session_id: 'S' },
      }),
      status: () => ({
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      }),
    },
    tail: call => {
      reads += 1;
      if (reads > 2000) {
        s.close();
        return NEVER;
      }
      return tail(call, reads);
    },
  });
  s.run(cx);
  const pass = async seconds => {
    for (let step = 0; step < seconds * 4; step += 1) {
      for (let turn = 0; turn < 8; turn += 1) await flush();
      cx.elapse(250);
    }
    for (let turn = 0; turn < 8; turn += 1) await flush();
  };
  return { v, cx, s, pass };
}

// The three states: what the far side answers once the log's start (with or without a
// row) was read, and what the pane then does of its own.
const STATES = {
  link: {
    tail: () => new Error(LINK),
    why: LINK,
    note: `Not connected: ${LINK}. Trying again; what Claude does meanwhile shows when the link is back.`,
    title: 'Cannot reach Claude Code',
    detail: LINK,
  },
  answer: {
    tail: () => [{ from: 0, alive: true, g: 1 }, ''],
    note: 'Not reading the conversation: the log reader answered something unexpected: no place in the log. Trying again; what Claude does meanwhile shows once it is read again.',
    title: 'Cannot read the conversation',
    detail: 'the log reader answered something unexpected: no place in the log',
  },
  own: {
    tail: null,
    note: 'Not reading the conversation: my-claude ran into a fault of its own. /status lists the fault. Trying again; what Claude does meanwhile shows once it is read again.',
    title: 'Cannot read the conversation',
    detail: 'my-claude ran into a fault of its own. /status lists the fault.',
  },
};

// The pane in one of the states, with rows or without: the log's start is read (and a
// message, for rows), then every read fails in that state's way.
async function away(t, state, rows) {
  const first = rows ? [...START, SAID] : START;
  const held = { mended: false, serial: 10 };
  const made = await reading(
    t,
    (call, n) => {
      if (n === 1 && call.offset === 0) return piece(0, first);
      if (held.mended) return NEVER;
      // (A fault of the pane's own: each read brings a line, and telling of it throws.)
      if (state === 'own') return piece(call.offset, [line((held.serial += 1), IDLE)]);
      return STATES[state].tail();
    },
    state === 'own'
      ? v => cx => {
          v.changed(cx);
          if (!held.mended) throw new TypeError(`Cannot read properties of null (reading '${SECRET}')`);
        }
      : null
  );
  await made.pass(20);
  assert.equal(made.s.state.items.length > 0, rows);
  assert.equal(made.s.link, 'offline', state);
  return { ...made, held };
}
const AWAY = /^(Not connected|Not reading|Cannot reach|Cannot read)/;

for (const [state, says] of Object.entries(STATES)) {
  test(`23W2: ${state}, a pane with rows: the note says whose fault it is, once`, async t => {
    const { v, cx } = await away(t, state, true);
    const note = texts(v.stoppedNote(theme));
    assert.deepEqual(note, [says.note]);
    // …and in the frame, with the rows: the greeting's title is not there.
    const drawn = texts(cx.frame(v));
    assert.deepEqual(
      drawn.filter(text => AWAY.test(text)),
      [says.note]
    );
    assert.ok(drawn.some(text => text.includes('a message that is fine')));
    for (const text of drawn)
      assert.ok(!text.includes('secret') && !/\.\./.test(text), text);
  });

  test(`23W2: ${state}, an empty pane: the greeting's title agrees with the note's head`, async t => {
    const { v, cx } = await away(t, state, false);
    const greeting = texts(v.emptyState(theme));
    assert.deepEqual(greeting, [says.title, says.detail]);
    assert.equal(v.stoppedNote(theme), null, 'no note under no rows');
    const drawn = texts(cx.frame(v));
    assert.deepEqual(
      drawn.filter(text => AWAY.test(text)),
      [says.title]
    );
    for (const text of drawn) assert.ok(!text.includes('secret'), text);
  });
}

test('23W2: no sentence of these says the retry twice, ends in two stops or says "it" of nothing', () => {
  for (const { note, detail } of Object.values(STATES))
    for (const text of [note, detail]) {
      assert.equal(
        text.match(/tr(ies|ying) again/gi)?.length ?? 0,
        text === note ? 1 : 0,
        text
      );
      assert.ok(!/\.\./.test(text), text);
      assert.ok(
        !/\bit (has|is|tries)\b/i.test(text) ||
          /once it is read again\.$/.test(text),
        text
      );
    }
});

test("23W2: a fault of the pane's own under the reading is listed in /status, and is gone from the note when the log is read again", async t => {
  const { v, cx, s, pass, held } = await away(t, 'own', true);
  assert.equal(s.away, 'own');
  assert.match(
    v.faults.get('reading the log').fault,
    /secret words of the line/
  );
  assert.ok(v.faults.get('reading the log').times >= 1);
  await v.runLocal('status', '', cx);
  await cx.settle();
  const lines = texts(sheetView(v, theme));
  const after = name => lines[lines.indexOf(name) + 1];
  assert.match(
    after('reading the log'),
    /^×\d+ · TypeError: Cannot read properties of null/
  );
  assert.match(
    after('Faults'),
    /^1 fault of my-claude's own\. Copy these lines into a report: /
  );
  // The link's own line in /status: what it is, without a pointer to the sheet it is on.
  assert.match(
    after('Link'),
    /^offline: my-claude ran into a fault of its own( \(|$)/
  );
  // The fault ends: the loop reads again, and nothing of it is left to say.
  held.mended = true;
  await pass(40);
  assert.equal(s.link, 'live');
  assert.equal(s.away, null);
  assert.equal(s.error, null);
  assert.equal(v.stoppedNote(theme), null);
});

test('23W2: the link said to be away by the clock ("no answer") is the link\'s', async t => {
  const { v, s } = await away(t, 'link', true);
  assert.equal(s.away, 'link');
  s.error = "no answer from Claude's machine";
  assert.deepEqual(texts(v.stoppedNote(theme)), [
    "Not connected: no answer from Claude's machine. Trying again; what Claude does meanwhile shows when the link is back.",
  ]);
  // A link that is away with nothing said of why.
  s.error = null;
  s.away = null;
  assert.deepEqual(texts(v.stoppedNote(theme)), [
    'Not connected. Trying again; what Claude does meanwhile shows when the link is back.',
  ]);
});
