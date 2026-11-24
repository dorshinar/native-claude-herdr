// A card in a pane too short for it: what the card asks about scrolls in the room that is
// left, whatever kind of card it is, and where even that is too much the card is drawn
// snug, so that its buttons and the box under it stay on screen. On a real pane; the kit's
// part (how tall things were drawn) is said by hand, as the kit says it after a layout.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, realPane } from './stubs/pane.mjs';
import { click, elements, given, ids, texts } from './stubs/tree.mjs';

holdClock();

const HINT = 'Words in the box, then Enter, deny with those words; a command or a shell command runs instead.';
const SCROLLS = 'Not all of it shows: scroll the card (PgDn).';

// A pane at a recorded card. `laid({ body, inner, card, under, view })` is the kit after a
// layout: how tall the card's scrolling part, what is in it, the whole card, and the block
// under the conversation (the card and the box) were drawn, and what the conversation got.
async function shortPane({
  fixture = 'permission.jsonl',
  until = 86,
  lines = 0,
  height = 331,
} = {}) {
  const { v, cx, ask, side, id: card } = await askingPane({ fixture, until });
  v.changed(cx);
  if (lines)
    ask.request.input.command = Array.from(
      { length: lines },
      (_, i) => `echo ${i}`
    ).join('\n');
  v.size = { width: 993, height };
  const pane = {
    v,
    cx,
    ask,
    card,
    side,
    draw: () => v.render(cx),
    // The words on the card (not the conversation's over it).
    said: () => texts(given(v.render(cx), `${v.key}-asks`, 'child')[0]),
    // What the scrolling part of the card is told.
    body: () => {
      const drawn = v.render(cx);
      const id = `${card}:all:box:0`;
      return {
        // How tall it may be: its height where it is given one (it scrolls), else its cap.
        max: given(drawn, id, 'h')?.[0] ?? given(drawn, id, 'max_h')?.[0] ?? null,
        scrolls: Boolean(given(drawn, id, 'overflow_y_scrollbar')),
        holds: elements(given(drawn, id, 'child')[0]).flatMap(el =>
          el.calls
            .filter(([name]) => name === 'id')
            .map(([, args]) => String(args[0]))
        ),
      };
    },
    // The card's own air: [padding above and below, gap between its parts].
    air: () => {
      const drawn = v.render(cx);
      return [given(drawn, card, 'py')[0], given(drawn, card, 'gap')[0]];
    },
    laid({ body, inner = body, card: whole, under, view }) {
      const drawn = v.render(cx);
      v.viewH = view;
      given(drawn, `${card}:all:box:0`, 'on_size_change')[0](
        { height: body },
        cx
      );
      given(drawn, `${card}:all:text:0`, 'on_size_change')[0](
        { height: inner },
        cx
      );
      given(drawn, card, 'on_size_change')[0]({ height: whole }, cx);
      given(drawn, `${v.key}-under`, 'on_size_change')[0](
        { height: under },
        cx
      );
    },
  };
  return pane;
}

test('a pane too short for the card: it is drawn snug, and its body takes what is left to the pixel', async () => {
  // As measured in the app: a pane of 331 px, a header of 34, a box of 96 with 16 around
  // it, and a card that is 183 px tall beside its body.
  const pane = await shortPane({ lines: 60 });
  const { v } = pane;
  v.viewH = 185;
  assert.equal(pane.body().max, 69, 'three lines at least');
  assert.equal(pane.said().includes('Write "one" to a.txt'), true);
  assert.equal(pane.said().includes(HINT), true);
  assert.deepEqual(pane.air(), [10, 8]);
  // The kit: the card is 252 px with its body at 69; with the box that is 364, in a pane
  // that has 297 under its header. The conversation got nothing.
  pane.laid({ body: 69, inner: 468, card: 252, under: 364, view: 0 });
  // Snug: without Claude's words for the command and without the hint, with less air,
  // and a body of two lines at least.
  assert.equal(pane.said().includes('Write "one" to a.txt'), false);
  assert.equal(pane.said().includes(HINT), false);
  assert.deepEqual(pane.air(), [6, 6]);
  assert.equal(pane.body().max, 50);
  // What must not go: what is asked, that the box holds more, the buttons.
  assert.equal(pane.said().includes('Run this command?'), true);
  assert.equal(pane.said().includes(SCROLLS), true);
  assert.equal(pane.said().includes('Show 36 more lines'), true);
  assert.equal(ids(pane.draw()).includes(`${pane.card}-allow`), true);
  // Drawn so, the card is 172 px and the pane has 13 to spare: the body takes them, and
  // nothing is kept for the conversation.
  pane.laid({ body: 50, inner: 468, card: 172, under: 284, view: 13 });
  assert.equal(pane.body().max, 63);
  pane.laid({ body: 63, inner: 468, card: 185, under: 297, view: 0 });
  assert.equal(pane.body().max, 63, 'settled');
  assert.equal(pane.said().includes(HINT), false);
  // The pane grows by 70 px. The whole card was 183 px beside its body: with three lines
  // of body it needs 252, and the pane has 255 for it. Not enough to go back: whole, the
  // card would stand at the edge, and the next line typed in the box would make it snug
  // again.
  v.size = { width: 993, height: 401 };
  pane.laid({ body: 63, inner: 468, card: 185, under: 297, view: 70 });
  assert.equal(pane.said().includes(HINT), false, 'still snug');
  assert.equal(pane.body().max, 63 + 70);
  pane.laid({ body: 133, inner: 468, card: 255, under: 367, view: 0 });
  assert.equal(pane.said().includes(HINT), false, 'and stays so');
  // The pane grows: the card is whole again, and leaves the conversation its 40 px.
  pane.laid({ body: 63, inner: 468, card: 185, under: 297, view: 70 });
  v.size = { width: 993, height: 460 };
  pane.laid({ body: 63, inner: 468, card: 185, under: 297, view: 129 });
  assert.equal(pane.said().includes('Write "one" to a.txt'), true);
  assert.equal(pane.said().includes(HINT), true);
  assert.deepEqual(pane.air(), [10, 8]);
  assert.equal(pane.body().max, 63 + 129 - 40);
});

