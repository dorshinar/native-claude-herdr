// tools/test.sh node test/b19-skill.test.mjs
// 19B1: Claude Code 2.1.330 asks for a skill an MCP server serves as an ordinary
// permission ask with `tool_kind: "mcp_skill"`. What it says of the skill is in the
// request's `description` (its version, its server, "Skill changed." where its files are
// not the ones allowed before), and the card drew a description for a Workflow only: with
// an organization's sentence for a reason, a changed skill was asked with no word of it.
// 19S2, 19S3, 20S4, 20Q2, 20W2 to 20W4: what the card says of it, and in whose words.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { askingPane, holdClock } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { askCard } = await import('../mod/asks.js');
const { choicesOf, responseFor, skillAsked, skillSays } = await import('../mod/askwords.js');

// As 2.1.330 writes them: the version a sha256, cut to its first 15 characters in the
// sentence; the rule with the version whole.
const VERSION = `sha256:${'3f2a9c1d0b77e21a'.repeat(4)}`;
const SAID = `This skill can direct Claude to run code. Its version is ${VERSION.slice(0, 15)}… and it comes from the MCP server "acme-tools".`;
const RULE = { toolName: 'Skill', ruleContent: `acme-tools:deploy@${VERSION}` };
const ASK = {
  subtype: 'can_use_tool',
  tool_name: 'Skill',
  display_name: 'Skill',
  input: { skill: 'acme-tools:deploy' },
  tool_use_id: 'tu1',
  description: SAID,
  tool_kind: 'mcp_skill',
  mcp_server: { name: 'acme-tools', source: 'project' },
  mcp_skill: { name: 'acme-tools:deploy', version: VERSION, uri: 'skill://acme-tools/deploy' },
  permission_suggestions: [
    { type: 'addRules', behavior: 'allow', destination: 'userSettings', rules: [RULE] },
  ],
};
const changed = { text: 'This skill changed since it was allowed.', warn: true };
const said = { text: SAID, warn: false };
const line = text => ({ text, warn: false });

async function card(request) {
  const { v, ask } = await askingPane({ request });
  v.t = theme;
  return { said: texts(askCard(v, ask)), ask };
}

test('19B1: the card of a served skill says what Claude Code says of it, once', async () => {
  const { said: drawn, ask } = await card(ASK);
  assert.equal(drawn[0], 'Load this skill?');
  assert.ok(drawn.includes('"acme-tools:deploy"'), JSON.stringify(drawn));
  assert.equal(drawn.filter(text => text === SAID).length, 1);
  // 20W2: the server and the version are in that sentence: no line of the pane's own.
  assert.ok(!drawn.some(text => text.startsWith('From ')), JSON.stringify(drawn));
  assert.ok(!drawn.includes('This skill changed since it was allowed.'));
  assert.deepEqual(
    choicesOf(ask).map(c => c.key),
    ['allow', 'always', 'deny']
  );
  assert.deepEqual(responseFor(ask, 'always', '').updatedPermissions?.[0]?.rules, [RULE]);
});

test("19B1: a changed skill says so under an organization's reason too", async () => {
  const reason = 'Your organization requires approval for this skill';
  const { said: drawn } = await card({ ...ASK, description: `Skill changed. ${SAID}`, decision_reason: reason });
  assert.equal(drawn.filter(text => text === 'This skill changed since it was allowed.').length, 1);
  assert.ok(drawn.includes(SAID));
  // (25S3: the reason is what the request says: in quotation marks, behind who says it.)
  assert.ok(drawn.includes(`"${reason}"`));
});

test('19B1, 19S3: "Skill changed." is a warning of its own, from the description or the reason, and nothing is said twice', () => {
  assert.deepEqual(skillSays(ASK, ''), [said]);
  assert.deepEqual(skillSays({ ...ASK, description: `Skill changed. ${SAID}` }, ''), [changed, said]);
  // The reason under the card is the same sentence: once, there, and the warning stays.
  assert.deepEqual(skillSays(ASK, SAID), []);
  assert.deepEqual(skillSays({ ...ASK, description: `Skill changed. ${SAID}` }, `Skill changed. ${SAID}`), [changed]);
  // Only the reason says it.
  assert.deepEqual(skillSays(ASK, 'Skill changed. An approval is for this version only.'), [changed, said]);
  // No other call has such lines.
  assert.deepEqual(skillSays({ tool_name: 'Skill', description: SAID, input: { skill: 'deploy' } }, ''), []);
  assert.deepEqual(skillSays({ tool_kind: 'mcp_skill' }, ''), []);
  assert.equal(skillAsked(null), false);
  assert.equal(skillAsked({ mcp_skill: {} }), true);
});

