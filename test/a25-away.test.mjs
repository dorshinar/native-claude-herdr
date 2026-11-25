// tools/test.sh node test/a25-away.test.mjs
// 25A6, built in pass 26: while a conversation is in a terminal (/terminal, or Enter on
// a command only the terminal's Claude Code has) Herdr lists ONE agent for it, the
// terminal's Claude Code. It listed two: the pane's stand-in too ("idle", with the
// conversation's title: true of the pane, where nothing runs). Herdr's protocol has
// no word for "not here" (OSC 7501: working, blocked, idle, done), so the true thing
// to say is nothing: the stand-in is retired while the terminal's Claude Code is one
// of Herdr's agents, and made again when it no longer is (agent.js `elsewhere`,
// agentlists.js `awayIn`; for a pane whose tab is not shown agentabsent.js
// `standFor`, `speakForAbsent`, by the daemon's own word).
//
// What the app does here was seen in the test app (the ledger, "Seen in the test app
// for 25A6", 2026-11-24): a terminal opened for `claude` reports no state until its
// prompt is up (it is no agent until then); the stand-in ended while the terminal is
// zoomed leaves the zoom and the keyboard on the terminal, and so does a write of
// the layout; an ended terminal is in no list and its pane closes. The stand-in app
// (stubs/core.mjs) lists a terminal with what it runs and what it last reported, and
// takes a dead terminal's block out by itself: the mod writes nothing to retire one.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SLOT as SLOT_LABEL,
  absent,
  blockOf,
  layoutWrites,
  native,
  pane,
  shell,
  standIn,
  standIns,
  takeOut,
} from './stubs/agents.mjs';
import * as core from './stubs/core.mjs';

const { world } = core;
const { Caretaker, forgetAll } = await import('../mod/agent.js');
const { awayIn } = await import('../mod/agentlists.js');
const { resumedIn } = await import('../mod/commands.js');
const { LABEL } = await import('../mod/standin.js');

// What the pane tells its Agent of where its conversation is: main.js `report`, its
// one line (`away: awayIn(this.session.handedOff, s.session.id)`).
function tells(p, id) {
  const report = p.view.report;
  p.view.session.handedOff = false;
  p.view.report = () => ({
    ...report(),
    away: awayIn(p.view.session.handedOff, id),
  });
}
// The app opens a terminal for the conversation `id` beside the pane `p` (as
// `terminal.open {place: right}` does): in its lists at once, with what it runs, and
// no state until its Claude Code's prompt is up (`prompt`).
function opened(p, id, n = 77, { machine = null } = {}) {
  const block = shell(n, `t${n}`, {}, machine);
  const address = `${machine ? `${machine}/` : ''}t${n}`;
  Object.assign(world.terms.get(address), {
    argv: ['claude', '--resume', id],
    created_ms: world.now,
  });
  const kids = world.children(p.tab);
  kids.splice(kids.findIndex(b => b.id === bare(p.pane)) + 1, 0, block);
  world.changed(world.machine(machine), true);
  world.focus = { pane: named(machine, core.ids.pane(n)), terminal: address };
  return world.terms.get(address);
}
const bare = id => String(id).slice(String(id).lastIndexOf('/') + 1);
const named = (machine, id) => `${machine ? `${machine}/` : ''}${id}`;
const prompt = terminal => terminal.heard.push('s state=idle:app=claude-code');
// The terminal's Claude Code ends: the app unlists the terminal, closes its pane,
// and the native pane has the keyboard (seen live; it was `state = 'exited'` with the
// block left in the tab: a state the app's lists never hold, pass 24's lesson).
function ended(p, terminal) {
  takeOut(
    p,
    world
      .children(p.tab)
      .find(b => b.content.terminal === bare(terminal.address))
  );
  world.terms.delete(terminal.address);
  world.focus = { pane: p.pane, terminal: null };
}
// The agents Herdr lists in a pane's tab: terminals that report a state and have a
// block there (agent.js, its head; herdr.d.ts `agents()`), by their addresses.
const agents = p => {
  const blocks = new Set(
    world
      .children(p.tab)
      .map(b => b.content.terminal)
      .filter(Boolean)
  );
  return core
    .terminals()
    .filter(t => t.status && blocks.has(bare(t.address)))
    .map(t => t.address);
};
const CALLS = ['doc.get', 'doc.set', 'feed', 'hc run', 'hc kill', 'status'];
const calls = () => CALLS.map(what => world.count(what));

