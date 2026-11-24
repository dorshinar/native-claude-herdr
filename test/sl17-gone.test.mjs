// tools/test.sh node test/sl17-gone.test.mjs
// FB6: the pane has no status line. Claude Code's settings may still name a `statusLine`
// command (the terminal's own): the pane asks its daemon to run none and draws none, at a
// turn's end or by its clock. And the two builds that meet after an install: a log that
// an earlier daemon wrote (with `statusline` lines in it) reads as any other, and what an
// earlier pane still sends (`op: "statusline"`) is answered with an error it drops.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane, settled } from './stubs/pane.mjs';
import { ids, texts } from './stubs/tree.mjs';

const { applyLines, createState } = await import('../mod/store.js');
const { ROUTES, route } = await import('../mod/transport.js');
const { TERMINAL_ONLY } = await import('../mod/commands.js');

holdClock();

const recorded = name =>
  fs
    .readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
// What the pane sent its daemon to have a status line run.
const askedFor = far => far.asked.filter(a => a.op === 'statusline');
// Everything the box and what stands around it draws: its words, and the names of its parts.
const drawn = v => {
  const root = v.composer.render(v.t);
  return { words: texts(root), parts: ids(root) };
};

const SETTINGS = {
  type: 'settings',
  model: 'claude-haiku-9',
  statusLine: true,
};
const INIT = {
  type: 'system',
  subtype: 'init',
  session_id: 'S',
  cwd: '/w',
  model: 'claude-haiku-9',
  permissionMode: 'default',
};
const state = word => ({
  type: 'system',
  subtype: 'session_state_changed',
  state: word,
});

test('a whole recorded conversation whose settings name a status line: none is asked for, line by line and second by second', async () => {
  const lines = recorded('rows.jsonl');
  // (The recording is of a person with a status line set: the daemon of its day said so.)
  assert.equal(
    lines.find(line => line.d.type === 'settings').d.statusLine,
    true
  );
  assert.ok(
    lines.filter(line => line.d.type === 'result').length > 0,
    'a turn ends in it'
  );
  const far = farSide();
  const { v, cx } = await realPane();
  for (const line of lines) {
    logged(v, cx, line.k, line.d);
    cx.elapse(1000);
    await cx.settle();
  }
  cx.elapse(30000);
  await settled();
  assert.deepEqual(askedFor(far), []);
  assert.equal(v.session.state.run.state, 'idle', 'read to its end');
  // The pane keeps no word of the setting for itself, and no status line's text.
  assert.equal('statusLine' in v.session.state.settings, false);
  assert.equal('statusLine' in v.session.state, false);
  assert.deepEqual(
    drawn(v).parts.filter(id => /statusline/.test(id)),
    []
  );
  v.session.close();
});

test("a turn's end, the first settings, a fuller context, another folder: none of them asks for a status line", async () => {
  const far = farSide();
  const { v, cx } = await realPane();
  const step = async (k, d) => {
    logged(v, cx, k, d);
    await cx.settle();
    cx.elapse(3000);
    await settled();
  };
  await step('b', SETTINGS);
  await step('c', INIT);
  await step('c', state('running'));
  await step('c', state('idle'));
  await step('b', { type: 'context', totalTokens: 90000, maxTokens: 200000 });
  await step('b', { type: 'branch', name: 'other' });
  await step('b', { type: 'moved', cwd: '/w/elsewhere' });
  assert.equal(v.session.state.run.state, 'idle');
  assert.deepEqual(askedFor(far), []);
  assert.deepEqual(
    far.sent().filter(op => op === 'statusline'),
    []
  );
  v.session.close();
});

