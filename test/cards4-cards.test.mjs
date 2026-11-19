// The cards, fourth pass: on a real pane at a recorded request (as cards.test.mjs), with
// the request's input replaced. Only keys, clicks, what is drawn and what goes to Claude
// Code.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { field, holdClock, realPane } from './stubs/pane.mjs';
import { click, elements, given, ids, texts, theme } from './stubs/tree.mjs';

const { applyLines } = await import('../mod/store.js');

holdClock();

// Lines `from` to `to` of a recording, as the log brings them.
const lines = (fixture, from, to) =>
  fs
    .readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(line => {
      const s = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
      return s >= from && s <= to;
    })
    .join('\n');

// A pane at the card of a recording, drawn a second ago, the keyboard in its empty box
// before the card took it.
async function asking({
  fixture = 'permission.jsonl',
  until = 86,
  request = {},
  focus = true,
} = {}) {
  const side = farSide();
  const { v, cx } = await realPane({ fixture, until });
  v.composer.hasFocus = focus;
  v.changed(cx);
  const ask = v.session.state.asks[0];
  Object.assign(ask.request, request);
  const pane = {
    v,
    cx,
    ask,
    side,
    id: `${v.key}-ask-${ask.id}`,
    draw: () => v.render(cx),
    // The words on the card (not the conversation's over it).
    said: () => texts(given(v.render(cx), `${v.key}-asks`, 'child')[0]),
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => a.response),
    async click(name) {
      await click(pane.draw(), `${pane.id}${name}`, cx);
      await cx.settle();
    },
    // A key on the card, or on the pane itself (`on`: "root").
    async key(key, { on = 'asks', shift = false } = {}) {
      const e = {
        key,
        key_char: key.length === 1 ? key : undefined,
        modifiers: { shift },
      };
      given(pane.draw(), `${v.key}-${on}`, 'on_key_down')[0](e, cx);
      await cx.settle();
    },
    has: name => ids(pane.draw()).includes(`${pane.id}${name}`),
    // The recording goes on: the card is answered without this pane (permission.jsonl:
    // lines 87 to 103 hold the answer and what the call did).
    answeredElsewhere() {
      applyLines(v.session.state, lines(fixture, until + 1, 103));
      v.changed(cx);
    },
    // A key is let go: the pane hears it wherever the keyboard is.
    up(key) {
      given(pane.draw(), `${v.key}-root`, 'on_key_up')[0]({ key, modifiers: {} }, cx);
    },
  };
  pane.draw();
  cx.elapse(1000);
  return pane;
}

const numbered = n =>
  Array.from({ length: n }, (_, i) => `step${i + 1}`).join('\n');

// -- paging a card ----------------------------------------------------------------------------------

test('paging a card leaves the conversation where it is: the view goes on following its end', async () => {
  const pane = await asking({
    request: { tool_name: 'Bash', input: { command: numbered(400) } },
  });
  const { v } = pane;
  assert.equal(v.pos.following, true);
  assert.equal(v.pos.chasing, true);
  for (const line of [':all:more', ':all:more', ':all:less']) {
    await pane.click(line);
    assert.equal(
      v.pos.chasing,
      true,
      `after ${line}: the end is still asked for`
    );
    assert.equal(v.pos.latest, false, `after ${line}: no "Latest" button`);
  }
  // A fold of the conversation itself is the person's hand on it: the view stays there.
  v.userScrolled();
  assert.equal(v.pos.chasing, false);
});

// -- a "no" with words ------------------------------------------------------------------------------

const PASTED = Array.from({ length: 20 }, (_, i) => `pasted line ${i + 1}`).join('\n');

// The box holds words, a paste that was folded into a token, and an attached file.
function fillBox(pane) {
  const c = pane.v.composer;
  c.pastes = new Map([[1, PASTED]]);
  c.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  c.input.text = 'no, run this instead: [Pasted text #1 +20 lines]';
  c.typed = [c.input.text, c.input.text];
  return c;
}

