// tools/test.sh node test/rows16-task.test.mjs
// Pass 16, the rows lens. 16B1: the line of a task's end showed Claude Code's entities
// raw ('Dynamic workflow "Review &amp; fix &lt;PR&gt;" completed'). 16B3: what a
// workflow returned is the daemon's word in either order of the two tellings.
import assert from 'node:assert/strict';
import test from 'node:test';

const { apply, createState } = await import('../mod/store.js');

const news = (id, summary, more = '') => ({
  type: 'user',
  uuid: `u-${id}`,
  origin: { kind: 'task-notification' },
  message: {
    role: 'user',
    content: `<task-notification>\n<task-id>${id}</task-id>\n<tool-use-id>toolu_${id}</tool-use-id>\n<output-file>/tmp/x</output-file>\n<status>completed</status>\n<summary>${summary}</summary>\n${more}</task-notification>`,
  },
});
const notices = state =>
  state.items.filter(i => i.kind !== 'tool' && i.kind !== 'assistant' && i.kind !== 'user').map(i => i.text);

test("16B1: the line of a task's end says `&`, `<` and `>` as they were written", () => {
  for (const [summary, shown] of [
    ['Background command "make &amp;&amp; make test &gt; log" completed (exit code 0)', 'Background command "make && make test > log" completed (exit code 0)'],
    ['Dynamic workflow "Review &amp; fix &lt;PR&gt;" completed', 'Dynamic workflow "Review & fix <PR>" completed'],
    ['Agent "plain words" completed', 'Agent "plain words" completed'],
  ]) {
    const state = createState();
    apply(state, { s: 1, t: 1, k: 'h', d: news('b1', summary) });
    assert.deepEqual(notices(state), [shown]);
  }
});

const started = { type: 'system', subtype: 'task_started', task_id: 'w1', tool_use_id: 'toolu_w1', task_type: 'local_workflow', workflow_name: 'probe', description: 'A run', prompt: 'x' };
const ended = result => ({ type: 'system', subtype: 'task_notification', task_id: 'w1', tool_use_id: 'toolu_w1', status: 'completed', summary: 'Dynamic workflow "A run" completed', workflow_result: result });
const told = news('w1', 'Dynamic workflow "A run" completed', '<result>"if (a &gt; b &amp;&am</result>\n<usage><agent_count>1</agent_count><done>1</done></usage>\n');

test("16B3: what a workflow returned is the daemon's word, whichever of the two tellings came first", () => {
  const whole = JSON.stringify('if (a > b && c < d)');
  const live = createState();
  apply(live, { s: 1, t: 1, k: 'c', d: started });
  apply(live, { s: 2, t: 2, k: 'c', d: ended(whole) });
  apply(live, { s: 3, t: 3, k: 'h', d: told });
  const back = createState();
  apply(back, { s: 1, t: 1, k: 'h', d: told });
  apply(back, { s: 2, t: 2, k: 'c', d: started });
  apply(back, { s: 3, t: 3, k: 'c', d: ended(whole) });
  assert.equal(live.tasks.get('w1').report, whole);
  assert.equal(back.tasks.get('w1').report, whole, 'read back: the message came first, and its cut ends inside an entity');
});
