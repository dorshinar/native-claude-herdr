// The app as the tests of mod/kept.js play it (test/store5-kept.test.mjs `world`), for the
// robust5 tests: an app that keeps things, three tabs, nobody on the far side, panes made
// in copies of the mod; a reload (`app.pane(sameCopy, tab)`) and a restart (`app.again()`).
// Import a register module and hold the clock first.
import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context } from './stubs/pane.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll } = await import('../mod/agent.js');

export const turns = async (count = 20) => {
  for (let turn = 0; turn < count; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
export const TABS = ['A', 'B', 'C'];
// Which tab is shown (null: the app lists no space yet).
export const show = tab => {
  globalThis.__spaces =
    tab === null
      ? []
      : [
          {
            id: 'sp',
            active: true,
            folder: '/w',
            tabs: TABS.map(id => ({ id, active: id === tab })),
          },
        ];
};

export function world() {
  farSide();
  const app = appKeeps();
  const made = [];
  globalThis.__panes = TABS.map(id => ({
    pane: `p${id}`,
    mod: 'my-claude',
    tab: id,
  }));
  globalThis.__shared = {};
  show('A');
  // A pane as the app makes it in a copy of the mod, shown in `tab`, and started as far
  // as it gets by itself. `settle` false: nothing is waited for (the caller plays on).
  app.pane = async (copy, tab, { settle = true } = {}) => {
    const cx = context();
    cx.started = true;
    const v = new MyClaude();
    made.push(v);
    globalThis.__props = copy.props ?? undefined;
    show(tab);
    copy.run(() => {
      v.init({}, cx);
      v.render(cx);
      cx.elapse(120);
    });
    if (settle) {
      await app.settled();
      await turns();
    }
    return {
      v,
      cx,
      copy,
      // A frame, and the pane's clock goes on by `ms`.
      async frame(ms = 120) {
        copy.run(() => {
          v.render(cx);
          cx.elapse(ms);
        });
        await turns();
      },
      // The person types (the box holds `text`), and the pane's clock comes by.
      async types(text) {
        v.composer.input.text = text;
        copy.run(() => {
          v.composer.changed(cx);
          cx.elapse(1000);
        });
        await app.settled();
      },
    };
  };
  // The app ends and starts again.
  app.again = () => {
    for (const v of made.splice(0)) v.session?.close();
    forgetAll();
    app.restart();
  };
  app.over = () => {
    app.again();
    app.end();
    for (const name of [
      '__panes',
      '__spaces',
      '__shared',
      '__props',
      '__terminals',
    ])
      globalThis[name] = undefined;
  };
  return app;
}
