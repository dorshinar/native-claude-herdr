// tools/test.sh node test/a24-keys.test.mjs
// 24A40, 24A43. The keyboard's way from a stand-in to its pane (agentkeys.js `frame`).
// How long the app takes to carry out `pane.focus` was never measured, so every case
// runs at several such times (0 to 5 s), and nothing here counts on one:
// - 24A40: one `pane.focus` for one coming of the keyboard. It was asked again at
//   every frame while the first was on its way, five times a second: what was asked
//   late landed late, after his next jump, and the keyboard ended in the pane he had
//   left. Asked again only when the first has had its time, ever more rarely;
// - the keyboard goes into the pane's box when the app names the pane, whenever that
//   is: the two looks 40 and 160 ms after the command came before a focus that took
//   longer, and nothing took the keyboard after it;
// - 24A43: those looks see a press he made in the pane meanwhile (keyboard.js
//   `pressedAt`): the keyboard is where his press put it, and stays there.
// Against the fake core; the walk: test/a24-walk.test.mjs.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { pane, standIn } from './stubs/agents.mjs';
import { world } from './stubs/core.mjs';

const { forgetAll } = await import('../mod/agent.js');

const LAGS = [0, 30, 250, 800, 1100, 5000];
// Panes that run, each with its stand-in shown, and where each took the keyboard into
// its box: `takes` holds the pane the app named at that moment.
async function panesOf(n) {
  const ps = [];
  for (let i = 1; i <= n; i += 1) ps.push(pane(null, i));
  await world.advance(6000);
  for (const p of ps) {
    p.takes = [];
    p.view.takeKeyboard = () => p.takes.push(world.focus?.pane ?? null);
    p.shown = world.panes().find(x => x.terminal === standIn(p).address);
    assert.ok(p.shown, 'the test: its stand-in is shown');
  }
  return ps;
}
// He goes to a pane's agent: the app gives the keyboard to its stand-in, at once.
const jump = p => {
  world.focus = { pane: p.shown.pane, terminal: p.shown.terminal };
};
// The app draws every pane each 10 ms (`frames`), or no pane at all: then only each
// pane's clock looks, once a second (main.js `everySecond`).
async function pass(ps, ms, frames = true) {
  for (let at = 0; at < ms; at += 10) {
    if (frames || (world.now + 10) % 1000 === 0)
      for (const p of ps) p.agent.keys.frame(p.cx);
    await world.advance(10, 10);
  }
}
const focuses = from =>
  world.ran.slice(from).filter(([name]) => name === 'pane.focus');

beforeEach(() => {
  forgetAll();
  world.reset();
});

for (const lag of LAGS) {
  test(`he goes to the agent of pane 1 and 40 ms later to that of pane 2: the keyboard ends in pane 2, in its box (pane.focus takes ${lag} ms)`, async () => {
    const ps = await panesOf(2);
    world.focusLag = lag;
    jump(ps[0]);
    await pass(ps, 40);
    jump(ps[1]);
    await pass(ps, lag + 3000);
    assert.equal(world.focus?.pane, ps[1].pane);
    assert.ok(
      ps[1].takes.includes(ps[1].pane),
      'pane 2 took the keyboard into its box once the app named it'
    );
    assert.equal(
      ps[0].takes.at(-1) === ps[0].pane && world.focus.pane !== ps[1].pane,
      false
    );
  });

  test(`one command for one coming: asked once while it is on its way, whatever the frames (pane.focus takes ${lag} ms)`, async () => {
    const [p] = await panesOf(1);
    world.focusLag = lag;
    const from = world.ran.length;
    jump(p);
    await pass([p], Math.min(lag, 250) + 10);
    assert.equal(focuses(from).length, 1);
    await pass([p], lag + 2000);
    assert.equal(world.focus?.pane, p.pane);
    assert.ok(p.takes.includes(p.pane));
  });

  test(`the keyboard is taken into the box when the app names the pane, with no frame drawn: by the clock of the pane (pane.focus takes ${lag} ms)`, async () => {
    const [p] = await panesOf(1);
    world.focusLag = lag;
    jump(p);
    p.agent.keys.frame(p.cx);
    await pass([p], lag + 2500, false);
    assert.equal(world.focus?.pane, p.pane);
    assert.ok(p.takes.includes(p.pane), JSON.stringify(p.takes));
  });

  test(`a press of his in the pane after the keyboard came: where the press put the keyboard it stays (pane.focus takes ${lag} ms)`, async () => {
    const [p] = await panesOf(1);
    world.focusLag = lag;
    jump(p);
    await pass([p], lag + 10);
    assert.equal(world.focus?.pane, p.pane, 'the test: it has landed');
    // He presses on a text of the conversation: the keyboard is on that text.
    p.view.keyboard = { pressedAt: world.now };
    const before = p.takes.length;
    await pass([p], 3000);
    assert.equal(p.takes.length, before, 'not taken from where he put it');
  });

  // (The lens' walk, seed 1062. Right for a command that lands before it is asked
  // again, 300 ms on: one asked again while the first is still on its way lands after
  // it, and after his next jump only where the app is quicker for that jump's command
  // than it was for this one. Whether the app ever carries a mod's commands out in
  // another order than they were asked in is not known: the ledger, "Left by a24".)
  if (lag >= 30 && lag < 300)
    test(`what was asked for pane 1 lands before his next jump, and the app is quicker after it: nothing lands late (pane.focus takes ${lag} ms, then 0)`, async () => {
      const ps = await panesOf(2);
      world.focusLag = lag;
      jump(ps[0]);
      await pass(ps, lag + 10);
      assert.equal(world.focus?.pane, ps[0].pane, 'the test: it has landed');
      world.focusLag = 0;
      jump(ps[1]);
      await pass(ps, lag + 3000);
      assert.equal(world.focus?.pane, ps[1].pane);
      assert.ok(ps[1].takes.includes(ps[1].pane));
    });
}

