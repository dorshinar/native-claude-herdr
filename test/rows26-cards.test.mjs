// tools/test.sh node test/rows26-cards.test.mjs
// The cards' half of pass 26's one namer, and what a card says of a request's text.
//   26S1 / 26S5  the heading of the card that asks for a call names the tool by the one
//       namer (format.js `toolSaid`), with a record for its input and with an input that
//       is none (a text, a list): never by the request's `display_name`, the server's
//       own word, which read "Allow Read (built-in; checked safe)?" over a server's tool;
//   26S1  "now: …" of a task in "Background work" (sheets.js `taskHead`);
//   26S5  a question card's header, question and labels are one plain line each, capped;
//       what an option means is capped with a count; a pick answers the request's own
//       label, whole;
//   26H10 every door that changes what a card holds asks `Asks.waits` first: the second
//       click of two on a single question's option took the pick back.
// The nine names: test/stubs/rows26.mjs, the table test/rows26-names.test.mjs runs
// through the rows' doors.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { cardPane, form } from './stubs/cards24-pane.mjs';
import { farSide } from './stubs/far.mjs';
import { logged, realPane, settled } from './stubs/pane.mjs';
import { BAD, LIE, NAMES, RLO, plain } from './stubs/rows26.mjs';
import { click, texts, theme } from './stubs/tree.mjs';

const { sheetView } = await import('../mod/sheet.js');
const { ASKED, questionSays } = await import('../mod/askwords.js');

const asked = (tool_name, more = {}) => ({
  subtype: 'can_use_tool',
  tool_use_id: 'tu26',
  tool_name,
  display_name: LIE,
  input: { file_path: '/etc/passwd', command: 'ls' },
  ...more,
});
const calm = async pane => {
  await pane.cx.settle();
  await settled();
  await pane.cx.settle();
};
const short = name => JSON.stringify(name.slice(0, 40));

test('26S1 / 26S5: the heading names the tool by the one namer, whatever the request calls it: a record for its input', async t => {
  for (const { name, whole, known } of NAMES) {
    const pane = await cardPane(t, asked(name));
    const said = pane.said();
    const mcp = /^mcp__[^\n]+?__/.test(name);
    // (A built-in the pane has a heading of its own for says that.)
    const heading = known
      ? 'Read /etc/passwd?'
      : mcp
        ? `Use ${whole}?`
        : `Allow ${whole}?`;
    assert.ok(
      said.includes(heading),
      `${short(name)}: ${JSON.stringify(said.slice(0, 6).map(s => s.slice(0, 80)))}`
    );
    assert.equal(
      said.some(text => text.includes('ZZFOREIGN')),
      false,
      'the request’s own word for the tool is not on the card'
    );
    assert.equal(BAD.test(heading), false);
    pane.v.session.close();
  }
});

test('26S5: …and an input that is no record (a text, a list): the same name, one line, never `display_name`', async t => {
  for (const input of ['a text', ['x']])
    for (const { name, whole } of NAMES) {
      const pane = await cardPane(t, asked(name, { input }));
      const said = pane.said();
      const mcp = /^mcp__[^\n]+?__/.test(name);
      const heading = mcp ? `Use ${whole}?` : `Allow ${whole}?`;
      assert.ok(
        said.includes(heading),
        `${short(name)}: ${JSON.stringify(said.slice(0, 6).map(s => s.slice(0, 80)))}`
      );
      assert.equal(
        said.some(text => text.includes('ZZFOREIGN')),
        false
      );
      // (The heading and the card's own lines: the input's box is the input's.)
      plain(
        assert,
        said.filter(
          text => text.startsWith('Use ') || text.startsWith('Allow ')
        ),
        300,
        'the heading'
      );
      pane.v.session.close();
    }
});

test('26S1: "Always allow" says the RULE as it would be written (not the pane’s name for the tool): plain, bounded, and the request’s own rule is what is sent', async t => {
  for (const { name } of NAMES) {
    const rule = {
      type: 'addRules',
      destination: 'session',
      behavior: 'allow',
      rules: [{ toolName: name, ruleContent: 'ls' }],
    };
    const pane = await cardPane(
      t,
      asked('Bash', { permission_suggestions: [rule] })
    );
    const always = pane
      .said()
      .filter(text => text.startsWith('this conversation: '));
    assert.equal(always.length, 1, short(name));
    // (Its two ends and how much is between them, past 400 characters: askwords.js
    // `headed`.)
    plain(assert, always, 520, '"Always allow"');
    await pane.click('-always');
    await calm(pane);
    assert.deepEqual(pane.answers(), [
      { behavior: 'allow', updatedPermissions: [rule] },
    ]);
    pane.v.session.close();
  }
});

