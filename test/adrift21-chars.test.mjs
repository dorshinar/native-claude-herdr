// tools/test.sh node test/adrift21-chars.test.mjs
// 11P4: the session's ledger kept the whole text of the last four hundred messages for
// the pane's life (26.5 MB at 60,000 characters each, 237 MB at 593,000); before the
// ledger an entry went when the log echoed it. Now `enter` keeps, of the messages that
// are over for this pane (answered, spoken of by the log, in no box), the newest two
// million characters and lets the older entries go whole. Nobody reads their words:
// what the log gives back or cuts loose later comes with its words from the log, and is
// entered anew. One that can still need its own words is never let go of.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { lifecycle, outgoing } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const { apply, reset } = await import('../mod/store.js');

const LONG = 200000;
const words = n => `${n} `.padEnd(LONG, 'x');
// A session whose Claude Code works, and the log's lines as the pane reads them.
function busy() {
  const s = new Session({ slot: 't-chars', machine: null, cwd: '/w' });
  let seq = 0;
  const line = (k, d) => {
    apply(s.state, { s: (seq += 1), t: 1, k, d });
    s.settle();
  };
  line('c', { type: 'system', subtype: 'init', session_id: 'S' });
  line('c', { type: 'stream_event', event: { type: 'message_start', message: { id: 'm' } } });
  // A message of this pane that the daemon answered and the log shows: it waits.
  const sends = (uuid, text) => {
    outgoing(s, { uuid, text, answer: 'had', box: false });
    line('u', { type: 'user', uuid, text, images: [], files: [] });
  };
  return { s, line, sends };
}
const held = s => [...s.sent.values()].reduce((n, m) => n + m.text.length, 0);

test('thirty long messages that arrived: the ledger holds two million characters of them, not six', () => {
  const { s, sends } = busy();
  for (let i = 0; i < 30; i += 1) sends(`u-long-${i}`, words(i));
  assert.ok(held(s) <= 2000000 + LONG, `${held(s)} characters held`);
  // (The newest are the ones it still has.)
  assert.equal(s.sent.has('u-long-29'), true);
  assert.equal(s.sent.has('u-long-0'), false);
  s.close();
});

test('never one that can still need its words: no answer, on its way, in a box, adrift', () => {
  const { s, line, sends } = busy();
  const said = uuids => uuids.map(uuid => [s.sent.get(uuid)?.log ?? null, s.sent.get(uuid)?.text.length]);
  outgoing(s, { uuid: 'u-open', text: words('open'), failed: 'no answer', box: true });
  outgoing(s, { uuid: 'u-going', text: words('going'), answer: 'waiting', box: false });
  // (Its send got no answer, its copy stands in the box, and the log shows it.)
  outgoing(s, { uuid: 'u-boxed', text: words('boxed'), failed: 'no answer', box: true });
  line('u', { type: 'user', uuid: 'u-boxed', text: words('boxed'), images: [], files: [] });
  // (The log shows it, and the daemon's answer is still on its way.)
  outgoing(s, { uuid: 'u-late', text: words('late'), answer: 'waiting', box: false });
  line('u', { type: 'user', uuid: 'u-late', text: words('late'), images: [], files: [] });
  // (A Stop gave it back, and the box took its words.)
  sends('u-back', words('back'));
  line('c', lifecycle('u-back', 'cancelled'));
  assert.equal(s.takeReturned().length, 1);
  s.inBox({ uuid: 'u-back' });
  for (let i = 0; i < 30; i += 1) sends(`u-long-${i}`, words(i));
  assert.deepEqual(said(['u-open', 'u-going', 'u-boxed', 'u-late', 'u-back']), [
    [null, LONG],
    [null, LONG],
    ['shown', LONG],
    ['shown', LONG],
    [{ back: 'cancelled', maybeRan: false }, LONG],
  ]);
  // (The log starts over under the pane, as `run` does it: what waited is adrift.)
  sends('u-cut', words('cut'));
  s.cutLoose();
  reset(s.state);
  line('c', { type: 'stream_event', event: { type: 'message_start', message: { id: 'n' } } });
  for (let i = 30; i < 60; i += 1) sends(`u-long-${i}`, words(i));
  assert.deepEqual(said(['u-open', 'u-going', 'u-cut']), [
    [null, LONG],
    [null, LONG],
    ['adrift', LONG],
  ]);
  assert.deepEqual(
    s
      .unsettled()
      .filter(m => ['u-open', 'u-going', 'u-cut'].includes(m.uuid))
      .map(m => [m.uuid, m.text.length]),
    [
      ['u-open', LONG],
      ['u-going', LONG],
      ['u-cut', LONG],
    ]
  );
  s.close();
});

test('one the ledger let go of that a Stop then gives back: to the box once, with its words, and given back on the ledger', () => {
  const { s, line, sends } = busy();
  for (let i = 0; i < 30; i += 1) sends(`u-stop-${i}`, words(i));
  assert.equal(s.sent.has('u-stop-0'), false);
  line('c', lifecycle('u-stop-0', 'cancelled'));
  const back = s.takeReturned();
  assert.deepEqual(
    back.map(r => [r.uuid, r.text === words(0)]),
    [['u-stop-0', true]]
  );
  assert.deepEqual(s.sent.get('u-stop-0').log, { back: 'cancelled', maybeRan: false });
  assert.notEqual(s.sendsAs({ text: words(0) }), 'u-stop-0');
  assert.deepEqual(s.takeReturned(), []);
  s.close();
});

test('one the ledger let go of that the log then cuts loose: adrift with its words, kept, and back once', () => {
  const { s, sends } = busy();
  // (Fifteen: the store gives back twenty at most.)
  for (let i = 0; i < 15; i += 1) sends(`u-loose-${i}`, words(i));
  assert.equal(s.sent.has('u-loose-0'), false);
  assert.deepEqual(s.cutLoose(), []);
  reset(s.state);
  const kept = s.unsettled();
  assert.equal(kept.length, 15);
  assert.deepEqual(
    kept.find(m => m.uuid === 'u-loose-0').text === words(0),
    true,
    'the file beside the draft is written from this'
  );
  // (No log is left to say more: the pane goes to sleep on it.)
  assert.equal(s.ashore(true), true);
  s.settle(true);
  const back = s.takeReturned();
  assert.deepEqual(
    back.map(r => r.uuid),
    Array.from({ length: 15 }, (_, i) => `u-loose-${i}`)
  );
  assert.equal(back[0].text, words(0));
  s.close();
});

// t02 (tools/reviews/mutations-pass11.tsv): the entry just made is not counted against
// the bound: one longer than the bound by itself went at once, and its name was a new
// message's again.
test('a message longer than the bound itself, given back to a pane that did not send it: on the ledger as given back', () => {
  const { s, line } = busy();
  const huge = 'x'.repeat(2000001);
  line('u', { type: 'user', uuid: 'u-huge', text: huge, images: [], files: [] });
  line('c', lifecycle('u-huge', 'cancelled'));
  const back = s.takeReturned();
  assert.deepEqual(back.map(r => [r.uuid, r.text.length]), [['u-huge', 2000001]]);
  assert.deepEqual(s.sent.get('u-huge')?.log, { back: 'cancelled', maybeRan: false });
  assert.equal(s.sent.get('u-huge').text.length, 2000001);
  s.close();
});
