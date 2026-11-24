// tools/test.sh node test/r16-words.test.mjs
// Nothing he typed is lost, and no card is answered that he did not answer: words in the
// box are his until they reached Claude, or he deleted them.
// 16R1: an MCP server's request that is no form (a link to open, a schema with no
// fields) answers "no" with `{action: 'decline'}`, which has no place for words. The
// draft in the box was taken for that "no" all the same and dropped once it got through:
// by Esc anywhere in the pane, by the Decline button, by Enter in the box on the draft.
// The table below asks it of every kind of card and every door of its "no": afterwards
// the draft is in the answer that went out (in the field named), or still in the box.
// 16R2: Enter on words under a card of several questions makes them one question's
// answer, held on the card. Esc or "Skip (esc)" then answered "The user declined." and
// dropped them: they are the box's again, with a line, in the questions' order, above
// what the box holds. Beside it: a further Enter under a card whose every question has
// an answer puts the new words in the first one's place, and the words it had went
// nowhere: those too are the box's again.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  holdClock,
  letGo,
  logged,
  realPane,
  released,
} from './stubs/pane.mjs';
import { click, given, ids } from './stubs/tree.mjs';

await import('../mod/main.js');
const { isForm, noSays, responseFor } = await import('../mod/askwords.js');

holdClock();

const WORDS =
  'when that is done, also update the changelog and tell me what changed';

// A key of the person's as the kit's field takes it: the text at the cursor, then the
// field's word of the change.
const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
  // (And lets the key go: his next Enter is a key pressed anew, asks.js `repeat`.)
  letGo(c.v, cx, 'enter');
};

// A request the recordings do not have, arriving in an idle pane.
async function arriving(request, far = null) {
  const side = farSide(far ?? {});
  const { v, cx } = await realPane();
  await cx.settle();
  logged(v, cx, 'c', { type: 'control_request', request_id: 'r-1', request });
  const ask = v.session.state.asks[0];
  const id = `${v.key}-ask-${ask.id}`;
  const pane = {
    v,
    cx,
    ask,
    side,
    id,
    draw: () => v.render(cx),
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
  };
  return pane;
}

const ONE = {
  question: 'What is your favourite colour?',
  header: 'Colour',
  options: [
    { label: 'Red', description: 'Bold' },
    { label: 'Green', description: 'Calm' },
  ],
  multiSelect: false,
};

// Every kind of card asks.js draws, and how a test gets one. `no`: the id of its "no"
// button, after the card's own id.
const KINDS = {
  'a permission card (Bash)': { make: far => askingPane({ far }), no: '-deny' },
  'the Workflow card': {
    make: far =>
      askingPane({
        far,
        request: {
          tool_name: 'Workflow',
          display_name: 'Workflow',
          input: { script: 'export default async () => 1', args: { a: 1 } },
          description: 'Review the change',
        },
      }),
    no: '-deny',
  },
  'a guarded permission card (default_to_no)': {
    make: far => askingPane({ far, request: { default_to_no: true } }),
    no: '-deny',
  },
  'a plan (ExitPlanMode)': {
    make: far => askingPane({ far, fixture: 'plan.jsonl', until: 89 }),
    no: '-deny',
  },
  'a question card with one question': {
    make: far =>
      askingPane({
        far,
        fixture: 'question.jsonl',
        until: 117,
        request: { input: { questions: [ONE] } },
      }),
    no: '-skip',
  },
  'a question card with two questions': {
    make: far => askingPane({ far, fixture: 'question.jsonl', until: 117 }),
    no: '-skip',
  },
  "a server's form": {
    make: far =>
      askingPane({ far, fixture: 'elicitation.jsonl', until: Infinity }),
    no: 'el-decline', // (a form's buttons are named apart)
  },
  "a server's link to open (URL mode)": {
    make: far =>
      arriving(
        {
          subtype: 'elicitation',
          mcp_server_name: 'jira',
          message: 'Sign in to Jira to continue',
          mode: 'url',
          url: 'https://example.com/auth',
          elicitation_id: 'e-1',
        },
        far
      ),
    no: '-deny',
  },
  "a server's request with no fields": {
    make: far =>
      arriving(
        {
          subtype: 'elicitation',
          mcp_server_name: 'jira',
          message: 'Delete the ticket?',
          mode: 'form',
          requested_schema: { type: 'object', properties: {} },
        },
        far
      ),
    no: '-deny',
  },
  'a request of a kind the pane has no card for': {
    make: far => arriving({ subtype: 'something_new', message: 'May I?' }, far),
    no: '-deny',
  },
};

