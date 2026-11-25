// A real pane (mod/main.js) run in node. The kit's stand-ins note what each frame draws;
// this plays the app's part around it: a frame after every notify, the layout and its
// sizes after each frame, a scroll area that is where the kit's would be, timers on a
// clock the test moves. What a test reads is what a person would see: which buttons are
// there, which row is first on screen, whether the end is in view.
//
// Nested views are the kit's as stubs/views.mjs has them: a view the pane's frame holds
// describes itself after the pane, when it was told to, and alone when only it was told.
// What a frame's calls are (`seen.calls`): the pane's, then those of each view it holds,
// each of these with the view as a third field.
import './stubs/register.mjs';

import { chain } from './stubs/chain.mjs';
import { net, own as ownSlot } from './stubs/ends.mjs';
import { field } from './stubs/pane.mjs';
import { heldIn, nest, stateOf } from './stubs/views.mjs';

const kit = (globalThis.__kit ??= { calls: [] });
const { default: MyClaude } = await import('../mod/main.js');
const { createState } = await import('../mod/store.js');
// (Each pane a slot of its own, closed with its test: stubs/ends.mjs.)
await net();

let clock = 1_700_000_000_000;
Date.now = () => clock; // each test file is a process of its own

const BOX_Y = 121; // where the view's box is in the window
const WIDTH = 800;
export const LONG = 600;
export const SHORT = 10;
const WHOLE_MS = 70; // how long the short pass lasts
const GREETING = 200; // px of the greeting of a pane with nothing said (a claim: not 16)
const STILL = 200; // timers run at one moment before `due` gives up (the suite's most: 14)

// The kit's scroll area, as a probe in the sandbox showed it to be:
// - it keeps its offset from the content's top when the content changes, and only pulls
//   the view back inside the content;
// - sent to a child, it moves by the least that brings the child into view, after the
//   layout of the frame that asked;
// - a wheel event names fewer px than the area then scrolls (63 for 78);
// - a pointer event over it carries the content's box in the window, so its `y` moves
//   with the scroll; the box around the area hears the same event with its own bounds.
//   The boxes are those of the last paint: a second wheel event before the next paint
//   still shows the view where it was before the first;
// - a child with an id of its own says its height when that changed, and nothing when it
//   only moved up or down the list or came back as tall as it was;
// - a drag of the scrollbar says nothing until the button is let go: a press outside the
//   children (`on_mouse_down_out`), then `on_mouse_up` with the new bounds;
// - long text (a row of LONG px and more, here) is laid out SHORT px tall for one pass
//   when the rows around it change, and whole a moment later; the view is pulled back
//   inside the short content and left there (`collapse` in `drive` turns this on).
export class Area {
  constructor(viewH, scale = 78 / 63) {
    this.viewH = viewH;
    this.scale = scale;
    this.heights = [];
    this.top = 0;
    this.shown = 0; // `top` when the area was last painted
  }

  paint() {
    this.shown = this.top;
  }

  get total() {
    return this.heights.reduce((all, h) => all + h, 0);
  }

  get most() {
    return Math.max(0, this.total - this.viewH);
  }

  clamp() {
    this.top = Math.min(this.most, Math.max(0, this.top));
  }

  topOf(child) {
    let y = 0;
    for (let i = 0; i < child; i += 1) y += this.heights[i] ?? 0;
    return y;
  }

  layout(heights, sent = []) {
    this.heights = heights;
    for (const child of sent) {
      const y = this.topOf(child);
      const bottom = y + (heights[child] ?? 0);
      if (y < this.top) this.top = y;
      else if (bottom > this.top + this.viewH) this.top = bottom - this.viewH;
    }
    this.clamp();
  }

  wheel(dy) {
    this.top -= dy * this.scale;
    this.clamp();
  }

  // What a pointer event says to the area and to the box around it.
  bounds() {
    return {
      content: { x: 0, y: BOX_Y - this.shown, width: WIDTH, height: this.total },
      box: { x: 0, y: BOX_Y, width: WIDTH, height: this.viewH },
    };
  }
}