// A pane with its stand-in at rest in a tab of its own, its conversation S.
async function atRest({ machine = null, n = 1 } = {}) {
  forgetAll();
  world.reset();
  const p = pane(machine, n);
  p.view.title = 'Fix the build';
  tells(p, 'S');
  world.focus = { pane: p.pane, terminal: null };
  world.shown = p.tab;
  await world.advance(8000);
  assert.ok(
    standIn(p) && blockOf(p, standIn(p)),
    'the test: a stand-in at rest'
  );
  return p;
}

test('the stand-in app lists a terminal with what it runs, as `terminals()` does: `resumedIn` finds the conversation’s terminal there; where it is, is "going" until that terminal reports a state and "there" from then on', async () => {
  const p = await atRest();
  assert.equal(awayIn(false, 'S'), null);
  assert.equal(awayIn(true, 'S'), 'going', 'handed off, no terminal');
  const terminal = opened(p, 'S');
  assert.equal(resumedIn('S')?.address, 't77');
  assert.equal(resumedIn('T'), null);
  assert.equal(awayIn(true, 'S'), 'going', 'its prompt is not up');
  prompt(terminal);
  assert.equal(awayIn(true, 'S'), 'there');
  assert.equal(awayIn(false, 'S'), null, 'not handed off: here, whoever runs');
  assert.equal(awayIn(true, 'T'), 'going', 'another conversation');
  // A terminal that reports a state and has no pane is none of Herdr's agents.
  takeOut(
    p,
    world.children(p.tab).find(b => b.content.terminal === 't77')
  );
  assert.equal(awayIn(true, 'S'), 'going');
});

test('a hand-over and back, the app’s list counted at every step: one agent for the conversation (the stand-in, then the terminal’s Claude Code, then the stand-in again), and ONE write of the layout in all: the new stand-in’s block', async () => {
  const p = await atRest();
  const first = standIn(p).address;
  const writes = layoutWrites();
  const runs = world.count('hc run');
  assert.deepEqual(agents(p), [first], 'at rest');
  // His Enter: Claude Code ends here (the log says where the conversation went), the
  // terminal opens beside the pane. Its Claude Code is not up: the stand-in is the
  // conversation's only agent, and its block stays where it is.
  p.view.session.handedOff = true;
  const terminal = opened(p, 'S');
  for (let second = 0; second < 4; second += 1) {
    await world.advance(1000);
    assert.deepEqual(agents(p), [first], `before the prompt, second ${second}`);
  }
  assert.equal(layoutWrites(), writes, 'no write while the terminal comes up');
  assert.equal(p.agent.away, false);
  // Its prompt is up: two agents for the moment until the pane's next look, then
  // the terminal's alone.
  prompt(terminal);
  assert.deepEqual(agents(p), [first, 't77'].sort());
  await world.advance(1000);
  assert.deepEqual(agents(p), ['t77'], 'one look later');
  assert.deepEqual(standIns(p), [], 'no stand-in lives for the pane');
  assert.equal(world.count('hc kill'), 1);
  assert.equal(p.agent.away, true);
  assert.equal(p.agent.wanted, false);
  assert.equal(p.agent.speaks, false);
  assert.match(
    p.agent.offWords,
    /^not listed while the conversation is in a terminal/
  );
  // An hour there: nothing is written, nothing started, and after the first moments
  // nothing is asked of the core.
  await world.advance(20000);
  const before = calls();
  await world.advance(3600000, 5000);
  assert.deepEqual(calls(), before, 'at rest while it is away');
  assert.deepEqual(agents(p), ['t77']);
  assert.equal(layoutWrites(), writes, 'no write while it is away');
  assert.equal(world.count('hc run'), runs);
  // /exit there: the app unlists the terminal. None for a moment (the list missed
  // it at one look: no end yet), then the stand-in is made again, as at a pane's
  // start, and says how the pane stands.
  ended(p, terminal);
  assert.deepEqual(agents(p), []);
  await world.advance(1000);
  assert.deepEqual(agents(p), [], 'one look: a list that misses it is no end');
  await world.advance(2000);
  const back = standIns(p);
  assert.equal(back.length, 1, 'one stand-in again');
  assert.notEqual(back[0].address, first);
  assert.ok(blockOf(p, back[0]), 'with its block');
  assert.deepEqual(agents(p), [back[0].address]);
  assert.equal(back[0].heard.at(-2), 't Fix the build');
  assert.equal(back[0].heard.at(-3), 's state=idle:app=claude-code');
  assert.equal(layoutWrites(), writes + 1, 'one write: the new block');
  assert.equal(p.agent.away, false);
  // The pane takes the conversation back (builtins.js `back`): nothing more.
  p.view.session.handedOff = false;
  await world.advance(180000);
  assert.deepEqual(agents(p), [back[0].address]);
  assert.equal(layoutWrites(), writes + 1);
  assert.equal(world.count('hc run'), runs + 1);
  assert.equal(p.agent.wanted, true);
  assert.equal(p.agent.speaks, true);
});

