// tools/test.sh node test/term24-enter.test.mjs
// Enter on a command that only the terminal's Claude Code has ("/ship high"), and
// "/terminal <words>": the pane does what /terminal does (the same hand-over, the same
// refusals in the same words), the terminal takes the pane's place, and the real Claude
// Code comes up with HIS LINE TYPED INTO ITS PROMPT, NOT SUBMITTED. He presses Enter
// there himself: "/ship" commits and pushes only where it can tell that he typed it.
// The door: only his own Enter on his own whole line.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { GONE, terminalPane } from './stubs/term24.mjs';

const { runScripted, NOT_ONE_LINE } = await import('../mod/commands.js');

const SHIP = ['/', 's', 'h', 'i', 'p', 'space', 'h', 'i', 'g', 'h'];
const ALREADY =
  'Not opened in a terminal: this conversation is in one already, and Claude Code still runs there. Go on there, or quit Claude Code there first.';
// Nothing ended here, nothing was opened, nothing typed, nothing sent to Claude.
const untouched = m => {
  assert.deepEqual(
    m
      .asked()
      .filter(a => a === 'stop' || a === 'handed' || a.startsWith('user')),
    []
  );
  assert.deepEqual(m.app, []);
  assert.deepEqual(m.hc(), []);
};

test('"/ship high" and Enter: asked how it is started, ended here, opened beside, zoomed, and the line typed once the prompt is up: no Enter', async t => {
  const m = await terminalPane(t);
  m.type('/ship high');
  await m.enter();
  await m.over();
  // The hand-over's order: the slot's word on the start, then Claude Code ends here,
  // and only then the terminal.
  assert.deepEqual(m.asked(), ['status', 'stop']);
  assert.deepEqual(m.side.asked[1].handoff, 'terminal');
  assert.deepEqual(m.app, [
    [
      'terminal.open',
      { argv: ['claude', '--resume', 'S'], folder: '/w', place: 'right' },
    ],
    ['pane.zoom', { pane: 'p9' }],
  ]);
  assert.equal(m.c.text(), '');
  assert.equal(m.line(), null);
  assert.equal(m.v.session.handedOff, true);
  // Nothing is typed before Claude Code is at its prompt there.
  await m.seconds(3);
  assert.deepEqual(m.hc(), []);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc(), [['keys', 't9', ...SHIP]]);
  // …and never anything that submits it.
  assert.ok(
    !m
      .hc()
      .flat()
      .some(word => /^(send|enter|return)$/i.test(word))
  );
  assert.equal(m.line(), null);
  assert.equal(m.panes[0].zoomed, true);
  // Typed once.
  await m.seconds(30);
  assert.equal(m.hc().length, 1);
});

test('a pick of the drawn list that takes no words runs it: "/the", Enter', async t => {
  const m = await terminalPane(t);
  m.type('/the');
  const list = m.c.menu();
  assert.equal(list.items[list.pick].name, 'theme');
  await m.enter();
  await m.over();
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc(), [['keys', 't9', '/', 't', 'h', 'e', 'm', 'e']]);
});

test('…one that takes words is completed for them, as any command is, and runs nothing', async t => {
  const m = await terminalPane(t);
  m.type('/shi');
  const list = m.c.menu();
  assert.equal(list.items[list.pick].name, 'ship');
  await m.enter();
  await m.over();
  assert.equal(m.c.text(), '/ship ');
  untouched(m);
});

test('no list drawn, no pick: "/shi " goes to Claude Code as the name nobody knows that it is', async t => {
  const m = await terminalPane(t);
  m.type('/shi ');
  assert.equal(m.c.menu(), null);
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['user /shi']);
  assert.deepEqual(m.app, []);
});

test('another name of it, and a blank behind the whole name: his line as he typed it', async t => {
  const m = await terminalPane(t);
  m.type('/checkup ');
  await m.enter();
  await m.over();
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc(), [
    ['keys', 't9', '/', 'c', 'h', 'e', 'c', 'k', 'u', 'p'],
  ]);
});

test('with no conversation yet nothing ends here: a plain Claude Code opens, and the line is typed', async t => {
  const m = await terminalPane(t, { id: null });
  m.type('/theme');
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['status']);
  assert.deepEqual(m.ran('terminal.open')[0].argv, ['claude']);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.equal(m.hc().length, 1);
});

