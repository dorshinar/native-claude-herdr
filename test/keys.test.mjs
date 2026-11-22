// The pane's keys are one table (commands.js KEYS). What the box binds, what the pane takes
// when the keyboard is on it, and the rows /help draws are read from it: here each of the
// three is compared with the table itself.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, realPane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { KEYS, keyAt, keyRows, keysOn, spelled } =
  await import('../mod/commands.js');
const { boxBindings } = await import('../mod/composer.js');
const { sheetView } = await import('../mod/sheet.js');

// The first pane of a run binds the box's keys: what it gave the kit is kept here.
farSide();
const bound = [];
{
  const cx = context();
  cx.bind_keys = keys => bound.push(...keys);
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: 'first', cwd: '/w', machine: null }, cx);
}

const CONTEXT = {
  box: 'MyClaudeBox > Input',
  list: 'MyClaudeList > Input',
  bang: 'MyClaudeBang > Input',
};
// The table's keys of the box and its list on a platform, as bindings: read from KEYS
// directly, not through what the box uses.
const tabled = platform =>
  KEYS.flatMap(row => row.keys).flatMap(k => {
    const keystroke =
      typeof k.key === 'string'
        ? k.key
        : platform === 'macos'
          ? k.key.mac
          : k.key.other;
    return (k.on ?? [])
      .filter(place => keystroke && CONTEXT[place])
      .map(place => `${keystroke} ${CONTEXT[place]} my_claude_${k.name}`);
  });
const said = keys => keys.map(k => `${k.keystroke} ${k.context} ${k.action}`);

test('every key the box binds is in the table, and every key the table has for the box is bound', () => {
  assert.ok(bound.length > 10, 'the pane bound its keys');
  // (What it binds for the pane itself and for a card: cards5-bound.test.mjs.)
  const boxes = bound.filter(k => Object.values(CONTEXT).includes(k.context));
  assert.deepEqual(said(boxes).sort(), tabled('linux').sort());
  for (const platform of ['macos', 'linux'])
    assert.deepEqual(
      said(boxBindings(platform)).sort(),
      tabled(platform).sort(),
      platform
    );
});

test('a Mac binds Cmd where Linux binds Ctrl, and pastes itself', () => {
  const mac = said(boxBindings('macos'));
  const linux = said(boxBindings('linux'));
  assert.ok(mac.includes('cmd-f MyClaudeBox > Input my_claude_find'));
  assert.ok(linux.includes('ctrl-f MyClaudeBox > Input my_claude_find'));
  assert.ok(
    !mac.some(k => k.startsWith('ctrl-f ')) &&
      !linux.some(k => k.startsWith('cmd-f '))
  );
  // Cmd+V, and Ctrl+V as Claude Code has it on a Mac; elsewhere the text field pastes.
  assert.deepEqual(mac.filter(k => k.endsWith('my_claude_paste')).sort(), [
    'cmd-v MyClaudeBox > Input my_claude_paste',
    'ctrl-v MyClaudeBox > Input my_claude_paste',
  ]);
  assert.deepEqual(
    linux.filter(k => k.endsWith('my_claude_paste')),
    []
  );
  // (The find bar reads the same table for its own field: findbar.test.mjs.)
});

