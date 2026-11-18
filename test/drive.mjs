// A real pane (mod/main.js) run in node. The kit's stand-ins note what each frame draws;
// this plays the app's part around it: a frame after every notify, sizes reported after
// each frame, timers on a clock the test moves. What a test reads is what a person would
// see or what the kit was asked: which buttons are there, which child was scrolled to.
import './stubs/register.mjs';

import { chain } from './stubs/chain.mjs';

const kit = (globalThis.__kit ??= { calls: [] });
const { default: MyClaude } = await import('../mod/main.js');
const { createState } = await import('../mod/store.js');

let clock = 1_700_000_000_000;
Date.now = () => clock; // each test file is a process of its own

// Rows of a made-up conversation: a message of the person every `every` rows, answers
// between. `words[i]` replaces what row i says; `tag` keeps the ids of a second batch apart.
export function conversation(n, { every = 10, words = {}, tag = '' } = {}) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const text = words[i] ?? (i % every ? `answer ${i}` : `question ${i}`);
    rows.push(
      i % every
        ? { id: `a${tag}${i}`, kind: 'text', rev: 1, text }
        : {
            id: `u${tag}${i}`,
            kind: 'user',
            rev: 1,
            uuid: `uuid-${tag}${i}`,
            text,
          }
    );
  }
  return rows;
}

// What the find bar's text field is to the bar: something that holds the words.
function field() {
  let text = '';
  return {
    value: () => text,
    set_value(next) {
      text = next;
    },
    set_selected_range() {},
    focus() {},
    on() {},
  };
}

export function drive(rows, { viewH = 500, rowH = 100 } = {}) {
  const timers = [];
  const sent = []; // the children the kit was asked to bring into sight, in order
  let dirty = false;
  const cx = {
    focus_handle: () => chain(),
    bind_keys() {},
    spawn() {},
    stop_propagation() {},
    notify() {
      dirty = true;
    },
    timer: {
      every() {},
      after(ms, f) {
        timers.push({ due: clock + ms, f });
      },
    },
  };
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: 'scroll-test', fixture: 'none' }, cx);
  v.findInput = field();
  const state = createState();
  state.items.push(...rows);
  v.session.state = state;
  v.session.link = 'live';
  const key = v.key;
  const tall = Math.max(120, Math.round(viewH));
  let seen = null;

  // What the kit was sent to since the last look, a key's "to the top" between two frames
  // included.
  const noteSent = calls => {
    for (const [name, args] of calls)
      if (name === 'scroll_to_item') sent.push(args[0]);
  };

  // One frame, then the layout's part: every child says how tall it is.
  function frame() {
    dirty = false;
    noteSent(kit.calls);
    kit.calls.length = 0;
    v.render(cx);
    const calls = kit.calls.slice();
    kit.calls.length = 0;
    noteSent(calls);
    const idAt = id => calls.findIndex(([n, a]) => n === 'id' && a[0] === id);
    const after = (id, name) => {
      const from = idAt(id);
      if (from < 0) return null;
      for (let i = from + 1; i < calls.length; i += 1)
        if (calls[i][0] === name) return calls[i][1];
      return null;
    };
    const at = idAt(`${key}-scroll`);
    // The area's own size report is the last one before the scroll area is described;
    // its children's follow the area's handlers.
    let area = null;
    for (let i = at; i >= 0 && !area; i -= 1)
      if (calls[i][0] === 'on_size_change') area = calls[i][1][0];
    const sizes = [];
    let i = at;
    while (calls[i][0] !== 'on_mouse_down') i += 1;
    for (i += 1; calls[i][0] === 'on_size_change'; i += 1)
      sizes.push(calls[i][1][0]);
    // A child given the view's height for this frame: the kit was sent to it just before.
    let stretched = null;
    calls.forEach(([name, args], j) => {
      if (name !== 'h' || args[0] !== tall) return;
      if (calls[j + 1]?.[0] !== 'flex_none') return;
      if (calls[j + 2]?.[0] !== 'overflow_hidden') return;
      if (calls[j - 1]?.[0] === 'scroll_to_item')
        stretched = calls[j - 1][1][0];
    });
    const label = start => {
      const call = calls.find(
        ([n, a]) =>
          n === 'child' && typeof a[0] === 'string' && a[0].startsWith(start)
      );
      return call ? Number(/\((\d+)/.exec(call[1][0])[1]) : 0;
    };
    const end = after(`${key}-end`, 'h')[0];
    seen = {
      after,
      kids: sizes.length,
      last: sizes.length - 1, // the child that is the conversation's end
      stretched,
      latest: idAt(`${key}-latest`) >= 0,
      earlier: label('Show earlier'), // rows before the first one drawn
      later: label('Show later'), // rows after the last one drawn
      end, // the height of the room under the last row
      wheel: after(`${key}-scroll`, 'on_scroll_wheel')[0],
    };
    area({ width: 800, height: viewH });
    sizes.forEach((say, n) =>
      say({
        height:
          n === 0
            ? 16
            : n === sizes.length - 1
              ? end
              : n === stretched
                ? tall
                : rowH,
      })
    );
  }

  // Frames until nothing asks for another.
  function settle() {
    for (let n = 0; dirty && n < 50; n += 1) frame();
    if (dirty) throw new Error('the pane never stops asking for frames');
    return seen;
  }

  const d = {
    v,
    cx,
    state,
    tall,
    get seen() {
      return seen;
    },
    // The children the kit was sent to since this was last asked.
    sent: () => sent.splice(0),
    draw() {
      dirty = true;
      return settle();
    },
    // The clock moves on by `ms`; timers that come due run, each followed by its frames.
    run(ms) {
      const until = clock + ms;
      for (;;) {
        timers.sort((a, b) => a.due - b.due);
        if (!timers.length || timers[0].due > until) break;
        const next = timers.shift();
        clock = Math.max(clock, next.due);
        next.f(cx);
        settle();
      }
      clock = until;
      return seen;
    },
    wheel(dy) {
      seen.wheel({ delta: { y: dy } }, cx);
      return settle();
    },
    click(name) {
      const handler = seen.after(`${key}-${name}`, 'on_click');
      if (!handler) throw new Error(`nothing to click: ${name}`);
      handler[0]({}, cx);
      return settle();
    },
    async command(command) {
      await v.command(command, cx);
      return d.draw();
    },
    // Rows arrive, as from the log.
    news(more) {
      state.items.push(...more);
      state.rev += 1;
      v.changed();
      return d.draw();
    },
  };
  d.draw();
  return d;
}