// A card of `kind`, past its first moment, the keyboard in the box and the draft typed.
async function drafted(kind, far = null) {
  const pane = await KINDS[kind].make(far);
  const { v, cx } = pane;
  v.composer.prompts = [];
  v.composer.input.focus();
  pane.draw();
  cx.elapse(3000);
  keys(v.composer, WORDS);
  assert.equal(v.composer.text(), WORDS);
  return pane;
}

// A key on the card itself.
async function cardKey(pane, key) {
  const { v, cx } = pane;
  released(v, key);
  const e = {
    key,
    key_char: key.length === 1 ? key : undefined,
    modifiers: {},
    is_held: false,
  };
  given(pane.draw(), `${v.key}-asks`, 'on_key_down')[0](e, cx);
  await cx.settle();
}

// The doors of a card's "no", and Enter in the box on the draft.
const DOORS = {
  'Esc in the pane': async pane => {
    pane.v.escape(pane.cx);
    await pane.cx.settle();
  },
  'the "no" button': async (pane, kind) => {
    const no = KINDS[kind].no;
    const id = no.startsWith('el-')
      ? `${pane.v.key}-el-${pane.ask.id}-${no.slice(3)}`
      : `${pane.id}${no}`;
    assert.ok(ids(pane.draw()).includes(id), `the card has the button ${id}`);
    await click(pane.draw(), id, pane.cx);
    await pane.cx.settle();
  },
  'Enter in the box': async pane => enter(pane.v.composer, pane.cx),
};

// Where the draft is afterwards, by what the far side was asked and what the box holds:
// 'message'   in the "no" that went out, in its `message`
// 'answers'   in a yes that went out, as the answer to the card's one question
// 'card'      held on the card as one question's answer, nothing sent yet (16R2 is what
//             a "no" does with it from there)
// 'box'       still in the box, as typed
// `sent`: the answer that went out, null for none.
const NO = { behavior: 'deny' };
const TABLE = {
  'a permission card (Bash)': {
    'Esc in the pane': ['message', NO],
    'the "no" button': ['message', NO],
    'Enter in the box': ['message', NO],
  },
  'the Workflow card': {
    'Esc in the pane': ['message', NO],
    'the "no" button': ['message', NO],
    'Enter in the box': ['message', NO],
  },
  'a guarded permission card (default_to_no)': {
    'Esc in the pane': ['message', NO],
    'the "no" button': ['message', NO],
    'Enter in the box': ['message', NO],
  },
  'a plan (ExitPlanMode)': {
    'Esc in the pane': ['message', NO],
    'the "no" button': ['message', NO],
    'Enter in the box': ['message', NO],
  },
  'a question card with one question': {
    'Esc in the pane': ['message', NO],
    'the "no" button': ['message', NO],
    'Enter in the box': ['answers', { behavior: 'allow' }],
  },
  'a question card with two questions': {
    'Esc in the pane': ['message', NO],
    'the "no" button': ['message', NO],
    'Enter in the box': ['card', null],
  },
  "a server's form": {
    'Esc in the pane': ['box', { action: 'cancel' }],
    'the "no" button': ['box', { action: 'decline' }],
    'Enter in the box': ['box', null],
  },
  "a server's link to open (URL mode)": {
    'Esc in the pane': ['box', { action: 'decline' }],
    'the "no" button': ['box', { action: 'decline' }],
    'Enter in the box': ['box', null],
  },
  "a server's request with no fields": {
    'Esc in the pane': ['box', { action: 'decline' }],
    'the "no" button': ['box', { action: 'decline' }],
    'Enter in the box': ['box', null],
  },
  'a request of a kind the pane has no card for': {
    'Esc in the pane': ['message', NO],
    'the "no" button': ['message', NO],
    'Enter in the box': ['message', NO],
  },
};

// Where the draft is: every place that has it.
function whereabouts(pane) {
  const { v } = pane;
  const c = v.composer;
  const at = [];
  for (const a of pane.answers()) {
    for (const [field, value] of Object.entries(a))
      if (typeof value === 'string' && value.includes(WORDS)) at.push(field);
    if (
      Object.values(a.updatedInput?.answers ?? {}).some(x => x.includes(WORDS))
    )
      at.push('answers');
  }
  if (
    pane.side.asked.some(a => a.op === 'user' && String(a.text).includes(WORDS))
  )
    at.push('user');
  if (
    [...v.asks.words.values()]
      .flat()
      .some(w => w.at !== null && w.said.includes(WORDS))
  )
    at.push('card');
  if (c.text().includes(WORDS)) at.push('box');
  return at;
}

