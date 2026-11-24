import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23b-c5.test.mjs
// 23C5 (pass 23's thermo lens): `land` asked two things of the place a paste was keyed
// at: do the words that were selected then still stand there (`stands`), and is that
// very stretch selected now (`same`). The second decided one state, which no test
// held: his key over what the paste was keyed over wrote the same letter, and he
// selected it again: the paste took the place of his new letter, which it leaves where
// he did not select it again. What he selects after the key decides nothing now: the
// paste takes the place of what was selected at its key while those words stand as
// they stood, and else goes in at the place.
// Red before: 1 of 5 (the same letter typed over it and selected again: "x AA y").
import { FAR, over, typedOver } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

for (const [name, text, sel, typed, after, box] of [
  // His key wrote the letter that stood there: it is his new key (boxmarks.js `rewritten`).
  ['the same letter typed over it', 'x a y', [2, 3], 'a', null, 'x AAa y'],
  ['the same letter typed over it, and selected again', 'x a y', [2, 3], 'a', [2, 3], 'x AAa y'],
  // Other words of the same length, and the stretch selected again.
  ['other words typed over it, and selected again', 'fix foo now', [4, 7], 'bar', [4, 7], 'fix AAbar now'],
  // What stays: the words untouched, whatever is selected now.
  ['nothing typed, the same words selected', 'x a y', [2, 3], '', [2, 3], 'x AA y'],
  ['nothing typed, other words selected', 'x a y', [2, 3], '', [4, 5], 'x AA y'],
])
  test(`23C5: a paste keyed over a selection, ${name}: ${JSON.stringify(box)}`, async t => {
    const m = await onMac(t, FAR);
    m.put(text);
    m.c.setRange({ start: sel[0], end: sel[1] });
    await m.paste('AA');
    for (const [i, letter] of [...typed].entries())
      typedOver(m, i ? m.c.range() : { start: sel[0], end: sel[1] }, letter);
    if (after) m.c.setRange({ start: after[0], end: after[1] });
    await m.lands('');
    await over(m);
    assert.equal(m.c.text(), box);
  });
