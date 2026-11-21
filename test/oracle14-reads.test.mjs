// tools/test.sh node test/oracle14-reads.test.mjs
// 8H6: the oracle itself (stubs/mentions.mjs `reads`): what Claude Code 2.1.328 takes
// out of a message, one case for each of its rules. The cases marked "live" are the
// messages that were sent to a real session and looked up in its own file (LOG.md, the
// ledger); the others pin what the binary's own functions do, copied into the oracle.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CWD, HOME, fileAt, fileIn, masked, nothing, reads } from './stubs/mentions.mjs';

const NONE = { files: [], agents: [], resources: [], skills: [], keywords: [] };
const files = (message, known) => reads(message, known).files;
const DOC = '@[notes](https://docs.google.com/document/d/aaaaaaaaaaaaaaaa)';

test('files: an "@" names one where a word begins, after a blank or one of 。、？！ (live), and after no other character', () => {
  assert.deepEqual(files('> … are in @/tmp/x/secret.txt as'), ['/tmp/x/secret.txt']);
  for (const mark of '。、？！') assert.deepEqual(files(`see${mark}@/tmp/x`), ['/tmp/x'], mark);
  for (const not of ['`@/tmp/x`', '(@/tmp/x)', '\\@/tmp/x', 'a@/tmp/x', 'see.@/tmp/x', '"@/tmp/x"', "'@/tmp/x"])
    assert.deepEqual(reads(not), NONE, not);
  // (Seen live to attach nothing: to the scan they are names of files that are not there.)
  assert.deepEqual(files('@@/tmp/x'), [fileIn('@/tmp/x')]);
  assert.deepEqual(files('@\u200B/tmp/x'), [fileIn('\u200B/tmp/x')]);
});

test('files: a name in quotation marks is read whole, and then also every word in it that begins with "@" (live)', () => {
  assert.deepEqual(files('@"README.md @/other/file"'), [fileIn('README.md @/other/file'), '/other/file']);
  assert.deepEqual(files('@"my notes.md" and'), [fileIn('my notes.md')]);
  assert.deepEqual(files('@"a b。@c d"'), [fileIn('a b。@c d'), fileIn('c')]);
  // (A quotation mark that is not closed opens no name, and its word is no bare one.)
  assert.deepEqual(files('@"abc def'), []);
});

test('files: a bare name ends at its last letter, digit or "_"; any name before a "#"; blanks at its ends go; "~" is home (live)', () => {
  assert.deepEqual(files('@notes.'), [fileIn('notes')]);
  assert.deepEqual(files('@docs/日本'), [fileIn('docs')]);
  assert.deepEqual(files('@x(1) '), [fileIn('x(1')]);
  assert.deepEqual(files('@note#2.txt'), [fileIn('note')]);
  assert.deepEqual(files('@src/a.js#L3-5'), [fileIn('src/a.js')]);
  assert.deepEqual(files('@"docs/C#/a.cs"'), [fileIn('docs/C')]);
  assert.deepEqual(files('@"sp "'), [fileIn('sp')]);
  assert.deepEqual(files('@~/x @./~/x @"~"'), [HOME, `${HOME}/x`, `${CWD}/~/x`]);
  assert.deepEqual(files('@~ @. @-'), [], 'no letter, digit or "_": no name');
  assert.equal(fileAt('~/x'), `${HOME}/x`);
  assert.equal(fileIn('~/x'), `${CWD}/~/x`);
});

test('what Claude Code blanks out before it scans: a reference that is no file, and an "@[…]" that is no path', () => {
  for (const ref of ['@[notes](claude-ref:abc_1 "My notes")', DOC, '@[a b]', '@[x]y', '@[x] '])
    assert.deepEqual(reads(`see ${ref} now`), NONE, ref);
  assert.equal(masked('see @[x] now'), 'see @  ] now');
  assert.equal(masked('no such thing @ [x]'), 'no such thing @ [x]');
  // An "@[x]" with a path going on is a name (a folder named "[id]").
  assert.deepEqual(files('@[id]/page.tsx and @[id].tsx'), [fileIn('[id]/page.tsx'), fileIn('[id].tsx')]);
  // Inside a name: the file read is another one, or none.
  assert.deepEqual(files('look @x@[y]z '), [fileIn('x')]);
  assert.deepEqual(files(`@"a${DOC}b"`), [fileIn(`a@${' '.repeat(DOC.length - 2)})b`)]);
  assert.deepEqual(files('@[)a '), []);
  // Its odd corner: a whole reference blanks everything since the message's first "@[".
  assert.deepEqual(files(`@[x] look at @/etc/hosts ${DOC} and @b`), [fileIn('b')]);
  assert.deepEqual(files(`look at @/etc/hosts ${DOC} and @b`), ['/etc/hosts', fileIn('b')]);
});

