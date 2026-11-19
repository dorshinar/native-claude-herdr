// The model in use is worked out in one place (store.js `modelInUse`), and four things read
// it: the name under the box, the row the model list marks, what the mode walk and the
// effort list take the model to be able to do, and what the person's status line is told.
// Checked where the four used to differ: an id written with "@", one that ends "[1m]", a
// switch whose answer is out, a model only the settings name.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const store = await import('../mod/store.js');
const { apply, createState } = store;

// A list as Claude Code gives it: "default" is one of the others, two rows are one model
// with and without the long window, and one id is written with "@".
const LIST = [
  {
    value: 'default',
    displayName: 'Default',
    resolvedModel: 'claude-opus-5-5',
    supportsAutoMode: true,
    supportsEffort: true,
    supportedEffortLevels: ['low', 'max'],
  },
  {
    value: 'sonnet',
    displayName: 'Sonnet 5.5',
    resolvedModel: 'claude-sonnet-5-5',
    supportsAutoMode: true,
    supportsEffort: true,
    supportedEffortLevels: ['low', 'high'],
  },
  {
    value: 'sonnet[1m]',
    displayName: 'Sonnet 5.5 (1M)',
    resolvedModel: 'claude-sonnet-5-5[1m]',
    supportsEffort: true,
    supportedEffortLevels: ['high'],
  },
  {
    value: 'opus',
    displayName: 'Opus 5.5',
    resolvedModel: 'claude-opus-5-5',
    supportsAutoMode: true,
    supportsEffort: true,
    supportedEffortLevels: ['low', 'max'],
  },
  {
    value: 'haiku',
    displayName: 'Haiku 4.5',
    resolvedModel: 'claude-haiku-4-5@20251001',
    supportsEffort: true,
    supportedEffortLevels: ['none'],
  },
];

