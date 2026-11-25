import { h_flex, v_flex } from 'gpui-base';
// Draws the transcript: one function per kind of row. Everything here only describes
// elements; what is open, what is cached and what a click does belong to the view (`v`).
import { div, image } from 'gpui-kit';

import { baseName, cost, duration, endTrimmed, grouped, oneLine, plural, tokens, unhidden } from './format.js';
import { highlight, languageOf, scanned, tokenColor } from './highlight.js';
import { figureRuns } from './markdown.js';
import { mermaidBlock } from './mermaid.js';
import {
  CAPS,
  LISTS,
  bashOutput,
  bodyParts,
  failureTitle,
  failureWords,
  headNotes,
  ids,
  inColumns,
  noticeLines,
  plainNotice,
  pagesFor,
  pagesOpen,
  partsFold,
  shownRange,
  shownSteps,
  stepsBack,
  textParts,
  textShows,
  thinkingShows,
  turnShows,
  userLines,
} from './rowparts.js';
import { MAX_ROWS } from './scroll.js';
import { openSheet } from './sheet.js';
import { errorHelp } from './states.js';
import { FAULT_LISTED, STOPPED_FOR_MESSAGE, drawSays, faultNoted, isBusy, looseChanges, notSent, plainWord, waiting } from './store.js';
import { AND_MORE, callKind, describe, diffOf, errorText, lineNumbers, plainCall, runCall, todoText } from './tools.js';
import { answerOf, quoteAction } from './quote.js';
import { earlierSteps } from './steps.js';
import { alpha, bubbleAction, fold, icon, noted, SIZE, textButton, prose, toPane } from './ui.js';
import { pastFor } from './verbs.js';
import { resetsIn } from './workflow.js';

// What a row derives from its data is kept until the row changes.
function cached(v, row, name, compute) {
  const key = `${row.id}|${name}`;
  const had = v.cache.get(key);
  if (had && had.rev === row.rev) return had.value;
  const value = compute();
  // Not for ever: past a few thousand entries the oldest go (a Map keeps the order they
  // were put in; a row drawn again puts its own back).
  if (v.cache.size > 4000) {
    let drop = 1000;
    for (const old of v.cache.keys()) {
      v.cache.delete(old);
      if ((drop -= 1) <= 0) break;
    }
  }
  v.cache.set(key, { rev: row.rev, value });
  return value;
}

// Whether a part of a row is unfolded: what the person chose, else its default.
const isOpen = (v, id, fallback) =>
  v.open.has(id) ? v.open.get(id) : fallback;

// Which lines of the block `id` show: `cap` of them folded, and a page more for each
// "show more" (the count is kept where the folds are; rowparts.js `pagesOpen` reads it),
// from line `start` up to but not `shown`: at most `window` at once (rowparts.js
// `shownRange`), so that no block, however far it is paged, costs a frame more than that.
// `back`: how many lines the page before brings back.
// `folds`: paged far enough, the block's first lines fold away: its lines are drawn a
// page to a box (`inPages`), and `room` px are kept over the first one drawn (`keepRoom`).
// Not where the lines scroll in a box of their own (`room: false`: a permission card):
// such a block is `apart` from the conversation, and paging it moves nothing there.
// The paging lines are `pagerTop` and `pager`: the transcript's rows and the cards page
// with these, in the same words. A block is put together from all of it in one place:
// `pagedBlock`.
// `cost`: what a line of the block takes of the row's budget (`afforded`).
// `bare`: the row has not paid for this block's frame: it gets no line, and `bare` comes
// back true when nothing else shows it (the paging line then stands for the block).
function paged(
  v,
  id,
  total,
  cap,
  { page = CAPS.page, window = CAPS.window, room: keeps = true, cost = CAPS.codeLine, bare = false } = {}
) {
  const name = ids.all(id);
  const more = { after: cap, page, window };
  const pages = pagesOpen(isOpen(v, name, false));
  const { start, end } = shownRange(more, pages);
  const whole = Math.min(total, end);
  let shown;
  if (!pages) shown = afforded(v, name, whole, cost, { bare });
  else {
    // What the person paged is held to the budget too (`afforded`): as many lines as
    // show folded are paid as any block's (`folded`), and the rest from the sum for what
    // was asked for.
    const first = Math.min(start, whole);
    const paid = afforded(v, name, Math.min(whole - first, cap), cost, { folded: true });
    shown = first + paid + afforded(v, name, whole - first - paid, cost, { asked: true });
  }
  const from = Math.min(start, shown);
  const back = from - Math.min(from, shownRange(more, pages - 1).start);
  const folds =
    keeps && total > 0 && shownRange(more, pagesFor(more, total - 1)).start > 0 ? more : null;
  const room = folds && from ? roomOver(v, name, pages) : 0;
  // (The first "show more" brings the lines the budget held back with its page: the
  // line that offers it counts them in.)
  return {
    pages,
    total,
    cap,
    page: page + whole - shown,
    shown,
    start: from,
    back,
    folds,
    room,
    apart: !keeps,
    bare: bare && !pages && shown === 0 && total > 0,
    // The budget, not the paging, is what holds the next lines back: paging on would
    // show no more of them here (`pager` says how they show, in the budget's words).
    held: pages > 0 && shown < whole ? v.budget.policy.held : null,
  };
}

// What one drawing may cost, in calls of the kit, all its blocks together: a row's
// (`rowOrError`), or what "Background work" shows of an agent (`agentBody`). It is the
// pane's `budget` while that is drawn. Two sums:
// - `own`, for what shows without being asked: a folded block shows the lines that are
//   still paid for, and its "show more" line says how many there are besides. (Each block
//   had its own cap and the row none: an answer with twenty fenced blocks, or an agent
//   whose last fifteen steps are edits, was drawn whole at every piece that arrived, at
//   twice what a frame can take.) What shows whatever is left is paid before any line
//   (`spend`): each block's frame and each step's own line, where their number is known;
//   the lines get the rest. (Counted in lines alone, those two rows still took 8,000
//   calls of the 6,000.);
// - `asked`, for what the person paged: it shows whatever the rest of the row took, as
//   far as this sum goes. The parts of a call they unfolded (`hand`) are paid from `own`
//   while that lasts, then from this. (Each such block showed all that was asked of it,
//   outside every count: two blocks paged in one row, or eight steps unfolded by hand,
//   were 19,000 calls.) A paged block that it holds back says so, in the policy's words
//   (`held`).
// `all`: what both may take together, where one drawing is not all there is to pay: the
// rows a frame of the pane draws itself share what that frame has (`recentRows`).
// A line is paid as a line of a dozen words (`take`), and what the lines of a block cost
// over that, by their pieces, is paid on top or not at all (`top`): the charge grows with
// a line's length, and a drawing costs what its budget says. `chars`: the characters
// the colourer is given (`colours`), and `shared`, where the rows of one frame share
// that too.
// A policy says how much, and what differs between a row and the sheet (`ROW`, `SHEET`):
//   own, asked  the two sums
//   finds       the block a find stands in shows as it would alone: what was found is in it
//   sure        of a block the person paged, the lines that show folded are paid whatever
//               is left: with the page from `asked`, one block alone is never held back
//   held        what a paged block says of the lines the budget holds back
//   whole       and what a thing that shows whole or not at all says then (`paysFor`)
//   steps       how an agent's steps are drawn
class Budget {
  constructor(policy, all = Infinity, shared = Infinity) {
    this.policy = policy;
    this.own = policy.own;
    this.asked = policy.asked;
    this.all = all;
    this.chars = CAPS.colourChars;
    this.shared = shared;
    this.read = 0; // characters the colourer was given
    this.hand = false; // what is drawn now is inside a call the person unfolded
    this.capped = false; // `all` held something back that the sums would have paid
  }

  // What was paid so far.
  get cost() {
    return this.policy.own - this.own + this.policy.asked - this.asked;
  }

  // Nothing left for what shows by itself: what a row would open by itself stays closed.
  get spent() {
    if (this.own > 0 && this.all <= 0) this.capped = true;
    return this.own <= 0 || this.all <= 0;
  }

  // Paid whatever is left.
  pay(cost) {
    this.own -= cost;
    this.all -= cost;
  }

  // As many of `want` lines at `cost` each as the sum `from` pays, paid. `free`: all of
  // them, whatever is left.
  take(from, want, cost, free = false) {
    const fits = left => Math.min(want, Math.max(0, Math.floor(left / cost)));
    const lines = free ? want : fits(Math.min(this[from], this.all));
    if (lines < fits(this[from])) this.capped = true;
    this[from] -= lines * cost;
    this.all -= lines * cost;
    return lines;
  }

  // How many of `want` lines at `cost` each show. `asked`: lines the person paged to.
  lines(want, cost, { asked = false, free = false } = {}) {
    const own = asked ? 0 : this.take('own', want, cost, free);
    return asked || this.hand ? own + this.take('asked', want - own, cost, free) : own;
  }

  // What the lines of a block cost over what they were paid as lines (`cost` calls: the
  // pieces of long lines), paid as one line of that cost is (`take`), all of it or none:
  // from the sum its lines came from, else from the other (`asked`: a block the person
  // paged), never past them. Nothing is free here: a block a find stands in shows its
  // lines, plain where this says no.
  top(cost, asked = false) {
    const sums = asked ? ['asked', 'own'] : this.hand ? ['own', 'asked'] : ['own'];
    return sums.some(from => this.take(from, 1, cost) === 1);
  }

  // Whether so many characters more go to the colourer in this drawing.
  colours(chars) {
    if (chars > this.chars) return false;
    if (chars > this.shared - this.read) {
      this.capped = true;
      return false;
    }
    this.chars -= chars;
    this.read += chars;
    return true;
  }
}

// How many of the `want` lines of the block `name` show, by the budget of what is being
// drawn (all of them where nothing is: a card, a sheet's own text). `bare`: the block's
// frame was not paid for, and neither is any line of it. `asked`: lines the person paged
// to; `folded`: the lines that show folded, of a block they paged.
function afforded(v, name, want, cost, { bare = false, asked = false, folded = false } = {}) {
  const budget = v.budget;
  if (!budget) return want;
  const found = budget.policy.finds && Boolean(v.find?.now?.pages?.[name]);
  const free = found || (folded && budget.policy.sure);
  const lines = bare && !found ? 0 : budget.lines(want, cost, { asked, free });
  // (The row's own view draws again when a find comes to the block or leaves it.)
  if (found || lines < want) noted(v, 'found', name, found);
  return lines;
}
const spend = (v, cost) => v.budget?.pay(cost);
const spent = v => Boolean(v.budget?.spent);

// What `codeLines` makes of the pieces of those lines, in calls of the kit: an element
// for each, and its colour. (An empty line: its one blank.)
function piecesCost(lines) {
  let calls = 0;
  for (const runs of lines) {
    if (!runs.length) calls += 2;
    else for (const run of runs) calls += run[1] ? CAPS.piece : CAPS.piece - 1;
  }
  return calls;
}

// A line of text as one plain piece.
const plainRun = line => (line ? [[line, null]] : []);

// The lines of a block's page as `codeLines` takes them: coloured (`colour()`: their
// runs) where the drawing pays for that, else plain (`plain()`: one piece a line, the
// whole text in its place, with the line's number and sign as ever). `chars`: how long
// the text is that the colourer would read; `over`: what a line's own charge pays of its
// pieces. Paid: the reading, where the language is read letter by letter (`colours`),
// and what the pieces cost over the lines' charge (`paysPieces`). (Where nothing is
// drawn to a budget all of it is paid, as in `afforded`: a row is always drawn to one,
// `rowOrError` and `agentBody`, and a card colours its own lines.)
function pageRuns(v, page, lang, chars, colour, plain) {
  if (v.budget?.colours(scanned(lang) ? chars : 0) === false) return plain();
  const lines = colour();
  return paysPieces(v, page, piecesCost(lines), CAPS.linePieces) ? lines : plain();
}

// Whether the drawing pays for the pieces of a page's lines, which cost `calls` in all:
// `over` of each line is in the line's own charge, the rest is paid here (`top`), up to
// what one block may cost so.
function paysPieces(v, page, calls, over) {
  const more = calls - (page.shown - page.start) * over;
  if (!(more > 0)) return true;
  if (more > CAPS.overLines) return false;
  return v.budget?.top(more, page.pages > 0) ?? true;
}

// Whether what is being drawn pays for one thing of `cost` calls that shows whole or not
// at all (a diagram), and it is paid then: from what shows by itself, or, `asked`, from
// what the person asked for. There the first thing paid is paid whatever it costs, under
// a policy that is `sure`: one thing asked for alone is never held back. Except in a
// frame of the pane that draws the row itself, which has no more than a frame's sum for
// all its rows (`all`): there it is cut short, and the row's own view draws it. (Yes
// where nothing is drawn to a budget.) `heldWhole`: what such a thing says when it was
// asked for and is not paid.
export function paysFor(v, cost, asked = false) {
  const budget = v.budget;
  if (!budget) return true;
  const free = asked && budget.policy.sure && budget.asked === budget.policy.asked;
  if (free && budget.all < cost) {
    budget.capped = true;
    return false;
  }
  return budget.lines(1, cost, { asked, free }) === 1;
}
export const heldWhole = v => v.budget?.policy.whole ?? '';
// What is left for what shows by itself (inside a call the person unfolded, with what is
// left of what they asked for).
export function leftFor(v) {
  const budget = v.budget;
  if (!budget) return Infinity;
  return Math.min(budget.own + (budget.hand ? Math.max(0, budget.asked) : 0), budget.all);
}

// The box a line of a block is drawn in: the lines that show folded are the first, each
// page after them the next.
const boxOf = (more, line) =>
  line < more.after ? 0 : 1 + Math.floor((line - more.after) / more.page);

// The lines drawn of a paged block (`els`, one for each), a page to a box. Each box says
// how tall the layout made it: that is kept (`v.tall`, for good: the kit says a size
// once, and again only when it changed) for when the box folds away.
function inPages(v, id, { folds, start }, els) {
  if (!folds) return els;
  const name = ids.all(id);
  const out = [];
  for (let from = 0; from < els.length; ) {
    const index = boxOf(folds, start + from);
    const upTo = folds.after + index * folds.page - start;
    const key = `${name}:page:${index}`;
    out.push(
      v_flex()
        .id(key)
        .w_full()
        .on_size_change(size => v.tall.set(key, size.height))
        .children(els.slice(from, upTo))
    );
    from = upTo;
  }
  return out;
}

// The room kept over a block's first line drawn, with that many pages open: [pages, px],
// where the folds are kept. A block opened that far by anything but its paging lines (a
// find) has none: nothing of it was on screen.
const roomOver = (v, name, pages) => {
  const kept = isOpen(v, `${name}:room`, null);
  return Array.isArray(kept) && kept[0] === pages ? kept[1] : 0;
};

// A block is paged to `to` pages by one of its paging lines. The lines that were drawn
// and fold away above by that leave their height as room: what is on screen stays where
// it is (it used to move up by as much as folded: a hundred lines). A page that comes
// back takes its own height out again.
function keepRoom(v, name, more, to) {
  const key = `${name}:room`;
  const pages = pagesOpen(isOpen(v, name, false));
  const from = shownRange(more, pages).start;
  const next = shownRange(more, to).start;
  if (!next) {
    v.open.delete(key);
    return;
  }
  const tall = index => {
    const px = v.tall.get(`${name}:page:${index}`);
    return typeof px === 'number' ? px : 0;
  };
  let px = from ? roomOver(v, name, pages) : 0;
  for (let i = boxOf(more, from); i < boxOf(more, next); i += 1) px += tall(i);
  for (let i = boxOf(more, next); i < boxOf(more, from); i += 1) px -= tall(i);
  v.open.set(key, [to, Math.max(0, px)]);
}

// While an answer is being written its newest part shows: its parts are paged on as they
// come, as "Show 50 more parts" would page them. (They sat behind that line: the words
// being written were not on screen.) Only while the view follows the conversation's end:
// the first parts fold away with it, and the person may be reading them. And not once
// the person paged the answer themselves (`:tail` keeps how far this paged it).
function tailOpen(v, more, total) {
  const name = more.id;
  const mark = `${name}:tail`;
  const kept = isOpen(v, name, false);
  if (!v.pos.following || (v.open.has(name) && kept !== isOpen(v, mark, null))) return;
  const to = pagesFor(more, total - 1);
  keepRoom(v, name, more, to);
  v.open.set(name, to);
  v.open.set(mark, to);
}