test('a hand-over whose terminal never comes into the app’s list: the stand-in stays, and says idle with the title (a pane that says "in a terminal" and has none is still the conversation’s only agent)', async () => {
  const p = await atRest();
  const writes = layoutWrites();
  p.view.session.handedOff = true;
  await world.advance(30000);
  assert.equal(standIns(p).length, 1);
  assert.deepEqual(agents(p), [standIn(p).address]);
  assert.equal(
    standIn(p).heard.findLast(l => l.startsWith('s ')),
    's state=idle:app=claude-code'
  );
  assert.equal(layoutWrites(), writes);
  assert.equal(world.count('hc kill'), 0);
});

test('a terminal that is listed and never reports (its trust question stands, he quits there): the stand-in stays through it, and the hand-over costs no write of the layout at all', async () => {
  const p = await atRest();
  const first = standIn(p).address;
  const writes = layoutWrites();
  p.view.session.handedOff = true;
  const terminal = opened(p, 'S');
  await world.advance(90000);
  assert.deepEqual(agents(p), [first]);
  assert.equal(layoutWrites(), writes, 'its block is not moved meanwhile');
  const before = calls();
  await world.advance(180000);
  assert.deepEqual(calls(), before, 'and nothing is asked while it waits');
  ended(p, terminal);
  p.view.session.handedOff = false;
  await world.advance(180000);
  assert.deepEqual(agents(p), [first]);
  assert.equal(layoutWrites(), writes);
  assert.equal(world.count('hc kill'), 0);
});

test('the conversation is here again while that terminal is still open beside the pane: the move of the block that was left is made then (the pane is the first of two)', async () => {
  const p = await atRest();
  const writes = layoutWrites();
  p.view.session.handedOff = true;
  opened(p, 'S');
  await world.advance(20000);
  assert.equal(layoutWrites(), writes);
  p.view.session.handedOff = false;
  await world.advance(10000);
  assert.equal(layoutWrites(), writes + 1);
  assert.equal(
    world.children(p.tab)[0].content.terminal,
    bare(standIn(p).address),
    'its block is the tab’s first'
  );
});

test('a list that misses the terminal at one look is no end: no stand-in is started and ended, nothing is written', async () => {
  const p = await atRest();
  p.view.session.handedOff = true;
  const terminal = opened(p, 'S');
  prompt(terminal);
  await world.advance(5000);
  assert.deepEqual(standIns(p), []);
  const before = calls();
  // (Not in the list for the time of one look of the pane's clock.)
  terminal.listed = false;
  await world.advance(1000, 250);
  terminal.listed = true;
  await world.advance(30000, 250);
  assert.deepEqual(calls(), before);
  assert.deepEqual(standIns(p), []);
  assert.equal(p.agent.away, true);
});

test('a stand-in whose end did not land (its machine was away at that moment) is ended again when the machine is back: looked for by the app’s list, ever more rarely', async () => {
  const p = await atRest({ machine: 'far', n: 3 });
  p.view.session.handedOff = true;
  const terminal = opened(p, 'S', 77, { machine: 'far' });
  world.away('far', true);
  prompt(terminal);
  await world.advance(20000);
  assert.equal(p.agent.away, true);
  assert.equal(standIns(p).length, 1, 'the test: it could not be ended');
  const tried = world.count('hc kill');
  assert.ok(tried >= 1 && tried <= 5, `${tried} tries in twenty seconds`);
  world.away('far', false);
  await world.advance(60000);
  assert.deepEqual(standIns(p), []);
  // …and with nothing left to end nothing is asked.
  const before = calls();
  await world.advance(600000, 5000);
  assert.deepEqual(calls(), before);
});

