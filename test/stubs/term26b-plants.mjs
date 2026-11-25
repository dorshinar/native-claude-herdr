// The faults planted into the hand-over for the walk of pass 26's second wave
// (test/term26b-walk.test.mjs): what the product did before 26T1 and 26C1, and the
// mutants of the tests lens that lived every test (/tmp/mc-p26-t `spec_term.py`: B9,
// B15, B17, B18, C18), each put back at run time, one at a time, for the walk's oracle
// to find.
//   { name, flags: the flags a person raises for it, on(): takes it out again }
// (Three more of the lens' mutants stand in a closure or a module's own binding and
// cannot be planted at run time: C13 `box.release`, T11 `leftPlaced`, and the door's
// `bare` without the way back's word. Their scenarios are test/term26b-kept.test.mjs
// and test/term26b-stop.test.mjs, and the ledger says how many of the suite's seeds
// find each as a change of the source.)
import './register-tree.mjs';

import { Watch } from './term26-plants.mjs';

const { Composer } = await import('../../mod/composer.js');
const { Session } = await import('../../mod/transport.js');

const wrapped = (holder, name, make) => () => {
  const was = holder[name];
  holder[name] = make(was);
  return () => (holder[name] = was);
};
const rest = watch => {
  watch.none = null;
  watch.asks = 0;
  watch.askedAt = 0;
  watch.byLink = false;
  watch.hurried = null;
};

export const PLANTS = [
  {
    // 26T1, as it was: every `{ ok: false }` is the daemon's own word.
    name: 'the sender\'s own "no answer" is taken for the daemon\'s refusal: "could not be stopped here (no answer)" of a stop that was done (26T1)',
    flags: ['untrue'],
    on: wrapped(
      Session.prototype,
      'send',
      was =>
        async function (...args) {
          try {
            return await was.apply(this, args);
          } catch (e) {
            if (e?.unanswered && !/^no answer \(/.test(e.message)) {
              delete e.unanswered;
              e.answered = true;
            }
            throw e;
          }
        }
    ),
  },
  {
    // C18: the third sentence said as the first (and no word of his line).
    name: 'an asking that failed outright (ssh says so) is said as "could not be stopped here" (26T5, the lens\' C18)',
    flags: ['untrue'],
    on: wrapped(
      Session.prototype,
      'handOff',
      was =>
        async function (...args) {
          try {
            return await was.apply(this, args);
          } catch (e) {
            if (e && !e.answered && !e.unanswered) e.answered = true;
            throw e;
          }
        }
    ),
  },
  {
    // 26C1, as it was: ONE field for the reading of the commands and the way back.
    name: "the reading of the program's commands and the way back's asking are one field: a reading that hangs holds the way back (26C1)",
    flags: ['slow', 'back'],
    on() {
      Object.defineProperty(Watch, 'reading', {
        configurable: true,
        get() {
          return this.retaking;
        },
        set(value) {
          this.retaking = value;
        },
      });
      return () => delete Watch.reading;
    },
  },
  {
    // B9: `if (this.retaking …) return;` gone.
    name: "a second asking while one is under way (26T3, the lens' B9)",
    flags: ['twice'],
    on: wrapped(
      Watch,
      'back',
      was =>
        function (v, looking, cx) {
          const under = this.retaking;
          this.retaking = false;
          try {
            return was.call(this, v, looking, cx);
          } finally {
            this.retaking ||= under;
          }
        }
    ),
  },
  {
    // B17: the count forgotten at every look while the pane says "here".
    name: 'the asking\'s count is forgotten while the pane says "here": asked every twenty seconds, never more rarely (26T3, the lens\' B17)',
    flags: ['nag'],
    on: wrapped(
      Watch,
      'back',
      was =>
        function (v, looking, cx) {
          const s = v.session;
          if (!v.p?.fixture && !s.recorded && !s.closed && !s.handedOff)
            rest(this);
          return was.call(this, v, looking, cx);
        }
    ),
  },
  {
    // B18: `this.hurried = null` gone from the asking.
    name: "the hurry is never cleared: one Enter at the door, and an asking every ten seconds for good (26T3, the lens' B18)",
    flags: ['nag'],
    on: wrapped(
      Watch,
      'back',
      was =>
        function (v, looking, cx) {
          const hurried = this.hurried;
          const asks = this.asks;
          const out = was.call(this, v, looking, cx);
          if (hurried !== null && this.asks === asks + 1)
            this.hurried = hurried;
          return out;
        }
    ),
  },
  {
    // B15: a daemon that is starting is taken for one whose Claude Code is gone.
    name: 'a daemon that says "starting" is told to start: it ends the Claude Code it was starting and starts over (26T4, the lens\' B15)',
    flags: ['twice'],
    on: wrapped(
      Watch,
      'runsHere',
      () =>
        async function (session) {
          const said = await session.send({ op: 'status' }, 4000);
          return Boolean(said?.meta?.claude_pid);
        }
    ),
  },
  {
    // (Found by the walk: the slot's answer over a link that hangs.)
    name: 'a refusal that finds his box typed in says nothing of where his line is',
    flags: ['lost'],
    on: wrapped(
      Composer.prototype,
      'lineBack',
      was =>
        function (box, why, cx) {
          if (this.free()) return was.call(this, box, why, cx);
          if (why) {
            const until = Date.now() + 60000;
            this.v.errorWhile(why, () => Date.now() < until);
          }
          cx.notify();
          return undefined;
        }
    ),
  },
];