// The same for a whole tool call or thought: "everything open" (Ctrl+O) is their default
// while it is on.
const rowOpen = (v, id, fallback) => isOpen(v, id, v.allOpen ? true : fallback);

function toggle(v, id, fallback) {
  return (_e, cx) => fold(v, id, !isOpen(v, id, fallback), cx);
}

// -- text ---------------------------------------------------------------------------------------

function markdown(v, id, text, color) {
  return div()
    .w_full()
    .text_size(SIZE.text)
    .text_color(color ?? v.t.foreground)
    .when(Boolean(v.prose), el => el.font_family(v.prose))
    // A press on the kit's own text is where a selection that can be copied begins
    // (quote.js): said here, before the row's box and the pane hear the press.
    .on_mouse_down('left', () => v.quote.onText())
    .child(
      prose(v, id, text)
    );
}

// The width of the line number column: as wide as the longest number shown (a diff deep
// in a file has few lines and long numbers).
export function gutterWidth(numbers, start = 1) {
  const digits = numbers.reduce(
    (most, n) => Math.max(most, String(n ?? '').length),
    String(start).length
  );
  return digits * 8 + 12;
}

// Lines of code as coloured runs, in the code font. (A permission card draws what it asks
// about with this and `diffView`: what is approved looks as it will in the transcript.)
// A piece longer than the line breaks inside itself: every character of what a card asks
// about shows, and a row shows it the same way. (A row used to cut it at its edge.)
// `keep`: the lines stand in columns (rowparts.js `inColumns`) and are kept whole: the
// box around them scrolls sideways (`sideways`).
// `group`: what the lines are put in, given one element for each (`inPages`).
export function codeLines(
  v,
  lines,
  { numbers, start = 1, marks, tones, keep = false, group = null } = {}
) {
  const t = v.t;
  const width = numbers ? gutterWidth(numbers, start) : 0;
  const inGroups = group ?? (els => els);
  return v_flex()
    .when(!keep, el => el.w_full())
    .when(keep, el => el.flex_none().min_w_full())
    .font_family(v.font)
    .text_size(SIZE.code)
    .line_height("19px")
    .children(
      inGroups(lines.map((runs, index) => {
        const tone = tones?.[index] ?? null;
        let row = h_flex().w_full().min_h(19).items_start();
        if (tone === 'add') row = row.bg(alpha(t.ok, 0.13));
        else if (tone === 'del') row = row.bg(alpha(t.bad, 0.13));
        if (numbers)
          row = row.child(
            div()
              .w(width)
              .flex_none()
              .pr(8)
              .whitespace_nowrap()
              .text_color(t.dim)
              .text_size(SIZE.code - 1.5)
              .child(numbers[index] ?? '')
          );
        if (marks) {
          row = row.child(
            div()
              .w(14)
              .flex_none()
              .text_color(
                tone === 'add' ? t.ok : tone === 'del' ? t.bad : t.dim
              )
              .child(marks[index] ?? ' ')
          );
        }
        const body = keep ? h_flex().flex_none() : h_flex().flex_1().min_w(0).flex_wrap();
        if (!runs.length) return row.child(body.child(div().child(' ')));
        return row.child(
          body.children(
            runs.map(([text, kind]) => {
              const el = (keep ? div().whitespace_nowrap() : div().min_w(0)).child(
                text.replace(/\t/g, '  ')
              );
              return kind ? el.text_color(tokenColor(kind, t)) : el;
            })
          )
        );
      }))
    );
}

function copyButton(v, id, text) {
  const t = v.t;
  const tell = toPane(v);
  const done = noted(v, 'copied', id, v.copied === id);
  return h_flex()
    .id(id)
    .h(20)
    .px(6)
    .gap(4)
    .items_center()
    .rounded(4)
    .cursor_pointer()
    .text_size(SIZE.tiny)
    .text_color(done ? t.ok : t.dim)
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .on_click((_e, cx) => tell(cx, cx => v.copy(id, text, cx)))
    .child(icon(done ? 'check' : 'copy', 11))
    .child(div().child(done ? 'Copied' : 'Copy'));
}

// A fenced code block: language, copy, coloured lines.
// What scrolls sideways around lines that are kept whole (a table): `lines` is as wide
// as its longest line, and at least as the box, with room under it for the scrollbar.
const sideways = (id, lines) => h_flex().id(id).w_full().overflow_x_scrollbar().child(lines);

export function codeBlock(v, id, code, lang, { open, bare = false } = {}) {
  const t = v.t;
  const count = lineCount(code);
  return pagedBlock(
    v,
    id,
    count,
    CAPS.code,
    {
      // (A block whose frame the row could not pay for, `textRow`, is its paging line.)
      bare,
      plain: (from, to) => lineRange(code, from, to).split('\n'),
      box: () =>
        v_flex()
          .w_full()
          .my(4)
          .rounded(8)
          .border_1()
          .border_color(t.line)
          .bg(t.codeBg)
          .overflow_hidden(),
      head: () =>
        h_flex()
          .w_full()
          .h(26)
          .px(10)
          .items_center()
          .justify_between()
          .border_b(1)
          .border_color(t.line)
          .child(
            div()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .font_family(v.font)
              .child(lang || 'text')
          )
          .child(
            open
              ? div().text_size(SIZE.tiny).text_color(t.dim).child('writing…')
              : copyButton(v, `${id}:copy`, code)
          ),
    },
    (page, group) => {
      // Coloured as far as it is shown: a long block that is still being written changes
      // at every piece, and colouring 2,000 lines for the 40 on screen cost the frame.
      const shown =
        count > page.shown || page.start ? lineRange(code, page.start, page.shown) : code;
      const lines =
        page.shown > page.start
          ? pageRuns(
              v,
              page,
              lang,
              shown.length,
              () => cachedText(v, `${id}|lines`, shown, () => highlight(shown, lang)),
              () => cachedText(v, `${id}|plain`, shown, () => shown.split('\n').map(plainRun))
            )
          : [];
      // Without a language it may be a table: its columns are kept.
      const keep = !lang && cachedText(v, `${id}|columns`, code, () => inColumns(code));
      const drawn = codeLines(v, lines, { keep, group });
      return keep
        ? sideways(`${id}:wide`, div().flex_none().min_w_full().px(10).pt(8).pb(16).child(drawn))
        : div().w_full().px(10).py(8).child(drawn);
    }
  );
}

// Derived values keyed by the text itself, for blocks that are not rows.
function lineCount(text) {
  let n = 1;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n += 1;
  return n;
}

// The lines of a text from line `from` (0 is the first) up to but not line `to`.
function lineRange(text, from, to) {
  if (to <= from) return '';
  let start = 0;
  for (let i = 0; i < from; i += 1) {
    const at = text.indexOf('\n', start);
    if (at < 0) return '';
    start = at + 1;
  }
  let end = start - 1;
  for (let i = from; i < to; i += 1) {
    end = text.indexOf('\n', end + 1);
    if (end < 0) return text.slice(start);
  }
  return text.slice(start, end);
}

function cachedText(v, id, text, compute) {
  const had = v.cache.get(id);
  if (had && had.text === text) return had.value;
  const value = compute();
  v.cache.set(id, { text, value });
  return value;
}

// What a click on one of a block's paging lines does: so many pages open from then on.
// `folds`, `apart`: of `paged`. A block of the conversation changes shape under the
// person's hand, and the view stays on what it shows; a card's box is no part of the
// conversation, whose end goes on being followed.
const pagesTo = (v, name, to, folds = null, apart = false) => (_e, cx) => {
  if (folds) keepRoom(v, name, folds, pagesOpen(to));
  fold(v, name, to, cx, apart);
};

// Over a block whose first lines have folded away (it was paged past what is drawn at
// once): a line that brings the page before back. `warn`: what says that lines are not
// shown is in the warning colour (a card asks about those lines too).
function pagerTop(
  el,
  v,
  id,
  { pages, start, back, folds, room, apart },
  { warn = false, word = 'line', plain = null } = {}
) {
  if (!start) return el;
  const words = `${word}s`;
  const name = ids.all(id);
  // The room kept for what folded away (`keepRoom`), less this line's own height.
  const gap = room - 24;
  // In that room, the page before the lines drawn, as plain text, where the block can
  // say it (`plain`): those lines stood there until the click that paged on, right over
  // the line that was clicked, and the room was blank. They end at the room's lower
  // edge, each one line high, and the row pays for them as for plain lines.
  const from = gap > 0 && plain ? Math.max(0, start - Math.min(folds.page, CAPS.page)) : start;
  const before = from < start ? plain(from, start) : [];
  spend(v, before.length * CAPS.plainLine);
  const none = from ? `${words} 1–${grouped(from)}` : '';
  return el
    .when(gap > 0, el =>
      el.child(
        div()
          .id(`${name}:room`)
          .w_full()
          .h(gap)
          .flex_none()
          .px(10)
          .pt(5)
          .text_size(SIZE.tiny)
          .text_color(v.t.dim)
          .when(Boolean(none), el =>
            el.child(`${none[0].toUpperCase()}${none.slice(1)} are not shown.`)
          )
          .when(before.length > 0, el =>
            el
              .relative()
              .overflow_hidden()
              .child(
                v_flex()
                  .absolute()
                  .bottom(0)
                  .left(0)
                  .w_full()
                  .px(10)
                  .font_family(v.font)
                  .text_size(SIZE.code)
                  .line_height("19px")
                  .children(before.map(line => div().whitespace_nowrap().child(line || ' ')))
              )
          )
      )
    )
    .child(
      more(
        v,
        name,
        `Show ${plural(back, word)} before${none ? ` (${none} not shown)` : ''}`,
        true,
        {
          name: `${name}:before`,
          onClick: pagesTo(v, name, pages - 1, folds, apart),
          under: true,
          tone: warn ? v.t.warn : null,
        }
      )
    );
}

// Under a block longer than what shows of it: a line that shows a page more, a line that
// folds it back. Each has a name of its own: as one element with one name, the click on
// "more" under an open block folded it, and the lines past the first page were never seen.
function pager(
  el,
  v,
  id,
  { pages, total, cap, page, shown, folds, apart, held = null },
  word = 'line',
  { warn = false } = {}
) {
  const name = ids.all(id);
  const set = to => pagesTo(v, name, to, folds, apart);
  let out = el;
  if (total > shown && held) {
    // The budget draws so much and no more (`Budget`): its policy says where the rest is.
    out = out.child(
      div()
        .w_full()
        .h(24)
        .px(10)
        .flex()
        .items_center()
        .border_t(1)
        .border_color(v.t.line)
        .text_size(SIZE.tiny)
        .text_color(v.t.dim)
        .child(`${plural(total - shown, `more ${word}`)}${held}`)
    );
  } else if (total > shown) {
    const hidden = total - shown;
    const next = Math.min(page, hidden);
    const says = hidden > next ? ` (${grouped(hidden)} not shown)` : '';
    out = out.child(
      more(v, name, `Show ${plural(next, `more ${word}`)}${says}`, false, {
        onClick: set(pages + 1),
        tone: warn ? v.t.warn : null,
      })
    );
  }
  if (pages > 0 && total > cap)
    out = out.child(more(v, name, 'Show less', true, { name: `${name}:less`, onClick: set(false) }));
  return out;
}

// A block of lines that pages, put together here and nowhere else: its box, the line over
// the lines that brings the page before back (`pagerTop`), the lines a page to a box where
// the first ones fold away (`inPages`), the line under them (`pager`). (Each kind of block
// did this for itself, five times: one that leaves out the boxes or the line over them
// loses what they are for, the view staying put when a page folds away and lines that
// folded away being reachable again.)
//   opts: what `paged` takes, and
//     box    () => the element the block stands in; a tool's box without one
//     head   () => what stands in it over the lines (a fenced block's language and Copy)
//     foot   () => what stands under them, over the paging line, or null (a card's box
//            says that it scrolls); asked after the lines are drawn
//     warn   the paging lines in the warning colour (a card asks about those lines too)
//     word   what is paged, when it is not lines (a long answer's "part")
//     plain  (from, to) => those lines as plain text, one string each: a block that
//            draws a page at once shows the page before so, in the room it left
//   body(page, group): the lines from `page.start` up to but not `page.shown` (`page` is
//     what `paged` says) as one element; `group` puts the lines' own elements a page to
//     a box, and is what `codeLines` and `diffView` take by that name.
// A block whose frame the row could not pay for (`bare`) is only the line that shows it.
export function pagedBlock(v, id, total, cap, opts, body) {
  const { box = null, head = null, foot = null, warn = false, word = 'line', ...rest } = opts;
  const { plain = null, ...how } = rest;
  const page = paged(v, id, total, cap, how);
  if (page.bare) return pager(div().w_full(), v, id, page);
  const t = v.t;
  let el = box
    ? box()
    : v_flex().w_full().rounded(6).bg(t.codeBg).border_1().border_color(t.line).overflow_hidden();
  if (head) el = el.child(head());
  el = pagerTop(el, v, id, page, { warn, word, plain });
  // (With every line held back by the budget there is no body: it was the lines' own
  // box, an empty band with its padding, between the head and the line that shows them.)
  if (page.shown > page.start || !total) el = el.child(body(page, els => inPages(v, id, page, els)));
  const under = foot ? foot() : null;
  if (under) el = el.child(under);
  return pager(el, v, id, page, word, { warn });
}

// What a block works out for the lines that show (cut out of its text, coloured) is kept
// for as long as the same lines show: `kept` is what the block keeps anyway (for its row,
// or while its card is open), `compute(from, to)` makes it for the lines from `from` up to
// but not `to`.
export function sliceOf(kept, page, compute) {
  const range = `${page.start}-${page.shown}`;
  if (kept.n !== range) {
    kept.slice = compute(page.start, page.shown);
    kept.n = range;
  }
  return kept.slice;
}

// A list of items (a review's findings, the to-dos of a call, pictures, what a search
// found), paged as a block pages its lines and paid from the row's budget, an item at
// `how.cost` (rowparts.js `LISTS`). No more of them than show folded: all are drawn,
// paid whatever is left, with not a call more than the list itself. More: `pagedBlock`,
// its paging lines saying `how.word`.
//   list()            the element the items stand in
//   items(from, to)   the elements of the items from `from` up to but not `to`
//   boxes             the items stand one under the other: a page of them to a box, so
//                     the view stays put when a page folds away (`inPages`)
// (Each of these drew every item, outside every count: 135 findings, 317 to-dos or 247
// pictures were more than a row may cost, and 5,000 links paged to their end said 6,120
// calls for 14,404.)
function pagedList(v, id, count, how, list, items, { boxes = true, word = how.word } = {}) {
  if (count <= how.after) {
    spend(v, count * how.cost);
    return list().children(items(0, count));
  }
  return pagedBlock(
    v,
    id,
    count,
    how.after,
    { page: how.page, window: how.page, cost: how.cost, word, box: () => v_flex().w_full() },
    (page, group) => {
      const shown = items(page.start, page.shown);
      return list().children(boxes ? group(shown) : shown);
    }
  );
}

// `under`: the line stands over what it belongs to, and is ruled off below.
function more(
  v,
  id,
  label,
  opened,
  { name = `${id}:more`, onClick = null, under = false, tone = null } = {}
) {
  const t = v.t;
  return h_flex()
    .id(name)
    .w_full()
    .h(24)
    .px(10)
    .items_center()
    .gap(5)
    .cursor_pointer()
    .text_size(SIZE.tiny)
    .text_color(tone ?? t.muted)
    .when(under, el => el.border_b(1))
    .when(!under, el => el.border_t(1))
    .border_color(t.line)
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .on_click(onClick ?? toggle(v, id, opened ? true : false))
    .child(icon(opened ? 'chevron-up' : 'chevron-down', 11))
    .child(div().child(label));
}

