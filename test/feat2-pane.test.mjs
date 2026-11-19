// Send now in the pane, on a real view over a scripted far side: what each waiting message
// offers, what is asked of the daemon, and what the pane says of Claude Code's answer.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, REFUSED, TIMEOUT } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { click, ids, texts, theme } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

const KNOWS = [
  'interrupt_receipt_v1',
  'interrupt_cancel_queued_v1',
  'interrupt_send_now_v1',
];
const OLDER = ['interrupt_receipt_v1', 'interrupt_cancel_queued_v1'];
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
async function working(waiting = ['t2'], capabilities = KNOWS) {
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities,
  });
  for (const uuid of waiting) {
    logged(v, cx, 'u', { type: 'user', uuid, text: `say ${uuid}` });
    logged(v, cx, 'c', lifecycle(uuid, 'queued'));
  }
  return { v, cx };
}
// The log says the turn took a waiting message in.
const taken = (v, cx, uuid) => logged(v, cx, 'c', lifecycle(uuid, 'started'));
const toDaemon = far =>
  far.asked.filter(a => a.to === 'daemon').map(({ to: _to, ...cmd }) => cmd);
const row = (v, index) => {
  const drawn = v.queue(theme);
  return {
    drawn,
    words: texts(drawn),
    has: id => ids(drawn).includes(`${v.key}-queued-${id}-${index}`),
  };
};
const answers = send_now => ({
  control: { interrupt: { still_queued: ['t2'], send_now } },
});

test('each waiting message has Send now beside its ×, and the line says the key', async () => {
  farSide(answers('delivering'));
  const { v } = await working(['t2', 't3']);
  const words = texts(v.queue(theme));
  assert.deepEqual(
    words.filter(w => w === 'Send now' || w === 'Ctrl+Enter' || w === 'Waiting' || w === 'Queued'),
    ['Waiting', 'Send now', 'Waiting', 'Send now', 'Ctrl+Enter']
  );
  for (const index of [0, 1])
    assert.deepEqual(
      [row(v, index).has('now'), row(v, index).has('x')],
      [true, true]
    );
});

test('a click asks Claude Code to take that message now: no Stop, nothing cancelled, nothing sent again', async () => {
  const far = farSide(answers('delivering'));
  const { v, cx } = await working(['t2', 't3']);
  await click(v.queue(theme), `${v.key}-queued-now-1`, cx);
  await cx.settle();
  assert.deepEqual(toDaemon(far), [
    { op: 'interrupt', send_now: true, message_uuid: 't3', wait: 10 },
  ]);
  // It worked: nothing is said. The message waits until the log says it was taken in.
  assert.equal(v.error, null);
  assert.deepEqual(
    v.session.state.queue.map(q => q.uuid),
    ['t2', 't3']
  );
  assert.equal(v.session.state.run.stopping ?? false, false);
  // What was pressed says so, and cannot be pressed twice; its × stays. So does what
  // Claude Code said goes along with it (its answer lists what waited: "t2" here).
  assert.deepEqual(
    [row(v, 1).has('now'), row(v, 1).has('x'), row(v, 0).has('now')],
    [false, true, false]
  );
  assert.deepEqual(
    row(v, 0).words.filter(w => w === 'Sending now…'),
    ['Sending now…', 'Sending now…']
  );
  // One typed after the answer was not part of it.
  logged(v, cx, 'u', { type: 'user', uuid: 't4', text: 'say t4' });
  assert.equal(row(v, 2).has('now'), true);
  taken(v, cx, 't2');
  taken(v, cx, 't3');
  assert.deepEqual(
    v.session.state.queue.map(q => q.uuid),
    ['t4']
  );
  assert.ok(!texts(v.queue(theme)).includes('Sending now…'));
});

test('a Claude Code that does not know Send now is not offered it, and is asked nothing', async () => {
  const far = farSide();
  const { v, cx } = await working(['t2'], OLDER);
  assert.deepEqual([row(v, 0).has('now'), row(v, 0).has('x')], [false, true]);
  assert.ok(!row(v, 0).words.includes('Ctrl+Enter'));
  // The key finds nothing to do it with, and says so: no plain interrupt goes out.
  await v.sendNowKey(cx);
  await v.sendNow('t2', cx);
  assert.deepEqual(toDaemon(far), []);
  assert.match(v.error, /has no Send now/);
  // A recorded conversation has nobody to ask.
  const recorded = await working(['t2']);
  recorded.v.session.recorded = true;
  assert.equal(row(recorded.v, 0).has('now'), false);
  await recorded.v.sendNowKey(recorded.cx);
  assert.deepEqual([toDaemon(far), recorded.v.error], [[], null]);
});

