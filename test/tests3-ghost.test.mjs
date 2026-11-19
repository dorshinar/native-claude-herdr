// tools/test.sh node test/tests3-ghost.test.mjs
// Where the dim words after a command are drawn (composer.js `ghostLine`): a line laid
// over the text field from its top left corner, in the field's own font and size, so that
// its copy of the typed text is under the field's text and the words begin where that
// ends. As a second line, against another box, or in another font they are somewhere
// else: the words alone (feat1-ghost.test.mjs) do not say that.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

holdClock();

// The box of a pane, typed into as the text field would report it; what it draws.
async function box() {
  farSide({ bridge: { prompts: { prompts: [] } } });
  const { v, cx } = await realPane();
  const c = v.composer;
  const type = text => {
    c.input.text = text;
    c.changed(cx);
  };
  const has = (e, id) =>
    e.calls.some(([n, a]) => n === 'id' && a[0] === `${v.key}-${id}`);
  // Whether `e` holds `kid` as a child of its own.
  const holds = (e, kid) =>
    e.calls.some(
      ([n, a]) => n === 'child' && elements(a[0])[0]?.calls === kid.calls
    );
  const given = (e, name) => e.calls.find(([n]) => n === name)?.[1] ?? null;
  const drawn = () => {
    const all = elements(c.render(v.t));
    const line = all.find(e => has(e, 'ghost')) ?? null;
    const field = all.find(e => has(e, 'field'));
    // The text field itself: the box's, or the prompt search's.
    const text = all.find(
      e => e.kind === 'Textarea.new' || e.kind === 'Input.new'
    );
    const around = all.find(e => holds(e, field));
    return { all, line, field, text, around };
  };
  return { v, cx, c, type, drawn, holds, given };
}

test('ghost: the line lies over the field from its top left corner, in the box that holds the field', async () => {
  const { type, drawn, holds, given } = await box();
  type('/cd ');
  const { line, field, around } = drawn();
  assert.ok(line, 'the words are drawn');
  // Taken out of the flow (as a second line the box would grow), and put at the corner.
  assert.ok(given(line, 'absolute'), 'absolute');
  assert.deepEqual(given(line, 'top'), [0]);
  assert.deepEqual(given(line, 'left'), [0]);
  assert.ok(
    given(line, 'w_full'),
    'as wide as the field: a long hint ends at its edge'
  );
  // The corner is that of the box around the field: the one that holds both, and places
  // what is absolute in it.
  assert.ok(
    holds(around, line),
    'the line is a child of the box that holds the field'
  );
  assert.ok(holds(around, field));
  assert.ok(given(around, 'relative'), 'the box places it: relative');
  // Nothing between the corner and the text in either: no padding of their own.
  for (const name of ['p', 'px', 'py', 'pt', 'pl', 'm', 'mt', 'ml'])
    assert.equal(given(line, name), null, `the line has no ${name}`);
});

test("ghost: the line is in the field's own font and size, mono exactly when the field is", async () => {
  const { v, type, drawn, given } = await box();
  // [the text, whether the field is in the code font then]: a name being typed is, a
  // name with its space is prose again.
  for (const [typed, mono] of [
    ['/cd', true],
    ['/cd ', false],
    ['/model', true],
    ['/model ', false],
  ]) {
    type(typed);
    const { line, text } = drawn();
    assert.ok(line, `${JSON.stringify(typed)}: the words are drawn`);
    assert.equal(text.kind, 'Textarea.new');
    assert.deepEqual(
      given(text, 'font_family'),
      mono ? [v.font] : null,
      JSON.stringify(typed)
    );
    assert.deepEqual(
      given(line, 'font_family'),
      given(text, 'font_family'),
      JSON.stringify(typed)
    );
    assert.ok(given(text, 'text_size'), 'the field says its size');
    assert.deepEqual(
      given(line, 'text_size'),
      given(text, 'text_size'),
      JSON.stringify(typed)
    );
  }
});

test('ghost: no words over the search of earlier prompts, whatever the draft under it is', async () => {
  const { cx, c, type, drawn } = await box();
  type('/cd ');
  assert.ok(drawn().line);
  c.openSearch(cx);
  await cx.settle();
  const { line, text } = drawn();
  assert.equal(
    text.kind,
    'Input.new',
    "the search's field stands in for the box's"
  );
  assert.equal(line, null);
  assert.equal(c.text(), '/cd ', 'the draft is as it was');
  c.closeSearch(cx, false);
  assert.ok(drawn().line, 'back with the draft');
});
