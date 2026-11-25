// tools/test.sh node test/list26-foot.test.mjs
// 26H8. The line under the "/" list's rows said "↵ runs · tab completes · esc closes" in
// every state: under a row that Enter only completes, under one that opens a terminal,
// and with no row highlighted, where Enter sends his word. It says what the keys do in
// the state shown (composer.js `keysSay`, by `onEnter`), and each test here presses
// Enter under the line and holds the two together.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KEYS, pane, seen } from './stubs/list26.mjs';

const ALL = { init: true, list: true, scan: true };
const foot = m => seen(m).foot;

test('a row that takes arguments: "↵ or tab completes · esc closes", and Enter writes its name', async t => {
  const m = await pane(t, ALL);
  m.type('/');
  assert.equal(seen(m).high.name, 'add-dir');
  assert.equal(foot(m), '↵ or tab completes · esc closes');
  await KEYS.enter(m);
  assert.equal(m.c.text(), '/add-dir ');
  assert.deepEqual(m.did(), []);
  // One of Claude Code's, and one of the terminal's.
  for (const [typed, name] of [
    ['/comp', 'compact'],
    ['/shi', 'ship'],
  ]) {
    m.put(typed);
    assert.equal(seen(m).high.name, name);
    assert.equal(foot(m), '↵ or tab completes · esc closes', typed);
    await KEYS.enter(m);
    assert.equal(m.c.text(), `/${name} `);
  }
});

test('…typed whole it runs: "↵ runs · tab completes · esc closes" under "/compact"', async t => {
  const m = await pane(t, ALL);
  m.type('/compact');
  assert.equal(foot(m), '↵ runs · tab completes · esc closes');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['claude', 'compact']]);
});

test('a row the pane runs, and one Claude Code runs: "↵ runs · tab completes · esc closes"; one of the pane\'s with words it may take runs too', async t => {
  for (const [typed, did] of [
    ['/cle', ['pane', 'clear']],
    ['/reca', ['claude', 'recap']],
    ['/mod', ['pane', 'mode']],
  ]) {
    const m = await pane(t, ALL);
    m.type(typed);
    assert.equal(seen(m).high.name, did[1]);
    assert.equal(foot(m), '↵ runs · tab completes · esc closes', typed);
    await KEYS.enter(m);
    assert.deepEqual(m.did(), [did], typed);
  }
});

test('a row of the terminal\'s: "↵ opens a terminal · tab completes · esc closes", and Enter goes there', async t => {
  const m = await pane(t, ALL);
  m.type('/stick');
  assert.equal(seen(m).high.name, 'stickers');
  assert.equal(seen(m).high.source, 'terminal');
  assert.equal(foot(m), '↵ opens a terminal · tab completes · esc closes');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['terminal', 'stickers']]);
});

test('…while Claude works, while Claude asks, with a login the command is not offered to: "↵ says why it cannot run now · tab completes · esc closes", and Enter opens nothing and says why', async t => {
  const SAYS = '↵ says why it cannot run now · tab completes · esc closes';
  const busy = await pane(t, ALL);
  busy.v.session.state.run.state = 'running';
  busy.type('/stick');
  assert.equal(foot(busy), SAYS);
  await KEYS.enter(busy);
  assert.deepEqual(busy.did(), []);
  assert.match(
    busy.line(),
    /^Not opened in a terminal: \/stickers .* Stop Claude or wait/
  );

  const asked = await pane(t, ALL);
  asked.v.session.state.asks.push({ id: 'a1', tool_name: 'Bash', input: {} });
  asked.type('/stick');
  assert.equal(foot(asked), SAYS);
  await KEYS.enter(asked);
  assert.deepEqual(asked.did(), []);
  assert.match(
    asked.line(),
    /^Not opened in a terminal: \/stickers .* Answer that first/
  );

  const vertex = await pane(t, ALL);
  vertex.v.session.state.session.account = { apiProvider: 'vertex' };
  vertex.type('/deskt');
  assert.equal(seen(vertex).high.name, 'desktop');
  assert.equal(foot(vertex), SAYS);
  await KEYS.enter(vertex);
  assert.deepEqual(vertex.did(), []);
  assert.match(vertex.line(), /^\/desktop needs a claude\.ai login/);
});

test('no row highlighted, his word a command Claude Code said: "↵ runs /doctor as typed · ↓ picks a row · esc closes"', async t => {
  const m = await pane(t, { init: true, scan: true });
  m.type('/doctor');
  assert.equal(seen(m).high, null);
  assert.equal(foot(m), '↵ runs /doctor as typed · ↓ picks a row · esc closes');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['claude', 'doctor']]);
});

