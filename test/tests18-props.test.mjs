// tools/test.sh node test/tests18-props.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), 18T13 (m10): the
// app answers null for `props()` of a pane opened without props (seen live: LOG.md), and
// the tests' stand-in for the app answered `{}`: it could never say what the app says,
// so main.js `init` without its `?? {}` left every test green. The stand-in answers null
// now (test/stubs/herdr.mjs), and here is what holds it there: the stand-in's own
// answer, and a pane made of null.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { props } from './stubs/herdr.mjs';
import { context, holdClock } from './stubs/pane.mjs';

holdClock();
const { default: MyClaude } = await import('../mod/main.js');

test('18T13: the stand-in for the app answers what the app answers: null for a pane given no props, and what a test gave for one that was', t => {
  t.after(() => delete globalThis.__props);
  delete globalThis.__props;
  assert.equal(props(), null);
  globalThis.__props = undefined;
  assert.equal(props(), null);
  globalThis.__props = { slot: 's1' };
  assert.deepEqual(props(), { slot: 's1' });
  // (Props that were given and are empty are not "none".)
  globalThis.__props = {};
  assert.deepEqual(props(), {});
});

test('18T13 (m10): a pane the app made with no props (null) is made: it goes by its tab, with no slot, folder or fixture of its own', t => {
  t.after(() => delete globalThis.__props);
  delete globalThis.__props;
  assert.equal(props(), null, 'the test: as the app answers');
  const cx = context();
  const v = new MyClaude();
  assert.doesNotThrow(() => v.init({}, cx));
  assert.deepEqual(v.p, {});
  assert.equal(v.ownSlot, false);
  assert.deepEqual([v.p.slot, v.p.cwd, v.p.machine, v.p.fixture, v.p.tab], [undefined, undefined, undefined, undefined, undefined]);
  // … and is drawn before it knows which conversation is its own.
  cx.started = true;
  assert.doesNotThrow(() => v.render(cx));
  v.session?.close?.();
});

test('18T13: a pane made with props goes by them', t => {
  t.after(() => delete globalThis.__props);
  globalThis.__props = { slot: 's1', cwd: '/w', machine: null };
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  assert.deepEqual(v.p, { slot: 's1', cwd: '/w', machine: null });
  assert.equal(v.ownSlot, true);
  v.session?.close?.();
});
