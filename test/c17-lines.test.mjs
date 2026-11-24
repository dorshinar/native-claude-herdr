// tools/test.sh node test/c17-lines.test.mjs
// The line above the box, pass 17 (17C2, 17C1): one rule for when it goes.
// A line said plainly is about the conversation and goes when the next turn begins. A
// line said of something (a card, the box's text, a file, a message that waits) stands
// while that is so. Whether it is still so was asked only where somebody called
// `errorPassed`, and three times nobody had (17H6, 3ac0a38, 17C1). The reading of the
// line asks now (main.js `lineNow`), so every frame does: here no test calls
// `errorPassed`, and none sets the line to null by hand.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  askingPane,
  holdClock,
  letGo,
  logged,
  realPane,
} from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

await import('../mod/main.js');

holdClock();

const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
  letGo(c.v, cx, 'enter');
};
const FAR = {
  ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } },
};
// The line as the pane draws it: null where no frame shows it.
const drawn = (v, cx, line) => texts(v.render(cx)).includes(line);

// -- 17C2: the reading asks ---------------------------------------------------------------------

test('17C2: a line said of something goes when that goes, with nobody asking for it', async t => {
  const { v, cx } = await realPane();
  t.after(() => v.session.close?.());
  let there = true;
  v.errorWhile('The thing is still there', () => there);
  assert.equal(v.error, 'The thing is still there');
  assert.ok(drawn(v, cx, 'The thing is still there'));
  there = false;
  // (No `errorPassed`, no word of the log, no key in the box: the next frame is enough.)
  assert.ok(
    !drawn(v, cx, 'The thing is still there'),
    'the frame does not draw it'
  );
  assert.equal(v.error, null);
  assert.equal(v.failed, null, 'it is dropped, not only hidden');
  there = true;
  assert.equal(
    v.error,
    null,
    'and what it spoke of coming back does not say it again'
  );
});

test('17C2: a line said of something is not taken by the next turn; a plain line is', async t => {
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 60 });
  t.after(() => v.session.close?.());
  const turn = () => {
    logged(v, cx, 'c', {
      type: 'result',
      subtype: 'success',
      is_error: false,
      result: '',
    });
    logged(v, cx, 'u', {
      type: 'user',
      uuid: `u-${Math.random()}`,
      text: 'go on',
    });
    logged(v, cx, 'c', {
      type: 'system',
      subtype: 'status',
      status: 'requesting',
    });
  };
  v.error = 'Could not cancel: no answer';
  const since = v.failed.since;
  turn();
  assert.notEqual(v.session.state.run.since, since, 'the test: a turn began');
  assert.equal(v.error, null, 'the plain line went with the turn');
  let there = true;
  v.errorWhile('The thing is still there', () => there);
  turn();
  assert.equal(v.error, 'The thing is still there');
  there = false;
  assert.equal(v.error, null);
});

test('17C2: a line of several parts asks each part once a reading', async t => {
  const { v } = await realPane();
  t.after(() => v.session.close?.());
  const asked = { one: 0, two: 0 };
  const holds = { one: true, two: true };
  v.errorOf([
    ['One.', () => ((asked.one += 1), holds.one)],
    ['Two.', () => ((asked.two += 1), holds.two)],
  ]);
  asked.one = asked.two = 0;
  assert.equal(v.error, 'One. Two.');
  assert.deepEqual(asked, { one: 1, two: 1 });
  holds.one = false;
  assert.equal(v.error, 'Two.');
  holds.two = false;
  assert.equal(v.error, null);
  assert.equal(v.failed, null);
});

test('17C2: a line that reads the box looks at its text anew only when the text or the log moved', async t => {
  const { v, cx } = await realPane();
  t.after(() => v.session.close?.());
  const c = v.composer;
  keys(c, 'some words');
  let walks = 0;
  const stays = c.byText(text => ((walks += 1), text.includes('words')));
  for (let i = 0; i < 50; i += 1) assert.equal(stays(), true);
  assert.equal(walks, 1, 'fifty frames, one look');
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'status',
    status: 'requesting',
  });
  assert.equal(stays(), true);
  assert.equal(walks, 2, 'the log went on: asked again');
  keys(c, ' and more');
  assert.equal(stays(), true);
  assert.equal(walks, 3);
  c.input.set_value('nothing');
  assert.equal(stays(), false);
  assert.equal(walks, 4);
});

// The three facts of "Take the file off to run the line" (a "!" line, a file, a card):
// whichever goes, the line goes, by the frame alone.
const FILE_LINE =
  'Not sent: a "!" line with a file attached is no shell command, and no answer to what Claude asks. Take the file off to run the line.';
