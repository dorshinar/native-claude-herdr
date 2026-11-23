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

// -- a write of keys.json that changes nothing (19H1) -----------------------------------------

const { keysWatched } = await import('../mod/keymap.js');

// The app's folder as a pane watches it: each call waits for what a test hands over.
function folder() {
  const waits = [];
  globalThis.__watchFolder = path => new Promise((resolve, reject) => waits.push({ path, resolve, reject }));
  return waits;
}
const clock = cx => {
  cx.timers = [];
  cx.timer = { after: (ms, fn) => cx.timers.push({ ms, fn }) };
  return cx;
};
const turn = () => new Promise(resolve => setImmediate(resolve));

test('19H1: a write of keys.json binds every set again, at once and a moment later, whatever the file says (a blank, the same bytes, a touch: the app\'s keys read the same)', async () => {
  keysForgotten();
  globalThis.__keys = [KEY('cmd-d', 'pane.split:right')];
  globalThis.__appHome = '/app';
  const waits = folder();
  const cx = clock(app());
  bound(cx, 'box', cx => cx.bind_keys([{ keystroke: 'tab' }]));
  bound(cx, 'places', cx => cx.bind_keys([{ keystroke: 'shift-tab' }]));
  cx.asked.length = 0;
  const watch = keysWatched(cx);
  await turn();
  assert.deepEqual(waits.map(w => w.path), ['/app']);
  // Another file of the app's folder: nothing is bound.
  waits.shift().resolve(['/app/data/my-claude/kept/draft-p1', '/app/shared.json']);
  await turn();
  assert.deepEqual(cx.asked, []);
  // keys.json, with the app's keys as they were.
  waits.shift().resolve(['/app/keys.json']);
  await turn();
  assert.deepEqual(cx.asked, [['tab'], ['shift-tab']]);
  assert.equal(keysLooked(cx), false, 'the look by the keys themselves sees no change');
  // …and once more, should the app have built its keymap after the pane heard.
  assert.deepEqual(cx.timers.map(t => t.ms), [1200]);
  cx.timers.shift().fn(cx);
  assert.deepEqual(cx.asked, [['tab'], ['shift-tab'], ['tab'], ['shift-tab']]);
  // The folder itself among the paths (more changed than was told): bound again too.
  cx.asked.length = 0;
  await new Promise(resolve => setTimeout(resolve, 210));
  waits.shift().resolve(['/app']);
  await turn();
  assert.deepEqual(cx.asked, [['tab'], ['shift-tab']]);
  // 20H6: the watch let go with no write told: asked for again half a minute later,
  // not given up (a later write found no pane watching).
  cx.timers.length = 0;
  waits.shift().resolve([]);
  await turn();
  assert.deepEqual([waits.length, cx.timers.map(t => t.ms)], [0, [30000]]);
  cx.timers.shift().fn();
  await turn();
  assert.equal(waits.length, 1);
  // The folder named with a slash at its end is the folder.
  cx.asked.length = 0;
  await new Promise(resolve => setTimeout(resolve, 210));
  waits.shift().resolve(['/app/']);
  await turn();
  assert.deepEqual(cx.asked, [['tab'], ['shift-tab']]);
  assert.equal(typeof watch.then, 'function');
  delete globalThis.__watchFolder;
});

test('19H1: several panes hear one write: the sets are bound again once for all of them', async () => {
  keysForgotten();
  globalThis.__keys = [];
  const waits = folder();
  const cx = clock(app());
  bound(cx, 'box', cx => cx.bind_keys([{ keystroke: 'tab' }]));
  cx.asked.length = 0;
  keysWatched(cx);
  keysWatched(cx);
  keysWatched(cx);
  await turn();
  for (const wait of waits.splice(0)) wait.resolve(['/app/keys.json']);
  await turn();
  assert.deepEqual(cx.asked, [['tab']]);
  // 20H5: each pane waits for the later binding by a timer of its own (the one pane
  // that held it for all closed, and nobody bound again), and it is made once.
  assert.deepEqual(cx.timers.map(t => t.ms), [1200, 1200, 1200]);
  cx.asked.length = 0;
  const [closed, ...others] = cx.timers.splice(0);
  assert.equal(typeof closed.fn, 'function'); // (never fires: its pane closed)
  for (const timer of others) timer.fn(cx);
  assert.deepEqual(cx.asked, [['tab']]);
  delete globalThis.__watchFolder;
});

test('19H1: a watch the app refuses is asked for again half a minute later, not at once', async () => {
  keysForgotten();
  const waits = folder();
  const cx = clock(app());
  bound(cx, 'box', cx => cx.bind_keys([{ keystroke: 'tab' }]));
  const watch = keysWatched(cx);
  await turn();
  waits.shift().reject(new Error('too many folders'));
  await turn();
  assert.deepEqual([waits.length, cx.timers.map(t => t.ms)], [0, [30000]]);
  cx.timers.shift().fn();
  await turn();
  assert.equal(waits.length, 1);
  assert.equal(typeof watch.then, 'function');
  delete globalThis.__watchFolder;
});

test('19R: a set that throws does not keep the ones after it unbound, and the look comes again until all are bound', () => {
  keysForgotten();
  globalThis.__keys = [KEY('cmd-d', 'pane.split:right')];
  const cx = app();
  let throws = false;
  bound(cx, 'first', cx => {
    if (throws) throw new Error('a chord the kit spells another way');
    cx.bind_keys([{ keystroke: 'tab' }]);
  });
  bound(cx, 'second', cx => cx.bind_keys([{ keystroke: 'up' }]));
  cx.asked.length = 0;
  throws = true;
  globalThis.__keys = [KEY('cmd-e', 'pane.split:right')];
  assert.equal(keysLooked(cx), true);
  assert.deepEqual(cx.asked, [['up']]);
  // Not all bound: the next look tries again, and the one after it has nothing to do.
  throws = false;
  assert.equal(keysLooked(cx), true);
  assert.deepEqual(cx.asked, [['up'], ['tab'], ['up']]);
  assert.equal(keysLooked(cx), false);
});

test('19R: a set whose first binding threw is bound by whoever asks next', () => {
  keysForgotten();
  const cx = app();
  let throws = true;
  const box = cx => {
    if (throws) throw new Error('in a frame');
    cx.bind_keys([{ keystroke: 'tab' }]);
  };
  assert.throws(() => bound(cx, 'box', box));
  throws = false;
  bound(cx, 'box', box);
  bound(cx, 'box', box);
  assert.deepEqual(cx.asked, [['tab']]);
});
