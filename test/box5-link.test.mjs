// What the box and the read loop cost Claude's machine in processes: a folder typed after
// /cd is listed once per folder, not once per key; and several readers wait on the log
// only while it brings something.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, realPane } from './stubs/pane.mjs';

const input = await import('../mod/input.js');
const { Session } = await import('../mod/transport.js');

holdClock();

// -- a folder after /cd -----------------------------------------------------------------------------

// The far side's `dirs` (bridge.py cmd_dirs) over a made-up tree: the folders in the
// folder of what is typed whose names start with its last part, hidden ones only for a
// name that starts with a dot.
const TREE = {
  '': ['.git', '.github', 'docs', 'scripts', 'src', 'Source Maps'],
  'src/': ['.cache', 'core', 'components', 'cli'],
  'src/core/': ['utils'],
};
function dirs(typed, limit = 40) {
  const cut = typed.lastIndexOf('/') + 1;
  const [shown, last] = [typed.slice(0, cut), typed.slice(cut)];
  const names = [...(TREE[shown] ?? [])].sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase())
  );
  const items = names
    .filter(name => !name.startsWith('.') || last.startsWith('.'))
    .filter(name => name.toLowerCase().startsWith(last.toLowerCase()))
    .slice(0, limit)
    .map(name => `${shown}${name}/`);
  return typed === '~' || typed === '..' ? [`${typed}/`, ...items] : items;
}
const option = (args, name) => args[args.indexOf(name) + 1];

test('folders in a listing: what the pane picks from one listing is what the far side would answer for each text', () => {
  for (const typed of [
    '',
    's',
    'S',
    'sr',
    'src',
    'so',
    'x',
    '.',
    '.g',
    '.gith',
    '..',
    '~',
    'src/',
    'src/c',
    'src/co',
    'src/.',
    'src/core/u',
  ]) {
    const { ask } = input.folderParts(typed);
    assert.deepEqual(
      input.foldersNamed(dirs(ask, 1000), typed),
      dirs(typed),
      JSON.stringify(typed)
    );
  }
  // No more than a list shows.
  const many = Array.from({ length: 90 }, (_, n) => `d${n}/`);
  assert.equal(input.foldersNamed(many, 'd').length, 40);
});

test('/cd: a path typed key by key lists each folder once, and the list follows every key', async () => {
  const far = farSide({
    bridge: {
      dirs: args => ({
        items: dirs(option(args, '--prefix'), Number(option(args, '--limit'))),
      }),
    },
  });
  const { v, cx } = await realPane();
  const c = v.composer;
  cx.timer.after = (_ms, fn) => fn(cx); // the pause before a search goes out
  const asked = () => far.ran().filter(call => call.startsWith('dirs'));
  const type = async text => {
    c.input.text = text;
    c.changed(cx);
    await cx.settle();
    return c.menu()?.items ?? [];
  };
  assert.deepEqual(await type('/cd s'), ['scripts/', 'Source Maps/', 'src/']);
  assert.deepEqual(await type('/cd sr'), ['src/']);
  assert.deepEqual(await type('/cd src'), ['src/']);
  assert.deepEqual(await type('/cd src/'), [
    'src/cli/',
    'src/components/',
    'src/core/',
  ]);
  assert.deepEqual(await type('/cd src/c'), [
    'src/cli/',
    'src/components/',
    'src/core/',
  ]);
  assert.deepEqual(await type('/cd src/co'), ['src/components/', 'src/core/']);
  assert.deepEqual(await type('/cd src/cor'), ['src/core/']);
  // Back again, a key at a time: nothing more is asked.
  assert.deepEqual(await type('/cd src/'), [
    'src/cli/',
    'src/components/',
    'src/core/',
  ]);
  assert.deepEqual(await type('/cd s'), ['scripts/', 'Source Maps/', 'src/']);
  assert.deepEqual(asked(), [
    'dirs --prefix  --limit 1000 --cwd /w',
    'dirs --prefix src/ --limit 1000 --cwd /w',
  ]);
  // Hidden folders come for a name that starts with a dot: a listing of their own.
  assert.deepEqual(await type('/cd .g'), ['.git/', '.github/']);
  assert.deepEqual(await type('/cd .gith'), ['.github/']);
  assert.deepEqual(await type('/cd ..'), ['../']);
  assert.deepEqual(await type('/cd ~'), ['~/']);
  assert.equal(asked().length, 3);
  assert.equal(asked()[2], 'dirs --prefix . --limit 1000 --cwd /w');
  // A listing is believed for a minute: a folder made since then shows after that.
  TREE[''].push('sandbox');
  assert.deepEqual(await type('/cd sa'), []);
  cx.elapse(61000);
  assert.deepEqual(await type('/cd san'), ['sandbox/']);
  assert.equal(asked().length, 4);
  TREE[''].pop();
});

