// tools/test.sh node test/c17-lines.test.mjs
// The line above the box, pass 17 (17C2, 17C1): one rule for when it goes.
// A line said plainly is about the conversation and goes when the next turn begins. A
// line said of something (a card, the box's text, a file, a message that waits) stands
// while that is so. Whether it is still so was asked only where somebody called
// `errorPassed`, and three times nobody had (17H6, 3ac0a38, 17C1). The reading of the
// line asks now (main.js `lineNow`), so every frame does: here no test calls
// `errorPassed`, and none sets the line to null by hand.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  askingPane,
  holdClock,
  letGo,
  logged,
  realPane,
} from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

await import('../mod/main.js');

holdClock();

const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
  letGo(c.v, cx, 'enter');
};
const FAR = {
  ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } },
};
// The line as the pane draws it: null where no frame shows it.
const drawn = (v, cx, line) => texts(v.render(cx)).includes(line);

// -- 17C2: the reading asks ---------------------------------------------------------------------

test('17C2: a line said of something goes when that goes, with nobody asking for it', async t => {
  const { v, cx } = await realPane();
  t.after(() => v.session.close?.());
  let there = true;
  v.errorWhile('The thing is still there', () => there);
  assert.equal(v.error, 'The thing is still there');
  assert.ok(drawn(v, cx, 'The thing is still there'));
  there = false;
  // (No `errorPassed`, no word of the log, no key in the box: the next frame is enough.)
  assert.ok(
    !drawn(v, cx, 'The thing is still there'),
    'the frame does not draw it'
  );
  assert.equal(v.error, null);
  assert.equal(v.failed, null, 'it is dropped, not only hidden');
  there = true;
  assert.equal(
    v.error,
    null,
    'and what it spoke of coming back does not say it again'
  );
});

test('17C2: a line said of something is not taken by the next turn; a plain line is', async t => {
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 60 });
  t.after(() => v.session.close?.());
  const turn = () => {
    logged(v, cx, 'c', {
      type: 'result',
      subtype: 'success',
      is_error: false,
      result: '',
    });
    logged(v, cx, 'u', {
      type: 'user',
      uuid: `u-${Math.random()}`,
      text: 'go on',
    });
    logged(v, cx, 'c', {
      type: 'system',
      subtype: 'status',
      status: 'requesting',
    });
  };
  v.error = 'Could not cancel: no answer';
  const since = v.failed.since;
  turn();
  assert.notEqual(v.session.state.run.since, since, 'the test: a turn began');
  assert.equal(v.error, null, 'the plain line went with the turn');
  let there = true;
  v.errorWhile('The thing is still there', () => there);
  turn();
  assert.equal(v.error, 'The thing is still there');
  there = false;
  assert.equal(v.error, null);
});

test('17C2: a line of several parts asks each part once a reading', async t => {
  const { v } = await realPane();
  t.after(() => v.session.close?.());
  const asked = { one: 0, two: 0 };
  const holds = { one: true, two: true };
  v.errorOf([
    ['One.', () => ((asked.one += 1), holds.one)],
    ['Two.', () => ((asked.two += 1), holds.two)],
  ]);
  asked.one = asked.two = 0;
  assert.equal(v.error, 'One. Two.');
  assert.deepEqual(asked, { one: 1, two: 1 });
  holds.one = false;
  assert.equal(v.error, 'Two.');
  holds.two = false;
  assert.equal(v.error, null);
  assert.equal(v.failed, null);
});

test('17C2: a line that reads the box looks at its text anew only when the text or the log moved', async t => {
  const { v, cx } = await realPane();
  t.after(() => v.session.close?.());
  const c = v.composer;
  keys(c, 'some words');
  let walks = 0;
  const stays = c.byText(text => ((walks += 1), text.includes('words')));
  for (let i = 0; i < 50; i += 1) assert.equal(stays(), true);
  assert.equal(walks, 1, 'fifty frames, one look');
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'status',
    status: 'requesting',
  });
  assert.equal(stays(), true);
  assert.equal(walks, 2, 'the log went on: asked again');
  keys(c, ' and more');
  assert.equal(stays(), true);
  assert.equal(walks, 3);
  c.input.set_value('nothing');
  assert.equal(stays(), false);
  assert.equal(walks, 4);
});

// The three facts of "Take the file off to run the line" (a "!" line, a file, a card):
// whichever goes, the line goes, by the frame alone.
const FILE_LINE =
  'Not sent: a "!" line with a file attached is no shell command, and no answer to what Claude asks. Take the file off to run the line.';
for (const [how, act] of [
  ['the file is taken off', (pane, c, cx) => c.detach(c.files[0].id, cx)],
  ['the card is answered by its button', pane => pane.click('allow')],
  ['Esc declines the card', (pane, _c, cx) => pane.v.escape(cx)],
])
  test(`17C2: "Take the file off to run the line" goes when ${how}`, async () => {
    const pane = await askingPane({ far: FAR });
    const { v, cx } = pane;
    const c = v.composer;
    c.prompts = [];
    c.input.focus();
    pane.draw();
    cx.elapse(3000);
    keys(c, '!ls');
    c.attach('/w/a.txt', cx);
    pane.draw();
    await enter(c, cx);
    assert.equal(v.error, FILE_LINE);
    await act(pane, c, cx);
    await cx.settle();
    assert.ok(!drawn(v, cx, FILE_LINE));
    assert.equal(v.error, null);
    v.session.close?.();
  });
