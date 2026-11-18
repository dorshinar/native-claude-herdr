// Anything called on it, or read from it, gives the same thing back: enough for a builder API.
//
// A test that wants to know what was drawn sets `globalThis.__kit = { calls: [] }`: every
// call is then noted there as [name, args], in the order the code made them (an element's
// `.id(…)` comes before its handlers, so "the first on_click after id X" is X's click).
export const chain = () => {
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
        globalThis.__kit?.calls.push([name, args]);
        // As in the kit: what `when` is given runs only if its condition holds.
        if (name === 'when' && args[0] && typeof args[1] === 'function')
          args[1](p);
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
