// Nested views for the stand-ins: `cx.new(ViewClass, props)`, `cx.notify(entity)`,
// `entity.set_props(props)`, `entity.release()`. `nest(cx)` teaches them to a test's
// context (drive.mjs, pane.mjs) and answers the kit's part of it: the frames.
//
// What it holds to is what a probe in the sandbox showed the kit to do (app 0.1.16):
// - `cx.new` and `cx.notify` throw while a view describes itself (`render`);
// - a nested view describes itself when a frame holds it and it was told to (it was just
//   made, `cx.notify(entity)`, `set_props`): after the view that holds it, and only it. A
//   frame of the pane alone asks nothing of the views it holds;
// - what is made while a nested view's own call runs (a click on one of its elements, one
//   of its timers) belongs to that view, whichever context made it: a view made there is
//   released with it, a timer started there no longer fires, a task started there is its;
// - `cx.notify()` draws the view whose call runs (a click in a nested view draws that
//   view, not the pane); with the context a timer handed its callback, the timer's owner,
//   from wherever it is called;
// - a released view in a frame fails the whole frame ("this Entity has been released and
//   can no longer be mounted"), and so does one view twice;
// - an entity has `set_props` and `release`, nothing else; props pass by reference;
// - `cx.notify(entity)` is refused in some calls ("expects a live Entity from the current
//   application": the task that reads the log, in a pane opened fresh) and taken in a
//   timer's. `fromTimersOnly` makes the stand-in that strict: only while a timer's
//   callback runs.
const STATE = Symbol('entity');

// What the stand-in keeps of an entity, or null for anything else:
// { view, props, owner, dirty, released, draws, calls, root, holds }.
export const stateOf = entity =>
  entity !== null && typeof entity === 'object'
    ? (entity[STATE] ?? null)
    : null;

// The entities among a frame's calls, as chain.mjs notes them, in the order they were put.
export function heldIn(calls) {
  const held = [];
  for (const [name, args] of calls) {
    if (name !== 'child' && name !== 'children') continue;
    for (const one of name === 'children' ? [...(args[0] ?? [])] : [args[0]])
      if (stateOf(one)) held.push(one);
  }
  return held;
}

const RUNNING = Symbol('whoever runs');

