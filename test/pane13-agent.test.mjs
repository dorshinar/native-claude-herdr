// tools/test.sh node test/pane13-agent.test.mjs
// 8S2, its second half: the "@" list offers the session's agents as "agent-<name>", and
// writes such a row bare also when it holds a ":" (a plugin's agent), where every other
// name with a ":" goes in quotation marks: bare, "server:uri" is a resource of an MCP
// server to Claude Code. A file of the folder named "agent-x:y" was taken for such a row
// by its first letters, and went bare: the file, and the resource "y" of a server named
// "agent-x". Only what the session itself names as an agent is written so.
// oracle14 (8C5, 8H6): a file is never written as an agent, whatever its name: a name
// that begins with "agent-" goes in quotation marks (bare, "@agent-x/notes.md" names the
// session's agent "x" too), and an agent's row has a function of its own (input.js
// `agentMention`), which has no row for a name Claude Code would not read whole.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { fileIn, reads } from './stubs/mentions.mjs';
import { realPane } from './stubs/pane.mjs';
import { elements } from './stubs/tree.mjs';

const { agentMention, applyMention, mention } = await import('../mod/input.js');

const KNOWN = { agents: ['x', 'x:y', 'plug:rev', 'reviewer'], servers: ['agent-x', 'srv'], commands: [] };
const NONE = { files: [], agents: [], resources: [], skills: [], keywords: [] };

test('a file whose name begins with "agent-" goes in quotation marks: the file alone, no agent and no resource', () => {
  // (Bare, each is read as more than the file.)
  assert.deepEqual(reads('look at @agent-x:y now', KNOWN), {
    ...NONE,
    files: [fileIn('agent-x:y')],
    agents: ['x:y'],
    resources: ['agent-x:y'],
  });
  assert.deepEqual(reads('look at @agent-x/notes.md now', KNOWN).agents, ['x']);
  for (const name of ['agent-x:y', 'agent-x', 'agent-x/notes.md', 'agent-reviewer.md', 'agent-plug:rev']) {
    assert.equal(mention(name), `@"${name}"`);
    assert.deepEqual(
      reads(`look at ${mention(name)} now`, KNOWN),
      { ...NONE, files: [fileIn(name)] },
      name
    );
  }
  // (Only at the name's start: an agent is named where a name begins.)
  assert.equal(mention('docs/agent-x.md'), '@docs/agent-x.md');
});

test("an agent of the session is written bare, a plugin's with its \":\"; a name Claude Code would cut short has no row", () => {
  assert.equal(agentMention('reviewer'), '@agent-reviewer');
  assert.equal(agentMention('plug:rev'), '@agent-plug:rev');
  assert.equal(agentMention('a.b-c_d@e'), '@agent-a.b-c_d@e');
  const rows = ['agent-reviewer', 'agent-plug:rev'];
  assert.equal(
    applyMention('ask @ag', { start: 4, query: 'ag' }, 7, 'agent-plug:rev', rows).text,
    'ask @agent-plug:rev '
  );
  assert.deepEqual(reads('ask @agent-plug:rev ', { ...KNOWN, servers: ['srv'] }).agents, ['plug:rev']);
  // The same string picked as a file (no row of the session's): in quotation marks.
  assert.equal(
    applyMention('ask @ag', { start: 4, query: 'ag' }, 7, 'agent-plug:rev', []).text,
    'ask @"agent-plug:rev" '
  );
  // Claude Code takes letters, digits and `_:.@-` after "@agent-": of "c++" it would
  // read the agent "c", of "my agent" the agent "my", and "é" ends a name.
  assert.deepEqual(reads('ask @agent-c++ now', { agents: ['c', 'c++'] }).agents, ['c']);
  for (const name of ['c++', 'my agent', 'a/b', 'café', 'x#1', 'q"', '', 'a。b', 'x (agent)'])
    assert.equal(agentMention(name), null, JSON.stringify(name));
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

test('8C5 the "@" list has no row for an agent whose name Claude Code would cut short, and one row where a file has an agent\'s very name', async t => {
  farSide({
    bridge: { files: { items: ['agent-rev', 'agent-notes.md', 'agent-my agent', 'src/agent.js'] } },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  v.session.state.session.agents = ['rev', 'my agent', 'c++', 'ok.1'];
  const c = v.composer;
  assert.deepEqual(c.agentRows(), ['agent-rev', 'agent-ok.1']);
  await typed(c, cx, '@agent');
  // The agents first, then the files: "agent-rev" once (the agent), and the file
  // "agent-my agent" as the file it is.
  assert.deepEqual(c.fileItems, [
    'agent-rev',
    'agent-ok.1',
    'agent-notes.md',
    'agent-my agent',
    'src/agent.js',
  ]);
  // Only the agents' rows have the agent's picture.
  const pictures = elements(v.render(cx))
    .map(el => /icons\/(bot|file|folder)\.svg$/.exec(String(el.args[0]))?.[1])
    .filter(Boolean);
  assert.deepEqual(pictures, ['bot', 'bot', 'file', 'file', 'file']);
  // A row taken (a click on it, or Tab with the pick on it).
  const pick = async row => {
    await typed(c, cx, '@agent');
    c.menu().take(row, cx);
    return c.text();
  };
  assert.equal(await pick('agent-rev'), '@agent-rev ');
  assert.equal(await pick('agent-ok.1'), '@agent-ok.1 ');
  assert.equal(await pick('agent-notes.md'), '@"agent-notes.md" ');
  assert.equal(await pick('agent-my agent'), '@"agent-my agent" ');
  const known = { agents: v.session.state.session.agents, servers: [], commands: [] };
  assert.deepEqual(reads(await pick('agent-my agent'), known), {
    ...NONE,
    files: [fileIn('agent-my agent')],
  });
  assert.deepEqual(reads(await pick('agent-notes.md'), known), {
    ...NONE,
    files: [fileIn('agent-notes.md')],
  });
});
