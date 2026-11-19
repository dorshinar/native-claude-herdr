// The find bar reads the pane's one table of keys (commands.js KEYS) for what it binds in
// its field and what each key does there, and says its count with the pane's own words
// for a number of things. A file named in a message is named by its last part the same
// way where it is drawn and where a find reads it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { field, holdClock, realPane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

const { KEYS } = await import('../mod/commands.js');
const { findBar, findBindings } = await import('../mod/findbar.js');
const { rowTexts } = await import('../mod/rowparts.js');
const { apply, createState } = await import('../mod/store.js');
const { userBubble } = await import('../mod/transcript.js');

holdClock();

const CONTEXT = 'MyClaudeFind > Input';
// The table's keys of the bar on a platform, as bindings: read from KEYS itself.
const tabled = platform =>
  KEYS.flatMap(row => row.keys).flatMap(k => {
    const keystroke =
      typeof k.key === 'string'
        ? k.key
        : platform === 'macos'
          ? k.key.mac
          : k.key.other;
    return keystroke && k.on?.includes('find')
      ? [`${keystroke} ${CONTEXT} my_claude_${k.name}`]
      : [];
  });
const said = keys => keys.map(k => `${k.keystroke} ${k.context} ${k.action}`);

// A pane with the bar open on `query`, counted and marked (the view has not moved yet).
async function finding(query, platform = 'linux') {
  farSide();
  globalThis.__window = { platform };
  const { v, cx } = await realPane({ fixture: 'tools.jsonl' });
  const bound = [];
  cx.bind_keys = keys => bound.push(...keys);
  v.findInput = field(query);
  await v.command('find', cx);
  cx.elapse(50);
  // The bar's field: the element its keys are bound on.
  const at = () =>
    elements(findBar(v, theme)).find(el =>
      el.calls.some(
        ([name, args]) => name === 'id' && args[0] === `${v.key}-find-field`
      )
    );
  const actions = () =>
    Object.fromEntries(
      at()
        .calls.filter(([name]) => name === 'on_action')
        .map(([, args]) => args)
    );
  return { v, cx, bound, at, actions, label: () => texts(findBar(v, theme)) };
}

test('the bar binds the keys the table has for it, and nothing else', async () => {
  // (The first bar opened in this file: the keys are bound once for the app.)
  const pane = await finding('def');
  assert.deepEqual(said(pane.bound).sort(), tabled('linux').sort());
  assert.deepEqual(said(pane.bound).sort(), [
    `ctrl-f ${CONTEXT} my_claude_find`,
    `down ${CONTEXT} my_claude_find_next`,
    `enter ${CONTEXT} my_claude_find_next`,
    `escape ${CONTEXT} my_claude_find_close`,
    `shift-enter ${CONTEXT} my_claude_find_prev`,
    `up ${CONTEXT} my_claude_find_prev`,
  ]);
  for (const platform of ['macos', 'linux'])
    assert.deepEqual(
      said(findBindings(platform)).sort(),
      tabled(platform).sort(),
      platform
    );
  // A Mac opens the bar with Cmd, and so does the bar's own field.
  assert.ok(
    said(findBindings('macos')).includes(`cmd-f ${CONTEXT} my_claude_find`)
  );
  assert.equal(
    said(findBindings('macos')).some(k => k.startsWith('ctrl-f ')),
    false
  );
  globalThis.__window = undefined;
});

test("each key bound in the bar's field does there what the table says", async () => {
  const pane = await finding('def');
  const { v, cx } = pane;
  assert.deepEqual(
    pane
      .at()
      .calls.filter(([name]) => name === 'key_context')
      .map(([, args]) => args[0]),
    ['MyClaudeFind']
  );
  assert.deepEqual(
    Object.keys(pane.actions()).sort(),
    [...new Set(findBindings('linux').map(k => k.action))].sort()
  );
  const total = v.find.stops.length;
  assert.ok(total > 2, `${total} places hold "def"`);
  const run = name => {
    pane.actions()[name]({}, cx);
    cx.elapse(50);
  };
  // Enter and ↓: the next place; Shift+Enter and ↑: the one before.
  run('my_claude_find_next');
  const first = v.find.at;
  assert.ok(v.find.now, 'stands on a place');
  run('my_claude_find_next');
  assert.equal(v.find.at, (first + 1) % total);
  run('my_claude_find_prev');
  assert.equal(v.find.at, first);
  // The key that opened the bar goes back to its field, with what was typed selected.
  let selected = null;
  v.findInput.set_selected_range = range => (selected = range);
  v.findInput.focused = false;
  run('my_claude_find');
  assert.deepEqual(selected, { start: 0, end: 3 });
  assert.equal(v.findInput.focused, true);
  assert.ok(v.find, 'the bar is still open');
  // Esc closes it.
  run('my_claude_find_close');
  assert.equal(v.find, null);
  globalThis.__window = undefined;
});

test('the bar says how many places hold the text: "1 match", "2 matches"', async () => {
  const counted = async query => {
    const pane = await finding(query);
    return { n: pane.v.find.stops.length, label: pane.label() };
  };
  const one = await counted('Sababa');
  assert.equal(one.n, 1);
  assert.ok(one.label.includes('1 match'), one.label.join(' | '));
  const many = await counted('def');
  assert.ok(many.n > 1);
  assert.ok(many.label.includes(`${many.n} matches`), many.label.join(' | '));
  const none = await counted('no such words anywhere');
  assert.ok(none.label.includes('No matches'));
  globalThis.__window = undefined;
});

test('a file named in a message is named by its last part, a folder too, drawn and found alike', async () => {
  const state = createState();
  apply(state, {
    s: 1,
    t: 1,
    k: 'u',
    d: {
      type: 'user',
      uuid: 'u1',
      text: 'look at these',
      images: [],
      files: ['/w/src/a.js', '/w/notes/'],
    },
  });
  const row = state.items.find(item => item.kind === 'user');
  assert.deepEqual(row.files, ['/w/src/a.js', '/w/notes/']);
  farSide();
  const { v } = await realPane();
  const drawn = texts(userBubble(v, row));
  assert.ok(drawn.includes('a.js'));
  assert.ok(drawn.includes('notes'), drawn.join(' | '));
  const read = rowTexts(row, { key: v.key }).texts.find(
    text => text.name === 'file'
  );
  assert.equal(read.text, 'a.js\nnotes');
});
