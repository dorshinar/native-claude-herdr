// tools/test.sh node test/scroll26b-rows.test.mjs
// 26T7: two lines of rows26's that no test of its files held (the tests lens' mutants
// N7 and N14 lived the 89 files it ran):
//   - mod/tools.js `decidedBy` without `Object.hasOwn`: a decision type named as what
//     every object has ("constructor", "toString", "__proto__") found a function, or
//     the root object, where the table has no row. What a person reads was the same
//     (the row and the card read `.says`, `.refused`, `.alone`, `.unsaid` of what they
//     get, and none of those is inherited): the promise that failed is the function's
//     own, "the table's row or null", which the next reader of it leans on;
//   - mod/rowviews.js `tell`: a view the kit cannot tell is given up. Held already by
//     test/viewtell.test.mjs, which the lens did not run ("…is given up: the pane draws
//     its row, once, and no frame loop follows"); here: after how many tries, and that
//     the kit is never asked for that row's view again.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { DECIDED, decidedBy, deniedReason } = await import('../mod/tools.js');
const { whySaid } = await import('../mod/askwords.js');

// What every object has, by name.
const INHERITED = [
  ...Object.getOwnPropertyNames(Object.prototype),
  '__proto__',
];
const denied = more => ({ name: 'Bash', input: {}, state: 'denied', ...more });

test('26T7: `decidedBy` is the table’s row or null: a type named as what every object has, or that is no text, has no row', () => {
  assert.ok(
    INHERITED.includes('constructor') && INHERITED.includes('toString')
  );
  for (const name of INHERITED)
    assert.equal(decidedBy(name), null, `a type named "${name}"`);
  for (const odd of [
    undefined,
    null,
    0,
    7,
    {},
    [],
    ['rule'],
    () => 'rule',
    true,
  ])
    assert.equal(decidedBy(odd), null, `a type that is ${typeof odd}`);
  for (const [name, row] of Object.entries(DECIDED))
    assert.equal(decidedBy(name), row, name);
});

test('26T7: the row and the card say of such a type what they say of a type they do not know, and no function’s text', () => {
  const unknown = 'no-such-type';
  const row = type => [
    deniedReason(denied({ deniedBy: type, deniedWhy: 'not here' })),
    deniedReason(denied({ deniedBy: type, deniedWhy: '' })),
  ];
  const card = type => [
    whySaid({ decision_reason_type: type, decision_reason: 'not here' }),
    whySaid({ decision_reason_type: type }),
    whySaid({
      decision_reason_type: type,
      decision_reason: 'dangerouslyDisableSandbox',
    }),
  ];
  assert.deepEqual(row(unknown), ['Refused: "not here"', '']);
  assert.deepEqual(card(unknown)[0], ['Claude Code says:', '"not here"']);
  for (const name of INHERITED) {
    assert.deepEqual(row(name), row(unknown), `the row, "${name}"`);
    assert.deepEqual(card(name), card(unknown), `the card, "${name}"`);
    const all = JSON.stringify([row(name), card(name)]);
    assert.doesNotMatch(all, /function|native code|\[object/, name);
  }
});

const view = (d, row) => d.v.rows.views.get(row)?.entity ?? null;
// The pane's own words for a row, in its last frame.
const ownWords = d =>
  d.seen.calls
    .slice(0, d.seen.own)
    .flatMap(([name, args]) => (name === 'markdown' ? [args[1]] : []));

test('26T7: a view the kit cannot tell is given up at the second try (the news’ own call, then the pane’s timer), and the kit is never asked for it again', () => {
  const d = drive(conversation(4), { strict: true });
  const row = {
    id: 'a-new',
    kind: 'text',
    rev: 1,
    text: 'One',
    streaming: true,
  };
  d.news([row]);
  const its = view(d, row);
  assert.ok(its, 'the row has a view of its own');
  // From here the kit takes "draw again" from nobody; every asking is counted.
  let asked = 0;
  Object.defineProperty(d.kit, 'fromNobody', {
    get() {
      asked += 1;
      return true;
    },
  });
  const more = word => {
    row.text += ` ${word}`;
    row.rev += 1;
    d.state.rev += 1;
    d.v.changed();
    d.draw(); // (throws "the pane never stops asking for frames" if it loops)
    d.run(300);
  };
  more('two');
  assert.equal(
    asked,
    2,
    'asked twice: by the news, then by the pane’s own timer'
  );
  assert.equal(d.v.rows.count.lost, 1);
  assert.equal(view(d, row), null, 'its view is gone');
  assert.equal(stateOf(its).released, true);
  assert.ok(ownWords(d).includes('One two'), 'the pane draws the row itself');
  // Whatever comes for that row from here on: the pane's own frame draws it, and
  // nothing is asked of the kit.
  for (const word of ['three', 'four', 'five', 'six', 'seven']) more(word);
  assert.equal(asked, 2, 'never asked again');
  assert.equal(d.v.rows.count.lost, 1);
  assert.ok(ownWords(d).includes('One two three four five six seven'));
  void d.v.close(d.cx);
});
