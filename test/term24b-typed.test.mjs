// tools/test.sh node test/term24b-typed.test.mjs
// The typing into the terminal's prompt, where the app is not as the first stand-in had
// it (pass 24's second wave):
//   24W3  no terminal appears in the app's list: the cause as it is, with the bound;
//   24W9  the clipboard is written by the typing itself, not as a Copy button of the
//         conversation's: the quote service does not take his command line for a quote;
//   24T2  several terminals listed: the one that was asked for, and no other;
//   24T3  the terminal's pane listed a look later; the program listed as a path;
//   24T4  an app that answers { pane, terminal }: those are the ones;
//   24T6  he showed both panes again himself: a failure does not zoom the terminal over;
//         a "Not typed" line goes when the conversation is here again.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { terminalPane } from './stubs/term24.mjs';

const SHIP = ['/', 's', 'h', 'i', 'p', 'space', 'h', 'i', 'g', 'h'];
const THEME = ['/', 't', 'h', 'e', 'm', 'e'];

// The app's `terminal.open`, as the test says it: `opens(args, m)` lists what it lists
// and answers what the app answers. Everything else as the stand-in has it.
function app(m, opens) {
  const rest = globalThis.__runs;
  globalThis.__runs = (name, args) =>
    name === 'terminal.open' ? opens(args, m) : rest(name, args);
}
const live = (address, argv, more = {}) => ({
  address,
  state: 'live',
  argv,
  status: 'working',
  ...more,
});
async function prompt(m, seconds = 1) {
  m.idle();
  await m.seconds(seconds);
  await m.over();
}

// -- 24W3 --------------------------------------------------------------------------------

// (The wait was five seconds, and the sentence ended "The pane takes the conversation back.": w25, test/w25-late.test.mjs.)
test('24W3: no terminal with the conversation appears in the list: said after twenty seconds, as what it is', async t => {
  const m = await terminalPane(t);
  app(m, () => undefined);
  m.type('/ship high');
  await m.enter();
  await m.over();
  await m.seconds(19);
  assert.equal(m.line(), null);
  await m.seconds(3);
  await m.over();
  // (No terminal is there: nothing on his clipboard, the line is his again, and the
  // pane tries to take the conversation back. 25R2; test/term25-back.test.mjs.)
  assert.equal(
    m.line(),
    "Not typed in the terminal: no terminal with this conversation appeared in the app's list within 20 seconds. The pane tries to take the conversation back. Your line: /ship high"
  );
  assert.equal(m.cx.clipboard, null);
  assert.equal(m.c.text(), '/ship high');
  assert.deepEqual(m.hc(), []);
  assert.deepEqual(m.ran('pane.zoom'), []);
});

test('…and with no conversation yet: no new terminal appeared', async t => {
  const m = await terminalPane(t, { id: null });
  app(m, () => undefined);
  m.type('/theme');
  await m.enter();
  await m.over();
  await m.seconds(22);
  await m.over();
  assert.equal(
    m.line(),
    "Not typed in the terminal: no new terminal appeared in the app's list within 20 seconds. Your line: /theme"
  );
  assert.equal(m.cx.clipboard, null);
  assert.equal(m.c.text(), '/theme');
});

// -- 24W9 --------------------------------------------------------------------------------

test('24W9: the line on the clipboard is not a copy from the conversation: the quote offers nothing for it', async t => {
  const m = await terminalPane(t);
  const offered = m.v.quote.known.offer('/ship +bot');
  m.type('/ship +bot');
  await m.enter();
  await m.over();
  assert.ok(
    m.line().startsWith('Not typed in the terminal: it has a character')
  );
  assert.equal(m.cx.clipboard, '/ship +bot');
  assert.equal(m.v.quote.known.offer('/ship +bot'), offered);
  assert.equal(offered, null);
  assert.equal(m.v.quote.known.copy ?? null, null);
  // (And no Copy button of the pane's is shown as pressed.)
  assert.equal(m.v.copied ?? null, null);
});

