// What the pane asked for is the store's to hold: a Stop, an effort level and a reload of
// the plugins reach it in the log's own words (as a picked mode does), never by a write
// of the view's own. So what did not get there does not stay on screen.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { ids, texts, theme } from './stubs/tree.mjs';

const { apply, applyLines, createState } = await import('../mod/store.js');

const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const feed = (state, d, k = 'c') =>
  apply(state, { s: state.seq + 1, t: 1, k, d });
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});
// A pane whose Claude works on "t1".
async function working() {
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  return { v, cx };
}
const stopping = v => texts(v.working(theme) ?? []).includes('Stopping…');

// -- Stop ---------------------------------------------------------------------------------------

test('Stop is said to the store as the request it is: it shows while asked, and goes when it did not get there', async () => {
  // Asked: "Stopping…" at once, before the daemon answered.
  let answer;
  farSide({
    ops: {
      interrupt: () =>
        new Promise(resolve => (answer = () => resolve({ ok: true }))),
    },
  });
  const asked = await working();
  const stop = asked.v.stop(asked.cx);
  for (let turn = 0; turn < 10; turn += 1) await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopping(asked.v), true);
  // (The store read a request of the pane's own, as the log will say it.)
  assert.deepEqual([...asked.v.session.state.requests.values()], ['interrupt']);
  answer();
  await stop;
  assert.equal(
    stopping(asked.v),
    true,
    'it got there: stopping until the turn ends'
  );
  assert.equal(asked.v.error, null);

  // It did not get there: the line says why, and the turn is not said to be stopping.
  farSide({ ops: { interrupt: { ok: false, error: 'the socket closed' } } });
  const failed = await working();
  await failed.v.stop(failed.cx);
  assert.equal(failed.v.error, 'Could not stop: the socket closed');
  assert.equal(stopping(failed.v), false);
  assert.equal(failed.v.session.state.run.stopping, false);

  // A conversation that sleeps: nothing ran, nothing is being stopped.
  farSide({ daemon: 'dead' });
  const asleep = await working();
  await asleep.v.stop(asleep.cx);
  assert.equal(asleep.v.session.state.run.stopping, false);
  assert.equal(asleep.v.error, null);
});

test('store: a Stop that was refused is not under way, unless another was asked since', () => {
  const state = createState();
  const stop = id =>
    feed(
      state,
      {
        type: 'control_request',
        request_id: id,
        request: { subtype: 'interrupt' },
      },
      'u'
    );
  const refused = id =>
    feed(state, {
      type: 'control_response',
      response: { subtype: 'error', request_id: id, error: 'no' },
    });
  feed(state, { type: 'system', subtype: 'init' });
  feed(
    state,
    { type: 'user', uuid: 'a', text: 'go', images: [], files: [] },
    'u'
  );
  stop('pane-1');
  assert.equal(state.run.stopping, true);
  refused('pane-1');
  assert.equal(state.run.stopping, false);
  // The pane's own request, then the daemon's copy of it: the pane's word that its send
  // failed does not take back a Stop the log shows.
  stop('pane-2');
  stop('mc-1-7');
  refused('pane-2');
  assert.equal(state.run.stopping, true);
  refused('mc-1-7');
  assert.equal(state.run.stopping, false);
  // An answer to something else changes nothing.
  stop('mc-1-8');
  feed(
    state,
    {
      type: 'control_request',
      request_id: 'mc-1-9',
      request: { subtype: 'get_usage' },
    },
    'u'
  );
  refused('mc-1-9');
  assert.equal(state.run.stopping, true);
});

// -- effort ---------------------------------------------------------------------------------------

test('an effort level shows once Claude Code ran the command: one that was not sent leaves the level as it was', async () => {
  farSide({ ops: { user: { ok: false, error: 'the socket closed' } } });
  const failed = await realPane();
  failed.v.session.state.session.effort = 'medium';
  await failed.v.setEffort('max', failed.cx);
  assert.equal(failed.v.error, 'Effort not changed: the socket closed');
  assert.equal(failed.v.session.state.session.effort, 'medium');

  const far = farSide();
  const { v, cx } = await realPane();
  v.session.state.session.effort = 'medium';
  await v.setEffort('high', cx);
  const { uuid } = far.asked.find(a => a.op === 'user');
  // The log: the message, Claude Code taking it, and its end.
  logged(v, cx, 'u', {
    type: 'user',
    uuid,
    text: '/effort high',
    images: [],
    files: [],
  });
  logged(v, cx, 'c', lifecycle(uuid, 'started'));
  assert.equal(v.session.state.session.effort, 'medium', 'not before it ran');
  logged(v, cx, 'c', lifecycle(uuid, 'completed'));
  assert.equal(v.session.state.session.effort, 'high');
});

