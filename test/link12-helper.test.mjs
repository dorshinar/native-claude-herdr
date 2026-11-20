// tools/test.sh node test/link12-helper.test.mjs
// 7R5 with 7P6: the pane's helper on its way to a machine (transport.js `bridgePath`) was
// shared with nobody, not even with the same pane's next try: every asking that found it
// missing carried its 340 kB again, beside the copies still on their way (the first
// opening after an install, at 7 s a call: 24 calls and 1.42 MB up). Now one is under
// way for a machine at a time, for every pane and every try, while it is younger than a
// minute; where it is, is still asked by each for itself (a small question).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide, piece } from './stubs/far.mjs';
import { context, holdClock, settled, until } from './stubs/pane.mjs';

const { Session, bridgePath } = await import('../mod/transport.js');
const clock = holdClock();

const home = mkdtempSync(`${tmpdir()}/mc-link12-helper-`);
globalThis.__appHome = home;
test.after(() => rmSync(home, { recursive: true, force: true }));

// A machine that has no helper yet. `calls`: what was asked of it, by its word ('where':
// which of the two files are there; 'carry': one source, copied by herdr-core; 'place':
// what was carried is put in place), each with `answer()` for the test to let it go, or
// `fail(text)`. Anything else goes to the far side as it is.
function machine() {
  const m = { calls: [], there: false };
  const exec = globalThis.__exec;
  globalThis.__exec = (program, args, options) => {
    const boot =
      args[1] === '-c' &&
      /^bridge_[0-9a-f]{16},tail_[0-9a-f]{16}$/.test(String(args[3]));
    const carry = program === 'sh' && String(args[1]).includes('hc file write');
    if (!boot && !carry) return exec(program, args, options);
    const names = boot ? String(args[3]).split(',') : [];
    const word = carry
      ? 'carry'
      : args.slice(4).some(Boolean)
        ? 'place'
        : 'where';
    return new Promise(resolve => {
      const paths = () =>
        m.there ? names.map(n => `/far/my-claude/${n}.py`) : ['', ''];
      m.calls.push({
        word,
        on: options?.on ?? null,
        at: clock.now,
        answer() {
          if (word === 'place') m.there = true;
          resolve(
            carry
              ? {
                  code: 0,
                  stdout: JSON.stringify({ path: args[4] }),
                  stderr: '',
                }
              : {
                  code: 0,
                  stdout: `${[...paths(), '/far/my-claude'].join('\n')}\n`,
                  stderr: '',
                }
          );
        },
        fail: text => resolve({ code: 1, stdout: '', stderr: text }),
      });
    });
  };
  m.of = word => m.calls.filter(c => c.word === word);
  // Every call of that word that is still out is answered.
  m.let = async word => {
    for (const call of m.of(word)) call.answer();
    await settled();
  };
  return m;
}

test('one helper is under way to a machine at a time: every asking that finds it missing waits for that one', async () => {
  farSide();
  const m = machine();
  const first = bridgePath('one');
  await until('it asks where the helper is', () => m.of('where').length === 1);
  await m.let('where');
  await until('both sources are carried', () => m.of('carry').length === 2);
  // Another pane asks while the sources travel, and the first pane's next try: each
  // waits for the one that is on its way. (Each carried both again: 340 kB a time.)
  const second = bridgePath('one');
  clock.now += 20000;
  const third = bridgePath('one');
  await settled();
  assert.deepEqual([m.of('where').length, m.of('carry').length], [1, 2]);
  await m.let('carry');
  await until(
    'what was carried is put in place',
    () => m.of('place').length === 1
  );
  await m.let('place');
  const paths = await Promise.all([first, second, third]);
  assert.equal(new Set(paths).size, 1);
  assert.match(paths[0], /^\/far\/my-claude\/bridge_[0-9a-f]{16}\.py$/);
  assert.deepEqual(
    [m.of('where').length, m.of('carry').length, m.of('place').length],
    [1, 2, 1]
  );
  // In place: nothing is asked of the machine again.
  assert.equal(await bridgePath('one'), paths[0]);
  assert.equal(m.calls.length, 4);
});

test('two askings that both learn it is missing carry it once', async () => {
  farSide();
  const m = machine();
  const both = [bridgePath('two'), bridgePath('two')];
  await until(
    'each asks where the helper is',
    () => m.of('where').length === 2
  );
  await m.let('where');
  await until('the sources are carried', () => m.of('carry').length >= 2);
  await settled();
  assert.equal(m.of('carry').length, 2);
  await m.let('carry');
  await until('they are put in place', () => m.of('place').length >= 1);
  await m.let('place');
  const paths = await Promise.all(both);
  assert.equal(paths[0], paths[1]);
  assert.equal(m.of('place').length, 1);
});

