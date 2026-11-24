// tools/test.sh node test/term25-asked.test.mjs
// 25S4: the terminal his line is typed into is the one that was asked for.
// `typeThere` looked first by the conversation alone (commands.js `resumedIn`), which
// asks neither that the terminal is new nor what it runs, and by what was asked
// (`askedFor`) only where that found none: a new terminal listed a look before the asked
// one got his line once it said idle, or held the two-minute wait while the asked one
// stood idle.
// Now `askedFor` is the way, with a conversation as without one: live, not listed at the
// ask, and running what was asked word for word. Only when the app's time to list one
// is over, and none is listed as it was asked for, the new terminal that picks the
// conversation up with the asked program among its words (`pickedUp`).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './stubs/term25.mjs';

const SHIP = ['/', 's', 'h', 'i', 'p', 'space', 'h', 'i', 'g', 'h'];
const typedInto = w => w.typed.map(k => k.address);

test('another new terminal with the conversation is listed a look before the asked one, and says idle: the line goes to the one that was asked for', async t => {
  const w = await world(t, {
    plan: () => ({
      listMs: 1500,
      promptMs: 2500,
      stranger: { argv: ['claude', '-r', 'S'], status: 'idle', afterMs: 0 },
    }),
  });
  await w.line('/ship high', '/ship high');
  await w.seconds(6);
  assert.deepEqual(
    w.typed.map(k => [k.address, ...k.keys]),
    [['t1', ...SHIP]]
  );
  assert.equal(w.said(), null);
});

test('a new terminal that names the conversation and never says idle does not hold the wait: the asked one is typed into within seconds', async t => {
  const w = await world(t, {
    plan: () => ({
      listMs: 1500,
      promptMs: 2500,
      stranger: { argv: ['vim', '--resume', 'S'], afterMs: 0 },
    }),
  });
  await w.line('/ship high', '/ship high');
  await w.seconds(6);
  assert.deepEqual(typedInto(w), ['t1']);
  assert.deepEqual(
    w.m.ran('pane.zoom'),
    [{ pane: 'p1' }],
    'and the asked one takes the tab, no other'
  );
});

test('the same where the app lists the program as the path it was found at', async t => {
  const w = await world(t, {
    plan: () => ({
      listMs: 1500,
      promptMs: 2500,
      listedAs: argv => ['/home/u/.local/bin/claude', ...argv.slice(1)],
      stranger: { argv: ['claude', '-r', 'S'], status: 'idle', afterMs: 0 },
    }),
  });
  await w.line('/ship high', '/ship high');
  await w.seconds(6);
  assert.deepEqual(typedInto(w), ['t1']);
});

test('where the asked one never comes, a new terminal that only names the conversation gets nothing', async t => {
  for (const argv of [
    ['vim', '--resume', 'S'],
    ['sh', '-c', 'cat', '--resume', 'S'],
    ['claude', '--resume', 'S', '--fork-session'],
    ['claude', '--resume', 'OTHER'],
  ]) {
    const w = await world(t, {
      plan: () => ({
        listMs: 600000,
        stranger: { argv, status: 'idle', afterMs: 0 },
      }),
    });
    await w.line('/ship high', '/ship high');
    await w.seconds(130);
    assert.deepEqual(w.typed, [], argv.join(' '));
  }
});

test('an app that lists the terminal by other words than were asked: found when its time to list one is over, by the conversation and the program', async t => {
  // (Asked behind `env`, listed as the program that `env` became. Nothing has shown the
  // app doing so; where it does, the line is typed twenty seconds later, not never.
  // 26S4: at the LAST look alone, as term25 had it. It was asked at every look from
  // the fifth second on: whatever picked the conversation up meanwhile got the line.)
  const w = await world(t, {
    start: { cwd: '/w', drop_env: ['CLAUDECODE'] },
    plan: () => ({
      listedAs: () => ['claude', '--resume', 'S'],
      promptMs: 500,
    }),
  });
  await w.line('/ship high', '/ship high');
  assert.deepEqual(w.m.ran('terminal.open')[0].argv, [
    'env',
    '-u',
    'CLAUDECODE',
    'claude',
    '--resume',
    'S',
  ]);
  await w.seconds(18);
  assert.deepEqual(w.typed, [], 'not before');
  await w.seconds(4);
  assert.deepEqual(typedInto(w), ['t1']);
  assert.equal(w.said(), null);
});

test('…never a terminal that was listed before he pressed Enter, whatever it runs', async t => {
  const w = await world(t, {
    id: null,
    olds: [{ argv: ['claude'], status: 'idle' }],
    plan: () => ({ listMs: 600000 }),
  });
  await w.line('/theme', '/theme');
  await w.seconds(22);
  assert.deepEqual(w.typed, []);
  assert.equal(
    w.said(),
    "Not typed in the terminal: no new terminal appeared in the app's list within 20 seconds. Your line: /theme"
  );
});

test("…nor one the app's list missed at the moment of his Enter", async t => {
  const w = await world(t, {
    id: null,
    olds: [{ argv: ['claude'], status: 'idle' }],
    plan: () => ({ listMs: 600000 }),
  });
  await w.seconds(2);
  w.miss(900);
  await w.line('/theme', '/theme');
  await w.seconds(10);
  assert.deepEqual(
    w.typed,
    [],
    'the older plain claude is not "new" because one look missed it'
  );
});

test('a line with a character herdr-core cannot press, and the terminal ended meanwhile: no "type it there", no clipboard', async t => {
  const w = await world(t, { plan: () => ({ paneMs: 3000, livesMs: 1500 }) });
  w.copy('MINE');
  await w.line('/ship +bot', '/ship +bot');
  await w.seconds(12);
  assert.equal(w.m.cx.clipboard, 'MINE');
  assert.equal(
    w.said(),
    'Not typed: Claude Code ended in the terminal before its prompt came up. Your line: /ship +bot'
  );
  assert.equal(w.box(), '/ship +bot');
  assert.deepEqual(w.flags, []);
});