test("a log of the build before, with a status line's text in it, is read without a throw and draws nothing of it", async () => {
  // As that build's daemon wrote them: the settings' word that a status line is set, its
  // command's words in their colours, and an empty one where the command failed.
  const OLD = [
    { k: 'b', d: SETTINGS },
    { k: 'c', d: INIT },
    {
      k: 'b',
      d: {
        type: 'statusline',
        text: '\x1b[38;5;141mmain\x1b[0m | \x1b[32m12%\x1b[0m\nsecond line',
      },
    },
    {
      k: 'b',
      d: {
        type: 'statusline',
        text: '',
        error: 'Command timed out after 10 seconds',
      },
    },
    { k: 'b', d: { type: 'statusline', text: 'main | 13%' } },
  ];
  const text = lines =>
    lines
      .map((line, i) => JSON.stringify({ s: i + 1, t: 1000 + i, ...line }))
      .join('\n');
  // The store alone: the same state as from the log without those lines (but for how
  // many lines were read, which three of its numbers say).
  const but = state => ({ ...state, seq: 0, rev: 0, touched: null });
  const withThem = createState();
  applyLines(withThem, text(OLD));
  const without = createState();
  applyLines(without, text(OLD.slice(0, 2)));
  assert.equal(withThem.seq, 5);
  assert.deepEqual(
    but(withThem),
    but(without)
  );
  assert.deepEqual([withThem.items, [...withThem.unknown]], [[], []]);
  // The pane: what the box draws is what it drew before them.
  farSide();
  const { v, cx } = await realPane();
  for (const line of OLD.slice(0, 2)) logged(v, cx, line.k, line.d);
  const before = drawn(v);
  for (const line of OLD.slice(2)) logged(v, cx, line.k, line.d);
  cx.elapse(3000);
  await settled();
  const after = drawn(v);
  assert.deepEqual(after, before);
  assert.deepEqual(
    after.words.filter(word => /main|12%|13%|second line/.test(word)),
    []
  );
  assert.deepEqual(
    after.parts.filter(id => /statusline/.test(id)),
    []
  );
  // The whole pane too, in a frame of the app.
  const frame = texts(cx.frame(v));
  assert.deepEqual(
    frame.filter(word => /12%|13%|second line/.test(word)),
    []
  );
  v.session.close();
});

test('what a pane of the build before still sends is answered with an error that it drops: nothing is started for it', async () => {
  // (The new daemon's answer to a command it does not know: test_sl17.py.)
  const unknown = { ok: false, error: "unknown op 'statusline'" };
  const far = farSide({ ops: { statusline: () => unknown } });
  const { v } = await realPane();
  // As that pane sent it (its main.js `refreshStatusLine`): the failure is caught there.
  let failed = null;
  await v.session
    .send({ op: 'statusline', input: {} }, 15000)
    .catch(e => (failed = e));
  assert.equal(failed?.message, unknown.error);
  assert.deepEqual(far.sent(), ['statusline']);
  assert.equal(far.started(), false);
  // And where no daemon is there it starts none: the table has no row for it any more,
  // and a command without a row starts nothing.
  assert.equal(ROUTES.statusline, undefined);
  for (const at of [
    { dead: true },
    { unwoken: true },
    { dead: true, handedOff: true },
  ])
    assert.equal(route({ op: 'statusline' }, {}, at), 'send');
  v.session.close();
});

test('"/statusline" is a command of the terminal\'s Claude Code: the pane runs none of its own for it', async () => {
  // (24C2: the pane said "/statusline sets up the terminal's status line: this pane
  // shows none. /terminal continues this conversation there." and sent nothing. His
  // Enter on it now opens a terminal with the line typed, as on every command of the
  // terminal's: test/term24b-one.test.mjs. A send nobody pressed for goes as typed.)
  assert.ok(TERMINAL_ONLY.has('statusline'));
  const far = farSide();
  const { v, cx } = await realPane();
  v.composer.setValue('/statusline');
  await v.composer.submit(cx);
  await cx.settle();
  assert.deepEqual(far.sent(), ['user /statusline']);
  assert.equal(v.composer.error, null);
  assert.equal(v.composer.text(), '');
  v.session.close();
});
