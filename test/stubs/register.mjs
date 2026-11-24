// Imported first by a test that loads the mod's UI modules: `gpui-base`, `gpui-kit` and
// `herdr` exist only inside the app, so here they resolve to the stand-ins beside this file.
import './ends.mjs';

import { registerHooks } from 'node:module';

const here = new URL('.', import.meta.url);
const STUBS = new Set(['gpui-base', 'gpui-kit', 'herdr']);
registerHooks({
  resolve(specifier, context, next) {
    if (STUBS.has(specifier))
      return { url: new URL(`./${specifier}.mjs`, here).href, shortCircuit: true };
    // (The app's `fs/promises` has `exists`: see fs-promises.mjs.)
    if (specifier === 'fs/promises')
      return { url: new URL('./fs-promises.mjs', here).href, shortCircuit: true };
    return next(specifier, context);
  },
});
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
// The app gives a mod a `window` to measure and paint with.
const { chain } = await import(new URL('./chain.mjs', here).href);
globalThis.window ??= chain();
