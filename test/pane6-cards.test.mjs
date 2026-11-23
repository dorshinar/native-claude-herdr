// tools/test.sh node
// What a card says of its keys and of where a rule goes: a form names Enter only while
// one of its fields has the keyboard (Enter sends from a field, and from nowhere else);
// a place for a rule that the pane has no words for is said by the name Claude Code gave
// it, never as another place.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, elsewhere, holdClock } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { choicesOf, responseFor } = await import('../mod/askwords.js');

holdClock();

// -- a form's keys ------------------------------------------------------------------------------------

const HINT = /enter sends|esc cancels/;
const hint = pane => texts(pane.draw()).filter(text => HINT.test(text));

test('a form says "enter sends" only while one of its fields has the keyboard', async () => {
  const pane = await askingPane({
    fixture: 'elicitation.jsonl',
    until: Infinity,
  });
  const { v, cx, ask } = pane;
  v.changed(cx); // (the form's fields are made when the log brings the card)
  const fields = [...v.asks.state(ask).inputs.values()];
  assert.ok(fields.length, 'the form has a text field');
  // In a field: Enter sends the form, Esc cancels it.
  fields[0].focus();
  assert.deepEqual(hint(pane), ['enter sends · esc cancels']);
  // On the card itself (a click beside the fields), in the box, on the pane: Enter sends
  // nothing there (in the box it says "Fill in the form above first"); Esc still cancels.
  for (const [where, move] of [
    ['the card', () => v.keyboard.card.focus()],
    ['the box', () => v.composer.input.focus()],
    ['the pane', () => v.keyboard.pane.focus()],
    ['elsewhere', () => elsewhere()],
  ]) {
    move();
    assert.deepEqual(hint(pane), ['esc cancels'], where);
  }
  // Back in a field.
  fields.at(-1).focus();
  assert.deepEqual(hint(pane), ['enter sends · esc cancels']);
  // The card is drawn again when the keyboard comes to a field or leaves it: nothing
  // else asks for the frame that changes the words.
  for (const move of [() => v.keyboard.card.focus(), () => fields[0].focus()]) {
    const before = cx.notified;
    move();
    assert.ok(cx.notified > before);
  }
});

test('what the form says of Enter is what Enter does there', async () => {
  const pane = await askingPane({
    fixture: 'elicitation.jsonl',
    until: Infinity,
  });
  const { v, cx, ask } = pane;
  v.changed(cx);
  let forms = 0;
  v.asks.submitForm = async () => {
    forms += 1;
  };
  cx.elapse(700);
  // On the card: nothing.
  v.keyboard.card.focus();
  v.asks.key({ key: 'enter', modifiers: {} }, cx);
  await cx.settle();
  assert.equal(forms, 0);
  // In a field: sent.
  const field = [...v.asks.state(ask).inputs.values()][0];
  field.focus();
  field.say('submit', {});
  await cx.settle();
  assert.equal(forms, 1);
});

// -- where a rule goes ----------------------------------------------------------------------------------

const rules = (destination, ...named) => ({
  type: 'addRules',
  behavior: 'allow',
  ...(destination === undefined ? {} : { destination }),
  rules: named.map(([toolName, ruleContent]) => ({ toolName, ruleContent })),
});
const always = suggestions =>
  choicesOf({
    kind: 'permission',
    request: { permission_suggestions: suggestions },
  }).find(c => c.key === 'always');

test('"Always allow": a place the pane has no words for is said by its own name, not as "in this project (local)"', () => {
  // (Claude Code's own list has more places than the four a card usually names.)
  const flag = always([rules('cliArg', ['Bash', 'ls'])]);
  assert.equal(flag.detail, 'cliArg: Bash(ls)');
  const later = always([rules('policySettings', ['Bash', 'make'])]);
  assert.equal(later.detail, 'policySettings: Bash(make)');
  // None named at all: said so.
  const none = always([rules(undefined, ['Bash', 'ls'])]);
  assert.equal(none.detail, 'in a place Claude Code did not name: Bash(ls)');
  // Beside the known ones it has a line of its own, first: it may be the widest.
  const mixed = always([
    rules('session', ['Bash', 'npm test']),
    rules('cliArg', ['Bash', 'ls']),
    rules('localSettings', ['Bash', 'make']),
  ]);
  assert.deepEqual(mixed.lines, [
    'cliArg: Bash(ls)',
    'in this project (local): Bash(make)',
    'this conversation: Bash(npm test)',
  ]);
  // A name is only ever shown as text: what does not show in it is written out, and a
  // long one is cut.
  const odd = always([rules('user‮Settings\nsession', ['Bash', 'ls'])]);
  assert.equal(odd.detail.includes('‮'), false);
  assert.equal(odd.detail.includes('\n'), false);
  const long = always([rules('x'.repeat(200), ['Bash', 'ls'])]);
  assert.ok(long.detail.length < 80, long.detail);
  // What is sent is the suggestion as Claude Code made it.
  const ask = {
    kind: 'permission',
    request: { permission_suggestions: [rules('cliArg', ['Bash', 'ls'])] },
  };
  assert.deepEqual(responseFor(ask, 'always', '').updatedPermissions, [
    rules('cliArg', ['Bash', 'ls']),
  ]);
});
