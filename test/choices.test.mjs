// A mode or a model the person picks, on a real pane: shown at once as asked for, kept as
// Claude Code confirms it, taken back when it refuses or does not answer. What the control
// under the box reads is what the store holds: the pane writes nothing into it by hand.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { REFUSED, TIMEOUT, farSide, passes } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

// A pane whose Claude Code runs in "ask first" with one model, and answers a request for a
// mode or model with `says` (a promise: the test decides when).
async function pane(says) {
  let answer = null;
  const waiting = new Promise(resolve => (answer = resolve));
  const far = farSide();
  // The daemon's reply to the request, held until the test lets it go.
  const exec = globalThis.__exec;
  globalThis.__exec = async (...call) => {
    const reply = await exec(...call);
    const asked = far.asked.at(-1);
    if (asked?.op !== 'control' || !/^set_/.test(asked.request?.subtype)) return reply;
    const said = await waiting;
    const out = value => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
    // (None came in time: the wait the request was given is over by then.)
    if (said === TIMEOUT) passes(asked.wait * 1000);
    if (said === TIMEOUT) return out({ ok: true, request_id: 'r', response: null, timeout: true });
    if (said?.refused) {
      const response = { subtype: 'error', error: said.refused };
      // (A failed model change can name the model in force.)
      if (said.model) response.model = said.model;
      return out({ ok: true, response });
    }
    return out({ ok: true, response: { subtype: 'success', response: said } });
  };
  const { v, cx } = await realPane();
  const s = v.session.state;
  apply(s, { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init', permissionMode: 'default', model: 'claude-old-1' } });
  s.models = [
    { value: 'default', displayName: 'Default', resolvedModel: 'claude-old-1' },
    { value: 'opus', displayName: 'Opus', resolvedModel: 'claude-opus-9' },
  ];
  // What the controls under the box read: the mode's short name, the model's.
  const shown = () => texts(v.composer.render(v.t));
  return { v, cx, far, s, shown, answer: says ?? answer, let: said => answer(said) };
}

test('a mode: asked for at once, then as Claude Code confirms it', async () => {
  const p = await pane();
  const done = p.v.setMode('plan', p.cx);
  // Before any answer: the control shows what was asked, the session's mode is the old one.
  assert.ok(p.shown().includes('plan'));
  assert.equal(p.s.session.mode, 'default');
  assert.equal(p.s.session.pendingMode, 'plan');
  p.let({ mode: 'plan' });
  await done;
  assert.equal(p.s.session.mode, 'plan');
  assert.equal(p.s.session.pendingMode, null);
  assert.equal(p.v.error, null);
  assert.deepEqual(p.far.sent(), ['control set_permission_mode wait=15']);
});

test('a mode Claude Code refuses, or never answers for, is taken back, and the pane says why', async () => {
  for (const [said, why] of [
    [REFUSED('auto mode needs another model'), 'Mode not changed: auto mode needs another model'],
    [TIMEOUT, 'Mode not changed: Claude Code did not answer in time'],
  ]) {
    const p = await pane();
    const done = p.v.setMode('auto', p.cx);
    assert.equal(p.s.session.pendingMode, 'auto');
    p.let(said);
    await done;
    assert.equal(p.s.session.pendingMode, null, why);
    assert.equal(p.s.session.mode, 'default', why);
    assert.ok(p.shown().includes('ask'), why);
    assert.equal(p.v.error, why);
  }
});

test('a model: asked for at once, kept as confirmed, taken back when refused', async () => {
  const yes = await pane();
  const done = yes.v.setModel('opus', yes.cx);
  assert.equal(yes.s.session.pendingModel, 'opus');
  assert.ok(yes.shown().includes('opus'));
  assert.equal(yes.s.session.model, 'claude-old-1');
  yes.let({ model: 'claude-opus-9' });
  await done;
  assert.equal(yes.s.session.model, 'claude-opus-9');
  assert.equal(yes.s.session.pendingModel, null);
  assert.ok(yes.shown().includes('opus-9'));

  const no = await pane();
  const refused = no.v.setModel('opus', no.cx);
  no.let(REFUSED('not available'));
  await refused;
  assert.equal(no.s.session.model, 'claude-old-1');
  assert.equal(no.s.session.pendingModel, null);
  assert.ok(no.shown().includes('old-1'));
  assert.equal(no.v.error, 'Model not changed: not available');

  // A failure that names the model in force. It can be the one asked for (the switch was
  // applied, something after it failed): the control shows it and the line says so.
  const applied = await pane();
  const half = applied.v.setModel('opus', applied.cx);
  applied.let({ ...REFUSED('set_model failed'), model: 'claude-opus-9' });
  await half;
  assert.equal(applied.s.session.model, 'claude-opus-9');
  assert.ok(applied.shown().includes('opus-9'));
  assert.equal(applied.v.error, 'Model changed to claude-opus-9, but Claude Code said: set_model failed');
  // Or the one from before: named, so nobody has to guess.
  const kept = await pane();
  const same = kept.v.setModel('opus', kept.cx);
  kept.let({ ...REFUSED('not available'), model: 'claude-old-1' });
  await same;
  assert.equal(kept.s.session.model, 'claude-old-1');
  assert.equal(kept.v.error, 'Model not changed, still claude-old-1: not available');

  // The default is asked for as no model, and shown as "default" meanwhile.
  const def = await pane();
  const asked = def.v.setModel('default', def.cx);
  assert.equal(def.s.session.pendingModel, 'default');
  assert.equal(def.far.asked.at(-1).request.model, null);
  def.let({ model: 'claude-old-1' });
  await asked;
  assert.equal(def.s.session.model, 'claude-old-1');
});

test('a recorded conversation has nobody to confirm: the pick stands as asked', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.session.recorded = true;
  await v.setMode('plan', cx);
  assert.equal(v.session.state.session.mode, 'plan');
  await v.setModel('opus', cx);
  assert.equal(v.session.state.session.model, 'opus');
  assert.equal(v.error, null);
});

test('Shift+Tab pressed again before the answer steps on from the mode asked for', async () => {
  const p = await pane();
  const first = p.v.composer.cycleMode(p.cx);
  const second = p.v.composer.cycleMode(p.cx);
  // Both are on their way out a step after the keys (the sender's source is read first,
  // once per process: run alone, this test is the one that reads it). No answer has
  // come: those are held until `let`.
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(
    p.far.asked.filter(a => a.op === 'control').map(a => a.request.mode),
    ['acceptEdits', 'plan']
  );
  p.let({});
  await Promise.all([first, second]);
});

test('the walk through the modes offers auto only where the model in use takes it', async () => {
  // Another model of the list takes auto mode, this one does not: asked for, auto is
  // refused, the mode stays, and the next step asks for it again: the walk never got past.
  const walk = async (model, from, options) => {
    const p = await pane();
    p.s.models[1].supportsAutoMode = true;
    p.s.session.model = model;
    p.s.session.mode = from;
    const done = p.v.composer.cycleMode(p.cx, options);
    p.let({});
    await done;
    return p.far.asked.filter(a => a.op === 'control').map(a => a.request.mode);
  };
  assert.deepEqual(await walk('claude-old-1', 'bypassPermissions'), ['default']);
  assert.deepEqual(await walk('claude-old-1', 'plan', { bypass: false }), ['default']);
  assert.deepEqual(await walk('claude-opus-9', 'bypassPermissions'), ['auto']);
  assert.deepEqual(await walk('claude-opus-9', 'plan', { bypass: false }), ['auto']);
  // The same id, written the other way.
  assert.deepEqual(await walk('claude-opus@9', 'plan', { bypass: false }), ['auto']);
  // Before a first turn the session has named no model: the one it was started with counts.
  const fresh = async asked => {
    const p = await pane();
    p.s.models[1].supportsAutoMode = true;
    p.s.session.model = null;
    p.s.session.asked = asked;
    p.s.session.mode = 'plan';
    const done = p.v.composer.cycleMode(p.cx, { bypass: false });
    p.let({});
    await done;
    return p.far.asked.filter(a => a.op === 'control').map(a => a.request.mode);
  };
  assert.deepEqual(await fresh('default'), ['default']);
  assert.deepEqual(await fresh('opus'), ['auto']);
});

test('three quick presses of Shift+Tab from "accept edits" ask for plan, bypass and "ask first", and "ask first" it is, the log\'s copies arriving as they may', async () => {
  const far = farSide({ control: { set_permission_mode: request => ({ mode: request.mode }) } });
  const { v, cx } = await realPane();
  const s = v.session.state;
  apply(s, { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init', permissionMode: 'acceptEdits' } });
  const shown = () => texts(v.composer.render(v.t));
  const logged = (k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
  const copy = (n, mode) => ({ type: 'control_request', request_id: `mc-1-${n}`, request: { subtype: 'set_permission_mode', mode } });
  const answer = (n, mode) => ({ type: 'control_response', response: { subtype: 'success', request_id: `mc-1-${n}`, response: { mode } } });
  // Before any answer is back, and with the log's copy of the first request in between.
  const presses = [v.composer.cycleMode(cx), v.composer.cycleMode(cx)];
  logged('u', copy(1, 'plan'));
  presses.push(v.composer.cycleMode(cx));
  assert.ok(shown().includes('ask'), shown().join(' | '));
  await Promise.all(presses);
  assert.deepEqual(
    far.asked.filter(a => a.op === 'control').map(a => a.request.mode),
    ['plan', 'bypassPermissions', 'default']
  );
  assert.deepEqual([s.session.mode, s.session.pendingMode], ['default', null]);
  // The rest of the log's copies come after the pane's own answers: nothing moves.
  for (const line of [answer(1, 'plan'), copy(2, 'bypassPermissions'), answer(2, 'bypassPermissions'), copy(3, 'default'), answer(3, 'default')]) {
    logged(line.type === 'control_request' ? 'u' : 'c', line);
    assert.ok(shown().includes('ask'), `${JSON.stringify(line)}: ${shown().join(' | ')}`);
  }
  assert.deepEqual([s.session.mode, s.session.pendingMode], ['default', null]);
  assert.equal(v.error, null);
});