assert.deepEqual(
  Object.keys(TABLE),
  Object.keys(KINDS),
  'the table names every kind of card'
);

for (const kind of Object.keys(KINDS))
  for (const door of Object.keys(DOORS))
    test(`16R1: ${kind}, ${door}: the draft is in the answer that went out, or still in the box`, async () => {
      const [where, sent] = TABLE[kind][door];
      const pane = await drafted(kind);
      const { v, cx } = pane;
      const c = v.composer;
      await DOORS[door](pane, kind);
      // What went to Claude Code, and nothing else: no message, no shell line.
      const answers = pane.answers();
      assert.equal(
        answers.length,
        sent ? 1 : 0,
        `answers: ${JSON.stringify(answers)}`
      );
      if (sent)
        for (const [k, value] of Object.entries(sent))
          assert.deepEqual(answers[0][k], value);
      assert.deepEqual(
        pane.side.asked.filter(a => a.op === 'user' || a.op === 'bash'),
        []
      );
      // The log's copy of the answer arrives: the card is over for good.
      if (sent)
        logged(v, cx, 'u', {
          type: 'control_response',
          response: {
            subtype: 'success',
            request_id: pane.ask.id,
            response: answers[0],
          },
        });
      await cx.settle();
      assert.equal(
        v.session.state.asks.length,
        sent ? 0 : 1,
        'the card went with its answer, and only with one'
      );
      // The draft: in one place, the one the table names.
      assert.deepEqual(whereabouts(pane), [where]);
      if (where === 'box') {
        assert.equal(c.text(), WORDS, 'as typed, not a letter changed');
        // (Kept as the box's draft too: nothing of it is beside the draft as on its way.)
        assert.equal(v.asks.words.size, 0);
      } else
        assert.equal(
          c.text(),
          '',
          'and the box gave them: they are not there a second time'
        );
      if (where === 'message') {
        // The protocol's place for the words of a "no": `message`, after what the pane
        // says of the "no" itself, or all of it.
        assert.ok(answers[0].message.endsWith(WORDS), answers[0].message);
      }
      if (where === 'answers')
        assert.deepEqual(answers[0].updatedInput.answers, {
          [ONE.question]: WORDS,
        });
      // A line where Enter sent nothing and the words stayed: it says so, and why.
      const line = String(v.error ?? '');
      if (door === 'Enter in the box' && where === 'box') {
        assert.match(
          line,
          isForm(pane.ask)
            ? /^Fill in the form above first/
            : /^Not sent: the card above takes no words\./
        );
      } else assert.equal(line, '', 'nothing to say');
    });

test('16R1: the words of a "no" are taken only where its answer has a place for them', () => {
  // (What `answer` asks before it takes the box's words is what `responseFor` does with them.)
  for (const kind of [
    'permission',
    'plan',
    'question',
    'elicitation',
    'something_new',
  ]) {
    const ask = { kind, request: {} };
    const carried = JSON.stringify(responseFor(ask, 'deny', WORDS)).includes(
      WORDS
    );
    assert.equal(noSays(ask), carried, kind);
  }
});

