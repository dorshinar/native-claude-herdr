// The stand-ins for the app's kit: a test that draws with them must fail where the app
// would throw, so they take the kit's names and no others.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { anything, chain } from './stubs/chain.mjs';
import { DECLARATIONS, kitNames, namesIn } from './stubs/kit-names.mjs';
import { element, entities, maker, texts } from './stubs/tree.mjs';
import { nest, stateOf } from './stubs/views.mjs';

test('a call by a name the kit does not have throws, on either stand-in', () => {
  for (const [what, div, Text] of [
    ['chain', chain(), chain()],
    ['tree', maker('div'), maker('TextView')],
  ]) {
    div()
      .id('a')
      .on_click(() => {})
      .child('words');
    Text.markdown('id', 'words').selectable();
    assert.throws(
      () =>
        div()
          .id('a')
          .on_clik(() => {}),
      /\.on_clik\(…\) is not in the kit/,
      what
    );
    assert.throws(() => div().when(true, el => el.chld('x')), /\.chld\(/, what);
    assert.throws(() => Text.markdwn('id', 'words'), /\.markdwn\(/, what);
  }
  // What `when` is not given to run is not looked at, as in the app.
  chain()().when(false, el => el.chld('x'));
  element('div').when(false, el => el.chld('x'));
});

test('a name read and never called is not an error: colours, sizes, an event field', () => {
  const window = chain();
  assert.equal(`${window.viewport_size().width}`, '');
  assert.equal(`${chain().anything_at_all}`, '');
});

test("what stands in for the pane's own parts takes any call", () => {
  const v = anything();
  v.toggle('row').whatever();
});

// The kit's methods are written with underscores and the mod's own are not, so this reads
// the code no test draws too.
test('every method with an underscore that the mod calls is one the kit has', () => {
  const folder = new URL('../mod/', import.meta.url);
  const unknown = [];
  let calls = 0;
  for (const name of fs.readdirSync(folder).filter(n => n.endsWith('.js'))) {
    const source = fs.readFileSync(new URL(name, folder), 'utf8');
    for (const [, method] of source.matchAll(/\.([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\(/g)) {
      calls += 1;
      if (!kitNames().has(method)) unknown.push(`${name}: .${method}(`);
    }
  }
  assert.deepEqual(unknown, []);
  assert.ok(calls > 1000, `calls read: ${calls}`);
});

test("the names kept for the stand-ins are the ones in the kit's declarations", t => {
  if (!fs.existsSync(DECLARATIONS))
    return t.skip(
      'ref/gpui-kit.d.ts is not here: the app writes it, it is not checked in'
    );
  const theirs = new Set(namesIn(fs.readFileSync(DECLARATIONS, 'utf8')));
  const ours = [...kitNames()];
  const said = 'run `node test/stubs/kit-names.mjs` after an update of the app';
  assert.deepEqual(
    [...theirs].filter(name => !kitNames().has(name)),
    [],
    `names of the kit the list lacks: ${said}`
  );
  assert.deepEqual(
    ours.filter(name => !theirs.has(name)),
    [],
    `names the kit does not have: ${said}`
  );
});

test("the kit's names are read from its declarations: members and exports, not parameters", () => {
  const names = namesIn(`
    declare module "gpui-kit" {
      /** A comment that says on_clik(handler: x): y; */
      export interface NativeElement {
        child<Self extends Element>(this: Self, child: Element | string): Self;
        on_click(handler: (event: ClickEvent, cx: Context) => void): this;
        readonly width?: number;
        key: "a: b" | 'c(d)';
      }
      export function list(
        count: number,
        render: (range: { start: number }) => Element[]
      ): NativeElement;
      export const TextView: { markdown(id: string, markdown: string): Element; new: () => Element };
    }
    declare module "fs/promises" {
      export function readFile(path: string): Promise<string>;
    }
  `);
  assert.deepEqual(names, [
    'TextView',
    'child',
    'key',
    'list',
    'markdown',
    'new',
    'on_click',
    'start',
    'width',
  ]);
});

// -- nested views (stubs/views.mjs): what the kit was seen to do, the stand-in does ------------

// A context as a test has one, taught the nested views; `fire()` runs its timers.
function nestedKit() {
  const timers = [];
  const cx = {
    drawn: 0, // frames the pane was asked for
    notify() {
      cx.drawn += 1;
    },
    timer: {
      after(_ms, run) {
        timers.push(run);
      },
      every() {},
    },
    spawn: run => run(cx),
  };
  const k = nest(cx);
  // A frame of a pane that holds these views.
  const frame = (...views) => {
    const root = k.frame(() => element('div').children(views));
    k.paint(entities(root), entities);
    return root;
  };
  return { cx, k, frame, fire: () => timers.splice(0).forEach(run => run(cx)) };
}

class Row {
  constructor(props) {
    this.p = props;
  }

  render() {
    this.p.draws = (this.p.draws ?? 0) + 1;
    return element('div').id(`row-${this.p.id}`).child(`row ${this.p.id}`);
  }
}

test('a nested view is made outside a frame, describes itself in a frame that holds it, and again only when told', () => {
  const { cx, k, frame } = nestedKit();
  assert.throws(() => k.frame(() => cx.new(Row, {})), /cx\.new\(…\) is not allowed during the `render` phase/);
  assert.throws(() => k.frame(() => cx.notify()), /cx\.notify\(\) is not allowed during the `render` phase/);
  assert.throws(() => cx.new({}, {}), /takes a View class/);
  const props = { id: 'a' };
  const a = cx.new(Row, props);
  // Not before a frame holds it; its props are the very object it was given.
  assert.equal(props.draws, undefined);
  assert.deepEqual(texts(frame(a)), ['row a']);
  assert.equal(props.draws, 1);
  // The pane's own frames ask nothing of it.
  frame(a);
  frame(a);
  assert.equal(props.draws, 1);
  cx.notify(a);
  assert.equal(k.waiting(), true);
  frame(a);
  assert.equal(props.draws, 2);
  assert.equal(k.waiting(), false);
  a.set_props(props);
  frame(a);
  assert.equal(props.draws, 3);
  assert.throws(() => k.frame(() => cx.notify(a)), /not allowed during the `render` phase/);
  assert.throws(() => cx.notify({}), /takes an Entity/);
});

test('what is made in a nested view\'s own call belongs to it: released with it, and a released view fails the frame', () => {
  const { cx, k, frame, fire } = nestedKit();
  let own = null; // the context a timer of the pane hands its callback
  cx.timer.after(0, timer => {
    own = timer;
  });
  fire();
  const a = cx.new(Row, { id: 'a' });
  const kept = own.new(Row, { id: 'kept' });
  let b = null;
  let c = null;
  // A click in `a`: what is made there is a's, with the pane's own context too.
  k.run(a, () => {
    b = cx.new(Row, { id: 'b' });
    c = own.new(Row, { id: 'c' });
  });
  frame(a, b, c, kept);
  assert.equal(a.release(), true);
  assert.equal(a.release(), false);
  assert.deepEqual([...k.made], [kept]);
  assert.throws(() => frame(kept, b), /this Entity has been released and can no longer be mounted/);
  assert.throws(() => cx.notify(c), /released/);
  assert.throws(() => c.set_props({}), /released/);
  assert.throws(() => frame(kept, kept), /once in a frame/);
  frame(kept);
});

test('notify() in a nested view\'s call draws that view; with the context of a timer of the pane, the pane', () => {
  const { cx, k, frame, fire } = nestedKit();
  let own = null;
  cx.timer.after(0, timer => {
    own = timer;
  });
  fire();
  const props = { id: 'a' };
  const a = cx.new(Row, props);
  frame(a);
  const drawn = cx.drawn;
  k.run(a, () => cx.notify());
  assert.equal(cx.drawn, drawn, 'the pane was not asked for a frame');
  frame(a);
  assert.equal(props.draws, 2);
  k.run(a, () => own.notify());
  assert.equal(cx.drawn, drawn + 1);
  assert.equal(k.waiting(), false);
  // A timer started in the view's call is the view's: its notify draws the view, and it
  // does not fire once the view is released.
  let fired = 0;
  k.run(a, () =>
    own.timer.after(0, timer => {
      fired += 1;
      timer.notify();
    })
  );
  fire();
  assert.equal(fired, 1);
  assert.equal(cx.drawn, drawn + 1);
  assert.equal(stateOf(a).dirty, true);
  k.run(a, () => cx.timer.after(0, () => (fired += 1)));
  a.release();
  fire();
  assert.equal(fired, 1);
});

test('an entity has set_props and release, and nothing else', () => {
  const { cx } = nestedKit();
  const a = cx.new(Row, { id: 'a' });
  assert.throws(() => a.update({}), /an Entity has no \.update/);
  assert.throws(() => a.render, /an Entity has no \.render/);
  assert.equal(typeof a.set_props, 'function');
  assert.equal(typeof a.release, 'function');
});
