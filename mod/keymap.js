// The keys the mod binds, and the one place that binds them.
//
// The keymap is the app's, one for all of it, and the app builds it anew from keys.json
// whenever that file changes: what a mod bound with `cx.bind_keys` is gone from then on
// (seen live, 0.1.17: two rows added to keys.json, and Tab, ↑ and Esc in the box did
// nothing until the mod's files were saved; the keys reached nobody, not even as keys
// going down). The app says nothing of it. What it does show is its own keys (`keys()`):
// when those are others than at the last look, every set is bound again. A set bound
// twice is the same keys for the same actions.
import { keys } from 'herdr';

// name → (cx) => void: binds one set (the box's, the bar's, the pane's and the card's,
// the agent's).
const SETS = new Map();
let seen = null;

function shown() {
  try {
    return JSON.stringify(keys());
  } catch {
    return '';
  }
}

// Binds a set once in a run of the module, and again whenever the app's keys changed.
export function bound(cx, name, bind) {
  if (SETS.has(name)) return;
  SETS.set(name, bind);
  seen ??= shown();
  bind(cx);
}

// Asked by a clock, never in a frame (`cx.bind_keys` is illegal there): whether the
// app's keys are others than at the last look. They are bound again then.
export function keysLooked(cx) {
  if (!SETS.size) return false;
  const now = shown();
  if (now === seen) return false;
  seen = now;
  for (const bind of SETS.values()) bind(cx);
  return true;
}

// (For the tests: as in a module just loaded.)
export function keysForgotten() {
  SETS.clear();
  seen = null;
}
