// tools/test.sh node test/term26-facts.test.mjs
// The hand-over BY THE FACT, NOT THE MEMORY (pass 26's robustness lens: 26R1 to 26R5).
// What a pane remembers of a hand-over (builtins.js HandOver, the watch of `Builtins`)
// is lost when the mod is loaded anew, unknown to a second pane, and wrong after an
// answer the link lost; each of these left the pane "in a terminal" for good with none
// opened, or let a second terminal open. Two facts outlive a pane: the app's list of
// terminals, and the daemon (its log's word that the conversation was handed off; its
// refusal of a start beside a Claude Code that has the conversation, bridge.py
// `holder_of`). Held here, scenario by scenario (the lens' /tmp/mc-p26-r `p26-probe.mjs`,
// its sixteen and what the walk added), with a person's oracle (stubs/term25.mjs):
// never two Claude Codes on the conversation; some seconds after no terminal has it the
// conversation runs here again; his line is typed, or in a box, or named.
//   a reload      the pane closes, what it asked never answers, a new pane opens over
//                 the slot and knows what the log says (every pane of the mod: a
//                 second one too)
//   the link      what is asked never arrives; or arrives, and its answer is lost
//   a second pane on the slot
// THE STAND-IN IS A CLAIM: nothing in ref/ says that a call of a pane whose mod was
// loaded anew never answers (LOG.md says the app cancels them), how a call fails
// while the link is down (here: a command for the daemon never answers and ends at
// the session's deadline; a one-shot command of the helper's fails at once with ssh's
// words), or that the app keeps a terminal it was asked for by a pane that is gone.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { logged } from './stubs/pane.mjs';
import { world } from './stubs/term25.mjs';

const SHIP = '/ship high';
const NOT_HERE =
  "Not opened in a terminal: this conversation went to a terminal, and none with it is in the app's list. The pane tries to take the conversation back.";
const NO_ANSWER =
  'Not opened in a terminal: no answer came when Claude Code was asked to end here. If it has ended, the pane tries to take the conversation back.';
const BEING_OPENED = 'Not opened in a terminal: one is being opened';
const ELSEWHERE =
  /this conversation is open in a terminal \(claude, pid \d+\): quit Claude Code there/;

// (What a pane kept is there for the pane after it, as in the app: `keeps`.)
async function made(t, how = {}) {
  const w = await world(t, { keeps: true, ...how });
  t.after(() => w.m.v.session.close());
  await w.seconds(2);
  return w;
}
const away = w => w.m.v.session.handedOff;
// What a person has to say when the walk is over: nothing.
const spoken = async w => (await w.ends()).map(f => `${f.name}: ${f.what}`);
const hold = (w, what) =>
  `${what}: here ${w.here}, the pane says ${away(w) ? 'in a terminal' : 'here'}, starts ${w.starts}, refused ${w.refused}, terminals ${w.lives().length}, box ${JSON.stringify(w.box())}, line ${JSON.stringify(w.said())}`;

// -- the way back, by the fact -------------------------------------------------------------

test('a pane that knows nothing: "in a terminal" with no terminal listed for twenty seconds, looked at: it asks the daemon, and the conversation is here', async t => {
  const w = await made(t);
  // (The log says the conversation was handed off; no terminal has it; this pane was
  // loaded after all of that.)
  w.here = false;
  w.note = 'terminal';
  w.m.side.daemon = 'dead';
  await w.reload();
  assert.equal(away(w), true, 'the new pane reads the hand-off');
  await w.seconds(15);
  assert.equal(w.starts, 0, 'not before the list has had its time');
  assert.equal(away(w), true);
  await w.seconds(10);
  assert.equal(w.starts, 1, hold(w, 'asked after twenty seconds'));
  assert.equal(w.here, true);
  assert.equal(away(w), false);
  assert.deepEqual(await spoken(w), []);
});

test('…not while the pane is not looked at; when it is looked at again, at once', async t => {
  const w = await made(t);
  w.here = false;
  w.note = 'terminal';
  w.m.side.daemon = 'dead';
  await w.reload();
  w.look(false);
  await w.seconds(60);
  assert.equal(w.starts, 0, 'nothing starts in a pane nobody looks at');
  assert.equal(away(w), true);
  w.look(true);
  await w.seconds(3);
  assert.equal(w.starts, 1);
  assert.equal(w.here, true);
});

