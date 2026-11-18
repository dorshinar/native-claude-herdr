// Anything called on it, or read from it, gives the same thing back: enough for a builder API.
export const chain = () => {
  const f = function () {};
  const p = new Proxy(f, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : p), apply: () => p, construct: () => p });
  return p;
};