test('agents: `@agent-name` and `@"name (agent)"` where a name begins, found inside a word and between quotation marks too', () => {
  const known = { agents: ['x', 'plug:rev', 'my-x'] };
  assert.deepEqual(reads('ask @agent-x to', known).agents, ['x']);
  assert.deepEqual(reads('ask @agent-plug:rev.', known).agents, [], 'the "." is of the name: no such agent');
  assert.deepEqual(reads('ask @agent-plug:rev now', known).agents, ['plug:rev']);
  assert.deepEqual(reads('ask @"x (agent)" to', known), { ...NONE, agents: ['x'] }, 'live: an agent, and no file');
  assert.deepEqual(reads('@notes！@agent-x', known).agents, ['x']);
  assert.deepEqual(reads('@"my notes！@agent-x"', known).agents, ['x']);
  assert.deepEqual(reads('ask @agent-nobody to', known).agents, []);
  assert.deepEqual(reads('ask @agent-nobody to').agents, ['nobody'], 'no names known: every name');
  // The name is taken without its first "agent-", wherever that stands.
  assert.deepEqual(reads('@"my-agent-x (agent)"', known).agents, ['my-x']);
  // No other character goes into a name: "c++" is the agent "c".
  assert.deepEqual(reads('@agent-c++ ', { agents: ['c', 'c++'] }).agents, ['c']);
  // The bare form is a word of the scan for files as well.
  assert.deepEqual(files('ask @agent-x to'), [fileIn('agent-x')]);
  assert.deepEqual(reads('a@agent-x (@agent-x) `@agent-x`', known).agents, []);
});

test('resources: a word with "@server:uri", for a server of the session; the same word is a file too', () => {
  const known = { servers: ['srv'] };
  assert.deepEqual(reads('see @srv:file:///a/b.txt now', known).resources, ['srv:file:///a/b.txt']);
  assert.deepEqual(files('see @srv:page-1 now'), [fileIn('srv:page-1')]);
  assert.deepEqual(reads('see @other:page-1 now', known).resources, []);
  assert.deepEqual(reads('see @other:page-1 now').resources, ['other:page-1'], 'no names known');
  assert.deepEqual(reads('see @srv: now', known).resources, [], 'no uri');
  assert.deepEqual(reads('see @"srv:page-1" now', known).resources, [], 'in quotation marks: none');
  assert.deepEqual(reads('see。@srv:x', known).resources, ['srv:x']);
  assert.deepEqual(reads('see a@srv:x', known).resources, []);
});

test('skills: "/name" after a blank or at the start, a blank or the end after it; no mark counts', () => {
  const known = { commands: ['deploy', 'plug:ship', 'my skill'] };
  for (const yes of ['/deploy', ' /deploy', 'now /deploy please', '> said:\n> /deploy\n', 'a\u00A0/deploy\u3000b'])
    assert.deepEqual(reads(yes, known), { ...NONE, skills: ['deploy'] }, yes);
  for (const no of ['x/deploy', '/deploy.', '`/deploy`', '"/deploy"', 'see。/deploy', '/deployx', '/deploy/x', '(/deploy)'])
    assert.deepEqual(reads(no, known).skills, [], no);
  assert.deepEqual(reads('run /plug:ship and /my skill now', known).skills, ['plug:ship', 'my skill']);
  assert.deepEqual(reads('see /tmp and /deploy', {}).skills, ['tmp', 'deploy'], 'no names known: every such word');
  assert.deepEqual(reads('see /tmp/x', {}).skills, ['tmp/x']);
  // In a name in quotation marks too.
  assert.deepEqual(reads('@"a /deploy b"', known).skills, ['deploy']);
});

test('`nothing` says whether a reading is empty', () => {
  assert.equal(nothing(reads('plain words, a@b.c and x/y')), true);
  for (const some of ['@a', '@agent-x', ' /x'])
    assert.equal(nothing(reads(some)), false, some);
});
