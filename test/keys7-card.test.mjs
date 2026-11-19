// tools/test.sh node test/keys7-card.test.mjs
// A card that shows its call's input as JSON (a server's tool, a tool the pane has no
// words for) wrote that JSON out anew at every frame while it waited: 7 ms a frame for
// an input of 300 KB, only to throw it away (the lines drawn from it are kept).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

holdClock();

// An input that counts how often it is written out as JSON.
function counted() {
  const input = { query: 'select 1', rows: [1, 2, 3], toJSON: null };
  let times = 0;
  Object.defineProperty(input, 'toJSON', {
    enumerable: false,
    value() {
      times += 1;
      return { query: this.query, rows: this.rows };
    },
  });
  return { input, times: () => times };
}

for (const [what, tool_name] of [
  ["a server's tool", 'mcp__warehouse__run_query'],
  ['a tool the pane has no words for', 'SomeNewTool'],
]) {
  test(`${what}: the card writes its input out as JSON once, not at every frame`, async () => {
    farSide();
    const { input, times } = counted();
    const pane = await askingPane({ request: { tool_name, display_name: tool_name, input } });
    // (Drawn in its colours: a piece a text.)
    const words = texts(pane.draw()).join('');
    assert.match(words, /"query": "select 1"/, 'the input is drawn as JSON');
    const once = times();
    assert.ok(once >= 1);
    for (let i = 0; i < 5; i += 1) {
      pane.cx.elapse(1000);
      pane.draw();
    }
    assert.equal(times(), once, 'five more frames wrote nothing out again');
    assert.match(texts(pane.draw()).join(''), /"query": "select 1"/);
  });
}
