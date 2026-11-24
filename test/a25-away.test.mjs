// tools/test.sh node test/a25-away.test.mjs
// 25A6, NOT BUILT: what should hold while a conversation is in a terminal. The tests of
// it are `todo`: they run, they are red today, and they do not fail the suite; whoever
// builds it takes the word off.
//
// Today: the pane's conversation went to a terminal (/terminal, or Enter on a command
// only the terminal's Claude Code has), and Herdr lists two agents for it: the pane's
// stand-in ("idle", with the conversation's title: true of the pane, where nothing
// runs) and the terminal's own Claude Code. And the layout is written twice for each
// such command: the terminal's pane makes the native pane the first of two, so the
// stand-in's block goes to the tab's first place a second later, and back to its last
// when the terminal has ended (standin.js `belongsFirst`: the rule for any pane beside
// a tab's only native pane).
//
// Decided (the ledger, "Left by a25"): Herdr's protocol has no word for "not here"
// (OSC 7501 says working, blocked, idle, done), so the true thing to say is nothing:
// the stand-in is retired while the app lists a terminal that has the conversation
// (commands.js `resumedIn`), and made again when that terminal is gone. One agent for
// one conversation; no write of the layout while it is away, one when it is back.
// Not built, because two things of the app decide whether it is safe, and neither is
// known: whether the end of a stand-in's terminal ends a zoom in its tab or takes the
// keyboard out of the terminal he types in (seen for the zoomed terminal's own end:
// its pane closes, the zoom ends, the native pane has the keyboard), and whether a
// stand-in started while the app is still closing the terminal's pane lands its block.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  blockOf,
  layoutWrites,
  pane,
  shell,
  standIn,
  standIns,
  takeOut,
} from './stubs/agents.mjs';
import * as core from './stubs/core.mjs';

const { world } = core;
const { forgetAll } = await import('../mod/agent.js');
const { resumedIn } = await import('../mod/commands.js');

// A pane with its stand-in at rest, then its conversation S handed to a terminal the
// app opens beside it (t77, `claude --resume S`). `listed`: the app lists the terminal
// with what it runs (false: a terminal that never comes into the list).
async function handedOver({ listed = true } = {}) {
  forgetAll();
  world.reset();
  const p = pane(null, 1);
  p.view.title = 'Fix the build';
  p.view.session.state = { session: { id: 'S' } };
  world.focus = { pane: p.pane, terminal: null };
  world.shown = p.tab;
  await world.advance(8000);
  assert.ok(
    standIn(p) && blockOf(p, standIn(p)),
    'the test: a stand-in at rest'
  );
  const before = layoutWrites();
  // The hand-over, as the pane knows it: transport.js `handedOff`, and what the pane
  // would tell its Agent of it.
  p.view.session.handedOff = true;
  const report = p.view.report;
  p.view.report = () => ({ ...report(), away: listed });
  if (listed) {
    const block = shell(77, 't77');
    Object.assign(world.terms.get('t77'), {
      argv: ['claude', '--resume', 'S'],
      created_ms: world.now,
      heard: ['s state=working:app=claude-code'],
    });
    world.children(p.tab).splice(1, 0, block);
    world.changed(world.machine(null), true);
    world.focus = { pane: core.ids.pane(77), terminal: 't77' };
  }
  return { p, before };
}
// The agents Herdr lists: terminals that report a state and have a block in a tab.
const agents = p => {
  const blocks = new Set(
    world
      .children(p.tab)
      .map(b => b.content.terminal)
      .filter(Boolean)
  );
  return core
    .terminals()
    .filter(t => t.status && blocks.has(t.address))
    .map(t => t.address);
};

test('the stand-in app lists a terminal with what it runs, as `terminals()` does: `resumedIn` finds the conversation’s terminal there', async () => {
  const { p } = await handedOver();
  assert.equal(resumedIn('S')?.address, 't77');
  assert.equal(resumedIn('T'), null);
  assert.ok(standIn(p));
});

test(
  'a conversation in a terminal the app lists: Herdr lists one agent for it, the terminal’s Claude Code; the pane’s stand-in is retired',
  {
    todo: '25A6: not built, two looks in the app first (the ledger, "Left by a25")',
  },
  async () => {
    const { p } = await handedOver();
    await world.advance(30000);
    assert.deepEqual(agents(p), ['t77']);
    assert.deepEqual(standIns(p), [], 'no stand-in lives for the pane');
  }
);

test(
  'while it is away the mod writes nothing to the layout; the terminal’s Claude Code ends: the stand-in is made again, with its block, by one write, and says how the pane stands',
  {
    todo: '25A6: not built, two looks in the app first (the ledger, "Left by a25")',
  },
  async () => {
    const { p, before } = await handedOver();
    await world.advance(70000);
    assert.equal(
      layoutWrites(),
      before,
      'no write while the conversation is away'
    );
    // The terminal's Claude Code ends: the app unlists it and takes its block out.
    // (As the app does it, seen live: an ended terminal is in no list, its pane is
    // closed, the native pane has the keyboard. It was `state = 'exited'` with the
    // block left in the tab: a state the app's lists never hold, pass 24's lesson.)
    takeOut(
      p,
      world.children(p.tab).find(b => b.content.terminal === 't77')
    );
    world.terms.delete('t77');
    world.focus = { pane: p.pane, terminal: null };
    p.view.report = () => ({
      status: 'idle',
      kind: null,
      title: 'Fix the build',
      cwd: p.view.cwd,
    });
    p.view.session.handedOff = false;
    await world.advance(40000);
    const back = standIns(p);
    assert.equal(back.length, 1, 'one stand-in again');
    assert.ok(blockOf(p, back[0]), 'with its block');
    assert.equal(back[0].heard.at(-2), 't Fix the build');
    assert.equal(layoutWrites(), before + 1, 'one write: the new block');
  }
);

test('a hand-over whose terminal never comes into the app’s list: the stand-in stays, and says idle with the title (a pane that says "in a terminal" and has none is still the conversation’s only agent)', async () => {
  const { p, before } = await handedOver({ listed: false });
  await world.advance(30000);
  assert.equal(standIns(p).length, 1);
  assert.deepEqual(agents(p), [standIn(p).address]);
  assert.equal(layoutWrites(), before);
});
