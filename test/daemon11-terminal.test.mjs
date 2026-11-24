// tools/test.sh node test/daemon11-terminal.test.mjs
// /terminal goes on with the conversation as the slot would start it now, and that is the
// far side's word (bridge.py `start_opts`, the rule `ensure` starts a daemon by; `status`
// says it as `start`): a "bypass permissions" kept by a slot that sleeps is not handed to
// the terminal (6D2). What only a start without a terminal can do keeps the terminal shut:
// a conversation cut by "Go back" (6D1), a copy that has not begun (6D3).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';

const { terminalArgv } = await import('../mod/commands.js');
const { b64 } = await import('../mod/transport.js');

const GONE = { ok: true, gone: true, session_id: 'S', handed_off: 'terminal' };

// /terminal in a pane opened with `opts`, over a slot that answers `status` so.
async function toTerminal({ opts, status, daemon = 'live' }) {
  const far = farSide({ daemon, ops: { stop: GONE }, bridge: { status } });
  globalThis.__ran = [];
  try {
    const { v, cx } = await realPane();
    if (opts) v.session.opts = opts;
    v.session.state.session.id = 'S';
    await v.runLocal('terminal', '', cx);
    await cx.settle();
    // (The pane closes with its /terminal: a hand-over is its slot's, and every pane
    // here is the slot "t". builtins.js HandOver.)
    v.session.close();
    return {
      far,
      v,
      opened: globalThis.__ran.filter(call => call[0] === 'terminal.open'),
    };
  } finally {
    globalThis.__ran = undefined;
  }
}
const statusAsked = far => far.asked.filter(a => a.verb === 'status');

test('a slot that sleeps: the terminal gets what a start is given, not what the file keeps', async () => {
  // The slot's file still has the bypass chosen while its last daemon lived.
  const kept = { cwd: '/w', model: 'haiku', mode: 'bypassPermissions' };
  const { far, v, opened } = await toTerminal({
    daemon: 'dead',
    status: {
      alive: false,
      log: true,
      meta: { session_id: 'S', opts: kept },
      start: { cwd: '/w', model: 'haiku' },
    },
  });
  assert.equal(v.error, null);
  assert.deepEqual(opened[0][1].argv, [
    'claude',
    '--resume',
    'S',
    '--model',
    'haiku',
  ]);
  assert.deepEqual(far.sent(), ['stop']);
});

test('a daemon that lives: the mode chosen in it goes along', async () => {
  const start = { cwd: '/w', mode: 'bypassPermissions' };
  const { opened } = await toTerminal({
    status: { alive: true, log: true, meta: { opts: start }, start },
  });
  assert.deepEqual(opened[0][1].argv, [
    'claude',
    '--resume',
    'S',
    '--permission-mode',
    'bypassPermissions',
  ]);
});

test("the slot is asked with the pane's own options, as a start is", async () => {
  const opts = { model: 'haiku', mode: 'bypassPermissions' };
  const { far } = await toTerminal({
    opts,
    status: { alive: false, log: true, meta: {}, start: opts },
  });
  const asks = statusAsked(far);
  // (…and for the cut, which only this asking reads: 8P1.)
  assert.deepEqual(asks.at(-1).args, [
    't',
    '--opts',
    b64(JSON.stringify(opts)),
    '--cut',
  ]);
  // A pane opened with none says none.
  const plain = await toTerminal({
    status: { alive: false, log: true, meta: {}, start: {} },
  });
  assert.deepEqual(statusAsked(plain.far).at(-1).args, ['t', '--cut']);
});

test("an answer without that word (no helper of this build gives one) leaves the pane's own", async () => {
  const opts = { model: 'haiku' };
  for (const start of [undefined, null, 'haiku', 7]) {
    const { opened } = await toTerminal({
      opts,
      status: {
        alive: false,
        log: true,
        meta: { opts: { mode: 'bypassPermissions' } },
        start,
      },
    });
    assert.deepEqual(
      opened[0][1].argv,
      ['claude', '--resume', 'S', '--model', 'haiku'],
      JSON.stringify(start)
    );
  }
});

// -- what a terminal cannot be told (6D1, 6D3) -------------------------------------------

const CUT = /^it would show this conversation as it was before "Go back"\. Send a message here first\.$/;
const COPY = /^this copy has not begun, and a terminal would go on in the original\. Send a message here first\.$/;

test('a conversation cut by "Go back", or a copy that has not begun, is not given to a terminal', () => {
  // Claude Code takes a cut only without a terminal (`--resume-session-at`: "ignored
  // outside print mode"), and a copy made in a terminal has a name the pane never learns.
  assert.throws(() => terminalArgv({ at: 'm1' }, 'S'), { message: CUT });
  assert.throws(() => terminalArgv({ fork: true }, 'S'), { message: COPY });
  // "Fork from here" keeps both: it is a copy, and that person never went back.
  assert.throws(() => terminalArgv({ at: 'm1', at_end: 'm9', fork: true, model: 'haiku' }, 'S'), {
    message: COPY,
  });
  // With no conversation there is nothing to cut or to copy; the mark alone is none.
  assert.deepEqual(terminalArgv({ at: 'm1', fork: true }, null), ['claude']);
  assert.deepEqual(terminalArgv({ at_end: 'm9' }, 'S'), ['claude', '--resume', 'S']);
});

test('/terminal then says why in one line, and nothing is stopped', async () => {
  for (const [kept, words, daemon] of [
    [{ cwd: '/w', resume: 'S', at: 'm1', at_end: 'm9' }, CUT, 'live'],
    [{ cwd: '/w', resume: 'S', fork: true }, COPY, 'live'],
    // A slot that sleeps says the same of itself.
    [{ cwd: '/w', resume: 'S', at: 'm1', at_end: 'm9' }, CUT, 'dead'],
    [{ cwd: '/w', resume: 'S', fork: true }, COPY, 'dead'],
  ]) {
    const { far, v, opened } = await toTerminal({
      daemon,
      status: { alive: daemon === 'live', log: true, meta: { session_id: 'S', opts: kept }, start: kept },
    });
    assert.deepEqual([opened, far.sent()], [[], []], JSON.stringify(kept));
    assert.ok(v.error.startsWith('Not opened in a terminal: '), v.error);
    assert.match(v.error.slice('Not opened in a terminal: '.length), words);
    assert.equal(v.error.includes('\n'), false);
    assert.equal(v.session.handedOff, false);
    assert.deepEqual(far.ran().filter(call => call.startsWith('handed')), []);
  }
});
