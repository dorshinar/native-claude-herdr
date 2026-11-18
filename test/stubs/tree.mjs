// A stand-in for the app's kit that remembers what was built, for tests that read a
// drawing back: every call on an element is kept, `when(true, fn)` runs fn as the kit
// does, and `texts`, `ids`, `click` look into the result. A call by a name the kit does
// not have throws, as in the app (kit-names.mjs).
import { mustExist } from './kit-names.mjs';

const ELEMENT = Symbol('element');

export function element(kind, args = []) {
  const calls = [];
  const el = new Proxy(function () {}, {
    get(_t, k) {
      if (k === ELEMENT) return { kind, args, calls };
      if (k === Symbol.toPrimitive) return () => '';
      if (typeof k === 'symbol' || k === 'then') return undefined;
      return (...a) => {
        mustExist(k);
        if (k === 'when') {
          if (a[0]) a[1](el);
          return el;
        }
        calls.push([k, a]);
        return el;
      };
    },
    apply: () => el,
  });
  return el;
}

// `h_flex()`, `div()`, and the kit's classes (`TextView.markdown(…)`, `Input.new(…)`).
export const maker = kind =>
  new Proxy(function () {}, {
    apply: (_t, _s, args) => element(kind, args),
    get: (_t, k) =>
      typeof k === 'symbol' || k === 'then'
        ? undefined
        : (...args) => {
            mustExist(k);
            return element(`${kind}.${String(k)}`, args);
          },
  });

const inner = value =>
  typeof value === 'function' ? (value[ELEMENT] ?? null) : null;

// Every element of a drawing, outermost first: [{ kind, args, calls }].
export function elements(root) {
  const out = [];
  const visit = value => {
    if (Array.isArray(value)) return value.forEach(visit);
    const el = inner(value);
    if (!el) return;
    out.push(el);
    el.args.forEach(visit);
    for (const [, args] of el.calls) args.forEach(visit);
  };
  visit(root);
  return out;
}

// The words of a drawing, in the order they were put there.
export function texts(root) {
  const out = [];
  for (const el of elements(root)) {
    if (el.kind === 'TextView.markdown') out.push(String(el.args[1]));
    for (const [name, args] of el.calls)
      if (
        (name === 'child' || name === 'tooltip') &&
        typeof args[0] === 'string'
      )
        out.push(args[0]);
  }
  return out;
}

export function ids(root) {
  return elements(root).flatMap(el =>
    el.calls
      .filter(([name]) => name === 'id')
      .map(([, args]) => String(args[0]))
  );
}

const withId = (root, id) =>
  elements(root).find(el =>
    el.calls.some(([name, args]) => name === 'id' && args[0] === id)
  );

// What a call of that name was given on the element with this id (its last one), or null.
export function given(root, id, name) {
  const el = withId(root, id);
  const call = el?.calls.filter(([n]) => n === name).pop();
  return call ? call[1] : null;
}

// A click on the element with this id: its handler, called as the kit would.
export function click(root, id, cx) {
  const handler = given(root, id, 'on_click')?.[0];
  if (!handler) throw new Error(`nothing to click at ${id}`);
  return handler({}, cx);
}

// A theme: every colour is its own name.
export const theme = new Proxy(
  {},
  { get: (_t, k) => (typeof k === 'string' ? k : undefined) }
);