test('each key bound in the box does something there: its action is on the element of its context', async () => {
  farSide();
  for (const platform of ['linux', 'macos']) {
    globalThis.__window = { platform };
    const { v } = await realPane();
    const drawn = elements(v.composer.render(v.t));
    const at = id =>
      drawn.find(el =>
        el.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-${id}`)
      );
    const of = (el, name) =>
      el.calls.filter(([n]) => n === name).map(([, a]) => a[0]);
    const places = {
      'MyClaudeBox > Input': at('field'),
      'MyClaudeList > Input': at('field-list'),
      'MyClaudeBang > Input': at('field-bang'),
    };
    // (An empty box walks the earlier prompts: its list's keys are on.)
    assert.deepEqual(of(places['MyClaudeBox > Input'], 'key_context'), [
      'MyClaudeBox',
    ]);
    assert.deepEqual(of(places['MyClaudeList > Input'], 'key_context'), [
      'MyClaudeList',
    ]);
    // (No shell line: its Backspace is bound nowhere. bang25-box.test.mjs has the rest.)
    assert.deepEqual(of(places['MyClaudeBang > Input'], 'key_context'), []);
    const wanted = boxBindings(platform);
    for (const [context, el] of Object.entries(places))
      assert.deepEqual(
        of(el, 'on_action').sort(),
        [
          ...new Set(
            wanted.filter(k => k.context === context).map(k => k.action)
          ),
        ].sort(),
        `${platform} ${context}`
      );
  }
  globalThis.__window = undefined;
});

test('a key pressed on the pane itself does what the table says, and no other chord does', async () => {
  farSide();
  const { v, cx } = await realPane();
  const did = [];
  v.scrollKey = what => did.push(`scroll ${what}`);
  v.toggleDetails = () => did.push('details');
  v.escape = () => did.push('escape');
  const press = (key, modifiers = {}, more = {}) => {
    did.length = 0;
    v.rootKey({ key, modifiers, ...more }, cx);
    return did.join();
  };
  assert.equal(press('pageup'), 'scroll prev');
  assert.equal(press('pagedown'), 'scroll next');
  assert.equal(press('pageup', { shift: true }), 'scroll top');
  assert.equal(press('pagedown', { shift: true }), 'scroll bottom');
  assert.equal(press('home'), 'scroll top');
  assert.equal(press('end'), 'scroll bottom');
  assert.equal(press('end', { shift: true }), 'scroll bottom');
  assert.equal(press('o', { control: true }), 'details');
  assert.equal(press('escape'), 'escape');
  // A chord with a modifier more is another key: not the pane's.
  assert.equal(press('o', { control: true, alt: true }), '');
  assert.equal(press('pageup', { control: true }), '');
  assert.equal(press('o'), '');
  // Under a sheet only Esc is the pane's.
  v.sheet = { what: 'help' };
  assert.equal(press('pageup'), '');
  assert.equal(press('escape'), 'escape');
  v.sheet = null;
  // The find bar opens by its key, as that platform spells it.
  assert.equal(v.find ?? null, null);
  v.rootKey({ key: 'f', modifiers: { platform: true } }, cx);
  assert.equal(v.find ?? null, null, 'Cmd+F is not the key on Linux');
  v.rootKey({ key: 'f', modifiers: { control: true } }, cx);
  assert.ok(v.find, 'Ctrl+F opened the bar');
  // Every key the table gives the pane is found by its own chord.
  for (const platform of ['linux', 'macos'])
    for (const k of keysOn('pane', platform)) {
      const parts = k.keystroke.split('-');
      const key = parts.pop();
      const modifiers = {
        control: parts.includes('ctrl'),
        alt: parts.includes('alt'),
        shift: parts.includes('shift'),
        platform: parts.includes('cmd'),
      };
      assert.equal(
        keyAt('pane', { key, modifiers }, platform),
        k,
        `${platform} ${k.keystroke}`
      );
    }
});

// The rows of a markdown table after its two heading lines: [[keys, does]].
const rowsOf = lines =>
  lines
    .slice(2)
    .map(line => line.replace(/^\| /, '').replace(/ \|$/, '').split(' | '));

test("/help's rows of keys are the table's", async () => {
  farSide();
  const { v, cx } = await realPane();
  await v.runLocal('help', '', cx);
  const help = texts(sheetView(v, theme)).find(text =>
    text.startsWith('| Key | Does |')
  );
  const drawn = rowsOf(help.split('\n\n')[0].split('\n'));
  assert.equal(drawn.length, KEYS.length);
  KEYS.forEach((row, index) => {
    const [keys, does] = drawn[index];
    assert.equal(does, row.help, `row ${index}`);
    if (row.label) assert.equal(keys, row.label);
    // A row names each of its keys: spelled out, or (a label written by hand) at least
    // by the key itself, there or in its words.
    for (const k of row.keys) {
      const whole = spelled(k.key);
      const bare = spelled(
        (typeof k.key === 'string' ? k.key : (k.key.mac ?? k.key.other))
          .split('-')
          .pop()
      );
      assert.ok(
        row.label ? `${keys} ${does}`.includes(bare) : keys.includes(whole),
        `${whole} in row ${index}`
      );
    }
  });
  assert.deepEqual(drawn, keyRows());
});

test('keys are spelled as a person reads them', () => {
  assert.equal(spelled('shift-tab'), 'Shift+Tab');
  assert.equal(spelled('escape'), 'Esc');
  assert.equal(spelled('ctrl-o'), 'Ctrl+O');
  assert.equal(spelled('shift-pageup'), 'Shift+PgUp');
  assert.equal(
    spelled({ mac: 'cmd-f', other: 'ctrl-f' }),
    'Cmd+F (Ctrl+F on Linux)'
  );
  assert.equal(spelled({ mac: 'cmd-v' }), 'Cmd+V');
});

test("MORNING.md's table of keys is the one /help draws", () => {
  const lines = fs
    .readFileSync(new URL('../MORNING.md', import.meta.url), 'utf8')
    .split('\n');
  const from = lines.indexOf('| Key | Does |');
  assert.ok(from >= 0, 'MORNING.md has a table of keys');
  const until = lines.findIndex(
    (line, index) => index > from && !line.startsWith('|')
  );
  assert.deepEqual(rowsOf(lines.slice(from, until)), keyRows());
});

test("Ctrl+J is the box's own line break, by the name its action has in the table", async () => {
  farSide();
  const { v, cx } = await realPane();
  v.composer.input.set_value('one');
  keysOn('box', 'linux')
    .find(k => k.keystroke === 'ctrl-j')
    .run(v, cx);
  assert.equal(v.composer.text(), 'one\n');
});