// A text figure: its lines page as a fenced block's do, and are paid from the row's
// budget. (It was drawn whole, outside every count: a line of a few coloured runs is over
// twenty calls, a figure of 1,000 lines was 21,000.) A line of many runs costs more than
// its charge, as a line of code does (`paysPieces`): lines the row cannot pay so are
// drawn as their words, plain.
function figure(v, id, text, { bare = false } = {}) {
  const t = v.t;
  const tone = {
    accent: t.accent,
    warn: t.warn,
    ok: t.ok,
    note: t.info,
    dim: t.dim,
    strong: t.foreground,
  };
  const lines = cachedText(v, `${id}|figure`, text, () => text.split('\n'));
  // Each line's runs and its words, made once for a text, as far as it was shown.
  const made = cachedText(v, `${id}|runs`, text, () => []);
  const runsAt = i => {
    if (!made[i]) {
      const runs = figureRuns(lines[i]);
      made[i] = { runs, words: runs.map(([run]) => run).join('') };
    }
    return made[i];
  };
  return pagedBlock(
    v,
    id,
    lines.length,
    CAPS.code,
    {
      bare,
      cost: CAPS.figureLine,
      plain: (from, to) => lines.slice(from, to).map((_, i) => runsAt(from + i).words),
      box: () =>
        v_flex().w_full().my(4).rounded(8).border_1().border_color(t.line).bg(t.codeBg),
    },
    (page, group) => {
      const shown = [];
      let calls = 0;
      for (let i = page.start; i < page.shown; i += 1) {
        const line = runsAt(i);
        shown.push(line);
        for (const run of line.runs)
          calls += run[1] ? CAPS.piece + (run[1] === 'strong' ? 1 : 0) : CAPS.piece - 1;
      }
      // (Three calls of a line's charge are the line's own.)
      const coloured = paysPieces(v, page, calls, CAPS.figureLine - 3);
      return div()
        .w_full()
        .px(12)
        .py(10)
        .child(
          v_flex()
            .font_family(v.font)
            .text_size(SIZE.code)
            .line_height("18px")
            .children(
              group(
                shown.map(({ runs, words }) => {
                  if (!runs.length) return div().min_h(18).child(' ');
                  if (!coloured) return div().min_h(18).whitespace_nowrap().child(words || ' ');
                  return h_flex()
                    .min_h(18)
                    .children(
                      runs.map(([run, name]) => {
                        let el = div().whitespace_nowrap().child(run);
                        if (name) el = el.text_color(tone[name] ?? t.foreground);
                        if (name === 'strong') el = el.font_bold();
                        return el;
                      })
                    );
                })
              )
            )
        );
    }
  );
}

const ALERTS = {
  NOTE: ['info', 'info', 'Note'],
  TIP: ['bulb', 'ok', 'Tip'],
  IMPORTANT: ['message', 'magenta', 'Important'],
  WARNING: ['alert', 'warn', 'Warning'],
  CAUTION: ['alert', 'bad', 'Caution'],
};

function alert(v, id, level, text) {
  const t = v.t;
  const [glyph, tone, label] = ALERTS[level] ?? ALERTS.NOTE;
  const color = t[tone] ?? t.accent;
  return h_flex()
    .w_full()
    .my(4)
    .rounded(8)
    .bg(alpha(color, 0.08))
    .border_1()
    .border_color(alpha(color, 0.35))
    .overflow_hidden()
    .child(div().w(3).flex_none().h_full().bg(color))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .px(10)
        .py(8)
        .gap(3)
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .text_color(color)
            .text_size(SIZE.small)
            .font_semibold()
            .child(icon(glyph, 13))
            .child(div().child(label))
        )
        .child(markdown(v, id, text))
    );
}

// An assistant's text: prose through the native markdown view, the rest by hand.
function textRow(v, row) {
  const all = cached(v, row, 'segments', () => textParts(row, v.key));
  const t = v.t;
  let col = v_flex().id(`${v.key}-text-${row.id}`).w_full().gap(2);
  // While an answer is being written, what the row draws unasked goes to its newest parts
  // first, as an agent's goes to its newest steps (`rowsOf`): paid in the order they
  // stand, the first blocks of a long answer took all of it and the block being written
  // was the line that shows it. It stays so when the answer ends (the mark is kept where
  // the folds are): the blocks on screen then would fold for the first ones to open.
  const mark = `${ids.parts(v.key, row)}:newest`;
  if (row.streaming && !v.open.has(mark)) v.open.set(mark, true);
  const newest = isOpen(v, mark, false);
  const boxed = part => part.type === 'code' || part.type === 'mermaid' || part.type === 'figure';
  const drawn = parts => {
    // The frames of its boxed blocks (fenced code, diagrams, figures) come out of the
    // row's budget before any line of them, up to half of it: an answer with more blocks
    // than that pays for draws the others as the line that shows them. (150 blocks were
    // 20,000 calls: no frame takes that.)
    let framed = Math.floor(CAPS.row / 2 / CAPS.frame);
    spend(v, Math.min(framed, parts.filter(boxed).length) * CAPS.frame);
    const one = part => {
      const id = part.id;
      if (part.type === 'md') return markdown(v, id, part.text);
      if (part.type === 'code')
        return codeBlock(v, id, part.text, part.lang, {
          open: part.open && row.streaming,
          bare: (framed -= 1) < 0,
        });
      if (part.type === 'mermaid')
        return mermaidBlock(v, id, part.text, part.open && row.streaming, { bare: (framed -= 1) < 0 });
      if (part.type === 'figure') return figure(v, id, part.text, { bare: (framed -= 1) < 0 });
      return alert(v, id, part.level, part.text);
    };
    if (!newest) return parts.map(one);
    const els = new Array(parts.length);
    for (let i = parts.length - 1; i >= 0; i -= 1) els[i] = one(parts[i]);
    return els;
  };
  // An answer of more parts than show at once pages them as a block pages its lines
  // (`pagedBlock`): each part has a line of its own whatever the budget, and 165 blocks
  // were more calls than a frame takes. The row is the block's box; each part's own
  // line is paid from the row's budget here, its blocks' frames and lines as ever.
  const more = partsFold(v.key, row, all.length);
  if (more) {
    if (row.streaming) tailOpen(v, more, all.length);
    const box = col;
    col = pagedBlock(
      v,
      ids.parts(v.key, row),
      all.length,
      more.after,
      { box: () => box, page: more.page, window: more.window, cost: CAPS.part, word: 'part' },
      (page, group) => v_flex().w_full().gap(2).children(group(drawn(all.slice(page.start, page.shown))))
    );
  } else for (const el of drawn(all)) col = col.child(el);
  if (row.synthetic) {
    // Claude Code's own answer to a slash command: set apart from the model's words.
    return div().w_full().pl(10).border_l(2).border_color(t.line).child(col);
  }
  return col;
}

// -- the person's message -----------------------------------------------------------------------

// Whether a row of the person's is a command's line, drawn in the code's font: a "!"
// line that ran (`bash`), a command Claude Code carried out (`slash`), and "/name" of a
// command it has (a skill's, or one on its way that the log has not named yet; any "/"
// line while its list is not known). A message is none, whatever it begins with: one
// that began with "!" went as a message for the files with it or the paste it was, and
// "/tmp/x is broken" names no command. (Both were drawn as a shell line.)
function commandLine(v, row) {
  if (row.slash || row.bash) return true;
  const name = /^\/(\S+)/.exec(row.text ?? '')?.[1];
  if (!name) return false;
  // (Said to the row's own view: the list comes, and changes, with no word to the row. A
  // message "/tmp/x is broken" drawn before the pane's first list kept the code's font.)
  return noted(v, 'commands', name, commandKnown(v, name));
}

// Whether "/name" is taken for a command of Claude Code's: one it has, and any while its
// list is not known.
export function commandKnown(v, name) {
  const known = v.session?.state.commands ?? [];
  return !known.length || known.some(command => command.name === name);
}

export function userBubble(v, row, { pending, queued } = {}) {
  const t = v.t;
  const tell = toPane(v);
  // A long message (a pasted log, say) shows its head; the rest pages (`userPaged`).
  const allId = ids.userAll(v.key, row);
  const { every, long } = userLines(row, true);
  const mono = commandLine(v, row);
  const images = row.images ?? [];
  const note = pending
    ? 'Sending…'
    : queued
      ? 'Waiting'
      : notSent(row)
        ? 'Not sent'
        : null;
  const unsent = note === 'Not sent';
  return h_flex()
    .id(`${v.key}-user-${row.uuid ?? row.id}`)
    .w_full()
    .justify_end()
    .child(
      v_flex()
        .max_w('82%')
        .items_end()
        .gap(3)
        .when(images.length > 0, el =>
          el.child(
            thumbs(v, `${v.key}-pics-${row.id}`, images, index => `${row.id}-${index}`, () =>
              h_flex().gap(6).flex_wrap().justify_end()
            )
          )
        )
        .when(Boolean(row.files?.length), el =>
          el.child(
            h_flex()
              .gap(6)
              .flex_wrap()
              .justify_end()
              .children(
                row.files.map((file, index) =>
                  h_flex()
                    .id(`${v.key}-file-${row.id}-${index}`)
                    .h(22)
                    .px(8)
                    .gap(5)
                    .items_center()
                    .rounded(6)
                    .bg(t.user)
                    .text_size(SIZE.tiny)
                    .text_color(t.muted)
                    .child(icon('clip', 11))
                    .child(div().child(baseName(file)))
                )
              )
          )
        )
        .when(Boolean(row.text), el =>
          el.child(
            v_flex()
              .px(12)
              .py(8)
              .rounded(14)
              .bg(t.user)
              .border_1()
              .border_color(alpha(t.line, 0.6))
              .text_size(SIZE.text)
              .text_color(t.foreground)
              .when(Boolean(pending || queued), b => b.opacity(0.6))
              .when(mono, b => b.font_family(v.font).text_size(SIZE.code))
              .children(long ? [userPaged(v, allId, every)] : every.map(userLine))
          )
        )
        .when(Boolean(note), el =>
          el.child(
            div()
              .pr(4)
              .text_size(SIZE.tiny)
              // In the colour of what went wrong where Claude Code would not have it or
              // the send failed (main.js: `failed`); what a Stop took back, or Claude
              // Code's end, is said quietly.
              .text_color(row.delivery === 'refused' || row.failed ? t.bad : t.dim)
              .child(note)
          )
        )
        // Quiet until pointed at: copy the message, or go back to before it. One that
        // was not sent can be copied: its row may be the one place that has its words.
        .when((!note || unsent) && Boolean(row.uuid) && Boolean(row.text) && !row.bash, el =>
          el.child(
            h_flex()
              .pr(2)
              .gap(2)
              .child(
                bubbleAction(
                  v,
                  `${v.key}-ucopy-${row.id}`,
                  noted(v, 'copied', `u:${row.id}`, v.copied === `u:${row.id}`) ? 'check' : 'copy',
                  'Copy',
                  (_e, cx) => tell(cx, cx => v.copy(`u:${row.id}`, row.text, cx))
                )
              )
              .when(!unsent, a =>
                a.child(
                  quoteAction(v, `${v.key}-uquote-${row.id}`, 'Quote this message', () => row.text, tell)
                )
              )
              .when(!row.slash && !unsent, a =>
                a.child(
                  bubbleAction(
                    v,
                    `${v.key}-urewind-${row.id}`,
                    'undo',
                    'Go back to before this message',
                    (_e, cx) => tell(cx, cx => v.openRewind(cx, row))
                  )
                )
              )
          )
        )
    );
}

// A line of the person's message.
const userLine = line => div().min_h(19).child(line || ' ');

// A long message of the person: its head, and the rest a page at a time, as what a command
// printed pages (`pre`), held to the row's budget as any block. (Opened, it was drawn
// whole, outside every count: 5,000 short lines were 15,000 calls, the kit cut the row's
// view short, and the line that folds the message back was gone with the rest.)
function userPaged(v, id, every) {
  return pagedBlock(
    v,
    id,
    every.length,
    CAPS.userHead,
    { window: CAPS.windowPlain, cost: CAPS.plainLine, box: () => v_flex().w_full() },
    (page, group) =>
      v_flex().w_full().children(group(every.slice(page.start, page.shown).map(userLine)))
  );
}

// The pictures of one message or of one answer, side by side: paged past so many
// (`pagedList`; side by side, a page of them has no box of its own). `named`: a
// picture's name by its place.
const thumbs = (v, id, images, named, list) =>
  pagedList(
    v,
    id,
    images.length,
    LISTS.pictures,
    list,
    (from, to) => images.slice(from, to).map((img, at) => thumb(v, img, named(from + at))),
    { boxes: false }
  );

function thumb(v, img, id) {
  const t = v.t;
  const local = v.imagePath(img);
  const box = div()
    .id(`${v.key}-img-${id}`)
    .h(72)
    .min_w(72)
    .rounded(8)
    .overflow_hidden()
    .border_1()
    .border_color(t.line)
    .bg(t.codeBg);
  if (local) return box.child(image(local).h(72));
  return box
    .w(96)
    .flex()
    .items_center()
    .justify_center()
    .child(
      v_flex()
        .items_center()
        .gap(3)
        .text_color(t.dim)
        .text_size(SIZE.tiny)
        .child(icon('image', 18))
        .child(div().child('image'))
    );
}

// -- thinking -----------------------------------------------------------------------------------

function thinkingRow(v, row) {
  const t = v.t;
  const id = ids.thinking(v.key, row);
  const open = rowOpen(v, id, false);
  const live = row.streaming;
  const last = live
    ? oneLine(row.text.slice(-240).split('\n').filter(Boolean).pop() ?? '', 110)
    : '';
  const label = live
    ? 'Thinking'
    : row.redacted
      ? 'Thought (hidden)'
      : row.ms >= 1000
        ? `Thought for ${duration(row.ms)}`
        : 'Thought';
  const head = h_flex()
    .id(id)
    .h(24)
    .gap(6)
    .items_center()
    .cursor_pointer()
    .text_size(SIZE.small)
    .text_color(t.muted)
    .hover(s => s.text_color(t.foreground))
    .on_click(toggle(v, id, v.allOpen ? true : false))
    .child(icon('bulb', 13, live ? t.spark : t.dim))
    .child(
      live
        ? div()
            .italic()
            .child(label)
            .loop('opacity', { from: 0.45, to: 1, period: 1400 })
        : div().italic().child(label)
    )
    .when(Boolean(last) && !open, el =>
      el.child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .italic()
          .child(last)
      )
    )
    .child(icon(open ? 'chevron-down' : 'chevron-right', 11, t.dim));
  if (!open || !row.text) return v_flex().w_full().child(head);
  return v_flex()
    .w_full()
    .child(head)
    .child(
      div()
        .w_full()
        .ml(6)
        .pl(12)
        .py(2)
        .border_l(2)
        .border_color(t.line)
        .child(markdown(v, `${id}-md`, row.text, t.muted))
    );
}

// -- tools --------------------------------------------------------------------------------------

function statusGlyph(v, row, d) {
  const t = v.t;
  if (row.state === 'asking') return icon('shield', 14, t.blocked ?? t.warn);
  if (row.state === 'error') return icon('x', 14, t.bad);
  if (row.state === 'denied') return icon('x', 14, t.muted);
  if (row.state === 'interrupted') return icon('minus', 14, t.muted);
  if (row.state === 'done' && !d.running) return icon(d.icon, 14, t.muted);
  // (Not started yet: a call before it in the message still asks or runs.)
  if (waiting(row)) return icon('clock', 14, t.muted);
  // (A run that waits for the usage limit: Claude Code calls it paused, and a spinner
  // would turn over it.)
  if (d.waits) return icon('clock', 14, t.muted);

  return icon('spinner', 14, t.working ?? t.accent).spin(900);
}

