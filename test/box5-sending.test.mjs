// Who sent a message, and which one: a message is the person's own when he pressed for it
// (Enter in the box, the send button, Ctrl+Enter), never by how its text looks; a command
// that sends the box's words says nothing of the kind. And what a send answers: the box
// knows which message it sent from the send itself, not from what the session did last.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { outgoing, realPane, unsent } from './stubs/pane.mjs';
import { click, ids, texts, theme } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { keysOn } = await import('../mod/commands.js');
const { Session } = await import('../mod/transport.js');

const KNOWS = [
  'interrupt_receipt_v1',
  'interrupt_cancel_queued_v1',
  'interrupt_send_now_v1',
];
const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});
const flush = () => new Promise(resolve => setImmediate(resolve));
// A pane whose Claude works on "t1", with these messages typed behind it.
async function working(waiting = []) {
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities: KNOWS,
  });
  for (const uuid of waiting) {
    logged(v, cx, 'u', { type: 'user', uuid, text: `say ${uuid}` });
    logged(v, cx, 'c', lifecycle(uuid, 'queued'));
  }
  return { v, cx };
}
const toDaemon = far =>
  far.asked.filter(a => a.to === 'daemon').map(({ to: _to, ...cmd }) => cmd);
const said = far =>
  toDaemon(far)
    .filter(cmd => cmd.op === 'user')
    .map(cmd => [cmd.text, cmd.person]);
const NOW = {
  control: { interrupt: { still_queued: [], send_now: 'delivering' } },
};

// The ways the person himself sends what is in the box.
const PRESSES = {
  // The text field says its Enter (composer.js `init`).
  'Enter in the box': async (v, cx) => {
    v.composer.input.say('submit', {});
    await cx.settle();
  },
  'the send button': async (v, cx) => {
    await click(v.composer.render(theme), `${v.key}-send`, cx);
    await cx.settle();
  },
  'Ctrl+Enter': async (v, cx) => {
    keysOn('box', 'linux')
      .find(k => k.keystroke === 'ctrl-enter')
      .run(v, cx);
    await cx.settle();
  },
};

test("who pressed: Enter, the send button and Ctrl+Enter send the message as the person's own, at rest and behind a turn, whatever its text", async () => {
  for (const [how, press] of Object.entries(PRESSES)) {
    for (const pane of [realPane, working]) {
      // Words; and a command that is Claude Code's own to run: his too, when he pressed.
      for (const text of ['go on', '/compact']) {
        const far = farSide(NOW);
        const { v, cx } = await pane();
        v.composer.setValue(text);
        await press(v, cx);
        assert.deepEqual(
          said(far),
          [[text, true]],
          `${how}, ${pane.name}, ${text}`
        );
      }
    }
  }
});

test("who pressed: a command that sends the box's words (send, sendnow) is nobody's press, however the words came there", async () => {
  for (const command of ['send', 'sendnow']) {
    for (const pane of [realPane, working]) {
      for (const fill of [
        (v, cx) => v.command('fill:yes, go ahead', cx),
        // (`typed:` ends here: what a stand-in's terminal passed on, put into the box.)
        (v, cx) => v.typeAt(Infinity, 'yes, go ahead', cx),
        async (v, cx) => {
          cx.read_from_clipboard = () => 'yes, go ahead';
          await v.command('paste', cx);
        },
        // An earlier prompt, picked from the search by a command's Enter.
        async (v, cx) => {
          v.composer.sent = ['yes, go ahead'];
          v.composer.prompts = [];
          await v.command('history:yes', cx);
          v.composer.acceptPrompt(cx);
        },
      ]) {
        const far = farSide(NOW);
        const { v, cx } = await pane();
        await fill(v, cx);
        await cx.settle();
        assert.equal(v.composer.text(), 'yes, go ahead', command);
        await v.command(command, cx);
        await cx.settle();
        assert.deepEqual(
          said(far),
          [['yes, go ahead', false]],
          `${command}, ${pane.name}`
        );
      }
    }
  }
});

test('who pressed: what the pane sends in his name is not his press either', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  await v.say('/rename the box', cx);
  await v.setEffort('high', cx);
  assert.deepEqual(said(far), [
    ['/rename the box', false],
    ['/effort high', false],
  ]);
  // Nor a message of the session's own making, with nothing said of who pressed.
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  await s.user({ text: 'hello' });
  assert.deepEqual(said(far).at(-1), ['hello', false]);
});

test('scripted: send and sendnow never answer a card: the words stay in the box', async () => {
  for (const command of ['send', 'sendnow']) {
    const far = farSide();
    const { v, cx } = await realPane();
    logged(v, cx, 'c', {
      type: 'control_request',
      request_id: 'q1',
      request: {
        subtype: 'can_use_tool',
        tool_name: 'Bash',
        input: { command: 'make clean' },
      },
    });
    await v.command('fill:no, run the tests instead', cx);
    await v.command(command, cx);
    await cx.settle();
    assert.deepEqual(toDaemon(far), [], command);
    assert.match(v.error, /answer what Claude asks in the pane first/, command);
    assert.equal(v.composer.text(), 'no, run the tests instead', command);
    // His own Enter is the card's answer, as before: once the card's first moment is
    // over (26H3: in it his words stay, as every other door of an answer keeps them).
    v.asks.state(v.session.state.asks[0]).shownAt -= 1000;
    v.composer.input.say('submit', {});
    await cx.settle();
    assert.deepEqual(
      toDaemon(far).map(cmd => cmd.op),
      ['respond'],
      command
    );
  }
});