test('…and beside a Claude Code the list does not show the daemon refuses: said in its words, asked again ever more rarely, and the conversation is here when that one has quit', async t => {
  const w = await made(t);
  const his = w.holder();
  w.here = false;
  w.note = 'terminal';
  w.m.side.daemon = 'dead';
  await w.reload();
  await w.seconds(25);
  assert.equal(w.refused, 1, hold(w, 'the first asking, refused'));
  assert.equal(away(w), true, 'the pane still says "in a terminal"');
  // Asked again: ten seconds later, then twenty, forty, eighty.
  const asks = [];
  for (let s = 0; s < 200; s += 1) {
    const before = w.refused;
    await w.seconds(1);
    if (w.refused > before) asks.push(s);
  }
  assert.equal(
    asks.length,
    4,
    `asked again at ${asks} (seconds after the first)`
  );
  const gaps = asks.map((s, i) => s - (asks[i - 1] ?? 0));
  assert.ok(
    gaps.every((gap, i) => i === 0 || gap > gaps[i - 1]),
    `each asking later than the one before: ${gaps}`
  );
  assert.equal(w.starts, 0, 'and nothing started beside it');
  assert.match(w.said() ?? '', ELSEWHERE, 'the daemon says why not');
  assert.equal(w.flags.length, 0, w.flags.map(f => f.what).join(' | '));
  his.quit();
  await w.seconds(400);
  assert.equal(w.starts, 1, hold(w, 'that one quit'));
  assert.equal(w.here, true);
  assert.equal(away(w), false);
});

// -- a reload --------------------------------------------------------------------------------

test('26R4: the mod is loaded anew while Claude Code ends here for a terminal: the conversation is here again, and his line is in the box', async t => {
  const w = await made(t, { stopMs: 4000 });
  await w.line(SHIP, SHIP);
  await w.passes(300);
  await w.reload();
  await w.seconds(60);
  assert.equal(w.here, true, hold(w, 'a minute after the reload'));
  assert.equal(away(w), false);
  assert.equal(w.lives().length, 0, 'no terminal was opened for it');
  assert.equal(w.box(), SHIP, 'the line he pressed Enter on');
  assert.deepEqual(await spoken(w), []);
});

test('26R4: …before the app listed the terminal: his line is in the box, Enter on it opens no second terminal, and the conversation comes back when the terminal ends', async t => {
  const w = await made(t, { plan: () => ({ listMs: 3000, promptMs: null }) });
  await w.line(SHIP, SHIP);
  await w.passes(300);
  await w.reload();
  assert.equal(w.box(), SHIP, 'his line, in the new pane');
  // He presses Enter on it, at once: the terminal asked for is not in the list yet.
  await w.enter();
  assert.equal(w.terms.length, 1, 'no second terminal');
  assert.equal(w.box(), SHIP);
  assert.ok((w.said() ?? '').startsWith(NOT_HERE), w.said());
  await w.seconds(10);
  assert.equal(w.lives().length, 1, 'the terminal he asked for runs');
  assert.equal(
    w.starts + w.refused,
    0,
    'and nothing was asked of the daemon while it is in the list'
  );
  // …and once more with the terminal in the list.
  await w.enter();
  assert.equal(w.terms.length, 1);
  assert.match(w.said() ?? '', /this conversation is in one already/);
  w.end();
  await w.seconds(30);
  assert.equal(w.here, true, hold(w, 'the terminal ended'));
  assert.deepEqual(await spoken(w), []);
});

test('26R4: …before the listing, and Enter after the five seconds a hurried way back waits: the daemon refuses beside the terminal, nothing starts, nothing opens', async t => {
  const w = await made(t, { plan: () => ({ listMs: 26500, promptMs: null }) });
  await w.line(SHIP, SHIP);
  await w.passes(300);
  await w.reload();
  await w.seconds(6);
  await w.enter();
  assert.ok((w.said() ?? '').startsWith(NOT_HERE), w.said());
  await w.seconds(3);
  assert.equal(
    w.refused,
    1,
    hold(w, 'the daemon was asked, and found the terminal')
  );
  assert.equal(w.starts, 0);
  assert.equal(w.terms.length, 1);
  assert.equal(w.flags.length, 0, w.flags.map(f => f.what).join(' | '));
  assert.deepEqual(await spoken(w), []);
});

