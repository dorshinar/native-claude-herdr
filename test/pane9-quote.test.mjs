// tools/test.sh node test/pane9-quote.test.mjs
// What a selection may be of, inside an agent's row. Of an agent's steps the last ones
// are read, and of the ones behind "earlier steps" the latest 120 for a whole selection
// (reading every step with its parts was 800 ms for an agent of 5,000). Once the person
// has "earlier steps" open, every step shows and can be selected, and a selection further
// back than that was not known as the conversation's: no Quote was offered for it. The
// steps further back are read as they were written, which costs nothing to speak of,
// within a bound of their own.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();

const { talked } = await import('./quote7-pane.mjs');
const { ids } = await import('../mod/rowparts.js');
const { Known, FAR } = await import('../mod/quote.js');

// An agent of `count` steps, each an answer of its own; `read()`: how often the steps'
// texts were read.
function agentOf(count, text = i => `Step number ${i} says so.`) {
  let read = 0;
  const steps = Array.from({ length: count }, (_, i) => {
    const said = text(i);
    const step = { id: `step:${i}`, kind: 'text', rev: 1 };
    Object.defineProperty(step, 'text', {
      enumerable: true,
      get() {
        read += 1;
        return said;
      },
    });
    return step;
  });
  const agent = {
    id: 'tool:agent',
    kind: 'tool',
    name: 'Agent',
    toolId: 'agent',
    rev: 1,
    state: 'done',
    input: { description: 'Count', prompt: 'Count far', subagent_type: 'x' },
    result: { content: 'done' },
    children: steps,
  };
  return { agent, read: () => read };
}

test("with an agent's earlier steps open, a selection in a step far back is the conversation's: it is offered for quoting", async () => {
  const t = await talked();
  const { v } = t;
  const { agent, read } = agentOf(5000);
  v.session.state.items.push(agent);
  v.open.set(ids.steps(ids.tool(v.key, agent)), true);
  const source = v.quote.prose('msg_1:0', agent.id, true);
  assert.ok(source.includes('Step number 0 says so.'), 'the first step');
  assert.ok(source.includes('Step number 2500 says so.'));
  assert.ok(source.includes('Step number 4999 says so.'));
  // In their order.
  assert.ok(
    source.indexOf('Step number 7 says so.') < source.indexOf('Step number 4000 says so.')
  );
  // Read as written: no step's text more than a few times, however many steps there are.
  assert.ok(read() <= 5000 + 1000, `the steps' texts were read ${read()} times`);
  // What the clipboard holds of such a step is the conversation's.
  const known = new Known();
  known.selected({ source: () => source, clip: 'what was there before' });
  assert.equal(known.offer('Step number 12 says'), 'Step number 12 says');
  assert.equal(known.offer('a secret copied elsewhere'), null);
});

test('with the earlier steps folded they do not show: nothing further back is read, as before', async () => {
  const t = await talked();
  const { v } = t;
  const { agent, read } = agentOf(5000);
  v.session.state.items.push(agent);
  const source = v.quote.prose('msg_1:0', agent.id, true);
  assert.equal(source.includes('Step number 0 says so.'), false);
  assert.ok(source.includes('Step number 4999 says so.'));
  assert.ok(read() <= 1000, `the steps' texts were read ${read()} times`);
});

test('what is read of the steps far back is bounded: the nearest of them, as many as fit', async () => {
  const t = await talked();
  const { v } = t;
  // Each step says 10,000 characters: FAR is so many steps.
  const fits = Math.floor(FAR / 10_000);
  const count = fits + 400;
  const { agent } = agentOf(count, i => `Step number ${i} says so. ${'x'.repeat(10_000 - 30)}`);
  v.session.state.items.push(agent);
  v.open.set(ids.steps(ids.tool(v.key, agent)), true);
  const source = v.quote.prose('msg_1:0', agent.id, true);
  assert.ok(source.includes(`Step number ${count - 1} says so.`));
  assert.ok(source.includes(`Step number ${count - 200} says so.`), 'one of the nearest of them');
  assert.equal(source.includes('Step number 0 says so.'), false, 'not the farthest');
  assert.ok(source.length <= FAR + 140 * 10_000 + 100_000, `${source.length} characters`);
});

test("an agent inside an agent's far steps: what its own steps say is read the same way", async () => {
  const t = await talked();
  const { v } = t;
  const { agent } = agentOf(400);
  agent.children[3] = {
    id: 'tool:inner',
    kind: 'tool',
    name: 'Agent',
    toolId: 'inner',
    rev: 1,
    state: 'done',
    input: { description: 'Dig', prompt: 'Dig' },
    result: { content: 'done' },
    children: [{ id: 'in:0', kind: 'text', rev: 1, text: 'The inner agent says this.' }],
  };
  agent.children[5] = { id: 'th:5', kind: 'thinking', rev: 1, text: 'A thought far back.' };
  v.session.state.items.push(agent);
  v.open.set(ids.steps(ids.tool(v.key, agent)), true);
  const source = v.quote.prose('msg_1:0', agent.id, true);
  assert.ok(source.includes('The inner agent says this.'));
  assert.ok(source.includes('A thought far back.'), 'a thought is text that can be selected too');
});
