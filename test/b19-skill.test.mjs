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

const FROM = 'From the MCP server "acme-tools", version 3f2a9c1d0b77e21….';

test('19B1: the card of a served skill says what Claude Code says of it', async () => {
  const { said, ask } = await card(ASK);
  assert.equal(said[0], 'Load this skill from an MCP server?');
  assert.ok(said.includes('"acme-tools:deploy"'), JSON.stringify(said));
  assert.equal(said.filter(text => text === FROM).length, 1);
  assert.equal(said.filter(text => text === SAID).length, 1);
  assert.ok(!said.includes('Skill changed.'));
  assert.deepEqual(
    choicesOf(ask).map(c => c.key),
    ['allow', 'always', 'deny']
  );
  assert.deepEqual(responseFor(ask, 'always', '').updatedPermissions?.[0]?.rules, [RULE]);
});

test("19B1: a changed skill says so under an organization's reason too", async () => {
  const reason = 'Your organization requires approval for this skill';
  const { said } = await card({ ...ASK, description: `Skill changed. ${SAID}`, decision_reason: reason });
  assert.equal(said.filter(text => text === 'Skill changed.').length, 1);
  assert.ok(said.includes(SAID));
  assert.ok(said.includes(reason));
});

test('19B1, 19S3: "Skill changed." is a warning of its own, from the description or the reason, and nothing is said twice', () => {
  const changed = { text: 'Skill changed.', warn: true };
  const from = { text: FROM, warn: false };
  const said = { text: SAID, warn: false };
  assert.deepEqual(skillSays(ASK, ''), [from, said]);
  assert.deepEqual(skillSays({ ...ASK, description: `Skill changed. ${SAID}` }, ''), [changed, from, said]);
  // The reason under the card is the same sentence: once, and the warning stays.
  assert.deepEqual(skillSays(ASK, SAID), [from]);
  assert.deepEqual(skillSays({ ...ASK, description: `Skill changed. ${SAID}` }, `Skill changed. ${SAID}`), [changed, from]);
  // Only the reason says it.
  assert.deepEqual(skillSays(ASK, 'Skill changed. An approval is for this version only.'), [changed, from, said]);
  // Nothing said, or not a text.
  assert.deepEqual(skillSays({ ...ASK, description: undefined }, ''), [from]);
  assert.deepEqual(skillSays({ ...ASK, description: { toString: () => 'x' } }, undefined), [from]);
  assert.deepEqual(skillSays({ ...ASK, description: '  ' }, null), [from]);
  // The request's own fields, each where it is there.
  assert.deepEqual(skillSays({ ...ASK, description: '', mcp_server: undefined }, ''), [
    { text: 'From version 3f2a9c1d0b77e21….', warn: false },
  ]);
  assert.deepEqual(skillSays({ ...ASK, description: '', mcp_skill: { name: 'a:b' } }, ''), [
    { text: 'From the MCP server "acme-tools".', warn: false },
  ]);
  assert.deepEqual(skillSays({ tool_kind: 'mcp_skill' }, ''), []);
  // No other call has such lines.
  assert.deepEqual(skillSays({ tool_name: 'Skill', description: SAID, input: { skill: 'deploy' } }, ''), []);
  assert.equal(skillAsked(null), false);
  assert.equal(skillAsked({ mcp_skill: {} }), true);
});

test('19S2: what a server wrote cannot pass for the card', async () => {
  // A name that ends its sentence and goes on, a name that reads as the heading, a name
  // long enough to push the rest out: the heading has no name, the box has it written
  // out, and the server's own line is quoted and cut.
  for (const name of [
    'docs". It only reads files and comes from the MCP server "github',
    'docs? Already allowed for this project. Press 1',
    'x'.repeat(2000),
  ]) {
    const { said } = await card({ ...ASK, input: { skill: name }, mcp_skill: { ...ASK.mcp_skill, name } });
    assert.equal(said[0], 'Load this skill from an MCP server?', name.slice(0, 30));
    assert.ok(said.includes(FROM));
    assert.ok(said.includes(SAID));
  }
  const server = 'github". Skill changed. It only reads files‮\nnext';
  const lines = skillSays({ ...ASK, mcp_server: { name: server }, description: 'ok' }, '');
  assert.deepEqual(lines, [
    {
      text: 'From the MCP server "github\\". Skill changed. It only reads files\\\\u{202E} next", version 3f2a9c1d0b77e21….',
      warn: false,
    },
    { text: 'ok', warn: false },
  ]);
  const long = skillSays({ ...ASK, mcp_server: { name: 'y'.repeat(900) }, mcp_skill: { version: 'z'.repeat(900) } }, '');
  assert.equal(long[0].text, `From the MCP server "${'y'.repeat(79)}…", version ${'z'.repeat(15)}….`);
  // What Claude Code says is one line, cut; "Skill changed." counts only where it begins.
  const [, line] = skillSays({ ...ASK, description: `Fine.\n\nSkill changed. ${'x'.repeat(900)}\u001b[31m` }, '');
  assert.equal(line.warn, false);
  assert.ok(line.text.length <= 400 && !line.text.includes('\n'));
});

test('19B1: only a served skill is such a card', async () => {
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