// Rows of a made-up conversation: a message of the person every `every` rows, answers
// between. `words[i]` replaces what row i says; `tag` keeps the ids of a second batch apart.
export function conversation(n, { every = 10, words = {}, tag = '' } = {}) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const text = words[i] ?? (i % every ? `answer ${i}` : `question ${i}`);
    rows.push(
      i % every
        ? { id: `a${tag}${i}`, kind: 'text', rev: 1, text }
        : {
            id: `u${tag}${i}`,
            kind: 'user',
            rev: 1,
            uuid: `uuid-${tag}${i}`,
            text,
          }
    );
  }
  return rows;
}

// `rowH`: how tall every row is; `d.heights` names the ones that differ, by row id.
// `scale`: px the area scrolls per px a wheel event names. `collapse`: long rows have
// their short pass.
export function drive(
  rows,
  { viewH = 500, rowH = 100, scale, collapse = false, strict = false } = {}
) {
  const timers = [];
  const sent = []; // the children the kit was asked to bring into sight, in order
  const heights = new Map();
  const area = new Area(viewH, scale);
  let dirty = false;
  const cx = {
    focus_handle: () => chain(),
    bind_keys() {},
    spawn() {},
    stop_propagation() {},
    write_to_clipboard(text) {
      cx.clipboard = text;
    },
    notify() {
      dirty = true;
    },
    timer: {
      every() {},
      after(ms, f) {
        timers.push({ due: clock + ms, f });
      },
    },
  };
  let repaint = false; // a nested view was told to draw again
  const nested = nest(cx);
  // `strict`: a view is told to draw again only from a timer's call, as a pane opened
  // fresh has it for the task that reads the log.
  nested.fromTimersOnly = strict;
  nested.woke = () => {
    repaint = true;
  };
  const v = new MyClaude();
  v.init({}, cx);
  v.start({ slot: ownSlot(null, 'scroll-test'), fixture: 'none' }, cx);
  // What the app's text fields are to the box and to the find bar: something that holds
  // the words (the kit's own would give back an element where the code wants a string).
  v.composer.input = field();
  v.findInput = field();
  const state = createState();
  state.items.push(...rows);
  v.session.state = state;
  v.session.link = 'live';
  const key = v.key;
  const tall = Math.max(120, Math.round(viewH));
  let seen = null;
  let asked = []; // where the kit was sent since the last layout
  let shape = ''; // the view's box has said its size
  let drawnRows = ''; // which rows the last frame drew
  let shortUntil = 0; // long rows are laid out short until then
  let say = null; // the last frame's size reports
  let own = 0; // how many of the last frame's calls are the pane's own
  let held = []; // the nested views the pane's last frame holds
  const sizeWas = new Map(); // the height each child last said, by its id

  // (A sheet over the conversation has a scroll area of its own, "Background work" its
  // list: where that is sent is not the conversation's. The sheet is described after
  // its veil is named.)
  const noteSent = calls => {
    for (const [name, args] of calls) {
      if (name === 'id' && args[0] === `${key}-veil`) break;
      if (name === 'scroll_to_item') {
        sent.push(args[0]);
        asked.push(args[0]);
      }
    }
  };

  // One frame, then the layout's part: the view goes where it was sent, and every child
  // says how tall it is when anything changed.
  function frame() {
    dirty = false;
    noteSent(kit.calls);
    kit.calls.length = 0;
    nested.frame(() => v.render(cx));
    const calls = kit.calls.slice();
    kit.calls.length = 0;
    noteSent(calls);
    own = calls.length;
    held = heldIn(calls);
    paint(calls);
    const idAt = id => calls.findIndex(([n, a]) => n === 'id' && a[0] === id);
    const after = (id, name) => {
      const from = idAt(id);
      if (from < 0) return null;
      for (let i = from + 1; i < calls.length; i += 1)
        if (calls[i][0] === name) return calls[i][1];
      return null;
    };
    const at = idAt(`${key}-scroll`);
    // The box's own size report is the last one before the scroll area is described; the
    // children's follow the area's handlers.
    let box = null;
    for (let i = at; i >= 0 && !box; i -= 1)
      if (calls[i][0] === 'on_size_change') box = calls[i][1][0];
    // Each child's size handler, and the id it was given just before (the first and the
    // last child have theirs from the start).
    // (With nothing said the first child is the greeting, which has no id: the kit
    // tells it by its place, and it is no 16 px. The room over the first row comes
    // with the first row, by its own id, and says its height then.)
    const greeting = v.pos.keys?.[0] === 'empty';
    const sizes = [];
    const ids = [];
    let i = at;
    while (calls[i][0] !== 'on_mouse_down') i += 1;
    let id = null;
    for (i += 1; ['id', 'on_size_change'].includes(calls[i][0]); i += 1) {
      if (calls[i][0] === 'id') id = calls[i][1][0];
      else {
        sizes.push(calls[i][1][0]);
        ids.push(
          id ??
            (sizes.length === 1
              ? `${key}-${greeting ? 'greeting' : 'top'}`
              : `${key}-end`)
        );
        id = null;
      }
    }
    // A child given the view's height for this frame: the kit was sent to it just before.
    // (Or that height less what the row is to stand under the top edge by: `stretchedH`.)
    let stretched = null;
    let stretchedH = tall;
    calls.forEach(([name, args], j) => {
      if (name !== 'h' || !(args[0] <= tall) || args[0] < tall / 2) return;
      if (calls[j + 1]?.[0] !== 'flex_none') return;
      if (calls[j + 2]?.[0] !== 'overflow_hidden') return;
      const to = calls
        .slice(Math.max(0, j - 3), j)
        .find(([n]) => n === 'scroll_to_item');
      if (!to) return;
      stretched = to[1][0];
      stretchedH = args[0];
    });
    const label = start => {
      const call = calls.find(
        ([n, a]) =>
          n === 'child' && typeof a[0] === 'string' && a[0].startsWith(start)
      );
      // (The number is grouped: "12,306". A frame its time cut short says none: the
      // line is there, and how many it stands for is not known.)
      if (!call) return 0;
      const said = /\(([\d,]+)/.exec(call[1][0]);
      return said ? Number(said[1].replaceAll(',', '')) : Infinity;
    };
    const end = after(`${key}-end`, 'h')[0];
    const names = v.pos.names ?? [];
    seen = {
      after,
      calls,
      own, // how many of them are the pane's own
      names,
      kids: sizes.length,
      last: sizes.length - 1, // the child that is the conversation's end
      stretched,
      latest: idAt(`${key}-latest`) >= 0,
      earlier: label('Show earlier'), // lines before the first one drawn, as the pane says
      later: label('Show later'), // lines after the last one drawn
      end, // the height of the room under the last row
    };
    // A row brought back with part of it above the edge: the child before it is that
    // much taller for the frame.
    const into = stretched === null ? 0 : (v.pos.into ?? 0);
    const tallOf = (n, short) => {
      const more = n === stretched - 1 ? Math.max(0, into) : 0;
      if (n === 0) return greeting ? GREETING : 16 + more;
      if (n === sizes.length - 1) return end;
      if (n === stretched) return stretchedH;
      const own = heights.get(names[n]) ?? rowH;
      return (short && names[n] != null && own >= LONG ? SHORT : own) + more;
    };
    const rowsNow = names.join(',');
    if (collapse && rowsNow !== drawnRows) {
      shortUntil = clock + WHOLE_MS;
      timers.push({ due: shortUntil, f: () => lay(false) });
    }
    drawnRows = rowsNow;
    say = { box, sizes, tallOf, ids };
    lay(clock < shortUntil);
  }

  // The views the pane's frame holds describe themselves, the ones that were told to;
  // what they drew stands after the pane's own calls.
  function paint(calls) {
    repaint = false;
    nested.paint(held);
    calls.length = own;
    for (const entity of nested.mounted)
      for (const [name, args] of stateOf(entity).calls)
        calls.push([name, args, entity]);
  }

  // A layout pass of what the last frame drew, long rows `short` or whole: the view goes
  // where it was sent, and every child says how tall it is when anything changed.
  function lay(short) {
    const laid = say.sizes.map((_, n) => say.tallOf(n, short));
    area.layout(laid, asked);
    asked = [];
    if (!shape) say.box({ width: WIDTH, height: viewH }, cx);
    shape = 'said';
    say.sizes.forEach((size, n) => {
      const id = say.ids[n];
      if (laid[n] === sizeWas.get(id)) return;
      sizeWas.set(id, laid[n]);
      size({ height: laid[n] }, cx);
    });
  }

  // Timers that are due now, each followed by its frames. A timer of no delay that every
  // frame sets again would keep this going for ever, and no time limit ends a loop that
  // never waits (the whole suite hung on one): past STILL timers run with the clock
  // standing still this throws, as `frames` does.
  function due(until) {
    let still = 0; // timers run since the clock last moved
    for (;;) {
      timers.sort((a, b) => a.due - b.due);
      if (!timers.length || timers[0].due > until) return;
      const next = timers.shift();
      still = next.due > clock ? 1 : still + 1;
      if (still > STILL)
        throw new Error('the pane never stops asking its clock: a timer of no delay is set again every time it runs');
      clock = Math.max(clock, next.due);
      next.f(cx);
      frames();
    }
  }

  // A frame of the pane when it asked for one; else only the nested views that were told
  // to draw again describe themselves.
  function frames() {
    for (let n = 0; (dirty || repaint) && n < 50; n += 1) {
      if (dirty) frame();
      else paint(seen.calls);
    }
    if (dirty || repaint)
      throw new Error('the pane never stops asking for frames');
  }

  // Frames until nothing asks for another; what was put off "until the layout is done"
  // (a timer of no delay) runs with them.
  function settle() {
    frames();
    due(clock);
    area.paint();
    return seen;
  }

  // A handler of the scroll area itself (`-scroll`) or of the box around it (`-view`): one
  // named between the element's id and where its children begin.
  function handler(id, name) {
    const calls = seen.calls;
    const from = calls.findIndex(([n, a]) => n === 'id' && a[0] === `${key}-${id}`);
    if (from < 0) return null;
    const stop = id === 'view' ? `${key}-scroll` : null;
    for (let i = from + 1; i < calls.length; i += 1) {
      const [n, a] = calls[i];
      if (n === 'children' || (n === 'id' && a[0] === stop)) return null;
      if (n === 'on_size_change' && id === 'scroll') return null;
      if (n === name) return a.at(-1);
    }
    return null;
  }

  // A pointer event over the scroll area: the area hears it, then the box around it.
  function point(name, e = {}) {
    const { content, box } = area.bounds();
    handler('scroll', name)?.({ ...e, bounds: content }, cx);
    handler('view', name)?.({ ...e, bounds: box }, cx);
  }

  const d = {
    v,
    cx,
    kit: nested,
    state,
    tall,
    area,
    heights,
    get seen() {
      return seen;
    },
    // The children the kit was sent to since this was last asked.
    sent: () => sent.splice(0),
    draw() {
      dirty = true;
      return settle();
    },
    // The clock moves on by `ms`; timers that come due run, each followed by its frames.
    run(ms) {
      const until = clock + ms;
      due(until);
      clock = until;
      area.paint();
      return seen;
    },
    // The wheel turns: the event says where the view was, then the area scrolls.
    wheel(dy) {
      point('on_scroll_wheel', { delta: { y: dy } });
      area.wheel(dy);
      return settle();
    },
    // Events that come before the app paints once: a number is a turn of the wheel,
    // 'move' a move of the mouse.
    burst(events) {
      for (const e of events) {
        if (e === 'move')
          point('on_mouse_move', { position: { x: 400, y: BOX_Y + 50 } });
        else {
          point('on_scroll_wheel', { delta: { y: e } });
          area.wheel(e);
        }
      }
      return settle();
    },
    // The same, by how far the area is to move: `px` up the content, or down when negative.
    scroll(px) {
      return d.wheel(px / area.scale);
    },
    // The mouse moves over the rows.
    move() {
      point('on_mouse_move', { position: { x: 400, y: BOX_Y + 50 } });
      return settle();
    },
    // The scrollbar's thumb is pressed, dragged until the view is `top` px down the
    // content, and let go. `grab` and `drop` are the two halves.
    grab() {
      // The pointer came over the rows to get there.
      point('on_mouse_move', { position: { x: WIDTH - 6, y: BOX_Y + viewH / 2 } });
      return d.press(WIDTH - 6, BOX_Y + viewH / 2);
    },
    // A press at a point that is not on a row (the scrollbar, the box to type in): every
    // child of the scroll area hears of a press outside it, the room under the end too.
    press(x = 400, y = BOX_Y + viewH + 40) {
      const out = seen.after(`${key}-end`, 'on_mouse_down_out');
      out?.at(-1)(
        {
          position: { x, y },
          bounds: {
            x: 0,
            y: BOX_Y - area.shown + area.total - seen.end,
            width: WIDTH,
            height: seen.end,
          },
        },
        cx
      );
      return settle();
    },
    // The thumb is let go with the view `top` px down; `outside`: below the scroll area,
    // where the pane hears nothing of it.
    drop(top, outside = false) {
      area.top = top;
      area.clamp();
      area.paint();
      if (!outside)
        point('on_mouse_up', { position: { x: WIDTH - 6, y: BOX_Y + 20 } });
      return settle();
    },
    drag(top) {
      d.grab();
      return d.drop(top);
    },
    click(name) {
      return d.clickOn(`${key}-${name}`);
    },
    // A click on the element with that id, whoever drew it: in a nested view, the click
    // is that view's own call.
    clickOn(id) {
      const calls = seen.calls;
      let at = calls.findIndex(([n, a]) => n === 'id' && a[0] === id);
      if (at >= 0) for (at += 1; at < calls.length && calls[at][0] !== 'on_click'; ) at += 1;
      if (at < 0 || at >= calls.length) throw new Error(`nothing to click: ${id}`);
      const [, args, owner] = calls[at];
      nested.run(owner, () => args[0]({}, cx));
      return settle();
    },
    // The nested views that are made and not released, and the ones the last frame holds.
    views: () => [...nested.made],
    mounted: () => nested.mounted,
    // A fold of row `id` is clicked, and the row is `height` px tall from then on.
    fold(id, height) {
      heights.set(id, height);
      v.userScrolled();
      drawnRows = ''; // a row changed shape: long text has its short pass
      return d.draw();
    },
    async command(command) {
      await v.command(command, cx);
      return d.draw();
    },
    // Rows arrive, as from the log.
    news(more) {
      state.items.push(...more);
      state.rev += 1;
      v.changed();
      return d.draw();
    },
    // The row that is first on screen, by its id.
    first() {
      return d.place()?.id ?? null;
    },
    // The same, with how many px of the row are above the view's edge.
    place() {
      let y = 0;
      for (let n = 0; n < area.heights.length; n += 1) {
        const top = y;
        y += area.heights[n];
        if (seen.names[n] != null && y > area.top + 1)
          return { id: seen.names[n], into: Math.max(0, Math.round(area.top - top)) };
      }
      return null;
    },
    // px from the view's bottom edge down to where following would put it: the room a
    // find or the keys keep under the end is not counted.
    away() {
      return area.total - (seen.end - 20) - area.viewH - area.top;
    },
    // Whether the conversation's end is in view.
    atEnd() {
      return d.away() < 4 && !seen.later;
    },
  };
  d.draw();
  return d;
}
