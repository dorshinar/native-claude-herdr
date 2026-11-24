// The faults planted into the hand-over for the walk with a reload, a second pane and a
// dropping link (test/term25-walk.test.mjs, pass 26): each is what the product did
// before it went BY THE FACT, NOT THE MEMORY (mod/builtins.js, the head of the
// hand-over's part), put back one at a time, for the walk's oracle to find.
//   { name, flag (or flags: any of them), on(): a function that takes it out again }
// Planted where every pane of a walk has it (a prototype, the module's own hooks): a
// walk's pane is loaded anew in the middle, and a second one stands beside it.
import './register-tree.mjs';

const { HandOver, builtinsOf } = await import('../../mod/builtins.js');
const { Composer } = await import('../../mod/composer.js');
const { Session } = await import('../../mod/transport.js');
const { apply } = await import('../../mod/store.js');

// (The class of a pane's watch is the module's own: taken from one made for nobody.)
export const Watch = Object.getPrototypeOf(builtinsOf({}));

export const PLANTS = [
  {
    // 26R4: a pane loaded anew, a second pane, a pane whose stop was never answered
    // remembers no terminal, and waited for one for good.
    name: 'the way back waits for a terminal this pane remembers: with none remembered it never asks (26R4, 26R2)',
    flag: 'back',
    on() {
      const was = Watch.back;
      Watch.back = function (v, looking, cx) {
        if (!this.asks) this.none = null;
        return was.call(this, v, looking, cx);
      };
      return () => (Watch.back = was);
    },
  },
  {
    name: 'an asking that did not bring the conversation here is the last: the way back is tried once (26R3)',
    flag: 'back',
    on() {
      const was = Watch.wait;
      Watch.wait = () => Infinity;
      return () => (Watch.wait = was);
    },
  },
  {
    name: 'a start that failed on the link leaves the pane saying "here": nothing runs, and nothing is asked again (26R3)',
    flag: 'back',
    on() {
      const was = Session.prototype.takeBack;
      Session.prototype.takeBack = async function (as) {
        try {
          return await was.call(this, as);
        } catch (e) {
          apply(this.state, {
            k: 'b',
            t: Date.now(),
            d: { type: 'taken_back' },
          });
          throw e;
        }
      };
      return () => (Session.prototype.takeBack = was);
    },
  },
  {
    // (Until the door has asked for the stop: what follows goes by the pane's word.)
    name: 'the door does not ask where the conversation is: a second terminal for one that is in a terminal already (26R4)',
    flag: 'two',
    on() {
      const was = Composer.prototype.toTerminal;
      Composer.prototype.toTerminal = async function (...args) {
        const s = this.session;
        const send = s.send;
        let stopped = false;
        s.send = function (cmd, ...rest) {
          if (cmd?.op === 'stop') stopped = true;
          return send.call(this, cmd, ...rest);
        };
        Object.defineProperty(s, 'handedOff', {
          configurable: true,
          get: () => stopped && Boolean(s.state.run.handedOff),
        });
        try {
          return await was.apply(this, args);
        } finally {
          delete s.handedOff;
          delete s.send;
        }
      };
      return () => (Composer.prototype.toTerminal = was);
    },
  },
  {
    name: 'his line is not kept beside the draft while it waits for the terminal: a pane loaded anew does not have it (26H12)',
    flag: 'lost',
    on() {
      const was = Composer.prototype.keepUnsent;
      Composer.prototype.keepUnsent = function (id, kept) {
        if (kept?.terminal) return;
        return was.call(this, id, kept);
      };
      return () => (Composer.prototype.keepUnsent = was);
    },
  },
  {
    // (Found by seeds 48 and 221 of the suite's 300, and by no other.)
    name: "with no conversation yet a hand-over is forgotten when the app was asked: a second terminal within the list's time, and his line in the first",
    flags: ['typed', 'clip', 'wrong'],
    seeds: [48, 221],
    on() {
      const was = HandOver.prototype.end;
      HandOver.prototype.end = function () {
        this.over = true;
        if (!this.left) this.forget();
      };
      return () => (HandOver.prototype.end = was);
    },
  },
];
