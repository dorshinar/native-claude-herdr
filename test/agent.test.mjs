// The pane as one of Herdr's agents (mod/agent.js), on a real pane over a herdr-core that
// keeps a layout document: when the stand-in's block is written, and above all when it
// is not; what is taken out again; which stand-ins are ended.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { coreSide } from './stubs/core.mjs';
import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';

const { SCRIPT } = await import('../mod/standin.js');
const herdr = await import('herdr');

holdClock();

// Ids as the app makes them: a letter or two and 32 hex.
const hex = n => n.toString(16).padStart(2, '0').repeat(16);
const SPACE = `sp${hex(1)}`;
const TAB = `tb${hex(1)}`;
const SHELL = `p${hex(1)}`; // a terminal's pane beside the native one
const ME = `p${hex(2)}`; // the native pane
const OTHER = `p${hex(3)}`; // another native pane of the tab's machine
const GONE = `p${hex(4)}`; // one that was closed

// One space with one tab: a terminal and the native pane side by side.
const layout = () => ({
  spaces: [
    {
      id: SPACE,
      name: 'work',
      folder: '/w',
      tabs: [
        {
          id: TAB,
          name: '',
          root: {
            type: 'row',
            id: TAB,
            children: [
              { type: 'block', id: SHELL, content: { terminal: 't1' } },
              { type: 'block', id: ME, content: { mod: 'my-claude' } },
            ],
          },
        },
      ],
    },
  ],
});
const blocks = core => core.doc().spaces[0].tabs[0].root.children;
const standInBlocks = core => blocks(core).filter(b => b.size?.px === 0);

async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

// What the app lists as its panes: the native ones, and a stand-in's block once it has
// read the document with it.
const shows = (...panes) => {
  globalThis.__panes = panes;
};
const native = pane => ({ pane, mod: 'my-claude', tab: TAB });
const ready = (layout = 'ready') => {
  globalThis.__machines = [{ name: null, layout }];
};

// A pane in that tab, its log read once, over a core that holds the tab's document.
// `second`: a second passes on the pane's clock, and what it began is done.
async function pane() {
  globalThis.__shared = {};
  globalThis.__focused = null;
  globalThis.__ran = [];
  farSide();
  const core = coreSide({ docs: { '': layout() } });
  ready();
  shows(native(ME));
  const { v, cx } = await realPane();
  v.p.tab = TAB;
  v.session.snapshotAt = Date.now();
  const second = async (n = 1) => {
    for (let i = 0; i < n; i += 1) {
      cx.elapse(1000);
      await until('the agent rests', () => !v.agent.busy);
    }
  };
  return { v, cx, core, second };
}

// The same, with its stand-in running and its block in the document.
async function attached({ seen = true } = {}) {
  const made = await pane();
  await made.second();
  const address = made.core.terminals[0].address;
  const block = standInBlocks(made.core)[0];
  if (seen) shows(native(ME), { pane: block.id, terminal: address });
  made.core.calls.length = 0;
  return { ...made, address, block };
}

test("a pane's stand-in is started and its block written into the pane's tab, once", async () => {
  const { v, core, second } = await pane();
  await second();
  assert.deepEqual(core.calls, ['doc.get', 'doc.set']);
  const [run] = core.did('run');
  const cut = run.indexOf('--');
  assert.deepEqual(run.slice(0, cut), [
    'run',
    '--bg',
    '--json',
    '--no-parent',
    '--rm',
    '--label',
    `my-claude.agent=${ME}`,
    '--label',
    'my-claude.slot=t',
    '--cwd',
    '/w',
  ]);
  assert.deepEqual(run.slice(cut), [
    '--',
    'sh',
    '-c',
    SCRIPT,
    'sh',
    ME,
    's state=idle:app=claude-code',
    't Claude Code',
    'd /w',
  ]);
  // One block more, last in the tab, with no room on screen; nothing else changed.
  const added = blocks(core).at(-1);
  assert.match(added.id, /^p[0-9a-f]{32}$/);
  assert.deepEqual(added, {
    type: 'block',
    id: added.id,
    content: { terminal: 't9' },
    size: { px: 0 },
  });
  blocks(core).pop();
  assert.deepEqual(core.doc(), layout());
  blocks(core).push(added);

  // While the app does not show it yet, it is looked into again, and nothing is made twice.
  await second(5);
  assert.equal(core.did('run').length, 1);
  assert.deepEqual(
    core.calls.filter(c => c !== 'doc.get'),
    ['doc.set']
  );
  assert.equal(v.agent.speaks, false);
  // The app shows the block: Herdr hears the pane through the stand-in from now on.
  shows(native(ME), { pane: added.id, terminal: 't9' });
  await second();
  assert.equal(v.agent.speaks, true);
});

test('before its log was read once, a pane says nothing about itself', async () => {
  const { v, core, second } = await pane();
  v.session.snapshotAt = undefined;
  await second(3);
  assert.deepEqual([core.calls, core.hc], [[], []]);
});