// -- 24T2 --------------------------------------------------------------------------------

test('24T2: no conversation yet and other terminals listed: the keys go to the one that was asked for, and no other', async t => {
  const m = await terminalPane(t, {
    id: null,
    start: { cwd: '/w', env: { A: '1' } },
  });
  const asked = ['env', 'A=1', 'claude'];
  // Open before the ask: a Claude Code of the same start, at its prompt.
  m.terminals.push(live('t1', [...asked], { status: 'idle' }));
  app(m, args => {
    assert.deepEqual(args.argv, asked);
    // Listed with it, each at its prompt, each before the one asked for: another
    // program of as many words, one that has ended, one of fewer words, one of more.
    m.terminals.unshift(
      live('t7', ['env', 'B=2', 'zsh'], { status: 'idle' }),
      live('t8', [...asked], { status: 'idle', state: 'exited' }),
      live('t6', ['env', 'A=1'], { status: 'idle' }),
      live('t5', [...asked, '--debug'], { status: 'idle' })
    );
    m.terminals.push(live('t9', args.argv));
    m.panes.push({ pane: 'p9', terminal: 't9', zoomed: false });
    return undefined;
  });
  m.type('/theme');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
  await m.seconds(3);
  assert.deepEqual(
    m.hc(),
    [],
    'not into a prompt that is up already: it is another terminal'
  );
  m.terminals.at(-1).status = 'idle';
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.hc(), [['keys', 't9', ...THEME]]);
  assert.equal(m.line(), null);
});

test('…and where the one asked for never appears: none of the others is typed into', async t => {
  const m = await terminalPane(t, { id: null });
  m.terminals.push(live('t1', ['claude'], { status: 'idle' }));
  app(m, () => {
    m.terminals.unshift(live('t7', ['zsh'], { status: 'idle' }));
    return undefined;
  });
  m.type('/theme');
  await m.enter();
  await m.over();
  await m.seconds(22);
  await m.over();
  assert.deepEqual(m.hc(), []);
  assert.ok(m.line().includes('no new terminal appeared'), m.line());
});

// -- 24T3 --------------------------------------------------------------------------------

test("24T3 (a): the terminal's pane is listed a look later: it still takes the pane's place", async t => {
  const m = await terminalPane(t);
  let late = null;
  app(m, args => {
    m.terminals.push(live('t9', args.argv));
    late = { pane: 'p9', terminal: 't9', zoomed: false };
    return undefined;
  });
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('pane.zoom'), [], 'no pane to show alone yet');
  m.panes.push(late);
  await m.seconds(1);
  await m.over();
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
  await prompt(m);
  assert.deepEqual(m.hc(), [['keys', 't9', ...SHIP]]);
});

test('…a pane that is never listed: the line is typed all the same, once the look for it is over', async t => {
  const m = await terminalPane(t);
  app(m, args => {
    m.terminals.push(live('t9', args.argv, { status: 'idle' }));
    return undefined;
  });
  m.type('/ship high');
  await m.enter();
  await m.over();
  await m.seconds(7);
  await m.over();
  assert.deepEqual(m.ran('pane.zoom'), []);
  assert.deepEqual(m.hc(), [['keys', 't9', ...SHIP]]);
  assert.equal(m.line(), null);
});

test('24T3 (b): the program listed as the path it was found at: still the terminal that was asked for', async t => {
  for (const [start, listed] of [
    [{ cwd: '/w' }, ['/home/u/.local/bin/claude']],
    [{ cwd: '/w', env: { A: '1' } }, ['/usr/bin/env', 'A=1', 'claude']],
  ]) {
    const m = await terminalPane(t, { id: null, start });
    app(m, () => {
      m.terminals.push(live('t9', listed));
      m.panes.push({ pane: 'p9', terminal: 't9', zoomed: false });
      return undefined;
    });
    m.type('/theme');
    await m.enter();
    await m.over();
    await prompt(m);
    assert.deepEqual(m.hc(), [['keys', 't9', ...THEME]], listed.join(' '));
  }
});