test('a card that stands over the edge of a pane with room for it: its body steps back by as much, at once', async () => {
  const pane = await shortPane({ lines: 60, height: 600 });
  pane.v.viewH = 450;
  assert.equal(pane.body().max, 220);
  pane.laid({ body: 220, inner: 468, card: 403, under: 515, view: 51 });
  assert.equal(pane.body().max, 231);
  // A draft of several lines makes the box 59 px taller: together they are 19 px more
  // than the pane has. (Not knowing by how much, the body went down in steps of 80.)
  pane.laid({ body: 231, inner: 468, card: 414, under: 585, view: 0 });
  assert.equal(pane.body().max, 231 - 19 - 40);
  assert.equal(
    pane.said().includes(HINT),
    true,
    'not snug: there is room for the card'
  );
});

test('a card with nothing that scrolls is drawn snug when it stands over the edge', async () => {
  const pane = await shortPane({ height: 250 });
  Object.assign(pane.ask.request, {
    tool_name: 'Read',
    display_name: 'Read',
    input: { file_path: '/w/a.txt' },
  });
  assert.equal(pane.said().includes(HINT), true);
  const drawn = pane.draw();
  pane.v.viewH = 0;
  given(drawn, pane.card, 'on_size_change')[0]({ height: 112 }, pane.cx);
  given(drawn, `${pane.v.key}-under`, 'on_size_change')[0](
    { height: 224 },
    pane.cx
  );
  assert.equal(pane.said().includes(HINT), false);
  assert.deepEqual(pane.air(), [6, 6]);
});

test('the next card starts whole: what the kit said of the one before is not its size', async () => {
  const pane = await shortPane({ lines: 60 });
  pane.v.viewH = 185;
  pane.draw();
  pane.laid({ body: 69, inner: 468, card: 252, under: 364, view: 0 });
  assert.deepEqual(pane.air(), [6, 6]);
  // Answered; the recording's next request comes.
  await click(pane.draw(), `${pane.card}-deny`, pane.cx);
  await pane.cx.settle();
  const { applyLines } = await import('../mod/store.js');
  const fs = await import('node:fs');
  applyLines(
    pane.v.session.state,
    fs
      .readFileSync(
        new URL('../fixtures/permission.jsonl', import.meta.url),
        'utf8'
      )
      .split('\n')
      .filter(line => {
        const s = Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0);
        return s > 86 && s <= 104;
      })
      .join('\n')
  );
  pane.v.changed(pane.cx);
  const next = pane.v.session.state.asks[0];
  assert.notEqual(next.id, pane.ask.id);
  const drawn = pane.draw();
  assert.deepEqual(
    [
      given(drawn, `${pane.v.key}-ask-${next.id}`, 'py')[0],
      given(drawn, `${pane.v.key}-ask-${next.id}`, 'gap')[0],
    ],
    [10, 8]
  );
});

// -- questions and forms --------------------------------------------------------------------------------