test('an app that answers nothing to terminal.open: the terminal is found in its list by the conversation, and its pane by the terminal', async t => {
  const m = await terminalPane(t, { app: undefined });
  m.type('/theme');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc()[0].slice(0, 2), ['keys', 't9']);
});

// -- the refusals: /terminal's own, in its words; the line is his again ------------------

test('the conversation is in a terminal already: the same sentence, nothing ends, and the line is back in the box', async t => {
  const m = await terminalPane(t);
  m.terminals.push({
    address: 't2',
    state: 'live',
    argv: ['claude', '--resume', 'S'],
  });
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.equal(m.line(), ALREADY);
  assert.equal(m.c.text(), '/ship high');
  untouched(m);
});

for (const [what, far, sentence] of [
  [
    'a copy that has not begun',
    {
      bridge: {
        status: {
          alive: true,
          log: true,
          meta: { session_id: 'S' },
          start: { cwd: '/w', fork: true },
        },
      },
    },
    'Not opened in a terminal: this copy has not begun, and a terminal would go on in the original. Send a message here first.',
  ],
  [
    'cut by "Go back"',
    {
      bridge: {
        status: {
          alive: true,
          log: true,
          meta: { session_id: 'S' },
          start: { cwd: '/w', at: 'u1' },
        },
      },
    },
    'Not opened in a terminal: it would show this conversation as it was before "Go back". Send a message here first.',
  ],
  [
    'Claude Code still runs here',
    { ops: { stop: { ok: true, gone: false } } },
    // (He typed "/ship high", not /terminal: the sentence names no command. 24W2.
    // 25W6: it says what to do: his line is in the box again.)
    'Not opened in a terminal: Claude Code is still running here. Press Enter again in a moment.',
  ],
  [
    'the daemon did not take the word',
    { ops: { stop: { ok: false, error: 'busy ending' } } },
    'Not opened in a terminal: Claude Code could not be stopped here (busy ending)',
  ],
])
  test(`${what}: /terminal's sentence, no terminal, nothing typed, the line back in the box`, async t => {
    const m = await terminalPane(t, { far });
    m.type('/ship high');
    await m.enter();
    await m.over();
    assert.equal(m.line(), sentence);
    assert.equal(m.c.text(), '/ship high');
    assert.deepEqual(m.app, []);
    assert.deepEqual(m.hc(), []);
  });

// (25W6: it was "Try /terminal again in a moment." for both: a bare /terminal would
// type nothing where he typed "/terminal /doctor", and his line is in the box again.)
test('…and where he typed only /terminal, the sentence names it: the box is empty', async t => {
  for (const [typed, tail] of [
    ['/terminal', 'Run /terminal again in a moment.'],
    ['/terminal /doctor', 'Press Enter again in a moment.'],
  ]) {
    const m = await terminalPane(t, {
      far: { ops: { stop: { ok: true, gone: false } } },
    });
    m.type(typed);
    await m.enter();
    await m.over();
    assert.equal(
      m.line(),
      `Not opened in a terminal: Claude Code is still running here. ${tail}`,
      typed
    );
    assert.deepEqual(m.app, []);
  }
});

test('a line with an escape character in it is not run at all: nothing ends here', async t => {
  const m = await terminalPane(t);
  m.put(`/ship hi${String.fromCharCode(27)}[2Jgh`);
  await m.c.submit(m.cx, { person: true });
  await m.over();
  assert.equal(m.line(), NOT_ONE_LINE);
  assert.equal(
    NOT_ONE_LINE,
    'Not opened in a terminal: what is typed there is one line, and this has a line break or a character that does not show.'
  );
  untouched(m);
  assert.equal(m.c.text(), `/ship hi${String.fromCharCode(27)}[2Jgh`);
});

test('…nor one of two lines, a long paste behind the name among them', async t => {
  const m = await terminalPane(t);
  m.put('/ship high\nand more');
  await m.c.submit(m.cx, { person: true });
  await m.over();
  assert.equal(m.line(), NOT_ONE_LINE);
  untouched(m);
});

// -- the door --------------------------------------------------------------------------------