export function toolRow(v, row, depth = 0) {
  const t = v.t;
  const tell = toPane(v);
  const d = cached(v, row, 'describe', () => describe(row, v.cwd, v.home));
  const id = ids.tool(v.key, row);
  const busy =
    row.state === 'running' ||
    row.state === 'pending' ||
    row.state === 'streaming';
  // A call that waits for the person is shown by its card over the box, not twice.
  // An agent among another's steps opens by itself (running, or with everything open)
  // only while the row has something left to draw its steps with: fifteen agents of
  // fifteen steps each were 32,000 calls. Closed that way, one click opens it.
  const paid = !(depth > 0 && d.body === 'agent' && spent(v));
  // A plain tool call of the conversation is one line until it is unfolded: what it
  // printed, changed or read shows at a click on that line, or with everything open
  // (Ctrl+O). (Each opened by itself where it had something to show: hundreds of calls
  // in a turn, most of them of no interest, and the words between them were screens
  // apart.) What failed keeps its one line of why under it. An agent's steps show as
  // they did, in its row and in "Background work": what the agent does is what its row
  // is opened for. Nor in the look "/tools open" chooses, the one before.
  const shows = d.open && (v.toolsOpen === true || depth > 0 || !plainCall(row));
  const autoOpen =
    paid && (v.allOpen || (row.state !== 'asking' && (shows || (d.body === 'agent' && busy))));
  const open = isOpen(v, id, autoOpen);
  const failed = row.state === 'error';
  const began = row.startedAt ?? row.at;
  const elapsed = row.elapsed
    ? duration(row.elapsed * 1000)
    : row.endedAt && began && row.endedAt - began > 2500
      ? duration(row.endedAt - began)
      : '';
  const stateNote =
    row.state === 'denied'
      ? 'denied'
      : row.state === 'interrupted'
        ? 'interrupted'
        : row.state === 'asking'
          ? 'needs you'
          : row.checking
            ? 'checking…'
            : waiting(row)
              ? 'waiting'
              : '';
  const head = h_flex()
    .id(id)
    .w_full()
    .min_h(26)
    .px(6)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .text_size(SIZE.small)
    .hover(s => s.bg(t.hover))
    .on_click(toggle(v, id, autoOpen))
    .child(statusGlyph(v, row, d))
    .child(
      div()
        .flex_none()
        .max_w(280)
        .truncate()
        .font_medium()
        .text_color(failed ? t.bad : t.foreground)
        .child(d.title)
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_color(t.muted)
        .when(d.mono, el => el.font_family(v.font).text_size(SIZE.code - 0.5))
        .child(d.detail ?? '')
    )
    .when(Boolean(d.stats), el =>
      el.child(
        h_flex()
          .flex_none()
          .gap(5)
          .font_family(v.font)
          .text_size(SIZE.tiny)
          .child(div().text_color(t.ok).child(`+${d.stats.added}`))
          .child(div().text_color(t.bad).child(`−${d.stats.removed}`))
          // (A patch the log has only in part: the counts are of what is left.)
          .when(Boolean(d.stats.more), el => el.child(div().text_color(t.dim).child(AND_MORE)))
      )
    )
    .when(Boolean(d.meta) && !d.stats, el =>
      el.child(
        div().flex_none().text_size(SIZE.tiny).text_color(t.dim).child(d.meta)
      )
    )
    .when(Boolean(stateNote), el =>
      el.child(
        div()
          .flex_none()
          .text_size(SIZE.tiny)
          .text_color(row.state === 'asking' ? (t.blocked ?? t.warn) : t.dim)
          .child(stateNote)
      )
    )
    .when(Boolean(elapsed), el =>
      el.child(
        div().flex_none().text_size(SIZE.tiny).text_color(t.dim).child(elapsed)
      )
    )
    .when(Boolean(d.path) && row.name !== 'NotebookEdit', el =>
      el.child(
        div()
          .id(`${id}-open-file`)
          .size(18)
          .flex()
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(4)
          .text_color(alpha(t.dim, 0.7))
          .hover(s => s.bg(t.selected).text_color(t.foreground))
          .tooltip('Show the file')
          .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            tell(cx, cx =>
              cx.spawn(async cx => v.openFile(cx, d.path, d.startLine ?? d.line ?? null))
            );
          })
          .child(icon('external', 11))
      )
    )
    // What Ctrl+B is in the terminal, for a command or agent that takes its time. A call
    // allowed on its card is "running"; one that needed no card stays "pending" until it
    // answers. Only while the turn that waits for it runs, and not for a call that was
    // not started: one that waits for its turn, one that is still being checked.
    .when(
      depth === 0 &&
        (row.state === 'running' || row.state === 'pending') &&
        !waiting(row) &&
        !row.checking &&
        Boolean(v.session?.state) &&
        !d.background &&
        (row.name === 'Bash' || d.body === 'agent') &&
        noted(v, 'busy', '', isBusy(v.session.state)) &&
        Boolean(began) &&
        noted(v, 'past', began + 4000, Date.now() > began + 4000),
      el =>
        el.child(
          textButton(`${id}-to-bg`, 'background', t, (_e, cx) =>
            tell(cx, cx => cx.spawn(async cx => v.toBackground(row.toolId, cx)))
          )
        )
    )
    .child(icon(open ? 'chevron-down' : 'chevron-right', 11, t.dim));
  let col = v_flex().w_full().child(head);
  // What a call says of itself under its line, folded or not (a workflow: what the run
  // used so far, and for how long it has run).
  if (d.under || d.since)
    col = col.child(
      div()
        .id(`${id}-under`)
        .ml(28)
        .mr(6)
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .truncate()
        .child(
          [d.under, d.until ? resets(v, d.until) : '', d.since ? clock(v, d.since) : '']
            .filter(Boolean)
            .join(' · ')
        )
    );
  if (failed && !open) {
    const message = oneLine(errorText(row), 220);
    if (message)
      col = col.child(
        div()
          .ml(28)
          .mr(6)
          .text_size(SIZE.tiny)
          .text_color(t.bad)
          .truncate()
          .child(message)
      );
  }
  const { said, refused } = headNotes(row);
  if (said) {
    col = col.child(
      div()
        .ml(28)
        .text_size(SIZE.tiny)
        .text_color(t.muted)
        .child(said)
    );
  }
  if (refused) {
    col = col.child(
      div()
        .ml(28)
        .mr(6)
        .text_size(SIZE.tiny)
        .text_color(t.muted)
        .child(refused)
    );
  }
  if (open) {
    const body = toolBody(v, row, d, id, depth);
    if (body) col = col.child(div().w_full().pl(28).pr(4).pb(4).child(body));
  }
  return col;
}

// Plain lines in the code font. An output can run to thousands of lines and is drawn at
// every frame: its lines are counted once for the row, and only the ones that show are cut
// out of it (splitting the whole text each frame cost more than drawing it).
// `columns`: it is what a command printed, and may be a table: then its lines are kept
// whole and scroll sideways. Anything else wraps at the edge.
function pre(v, row, id, text, { tone, limit = CAPS.output, columns = false } = {}) {
  const t = v.t;
  const whole = () => {
    const trimmed = endTrimmed(text);
    return {
      text: trimmed,
      count: lineCount(trimmed),
      keep: columns && inColumns(trimmed),
    };
  };
  const kept = row ? cached(v, row, `pre:${id}`, whole) : whole();
  return pagedBlock(
    v,
    id,
    kept.count,
    limit,
    { window: CAPS.windowPlain, cost: CAPS.plainLine },
    (page, group) => {
      const shown = sliceOf(kept, page, (from, to) =>
        to > from ? lineRange(kept.text, from, to).split('\n') : []
      );
      const lines = v_flex()
        .px(10)
        .py(6)
        .font_family(v.font)
        .text_size(SIZE.code - 0.5)
        .line_height("18px")
        .text_color(tone ?? t.muted)
        .children(
          group(
            shown.map(line =>
              div()
                .min_h(18)
                .child(line.replace(/\t/g, '  ') || ' ')
            )
          )
        );
      return kept.keep
        ? sideways(`${id}:wide`, lines.flex_none().min_w_full().whitespace_nowrap().pb(14))
        : lines.w_full();
    }
  );
}

// How long ago `since` was, as a clock that goes on by itself. A row's own view draws
// again when what its drawing read is no longer so (rowviews.js `stale`): this reads the
// moment its words are next others (a second on; a minute on once it counts hours). While
// a workflow runs the pane's clock asks the rows each second (main.js `countSeconds`): the
// row whose clock is due is drawn, and no other with it.
function clock(v, since) {
  const now = Date.now();
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const step = s < 3600 ? 1 : 60;
  const next = since + (Math.floor(s / step) + 1) * step * 1000;
  noted(v, 'past', next, now > next);
  return s ? duration(s * 1000) : '0s';
}

// How long until `until`, a clock that goes down by itself the same way: "resets in 2h
// 5m" (workflow.js `resetsIn`), drawn again each second in its last minute and a half
// and each half minute before that; nothing once the moment is past.
function resets(v, until) {
  const now = Date.now();
  const says = resetsIn(until, now);
  if (says) {
    const next = Math.min(until, now + (until - now < 90000 ? 1000 : 30000));
    noted(v, 'past', next, now > next);
  }
  return says;
}

// A workflow's phases, each with its agents (workflow.js `workflowGroups` says what each
// line says): a phase's name and how many of its agents are done; an agent's dot, its
// label and how it stands, then what is known of it and what it does or answered, a line
// each, cut at the pane's edge. One that runs counts its time. The word beside the dot and
// the reason under it are in the dot's colour (`tone`, the table's: a blocked agent had
// an amber dot beside a red "blocked"); how long a done one took stays dim.
// A click on an agent that began opens it in "Background work": what it was told, what
// it did step by step, how it ended (sheets.js `flowEntry`; `task`: the run's task, where
// the run's own id is known: the agent's file is found by both). An agent that waits has
// no file yet, and its lines no click.
function workflowBody(v, groups, id, task) {
  const t = v.t;
  // (Asked now, not in the click: the row may be drawn by a view of its own. ui.js `toPane`.)
  const tell = toPane(v);
  const opens = a =>
    task && a.agent
      ? (_e, cx) =>
          tell(cx, cx =>
            openSheet(
              v,
              'tasks',
              { show: ids.flowAgent(task, a.agent), agent: { task, agent: a.agent } },
              cx
            )
          )
      : null;
  const under = (text, color) =>
    div().w_full().pl(14).truncate().text_size(SIZE.tiny).text_color(color).child(text);
  const toned = a => t[a.tone] ?? t.dim;
  return v_flex()
    .w_full()
    .gap(6)
    .p(8)
    .rounded(6)
    .border_1()
    .border_color(t.line)
    .children(
      groups.map(group =>
        v_flex()
          .w_full()
          .gap(2)
          .child(
            h_flex()
              .w_full()
              .gap(8)
              .items_center()
              .text_size(SIZE.tiny)
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_color(t.muted)
                  .font_medium()
                  .child(group.title)
              )
              .child(div().flex_none().text_color(t.dim).child(group.says))
          )
          .children(
            group.agents.map(a =>
              v_flex()
                .id(`${id}-wf-${a.index}`)
                .w_full()
                .when(Boolean(opens(a)), el =>
                  el
                    .rounded(4)
                    .cursor_pointer()
                    .hover(s => s.bg(alpha(t.foreground, 0.05)))
                    .on_click(opens(a))
                )
                .child(
                  h_flex()
                    .w_full()
                    .min_h(22)
                    .gap(8)
                    .items_center()
                    .text_size(SIZE.small)
                    .child(
                      div()
                        .w(6)
                        .h(6)
                        .flex_none()
                        .rounded(3)
                        .bg(toned(a))
                    )
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .text_color(t.foreground)
                        .child(a.label)
                    )
                    .child(
                      div()
                        .flex_none()
                        .text_size(SIZE.tiny)
                        .text_color(a.state === 'done' ? t.dim : toned(a))
                        .child(a.since ? `${a.right} ${clock(v, a.since)}` : a.right)
                    )
                )
                .when(Boolean(a.facts), el => el.child(under(a.facts, t.dim)))
                .when(Boolean(a.what), el => el.child(under(a.what, a.bad ? toned(a) : t.muted)))
                .when(Boolean(a.result), el => el.child(under(`→ ${a.result}`, t.muted)))
            )
          )
          .when(Boolean(group.more), el => el.child(under(group.more, t.dim)))
      )
    );
}

// How a workflow ended, over what it returned: Claude Code's count of its agents, and why
// the run failed.
function outcomeBody(v, part) {
  const t = v.t;
  return v_flex()
    .id(part.id)
    .w_full()
    .gap(2)
    .child(div().text_size(SIZE.tiny).text_color(t.muted).font_medium().child('Result'))
    .when(Boolean(part.counts), el =>
      el.child(div().w_full().truncate().text_size(SIZE.tiny).text_color(t.dim).child(part.counts))
    )
    .when(Boolean(part.error), el =>
      el.child(div().text_size(SIZE.small).text_color(t.bad).child(part.error))
    );
}

// A workflow's script behind a line of its own, as an agent's prompt is: the code as a
// file that was read shows (`codeBody`), and under it what the call handed the script.
function scriptFold(v, row, part) {
  const t = v.t;
  const open = isOpen(v, part.id, false);
  return v_flex()
    .w_full()
    .child(
      h_flex()
        .id(part.id)
        .gap(5)
        .h(20)
        .items_center()
        .cursor_pointer()
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .hover(s => s.text_color(t.foreground))
        .on_click(toggle(v, part.id, false))
        .child(icon(open ? 'chevron-down' : 'chevron-right', 10))
        .child(div().child(part.code ? 'Script' : 'Arguments'))
        .when(Boolean(part.size), el => el.child(div().child(part.size)))
    )
    .when(open, p =>
      p.child(
        v_flex()
          .w_full()
          .pl(14)
          .gap(4)
          .when(Boolean(part.code), el =>
            el.child(
              codeBody(v, row, {
                id: part.codeId,
                code: part.code,
                path: part.path,
                startLine: 1,
                endLine: null,
              })
            )
          )
          .when(Boolean(part.args), el =>
            el.child(pre(v, row, part.argsId, part.args, { limit: CAPS.input }))
          )
      )
    );
}

// The lines of a diff as coloured runs: the code's own colours, a gap as "⋯", or in its
// own words where it has some (the line that says how much of a written file the log
// cut: tools.js `diffLines`).
export function diffRuns(shown, lang) {
  // (Read back by its place, so each line is given as one: a line break inside a line
  // would put the words of every line after it beside another line's number and sign.)
  const colored = highlight(shown.map(l => l.text.replace(/\n/g, ' ')).join('\n'), lang);
  return shown.map((l, i) =>
    l.type === 'gap' ? [[l.text || '⋯', 'comment']] : (colored[i] ?? [])
  );
}

// The mark of a row that goes on with the line of the row before (a card draws a line
// over a length as several rows: asks.js `cardRows`).
export const GOES_ON = '↪';

// Lines of a diff (`shown`, of `diffLines`, with their `runs`): the numbers the diff has,
// a mark and a tint on what is added and removed.
export function diffView(v, shown, runs, { group = null } = {}) {
  const numbers = shown.map(l =>
    l.type === 'gap' ? '' : String(l.new ?? l.old ?? '')
  );
  const marks = shown.map(l =>
    l.more ? GOES_ON : l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '
  );
  const tones = shown.map(l =>
    l.type === 'add' ? 'add' : l.type === 'del' ? 'del' : null
  );
  // (A gap has neither key: it is no numbered line.)
  const hasNumbers = shown.some(l => l.new != null || l.old != null);
  return codeLines(v, runs, {
    numbers: hasNumbers ? numbers : null,
    marks,
    tones,
    group,
  });
}

function diffBody(v, row, d, id) {
  // Its lines are made for the page that shows (tools.js `diffOf`), and kept with their
  // colours until the row or what shows changes. (All of them were made first: a patch
  // of 50,000 lines was 140 ms inside the frame, for the 28 that show.)
  const diff = cached(v, row, 'diff', () => diffOf(row));
  if (!diff.count) return null;
  const lang = languageOf(d.langPath ?? d.path);
  const kept = cached(v, row, 'diff-runs', () => ({}));
  // A line as plain text: its number, its sign, its words.
  const plain = l =>
    `${l.new ?? l.old ?? ''} ${l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '} ${l.text}`;
  return pagedBlock(
    v,
    id,
    diff.count,
    CAPS.diff,
    { cost: CAPS.diffLine, plain: (from, to) => diff.lines(from, to).map(plain) },
    (page, group) => {
      const part = sliceOf(kept, page, (from, to) => {
        const lines = diff.lines(from, to);
        return { lines, chars: lines.reduce((sum, l) => sum + l.text.length, 0), runs: null, plain: null };
      });
      const shown = part.lines;
      const runs = pageRuns(
        v,
        page,
        lang,
        part.chars,
        () => (part.runs ??= diffRuns(shown, lang)),
        () =>
          (part.plain ??= shown.map(l =>
            l.type === 'gap' ? [[l.text || '⋯', 'comment']] : plainRun(l.text.replace(/\n/g, ' '))
          ))
      );
      return div().w_full().py(4).child(diffView(v, shown, runs, { group }));
    }
  );
}

function todoList(v, todos, id, word) {
  const t = v.t;
  return pagedList(
    v,
    id,
    (todos ?? []).length,
    LISTS.todos,
    () => v_flex().w_full().gap(2),
    (from, to) =>
      todos.slice(from, to).map((todo, at) => {
        const index = from + at;
        const done = todo.status === 'completed';
        const active = todo.status === 'in_progress';
        return h_flex()
          .id(`${id}-todo-${index}`)
          .gap(8)
          .items_start()
          .min_h(22)
          .text_size(SIZE.small)
          .child(
            div()
              .pt(3)
              .child(
                icon(
                  done ? 'square-check' : active ? 'circle-dot' : 'square',
                  13,
                  done ? t.ok : active ? t.accent : t.dim
                )
              )
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(done ? t.dim : active ? t.foreground : t.muted)
              .when(active, el => el.font_medium())
              .child(todoText(todo))
          );
      }),
    { word }
  );
}