test('two panes of one conversation: both stand-ins are retired, each by its own copy, and both are made again', async () => {
  forgetAll();
  world.reset();
  const at = world.open(null, 1, {
    blocks: [native(1, { slot: 'both' }), native(2, { slot: 'both' })],
  });
  const copies = [1, 2].map(() => {
    world.paneProps = { slot: 'both' };
    const view = world.view({ tab: at.tab, slot: 'both' });
    world.paneProps = null;
    const copy = { tab: at.tab, view };
    tells(copy, 'S');
    return copy;
  });
  const { Agent } = await import('../mod/agent.js');
  for (const copy of copies) {
    copy.agent = new Agent(copy.view, world.cx());
    world.agents.push(copy.agent);
  }
  world.shown = at.tab;
  await world.advance(10000);
  const both = () => world.live(null).filter(t => t.labels[LABEL]);
  assert.equal(both().length, 2, 'the test: one stand-in for each pane');
  for (const copy of copies) copy.view.session.handedOff = true;
  const terminal = opened({ tab: at.tab, pane: at.pane }, 'S');
  prompt(terminal);
  await world.advance(3000);
  assert.deepEqual(both(), []);
  assert.equal(world.count('hc kill'), 2, 'each ended once');
  ended({ tab: at.tab, pane: at.pane }, terminal);
  await world.advance(20000);
  assert.equal(both().length, 2);
  assert.deepEqual(
    both()
      .map(t => t.labels[LABEL])
      .sort(),
    [core.ids.pane(1), core.ids.pane(2)]
  );
});

// -- the second door: a pane whose tab is not shown ----------------------------------------

// What `bridge.py status <slot>` answers for a conversation that went to a terminal:
// no daemon, and the slot's state file with the note of where it went (bridge.py
// `meta()`: `handed_off`; `cmd_handed` writes the same where no daemon was there) and
// the conversation's id. (transport.js `inTerminal` reads the same two.)
const handed = id => ({
  alive: false,
  log: true,
  meta: {
    session_id: id,
    handed_off: 'terminal',
    state: 'stopped',
    title: 'Its title',
  },
});
const asleep = id => ({
  alive: false,
  log: true,
  meta: {
    session_id: id,
    handed_off: null,
    state: 'stopped',
    title: 'Its title',
  },
});

test('a pane whose tab is not shown and whose conversation is in a terminal gets no stand-in from another pane’s copy: its daemon is asked once, then the app’s list alone is read; the terminal’s Claude Code ends: one is made, and says idle', async () => {
  const p = await atRest();
  const other = world.open(null, 2, { blocks: [native(2, { slot: 'gone' })] });
  world.daemons.set('|gone', handed('G'));
  const terminal = opened({ tab: other.tab, pane: other.pane }, 'G', 88);
  prompt(terminal);
  await world.advance(200000);
  const its = () =>
    world.live(null).filter(t => t.labels[LABEL] === bare(other.pane));
  assert.deepEqual(its(), [], 'none stands for it');
  assert.deepEqual(agents(other), ['t88'], 'one agent for its conversation');
  assert.equal(world.count('status'), 1, 'its daemon was asked once');
  const before = calls();
  await world.advance(600000, 5000);
  assert.deepEqual(calls(), before, 'at rest');
  assert.equal(standIns(p).length, 1, 'the pane that runs keeps its own');
  // Its Claude Code ends there, and nobody took the conversation back (no pane of it
  // runs): the slot still says "handed off", the app's list has no such agent.
  ended({ tab: other.tab, pane: other.pane }, terminal);
  world.focus = { pane: p.pane, terminal: null };
  await world.advance(20000);
  assert.equal(its().length, 1, 'made within some seconds');
  assert.ok(blockOf(other, its()[0]));
  assert.equal(its()[0].heard[0], 's state=idle:app=claude-code');
  assert.equal(its()[0].labels[SLOT_LABEL], 'gone');
  assert.deepEqual(agents(other), [its()[0].address]);
});

test('…and not while the slot does not say that it was handed off, whatever terminal runs: a pane that does not run is stood for as ever', async () => {
  await atRest();
  const other = world.open(null, 2, { blocks: [native(2, { slot: 'gone' })] });
  world.daemons.set('|gone', asleep('G'));
  const terminal = opened({ tab: other.tab, pane: other.pane }, 'G', 88);
  prompt(terminal);
  await world.advance(60000);
  assert.equal(
    world.live(null).filter(t => t.labels[LABEL] === bare(other.pane)).length,
    1
  );
});

