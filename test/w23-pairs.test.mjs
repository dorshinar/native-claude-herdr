// tools/test.sh node test/w23-pairs.test.mjs
// 23W8: one thing said in two wordings, outside the box.
//  - Esc on a card: "cancels", "declines", "skips" were said of whatever card stood
//    there (a permission that could not be drawn "declined", a form too). One verb for
//    each kind of card, the card's own word for its "no", and true of what Esc sends
//    there (askwords.js `escVerb`): every line that names Esc on a card reads it.
//  - "it has a shape my-claude does not know" is a line of the log's; a part of the
//    pane that could not be drawn says "what it shows has …" (store.js `drawSays`).
//  - a line of the log that could not be read is "one of <whose> lines", not "an event
//    (… line)"; the helper is "the pane's helper" there too.
//  - "shell command" (the pane's help) for what begins with "!", outside the box.
//  - "answered something unexpected" for an answer that is none, whoever answered.
//  - "No earlier conversation in this folder." in /continue and in /resume.
//  - a cut says "<count> … are not shown" (format.js `notShown`), wherever it is.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, realPane, settled } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply, createState, drawSays, faultSays } = await import('../mod/store.js');
const { escSays, escVerb, headed } = await import('../mod/askwords.js');
const { notShown } = await import('../mod/format.js');
const { NO_EARLIER, sheetView } = await import('../mod/sheet.js');
const { describe } = await import('../mod/tools.js');

const URL_REQUEST = {
  subtype: 'elicitation',
  mcp_server_name: 'jira',
  message: 'Sign in to Jira to continue',
  mode: 'url',
  url: 'https://example.com/auth',
  elicitation_id: 'e-1',
};

// Each kind of card: where a recording stands at one, the verb, and what Esc sends.
const KINDS = {
  permission: {
    at: { fixture: 'permission.jsonl', until: 86 },
    verb: 'denies',
    says: 'Esc denies it',
    sent: response => response.behavior === 'deny' && /rejected/.test(response.message),
  },
  plan: {
    at: { fixture: 'plan.jsonl', until: 89 },
    verb: 'keeps planning',
    says: 'Esc keeps planning',
    sent: response => response.behavior === 'deny' && /keep planning/.test(response.message),
  },
  question: {
    at: { fixture: 'question.jsonl', until: 117 },
    verb: 'skips',
    says: 'Esc skips it',
    sent: response => response.behavior === 'deny' && response.message === 'The user declined.',
  },
  form: {
    at: { fixture: 'elicitation.jsonl', until: Infinity },
    verb: 'cancels',
    says: 'Esc cancels it',
    sent: response => response.action === 'cancel',
  },
  'a request of a server that is no form': {
    at: { fixture: 'elicitation.jsonl', until: Infinity },
    request: URL_REQUEST,
    verb: 'declines',
    says: 'Esc declines it',
    sent: response => response.action === 'decline',
  },
};

for (const [kind, { at, request, verb, says, sent }] of Object.entries(KINDS))
  test(`23W8: Esc on a card, ${kind}: "${verb}", and that is what Esc sends`, async t => {
    const pane = await askingPane({ ...at, far: {} });
    const { v, cx, ask } = pane;
    t.after(() => v.session.close());
    if (request) {
      for (const key of Object.keys(ask.request)) delete ask.request[key];
      Object.assign(ask.request, request);
    }
    assert.equal(escVerb(ask), verb);
    assert.equal(escSays(ask), says);
    cx.frame(v);
    cx.elapse(1000);
    v.escape(cx);
    await cx.settle();
    await settled();
    const answers = pane.answers();
    assert.equal(answers.length, 1, JSON.stringify(pane.side.asked.map(a => a.op)));
    assert.ok(sent(answers[0]), JSON.stringify(answers[0]));
  });

test('23W8: a card that could not be drawn names Esc by the kind of card, in its line and under a yes that is tried', async () => {
  for (const [kind, { at, request, says }] of Object.entries(KINDS)) {
    const pane = await askingPane({ ...at, far: {} });
    const { v, cx, ask } = pane;
    if (request) {
      for (const key of Object.keys(ask.request)) delete ask.request[key];
      Object.assign(ask.request, request);
    }
    // The request reads as it did; drawing its card throws.
    Object.defineProperty(ask, 'title', {
      configurable: true,
      get() {
        throw new TypeError('secret words');
      },
    });
    Object.defineProperty(ask.request, 'tool_name', {
      configurable: true,
      enumerable: true,
      get() {
        throw new TypeError('secret words');
      },
    });
    Object.defineProperty(ask.request, 'message', {
      configurable: true,
      enumerable: true,
      get() {
        throw new TypeError('secret words');
      },
    });
    Object.defineProperty(ask.request, 'input', {
      configurable: true,
      enumerable: true,
      get() {
        throw new TypeError('secret words');
      },
    });
    const drawn = texts(cx.frame(v));
    const line = drawn.find(text => text.startsWith('This card could not be drawn'));
    assert.equal(
      line,
      `This card could not be drawn: what it shows has a shape my-claude does not know. ${says}. /status lists the fault.`,
      `${kind}: ${JSON.stringify(drawn.filter(text => /could not/.test(text)))}`
    );
    cx.elapse(1000);
    cx.frame(v);
    // A yes that is tried on it: the line over the box names the same key and verb.
    await v.asks.answer(ask, 'allow', cx);
    await cx.settle();
    await settled();
    assert.equal(
        v.error,
      `Not answered: the card above could not be drawn, so nothing is approved or picked on it. ${says}.`,
      kind
    );
    assert.deepEqual(pane.answers(), [], kind);
    v.session.close();
  }
});

