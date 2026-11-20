// tools/test.sh node test/pane12-file.test.mjs
// 7C5: a file's sheet makes its view when the file was read, and kept the reference to
// it before asking whether another file had been opened meanwhile: file A's late answer
// took the place of the reference to file B's shown view, which was then never let go
// (and the other way round, B's answer over A's). No view is made for a file that is not
// shown any more.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, settled } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

holdClock();

// A pane whose files are read when the test says so: `read(path)` answers that file.
// `made`: every view of a file that was made, in order.
async function reading() {
  farSide();
  const { v, cx } = await realPane();
  const waits = new Map();
  globalThis.__readTextFile = path =>
    new Promise(resolve => waits.set(path, resolve));
  const made = [];
  const field = v.keyboard.field.bind(v.keyboard);
  v.keyboard.field = (state, how) => {
    made.push(state);
    return field(state, how);
  };
  const read = async path => {
    waits.get(path)(`the words of ${path}`);
    await settled();
  };
  return { v, cx, read, made };
}
test.afterEach(() => {
  globalThis.__readTextFile = undefined;
});
const released = state =>
  elements(state)[0].calls.some(([name]) => name === 'release');
const valueOf = state => elements(state)[0].args[0].value;

for (const [order, first, second] of [
  ['the second file answers first, the first one late', '/w/b.txt', '/w/a.txt'],
  ['the first file answers while the second is read', '/w/a.txt', '/w/b.txt'],
])
  test(`two files opened one after the other, ${order}: one view, the shown file's, and the next file lets it go`, async () => {
    const { v, cx, read, made } = await reading();
    v.openFile(cx, '/w/a.txt');
    v.openFile(cx, '/w/b.txt');
    await settled();
    await read(first);
    await read(second);
    assert.equal(v.sheet.path, '/w/b.txt');
    assert.equal(valueOf(v.sheet.state), 'the words of /w/b.txt');
    assert.equal(
      v.kept.file.editor,
      v.sheet.state,
      'the view that is shown is the one kept to be let go'
    );
    assert.equal(
      made.filter(state => !released(state)).length,
      1,
      'no view is left that nothing shows'
    );
    // The next file lets the shown view go.
    const shown = v.sheet.state;
    v.openFile(cx, '/w/c.txt');
    await settled();
    assert.equal(released(shown), true);
    await read('/w/c.txt');
    assert.deepEqual(made.filter(state => !released(state)).map(valueOf), [
      'the words of /w/c.txt',
    ]);
    v.session.close();
  });

test('a file whose sheet was closed while it was read gets no view', async () => {
  const { v, cx, read, made } = await reading();
  v.openFile(cx, '/w/a.txt');
  await settled();
  v.escape(cx);
  assert.equal(v.sheet, null);
  await read('/w/a.txt');
  assert.deepEqual(made, []);
  v.session.close();
});
