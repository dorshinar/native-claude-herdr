// The app's own API with nothing behind it. A test that needs an answer from `exec`, `hc`
// or shared state sets it on globalThis (__exec, __hc, __shared, __panes, __spaces,
// __readTextFile).
export const appHome = () => '/app',
  checking = () => false,
  window = () => ({ active: true, platform: 'linux' }),
  nextCommand = () => new Promise(() => {}),
  notify = () => {},
  playSound = () => {},
  panes = () => globalThis.__panes ?? [],
  props = () => ({}),
  run = () => {},
  setShared = (_key, value) => {
    globalThis.__shared = value;
  },
  shared = () => globalThis.__shared ?? null,
  spaces = () => globalThis.__spaces ?? [],
  theme = () => ({}),
  fonts = () => [],
  home = () => '/home/x',
  settings = () => ({}),
  focused = () => null,
  terminals = () => [],
  keys = () => globalThis.__keys ?? [],
  updates = () => ({ app: { version: '0.0.0-test' } }),
  machines = () => globalThis.__machines ?? [],
  agents = () => [],
  layout = () => ({}),
  openOverlay = () => {},
  closeOverlay = () => {};
export const readTextFile = async (...a) =>
  globalThis.__readTextFile ? globalThis.__readTextFile(...a) : 'source';
export const writeTextFile = async () => true;
export const exec = async (...a) => globalThis.__exec(...a);
export const hc = async (...a) => globalThis.__hc(...a);