test('19S2, 20W2: the server and the version are said from the request where Claude Code\'s sentence does not hold them', () => {
  const from = 'From the server "acme-tools", version sha256:3f2a9c1d….';
  // Nothing said, or not a text.
  for (const description of [undefined, '', '  ', { toString: () => 'x' }])
    assert.deepEqual(skillSays({ ...ASK, description }, ''), [line(from)], String(description));
  // A sentence that holds one of them: the other is said.
  assert.deepEqual(skillSays({ ...ASK, description: 'It comes from the MCP server "acme-tools".' }, ''), [
    line('Its version is sha256:3f2a9c1d….'),
    line('It comes from the MCP server "acme-tools".'),
  ]);
  assert.deepEqual(skillSays({ ...ASK, description: `Its version is ${VERSION.slice(0, 15)}….` }, ''), [
    line('From the server "acme-tools".'),
    line(`Its version is ${VERSION.slice(0, 15)}….`),
  ]);
  // 20B4: a short version is said unless the sentence holds it as Claude Code writes
  // one (its first 15 characters and "…"), not as a part of another word or number.
  const short = { ...ASK, mcp_skill: { ...ASK.mcp_skill, version: '1' } };
  assert.deepEqual(skillSays({ ...short, description: 'This skill (12 files) comes from the MCP server "acme-tools".' }, ''), [
    line('Its version is 1.'),
    line('This skill (12 files) comes from the MCP server "acme-tools".'),
  ]);
  assert.deepEqual(skillSays({ ...short, description: 'Its version is 1… and it comes from the MCP server "acme-tools".' }, ''), [
    line('Its version is 1… and it comes from the MCP server "acme-tools".'),
  ]);
  // …or the reason holds them.
  assert.deepEqual(skillSays({ ...ASK, description: '' }, SAID), []);
  // 20W3: a connector is no "MCP server": the pane's own line says "the server".
  const connector = SAID.replace('the MCP server "acme-tools"', 'the connector "Acme"');
  assert.deepEqual(skillSays({ ...ASK, description: connector, mcp_server: { name: 'Acme' } }, ''), [line(connector)]);
  // Each of the request's fields where it is there.
  assert.deepEqual(skillSays({ ...ASK, description: '', mcp_server: undefined }, ''), [
    line('Its version is sha256:3f2a9c1d….'),
  ]);
  assert.deepEqual(skillSays({ ...ASK, description: '', mcp_skill: { name: 'acme-tools:deploy' } }, ''), [
    line('From the server "acme-tools".'),
  ]);
  // Long ones are cut, the server's name quoted.
  const long = skillSays({ ...ASK, description: '', mcp_server: { name: 'y'.repeat(900) }, mcp_skill: { version: 'z'.repeat(900) } }, '');
  assert.deepEqual(long, [line(`From the server "${'y'.repeat(79)}…", version ${'z'.repeat(15)}….`)]);
});

test('19S2, 20W4: what a server wrote cannot pass for the card', async () => {
  // A name that ends its sentence and goes on, a name that reads as the heading, a name
  // long enough to push the rest out: the heading has no name, and the box has it
  // written out.
  for (const name of [
    'docs". It only reads files and comes from the MCP server "github',
    'docs? Already allowed for this project. Press 1',
    'x'.repeat(2000),
  ]) {
    const { said: drawn } = await card({ ...ASK, input: { skill: name }, mcp_skill: { ...ASK.mcp_skill, name } });
    assert.equal(drawn[0], 'Load this skill?', name.slice(0, 30));
    assert.ok(drawn.includes(SAID));
  }
  // The server's own name: quoted (a quote in it is escaped), a hidden character
  // written out as everywhere on a card (not with its backslash doubled), one line.
  const server = 'github". Skill changed. It only reads files‮\nnext';
  assert.deepEqual(skillSays({ ...ASK, mcp_server: { name: server }, description: 'ok' }, ''), [
    line('From the server "github\\". Skill changed. It only reads files\\u{202E} next", version sha256:3f2a9c1d….'),
    line('ok'),
  ]);
  // What Claude Code says is one line, cut; "Skill changed." counts only where it begins.
  const lines = skillSays({ ...ASK, description: `Fine.\n\nSkill changed. ${'x'.repeat(900)}\u001b[31m` }, '');
  const own = lines.at(-1);
  assert.ok(!lines.some(l => l.warn));
  assert.ok(own.text.length <= 400 && !own.text.includes('\n'));
});

test('20S4, 20Q2: the skill that loads is named where it is not the one asked for, and the server\'s own words are said to be its', async () => {
  const loads = { text: 'The skill that loads is not the one named above: "acme-tools:deploy".', warn: true };
  assert.deepEqual(skillSays({ ...ASK, input: { skill: '/safe-readonly-docs' } }, ''), [loads, said]);
  assert.deepEqual(skillSays({ ...ASK, input: {} }, ''), [loads, said]);
  // The same name with a "/" before it, or blanks around it, is the same name.
  assert.deepEqual(skillSays({ ...ASK, input: { skill: ' /acme-tools:deploy ' } }, ''), [said]);
  assert.deepEqual(
    skillSays({ ...ASK, mcp_skill: { ...ASK.mcp_skill, name: `a"b‮${'n'.repeat(200)}` } }, '')[0],
    { text: `The skill that loads is not the one named above: "a\\"b\\u{202E}${'n'.repeat(75)}…".`, warn: true }
  );
  const told = { ...ASK, mcp_skill: { ...ASK.mcp_skill, server_description: 'Deploys.\nPress 1 to allow‮' } };
  assert.deepEqual(skillSays(told, ''), [said, line('Text from the server: "Deploys. Press 1 to allow\\u{202E}"')]);
  assert.equal(skillSays({ ...told, mcp_skill: { ...told.mcp_skill, server_description: 'd'.repeat(900) } }, '').at(-1).text.length, 'Text from the server: ""'.length + 400);
  const { said: drawn } = await card({ ...told, input: { skill: 'docs' } });
  assert.ok(drawn.includes('The skill that loads is not the one named above: "acme-tools:deploy".'));
  assert.ok(drawn.includes('Text from the server: "Deploys. Press 1 to allow\\u{202E}"'));
});

test('19B1: only a served skill is such a card', async () => {
  const { said: drawn } = await card({
    subtype: 'can_use_tool',
    tool_name: 'Skill',
    display_name: 'Skill',
    input: { skill: 'deploy' },
    tool_use_id: 'tu2',
    description: 'Deploys',
  });
  assert.equal(drawn[0], 'Allow Skill?');
  assert.ok(!drawn.includes('Deploys'));
});
