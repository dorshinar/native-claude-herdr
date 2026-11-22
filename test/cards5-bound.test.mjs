// tools/test.sh node
// The keys of the table that the pane reads on the pane itself and on a card are bound
// in key contexts of those places too, as the box binds its own. A chord the app binds
// for itself never reaches a pane as a key going down (Shift+Tab moved the keyboard to
// the tab stop before, out of the card, and the mode stayed: seen with real keys), and a
// binding in a pane's own context comes before the app's.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  context,
  holdClock,
  keyboardAt,
  realPane,
  windowAsked,
} from './stubs/pane.mjs';
import { elements, given } from './stubs/tree.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { KEYS, keysOn } = await import('../mod/commands.js');
const { placeBindings } = await import('../mod/keyboard.js');

holdClock();

// The first pane of a run binds the keys: what it gave the kit is kept here.
farSide();
const bound = [];
{
  const cx = context();
  cx.bind_keys = keys => bound.push(...keys);
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: 'first', cwd: '/w', machine: null }, cx);
}

const CONTEXT = { pane: 'MyClaudePane', card: 'MyClaudeCard' };
const said = keys =>
  keys.map(k => `${k.keystroke} ${k.context} ${k.action}`).sort();
// The table's named keys of the two places on a platform, as bindings: read from KEYS.
const tabled = platform =>
  KEYS.flatMap(row => row.keys)
    .flatMap(k => {
      const keystroke =
        typeof k.key === 'string'
          ? k.key
          : platform === 'macos'
            ? k.key.mac
            : k.key.other;
      return (k.on ?? [])
        .filter(place => keystroke && k.name && CONTEXT[place])
        .map(place => `${keystroke} ${CONTEXT[place]} my_claude_${k.name}`);
    })
    .sort();

test('the pane and a card bind the named keys the table gives them, in their own key contexts', () => {
  const mine = bound.filter(k => Object.values(CONTEXT).includes(k.context));
  assert.deepEqual(said(mine), tabled('linux'));
  for (const platform of ['linux', 'macos'])
    assert.deepEqual(said(placeBindings(platform)), tabled(platform), platform);
  // The keys this is for: the app's own Shift+Tab would take the keyboard away.
  for (const context of Object.values(CONTEXT))
    for (const key of ['shift-tab', 'ctrl-b', 'ctrl-r'])
      assert.ok(
        said(placeBindings('linux')).some(k =>
          k.startsWith(`${key} ${context} `)
        ),
        `${key} in ${context}`
      );
  // Paste: on a Mac the pane's own key in both places; elsewhere a key going down
  // (it reaches the card: seen with real keys), since the text field pastes by itself.
  for (const key of ['cmd-v', 'ctrl-v'])
    assert.ok(said(placeBindings('macos')).includes(`${key} MyClaudeCard my_claude_paste`));
  assert.equal(
    said(placeBindings('linux')).some(k => k.endsWith('my_claude_paste')),
    false
  );
});

test("a chord the pane binds is bound on a card too where the card has it: the pane's binding would take it first", () => {
  for (const platform of ['linux', 'macos']) {
    const pane = new Set(
      keysOn('pane', platform)
        .filter(k => k.action)
        .map(k => k.keystroke)
    );
    for (const k of keysOn('card', platform))
      if (pane.has(k.keystroke))
        assert.ok(k.action, `${k.keystroke} on a card, ${platform}`);
  }
});

// What a place's element was given: its key context, and the handler of an action.
const outermost = root => elements(root)[0];
const of = (el, name) => el.calls.filter(([n]) => n === name).map(([, a]) => a);
const withId = (root, id) =>
  elements(root).find(el =>
    el.calls.some(([n, a]) => n === 'id' && a[0] === id)
  );
const actionOn = (el, action) =>
  of(el, 'on_action').find(([name]) => name === action)?.[1];
// An action dispatched to a handler: how often it handed the key on. Never: in the app
// that is no key for the field, it is a command to the app by the action's name (seen
// live; test/keys15-handed.test.mjs has what each key is instead).
function dispatch(handler, cx) {
  let went = 0;
  cx.propagate = () => {
    went += 1;
  };
  handler({}, cx);
  return went;
}
const modeAsked = far =>
  far.asked.filter(a => a.request?.subtype === 'set_permission_mode').length;