test('26R4: …while the terminal waits for its prompt: the line is in the box, the terminal has the conversation, and it comes back when that ends', async t => {
  const w = await made(t, { plan: () => ({ promptMs: 30000 }) });
  await w.line(SHIP, SHIP);
  await w.seconds(3);
  await w.reload();
  await w.seconds(40);
  assert.equal(
    w.typed.length,
    0,
    'a new pane types nothing: it does not know which terminal was opened for the line'
  );
  assert.equal(w.box(), SHIP);
  assert.equal(w.starts + w.refused, 0);
  w.end();
  await w.seconds(30);
  assert.equal(w.here, true);
  assert.deepEqual(await spoken(w), []);
});

test('26R4: …after the terminal ended while his tab was not shown: back in the tab, the conversation is here within half a minute', async t => {
  const w = await made(t);
  await w.line(SHIP, SHIP);
  await w.seconds(3);
  assert.deepEqual(
    w.typed.map(k => k.text),
    [SHIP]
  );
  w.goTab();
  await w.seconds(2);
  w.end();
  await w.seconds(5);
  await w.reload();
  w.home();
  await w.seconds(30);
  assert.equal(w.here, true, hold(w, 'thirty seconds after the reload'));
  assert.equal(away(w), false);
  assert.deepEqual(await spoken(w), []);
});

test('26R4: …after a plain /terminal whose terminal never came: here again', async t => {
  const w = await made(t, { plan: () => ({ listMs: null }) });
  await w.line('/terminal');
  await w.passes(300);
  await w.reload();
  await w.seconds(30);
  assert.equal(w.here, true, hold(w, 'thirty seconds after the reload'));
  assert.deepEqual(await spoken(w), []);
});

test('a reload while the terminal runs: nothing is asked of the daemon, and the conversation is back two looks after the terminal ended', async t => {
  const w = await made(t);
  await w.line(SHIP, SHIP);
  await w.seconds(3);
  await w.reload();
  await w.seconds(30);
  assert.equal(w.starts + w.refused, 0);
  assert.equal(away(w), true);
  w.end();
  await w.seconds(4);
  assert.equal(w.here, true);
  assert.deepEqual(await spoken(w), []);
});

// -- the link --------------------------------------------------------------------------------

test('26R2: the stop arrived and its answer was lost: "no answer came", not "could not be stopped"; the conversation is here again, the line in the box', async t => {
  const w = await made(t);
  w.lose.stop = 'after';
  await w.line(SHIP, SHIP);
  await w.seconds(45);
  assert.equal(w.stops, 1);
  assert.equal(w.lives().length, 0, 'no terminal was opened');
  assert.equal(w.box(), SHIP);
  assert.ok((w.said() ?? '').startsWith(NO_ANSWER), w.said());
  assert.doesNotMatch(w.said() ?? '', /could not be stopped/);
  await w.seconds(5);
  assert.equal(w.here, true, hold(w, 'fifty seconds after his Enter'));
  assert.equal(away(w), false);
  assert.deepEqual(await spoken(w), []);
});

test('26R2: the stop never arrived: the same sentence, and the conversation never left', async t => {
  const w = await made(t);
  w.lose.stop = 'before';
  await w.line(SHIP, SHIP);
  await w.seconds(45);
  assert.equal(w.stops, 0);
  assert.equal(w.here, true);
  assert.equal(away(w), false);
  assert.equal(w.box(), SHIP);
  assert.ok((w.said() ?? '').startsWith(NO_ANSWER), w.said());
  assert.equal(w.starts, 0);
  assert.deepEqual(await spoken(w), []);
});

test('26R3: the terminal ends while the link is down: the start fails, the pane still says "in a terminal", and the conversation is here within a minute of the link coming back', async t => {
  const w = await made(t);
  await w.line(SHIP, SHIP);
  await w.seconds(3);
  w.link = 'before';
  w.end();
  await w.seconds(70);
  assert.equal(w.starts, 0);
  assert.equal(
    away(w),
    true,
    'nothing started: the conversation is where it was, as far as the pane knows'
  );
  assert.match(w.said() ?? '', /Could not start: ssh:/);
  w.link = 'up';
  await w.seconds(65);
  assert.equal(w.starts, 1, hold(w, 'the link is back'));
  assert.equal(w.here, true);
  assert.equal(away(w), false);
  assert.deepEqual(await spoken(w), []);
});

