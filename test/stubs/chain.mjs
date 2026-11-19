// Anything read from it gives the same thing back, and so does any call by a name the kit
// has: enough for a builder API. A call by a name the kit does not have throws, as it does
// in the app (kit-names.mjs).
//
// A test that wants to know what was drawn sets `globalThis.__kit = { calls: [] }`: every
// call is then noted there as [name, args], in the order the code made them (an element's
// `.id(…)` comes before its handlers, so "the first on_click after id X" is X's click).
import { mustExist, mustReturn, mustTake } from './kit-names.mjs';

// `strict`: what a call is given is looked at too, as the kit would (kit-names.mjs).
const make = (check, strict = false) => {
  const links = new Map();
  let p = null;
  const at = k => {
    if (k === Symbol.toPrimitive) return () => '';
    if (k === 'then') return undefined;
    return typeof k === 'symbol' ? p : link(k);
  };
  const link = name => {
    let f = links.get(name);
    if (f) return f;
    f = new Proxy(function () {}, {
      get: (_t, k) => at(k),
      apply: (_t, _self, args) => {
        check(name);
        if (strict) mustTake(name, args);
        globalThis.__kit?.calls.push([name, args]);
        // As in the kit: what `when` is given runs only if its condition holds.
        if (name === 'when' && args[0] && typeof args[1] === 'function') {
          const out = args[1](p);
          if (strict) mustReturn(p, out);
        }
        return p;
      },
      construct: () => p,
    });
    links.set(name, f);
    return f;
  };
  p = link('');
  return p;
};

// Something of the kit's: an element, a component, the window, a handle.
export const chain = () => make(mustExist, true);

// Something of the pane's own (the view in a test that draws one part of it): any call.
export const anything = () => make(() => {});
