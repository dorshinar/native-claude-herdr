// node --test test/
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  FEED,
  SCRIPT,
  bare,
  findPane,
  linesFor,
  machineOf,
  orphans,
  placeOf,
  terminalsOf,
  withStandIn,
} from '../mod/standin.js';

const MOD = 'my-claude';
const block = (id, content, more = {}) => ({
  type: 'block',
  id,
  content,
  ...more,
});
// A machine's layout document as Herdr 0.1 writes it: a tab's root is a row of blocks.
const doc = () => ({
  spaces: [
    {
      id: 'sp1',
      name: 'one',
      tabs: [
        {
          id: 'tb1',
          name: '',
          root: {
            type: 'row',
            id: 'tb1',
            children: [block('p1', { terminal: 't1' })],
          },
        },
        {
          id: 'tb2',
          name: 'claude',
          root: {
            type: 'row',
            id: 'tb2',
            children: [
              block(
                'p2',
                { mod: MOD, props: { slot: 'a' } },
                { size: { weight: 1 } }
              ),
              {
                type: 'column',
                id: 'c1',
                children: [
                  block('p3', { terminal: 't2' }),
                  block('p4', { mod: MOD }),
                ],
              },
            ],
          },
        },
      ],
    },
    {
      id: 'sp2',
      name: 'two',
      tabs: [
        {
          id: 'tb3',
          name: '',
          root: {
            type: 'row',
            id: 'tb3',
            children: [block('p5', { mod: MOD })],
          },
        },
      ],
    },
  ],
});

test('ids of another machine lose its name', () => {
  assert.equal(bare('cloudtop/tb2'), 'tb2');
  assert.equal(bare('tb2'), 'tb2');
  assert.equal(machineOf('cloudtop/t7'), 'cloudtop');
  assert.equal(machineOf('t7'), null);
});

test('a pane is found by its slot, or by its tab when it has none', () => {
  assert.deepEqual(findPane(doc(), MOD, { match: p => p.slot === 'a' }), {
    space: 'sp1',
    tab: 'tb2',
    pane: 'p2',
  });
  assert.deepEqual(findPane(doc(), MOD, { tab: 'tb2', match: p => !p.slot }), {
    space: 'sp1',
    tab: 'tb2',
    pane: 'p4',
  });
  assert.deepEqual(
    findPane(doc(), MOD, { tab: 'cloudtop/tb3', match: p => !p.slot }),
    {
      space: 'sp2',
      tab: 'tb3',
      pane: 'p5',
    }
  );
  assert.equal(findPane(doc(), MOD, { match: p => p.slot === 'zz' }), null);
  assert.equal(findPane({}, MOD), null);
  assert.equal(findPane(null, MOD), null);
});

test('a stand-in goes last in its tab, takes no room, and leaves the rest as it was', () => {
  const before = doc();
  const after = withStandIn(before, 'tb2', 't9', 'p9');
  assert.deepEqual(before, doc(), 'the document given is not changed');
  const kids = after.spaces[0].tabs[1].root.children;
  assert.deepEqual(kids.at(-1), {
    type: 'block',
    id: 'p9',
    content: { terminal: 't9' },
    size: { px: 0 },
  });
  kids.pop();
  assert.deepEqual(after, doc());
  assert.deepEqual(
    placeOf(withStandIn(doc(), 'tb2', 't9', 'p9'), 't9').tab,
    'tb2'
  );
  assert.equal(placeOf(doc(), 't9'), null);
});

test('a tab that is gone, or made another way, is left alone', () => {
  assert.equal(withStandIn(doc(), 'tb7', 't9', 'p9'), null);
  const odd = doc();
  odd.spaces[0].tabs[1].root = block('p2', { mod: MOD });
  assert.equal(withStandIn(odd, 'tb2', 't9', 'p9'), null);
  assert.equal(withStandIn({ spaces: 'no' }, 'tb2', 't9', 'p9'), null);
});

test('the terminals of a tab', () => {
  assert.deepEqual(terminalsOf(doc(), 'tb2'), ['t2']);
  assert.deepEqual(terminalsOf(withStandIn(doc(), 'cloudtop/tb2', 't9', 'p9'), 'tb2'), ['t2', 't9']);
  assert.deepEqual(terminalsOf(doc(), 'tb9'), []);
});

test('stand-ins whose pane is gone are found', () => {
  const list = [
    { address: 't7', pane: 'p2' },
    { address: 'cloudtop/t8', pane: 'cloudtop/p5' },
    { address: 't9', pane: 'p77' },
  ];
  assert.deepEqual(orphans(doc(), MOD, list), ['t9']);
});

test('what a stand-in is told', () => {
  assert.deepEqual(
    linesFor({
      status: 'working',
      title: 'Fix the\nlogin\u001b bug',
      cwd: '/w',
    }),
    ['s state=working:app=claude-code', 't Fix the login bug', 'd /w']
  );
  assert.deepEqual(linesFor({ status: 'blocked', kind: 'question' }), [
    's state=blocked:app=claude-code:kind=question',
  ]);
  // Herdr decides between done and idle itself, by whether the person looked.
  assert.deepEqual(
    linesFor({ status: 'done', kind: 'question', cwd: 'relative' }),
    ['s state=idle:app=claude-code']
  );
});

test('the script says what it is told, follows its fifo, and tidies up', async () => {
  const home = mkdtempSync(join(tmpdir(), 'mc-standin-'));
  const env = { ...process.env, XDG_STATE_HOME: home };
  const fifo = join(home, 'my-claude', 'agents', 'p1');
  const child = spawn(
    'sh',
    ['-c', SCRIPT, 'sh', 'p1', 's state=idle:app=claude-code'],
    {
      env,
      cwd: home,
    }
  );
  let out = '';
  child.stdout.on('data', chunk => (out += chunk));
  const until = async (what, ms = 4000) => {
    const end = Date.now() + ms;
    while (!what() && Date.now() < end)
      await new Promise(r => setTimeout(r, 20));
    assert.ok(what(), `timed out; the script wrote ${JSON.stringify(out)}`);
  };
  try {
    await until(() =>
      out.includes('\u001b]7501;state=idle:app=claude-code\u001b\\')
    );
    await until(() => existsSync(fifo));
    const feed = (...lines) =>
      execFileSync('sh', ['-c', FEED, 'sh', 'p1', ...lines], { env });
    feed(
      's state=working:app=claude-code',
      't Fix 100% of it',
      `d ${tmpdir()}`
    );
    await until(() =>
      out.includes('\u001b]7501;state=working:app=claude-code\u001b\\')
    );
    await until(() => out.includes('\u001b]2;Fix 100% of it\u001b\\'));
    // A second writer after the first one closed: the script opened its fifo again.
    feed('s state=blocked:app=claude-code:kind=permission');
    await until(() =>
      out.includes('state=blocked:app=claude-code:kind=permission')
    );
    // Nobody is fed through a fifo that is not there.
    assert.throws(() =>
      execFileSync('sh', ['-c', FEED, 'sh', 'p2', 's x'], {
        env,
        stdio: 'pipe',
      })
    );
    assert.ok(!existsSync(join(home, 'my-claude', 'agents', 'p2')));
    child.kill('SIGHUP');
    await new Promise(r => child.on('exit', r));
    assert.ok(!existsSync(fifo), 'the fifo goes with the script');
  } finally {
    child.kill('SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});