test('a paste that races Enter: the conversation does not go, whatever the paste brought, and the line says so', async t => {
  const m = await terminalPane(t);
  m.type('/ship');
  await m.paste(' high; rm -rf x');
  await m.enter();
  await m.lands('');
  await m.over();
  assert.equal(
    m.line(),
    'Not opened in a terminal: a paste was still being read when you pressed Enter. Look at the box, then press Enter again.'
  );
  assert.equal(m.c.text(), '/ship high; rm -rf x');
  untouched(m);
  // His next Enter, on the line he has seen now, is his own.
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['status', 'stop']);
});

test('under a card: Claude Code is not ended with its question unanswered; the line stays, and says why', async t => {
  const m = await terminalPane(t, {
    pane: { fixture: 'permission.jsonl', until: 86 },
  });
  assert.equal(m.v.session.state.asks.length, 1);
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.equal(
    m.line(),
    'Not opened in a terminal: /ship runs in a terminal, and Claude Code would end here with what it asks unanswered. Answer that first, then press Enter again.'
  );
  assert.equal(m.c.text(), '/ship high');
  untouched(m);
  assert.deepEqual(m.asked(), []);
});

test("while Claude works: its turn is not ended for a command's name", async t => {
  const m = await terminalPane(t);
  m.v.session.state.run.state = 'running';
  m.type('/theme');
  await m.enter();
  await m.over();
  assert.equal(
    m.line(),
    'Not opened in a terminal: /theme runs in a terminal, and Claude Code would end here in the middle of its work. Stop Claude or wait, then press Enter again.'
  );
  assert.equal(m.c.text(), '/theme');
  untouched(m);
  // The line goes with the words it speaks of.
  m.type('x');
  assert.equal(m.line(), null);
});

test("not by a command that sends the box, and not as nobody's own send", async t => {
  const m = await terminalPane(t);
  m.put('/ship');
  await runScripted(m.v, 'send', m.cx);
  await m.over();
  assert.equal(
    m.line(),
    'Not sent: press Enter in the pane for a command or a shell command'
  );
  untouched(m);
  // (A send that says nobody pressed for it: the line goes as such a line always went.)
  await m.c.submit(m.cx, { person: false });
  await m.over();
  assert.deepEqual(m.asked(), ['user /ship']);
  assert.deepEqual(m.app, []);
});

test('with a file attached the line is words for Claude, as before', async t => {
  const m = await terminalPane(t);
  m.c.files = [{ id: 1, path: '/w/a.txt', name: 'a.txt' }];
  m.put('/theme');
  assert.equal(
    m.c.terminalFor({ kind: 'claude', known: false, name: 'theme' }),
    null
  );
});

test('what Claude suggests as the next prompt is never such a command', async t => {
  const m = await terminalPane(t);
  m.v.session.state.suggestion = '/ship high';
  assert.equal(m.c.suggestion, null);
  m.v.session.state.suggestion = 'run the tests';
  assert.equal(m.c.suggestion, 'run the tests');
});

test('a name Claude Code lists itself goes to it, as ever', async t => {
  const m = await terminalPane(t);
  m.v.session.state.commands = [{ name: 'ship', description: 'live' }];
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.deepEqual(m.asked(), ['user /ship high']);
  assert.deepEqual(m.app, []);
});

// -- where the line cannot be typed ------------------------------------------------------

test('a character herdr-core cannot press: nothing is typed, both panes are shown again, and the pane says the line, with it on the clipboard', async t => {
  const m = await terminalPane(t);
  m.type('/ship +bot #12');
  await m.enter();
  await m.over();
  assert.deepEqual(m.hc(), []);
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }, { pane: 'p9' }]);
  assert.equal(m.panes[0].zoomed, false);
  assert.equal(
    m.line(),
    'Not typed in the terminal: it has a character the pane cannot type there (+). Type it there yourself (it is on the clipboard): /ship +bot #12'
  );
  assert.equal(m.cx.clipboard, '/ship +bot #12');
  // The line stands while the conversation is there.
  logged(m.v, m.cx, 'b', { type: 'error', text: 'x' });
  assert.ok(m.line().startsWith('Not typed in the terminal'));
});

