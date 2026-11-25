// Words of the pane: one name for the program ("Claude Code") and for what the person
// has open ("conversation"), counts said as counts ("1 more line"), and commands that keep
// what was typed after them.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts, theme } from './stubs/tree.mjs';

holdClock();

const { choicesOf } = await import('../mod/askwords.js');
const { COMMANDS, TERMINAL_ONLY, needsLogin } =
  await import('../mod/commands.js');
const { sheetView } = await import('../mod/sheet.js');
const { describe } = await import('../mod/tools.js');
const { Session, whyNot } = await import('../mod/transport.js');

const said = (v, cx) => texts(v.render(cx));

async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

async function typed(text, { fixture } = {}) {
  const far = farSide();
  const { v, cx } = await realPane({ fixture });
  v.composer.setValue(text);
  await v.composer.submit(cx);
  await cx.settle();
  return { far, v, cx };
}

test('"Always allow" for now says "this conversation", not "this session"', () => {
  const rule = {
    type: 'addRules',
    behavior: 'allow',
    destination: 'session',
    rules: [{ toolName: 'Bash', ruleContent: 'ls' }],
  };
  const always = choicesOf({
    kind: 'permission',
    request: { permission_suggestions: [rule] },
  })[1];
  assert.equal(always.detail, 'this conversation: Bash(ls)');
});

test('one of something is said as one: an earlier step, a line more', async () => {
  farSide();
  const { v, cx } = await realPane();
  const step = i => ({
    id: `tool:s${i}`,
    kind: 'tool',
    toolId: `s${i}`,
    name: 'Read',
    rev: 1,
    state: 'done',
    input: { file_path: `/w/f${i}` },
    result: { content: 'x' },
  });
  const agent = n => ({
    id: 'tool:agent',
    kind: 'tool',
    toolId: 'agent',
    name: 'Agent',
    rev: 1,
    state: 'running',
    input: { description: 'look around', prompt: 'look' },
    children: Array.from({ length: n }, (_, i) => step(i)),
  });
  v.session.state.items.push(agent(16));
  assert.ok(said(v, cx).includes('1 earlier step'), said(v, cx).join(' | '));
  v.session.state.items.splice(0, 1, agent(17));
  v.cache.clear();
  assert.ok(said(v, cx).includes('2 earlier steps'));
  // What a skill told Claude, past its first 60 lines.
  const loaded = n =>
    Array.from({ length: n }, (_, i) => `line ${i}`).join('\n');
  const skill = n =>
    describe(
      {
        name: 'Skill',
        input: { skill: 'x' },
        loaded: loaded(n),
        state: 'done',
      },
      '/w'
    );
  assert.match(skill(61).text, /… 1 more line is not shown$/);
  assert.match(skill(62).text, /… 2 more lines are not shown$/);
});

test('the lists over the box say what each key does: runs, completes, closes', async () => {
  farSide();
  const { v, cx } = await realPane();
  // (/add-dir <folder> is highlighted, and Enter only writes its name: the line said
  // "↵ runs" of it, 26H8. Under a row that runs it says so: test/list26-foot.)
  v.composer.setText('/', cx);
  assert.ok(
    said(v, cx).includes('↵ or tab completes · esc closes'),
    said(v, cx).join(' | ')
  );
  v.composer.setText('/cle', cx);
  assert.ok(
    said(v, cx).includes('↵ runs · tab completes · esc closes'),
    said(v, cx).join(' | ')
  );
  // The prompts typed before (Ctrl+R).
  v.composer.setText('', cx);
  v.composer.prompts = ['fix the tests', 'tidy the words'];
  v.composer.openSearch(cx);
  await cx.settle();
  assert.ok(
    said(v, cx).includes('↵ puts it in the box · esc closes'),
    said(v, cx).join(' | ')
  );
});

