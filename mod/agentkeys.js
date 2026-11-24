// The keyboard between a native pane and its stand-in (agent.js makes the stand-in and
// says why there is one). Herdr gives the keyboard to the stand-in whenever the person
// goes to the agent; from there it is handed to the pane. And the keys that go by the
// agent in front are run from the stand-in.
import { checking, focused, keys, panes, run, terminals } from 'herdr';

import { standIns } from './agentlists.js';
import { bound } from './keymap.js';
import { isPaneId, named } from './standin.js';

const MOMENT = 300; // after the pane ran a command from its stand-in: the command's own time to act
const AGAIN_MOST = 1000; // the longest wait before the keyboard is asked for again, while it has not come (see frame)
const ASK_EVERY = 1000; // how often the app's list is read for a terminal it does not have (see labelled)
const KEPT = 5000; // how long what the list said of a terminal is kept after it was last asked about

// Commands that go by the agent in front. Herdr takes that agent from the focused pane,
// and a native pane is no terminal: from one, agent.next and agent.prev count from the
// first agent of the list, and a mod that skips the agent in front (attention: the jump
// to whoever needs the person most) does not skip this one. So a native pane takes the
// keys bound to these commands itself: its stand-in gets the focus first, the command
// runs after, and Herdr goes on from the stand-in. (A binding in a pane's own key context
// comes before the app's.) The keys are the app's own, read when they are bound and
// again whenever the app's keys change (keymap.js): a key these commands moved to is
// the pane's from then on. (One they moved away from stays bound to them in the pane
// until the app builds its keymap anew: bindings are only ever added.)
const FROM_AGENT = [
  { action: 'agent.next', run: ['agent.next'] },
  { action: 'agent.prev', run: ['agent.prev'] },
  { action: 'mod.open:attention', run: ['mod.open', { name: 'attention' }] },
];
const KEYS = 'MyClaudeAgent';

function bindKeys(cx) {
  if (checking()) return;
  bound(cx, 'agent', bindThem);
}

// (From the app's own keys: bound again when those change, as every set is. keymap.js.)
function bindThem(cx) {
  for (const key of keys()) {
    const index = FROM_AGENT.findIndex(c => c.action === key.action);
    if (index < 0 || key.section !== 'global') continue;
    try {
      cx.bind_keys([
        {
          keystroke: key.keys,
          action: `my_claude_agent_${index}`,
          context: KEYS,
        },
      ]);
    } catch {
      // A key the kit spells another way stays the app's alone.
    }
  }
}

// What the app's list says a terminal stands for, by its labels: { pane, slot }, the
// pane as the app names it and its conversation, each null where the terminal is no
// stand-in. The list is every machine's terminals, and this is asked at every frame of
// every pane while a terminal has the focus. So it is read once for all the panes
// there are: again a second later while it does not have the terminal (one just
// started), and not again once it has. A terminal's labels are its own for its life.
// What was said is kept for as long as the terminal is asked about, and a few seconds
// more: the focus went elsewhere, and should that address be another terminal's when
// it is next asked about (see agent.js `anothers`), the list is read for it.
const listed = new Map(); // terminal → { pane, slot, there: the list had it, read: when the list was read, asked: when it was last asked about }
function labelled(terminal) {
  const now = Date.now();
  let known = listed.get(terminal);
  if (
    !known ||
    now - known.asked >= KEPT ||
    (!known.there && now - known.read >= ASK_EVERY)
  ) {
    for (const [address, other] of listed)
      if (now - other.asked >= KEPT) listed.delete(address);
    const found = terminals().find(t => t.address === terminal);
    const [standIn] = found ? standIns({}, [found]) : [];
    const pane = standIn && isPaneId(standIn.pane) ? standIn.pane : null;
    known = {
      pane: pane && named(standIn.machine, pane),
      slot: standIn?.slot ?? null,
      there: Boolean(found),
      read: now,
    };
    listed.set(terminal, known);
  }
  known.asked = now;
  return known;
}

// For tests: a new app.
export const forgetListed = () => listed.clear();

// `agent`: the pane's Agent. Read here: where its stand-in is (address, paneId), its
// conversation (view.slot), whether it has a stand-in at all (wanted, closed), and its
// pane (view: boxLength, typeAt, takeKeyboard).
export class Handover {
  constructor(agent, cx) {
    bindKeys(cx);
    this.agent = agent;
    this.fromAt = 0; // when the pane last ran a command from its stand-in (see from)
    // The last time the keyboard was handed to the pane, one coming of it: { at, mark:
    // how much the box held then, pane, terminal, asks: how often `pane.focus` was run
    // for it, againAt: not again before, here: the app named the pane, over: it is
    // not looked for any more (it came, or he went on) }.
    this.came = null;
    this.took = new Map(); // texts passed on to it (see typed): how much of each is in the box
    this.again = false; // a redraw is on its way (see frame)
  }

