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
  assert.deepEqual(asks.at(-1).args, [
    't',
    '--opts',
    b64(JSON.stringify(opts)),
  ]);
  // A pane opened with none says none.
  const plain = await toTerminal({
    status: { alive: false, log: true, meta: {}, start: {} },
  });
  assert.deepEqual(statusAsked(plain.far).at(-1).args, ['t']);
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
