// tools/test.sh node
// A pane opened without props that waits to be drawn (after an install, in a tab that is
// not shown): its own clock speaks for the stand-ins of panes that do not run, until it
// runs itself (main.js `init`, agent.js `Caretaker`). On the real view, never started.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, holdClock } from './stubs/pane.mjs';

holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll } = await import('../mod/agent.js');

const OTHER = `p${'cd'.repeat(16)}`;
const flush = async () => {
  for (let n = 0; n < 20; n += 1) await new Promise(resolve => setImmediate(resolve));
};
// The app's lists: another native pane in tab B, and its stand-in, which says "working".
function scene() {
  forgetAll();
  globalThis.__panes = [{ pane: OTHER, mod: 'my-claude', tab: 'B' }];
  globalThis.__spaces = [{ id: 'sp', active: true, folder: '/w', tabs: [{ id: 'Z', active: true }, { id: 'B' }] }];
  globalThis.__terminals = [
    {
      address: 't9',
      state: 'live',
      status: 'working',
      labels: { 'my-claude.agent': OTHER, 'my-claude.slot': 'other' },
    },
  ];
  // The layout, as `hc connect` gives it, and the stand-in's fifo: what it was told.
  const told = [];
  const far = farSide({ bridge: { status: { alive: true, log: true, meta: { state: 'idle', pending: [] } } } });
  const layout = {
    spaces: [
      { id: 'sp', tabs: [{ id: 'B', root: { type: 'row', children: [{ type: 'block', id: OTHER, content: { mod: 'my-claude' } }] } }] },
    ],
  };
  globalThis.__exec = (inner => async (cmd, args, options) => {
    if (cmd === 'sh' && String(args[1]).includes('hc connect'))
      return {
        code: 0,
        stdout: `${JSON.stringify({ jsonrpc: '2.0', id: 1, result: { value: layout, version: 1 } })}\n`,
        stderr: '',
      };
    if (cmd === 'sh') {
      told.push(args.slice(3));
      return { code: 0, stdout: '', stderr: '' };
    }
    return inner(cmd, args, options);
  })(globalThis.__exec);
  return {
    far,
    told,
    end() {
      for (const name of ['__panes', '__spaces', '__terminals']) globalThis[name] = undefined;
    },
  };
}
// A copy the app made and has not drawn.
function made() {
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  cx.started = true;
  return { v, cx };
}

test('a copy that waits to be drawn speaks for another pane\'s stand-in by its clock, and stops when it runs itself', async () => {
  const world = scene();
  try {
    const { v, cx } = made();
    assert.equal(v.ready, false);
    cx.elapse(1000);
    await flush();
    cx.elapse(1000);
    await flush();
    assert.deepEqual(world.told, [[OTHER, 's state=idle:app=claude-code', 't Claude Code']]);
    assert.deepEqual(
      world.far.asked.filter(a => a.to === 'bridge').map(a => [a.verb, a.args[0]]),
      [['status', 'other']],
      'one question to the conversation\'s helper, which starts nothing'
    );
    assert.equal(v.ready, false, 'it has not started: nobody drew it');
    // Its tab is shown and it starts: an Agent of its own from here on.
    const care = v.care;
    assert.ok(care);
    v.start({ slot: 't', cwd: '/w', machine: null }, cx);
    assert.equal(v.care, null);
    assert.equal(care.closed, true);
    v.session.close();
  } finally {
    world.end();
  }
});

test('…and one that closes before it ever ran lets go of what it held for the others', async () => {
  const world = scene();
  try {
    const { v, cx } = made();
    const care = v.care;
    await v.close(cx);
    assert.equal(care.closed, true);
    cx.elapse(5000);
    await flush();
    assert.deepEqual(world.told, []);
  } finally {
    world.end();
  }
});

test('a pane with props runs from the start, drawn or not: it keeps no such watch', () => {
  globalThis.__props = { fixture: '/x.jsonl' };
  try {
    const cx = context();
    const v = new MyClaude();
    v.init({}, cx);
    assert.equal(v.care ?? null, null);
  } finally {
    globalThis.__props = undefined;
  }
});
