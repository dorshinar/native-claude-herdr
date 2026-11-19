// Where the keyboard is, and which keys count: one function gives a place its keys from
// the table; an Enter that was down in the box when a card or a list of choices took the
// keyboard answers nothing; a click on the transcript leaves the keyboard with the pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';
import { element, elements } from './stubs/tree.mjs';

holdClock();

const commands = await import('../mod/commands.js');

const source = name =>
  fs.readFileSync(new URL(`../mod/${name}`, import.meta.url), 'utf8');

// -- one function for a place's keys ------------------------------------------------------------------

test("a place's keys do what the table says, each action once, through one function for the box and the find bar", () => {
  const { keyedOn, keysOn } = commands;
  assert.equal(typeof keyedOn, 'function');
  for (const place of ['box', 'list', 'find']) {
    const el = keyedOn(element('div'), place, 'linux', {});
    const taken = elements(el)[0]
      .calls.filter(([name]) => name === 'on_action')
      .map(([, args]) => args[0]);
    const named = [...new Set(keysOn(place, 'linux').map(k => k.action))];
    assert.ok(named.length > 0, place);
    assert.deepEqual(taken, named, place);
  }
  // What a key's action then does is the table's `run`, given the pane.
  const pane = { scrolled: [], scrollKey: what => pane.scrolled.push(what) };
  const box = keyedOn(element('div'), 'box', 'linux', pane);
  const [, [, prev]] = elements(box)[0].calls.find(
    ([name, args]) =>
      name === 'on_action' && args[0] === 'my_claude_scroll_prev'
  );
  prev({}, {});
  assert.deepEqual(pane.scrolled, ['prev']);
  // Neither place keeps a copy of it.
  for (const file of ['composer.js', 'findbar.js']) {
    assert.doesNotMatch(source(file), /^function keyed\(/m, file);
    assert.match(source(file), /keyedOn\(/, file);
  }
});

// -- a click on the transcript ---------------------------------------------------------------------------

const { farSide } = await import('./stubs/far.mjs');
const { realPane } = await import('./stubs/pane.mjs');
const { given } = await import('./stubs/tree.mjs');

const modeAsked = far =>
  far.asked.filter(a => a.request?.subtype === 'set_permission_mode').map(a => a.request.mode);

// Two native panes side by side in one tab, as the app lists them; `front`: the one the
// app calls focused.
function twoPanes(front) {
  globalThis.__panes = [
    { pane: 'pane-a', mod: 'my-claude', tab: 'tab-1', focused: front === 'pane-a' },
    { pane: 'pane-b', mod: 'my-claude', tab: 'tab-1', focused: front === 'pane-b' },
  ];
  globalThis.__focused = { space: 'sp', tab: 'tab-1', pane: front, terminal: null };
}

// A press of the mouse on the pane's transcript: the kit's own text takes the keyboard
// for its selection (no field of the pane has it), and the app has this pane in front.
function clickTranscript(pane, id) {
  twoPanes(id);
  const [, down] = given(pane.v.render(pane.cx), `${pane.v.key}-root`, 'on_mouse_down');
  down({ position: { x: 300, y: 300 } }, pane.cx);
  pane.cx.elapse(200);
}

test('after a click on its transcript the keyboard is in the pane, also beside another native pane of the tab: a key bound to the mode works there, and only there', async () => {
  try {
    const far = farSide();
    const a = await realPane();
    const b = await realPane();
    a.v.p.tab = 'tab-1';
    b.v.p.tab = 'tab-1';
    // Never clicked: which of the two the app means is not known to either.
    twoPanes('pane-a');
    assert.equal(a.v.hasKeyboard(), false);
    assert.equal(b.v.hasKeyboard(), false);
    clickTranscript(a, 'pane-a');
    assert.equal(a.v.hasKeyboard(), true, 'the pane that was clicked');
    assert.equal(b.v.hasKeyboard(), false, 'not the one beside it');
    await a.v.command('mode:plan', a.cx);
    await b.v.command('mode:plan', b.cx);
    await a.cx.settle();
    await b.cx.settle();
    assert.deepEqual(modeAsked(far), ['plan'], 'one pane set its mode');
    assert.equal(a.v.session.state.session.mode, 'plan');
    assert.notEqual(b.v.session.state.session.mode, 'plan');
    // The other one is clicked: the keyboard is there now.
    clickTranscript(b, 'pane-b');
    assert.equal(a.v.hasKeyboard(), false);
    assert.equal(b.v.hasKeyboard(), true);
    // The app has a terminal in front, another tab, another window: not here.
    globalThis.__focused = { space: 'sp', tab: 'tab-1', pane: null, terminal: 't1' };
    assert.equal(b.v.hasKeyboard(), false, 'a terminal has it');
    globalThis.__focused = { space: 'sp', tab: 'tab-2', pane: 'pane-z', terminal: null };
    assert.equal(b.v.hasKeyboard(), false, 'another tab');
    twoPanes('pane-b');
    globalThis.__window = { active: false };
    assert.equal(b.v.hasKeyboard(), false, 'the app is not in front');
    delete globalThis.__window;
    assert.equal(b.v.hasKeyboard(), true);
    // A field of the pane beside it holds the keyboard while the app still has this one
    // in front (a `focus` sent to every pane of the tab ends in the last): there, not here.
    a.v.composer.hasFocus = true;
    assert.equal(b.v.hasKeyboard(), false);
    assert.equal(a.v.hasKeyboard(), true);
    a.v.composer.hasFocus = false;
    // A pane that closed is asked nothing any more.
    await a.v.close(a.cx);
    assert.equal(b.v.hasKeyboard(), true);
  } finally {
    globalThis.__panes = undefined;
    globalThis.__focused = undefined;
    delete globalThis.__window;
  }
});