// A review's findings: where, what, and what goes wrong.
function findingList(v, findings, id) {
  const t = v.t;
  const tell = toPane(v);
  const tone = { fixed: t.ok, skipped: t.dim, no_change_needed: t.dim, CONFIRMED: t.warn };
  return pagedList(
    v,
    id,
    findings.length,
    LISTS.findings,
    () => v_flex().w_full().gap(8),
    (from, to) =>
      findings.slice(from, to).map((f, at) => {
        const index = from + at;
        return v_flex()
          .id(`${id}-finding-${index}`)
          .w_full()
          .gap(1)
          .child(
            h_flex()
              .w_full()
              .gap(8)
              .items_center()
              .text_size(SIZE.small)
              .child(
                div()
                  .id(`${id}-finding-${index}-file`)
                  .flex_none()
                  .max_w(320)
                  .truncate()
                  .font_family(v.font)
                  .text_size(SIZE.code - 0.5)
                  .text_color(t.accent)
                  .cursor_pointer()
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    if (f.file)
                      tell(cx, cx =>
                        cx.spawn(async cx => v.openFile(cx, f.file, Number(f.line) || null))
                      );
                  })
                  .child(f.where || 'somewhere')
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .font_medium()
                  .text_color(t.foreground)
                  .child(f.short || oneLine(f.summary, 120))
              )
              .child(
                div()
                  .flex_none()
                  .text_size(SIZE.tiny)
                  .text_color(tone[f.state] ?? t.dim)
                  .child(f.label)
              )
          )
          .when(Boolean(f.short && f.summary), el =>
            el.child(div().text_size(SIZE.small).text_color(t.muted).child(f.summary))
          )
          .when(Boolean(f.risk), el =>
            el.child(
              div()
                .text_size(SIZE.small)
                .text_color(t.dim)
                .child(f.risk)
            )
          );
      })
  );
}

// A file that was read: its lines, numbered from where the read began (and behind the
// log's cut of a long one, back from where it ended: tools.js `lineNumbers`).
function codeBody(v, row, part) {
  // Coloured as far as it shows (a file of 2,000 lines was coloured whole for the 40 on
  // screen, and a frame interrupted inside that kept nothing of it): kept until the row or
  // what shows changes. (Paged so far that its first lines fold away, it is coloured from
  // the first line drawn: a comment or string that began above may lose its colour.)
  const kept = cached(v, row, 'code', () => ({
    count: lineCount(part.code),
    number: lineNumbers(part.code, part.startLine, part.endLine),
  }));
  return pagedBlock(
    v,
    part.id,
    kept.count,
    CAPS.code,
    {
      cost: CAPS.numberedLine,
      plain: (from, to) =>
        lineRange(part.code, from, to)
          .split('\n')
          .map((line, i) => `${kept.number(from + i) ?? ''}  ${line}`),
    },
    (page, group) => {
      const lang = languageOf(part.path);
      const slice = sliceOf(kept, page, (from, to) => ({
        text: to > from ? lineRange(part.code, from, to) : null,
        runs: null,
        plain: null,
      }));
      const shown =
        slice.text === null
          ? []
          : pageRuns(
              v,
              page,
              lang,
              slice.text.length,
              () => (slice.runs ??= highlight(slice.text, lang)),
              () => (slice.plain ??= slice.text.split('\n').map(plainRun))
            );
      return div()
        .w_full()
        .py(6)
        .pl(4)
        .child(
          codeLines(v, shown, {
            numbers: shown.map((_, i) => String(kept.number(page.start + i) ?? '')),
            group,
          })
        );
    }
  );
}

// What a search found, and under it what the search itself answered: a list of items
// as any (`pagedList`). (It only grew, none of its rows ever folding away above, and a
// result was charged 12 calls for its 28: paged to the last of 5,000 links the row drew
// 14,404 calls and said 6,120.)
function linksBody(v, part) {
  const t = v.t;
  const tell = toPane(v);
  const id = part.id;
  // (In a box of their own, whether they page or not: what the search answered stands
  // under it.)
  return v_flex()
    .w_full()
    .gap(2)
    .child(
      pagedList(
        v,
        id,
        part.count,
        LISTS.links,
        () => v_flex().w_full().gap(2),
        (from, to) =>
          part.links.slice(from, to).map((link, at) => {
            const index = from + at;
            return h_flex()
              .id(`${id}-link-${index}`)
              .gap(8)
              .min_h(22)
              .items_center()
              .cursor_pointer()
              .text_size(SIZE.small)
              .hover(s => s.text_color(t.accent))
              .on_click((_e, cx) => tell(cx, cx => v.openLink(link.url, cx)))
              .child(icon('external', 11, t.dim))
              .child(
                div()
                  .flex_none()
                  .max_w(420)
                  .truncate()
                  .text_color(t.foreground)
                  // (A result's name and address are text from the network: a character that
                  // does not show, or turns the ones after it around, is written out.)
                  .child(unhidden(link.title))
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_color(t.dim)
                  .text_size(SIZE.tiny)
                  .child(unhidden(link.url))
              );
          })
      )
    )
    .when(Boolean(part.said), el =>
      el.child(
        div()
          .w_full()
          .mt(4)
          .px(10)
          .py(6)
          .rounded(6)
          .bg(t.codeBg)
          .border_1()
          .border_color(t.line)
          .child(markdown(v, part.saidId, part.said, t.muted))
      )
    );
}

function questionBody(v, part) {
  const t = v.t;
  return v_flex()
    .w_full()
    .gap(6)
    .children(
      part.questions.map((q, index) =>
        v_flex()
          .id(`${part.id}-q-${index}`)
          .gap(2)
          .child(
            div()
              .text_size(SIZE.small)
              .text_color(t.muted)
              .child(q.question)
          )
          .child(
            div()
              .text_size(SIZE.small)
              .font_medium()
              .text_color(q.answer ? t.foreground : t.dim)
              .child(
                q.answer
                  ? `→ ${q.answer}`
                  : part.answered
                    ? '(no answer)'
                    : 'waiting for your answer…'
              )
          )
      )
    );
}

// An agent's prompt, behind one line.
function promptFold(v, part, id) {
  const t = v.t;
  const open = isOpen(v, part.id, false);
  return v_flex()
    .w_full()
    .child(
      h_flex()
        .id(part.id)
        .gap(5)
        .h(20)
        .items_center()
        .cursor_pointer()
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .hover(s => s.text_color(t.foreground))
        .on_click(toggle(v, part.id, false))
        .child(icon(open ? 'chevron-down' : 'chevron-right', 10))
        .child(div().child('Prompt'))
    )
    .when(open, p =>
      p.child(
        div()
          .pl(14)
          .child(markdown(v, `${id}-prompt-md`, part.text, t.muted))
      )
    );
}

// An agent's steps: the last ones, with the earlier ones behind one line. An agent with a
// hundred steps is open while it works and drawn again at every piece of its output.
const stepsBody = (v, part, depth) => (v.budget?.policy ?? ROW).steps(v, part, depth);

function stepsLast(v, part, depth) {
  const every = part.rows;
  const showAll = isOpen(v, part.id, false);
  const steps = shownSteps(every, showAll);
  // Each call among them has its own line, and the frame of what it shows, whatever is
  // left for that frame's lines: paid first, for all of them.
  spend(v, steps.filter(step => step.kind === 'tool').length * (CAPS.head + CAPS.frame));
  return v_flex()
    .w_full()
    .pl(10)
    .border_l(2)
    .border_color(v.t.line)
    .gap(2)
    .when(every.length > CAPS.steps, el =>
      el.child(
        more(
          v,
          part.id,
          showAll ? 'Show only the last steps' : plural(every.length - CAPS.steps, 'earlier step'),
          showAll
        )
      )
    )
    .children(rowsOf(v, steps, depth + 1));
}

// The same in "Background work", which is drawn with every frame of the pane: never all
// the steps of a long agent, but the last ones and a page of the earlier ones at a time
// (rowparts.js `stepsBack`).
// Paged here by hand and not as a `pagedBlock`, which is another thing: a block of lines
// stands on its first line and pages down from it (so many lines folded, "more" under
// them, the first ones folding away above), and what it shows of them is paid line by
// line from the budget. Steps stand on their newest and page up from it (the last ones,
// "earlier" over them, the newest folding away below), they move on as steps come while
// the agent runs (unless held, `holdSteps`), and each is a row that pays for itself.
// The two share the arithmetic (rowparts.js `shownRange`, `pagesFor`), not the drawing: a
// `pagedBlock` that also did this would be both, with a flag.
function stepsPaged(v, part, depth) {
  const every = part.rows;
  const name = ids.stepsBack(part.id);
  // What was read of the agent's steps before the log's own stands before them in
  // `every`, and over the first step is the line that reads the ones before (steps.js);
  // null for an agent nothing is read of (one among another's steps).
  const read = earlierSteps(v, part.id);
  // While the person reads further up, the steps count as many as there were then
  // (`holdSteps`): what came since is behind the line for the later ones, and the steps
  // being read do not move on under the eye. A click on that line lets go of it.
  const hold = `${name}:held`;
  const held = isOpen(v, hold, null);
  // (Held by the number of the log's own steps: what was read stands before them.)
  const count =
    typeof held === 'number' ? Math.min(held + (read?.count ?? 0), every.length) : every.length;
  const { pages, from, to } = stepsBack(count, isOpen(v, name, 0));
  const turn = by => (_e, cx) => {
    if (by < 0 && !pages) v.open.delete(hold);
    fold(v, name, Math.max(0, pages + by), cx);
  };
  const earlier = Math.min(CAPS.steps, from);
  return v_flex()
    .w_full()
    .pl(10)
    .border_l(2)
    .border_color(v.t.line)
    .gap(2)
    .when(from > 0, el =>
      el.child(
        more(
          v,
          name,
          `Show ${plural(earlier, 'earlier step')}${from > earlier ? ` (${grouped(from)} not shown)` : ''}`,
          true,
          { name: `${name}:earlier`, onClick: turn(1), under: true }
        )
      )
    )
    .when(from === 0 && Boolean(read), el =>
      el.child(
        read.ask
          ? more(v, name, read.says, true, { name: `${name}:read`, onClick: read.ask, under: true })
          : div()
              .id(`${name}:read`)
              .w_full()
              .min_h(24)
              .px(10)
              .py(4)
              .border_b(1)
              .border_color(v.t.line)
              .text_size(SIZE.tiny)
              .text_color(v.t.dim)
              .child(read.says)
      )
    )
    .children(rowsOf(v, every.slice(from, to), depth + 1))
    .when(to < every.length, el =>
      el.child(
        more(v, name, `Show ${plural(every.length - to, 'later step')}`, false, {
          name: `${name}:later`,
          onClick: turn(-1),
        })
      )
    )
    .when(pages > 0, el =>
      el.child(
        more(v, name, 'Show only the last steps', true, {
          name: `${name}:last`,
          onClick: (_e, cx) => fold(v, name, 0, cx),
        })
      )
    );
}

// How each kind of part is drawn; rowparts.js says which parts a call's body has.
const DRAW = {
  pre: (v, row, _d, part) =>
    pre(v, row, part.id, part.text, {
      tone: v.t[part.tone],
      limit: part.cap,
      columns: part.name === 'output',
    }),
  note: (v, _row, _d, part) =>
    div().text_size(SIZE.tiny).text_color(v.t.dim).child(part.text),
  background: (v, _row, _d, part) => {
    // (Asked now, not in the click: by then no row is being drawn, and the sheet would
    // be opened by the row's own view, which draws the row and not the pane.)
    const tell = toPane(v);
    return h_flex()
      .gap(8)
      .items_center()
      .text_size(SIZE.tiny)
      .text_color(v.t.dim)
      .child(
        div().child(
          part.running
            ? 'Runs in the background.'
            : 'Ran in the background.'
        )
      )
      .child(
        textButton(part.id, 'Output', v.t, (_e, cx) =>
          tell(cx, cx => v.openTasks(cx, part.taskId))
        )
      );
  },
  diff: (v, row, d, part) => diffBody(v, row, d, part.id),
  code: (v, row, _d, part) => codeBody(v, row, part),
  workflow: (v, _row, _d, part) => workflowBody(v, part.groups, part.id, part.task),
  outcome: (v, _row, _d, part) => outcomeBody(v, part),
  script: (v, row, _d, part) => scriptFold(v, row, part),
  links: (v, _row, _d, part) => linksBody(v, part),
  findings: (v, _row, _d, part) => findingList(v, part.findings, part.id),
  todos: (v, _row, _d, part) => todoList(v, part.todos, part.id, part.word),
  question: (v, _row, _d, part) => questionBody(v, part),
  // Markdown in a box: a plan to approve stands out, what a tool answered does not.
  box: (v, _row, _d, part) =>
    part.look === 'plan'
      ? div()
          .w_full()
          .px(12)
          .py(8)
          .rounded(8)
          .border_1()
          .border_color(alpha(v.t.accent, 0.4))
          .bg(alpha(v.t.accent, 0.05))
          .child(markdown(v, part.id, part.text))
      : div()
          .w_full()
          .px(10)
          .py(6)
          .rounded(6)
          .bg(v.t.codeBg)
          .border_1()
          .border_color(v.t.line)
          .child(markdown(v, part.id, part.text, v.t.muted)),
  prompt: (v, _row, _d, part, id) => promptFold(v, part, id),
  steps: (v, _row, _d, part, _id, depth) => stepsBody(v, part, depth),
  images: (v, row, _d, part, id) =>
    thumbs(v, `${id}-pics`, part.images, index => `${row.id}-r${index}`, () => h_flex().gap(6).flex_wrap()),
};

// What unfolding a tool call shows: its parts, each drawn as its kind.
function toolBody(v, row, d, id, depth) {
  const { parts, stacked } = bodyParts(row, d, id, {
    depth,
    allSteps: isOpen(v, ids.steps(id), false),
  });
  const drawn = [];
  // A call the person unfolded (or a find did) shows its own parts as it would alone, as
  // far as what the person asked for is paid (`Budget`). An agent's steps are rows of
  // their own.
  const budget = v.budget;
  const hand = Boolean(budget) && v.open.has(id);
  for (const part of parts) {
    if (hand) budget.hand = part.type !== 'steps';
    const el = DRAW[part.type](v, row, d, part, id, depth);
    if (el) drawn.push(el);
  }
  if (hand) budget.hand = false;
  if (!drawn.length) return null;
  return stacked ? v_flex().w_full().gap(4).children(drawn) : drawn[0];
}

// The two policies of a budget (`Budget`): a row of the conversation, and what "Background
// work" shows of an agent. The sheet is the pane's own drawing, made again with every
// frame (a row is drawn when it changed), so it has less, a find lifts nothing there, and
// its steps come a page at a time.
const ROW = {
  own: CAPS.row,
  asked: CAPS.rowAsked,
  finds: true,
  sure: true,
  held: ': fold another block first',
  whole: 'Not drawn: fold another block first',
  steps: stepsLast,
};
const SHEET = {
  own: CAPS.sheet,
  asked: CAPS.sheetAsked,
  finds: false,
  sure: false,
  held: ' in the conversation',
  whole: 'Not drawn here: see it in the conversation',
  steps: stepsPaged,
};

// The steps of the agent `row`, as "Background work" shows them, stay as many as they are
// now while `on` (the person scrolled up among them: see `stepsPaged`); true when they
// are held. Without `on`, only whether they are. Where the folds are kept, under a name
// that says so.
export function holdSteps(v, row, on = null) {
  const name = `${ids.stepsBack(ids.steps(ids.tool(v.key, row)))}:held`;
  if (on === true && !v.open.has(name)) v.open.set(name, row.children?.length ?? 0);
  if (on === false) v.open.delete(name);
  return v.open.has(name);
}

// A row's budget. `all`: what it may take at most, where that is less (`Budget`), and
// `shared`: the characters it may give the colourer.
export const rowBudget = (all = Infinity, shared = Infinity) => new Budget(ROW, all, shared);