test('a pane that cannot take the focus is asked for again ever more rarely, once a second at most, and is drawn again for it', async () => {
  const [p] = await panesOf(1);
  world.ignores.add('pane.focus');
  const from = world.ran.length;
  const drawn = world.notified;
  jump(p);
  await pass([p], 2000);
  const first = focuses(from).length;
  assert.ok(first >= 3 && first <= 4, `${first} in the first two seconds`);
  assert.ok(world.notified > drawn, 'the pane asked to be drawn again');
  await pass([p], 60000);
  const all = focuses(from).length;
  assert.ok(all >= 30 && all <= 64, `${all} in a minute`);
  assert.equal(p.takes.length, 0, 'nothing is taken while it has not come');
  // And it takes the focus after all.
  world.ignores.delete('pane.focus');
  await pass([p], 1500);
  assert.equal(world.focus?.pane, p.pane);
  assert.ok(p.takes.includes(p.pane));
});

test('the first command went nowhere (the app did not have the pane yet): asked again a moment later, and the keyboard comes', async () => {
  const [p] = await panesOf(1);
  world.ignores.add('pane.focus');
  jump(p);
  await pass([p], 100);
  world.ignores.delete('pane.focus');
  await pass([p], 500);
  assert.equal(world.focus?.pane, p.pane);
  assert.ok(p.takes.includes(p.pane));
});

test('he goes to the agent again after the keyboard came: a new coming, asked at once', async () => {
  const [p] = await panesOf(1);
  jump(p);
  await pass([p], 500);
  assert.equal(world.focus?.pane, p.pane);
  const from = world.ran.length;
  const took = p.takes.length;
  jump(p);
  p.agent.keys.frame(p.cx);
  assert.equal(focuses(from).length, 1);
  await pass([p], 500);
  assert.ok(p.takes.length > took);
});

test('he goes on to another pane while the keyboard is on its way: nothing is taken and nothing more asked while he is there; when the command lands the app names the pane, and its box has the keyboard', async () => {
  const [p, other] = await panesOf(2);
  world.focusLag = 800;
  jump(p);
  await pass([p, other], 100);
  // He goes on, by a key of the app: the keyboard is in another pane.
  world.focus = { pane: other.pane, terminal: null };
  const from = world.ran.length;
  await pass([p, other], 600);
  assert.equal(p.takes.length, 0);
  assert.equal(focuses(from).length, 0, 'nothing more is asked for him');
  await pass([p, other], 3000);
  assert.equal(focuses(from).length, 0);
  assert.equal(world.focus?.pane, p.pane, 'the test: the command landed');
  assert.ok(p.takes.includes(p.pane));
});

test('a copy that goes by the name of a pane that closed hands the keyboard on from the stand-in of its own pane at once, not seconds later', async () => {
  const [p] = await panesOf(1);
  // (A second pane of a conversation that read the document before its own block was
  // in it knows itself by the first pane's name; the first was closed since.)
  p.view.keyboard = { paneId: 'p00000000000000000000000000000077', sure: true, unsure() {} };
  await world.advance(1000, 250);
  assert.equal(p.agent.address, null, 'the test: it let go, and has not looked again');
  jump(p);
  await pass([p], 500);
  assert.equal(world.focus?.pane, p.pane);
  assert.ok(p.takes.includes(p.pane));
});

test('a copy that knows its own pane by a name the app lists leaves the stand-in of another pane of its conversation alone, as before', async () => {
  const [p, other] = await panesOf(2);
  // Both of one conversation; the copy of `other` knows itself by its own name.
  other.view.slot = p.view.slot;
  other.view.keyboard = { paneId: other.pane, sure: true, unsure() {} };
  const from = world.ran.length;
  jump(p);
  other.agent.keys.frame(other.cx);
  assert.equal(focuses(from).length, 0, 'not its own pane: not handed on by it');
});

test('he goes to the agent, presses in the pane and goes to the agent again, all within a moment: the second coming is asked for at once and taken into the box', async () => {
  const [p] = await panesOf(1);
  jump(p);
  await pass([p], 10);
  // (No frame saw the first command land: he pressed, and went to the agent again.)
  world.focus = { pane: p.pane, terminal: null };
  p.view.keyboard = { pressedAt: world.now };
  jump(p);
  const from = world.ran.length;
  const took = p.takes.length;
  p.agent.keys.frame(p.cx);
  assert.equal(focuses(from).length, 1, 'asked at once');
  await pass([p], 500);
  assert.equal(world.focus?.pane, p.pane);
  assert.ok(p.takes.length > took, 'and taken: the press was before he came');
});