test('store: /effort typed in the box moves the level too; words that name no level leave it', () => {
  const state = createState();
  const ran = text => {
    const uuid = `u${state.seq}`;
    feed(state, { type: 'user', uuid, text, images: [], files: [] }, 'u');
    feed(state, lifecycle(uuid, 'started'));
    feed(state, { type: 'result', subtype: 'success' });
    feed(state, lifecycle(uuid, 'completed'));
    return state.session.effort;
  };
  assert.equal(ran('/effort low'), 'low');
  assert.equal(ran('/effort  xhigh '), 'xhigh');
  for (const text of [
    '/effort',
    '/effort auto',
    '/effort high now',
    'set /effort max',
    '/efforts max',
  ])
    assert.equal(ran(text), 'xhigh', text);
  // As recorded: the conversation of fixtures/slash.jsonl typed "/effort low".
  const recorded = createState();
  applyLines(
    recorded,
    fs.readFileSync(new URL('../fixtures/slash.jsonl', import.meta.url), 'utf8')
  );
  assert.equal(recorded.session.effort, 'low');
});

test('the effort control is offered only for a model that names levels', async () => {
  farSide();
  const { v } = await realPane();
  const s = v.session.state;
  s.models = [
    {
      value: 'default',
      resolvedModel: 'claude-opus-5-5',
      supportsEffort: true,
      supportedEffortLevels: ['low', 'high'],
    },
    { value: 'haiku', resolvedModel: 'claude-haiku-4-5' },
  ];
  const control = () =>
    ids(v.composer.render(theme)).includes(`${v.key}-ctl-effort`);
  // Before any model is known: where some model takes a level.
  assert.equal(control(), true);
  s.session.model = 'claude-opus-5-5';
  assert.equal(control(), true);
  // The model in use names none: nothing to pick.
  s.session.model = 'claude-haiku-4-5';
  assert.equal(control(), false);
  // A model the list does not have: as before any is known.
  s.session.model = 'claude-future-9';
  assert.equal(control(), true);
});

// -- a reload of the plugins -------------------------------------------------------------------------

test('store: the answer to a reload of the plugins names the commands, agents and plugins as they are now', () => {
  const state = createState();
  state.commands = [{ name: 'compact' }];
  state.session.agents = ['general-purpose'];
  state.session.plugins = [{ name: 'old' }];
  const answer = response => {
    feed(
      state,
      {
        type: 'control_request',
        request_id: 'pane-1',
        request: { subtype: 'reload_plugins' },
      },
      'u'
    );
    feed(state, {
      type: 'control_response',
      response: { subtype: 'success', request_id: 'pane-1', response },
    });
  };
  answer({
    commands: [{ name: 'deploy' }],
    agents: [{ name: 'reviewer', description: 'Reads the diff' }],
    plugins: [{ name: 'shipping' }],
  });
  assert.deepEqual(state.commands, [{ name: 'deploy' }]);
  assert.deepEqual(state.agentsInfo, [
    { name: 'reviewer', description: 'Reads the diff' },
  ]);
  assert.deepEqual(state.session.agents, ['reviewer']);
  assert.deepEqual(state.session.plugins, [{ name: 'shipping' }]);
  // What an answer does not name stays.
  answer({});
  assert.deepEqual(state.commands, [{ name: 'deploy' }]);
  assert.deepEqual(state.session.agents, ['reviewer']);
  assert.deepEqual(state.session.plugins, [{ name: 'shipping' }]);
  // The answer to `initialize` still fills in only what nothing said yet.
  feed(
    state,
    {
      type: 'control_request',
      request_id: 'mc-1-1',
      request: { subtype: 'initialize' },
    },
    'u'
  );
  feed(state, {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: 'mc-1-1',
      response: {
        commands: [{ name: 'x' }],
        agents: [{ name: 'y' }],
        models: [],
      },
    },
  });
  assert.deepEqual(state.commands, [{ name: 'deploy' }]);
  assert.deepEqual(state.session.agents, ['reviewer']);
});
