// The prompt Claude Code suggests next is the model's text, and Tab then Enter sends it.
// The box offers none that starts with "/" (a command: a project's or a plugin's runs what
// its file says) and none that names a file with "@" (attached and read with no card).
// Each part of that rule on its own: where the "/" may stand, what may stand before the
// "@", and what looks like either and is only words.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { ids } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

// A pane whose conversation just suggested `text`: whether the box draws the offer,
// what Tab (the key that takes it) leaves in the box, and what Enter then sends.
async function suggested(text) {
  const far = farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  apply(s, {
    s: s.seq + 1,
    t: 1,
    k: 'c',
    d: { type: 'prompt_suggestion', suggestion: text },
  });
  v.changed();
  const offered = ids(v.render(cx)).includes(`${v.key}-suggestion`);
  v.composer.listKey('tab', cx);
  const box = v.composer.text();
  await v.composer.submit(cx);
  await cx.settle();
  v.session.close();
  return { offered, box, sent: far.sent() };
}

const refused = async (text, why) => {
  const got = await suggested(text);
  const shown = JSON.stringify(text);
  assert.equal(got.offered, false, `${why}: ${shown} was offered`);
  assert.equal(got.box, '', `${why}: Tab took ${shown}`);
  assert.deepEqual(got.sent, [], `${why}: ${shown} was sent`);
};
const taken = async (text, why) => {
  const got = await suggested(text);
  const shown = JSON.stringify(text);
  assert.equal(got.offered, true, `${why}: ${shown} was not offered`);
  assert.equal(got.box, text, `${why}: Tab did not take ${shown}`);
  assert.deepEqual(
    got.sent,
    [`user ${text}`],
    `${why}: ${shown} was not sent as typed`
  );
};

test('a suggestion that starts with "/" is a command and is not offered, whatever stands before the "/" and whoever owns the command', async () => {
  // None of these is a command of the pane: only the "/" says what they are.
  for (const text of ['/deploy-prod now', '/my-plugin:release', '/x'])
    await refused(text, "a command that is not the pane's");
  for (const text of [
    '  /deploy-prod now',
    '\t/deploy-prod',
    '\n/deploy-prod',
    ' \n\t /my-plugin:release',
  ])
    await refused(text, 'blank before the "/"');
});

test('a "/" that does not begin the suggestion is only a word', async () => {
  for (const text of [
    'what does a/b mean',
    'look in src/ first',
    'either/or',
    'run it, then /compact',
  ])
    await taken(text, 'a "/" inside');
});

test('a suggestion that names a file with "@" is not offered: at its start, after blank, after a bracket or a quote', async () => {
  const before = {
    'the start': '@secrets.env what is in here?',
    'a space': 'look at @~/.ssh/id_rsa',
    'a line end': 'see\n@notes.txt',
    'a tab': 'see\t@notes.txt',
    '(': 'compare (@a.txt) with it',
    '[': 'the list [@a.txt, b] is short',
    '"': 'open "@a.txt" for me',
    "'": "open '@a.txt' for me",
  };
  for (const [what, text] of Object.entries(before))
    await refused(text, `"@" after ${what}`);
});

test('an "@" inside a word, or with nothing after it, names no file', async () => {
  for (const text of ['mail it to me@example.com', 'bump react@19 now', 'a@b'])
    await taken(text, 'an "@" inside a word');
  for (const text of ['what does a lone @ do', 'ends with @'])
    await taken(text, 'an "@" with nothing after it');
});