test('the questions of a card scroll in the room that is left; Answer and Skip stay under them', async () => {
  const pane = await shortPane({ fixture: 'question.jsonl', until: 117 });
  const { v, cx } = pane;
  v.viewH = 185;
  let body = pane.body();
  assert.equal(body.max, 69);
  assert.equal(body.scrolls, true);
  // Every option is in what scrolls; the buttons are not.
  for (const option of ['0-0', '0-2', '1-0', '1-2'])
    assert.ok(
      body.holds.includes(`${v.key}-q-${pane.ask.id}-${option}`),
      option
    );
  assert.equal(body.holds.includes(`${pane.card}-submit`), false);
  assert.equal(body.holds.includes(`${pane.card}-skip`), false);
  assert.ok(ids(pane.draw()).includes(`${pane.card}-submit`));
  // It says that it scrolls, once the kit said that not all of it shows.
  assert.equal(pane.said().includes(SCROLLS), false);
  pane.laid({ body: 69, inner: 280, card: 170, under: 282, view: 15 });
  assert.equal(pane.said().includes(SCROLLS), true);
  // With room, the questions are drawn whole.
  v.size = { width: 993, height: 900 };
  pane.laid({ body: 69, inner: 280, card: 170, under: 282, view: 584 });
  body = pane.body();
  assert.equal(body.max, 69 + 584 - 40);
  pane.laid({ body: 280, inner: 280, card: 359, under: 471, view: 395 });
  assert.equal(pane.said().includes(SCROLLS), false);
  // An option inside what scrolls is still picked by a click (the card's first moment
  // gone by: cards5-clicks.test.mjs).
  cx.elapse(600);
  await click(pane.draw(), `${v.key}-q-${pane.ask.id}-0-1`, cx);
  await click(pane.draw(), `${v.key}-q-${pane.ask.id}-1-0`, cx);
  await click(pane.draw(), `${pane.card}-submit`, cx);
  await cx.settle();
  const [answer] = pane.side.asked
    .filter(a => a.op === 'respond')
    .map(a => a.response);
  assert.deepEqual(answer.updatedInput.answers, {
    'What is your favourite colour?': 'Green',
    'Which fruits do you like?': 'Apple',
  });
});

test("a form's fields scroll in the room that is left; Send and Decline stay under them", async () => {
  const pane = await shortPane({ fixture: 'elicitation.jsonl', until: 6 });
  const { v } = pane;
  v.viewH = 185;
  const body = pane.body();
  assert.equal(body.max, 69);
  assert.equal(body.scrolls, true);
  const el = `${v.key}-el-${pane.ask.id}`;
  for (const field of ['summary', 'priority', 'points', 'notify', 'email'])
    assert.ok(body.holds.includes(`${el}-${field}`), field);
  assert.equal(body.holds.includes(`${el}-send`), false);
  assert.equal(body.holds.includes(`${el}-decline`), false);
  assert.ok(ids(pane.draw()).includes(`${el}-send`));
  pane.laid({ body: 69, inner: 420, card: 190, under: 302, view: 0 });
  assert.equal(pane.said().includes(SCROLLS), true);
  assert.equal(pane.body().max, 64, 'snug: the form stood 5 px over the edge');
  assert.deepEqual(pane.air(), [6, 6]);
});

test('a plan that does not show whole says that it scrolls', async () => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'plan.jsonl', until: 89 });
  const ask = v.session.state.asks[0];
  const id = `${v.key}-plan-${ask.id}`;
  assert.equal(texts(v.render(cx)).includes(SCROLLS), false);
  given(v.render(cx), id, 'on_size_change')[0]({ height: 160 }, cx);
  given(v.render(cx), `${id}-text`, 'on_size_change')[0]({ height: 600 }, cx);
  assert.equal(texts(v.render(cx)).includes(SCROLLS), true);
  given(v.render(cx), id, 'on_size_change')[0]({ height: 160 }, cx);
  given(v.render(cx), `${id}-text`, 'on_size_change')[0]({ height: 140 }, cx);
  assert.equal(texts(v.render(cx)).includes(SCROLLS), false);
});

test('a card whose command is one line is whole as long as it fits: its body needs no three lines', async () => {
  const pane = await shortPane({ height: 350 });
  pane.v.viewH = 150;
  pane.draw();
  // The card is 200 px with its one line of 31; with the box that is 312, and the pane
  // has 316 under its header.
  pane.laid({ body: 31, inner: 31, card: 200, under: 312, view: 4 });
  assert.equal(pane.said().includes(HINT), true);
  assert.deepEqual(pane.air(), [10, 8]);
  // A line more in the box: over the edge by 15 px, and snug.
  pane.laid({ body: 31, inner: 31, card: 200, under: 331, view: 0 });
  assert.equal(pane.said().includes(HINT), false);
  assert.deepEqual(pane.air(), [6, 6]);
});