export function nest(cx) {
  const k = {
    phase: null, // 'render' while a view describes itself
    running: null, // the nested view whose own call runs; null: the pane's
    made: new Set(), // every view made and not released
    mounted: [], // the views the last frame holds
    woke: null, // called when a nested view was told to draw again
    fromTimersOnly: false, // `cx.notify(entity)` throws outside a timer's callback
    fromNobody: false, // … and everywhere
    inTimer: 0,
  };
  const drawPane = cx.notify.bind(cx);
  const after = cx.timer.after.bind(cx.timer);
  const every = cx.timer.every.bind(cx.timer);
  const spawn = cx.spawn.bind(cx);

  const refuse = what => {
    if (k.phase)
      throw new TypeError(`${what} is not allowed during the \`render\` phase`);
  };
  const as = (owner, run) => {
    const was = k.running;
    k.running = owner;
    try {
      return run();
    } finally {
      k.running = was;
    }
  };
  const told = entity => {
    const s = stateOf(entity);
    if (!s) throw new TypeError('cx.notify(target) takes an Entity');
    if (s.released) throw new TypeError('this Entity has been released');
    s.dirty = true;
    k.woke?.();
  };
  const notifier = who => target => {
    refuse('cx.notify()');
    if (target !== undefined) {
      if (k.fromNobody || (k.fromTimersOnly && !k.inTimer))
        throw new TypeError(
          'cx.notify(entity) expects a live Entity from the current application'
        );
      return told(target);
    }
    const owner = who === RUNNING ? k.running : who;
    if (!owner) return drawPane();
    // A view that is gone is not drawn; nothing is said of it.
    if (!stateOf(owner).released) told(owner);
    return undefined;
  };
  // The context a timer or a task of `owner` is handed: its `notify()` is the owner's.
  const bound = owner => {
    const own = Object.create(cx);
    own.notify = notifier(owner);
    return own;
  };
  // What is started now runs later as its owner's: the view whose call runs now.
  const owned = run => {
    const owner = k.running;
    return () => {
      if (owner && stateOf(owner).released) return undefined;
      return as(owner, () => run(bound(owner)));
    };
  };

  cx.notify = notifier(RUNNING);
  const timed = run => () => {
    k.inTimer += 1;
    try {
      return run();
    } finally {
      k.inTimer -= 1;
    }
  };
  cx.timer.after = (ms, run) => after(ms, timed(owned(run)));
  cx.timer.every = (ms, run) => every(ms, timed(owned(run)));
  cx.spawn = run => spawn(owned(run));
  cx.new = (Class, props) => {
    refuse('cx.new(…)');
    if (typeof Class?.prototype?.render !== 'function')
      throw new TypeError('cx.new(Class) takes a View class');
    const s = {
      kit: k,
      view: null,
      props,
      owner: k.running,
      dirty: true,
      released: false,
      draws: 0,
      calls: [],
      root: null,
      holds: [],
    };
    const own = {
      set_props(next) {
        refuse('entity.set_props(…)');
        if (s.released) throw new TypeError('this Entity has been released');
        s.props = next;
        as(entity, () => s.view.update?.(next));
        s.dirty = true;
        k.woke?.();
      },
      release() {
        if (s.released) return false;
        s.released = true;
        k.made.delete(entity);
        for (const other of [...k.made])
          if (stateOf(other).owner === entity) other.release();
        return true;
      },
    };
    const entity = new Proxy(own, {
      get(target, key) {
        if (key === STATE) return s;
        if (typeof key === 'symbol' || key === 'then' || key in target)
          return target[key];
        throw new TypeError(
          `an Entity has no .${String(key)}: set_props and release are all of it`
        );
      },
    });
    s.view = new Class(props);
    k.made.add(entity);
    as(entity, () => s.view.init?.(props, bound(entity)));
    k.woke?.();
    return entity;
  };

  // A view describes itself: `run()` under the rules of that phase.
  k.frame = run => {
    k.phase = 'render';
    try {
      return run();
    } finally {
      k.phase = null;
    }
  };

  // One nested view describes itself. What the chain stand-in notes of it is kept with
  // the view (`calls`), apart from the frame that holds it. `inside`: the entities in
  // what it described, for a stand-in that notes no calls (tree.mjs).
  k.describe = (entity, inside = null) => {
    const s = stateOf(entity);
    const notes = globalThis.__kit;
    const was = notes?.calls;
    if (notes) notes.calls = [];
    try {
      s.root = k.frame(() => as(entity, () => s.view.render(bound(entity))));
    } finally {
      s.calls = notes?.calls ?? [];
      if (notes) notes.calls = was;
    }
    s.dirty = false;
    s.draws += 1;
    s.holds = inside ? inside(s.root) : heldIn(s.calls);
  };

  // The layout's part after a frame: the views it holds (`held`, in order) that were told
  // to draw again describe themselves, and the ones those hold. A view that was released,
  // or is there twice, fails the frame as in the app.
  k.paint = (held, inside = null) => {
    const seen = new Set();
    const visit = entity => {
      const s = stateOf(entity);
      if (s.released)
        throw new Error(
          'this Entity has been released and can no longer be mounted'
        );
      if (seen.has(entity))
        throw new Error('an Entity may be mounted once in a frame');
      seen.add(entity);
      if (s.dirty) k.describe(entity, inside);
      s.holds.forEach(visit);
    };
    held.forEach(visit);
    k.mounted = [...seen];
  };

  // Whether a view the last frame holds waits to describe itself.
  k.waiting = () =>
    k.mounted.some(entity => {
      const s = stateOf(entity);
      return s.dirty && !s.released;
    });

  // `run()` as a call of that nested view's own: a click on one of its elements.
  k.run = (owner, run) => as(owner ?? null, run);

  return k;
}