// What "Background work" shows of an agent: what unfolding its row shows (its prompt, its
// steps, what failed, its report), the steps a page at a time, all of it held to the
// sheet's budget whatever is unfolded or paged in it. Null for an agent with nothing to show.
export function agentBody(v, row) {
  v.budget = new Budget(SHEET);
  try {
    const d = cached(v, row, 'describe', () => describe(row, v.cwd, v.home));
    return toolBody(v, row, d, ids.tool(v.key, row), 0);
  } catch (e) {
    const listed = faultNoted(v.faults, `agent ${row?.id}`, e);
    return div()
      .text_size(SIZE.tiny)
      .text_color(v.t.bad)
      .child(`This agent could not be drawn: ${drawSays(e)}.${listed ? ` ${FAULT_LISTED}` : ''}`);
  } finally {
    v.budget = null;
  }
}

// -- the small rows -----------------------------------------------------------------------------

function turnRow(v, row) {
  const t = v.t;
  const shows = turnShows(row);
  if (!shows) return null;
  if (shows === 'failure') {
    const words = failureWords(row);
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .w_full()
      .gap(8)
      .px(10)
      .py(8)
      .rounded(8)
      .bg(alpha(t.bad, 0.08))
      .border_1()
      .border_color(alpha(t.bad, 0.35))
      .child(
        div()
          .pt(2)
          .child(icon('alert', 14, t.bad))
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(
            div()
              .text_size(SIZE.small)
              .font_medium()
              .text_color(t.bad)
              .child(failureTitle(row))
          )
          .when(Boolean(words), el =>
            el.child(
              div()
                .text_size(SIZE.small)
                .text_color(t.muted)
                .child(words)
            )
          )
      );
  }
  return h_flex()
    .id(`${v.key}-${row.id}`)
    .w_full()
    .gap(6)
    .items_center()
    .text_size(SIZE.tiny)
    .text_color(t.dim)
    .child(icon('spark', 11, t.dim))
    .child(div().child(turnFooter(row)))
    // Claude's answer has no controls of its own: the one that quotes it whole stands
    // by the line that ends its turn.
    .when(Boolean(answerOf(v.session?.state?.items ?? [], row)), el =>
      el.child(
        quoteAction(
          v,
          `${v.key}-aquote-${row.id}`,
          "Quote Claude's answer",
          () => answerOf(v.session.state.items, row),
          toPane(v)
        )
      )
    );
}

// What is written under a turn that ended well; the find reads the same words.
export function turnFooter(row) {
  const parts = [`${pastFor(row.at ?? 0)} for ${duration(row.ms)}`];
  if (row.tokens) parts.push(`${tokens(row.tokens)} tokens`);
  if (row.cost) parts.push(cost(row.cost));
  if (row.denials) parts.push(plural(row.denials, 'denial'));
  return parts.join(' · ');
}

function noticeRow(v, row) {
  const t = v.t;
  const color =
    row.level === 'error' ? t.bad : row.level === 'warning' ? t.warn : t.muted;
  const glyph =
    row.level === 'error' || row.level === 'warning'
      ? 'alert'
      : row.subtype === 'memory'
        ? 'pin'
        : row.subtype === 'plugin'
          ? 'plug'
          : row.subtype === 'peer'
            ? 'message'
            : row.subtype === 'task'
          ? row.status === 'event'
            ? 'eye'
            : 'layers'
          : 'info';
  if (row.plugin) {
    // A plugin's words: under its name, so they cannot pass for the app's own, and as
    // plain text, never as markup.
    const lines = noticeLines(row);
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .w_full()
      .gap(8)
      .items_start()
      .text_size(SIZE.small)
      .text_color(color)
      .child(div().pt(2).child(icon(glyph, 12, color)))
      .child(div().flex_none().child(`${row.plugin}:`))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .children(lines.map(line => div().child(line || ' ')))
      );
  }
  if (plainNotice(row) && String(row.text).includes('\n')) {
    // (What a watch saw, a peer's message, a task's sentence: rowparts.js `plainNotice`.)
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .w_full()
      .gap(8)
      .items_start()
      .text_size(SIZE.small)
      .text_color(color)
      .child(div().pt(2).child(icon(glyph, 12, color)))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .children(noticeLines(row).map(line => div().child(line || ' ')))
      );
  }
  if (row.subtype === 'command_output' || String(row.text).includes('\n')) {
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .w_full()
      .gap(8)
      .items_start()
      .child(
        div()
          .pt(3)
          .child(icon(glyph, 12, color))
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .child(markdown(v, `${v.key}-notice-${row.id}`, row.text, color))
      );
  }
  return h_flex()
    .id(`${v.key}-${row.id}`)
    .w_full()
    .gap(8)
    .items_center()
    .text_size(SIZE.small)
    .text_color(color)
    .child(icon(glyph, 12, color))
    .child(div().flex_1().min_w(0).child(row.text));
}

function rule(v, id, label, onClick, open) {
  const t = v.t;
  return h_flex()
    .id(id)
    .w_full()
    .gap(10)
    .items_center()
    .py(2)
    .text_size(SIZE.tiny)
    .text_color(t.dim)
    .when(Boolean(onClick), el =>
      el
        .cursor_pointer()
        .hover(s => s.text_color(t.foreground))
        .on_click(onClick)
    )
    .child(div().flex_1().h(1).bg(t.line))
    .child(
      h_flex()
        .gap(5)
        .items_center()
        .child(div().child(label))
        .when(open !== undefined, el =>
          el.child(icon(open ? 'chevron-down' : 'chevron-right', 10))
        )
    )
    .child(div().flex_1().h(1).bg(t.line));
}

function compactRow(v, row) {
  const id = ids.row(v.key, row);
  const open = isOpen(v, id, false);
  const label = row.preTokens
    ? `Conversation compacted (${tokens(row.preTokens)} tokens before)`
    : 'Conversation compacted';
  const head = rule(
    v,
    id,
    label,
    row.summary ? toggle(v, id, false) : null,
    row.summary ? open : undefined
  );
  if (!open || !row.summary) return head;
  return v_flex()
    .w_full()
    .gap(6)
    .child(head)
    .child(
      div()
        .w_full()
        .px(12)
        .py(8)
        .rounded(8)
        .bg(v.t.codeBg)
        .border_1()
        .border_color(v.t.line)
        .child(markdown(v, `${id}-md`, row.summary, v.t.muted))
    );
}

function bashRow(v, row) {
  const t = v.t;
  if (row.running) {
    return h_flex()
      .id(`${v.key}-${row.id}`)
      .gap(8)
      .items_center()
      .text_size(SIZE.small)
      .text_color(t.muted)
      .child(icon('spinner', 13, t.working ?? t.accent).spin(900))
      .child(div().child('Running…'));
  }
  const out = bashOutput(row);
  const failed = Boolean(row.code);
  const body = out
    ? pre(v, row, ids.row(v.key, row), out, { tone: failed ? t.bad : t.muted, columns: true })
    : div().text_size(SIZE.tiny).text_color(t.dim).child('(no output)');
  if (!failed) return body;
  return v_flex()
    .w_full()
    .gap(3)
    .child(body)
    .child(div().text_size(SIZE.tiny).text_color(t.bad).child(`exit ${row.code}`));
}

function errorRow(v, row) {
  const t = v.t;
  const help = errorHelp(row.code, row.text);
  return h_flex()
    .id(`${v.key}-${row.id}`)
    .w_full()
    .gap(8)
    .px(10)
    .py(8)
    .rounded(8)
    .bg(alpha(t.bad, 0.08))
    .border_1()
    .border_color(alpha(t.bad, 0.35))
    .child(
      div()
        .pt(2)
        .child(icon('alert', 14, t.bad))
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .text_size(SIZE.small)
        .child(div().text_color(t.foreground).child(row.text))
        .when(Boolean(help), el => el.child(div().text_color(t.muted).child(help)))
    );
}

// -- putting rows together ----------------------------------------------------------------------

// How far a row stands from the one above it.
function gapBefore(prev, row) {
  if (!prev) return 0;
  if (row.kind === 'user') return 22;
  if (prev.kind === 'user') return 14;
  if (row.kind === 'turn') return 8;
  const tight = k => k === 'tool' || k === 'thinking';
  if (tight(prev.kind) && tight(row.kind)) return 1;
  if (row.kind === 'compact' || row.kind === 'cut') return 16;
  return 10;
}

// Whether a row shows anything at all. One that does not has no place among the rows:
// no box, no gap over it, no view of its own. (One that cannot be read shows why:
// `rowOrError`.)
export function shows(row) {
  try {
    if (row.kind === 'text') return textShows(row);
    if (row.kind === 'thinking') return thinkingShows(row);
    return row.kind !== 'turn' || turnShows(row) !== null;
  } catch {
    return true;
  }
}

// A row as the pane or the row's own view draws it: one that cannot be drawn says so in
// its place. The row's budget starts here (`Budget`); `budget`: the one to draw it with,
// for a caller that wants to know what the row took of it.
export function rowOrError(v, row, budget = rowBudget()) {
  v.budget = budget;
  try {
    return rowElement(v, row, 0);
  } catch (e) {
    // The kind of row and the kind of fault (store.js `drawSays`), not the JS message:
    // that is the pane's to keep (`faultNoted`), and "/status" lists it.
    const listed = faultNoted(v.faults, `row ${row?.id}`, e);
    const kind = [row?.kind, row?.kind === 'tool' ? row.name : null].map(plainWord).filter(Boolean).join(' ');
    return div()
      .text_size(SIZE.tiny)
      .text_color(v.t.bad)
      .child(`This row could not be drawn${kind ? ` (${kind})` : ''}: ${drawSays(e)}.${listed ? ` ${FAULT_LISTED}` : ''}`);
  } finally {
    v.budget = null;
  }
}

export function rowElement(v, row, depth = 0) {
  switch (row.kind) {
    case 'user':
      return userBubble(v, row);
    case 'text':
      return textShows(row) ? textRow(v, row) : null;
    case 'thinking':
      return thinkingShows(row) ? thinkingRow(v, row) : null;
    case 'tool':
      return toolRow(v, row, depth);
    case 'turn':
      return turnRow(v, row);
    case 'notice':
      return noticeRow(v, row);
    case 'compact':
      return compactRow(v, row);
    case 'interrupted':
      return h_flex()
        .id(`${v.key}-${row.id}`)
        .gap(6)
        .items_center()
        .text_size(SIZE.small)
        .text_color(v.t.muted)
        .child(icon('minus', 12, v.t.muted))
        // (`forMessage`: Claude Code cut the turn for a message sent now, no Stop.)
        .child(div().italic().child(row.forMessage ? STOPPED_FOR_MESSAGE : 'Interrupted'));
    case 'cut':
      return rule(
        v,
        `${v.key}-cut`,
        `${plural(row.count, 'earlier message')} ${row.count === 1 ? 'is' : 'are'} not shown`
      );
    case 'bash':
      return bashRow(v, row);
    case 'error':
      return errorRow(v, row);
    default:
      return null;
  }
}

// The elements of some rows, each wrapped with its distance from the one above.
// Drawn from the last one up: what the row may draw without being asked (`afforded`)
// goes to an agent's newest steps first.
export function rowsOf(v, rows, depth = 0) {
  const out = [];
  let prev = null;
  const els = new Array(rows.length);
  for (let i = rows.length - 1; i >= 0; i -= 1) els[i] = rowElement(v, rows[i], depth);
  for (const [i, row] of rows.entries()) {
    const el = els[i];
    if (!el) continue;
    const gap =
      depth > 0 ? Math.min(6, gapBefore(prev, row)) : gapBefore(prev, row);
    out.push(
      div()
        .w_full()
        .when(gap > 0, w => w.pt(gap))
        .child(el)
    );
    prev = row;
  }
  return out;
}


// -- runs of tool calls -------------------------------------------------------------------------

// Steps that read and look things up, as against the ones that change or run something:
// what the look before folds (`OPEN`).
const QUIET = new Set([
  'Read', 'Glob', 'Grep', 'LS', 'ToolSearch', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet',
  'TodoWrite', 'Skill', 'WebFetch', 'WebSearch', 'ListAgents', 'BashOutput', 'TaskOutput',
]);
const FOLD_FROM = 3; // a run folds from so many
const CALLS_FROM = 2; // …of them calls, where every call folds

function quiet(row) {
  if (row.kind === 'thinking') return !row.streaming;
  return (
    row.kind === 'tool' && QUIET.has(row.name) && row.state === 'done' && !row.children?.length
  );
}

// An answer of which no word came: it shows nothing, and two calls with only that
// between them are one run. (Asked by `shows`: a row that cannot be read shows why,
// and is no such answer.)
const blank = row => row.kind === 'text' && !row.streaming && !shows(row);

// A call that is done with: it ended well, and has no steps of its own to show (a call
// with steps is work with rows of its own, as an agent's: its row shows as it did).
const settled = row => row.state === 'done' && !row.children?.length;

// A run of tool calls is drawn as one line, so that Claude's words and the person's
// stand close together and the calls between them are a click away (hundreds of calls
// in a turn, most of them of no interest, took the screen). Two looks, which "/tools"
// chooses between:
// - FOLDED, the default: every call that is no agent's and no question of Claude's
//   (tools.js `runCall`) and every thought between two of Claude's words is of one run,
//   in the turn under way too, whatever state it is in and whether or not it has steps
//   of its own: a row is of a run or not for as long as it is there. So a run begins
//   at the same row however it grows, and what the person did with its line (kept under
//   its first call's id) holds at every call that comes. The run folds once FOLD_FROM
//   of its rows are done with, CALLS_FROM of them calls: calls that ended well
//   (`settled`) and thoughts that were thought, each a line nobody waits for: the rows
//   that go behind the line. (Three calls, at first: a turn of thought, read, thought,
//   read, which the look before drew as one line once it was over, was four. Then
//   "a call among them": a thought, a call, a thought were "1 tool call: Bash", one
//   line where the call's own row is one line, and without its command. The fold is
//   for many calls with little to see: one call keeps its row whatever thoughts stand
//   around it, and thoughts alone make no line.) Folded, what must be seen stays
//   under the line, each as the row it is (`hides`).
// - OPEN, the look before: the quiet steps of the turns before the person's last
//   message, FOLD_FROM rows of them, and every call opens by itself (`toolRow`).
//   member  whether a row is of a run; one that is not ends the run. `within`: the row
//           before it is of the run (an answer of no word begins none: so an answer's
//           words are read only where it follows a call or a thought)
//   counts  whether it is one of the FOLD_FROM a run needs to fold
//   needs   and whether it is such a row as a run must have `least` of
//   live    runs are found in the turn under way too
//   first   the row a run is named by, of its rows from `start` to `end`
//   kin     (instead of `first`, where a row is of a run by its state) whether a row is
//           or may yet be of a run, by its kind and name alone: a run is named by the
//           first row of its stretch of such rows, which no row's end changes. (Named
//           by its own first row, a run had another name when a call or a thought before
//           it ended late and joined it, and what the person had unfolded by its line
//           folded again.) Two runs of one stretch (a step that failed between them) are
//           kept under that one name, so that they are one when a row between them ends,
//           and two when one of their rows gets steps of its own, with nothing folding by
//           itself: one click on either line unfolds both. The line of a run that does
//           not begin its stretch has a `name` of its own.
//   says    the run's line: { count, what }
const FOLDED = {
  live: true,
  member: (row, within) =>
    row.kind === 'thinking' || runCall(row) || (within && blank(row)),
  counts: row =>
    row.kind === 'tool'
      ? settled(row)
      : row.kind === 'thinking' && !row.streaming && shows(row),
  needs: row => row.kind === 'tool' && settled(row),
  least: CALLS_FROM,
  first(rows, start, end) {
    for (let i = start; i <= end; i += 1) if (rows[i].kind === 'tool') return rows[i];
    return rows[start];
  },
  says: callsSay,
};
const OPEN = {
  live: false,
  member: quiet,
  counts: () => true,
  needs: () => true,
  least: 1,
  kin: row => row.kind === 'thinking' || (row.kind === 'tool' && QUIET.has(row.name)),
  says: stepsSay,
};

// Whether a row of a folded run stays behind the run's line: a call that ended well, a
// thought that was thought. What runs now, what failed, was refused or was cut short,
// what waits for the person and a call with steps of its own each keep their own row
// under the line: a failure is never behind a count that reads fine. (A call that went
// to the background has ended as a call: "Background work" has what it does now.)
const hides = row => (row.kind === 'tool' ? settled(row) : !row.streaming);

