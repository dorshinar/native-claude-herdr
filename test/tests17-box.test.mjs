// tools/test.sh node test/tests17-box.test.mjs
// Pass 9, the tests lens (9T11): single breaks of this pass's fixes in the box and the
// session that no test noticed.
// - the mark of what came back (`cameEnd`) moves when a token before it is renumbered;
// - a paste that was under way at the Enter lands, and the Enter's line break is not
//   looked for a second time in what the paste wrote;
// - a box that has a message's words lets go of the bubble of a send that failed, and
//   of no other: not one still on its way, and by the uuid where it has one.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, outgoing, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');

holdClock();

const types = (v, cx, text, at = text.length) => {
  v.composer.setValue(text);
  v.composer.setRange({ start: at, end: at });
  v.composer.changed(cx);
};
const sent = far => far.asked.filter(a => a.op === 'user').map(a => a.text);

// A pane at rest whose log gives messages back (a Stop took them while they waited).
async function box(t) {
  farSide();
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  const c = v.composer;
  v.session.state.queue = [];
  const givenBack = (text, uuid) => {
    v.session.state.returned.push({
      uuid,
      text,
      images: [],
      files: [],
      reason: 'cancelled',
    });
    c.takeReturned(cx);
  };
  return { v, cx, c, givenBack };
}

test('the mark: a token of what came back that takes a longer number moves it; the next message still goes below', async t => {
  const { v, cx, c, givenBack } = await box(t);
  // (A shell line that comes back stands in the box as a token: the ninth here, so that
  // the next number is a character longer.)
  c.pasteSeq = 8;
  givenBack('!ls -la', 'one');
  const ninth = '[Pasted text #9 +1 lines]';
  const tenth = '[Pasted text #10 +1 lines]';
  assert.equal(c.text(), ninth);
  assert.equal(c.cameEnd, ninth.length);
  // The person writes the same token below it, as words: the box's own is renumbered.
  types(v, cx, `${ninth}\n${ninth}`);
  assert.equal(c.text(), `${tenth}\n${ninth}`);
  assert.deepEqual([...c.pastes], [[10, '!ls -la']]);
  assert.equal(c.cameEnd, tenth.length);
  givenBack('second typed', 'two');
  assert.equal(c.text(), `${tenth}\nsecond typed\n${ninth}`);
  assert.equal(c.cameEnd, `${tenth}\nsecond typed`.length);
});

test('Enter with a paste under way: its own line break goes once, and a line break the paste wrote is the person’s', async t => {
  const far = farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, 'ab', 1);
  // A paste whose clipboard is still being read, asked for with the cursor between the two.
  const mark = { start: 1, end: 1 };
  c.landing.push(mark);
  // (And as the box knows a paste that is under way, `underWay`: an Enter that waited
  // goes only where the box is what it was pressed on, plus that paste. 17R1.)
  const job = { before: null, after: null };
  c.underWay.push(job);
  let lands = null;
  c.pasting = new Promise(resolve => (lands = resolve)).then(() => {
    c.landing.splice(c.landing.indexOf(mark), 1);
    job.before = c.boxNow();
    c.land('\n', mark, cx);
    job.after = c.boxNow();
    // (…and what it read is in the box: `paste` says so of each, 18H3.)
    job.into = true;
    c.underWay = [];
    c.pasting = null;
  });
  // The box's own Enter, which writes its line break where the cursor is.
  types(v, cx, 'a\nb', 2);
  const sending = c.submit(cx, { person: true, enter: true });
  assert.equal(
    c.text(),
    'ab',
    'the Enter’s own line break is out before the paste lands'
  );
  lands();
  await sending;
  await cx.settle();
  assert.deepEqual(sent(far), ['a\nb']);
});

test('a box that has the words lets go of a send that failed, not of one still on its way', async t => {
  let answer = null;
  farSide({ ops: { user: () => new Promise(resolve => (answer = resolve)) } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, 'run the linter');
  const sending = c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(
    v.session.outbox.map(m => [m.text, m.failed]),
    [['run the linter', null]]
  );
  // The same words reach the box another way while it is on its way (an answer to a card
  // that did not get through): the message is going, and its bubble says so.
  c.giveBack({ text: 'run the linter', pastes: new Map() }, cx);
  assert.equal(c.text(), 'run the linter');
  assert.deepEqual(
    v.session.outbox.map(m => [m.text, m.failed]),
    [['run the linter', null]]
  );
  answer({ ok: true });
  await sending;
});

test('…and by its uuid where the box knows one: another failed send of the same words keeps its bubble', async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  const s = v.session;
  const failed = (uuid, text) => ({
    uuid,
    text,
    images: [],
    files: [],
    failed: 'the socket closed',
  });
  for (const m of [
    failed('u-a', '/compact'),
    failed('u-b', '/compact'),
    failed('u-c', 'other words'),
  ])
    outgoing(s, m);
  s.inBox({ uuid: 'u-b', text: '/compact' });
  assert.deepEqual(
    s.outbox.map(m => m.uuid),
    ['u-a', 'u-c']
  );
  // Never by its words: whoever puts a message in a box has its uuid (10H1).
  s.inBox({ text: '/compact' });
  assert.deepEqual(
    s.outbox.map(m => m.uuid),
    ['u-a', 'u-c']
  );
  s.inBox({ uuid: 'u-a' });
  assert.deepEqual(
    s.outbox.map(m => m.uuid),
    ['u-c']
  );
  // And a uuid that names none takes none, whatever its words.
  s.inBox({ uuid: 'u-z', text: 'other words' });
  assert.deepEqual(
    s.outbox.map(m => m.uuid),
    ['u-c']
  );
});
