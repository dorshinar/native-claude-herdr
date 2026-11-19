// tools/test.sh node test/pane9-show.test.mjs
// "Show in conversation" unfolds what hides the call it brings into view (findbar.js
// `bringRow`): the rows that were unfolded are told at once. The line that did it there
// (`v.userScrolled?.()`) said something else: of what it did, the scroll's part was undone
// by the lines after it, and what was left, telling the rows' own views, went unsaid and
// untested. Without it the row is drawn a frame late, folded in the frame that puts it
// at the top.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conversation, drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { ids } = await import('../mod/rowparts.js');

const step = n => ({
  id: `tool:s${n}`,
  kind: 'tool',
  toolId: `s${n}`,
  name: 'Bash',
  rev: 1,
  state: 'done',
  parent: 'ag',
  input: { command: `echo ${n}`, description: `Step ${n}` },
  result: { content: `out ${n}` },
});

test('show: a step inside an agent: the agent\'s row is unfolded and its own view is told in that call, not a frame later', () => {
  const kids = Array.from({ length: 6 }, (_, n) => step(n));
  const agent = {
    id: 'tool:ag',
    kind: 'tool',
    toolId: 'ag',
    name: 'Agent',
    rev: 1,
    state: 'done',
    input: { description: 'Look around', prompt: 'Look' },
    result: { content: 'done', structured: { agentId: 'agent1' } },
    children: kids,
  };
  const rows = conversation(8);
  rows.splice(4, 0, agent);
  const d = drive(rows, { rowH: 40 });
  d.state.tools.set('ag', agent);
  for (const kid of kids) d.state.tools.set(kid.toolId, kid);
  d.draw();
  d.run(500);
  const its = d.v.rows.views.get(agent)?.entity;
  assert.ok(its, "the agent's row has a view of its own");
  assert.equal(stateOf(its).dirty, false);
  const draws = stateOf(its).draws;

  d.v.showRow(d.cx, kids[5]);
  assert.equal(d.v.open.get(ids.tool(d.v.key, agent)), true, 'unfolded');
  assert.equal(stateOf(its).dirty, true, 'and told now');
  d.run(2000);
  assert.ok(stateOf(its).draws > draws);
  assert.equal(d.first(), 'tool:ag');
});