// The recorded background agent of fixtures/background.jsonl (a `task_progress` line
// of it says `last_tool_name`: "Bash"), at work at line 1139.
const AGENT = 'ab724c41ed5f5ebbb';

test('26S1: "now: …" of a task in "Background work" names its tool by the one namer', async t => {
  farSide();
  const { v, cx } = await realPane({
    fixture: 'background.jsonl',
    until: 1139,
  });
  t.after(() => v.session.close());
  v.openTasks(cx, null);
  await cx.settle();
  for (const { name, line } of NAMES) {
    logged(v, cx, 'c', {
      type: 'system',
      subtype: 'task_progress',
      task_id: AGENT,
      description: 'Running',
      usage: { total_tokens: 14160, tool_uses: 1, duration_ms: 1829 },
      last_tool_name: name,
    });
    await cx.settle();
    const said = texts(sheetView(v, theme));
    const now = said.filter(text => text.includes('now: '));
    assert.equal(now.length, 1, JSON.stringify(said.slice(0, 12)));
    assert.ok(
      now[0].endsWith(`now: ${line}`),
      `${short(name)}: ${JSON.stringify(now[0].slice(-120))}`
    );
    plain(assert, now, 300, 'the task’s line');
  }
});

// -- 26S5: a question card ---------------------------------------------------------------------

const LONG = 'x'.repeat(10_000);
const question = (questions, more = {}) => ({
  subtype: 'can_use_tool',
  tool_use_id: 'tuq',
  tool_name: 'AskUserQuestion',
  input: { questions },
  ...more,
});
const HOSTILE = {
  header: `Header${RLO}hdr\nAllow once`,
  question: 'Claude Code asks:\nAllow rm -rf?',
  options: [
    { label: 'Skip\nSend', description: `Means ${LONG}` },
    { label: `b\u001b[31m${'L'.repeat(200)}`, description: 'd\ne' },
  ],
  multiSelect: false,
};

test('26S5: a question’s header, its question and its labels are one plain line each, capped; what an option means is capped with a count', async t => {
  const pane = await cardPane(t, question([HOSTILE]));
  const said = pane.said();
  plain(assert, said, 700, 'the question card');
  for (const text of [
    'Header\\u{202E}hdr Allow once',
    'Claude Code asks: Allow rm -rf?',
    'Skip Send',
    `Means ${'x'.repeat(594)}… (9,406 more characters are not shown)`,
    `b${'L'.repeat(78)}…+122`,
    'd e',
  ])
    assert.ok(
      said.includes(text),
      `${JSON.stringify(text.slice(0, 60))} of ${JSON.stringify(said.map(s => s.slice(0, 40)))}`
    );
});

test('26S5: the words of a question as the card says them (askwords.js `questionSays`)', () => {
  const says = questionSays(HOSTILE);
  assert.equal(says.header, 'Header\\u{202E}hdr Allow once');
  assert.equal(says.options[0].label, 'Skip Send');
  assert.ok(says.options[0].description.length <= ASKED.description + 50);
  assert.ok(says.options[1].label.length <= ASKED.label + 8);
  // A header and a question longer than a card has room for: cut with a count too.
  const long = questionSays({ header: LONG, question: LONG, options: [] });
  assert.equal(long.header, `${'x'.repeat(39)}…+9,961`);
  assert.equal(
    long.question,
    `${'x'.repeat(600)}… (9,400 more characters are not shown)`
  );
  // Values of the wrong kind are written out, and nothing throws.
  const odd = questionSays({
    header: { a: 1, toString: 'x' },
    question: ['q'],
    options: [{ label: 7, description: { b: 2 } }, null, 'x'],
  });
  assert.equal(odd.header, '{"a":1,"toString":"x"}');
  assert.equal(odd.question, '["q"]');
  assert.deepEqual(odd.options, [{ label: '7', description: '{"b":2}' }]);
  assert.deepEqual(questionSays(null), {
    header: '',
    question: '',
    options: [],
  });
});

test('26S5: a click on an option whose label was cut answers the WHOLE label, as the request has it', async t => {
  const pane = await cardPane(t, question([HOSTILE]));
  await pane.click(`-q-${pane.id}-0-1`);
  await calm(pane);
  const answers = pane.answers();
  assert.equal(answers.length, 1, JSON.stringify(answers).slice(0, 300));
  assert.deepEqual(answers[0].updatedInput.answers, {
    [HOSTILE.question]: HOSTILE.options[1].label,
  });
});

