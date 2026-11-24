// tools/test.sh node test/r24-doors.test.mjs
// 24R2, 24R3: what the far side answers to a send, to `ensure` and to `status` is an
// answer only where it is a record of that answer's shape (transport.js `sendTo`,
// `bridgeJson`: a send's says `ok`, true or false; a slot's status says `alive`; an
// `ensure` says `started`, how to `start`, or an `error`). Anything else is no answer:
// the message is NOT SENT, in the words of an answer that is none ("the pane's helper
// answered something unexpected: …"), and the box keeps it (it is his until a log
// shows it). Before: `{}`, `[]`, `5`, `"x"` and `{"ok":"maybe"}` each wrote "had" (the
// box empty, the message in no log, nothing said), and `null` put the pane's own JS
// message under the box ("Not sent: Cannot read properties of null (reading 'ok')").
//
// The table: nine answers at each of three doors, through the real pane, box and loop.
//
//   the door                              | what he meets, for every one of the nine
//   a send (the daemon lives)             | the box keeps the message; under it "Not sent:
//                                         |   the pane's helper answered something
//                                         |   unexpected: <the answer>"
//   `ensure` (his message wakes a         | the same line, the same box; nothing was started
//     conversation that sleeps)           |
//   `status` (the pane connects)          | "Not reading the conversation: the pane's helper
//                                         |   answered something unexpected: <the answer>.
//                                         |   Trying again; …", and it goes with the next
//                                         |   answer that is one
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { flush, holdClock, realPane, storage } from './stubs/pane.mjs';

holdClock();
await import('../mod/main.js');
const { awaySays } = await import('../mod/states.js');
const { bridgeJson, sendTo, unexpected } = await import('../mod/transport.js');