test('"nothing waiting" is said while the message still looks as if it waited, and goes with it', async () => {
  const far = farSide(answers('nothing_waiting'));
  const { v, cx } = await working(['t2']);
  await v.sendNow('t2', cx);
  assert.equal(toDaemon(far).length, 1);
  assert.equal(v.error, 'Nothing was waiting: Claude already has it');
  // Nothing was done: the row is as it was, to be pressed again.
  assert.deepEqual(
    [row(v, 0).has('now'), row(v, 0).words.includes('Sending now…')],
    [true, false]
  );
  // The log catches up: the message was in the turn. The line has nothing left to say.
  taken(v, cx, 't2');
  assert.equal(v.error, null);
});

test('a turn Claude Code stopped for the message needs no line: the conversation shows it', async () => {
  farSide(answers('stopped'));
  const { v, cx } = await working(['t2']);
  await v.sendNow('t2', cx);
  assert.equal(v.error, null);
  // The log, as Claude Code wrote it: its answer, the mark of the cut, the turn's end.
  logged(v, cx, 'c', {
    type: 'control_response',
    response: { subtype: 'success', request_id: 'mc-1-3', response: { still_queued: ['t2'], send_now: 'stopped' } },
  });
  logged(v, cx, 'c', {
    type: 'user',
    uuid: 'm1',
    message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] },
  });
  logged(v, cx, 'c', { type: 'result', subtype: 'error_during_execution', is_error: true });
  const drawn = texts(v.render(cx));
  assert.ok(drawn.includes('Stopped to answer your new message'), drawn.join(' | '));
  assert.ok(!drawn.includes('Interrupted') && !drawn.includes('The turn failed'));
  // (An answer that does not say what was done is not taken for a failure.)
  farSide({ control: { interrupt: {} } });
  const silent = await working(['t2']);
  await silent.v.sendNow('t2', silent.cx);
  assert.equal(silent.v.error, null);
});

test('a Send now that could not be asked, or got no answer, says why and leaves the row to be pressed again', async () => {
  for (const [far, words, asleep] of [
    [
      { control: { interrupt: REFUSED('not while compacting') } },
      'Could not send now: not while compacting',
    ],
    [
      { control: { interrupt: TIMEOUT } },
      'Could not send now: Claude Code did not answer in time',
    ],
    [
      {
        ops: {
          interrupt: { ok: false, error: 'this Claude Code has no Send now' },
        },
      },
      'Could not send now: this Claude Code has no Send now',
    ],
    [
      { daemon: 'dead' },
      'Could not send now: the conversation is asleep',
      true,
    ],
  ]) {
    const side = farSide(far);
    const { v, cx } = await working(['t2']);
    await v.sendNow('t2', cx);
    assert.equal(v.error, words);
    assert.deepEqual(
      [row(v, 0).has('now'), row(v, 0).words.includes('Sending now…')],
      [true, false],
      words
    );
    // (Nothing is started for it: a conversation that sleeps has nothing waiting.)
    if (asleep) assert.equal(side.started(), false);
  }
});

test('the key: an empty box sends what waits; with nothing waiting, or Claude at rest, it asks nothing', async () => {
  const far = farSide(answers('delivering'));
  const { v, cx } = await working(['t2', 't3']);
  await v.sendNowKey(cx);
  // No name: every waiting message counts.
  assert.deepEqual(toDaemon(far), [
    { op: 'interrupt', send_now: true, wait: 10 },
  ]);
  assert.deepEqual(
    [0, 1].map(index => row(v, index).words.includes('Sending now…')),
    [true, true]
  );
  const none = farSide(answers('nothing_waiting'));
  const alone = await working([]);
  await alone.v.sendNowKey(alone.cx);
  assert.deepEqual([toDaemon(none), alone.v.error], [[], null]);
  const rest = await realPane();
  await rest.v.sendNowKey(rest.cx);
  assert.deepEqual([toDaemon(none), rest.v.error], [[], null]);
});

