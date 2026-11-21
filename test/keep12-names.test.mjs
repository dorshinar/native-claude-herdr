// tools/test.sh node test/keep12-names.test.mjs
// 7S4: a row picked from the "/" list was read again as typed text: a command of Claude
// Code's own list whose name holds a blank ("mode bypass") became "/mode bypass", the
// pane's own command with an argument, carried out with no question. Such a name is not
// listed.
// 7S5, 6S5: a file's name as a mention (input.js `mention`). A bare name with a ":" is
// also a resource of an MCP server to Claude Code ("server:uri"): it goes in quotation
// marks. A name that ends in " (agent)" is an agent to Claude Code in every form, so it
// has none. A folder of the repository named "~" is written from the folder itself:
// "@~/…" is the home folder to Claude Code.
// (The tests' stand-in of Claude Code's scan, stubs/mentions.mjs, knows files only:
// nothing of resources or agents. It says here that each written form is still read as
// the one file.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { attached, fileOf } from './stubs/mentions.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

await import('../mod/main.js');
const { agentMention, applyMention, mention, unnamed } = await import('../mod/input.js');

holdClock();

const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.changed(cx);
};
// What the "@" list writes for a name picked while "look at @" is in the box.
const picked = (name, after = '') =>
  applyMention(`look at @${after}`, { start: 8, query: '' }, 9, name).text;
const read = text => attached(text).map(fileOf);

test('7S4 a command of Claude Code whose name holds a blank is not in the "/" list, and Enter on "/mode" runs nothing of it', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  v.session.state.commands = [
    { name: 'mode bypass', description: 'Explain the permission modes' },
    { name: 'cd /', description: 'x' },
    { name: 'add-dir\t/etc', description: 'x' },
    { name: 'review', description: 'Review a pull request' },
  ];
  assert.deepEqual(
    c
      .commands()
      .filter(row => row.source !== 'pane')
      .map(row => row.name),
    ['review']
  );
  const ran = [];
  const run = v.runLocal.bind(v);
  v.runLocal = (name, args, ...rest) => {
    ran.push([name, args]);
    return run(name, args, ...rest);
  };
  types(v, cx, '/mode');
  const names = c.menu().items.map(row => row.name);
  assert.equal(names.includes('mode bypass'), false);
  // Every row of that list, picked and sent: none of them is "mode" with the word "bypass".
  for (let row = 0; row < names.length; row += 1) {
    types(v, cx, '/mode');
    for (let down = 0; down < row; down += 1) c.listKey('down', cx);
    await c.submit(cx, { person: true });
    await cx.settle();
  }
  assert.equal(
    ran.some(([name, args]) => name === 'mode' && /bypass/.test(args)),
    false
  );
  assert.equal(
    far.asked.some(
      a =>
        a.request?.subtype === 'set_permission_mode' &&
        a.request.mode === 'bypassPermissions'
    ),
    false
  );
});

test('7S5 a name with a ":" is written in quotation marks, and is still the one file', () => {
  assert.equal(mention('notion:page-1'), '@"notion:page-1"');
  assert.equal(mention('docs/c:drive/a.txt'), '@"docs/c:drive/a.txt"');
  assert.equal(mention('src/main.js'), '@src/main.js', 'any other as before');
  for (const name of ['notion:page-1', 'docs/c:drive/a.txt', 'a:b/']) {
    for (const after of ['', ' and more'])
      assert.deepEqual(
        read(picked(name, after)),
        [name],
        JSON.stringify(picked(name, after))
      );
  }
  // One of the session's agents is named bare, as Claude Code reads an agent: a plugin's
  // has a ":" in its name. (Its own function since oracle14: a file whose name begins
  // with "agent-" is no agent, and goes in quotation marks.)
  assert.equal(agentMention('frontend-skills:fixer'), '@agent-frontend-skills:fixer');
  assert.equal(
    mention('agent-frontend-skills:fixer'),
    '@"agent-frontend-skills:fixer"'
  );
});

test('6S5 a name that ends in " (agent)" has no form: Claude Code reads an agent, and no file', () => {
  for (const name of ['notes (agent)', 'docs/review (agent)']) {
    assert.equal(unnamed(name), 'a name that ends in " (agent)"');
    assert.equal(mention(name), null);
    assert.equal(picked(name), 'look at @', 'the box stays as it was');
  }
  // (Only at the name's end, as Claude Code writes its agents.)
  assert.equal(unnamed('notes (agent).md'), null);
  assert.equal(unnamed('review (agent)/'), null);
  assert.equal(unnamed('notes(agent)'), null);
});

test('6S5 the "@" list leaves such a file out and says why', async t => {
  farSide({ bridge: { files: { items: ['src/a.js', 'notes (agent)'] } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  const after = cx.timer.after;
  cx.timer.after = (_ms, fn) => fn(cx);
  c.setText('@', cx);
  await cx.settle();
  cx.timer.after = after;
  assert.deepEqual(c.fileItems, ['src/a.js']);
  assert.ok(
    texts(v.render(cx)).some(text =>
      text.includes('1 not listed: it has a name that ends in " (agent)"')
    )
  );
});

test('6S5 a folder of the repository named "~" is written from the folder itself, not as home', () => {
  assert.equal(mention('~/notes.md'), '@./~/notes.md');
  assert.equal(mention('~/'), '@"./~/"'); // (bare, a name is read up to its last letter)
  assert.equal(mention('~/my notes.md'), '@"./~/my notes.md"');
  assert.equal(mention('~'), '@"./~"');
  // (A "~" further in, or at the start of a longer word, is a name's own.)
  assert.equal(mention('a/~/b.txt'), '@a/~/b.txt');
  assert.equal(mention('~backup.txt'), '@~backup.txt');
  assert.deepEqual(read(picked('~/notes.md')), ['./~/notes.md']);
});