test('26R3: …the start arrived and its answer was lost: here, once', async t => {
  const w = await made(t);
  await w.line(SHIP, SHIP);
  await w.seconds(3);
  w.link = 'after';
  w.end();
  await w.seconds(70);
  w.link = 'up';
  await w.seconds(65);
  assert.equal(w.starts, 1, hold(w, 'the link is back'));
  assert.equal(w.here, true);
  assert.equal(away(w), false);
  assert.deepEqual(await spoken(w), []);
});

test('26R3: a terminal that never came, and the link down while the pane asks for the conversation: here once the link is back', async t => {
  const w = await made(t, { plan: () => ({ listMs: null }) });
  await w.line(SHIP, SHIP);
  await w.seconds(15);
  w.link = 'before';
  await w.seconds(90);
  assert.equal(w.starts, 0);
  w.link = 'up';
  await w.seconds(65);
  assert.equal(w.here, true, hold(w, 'the link is back'));
  assert.equal(away(w), false);
  assert.deepEqual(await spoken(w), []);
});

test('26R1: "…still running here", Enter again, and that try fails on the link: the conversation is here again when the link is', async t => {
  const w = await made(t, { stopMs: 4000, refuses: () => true });
  await w.line(SHIP, SHIP);
  assert.match(w.said() ?? '', /Claude Code is still running here/);
  assert.equal(
    away(w),
    true,
    'the stop said where the conversation goes: the pane says it at once'
  );
  w.link = 'before';
  await w.enter();
  assert.equal(w.terms.length, 0);
  await w.seconds(20);
  w.link = 'up';
  await w.seconds(65);
  assert.equal(w.here, true, hold(w, 'the link is back'));
  assert.equal(away(w), false);
  assert.equal(w.lives().length, 0);
  assert.deepEqual(await spoken(w), []);
});

test('…with the link up, his second Enter goes on, as the pane told him (the one conversation "in a terminal" the door goes on with: this pane ended Claude Code here itself and asked for no terminal); after a reload it does not', async t => {
  const w = await made(t, { stopMs: 4000, refuses: n => n === 1, plan: () => ({ promptMs: 1000 }) });
  await w.line(SHIP, SHIP);
  assert.match(w.said() ?? '', /Claude Code is still running here\. Press Enter again in a moment\.$/);
  await w.seconds(1);
  w.entering(w.box(), SHIP);
  await w.enter();
  await w.seconds(20);
  assert.equal(w.terms.length, 1);
  assert.deepEqual(
    w.typed.map(k => k.text),
    [SHIP]
  );
  assert.equal(w.starts, 0);
  assert.deepEqual(await spoken(w), []);
  // The same, and the mod loaded anew before his second Enter: the new pane does not
  // know who ended Claude Code here. Nothing opens; the pane takes the conversation
  // back, and his next Enter hands it over.
  const again = await made(t, { stopMs: 4000, refuses: n => n === 1, plan: () => ({ promptMs: 1000 }) });
  await again.line(SHIP, SHIP);
  await again.seconds(1);
  await again.reload();
  assert.equal(again.box(), SHIP, 'the line as the old pane had put it back, kept as the draft');
  await again.enter();
  assert.equal(again.terms.length, 0);
  assert.ok((again.said() ?? '').startsWith(NOT_HERE), again.said());
  await again.seconds(12);
  assert.equal(again.here, true, hold(again, 'twelve seconds later'));
  again.entering(again.box(), SHIP);
  await again.enter();
  await again.seconds(8);
  assert.deepEqual(
    again.typed.map(k => k.text),
    [SHIP]
  );
});

// -- a second pane ----------------------------------------------------------------------------

