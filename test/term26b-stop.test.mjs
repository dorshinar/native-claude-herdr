// tools/test.sh node test/term26b-stop.test.mjs
// What the door says of a stop that failed, by what the stop MET (26T1, 26T5), in the
// world of the hand-over (test/stubs/term25.mjs) with a link and a sender that fail as
// the real ones do. Three sentences, three states (commands.js `openInTerminal`):
//   the daemon said no        "Claude Code could not be stopped here (WHY)": it runs
//                             here as before
//   nobody answered           "no answer came when Claude Code was asked to end here.
//                             If it has ended, the pane tries to take the conversation
//                             back.": no answer in time; or the daemon was reached and
//                             its socket closed with no word (send.py's own "no
//                             answer", marked `unanswered`: 26T1. It read "could not
//                             be stopped here (no answer)" of a stop that was done.)
//   the asking itself failed  "Claude Code could not be asked to end here (WHY). If it
//                             has ended all the same, the pane tries to take the
//                             conversation back.": ssh ends at once with 255 and its
//                             own words, or the app's `exec` rejects (26T5: this
//                             sentence stood in no test; the world's link only ever
//                             "never answered")
// and under each: where his line is, and what the facts then come to (the conversation
// here again within the way back's time where the stop had been done after all).
// The table's last column is the world's, not the pane's: a person's oracle.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  SENDER_NO_ANSWER,
  SSH_DROPPED,
  SSH_REFUSED,
  world,
} from './stubs/term25.mjs';

const SHIP = '/ship high';
const NO_ANSWER =
  'Not opened in a terminal: no answer came when Claude Code was asked to end here. If it has ended, the pane tries to take the conversation back.';
const NOT_ASKED = why =>
  `Not opened in a terminal: Claude Code could not be asked to end here (${why}). If it has ended all the same, the pane tries to take the conversation back.`;
const AGAIN = 'Press Enter again in a moment.';
const KEPT = 'Your line is kept: ↑ in an empty box brings it back.';

async function made(t, how = {}) {
  const w = await world(t, { keeps: true, ...how });
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  return w;
}
const away = w => w.m.v.session.handedOff;
const spoken = async w => (await w.ends()).map(f => `${f.name}: ${f.what}`);
const hold = (w, what) =>
  `${what}: here ${w.here}, the pane says ${away(w) ? 'in a terminal' : 'here'}, starts ${w.starts}, stops ${w.stops}, line ${JSON.stringify(w.said())}`;

// What the stop met → the sentence, whether the stop was done there, and after how
// many seconds the sentence is there (a deadline's time where nothing answers).
const MET = [
  {
    name: 'the daemon took it, ended Claude Code, and its socket closed with no word (the sender says "no answer")',
    lose: 'closed',
    says: `${NO_ANSWER} ${AGAIN}`,
    done: true,
    after: 1,
  },
  {
    name: 'it arrived and was done, and its answer never came (the call ends at its deadline)',
    lose: 'after',
    says: `${NO_ANSWER} ${AGAIN}`,
    done: true,
    after: 40,
  },
  {
    name: 'it never arrived and nothing ever answered (a link that hangs)',
    lose: 'hung',
    says: `${NO_ANSWER} ${AGAIN}`,
    done: false,
    after: 40,
  },
  {
    name: 'ssh could not connect: 255 at once, in its own words',
    lose: 'refused',
    says: `${NOT_ASKED(SSH_REFUSED)} ${AGAIN}`,
    done: false,
    after: 1,
  },
  {
    name: "the app's exec rejects: the machine is unreachable",
    lose: 'unreachable',
    says: `${NOT_ASKED(SSH_REFUSED)} ${AGAIN}`,
    done: false,
    after: 1,
  },
  {
    name: 'the connection died under the stop, which was done there: 255 at once',
    lose: 'dropped',
    says: `${NOT_ASKED(SSH_DROPPED)} ${AGAIN}`,
    done: true,
    after: 1,
  },
];

for (const met of MET)
  test(`the stop: ${met.name}: the sentence says no more than the pane knows, his line is in the box, ${met.done ? 'and the conversation, which had left, is here again' : 'and Claude Code runs here as before: Enter again hands over'}`, async t => {
    const w = await made(t, { plan: () => ({ promptMs: 1000 }) });
    w.lose.stop = met.lose;
    await w.line(SHIP, SHIP);
    await w.seconds(met.after);
    assert.equal(w.said(), met.says);
    assert.doesNotMatch(w.said(), /could not be stopped/);
    assert.equal(w.box(), SHIP, 'his line, as he typed it');
    assert.equal(w.lives().length, 0, 'no terminal was opened');
    assert.equal(w.stops, met.done ? 1 : 0, 'the world: whether it was done');
    if (met.done) {
      // The facts decide: the log says the conversation left, no terminal has it, and
      // the pane asks the daemon for it within its own twenty seconds.
      // (Where the sentence came at the call's deadline, the way back's twenty
      // seconds were over by then: it asked in the same second.)
      if (met.after < 5) assert.equal(w.here, false);
      await w.seconds(30);
      assert.equal(w.here, true, hold(w, 'half a minute later'));
      assert.equal(away(w), false);
      assert.equal(w.starts, 1);
    } else {
      assert.equal(w.here, true, 'it never left');
      assert.equal(away(w), false);
      await w.seconds(30);
      assert.equal(w.starts, 0, 'and nothing was started over it');
      // His Enter again, as the pane said: the hand-over, with his line typed there.
      w.entering(w.box(), SHIP);
      await w.enter();
      await w.seconds(5);
      assert.deepEqual(
        w.typed.map(k => k.text),
        [SHIP]
      );
    }
    assert.deepEqual(await spoken(w), []);
  });