for (const [how, act] of [
  ['the file is taken off', (pane, c, cx) => c.detach(c.files[0].id, cx)],
  ['the card is answered by its button', pane => pane.click('allow')],
  ['Esc declines the card', (pane, _c, cx) => pane.v.escape(cx)],
])
  test(`17C2: "Take the file off to run the line" goes when ${how}`, async () => {
    const pane = await askingPane({ far: FAR });
    const { v, cx } = pane;
    const c = v.composer;
    c.prompts = [];
    c.input.focus();
    pane.draw();
    cx.elapse(3000);
    keys(c, '!ls');
    c.attach('/w/a.txt', cx);
    pane.draw();
    await enter(c, cx);
    assert.equal(v.error, FILE_LINE);
    await act(pane, c, cx);
    await cx.settle();
    assert.ok(!drawn(v, cx, FILE_LINE));
    assert.equal(v.error, null);
    v.session.close?.();
  });

// -- 17C1: three lines that were said plainly, and stood on -------------------------------------

const PICK = 'Pick an answer for every question first';
const ATTACHED = 'What is attached stays in the box: an answer is words only';
const status = (v, cx) => logged(v, cx, 'c', { type: 'system', subtype: 'status', status: 'requesting' });
const takenBack = (v, cx, ask) => logged(v, cx, 'c', { type: 'control_cancel_request', request_id: ask.id });
// A turn ends and the next begins.
const nextTurn = (v, cx) => {
  logged(v, cx, 'c', { type: 'result', subtype: 'success', is_error: false, result: '' });
  logged(v, cx, 'u', { type: 'user', uuid: `u-${v.session.state.seq}`, text: 'go on' });
  logged(v, cx, 'c', { type: 'system', subtype: 'status', status: 'requesting' });
};

// A card of two questions, Enter pressed with nothing picked.
async function unpicked() {
  const pane = await askingPane({ far: FAR, fixture: 'question.jsonl', until: 117 });
  const { v, cx, ask } = pane;
  pane.draw();
  cx.elapse(3000);
  assert.equal(await v.asks.submitQuestions(ask, cx), false);
  assert.equal(v.error, PICK);
  return pane;
}

test('17C1: "Pick an answer for every question first" goes when the card is answered', async () => {
  const pane = await unpicked();
  const { v, cx, ask } = pane;
  ask.request.input.questions.forEach((_q, i) => v.asks.pickOption(ask, i, 0, cx));
  assert.equal(await v.asks.submitQuestions(ask, cx), true);
  await cx.settle();
  assert.equal(v.session.state.asks.length, 0);
  assert.equal(v.error, null);
  assert.ok(!drawn(v, cx, PICK));
  v.session.close?.();
});

// An answer that failed once: the card is back, with its line.
async function failedOnce() {
  let n = 0;
  const far = {
    ops: { respond: () => ((n += 1) === 1 ? { ok: false, error: 'the socket closed' } : { ok: true }) },
  };
  const pane = await askingPane({ far });
  const { v, cx } = pane;
  pane.draw();
  cx.elapse(3000);
  await pane.click('allow');
  assert.equal(v.session.state.asks.length, 1, 'the card is back');
  assert.match(v.error, /^Answer not sent: .*The question is open again: answer it once more\.$/);
  cx.elapse(3000);
  pane.draw();
  return pane;
}

test('17C1: "Answer not sent… answer it once more" goes when the second answer got through', async () => {
  const pane = await failedOnce();
  const { v } = pane;
  await pane.click('allow');
  assert.equal(pane.answers().length, 2);
  assert.equal(v.session.state.asks.length, 0);
  assert.equal(v.error, null);
  assert.ok(texts(pane.draw()).every(text => !/Answer not sent/.test(text)));
  v.session.close?.();
});

// A "no" with words while a file is attached: the words went, the file stays.
async function fileStays() {
  const pane = await askingPane({ far: FAR });
  const { v, cx } = pane;
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  pane.draw();
  cx.elapse(3000);
  keys(c, 'no, look at the file');
  c.attach('/w/a.txt', cx);
  pane.draw();
  v.escape(cx);
  await cx.settle();
  assert.equal(v.session.state.asks.length, 0);
  assert.equal(c.files.length, 1);
  assert.equal(v.error, ATTACHED);
  return pane;
}

test('17C1: "What is attached stays in the box" goes when the file is taken off', async () => {
  const pane = await fileStays();
  const { v, cx } = pane;
  const c = v.composer;
  c.detach(c.files[0].id, cx);
  await cx.settle();
  assert.equal(v.error, null);
  assert.ok(!drawn(v, cx, ATTACHED));
  v.session.close?.();
});

