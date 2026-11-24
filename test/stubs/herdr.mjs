// The app's own API with nothing behind it. A test that needs an answer from `exec`, `hc`
// or the app's lists sets it on globalThis (__exec, __hc, __panes, __spaces, __machines,
// __terminals, __focused, __props, __readTextFile, __window, __appHome, __nextCommand, __watchFolder, __runs); what the mod runs as a
// command of the app is noted in __ran when a test made that list, and what it rings or
// toasts in __notified (['sound', name] | ['notify', toast]). Shared state is kept by its
// key, as the app keeps it (__shared holds all of it).
// (The mod is loaded in this process: ends.mjs notes its sessions from here on.)
globalThis.__modLoaded = true;

export const appHome = () => globalThis.__appHome ?? '/app',
  // (True while a test says the app only checks the mod: __checking.)
  checking = () => globalThis.__checking ?? false,
  window = () => ({ active: true, platform: 'linux', ...globalThis.__window }),
  // (None ever comes, unless a test hands them over: __nextCommand.)
  nextCommand = () => globalThis.__nextCommand?.() ?? new Promise(() => {}),
  // (No change ever comes, unless a test hands one over: __watchFolder.)
  watchFolder = path => globalThis.__watchFolder?.(path) ?? new Promise(() => {}),
  notify = (...call) => {
    globalThis.__notified?.push(['notify', ...call]);
  },
  playSound = (...call) => {
    globalThis.__notified?.push(['sound', ...call]);
  },
  panes = () => globalThis.__panes ?? [],
  // (Of a pane opened without props the app answers null, seen live: LOG.md. So does
  // this: a test that gives none gets none, never an empty object the app never gave.)
  props = () => globalThis.__props ?? null,
  // (What the app answers to a command, where a test says: __runs. `terminal.open`
  // answers { pane, terminal }, seen with Herdr 0.1.17.)
  run = (...call) => {
    globalThis.__ran?.push(call);
    return globalThis.__runs?.(...call);
  },
  setShared = (key, value) => {
    (globalThis.__shared ??= {})[key] = value;
  },
  shared = key => globalThis.__shared?.[key] ?? null,
  spaces = () => globalThis.__spaces ?? [],
  theme = () => globalThis.__theme ?? {},
  fonts = () => {
    globalThis.__fontsRead = (globalThis.__fontsRead ?? 0) + 1;
    return globalThis.__fonts ?? [];
  },
  home = () => '/home/x',
  settings = () => ({}),
  focused = () => globalThis.__focused ?? null,
  terminals = () => globalThis.__terminals ?? [],
  keys = () => globalThis.__keys ?? [],
  updates = () => ({ app: { version: '0.0.0-test' } }),
  machines = () => globalThis.__machines ?? [],
  agents = () => [],
  layout = () => ({}),
  openOverlay = () => {},
  closeOverlay = () => {};
// (While a test has an app that keeps files, what is under the app's own folder is read
// and written there: keeps.mjs.)
const kept = path => (globalThis.__disk?.covers(path) ? globalThis.__disk : null);
export const readTextFile = async (...a) =>
  kept(a[0])
    ? kept(a[0]).readText(...a)
    : globalThis.__readTextFile
      ? globalThis.__readTextFile(...a)
      : 'source';
export const writeTextFile = async (...a) => (kept(a[0]) ? kept(a[0]).writeText(...a) : true);
export const exec = async (...a) => globalThis.__exec(...a);
export const hc = async (...a) => globalThis.__hc(...a);
