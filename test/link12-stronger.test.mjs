// tools/test.sh node test/link12-stronger.test.mjs
// 7L2: a start that is under way was the answer to every asking that came meanwhile,
// whatever that one asked for. The loop asks plainly as a pane connects (an older
// daemon whose Claude Code does not run is left as it is: nobody asked for Claude
// Code), and a Wake pressed in that moment got that answer: nothing started, and the
// person's word was lost. An asking that wants more than the one under way now waits
// for it and asks for itself.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
holdClock();

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const START = { start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] }, cwd: '/w', name: 'mc-t' };
// A daemon of an earlier build whose Claude Code has left: a plain asking leaves it.
const LEFT = { started: false, stale: true, asleep: true, meta: { state: 'exited', session_id: 'S' } };

// A slot whose `ensure` answers when the test lets it: `asked` has each asking's flags,
// with `answer(reply)`.
function slot() {
  const asked = [];
  const far = farSide({
    bridge: {
      status: { alive: true, log: true, meta: { state: 'exited', session_id: 'S' } },
    },
    tail: call => (call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {})),
  });
  const exec = globalThis.__exec;
  globalThis.__exec = (program, args, options) => {
    if (args[4] !== 'ensure') return exec(program, args, options);
    return new Promise(resolve =>
      asked.push({
        flags: args.filter(a => /^--(wake|replace|fresh)$/.test(a)).join(' '),
        answer: reply => resolve({ code: 0, stdout: JSON.stringify(reply), stderr: '' }),
      })
    );
  };
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  return { far, asked, s, cx: context() };
}
const runs = far => far.hc.filter(args => args[0] === 'run').length;

test('a Wake while the plain asking of a pane that connects is under way is asked for itself', async () => {
  const { far, asked, s, cx } = slot();
  s.run(cx);
  await until('the loop asks plainly', () => asked.length === 1);
  assert.equal(asked[0].flags, '');
  // The button under a conversation that does not run, pressed now.
  const woke = s.takeBack();
  await settled();
  assert.equal(asked.length, 1);
  asked[0].answer(LEFT);
  await until('the Wake is asked', () => asked.length === 2);
  assert.equal(asked[1].flags, '--wake'); // (it got the plain answer: nothing was started)
  asked[1].answer(START);
  const reply = await woke;
  assert.deepEqual([Boolean(reply.start), runs(far), s.unwoken], [true, 1, false]);
  s.close();
});

test('an asking that wants no more than the one under way has its answer, as before', async () => {
  const { far, asked, s } = slot();
  const wake = s.ensure({ wake: true });
  const plain = s.ensure();
  const clock = s.ensure({ replace: true });
  const same = s.ensure({ wake: true });
  await settled();
  assert.equal(asked.length, 1);
  asked[0].answer(START);
  const replies = await Promise.all([wake, plain, clock, same]);
  assert.equal(new Set(replies).size, 1);
  assert.deepEqual([asked.length, runs(far)], [1, 1]);
  s.close();
});

test("a plain asking is not answered by the clock's, which starts nothing where no daemon lives", async () => {
  const { far, asked, s } = slot();
  const clock = s.ensure({ replace: true });
  const plain = s.ensure();
  await settled();
  asked[0].answer({ started: false, gone: true });
  await until('the plain one is asked', () => asked.length === 2);
  assert.deepEqual(
    asked.map(a => a.flags),
    ['--replace', '']
  );
  asked[1].answer(START);
  assert.equal((await clock).gone, true);
  assert.deepEqual([Boolean((await plain).start), runs(far)], [true, 1]);
  s.close();
});

test('a start under way that did start a daemon is the answer to whoever asked for more: a daemon just started is not asked about again', async () => {
  const { far, asked, s } = slot();
  const plain = s.ensure();
  const wake = s.ensure({ wake: true });
  // (/clear of a conversation that sleeps: the daemon that was started so is sent the
  // command, test/route12-table.test.mjs.)
  const fresh = s.ensure({ wake: true, fresh: true });
  await settled();
  asked[0].answer(START);
  const replies = await Promise.all([plain, wake, fresh]);
  assert.deepEqual(
    replies.map(reply => [Boolean(reply.start), reply.fresh]),
    [
      [true, false],
      [true, false],
      [true, false],
    ]
  );
  assert.deepEqual([asked.length, runs(far)], [1, 1]);
  s.close();
});

test('one that failed is no answer to an asking for more: that one asks for itself', async () => {
  const { far, asked, s } = slot();
  const plain = s.ensure();
  const wake = s.ensure({ wake: true });
  await settled();
  asked[0].answer({ error: 'no such folder: /w' });
  await assert.rejects(plain, /no such folder/);
  await until('the Wake is asked', () => asked.length === 2);
  asked[1].answer(START);
  assert.deepEqual([Boolean((await wake).start), runs(far)], [true, 1]);
  s.close();
});