// The calls and the thoughts the person unfolded themselves, by the row's id: each stays
// out of a folded run too (a call they were reading when its run folded over it went
// from under their eyes). Read once a frame from where the folds are kept: { tool,
// thinking: the rows' ids, said: all of it in a word, '' for none }. (It was asked there
// for every row behind a line at every frame, with a name made for each: 20,000 rows
// behind lines were 23 ms of each frame, before the frame's budget was looked at.)
function byHand(v) {
  const hand = { tool: new Set(), thinking: new Set(), said: '' };
  if (!v.open.size) return hand;
  const tool = ids.tool(v.key, { id: '' });
  const thinking = ids.thinking(v.key, { id: '' });
  for (const [name, on] of v.open) {
    if (on !== true || typeof name !== 'string') continue;
    if (name.startsWith(tool)) hand.tool.add(name.slice(tool.length));
    else if (name.startsWith(thinking)) hand.thinking.add(name.slice(thinking.length));
    else continue;
    hand.said += `${name}\n`;
  }
  return hand;
}
const handed = (hand, row) => hand[row.kind]?.has(row.id) === true;

// The rows of a run that stand under its line while it is folded, as their places among
// the rows, in order: the ones that do not go behind it (`seen`: the run says which, from
// when it was found) and the ones the person unfolded themselves (`hand`). Kept for the
// run until that changes: a frame asks for the next such row and looks at none of the
// others (it asked each row of the run, at every frame).
const sightOf = new WeakMap(); // a run → { said, list }
function inSight(run, rows, hand) {
  if (!hand.said) return run.seen;
  const had = sightOf.get(run);
  if (had?.said === hand.said) return had.list;
  const list = [];
  for (let i = run.start, n = 0; i <= run.end; i += 1) {
    if (run.seen[n] === i) {
      n += 1;
      list.push(i);
    } else if (handed(hand, rows[i])) list.push(i);
  }
  sightOf.set(run, { said: hand.said, list });
  return list;
}

// The first of some places, in order, that is at or after `i`; `none` where there is none.
function firstFrom(places, i, none) {
  let low = 0;
  let high = places.length - 1;
  let found = none;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (places[mid] >= i) {
      found = places[mid];
      high = mid - 1;
    } else low = mid + 1;
  }
  return found;
}

// The last of some places, in order, that is at or before `i`; `none` where there is none.
function lastUpTo(places, i, none) {
  let low = 0;
  let high = places.length - 1;
  let found = none;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (places[mid] <= i) {
      found = places[mid];
      low = mid + 1;
    } else high = mid - 1;
  }
  return found;
}

// Some kinds by number, in the order each first came: "Bash ×8, Read ×4, Edit". (The
// numbers of a run's line are grouped, as every count on screen: "Bash ×5,000".)
// `counts`: how many there are of each, by its name (a Map, in that order); `called`:
// what a name is called there (asked once for each name, not for each row: a run is read
// again at every line of the log that changes it, and may be thousands of calls). A kind
// is a call's whole name: two names are two kinds whatever each is called (summed by what
// they are called, a server's tool was counted with the built-in it is named after).
// The first KINDS of them are said, then how many more there are: the line has one
// length at most, whatever the names and however many.
const KINDS = 12;
function byKind(counts, called = name => name) {
  const said = [];
  for (const [name, n] of counts) {
    if (said.length === KINDS) break;
    const kind = called(name);
    said.push(n > 1 ? `${kind} ×${grouped(n)}` : kind);
  }
  if (counts.size > KINDS) said.push(`… ${grouped(counts.size - KINDS)} more`);
  return said.join(', ');
}
const oneMore = (counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1);

// "14 tool calls, 1 failed:" and "Bash ×8, Read ×4, Edit ×2": the calls of a run that
// have ended, and their kinds. One that still runs is not counted: it has its row under
// the line. (Claude Code's terminal folds such a run the same way, "Read 3 files,
// searched for 2 patterns": a count for each kind, joined by commas; it tells kinds of
// work apart, and this the tools by their names, as the rows under the line have them.)
const ENDED = new Map([
  ['done', ''],
  ['error', 'failed'],
  ['denied', 'denied'],
  ['interrupted', 'interrupted'],
]);
function callsSay(rows, start, end) {
  const names = new Map();
  const ends = new Map();
  let calls = 0;
  for (let i = start; i <= end; i += 1) {
    const row = rows[i];
    const how = row.kind === 'tool' ? ENDED.get(row.state) : undefined;
    if (how === undefined) continue;
    calls += 1;
    oneMore(names, row.name);
    if (how) oneMore(ends, how);
  }
  const notes = ['failed', 'denied', 'interrupted']
    .filter(how => ends.has(how))
    .map(how => `, ${grouped(ends.get(how))} ${how}`)
    .join('');
  // (Never one: a run folds from CALLS_FROM calls.)
  return { count: `${grouped(calls)} tool calls${notes}:`, what: byKind(names, callKind) };
}

function stepsSay(rows, start, end) {
  const names = new Map();
  for (let i = start; i <= end; i += 1)
    oneMore(names, rows[i].kind === 'thinking' ? 'thought' : rows[i].name);
  // (Named as a run's line names its calls: the one namer.)
  return { count: `${grouped(end - start + 1)} steps`, what: byKind(names, callKind) };
}

// The runs of the conversation, in order: [{ start, end, id, count, what }], by the look
// that folds every call, or (`open`) by the one before.
// Asked for at every frame, and reading every row each time is the one cost that grows
// with the whole conversation: the answer is kept under the last row until something
// changed. `at` says what did: the session's state (`changes`). Its `rev` counts every
// line of the log, so a frame that follows no change reads no row; its `touched` names
// the rows the last lines changed, so a frame that follows one reads the run those are
// in and the new rows, not all of them (`broughtUp`: 24,000 rows were read at every
// piece of an answer), and a late answer to an earlier call is still seen at once. A
// bare count for `at` says only that something changed, and every row is read; without
// one, the last row and the number of rows tell.
const runsOf = new WeakMap(); // the last row → what was found among the rows up to it
const lately = new WeakMap(); // the first row → what was found last in its conversation
export function foldRuns(rows, at = null, open = false) {
  return folded(rows, at, open ? OPEN : FOLDED).runs;
}

const NO_RUNS = { runs: [] };
function folded(rows, at, look) {
  const tail = rows[rows.length - 1];
  if (!tail) return NO_RUNS;
  const state = at !== null && typeof at === 'object' ? at : null;
  const rev = state ? state.rev : at;
  const had = runsOf.get(tail);
  if (
    had &&
    had.look === look &&
    had.count === rows.length &&
    had.rev === tail.rev &&
    had.at === rev
  )
    return had;
  const log = state?.touched ?? null;
  const before = lately.get(rows[0]);
  const low = before?.look === look ? changedFrom(rows, state, log, before) : null;
  // `last`: up to which row the runs were looked for. All of them; in the look before,
  // the person's last message.
  let last;
  let runs;
  if (low === null) {
    last = look.live ? rows.length : lastUser(rows, 0, -1);
    runs = runsIn(rows, 0, last, look);
  } else {
    last = look.live ? rows.length : lastUser(rows, before.count, before.last);
    runs = broughtUp(rows, before, low, last, look);
  }
  const entry = {
    look,
    count: rows.length,
    rev: tail.rev,
    at: rev,
    tail,
    last,
    runs,
    log,
    n: log?.n ?? 0,
    loose: looseChanges(),
    // For who keeps a count of the rows before a row (`linesOf`): the how-manieth
    // reading of this conversation's runs this is, and the first row that may not be
    // as it was at the reading before it (0: any of them).
    serial: (before?.serial ?? 0) + 1,
    fresh: low ?? 0,
  };
  runsOf.set(tail, entry);
  lately.set(rows[0], entry);
  return entry;
}

// What says that the session changed, for `foldRuns`: its state.
export const changes = v => {
  const state = v.session?.state;
  return typeof state?.rev === 'number' ? state : null;
};

// The first row that is not as it was when the runs were last found (`had`): the lowest
// of the rows the log changed since, and the first it added. Null when that cannot be
// told: rows were taken out, more rows changed than the state names, something changed
// rows that the state did not hear of (`touched.at` behind `rev`, `looseChanges`).
function changedFrom(rows, state, log, had) {
  if (!log || had.log !== log) return null;
  if (log.at !== state.rev || had.at === state.rev || had.loose !== looseChanges()) return null;
  if (had.count > rows.length || rows[had.count - 1] !== had.tail) return null;
  if (log.n - had.n > log.rows.length) return null;
  let low = had.count;
  for (let n = had.n; n < log.n; n += 1) {
    // A step of an agent is no row of the list (the agent's own row is told when its
    // first step comes, and is one).
    const row = log.rows[n % log.rows.length];
    if (row.parent) continue;
    const i = rows.lastIndexOf(row);
    if (i >= 0 && i < low) low = i;
  }
  return low;
}

// The runs that were found the last time (`had`), brought up to now: the rows are read
// again from the first that changed (`low`). A row before that is as it was, and so is
// every run that ends before it. Where that row was of a run, or may be of one now, the
// run is read from its first row: the rows before it that may be of a run with it. Not
// where it is of none (an answer being written under a run of a thousand calls: the
// calls were read again at every piece of it). `last`: up to which row runs are looked
// for now. Where what is found again is what was there, the list is the one that was:
// nothing kept by a run is lost.
function broughtUp(rows, had, low, last, look) {
  // (In the look before, the rows from the person's last message on are not read until
  // a later message stands after them.)
  if (!look.live && last === had.last && low >= last) return had.runs;
  let from = Math.min(low, Math.max(had.last, 0));
  const old = had.runs;
  let keep = old.length;
  while (keep > 0 && old[keep - 1].end >= from) keep -= 1;
  if (keep < old.length && old[keep].start < from) from = old[keep].start;
  else if (from < rows.length && look.member(rows[from], true)) {
    // (Back over whatever may be of a run: where it begins is found by reading on from
    // a row that is of none.)
    while (from > 0 && look.member(rows[from - 1], true)) from -= 1;
    while (keep > 0 && old[keep - 1].end >= from) keep -= 1;
  }
  const fresh = runsIn(rows, from, last, look);
  // (`seen` too: a thought that was thought, a call that got steps of its own change
  // nothing of what the line says.)
  const same = (a, b) =>
    a.start === b.start &&
    a.end === b.end &&
    a.id === b.id &&
    a.name === b.name &&
    a.count === b.count &&
    a.what === b.what &&
    a.seen.length === b.seen.length &&
    a.seen.every((at, n) => at === b.seen[n]);
  if (old.length - keep === fresh.length && fresh.every((run, n) => same(run, old[keep + n])))
    return old;
  return [...old.slice(0, keep), ...fresh];
}

// The run the row at `i` is of, or null (the runs are in order).
function runOver(runs, i) {
  let low = 0;
  let high = runs.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (runs[mid].end < i) low = mid + 1;
    else if (runs[mid].start > i) high = mid - 1;
    else return runs[mid];
  }
  return null;
}

// Where the last message of the person is among the rows from `from` on, else `none`.
function lastUser(rows, from, none) {
  for (let i = rows.length - 1; i >= from; i -= 1) if (rows[i].kind === 'user') return i;
  return none;
}

// The runs among the rows from `from` up to but not `to`, by a look. `seen`: which of
// a run's rows do not go behind its line (`hides`), as their places among the rows.
function runsIn(rows, from, to, look) {
  const runs = [];
  let start = -1;
  let counted = 0;
  let needed = 0;
  let seen = [];
  // Where the stretch of `kin` the row at hand is of begins, or -1. (Read back from the
  // first row once: the rows may be read from the middle of a stretch.)
  const kin = look.kin ?? null;
  let stretch = -1;
  if (kin && from < to && kin(rows[from]))
    for (stretch = from; stretch > 0 && kin(rows[stretch - 1]); ) stretch -= 1;
  for (let i = from; i <= to; i += 1) {
    const akin = kin !== null && i < to && kin(rows[i]);
    if (akin && stretch < 0) stretch = i;
    if (i < to && look.member(rows[i], start >= 0)) {
      if (start < 0) {
        start = i;
        counted = 0;
        needed = 0;
        seen = [];
      }
      if (!hides(rows[i])) seen.push(i);
      if (look.counts(rows[i])) counted += 1;
      if (look.needs(rows[i])) needed += 1;
    } else {
      if (start >= 0 && counted >= FOLD_FROM && needed >= look.least) {
        const end = i - 1;
        const id = `fold:${(kin ? rows[stretch] : look.first(rows, start, end)).id}`;
        runs.push({
          start,
          end,
          id,
          ...(kin && stretch < start ? { name: `${id}+${rows[start].id}` } : null),
          seen,
          ...look.says(rows, start, end),
        });
      }
      start = -1;
    }
    if (!akin) stretch = -1;
  }
  return runs;
}

// What a run's line is called, on screen and among the frame's children: the name its
// fold is kept under, but for a run that does not begin its stretch (`kin`).
const lineName = run => run.name ?? run.id;

// How the rows are drawn where runs fold, for a frame and for what works out where a
// frame begins and ends: `runAt(i)`, the run the row at `i` is of; `unfolded(run)`: by
// the person or a find, and, where every
// call folds, with everything open (Ctrl+O), unless the person folded this one since;
// `sight(run)`: the rows of a folded run that stand under its line (`inSight`).
function shapeOf(v, rows) {
  const look = v.toolsOpen === true ? OPEN : FOLDED;
  const { runs } = folded(rows, changes(v), look);
  const hand = byHand(v);
  return {
    rows,
    runAt: i => runOver(runs, i),
    unfolded: of => Boolean(isOpen(v, of.id, look.live && v.allOpen === true)),
    sight: of => inSight(of, rows, hand),
  };
}

// What a frame draws of the rows, as its children: a row each; a run's line, where the
// run begins, or over the oldest row drawn of a run that begins before it; nothing for
// the rows behind a folded run's line. The one walk of it, from a row on towards the
// older rows (`way` -1: as a frame is drawn) or the newer (1): the drawing, the count of
// the rows whose view was lost and the count the window is moved by (`heldFrom`) all go
// by it. (Each went through the runs by itself, and what a frame has room for was a
// rule written into all three.)
class Children {
  constructor(shape, way) {
    this.shape = shape;
    this.way = way;
    this.of = null; // the run the walk is in: its line is counted
    this.shut = false; // and whether that run is folded
    this.came = false; // the last step came into that run
    this.at = 0;
    this.cost = 0;
  }

  // The walk as it stood before its last step, to go on beside this one from the same
  // row (a count of what is still to come).
  again() {
    const twin = new Children(this.shape, this.way);
    if (!this.came) {
      twin.of = this.of;
      twin.shut = this.shut;
    }
    return twin;
  }

  // What comes at row `i` in a frame that has `n` children and draws `most`: false where
  // it has no room for it. Else `at`: `i` where the row is a child; where it is behind
  // its run's line, the run's next row on the way that stands under the line, or the
  // place past the run (the rows between are behind the line). `cost`: the children
  // this is: the row, and the line of a run the walk comes into here. (So a row of a run
  // is drawn only where there is room for the run's line as well. A frame draws its
  // first row whatever its room.) `of`, `shut`: the row's run.
  step(i, n, most) {
    let cost = 0;
    this.came = !this.of || i < this.of.start || i > this.of.end;
    if (this.came) {
      this.of = this.shape.runAt(i);
      this.shut = this.of !== null && !this.shape.unfolded(this.of);
      if (this.of) cost = 1;
    }
    const of = this.of;
    if (!this.shut) this.at = i;
    else if (this.way < 0) this.at = lastUpTo(this.shape.sight(of), i, of.start - 1);
    else this.at = firstFrom(this.shape.sight(of), i, of.end + 1);
    if (this.at === i) cost += 1;
    this.cost = cost;
    return n === 0 || n + cost <= most;
  }
}

// The rows from row `top` on as a frame draws them, counted by the children they are
// (`Children`). { n: how many children, `most` at most; until: the first row they do
// not hold, `upTo` at most }: a frame of `n` children that ends before row `until`
// begins at row `top`. A row that shows nothing is no child, and is held whatever the
// room (left out for want of room, an answer of no word was the one "newer" row of
// "Show later (1 newer)", and a click on that brought nothing). (Every step is a child
// more, a row that shows nothing or the end of a folded run.)
function heldFrom(shape, top, most, upTo) {
  const walk = new Children(shape, 1);
  let n = 0;
  let until = top;
  while (until < upTo) {
    const room = walk.step(until, n, most);
    const row = walk.at === until;
    const cost = walk.cost - (row && !shows(shape.rows[until]) ? 1 : 0);
    if (!room && n > 0 && n + cost > most) break;
    n += cost;
    until = row ? until + 1 : Math.min(walk.at, upTo);
  }
  return { n, until };
}

