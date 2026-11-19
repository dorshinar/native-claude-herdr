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
  const pane = {
    scrolled: [],
    scrollKey: what => pane.scrolled.push(what),
    asks: { page: () => false }, // (no card holds anything for the key to move)
  };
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

// -- an Enter that was down in the box ---------------------------------------------------------------------

const { field } = await import('./stubs/pane.mjs');
const { applyLines } = await import('../mod/store.js');

const lines = (fixture, from, to) =>
  fs
    .readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(line => {
      const s = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
      return s >= from && s <= to;
    })
    .join('\n');

// A pane with the keyboard in its empty box, and the box's own Enter as the kit says it:
// the text field's "submit" (the pane's root does not hear that key go down). `until`:
// the recording stands just before a request (permission.jsonl: line 86).
async function boxed({ fixture = 'permission.jsonl', until = 85, bridge } = {}) {
  const far = farSide({ bridge });
  const { v, cx } = await realPane({ fixture, until });
  v.composer.init(cx); // a text field as the app makes it, wired as the app's is
  const made = v.composer.input;
  v.composer.input = field('');
  const submit = elements(made)[0].calls.find(
    ([name, args]) => name === 'on' && args[0] === 'submit'
  )[1][1];
  v.composer.hasFocus = true;
  const pane = {
    v,
    cx,
    far,
    async enter(more = {}) {
      submit(more, cx);
      await cx.settle();
    },
    // A key on what has the keyboard: a card ("asks"), a sheet, the pane itself ("root").
    // (One that is no longer drawn hears nothing.)
    async key(key, on, more = {}) {
      const e = { key, key_char: key.length === 1 ? key : undefined, modifiers: {}, ...more };
      given(v.render(cx), `${v.key}-${on}`, 'on_key_down')?.[0](e, cx);
      await cx.settle();
    },
    // A key is let go: the pane hears it wherever the keyboard is.
    up(key) {
      given(v.render(cx), `${v.key}-root`, 'on_key_up')[0]({ key, modifiers: {} }, cx);
    },
    answers: () => far.asked.filter(a => a.op === 'respond').map(a => a.response),
    // The recording's next line: the request arrives, and its card takes the keyboard
    // from the empty box.
    arrives() {
      applyLines(v.session.state, lines(fixture, until + 1, until + 1));
      v.changed(cx);
      v.render(cx);
      cx.elapse(0);
    },
    // The key repeats `times`, as a held key does on X11: a key-down every 47 ms.
    async repeats(times, press) {
      for (let i = 0; i < times; i += 1) {
        await press();
        cx.elapse(47);
      }
    },
  };
  return pane;
}

test('an Enter held in the empty box when a first card takes the keyboard answers nothing until it was let go', async () => {
  for (const shift of [false, true]) {
    const pane = await boxed();
    // Down in the empty box, and it stays down: the first repeat 650 ms later.
    await pane.enter({ shift });
    pane.cx.elapse(650);
    await pane.repeats(5, () => pane.enter({ shift }));
    pane.arrives();
    assert.equal(pane.v.asks.hasFocus, true, 'the card has the keyboard');
    // The repeats are the card's keys now, and go on past its first moment.
    await pane.repeats(70, () => pane.key('enter', 'asks', { modifiers: { shift } }));
    assert.deepEqual(pane.answers(), [], `held for three seconds${shift ? ' with Shift' : ''}`);
    assert.equal(pane.v.session.state.asks.length, 1);
    pane.up('enter');
    pane.cx.elapse(200);
    await pane.key('enter', 'asks');
    assert.equal(pane.answers().length, 1, 'let go, and pressed: the answer');
  }
  // Pressed and let go in the empty box a while before: nothing is held back for it.
  const tapped = await boxed();
  await tapped.enter();
  tapped.cx.elapse(80);
  tapped.up('enter');
  tapped.cx.elapse(300);
  tapped.arrives();
  tapped.cx.elapse(600);
  await tapped.key('enter', 'asks');
  assert.equal(tapped.answers().length, 1);
  // Let go where the pane did not hear it (the app was not in front): an Enter that
  // comes later than any held key takes to repeat is the person's own.
  const unheard = await boxed();
  await unheard.enter();
  unheard.cx.elapse(400);
  unheard.arrives();
  unheard.cx.elapse(2500);
  await unheard.key('enter', 'asks');
  assert.equal(unheard.answers().length, 1);
});

// -- a list of choices -------------------------------------------------------------------------------------

test('a list of choices takes no key in its first moment and none that is held: the Enter that ran its command picks nothing', async () => {
  const pane = await boxed({ fixture: 'tools.jsonl', until: Infinity });
  const open = () => pane.v.sheet?.what ?? null;
  pane.v.composer.input.text = '/color';
  await pane.enter(); // and it stays down
  assert.equal(open(), 'choice');
  pane.cx.elapse(650);
  await pane.repeats(40, () => pane.key('enter', 'sheet'));
  assert.equal(open(), 'choice', 'the held Enter picked nothing');
  assert.deepEqual(pane.far.sent(), []);
  pane.up('enter');
  pane.cx.elapse(200);
  await pane.key('enter', 'sheet');
  assert.equal(open(), null);
  assert.deepEqual(pane.far.sent(), ['user /color default']);

  // Its first moment: a digit on its way picks nothing; then it does.
  const fresh = await boxed({ fixture: 'tools.jsonl', until: Infinity });
  fresh.v.composer.input.text = '/color';
  await fresh.enter();
  fresh.up('enter');
  fresh.cx.elapse(300);
  await fresh.key('2', 'sheet');
  assert.equal(fresh.v.sheet?.what, 'choice');
  assert.deepEqual(fresh.far.sent(), []);
  // What the kit calls held is no pick at any time.
  fresh.cx.elapse(1000);
  await fresh.key('2', 'sheet', { is_held: true });
  await fresh.key('enter', 'sheet', { is_held: true });
  assert.equal(fresh.v.sheet?.what, 'choice');
  await fresh.key('2', 'sheet');
  assert.equal(fresh.v.sheet, null);
  assert.equal(fresh.far.sent().length, 1);
  assert.match(fresh.far.sent()[0], /^user \/color \w+$/);
  // The arrows move at once: they pick nothing.
  const walked = await boxed({ fixture: 'tools.jsonl', until: Infinity });
  walked.v.composer.input.text = '/color';
  await walked.enter();
  await walked.key('down', 'sheet');
  assert.equal(walked.v.sheet.pick, 1);
});

test('the Enter that opened the list of earlier conversations, still down, resumes none', async () => {
  const sessions = [
    { id: 'older-one', mtime: 1700000000, title: 'the older one', cwd: '/w' },
    { id: 'older-two', mtime: 1690000000, title: 'another', cwd: '/w' },
  ];
  const pane = await boxed({
    fixture: 'tools.jsonl',
    until: Infinity,
    bridge: { sessions: { cwd: '/w', sessions } },
  });
  pane.v.composer.input.text = '/resume';
  await pane.enter();
  assert.equal(pane.v.sheet?.what, 'resume');
  assert.equal(pane.v.sheet.sessions?.length, 2, 'the list is there');
  pane.cx.elapse(650);
  await pane.repeats(40, () => pane.key('enter', 'sheet'));
  assert.deepEqual(pane.far.sent(), [], 'no conversation was resumed');
  pane.up('enter');
  pane.cx.elapse(200);
  await pane.key('enter', 'sheet');
  assert.equal(pane.far.sent().length, 1);
  assert.match(pane.far.sent()[0], /^restart .*"resume":"older-one"/);
});