test('23W8: a part of the pane is no line of a shape: what could not be drawn says "what it shows"', () => {
  assert.equal(faultSays(new TypeError('x')), 'it has a shape my-claude does not know');
  assert.equal(faultSays(new RangeError('x')), 'it is too large or nested too deep');
  assert.equal(drawSays(new TypeError('x')), 'what it shows has a shape my-claude does not know');
  assert.equal(drawSays(new RangeError('x')), 'what it shows is too large or nested too deep');
  for (const says of [faultSays, drawSays])
    for (const thrown of [new Error('x'), new ReferenceError('x'), 'words', null])
      assert.equal(says(thrown), 'my-claude ran into a fault of its own');
});

test("23W8: a line of the log that could not be read: \"one of <whose> lines\", and the helper is the pane's helper", () => {
  const SECRET = 'secret words';
  const bad = d =>
    new Proxy(d, {
      get(target, key) {
        if (key === 'type' || key === 'subtype') return target[key];
        // (What the line that says so asks of the line itself.)
        if (['event', 'request', 'response'].includes(key)) return undefined;
        throw new TypeError(SECRET);
      },
    });
  const said = (k, d) => {
    const state = createState();
    apply(state, { s: 1, t: 1, k, d: bad(d) });
    return {
      row: state.items.find(row => row.kind === 'notice' && row.subtype === 'store')?.text,
      counted: [...state.unknown.keys()],
    };
  };
  const helper = said('b', { type: 'bridge' });
  assert.equal(
    helper.row,
    "my-claude could not read one of the pane's helper's lines (bridge): it has a shape my-claude does not know. The lines after it are read."
  );
  assert.deepEqual(helper.counted, [`could not read the pane's helper's bridge line (${SECRET})`]);
  assert.equal(
    said('c', { type: 'system', subtype: 'task_started' }).row,
    "my-claude could not read one of Claude Code's lines (system/task_started): it has a shape my-claude does not know. The lines after it are read."
  );
  assert.match(said('u', { type: 'user' }).row, /^my-claude could not read one of the pane's own lines \(user\): /);
  assert.match(said('h', { type: 'user' }).row, /^my-claude could not read one of the conversation file's lines \(user\): /);
});

test('23W8: what begins with "!" is a shell command, as the help has it', async t => {
  const { refused } = await import('../mod/commands.js');
  farSide({});
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  v.composer.setText('!ls', cx);
  refused(v);
  assert.equal(v.error, 'Not sent: press Enter in the pane for a command or a shell command');
  const { NOT_QUOTED } = await import('../mod/quote.js');
  assert.equal(
    NOT_QUOTED.bash,
    'Not quoted: the box holds a shell command, and the quote would run as part of it. Clear the box first.'
  );
});

test('23W8: an answer that is none is "something unexpected", whoever answered', async t => {
  const { bridgeJson } = await import('../mod/transport.js');
  globalThis.__exec = async () => ({ code: 0, stdout: 'motd: welcome', stderr: '' });
  t.after(() => (globalThis.__exec = undefined));
  await assert.rejects(
    () => bridgeJson('a-machine-of-this-test', ['list'], 1000),
    /^Error: the pane's helper answered something unexpected: motd: welcome$/
  );
  const transport = await import('../mod/transport.js');
  assert.equal(transport.NO_PLACE, 'the log reader answered something unexpected: no place in the log');
});

test('23W8: "No earlier conversation in this folder." in /continue and in /resume', async t => {
  assert.equal(NO_EARLIER, 'No earlier conversation in this folder.');
  farSide({ bridge: { sessions: { cwd: '/w', sessions: [] } } });
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  await v.runLocal('continue', '', cx);
  await cx.settle();
  assert.equal(v.error, NO_EARLIER);
  await v.runLocal('resume', '', cx);
  await cx.settle();
  await settled();
  assert.ok(texts(sheetView(v, theme)).includes(NO_EARLIER), texts(sheetView(v, theme)).join(' | '));
});

test('23W8: a cut is said in one form: the count, what is counted, "not shown"', () => {
  assert.equal(notShown(1, 'more line'), '1 more line is not shown');
  assert.equal(notShown(99960, 'more line'), '99,960 more lines are not shown');
  assert.equal(notShown(2, 'more field of this call', 'more fields of this call'), '2 more fields of this call are not shown');
  // A heading's middle.
  assert.equal(headed('x'.repeat(1300)), `${'x'.repeat(120)}⋯ 1,000 characters are not shown ⋯${'x'.repeat(180)}`);
  assert.equal(headed('x'.repeat(301)).slice(120, -180), '⋯ 1 character is not shown ⋯');
  // A skill's text past its sixty lines.
  const skill = n =>
    describe({
      kind: 'tool',
      name: 'Skill',
      input: { skill: 's' },
      loaded: Array.from({ length: n }, (_, i) => `line ${i}`).join('\n'),
    });
  const text = d => JSON.stringify(d);
  assert.match(text(skill(61)), /… 1 more line is not shown/);
  assert.match(text(skill(2000)), /… 1,940 more lines are not shown/);
  assert.doesNotMatch(text(skill(2000)), /… and /);
});