test('one that is a minute old is waited for by nobody new: a call the app dropped never answers', async () => {
  farSide();
  const m = machine();
  const lost = bridgePath('three');
  lost.catch(() => {});
  await until('it asks where the helper is', () => m.of('where').length === 1);
  await m.let('where');
  await until('both sources are carried', () => m.of('carry').length === 2);
  // (Never answered.) Within the minute an asking waits for it…
  clock.now += 59000;
  const waits = bridgePath('three');
  waits.catch(() => {});
  await settled();
  assert.deepEqual([m.of('where').length, m.of('carry').length], [1, 2]);
  // …and after it, the next one begins again.
  clock.now += 2000;
  const again = bridgePath('three');
  await until('it asks where the helper is', () => m.of('where').length === 2);
  m.of('where')[1].answer();
  await until(
    'both sources are carried again',
    () => m.of('carry').length === 4
  );
  for (const call of m.of('carry').slice(2)) call.answer();
  await until('they are put in place', () => m.of('place').length === 1);
  await m.let('place');
  assert.match(await again, /bridge_[0-9a-f]{16}\.py$/);
});

test('one that failed is waited for by nobody: the next try carries the sources again', async () => {
  farSide();
  const m = machine();
  const first = bridgePath('four');
  await until('it asks where the helper is', () => m.of('where').length === 1);
  await m.let('where');
  await until('both sources are carried', () => m.of('carry').length === 2);
  await m.let('carry');
  await until('they are put in place', () => m.of('place').length === 1);
  m.of('place')[0].fail('OSError: [Errno 28] No space left on device');
  await assert.rejects(
    first,
    /could not write its helper on four .*No space left/
  );
  // (As ever: a copy that arrived cut is placed by the next try, test/link11-helper.test.mjs.)
  clock.now += 2000;
  const again = bridgePath('four');
  await until('it asks where the helper is', () => m.of('where').length === 2);
  m.of('where')[1].answer();
  await until('both sources are carried again', () => m.of('carry').length === 4);
  for (const call of m.of('carry').slice(2)) call.answer();
  await until('they are put in place', () => m.of('place').length === 2);
  m.of('place')[1].answer();
  assert.match(await again, /bridge_[0-9a-f]{16}\.py$/);
});

test('when the app cancelled the calls of the mod (a copy closed), a helper on its way is not waited for', async () => {
  farSide({ tail: () => piece(0, [], { alive: false }) });
  const m = machine();
  const lost = bridgePath('five');
  lost.catch(() => {});
  await until('it asks where the helper is', () => m.of('where').length === 1);
  await m.let('where');
  await until('both sources are carried', () => m.of('carry').length === 2);
  clock.now += 5000;
  // A pane's clock says that there are fewer copies of the mod: its loop begins again.
  const s = new Session({ slot: 't', machine: 'five', cwd: '/w' });
  const cx = context();
  s.link = 'live';
  assert.equal(s.kick(true, cx), true);
  const again = bridgePath('five');
  again.catch(() => {});
  await until('it asks where the helper is', () => m.of('where').length === 2);
  // (One begun a moment ago is another pane's that noticed first: that one is kept.)
  m.of('where')[1].answer();
  await until(
    'both sources are carried again',
    () => m.of('carry').length === 4
  );
  const other = new Session({ slot: 'u', machine: 'five', cwd: '/w' });
  other.link = 'live';
  clock.now += 500;
  assert.equal(other.kick(true, cx), true);
  const joins = bridgePath('five');
  joins.catch(() => {});
  await settled();
  assert.deepEqual([m.of('where').length, m.of('carry').length], [2, 4]);
  s.close();
  other.close();
});

test("a pane's tries while the helper travels slowly: carried once, and the conversation opens when it is there", async () => {
  const far = farSide({
    bridge: {
      status: {
        alive: false,
        log: true,
        meta: { state: 'stopped', session_id: 'S' },
      },
    },
    tail: () =>
      piece(
        0,
        [{ s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } }],
        { alive: false }
      ),
  });
  const m = machine();
  const s = new Session({ slot: 't', machine: 'six', cwd: '/w' });
  const cx = context();
  s.run(cx);
  await until('it asks where the helper is', () => m.of('where').length === 1);
  await m.let('where');
  await until('both sources are carried', () => m.of('carry').length === 2);
  // Forty seconds on the way. (Each `status` ran out after ten, and the try after it
  // and that one's second asking each carried both again.)
  for (let sec = 0; sec < 40; sec += 1) {
    cx.elapse(1000);
    s.tick();
    if (s.kick(false, cx)) s.run(cx);
    await settled();
    await m.let('where');
  }
  assert.deepEqual([m.of('carry').length, s.error], [2, null]);
  await m.let('carry');
  await until('they are put in place', () => m.of('place').length === 1);
  await m.let('place');
  await until('the log is read', () => s.link === 'stopped');
  assert.deepEqual([m.of('carry').length, m.of('place').length], [2, 1]);
  // (Both askings of the one `status` waited for the helper, and asked when it was there.)
  assert.deepEqual(far.ran(), ['status t', 'status t']);
  s.close();
});