test('/cd: keys typed while the listing is on its way start no second one; one that failed is asked again', async () => {
  let fails = true;
  const far = farSide({
    bridge: {
      dirs: args =>
        fails ? new Error('ssh: connection lost') : { items: dirs(option(args, '--prefix'), 1000) },
    },
  });
  // The far side's answer to a listing, held until the test lets it go.
  let answer;
  const held = new Promise(resolve => (answer = resolve));
  const exec = globalThis.__exec;
  globalThis.__exec = async (...call) => {
    const reply = exec(...call);
    if (call[1].includes('dirs') && !fails) await held;
    return reply;
  };
  const { v, cx } = await realPane();
  const c = v.composer;
  cx.timer.after = (_ms, fn) => fn(cx);
  const asked = () => far.ran().filter(call => call.startsWith('dirs')).length;
  const type = async text => {
    c.input.text = text;
    c.changed(cx);
    for (let turn = 0; turn < 10; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  };
  await type('/cd s');
  assert.deepEqual([asked(), c.fileItems], [1, []]);
  fails = false;
  await type('/cd sr');
  await type('/cd src');
  await type('/cd sr');
  assert.equal(asked(), 2, 'one listing on its way, for all three keys');
  answer();
  await cx.settle();
  assert.deepEqual(c.menu()?.items, ['src/']);
});

test('/cd: a folder with more folders than one listing holds is asked for what is typed, as before', async () => {
  const many = Array.from(
    { length: 1200 },
    (_, n) => `pkg-${String(n).padStart(4, '0')}`
  );
  const far = farSide({
    bridge: {
      dirs: args => {
        const typed = option(args, '--prefix');
        const found = many
          .filter(name => name.startsWith(typed))
          .slice(0, Number(option(args, '--limit')));
        return { items: found.map(name => `${name}/`) };
      },
    },
  });
  const { v, cx } = await realPane();
  const c = v.composer;
  cx.timer.after = (_ms, fn) => fn(cx);
  c.input.text = '/cd pkg-11';
  c.changed(cx);
  await cx.settle();
  // (Names past the first thousand: the listing alone would not have them.)
  assert.equal(c.menu().items.length, 40);
  assert.equal(c.menu().items[0], 'pkg-1100/');
  assert.deepEqual(
    far.ran().filter(call => call.startsWith('dirs')),
    [
      'dirs --prefix  --limit 1000 --cwd /w',
      'dirs --prefix pkg-11 --limit 40 --cwd /w',
    ]
  );
});

// -- the readers of the log ---------------------------------------------------------------------------

let seq = 0;
const line = (k, d) => ({ s: (seq += 1), t: 1, k, d });
const said = text => line('c', { type: 'tool_use_summary', summary: text });
const INIT = line('c', { type: 'system', subtype: 'init' });
const WORKING = line('c', {
  type: 'stream_event',
  event: { type: 'message_start', message: { id: 'm' } },
});
async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}
const settled = async () => {
  for (let turn = 0; turn < 30; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};

test('while Claude works five readers wait only while the log brings something: a quiet turn keeps one', async () => {
  const open = [];
  const snapshots = [piece(0, [INIT, WORKING, said('zero')])];
  farSide({
    bridge: {
      status: {
        alive: true,
        log: true,
        meta: { state: 'running', session_id: 'S' },
      },
    },
    tail: call =>
      call.offset === 0 && snapshots.length
        ? snapshots.shift()
        : new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const cx = context();
  s.run(cx);
  // Something just came (the log's start): five wait, each to hand over a piece.
  await until('five reads wait', () => open.length === 5);
  const at = open[0].offset;
  // A command that runs for minutes, or a card that waits: every reader comes back
  // empty after its twelve seconds, and one is sent in their place, not five.
  cx.elapse(12000);
  for (const poll of open.slice(0, 5)) poll.answer(piece(at));
  await until('a read was sent', () => open.length > 5);
  await settled();
  assert.equal(open.length, 6, 'one reader for a quiet turn');
  cx.elapse(12000);
  open[5].answer(piece(at));
  await until('and one after it', () => open.length === 7);
  await settled();
  assert.equal(open.length, 7);
  // Output again: that one reader hands it over at once, and five wait for what follows.
  cx.elapse(3000);
  const one = piece(at, [said('one')]);
  open[6].answer(one);
  await until('five again', () => open.length === 12);
  await settled();
  assert.equal(open.length, 12);
  assert.equal(open.at(-1).offset, one[0].o);
  // Still coming a few seconds later: each reader that brought a piece is replaced.
  cx.elapse(5000);
  open[7].answer(piece(one[0].o, [said('two')]));
  await until('replaced', () => open.length === 13);
  await settled();
  assert.equal(open.length, 13);
  s.close();
});

test('a conversation that wakes is not taken for a loop gone silent: the quiet of its sleep is not the reader\'s', async () => {
  const open = [];
  const snapshots = [piece(0, [INIT, said('yesterday')], { alive: false })];
  const far = farSide({
    daemon: 'dead',
    bridge: {
      status: () =>
        far.daemon === 'dead'
          ? { alive: false, log: true, meta: { state: 'stopped', session_id: 'S' } }
          : { alive: true, log: true, meta: { state: 'idle', session_id: 'S' } },
    },
    tail: call =>
      call.offset === 0 && snapshots.length
        ? snapshots.shift()
        : new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  const cx = context();
  s.run(cx);
  await until('it sleeps', () => s.link === 'stopped');
  // An hour asleep; then something wakes it (another pane's message started the daemon).
  cx.elapse(3600 * 1000);
  far.daemon = 'live';
  s.wake();
  await until('it reads on', () => s.link === 'live' && open.length === 1);
  // No read has answered yet, and that is no silence: the pane's clock leaves the loop be.
  assert.equal(s.stall(), null);
  // A reader that then says nothing for too long is still found out.
  cx.elapse(25000);
  assert.equal(s.stall(), 'silent');
  s.close();
});