test('`agent: false` in the props leaves the pane out', async () => {
  const { v, core, second } = await pane();
  v.p.agent = false;
  await second(3);
  assert.deepEqual([core.calls, core.hc], [[], []]);
});

test('a write that finds a newer document reads it again and writes onto that one', async () => {
  const { core, second } = await pane();
  // The app saves the document (a tab was renamed) between the pane's read and its write.
  let renamed = false;
  core.before = method => {
    if (method !== 'doc.set' || renamed) return;
    renamed = true;
    core.write('', doc => (doc.spaces[0].tabs[0].name = 'renamed meanwhile'));
  };
  await second();
  assert.deepEqual(core.calls, [
    'doc.get',
    'doc.set refused',
    'doc.get',
    'doc.set',
  ]);
  assert.equal(core.doc().spaces[0].tabs[0].name, 'renamed meanwhile');
  assert.equal(standInBlocks(core).length, 1);
  assert.equal(core.did('run').length, 1);
});

test('a document that keeps changing is written to four times at most, then left for later', async () => {
  const { v, core, second } = await pane();
  let changes = 0;
  core.before = method => {
    if (method !== 'doc.set' || changes >= 8) return;
    changes += 1;
    core.write('', doc => (doc.spaces[0].name = `work ${changes}`));
  };
  await second();
  assert.deepEqual(
    core.calls.filter(c => c !== 'doc.get'),
    ['doc.set refused', 'doc.set refused', 'doc.set refused', 'doc.set refused']
  );
  assert.equal(standInBlocks(core).length, 0);
  assert.equal(v.agent.error, 'the document changed');
  // Not at once again: after eight seconds.
  await second(7);
  assert.equal(core.calls.filter(c => c !== 'doc.get').length, 4);
  await second(2);
  assert.equal(core.calls.at(-1), 'doc.set refused');
  assert.equal(
    core.did('run').length,
    1,
    'the stand-in that runs is used, not a second one'
  );
});

test('any other failure of a write is not tried again on the spot', async () => {
  const { v, core, second } = await pane();
  core.before = method => {
    if (method === 'doc.set') throw new Error('the core is busy');
  };
  await second();
  assert.deepEqual(core.calls, ['doc.get', 'doc.set failed']);
  assert.equal(v.agent.error, 'the core is busy');
});

test('nothing is written while the app has not read the layout of the machine', async () => {
  for (const state of ['loading', 'unavailable']) {
    const { v, core, second } = await pane();
    ready(state);
    await second(3);
    assert.deepEqual(
      core.calls.filter(c => c !== 'doc.get'),
      [],
      state
    );
    assert.equal(standInBlocks(core).length, 0, state);
    assert.equal(v.agent.error, 'the layout is not ready', state);
    // Once it has, the block goes in, for the stand-in that was started meanwhile.
    ready();
    await second(20);
    assert.equal(standInBlocks(core).length, 1, state);
    assert.equal(core.did('run').length, 1, state);
  }
});

test('a tab of a make this code does not know is never written to', async () => {
  const { v, core, second } = await pane();
  core.write(
    '',
    doc => (doc.spaces[0].tabs[0].root.children[0].type = 'stack')
  );
  const before = structuredClone(core.doc());
  await second(3);
  assert.deepEqual(
    core.calls.filter(c => c !== 'doc.get'),
    []
  );
  assert.deepEqual(core.doc(), before);
  assert.equal(
    v.agent.error,
    'the tab is not in the layout document as expected'
  );
});

test('the app cannot read the layout with the block in it: the block comes out and the switch goes off', async () => {
  const { v, core, second, address } = await attached({ seen: false });
  v.changed(); // the pane says how it stands, under a key of its own
  ready('unavailable');
  await second();
  assert.deepEqual(core.calls, ['doc.get', 'doc.set']);
  assert.deepEqual(core.doc(), layout(), 'the document is as it was before the block');
  assert.deepEqual(core.did('kill'), [['kill', '--json', address]]);
  const off = herdr.shared('my-claude.agent');
  assert.equal(off.off, true);
  assert.equal(off.app, '0.0.0-test');
  // What the panes say of themselves is kept under another key: the switch is not it.
  assert.equal(herdr.shared('my-claude.status').t.status, 'idle');
  // Nothing is written again under this version of the app.
  ready();
  await second(30);
  assert.deepEqual(core.calls, ['doc.get', 'doc.set']);
  assert.equal(core.did('run').length, 1);
  assert.equal(v.agent.wanted, false);
});

test('once the app showed the block, or twenty seconds on, a layout that goes away is not its doing', async () => {
  const shown = await attached();
  await shown.second(2);
  ready('unavailable');
  await shown.second(3);
  assert.deepEqual(shown.core.calls, []);
  assert.equal(standInBlocks(shown.core).length, 1);
  assert.equal(herdr.shared('my-claude.agent'), null);

  const late = await attached({ seen: false });
  await late.second(21);
  late.core.calls.length = 0;
  ready('unavailable');
  await late.second(3);
  assert.deepEqual(
    late.core.calls.filter(c => c !== 'doc.get'),
    []
  );
  assert.equal(standInBlocks(late.core).length, 1);
});