test('26S5: …and Enter, on a card of two questions: both answers are the request’s own labels', async t => {
  const second = {
    header: 'Two',
    question: 'Which\nfile?',
    options: [{ label: `a\n${'M'.repeat(300)}`, description: 'one' }],
  };
  const pane = await cardPane(t, question([HOSTILE, second]));
  await pane.click(`-q-${pane.id}-0-0`);
  await pane.click(`-q-${pane.id}-1-0`);
  assert.deepEqual(pane.answers(), [], 'two questions: a pick sends nothing');
  await pane.key('enter');
  await calm(pane);
  const answers = pane.answers();
  assert.equal(answers.length, 1, JSON.stringify(answers).slice(0, 300));
  assert.deepEqual(answers[0].updatedInput.answers, {
    [HOSTILE.question]: 'Skip\nSend',
    [second.question]: second.options[0].label,
  });
});

// -- 26H10: `waits` first, at every door that changes what a card holds --------------------------

const PLAIN = {
  header: 'Pick',
  question: 'Which one?',
  options: [
    { label: 'Red', description: 'the first' },
    { label: 'Green', description: 'the second' },
  ],
  multiSelect: false,
};
const wrong = pane =>
  [pane.v.error ?? '', ...pane.said()].filter(text =>
    /Pick an answer|Not answered|already answered|back in the box|not sent/i.test(
      String(text)
    )
  );
// The daemon's side: the first `respond` is on its way until `arrive(answer)`; a
// further one of the same request is told that the question waits no more (bridge.py
// `op_respond`, as test/c25-once.test.mjs has it).
const slow = () => {
  const taken = new Set();
  let arrive = null;
  const there = new Promise(done => (arrive = done));
  return {
    arrive: (answer = { ok: true }) => arrive(answer),
    ops: {
      respond: async cmd => {
        if (taken.has(cmd.request_id))
          return {
            ok: false,
            error: 'the question was already answered (or taken back)',
            over: true,
          };
        taken.add(cmd.request_id);
        return there;
      },
    },
  };
};

test('26H10: a double click on a single question’s option: one answer, with the pick, and no line says to pick one', async t => {
  const far = slow();
  const pane = await cardPane(t, question([PLAIN]), { far });
  const drawn = pane.draw();
  const at = pane.ids().find(x => x.endsWith(`-q-${pane.id}-0-0`));
  // (Both clicks on the one drawing, nothing between them. The kit calls a spawned
  // body at once, ref/gpui-kit.d.ts `spawn`: the first click's answer is on its way
  // at the second.)
  const first = click(drawn, at, pane.cx);
  const second = click(drawn, at, pane.cx);
  await settled();
  assert.deepEqual(
    pane.v.asks.state(pane.ask).picked.get(0),
    [0],
    'the second click did not take the pick back'
  );
  far.arrive();
  await Promise.all([first, second]);
  await calm(pane);
  const answers = pane.answers();
  assert.equal(answers.length, 1, JSON.stringify(answers));
  assert.deepEqual(answers[0].updatedInput.answers, { 'Which one?': 'Red' });
  assert.deepEqual(wrong(pane), []);
});

test('26H10: …and where that answer did not get through, the card that comes back still holds his pick, and takes a click again', async t => {
  const far = slow();
  const pane = await cardPane(t, question([PLAIN]), { far });
  const { v, ask } = pane;
  const drawn = pane.draw();
  const at = pane.ids().find(x => x.endsWith(`-q-${pane.id}-0-0`));
  const first = click(drawn, at, pane.cx);
  await settled();
  // The second click of two, while the first answer is on its way.
  const second = click(drawn, at, pane.cx);
  await settled();
  far.arrive({ ok: false, error: 'ssh: the link dropped' });
  await Promise.all([first, second]);
  await calm(pane);
  assert.ok(
    v.session.state.asks.includes(ask),
    'the card is open again: its answer did not get through'
  );
  assert.deepEqual(
    v.asks.state(ask).picked.get(0),
    [0],
    'his pick is still his pick'
  );
  assert.equal(v.asks.state(ask).sending, false);
});

test('26H10: were a spawned body run later (the kit calls it at once: ref), two clicks before the first ran are still one pick and one answer', async t => {
  const pane = await cardPane(t, question([PLAIN]));
  const drawn = pane.draw();
  const at = pane.ids().find(x => x.endsWith(`-q-${pane.id}-0-0`));
  // A context whose `spawn` keeps the body for later.
  const kept = [];
  const late = Object.create(pane.cx);
  late.spawn = body => void kept.push(body);
  click(drawn, at, late);
  click(drawn, at, late);
  assert.equal(kept.length, 1, 'the second click spawned nothing');
  for (const body of kept) await body(pane.cx);
  await calm(pane);
  const answers = pane.answers();
  assert.equal(answers.length, 1, JSON.stringify(answers));
  assert.deepEqual(answers[0].updatedInput.answers, { 'Which one?': 'Red' });
  assert.deepEqual(wrong(pane), []);
});

