// tools/test.sh node
// What a card says, and which keys it shows: "Always allow" names where each of its rules
// goes; a keycap is drawn only where its key would act now, and the card names the key
// that brings the keyboard to it; what scrolls is "the card".
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock } from './stubs/pane.mjs';
import { elements, given, texts } from './stubs/tree.mjs';

const { choicesOf, responseFor } = await import('../mod/askwords.js');
const { keySpelled, keysOn } = await import('../mod/commands.js');

holdClock();

// -- "Always allow": where each rule goes ---------------------------------------------------------------

const rules = (destination, ...named) => ({
  type: 'addRules',
  behavior: 'allow',
  destination,
  rules: named.map(([toolName, ruleContent]) => ({ toolName, ruleContent })),
});
const always = suggestions =>
  choicesOf({
    kind: 'permission',
    request: { permission_suggestions: suggestions },
  }).find(c => c.key === 'always');

test('"Always allow" says where each of its rules goes, the widest first: not the first one\'s place for all', () => {
  const session = rules('session', ['Bash', 'npm test']);
  const everywhere = rules('userSettings', ['Read', '~/.ssh/**']);
  const both = always([session, everywhere]);
  assert.deepEqual(both.lines, [
    'everywhere: Read(~/.ssh/**)',
    'this conversation: Bash(npm test)',
  ]);
  assert.equal(both.detail, both.lines.join('; '));
  // What is sent is all of it, as before.
  const ask = {
    kind: 'permission',
    request: { permission_suggestions: [session, everywhere] },
  };
  assert.deepEqual(responseFor(ask, 'always', '').updatedPermissions, [
    session,
    everywhere,
  ]);
  // Every place has its words, and parts of one place are said together.
  const all = always([
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
    rules('localSettings', ['Bash', 'ls']),
    rules('projectSettings', ['Bash', 'make']),
    { type: 'addDirectories', directories: ['/tmp/x'], destination: 'session' },
    everywhere,
  ]);
  assert.deepEqual(all.lines, [
    'everywhere: Read(~/.ssh/**)',
    'in this project: Bash(make)',
    'in this project (local): Bash(ls)',
    'this conversation: all edits, files in /tmp/x',
  ]);
  // One place: one line of words, as it was.
  const one = always([session, rules('session', ['Bash', 'ls'])]);
  assert.equal(one.detail, 'this conversation: Bash(npm test), Bash(ls)');
  assert.equal(one.lines, undefined);
});

test('"Always allow": a long rule hides no other rule\'s place, and a rule of several lines starts no line of its own', () => {
  const long = rules('session', ['Bash', `echo ${'x'.repeat(900)}`]);
  const everywhere = rules('userSettings', ['Read', '~/.ssh/**']);
  const cut = always([long, everywhere]);
  assert.equal(cut.warn, true);
  assert.equal(cut.lines.length, 2);
  assert.equal(cut.lines[0], 'everywhere: Read(~/.ssh/**)');
  assert.match(
    cut.lines[1],
    /^this conversation: Bash\(echo x+⋯ [\d,]+ characters are not shown ⋯x+\)$/
  );
  assert.ok(cut.lines[1].length < 300, 'each place has its share of the room');
  // A line break inside a rule is written out: what follows it is not read as a place.
  const faked = always([
    rules('userSettings', [
      'Bash',
      'cat <<EOF\nthis conversation: Bash(ls)\nEOF',
    ]),
  ]);
  assert.equal(
    faked.detail,
    'everywhere: Bash(cat <<EOF\\nthis conversation: Bash(ls)\\nEOF)'
  );
});

test('"Always allow" draws each place on a line of its own', async () => {
  farSide();
  const pane = await askingPane({
    request: {
      permission_suggestions: [
        rules('session', ['Bash', 'npm test']),
        rules('userSettings', ['Read', '~/.ssh/**']),
      ],
    },
  });
  const said = wordsIn(pane.draw(), `${pane.id}-always`);
  assert.ok(said.includes('everywhere: Read(~/.ssh/**)'), said.join(' | '));
  assert.ok(
    said.includes('this conversation: Bash(npm test)'),
    said.join(' | ')
  );
});

// -- keycaps ------------------------------------------------------------------------------------------

// The words inside the element with this id, in the order they were put there.
function wordsIn(root, id) {
  const el = elements(root).find(one =>
    one.calls.some(([name, args]) => name === 'id' && args[0] === id)
  );
  return (el?.calls ?? []).flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string'
      ? [args[0]]
      : args.flatMap(arg => texts(arg))
  );
}

// The keycaps a drawn card shows on its buttons, in order ('' for a button without one).
const DIGIT = /^[1-9]$/;
function keycaps(pane, keys = ['allow', 'always', 'deny']) {
  const root = pane.draw();
  return keys.map(
    key =>
      wordsIn(root, `${pane.id}-${key}`).find(text => DIGIT.test(text)) ??
      ''
  );
}
const RULE = rules('localSettings', ['Bash', 'echo one > a.txt']);
const HINT = `${keySpelled('card')} brings the keyboard here`;
const handleOf = ({ v, cx }, name) =>
  given(v.render(cx), `${v.key}-${name}`, 'track_focus')[0];

async function card(which = {}) {
  farSide();
  const pane = await askingPane({
    request: { permission_suggestions: [RULE] },
    ...which,
  });
  pane.draw();
  pane.cx.elapse(1000);
  pane.says = text => texts(pane.draw()).includes(text);
  return pane;
}