// The same the other way, the rows before row `until` as a frame draws them from its
// newest row up: { n: how many children, `most` at most; from: the first row they
// hold }: a frame of `most` children that ends before row `until` begins at row
// `from`. The walk of `recentRows`, without the drawing.
function heldBack(shape, until, most) {
  const walk = new Children(shape, -1);
  let n = 0;
  let from = until;
  for (let i = until - 1; i >= 0 && walk.step(i, n, most); i -= 1) {
    if (walk.at < i) {
      n += walk.cost;
      from = walk.at + 1;
      i = walk.at + 1;
    } else {
      n += walk.cost - (shows(shape.rows[i]) ? 0 : 1);
      from = i;
    }
  }
  return { n, from };
}

// How many LINES the rows from row `a` up to row `b` are, all of them drawn: a frame's
// children (`heldFrom`: a row that shows is one; a run is its one line and what stands
// under it; a row that shows nothing is none). What the pager's two lines count: the
// rows above the page ("Show earlier (N more)"), the rows under it ("Show later (N
// newer)"): what a click can bring that the page does not show. So not the line of
// the run the page begins inside, or ends inside: the page draws that line itself
// (over its first row; at the run's start), and the page beside it draws it again,
// by the same name. (Counted, rows that all stand behind a line the page draws were
// "1 newer", and a click on that brought nothing.)
// (They counted rows, which nobody sees: forty lines stood under "Show
// earlier (1917 more)", and the number fell by 300 at the click that brought the one
// line of a folded run and by 40 at the next. A page is forty of a frame's children:
// by this count the number falls by what a click brings.)
// It is a walk of every row counted (0.4 ms for 12,000), so what it came to is kept,
// for each side of the page, until something it counted may be another: the look, what
// is unfolded (`Opens.turns`, Ctrl+O), a row changed outside the log (`looseChanges`),
// and the runs. For the rows above the page: the runs read anew once, from a row at or
// after the page's first on (`folded`: `serial`, `fresh`), are what they were for the
// rows above it, but for the run the last row above is of (`over`: a call that ends on
// the page makes a run of the rows above it) and, in the look before, for how far runs
// are looked for (`last`). So an answer being written under the page counts nothing
// again, and where the page moved on (a row came under a view that follows), only the
// rows it left are counted, to what the others came to. (Counted whole at every row
// that came, a line of the log read every row of the conversation again.) Without a
// count of what is unfolded (a pane's stand-in in a test) nothing is kept.
const linesKept = new WeakMap(); // the pane → { above, under }: what each side came to last
// What the run the row at `i` is of is called, to tell it from another ('': none).
const runSaid = (runs, i) => {
  const of = runOver(runs, i);
  return of ? `${of.start}|${of.id}` : '';
};
function linesOf(v, rows, a, b) {
  const upTo = Math.min(b, rows.length);
  if (upTo <= a) return 0;
  const look = v.toolsOpen === true ? OPEN : FOLDED;
  const entry = folded(rows, changes(v), look);
  const { runs } = entry;
  const walked = (from, to) => heldFrom(shapeOf(v, rows), from, Infinity, to).n;
  // The run the page begins inside (the rows above it are counted), or ends inside: its
  // line is on the page.
  const over = runOver(runs, a === 0 ? upTo - 1 : a - 1);
  const edge = over && over.end >= (a === 0 ? upTo : a) ? 1 : 0;
  const turns = v.open?.turns;
  const side = a === 0 ? 'above' : upTo === rows.length ? 'under' : null;
  if (!side || typeof turns !== 'number') return Math.max(0, walked(a, upTo) - edge);
  const kept = linesKept.get(v) ?? {};
  const had = kept[side];
  const now = {
    first: rows[0],
    a,
    b: upTo,
    look,
    all: v.allOpen === true,
    turns,
    loose: looseChanges(),
    serial: entry.serial,
    over: side === 'above' ? runSaid(runs, upTo - 1) : '',
    last: side === 'above' ? Math.min(entry.last, upTo) : 0,
    raw: 0, // the lines of all the rows counted, the page's own line among them
  };
  // Whether what was kept still holds, for the rows it counted (up to `had.b`).
  const holds =
    had !== undefined &&
    ['first', 'a', 'look', 'all', 'turns', 'loose'].every(part => had[part] === now[part]) &&
    (side === 'above'
      ? had.b <= upTo &&
        had.over === runSaid(runs, had.b - 1) &&
        had.last === Math.min(entry.last, had.b) &&
        (had.serial === entry.serial || (had.serial + 1 === entry.serial && entry.fresh >= had.b))
      : had.b === upTo && had.serial === entry.serial);
  if (!holds) now.raw = walked(a, upTo);
  else if (had.b === upTo) now.raw = had.raw;
  else {
    // (On from where it ended. A run it ended inside has its line counted already.)
    const inside = runOver(runs, had.b - 1);
    now.raw = had.raw + walked(had.b, upTo) - (inside && inside.end >= had.b ? 1 : 0);
  }
  kept[side] = now;
  linesKept.set(v, kept);
  return Math.max(0, now.raw - edge);
}

// A click on a run's line unfolds the run, or folds it, and the line stays where it was
// clicked: what is drawn from the window's first row down to the line is what it was,
// the run's first rows come under the line, and what a frame has no room for is left out
// with the newest rows ("Show later"), as rows are that come under a view that reads
// further up (scroll.js `window`). Folded again, the window has its end back. (The
// window was the conversation's last rows whatever was unfolded: at the click on the
// line of a run of a hundred calls the line went behind "Show earlier" with the run's
// first sixty, the view stood in the run's last third, and nothing in sight folded it
// again.) So the window stays where it begins (scroll.js, rule 2: `reshaped`), and holds
// what a frame can draw from there (`put`). A run folded from a later page of it, where
// its line stands over the page's first row: the window begins at the run from there
// on, the line its first child still.
// A run unfolded where the frame has no room under its line (the line among the last
// of all a frame can draw): the line and the run's first UNDER calls stay, and as many
// rows leave the window at its top, far above the line. (The line itself went behind
// "Show later" otherwise: a row of a run is drawn only with its run's line.)
const UNDER = 20;
function turnRun(v, run, open, cx) {
  fold(v, run.id, !open, cx);
  const rows = v.session?.state?.items;
  const pos = v.pos;
  if (!Array.isArray(rows) || !rows.length || typeof pos?.put !== 'function') return;
  let top = Math.max(0, Math.min(pos.first ?? 0, rows.length - 1));
  const shape = shapeOf(v, rows);
  const now = shape.runAt(Math.min(run.start, rows.length - 1));
  // (The page begins inside the run: the line clicked stood over its first row.)
  const over = now && top > now.start && top <= now.end ? (open ? 'line' : 'under') : null;
  if (over === 'line') top = now.start;
  if (!open && now && top < now.start) {
    const over = heldFrom(shape, top, MAX_ROWS + 1, now.start).n;
    const spare = over + 1 + Math.min(UNDER, now.end - now.start + 1) - MAX_ROWS;
    if (spare > 0) top = heldFrom(shape, top, spare + 1, now.start).until;
  }
  pos.put(top, over);
}

// The line of a run: a click on it unfolds the run, or folds it (`turnRun`).
function foldLine(v, run, open) {
  const t = v.t;
  return h_flex()
    .id(`${v.key}-${lineName(run)}`)
    .w_full()
    .h(24)
    .px(6)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .text_size(SIZE.small)
    .text_color(t.dim)
    .hover(st => st.bg(t.hover).text_color(t.muted))
    .on_click((_e, cx) => turnRun(v, run, open, cx))
    .child(icon(open ? 'chevron-down' : 'chevron-right', 11))
    .child(div().flex_none().child(run.count))
    .child(div().flex_1().min_w(0).truncate().child(run.what));
}

// What the rows a frame of the pane draws itself may cost, all together, in calls of the
// kit: what one row may. `cut`: how many frames in a row the kit cut short before this
// one: each try has half of what the one before had.
export const frameCalls = (cut = 0) => CAPS.row >> Math.min(cut, 3);
const LEAST = CAPS.row / 8; // what a row is drawn with at the least

// The app gives a view about 50 ms to describe itself and interrupts one that takes longer,
// so the transcript is drawn from its newest row backwards until `budget` ms are spent,
// what the rows it draws itself cost is `calls` (in calls of the kit, by the rows' own
// count: `Budget`), or `limit` rows are in. A frame that is over stops once it has drawn
// one row anew: each frame gets somewhere, and the next goes on from there. (It drew six
// rows whatever they cost, each up to what a row may: where no row had a view yet, at a
// start or after the mod was loaded again, six heavy rows were a frame of 37,000 calls,
// which the kit cut short, and the one after it, with fewer rows, as well.)
// A run of tool calls is folded into one line (`FOLDED`), with what must be seen of it
// under the line. The line stands where the run begins, and over the oldest row drawn
// where the run begins before that row: on every page of a long run, by the same name,
// so that the run folds, or unfolds, from wherever the person is in it. (Drawn only by
// the frame that reached the run's first row, the line of a run longer than a frame was
// gone at the click that unfolded it.) It is one of the frame's `limit` children: a row
// of a run is drawn where there is room for the line as well.
// No row from `until` on is drawn (the newer rows a window leaves out: the runs are
// those of every row, so a line says its whole run on every page), and none before
// `floor`, the window's first row: a run that begins before it has its line over that
// row, as on any later page of it. (Before a find's row a run was not folded at all:
// its steps stood one by one from that row on with no line to fold them by, and still
// did when the find had closed and folded the run again.)
// Returns { elements (oldest first), from: the index
// of the first row drawn, cut: the budget ended it, anew: how many rows it drew that have
// a view from the next frame on; until: the first row after what the frame holds (the
// rows from `until` on that stand behind the line of a run it draws are held: they are
// no "newer" rows that a click on "Show later" would bring); held: what the rows of the
// pane's conversation from a row on are as a frame draws them (`heldFrom`), and back:
// the same before a row (`heldBack`), both asked by what moves the window (scroll.js
// `held`, `back`) of the rows as they are then; at: the row each element stands at
// among the conversation's rows (a run's line: the first of its rows on this page);
// marks: what each element is where the person reads it (scroll.js `spot`): as
// `names`, but nothing for the line that stands over the first row of a page that
// begins inside its run: it stands so on every page of the run, by one name, and
// is no place in the conversation;
// lines(a, b): how many lines the rows from `a` up to `b` are, for the pager's counts
// (`linesOf`) }.
// `views`: the rows' own views (rowviews.js). A row that has one is that view in this
// frame, and costs it nothing; one the pane draws itself here has its view from the next.
export function recentRows(
  v,
  rows,
  { limit, budget, floor = 0, until = rows.length, views = null, calls = Infinity }
) {
  const began = Date.now();
  const built = [];
  const shape = shapeOf(v, rows);
  const { runAt, unfolded, sight } = shape;
  // What the frame draws, row by row from its newest: which rows are children, which
  // are behind their run's line, and what the frame has room for (`Children`: the one
  // place that says so, for the drawing below and for the count of the rows whose view
  // was lost).
  const walk = new Children(shape, -1);
  let n = 0; // the frame's children so far, the line of the run at hand among them
  let from = Math.min(until, rows.length);
  let reach = from;
  const last = reach > floor ? runAt(reach - 1) : null;
  if (last && last.end >= reach && !unfolded(last))
    reach = firstFrom(sight(last), reach, last.end + 1);
  // (Nor is a row that shows nothing.)
  while (reach < rows.length && !shows(rows[reach])) reach += 1;
  let cut = false;
  let left = calls;
  // And the characters they give the colourer, all together: what one row may. (A row
  // this holds back is the next frame's first, as one that `calls` cut short.)
  let chars = CAPS.colourChars;
  let anew = 0; // rows this frame drew that have their own view from the next on
  // The rows whose view was lost (rowviews.js `plain`), which the pane draws at every
  // frame: how many of them are still to come (counted at the first), and what they have
  // together. Each has its share of the frame's sum, and what one leaves is the older
  // ones'. (They took it newest first: of two, the older was drawn with what the newer
  // left, an eighth of what a row has at the least, and stayed so, being no row drawn
  // anew that the next frame comes back for.)
  let lost = 0;
  let theirs = calls;
  // A run's line, which the pane draws itself at every frame: paid from the frame's sum.
  const line = (of, open, at, over = false) => {
    built.push({ row: { kind: 'tool' }, name: lineName(of), at, over, el: foldLine(v, of, open) });
    left -= CAPS.fold;
  };
  for (let i = from - 1; i >= floor && walk.step(i, n, limit); i -= 1) {
    const { of: run, shut, cost } = walk;
    // The rows behind their run's line take nothing of the frame, and none of them is
    // looked at: on to the next row of the run that stands under the line, or to the
    // line, which stands where the run begins, over what is drawn of it.
    const next = walk.at;
    if (next < i) {
      n += cost;
      from = next + 1;
      i = next + 1;
      if (next < run.start) line(run, false, run.start);
      continue;
    }
    if (anew > 0 && (Date.now() - began > budget || left <= 0)) {
      cut = true;
      break;
    }
    let el = views?.mount(rows[i]) ?? null;
    if (!el) {
      // (Behind a row drawn anew it is what that left, as for any row: cut short by it,
      // the frame ends, and the next one has no such row before this one.)
      const plain = anew === 0 && Boolean(views?.plain(rows[i]));
      if (plain && lost === 0) {
        // (The same walk, on from this row: what the frame goes on to draw.)
        const ahead = walk.again();
        for (let j = i, m = n; j >= floor && ahead.step(j, m, limit); j -= 1) {
          m += ahead.cost;
          if (ahead.at < j) j = ahead.at + 1;
          else if (views.plain(rows[j])) lost += 1;
        }
      }
      const paid = rowBudget(Math.max(plain ? Math.floor(theirs / lost) : left, LEAST), chars);
      el = rowOrError(v, rows[i], paid);
      chars -= paid.read;
      // What is left of the frame's sum cut the row short: it is not shown so. It is the
      // first row of the next frame, with all a row has.
      if (paid.capped && anew > 0) {
        cut = true;
        break;
      }
      // (A row that drew lines of a block drew the block's frame too: a command with
      // its output was counted as 95 calls and took 135.)
      const cost = paid.cost + CAPS.head + (paid.cost > 0 ? CAPS.frame : 0);
      left -= cost;
      if (plain) {
        theirs -= cost;
        lost -= 1;
      }
      if (el && (views?.want(rows[i]) ?? true)) anew += 1;
    }
    from = i;
    // (A row that shows nothing is no child.)
    n += el ? cost : cost - 1;
    if (el) built.push({ row: rows[i], at: i, el });
    if (run && i === run.start) line(run, !shut, i);
  }
  // (The run the oldest row drawn is of begins on an earlier page: its line over the row.)
  const over = from < until ? runAt(from) : null;
  if (over && over.start < from) line(over, unfolded(over), from, true);
  built.reverse();
  let prev = null;
  const users = []; // where the person's messages are among the elements
  const elements = built.map(({ row, el }, index) => {
    const gap = gapBefore(prev, row);
    prev = row;
    if (row.kind === 'user') users.push(index);
    return div()
      .w_full()
      .when(gap > 0, w => w.pt(gap))
      .child(el);
  });
  // `ids`: the row each element draws (none for a folded run's line). `names`: what each
  // element is, a run's line too: the same from frame to frame.
  return {
    elements,
    from,
    cut,
    anew,
    users,
    ids: built.map(b => b.row.id ?? null),
    names: built.map(b => b.row.id ?? b.name),
    marks: built.map(b => b.row.id ?? (b.over ? null : b.name)),
    at: built.map(b => b.at),
    until: reach,
    lines: (a, b) => linesOf(v, rows, a, b),
    held(top, most, upTo) {
      const live = v.session?.state?.items;
      const now = Array.isArray(live) ? live : rows;
      return heldFrom(shapeOf(v, now), top, most, Math.min(upTo, now.length));
    },
    back(until, most) {
      const live = v.session?.state?.items;
      const now = Array.isArray(live) ? live : rows;
      return heldBack(shapeOf(v, now), Math.min(until, now.length), most);
    },
  };
}