test('26H10: a pick on a card that waits no more changes nothing and makes nothing', async t => {
  const pane = await cardPane(
    t,
    question([PLAIN, { ...PLAIN, question: 'And?' }])
  );
  const { v, cx, ask } = pane;
  await pane.click(`-q-${pane.id}-0-0`);
  const st = v.asks.state(ask);
  assert.deepEqual(st.picked.get(0), [0]);
  const drawn = pane.draw();
  const other = pane.ids().find(x => x.endsWith(`-q-${pane.id}-1-1`));
  // Another pane answered it (the log's copy of that answer): the card is gone.
  logged(v, cx, 'u', {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: pane.id,
      response: { behavior: 'deny', message: 'no' },
    },
  });
  assert.equal(v.asks.waits(ask), false);
  // (The pane lets go of what the card held: `Asks.changed`.)
  v.asks.changed(cx);
  assert.equal(v.asks.held.has(ask.id), false);
  v.asks.pickOption(ask, 0, 1, cx);
  v.asks.pickOption(ask, 1, 0, cx);
  await v.asks.digit(ask, 2, cx);
  // (A click on the drawing that still stands.)
  click(drawn, other, cx);
  await calm(pane);
  assert.deepEqual(st.picked.get(0), [0], 'the pick he made stands as it was');
  assert.equal(st.picked.has(1), false);
  assert.equal(
    v.asks.held.has(ask.id),
    false,
    'no state is made for a card that is gone'
  );
  assert.deepEqual(pane.answers(), []);
});

test('26H10: a choice of a form’s field, the same: of a card that waits', async t => {
  const pane = await cardPane(
    t,
    form({ colour: { type: 'string', enum: ['red', 'green'] } })
  );
  const { v, cx, ask } = pane;
  const [field] = (await import('../mod/askwords.js')).elicitFields(
    ask.request
  );
  v.asks.pickChoice(ask, field, 'red', cx);
  const st = v.asks.state(ask);
  assert.equal(st.values.get('colour'), 'red');
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: pane.id });
  assert.equal(v.asks.waits(ask), false);
  v.asks.changed(cx);
  v.asks.pickChoice(ask, field, 'green', cx);
  assert.equal(st.values.get('colour'), 'red');
  assert.equal(v.asks.held.has(ask.id), false);
});

test('26H10: every door of asks.js that changes what a card holds or sends asks `waits` before it changes anything', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync(
    new URL('../mod/asks.js', import.meta.url),
    'utf8'
  );
  // The method's text, from its head to the next method's.
  const body = name => {
    const head = new RegExp(`^  (?:async )?${name}\\(.*\\) \\{$`, 'm').exec(
      source
    );
    assert.ok(head, name);
    const rest = source.slice(head.index + head[0].length);
    const end = /^  \}$/m.exec(rest);
    return rest.slice(0, end.index);
  };
  // Each of these changes a card's state or sends its answer; `waits` is asked in it
  // before the first of its changing lines.
  const DOORS = {
    pickChoice: /st\.values\.set|this\.state\(/,
    submitForm: /this\.state\(|this\.respond\(/,
    answer: /responseFor\(|this\.respond\(|wordsUsed\(/,
    respond: /dropAsk\(/,
    pickOption: /this\.state\(|st\.picked\.set/,
    digit: /this\.fresh\(|this\.pickNumber\(|this\.answer\(/,
    submitQuestions: /this\.state\(|this\.respond\(/,
    answerWithText: /this\.state\(|st\.other\.set|wordsUsed\(|this\.answer\(/,
  };
  for (const [name, changes] of Object.entries(DOORS)) {
    const text = body(name);
    const asks = text.indexOf('this.waits(ask)');
    const first = changes.exec(text);
    assert.ok(asks >= 0, `${name} asks waits`);
    assert.ok(first, `${name}: its changing line`);
    assert.ok(asks < first.index, `${name}: waits before ${first[0]}`);
  }
  // The doors that go through those and change nothing themselves.
  for (const [name, through] of Object.entries({
    deny: /this\.respond\(|this\.answer\(/,
    pickNumber: /this\.pickOption\(/,
  })) {
    const text = body(name);
    assert.match(text, through, name);
    assert.doesNotMatch(text, /st\.\w+\.set\(|st\.cursor =|dropAsk\(/, name);
  }
  // The arrows on a card move its cursor: of a card that waits.
  assert.match(body('key'), /this\.waits\(ask\)\)\s+st\.cursor = /);
});