  // The pane's root element with the keys of FROM_AGENT on it.
  keyed(root) {
    return FROM_AGENT.reduce(
      (el, command, index) =>
        el.on_action(`my_claude_agent_${index}`, () => this.from(command.run)),
      root.key_context(KEYS)
    );
  }

  // Runs a command that goes by the agent in front, with the stand-in in front.
  from([name, args]) {
    const address = this.agent.address;
    const standIn = address ? panes().find(p => p.terminal === address) : null;
    if (standIn) {
      run('pane.focus', { pane: standIn.pane });
      this.fromAt = Date.now();
    }
    run(name, args ?? {});
  }

  // The pane a focused terminal stands for, when that is this one: by its address, and
  // before the pane has found its stand-in (it looks only once its log is read: a tab
  // first shown since the app started, by a jump to its agent) by the labels on it.
  // The labels name the conversation, and two panes may have one: a pane that knows its
  // own name goes by its own stand-in alone, and one that does not leaves alone what
  // stands for a pane another copy knows for its own. (A copy that has just let go of
  // the other's pane, agent.js `misplaced`, has no address for a moment: it took the
  // other pane's stand-in for its own, and the keyboard into its own box.) Nor does one
  // that knows no name answer for the stand-in it holds, where that stands for a pane
  // another copy knows for its own and has not taken yet (it may not look for minutes,
  // or this copy is at work and was not made to let go: agent.js `reclaim`): the
  // keyboard went to that pane and was taken here, in the other.
  // And a pane that knows its own name goes by the labels for that name whatever its
  // copy holds: the stand-in it holds may be the other pane's (it lets go at its next
  // tick, or once the copy that holds its own is no longer at work for it: agent.js
  // `giveBack`), and all that time nobody answered for the named pane's stand-in: its
  // own copy went by the address it held, the other leaves it alone as above.
  // A copy that holds its pane's stand-in answers for that by its address, and by the
  // labels for another that stands for the same pane: the one it holds has ended and
  // another was made (another screen's app on the same core) while this copy may not
  // look (its log is read anew, a failure put its next look off by minutes), or a
  // second, younger one lives until the next sweep ends it. (By the address alone,
  // nobody handed the keyboard on from those. The labels are not the app's list at
  // every frame: see labelled.)
  standsFor(terminal) {
    const agent = this.agent;
    if (!terminal) return null;
    const own = agent.own;
    const held = agent.address;
    if (terminal === held) {
      if (!own) return agent.anothersOwn(agent.paneId) ? null : agent.paneId;
      if (agent.paneId === own) return own;
    }
    const { pane, slot } = labelled(terminal);
    if (!pane || !slot || slot !== agent.view.slot || !agent.wanted) return null;
    // A name the app lists no pane by is no name to go by here: that pane closed. (A
    // second pane of a conversation that read the document before its own block was in
    // it took the first pane's name, and the first was closed: the copy finds out at
    // its next look, which a failure puts off by seconds (agent.js `locate`), and all
    // that time nobody handed the keyboard on from its own pane's stand-in. Asked of
    // the app's list only here, with a stand-in of this conversation in front.)
    if (own && (pane === own || panes().some(p => p.pane === own)))
      return pane === own ? pane : null;
    // (One that knows no name and holds a pane: that pane's alone. The other pane's
    // stand-in is its own copy's to answer for.)
    if (held && pane !== agent.paneId) return null;
    return agent.anothersOwn(pane) ? null : pane;
  }

  // One more frame of the pane in `ms`, asked for once: a pane at rest is not drawn
  // again by itself.
  later(cx, ms) {
    if (this.again) return;
    this.again = true;
    cx.timer.after(ms, cx => {
      this.again = false;
      cx.notify();
    });
  }

