// tools/test.sh node test/link14-flight.test.mjs
// 8R3 with 8H2: a conversation's start that is under way had its place taken from it
// by every new loop (`run`), and by the end of any start, whichever one stood there.
// After the pane's clock replaced the loop, the new loop asked beside the start still
// out; when the first ended it cleared the second's place, and a message that came then
// was not joined to it: three askings and three `hc run` for one conversation. Now a
// start leaves its place by its own end only, as the helper on its way to a machine
// does (one `Flight` for both), and is given up before that only where the app is known
// to have dropped the mod's calls.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session, bridgePath } = await import('../mod/transport.js');
const clock = holdClock();

const home = mkdtempSync(`${tmpdir()}/mc-link14-flight-`);
globalThis.__appHome = home;
test.after(() => rmSync(home, { recursive: true, force: true }));

const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
const START = {
  start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
  cwd: '/w',
  name: 'mc-t',
};
const NOTHING = {
  started: false,
  stale: false,
  meta: { state: 'idle', session_id: 'S' },
};

// A slot whose `ensure` answers when the test lets it: `asked` has each asking's flags,
// with `answer(reply)`.
function slot() {
  const asked = [];
  const far = farSide({
    bridge: {
      status: {
        alive: true,
        log: true,
        meta: { state: 'exited', session_id: 'S' },
      },
    },
    tail: call =>
      call.offset === 0 ? piece(0, [INIT]) : new Promise(() => {}),
  });
  const exec = globalThis.__exec;
  globalThis.__exec = (program, args, options) => {
    if (args[4] !== 'ensure') return exec(program, args, options);
    return new Promise(resolve =>
      asked.push({
        flags: args
          .filter(a => /^--(wake|replace|fresh|hold)$/.test(a))
          .join(' '),
        answer: reply =>
          resolve({ code: 0, stdout: JSON.stringify(reply), stderr: '' }),
      })
    );
  };
  const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
  return { far, asked, s, cx: context() };
}
const runs = far => far.hc.filter(args => args[0] === 'run').length;

test('a copy closed while a start is out: the new loop asks beside it, and whoever comes then joins that one, whatever the first does', async () => {
  const { far, asked, s, cx } = slot();
  s.run(cx);
  await until('the loop asks', () => asked.length === 1);
  // The app dropped the mod's calls (a copy of it closed): the start may be among them.
  clock.now += 2000;
  assert.equal(s.kick(true, cx), true);
  s.run(cx);
  await until('the new loop asks for itself', () => asked.length === 2);
  // The first was not lost after all: it answers, and starts the daemon.
  asked[0].answer(START);
  await until('the terminal is started', () => runs(far) === 1);
  await settled();
  // A message now. (The first's end had cleared the second's place: a third asking.)
  const woke = s.takeBack();
  await settled();
  assert.equal(asked.length, 2);
  asked[1].answer(START);
  const reply = await woke;
  assert.deepEqual(
    [Boolean(reply.start), asked.length, runs(far)],
    [true, 2, 2]
  );
  await settled();
  // Both are over: the next asking is one of its own.
  const later = s.ensure();
  await until('asked anew', () => asked.length === 3);
  asked[2].answer(NOTHING);
  assert.equal((await later).started, false);
  s.close();
});

test('a loop that begins anew with no call lost joins the start under way: one asking, one terminal', async () => {
  const { far, asked, s, cx } = slot();
  s.run(cx);
  await until('the loop asks', () => asked.length === 1);
  // (Every new loop took the start's place away, with the start still out.)
  clock.now += 5000;
  s.run(cx);
  await settled();
  const woke = s.takeBack();
  await settled();
  assert.equal(asked.length, 1);
  asked[0].answer(START);
  const reply = await woke;
  await until('the log is read', () => s.link === 'live');
  assert.deepEqual([Boolean(reply.start), asked.length, runs(far)], [true, 1, 1]);
  s.close();
});

