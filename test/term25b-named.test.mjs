// tools/test.sh node test/term25b-named.test.mjs
// 25C3. Enter asked `named` whether a line is a command of the terminal's, and then
// `needsLogin` by the NAME ALONE: the row went from one to the other through a variable
// of commands.js (`answered`, set by `namedAs`), left by whichever pane's `named` ran
// last and read by whoever asked next under the same name. Safe only while the two
// calls stood back to back; with one more asker of `named` between them it failed OPEN:
// "/access" on Vertex was not refused, Claude Code ended here, and a terminal that lacks
// the command opened. Now the row is handed over (composer.js `submitText`), and nothing
// of it stands between two calls.
// (The thermo lens' probe, /tmp/mc-p25-c/src/test/p25c-named.test.mjs, as tests.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { terminalPane } from './stubs/term24.mjs';

const commands = await import('../mod/commands.js');
const { builtinsOf } = await import('../mod/builtins.js');
const { needsLogin } = commands;

const REAL = JSON.parse(
  readFileSync(new URL('./golden/scan-2.1.331.json', import.meta.url), 'utf8')
);
const VERTEX = { apiProvider: 'vertex' };
const NONE = name =>
  `/${name} needs a claude.ai login; this conversation has none.`;
const state = { commands: [], session: {} };
const scan = (name, availability) => [
  { name, aliases: [], description: '', hint: '', availability },
];

test("a row that one pane's `named` found is not what the next asker by the name alone is answered by", () => {
  // Pane A: the program's reading says /passes is every login's (2.1.331).
  const a = builtinsOf({});
  a.commands = scan('passes', null);
  a.known = true;
  assert.equal(a.named('passes', state).availability, null);
  // Whoever asks by the name alone has the table of before, whatever A just asked.
  assert.equal(needsLogin('passes', VERTEX), NONE('passes'));
  assert.equal(needsLogin('passes', VERTEX), NONE('passes'));
  // …and with A's row handed over, A's row decides.
  assert.equal(needsLogin('passes', VERTEX, a.named('passes', state)), null);
});

test('another name asked between: the row handed over still decides, and nothing is left for a third', () => {
  const a = builtinsOf({});
  a.commands = scan('access', ['claude-ai']);
  a.known = true;
  const b = builtinsOf({});
  const row = a.named('access', state);
  b.named('theme', state);
  assert.equal(needsLogin('access', VERTEX, row), NONE('access'));
  // (The table has no /access: by the name alone nothing is refused, before and after.)
  a.named('access', state);
  assert.equal(needsLogin('access', VERTEX), null);
});

test('"/access" and Enter on Vertex, with a second asker of `named` between Enter\'s two steps: refused all the same', async t => {
  const m = await terminalPane(t, { known: REAL });
  t.after(() => m.v.session.close());
  m.v.session.state.session.account = VERTEX;
  // (As the list will ask while it is drawn, 25Q5; and as another pane's Enter may.)
  const other = builtinsOf({});
  const was = m.c.terminalFor.bind(m.c);
  m.c.terminalFor = read => {
    const row = was(read);
    other.named('theme', m.v.session.state);
    return row;
  };
  m.type('/access');
  m.c.escape(m.cx);
  await m.enter();
  await m.over();
  assert.equal(m.line(), NONE('access'));
  assert.deepEqual(
    m.asked().filter(a => a === 'stop' || a.startsWith('user')),
    []
  );
  assert.deepEqual(m.ran('terminal.open'), []);
});

test('nothing of it is kept in commands.js: no `namedAs`, and builtins.js imports that file once (25C5)', () => {
  assert.equal('namedAs' in commands, false);
  const source = readFileSync(
    new URL('../mod/builtins.js', import.meta.url),
    'utf8'
  );
  assert.equal(source.split("from './commands.js'").length - 1, 1);
  assert.equal(
    /\blet answered\b/.test(
      readFileSync(new URL('../mod/commands.js', import.meta.url), 'utf8')
    ),
    false
  );
});

test("25C5: the version a pane asked the program's commands for and the terminal the app was asked for have a name each", () => {
  const source = readFileSync(
    new URL('../mod/builtins.js', import.meta.url),
    'utf8'
  );
  // (`this.askedFor`: the version, a field of Builtins that the tests' pane sets; the
  // module's function of that name was the terminal's.)
  assert.equal(/\bconst askedFor\b/.test(source), false);
  assert.equal(/[^.]\baskedFor\(/.test(source), false);
  assert.ok(/\bconst openedFor\b/.test(source));
});