test('…a command of the terminal\'s: "↵ opens a terminal for /theme · ↓ picks a row · esc closes"; while Claude works: "↵ says why /theme cannot run now · …"', async t => {
  const m = await pane(t, { init: true, list: true, extra: true });
  m.type('/theme');
  assert.equal(seen(m).high, null);
  assert.equal(
    foot(m),
    '↵ opens a terminal for /theme · ↓ picks a row · esc closes'
  );
  m.v.session.state.run.state = 'running';
  assert.equal(
    foot(m),
    '↵ says why /theme cannot run now · ↓ picks a row · esc closes'
  );
  m.v.session.state.run.state = 'idle';
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['terminal', 'theme']]);
});

test('…no command at all: "↵ sends /onf as typed · ↓ picks a row · esc closes"; a long word is named by its start', async t => {
  const m = await pane(t, ALL);
  m.type('/onf');
  assert.equal(seen(m).high, null);
  assert.equal(foot(m), '↵ sends /onf as typed · ↓ picks a row · esc closes');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['claude', 'onf']]);
  m.put(`/${'onf'.repeat(12)}`);
  assert.equal(
    m.c.keysSay({ pick: -1, items: [] }),
    '↵ sends /onfonfonfonfonfonfonfon… as typed · ↓ picks a row · esc closes'
  );
});

test('…and once ↓ has taken a row the line is that row\'s: "/doctor", ↓: "↵ opens a terminal · tab completes · esc closes"', async t => {
  const m = await pane(t, { init: true, scan: true });
  m.type('/doctor');
  KEYS.down(m);
  assert.equal(seen(m).high.name, 'skill-doctor');
  assert.equal(foot(m), '↵ opens a terminal · tab completes · esc closes');
  await KEYS.enter(m);
  assert.deepEqual(m.did(), [['terminal', 'skill-doctor']]);
});

test('a folder nobody trusted yet: "↵ asks about the folder first · tab completes · esc closes", and Enter brings its question, the word kept', async t => {
  const m = await pane(t, ALL);
  m.v.session.state.run.untrusted = '/w';
  m.type('/reca');
  assert.equal(
    foot(m),
    '↵ asks about the folder first · tab completes · esc closes'
  );
  await KEYS.enter(m);
  assert.deepEqual(m.did(), []);
  assert.equal(m.v.sheet?.what, 'trust');
  assert.equal(m.c.text(), '/recap');
  // (The pane's own commands run all the same.)
  m.put('/cle');
  assert.equal(foot(m), '↵ runs · tab completes · esc closes');
});

// (The one line here that Enter is not pressed under: a message with a file goes
// through the upload. That such a line is words for Claude: `reads`, commands.js.)
test('something attached: "↵ sends it to Claude with the file · tab completes · esc closes", for a command of the pane\'s too', async t => {
  const m = await pane(t, ALL);
  m.c.files = [
    {
      id: 1,
      path: '/w/a.txt',
      name: 'a.txt',
      picture: false,
      there: Promise.resolve('/w/a.txt'),
    },
  ];
  m.type('/cle');
  assert.equal(seen(m).high.name, 'clear');
  assert.equal(
    foot(m),
    '↵ sends it to Claude with the file · tab completes · esc closes'
  );
  m.put('/onf');
  assert.equal(
    foot(m),
    '↵ sends /onf to Claude with the file · ↓ picks a row · esc closes'
  );
  // (A row that takes arguments is completed all the same.)
  m.put('/comp');
  assert.equal(foot(m), '↵ or tab completes · esc closes');
});

test('the "@" list says what it said: "↵ or tab to pick"', async t => {
  const m = await pane(t, ALL);
  m.type('see @src');
  m.c.fileLists.set(m.c.fileKey, ['src/a.js']);
  m.c.fileItems = ['src/a.js'];
  const { texts, theme } = await import('./stubs/tree.mjs');
  assert.equal(texts(m.c.list(theme, m.c.menu())).at(-2), '↵ or tab to pick');
});

test('the line is one line in a narrow pane too: its words give way, the count of rows stays', async t => {
  const m = await pane(t, ALL);
  m.type('/');
  const { elements, theme } = await import('./stubs/tree.mjs');
  const drawn = elements(m.c.list(theme, m.c.menu()));
  const holds = text =>
    drawn.find(el =>
      el.calls.some(([name, args]) => name === 'child' && args[0] === text)
    );
  const does = (el, call) => el.calls.some(([name]) => name === call);
  const words = holds('↵ or tab completes · esc closes');
  assert.ok(does(words, 'truncate') && does(words, 'min_w'));
  const count = holds(`1–8 of ${m.c.menu().items.length}`);
  assert.ok(does(count, 'flex_none') && !does(count, 'truncate'));
});