test('the prompt does not come up in two minutes: nothing is typed, and the pane says so', async t => {
  const m = await terminalPane(t);
  m.type('/ship high');
  await m.enter();
  await m.over();
  await m.seconds(118);
  assert.equal(m.line(), null);
  assert.equal(m.panes[0].zoomed, true);
  await m.seconds(4);
  await m.over();
  assert.deepEqual(m.hc(), []);
  assert.equal(m.panes[0].zoomed, false);
  assert.equal(
    m.line(),
    "Not typed in the terminal: Claude Code's prompt did not come up there within 2 minutes. Type it there yourself (it is on the clipboard): /ship high"
  );
  // …and not typed later either, when it does come up.
  m.idle();
  await m.seconds(5);
  assert.deepEqual(m.hc(), []);
});

test('herdr-core refuses the keys: said with its words', async t => {
  const m = await terminalPane(t, {
    far: { hc: () => ({ code: 1, stdout: '', stderr: 'unknown key: h\n' }) },
  });
  m.type('/ship high');
  await m.enter();
  await m.over();
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.equal(m.hc().length, 1);
  assert.equal(
    m.line(),
    'Not typed in the terminal: herdr-core did not type it (unknown key: h). Type it there yourself (it is on the clipboard): /ship high'
  );
});

test("the terminal's Claude Code ended before its prompt came: nothing is typed", async t => {
  const m = await terminalPane(t);
  m.type('/ship high');
  await m.enter();
  await m.over();
  // (The app lists an ended terminal no more: it has no state for one. 24T1.)
  m.ended();
  // (Four looks that miss it; the tests' clock lets one look pass for each second.)
  await m.seconds(5);
  await m.over();
  assert.deepEqual(m.hc(), []);
  assert.equal(
    m.line(),
    'Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /ship high'
  );
  assert.equal(m.cx.clipboard ?? null, null);
});

// -- /terminal <words> -----------------------------------------------------------------------

test('"/terminal" alone is as it was: beside the pane, not zoomed, nothing typed', async t => {
  const m = await terminalPane(t);
  m.type('/terminal');
  await m.enter();
  await m.over();
  m.idle();
  await m.seconds(3);
  assert.deepEqual(m.asked(), ['status', 'stop']);
  assert.deepEqual(m.app, [
    [
      'terminal.open',
      { argv: ['claude', '--resume', 'S'], folder: '/w', place: 'right' },
    ],
  ]);
  assert.deepEqual(m.hc(), []);
});

test('"/terminal /anything new": the words are typed into the real Claude Code, whatever they name', async t => {
  const m = await terminalPane(t);
  m.type('/terminal /anything new');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
  m.idle();
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc(), [
    [
      'keys',
      't9',
      '/',
      'a',
      'n',
      'y',
      't',
      'h',
      'i',
      'n',
      'g',
      'space',
      'n',
      'e',
      'w',
    ],
  ]);
});

test('"/terminal" with two lines of words: refused before anything ends', async t => {
  const m = await terminalPane(t);
  m.put('/terminal /a\nb');
  await m.c.submit(m.cx, { person: true });
  await m.over();
  assert.equal(m.line(), NOT_ONE_LINE);
  assert.deepEqual(m.app, []);
  assert.deepEqual(
    m.asked().filter(a => a === 'stop'),
    []
  );
});

test('the rule that cannot go along is said with the line that was not typed', async t => {
  const m = await terminalPane(t, {
    start: { cwd: '/w', args: ['--settings', '/w/mine.json'] },
    far: {
      bridge: {
        status: {
          alive: true,
          log: true,
          meta: { session_id: 'S' },
          start: { cwd: '/w' },
          terminal: { args: ['--settings', '/w/mine.json'], unruled: true },
        },
      },
    },
  });
  m.type('/terminal /x +y');
  await m.enter();
  await m.over();
  assert.match(
    m.line(),
    /^In the terminal Claude Code runs under your own --settings alone.*does not go along\. Not typed in the terminal: it has a character the pane cannot type there \(\+\)\. Type it there yourself \(it is on the clipboard\): \/x \+y$/
  );
});

test('GONE is what the daemon answers to the hand-over', () => {
  assert.equal(GONE.handed_off, 'terminal');
});
test('his line is where ↑ finds it, as he typed it', async t => {
  const m = await terminalPane(t);
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.equal(m.c.sent[0], '/ship high');
  assert.equal(
    m.c.words.has('/ship high'),
    false,
    'not as words: Enter on it runs it again'
  );
});