// A pane with that list, and what each of the four reads of it.
async function pane({ control = {} } = {}) {
  const far = farSide({ control });
  const { v, cx } = await realPane();
  const s = v.session.state;
  s.models = LIST.map(x => ({ ...x }));
  const log = (k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
  // The rows a list under the box would show, opened.
  const rows = which => {
    const c = v.composer;
    let list = [];
    const options = c.options.bind(c);
    c.options = (t, shown, onPick) => {
      list = shown;
      return options(t, shown, onPick);
    };
    c.picker = which;
    c.render(v.t);
    c.picker = null;
    c.options = options;
    return list;
  };
  const four = async () => {
    far.asked.length = 0;
    v.statusAsked = 0;
    v.refreshStatusLine();
    await cx.settle();
    await new Promise(resolve => setImmediate(resolve));
    const told = far.asked.find(a => a.op === 'statusline')?.input.model;
    return {
      // (The first text of the controls after the mode's is the model's.)
      box: texts(v.composer.render(v.t)),
      marked: rows('model')
        .filter(row => row.current)
        .map(row => row.key),
      auto: v.composer.offersAuto(),
      efforts: rows('effort').map(row => row.key),
      line: told,
    };
  };
  return { v, cx, s, far, log, four };
}

const init = model => ({
  type: 'system',
  subtype: 'init',
  permissionMode: 'default',
  model,
});

test('one function says which model is in use: what was asked for while its answer is out, what the session runs, what the settings name, what the start was told', () => {
  assert.equal(
    typeof store.modelInUse,
    'function',
    'store.js has no modelInUse'
  );
  const state = (session = {}, settings = null) => {
    const s = createState();
    s.models = LIST;
    Object.assign(s.session, session);
    s.settings = settings;
    return s;
  };
  const read = (s, asked) => {
    const { entry, id, shown } = store.modelInUse(s, asked);
    return [entry?.value ?? null, id, shown];
  };
  // Nothing known: the start's own word, as the list resolves it; the daemon's word for
  // the start counts before the pane's.
  assert.deepEqual(read(state()), [
    'default',
    'claude-opus-5-5',
    'claude-opus-5-5',
  ]);
  assert.deepEqual(read(state(), 'haiku'), [
    'haiku',
    'claude-haiku-4-5@20251001',
    'claude-haiku-4-5@20251001',
  ]);
  assert.deepEqual(read(state({ asked: 'sonnet' }), 'haiku'), [
    'sonnet',
    'claude-sonnet-5-5',
    'claude-sonnet-5-5',
  ]);
  // A name the list does not have stays as it was said; "default" alone is no id.
  assert.deepEqual(read(state(), 'claude-new-7'), [
    null,
    'claude-new-7',
    'claude-new-7',
  ]);
  const bare = createState();
  assert.deepEqual(read(bare), [null, '', '']);
  // The settings' model, then the session's, then the one the last answer came from.
  const set = { model: 'claude-sonnet-5-5' };
  assert.deepEqual(read(state({}, set), 'haiku'), [
    'sonnet',
    'claude-sonnet-5-5',
    'claude-sonnet-5-5',
  ]);
  assert.deepEqual(
    read(state({ model: 'claude-haiku-4-5-20251001' }, set))[0],
    'haiku'
  );
  assert.deepEqual(
    read(
      state(
        { model: 'claude-haiku-4-5-20251001', modelUsed: 'claude-opus-5-5' },
        set
      )
    )[0],
    'default'
  );
  // The one asked for while its answer is out comes before them all, under its own name.
  assert.deepEqual(
    read(state({ model: 'claude-opus-5-5', pendingModel: 'haiku' })),
    ['haiku', 'claude-haiku-4-5@20251001', 'haiku']
  );
  assert.deepEqual(
    read(state({ model: 'claude-sonnet-5-5', pendingModel: 'default' })),
    ['default', 'claude-opus-5-5', 'default']
  );
});

test('an id is the same model written with "@" or "-", with or without its date, and no other', () => {
  const s = createState();
  s.models = LIST;
  const entry = model => {
    s.session.model = model;
    return store.modelInUse(s).entry?.value ?? null;
  };
  assert.equal(entry('claude-haiku-4-5@20251001'), 'haiku');
  assert.equal(entry('claude-haiku-4-5-20251001'), 'haiku');
  assert.equal(entry('claude-haiku-4-5'), 'haiku');
  assert.equal(entry('claude-sonnet-5-5@20260101'), 'sonnet');
  assert.equal(entry('claude-sonnet-5-5-20260101[1m]'), 'sonnet[1m]');
  // A longer number is another model, not this one with something after it.
  assert.equal(entry('claude-sonnet-5-50'), null);
  assert.equal(entry('claude-sonnet-5'), null);
  // The more exact row wins over a family's.
  s.models = [
    { value: 'old', resolvedModel: 'claude-opus-4' },
    { value: 'new', resolvedModel: 'claude-opus-4-5' },
  ];
  assert.equal(entry('claude-opus-4-5-20251101'), 'new');
  assert.equal(entry('claude-opus-4-20250514'), 'old');
});

test('an id with "@" written the other way from the list\'s: the box, the list, the modes and the status line read one model', async () => {
  for (const model of [
    'claude-haiku-4-5-20251001',
    'claude-haiku-4-5@20251001',
  ]) {
    const p = await pane();
    p.log('c', init(model));
    const got = await p.four();
    assert.ok(got.box.includes('haiku-4-5'), model);
    assert.deepEqual(got.marked, ['haiku'], model);
    assert.equal(got.auto, false, model);
    assert.deepEqual(got.efforts, ['none'], model);
    assert.deepEqual(got.line, { id: model, display_name: 'Haiku 4.5' }, model);
  }
});

test('a model with the long window ("[1m]") is its own row, not also the plain one, before and after an answer names it without the mark', async () => {
  const p = await pane();
  p.log('c', init('claude-sonnet-5-5[1m]'));
  const expected = {
    marked: ['sonnet[1m]'],
    auto: false,
    efforts: ['high'],
    line: { id: 'claude-sonnet-5-5[1m]', display_name: 'Sonnet 5.5 (1M)' },
  };
  const { box, ...before } = await p.four();
  assert.ok(box.includes('sonnet-5-5'));
  assert.deepEqual(before, expected);
  // The answer's own id has no "[1m]": the session's word still says which row.
  p.s.session.modelUsed = 'claude-sonnet-5-5';
  const { box: _box, ...after } = await p.four();
  assert.deepEqual(after, expected);
  // The plain one is the plain row.
  p.s.session.model = 'claude-sonnet-5-5';
  assert.deepEqual((await p.four()).marked, ['sonnet']);
  // An answer from another model (Claude Code fell back to it) is the model in use.
  p.s.session.modelUsed = 'claude-haiku-4-5-20251001';
  assert.deepEqual((await p.four()).marked, ['haiku']);
});

test('while a switch waits for its answer the model asked for is the only one marked, and all four read it', async () => {
  const p = await pane();
  // The daemon's reply to the switch, held until the test lets it go.
  let answer;
  const held = new Promise(resolve => (answer = resolve));
  const exec = globalThis.__exec;
  globalThis.__exec = async (...call) => {
    const at = p.far.asked.length;
    const reply = exec(...call);
    if (p.far.asked[at]?.request?.subtype === 'set_model') await held;
    return reply;
  };
  p.log('c', init('claude-sonnet-5-5'));
  assert.deepEqual((await p.four()).marked, ['sonnet']);
  const done = p.v.setModel('haiku', p.cx);
  assert.equal(p.s.session.pendingModel, 'haiku');
  assert.equal(p.s.session.model, 'claude-sonnet-5-5');
  const got = await p.four();
  assert.equal(p.s.session.pendingModel, 'haiku', 'still out');
  assert.ok(got.box.includes('haiku'));
  assert.deepEqual(got.marked, ['haiku']);
  assert.equal(got.auto, false);
  assert.deepEqual(got.efforts, ['none']);
  assert.deepEqual(got.line, { id: 'claude-haiku-4-5@20251001', display_name: 'Haiku 4.5' });
  answer();
  await done;
  assert.equal(p.s.session.pendingModel, null);
  assert.deepEqual((await p.four()).marked, ['haiku']);
});

test('of two rows that are one model, the one picked is the one marked ("default" is one of the others)', async () => {
  const p = await pane({
    control: {
      set_model: request => ({
        model: request.model ? 'claude-opus-5-5' : 'claude-opus-5-5',
      }),
    },
  });
  // Started with no model named: "default".
  p.log('c', init('claude-opus-5-5'));
  assert.deepEqual((await p.four()).marked, ['default']);
  await p.v.setModel('opus', p.cx);
  const picked = await p.four();
  assert.deepEqual(picked.marked, ['opus']);
  assert.deepEqual(picked.line, {
    id: 'claude-opus-5-5',
    display_name: 'Opus 5.5',
  });
  await p.v.setModel('default', p.cx);
  assert.deepEqual((await p.four()).marked, ['default']);
  // A start that was told "opus" (the daemon says so).
  const told = await pane();
  told.log('b', { type: 'spawn', model: 'opus' });
  told.log('c', init('claude-opus-5-5'));
  assert.deepEqual((await told.four()).marked, ['opus']);
});

test('before a first turn, the model the settings name is the one all four read', async () => {
  const p = await pane();
  p.log('b', { type: 'settings', model: 'claude-sonnet-5-5' });
  const got = await p.four();
  assert.ok(got.box.includes('sonnet-5-5'));
  assert.deepEqual(got.marked, ['sonnet']);
  assert.equal(got.auto, true);
  assert.deepEqual(got.efforts, ['low', 'high']);
  assert.deepEqual(got.line, {
    id: 'claude-sonnet-5-5',
    display_name: 'Sonnet 5.5',
  });
});

test("before the settings are known, the model the start was told to use, by the daemon's word or the pane's", async () => {
  const mine = await pane();
  mine.v.p.opts = { model: 'haiku' };
  const expected = {
    marked: ['haiku'],
    auto: false,
    efforts: ['none'],
    line: { id: 'claude-haiku-4-5@20251001', display_name: 'Haiku 4.5' },
  };
  const { box, ...got } = await mine.four();
  assert.ok(box.includes('haiku-4-5'));
  assert.deepEqual(got, expected);
  const daemons = await pane();
  daemons.log('b', { type: 'spawn', model: 'haiku' });
  const { box: _box, ...same } = await daemons.four();
  assert.deepEqual(same, expected);
  // Nothing named at all, and no list: the control says "model", the status line no id.
  const bare = await pane();
  bare.s.models = [];
  const none = await bare.four();
  assert.ok(none.box.includes('model'));
  assert.deepEqual(none.line, { id: '', display_name: '' });
});
