// tools/test.sh node test/pane13-agent.test.mjs
// 8S2, its second half: the "@" list offers the session's agents as "agent-<name>", and
// writes such a row bare also when it holds a ":" (a plugin's agent), where every other
// name with a ":" goes in quotation marks: bare, "server:uri" is a resource of an MCP
// server to Claude Code. A file of the folder named "agent-x:y" was taken for such a row
// by its first letters, and went bare: the file, and the resource "y" of a server named
// "agent-x". Only what the session itself names as an agent is written so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { agents, attached, resources } from './stubs/mentions.mjs';
import { realPane } from './stubs/pane.mjs';

const { applyMention, mention } = await import('../mod/input.js');

test('a file named "agent-x:y" that is no agent of the session goes in quotation marks', () => {
  assert.equal(mention('agent-x:y', { agents: [] }), '@"agent-x:y"');
  assert.equal(mention('agent-x:y', { agents: ['agent-plug:rev'] }), '@"agent-x:y"');
  assert.deepEqual(resources('look at @agent-x:y now'), ['agent-x:y'], 'bare: a resource too');
  assert.deepEqual(resources(`look at ${mention('agent-x:y', { agents: [] })} now`), []);
  assert.deepEqual(agents(`look at ${mention('agent-x:y', { agents: [] })} now`), []);
  assert.deepEqual(attached(`look at ${mention('agent-x:y', { agents: [] })} now`), ['agent-x:y'], 'the file alone');
});

test("an agent of the session is written bare as before, a plugin's with its \":\"", () => {
  const rows = ['agent-reviewer', 'agent-plug:rev'];
  assert.equal(mention('agent-plug:rev', { agents: rows }), '@agent-plug:rev');
  assert.equal(mention('agent-reviewer', { agents: rows }), '@agent-reviewer');
  assert.equal(mention('agent-notes.md', { agents: rows }), '@agent-notes.md', 'no ":": bare as any file');
  assert.equal(
    applyMention('ask @ag', { start: 4, query: 'ag' }, 7, 'agent-plug:rev', rows).text,
    'ask @agent-plug:rev '
  );
  // (Asked without the session's agents, as the daemon's twin is: by the first letters.)
  assert.equal(mention('agent-plug:rev'), '@agent-plug:rev');
});

// A text typed into the box, and its file search answered.
async function typed(c, cx, text) {
  const after = cx.timer.after;
  cx.timer.after = (_ms, fn) => fn(cx);
  c.setText(text, cx);
  await cx.settle();
  cx.timer.after = after;
}

test('the "@" list: the agent\'s row is written bare, the file\'s row in quotation marks', async t => {
  farSide({ bridge: { files: { items: ['agent-x:y'] } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.session.state.session.agents = ['plug:rev'];
  const c = v.composer;
  await typed(c, cx, '@agent');
  assert.deepEqual(c.fileItems, ['agent-plug:rev', 'agent-x:y']);
  c.listKey('tab', cx);
  assert.equal(c.text(), '@agent-plug:rev ');
  await typed(c, cx, '@agent');
  c.listKey('down', cx);
  c.listKey('tab', cx);
  assert.equal(c.text(), '@"agent-x:y" ');
});
