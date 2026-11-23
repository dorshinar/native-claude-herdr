// tools/test.sh node test/b19-skill.test.mjs
// 19B1: Claude Code 2.1.330 asks for a skill an MCP server serves as an ordinary
// permission ask with `tool_kind: "mcp_skill"`. What it says of the skill is in the
// request's `description` (its version, its server, "Skill changed." where its files are
// not the ones allowed before), and the card drew a description for a Workflow only: with
// an organization's sentence for a reason, a changed skill was asked with no word of it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { askCard } = await import('../mod/asks.js');
const { choicesOf, responseFor, skillAsked, skillSays } = await import('../mod/askwords.js');

const SAID =
  'This skill can direct Claude to run code. Its version is 3f2a9c1d0b77e21… and it comes from the MCP server "acme-tools".';
const RULE = { toolName: 'Skill', ruleContent: 'acme-tools:deploy@3f2a9c1d0b77e21aa' };
const ASK = {
  subtype: 'can_use_tool',
  tool_name: 'Skill',
  display_name: 'Skill',
  input: { skill: 'acme-tools:deploy' },
  tool_use_id: 'tu1',
  description: SAID,
  tool_kind: 'mcp_skill',
  mcp_server: { name: 'acme-tools', source: 'project' },
  mcp_skill: { name: 'acme-tools:deploy', version: '3f2a9c1d0b77e21aa', uri: 'skill://acme-tools/deploy' },
  permission_suggestions: [
    { type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [RULE] },
  ],
};

async function card(request) {
  const { v, ask } = await askingPane({ request });
  v.t = theme;
  return { said: texts(askCard(v, ask)), ask };
}

test('19B1: the card of a served skill names it and says what Claude Code says of it', async () => {
  const { said, ask } = await card(ASK);
  assert.equal(said[0], 'Load the skill acme-tools:deploy?');
  assert.equal(said.filter(text => text === SAID).length, 1);
  const choices = choicesOf(ask);
  assert.deepEqual(
    choices.map(c => c.key),
    ['allow', 'always', 'deny']
  );
  const always = responseFor(ask, 'always', '');
  assert.deepEqual(always.updatedPermissions?.[0]?.rules, [RULE]);
});

test('19B1: a changed skill says so under an organization\'s reason too', async () => {
  const changed = `Skill changed. ${SAID}`;
  const { said } = await card({
    ...ASK,
    description: changed,
    decision_reason: 'Your organization requires approval for this skill',
  });
  assert.ok(said.includes(changed), JSON.stringify(said));
  assert.ok(said.includes('Your organization requires approval for this skill'));
});

test('19B1: the line is a warning only for a changed skill, and is not said twice', () => {
  const skill = skillAsked(ASK);
  assert.deepEqual(skillSays(ASK, skill, ''), [{ text: SAID, warn: false }]);
  assert.deepEqual(skillSays({ ...ASK, description: `Skill changed. ${SAID}` }, skill, ''), [
    { text: `Skill changed. ${SAID}`, warn: true },
  ]);
  // The reason under the card is the same sentence: once.
  assert.deepEqual(skillSays(ASK, skill, SAID), []);
  // Nothing said, or not a text.
  assert.deepEqual(skillSays({ ...ASK, description: undefined }, skill, ''), []);
  assert.deepEqual(skillSays({ ...ASK, description: { toString: () => 'x' } }, skill, ''), []);
  assert.deepEqual(skillSays({ ...ASK, description: '  ' }, skill, ''), []);
});

test('19B1: what the server wrote is one line, cut, with nothing hidden in it', () => {
  const skill = skillAsked(ASK);
  const [line] = skillSays(
    { ...ASK, description: `Fine.\n\nSkill changed. ‮${'x'.repeat(900)}\u001b[31m` },
    skill,
    ''
  );
  assert.equal(line.warn, false);
  assert.ok(line.text.length <= 400);
  assert.ok(!line.text.includes('\n'));
  assert.ok(line.text.includes('\\u{202E}'));
});

test('19B1: only a served skill is such a card', async () => {
  assert.equal(skillAsked({ tool_name: 'Skill', input: { skill: 'deploy' } }), null);
  assert.equal(skillAsked(null), null);
  assert.equal(skillAsked({ tool_kind: 'mcp_skill', input: {} }), 'of an MCP server');
  assert.equal(skillAsked({ mcp_skill: { name: 7 } }), 'of an MCP server');
  assert.equal(skillAsked({ mcp_skill: {}, input: { skill: 'a:b' } }), 'a:b');
  const { said } = await card({
    subtype: 'can_use_tool',
    tool_name: 'Skill',
    display_name: 'Skill',
    input: { skill: 'deploy' },
    tool_use_id: 'tu2',
    description: 'Deploys',
  });
  assert.equal(said[0], 'Allow Skill?');
  assert.ok(!said.includes('Deploys'));
});

test('19B1: a name with a hidden character is written out in the heading', async () => {
  const name = 'acme‮tools:deploy';
  const { said } = await card({
    ...ASK,
    input: { skill: name },
    mcp_skill: { ...ASK.mcp_skill, name },
  });
  assert.equal(said[0], 'Load the skill acme\\u{202E}tools:deploy?');
});