test('the key with words in the box: they are sent, and while Claude works they are asked for by name', async () => {
  const far = farSide(answers('delivering'));
  const { v, cx } = await working([]);
  v.composer.input.text = 'say hi';
  await v.sendNowKey(cx);
  const sent = toDaemon(far);
  assert.deepEqual(
    sent.map(cmd => cmd.op),
    ['user', 'interrupt']
  );
  // A person's own words, sent once, and then named: Claude Code takes only what it has.
  assert.deepEqual([sent[0].text, sent[0].person], ['say hi', true]);
  assert.deepEqual(sent[1], {
    op: 'interrupt',
    send_now: true,
    message_uuid: sent[0].uuid,
    wait: 10,
  });
  assert.equal(v.composer.text(), '');
  // At rest it is Enter: the message opens a turn.
  const idle = farSide(answers('nothing_waiting'));
  const rest = await realPane();
  rest.v.composer.input.text = 'hello';
  await rest.v.sendNowKey(rest.cx);
  assert.deepEqual(idle.sent(), ['user hello']);
  assert.equal(rest.v.error, null);
});

test('a press while Claude Code is still being asked asks nothing more', async () => {
  // (The key repeats while it is held down.)
  const said = {
    ok: true,
    request_id: 'mc-1-1',
    response: { subtype: 'success', response: { still_queued: ['t2', 't3'], send_now: 'delivering' } },
  };
  let answer;
  const far = farSide({
    // The first is answered when the test says so, a later one at once.
    ops: { interrupt: () => (answer ? said : new Promise(resolve => (answer = () => resolve(said)))) },
  });
  const { v, cx } = await working(['t2', 't3']);
  const first = v.sendNowKey(cx);
  await flush();
  await v.sendNowKey(cx);
  await v.sendNow('t3', cx);
  assert.equal(toDaemon(far).length, 1);
  answer();
  await first;
  // Once it has answered, a press asks again.
  await v.sendNow('t3', cx);
  assert.equal(toDaemon(far).length, 2);
});

test('a message still on its way to the daemon is delivered first, and never sent twice', async () => {
  let arrive;
  const far = farSide({
    ...answers('delivering'),
    ops: {
      user: () =>
        new Promise(resolve => (arrive = () => resolve({ ok: true }))),
    },
  });
  const { v, cx } = await working([]);
  v.composer.input.text = 'say hi';
  const sending = v.composer.submit(cx);
  await flush();
  // It waits over the box already (Claude works), and the daemon has not answered yet.
  assert.deepEqual(texts(v.queue(theme)).includes('say hi'), true);
  const uuid = v.session.outbox[0].uuid;
  const pressing = v.sendNow(uuid, cx);
  await flush();
  assert.deepEqual(
    toDaemon(far).map(cmd => cmd.op),
    ['user']
  );
  arrive();
  await Promise.all([sending, pressing]);
  assert.deepEqual(
    toDaemon(far).map(cmd => [cmd.op, cmd.uuid ?? cmd.message_uuid]),
    [
      ['user', uuid],
      ['interrupt', uuid],
    ]
  );
});

test('a message that was not delivered is not asked for', async () => {
  const far = farSide({
    ...answers('delivering'),
    ops: { user: { ok: false, error: 'no room' } },
  });
  const { v, cx } = await working([]);
  v.composer.input.text = 'say hi';
  await v.sendNowKey(cx);
  assert.deepEqual(
    toDaemon(far).map(cmd => cmd.op),
    ['user']
  );
  // (The box says why, and has the words again.)
  assert.match(v.composer.error, /Not sent: no room/);
  assert.equal(v.composer.text(), 'say hi');
});

test("a command the pane sends in the person's name is not said to be typed by a person", async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  await v.say('/compact', cx);
  v.composer.input.text = 'and then the tests';
  // (His own Enter: the text field says it. See box5-sending.test.mjs for who pressed.)
  v.composer.input.say('submit', {});
  await cx.settle();
  assert.deepEqual(
    toDaemon(far).map(cmd => [cmd.text, cmd.person]),
    [
      ['/compact', false],
      ['and then the tests', true],
    ]
  );
});