for (const who of ['a pane that runs', 'a copy that waits to be drawn'])
  test(`a stand-in of a pane that does not run says "working", and its conversation is in a terminal: ${who} speaks for it by ending it, and none is made in its place`, async () => {
    forgetAll();
    world.reset();
    if (who === 'a pane that runs') {
      const p = pane(null, 1);
      world.shown = p.tab;
    } else {
      const care = new Caretaker();
      world.agents.push({ tick: () => care.tick() });
    }
    const other = absent(null, 2, 'gone', { props: { slot: 'gone' } });
    world.daemons.set('|gone', handed('G'));
    const terminal = opened({ tab: other.tab, pane: other.pane }, 'G', 88);
    prompt(terminal);
    await world.advance(150000);
    assert.equal(other.terminal.state, 'gone', 'ended');
    assert.equal(
      other.terminal.heard.findLast(l => l.startsWith('s ')),
      's state=working:app=claude-code',
      'and told nothing first'
    );
    assert.equal(
      world.count('feed', e => e.pane === bare(other.pane)),
      0
    );
    assert.equal(
      world.live(null).filter(t => t.labels[LABEL] === bare(other.pane)).length,
      0
    );
    assert.deepEqual(agents(other), ['t88']);
  });

test('a pane of the conversation whose tab is not shown has a stand-in that says idle (nobody asks about those): the copy that runs the conversation ends it with its own, by the app’s list', async () => {
  const p = await atRest();
  // A second pane of the pane's conversation in a tab that was not shown.
  const other = absent(null, 2, p.view.slot, {
    said: 'idle',
    props: { slot: p.view.slot },
  });
  await world.advance(5000);
  p.view.session.handedOff = true;
  world.daemons.set(`|${p.view.slot}`, handed('S'));
  const terminal = opened(p, 'S');
  prompt(terminal);
  await world.advance(120000);
  assert.deepEqual(standIns(p), []);
  assert.equal(other.terminal.state, 'gone');
  assert.equal(
    world.live(null).filter(t => t.labels[LABEL]).length,
    0,
    'and none is made for it meanwhile'
  );
  assert.deepEqual([...agents(p), ...agents(other)], ['t77']);
});

// -- what the copy still does for others while it is away -------------------------------------

test('while its conversation is away the copy still ends the stand-in of a pane that is gone (its sweep), and its own pane, swapped into another stand-in’s place, gets its room back', async () => {
  const p = await atRest();
  p.view.session.handedOff = true;
  const terminal = opened(p, 'S');
  prompt(terminal);
  await world.advance(5000);
  assert.equal(p.agent.away, true);
  // A pane that did not run was closed, its tab with it: its stand-in is nobody's.
  const gone = absent(null, 2, 'gone', { said: 'idle' });
  world.daemons.set('|gone', asleep('G'));
  await world.advance(2000);
  const doc = world.machine(null).doc.value;
  doc.spaces[0].tabs = doc.spaces[0].tabs.filter(t => t.id !== bare(gone.tab));
  world.changed(world.machine(null), true);
  await world.advance(45000);
  assert.equal(gone.terminal.state, 'gone', 'the orphan ended');
  // Another pane's stand-in in the pane's tab, and the pane traded into its place.
  const kids = world.children(p.tab);
  world.terms.set('t60', {
    address: 't60',
    machine: null,
    state: 'live',
    labels: { [LABEL]: core.ids.pane(9), [SLOT_LABEL]: 'ninth' },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code'],
    fifo: true,
  });
  kids.push(native(9, { slot: 'ninth' }), {
    type: 'block',
    id: core.ids.pane(909),
    content: { terminal: 't60' },
    size: { px: 0 },
    max: 0,
  });
  world.daemons.set('|ninth', asleep('N'));
  world.changed(world.machine(null), true);
  await world.advance(3000);
  world.swap(p.pane, core.ids.pane(909));
  await world.advance(30000);
  const mine = world.block(p.pane).block;
  assert.ok(!mine.size || mine.size.px !== 0, 'the pane has room again');
  assert.equal(p.agent.away, true);
  assert.deepEqual(standIns(p), []);
});
