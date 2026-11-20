// Cards, on a real pane: which keys answer one, what a "no" leaves on the row it was about,
// and when a card of several questions sends its answers.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { cutChars } = await import('../mod/asks.js');

holdClock();

const answers = far =>
  far.asked.filter(a => a.op === 'respond').map(a => a.response);

// A pane at the card of the recorded permission request, the card a second old.
async function atPermission() {
  const far = farSide();
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 86 });
  v.render(cx);
  cx.elapse(1000);
  const ask = v.session.state.asks[0];
  return { far, v, cx, ask, tool: v.session.state.tools.get(ask.toolId) };
}

const key = async ({ v, cx }, name, modifiers = {}) => {
  v.asks.key({ key: name, modifiers }, cx);
  await cx.settle();
};

// The key is let go, and a person's moment passes before the next: a key that is still
// down when it comes again is a repeat, and answers nothing (asks.js `repeat`).
const letGo = ({ v, cx }, name) => {
  given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key: name, modifiers: {} }, cx);
  cx.elapse(200);
};

test('a "no" leaves the call waiting for what Claude does next; a "yes" has it running at once', async () => {
  const no = await atPermission();
  assert.equal(no.tool.state, 'asking');
  await key(no, '2');
  assert.deepEqual(
    answers(no.far).map(r => r.behavior),
    ['deny']
  );
  assert.equal(no.tool.state, 'pending');
  assert.equal(no.tool.startedAt ?? null, null);
  const yes = await atPermission();
  await key(yes, '1');
  assert.deepEqual(
    answers(yes.far).map(r => r.behavior),
    ['allow']
  );
  assert.equal(yes.tool.state, 'running');
  assert.equal(yes.tool.startedAt, Date.now());
});

test('a digit with Cmd or Ctrl is a shortcut of the app, not an answer', async () => {
  const pane = await atPermission();
  await key(pane, '1', { platform: true });
  await key(pane, '1', { control: true });
  await key(pane, '2', { platform: true });
  assert.deepEqual(answers(pane.far), []);
  assert.equal(pane.v.session.state.asks.length, 1);
  // The digit alone is.
  await key(pane, '1');
  assert.equal(answers(pane.far).length, 1);
});

// A card of two questions, each with one answer to pick.
async function atQuestions() {
  const far = farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  const questions = [
    {
      question: 'Which database?',
      header: 'DB',
      multiSelect: false,
      options: [{ label: 'Postgres' }, { label: 'SQLite' }],
    },
    {
      question: 'Which port?',
      header: 'Port',
      multiSelect: false,
      options: [{ label: '5432' }, { label: '8080' }],
    },
  ];
  apply(s, {
    s: s.seq + 1,
    t: Date.now(),
    k: 'c',
    d: {
      type: 'control_request',
      request_id: 'q1',
      request: {
        subtype: 'can_use_tool',
        tool_name: 'AskUserQuestion',
        input: { questions },
      },
    },
  });
  v.changed(cx);
  v.render(cx);
  cx.elapse(1000);
  return { far, v, cx, ask: s.asks[0] };
}

test('a card of two questions sends nothing until both are answered and Enter is pressed', async () => {
  const pane = await atQuestions();
  const { far, v, cx, ask } = pane;
  // One picked: one question of one choice would be done, this card is not.
  v.asks.pickOption(ask, 0, 1, cx);
  await cx.settle();
  assert.deepEqual(answers(far), []);
  assert.equal(v.error, null);
  // Enter now says what is missing, and sends nothing.
  await key(pane, 'enter');
  assert.deepEqual(answers(far), []);
  assert.equal(v.error, 'Pick an answer for every question first');
  assert.equal(v.session.state.asks.length, 1);
  // The other one picked: still the person's Enter that sends, pressed anew.
  letGo(pane, 'enter');
  v.error = null;
  v.asks.pickOption(ask, 1, 0, cx);
  await cx.settle();
  assert.deepEqual(answers(far), []);
  assert.equal(v.error, null);
  await key(pane, 'enter');
  assert.deepEqual(
    answers(far).map(r => [r.behavior, r.updatedInput.answers]),
    [['allow', { 'Which database?': 'SQLite', 'Which port?': '5432' }]]
  );
  assert.equal(v.session.state.asks.length, 0);
});

test('a digit picks across the questions of a card, in their order', async () => {
  const pane = await atQuestions();
  await key(pane, '4'); // the second answer of the second question
  await key(pane, '1');
  await key(pane, 'enter');
  assert.deepEqual(answers(pane.far)[0].updatedInput.answers, {
    'Which database?': 'Postgres',
    'Which port?': '8080',
  });
});

test('what the log cut out of a request is counted over all its strings, however deep', () => {
  // (A string as the daemon cuts it: half its limit from each end, the marker between.
  // The marker anywhere else is the string's own words: test/rows12-cut.test.mjs.)
  const cut = n => `${'a'.repeat(30000)}\n… [${n} characters cut] …\n${'b'.repeat(30000)}`;
  assert.equal(cutChars(cut(70000)), 70000);
  assert.equal(
    cutChars({
      command: cut(5),
      edits: [{ old_string: cut(7), n: 3 }, null],
    }),
    12
  );
  assert.equal(cutChars(`start\n… [70000 characters cut] …\nend`), 0);
  assert.equal(cutChars('… [9 characters cut] … said in a sentence'), 0);
  assert.equal(cutChars(null), 0);
});
