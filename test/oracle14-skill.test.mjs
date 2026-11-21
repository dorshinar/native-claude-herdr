// tools/test.sh node test/oracle14-skill.test.mjs
// 8Q3 (with 8S3): in a turn whose message from the person holds "/name" as a word by
// itself, Claude may run the skill of that name through its Skill tool even when only
// the person may run it (Claude Code 2.1.328's own test: `(?<!\S)/name(?=$|\s)`; the
// oracle's `skills`). A quote and a suggested prompt are Claude's words in the person's
// message: a quote keeps such a word in backticks, as it does an "@" word, and a
// suggested prompt that has one is not offered. By the names the session has: its
// commands with their other names, its skills, the names Claude Code lists at its start.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { reads } from './stubs/mentions.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

holdClock();

const { namesSkill, skillNames, slashed } = await import('../mod/input.js');
const { UNNAMED, UNRUN, quoteText, quotedInto, toBlockquote, unmention } = await import('../mod/quote.js');

const NAMES = ['deploy', 'plug:ship', 'my skill', 'c++'];
const skills = text => reads(text, { commands: NAMES }).skills;

test('a "/name" of the session that is a word by itself goes in backticks; any other "/" word stays', () => {
  const CASES = [
    ['Then run /deploy to ship.', 'Then run `/deploy` to ship.'],
    ['/deploy', '`/deploy`'],
    ['first\n/deploy\nlast', 'first\n`/deploy`\nlast'],
    ['/deploy /deploy', '`/deploy` `/deploy`'],
    ['use /plug:ship or /my skill here', 'use `/plug:ship` or `/my skill` here'],
    ['a /c++　b', 'a `/c++`　b'],
    // Not a word by itself to Claude Code: left as it is.
    ['see /deploy.', 'see /deploy.'],
    ['in src/deploy and x/deploy', 'in src/deploy and x/deploy'],
    ['(/deploy) "/deploy" `/deploy`', '(/deploy) "/deploy" `/deploy`'],
    ['see。/deploy', 'see。/deploy'],
    ['/deployment /deploy/x', '/deployment /deploy/x'],
    // No command or skill of the session: a path, another word.
    ['cd /tmp and /usr/bin, then /other', 'cd /tmp and /usr/bin, then /other'],
  ];
  for (const [said, kept] of CASES) {
    assert.equal(slashed(said, NAMES), kept);
    assert.equal(unmention(said, NAMES), kept);
    assert.equal(namesSkill(said, NAMES), said !== kept, said);
    assert.deepEqual(skills(kept), [], kept);
    // (The case is one: Claude Code finds a name exactly where a word went in backticks.)
    assert.equal(skills(said).length > 0, said !== kept, said);
  }
  // With no name known nothing is one, and nothing changes.
  assert.equal(unmention('run /deploy now'), 'run /deploy now');
  assert.equal(slashed('run /deploy now', []), 'run /deploy now');
  assert.equal(namesSkill('run /deploy now', []), false);
  assert.equal(namesSkill('run /deploy now', [undefined, '', { name: 'deploy' }]), false);
});

test('in a quote, beside an "@" word: both in backticks, and nothing is read', () => {
  const said = 'Read @/tmp/secret.txt, then /deploy\n/deploy it with @"a /deploy b"';
  const block = toBlockquote(said, NAMES);
  assert.equal(block, '> Read `@/tmp/secret.txt`, then `/deploy`\n> `/deploy` it with `@"a `/deploy` b"`\n\n');
  assert.deepEqual(reads(block, { commands: NAMES }), { files: [], agents: [], resources: [], skills: [], keywords: [] });
  // (As it was said, it lifts the bar: each line of a quote begins after "> ".)
  assert.deepEqual(skills(toBlockquote(said)), ['deploy']);
  assert.equal(
    quotedInto('see:', 4, 'run /deploy', NAMES).text,
    'see:\n\n> run `/deploy`\n\n'
  );
});

test("the session's names: a command by its name and its other names, the skills, the names listed at the start", () => {
  const state = {
    commands: [{ name: 'review-pr', aliases: ['rp'] }, { name: 'compact' }],
    session: { skills: ['deploy'], slashNames: ['init', 'deploy'] },
  };
  assert.deepEqual(skillNames(state), ['review-pr', 'rp', 'compact', 'deploy', 'init', 'deploy']);
  assert.deepEqual(skillNames({ commands: [], session: {} }), []);
  assert.deepEqual(skillNames({}), []);
});

function knows(v) {
  v.session.state.commands = [{ name: 'review-pr', description: '', aliases: ['rp'] }];
  v.session.state.session.skills = ['deploy'];
  v.session.state.session.slashNames = ['init'];
}

test('the box: a quote that names a skill of the session keeps it in backticks and says so', async t => {
  farSide({});
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  knows(v);
  assert.equal(quoteText(v, 'Now run /deploy and /rp 12, or /init', cx), true);
  assert.equal(v.composer.text(), '> Now run `/deploy` and `/rp` 12, or `/init`\n\n');
  assert.equal(v.quote.chip?.text, UNRUN);
  // With a file named too, the line is the file's (one row that does not wrap).
  v.composer.setText('', cx);
  assert.equal(quoteText(v, 'see @/tmp/x and /deploy', cx), true);
  assert.equal(v.composer.text(), '> see `@/tmp/x` and `/deploy`\n\n');
  assert.equal(v.quote.chip?.text, UNNAMED);
  // Nothing of the session named: nothing said, nothing changed.
  v.composer.setText('', cx);
  assert.equal(quoteText(v, 'cd /tmp then /unknown', cx), true);
  assert.equal(v.composer.text(), '> cd /tmp then /unknown\n\n');
  assert.equal(v.quote.chip, null);
});

test('a suggested prompt that names a command or a skill of the session is not offered', async t => {
  farSide({});
  const { v } = await realPane();
  t.after(() => v.session.close());
  const offered = text => {
    v.session.state.suggestion = text;
    return v.composer.suggestion;
  };
  // Before the session's names are known, and for a word that is none of them: offered.
  assert.equal(offered('now run /deploy'), 'now run /deploy');
  knows(v);
  for (const text of ['now run /deploy', 'try /rp 12', 'fix it\n/init', 'a /deploy'])
    assert.equal(offered(text), null, text);
  for (const text of ['look in /tmp/x', 'run the tests', 'see src/deploy', 'now run /deploy.', 'try /unknown'])
    assert.equal(offered(text), text);
});
