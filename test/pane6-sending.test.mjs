// tools/test.sh node
// Whose a command is that the pane hands to Claude Code as typed (/rename, /color,
// /config, /mcp, /output-style, the effort level): the person's own when HE ran it
// (Enter in the box, the send button, a pick in the pane's own list or control), and
// nobody's when a command ran it. (What the mark does not change: while such a command
// waits behind a turn, the Send now of another message stops the turn. Claude Code takes
// only a person's plain messages into a running turn, no command, whoever sent it: seen
// live, "/rename" from the box waiting behind a ping.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { click, theme } from './stubs/tree.mjs';

const { keysOn } = await import('../mod/commands.js');
const { sheetKey } = await import('../mod/sheet.js');

holdClock();

const said = far =>
  far.asked
    .filter(a => a.to === 'daemon' && a.op === 'user')
    .map(cmd => [cmd.text, cmd.person]);

// The ways the person himself sends what is in the box.
const PRESSES = {
  'Enter in the box': async (v, cx) => {
    v.composer.input.say('submit', {});
    await cx.settle();
  },
  'the send button': async (v, cx) => {
    await click(v.composer.render(theme), `${v.key}-send`, cx);
    await cx.settle();
  },
  'Ctrl+Enter': async (v, cx) => {
    keysOn('box', 'linux')
      .find(k => k.keystroke === 'ctrl-enter')
      .run(v, cx);
    await cx.settle();
  },
};
const TYPED = [
  '/rename the box',
  '/color red',
  '/config theme=dark',
  '/mcp reconnect files',
  '/output-style terse',
];

test("who pressed: a command of the pane that Claude Code carries out goes as the person's own when he ran it from the box", async () => {
  for (const [how, press] of Object.entries(PRESSES)) {
    for (const text of TYPED) {
      const far = farSide();
      const { v, cx } = await realPane();
      v.composer.input.text = text;
      await press(v, cx);
      assert.deepEqual(said(far), [[text, true]], `${how}: ${text}`);
    }
  }
});

test("who pressed: a pick in the pane's own lists and controls is his press too", async () => {
  // The effort level under the box: a click on its row.
  {
    const far = farSide();
    const { v, cx } = await realPane();
    v.session.state.models = [
      {
        value: 'default',
        displayName: 'Default',
        supportsEffort: true,
        supportedEffortLevels: ['low', 'high'],
      },
    ];
    v.composer.picker = 'effort';
    await click(v.composer.render(theme), `${v.key}-option-1`, cx);
    await cx.settle();
    assert.deepEqual(said(far), [['/effort high', true]], 'the effort control');
  }
  // /color and /output-style with no name: a list, picked by a key on it or a click.
  for (const [command, prepare, pick, sent] of [
    ['color', () => {}, 'key', '/color default'],
    ['color', () => {}, 'click', '/color default'],
    [
      'output-style',
      v => {
        v.session.state.outputStyles = ['default', 'terse'];
      },
      'key',
      '/output-style default',
    ],
  ]) {
    const far = farSide();
    const { v, cx } = await realPane();
    prepare(v);
    await v.runLocal(command, '', cx);
    assert.equal(v.sheet?.what, 'choice', command);
    cx.elapse(700);
    if (pick === 'key') sheetKey(v, { key: 'enter', modifiers: {} }, cx);
    else await click(v.render(cx), `${v.key}-choice-0`, cx);
    await cx.settle();
    assert.deepEqual(said(far), [[sent, true]], `${command} by ${pick}`);
  }
  // /rename with no name: the name typed in its field, and Enter there.
  {
    const far = farSide();
    const { v, cx } = await realPane();
    await v.runLocal('rename', '', cx);
    cx.elapse(700);
    v.sheet.kept.input.text = 'the box';
    v.sheet.kept.input.say('submit', {});
    await cx.settle();
    assert.deepEqual(said(far), [['/rename the box', true]], 'the name field');
  }
});

test('who pressed: the same command run by nobody (a script, the pane itself) carries no mark', async () => {
  for (const [how, run] of [
    ['the pane itself', (v, cx) => v.runLocal('rename', 'the box', cx)],
    ['said by the pane', (v, cx) => v.say('/rename the box', cx)],
  ]) {
    const far = farSide();
    const { v, cx } = await realPane();
    await run(v, cx);
    await cx.settle();
    assert.deepEqual(said(far), [['/rename the box', false]], how);
  }
  // What a script can reach: a command by its name, with nothing after it; and the
  // box's words, which are never a command (commands.js `words`): nothing is sent, the
  // words stay in the box and one line says why.
  {
    const far = farSide();
    const { v, cx } = await realPane();
    await v.command('fill:/rename the box', cx);
    await v.command('send', cx);
    await cx.settle();
    assert.deepEqual(far.asked, [], 'a script: nothing goes to the far side');
    assert.equal(v.composer.text(), '/rename the box');
    assert.equal(v.error, 'Not sent: press Enter in the pane for a command or a shell line');
  }
  const far = farSide();
  const { v, cx } = await realPane();
  await v.setEffort('high', cx);
  assert.deepEqual(said(far), [['/effort high', false]]);
});