test('/fork and /background keep the words typed after them in the box, as /plan does', async () => {
  const restart = o => `restart ${JSON.stringify(o)}`;
  const fork = await typed('/fork and try the other way', {
    fixture: 'tools.jsonl',
  });
  assert.deepEqual(fork.far.sent(), [
    restart({ resume: true, fork: true, reason: 'fork' }),
  ]);
  assert.equal(fork.v.composer.text(), 'and try the other way');
  const alias = await typed('/branch and try the other way', {
    fixture: 'tools.jsonl',
  });
  assert.equal(alias.v.composer.text(), 'and try the other way');
  // Nothing to copy yet: the words stay as well, under the line that says why.
  const early = await typed('/fork and try the other way');
  assert.equal(early.v.error, 'The conversation has not started yet');
  assert.equal(early.v.composer.text(), 'and try the other way');
  const background = await typed('/background and look at the logs meanwhile');
  assert.deepEqual(background.far.sent(), ['control background_tasks wait=10']);
  assert.equal(background.v.composer.text(), 'and look at the logs meanwhile');
  // Bare, each leaves the box empty.
  assert.equal(
    (await typed('/fork', { fixture: 'tools.jsonl' })).v.composer.text(),
    ''
  );
  assert.equal((await typed('/background')).v.composer.text(), '');
  // The terminal has a /fork of its own: the pane's is its /branch, and says so.
  assert.equal(
    COMMANDS.find(c => c.name === 'fork').description,
    "Go on in a copy of this conversation (the terminal's /branch); this one stays in /resume"
  );
});

test("the terminal's own screens are known by their other names too", async () => {
  for (const name of ['android', 'ios', 'app', 'share'])
    assert.equal(TERMINAL_ONLY.has(name), true, name);
  // (26H11: not /doctor's "checkup": 2.1.331 runs that one headless.)
  assert.equal(TERMINAL_ONLY.has('checkup'), false);
  // (24C2: a send nobody pressed for goes as typed; his Enter on one opens a
  // terminal: test/term24b-one.test.mjs. The pane said "/share opens a screen in
  // the terminal. /terminal continues this conversation there.")
  const { far, v } = await typed('/share');
  assert.deepEqual(far.sent(), ['user /share']);
  assert.equal(v.composer.error, null);
  // /app is /desktop: it needs the same login.
  assert.equal(
    needsLogin('app', { apiProvider: 'vertex' }),
    needsLogin('desktop', { apiProvider: 'vertex' }).replace(
      '/desktop',
      '/app'
    )
  );
  assert.match(
    needsLogin('app', { apiProvider: 'vertex' }),
    /needs a claude\.ai login/
  );
});

test('the program is "Claude Code" wherever the pane names it', async () => {
  farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  // Starting.
  v.session.link = 'connecting';
  assert.ok(
    said(v, cx).includes('Starting Claude Code…'),
    said(v, cx).join(' | ')
  );
  // A conversation that went to a terminal: the note under the rows, a sheet, a refusal.
  v.session.link = 'stopped';
  v.session.wentToTerminal();
  const note =
    'This conversation went to a terminal. A message here brings it back: quit Claude Code there first.';
  assert.ok(said(v, cx).includes(note), said(v, cx).join(' | '));
  await v.runLocal('mcp', '', cx);
  await cx.settle();
  assert.ok(
    texts(sheetView(v, theme)).some(line =>
      /A message here brings it back: quit Claude Code there first\.$/.test(
        line
      )
    ),
    texts(sheetView(v, theme)).join(' | ')
  );
  assert.equal(
    whyNot({ handedOff: true }),
    'this conversation is in a terminal: a message here brings it back (quit Claude Code there first)'
  );
});

test('a message that met the hand-over to a terminal is told to be sent again; anything else, that a message brings it back', async () => {
  const ASLEEP = {
    alive: false,
    log: true,
    meta: { state: 'stopped', session_id: 'S' },
  };
  const AWAKE = {
    alive: true,
    log: true,
    meta: { state: 'idle', session_id: 'S' },
  };
  const handed = {
    ...ASLEEP,
    meta: { ...ASLEEP.meta, handed_off: 'terminal' },
  };
  const far = farSide({
    bridge: { status: () => (far.daemon === 'dead' ? handed : AWAKE) },
    ops: {
      user() {
        far.daemon = 'dead';
        return {
          ok: false,
          error: 'this conversation is being put to sleep: send that again',
        };
      },
    },
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  let failed = null;
  s.user({ text: 'one more thing', takeBack: true }).catch(e => (failed = e));
  for (let turn = 0; turn < 30; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
  s.tick(Date.now() + 2000); // the pane's clock
  await until('it was refused', () => failed !== null);
  assert.equal(
    failed.message,
    'this conversation just went to a terminal: send that again to bring it back (quit Claude Code there first)'
  );
  // What is no message of the person's does not bring it back, sent again or not.
  await assert.rejects(() => s.send({ op: 'restart', resume: true }, 1000), {
    message:
      'this conversation is in a terminal: a message here brings it back (quit Claude Code there first)',
  });
  assert.equal(far.started(), false);
});
