// Imported first by a test that drives the mod against the fake core and app of core.mjs:
// `herdr` is that module there (and what it leaves out, herdr.mjs's).
import './register.mjs';

import { registerHooks } from 'node:module';

const core = new URL('./core.mjs', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'herdr') return { url: core, shortCircuit: true };
    return next(specifier, context);
  },
});
