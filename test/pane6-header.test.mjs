// tools/test.sh node
// A folder's name is not the person's own text (a clone, an archive unpacked): a character
// in it that does not show, or that turns the ones after it around, is written out where
// the pane names the folder, as the folder question does: the header, and the line under
// the greeting.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

const RLO = '\u202E'; // turns the letters after it around
const ZW = '\u200B'; // takes no room
const FOLDER = `/w/safe${RLO}txt.exe${ZW}`;
const raw = said => said.filter(text => text.includes(RLO) || text.includes(ZW));

test("the header names the folder with its hidden characters written out: in the folder's line and as the title", async () => {
  farSide();
  const { v } = await realPane({ cwd: FOLDER });
  const said = texts(v.header(theme));
  assert.deepEqual(raw(said), []);
  // The title (no name yet: the folder's last part) and the line of where it is.
  assert.ok(said.includes('safe\\u{202E}txt.exe\\u{200B}'), said.join(' | '));
  assert.ok(said.includes('/w/safe\\u{202E}txt.exe\\u{200B}'), said.join(' | '));
  // A branch is the repository's word too.
  v.session.state.session.branch = `main${RLO}`;
  const branched = texts(v.header(theme));
  assert.deepEqual(raw(branched), []);
  assert.ok(branched.includes('/w/safe\\u{202E}txt.exe\\u{200B} · ⎇ main\\u{202E}'));
  // A folder with nothing hidden reads as it did.
  const plain = await realPane({ cwd: '/w/project' });
  assert.ok(texts(plain.v.header(theme)).includes('/w/project'));
  assert.ok(texts(plain.v.header(theme)).includes('project'));
});

test('the line under the greeting names the folder the same way', async () => {
  farSide();
  const { v, cx } = await realPane({ cwd: FOLDER });
  const said = texts(v.emptyState(theme));
  assert.deepEqual(raw(said), []);
  assert.ok(said.includes('/w/safe\\u{202E}txt.exe\\u{200B}'), said.join(' | '));
  // And nothing of the whole pane draws them.
  assert.deepEqual(raw(texts(v.render(cx))), []);
});