for (const kind of [
  "a server's link to open (URL mode)",
  "a server's request with no fields",
]) {
  test(`16R1: ${kind}: the line of an Enter that sent nothing goes with the card, and the words stay`, async () => {
    const pane = await drafted(kind);
    const { v, cx } = pane;
    const c = v.composer;
    await enter(c, cx);
    assert.match(
      String(v.error),
      /^Not sent: the card above takes no words\. Accept or decline it first \(Esc declines it\)\.$/
    );
    assert.equal(v.session.state.asks.length, 1, 'the card waits on');
    // Esc declines it; the draft stays and the line about the card goes.
    v.escape(cx);
    await cx.settle();
    assert.deepEqual(pane.answers(), [{ action: 'decline' }]);
    logged(v, cx, 'u', {
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: pane.ask.id,
        response: { action: 'decline' },
      },
    });
    await cx.settle();
    assert.equal(c.text(), WORDS);
    assert.equal(v.error, null, 'the line spoke of a card that is gone');
  });

  test(`16R1: ${kind}: the card's own keys for "no" leave the draft too, and a yes takes none of it`, async () => {
    // Enter on the card with the arrows on "Decline".
    const byEnter = await drafted(kind);
    byEnter.v.keyboard.card.focus();
    await cardKey(byEnter, 'right');
    await cardKey(byEnter, 'enter');
    assert.deepEqual(byEnter.answers(), [{ action: 'decline' }]);
    assert.equal(byEnter.v.composer.text(), WORDS);
    // The digit of "Decline".
    const byDigit = await drafted(kind);
    byDigit.v.keyboard.card.focus();
    await cardKey(byDigit, '2');
    assert.deepEqual(byDigit.answers(), [{ action: 'decline' }]);
    assert.equal(byDigit.v.composer.text(), WORDS);
    // Accept.
    const yes = await drafted(kind);
    await click(yes.draw(), `${yes.id}-allow`, yes.cx);
    await yes.cx.settle();
    assert.deepEqual(yes.answers(), [{ action: 'accept', content: {} }]);
    assert.equal(yes.v.composer.text(), WORDS);
  });

  test(`16R1: ${kind}: a "no" that did not get through leaves the draft where it is, once`, async () => {
    const pane = await drafted(kind, {
      ops: { respond: { ok: false, error: 'the socket closed' } },
    });
    const { v, cx } = pane;
    v.escape(cx);
    await cx.settle();
    assert.equal(v.session.state.asks.length, 1, 'the card is back');
    assert.equal(v.composer.text(), WORDS, 'not given back above itself');
  });
}

// The form's line under an Enter that sent nothing ("Fill in the form above first") stood
// on after the form was gone, until the next turn: it goes with the form.
for (const [how, goes] of [
  [
    'he cancels it (Esc)',
    async pane => {
      pane.v.escape(pane.cx);
      await pane.cx.settle();
      assert.deepEqual(pane.answers(), [{ action: 'cancel' }]);
      logged(pane.v, pane.cx, 'u', {
        type: 'control_response',
        response: {
          subtype: 'success',
          request_id: pane.ask.id,
          response: { action: 'cancel' },
        },
      });
    },
  ],
  [
    // (Seen in the test window on a recorded conversation, where no word follows.)
    'he cancels it and the log has not said so yet: the card is drawn no more at once',
    async pane => {
      pane.v.escape(pane.cx);
      await pane.cx.settle();
      assert.deepEqual(pane.answers(), [{ action: 'cancel' }]);
    },
  ],
  [
    'Claude Code takes it back',
    async pane =>
      logged(pane.v, pane.cx, 'c', {
        type: 'control_cancel_request',
        request_id: pane.ask.id,
      }),
  ],
])
  test(`16R1: a server's form: the line of an Enter that sent nothing goes with the form when ${how}`, async () => {
    const pane = await drafted("a server's form");
    const { v, cx } = pane;
    const c = v.composer;
    await enter(c, cx);
    assert.equal(v.error, 'Fill in the form above first (Esc cancels it)');
    // (While the form waits the line stays, whatever the log brings.)
    logged(v, cx, 'c', { type: 'system', subtype: 'status', status: null });
    assert.equal(v.error, 'Fill in the form above first (Esc cancels it)');
    await goes(pane);
    await cx.settle();
    assert.equal(v.session.state.asks.length, 0);
    assert.equal(v.error, null, 'the line spoke of a form that is gone');
    assert.equal(c.text(), WORDS, 'the words are his, in the box');
  });

// -- 16R2 ------------------------------------------------------------------------------------------

const FIRST = 'the one we used last year';
const SECOND = 'whatever is in season';
const SKIPPED =
  'Skipped: what you typed as an answer did not go. Your words are back in the box.';

// The card of two questions, past its first moment, the keyboard in the box.
async function twoQuestions(far = null) {
  const pane = await askingPane({ fixture: 'question.jsonl', until: 117, far });
  const { v, cx } = pane;
  v.composer.prompts = [];
  v.composer.input.focus();
  pane.draw();
  cx.elapse(3000);
  return pane;
}
// What is kept beside the draft as on its way (composer.js `keepUnsent`).
const beside = v => [...(v.composer.beside?.values() ?? [])].map(k => k.text);

