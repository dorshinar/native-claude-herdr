// The pane itself, on a real view over a scripted far side: what its header says, and what
// it does with an answer that does not come.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

test("the header shortens the folder with the home of Claude's machine, not this computer's", async () => {
  farSide();
  // The app's own home is /home/x (the stand-in's): a cloudtop folder is not under it.
  const { v } = await realPane({ cwd: '/usr/local/google/home/dor/Code/proj', machine: 'cloudtop' });
  assert.ok(
    texts(v.header(theme)).includes('cloudtop · ~/Code/proj'),
    texts(v.header(theme)).join(' | ')
  );
  // What the daemon said its home is wins over the path's shape.
  v.session.state.session.cwd = '/data/people/dor/proj';
  v.session.state.session.home = '/data/people/dor';
  assert.ok(texts(v.header(theme)).includes('cloudtop · ~/proj'));
  assert.equal(texts(v.header(theme))[0], 'proj');
});