test('…never by a path where another program of that name was asked for, nor by a name in the middle', async t => {
  for (const [start, listed] of [
    // Another program's path that ends in the same name as a path that was asked for.
    [
      { cwd: '/w', env: { MY_CLAUDE_BIN: '/opt/a/claude' } },
      ['env', 'MY_CLAUDE_BIN=/opt/a/claude', '/opt/b/claude'],
    ],
    // Another program altogether.
    [{ cwd: '/w' }, ['/bin/zsh']],
    // A path that only ends in the letters.
    [{ cwd: '/w' }, ['/bin/notclaude']],
    // A word behind the first is compared as it is.
    [{ cwd: '/w', env: { A: '1' } }, ['env', '/x/A=1', 'claude']],
  ]) {
    const m = await terminalPane(t, { id: null, start });
    app(m, () => {
      m.terminals.push(live('t9', listed, { status: 'idle' }));
      return undefined;
    });
    m.type('/theme');
    await m.enter();
    await m.over();
    await m.seconds(22);
    await m.over();
    assert.deepEqual(m.hc(), [], listed.join(' '));
    assert.ok(m.line().includes('no new terminal appeared'), m.line());
  }
});

// -- 24T4 --------------------------------------------------------------------------------

test('24T4: an app that answers { pane, terminal }: that terminal and that pane, whatever the lists would say', async t => {
  const m = await terminalPane(t);
  app(m, args => {
    // (Listed first: one more terminal on the conversation, which the lists would find.)
    m.terminals.push(live('t4', args.argv), live('t5', args.argv));
    m.panes.push(
      { pane: 'p4', terminal: 't4', zoomed: false },
      { pane: 'p5', terminal: 't5', zoomed: false }
    );
    return { pane: 'p5', terminal: 't5' };
  });
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p5' }]);
  await prompt(m);
  assert.deepEqual(m.hc(), [['keys', 't5', ...SHIP]]);
  // What is no name is not taken for one: the lists are asked then.
  const odd = await terminalPane(t);
  app(odd, args => {
    odd.terminals.push(live('t9', args.argv));
    odd.panes.push({ pane: 'p9', terminal: 't9', zoomed: false });
    return { pane: 7, terminal: { address: 't5' } };
  });
  odd.type('/ship high');
  await odd.enter();
  await odd.over();
  assert.deepEqual(odd.ran('pane.zoom'), [{ pane: 'p9' }]);
  await prompt(odd);
  assert.deepEqual(odd.hc(), [['keys', 't9', ...SHIP]]);
});

// -- 24T6 --------------------------------------------------------------------------------

test('24T6: he showed both panes again himself: a line that is then not typed does not zoom the terminal over', async t => {
  const m = await terminalPane(t);
  m.type('/ship high');
  await m.enter();
  await m.over();
  assert.equal(m.panes[0].zoomed, true);
  await m.seconds(30);
  // (His own key in the app: both panes show.)
  m.panes[0].zoomed = false;
  await m.seconds(95);
  await m.over();
  assert.ok(
    m.line().includes('did not come up there within 2 minutes'),
    m.line()
  );
  assert.deepEqual(m.ran('pane.zoom'), [{ pane: 'p9' }]);
  assert.equal(m.panes[0].zoomed, false);
});

test('24T6: a "Not typed" line is about a terminal that has the conversation: gone when the conversation is here again', async t => {
  const m = await terminalPane(t);
  m.type('/ship +bot');
  await m.enter();
  await m.over();
  m.looked();
  assert.ok(
    m.line().startsWith('Not typed in the terminal: it has a character')
  );
  await m.seconds(3);
  assert.ok(
    m.line().startsWith('Not typed in the terminal'),
    'while it is there'
  );
  // He quits Claude Code there; the pane takes the conversation back.
  m.ended();
  logged(m.v, m.cx, 'b', { type: 'taken_back' });
  assert.equal(m.v.session.handedOff, false);
  assert.equal(m.line(), null);
});