for (const door of ['Esc in the pane', 'the "no" button'])
  test(`16R2: words typed as one question's answer, then ${door}: they are the box's again, with a line`, async () => {
    const pane = await twoQuestions();
    const { v, cx } = pane;
    const c = v.composer;
    keys(c, FIRST);
    await enter(c, cx);
    assert.equal(
      c.text(),
      '',
      "the card took them as the first question's answer"
    );
    assert.deepEqual(pane.answers(), [], 'and waits for the second');
    await DOORS[door](pane, 'a question card with two questions');
    assert.deepEqual(pane.answers(), [
      { behavior: 'deny', message: 'The user declined.' },
    ]);
    assert.equal(c.text(), FIRST);
    assert.equal(v.error, SKIPPED);
    assert.equal(v.asks.words.size, 0, 'the card holds them no more');
    assert.deepEqual(
      beside(v),
      [],
      'nor are they kept as on their way: the box has them'
    );
    // The log shows the "no": nothing takes them out of the box again.
    logged(v, cx, 'u', {
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: pane.ask.id,
        response: pane.answers()[0],
      },
    });
    await cx.settle();
    cx.elapse(50);
    pane.draw();
    await cx.settle();
    assert.equal(c.text(), FIRST);
  });

test('16R2: a "no" with words in the box: those go with it, the answer typed before comes back', async () => {
  const pane = await twoQuestions();
  const { v, cx } = pane;
  const c = v.composer;
  keys(c, FIRST);
  await enter(c, cx);
  keys(c, 'not now, ask me after the release');
  v.escape(cx);
  await cx.settle();
  assert.deepEqual(pane.answers(), [
    { behavior: 'deny', message: 'not now, ask me after the release' },
  ]);
  assert.equal(
    c.text(),
    FIRST,
    'what went is not in the box; what did not go is'
  );
  assert.equal(v.error, SKIPPED);
});

test('16R2: the words of the "no" hold the answer typed before: the log showing them takes nothing out of the box', async () => {
  // (Words given back after an answer that failed leave the box when the log shows that
  // they arrived, `settleWords`. These went with no answer: the log cannot show that.)
  const pane = await twoQuestions();
  const { v, cx, ask } = pane;
  const c = v.composer;
  keys(c, 'yes');
  await enter(c, cx);
  keys(c, 'yes, but later');
  v.escape(cx);
  await cx.settle();
  assert.equal(c.text(), 'yes');
  assert.equal(v.asks.back, null);
  logged(v, cx, 'c', {
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: ask.toolId,
          is_error: true,
          content: 'yes, but later',
        },
      ],
    },
  });
  await cx.settle();
  pane.draw();
  cx.elapse(50);
  await cx.settle();
  assert.equal(c.text(), 'yes');
});

test('16R2: a shell line in the box when the card is skipped: it stays a line of its own under the words that come back', async () => {
  const pane = await twoQuestions();
  const { v, cx } = pane;
  const c = v.composer;
  keys(c, FIRST);
  await enter(c, cx);
  keys(c, '!git status');
  assert.equal(c.mode, 'bash');
  v.escape(cx);
  await cx.settle();
  assert.deepEqual(pane.answers(), [
    { behavior: 'deny', message: 'The user declined.' },
  ]);
  assert.deepEqual(
    pane.side.asked.filter(a => a.op === 'bash'),
    [],
    'nothing ran'
  );
  const text = c.text();
  assert.ok(text.includes(FIRST) && text.includes('git status'), text);
  assert.ok(
    text.indexOf(FIRST) < text.indexOf('git status'),
    'above what the box held'
  );
  // (As every text that comes back above a shell line: the box is words now, and its
  // Enter runs nothing.)
  assert.equal(text, `${FIRST}\n!git status`);
  assert.equal(c.plain(), true, 'words for Claude, as Enter reads the box');
  assert.equal(c.mode, null, 'and no mark of a shell line');
  assert.equal(v.error, SKIPPED);
});