  // Every frame of the pane, and every second by its clock (a pane that is not drawn has
  // no frame: with a pane zoomed, the jump to the agent zooms the stand-in instead).
  // Herdr gives the keyboard to the stand-in when the person goes to the agent
  // (agent.focus, agent.next, a row of an agent list, the toast), and when a command
  // run from it (see `from`) went nowhere: it is meant for the pane.
  frame(cx) {
    if (this.agent.closed) return;
    this.arrived(cx);
    const terminal = focused()?.terminal;
    const pane = this.standsFor(terminal);
    if (!pane) return;
    // The pane has learned that it is another than the one this copy took (two panes of
    // one conversation: agent.js `misplaced`): the keyboard would go to that pane and be
    // taken here, in the other. Not handed on by this copy: within a moment each has
    // its own pane and stand-in, and the copy of the pane that is meant hands it on.
    // (Learned by its tab, that is: where it knows its name, `pane` is its own by that
    // name, whatever the copy holds, and this is the copy that is meant.)
    if (pane !== this.agent.own && this.agent.misplaced())
      return this.later(cx, MOMENT);
    const now = Date.now();
    // The pane itself has just put the stand-in in front (see from), and the command it
    // ran may act a moment later (a mod acts when it starts): not taken back before
    // that. Should the command have gone nowhere, the pane is drawn again then.
    if (now - this.fromAt < MOMENT)
      return this.later(cx, MOMENT - (now - this.fromAt));
    // One command for one coming of the keyboard. How long the app takes to carry it
    // out is not known: asked again at every frame while the first was on its way
    // (five times a second), what was asked late landed late, after his next jump to
    // another agent, and the keyboard ended in the pane he had left. So it is asked
    // again only when the one before has had its time, ever more rarely and once a
    // second at most (a command that went nowhere: the app did not have the pane yet;
    // not without end at every frame, should the pane ever fail to take the focus),
    // and the pane is drawn again for it.
    // (A press of his in the pane since the last one was asked for: the stand-in is in
    // front after that, so he has come again, and this is a coming of its own.)
    const out =
      this.came &&
      !this.came.over &&
      this.came.terminal === terminal &&
      (this.agent.view.keyboard?.pressedAt ?? 0) <= this.came.at
        ? this.came
        : null;
    if (out && now < out.againAt)
      return this.later(cx, Math.min(out.againAt - now, MOMENT));
    const asks = (out?.asks ?? 0) + 1;
    const coming = out ?? {
      at: now,
      mark: this.agent.view.boxLength(),
      pane,
      terminal,
    };
    coming.asks = asks;
    coming.againAt = now + Math.min(AGAIN_MOST, MOMENT * asks);
    this.came = coming;
    run('pane.focus', { pane });
    // The app focuses the pane as a whole a moment after the command: the keyboard goes
    // to its place inside the pane after that. Looked for 40 and 160 ms on (the time
    // the app was seen to take), and at every frame and tick of the clock after that,
    // whatever time it takes (`arrived`).
    for (const ms of [40, 160]) cx.timer.after(ms, () => this.arrived(cx));
    this.later(cx, MOMENT);
  }

  // The keyboard this pane asked for (`frame`) has come where the app names the pane:
  // then it goes to its place inside the pane, now and once more a moment later (the
  // app focuses the pane as a whole a moment after it names it). Only while the person
  // is here: after another quick jump the keyboard is somewhere else, and stays there
  // (should the command land after that, the app names the pane then, and it is taken
  // then). Nor after a press of his in the pane since it was asked for (keyboard.js
  // `pressed`): the keyboard is where the press put it (a text of the conversation he
  // selects from, a field of a card), and what came 40 or 160 ms after the command
  // took it from there.
  arrived(cx, again = false) {
    const coming = this.came;
    if (!coming || this.agent.closed || (coming.over && !again)) return;
    if (focused()?.pane !== coming.pane) return;
    coming.over = true;
    if ((this.agent.view.keyboard?.pressedAt ?? 0) > coming.at) return;
    this.agent.view.takeKeyboard();
    if (again) return;
    cx.timer.after(120, () => {
      if (this.came === coming) this.arrived(cx, true);
    });
  }

  // What was typed while the keyboard was on its way to the pane, passed on by whoever
  // had it then (`my-claude.typed:<the stand-in's address> <a number> <text>`; a pane
  // frame that puts a text box under every Claude terminal has one under the stand-in
  // too, and the first keys after a jump land there). Only the pane that terminal stands
  // for takes it. Whoever passes it on cannot know that it arrived (a pane just made is
  // not listening yet): it offers all it got so far under one number, again and again,
  // and only what is new of that is taken. It was typed before all the box got since the
  // keyboard came, and goes in front of that while the person is still here; later it
  // is simply more text. Answers false when this pane is not the one meant.
  typed(said, cx) {
    const [, terminal, n, whole] = /^(\S+) (\S+) ([^]+)$/.exec(said) ?? [];
    if (!whole || !this.standsFor(terminal)) return false;
    const key = `${terminal} ${n}`;
    const text = whole.slice(this.took.get(key) ?? 0);
    if (!text) return true;
    // The last few numbers are remembered: an offer of an earlier text may come after a
    // later one began.
    this.took.delete(key);
    this.took.set(key, whole.length);
    if (this.took.size > 8) this.took.delete(this.took.keys().next().value);
    const at = focused();
    const fresh =
      this.came?.terminal === terminal &&
      Date.now() - this.came.at < 3000 &&
      (at?.terminal === terminal || at?.pane === this.came.pane);
    this.agent.view.typeAt(fresh ? this.came.mark : Infinity, text, cx);
    if (fresh) this.came.mark += text.length;
    return true;
  }
}