test('a start begun within the last second is kept when a copy closes: it was asked after the calls were dropped', async () => {
  const { far, asked, s, cx } = slot();
  s.run(cx);
  await until('the loop asks', () => asked.length === 1);
  clock.now += 500;
  assert.equal(s.kick(true, cx), true);
  s.run(cx);
  await settled();
  assert.equal(asked.length, 1);
  asked[0].answer(START);
  await until('the log is read', () => s.link === 'live');
  assert.deepEqual([asked.length, runs(far)], [1, 1]);
  s.close();
});

test('a start that failed leaves its place too: the next asking is one of its own', async () => {
  const { asked, s } = slot();
  const first = s.ensure();
  await settled();
  asked[0].answer({ error: 'no such folder: /w' });
  await assert.rejects(first, /no such folder/);
  assert.equal(s.starting, null);
  const next = s.ensure();
  await until('asked anew', () => asked.length === 2);
  asked[1].answer(NOTHING);
  assert.equal((await next).started, false);
  assert.equal(s.starting, null);
  s.close();
});

test('the five ways a start is asked for, and what each tells the far side', async () => {
  const told = [];
  for (const as of ['renew', 'open', 'wake', 'fresh', 'hold']) {
    const { asked, s } = slot();
    const going = s.ensure(as);
    await settled();
    told.push([as, asked[0].flags]);
    asked[0].answer(NOTHING);
    await going;
    s.close();
  }
  assert.deepEqual(told, [
    ['renew', '--replace'],
    ['open', ''],
    ['wake', '--wake'],
    ['fresh', '--wake --fresh'],
    ['hold', '--wake --hold'],
  ]);
});

test("which start under way is an asking's answer too: the table, cell by cell", async () => {
  const WAYS = ['renew', 'open', 'wake', 'fresh', 'hold'];
  // (Rows: the one under way. Columns: the asking that comes meanwhile, in the order
  // above. "=": joined; "+": it waits, and asks for itself.)
  const TABLE = {
    renew: '= + + + +',
    open: '= = + + +',
    wake: '= = = + +',
    fresh: '= = = = +',
    hold: '= = = + =',
  };
  for (const under of WAYS) {
    const cells = [];
    for (const as of WAYS) {
      const { asked, s } = slot();
      const first = s.ensure(under);
      const second = s.ensure(as);
      await settled();
      asked[0].answer(NOTHING);
      await first;
      await settled();
      cells.push(asked.length === 1 ? '=' : '+');
      if (asked[1]) asked[1].answer(NOTHING);
      await second;
      s.close();
    }
    assert.equal(cells.join(' '), TABLE[under], `under ${under}`);
  }
});

test('a sleeping pane too forgets a helper on its way when a copy closed: its next message carries it again', async () => {
  farSide();
  const calls = [];
  const exec = globalThis.__exec;
  globalThis.__exec = (program, args, options) => {
    const boot =
      args[1] === '-c' &&
      /^bridge_[0-9a-f]{16},tail_[0-9a-f]{16}$/.test(String(args[3]));
    const carry = program === 'sh' && String(args[1]).includes('hc file write');
    if (!boot && !carry) return exec(program, args, options);
    const word = carry
      ? 'carry'
      : args.slice(4).some(Boolean)
        ? 'place'
        : 'where';
    calls.push(word);
    // (Where the helper is: nowhere yet. What carries it never answers.)
    return word === 'where'
      ? Promise.resolve({ code: 0, stdout: '\n\n/far/my-claude\n', stderr: '' })
      : new Promise(() => {});
  };
  const of = word => calls.filter(c => c === word).length;
  const lost = bridgePath('seven');
  lost.catch(() => {});
  await until('both sources are carried', () => of('carry') === 2);
  clock.now += 5000;
  const s = new Session({ slot: 't', machine: 'seven', cwd: '/w' });
  s.link = 'stopped';
  // (No loop to replace: it sleeps. It returned before it forgot anything.)
  assert.equal(s.kick(true, context()), false);
  const again = bridgePath('seven');
  again.catch(() => {});
  await until('both sources are carried again', () => of('carry') === 4);
  s.close();
});
