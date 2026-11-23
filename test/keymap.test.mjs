// tools/test.sh node test/keymap.test.mjs
// The mod's keys after the app built its keymap anew (keys.json changed): seen live on
// 0.1.17, Tab, ↑ and Esc in the box did nothing from then on. Every set is bound through
// keymap.js, and bound again when the app's own keys are others than at the last look.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { bound, keysForgotten, keysLooked } = await import('../mod/keymap.js');

const app = () => {
  const cx = { asked: [], bind_keys: list => cx.asked.push(list.map(k => k.keystroke)) };
  return cx;
};
const KEY = (keys, action) => ({ keys, action, section: 'global' });

test('a set is bound once in a run of the module, whoever asks', () => {
  keysForgotten();
  globalThis.__keys = [KEY('cmd-d', 'pane.split:right')];
  const cx = app();
  const box = cx => cx.bind_keys([{ keystroke: 'tab' }, { keystroke: 'up' }]);
  bound(cx, 'box', box);
  bound(cx, 'box', box);
  bound(cx, 'find', cx => cx.bind_keys([{ keystroke: 'enter' }]));
  assert.deepEqual(cx.asked, [['tab', 'up'], ['enter']]);
  // The app's keys as they were: nothing is bound again, at any look.
  assert.equal(keysLooked(cx), false);
  assert.equal(keysLooked(cx), false);
  assert.equal(cx.asked.length, 2);
});

test('the app\'s keys changed: every set is bound again, once, and not at the looks after', () => {
  keysForgotten();
  globalThis.__keys = [KEY('cmd-d', 'pane.split:right')];
  const cx = app();
  bound(cx, 'box', cx => cx.bind_keys([{ keystroke: 'tab' }]));
  bound(cx, 'places', cx => cx.bind_keys([{ keystroke: 'shift-tab' }]));
  // (A set that reads the app's keys binds what they are now.)
  bound(cx, 'agent', cx => cx.bind_keys(globalThis.__keys.map(k => ({ keystroke: k.keys }))));
  cx.asked.length = 0;
  globalThis.__keys = [...globalThis.__keys, KEY('cmd-alt-j', 'pane.split')];
  assert.equal(keysLooked(cx), true);
  assert.deepEqual(cx.asked, [['tab'], ['shift-tab'], ['cmd-d', 'cmd-alt-j']]);
  assert.equal(keysLooked(cx), false);
  assert.equal(cx.asked.length, 3);
  // A row taken out again is a change too.
  globalThis.__keys = globalThis.__keys.slice(0, 1);
  assert.equal(keysLooked(cx), true);
  assert.equal(cx.asked.length, 6);
});

test('with nothing bound yet a look binds nothing, and the keys of that moment are the ones to compare with', () => {
  keysForgotten();
  globalThis.__keys = [KEY('cmd-d', 'pane.split:right')];
  const cx = app();
  assert.equal(keysLooked(cx), false);
  globalThis.__keys = [KEY('cmd-e', 'pane.split:right')];
  bound(cx, 'box', cx => cx.bind_keys([{ keystroke: 'tab' }]));
  assert.equal(keysLooked(cx), false);
  assert.deepEqual(cx.asked, [['tab']]);
});

test('the four sets of the mod are bound through it: no module keeps a flag of its own', async () => {
  const fs = await import('node:fs');
  for (const file of ['composer.js', 'findbar.js', 'keyboard.js', 'agentkeys.js']) {
    const text = fs.readFileSync(new URL(`../mod/${file}`, import.meta.url), 'utf8');
    assert.equal(/keysBound/.test(text), false, file);
    assert.match(text, /\bbound\(cx, '/, file);
  }
  const main = fs.readFileSync(new URL('../mod/main.js', import.meta.url), 'utf8');
  assert.match(main, /keysLooked\(cx\)/);
});
