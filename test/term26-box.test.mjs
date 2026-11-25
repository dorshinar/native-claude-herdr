// tools/test.sh node test/term26-box.test.mjs
// THE TABLE of every way Enter in the box refuses his words, or loses the way with
// them: the refusals and failures of composer.js `submitText` (with `inTerminal`) and
// `toTerminal` (with the door behind it, commands.js `openInTerminal`). ONE BEHAVIOUR
// FOR ALL, walked row by row below:
//   box       his words are in the box as he pressed Enter on them
//   paste     a paste folded in them is still behind its token, whole
//   list      no "/" list is drawn over the sentence
//   sentence  the pane says why, and says it while the box stands as it came back: a
//             key of his takes it off (one row says its own for as long as what it
//             says is so, the file that is attached: marked `holds`)
//   nothing   nothing went to Claude, nothing was opened
//   ↑         the words are in the box, and ↑ has them only where they left it: the
//             door of the terminal takes his line out of the box for as long as it
//             asks Claude Code to end here, he may type meanwhile, and a line that
//             cannot come back over his words is found on ↑ (`up`: true for every row
//             of `toTerminal`, false for every row that never took the words out)
// Two of the rows were other before pass 26:
//   26H3  Enter with words under a card in its first moment (asks.js `fresh`: 600 ms
//         from when it came up, drawn or not) answered the card: he sent his next
//         message as a question arrived, and it became the answer. Every other door
//         of an answer refuses that moment.
//   26H4  a command of the terminal's that needs a login the conversation lacks:
//         the box was emptied, and the line was not on ↑ either ("/ultraplan" and a
//         prompt he had written).
// The exits of the door that depend on the app's timing (one is being opened, the
// keyboard that did not come back, a conversation put to sleep) have the same
// behaviour by the same code (`lineBack`), and their own tests: test/w25-doors.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { PROGRAM } from './stubs/term24.mjs';
import { world } from './stubs/term25.mjs';

const { scanned } = await import('../mod/builtins.js');
const { deadTokens, expandPastes, pasteTokens } =
  await import('../mod/input.js');

const WORDS = 'no, run the tests first';
const SHIP = '/ship high';
const CARD = (id = 'q1') => ({
  type: 'control_request',
  request_id: id,
  request: {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'make clean' },
  },
});
const QUESTION = {
  type: 'control_request',
  request_id: 'q2',
  request: {
    subtype: 'can_use_tool',
    tool_name: 'AskUserQuestion',
    input: {
      questions: [
        {
          question: 'Which one?',
          header: 'One',
          options: [
            { label: 'a', description: 'the first' },
            { label: 'b', description: 'the second' },
          ],
          multiSelect: false,
        },
      ],
    },
  },
};
const FRESH =
  'Not sent: what Claude asks above had only just come up when you pressed Enter. Your words are still in the box.';

