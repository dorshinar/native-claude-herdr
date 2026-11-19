// The keyboard of the stand-in kit. As in the app, one thing has it at a time: a text
// field, a focus handle, or nothing the test made (a terminal, another app). A text field
// says when it gets the keyboard and when it loses it, to what it was wired with (`on`);
// a handle is only asked. One process, one keyboard: the panes of a test file share it.
let at = null; // what has the keyboard
let ambient = null; // the context the kit's words are said with: the last one made
// The kit promises no order between the word of the field that lost the keyboard and the
// word of the one that got it: a test may turn it round (`order.focusFirst`).
export const order = { focusFirst: false };

// A context was made (pane.mjs `context`): what the kit says from here on, it says with it.
export const attend = cx => {
  ambient = cx;
};

// What has the keyboard now: a field, a handle, or null.
export const keyboardAt = () => at;

// The keyboard goes somewhere the test did not make: a terminal, another window.
export const elsewhere = () => move(null);

// For a field nobody gave a context: its listeners may ask for anything.
const INERT = {
  notify() {},
  spawn() {},
  stop_propagation() {},
  timer: { after() {}, every() {} },
};

function move(to) {
  if (at === to) return;
  const was = at;
  at = to;
  const words = [() => was?.say?.('blur'), () => to?.say?.('focus')];
  for (const word of order.focusFirst ? words.reverse() : words) word();
}

const has = thing => ({
  get: () => at === thing,
  // `x.focused = false`: it had the keyboard and lost it to nothing of the test's.
  set: on => (on ? move(thing) : at === thing && move(null)),
  enumerable: true,
});

// A text field that holds its text and hears as the kit's does: enough for the box, the
// find bar, a form. `say(name, e)` is the kit's word to what was wired with `on(name, …)`:
// 'focus' and 'blur' are said here when the keyboard moves, the rest by the test
// ('submit', 'change').
export function field(text = '') {
  const heard = new Map();
  let held = text;
  // Where the cursor is, once something said so (`set_selected_range`); null: at the
  // text's end, whatever the text becomes. A test that writes `text` itself, and
  // `set_value`, leave it at the end.
  let range = null;
  const f = {
    get text() {
      return held;
    },
    set text(next) {
      held = next;
      range = null;
    },
    cx: ambient,
    released: false,
    silent: false,
    value: () => held,
    set_value(next) {
      f.text = next;
    },
    selected_range: () => {
      const at = range ?? { start: held.length, end: held.length };
      return { start: Math.min(at.start, held.length), end: Math.min(at.end, held.length) };
    },
    set_selected_range(next) {
      range = { start: next.start, end: next.end ?? next.start };
    },
    focus() {
      move(f);
    },
    // In place of the selection, the cursor after it.
    replace(more) {
      const at = f.selected_range();
      held = held.slice(0, at.start) + more + held.slice(at.end);
      if (range) range = { start: at.start + more.length, end: at.start + more.length };
    },
    on(name, listener) {
      heard.set(name, [...(heard.get(name) ?? []), listener]);
    },
    say(name, e) {
      // (A field that was let go says nothing more; nor does one the test calls
      // `silent`: the kit's word does not reach a field that is drawn no more.)
      if (f.released || f.silent) return;
      for (const listener of heard.get(name) ?? [])
        listener(e, f.cx ?? ambient ?? INERT);
    },
    set_auto_grow() {},
    // Let go for good: the keyboard, if it was here, is nowhere, and nothing is said.
    release() {
      f.released = true;
      if (at === f) at = null;
    },
  };
  Object.defineProperty(f, 'focused', has(f));
  return f;
}

// `InputState`, `TextareaState`: a text field's state is a thing of its own, not an
// element. It holds its text and says when the keyboard comes and goes.
// One made with a text has its cursor at the text's start, as the kit's has (app 0.1.16:
// a draft restored into the box took the next key typed on the pane at its start).
export const fieldState = {
  new: (opts = {}) => {
    const f = field(opts.value ?? '');
    if (opts.value) f.set_selected_range({ start: 0, end: 0 });
    return f;
  },
};

// What `cx.focus_handle()` gives: asked whether it has the keyboard, told to take it.
export function handle() {
  const h = {
    focus() {
      move(h);
    },
    is_focused: () => at === h,
  };
  Object.defineProperty(h, 'focused', has(h));
  return h;
}