test('a card that has the keyboard shows the digit of each choice, and names no key to reach it', async () => {
  const pane = await card();
  handleOf(pane, 'asks').focus();
  assert.deepEqual(keycaps(pane), ['1', '2', '3']);
  assert.equal(pane.says(HINT), false);
});

test('where Claude Code asked that no single key approves, the card shows no digit: none answers there, not even "no"', async () => {
  const pane = await card({
    request: { permission_suggestions: [RULE], default_to_no: true },
  });
  handleOf(pane, 'asks').focus();
  assert.deepEqual(keycaps(pane), ['', '', '']);
  // (What the keycaps would have promised.)
  for (const digit of ['1', '2', '3']) {
    const e = { key: digit, key_char: digit, modifiers: {} };
    given(pane.draw(), `${pane.v.key}-asks`, 'on_key_down')[0](e, pane.cx);
    await pane.cx.settle();
  }
  assert.deepEqual(pane.answers(), []);
  assert.equal(
    pane.says(HINT),
    false,
    'the keyboard is on it: Enter and the arrows are its keys'
  );
});

test('while the box has the keyboard the card shows no digit and names the key that brings the keyboard to it', async () => {
  assert.equal(keySpelled('card'), 'Ctrl+G');
  for (const draft of ['wait, first', '']) {
    const pane = await card();
    pane.v.composer.input.focus();
    pane.v.composer.input.set_value(draft);
    assert.deepEqual(keycaps(pane), ['', '', ''], `"${draft}" in the box`);
    assert.equal(pane.says(HINT), true);
    // The key itself: the digits are the card's from then.
    keysOn('box', 'linux')
      .find(k => k.keystroke === 'ctrl-g')
      .run(pane.v, pane.cx);
    assert.deepEqual(keycaps(pane), ['1', '2', '3']);
    assert.equal(pane.says(HINT), false);
  }
});

test('with the keyboard on the pane itself the digits are shown while the box is empty: with a draft there they are its letters', async () => {
  const pane = await card();
  handleOf(pane, 'root').focus();
  assert.deepEqual(keycaps(pane), ['1', '2', '3']);
  assert.equal(pane.says(HINT), false);
  pane.v.composer.input.set_value('use v');
  assert.deepEqual(keycaps(pane), ['', '', '']);
  assert.equal(pane.says(HINT), true);
  // Under a sheet the pane takes only Esc.
  pane.v.composer.input.set_value('');
  pane.v.sheet = { what: 'help' };
  assert.deepEqual(keycaps(pane), ['', '', '']);
});

test('a plan and a question show their keys the same way', async () => {
  const plan = await card({ fixture: 'plan.jsonl', until: 89, request: {} });
  const choices = ['approve', 'accept-edits', 'deny'];
  plan.v.composer.input.focus();
  assert.deepEqual(keycaps(plan, choices), ['', '', '']);
  assert.equal(plan.says(HINT), true);
  handleOf(plan, 'asks').focus();
  assert.deepEqual(keycaps(plan, choices), ['1', '2', '3']);

  const question = await card({
    fixture: 'question.jsonl',
    until: 117,
    request: {},
  });
  const { v, ask } = question;
  const options = () => {
    const root = question.draw();
    return [0, 1, 2].map(
      oi =>
        wordsIn(root, `${v.key}-q-${ask.id}-0-${oi}`).find(text =>
          DIGIT.test(text)
        ) ?? ''
    );
  };
  v.composer.input.focus();
  assert.deepEqual(options(), ['', '', '']);
  assert.equal(
    question.says('↵'),
    false,
    'Enter in the box does not send the answers'
  );
  assert.equal(question.says(HINT), true);
  handleOf(question, 'asks').focus();
  assert.deepEqual(options(), ['1', '2', '3']);
  assert.equal(question.says('↵'), true);
  assert.equal(question.says(HINT), false);
});

// -- the folder question --------------------------------------------------------------------------------

test('the folder question writes out the characters of a folder\'s name that do not show, as a card does', async () => {
  farSide();
  const { realPane } = await import('./stubs/pane.mjs');
  const { openSheet } = await import('../mod/sheet.js');
  const { v, cx } = await realPane();
  // A name that reads "/w/safe" with what follows it turned around, and one with a
  // character of no width in it.
  const directory = '/w/\u202Eefas';
  const root = '/w/re\u200Bpo';
  openSheet(v, 'trust', { path: directory, directory, root, start: true }, cx);
  const said = texts(v.render(cx));
  assert.ok(said.includes('/w/\\u{202E}efas'), said.join(' | '));
  assert.ok(
    said.includes('Trusting it trusts the whole repository at /w/re\\u{200B}po.'),
    said.join(' | ')
  );
});

// -- words --------------------------------------------------------------------------------------------

test('what scrolls on a card is "the card", not "the box" (the box is where the message is typed)', async () => {
  farSide();
  const lines = Array.from({ length: 80 }, (_, i) => `echo ${i}`).join('\n');
  const pane = await askingPane();
  pane.ask.request.input.command = lines;
  const { v, cx } = pane;
  pane.draw();
  // The kit says how tall the body and what is in it were drawn: more than shows.
  v.asks.sized(pane.id, 120, cx);
  v.asks.filled(pane.id, 400, cx);
  const said = texts(pane.draw()).filter(text =>
    text.startsWith('Not all of it shows')
  );
  assert.deepEqual(said, ['Not all of it shows: scroll the card (PgDn).']);
});
