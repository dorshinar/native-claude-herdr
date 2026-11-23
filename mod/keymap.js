// The keys the mod binds, and the one place that binds them.
//
// The keymap is the app's, one for all of it, and the app builds it anew from keys.json
// at every write of that file: what a mod bound with `cx.bind_keys` is gone from then on
// (seen live, 0.1.17: two rows added to keys.json, and Tab, ↑ and Esc in the box did
// nothing until the mod's files were saved; the keys reached nobody). The app says
// nothing of it, and a write that changes nothing does it too (a blank added, the same
// bytes written again, a bare `touch`: each seen live), so what the file says is no
// sign. The write itself is: each pane waits for changes in the app's folder
// (`keysWatched`), and binds every set again when keys.json is among them. Beside it
// the app's own keys (`keys()`) are looked at once a second (`keysLooked`): a change the
// watch missed (it may be refused, or reclaimed by the app) still binds them again. A
// set bound twice is the same keys for the same actions.
import { appHome, keys, watchFolder } from 'herdr';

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
// (A set whose first binding threw is none yet: whoever asks next binds it.)
export function bound(cx, name, bind) {
  if (SETS.has(name)) return;
  seen ??= shown();
  bind(cx);
  SETS.set(name, bind);
}

// Asked by a clock, never in a frame (`cx.bind_keys` is illegal there): whether the
// app's keys are others than at the last look. They are bound again then.
export function keysLooked(cx) {
  if (!SETS.size) return false;
  const now = shown();
  if (now === seen) return false;
  // (Not all of them bound: looked at again at the next look.)
  if (again(cx)) seen = now;
  return true;
}

// Every set, each by itself: one that throws does not keep the ones after it unbound.
// → whether all were bound.
function again(cx) {
  let all = true;
  for (const bind of SETS.values()) {
    try {
      bind(cx);
    } catch {
      all = false;
    }
  }
  return all;
}

// The app builds its keymap when it hears of the write, as this does: so the sets are
// bound once now and once more a moment later, should the app's turn come second.
const AFTER_MS = 1200;
const FILE = /(^|[\\/])keys\.json$/;
const SAME_MS = 200;
let boundAt = 0;
let lateAt = 0;
function written(cx) {
  // (Every pane hears the same write: bound again once for all of them, now and at the
  // later time. Each pane waits for the later one by a timer of its own: the one pane
  // that held it for all closed, its timer went with it, and where the app's build had
  // come second every pane's keys were gone until the next write.)
  if (Date.now() - boundAt >= SAME_MS) {
    boundAt = Date.now();
    again(cx);
  }
  cx.timer.after(AFTER_MS, cx => {
    if (Date.now() - lateAt < SAME_MS) return;
    lateAt = Date.now();
    again(cx);
  });
}

// One pane's wait for a write of keys.json, for as long as the pane lives (the app ends
// a copy's pending calls with the copy). A watch that is refused or fails is not asked
// for again at once: the look at `keys()` stands in.
const REFUSED_MS = 30000;
const rooted = path => String(path).replace(/[\\/]+$/, '');
export async function keysWatched(cx) {
  const home = appHome();
  for (;;) {
    let paths = null;
    try {
      paths = await watchFolder(home);
    } catch {
      paths = null;
    }
    // (No paths: the watch was let go without a write. Asked for again like one that
    // was refused, not given up: a later write of keys.json found no pane watching, and
    // `keysLooked` cannot see one that changes no key. A pane that closed waits on a
    // timer that never fires.)
    if (!paths?.length) {
      await new Promise(resolve => cx.timer.after(REFUSED_MS, () => resolve()));
      continue;
    }
    // (The folder itself among them: more changed than was told, keys.json maybe too.)
    if (paths.some(path => rooted(path) === rooted(home) || FILE.test(String(path)))) written(cx);
  }
}

// (For the tests: as in a module just loaded.)
export function keysForgotten() {
  SETS.clear();
  seen = null;
  boundAt = 0;
  lateAt = 0;
}
