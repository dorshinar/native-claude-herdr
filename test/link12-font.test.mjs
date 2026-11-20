// tools/test.sh node test/link12-font.test.mjs
// 7L2: a message that began with "!" or "/" and went as a message (it carried a file,
// it was a paste, it named no command) was drawn in the shell line's font. A command's
// line is: a "!" line that ran, a command Claude Code carried out, "/name" of a command
// it has.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

const { userBubble } = await import('../mod/transcript.js');

// Whether the bubble's words are drawn in the code's font.
const inCode = drawn => elements(drawn).some(el => el.calls.some(([name]) => name === 'font_family'));
const row = (text, more = {}) => ({ id: 'user:u1', kind: 'user', uuid: 'u1', text, images: [], files: [], ...more });

test('a message is drawn as a message whatever it begins with; a command and a shell line in the font of code', async () => {
  farSide();
  const { v } = await realPane();
  v.session.state.commands = [{ name: 'compact' }, { name: 'review-pr' }, { name: 'plugin:skill' }];
  const drawn = (text, more, how) => inCode(userBubble(v, row(text, more), how));
  // Messages: "!" with a file beside it, a pasted log, a path, a "/" behind a blank.
  assert.equal(drawn('!important: read the file first', { files: ['/w/a.txt'] }), false);
  assert.equal(drawn('!! build failed\nerror: x'), false);
  assert.equal(drawn('/tmp/x is broken, look at it'), false);
  assert.equal(drawn(' /compact is the command I mean'), false);
  assert.equal(drawn('!not run', {}, { pending: true }), false);
  // A "!" line that ran, as the log gives it back.
  assert.equal(drawn('!ls -la', { bash: true }), true);
  // A command Claude Code carried out; a skill's, which comes back as a message does;
  // one on its way, which the log has not named yet.
  assert.equal(drawn('/compact', { slash: true }), true);
  assert.equal(drawn('/color blue', { slash: true }), true);
  assert.equal(drawn('/review-pr 12'), true);
  assert.equal(drawn('/plugin:skill now'), true);
  assert.equal(drawn('/compact', {}, { pending: true }), true);
  // While Claude Code's commands are not known, a "/" line is taken for one, as before.
  v.session.state.commands = [];
  assert.equal(drawn('/anything at all'), true);
  assert.equal(drawn('!still a message'), false);
  v.session.close();
});
