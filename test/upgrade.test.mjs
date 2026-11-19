// The pane of a newer build over the daemon of an older one (the install on a window in
// use): the far side says so at a start (`stale`), and the daemon stays for as long as it
// holds something. It does not know Send now: asked, it would stop the turn.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { ids, texts, theme } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');

holdClock();

const KNOWS = [
  'interrupt_receipt_v1',
  'interrupt_cancel_queued_v1',
  'interrupt_send_now_v1',
];
const STAYS = { started: false, stale: true, meta: { state: 'running' } };
const START = {
  start: { argv: ['python3', 'bridge.py', 'serve', 't'] },
  name: 'mc-t',
  cwd: '/w',
  meta: {},
};
const logged = (v, cx, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};
const lifecycle = (uuid, state) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
});
const toDaemon = far => far.asked.filter(a => a.to === 'daemon');
const ensures = far =>
  far.asked.filter(a => a.to === 'bridge' && a.verb === 'ensure').length;

// A pane whose Claude works on "t1", with "t2" typed behind it.
async function working() {
  const { v, cx } = await realPane();
  logged(v, cx, 'u', { type: 'user', uuid: 't1', text: 'run the long one' });
  logged(v, cx, 'c', lifecycle('t1', 'started'));
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
    capabilities: KNOWS,
  });
  logged(v, cx, 'u', { type: 'user', uuid: 't2', text: 'say t2' });
  logged(v, cx, 'c', lifecycle('t2', 'queued'));
  return { v, cx };
}
const rests = (v, cx) => {
  for (const uuid of ['t1', 't2'])
    logged(v, cx, 'c', lifecycle(uuid, 'completed'));
  logged(v, cx, 'c', { type: 'result', subtype: 'success', session_id: 'S' });
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'idle',
  });
};
const offered = v => ids(v.queue(theme)).includes(`${v.key}-queued-now-0`);

test('over the daemon of an earlier build Send now is not offered, and the key says why', async () => {
  const far = farSide({ bridge: { ensure: STAYS } });
  const { v, cx } = await working();
  assert.equal(offered(v), true);
  await v.session.ensure();
  assert.equal(v.session.stale, true);
  assert.equal(offered(v), false);
  assert.ok(!texts(v.queue(theme)).includes('Ctrl+Enter'));
  // The key asks nothing of that daemon: its plain interrupt would stop the turn.
  await v.sendNowKey(cx);
  await v.sendNow('t2', cx);
  assert.deepEqual(toDaemon(far), []);
  assert.match(v.error, /before the pane was updated/);
});

test('a daemon that is this build, or was started just now, has Send now', async () => {
  farSide({ bridge: { ensure: { started: false, stale: false, meta: {} } } });
  const same = await working();
  await same.v.session.ensure();
  assert.deepEqual([same.v.session.stale, offered(same.v)], [false, true]);
  farSide({ bridge: { ensure: { ...START, stale: true } } });
  const started = await working();
  await started.v.session.ensure();
  assert.deepEqual(
    [started.v.session.stale, offered(started.v)],
    [false, true]
  );
});

test('once the conversation rests the far side is asked again, and replaces the daemon', async () => {
  let answer = STAYS;
  const far = farSide({ bridge: { ensure: () => answer } });
  const { v, cx } = await working();
  await v.session.ensure();
  assert.equal(ensures(far), 1);
  // At work: nothing is asked, however long.
  globalThis.__held.now += 10 * 60000;
  await v.session.renew();
  assert.equal(ensures(far), 1);
  rests(v, cx);
  // At rest: asked. It still holds something (a command in the background): it stays.
  await v.session.renew();
  assert.deepEqual([ensures(far), v.session.stale], [2, true]);
  // Not again within the minute, then a little later each time it stays.
  await v.session.renew();
  globalThis.__held.now += 59000;
  await v.session.renew();
  assert.equal(ensures(far), 2);
  globalThis.__held.now += 2000;
  await v.session.renew();
  assert.equal(ensures(far), 3);
  globalThis.__held.now += 61000;
  await v.session.renew();
  assert.equal(ensures(far), 3);
  // Now it holds nothing: the far side stops it and answers a start.
  answer = START;
  globalThis.__held.now += 60000;
  await v.session.renew();
  assert.deepEqual([ensures(far), v.session.stale], [4, false]);
  assert.ok(far.hc.some(args => args.includes('mc-t')));
  // This build's daemon: nothing more to ask.
  globalThis.__held.now += 60 * 60000;
  await v.session.renew();
  assert.equal(ensures(far), 4);
});

test('a closed pane asks nothing', async () => {
  const far = farSide({ bridge: { ensure: STAYS } });
  const { v, cx } = await working();
  await v.session.ensure();
  rests(v, cx);
  // (Past the minute after which an open pane would ask.)
  globalThis.__held.now += 61000;
  v.session.closed = true;
  await v.session.renew();
  assert.equal(ensures(far), 1);
});
