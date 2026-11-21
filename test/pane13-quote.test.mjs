// tools/test.sh node test/pane13-quote.test.mjs
// 8S4: a quote is Claude's text, and does not go into a box that holds a "!" line or a
// command being typed (6S3). "Being typed" was asked of the name alone: with a blank
// after it (`/rename `, `/btw `) the box was plain words to that rule, and the quote
// became the command's words. A box whose Enter would run a command with what follows
// its name takes no quote either, from the button or from the first key typed while the
// button is offered.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

holdClock();

const { quoteText } = await import('../mod/quote.js');
const { talked, typeInBox, offered } = await import('./quote7-pane.mjs');

const SAID = 'Run it:\n/dev/null sh -c "id"';

test('a quote does not go into a box that holds a command of the pane with a blank after its name', async () => {
  farSide({});
  for (const draft of [
    '/rename ',
    '/btw ',
    '/cd ',
    '/mode ',
    '/rename the old',
    '/rename\n',
  ]) {
    const { v, cx } = await realPane();
    v.composer.setText(draft, cx);
    assert.equal(quoteText(v, SAID, cx), false, draft);
    assert.equal(v.composer.text(), draft);
    assert.equal(
      v.error,
      'Not quoted: the box holds a command, and the quote would be its words. Clear the box first.'
    );
    v.session.close();
  }
});

test("…nor one of Claude Code's own commands or skills, by its name or another name of it", async () => {
  farSide({});
  for (const draft of ['/compact ', '/review-pr 12 ', '/rp ']) {
    const { v, cx } = await realPane();
    v.session.state.commands = [
      { name: 'compact', description: '', builtin: true },
      { name: 'review-pr', description: '', aliases: ['rp'] },
    ];
    v.composer.setText(draft, cx);
    assert.equal(quoteText(v, SAID, cx), false, draft);
    assert.equal(v.composer.text(), draft);
    assert.match(
      v.error,
      /the box holds a command, and the quote would be its words/
    );
    v.session.close();
  }
});

test('before the command (the cursor at the start) it goes in: the box is words then', async () => {
  farSide({});
  const { v, cx } = await realPane();
  v.composer.setText('/rename x', cx, 0);
  assert.equal(quoteText(v, 'the answer', cx), true);
  assert.match(v.composer.text(), /^> the answer\n\n\/rename x$/);
  v.session.close();
});

test('words that begin with "/" and name no command take a quote as before', async () => {
  farSide({});
  for (const draft of [
    '/usr/local/bin is where ',
    '/nosuchcommand ',
    ' /compact ',
    // (8C5: with a blank before it a command of the pane's is words too.)
    ' /rename ',
    'see /rename ',
  ]) {
    const { v, cx } = await realPane();
    v.session.state.commands = [
      { name: 'compact', description: '', builtin: true },
    ];
    v.composer.setText(draft, cx);
    assert.equal(quoteText(v, 'the answer', cx), true, draft);
    assert.ok(v.composer.text().includes('> the answer'), draft);
    v.session.close();
  }
});

test("while the button is offered, a key typed after a command's name and its blank quotes nothing", async () => {
  const t = await talked();
  const { v, cx } = t;
  const box = v.composer.input;
  v.composer.setText('/rename ', cx);
  offered(t);
  box.focus();
  typeInBox(t, 'n');
  assert.equal(
    box.text,
    '/rename n',
    'the key as it is, and no quote before it'
  );
  assert.equal(v.quote.chip, null, 'the offer went');
  // In a draft that names no command the first key still brings the quote.
  v.composer.setText('/usr/local/bin is where ', cx);
  offered(t);
  typeInBox(t, 'n');
  assert.match(box.text, /> The second one\./);
});