test('a send answers which message it was: the session gives the entry at once, the box the uuid or null', async () => {
  const far = farSide({
    ops: {
      user: cmd =>
        cmd.text === 'lost' ? { ok: false, error: 'no room' } : { ok: true },
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const entry = s.post({ text: 'hello' });
  // Before the daemon answered: it is in the outbox under the name it goes by.
  assert.equal(s.outbox.at(-1), entry);
  assert.match(entry.uuid, /^[0-9a-f-]{36}$/);
  assert.equal(await entry.sent, entry.uuid);
  assert.equal(toDaemon(far)[0].uuid, entry.uuid);
  const lost = s.post({ text: 'lost' });
  await assert.rejects(lost.sent, /no room/);
  assert.equal(lost.failed, 'no room');
  assert.equal(
    'handed' in s,
    false,
    'nothing keeps "the last message the daemon took"'
  );

  const { v, cx } = await realPane();
  const submit = async text => {
    v.composer.setValue(text);
    return v.composer.submit(cx);
  };
  const uuid = await submit('to Claude');
  assert.equal(uuid, toDaemon(far).at(-1).uuid);
  // Nothing went to Claude: no words, a command of the pane, a send that failed, a
  // prompt picked from the search.
  assert.equal(await submit(''), null);
  assert.equal(await submit('/help'), null);
  assert.equal(await submit('lost'), null);
  v.composer.setValue('');
  v.composer.openSearch(cx, 'to');
  assert.equal(await v.composer.submit(cx), null);
  // Nor an answer to a card.
  logged(v, cx, 'c', {
    type: 'control_request',
    request_id: 'q1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      input: { command: 'make clean' },
    },
  });
  assert.equal(await submit('no, the tests first'), null);
});

test('Ctrl+Enter asks Send now for the message it sent itself, never for another that arrived meanwhile', async () => {
  // Two sends on their way at once: the first arrives while the key's own fails.
  const answers = new Map();
  const far = farSide({
    ...NOW,
    ops: {
      user: cmd => new Promise(resolve => answers.set(cmd.text, resolve)),
    },
  });
  const { v, cx } = await working();
  v.composer.setValue('first');
  const first = v.composer.submit(cx, { person: true });
  await flush();
  v.composer.setValue('second');
  const key = v.sendNowKey(cx);
  await flush();
  answers.get('first')({ ok: true });
  await first;
  answers.get('second')({ ok: false, error: 'no room' });
  await key;
  assert.deepEqual(
    toDaemon(far).map(cmd => cmd.op),
    ['user', 'user'],
    'no Send now: the message of the key did not arrive'
  );
  assert.equal(v.composer.text(), 'second');
});

test("what waits behind the turn is the session's to say: the log's queue, then what is still on its way", async () => {
  let arrive;
  farSide({
    ops: {
      user: () =>
        new Promise(resolve => (arrive = () => resolve({ ok: true }))),
    },
  });
  const { v, cx } = await working(['t2']);
  v.composer.setValue('on its way');
  const sending = v.composer.submit(cx);
  await flush();
  assert.deepEqual(
    v.session.waiting().map(m => m.text),
    ['say t2', 'on its way']
  );
  // The log has it: once, by its uuid.
  const { uuid } = v.session.outbox[0];
  logged(v, cx, 'u', { type: 'user', uuid, text: 'on its way' });
  assert.deepEqual(
    v.session.waiting().map(m => m.uuid),
    ['t2', uuid]
  );
  arrive();
  await sending;
  // At rest nothing waits: a message on its way opens the turn.
  const rest = await realPane();
  outgoing(rest.v.session, {
    uuid: 'x',
    text: 'hello',
    at: Date.now(),
    failed: null,
  });
  assert.deepEqual(rest.v.session.waiting(), []);
});

test('a message Send now was asked for is forgotten when the log says the turn took it, not by a drawing', async () => {
  farSide({
    control: { interrupt: { still_queued: ['t2'], send_now: 'delivering' } },
  });
  const { v, cx } = await working(['t2']);
  await v.sendNow('t2', cx);
  assert.deepEqual([...v.nowAsked], ['t2']);
  // Drawn any number of times, the rows say the same and nothing is written.
  const before = [...v.nowAsked];
  for (let n = 0; n < 3; n += 1)
    assert.ok(texts(v.queue(theme)).includes('Sending now…'));
  assert.deepEqual([...v.nowAsked], before);
  logged(v, cx, 'c', lifecycle('t2', 'started'));
  // (No frame in between.)
  assert.deepEqual([...v.nowAsked], []);
});

// (Since 9H2: the box has the words again, so no "Not sent" bubble says them beside it,
// and the try that failed leaves the outbox. One that is in no box keeps its bubble, one
// however often it is tried: test/came17-came.test.mjs.)
test('a failed send tried again is one message: back in the box each time, no "Not sent" row beside it, one name', async () => {
  const far = farSide({ ops: { user: { ok: false, error: 'no room' } } });
  const { v, cx } = await realPane();
  for (let tries = 1; tries <= 3; tries += 1) {
    v.composer.setValue('hello');
    // (The send button: a second Enter with no key let go between is a held key's repeat,
    // which sends nothing, so that only the first of three such tries ever left the box.)
    await v.composer.submit(cx, { person: true });
    await cx.settle();
    assert.equal(v.composer.text(), 'hello', 'back in the box');
    assert.deepEqual(v.session.outbox, [], `after ${tries}`);
  }
  const drawn = ids(cx.frame(v));
  assert.deepEqual(drawn.filter(id => id.startsWith(`${v.key}-kid-out-`)), []);
  // The same words, sent again, are the same message: one name all along.
  const names = far.asked.filter(a => a.op === 'user').map(a => a.uuid);
  assert.equal(names.length, 3);
  assert.deepEqual([...new Set(names)], [unsent(v.session).uuid]);
});