test('two panes: Enter in one, Enter in the other: one terminal, the second line in its box', async t => {
  const w = await made(t, { stopMs: 1500, plan: () => ({ promptMs: 8000 }) });
  await w.second();
  await w.line(SHIP, SHIP);
  await w.bLine('/theme', '/theme');
  assert.ok((w.bSaid() ?? '').startsWith(BEING_OPENED), w.bSaid());
  assert.equal(w.bBox(), '/theme');
  await w.seconds(6);
  await w.b.v.composer.submit(w.b.cx, { person: true });
  await w.over('Enter in the second pane');
  assert.equal(w.terms.length, 1);
  assert.equal(w.bBox(), '/theme');
  assert.deepEqual(await spoken(w), []);
});

test('26R4: the pane he pressed Enter in closes while Claude Code ends here: the other pane has the conversation again within half a minute', async t => {
  const w = await made(t, { stopMs: 4000 });
  await w.second();
  await w.line(SHIP, SHIP);
  await w.passes(300);
  w.closeA();
  await w.seconds(30);
  assert.equal(w.lives().length, 0, 'the closed pane asked for no terminal');
  assert.equal(
    w.here,
    true,
    `starts ${w.starts}, the second pane says ${w.b.v.session.handedOff ? 'in a terminal' : 'here'}: ${w.bSaid()}`
  );
  assert.equal(w.b.v.session.handedOff, false);
  assert.equal(w.flags.length, 0, w.flags.map(f => f.what).join(' | '));
});

test('26R5: the other pane hands over, and a message here before this pane has read the log: told to come again, no Claude Code beside the terminal', async t => {
  const w = await made(t, { plan: () => ({ listMs: 3000, startMs: 400 }) });
  await w.second();
  await w.bLine(SHIP, SHIP);
  assert.equal(away(w), false, 'this pane has not read the log yet');
  await w.line('hello');
  assert.equal(w.starts, 0, hold(w, 'a message in the first pane'));
  assert.match(
    w.said() ?? '',
    /Not sent: this conversation just went to a terminal: send that again/
  );
  assert.equal(w.box(), 'hello');
  await w.seconds(5);
  assert.equal(w.lives().length, 1);
  assert.equal(w.here, false);
  assert.equal(w.flags.length, 0, w.flags.map(f => f.what).join(' | '));
  assert.deepEqual(await spoken(w), []);
});

test('26R5: …with no record of it in this pane either (another computer handed it over): the slot says where the conversation is, and the message comes back', async t => {
  const w = await made(t);
  // (Claude Code ended for a terminal, the slot says so, a terminal runs it: and this
  // pane, which read on in the daemon's log, has not read its last lines.)
  w.here = false;
  w.note = 'terminal';
  w.m.side.daemon = 'dead';
  const his = w.holder();
  await w.line('hello');
  assert.equal(w.starts, 0);
  assert.match(
    w.said() ?? '',
    /Not sent: this conversation just went to a terminal: send that again/
  );
  assert.equal(away(w), true, 'and the pane knows now');
  his.quit();
});

test('"Continue here" in the other pane while the terminal comes up: refused, one Claude Code', async t => {
  const w = await made(t, { plan: () => ({ listMs: 3000, startMs: 400 }) });
  await w.second();
  await w.line(SHIP, SHIP);
  await w.passes(300);
  logged(w.b.v, w.b.cx, 'b', {
    type: 'handed_off',
    to: 'terminal',
    session_id: 'S',
  });
  await w.bContinue();
  assert.equal(w.starts, 0);
  await w.seconds(10);
  assert.deepEqual(
    w.typed.map(k => k.text),
    [SHIP]
  );
  assert.deepEqual(await spoken(w), []);
});

// -- with no conversation yet ---------------------------------------------------------------

test('no conversation yet: /terminal, and Enter on a line for the terminal before the app listed it: refused, and the line is not typed into the first one', async t => {
  const w = await made(t, {
    id: null,
    plan: () => ({ listMs: 1500, promptMs: 1000 }),
  });
  await w.line('/terminal');
  await w.line(SHIP, SHIP);
  assert.equal(w.terms.length, 1, 'one terminal');
  assert.ok((w.said() ?? '').startsWith(BEING_OPENED), w.said());
  assert.equal(w.box(), SHIP);
  await w.seconds(10);
  assert.equal(w.typed.length, 0);
  assert.deepEqual(await spoken(w), []);
});