test('the keyboard given to the stand-in goes back to the pane, five times a second at most', async () => {
  const { v, cx, address } = await attached();
  const handed = () => globalThis.__ran.filter(([name]) => name === 'pane.focus');
  // The keyboard is elsewhere: nothing to hand back.
  v.render(cx);
  assert.deepEqual(handed(), []);
  globalThis.__focused = { terminal: address };
  v.render(cx);
  assert.deepEqual(handed(), [['pane.focus', { pane: ME }]]);
  // Should the pane never take it, this does not go on at every frame.
  for (let frame = 0; frame < 20; frame += 1) v.render(cx);
  assert.equal(handed().length, 5);
  // The app focuses the pane a moment after the command: then the keyboard goes to its
  // place inside the pane.
  assert.notEqual(v.composer.input.focused, true);
  cx.elapse(40);
  assert.equal(v.composer.input.focused, true);
  cx.elapse(959);
  v.render(cx);
  assert.equal(handed().length, 5);
  cx.elapse(1);
  v.render(cx);
  assert.equal(handed().length, 6);
});

test('a sweep ends the stand-ins whose pane is gone, and no others', async () => {
  const { core, second, address } = await attached();
  const standIn = (address, pane, created_ms = 0) => ({
    address,
    state: 'live',
    labels: { 'my-claude.agent': pane },
    created_ms,
  });
  core.terminals.push(
    standIn('t20', OTHER), // its pane is open
    standIn('t21', GONE), // its pane was closed while its tab was not shown
    standIn('far/t3', GONE), // another machine's: not this pane's to judge
    { address: 't22', state: 'live', labels: {} }, // somebody's shell
    { ...standIn('t23', GONE), state: 'exited' }
  );
  shows(native(ME), native(OTHER), { pane: 'px', terminal: address });
  await second();
  assert.deepEqual(core.did('kill'), [['kill', '--json', 't21']]);
  // Not at every second.
  core.terminals.push(standIn('t24', GONE));
  await second(18);
  assert.equal(core.did('kill').length, 1);
  await second(2);
  assert.deepEqual(core.did('kill').at(-1), ['kill', '--json', 't24']);
});

test('a list of panes without this pane itself says nothing: no stand-in is ended by it', async () => {
  const { core, second, address } = await attached();
  core.terminals.push({
    address: 't20',
    state: 'live',
    labels: { 'my-claude.agent': OTHER },
    created_ms: 0,
  });
  // The layout of the pane's machine is not in: the app lists the stand-in's block and a
  // native pane of another machine, none of this one.
  shows({ pane: 'px', terminal: address }, native(`far/${OTHER}`));
  await second(25);
  assert.deepEqual(core.did('kill'), []);
});

test('two stand-ins for one pane (two screens made one each): the oldest stays', async () => {
  const { v, core, second } = await pane();
  const standIn = (address, created_ms) => ({
    address,
    state: 'live',
    labels: { 'my-claude.agent': ME },
    created_ms,
  });
  core.terminals.push(standIn('t31', 2000), standIn('t30', 1000));
  await second();
  assert.deepEqual(core.did('kill'), [['kill', '--json', 't31']]);
  assert.deepEqual(core.did('run'), []);
  assert.equal(v.agent.address, 't30');
  assert.equal(standInBlocks(core)[0].content.terminal, 't30');
});

test('the stand-in is told what the pane says of itself when that changes, and only then', async () => {
  const { v, core, second } = await attached();
  await second(3);
  assert.deepEqual(core.told, [], 'it was started with these lines');
  v.session.state.session.title = 'the\nrefactor';
  await second();
  assert.deepEqual(core.told, [
    {
      pane: ME,
      on: null,
      lines: ['s state=idle:app=claude-code', 't the refactor', 'd /w'],
    },
  ]);
  await second(3);
  assert.equal(core.told.length, 1);
  // Its fifo is gone, and so is the stand-in, while the app still shows its block: it is
  // not told again and again; a new one is made.
  core.fifo = false;
  core.terminals[0].state = 'exited';
  v.session.state.session.title = 'the tests';
  await second(10);
  assert.equal(core.told.length, 2);
  assert.equal(core.did('run').length, 2);
  assert.equal(standInBlocks(core).length, 2);
});

test('a pane that closes takes its stand-in with it; the app quitting does not', async () => {
  // Closed by the person: a moment into the call the app lists it no more.
  const closed = await attached();
  const closing = closed.v.close(closed.cx);
  shows();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(
    closed.core.did('kill'),
    [],
    'not before the app had its moment'
  );
  closed.cx.elapse(120);
  await closing;
  assert.deepEqual(closed.core.did('kill'), [
    ['kill', '--json', closed.address],
  ]);

  // The app quits: it closes its panes too, and they stay listed. The stand-in is kept
  // for the next start.
  const quit = await attached();
  const quitting = quit.v.close(quit.cx);
  await new Promise(resolve => setImmediate(resolve));
  quit.cx.elapse(120);
  await quitting;
  assert.deepEqual(quit.core.did('kill'), []);
});
