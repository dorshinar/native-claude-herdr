// tools/test.sh node test/fold25-closed.test.mjs
// 25B's note: the fold's walk left about half a megabyte for each pane it made, and
// nobody had asked whether the product holds a closed pane the same way. It did, for a
// pane that shows a fixture (the tests' panes, a recording opened in the app): every
// pane's Agent is listed with the app's from the pane's first moment (agentabsent.js
// `copies`), `close()` took it off the list only past the line where a fixture's pane
// returns, and the Agent holds the pane: its rows, its views, its conversation, for as
// long as the app runs. (A pane of a conversation was let go of: `Agent.close`.)
import assert from 'node:assert/strict';
import test from 'node:test';

import { drive } from './drive.mjs';
import { walks } from './stubs/fold24-walk.mjs';
import { call, kids, person, words } from './stubs/fold24.mjs';

const { copies } = await import('../mod/agentabsent.js');

test("a closed pane of a fixture is no longer among the app's Agents: nothing holds its rows", async () => {
  const held = copies.size;
  const d = drive([person(0), call(1), call(2), call(3), words(9)]);
  assert.deepEqual(kids(d), ['u0', 'fold:tool:c1', 'a9']);
  assert.equal(copies.has(d.v.agent), true, 'listed while it is open');
  assert.equal(copies.size, held + 1);
  await d.v.close(d.cx);
  // (It stayed listed: 200 closed panes of 300 calls each were 56 MB held.)
  assert.equal(copies.has(d.v.agent), false);
  assert.equal(copies.size, held);
  assert.equal(d.v.agent.closed, true);
});

test('the fold’s walk closes its panes: no walk leaves one listed', () => {
  const held = copies.size;
  for (const how of [
    {},
    { kids: true, wide: true, log: true },
    { long: true },
    { stream: true },
    { stream: true, quiet: true },
  ]) {
    const result = walks(7000, 3, how);
    assert.equal(result.ran, 3);
    assert.equal(copies.size, held, JSON.stringify(how));
  }
});
