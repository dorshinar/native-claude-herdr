// tools/test.sh node test/card23-cards.test.mjs
// 23R1's class on a permission card (the fuzz's "slow": a Bash call whose input is a text
// of 100,000 characters took seconds). A card drew a line for every field of the call
// that its box does not hold, with no limit: the text was read as 100,000 fields under
// an empty box (300,000 calls of the kit a frame, where a frame takes some 12,000), and
// a call with 10,000 fields was 30,000. So many lines now, the ones that warn first and
// the rest counted; an input that is no record is drawn as it is written.
// And an item the log put where the middle of a long list was is no choice of a form.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { elements, ids, texts } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { elicitFields, elicitUnshown } = await import('../mod/askwords.js');

const cost = root =>
  elements(root).reduce((sum, el) => sum + 1 + el.calls.length, 0);

// A real pane at the recorded Bash card, its call's input changed by `change(request)`.
async function card(t, change) {
  const pane = await askingPane({});
  t.after(() => pane.v.session.close());
  change(pane.ask.request);
  pane.frame = () => pane.cx.frame(pane.v);
  return pane;
}

test('23R1: a call with 10,000 fields its card does not hold: forty lines, the ones that warn first, the rest counted', async t => {
  const plain = await card(t, () => {});
  const usual = cost(plain.frame());
  const pane = await card(t, request => {
    for (let i = 0; i < 10000; i += 1) request.input[`field${i}`] = i;
    // (The last of them changes what runs.)
    request.input.dangerouslyDisableSandbox = true;
  });
  pane.frame();
  pane.cx.elapse(1000);
  const root = pane.frame();
  const said = texts(root);
  assert.ok(
    cost(root) < usual + 400,
    `${cost(root)} calls of the kit, the plain card ${usual}`
  );
  assert.ok(
    said.includes('Runs outside the sandbox.'),
    'the line that warns is not among those shown'
  );
  assert.ok(said.includes('field0: 0') && !said.includes('field9999: 9999'));
  assert.ok(
    said.includes(
      '9,961 more fields of this call are not shown. Allowing covers them too.'
    ),
    JSON.stringify(said.filter(text => /not shown/.test(text)))
  );
  // The card still answers.
  assert.ok(ids(root).includes(`${pane.id}-allow`));
});

test('23R1: a call whose input is no record is drawn as it is written, not as fields under an empty box', async t => {
  const plain = await card(t, () => {});
  const usual = cost(plain.frame());
  for (const input of ['A'.repeat(100000), ['rm', '-rf', 'build'], 7]) {
    const pane = await card(t, request => (request.input = input));
    pane.frame();
    pane.cx.elapse(1000);
    const from = performance.now();
    const root = pane.frame();
    // (As it was for the text: 120 to 500 ms a frame.)
    assert.ok(
      performance.now() - from < 100,
      `${Math.round(performance.now() - from)} ms`
    );
    assert.ok(
      cost(root) < usual + 1500,
      `${cost(root)} calls of the kit, the plain card ${usual}`
    );
    const said = texts(root);
    assert.ok(said.includes('Allow Bash?'), JSON.stringify(said.slice(-12)));
    assert.ok(!said.includes('Run this command?'));
    // What the call holds is in the box, from its start.
    const shown =
      typeof input === 'string'
        ? '"AAAAAAAA'
        : typeof input === 'number'
          ? '7'
          : '"rm"';
    assert.ok(
      said.some(text => text.includes(shown)),
      `${shown}: ${JSON.stringify(said.slice(-12))}`
    );
  }
});

test('23R1: what the log put where the middle of a long list of choices was is no choice', () => {
  const req = {
    requested_schema: {
      properties: {
        country: {
          type: 'string',
          enum: ['a', 'b', '… [900 items cut] …', 'y', 'z'],
          default: 'y',
        },
        team: {
          oneOf: [
            { const: 1, title: 'One' },
            '… [40 items cut] …',
            { const: 9, title: 'Nine' },
          ],
        },
      },
    },
  };
  const [country, team] = elicitFields(req);
  assert.deepEqual(
    country.options.map(o => o.value),
    ['a', 'b', 'y', 'z']
  );
  assert.equal(country.def, 'y');
  assert.equal(team.type, 'enum');
  assert.deepEqual(team.options, [
    { value: 1, label: 'One' },
    { value: 9, label: 'Nine' },
  ]);
  // (What it left out counts as choices the card does not show: 23C1.)
  assert.equal(elicitUnshown(req), 940);
});