// A card that came up, was drawn, and is past its first moment.
async function card(w, d = CARD()) {
  logged(w.m.v, w.m.cx, 'c', d);
  w.m.v.render(w.m.cx);
  await w.seconds(2);
}
// The Enter that waited for a paste since (composer.js `submit`): `stood` is the card
// that stood when he pressed it (null: none).
const waited = stood => async w => {
  await w.m.c.submitText(w.m.cx, { person: true, stood });
  await w.over('Enter', true);
};
const handedOver = { type: 'handed_off', to: 'terminal' };
const refusedOnce = () => {
  let n = 0;
  return () =>
    (n += 1) === 1
      ? { ok: true, gone: false }
      : { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' };
};

// `how`: the world; `before(w)`; `typed`, and `paste`: a long paste behind it;
// `enter(w)`: another Enter than the key; `wait`: seconds until the pane has spoken;
// `says`; `up`; `holds`: the sentence stands for as long as what it says is so;
// `stops`: Claude Code was asked to end here (the door's own first step).
const TABLE = [
  // -- submitText ---------------------------------------------------------------------
  {
    name: '26H3: words under a permission card in its first moment',
    before: w => void logged(w.m.v, w.m.cx, 'c', CARD()),
    typed: WORDS,
    says: FRESH,
    up: false,
  },
  {
    name: '26H3: words under a question card in its first moment',
    before: w => void logged(w.m.v, w.m.cx, 'c', QUESTION),
    typed: 'the second one, I think',
    says: FRESH,
    up: false,
  },
  {
    name: 'words, and a card that arrived while the Enter waited for its paste',
    before: w => card(w),
    typed: WORDS,
    enter: waited(null),
    says: 'Not sent: what Claude asks above arrived after you pressed Enter, while the paste was being read. Your words are still in the box.',
    up: false,
  },
  {
    name: 'words for a card that went while the Enter waited for its paste',
    typed: WORDS,
    enter: waited('gone'),
    says: 'Not sent: what Claude asked was answered or taken back while the paste was being read. Your words are still in the box.',
    up: false,
  },
  {
    name: 'a shell line with a file attached, under a card',
    before: async w => {
      await card(w);
      w.m.c.attach('/w/a.txt', w.m.cx);
    },
    typed: '!git status',
    says: 'Not sent: a shell command with a file attached runs nothing, and it is no answer to what Claude asks. Take the file off to run it.',
    up: false,
    holds: true,
  },
  {
    name: 'a token of a paste that is not in the box',
    typed: 'see [Pasted text #7 +14 lines]',
    says: /^"\[Pasted text #7 \+14 lines\]" is only these words: the text that was pasted is not in the box\./,
    up: false,
  },
  {
    name: "26H4: a command of the terminal's that needs a login the conversation lacks",
    before: w => {
      w.m.of.commands = scanned({
        commands: [
          ...PROGRAM.commands,
          {
            name: 'ultraplan',
            aliases: [],
            kind: 'local-jsx',
            description: 'Plan in the cloud',
            hint: '<prompt>',
            availability: ['claude-ai'],
          },
        ],
      });
      w.m.v.session.state.session.account = { apiProvider: 'bedrock' };
    },
    typed: '/ultraplan move the parser into its own module',
    says: '/ultraplan needs a claude.ai login; this conversation has none.',
    up: false,
  },
  // -- inTerminal -----------------------------------------------------------------------
  {
    name: "a command of the terminal's, and the Enter waited for a paste",
    typed: SHIP,
    enter: waited(null),
    says: 'Not opened in a terminal: a paste was still being read when you pressed Enter. Look at the box, then press Enter again.',
    up: false,
  },
  {
    name: "a command of the terminal's under a card",
    before: w => card(w),
    typed: SHIP,
    says: 'Not opened in a terminal: /ship runs in a terminal, and Claude Code would end here with what it asks unanswered. Answer that first, then press Enter again.',
    up: false,
  },
  {
    name: "a command of the terminal's while Claude works",
    before: w => void (w.m.v.session.state.run.state = 'running'),
    typed: SHIP,
    says: 'Not opened in a terminal: /ship runs in a terminal, and Claude Code would end here in the middle of its work. Stop Claude or wait, then press Enter again.',
    up: false,
  },
  // -- toTerminal: the door refuses ---------------------------------------------------------
  {
    name: 'the door: a line with a paste folded in it is more than one line',
    typed: '/bug ',
    paste: true,
    says: 'Not opened in a terminal: what is typed there is one line, and this has a line break or a character that does not show.',
    up: true,
  },
  {
    name: 'the door, by /terminal: the same, with his "/terminal" in the box again',
    typed: '/terminal /bug ',
    paste: true,
    says: 'Not opened in a terminal: what is typed there is one line, and this has a line break or a character that does not show.',
    up: true,
  },
  {
    name: 'the door: the conversation went to a terminal, and none with it is listed',
    before: w => {
      w.here = false;
      logged(w.m.v, w.m.cx, 'b', handedOver);
    },
    typed: SHIP,
    says: /^Not opened in a terminal: this conversation went to a terminal, and none with it is in the app's list\. The pane tries to take the conversation back\. Press Enter again/,
    up: true,
  },
  {
    name: 'the door: Claude Code still runs here when the stop is answered',
    how: { far: { ops: { stop: refusedOnce() } } },
    typed: SHIP,
    says: 'Not opened in a terminal: Claude Code is still running here. Press Enter again in a moment.',
    up: true,
    stops: 1,
  },
  {
    name: 'the door: the stop is refused by the daemon',
    how: { far: { ops: { stop: { ok: false, error: 'busy' } } } },
    typed: SHIP,
    says: /^Not opened in a terminal: Claude Code could not be stopped here \(busy\)/,
    up: true,
    stops: 1,
  },
  {
    name: 'the door: no answer came to the stop (26R2)',
    before: w => void (w.lose.stop = 'before'),
    typed: SHIP,
    wait: 45,
    says: /^Not opened in a terminal: no answer came when Claude Code was asked to end here\. If it has ended, the pane tries to take the conversation back\./,
    up: true,
    stops: 1,
  },
];

const went = w => ({
  users: w.m.side.asked.filter(a => a.op === 'user' || a.op === 'respond')
    .length,
  opened: w.m.ran('terminal.open').length,
  keys: w.m.hc().length,
});

for (const row of TABLE)
  test(`${row.name}: the words stay, the pane says why, nothing goes`, async t => {
    const w = await world(t, { keeps: true, ...row.how });
    t.after(() => w.m.v.session.close());
    await w.seconds(2);
    await row.before?.(w);
    w.wipe();
    w.m.type(row.typed);
    if (row.paste) await w.paste();
    const pressed = w.box();
    // (Asked of the far side: a row that answers the stop itself is counted too.)
    const stopped = () => w.m.side.asked.filter(a => a.op === 'stop').length;
    const stops = stopped();
    const before = went(w);
    if (row.paste)
      assert.equal(pasteTokens(pressed).length, 1, 'the paste is folded');
    await (row.enter ? row.enter(w) : w.enter());
    if (row.wait) await w.seconds(row.wait);
    const c = w.m.c;
    // box, paste
    assert.equal(w.box(), pressed, 'the box is as he pressed Enter on it');
    if (row.paste) {
      assert.deepEqual(
        deadTokens(w.box(), c.pastes),
        [],
        'the paste is behind its token'
      );
      assert.match(expandPastes(w.box(), c.pastes), /log line 13/);
    }
    // list
    assert.notEqual(c.menu()?.kind, 'slash', 'no "/" list over the sentence');
    // sentence
    const said = w.said();
    if (typeof row.says === 'string') assert.equal(said, row.says);
    else assert.match(said ?? '', row.says);
    // nothing
    assert.deepEqual(went(w), before, 'nothing went, nothing was opened');
    assert.equal(
      stopped() - stops,
      row.stops ?? 0,
      'stops asked of Claude Code here'
    );
    // …and the sentence stands while the box does, and goes with his next key.
    await w.seconds(3);
    assert.equal(w.said(), said, 'three seconds later');
    assert.equal(w.box(), pressed);
    w.m.type('x');
    await w.over('a key', true);
    if (row.holds) assert.equal(w.said(), said, 'what it says is still so');
    else assert.notEqual(w.said(), said, 'a key of his takes the sentence off');
    // ↑
    w.wipe();
    if (c.menu()) c.escape(w.m.cx);
    c.listKey('up', w.m.cx);
    await w.over('↑', true);
    const first = row.typed.trim().split(' ')[0];
    assert.equal(
      w.box().startsWith(first) && w.box() !== '',
      row.up,
      `↑ in the emptied box: ${JSON.stringify(w.box().slice(0, 60))}`
    );
  });

// -- 26H3, by the moment ---------------------------------------------------------------------
// (The robustness lens' probe, /tmp/mc-p26-h `p26c-doors` test A, as a test of the
// repo's: each kind of card, at 10, 500 and 700 ms of its age, drawn or not.)
const PLAN = {
  type: 'control_request',
  request_id: 'q3',
  request: {
    subtype: 'can_use_tool',
    tool_name: 'ExitPlanMode',
    input: { plan: '1. Move the parser.\n2. Run the tests.' },
  },
};
for (const [kind, d] of [
  ['a permission', CARD()],
  ['a question', QUESTION],
  ['a plan', PLAN],
])
  for (const drawn of [false, true])
    // (A card that was never drawn has not begun its moment: it begins when the card
    // comes on show, asks.js `fit`, or when an answer is first tried. So Enter under
    // one nobody has seen keeps the words at any age, and the next Enter answers.)
    test(`26H3: ${kind} card, ${drawn ? 'drawn: Enter with words answers it at 700 ms, not at 10 or 500' : 'not drawn yet: Enter with words answers it at no age, and the Enter after that does'}`, async t => {
      for (const age of [10, 500, 700]) {
        const w = await world(t, { keeps: true });
        await w.seconds(2);
        logged(w.m.v, w.m.cx, 'c', d);
        if (drawn) w.m.v.render(w.m.cx);
        await w.passes(age);
        w.m.type(WORDS);
        await w.m.enter();
        await w.over('Enter', true);
        const answers = w.m.side.asked.filter(a => a.op === 'respond');
        const where = `${kind}, ${age} ms`;
        if (age < 600 || !drawn) {
          assert.deepEqual(answers, [], where);
          assert.equal(w.box(), WORDS, where);
          assert.equal(w.said(), FRESH, where);
          assert.equal(w.m.v.session.state.asks.length, 1, where);
          // He presses Enter again, as the words in the box invite: now it answers.
          await w.passes(700);
          await w.m.enter();
          await w.over('Enter', true);
        }
        const now = w.m.side.asked.filter(a => a.op === 'respond');
        assert.equal(now.length, 1, `${where}: answered once`);
        assert.match(JSON.stringify(now[0]), /run the tests first/, where);
        assert.equal(w.box(), '', where);
        w.m.v.session.close();
      }
    });
