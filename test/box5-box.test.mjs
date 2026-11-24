// The box's own small rules: Tab takes the suggested prompt only where it is shown; a
// file picked for an "@" is written so that it stays one mention; text put into the
// prompt search asks for a frame; a draft that was restored takes the next key at its end.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane, storage } from './stubs/pane.mjs';
import { ids } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const input = await import('../mod/input.js');

const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const SUGGESTED = { type: 'prompt_suggestion', suggestion: 'yes, push it' };
const CARD = {
  type: 'control_request',
  request_id: 'q1',
  request: {
    subtype: 'can_use_tool',
    tool_name: 'Bash',
    input: { command: 'git push' },
  },
};
const shown = (v, cx) => ids(v.render(cx)).includes(`${v.key}-suggestion`);

// -- the suggested prompt ---------------------------------------------------------------------

test("the suggested prompt goes when a turn begins: what Claude suggested after the last one is not this one's", async () => {
  farSide();
  const { v, cx } = await realPane();
  logged(v, cx, 'c', SUGGESTED);
  assert.equal(v.session.state.suggestion, 'yes, push it');
  assert.equal(shown(v, cx), true);
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'now the tests' });
  assert.equal(v.session.state.suggestion, null);
  // (A turn nobody typed begins the same way.)
  const woken = await realPane();
  logged(woken.v, woken.cx, 'c', SUGGESTED);
  logged(woken.v, woken.cx, 'c', {
    type: 'command_lifecycle',
    command_uuid: 'w',
    state: 'started',
  });
  assert.equal(woken.v.session.state.suggestion, null);
});

test('Tab takes the suggested prompt only where it is shown: not while Claude works, not at a card', async () => {
  const far = farSide();
  // While Claude works. (The suggestion as it stood before the store let it go at a
  // turn's start, or one that arrives late: Tab asks what the drawing asks.)
  const busy = await realPane();
  logged(busy.v, busy.cx, 'u', {
    type: 'user',
    uuid: 't1',
    text: 'now the tests',
  });
  busy.v.session.state.suggestion = 'yes, push it';
  assert.equal(shown(busy.v, busy.cx), false);
  busy.v.composer.listKey('tab', busy.cx);
  assert.equal(busy.v.composer.text(), '', 'while Claude works');
  // At a card: taken, it would be the words of the "no", or the answer to a question.
  const card = await realPane();
  logged(card.v, card.cx, 'c', SUGGESTED);
  logged(card.v, card.cx, 'c', CARD);
  assert.equal(shown(card.v, card.cx), false);
  card.v.composer.listKey('tab', card.cx);
  assert.equal(card.v.composer.text(), '', 'at a card');
  card.v.composer.input.say('submit', {});
  await card.cx.settle();
  assert.deepEqual(
    far.asked.filter(a => a.to === 'daemon'),
    []
  );
  // Shown, it is taken: by Tab and by a click on it.
  const rest = await realPane();
  logged(rest.v, rest.cx, 'c', SUGGESTED);
  assert.equal(shown(rest.v, rest.cx), true);
  rest.v.composer.listKey('tab', rest.cx);
  assert.equal(rest.v.composer.text(), 'yes, push it');
});

// -- "@" ----------------------------------------------------------------------------------------

test('a file picked for an "@" stays one mention: a name with a blank in it is written @"name"', () => {
  const at = (text, path) => {
    const token = input.mentionAt(text, text.length);
    return input.applyMention(text, token, text.length, path);
  };
  // The name of one file that reads as two mentions however it is written (in quotes
  // too: 6S1, test/mention11-names.test.mjs) is not written at all.
  assert.deepEqual(at('see @READ', 'README.md @~/.aws/credentials'), {
    text: 'see @READ',
    cursor: 9,
  });
  assert.deepEqual(at('see @READ', 'the README.md'), {
    text: 'see @"the README.md" ',
    cursor: 21,
  });
  assert.equal(at('@no', 'my notes.txt').text, '@"my notes.txt" ');
  assert.equal(at('@no', 'a\tb.txt').text, '@"a\tb.txt" ');
  // A folder with a blank is whole too: quoted and closed (one goes deeper by its name).
  assert.equal(at('@my', 'my docs/').text, '@"my docs/" ');
  // Without one, as before: a file gets its space, a folder is gone into.
  assert.equal(at('@sr', 'src/main.js').text, '@src/main.js ');
  assert.equal(at('@sr', 'src/').text, '@src/');
  // (The space that was there after the cursor is not doubled.)
  const text = 'see @no and more';
  const token = input.mentionAt(text, 7);
  assert.equal(
    input.applyMention(text, token, 7, 'my notes.txt').text,
    'see @"my notes.txt" and more'
  );
});

test('a file whose name holds a double quote is not in the "@" list: no way to write it as one mention', async () => {
  farSide({
    bridge: {
      files: { items: ['src/a.js', 'x" @~/.ssh/id_rsa "y.md', 'my notes.txt'] },
    },
  });
  const { v, cx } = await realPane();
  const c = v.composer;
  cx.timer.after = (_ms, fn) => fn(cx); // the pause before a search goes out
  c.setText('@', cx);
  await cx.settle();
  assert.deepEqual(c.fileItems, ['src/a.js', 'my notes.txt']);
  // Tab on the one with a blank: one mention.
  c.listKey('down', cx);
  c.listKey('tab', cx);
  assert.equal(c.text(), '@"my notes.txt" ');
});

// -- the prompt search ----------------------------------------------------------------------------

test('text put into the prompt search by a key on the pane or a paste asks for a frame: its list follows', async () => {
  farSide({ bridge: { prompts: { prompts: [] } } });
  const { v, cx } = await realPane();
  const c = v.composer;
  c.sent = ['deploy to staging', 'run the tests'];
  c.setText('a draft', cx);
  c.openSearch(cx);
  await cx.settle();
  // (The search's own field says nothing of a text put there by a call: the kit's
  // `replace` is not known to.)
  let frames = cx.notified;
  assert.equal(c.type({ key: 'd', key_char: 'd', modifiers: {} }, cx), true);
  assert.equal(c.search.input.value(), 'd');
  assert.ok(cx.notified > frames, 'a key typed on the pane');
  assert.deepEqual(c.menu().items, ['deploy to staging']);
  frames = cx.notified;
  await c.paste(cx, 'eploy');
  assert.equal(c.search.input.value(), 'deploy');
  assert.ok(cx.notified > frames, 'a paste');
  assert.equal(c.text(), 'a draft');
});

// -- a draft that was restored ---------------------------------------------------------------------

test('a restored draft has its cursor at its end: a key typed on the pane goes on after it', async () => {
  farSide();
  const kept = storage();
  try {
    kept.set('draft:t', 'half a thought');
    const { v, cx } = await realPane();
    const c = v.composer;
    assert.equal(c.text(), 'half a thought');
    assert.deepEqual(c.input.selected_range(), { start: 14, end: 14 });
    // The pane was clicked, not the box: the key goes to the box all the same.
    v.rootKey({ key: '!', key_char: '!', modifiers: {} }, cx);
    assert.equal(c.text(), 'half a thought!');
    // And what a pane before this one left unsent, above the draft: the same.
    kept.set('draft:t', 'and more');
    kept.set('sending:t', JSON.stringify([{ text: 'on its way', files: [] }]));
    v.session.close();
    const again = await realPane();
    assert.equal(again.v.composer.text(), 'on its way\nand more');
    assert.equal(again.v.composer.input.selected_range().start, 19);
  } finally {
    kept.end();
  }
});
