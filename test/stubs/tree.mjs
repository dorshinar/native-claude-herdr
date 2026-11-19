// A stand-in for the app's kit that remembers what was built, for tests that read a
// drawing back: every call on an element is kept, `when(true, fn)` runs fn as the kit
// does, and `texts`, `ids`, `click` look into the result. A call by a name the kit does
// not have throws, as in the app, and so does a child that is nothing, an id that is no
// name, a `when` whose branch gives nothing back (kit-names.mjs). A nested view in a drawing (views.mjs) is
// looked into as what it last described; one that was told to draw again describes itself
// first.
import { mustExist, mustReturn, mustTake } from './kit-names.mjs';
import { stateOf } from './views.mjs';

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
          if (a[0]) mustReturn(el, a[1](el));
          return el;
        }
        mustTake(k, a);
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

// (Not the other stand-in: a diagram draws with the app's `window`, which is a chain here
// and gives itself back for whatever is read of it.)
const inner = value => {
  const el = typeof value === 'function' ? value[ELEMENT] : null;
  return Array.isArray(el?.calls) ? el : null;
};

// The nested views a drawing holds itself (not the ones those hold), in order.
export function entities(root) {
  const out = [];
  const visit = value => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (stateOf(value)) return void out.push(value);
    const el = inner(value);
    if (!el) return;
    el.args.forEach(visit);
    for (const [, args] of el.calls) args.forEach(visit);
  };
  visit(root);
  return out;
}

// What a nested view in a drawing shows: what it described, now if it was told to.
function shown(entity) {
  const s = stateOf(entity);
  if (s.released)
    throw new Error('this Entity has been released and can no longer be mounted');
  if (s.dirty) s.kit.describe(entity, entities);
  return s.root;
}

// Every element of a drawing, outermost first: [{ kind, args, calls, owner }]. `owner`:
// the nested view that described it, null for the drawing's own.
export function elements(root) {
  const out = [];
  const visit = (value, owner) => {
    if (Array.isArray(value)) return value.forEach(one => visit(one, owner));
    if (stateOf(value)) return visit(shown(value), value);
    const el = inner(value);
    if (!el) return;
    out.push({ ...el, owner });
    el.args.forEach(one => visit(one, owner));
    for (const [, args] of el.calls) args.forEach(one => visit(one, owner));
  };
  visit(root, null);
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

// A click on the element with this id: its handler, called as the kit would (in a
// nested view, as that view's own call).
export function click(root, id, cx) {
  const el = withId(root, id);
  const handler = el?.calls.filter(([n]) => n === 'on_click').pop()?.[1][0];
  if (!handler) throw new Error(`nothing to click at ${id}`);
  if (!el.owner) return handler({}, cx);
  return stateOf(el.owner).kit.run(el.owner, () => handler({}, cx));
}

// A theme: every colour is its own name.
export const theme = new Proxy(
  {},
  { get: (_t, k) => (typeof k === 'string' ? k : undefined) }
);