// The nine: what the call prints, exit 0. [its name, the output, as it is quoted]
const NINE = [
  ['{}', '{}'],
  ['[]', '[]'],
  ['5', '5'],
  ['"x"', '"x"'],
  ['{"ok":"maybe"}', '{"ok":"maybe"}'],
  ['null', 'null'],
  ['half a JSON', '{"ok": tr'],
  ['an error text', 'Traceback (most recent call last):'],
  ['nothing', '', 'nothing'],
];
const says = ([, out, quoted = out]) => unexpected("the pane's helper", quoted);
const RAW =
  /Cannot read prop|is not a function|undefined \(reading|is not iterable|\[object /;

const line = (s, d, k = 'c') => ({ s, t: 1, k, d });
const START = [
  line(1, { type: 'bridge', version: 1, pid: 9, cwd: '/w' }, 'b'),
  line(2, { type: 'system', subtype: 'init', session_id: 'S', model: 'm' }),
  line(3, { type: 'system', subtype: 'session_state_changed', state: 'idle' }),
];
const NEVER = new Promise(() => {});
const turns = async (n = 12) => {
  for (let i = 0; i < n; i += 1) await flush();
};

// A pane over a far side whose calls of one kind print `out` (the others answer as a
// far side does): `door` is 'send', 'ensure' or 'status'. `daemon`: whether one lives.
async function pane(t, door, out, daemon) {
  const st = storage();
  const disk = globalThis.__disk;
  const covers = disk.covers.bind(disk);
  disk.covers = path => !String(path).includes('/mods/') && covers(path);
  const { v, cx } = await realPane();
  const s = v.session;
  t.after(() => {
    s.close();
    disk.covers = covers;
    st.end();
  });
  const held = { out, calls: 0 };
  const far = farSide({
    daemon: daemon ? 'live' : 'dead',
    bridge: {
      status: () => ({
        alive: daemon,
        log: true,
        meta: { state: daemon ? 'idle' : 'exited', session_id: 'S' },
      }),
    },
    tail: call =>
      call.offset === 0 ? piece(0, START, { alive: daemon }) : NEVER,
  });
  const exec = globalThis.__exec;
  globalThis.__exec = async (program, args, options) => {
    const which = args.includes('-S')
      ? args.includes('--wait')
        ? 'tail'
        : 'send'
      : String(args[3] ?? '').endsWith('.py')
        ? args[4]
        : null;
    if (which !== door || held.out === null)
      return exec(program, args, options);
    held.calls += 1;
    return { code: 0, stdout: held.out, stderr: '' };
  };
  return { v, cx, s, far, held };
}
async function pass(cx, seconds) {
  for (let step = 0; step < seconds * 4; step += 1) {
    await turns(6);
    cx.elapse(250);
  }
  await turns(6);
}

// He types a message and presses Enter; what stands once the send is over.
async function sends(p, text) {
  const { v, cx, s } = p;
  v.composer.setText(text, cx);
  let threw = null;
  const going = v.composer.submit(cx, { person: true }).catch(e => {
    threw = e;
  });
  for (let i = 0; i < 40; i += 1) {
    await turns(6);
    cx.elapse(250);
  }
  await going;
  const entry = [...s.sent.values()].find(m => m.text === text);
  return {
    box: String(v.composer.text() ?? ''),
    under: String(v.composer.error ?? ''),
    answer: entry?.answer ?? null,
    threw,
  };
}

for (const cell of NINE) {
  const [name, out] = cell;
  test(`24R2, 24R3: a send answered with ${name}: not sent, said so, the box keeps the message`, async t => {
    const p = await pane(t, 'send', out, true);
    p.s.link = 'connecting';
    p.s.run(p.cx);
    await pass(p.cx, 1);
    assert.equal(p.s.link, 'live');
    const got = await sends(p, 'my words');
    assert.deepEqual(got, {
      box: 'my words',
      under: `Not sent: ${says(cell)}`,
      answer: 'none',
      threw: null,
    });
    assert.ok(!RAW.test(got.under));
    assert.equal(p.held.calls, 1);
  });

  test(`24R2, 24R3: \`ensure\` answered with ${name} to the message that wakes a conversation: not sent, said so, the box keeps it, nothing is started`, async t => {
    const p = await pane(t, 'ensure', out, false);
    p.s.link = 'connecting';
    p.s.run(p.cx);
    await pass(p.cx, 1);
    assert.equal(p.s.link, 'stopped');
    const got = await sends(p, 'my words');
    assert.deepEqual(got, {
      box: 'my words',
      under: `Not sent: ${says(cell)}`,
      answer: 'none',
      threw: null,
    });
    assert.ok(p.held.calls >= 1);
    assert.deepEqual(
      p.far.hc.filter(args => args[0] === 'run'),
      [],
      'no daemon was started'
    );
  });

  test(`24R2, 24R3: \`status\` answered with ${name} to a pane that connects: the line says so, tries again, and goes with an answer that is one`, async t => {
    const p = await pane(t, 'status', out, true);
    p.s.link = 'connecting';
    p.s.run(p.cx);
    await pass(p.cx, 4);
    assert.deepEqual(
      [p.s.link, p.s.away, p.s.error],
      ['offline', 'answer', says(cell)]
    );
    const said = awaySays(p.s);
    assert.equal(said.title, 'Cannot read the conversation');
    assert.ok(
      said.note.startsWith(
        "Not reading the conversation: the pane's helper answered something unexpected: "
      )
    );
    assert.ok(
      said.note.endsWith(
        ' Trying again; what Claude does meanwhile shows once it is read again.'
      )
    );
    assert.ok(!RAW.test(said.note) && !RAW.test(said.detail));
    // (Nothing was started on the word of an answer that is none.)
    assert.equal(p.far.asked.filter(a => a.verb === 'ensure').length, 0);
    p.held.out = null;
    await pass(p.cx, 40);
    assert.deepEqual([p.s.link, p.s.away, p.s.error], ['live', null, null]);
  });
}

// The shapes themselves, at the two calls: what is an answer, and what is none.
test('24R2: what a send is answered with, cell by cell (`sendTo`)', async () => {
  const cells = [
    ['{"ok":true}', true],
    ['{"ok": false, "error": "no", "dead": true}', true],
    ['{"ok":true,"request_id":"r","response":null,"timeout":true}', true],
    ['{"ok":1}', false],
    ['{"error":"no"}', false],
    ['{"ok":null}', false],
    ['[{"ok":true}]', false],
    ['true', false],
    ['  \n', false],
  ];
  const wrong = [];
  for (const [out, taken] of cells) {
    globalThis.__exec = async () => ({ code: 0, stdout: out, stderr: '' });
    const got = await sendTo(null, 't', { op: 'status' }).then(
      () => true,
      e =>
        e.message ===
        unexpected("the pane's helper", out.trim() ? out : 'nothing')
          ? false
          : `threw ${e.message}`
    );
    if (got !== taken) wrong.push(`${out}: ${got}`);
  }
  assert.deepEqual(wrong, []);
});

test("24R3: what the helper's commands are answered with, cell by cell (`bridgeJson`)", async () => {
  const cells = [
    ['status', '{"alive":true,"meta":{},"log":true}', true],
    ['status', '{"alive":false,"meta":null,"log":false,"start":{}}', true],
    ['status', '{"alive":"x","meta":"y"}', false],
    ['status', '{"meta":{}}', false],
    ['ensure', '{"started":false,"meta":{}}', true],
    ['ensure', '{"started":true,"meta":{}}', true],
    [
      'ensure',
      '{"start":{"argv":["python3"]},"name":"mc-t","cwd":"/w","meta":{}}',
      true,
    ],
    ['ensure', '{"error":"no such folder: /x"}', true],
    ['ensure', '{"started":false,"ending":true,"meta":{}}', true],
    ['ensure', '{"start":"x"}', false],
    ['ensure', '{"meta":{}}', false],
    // Any other command of the helper's: a record.
    ['sessions', '{"cwd":null,"sessions":[]}', true],
    ['handed', '{"ok":false}', true],
    ['stats', '{}', true],
    ['sessions', '[]', false],
    ['files', 'null', false],
    ['files', '7', false],
  ];
  const wrong = [];
  for (const [verb, out, taken] of cells) {
    globalThis.__exec = async (_program, args) =>
      String(args[3] ?? '').endsWith('.py')
        ? { code: 0, stdout: out, stderr: '' }
        : { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
    const got = await bridgeJson(null, [verb, 't']).then(
      () => true,
      e =>
        e.unshaped && e.message === unexpected("the pane's helper", out)
          ? false
          : `threw ${e.message}`
    );
    if (got !== taken) wrong.push(`${verb} ${out}: ${got}`);
  }
  assert.deepEqual(wrong, []);
});