// -- each line goes when its reason goes, and not before ----------------------------------------
// What the line speaks of, by the audit of every place that says one (the report's
// table). `make` says the line; each of `stays` leaves its reason standing (the line
// stays); each of `goes` takes the reason away (the line is gone at the next reading).

const { refused } = await import('../mod/commands.js');
const { quoteText } = await import('../mod/quote.js');
const { lifecycle } = await import('./stubs/pane.mjs');
const { farSide } = await import('./stubs/far.mjs');

const typing = ({ v }) => keys(v.composer, ' and more');
const aLogLine = ({ v, cx }) => status(v, cx);
const aTurnBegins = ({ v, cx }) => nextTurn(v, cx);

// A request the recordings do not have, arriving in an idle pane.
async function arriving(request) {
  const side = farSide(FAR);
  const { v, cx } = await realPane();
  await cx.settle();
  logged(v, cx, 'c', { type: 'control_request', request_id: 'r-1', request });
  const ask = v.session.state.asks[0];
  return { v, cx, ask, side, draw: () => v.render(cx) };
}
// Words typed in the box under a card, and Enter.
async function enterUnder(pane, words) {
  const { v, cx } = pane;
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  pane.draw();
  cx.elapse(3000);
  keys(c, words);
  await enter(c, cx);
  return pane;
}
// Claude works on "t1", and "t2" waits behind it, with a Claude Code that has no Send now.
async function waiting() {
  farSide(FAR);
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities: ['interrupt_receipt_v1', 'interrupt_cancel_queued_v1'],
  });
  logged(v, cx, 'u', { type: 'user', uuid: 't2', text: 'say t2' });
  logged(v, cx, 'c', lifecycle('t2', 'queued'));
  return { v, cx };
}

