// What a click on a card sends to Claude Code.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { choicesOf, responseFor, guarded, saidSuggestions } = await import('../mod/asks.js');

const allowRule = { type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'ls' }] };
const denyRule = { type: 'addRules', behavior: 'deny', destination: 'userSettings', rules: [{ toolName: 'Bash' }] };
const ask = (over = {}) => ({
  id: 'a',
  kind: 'permission',
  request: { tool_name: 'Bash', input: { command: 'ls' }, permission_suggestions: [allowRule], ...over },
});

test('allow sends the input back; always adds only what the card described', () => {
  assert.deepEqual(responseFor(ask(), 'allow'), { behavior: 'allow', updatedInput: { command: 'ls' } });
  const always = responseFor(ask({ permission_suggestions: [allowRule, denyRule] }), 'always');
  assert.deepEqual(always.updatedPermissions, [allowRule]);
  assert.deepEqual(saidSuggestions([denyRule]), []);
});

test('the scope of a standing rule comes first in its label', () => {
  const always = choicesOf(ask()).find(c => c.key === 'always');
  assert.match(always.detail, /^in this project \(local\): Bash\(ls\)$/);
  assert.equal(always.wrap, true);
});

test('a request that asks for no standing rule gets none; one that asks for care is guarded', () => {
  const careful = ask({ suppress_always_allow_rule: true, default_to_no: true });
  assert.deepEqual(choicesOf(careful).map(c => c.key), ['allow', 'deny']);
  assert.equal(guarded(careful), true);
  assert.equal(guarded(ask()), false);
  assert.equal(responseFor(careful, 'always').updatedPermissions, undefined);
});

test('a "no" carries the words given with it', () => {
  const said = responseFor(ask(), 'deny', '  not this one ');
  assert.equal(said.behavior, 'deny');
  assert.match(said.message, /The user said:\nnot this one$/);
  assert.equal(said.feedback, 'not this one');
  assert.equal(responseFor(ask(), 'deny').feedback, null);
});

test('approving a plan sets no mode (the mode before planning comes back); accept-edits sets it', () => {
  const plan = { id: 'p', kind: 'plan', request: { tool_name: 'ExitPlanMode', input: { plan: 'x' } } };
  assert.deepEqual(choicesOf(plan).map(c => c.key), ['approve', 'accept-edits', 'deny']);
  assert.equal(new Set(choicesOf(plan).map(c => c.label)).size, 3, 'three different labels');
  assert.equal(responseFor(plan, 'approve').updatedPermissions, undefined);
  assert.deepEqual(responseFor(plan, 'accept-edits').updatedPermissions, [
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
  ]);
  assert.match(responseFor(plan, 'deny', 'smaller').message, /keep planning\. The user said:\nsmaller$/);
});