test('the daemon said no (its own word): "could not be stopped here (WHY)", and Claude Code runs here as before', async t => {
  const refusal = 'refused: what Claude Code started may not drive a pane';
  const w = await made(t, {
    far: { ops: { stop: { ok: false, error: refusal } } },
  });
  await w.line(SHIP, SHIP);
  assert.equal(
    w.said(),
    `Not opened in a terminal: Claude Code could not be stopped here (${refusal})`
  );
  assert.equal(w.box(), SHIP);
  assert.equal(w.here, true);
  assert.equal(away(w), false);
  assert.deepEqual(w.flags, []);
});

test("…and the sender's word in the daemon's place is not that: the same answer with the sender's mark is \"no answer came\"", async t => {
  // (Nothing was done there in this one: only whose word it is differs from the test
  // above. The oracle would call "could not be stopped here" untrue of a stop that
  // was done: the table's first row.)
  const w = await made(t, {
    far: { ops: { stop: SENDER_NO_ANSWER } },
  });
  await w.line(SHIP, SHIP);
  assert.equal(w.said(), `${NO_ANSWER} ${AGAIN}`);
  assert.equal(w.box(), SHIP);
});

test('where he typed something else while the door waited: the sentence says where his line is, and ↑ in an empty box has it', async t => {
  const w = await made(t);
  w.lose.stop = 'hung';
  await w.line(SHIP, SHIP);
  assert.equal(w.box(), '', 'his line left the box for the terminal');
  w.type('other words');
  await w.seconds(40);
  assert.equal(w.said(), `${NO_ANSWER} ${KEPT}`);
  assert.equal(w.box(), 'other words');
  assert.deepEqual(await spoken(w), [], 'the oracle presses ↑ and finds it');
});

// -- found by the walk once the link could hang for every call ----------------------------

test("the slot's answer never comes before anything ends here (a link that hangs), and he typed something else meanwhile: the sentence says where his line is", async t => {
  // (The door asks the slot first, transport.js `startedWith`. Its failure said only
  // "Not opened in a terminal: no answer (status)": over a link that fails at once
  // the line was back in the box in the same moment; over one that hangs he had
  // typed on, and his line was nowhere he could see.)
  const w = await made(t);
  w.link = 'hung';
  await w.line(SHIP, SHIP);
  w.type('other words');
  await w.seconds(30);
  assert.equal(
    w.said(),
    `Not opened in a terminal: no answer (status). ${KEPT}`
  );
  assert.equal(w.box(), 'other words');
  assert.equal(w.stops, 0);
  w.link = 'up';
  assert.deepEqual(await spoken(w), []);
});

test('…and with the box as he left it the line is in it again, under the sentence as it was', async t => {
  const w = await made(t);
  w.link = 'refused';
  await w.line(SHIP, SHIP);
  assert.equal(w.said(), `Not opened in a terminal: ${SSH_REFUSED}`);
  assert.equal(w.box(), SHIP);
  w.link = 'up';
  assert.deepEqual(await spoken(w), []);
});

test("a stop answered early, then a Claude Code elsewhere takes the conversation and the daemon refuses the pane's start beside it: /terminal again opens nothing beside it", async t => {
  // (Seed 841 of the fresh walks. The door went on by memory for a conversation
  // whose stop was answered early, builtins.js `bare`, for as long as the pane
  // remembered: two minutes after the daemon had said "this conversation is open in
  // a terminal (claude, pid …)", /terminal opened a terminal beside that one.)
  const w = await made(t, { stopMs: 1500, refuses: () => true });
  await w.line('/terminal');
  assert.match(
    w.said() ?? '',
    /Claude Code is still running here\. Run \/terminal again in a moment\.$/
  );
  await w.seconds(3);
  assert.equal(w.here, false, 'it has ended here');
  const his = w.holder();
  await w.seconds(30);
  assert.equal(w.refused >= 1, true, hold(w, 'the way back asked'));
  assert.match(w.said() ?? '', /this conversation is open in a terminal/);
  await w.line('/terminal');
  assert.equal(w.terms.length, 0, 'nothing is opened beside it');
  assert.match(
    w.said() ?? '',
    /^Not opened in a terminal: this conversation went to a terminal, and none with it is in the app's list\. The pane tries to take the conversation back\. Run \/terminal again in a moment\.$/
  );
  assert.deepEqual(
    w.flags.map(f => f.name),
    []
  );
  his.quit();
  await w.seconds(15);
  assert.equal(w.here, true, hold(w, 'he quit there; the hurried way back'));
});

test('…and within the moments the pane told him to press again, with nothing else having it, the door still goes on', async t => {
  const w = await made(t, {
    stopMs: 1500,
    refuses: n => n === 1,
    plan: () => ({ promptMs: 1000 }),
  });
  await w.line(SHIP, SHIP);
  await w.seconds(3);
  w.entering(w.box(), SHIP);
  await w.enter();
  await w.seconds(5);
  assert.equal(w.terms.length, 1);
  assert.deepEqual(
    w.typed.map(k => k.text),
    [SHIP]
  );
});
