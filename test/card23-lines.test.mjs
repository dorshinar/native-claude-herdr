// tools/test.sh node test/card23-lines.test.mjs
// 23R4: the row of a line the store could not read, the line in place of a row that
// could not be drawn and the offline line said the JS message ("Cannot read properties
// of null (reading 'content')"). They say which KIND of line or row it was and the kind
// of fault; the JS message is kept where whoever debugs looks.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { flush, holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply, createState, faultSays } = await import('../mod/store.js');

const notes = state =>
  state.items.filter(row => row.kind === 'notice' && row.subtype === 'store');

// Lines the store cannot read: a message whose block has a number for a type, a hook's
// answer whose stderr is a list.
const SECRET = 'secret words of the line';
const BAD_BLOCK = {
  type: 'assistant',
  message: {
    id: 'm1',
    role: 'assistant',
    content: [{ type: 5, text: SECRET }],
  },
  parent_tool_use_id: null,
};
const BAD_HOOK = {
  type: 'system',
  subtype: 'hook_response',
  hook_id: 'h',
  outcome: 'error',
  stderr: [SECRET],
};
const line = (s, d, k = 'c') => ({ s, t: 1795000000000 + s * 1000, k, d });

test('23R4: the row of a line that could not be read says which kind of line and the kind of fault, not the JS message', () => {
  const state = createState();
  apply(state, line(1, BAD_BLOCK));
  apply(state, line(2, BAD_HOOK));
  // (A type that is no plain word is content: it is not said.)
  apply(state, line(3, { ...BAD_HOOK, subtype: `hook_response ${SECRET}` }));
  apply(state, line(4, { ...BAD_BLOCK, type: SECRET, message: null }, 'h'));
  apply(state, line(5, BAD_HOOK, 'b'));
  const said = notes(state).map(row => row.text);
  assert.deepEqual(said.slice(0, 2), [
    "my-claude could not read an event (Claude Code's assistant line): it has a shape my-claude does not know. The lines after it are read.",
    "my-claude could not read an event (Claude Code's system/hook_response line): it has a shape my-claude does not know. The lines after it are read.",
  ]);
  for (const text of said) {
    assert.ok(!text.includes('secret'), text);
    assert.ok(!/is not a function|Cannot read|undefined|null/.test(text), text);
  }
  // The JS message: on the row, which draws its text alone, and counted where the kinds
  // of line the pane has no reading for are (the status sheet's "Not understood").
  const rows = notes(state);
  assert.match(rows[0].fault, /endsWith is not a function/);
  assert.match(rows[1].fault, /trim is not a function/);
  const counted = [...state.unknown].filter(([kind]) =>
    kind.startsWith('could not read ')
  );
  assert.deepEqual(counted[0], [
    "could not read Claude Code's assistant line (block.type?.endsWith is not a function)",
    1,
  ]);
  apply(state, line(6, BAD_BLOCK));
  assert.equal(state.unknown.get(counted[0][0]), 2);
  // The lines after it are read.
  apply(
    state,
    line(7, {
      type: 'system',
      subtype: 'session_state_changed',
      state: 'running',
    })
  );
  assert.equal(state.seq, 7);
  assert.equal(state.run.state, 'running');
});

test('23R4: the kind of fault, in words', () => {
  assert.equal(
    faultSays(
      new TypeError("Cannot read properties of null (reading 'content')")
    ),
    'it has a shape my-claude does not know'
  );
  assert.equal(
    faultSays(new RangeError('Maximum call stack size exceeded')),
    'it is too large or nested too deep'
  );
  assert.equal(
    faultSays(new Error('anything')),
    'my-claude ran into a fault of its own'
  );
  assert.equal(
    faultSays('thrown as a text'),
    'my-claude ran into a fault of its own'
  );
});

test('23R4: on screen: the row of such a line, and the line in place of a row that could not be drawn', async t => {
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  const s = v.session.state;
  apply(
    s,
    line(1, { type: 'system', subtype: 'init', session_id: 'S', model: 'm' })
  );
  apply(s, line(2, BAD_BLOCK));
  apply(
    s,
    line(
      3,
      {
        type: 'user',
        uuid: 'u1',
        text: 'a message that is fine',
        images: [],
        files: [],
      },
      'u'
    )
  );
  // A row whose words cannot be read when it is drawn.
  s.items.push({
    id: 'bad',
    kind: 'text',
    rev: 1,
    get text() {
      throw new TypeError(
        `Cannot read properties of null (reading '${SECRET}')`
      );
    },
  });
  v.changed(cx);
  const said = texts(cx.frame(v));
  assert.ok(
    said.some(text =>
      text.startsWith(
        "my-claude could not read an event (Claude Code's assistant line)"
      )
    ),
    JSON.stringify(said)
  );
  assert.ok(
    said.includes(
      'This row could not be drawn (text): it has a shape my-claude does not know. /status lists the fault.'
    ),
    JSON.stringify(said)
  );
  assert.ok(said.some(text => text.includes('a message that is fine')));
  for (const text of said)
    assert.ok(!text.includes('secret') && !text.includes('Cannot read'), text);
  assert.match(v.faults.get('row bad').fault, /secret words of the line/);
});

test("23R4: a fault of the pane's own while it reads the log: the offline line says the kind of fault, the status sheet has the JS message", async t => {
  const { v, cx } = await realPane();
  const s = v.session;
  t.after(() => s.close());
  s.link = 'connecting';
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
    tail: call =>
      call.offset === 0
        ? piece(0, [
            line(1, {
              type: 'system',
              subtype: 'init',
              session_id: 'S',
              model: 'm',
            }),
          ])
        : new Promise(() => {}),
  });
  s.onChange = () => {
    throw new TypeError(`Cannot read properties of null (reading '${SECRET}')`);
  };
  s.run(cx);
  for (let turn = 0; turn < 40; turn += 1) await flush();
  assert.equal(s.link, 'offline');
  assert.equal(
    s.error,
    'my-claude could not go on reading the log: it has a shape my-claude does not know. It tries again.'
  );
  assert.match(s.phase, /secret words of the line/);
  // A failure of the link keeps its own words.
  s.onChange = null;
});