test("16R2: two answers typed, the answer failed, then Skip: both come back in the questions' order, above what the box holds", async () => {
  let fail = true;
  const pane = await twoQuestions({
    ops: {
      respond: () =>
        fail ? { ok: false, error: 'the socket closed' } : { ok: true },
    },
  });
  const { v, cx } = pane;
  const c = v.composer;
  keys(c, FIRST);
  await enter(c, cx);
  keys(c, SECOND);
  await enter(c, cx);
  assert.equal(
    pane.answers().length,
    1,
    'both questions answered: the answer went'
  );
  assert.equal(
    v.session.state.asks.length,
    1,
    'and did not get through: the card is back'
  );
  assert.equal(c.text(), '', 'with both answers on it');
  fail = false;
  keys(c, 'a note for later');
  v.composer.input.focus();
  await click(pane.draw(), `${pane.id}-skip`, cx);
  await cx.settle();
  assert.deepEqual(pane.answers()[1], {
    behavior: 'deny',
    message: 'a note for later',
  });
  assert.equal(c.text(), `${FIRST}\n${SECOND}`);
  assert.equal(v.error, SKIPPED);
  assert.deepEqual(beside(v), []);
});

test("16R2: the second question answered first, by words: they come back under the first one's", async () => {
  let fail = true;
  const pane = await twoQuestions({
    ops: {
      respond: () =>
        fail ? { ok: false, error: 'the socket closed' } : { ok: true },
    },
  });
  const { v, cx, ask } = pane;
  const c = v.composer;
  // An option of the first question picked: the words typed are the second one's.
  v.asks.pickOption(ask, 0, 0, cx);
  keys(c, SECOND);
  await enter(c, cx);
  assert.equal(
    v.session.state.asks.length,
    1,
    'the answer failed: the card is back'
  );
  cx.elapse(1000); // (…and past its first moment again: 26H3)
  // The pick taken off again: the next words are the first question's.
  v.asks.pickOption(ask, 0, 0, cx);
  keys(c, FIRST);
  await enter(c, cx);
  assert.equal(v.session.state.asks.length, 1);
  fail = false;
  keys(c, 'still here');
  // (A shell line or a draft the "no" did not take stands under them. Here the "no"
  // takes the draft; what was in the box before it is asked above.)
  v.escape(cx);
  await cx.settle();
  assert.equal(c.text(), `${FIRST}\n${SECOND}`);
});

test('16R2: a "no" that did not get through keeps the typed answer on the card that came back', async () => {
  const pane = await twoQuestions({
    ops: { respond: { ok: false, error: 'the socket closed' } },
  });
  const { v, cx, ask } = pane;
  const c = v.composer;
  keys(c, FIRST);
  await enter(c, cx);
  v.escape(cx);
  await cx.settle();
  assert.equal(v.session.state.asks[0]?.id, ask.id, 'the card is back');
  assert.equal(c.text(), '', 'its answer is on it, not in the box');
  assert.deepEqual(
    [...v.asks.words.get(ask.id)].map(w => [w.at, w.said]),
    [[0, FIRST]]
  );
  assert.deepEqual(
    beside(v),
    [FIRST],
    'kept beside the draft while the card holds it'
  );
});

test('16R2: an answer that got through takes the typed words with it: nothing comes back', async () => {
  const pane = await twoQuestions();
  const { v, cx } = pane;
  const c = v.composer;
  keys(c, FIRST);
  await enter(c, cx);
  keys(c, SECOND);
  await enter(c, cx);
  assert.equal(pane.answers().length, 1);
  assert.deepEqual(Object.values(pane.answers()[0].updatedInput.answers), [
    FIRST,
    SECOND,
  ]);
  assert.equal(c.text(), '');
  assert.equal(v.error, null);
  assert.deepEqual(beside(v), []);
});

test("16R2: new words under a card whose every question has an answer replace the first one's: the words it had are the box's again", async () => {
  let fail = true;
  const pane = await twoQuestions({
    ops: {
      respond: () =>
        fail ? { ok: false, error: 'the socket closed' } : { ok: true },
    },
  });
  const { v, cx } = pane;
  const c = v.composer;
  keys(c, FIRST);
  await enter(c, cx);
  keys(c, SECOND);
  await enter(c, cx);
  assert.equal(
    v.session.state.asks.length,
    1,
    'the answer failed: the card is back with both'
  );
  cx.elapse(1000); // (…and past its first moment again: 26H3)
  fail = false;
  keys(c, 'the new one');
  await enter(c, cx);
  assert.deepEqual(Object.values(pane.answers()[1].updatedInput.answers), [
    'the new one',
    SECOND,
  ]);
  assert.equal(c.text(), FIRST, 'the replaced words went with no answer');
  assert.equal(
    v.error,
    'Your new words replaced the answer typed for the first question: the earlier words are back in the box.'
  );
  assert.deepEqual(beside(v), [], 'nothing is kept as on its way');
});
