// tools/test.sh node test/a26b-front.test.mjs
// 26A10: what a fresh walk of pass 26's own table found (two panes of one
// conversation, "twins26" seed 82500327, shrunk to: newTab, pair, wait, toTerminal,
// toTerminal, press, jump; on main at 7b342b2 too). He hands a conversation to a
// terminal, and goes to the agent of one of its panes as the terminal's prompt comes
// up: the keyboard is in that pane's stand-in. A stand-in that has the keyboard is
// not ended at once while its conversation is in a terminal: the keyboard is handed
// to the pane first (agent.js `keepAway`, AWAY_HELD), by the copy that HOLDS the
// stand-in (agentkeys.js `standsFor`: a copy that is away answers for the one it
// holds, and for no other). Here no copy held it: the two copies of the conversation
// were trading panes (his click had told one its name), and the copy that came by
// the pane while away holds no stand-in at all. Everybody waited three seconds for a
// hand-over that nobody was to make, and the keyboard sat in a terminal that draws
// nothing for nearly four. Now a stand-in is waited for only by the copy that holds
// it; any other ends at once, and the app has the keyboard. On the fake core.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { once } from './stubs/a24-walk.mjs';
import { SLOT, native, pane } from './stubs/agents.mjs';
import { ids, world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');
const { LABEL, MADE, MAKE } = await import('../mod/standin.js');

beforeEach(() => {
  forgetAll();
  world.reset();
});

const P = n => ids.pane(n);

test('26A10: the walk that found it (seven acts): he went to the agent of a pane whose conversation is in a terminal, and the keyboard is not left in a stand-in nobody holds', async () => {
  const fails = await once(
    [
      ['newTab', 0],
      ['pair', 436925969],
      ['wait', 1908597273],
      ['toTerminal', 1710935645],
      ['toTerminal', 1042378408],
      ['press', 312965525],
      ['jump', 608824126],
    ],
    { drop: false, lag: null }
  );
  assert.deepEqual(fails, []);
});

// The stand-in of pane 1 from before this copy, with the keyboard: he went to its agent.
function leftover() {
  world.terms.set('t5', {
    address: 't5',
    machine: null,
    state: 'live',
    labels: { [LABEL]: P(1), [SLOT]: 'slot-1', [MADE]: String(MAKE) },
    created_ms: world.now,
    heard: ['s state=idle:app=claude-code', 't Claude Code'],
    fifo: true,
  });
  const p = pane(null, 1, {
    open: {
      blocks: [
        native(1),
        {
          type: 'block',
          id: P(905),
          content: { terminal: 't5' },
          size: { px: 0 },
          max: 0,
        },
      ],
    },
  });
  world.focus = { pane: P(905), terminal: 't5' };
  return p;
}

test('26A10: a copy that begins while its conversation is in a terminal holds no stand-in: the one that stands for its pane ends at its first look, keyboard or not', async () => {
  const p = leftover();
  const report = p.view.report;
  p.view.report = () => ({ ...report(), away: 'there' });
  await world.advance(1000);
  assert.equal(p.agent.address, null);
  assert.equal(world.terms.get('t5').state, 'gone');
});

test('26A10: the copy that holds the stand-in still hands the keyboard to the pane first, and ends it then', async () => {
  const p = leftover();
  world.focus = null;
  await world.advance(5000);
  assert.equal(p.agent.address, 't5');
  // He goes to the agent as the terminal's prompt comes up.
  world.focus = { pane: P(905), terminal: 't5' };
  const report = p.view.report;
  p.view.report = () => ({ ...report(), away: 'there' });
  await world.advance(1000);
  assert.equal(
    world.terms.get('t5').state,
    'live',
    'not while it has the keyboard'
  );
  // (The pane's frame hands the keyboard on: agentkeys.js `frame`.)
  p.agent.keys.frame(p.cx);
  await world.advance(2000);
  assert.equal(world.focus?.pane, p.pane);
  assert.equal(world.terms.get('t5').state, 'gone');
});
