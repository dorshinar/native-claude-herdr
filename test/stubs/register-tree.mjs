// As register.mjs, with a kit that remembers what was built (tree.mjs): for tests that
// read a drawing back. One of the two is imported first, never both.
import './ends.mjs';

import { registerHooks } from 'node:module';

const here = new URL('.', import.meta.url);
const STUBS = {
  'gpui-base': './gpui-tree.mjs',
  'gpui-kit': './gpui-tree.mjs',
  herdr: './herdr.mjs',
  // (The app's `fs/promises` has `exists`: see fs-promises.mjs.)
  'fs/promises': './fs-promises.mjs',
};
registerHooks({
  resolve(specifier, context, next) {
    if (STUBS[specifier])
      return { url: new URL(STUBS[specifier], here).href, shortCircuit: true };
    return next(specifier, context);
  },
});
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
const { chain } = await import(new URL('./chain.mjs', here).href);
globalThis.window ??= chain();