const LINES = {
  'a card: "Pick an answer for every question first"': {
    line: PICK,
    make: unpicked,
    stays: {
      typing,
      aLogLine,
      'one of its two questions is picked': ({ v, cx, ask }) => v.asks.pickOption(ask, 0, 0, cx),
    },
    goes: {
      // (The first has its answer by now: `stays`.)
      'its last question is picked': ({ v, cx, ask }) => v.asks.pickOption(ask, 1, 0, cx),
      'Esc skips the card': ({ v, cx }) => v.escape(cx),
      'Claude Code takes the card back': ({ v, cx, ask }) => takenBack(v, cx, ask),
    },
  },
  'a card: "Answer not sent… The question is open again"': {
    line: /^Answer not sent: /,
    make: failedOnce,
    stays: { typing, aLogLine },
    goes: {
      'it is answered once more': pane => pane.click('deny'),
      'Claude Code takes the card back': ({ v, cx, ask }) => takenBack(v, cx, ask),
    },
  },
  'a card: "Fill in the form above first"': {
    line: 'Fill in the form above first (Esc cancels it)',
    make: async () => enterUnder(await askingPane({ far: FAR, fixture: 'elicitation.jsonl', until: Infinity }), 'words'),
    stays: { typing, aLogLine },
    goes: {
      'Esc cancels the form': ({ v, cx }) => v.escape(cx),
      'Claude Code takes the form back': ({ v, cx, ask }) => takenBack(v, cx, ask),
    },
  },
  'a card: "the card above takes no words"': {
    line: 'Not sent: the card above takes no words. Accept or decline it first (Esc declines it).',
    make: async () =>
      enterUnder(
        await arriving({
          subtype: 'elicitation',
          mcp_server_name: 'jira',
          message: 'Sign in to Jira to continue',
          mode: 'url',
          url: 'https://example.com/auth',
          elicitation_id: 'e-1',
        }),
        'words'
      ),
    stays: { typing, aLogLine },
    goes: { 'Esc declines it': ({ v, cx }) => v.escape(cx) },
  },
  'the cards: "answer what Claude asks in the pane first" (a scripted send)': {
    line: 'Not sent: answer what Claude asks in the pane first',
    make: async () => {
      const pane = await askingPane({ far: FAR });
      pane.draw();
      pane.cx.elapse(3000);
      keys(pane.v.composer, 'words');
      assert.equal(refused(pane.v), true);
      return pane;
    },
    stays: { typing, aLogLine },
    goes: { 'the card is answered': pane => pane.click('allow') },
  },
  'a file: "What is attached stays in the box"': {
    line: ATTACHED,
    make: fileStays,
    stays: {
      typing,
      aLogLine,
      aTurnBegins,
      'a second file is attached and taken off': ({ v, cx }) => {
        v.composer.attach('/w/b.txt', cx);
        v.composer.detach(v.composer.files[1].id, cx);
      },
    },
    goes: { 'the file is taken off': ({ v, cx }) => v.composer.detach(v.composer.files[0].id, cx) },
  },
  'the box\'s text: "press Enter in the pane for a command or a shell command" (a scripted send)': {
    line: 'Not sent: press Enter in the pane for a command or a shell command',
    make: async () => {
      farSide(FAR);
      const pane = await realPane();
      keys(pane.v.composer, '/model opus');
      assert.equal(refused(pane.v), true);
      return pane;
    },
    stays: { aLogLine, aTurnBegins },
    goes: {
      'he types on': typing,
      'the box is emptied': ({ v, cx }) => v.composer.setText('', cx),
    },
  },
  'the box\'s text: "Not quoted: the box holds a shell command"': {
    line: 'Not quoted: the box holds a shell command, and the quote would run as part of it. Clear the box first.',
    make: async () => {
      farSide(FAR);
      const pane = await realPane();
      const { v, cx } = pane;
      v.composer.setText('!git status', cx);
      v.composer.input.set_selected_range({ start: 0, end: 0 });
      assert.equal(quoteText(v, 'the answer', cx), false);
      return pane;
    },
    stays: { aLogLine, aTurnBegins },
    goes: {
      'he types on': typing,
      'the box is cleared, as the line says': ({ v, cx }) => v.composer.setText('', cx),
    },
  },
  'words in the box: "Not answered… Your words are back in the box."': {
    line: /^Not answered: .*Your words are back in the box\.$/,
    make: async () => {
      const pane = await askingPane({ far: FAR, fixture: 'question.jsonl', until: 117 });
      const { v, cx, ask } = pane;
      const c = v.composer;
      pane.draw();
      cx.elapse(3000);
      c.setText('neither: use the third way', cx);
      await c.submit(cx, { person: true });
      assert.equal(c.text(), '', 'the words are on the card');
      takenBack(v, cx, ask);
      assert.equal(c.text(), 'neither: use the third way');
      return pane;
    },
    stays: { 'he types under them': ({ v }) => keys(v.composer, '\ntyped since'), aLogLine, aTurnBegins },
    goes: {
      'he deletes them': ({ v, cx }) => v.composer.setText('other words', cx),
      'the box is emptied': ({ v, cx }) => v.composer.setText('', cx),
    },
  },
  'the turn: "Claude is working: /cd when the turn has ended"': {
    line: 'Claude is working: /cd when the turn has ended',
    make: async () => {
      farSide(FAR);
      const pane = await realPane();
      const { v, cx } = pane;
      logged(v, cx, 'c', { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
      await v.changeFolder('/elsewhere', cx);
      await cx.settle();
      return pane;
    },
    stays: { typing, aLogLine },
    goes: {
      'the turn ends': ({ v, cx }) => logged(v, cx, 'c', { type: 'result', subtype: 'success', num_turns: 1 }),
    },
  },
  'a message that waits: "This Claude Code has no Send now"': {
    line: 'This Claude Code has no Send now: the message waits for the turn to end',
    make: async () => {
      const pane = await waiting();
      await pane.v.sendNow('t2', pane.cx);
      return pane;
    },
    stays: { typing, aLogLine },
    goes: { 'the turn takes the message in': ({ v, cx }) => logged(v, cx, 'c', lifecycle('t2', 'started')) },
  },
  'something that failed (said plainly): "Not moved: …"': {
    line: 'Not moved: no answer',
    make: async () => {
      farSide(FAR);
      const pane = await realPane({ fixture: 'permission.jsonl', until: 60 });
      const { v, cx } = pane;
      await v.attempt(
        'Not moved',
        () => {
          throw new Error('no answer');
        },
        cx
      );
      return pane;
    },
    stays: { typing, aLogLine, 'a file is attached and taken off': ({ v, cx }) => {
      v.composer.attach('/w/b.txt', cx);
      v.composer.detach(v.composer.files[0].id, cx);
    } },
    goes: { 'the next turn begins': aTurnBegins },
  },
};

for (const [what, row] of Object.entries(LINES))
  for (const [how, go] of Object.entries(row.goes))
    test(`the line of ${what} stays while its reason does, and goes when ${how}`, async () => {
      const pane = await row.make();
      const { v, cx } = pane;
      const said = v.error;
      if (typeof row.line === 'string') assert.equal(said, row.line);
      else assert.match(said, row.line);
      for (const [name, stay] of Object.entries(row.stays)) {
        await stay(pane);
        await cx.settle();
        assert.equal(v.error, said, `it stays when ${name}`);
        assert.ok(drawn(v, cx, said), `…and is drawn (${name})`);
      }
      await go(pane);
      await cx.settle();
      assert.ok(!drawn(v, cx, said), 'the frame does not draw it');
      assert.equal(v.error, null);
      v.session.close?.();
    });