test('the pane is drawn in its key context, around its root, with what each bound key does', async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const drawn = v.render(cx);
  const pane = outermost(drawn);
  assert.deepEqual(of(pane, 'key_context'), [['MyClaudePane']]);
  assert.ok(withId(drawn, `${v.key}-root`), 'the root is inside it');
  assert.notEqual(pane, withId(drawn, `${v.key}-root`));
  assert.deepEqual(
    of(pane, 'on_action')
      .map(([name]) => name)
      .sort(),
    [
      ...new Set(
        keysOn('pane', 'linux')
          .map(k => k.action)
          .filter(Boolean)
      ),
    ].sort()
  );
  // Shift+Tab with the keyboard on the pane itself: the next mode.
  given(drawn, `${v.key}-root`, 'track_focus')[0].focus();
  assert.equal(dispatch(actionOn(pane, 'my_claude_mode'), cx), 0);
  await cx.settle();
  assert.equal(modeAsked(far), 1);
  // Under a sheet, and beside a field in use, the key is not the pane's: the mode
  // stays, and the key ends there (it is handed on to nobody).
  v.sheet = { what: 'help' };
  assert.equal(
    dispatch(actionOn(outermost(v.render(cx)), 'my_claude_mode'), cx),
    0
  );
  v.sheet = null;
  v.command('find', cx);
  assert.equal(keyboardAt(), v.find.input);
  // (In the bar's field it is nothing: no field stands before it, and the kit's window
  // is not asked for the stop before, which live is outside the pane's own.)
  let went = null;
  const asked = windowAsked(() => {
    went = dispatch(actionOn(outermost(v.render(cx)), 'my_claude_mode'), cx);
  });
  assert.equal(went, 0);
  assert.deepEqual(asked, []);
  await cx.settle();
  assert.equal(modeAsked(far), 1);
});

test('a card is drawn in its key context: its bound keys act while the card itself has the keyboard', async () => {
  const pane = await askingPane();
  const { v, cx } = pane;
  const card = () => withId(pane.draw(), `${v.key}-asks`);
  assert.deepEqual(of(card(), 'key_context'), [['MyClaudeCard']]);
  assert.deepEqual(
    of(card(), 'on_action')
      .map(([name]) => name)
      .sort(),
    [
      ...new Set(
        keysOn('card', 'linux')
          .map(k => k.action)
          .filter(Boolean)
      ),
    ].sort()
  );
  given(pane.draw(), `${v.key}-asks`, 'track_focus')[0].focus();
  assert.equal(dispatch(actionOn(card(), 'my_claude_mode'), cx), 0);
  await cx.settle();
  assert.equal(modeAsked(pane.side), 1);
  assert.equal(
    keyboardAt(),
    given(pane.draw(), `${v.key}-asks`, 'track_focus')[0]
  );
  // The key that brought the keyboard takes it back to the box.
  assert.equal(dispatch(actionOn(card(), 'my_claude_box'), cx), 0);
  assert.equal(keyboardAt(), v.composer.input);
  assert.deepEqual(pane.answers(), []);
});

test("in a field of a server's form the card's bound keys are not the card's: Shift+Tab is the field before, by the card's handler alone", async () => {
  const pane = await askingPane({
    fixture: 'elicitation.jsonl',
    until: Infinity,
  });
  const { v, cx } = pane;
  v.changed(cx);
  const [first, second] = [...v.asks.state(pane.ask).inputs.values()];
  second.focus();
  assert.equal(v.keyboard.where(), 'field');
  const card = withId(pane.draw(), `${v.key}-asks`);
  let went = null;
  const asked = windowAsked(() => {
    went = dispatch(actionOn(card, 'my_claude_mode'), cx);
  });
  // (Nothing is handed on, to the pane's handler neither: the card's is the one asked.
  // The form's own field before, not the window's stop before.)
  assert.equal(went, 0);
  assert.deepEqual(asked, []);
  assert.equal(v.keyboard.holds(first), true, 'the keyboard is in the field before');
  // From the form's first field: nothing, and the keyboard stays.
  assert.equal(dispatch(actionOn(withId(pane.draw(), `${v.key}-asks`), 'my_claude_mode'), cx), 0);
  assert.equal(v.keyboard.holds(first), true);
  await cx.settle();
  assert.equal(modeAsked(pane.side), 0);
});