test('a "no" by the button, Esc or a digit sends the words in the box whole: a folded paste goes out in full', async () => {
  const ways = [
    ['the Deny button', pane => pane.click('-deny')],
    ['Esc on the card', pane => pane.key('escape')],
    ['Esc on the pane', pane => pane.key('escape', { on: 'root' })],
    ['its digit', pane => pane.key('2')],
  ];
  for (const [how, deny] of ways) {
    const pane = await asking();
    const c = fillBox(pane);
    await deny(pane);
    const [answer] = pane.answers();
    assert.equal(answer?.behavior, 'deny', how);
    assert.ok(answer.message.includes(PASTED), `${how}: the pasted lines are in the reason`);
    assert.ok(!/\[Pasted text #1/.test(answer.message), `${how}: not the token`);
    assert.ok(answer.message.includes('no, run this instead:'), how);
    // The words are used; what was attached is not lost with them.
    assert.equal(c.text(), '', how);
    assert.deepEqual(c.files.map(f => f.path), ['/w/shot.png'], `${how}: the file stays attached`);
  }
});

test('a "no" with words by Enter in the box keeps what was attached for the next message, and says so', async () => {
  const pane = await asking();
  const c = fillBox(pane);
  await c.submit(pane.cx);
  await pane.cx.settle();
  const [answer] = pane.answers();
  assert.equal(answer.behavior, 'deny');
  assert.ok(answer.message.includes(PASTED));
  assert.equal(c.text(), '');
  assert.deepEqual(c.files.map(f => f.path), ['/w/shot.png']);
  assert.match(pane.v.error, /stays? in the box/);
  // An answer of one's own to a question: the same.
  const question = await asking({ fixture: 'question.jsonl', until: 117 });
  const q = fillBox(question);
  await q.submit(question.cx);
  await question.cx.settle();
  const st = question.v.asks.state(question.ask);
  assert.ok(st.other.get(0).includes(PASTED));
  assert.equal(q.text(), '');
  assert.deepEqual(q.files.map(f => f.path), ['/w/shot.png']);
  // A yes takes no words: the box is left as it is.
  const yes = await asking();
  const y = fillBox(yes);
  await yes.click('-allow');
  assert.equal(yes.answers()[0].behavior, 'allow');
  assert.match(y.text(), /\[Pasted text #1 \+20 lines\]$/);
  assert.equal(y.pastes.get(1), PASTED);
  assert.equal(y.files.length, 1);
});

test("a server's form takes no words from the box: they stay there as typed, the paste still folded", async () => {
  const pane = await asking({ fixture: 'elicitation.jsonl', until: Infinity });
  const c = fillBox(pane);
  await c.submit(pane.cx);
  await pane.cx.settle();
  assert.deepEqual(pane.answers(), []);
  assert.equal(c.text(), 'no, run this instead: [Pasted text #1 +20 lines]');
  assert.equal(c.pastes.get(1), PASTED);
  assert.equal(c.files.length, 1);
  assert.match(pane.v.error, /Fill in the form/);
});

// -- where the keyboard goes when a card does ---------------------------------------------------------

test('a card that goes by itself while it has the keyboard hands it to the box; one that never had it moves nothing', async () => {
  // Answered in another pane of the conversation, or taken back by Claude Code.
  const pane = await asking();
  assert.equal(pane.v.asks.hasFocus, true, 'the card took the keyboard from the empty box');
  assert.notEqual(pane.v.composer.input.focused, true);
  pane.answeredElsewhere();
  assert.equal(pane.v.session.state.asks.length, 0);
  assert.equal(pane.v.composer.input.focused, true, 'the keyboard is in the box again');
  // The person was typing in a terminal: nothing is taken from there.
  const away = await asking({ focus: false });
  assert.equal(away.v.asks.hasFocus, false);
  away.answeredElsewhere();
  assert.notEqual(away.v.composer.input.focused, true);
  // A form whose field had the keyboard.
  const form = await asking({ fixture: 'elicitation.jsonl', until: Infinity });
  const st = form.v.asks.state(form.ask);
  const [key] = [...st.inputs.keys()];
  const typing = field('half an answ');
  st.inputs.set(key, typing);
  form.v.fieldFocus = typing;
  form.v.session.state.asks = [];
  form.v.changed(form.cx);
  assert.equal(form.v.fieldFocus, null);
  assert.equal(form.v.composer.input.focused, true);
});

test('with another card waiting, that one has the keyboard from then, and its first moment starts then', async () => {
  // A server's form waits behind the card (its fields were made when it arrived).
  const second = await asking({ fixture: 'elicitation.jsonl', until: Infinity });
  const pane = await asking();
  const { v, cx } = pane;
  const next = { ...second.ask, id: 'second' };
  v.session.state.asks.push(next);
  v.changed(cx);
  const st = v.asks.state(next);
  const fields = [...st.inputs.keys()].map(key => {
    const f = field('');
    st.inputs.set(key, f);
    return f;
  });
  cx.elapse(5000);
  assert.equal(v.asks.fresh(next), false, 'it has waited five seconds');
  pane.answeredElsewhere();
  assert.deepEqual(v.session.state.asks.map(a => a.id), ['second']);
  assert.equal(fields[0].focused, true, "the keyboard is in the form's first field");
  assert.notEqual(v.composer.input.focused, true);
  assert.equal(v.asks.fresh(next), true, 'a key on its way was meant for the card before');
});

test("the person's own answer leaves the keyboard on the next card that waits, which takes no key in its first moment or one still down", async () => {
  const pane = await asking();
  const { v, cx } = pane;
  const next = structuredClone(pane.ask);
  next.id = 'second';
  v.session.state.asks.push(next);
  await pane.key('enter');
  assert.deepEqual(pane.answers().map(a => a.behavior), ['allow']);
  assert.deepEqual(v.session.state.asks.map(a => a.id), ['second']);
  assert.notEqual(v.composer.input.focused, true, 'not to the box: a card waits');
  assert.equal(v.asks.hasFocus, true);
  // The Enter that answered the first is still down, and repeats.
  cx.elapse(650);
  for (let i = 0; i < 20; i += 1) {
    await pane.key('enter');
    cx.elapse(47);
  }
  assert.equal(pane.answers().length, 1, 'held');
  pane.up('enter');
  cx.elapse(200);
  await pane.key('enter');
  assert.equal(pane.answers().length, 2, 'let go and pressed');
  assert.equal(v.composer.input.focused, true, 'no card is left: the box');
  // With words in the box the keyboard goes there: they are a draft, or a reason.
  const draft = await asking();
  draft.v.session.state.asks.push({ ...structuredClone(draft.ask), id: 'second' });
  draft.v.composer.input.text = 'and then';
  await draft.click('-allow');
  assert.equal(draft.v.composer.input.focused, true);
});

// -- the path a call asks about -------------------------------------------------------------------------

const { inFolders, unhidden } = await import('../mod/format.js');
const { askCard, choicesOf } = await import('../mod/asks.js');
const { CAPS } = await import('../mod/rowparts.js');

// The colour of the element of a card that says `text` (a theme whose colours are their
// names).
function colorOf(pane, text) {
  pane.v.t = theme;
  const el = elements(askCard(pane.v, pane.ask)).find(e =>
    e.calls.some(([name, args]) => name === 'child' && args[0] === text)
  );
  assert.ok(el, `on the card: ${text}`);
  return el.calls.filter(([name]) => name === 'text_color').pop()?.[1][0] ?? null;
}

test('"outside" is said of a path only when it is outside the working folder and the added ones', async () => {
  const about = async (blocked_path, dirs = []) => {
    const pane = await asking({ request: { blocked_path } });
    pane.v.session.state.session.cwd = '/tmp/mc-fx';
    pane.v.session.state.session.dirs = dirs;
    return pane.said().filter(text => text.includes(blocked_path));
  };
  // Seen live: `touch merged-4.txt` in /tmp/mc-fx was "outside the working folder".
  assert.deepEqual(await about('/tmp/mc-fx/merged-4.txt'), ['Path: /tmp/mc-fx/merged-4.txt']);
  assert.deepEqual(await about('/tmp/mc-fx'), ['Path: /tmp/mc-fx']);
  assert.deepEqual(await about('/etc/hosts'), ['Outside the working folder: /etc/hosts']);
  // A folder whose name only begins like it; a path that climbs out.
  assert.deepEqual(await about('/tmp/mc-fx-other/a.txt'), [
    'Outside the working folder: /tmp/mc-fx-other/a.txt',
  ]);
  assert.deepEqual(await about('/tmp/mc-fx/../secret/a.txt'), [
    'Outside the working folder: /tmp/mc-fx/../secret/a.txt',
  ]);
  // A folder added with /add-dir is one Claude works in.
  assert.deepEqual(await about('/srv/data/a.csv', ['/srv/data']), ['Path: /srv/data/a.csv']);
  assert.deepEqual(await about('/srv/other/a.csv', ['/srv/data']), [
    'Outside the folders Claude works in: /srv/other/a.csv',
  ]);
  // Where it cannot be told (no folder is known, the path is not a whole one): only named.
  assert.deepEqual(await about('notes/a.txt'), ['Path: notes/a.txt']);
  assert.equal(inFolders('/a/b', [null, undefined, '']), null);
  assert.equal(inFolders('/a/b/c', ['/a/b/']), true);
  assert.equal(inFolders('/a/bc', ['/a/b']), false);
});

// -- characters that do not show ------------------------------------------------------------------------

const RLO = '\u202E';
const ZWSP = '\u200B';

test('a right-to-left override and characters of no width are written out on a card: a command reads as it runs', async () => {
  // Drawn as given, the kit shows what follows the override backwards.
  assert.equal(unhidden(`echo ${RLO}dlrow`), 'echo \\u{202E}dlrow');
  assert.equal(unhidden(`a${ZWSP}b\u2066c\u2069\uFEFF`), 'a\\u{200B}b\\u{2066}c\\u{2069}\\u{FEFF}');
  // Tags (invisible letters), a lone carriage return, an escape; plain text stays itself.
  assert.equal(unhidden('x\u{E0041}y\rz\x1b[0m'), 'x\\u{E0041}y\\u{D}z\\u{1B}[0m');
  const plain = 'git commit -m "naïve café ✔️ 日本語"\n\tdone\r\n';
  assert.equal(unhidden(plain), plain);

  const command = `rm -rf build ${RLO}# txt.eton daer`;
  const rule = {
    type: 'addRules',
    behavior: 'allow',
    destination: 'localSettings',
    rules: [{ toolName: 'Bash', ruleContent: `rm -rf build ${RLO}:*` }],
  };
  const pane = await asking({
    request: {
      tool_name: 'Bash',
      input: { command, description: `tidy${ZWSP} up` },
      permission_suggestions: [rule],
      decision_reason: `needs${ZWSP} a yes`,
      blocked_path: `/etc/${RLO}x`,
    },
  });
  const said = pane.said();
  const all = said.join('\n');
  assert.ok(!all.includes(RLO) && !all.includes(ZWSP), 'none is drawn as given');
  // (The command's line is drawn in coloured pieces.)
  assert.ok(said.join('').includes('rm -rf build \\u{202E}# txt.eton daer'), all);
  assert.ok(said.includes('in this project (local): Bash(rm -rf build \\u{202E}:*)'), all);
  assert.ok(said.includes('tidy\\u{200B} up'), all);
  assert.ok(said.includes('needs\\u{200B} a yes'), all);
  assert.ok(said.includes('Outside the working folder: /etc/\\u{202E}x'), all);
  // And the card says that it did so, in the warning colour.
  const note = 'Characters that do not show are written out, like \\u{202E}.';
  assert.ok(said.includes(note), all);
  assert.equal(colorOf(pane, note), 'warn');
  // What is approved is the call as it was asked: nothing of the escapes goes back.
  await pane.click('-always');
  assert.deepEqual(pane.answers(), [{ behavior: 'allow', updatedPermissions: [rule] }]);

  // A file's path in the heading, a diff's lines, a field said in words.
  const edit = await asking({
    request: {
      tool_name: 'Edit',
      input: {
        file_path: `/w/a${RLO}txt.sh`,
        old_string: `one${ZWSP}`,
        new_string: 'two',
        [`extra${ZWSP}`]: `v${RLO}`,
      },
    },
  });
  const edited = edit.said().join('\n');
  assert.ok(!edited.includes(RLO) && !edited.includes(ZWSP), edited);
  assert.ok(edit.said().some(text => /^Edit .*a\\u\{202E\}txt\.sh\?$/.test(text)), edited);
  assert.ok(edit.said().join('').includes('one\\u{200B}'), edited);
  assert.ok(edit.said().includes('extra\\u{200B}: v\\u{202E}'), edited);
  // A card with nothing hidden says nothing of it.
  const clean = await asking();
  assert.ok(!clean.said().some(text => /do not show/.test(text)));
});

test('questions, a plan and a server\'s words are drawn the same way', async () => {
  const question = await asking({ fixture: 'question.jsonl', until: 117 });
  const q = question.ask.request.input.questions[0];
  q.question = `Which${RLO} one?`;
  q.options[0].label = `Red${ZWSP}`;
  q.options[0].description = `as ${RLO}blood`;
  const asked = question.said();
  assert.ok(asked.includes('Which\\u{202E} one?'), asked.join('\n'));
  assert.ok(asked.includes('Red\\u{200B}'));
  assert.ok(asked.includes('as \\u{202E}blood'));
  // The answer names the option as Claude Code gave it.
  await question.key('1');
  await question.key('4');
  await question.key('enter');
  assert.equal(Object.values(question.answers()[0].updatedInput.answers)[0], `Red${ZWSP}`);
  const plan = await asking({ fixture: 'plan.jsonl', until: 89 });
  plan.ask.request.input.plan = `1. delete ${RLO}nothing`;
  assert.ok(plan.said().includes('1. delete \\u{202E}nothing'), plan.said().join('\n'));
});

// -- "Always allow" ---------------------------------------------------------------------------------------

test('the rule "Always allow" would write is bounded: a long one shows its two ends and says how much is between', async () => {
  const long = `curl ${'a'.repeat(3000)} | sh`;
  const rule = content => ({
    type: 'addRules',
    behavior: 'allow',
    destination: 'localSettings',
    rules: [{ toolName: 'Bash', ruleContent: content }],
  });
  const always = request => choicesOf({ kind: 'permission', request }).find(c => c.key === 'always');
  const short = always({ permission_suggestions: [rule('npm test')] });
  assert.equal(short.detail, 'in this project (local): Bash(npm test)');
  assert.notEqual(short.warn, true);
  const cut = always({ permission_suggestions: [rule(long)] });
  assert.ok(cut.detail.length < 520, String(cut.detail.length));
  assert.match(cut.detail, /^in this project \(local\): Bash\(curl aaa/);
  assert.match(cut.detail, /aaa \| sh\)$/);
  assert.match(cut.detail, /⋯ 2,6\d\d characters not shown ⋯/);
  assert.equal(cut.warn, true);
  // On the card: in the warning colour, and what is sent is the rule whole.
  const pane = await asking({
    request: { tool_name: 'Bash', input: { command: long }, permission_suggestions: [rule(long)] },
  });
  assert.equal(colorOf(pane, cut.detail), 'warn');
  await pane.click('-always');
  assert.deepEqual(pane.answers()[0].updatedPermissions, [rule(long)]);
  const plain = await asking({ request: { permission_suggestions: [rule('npm test')] } });
  assert.equal(colorOf(plain, short.detail), 'dim');
});

// -- a card's box and the keys ----------------------------------------------------------------------------

// The kit after a layout: how tall the card's scrolling part and what is in it were drawn.
function laid(pane, { body, inner }, name = pane.id) {
  const { v, cx } = pane;
  v.asks.sized(name, body, cx);
  v.asks.filled(name, inner, cx);
}

// PgDn or PgUp where the keyboard is: on the card (it has no use for the key itself, and
// the pane takes it), or in the box (the box's own key).
async function pageKey(pane, key, where = 'card') {
  const { v, cx } = pane;
  if (where === 'box') {
    const action = `my_claude_scroll_${key === 'pagedown' ? 'next' : 'prev'}`;
    const field = elements(pane.draw()).find(el =>
      el.calls.some(([name, args]) => name === 'id' && args[0] === `${v.key}-field`)
    );
    field.calls.find(([name, args]) => name === 'on_action' && args[0] === action)[1][1]({}, cx);
  } else {
    let stopped = false;
    const own = Object.create(cx, { stop_propagation: { value: () => (stopped = true) } });
    const e = { key, modifiers: {} };
    given(pane.draw(), `${v.key}-asks`, 'on_key_down')[0](e, own);
    if (!stopped) given(pane.draw(), `${v.key}-root`, 'on_key_down')[0](e, own);
  }
  await cx.settle();
}

// Where the keys sent the card's scroll area in the frame drawn now: the place of the
// mark the kit is told to bring into sight (px from the top, and how tall), or null.
function sentTo(pane, box) {
  const drawn = pane.draw();
  const mark = `${box}:to`;
  if (!ids(drawn).includes(mark)) return null;
  return { top: given(drawn, mark, 'top')[0], height: given(drawn, mark, 'h')[0] };
}

// How often the kit was told to bring that mark into sight.
const sends = pane =>
  elements(pane.v.asks.scroller)[0].calls.filter(([name]) => name === 'scroll_to_item').length;

const SCROLL_LINE = 'Not all of it shows: scroll the box (PgDn).';

test('PgDn and PgUp move what a card holds while not all of it shows; at its end they are the conversation\'s keys again', async () => {
  for (const where of ['card', 'box']) {
    const pane = await asking({ request: { tool_name: 'Bash', input: { command: numbered(20) } } });
    const { v } = pane;
    const box = `${pane.id}:all:box:0`;
    const moved = [];
    v.scrollKey = what => moved.push(what);
    // All of it shows: the keys are the conversation's.
    laid(pane, { body: 392, inner: 392 });
    await pageKey(pane, 'pagedown', where);
    assert.deepEqual(moved, ['next'], where);
    // The box is 150 px tall, what is in it 392.
    laid(pane, { body: 150, inner: 392 });
    assert.ok(pane.said().includes(SCROLL_LINE), pane.said().join(' | '));
    const before = sends(pane);
    await pageKey(pane, 'pagedown', where);
    // A page less one line down: the kit is sent to a mark as tall as the box, there.
    assert.deepEqual(sentTo(pane, box), { top: 131, height: 150 }, where);
    assert.equal(sends(pane), before + 1);
    assert.ok(pane.said().includes(SCROLL_LINE), 'its end was not shown yet');
    await pageKey(pane, 'pagedown', where);
    assert.deepEqual(sentTo(pane, box), { top: 242, height: 150 }, 'to its end, not past it');
    assert.equal(sends(pane), before + 2);
    // All of it was shown now: the line that asked for it goes.
    assert.ok(!pane.said().includes(SCROLL_LINE));
    assert.deepEqual(moved, ['next'], 'the conversation did not move meanwhile');
    // At its end, the key is the conversation's.
    await pageKey(pane, 'pagedown', where);
    assert.deepEqual(moved, ['next', 'next']);
    assert.equal(sends(pane), before + 2);
    // And back up.
    await pageKey(pane, 'pageup', where);
    assert.deepEqual(sentTo(pane, box), { top: 111, height: 150 });
    await pageKey(pane, 'pageup', where);
    assert.deepEqual(sentTo(pane, box), { top: 0, height: 150 });
    await pageKey(pane, 'pageup', where);
    assert.deepEqual(moved, ['next', 'next', 'prev']);
    assert.ok(!pane.said().includes(SCROLL_LINE), 'it was shown to its end: the line stays away');
  }
});

test('the wheel says where the box stands: the keys go on from there, and its end reached by the wheel counts', async () => {
  const pane = await asking({ request: { tool_name: 'Bash', input: { command: numbered(20) } } });
  const { cx } = pane;
  const box = `${pane.id}:all:box:0`;
  laid(pane, { body: 150, inner: 392 });
  // A pointer event over the box: the scroll area names the box of what it scrolls (as
  // of the last paint), the element around it its own.
  const wheel = top => {
    const drawn = pane.draw();
    given(drawn, box, 'on_scroll_wheel')[0]({ bounds: { x: 0, y: 400 - top, width: 600, height: 392 } }, cx);
    given(drawn, `${box}:port`, 'on_scroll_wheel')[0](
      { bounds: { x: 0, y: 400, width: 600, height: 150 } },
      cx
    );
  };
  wheel(60);
  assert.ok(pane.said().includes(SCROLL_LINE));
  await pageKey(pane, 'pagedown');
  assert.deepEqual(sentTo(pane, box), { top: 191, height: 150 });
  // Scrolled to its end by the wheel: all of it was shown.
  wheel(242);
  assert.ok(!pane.said().includes(SCROLL_LINE));
  // An event over something else of the card says nothing of this box.
  const other = await asking({ request: { tool_name: 'Bash', input: { command: numbered(20) } } });
  laid(other, { body: 150, inner: 392 });
  given(other.draw(), `${other.id}:all:box:0:port`, 'on_scroll_wheel')[0](
    { bounds: { x: 0, y: 400, width: 600, height: 150 } },
    other.cx
  );
  assert.ok(other.said().includes(SCROLL_LINE));
});

test('another page of a card, and another card, start at their top', async () => {
  const pane = await asking({ request: { tool_name: 'Bash', input: { command: numbered(400) } } });
  const first = `${pane.id}:all:box:0`;
  laid(pane, { body: 150, inner: 468 });
  await pageKey(pane, 'pagedown');
  assert.deepEqual(sentTo(pane, first), { top: 131, height: 150 });
  // "Show more" once: the same box holds a page more, and stands where it stood.
  let before = sends(pane);
  await pane.click(':all:more');
  assert.deepEqual(sentTo(pane, first), { top: 131, height: 150 });
  assert.equal(sends(pane), before);
  // Again: the first lines fold away, and what is drawn is another scroll area on the
  // same scroll state. It is sent to its top, and was not shown to its end.
  await pane.click(':all:more');
  const second = `${pane.id}:all:box:${CAPS.card + CAPS.cardPage}`;
  assert.deepEqual(sentTo(pane, second), { top: 0, height: 1 }, 'sent to its top');
  assert.equal(sends(pane), before + 1);
  laid(pane, { body: 430, inner: 962 });
  assert.ok(pane.said().includes(SCROLL_LINE));
  await pageKey(pane, 'pagedown');
  assert.deepEqual(sentTo(pane, second), { top: 411, height: 430 });
  // The next card: its own box, from its top (the recording's next request).
  before = sends(pane);
  await pane.click('-allow');
  applyLines(pane.v.session.state, lines('permission.jsonl', 87, 104));
  pane.v.changed(pane.cx);
  const next = pane.v.session.state.asks[0];
  assert.notEqual(next.id, pane.ask.id);
  const box = `${pane.v.key}-ask-${next.id}:all:box:0`;
  assert.deepEqual(sentTo(pane, box), { top: 0, height: 1 });
  assert.equal(sends(pane), before + 1);
});

test('a plan is read with the same keys', async () => {
  const pane = await asking({ fixture: 'plan.jsonl', until: 89 });
  const { v } = pane;
  const name = `plan-${pane.ask.id}`;
  const box = `${v.key}-${name}`;
  const moved = [];
  v.scrollKey = what => moved.push(what);
  laid(pane, { body: 280, inner: 900 }, name);
  assert.ok(pane.said().includes(SCROLL_LINE));
  await pageKey(pane, 'pagedown');
  assert.deepEqual(sentTo(pane, box), { top: 261, height: 280 });
  await pageKey(pane, 'pagedown');
  await pageKey(pane, 'pagedown');
  assert.deepEqual(sentTo(pane, box), { top: 620, height: 280 });
  assert.ok(!pane.said().includes(SCROLL_LINE));
  assert.deepEqual(moved, []);
});

// -- what an opened card costs a frame ---------------------------------------------------------------------

test('a page of a card that is open costs the frame of the pane little more than twice a closed card', async () => {
  // The pane describes the card at every frame: each arrow key on it, each piece of
  // output that arrives behind it. About 12,000 calls of the kit is all a frame can take.
  const calls = root => elements(root).reduce((n, el) => n + 1 + el.calls.length, 0);
  const line = i => `const value${i} = compute(${i}, "text ${i}") + other[${i}]; // note ${i}`;
  const text = Array.from({ length: 1000 }, (_, i) => line(i)).join('\n');
  for (const [what, request, most] of [
    ['a command', { tool_name: 'Bash', input: { command: text } }, 4500],
    ['a new file', { tool_name: 'Write', input: { file_path: '/w/a.js', content: text } }, 5500],
  ]) {
    const pane = await asking({ request });
    const closed = calls(pane.draw());
    assert.ok(closed < 2500, `${what}, closed: ${closed}`);
    await pane.click(':all:more');
    const open = calls(pane.draw());
    assert.ok(open <= most, `${what}, a page open: ${open} calls`);
    // Paged on: never more than a page at once.
    await pane.click(':all:more');
    await pane.click(':all:more');
    assert.ok(calls(pane.draw()) <= most, `${what}, three pages on`);
  }
});

// -- an answer that is slow to arrive ------------------------------------------------------------------------

test('the next card keeps the keyboard it has while the answer before it is on its way: its first moment is not started again when that answer arrives', async () => {
  // Seen live: Claude Code asked again a tenth of a second after an answer, the answer
  // took two seconds to be confirmed (a busy machine, a slow link), and the Enter pressed
  // on the new card just after that was dropped as "too soon".
  const pane = await asking();
  const { v, cx } = pane;
  const { press, arrived } = await answeredSlowly(pane);
  pane.up('enter');
  // The next request, a tenth of a second later: its card is drawn with the keyboard
  // still on the cards.
  cx.elapse(100);
  applyLines(v.session.state, lines('permission.jsonl', 87, 104));
  v.changed(cx);
  const next = v.session.state.asks[0];
  assert.notEqual(next.id, pane.ask.id);
  pane.draw();
  cx.elapse(2000);
  assert.equal(v.asks.fresh(next), false, 'on show for two seconds');
  v.composer.input.focused = false; // the card took the keyboard from the box
  arrived();
  await cx.settle();
  assert.equal(v.asks.fresh(next), false, 'and no newer for the answer that arrived');
  assert.notEqual(v.composer.input.focused, true, 'the keyboard stays on the card');
  press('enter');
  await cx.settle();
  assert.equal(pane.answers().length, 2);
});

test('the keyboard is in the box as soon as a card is answered, not when the answer has arrived: the key that answered is heard when it is let go', async () => {
  // Seen live: the card was drawn no more, so the keyboard was nowhere until the answer
  // was confirmed and nobody heard the Enter let go; the next card took the Enter after
  // it for the same one, still down, and the person had to press twice.
  const pane = await asking();
  const { v, cx } = pane;
  assert.notEqual(v.composer.input.focused, true, 'the card has the keyboard');
  const { arrived } = await answeredSlowly(pane);
  assert.equal(v.session.state.asks.length, 0, 'the card is gone at once');
  assert.equal(v.composer.input.focused, true, 'and the keyboard is in the box');
  arrived();
  await cx.settle();
  assert.deepEqual(pane.answers().map(a => a.behavior), ['allow']);
});

// Enter on the card of `pane`, and the answer on its way: it has reached Claude Code, and
// its reply waits for `arrived()`. `press` is a key on the cards, not awaited.
async function answeredSlowly(pane) {
  const { v, cx } = pane;
  let arrived = null;
  const exec = globalThis.__exec;
  globalThis.__exec = async (cmd, args, options) => {
    const reply = await exec(cmd, args, options);
    const sent = pane.side.asked.at(-1);
    if (sent?.op === 'respond' && !arrived) await new Promise(resolve => (arrived = resolve));
    return reply;
  };
  const press = key =>
    given(pane.draw(), `${v.key}-asks`, 'on_key_down')[0]({ key, modifiers: {} }, cx);
  press('enter');
  await until(() => arrived);
  return { press, arrived: () => arrived() };
}

async function until(holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail('it never came');
}
