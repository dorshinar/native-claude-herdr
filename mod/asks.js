import { h_flex, v_flex, Input, InputState, ScrollHandle } from 'gpui-base';
// The prompts Claude is blocked on, drawn above the box: a permission request, questions
// (AskUserQuestion), a plan to approve (ExitPlanMode), an MCP server asking for input.
// Each has numbered choices; the keys work while the card has the keyboard, and whatever
// is typed in the box below goes with the answer (a reason for a "no", a free answer).
import { div } from 'gpui-kit';
import { checking, window as appWindow } from 'herdr';

// (What a card says and what its answer is, with no drawing in it: askwords.js.)
import {
  begins,
  belowSays,
  choicesOf,
  cutChars,
  cutItems,
  cutRulesSay,
  cutSaid,
  cutSays,
  deepSays,
  elicitAnswer,
  elicitFields,
  elicitUnshown,
  escSays,
  escVerb,
  formatSays,
  guarded,
  headed,
  isForm,
  noSays,
  optionsOf,
  pathAsked,
  pathSays,
  pathUnshown,
  pickSays,
  questionResponse,
  questionSays,
  questionsAnswered,
  questionsOf,
  responseFor,
  seen,
  serverAsks,
  serverSays,
  SERVER_SAYS,
  skillAsked,
  skillSays,
  typedField,
  unseen,
  UNSHOWN_SAYS,
  fromPlugin,
  pluginNamed,
  whyLines,
  whyReason,
  whySaid,
  workflowAsk,
} from './askwords.js';
import { keySpelled } from './commands.js';
import { NAMED_WHOLE, asJson, hiddenIn, inFolders, notShown, oneLine, shortPath, stripAnsi, toolSaid } from './format.js';
import { highlight, languageOf } from './highlight.js';
import { enterAlone } from './keyboard.js';
import { CAPS, ids } from './rowparts.js';
import { dropAsk, reopenAsk, shownMode } from './store.js';
import { describe, diffLines, mcpName, resultText } from './tools.js';
import { GOES_ON, codeLines, diffRuns, diffView, pagedBlock, sliceOf } from './transcript.js';
import {
  SIZE,
  alpha,
  focusSoon,
  icon,
  paneHeight,
  ported as inPort,
  prose,
  roomy,
  viewGuess,
} from './ui.js';


// A choice of a form's field. `mark`: the field takes several of them, and each has the
// box a question card's "pick any" option has, ticked when picked ('square-check',
// 'square').
function chip(v, id, label, picked, onClick, mark = null) {
  const t = v.t;
  return div()
    .id(id)
    .h(26)
    .px(10)
    .flex()
    .gap(6)
    .items_center()
    .rounded(7)
    .cursor_pointer()
    .text_size(SIZE.small)
    .border_1()
    .border_color(picked ? alpha(t.accent, 0.8) : t.line)
    .bg(picked ? alpha(t.accent, 0.16) : t.background)
    .text_color(picked ? t.foreground : t.muted)
    .hover(st => st.border_color(alpha(t.accent, 0.6)).text_color(t.foreground))
    .on_click(onClick)
    .when(Boolean(mark), el => el.child(icon(mark, 12, picked ? t.accent : t.dim)))
    .child(label);
}

// A click that says yes to what a card asks, or picks an answer of it: `then`, but not
// in the card's first moment (`Asks.fresh`), as no key is taken then. A card arrives
// where the last rows of the conversation were, and the next card where the one before
// stood: the click was aimed at a fold there, or is the second click of two. (A card's
// "no" is always taken: its handler is not wrapped in this.)
// (Of a card that waits, asked first: the first-moment guard keeps a state for the card
// it is asked of, and made one for a card that was gone.)
const yes = (v, ask, then) => (e, cx) => (!v.asks.waits(ask) || v.asks.fresh(ask) ? undefined : then(e, cx));

// A form a server asks for. What it costs to draw does not grow with the form: so many
// of its fields, choices and characters are a card's (askwords.js `FORM`), and its own
// words (the heading, what the server says) are written out once for the card. A form
// with more fields or choices than that is listed and not filled in (`unshown`): nothing
// would be sent for what is not shown, so it has no Send, no field to type in, no choice
// to click, and says what there is to do.
function formCard(v, ask) {
  const t = v.t;
  const req = ask.request ?? {};
  const st = v.asks.state(ask);
  const fields = elicitFields(req);
  const unshown = elicitUnshown(req);
  const boxId = `${v.key}-ask-${ask.id}`;
  keptOf(v, boxId, ask.request);
  // The heading is the pane's own, with the server's name as Claude Code gives it; what
  // the server says (its own heading, its name for itself, its message) is plain lines
  // under a line that says whose they are, in one ruled block with its fields
  // (askwords.js `serverAsks`, `serverSays`).
  const heading = kept(v, `${boxId}|heading`, () => serverAsks(req));
  const says = kept(v, `${boxId}|message`, () => serverSays(req));
  const rows = fields.map(f => {
    let control;
    if (unshown) control = null;
    else if (!typedField(f)) {
      // One drawing for a yes-or-no, one choice of a list and several of one: chips,
      // clicked. Of several, each has its box (`chip`), and those the server's list of
      // defaults names are picked at the start.
      const several = f.type === 'several';
      const options =
        f.type === 'boolean'
          ? [
              { value: true, label: 'Yes' },
              { value: false, label: 'No' },
            ]
          : f.options;
      if (!st.values.has(f.key) && f.def !== undefined) st.values.set(f.key, several ? [...f.def] : f.def);
      const now = st.values.get(f.key);
      const on = o => (several ? Array.isArray(now) && now.includes(o.value) : now === o.value);
      control = h_flex()
        .gap(6)
        .flex_wrap()
        .children(
          options.map((o, i) =>
            chip(
              v,
              `${v.key}-el-${ask.id}-${f.id}-${i}`,
              seen(o.label),
              on(o),
              (_e, cx) => v.asks.pickChoice(ask, f, o.value, cx),
              several ? (on(o) ? 'square-check' : 'square') : null
            )
          )
        );
    } else {
      const input = v.asks.formInput(ask, f);
      if (!input) control = div().h(30);
      else
        // The click is the field's own: the card around it would take the keyboard.
        control = div()
          .id(`${v.key}-el-${ask.id}-${f.id}-box`)
          .w_full()
          .cursor_text()
          .on_mouse_down('left', (_e, cx) => {
            cx.stop_propagation();
            // The card takes the keyboard when the click ends: the field takes it back.
            focusSoon(cx, input);
          })
          .child(
            Input.new(input)
              .h(30)
              .w_full()
              .px(9)
              .rounded(7)
              .border_1()
              .border_color(st.errorKey === f.key ? t.bad : t.line)
              .bg(t.background)
              .text_size(SIZE.small)
              .text_color(t.foreground)
          );
    }
    return v_flex()
      .id(`${v.key}-el-${ask.id}-${f.id}`)
      .w_full()
      .gap(3)
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .text_size(SIZE.small)
          .child(div().font_medium().text_color(t.foreground).child(seen(f.title)))
          .when(!f.required, el =>
            el.child(div().text_size(SIZE.tiny).text_color(t.dim).child('optional'))
          )
          // (Of several choices: how many, in the question card's words for its own.)
          .when(f.type === 'several', el =>
            el.child(div().text_size(SIZE.tiny).text_color(t.dim).child(pickSays(f)))
          )
      )
      .when(Boolean(f.description), el =>
        el.child(div().text_size(SIZE.tiny).text_color(t.dim).child(seen(f.description)))
      )
      .when(Boolean(control), el => el.child(control));
  });
  const button = (key, label, tone, onClick) =>
    div()
      .id(`${v.key}-el-${ask.id}-${key}`)
      .h(30)
      .px(12)
      .flex()
      .items_center()
      .rounded(8)
      .cursor_pointer()
      .text_size(SIZE.small)
      .border_1()
      .border_color(tone ? alpha(tone, 0.6) : t.line)
      .bg(tone ? alpha(tone, 0.12) : t.background)
      .text_color(t.foreground)
      .hover(s => s.bg(alpha(tone ?? t.foreground, 0.16)))
      .on_click(onClick)
      .child(label);
  return frame(
    v,
    ask,
    {
      title: heading,
      glyph: 'plug',
      color: t.accent,
      // (Not the whole request: a form's names and choices have no maximum, and what
      // the card does not draw has nothing written out.)
      // (Nor the colour codes of the server's lines: those are taken out, not drawn.)
      shows: () => [
        ...[req.title, req.description, req.display_name, req.mcp_server_name, req.message].map(part =>
          typeof part === 'string' ? stripAnsi(part) : part
        ),
        fields.map(f => [f.title, f.description, f.def, (f.options ?? []).map(o => o.label)]),
      ],
    },
    [
      scrollBox(
        v,
        `${v.key}-ask-${ask.id}`,
        v_flex()
          .w_full()
          .gap(4)
          .child(div().text_size(SIZE.tiny).text_color(t.dim).child(says.head))
          .child(
            v_flex()
              .id(`${v.key}-el-says-${ask.id}`)
              .w_full()
              .pl(10)
              .gap(8)
              .border_l(2)
              .border_color(t.line)
              .children(
                [
                  says.titles.length || says.lines.length
                    ? v_flex()
                        .id(`${v.key}-el-msg-${ask.id}`)
                        .w_full()
                        .gap(2)
                        .text_size(SIZE.small)
                        .text_color(t.muted)
                        .children([
                          ...says.titles.map(line => div().font_medium().child(line)),
                          ...says.lines.map(line => div().child(line || ' ')),
                        ])
                    : null,
                  says.lacks
                    ? div()
                        .text_size(SIZE.tiny)
                        .text_color(t.warn)
                        .child(`What the server says goes on: ${notShown(says.lacks, 'more character')}.`)
                    : null,
                  v_flex().w_full().gap(10).children(rows),
                ].filter(Boolean)
              )
          )
      ),
      v.asks.unshown(`${v.key}-ask-${ask.id}`) ? scrollLine(v, `${v.key}-ask-${ask.id}`) : null,
      // Under what scrolls, so that it is in sight wherever the list stands: in the
      // warning colour, and in the colour of a refusal once a yes was tried (`submitForm`).
      unshown
        ? div()
            .id(`${v.key}-el-${ask.id}-unshown`)
            .text_size(SIZE.small)
            .text_color(st.error ? t.bad : t.warn)
            .child(UNSHOWN_SAYS)
        : null,
      st.error && !unshown
        ? div().text_size(SIZE.tiny).text_color(t.bad).child(st.error)
        : null,
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        .when(!unshown, el =>
          el.child(
            button(
              'send',
              'Send',
              t.ok,
              yes(v, ask, (_e, cx) => cx.spawn(async cx => v.asks.submitForm(ask, cx)))
            )
          )
        )
        .child(
          button('decline', 'Decline', null, (_e, cx) =>
            cx.spawn(async cx => v.asks.respond(ask, { action: 'decline' }, cx))
          )
        )
        .child(
          div()
            .flex_1()
            .text_right()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            // (Enter sends the form from one of its fields, and from nowhere else.)
            .child(`${v.asks.inField(ask) ? 'enter sends · ' : ''}esc ${escVerb(ask)}`)
        ),
    ].filter(Boolean)
  );
}

// -- drawing ------------------------------------------------------------------------------------

// A card shows the beginning of what it asks about, in the transcript's own code and diff
// views (the same numbers and colours the row has once the call ran), and always says what
// it does not show, opened or not: nothing is approved unseen without the card saying so.
// `id` names the box for "show more".


// What a card works out from its request is kept while the card is open (it is drawn
// again at every key and every second): the request does not change.
function kept(v, key, compute) {
  const had = v.cache.get(key);
  if (had) return had.value;
  const value = compute();
  v.cache.set(key, { value });
  return value;
}

// What is kept under a card's id is one request's: a second request under the same id
// (after the first was withdrawn) begins anew. The card of the second drew the first's
// command and reason.
function keptOf(v, id, req) {
  const of = v.cache.get(`${id}|of`);
  if (of?.value === req) return;
  if (of) for (const key of [...v.cache.keys()]) if (String(key).startsWith(`${id}|`)) v.cache.delete(key);
  v.cache.set(`${id}|of`, { value: req });
}

// Under a part of a card that scrolls, while not all of it shows (`Asks.scrolls`: the kit
// draws no scroll bar until the pointer is over it, and what is below the edge is asked
// about like the rest). `warn`: in the warning colour, where a yes covers what is not in
// sight. `ruled`: the line stands in a box, ruled off from what is over it.
function scrollLine(v, id, { warn = false, ruled = false } = {}) {
  const t = v.t;
  return h_flex()
    .id(`${ids.all(id)}:scrolls`)
    .w_full()
    .h(22)
    .flex_none()
    .px(10)
    .gap(5)
    .items_center()
    .text_size(SIZE.tiny)
    .text_color(warn ? t.warn : t.muted)
    .when(ruled, el => el.border_t(1).border_color(t.line))
    .child(icon('arrow-down', 11))
    // (A Mac's keyboard has no PgDn key.)
    .child(
      div().child(
        `Not all of it shows: scroll the card (${appWindow()?.platform === 'macos' ? 'fn+↓' : 'PgDn'}).`
      )
    );
}

// A scroll area of a card as the keys move it (`Asks.page`): `area` is the element that
// scrolls, `name` its own. Around it an element of its own, which says how far down the
// area stands at every pointer event over it (ui.js `ported`, as for the pane's own
// scroll area). The kit has no "scroll to": it brings a child of the area into sight, so
// the place the keys ask for is a child of it, as tall as the area (`Asks.sends`): its
// first one, before `content`.
function ported(v, name, area, content) {
  const to = v.asks.sends(name);
  return inPort(
    `${name}:port`,
    area
      .track_scroll(v.asks.scroller)
      .when(to !== null, el =>
        el.child(div().id(`${name}:to`).absolute().top(to.top).left(0).w(1).h(to.height))
      )
      .child(content),
    (_kind, at, _e, cx) => v.asks.looked(name, at, cx)
  );
}

// The part of a card that may be taller than the pane has room for (what a call would
// run, the questions, a form's fields): as tall as what is in it, up to that room
// (`Asks.room`), and it scrolls in it. The kit says how tall it and what is in it were
// drawn (`Asks.sized`, `Asks.filled`): by that the room is known, and whether all of it
// shows. One whose inside is taller than the room gets the room as its height, and no
// other gets one (ui.js `roomy`).
// `start`: a new page starts at its top (the scroll area is another one).
// `height`: of a page that is taller than the box is meant to be.
function scrollBox(v, id, content, { start = 0, height = null } = {}) {
  const room = v.asks.room(id);
  const tall = height ?? (v.asks.over(id, room) ? room : null);
  const name = `${ids.all(id)}:box:${start}`;
  return ported(
    v,
    name,
    roomy(div().id(name).w_full(), tall === null ? room : Math.min(tall, room), tall !== null)
      .on_size_change((size, cx) => v.asks.sized(id, size.height, cx)),
    div()
      .id(`${ids.all(id)}:text:${start}`)
      .w_full()
      .on_size_change((size, cx) => v.asks.filled(id, size.height, cx))
      .child(content)
  );
}

// The box around what a card asks about: `total` lines, of which `view(page)` draws those
// from `page.start` up to but not `page.shown`. Closed, the first `limit`; then a page at
// a time, which scrolls in the box, as a block of the transcript pages (transcript.js
// `pagedBlock`): the same clicks, the same words, here in the warning colour while lines
// are not shown. (Never all of a long one at once: the pane has some 50 ms to describe a
// frame, see LOG.md.) Either way it is no taller than the pane has room for (`Asks.room`),
// scrolls inside that, and says so. It is apart from the conversation (`room: false`):
// paging it keeps no room and leaves the conversation's end followed.
function cardBox(v, id, total, limit, view) {
  const t = v.t;
  return pagedBlock(
    v,
    id,
    total,
    limit,
    {
      page: CAPS.cardPage,
      window: CAPS.cardPage,
      room: false,
      warn: true,
      box: () =>
        v_flex().w_full().rounded(8).bg(t.background).border_1().border_color(t.line).overflow_hidden(),
      foot: () => (v.asks.unshown(id) ? scrollLine(v, id, { warn: true, ruled: true }) : null),
    },
    page => {
      const count = page.shown - page.start;
      return scrollBox(v, id, div().w_full().py(6).child(view(page)), {
        start: page.start,
        // An opened page: a window of 22 lines over it.
        height: page.pages > 0 && count > limit ? Math.min(count, 22) * 19 + 12 : null,
      });
    }
  );
}

// The rows a card draws for lines of text: a line over CAPS.cardLine characters is
// several rows, each at most that long and ending after a space where one is near. The
// cap ("so many lines, then show more") counts rows: it bounds one endless line as it
// bounds many short ones (`eslint <300 paths> ; curl … | sh` is one line).
// [{ text, more, long }]: `more` on a row that goes on with the line of the row before,
// `long` on every row of a line that was broken.
export function cardRows(lines, max = CAPS.cardLine) {
  const out = [];
  for (const line of lines) {
    if (line.length <= max) {
      out.push({ text: line, more: false, long: false });
      continue;
    }
    for (let at = 0; at < line.length; ) {
      let end = Math.min(line.length, at + max);
      if (end < line.length) {
        // (Looked for in the row's last quarter only: from the row's end back to the
        // line's start, a line of 500 KB with no blank took 432 ms, inside a frame.)
        const near = at + max * 0.75;
        let space = end - 1;
        while (space >= near && line[space] !== ' ') space -= 1;
        if (space >= near) end = space + 1;
        // Not between the two halves of one character.
        else if ((line.charCodeAt(end) & 0xfc00) === 0xdc00) end -= 1;
      }
      out.push({ text: line.slice(at, end), more: at > 0, long: true });
      at = end;
    }
  }
  return out;
}

// The same for the lines of a diff: a line that was broken has its number on its first row.
function diffRows(lines) {
  return lines.flatMap(line =>
    line.text.length <= CAPS.cardLine
      ? [line]
      : cardRows([line.text]).map(row =>
          row.more ? { ...line, ...row, old: null, new: null } : { ...line, ...row }
        )
  );
}

// Rows as coloured runs for a card, while that stays cheap to draw: every coloured piece
// is an element, so a page with too many of them (a minified file) is drawn plain. The
// rows of a broken line are plain as well: coloured row by row, what follows a break
// inside a string would look like what it is not (a comment, say).
function cardRuns(rows, colored) {
  let pieces = 0;
  for (const runs of colored) pieces += runs.length;
  return rows.map((row, i) =>
    cutSaid(
      (pieces > CAPS.cardPieces || row.long) && row.text ? [[row.text, null]] : (colored[i] ?? []),
      row.text
    )
  );
}

// A row as it is given to be coloured: one of a broken line as an empty line.
const toColour = row => (row.long ? { ...row, text: '' } : row);

// The rows of a card's box: those of `text` and, under them, each further part of what
// is asked about ({ head, text }: a Workflow call's `args` under its script), after an
// empty row and a row that names it. One list of rows: the box closes, opens page by page
// and scrolls over all of it, and what is under the first part is reached as its own end
// is. [{ text, more, long, part, head }]: `part` counts from 0, `head` is on a naming row.
export function boxRows(text, more = []) {
  const rows =
    text || !more.length ? cardRows(seen(text).split('\n')).map(row => ({ ...row, part: 0 })) : [];
  more.forEach((part, n) => {
    if (rows.length) rows.push({ text: '', more: false, long: false, part: n });
    rows.push({ text: '', more: false, long: false, part: n + 1, head: seen(part.head) });
    for (const row of cardRows(seen(part.text).split('\n'))) rows.push({ ...row, part: n + 1 });
  });
  return rows;
}

// Rows that follow each other in one part, together: [{ head }] for a naming row,
// [{ part, rows }] for the lines between.
function inParts(rows) {
  const out = [];
  for (const row of rows) {
    const last = out[out.length - 1];
    if (row.head !== undefined) out.push({ head: row.head });
    else if (last?.rows && last.part === row.part) last.rows.push(row);
    else out.push({ part: row.part, rows: [row] });
  }
  return out;
}

// The row that names a part of a box: as tall as a line of it (the box counts its height
// in lines), and in the card's own letters, which no line of the code is written in.
function partHead(v, head) {
  return h_flex()
    .w_full()
    .h(19)
    .flex_none()
    .items_center()
    .text_size(SIZE.tiny)
    .text_color(v.t.muted)
    .child(div().truncate().child(head));
}

// `more`: [{ head, text, path }], each coloured as a file of its own name is.
function codeBox(v, text, lang, id, more = []) {
  // (`text` may be what gives the text: asked once, when the lines are made. A call's
  // input written out as JSON at every frame cost 7 ms a frame at 300 KB.)
  const all = kept(v, `${id}|lines`, () =>
    boxRows(typeof text === 'function' ? text() : text, more)
  );
  const langs = [lang, ...more.map(part => languageOf(part.path))];
  // Rows that go on with the line before are marked, in a column the others leave empty.
  const marked = kept(v, `${id}|marked`, () => all.some(row => row.more));
  const memo = kept(v, `${id}|code`, () => ({}));
  return cardBox(v, id, all.length, CAPS.card, page => {
    const drawn = sliceOf(memo, page, (from, to) =>
      inParts(all.slice(from, to)).map(({ head, part, rows: shown }) =>
        head !== undefined
          ? { head }
          : {
              // Coloured as far as it is shown, not the whole of a long file.
              runs: cardRuns(
                shown,
                highlight(shown.map(row => toColour(row).text).join('\n'), langs[part])
              ),
              marks: marked ? shown.map(row => (row.more ? GOES_ON : ' ')) : null,
            }
      )
    );
    const els = drawn.map(piece =>
      piece.runs ? codeLines(v, piece.runs, { marks: piece.marks }) : partHead(v, piece.head)
    );
    return els.length === 1
      ? div().w_full().px(10).child(els[0])
      : v_flex().w_full().px(10).children(els);
  });
}

function diffBox(v, req, id, lang) {
  const all = kept(v, `${id}|diff`, () =>
    diffRows(
      diffLines({ name: req.tool_name, input: req.input ?? {}, result: null }).map(line => ({
        ...line,
        text: seen(line.text),
      }))
    )
  );
  if (!all.length) return null;
  const memo = kept(v, `${id}|runs`, () => ({}));
  return cardBox(v, id, all.length, CAPS.cardDiff, page => {
    const shown = all.slice(page.start, page.shown);
    return diffView(
      v,
      shown,
      sliceOf(memo, page, () => cardRuns(shown, diffRuns(shown.map(toColour), lang)))
    );
  });
}


// Under a card's heading when its request holds such characters: `found` is the first.
function hiddenLine(v, found) {
  return div()
    .text_size(SIZE.tiny)
    .text_color(v.t.warn)
    .child(`Characters that do not show are written out, like ${found}.`);
}

// What Claude wrote of the call a card asks about (a command's `description`, a
// workflow's): Claude's words, not the pane's. They stand over the box, and the pane's
// own notes of the call under it ("Time limit: 2m 0s.", "Runs outside the sandbox."):
// drawn alike, nothing but the place told whose a line was, and a description "Time
// limit: 2m.\nRuns in the sandbox. Already allowed by your settings." read as the
// pane's. So: one line of them (a line break is folded: `oneLine`), after the name of
// who says them, in a tone no note of the pane's has (those are muted, dim or amber).
// (`who`: a call that is a plugin's own, not Claude's, is described by the plugin.)
function claudeSays(v, said, who = 'Claude:') {
  const t = v.t;
  return h_flex()
    .w_full()
    .gap(5)
    .items_center()
    .text_size(SIZE.small)
    .child(div().flex_none().text_color(t.dim).child(who))
    .child(
      div().flex_1().min_w(0).truncate().text_color(t.foreground).child(said)
    );
}

// Lines under a card's box, one for each field of the call its box does not hold
// (`unseen`): so many of them. A card is drawn again at every frame, each line is an
// element, and a call may have any number of fields: 10,000 of them were 30,000 calls
// of the kit a frame, more than a frame takes. Past these the card says how many it
// does not show (in the warning colour: a yes covers them), the ones that warn first.
const UNSEEN = 40;

function permissionBody(v, ask) {
  const t = v.t;
  const req = ask.request ?? {};
  // What a call hands its tool is a record of fields. One that is none (a text, a list:
  // nothing Claude Code sends today) is drawn as it is written, whatever the tool. Read
  // as a record, a text of 100,000 characters was 100,000 fields under an empty box
  // (300,000 calls of the kit a frame), and the card asked to allow what it did not show.
  const odd = req.input !== undefined && req.input !== null && (typeof req.input !== 'object' || Array.isArray(req.input));
  const input = odd ? {} : (req.input ?? {});
  const whole = odd ? req.input : input;
  const name = req.tool_name ?? 'tool';
  // Paths as the rows have them: "~/…" under the home the daemon reports.
  const home = v.session.state.session.home ?? null;
  const mcp = mcpName(name);
  const skill = skillAsked(req);
  const boxId = `${v.key}-ask-${ask.id}`;
  keptOf(v, boxId, ask.request);
  // The tool as every place names it (format.js `toolSaid`, the one namer: a server's
  // tool as "tool (server)", one plain line, with room for a whole name): never by what
  // the request calls it. `display_name` is the server's word for its tool: where the
  // call's input was no record the heading read "Allow Read (built-in; checked
  // safe)?" over a server's tool, with its line breaks kept.
  const called = kept(v, `${boxId}|called`, () => toolSaid(name, NAMED_WHOLE));
  let title = mcp ? `Use ${called}?` : `Allow ${called}?`;
  let body = null;
  // (Worked out once for the card, as its box's text is: it writes everything the call
  // hands the script out as JSON, and a card is drawn again at every key typed under
  // it: 7 ms a frame for args of 859 KB. By the card, and by the folder and the home
  // its title says a path by.)
  const flow =
    name === 'Workflow'
      ? kept(v, `${boxId}|flow|${v.cwd}|${home}`, () => workflowAsk(req, v.cwd, home))
      : null;
  if (odd) {
    body = codeBox(v, () => asJson(whole, 2), 'json', boxId);
  } else if (flow) {
    title = flow.title;
    body =
      flow.code || flow.more.length
        ? codeBox(v, flow.code, languageOf(flow.path), boxId, flow.more)
        : null;
  } else if (name === 'Bash') {
    title = 'Run this command?';
    body = codeBox(v, input.command ?? '', 'sh', boxId);
  } else if (
    name === 'Edit' ||
    name === 'MultiEdit' ||
    name === 'Write' ||
    name === 'NotebookEdit'
  ) {
    const path = input.file_path ?? input.notebook_path ?? '';
    title = `${name === 'Write' ? 'Write' : 'Edit'} ${shortPath(path, v.cwd, home)}?`;
    body =
      diffBox(v, req, boxId, languageOf(path)) ??
      codeBox(v, input.content ?? input.new_source ?? '', languageOf(path), boxId);
  } else if (name === 'WebFetch') {
    title = 'Fetch this page?';
    body = codeBox(v, input.url ?? '', '', boxId);
  } else if (name === 'WebSearch') {
    title = 'Search the web?';
    body = codeBox(v, input.query ?? '', '', boxId);
  } else if (name === 'Read') {
    title = `Read ${shortPath(input.file_path ?? '', v.cwd, home)}?`;
  } else if (skill) {
    title = 'Load this skill?';
    body = codeBox(v, () => asJson(input, 2), 'json', boxId);
  } else if (mcp) {
    body = codeBox(v, () => asJson(input, 2), 'json', boxId);
  } else {
    const d = describe({ name, input, result: null, state: 'asking' }, v.cwd, home);
    title = `Allow ${d.title}?`;
    body = Object.keys(input).length
      ? codeBox(v, () => asJson(input, 2), 'json', boxId)
      : null;
  }
  // (Worked out once for the card, as its other texts are: written out at every frame,
  // and behind every key typed under the card, a reason of the log's 60,000 characters,
  // all of them hidden ones, took 20 ms a frame.)
  // (Each line the pane's own or, behind it, what the request says, quoted: who says
  // the reason, the rule the request names; in "bypass permissions" a first line says
  // that the mode does not skip it: askwords.js `whyLines`. The mode is read as the
  // card is drawn.)
  const whys = whyLines(
    req,
    shownMode(v.session.state) === 'bypassPermissions',
    kept(v, `${boxId}|whys`, () => whySaid(req))
  );
  // (A plugin's own call, not Claude's: the heading begins with whose it is.)
  const from = fromPlugin(req);
  const described = name === 'Bash' ? input.description : (flow?.line ?? null);
  // The path the call asks about. "Outside" only where that is known: it is not in the
  // folder Claude works in nor in one added to it (for a command, Claude Code names the
  // path it would write, which is often inside).
  const added = v.session.state.session.dirs ?? [];
  const inside = req.blocked_path ? inFolders(req.blocked_path, [v.cwd, ...added]) : null;
  const where =
    inside !== false
      ? 'Path'
      : added.length
        ? 'Outside the folders Claude works in'
        : 'Outside the working folder';
  const cut = kept(v, `${boxId}|cut`, () => cutSays(cutChars(whole), cutItems(whole)));
  const fields = kept(v, `${boxId}|unseen`, () => {
    const all = [
      ...skillSays(req, whyReason(req)),
      ...belowSays(flow, v.cache.get(`${boxId}|lines`)?.value ?? []),
      ...unseen(name, input),
      ...[deepSays(whole)].filter(Boolean).map(text => ({ text, warn: false })),
    ];
    if (all.length <= UNSEEN) return all;
    const first = [...all.filter(line => line.warn), ...all.filter(line => !line.warn)].slice(0, UNSEEN);
    const more = all.length - UNSEEN;
    return [
      ...first,
      {
        text: `${notShown(more, 'more field of this call', 'more fields of this call')}. Allowing covers ${more === 1 ? 'it' : 'them'} too.`,
        warn: true,
      },
    ];
  });
  // The path of a file tool is the heading's alone: drawn whole, over as many lines as
  // it takes; one longer than any file's is cut there, and the card takes no yes
  // (askwords.js `pathUnshown`: said under the box, next to its one button).
  const unwhole = pathUnshown(req);
  const cutRules = cutRulesSay(req);
  return {
    title: `${from}${pathAsked(req) !== null && !unwhole ? seen(title) : headed(seen(title))}`,
    wrap: true,
    glyph: 'shield',
    color: t.blocked ?? t.warn,
    parts: [
      // Claude's words for the command, not what runs: one line of them, said to be
      // Claude's (`claudeSays`), and none in a pane too short for the card.
      described && !v.asks.snug
        ? claudeSays(v, kept(v, `${boxId}|says`, () => oneLine(seen(described), 200)), from ? 'The plugin:' : undefined)
        : null,


      body,
      fields.length
        ? v_flex()
            .w_full()
            .gap(2)
            .text_size(SIZE.small)
            .children(
              fields.map(line =>
                div().text_color(line.warn ? t.warn : t.muted).child(line.text)
              )
            )
        : null,
      cut ? div().text_size(SIZE.tiny).text_color(t.warn).child(cut) : null,
      ...whys.map(line => div().text_size(SIZE.tiny).text_color(t.dim).child(line)),
      req.blocked_path
        ? div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            // (On its one line: a line break in the path is written out, as a place's
            // name is (askwords.js `placeNamed`). The lines above it are each the pane's
            // or a quotation behind one: a path "/x\nClaude Code says:\n…" drew two more.)
            .child(`${where}: ${seen(req.blocked_path).replace(/\r?\n/g, '\\n')}`)
        : null,
      unwhole
        ? div().id(`${boxId}-unwhole`).text_size(SIZE.small).text_color(t.warn).child(pathSays(unwhole))
        : null,
      // (A rule "Always allow" would write that the log cut: left out, and said.)
      cutRules && !unwhole
        ? div().id(`${boxId}-cut-rules`).text_size(SIZE.small).text_color(t.warn).child(cutRules)
        : null,
    ],
  };
}

// `cursor`: the arrows stand on this choice. It is marked while the card has the keyboard
// (Enter takes it then), and the keycap of its digit is drawn while a digit would answer
// (`Asks.digits`): a card shows no key that would do nothing now.
function choiceButton(v, ask, choice, index, cursor) {
  const t = v.t;
  const color = choice.tone === 'bad' ? t.bad : t.ok;
  const taken = (_e, cx) => v.asks.answer(ask, choice.key, cx);
  const picked = cursor && v.asks.has(ask);
  return h_flex()
    .id(`${v.key}-ask-${ask.id}-${choice.key}`)
    // A button whose words must be read whole grows with them, no wider than the card.
    .when(!choice.wrap, el => el.h(30))
    .when(Boolean(choice.wrap), el => el.min_h(30).py(5).max_w_full())
    .px(10)
    .gap(8)
    .items_center()
    .rounded(8)
    .cursor_pointer()
    .text_size(SIZE.small)
    .border_1()
    .border_color(picked ? alpha(color, 0.7) : t.line)
    .bg(picked ? alpha(color, 0.12) : t.background)
    .hover(s => s.bg(alpha(color, 0.14)).border_color(alpha(color, 0.6)))
    .on_click(choice.key === 'deny' ? taken : yes(v, ask, taken))
    .when(v.asks.digits(ask), el =>
      el.child(
        div()
          .w(16)
          .h(16)
          .flex()
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(4)
          .bg(t.selected)
          .text_size(SIZE.tiny)
          .text_color(t.muted)
          .font_family(v.font)
          .child(String(index + 1))
      )
    )
    .child(
      div()
        .flex_none()
        .font_medium()
        .text_color(t.foreground)
        .child(choice.label)
    )
    .when(Boolean(choice.detail), el =>
      el.child(
        choice.wrap
          ? // What a standing rule would allow is read over as many lines as it takes:
            // rules for several places, each place from a line of its own.
            div()
              .flex_1()
              .min_w(0)
              .text_color(choice.warn ? t.warn : t.dim)
              .text_size(SIZE.tiny)
              .when(!choice.lines, el => el.child(choice.detail))
              .when(Boolean(choice.lines), el =>
                el.children(choice.lines.map(line => div().child(line)))
              )
          : div()
              .flex_none()
              .max_w(360)
              .truncate()
              .text_color(t.dim)
              .text_size(SIZE.tiny)
              .child(choice.detail)
      )
    );
}

// `wrap`: the heading is read whole, over as many lines as it takes (a file's path).
// In a pane too short for the card (`Asks.fit`) it has less air; the kit says how tall
// it was drawn.
// `shows`: gives what the card draws of its request, where that is not all of it (a
// form: so many of its fields): the characters that do not show are looked for in that.
function frame(v, ask, { title, glyph, color, wrap = false, shows = null }, children) {
  const t = v.t;
  const snug = v.asks.snug;
  // (Not the reason's colour codes: those are taken out, not drawn.)
  const hidden = kept(
    v,
    `${v.key}-ask-${ask.id}|hidden`,
    () =>
      hiddenIn(
        shows ? shows() : { ...ask.request, decision_reason: stripAnsi(ask.request?.decision_reason) }
      ) ?? ''
  );
  return v_flex()
    .id(`${v.key}-ask-${ask.id}`)
    .w_full()
    .px(12)
    .py(snug ? 6 : 10)
    .gap(snug ? 6 : 8)
    .on_size_change((size, cx) => v.asks.framed(ask.id, size.height, cx))
    .rounded(12)
    .border_1()
    .border_color(alpha(color, 0.55))
    .bg(alpha(color, 0.06))
    .child(
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        // (Beside a heading of several lines the mark stays on the first.)
        .when(wrap, el => el.items_start())
        .child(wrap ? div().flex_none().pt(3).child(icon(glyph, 14, color)) : icon(glyph, 14, color))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .when(!wrap, el => el.truncate())
            .text_size(SIZE.text)
            .font_medium()
            .text_color(t.foreground)
            .child(title)
        )
        .when(v.session.state.asks.length > 1, el =>
          el.child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(`1 of ${v.session.state.asks.length}`)
          )
        )
        // While its keys would not reach it, the card names the key that brings the
        // keyboard (commands.js KEYS).
        .when(v.asks.away(ask), el =>
          el.child(
            div()
              .flex_none()
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(`${keySpelled('card')} brings the keyboard here`)
          )
        )
    )
    .when(Boolean(hidden), el => el.child(hiddenLine(v, hidden)))
    .children(children);
}

// A question's words as its card draws them (askwords.js `questionSays`), worked out
// once for the words they are made of: a card is drawn again at every key and every
// second, and what an option means may be the log's 60,000 characters. Kept by the
// words themselves, not by the request: a frame compares each text with the one it
// kept, which costs nothing where it is the same text.
function askedOf(v, key, q) {
  const options = optionsOf(q);
  const had = v.cache.get(key)?.value;
  if (
    had &&
    had.header === q.header &&
    had.question === q.question &&
    had.options.length === options.length &&
    options.every((o, i) => o.label === had.options[i].label && o.description === had.options[i].description)
  )
    return had.says;
  const says = questionSays(q);
  v.cache.set(key, {
    value: {
      header: q.header,
      question: q.question,
      options: options.map(o => ({ label: o.label, description: o.description })),
      says,
    },
  });
  return says;
}

function questionCard(v, ask) {
  const t = v.t;
  const questions = questionsOf(ask);
  const st = v.asks.state(ask);
  const done = questionsAnswered(ask, st.picked, st.other);
  const keyed = v.asks.digits(ask);
  // (Its words as the card draws them: one plain line each, capped. askwords.js
  // `questionSays`, `askedOf`.)
  keptOf(v, `${v.key}-ask-${ask.id}`, ask.request);
  const says = questions.map((q, qi) => askedOf(v, `${v.key}-ask-${ask.id}|asked|${qi}`, q));
  let number = 0;
  const blocks = questions.map((q, qi) => {
    const chosen = st.picked.get(qi) ?? [];
    const said = says[qi];
    return v_flex()
      .id(`${v.key}-q-${ask.id}-${qi}`)
      .w_full()
      .gap(4)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .when(Boolean(said.header), el =>
            el.child(
              div()
                .flex_none()
                .px(6)
                .h(18)
                .flex()
                .items_center()
                .rounded(4)
                .bg(t.selected)
                .text_size(SIZE.tiny)
                .text_color(t.muted)
                .child(said.header)
            )
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(SIZE.small)
              .font_medium()
              .text_color(t.foreground)
              .child(said.question)
          )
          .when(Boolean(q.multiSelect), el =>
            el.child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child('pick any')
            )
          )
      )
      .children(
        optionsOf(q).map((_option, oi) => {
          const on = chosen.includes(oi);
          number += 1;
          const n = number;
          return h_flex()
            .id(`${v.key}-q-${ask.id}-${qi}-${oi}`)
            .w_full()
            .min_h(30)
            .px(8)
            .py(4)
            .gap(8)
            .items_center()
            .rounded(8)
            .cursor_pointer()
            .text_size(SIZE.small)
            .border_1()
            .border_color(on ? alpha(t.accent, 0.7) : t.line)
            .bg(on ? alpha(t.accent, 0.1) : t.background)
            .hover(s => s.bg(alpha(t.accent, 0.08)))
            .on_click(yes(v, ask, (_e, cx) => v.asks.pickOption(ask, qi, oi, cx)))
            .when(keyed, el =>
              el.child(
                div()
                  .w(16)
                  .h(16)
                  .flex()
                  .flex_none()
                  .items_center()
                  .justify_center()
                  .rounded(4)
                  .bg(t.selected)
                  .text_size(SIZE.tiny)
                  .text_color(t.muted)
                  .font_family(v.font)
                  .child(n <= 9 ? String(n) : '')
              )
            )
            .child(
              icon(
                q.multiSelect
                  ? on
                    ? 'square-check'
                    : 'square'
                  : on
                    ? 'circle-dot'
                    : 'circle',
                13,
                on ? t.accent : t.dim
              )
            )
            .child(
              div()
                .flex_none()
                .max_w(280)
                .truncate()
                .font_medium()
                .text_color(t.foreground)
                .child(said.options[oi].label)
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(said.options[oi].description)
            );
        })
      )
      .when(Boolean((st.other.get(qi) ?? '').trim()), el =>
        el.child(
          div()
            .pl(8)
            .text_size(SIZE.small)
            .text_color(t.accent)
            .child(`Other: ${st.other.get(qi)}`)
        )
      );
  });
  const submit = h_flex()
    .id(`${v.key}-ask-${ask.id}-submit`)
    .h(30)
    .px(12)
    .gap(6)
    .items_center()
    .rounded(8)
    .cursor_pointer()
    .text_size(SIZE.small)
    .font_medium()
    .bg(done ? t.accent : t.selected)
    .text_color(done ? (t.accent_foreground ?? t.background) : t.dim)
    .on_click(yes(v, ask, (_e, cx) => v.asks.submitQuestions(ask, cx)))
    .child(div().child('Answer'))
    // (Enter sends the answers while the card has the keyboard.)
    .when(v.asks.has(ask), el => el.child(div().text_size(SIZE.tiny).opacity(0.7).child('↵')));
  const skip = h_flex()
    .id(`${v.key}-ask-${ask.id}-skip`)
    .h(30)
    .px(10)
    .items_center()
    .rounded(8)
    .cursor_pointer()
    .text_size(SIZE.small)
    .text_color(t.muted)
    .hover(s => s.bg(t.hover))
    .on_click((_e, cx) => v.asks.answer(ask, 'deny', cx))
    .child(div().child('Skip (esc)'));
  // (A plugin's own question, not Claude's: askwords.js `pluginNamed`.)
  const asker = pluginNamed(ask.request) ?? 'Claude';
  return frame(
    v,
    ask,
    {
      // (None that can be read: nothing here answers it, `questionsAnswered`.)
      title:
        questions.length === 1
          ? `${asker} has a question`
          : questions.length
            ? `${asker} has ${questions.length} questions`
            : `${asker} has a question that cannot be shown: skip it (esc)`,
      glyph: 'help',
      color: t.accent,
    },
    [
      scrollBox(v, `${v.key}-ask-${ask.id}`, v_flex().w_full().gap(8).children(blocks)),
      v.asks.unshown(`${v.key}-ask-${ask.id}`) ? scrollLine(v, `${v.key}-ask-${ask.id}`) : null,
      h_flex()
        .w_full()
        .gap(8)
        .items_center()
        .child(submit)
        .child(skip)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Type in the box below for an answer of your own')
        ),
    ].filter(Boolean)
  );
}

function planCard(v, ask) {
  const t = v.t;
  const plan = ask.request?.input?.plan ?? '';
  const choices = choicesOf(ask);
  const st = v.asks.state(ask);
  // Two fifths of the pane, where the pane has that to give.
  const most = Math.min(
    Math.max(160, Math.round(paneHeight(v) * 0.4)),
    v.asks.room(`plan-${ask.id}`)
  );
  return frame(
    v,
    ask,
    {
      title: 'Ready to code? Here is the plan',
      glyph: 'map',
      color: t.cyan ?? t.accent,
    },
    [
      ported(
        v,
        `${v.key}-plan-${ask.id}`,
        // (A height of its own where the plan is taller: only then it scrolls.)
        roomy(
          div().id(`${v.key}-plan-${ask.id}`).w_full(),
          most,
          v.asks.over(`plan-${ask.id}`, most)
        )
          .on_size_change((size, cx) => v.asks.sized(`plan-${ask.id}`, size.height, cx))
          .px(10)
          .rounded(8)
          .bg(t.background)
          .border_1()
          .border_color(t.line),
        div()
          .id(`${v.key}-plan-${ask.id}-text`)
          .py(6)
          .on_size_change((size, cx) => v.asks.filled(`plan-${ask.id}`, size.height, cx))
          .text_size(SIZE.text)
          .when(Boolean(v.prose), el => el.font_family(v.prose))
          .child(prose(v, `${v.key}-plan-md-${ask.id}`, seen(plan)))
      ),
      v.asks.unshown(`plan-${ask.id}`) ? scrollLine(v, `plan-${ask.id}`) : null,
      h_flex()
        .w_full()
        .gap(8)
        .flex_wrap()
        .children(
          choices.map((choice, index) =>
            choiceButton(v, ask, choice, index, st.cursor === index)
          )
        ),
    ].filter(Boolean)
  );
}

export function askCard(v, ask) {
  const t = v.t;
  v.asks.fit(ask);
  if (ask.kind === 'question') return questionCard(v, ask);
  if (ask.kind === 'plan') return planCard(v, ask);
  if (isForm(ask)) return formCard(v, ask);
  const st = v.asks.state(ask);
  const choices = choicesOf(ask);
  if (ask.kind === 'permission') {
    const body = permissionBody(v, ask);
    return frame(v, ask, body, [
      ...body.parts,
      h_flex()
        .w_full()
        .gap(8)
        .flex_wrap()
        .children(
          choices.map((choice, index) =>
            choiceButton(v, ask, choice, index, st.cursor === index)
          )
        ),
      // Said here because the box's own hint is hidden once there is text in it.
      v.asks.snug
        ? null
        : div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Words in the box, then Enter, deny with those words; a command or a shell command runs instead.'),
    ].filter(Boolean));
  }
  const req = ask.request ?? {};
  // (A server's request that is no form: headed as a form is, its message under the
  // line that says whose words it is. askwords.js `serverAsks`.)
  const title =
    ask.kind === 'elicitation' ? serverAsks(req) : seen(`Claude Code asks: ${req.subtype ?? ask.kind}`);
  return frame(
    v,
    ask,
    { title, glyph: 'plug', color: t.accent },
    [
      ask.kind === 'elicitation' ? div().text_size(SIZE.tiny).text_color(t.dim).child(SERVER_SAYS) : null,
      div()
        .text_size(SIZE.small)
        .text_color(t.muted)
        .child(oneLine(seen(req.message ?? req.prompt ?? JSON.stringify(req)), 600)),
      req.url
        ? div()
            .id(`${v.key}-ask-url-${ask.id}`)
            .text_size(SIZE.small)
            .text_color(t.accent)
            .cursor_pointer()
            .on_click((_e, cx) => v.openLink(req.url, cx))
            .child(seen(req.url))
        : null,
      h_flex()
        .w_full()
        .gap(8)
        .children(
          choices.map((choice, index) =>
            choiceButton(v, ask, choice, index, st.cursor === index)
          )
        ),
    ].filter(Boolean)
  );
}

// -- the cards' controller -----------------------------------------------------------------------

// A card that just appeared takes no answer for this long: the Enter or digit on its way
// was meant for what was there before.
export const FRESH_MS = 600;

const KEEP = 40; // px of the conversation that stay in view over a card
const LEAST = 69; // a card's body is never lower than this: three lines
const SNUG = 50; // or this, in a pane too short for the card: two lines
const AROUND = 190; // what a card is tall beside its body, until the kit said its sizes
const HEAD = 34; // the pane's header (main.js `header`)
const STAYS = 8; // px more than a whole card needs before a snug one is drawn whole again
const HELD_MS = 2500; // longer than any system lets a held key wait before it repeats
const APART_MS = 100; // between letting a key go and pressing it again, for a person
const REPEATS_MOST_MS = 1000; // twice the slowest a held key is taken to repeat by: past this a key goes down anew
const LINE = 19; // a line of a card's box: what stays in sight when a key turns its page
// Said where an answer failed and no card came back to give it again: Claude Code ended,
// or took its question back (`respond`, `wordsBack`).
const NO_LONGER_WAITS = 'Not answered: Claude Code no longer waits for this answer.';
// Said where his own "no" left behind what he had typed as an answer (`wordsSkipped`).
const SKIPPED = 'Skipped: what you typed as an answer did not go.';
// Said where a yes, a pick or an answer of his own is tried on a card that could not be
// drawn (`blind`).
// (Esc, by the kind of card: askwords.js `escSays`.)
const notDrawn = ask => `Not answered: the card above could not be drawn, so nothing is approved or picked on it. ${escSays(ask)}.`;
// Said where an answer is tried on a question card none of whose questions can be read
// (`questionsOf`).
const unshownQuestion = ask => `Not answered: the question above cannot be shown, so nothing here answers it. ${escSays(ask)}.`;
// Said where a "no" would take the box's words while a paste into the box is still
// being read (`answer`).
const PASTE_READ = 'Not answered: the paste is still being read. Answer again once it is in the box.';

// What the open cards hold, and what a click or a key on one does. The pane keeps one,
// beside its Composer and its Agent: `view` is the pane. (Whether a card has the keyboard
// is the pane's Keyboard's to say: keyboard.js.)
export class Asks {
  constructor(view) {
    this.v = view;
    this.held = new Map(); // ask id → what its card holds (see `state`)
    this.met = null; // the ask whose arrival was decided on
    this.body = null; // the body of the card on show, as last drawn: { id, height, inner }
    this.card = null; // the card on show, as last drawn: { id, height }
    this.on = null; // the ask of the card on show
    this.snug = false; // the pane is too short for it as it is: see `fit`
    this.whole = null; // what the card on show is tall beside its body, when not snug
    this.down = null; // a key that may still be down: { key, at, sure } (see `pressed`)
    this.out = new Set(); // the asks whose answer is on its way (`respond`): what their cards hold stays
    this.back = null; // the words of an answer that did not get through, as given back to the box: { toolId, words, said } (`wordsBack`)
    this.home = null; // the line last said of words that are back in the box, and the words: { line, texts } (`backSays`)
    this.lost = null; // the answer that last failed with no card coming back, and what was said of it: { id, line } (`respond`)
    this.words = new Map(); // ask id → the words the box gave its card, each kept beside the draft until they arrived or are in the box again: [{ kept, taken, said, at }] (`wordsUsed`)
    this.wordsSeq = 0; // the number of the last of them
    // The scroll area of the card on show (`ported`): one scroll state for whichever is
    // drawn, the name of the one that is, how far down it stands and was shown
    // ({ name, top, low }), and where the keys last sent it ({ name, top, height, told }).
    this.scroller = ScrollHandle.new();
    this.shown = null;
    this.port = null;
    this.sent = null;
    this.faulty = null; // the ask whose card could not be drawn in the last frame: { id } (`drew`)
  }

  // The pane says, at every frame, whether the card on show could be drawn (main.js
  // `render`: a card that throws leaves a line in its place). One that could not is
  // not on screen: nothing of it is read, so no key, click or word from the box says
  // yes to it or picks an answer of it (`blind`, asked by every such door). Its "no"
  // is always taken: Esc, in the line's word for it (askwords.js `escSays`).
  drew(ask, ok) {
    this.faulty = ok ? null : { id: ask.id };
  }

  blind(ask) {
    return Boolean(this.faulty) && this.faulty.id === ask.id;
  }

  // A yes or a pick was tried on a card that is not drawn: said above the box, while
  // that card waits and cannot be drawn.
  unseenSays(ask, cx) {
    this.cardSays(ask, notDrawn(ask), () => this.blind(ask));
    cx.notify();
  }

  get session() {
    return this.v.session;
  }

  state(ask) {
    let st = this.held.get(ask.id);
    if (!st) {
      st = {
        // On "no" where Claude Code asks for it (a call auto mode's check held back).
        cursor: guarded(ask) ? Math.max(0, choicesOf(ask).findIndex(c => c.key === 'deny')) : 0,
        shownAt: Date.now(),
        picked: new Map(),
        other: new Map(),
        inputs: new Map(), // a form's text fields: key → InputState
        values: new Map(), // a form's picked values
        sending: false, // a question card: the pick that answers it is on its way
        error: null,
        errorKey: null,
      };
      this.held.set(ask.id, st);
    }
    return st;
  }

  // Called when the log brought something new: the forms that came get their fields, and
  // what the cards that are gone held is let go. Words a question card had from the box
  // (an answer typed for one of its questions) are the box's again when the card went
  // with no answer from here: they were nowhere else.
  changed(cx = null) {
    this.prepareForms();
    const asks = this.session.state.asks;
    // The card on show went by itself (answered in another pane of the conversation,
    // taken back by Claude Code) while it had the keyboard, or a field of its form had.
    const keyboard = this.v.keyboard;
    let had = this.on !== null && !asks.some(a => a.id === this.on) && keyboard.where() === 'card';
    // (Not of a card whose answer is on its way: it comes back when the answer did not
    // get through, with what was picked and typed on it. `respond` lets go of it.)
    for (const id of [...this.held.keys()]) {
      if (asks.some(a => a.id === id) || this.out.has(id)) continue;
      if (cx) this.wordsHome({ id, toolId: this.words.get(id)?.[0]?.toolId ?? null }, cx);
      if (cx) this.fieldsHome(id, cx);
      if (this.forget(id)) had = true;
    }
    // What had the keyboard is drawn no more: no key would reach the pane until a click.
    // It goes where the person's own answer leaves it (`respond`).
    if (had) this.v.takeKeyboard();
  }

  // A form's card went with no answer from here (another pane of the conversation
  // answered, Claude Code took its question back or ended): what was typed in its fields
  // is the box's, as where its own answer failed with no card coming back (`submitForm`).
  // Its card is where it was: one that was never sent, or one that came back to be
  // answered again after an answer that did not get through. Nothing where the log's
  // copy of the answer is what the card holds: that answer was this form's, come late.
  fieldsHome(id, cx) {
    const st = this.held.get(id);
    const ask = st?.form;
    if (!ask) return;
    const typed = this.typedIn(ask, st);
    if (!typed.length) return;
    const values = new Map(st.values);
    for (const [key, input] of st.inputs) values.set(key, input.value());
    const answer = elicitAnswer(elicitFields(ask.request), values);
    // (Fields that make no answer as they stand are none the log could show.)
    const form = answer.error ? {} : { action: 'accept', content: answer.content };
    // The line by what the log says became of the question: answered, or waited for no more.
    const answered = ['allow', 'deny', 'error'].includes(this.session.state.closed.get(id));
    if (!answered) this.lost = { id, line: NO_LONGER_WAITS };
    this.wordsBack(ask, { text: typed.join('\n') }, cx, null, form);
  }

  // What was typed into a form's fields (not what a field began with), in the form's order.
  typedIn(ask, st) {
    return elicitFields(ask.request)
      .map(field => [field, st.inputs.get(field.key)?.value() ?? ''])
      .filter(([field, text]) => text.trim() && text !== begins(field))
      .map(([, text]) => text);
  }

  // What the card of an ask that is gone held is let go. True when a field of its form
  // had the keyboard.
  forget(id) {
    let had = false;
    for (const input of this.held.get(id)?.inputs?.values() ?? [])
      if (this.v.keyboard.release(input)) had = true;
    this.held.delete(id);
    return had;
  }

  // How tall the body of a card may be drawn (the command, the diff, the plan, the
  // questions, a form's fields), so that a card with much to show leaves the text box
  // under it on screen: as tall as it was last drawn, plus what the pane has to spare
  // (`spare`) beyond KEEP px of the conversation (the kit says the sizes after each
  // layout). A card that stands over the pane's edge has left the conversation nothing:
  // its body steps back by as much as it stands over. Before the first layout of a card,
  // by what the conversation had and a guess at the card's other parts.
  room(id) {
    const least = this.snug ? SNUG : LEAST;
    const spare = this.spare();
    if (this.body?.id !== id || this.body.height === null)
      return Math.max(least, Math.round((spare ?? 0) - AROUND - KEEP));
    // (Nobody said by how much the card stands over the edge: down in steps.)
    if (spare === null) return Math.max(least, Math.round(this.body.height - 2 * KEEP));
    // A snug card keeps nothing of the conversation in view: there is none to keep.
    return Math.max(least, Math.round(this.body.height + spare - (this.snug ? 0 : KEEP)));
  }

  // What the pane has to spare over the card and the box: the height the conversation
  // got, or, where they stand over the pane's edge (the conversation got 0 px), by how
  // much, below zero: the kit says how tall they are together (`underH`). Null where it
  // has not.
  spare() {
    const v = this.v;
    // (Not `viewHeight`: a view that got no room at all is 0 here, not a guess.)
    const view = v.viewH ?? viewGuess(v);
    if (view >= 1) return view;
    return v.underH > 0 && v.size.height > 0
      ? Math.min(0, v.size.height - HEAD - v.underH)
      : null;
  }

  // Called when a card is drawn: whether the pane is too short for it as it is, with its
  // body at its lowest. Then the card is drawn snug: less air, no description and no hint,
  // a body of two lines at least (`SNUG`), so that its buttons and the box under it stay
  // on screen. By the sizes the kit said of the card as it stands; a snug card is whole
  // again when the pane has what the whole one was tall, and a little more (`STAYS`).
  fit(ask) {
    if (this.on !== ask.id) {
      // Another card: what the kit said of the one before is not its size.
      Object.assign(this, { on: ask.id, body: null, card: null, snug: false, whole: null });
      Object.assign(this, { shown: null, port: null, sent: null });
      // Its first moment starts now, when it comes on show: not when it arrived behind
      // another card (a form's fields, and what the card holds, are made on arrival).
      this.state(ask).shownAt = Date.now();
    }
    const spare = this.spare();
    // (No card yet, asked of a request with no id: `undefined !== undefined` is no card
    // that was drawn, as in `scrolls`.)
    if (!this.card || this.card.id !== ask.id || spare === null) return this.snug;
    const body = this.body?.height ?? null;
    const around = this.card.height - (body ?? 0);
    if (!this.snug) this.whole = around;
    // What the body needs at its lowest: three lines, or less where it holds less.
    const least = body === null ? 0 : Math.min(LEAST, this.body.inner ?? LEAST);
    const needs = (this.whole ?? around) + least;
    this.snug = this.card.height + spare < needs + (this.snug ? STAYS : 0);
    return this.snug;
  }

  // The kit says how tall the card was drawn.
  framed(id, height, cx) {
    if (this.card?.id === id && this.card.height === height) return;
    this.card = { id, height };
    cx.notify();
  }

  // The kit says how tall a card's body was drawn,
  sized(id, height, cx) {
    if (this.body?.id === id && this.body.height === height) return;
    this.body = { id, height, inner: this.body?.id === id ? this.body.inner : null };
    cx.notify();
  }

  // and how tall what is in it is.
  filled(id, inner, cx) {
    if (this.body?.id === id && this.body.inner === inner) return;
    this.body = { id, height: this.body?.id === id ? this.body.height : null, inner };
    cx.notify();
  }

  // Whether what is in the body was drawn taller than `room`.
  over(id, room) {
    return this.body?.id === id && this.body.inner !== null && this.body.inner > room;
  }

  // Whether the body holds more than shows of it: it scrolls, and the card says so.
  scrolls(id) {
    const body = this.body;
    // (No body yet, asked of no id: `undefined === undefined` is no body that scrolls.)
    return (
      Boolean(body) &&
      body.id === id &&
      body.inner !== null &&
      body.height !== null &&
      body.inner > body.height + 1
    );
  }

  // Whether the body holds more than was shown of it yet: the card says so until its end
  // was in sight (scrolled there by the wheel or by the keys).
  unshown(id) {
    return this.scrolls(id) && !this.ended();
  }

  ended() {
    const { port, body } = this;
    return Boolean(
      port && port.name === this.shown && typeof body?.inner === 'number' && port.low >= body.inner - 1
    );
  }

  // Called when the scroll area `name` is drawn: where the keys send it in this frame
  // ({ top, height }, px), or null. The kit is told once to bring that place into sight.
  // An area drawn for the first time is sent to its top: the scroll state is one for
  // every area, and would keep the place of the one before (another page, another card).
  sends(name) {
    if (this.shown !== name) {
      this.shown = name;
      this.port = null;
      this.sent = { name, top: 0, height: 1, told: false };
    }
    const sent = this.sent;
    if (sent?.name !== name) return null;
    if (!sent.told) {
      sent.told = true;
      this.scroller.scroll_to_item(0);
    }
    return { top: sent.top, height: sent.height };
  }

  // A pointer event over the scroll area `name` said how far down it stands (`at`: ui.js
  // `porter`). (A turn of the wheel is not painted yet: counted as the px it names, which
  // is less than it scrolls, so nothing counts as shown that was not.)
  looked(name, at, cx) {
    if (!at || this.shown !== name) return;
    const most = Math.max(0, at.total - at.viewH);
    const top = Math.max(0, Math.min(most, at.top - at.dy));
    const was = this.ended();
    const low = Math.max(this.port?.name === name ? this.port.low : 0, top + at.viewH);
    this.port = { name, top, low };
    if (this.ended() !== was) cx.notify();
  }

  // PgDn (`by` 1) or PgUp (-1) while a card is on show: what it holds moves by a page
  // less a line, where not all of it shows, and true. False where there is nothing to
  // move or it stands at that end already: the key is the conversation's then.
  page(by, cx) {
    const body = this.body;
    const name = this.shown;
    if (!name || !this.session.state.asks.length || !this.scrolls(body?.id)) return false;
    const most = body.inner - body.height;
    const here = this.port?.name === name ? this.port : { top: 0, low: 0 };
    const top = Math.min(most, here.top);
    const to = Math.max(0, Math.min(most, top + by * Math.max(LINE, body.height - LINE)));
    if (Math.abs(to - top) < 1) return false;
    this.sent = { name, top: to, height: body.height, told: false };
    this.port = { name, top: to, low: Math.max(here.low, to + body.height) };
    cx.notify();
    return true;
  }

  // Decided once, when the card arrives: it takes the keyboard only where the pane lets
  // what appears by itself have it (`keyboardFree`), and a click into the box later stays
  // in the box.
  arrive(ask, cx) {
    if (this.met === ask.id || checking()) return;
    this.met = ask.id;
    if (this.v.keyboardFree()) cx.timer.after(0, () => this.focus(ask));
  }

  // A key went down that may still be down when something else takes the keyboard: the
  // key that answered a card (the next card may come under it), or the Enter that sent
  // a message and brought the folder question the keyboard (`sure` false: the button
  // under the box sends too, and then no key is down).
  pressed(key, sure = true, chord = null) {
    this.down = { key, at: Date.now(), sure, chord };
  }

  // Whether `key`, going down now, is a repeat of that key: it is still down. Not every
  // kit says so of a key (on X11 `is_held` is never true: measured), but every one says
  // when a key is let go, and the pane hears that wherever the keyboard is (`v.letGo`,
  // main.js): until the key was let go, it repeats. Let go only just now, too: on X11 a
  // key that is down is now and then said to be let go, with its next repeat 2 ms behind
  // (measured), and a person takes longer to press again. A key that only may have gone
  // down and has not repeated in HELD_MS was not down.
  // `chord`: what the key goes down with now, where its asker knows ('' for none,
  // 'shift'). A key that is held repeats as the chord it went down as; and the kit says
  // nothing of a key let go while Shift is down (seen on X11: no key-up for Shift+Enter),
  // so the Enter behind a Shift+Enter was taken for its repeat for HELD_MS: a second
  // line typed fast, Enter: its line break was taken out and nothing was sent.
  // But a key that is known to repeat (its last repeat came a moment ago, sooner than a
  // person presses again) goes on repeating whatever the chord: Shift let go under a
  // held Shift+Enter, and the next repeat came plain and sent the half-written draft.
  // "A moment ago" goes by how the key has repeated (`gap`: between its last two
  // repeats), where that is known: a system that repeats every 90 ms or slower (a Mac
  // by default; 33 ms on this X11) is past APART_MS between any two of them.
  repeat(key, chord = null) {
    const was = this.down;
    if (was?.key !== key) return false;
    const now = Date.now();
    const other = chord !== null && was.chord !== null && was.chord !== undefined && chord !== was.chord;
    const beat = Math.max(APART_MS, Math.min(2 * (was.gap ?? 0), REPEATS_MOST_MS));
    if (other && !(was.sure && now - was.at < beat)) {
      this.down = null;
      return false;
    }
    const up = this.v.letGo?.[key];
    const letGo = up !== undefined && up >= was.at && now - up >= APART_MS;
    if (letGo || (!was.sure && now - was.at >= HELD_MS)) {
      this.down = null;
      return false;
    }
    // (Between two repeats only: from the key going down to its first repeat is the
    // system's delay, several times longer.)
    this.down = { key, at: now, sure: true, chord: was.chord ?? null, gap: was.sure && !was.typed ? now - was.at : null };
    return true;
  }

  // A key goes down somewhere in the pane: true where that is a new press, which it
  // then is from here on (`pressed`); false where it is the repeat of one that is
  // still down. The one door for whoever acts on a key going down: "ask, then say"
  // was written out in six places, and two had half of it (Ctrl+Enter asked nobody
  // and said nothing: held, it picked an earlier prompt and its repeat sent it; the
  // rename field asked and did not say: its Enter's repeat sent the draft behind it).
  // (`pressed` alone: on behalf of a key that went down before anyone could say so.
  // `repeat` alone: `heldDigit`, of a character that came into the box.)
  goesDown(key, { sure = true, chord = null } = {}) {
    if (this.repeat(key, chord)) return false;
    this.pressed(key, sure, chord);
    return true;
  }

  // The person typed something else in the box while an Enter counts as down: how long
  // that took says nothing of how fast the key repeats (`gap`). Where no key-up is
  // heard under Shift, a Shift+Enter stayed "down" over the line typed behind it, the
  // next one was its repeat, the time he took typing became the key's beat (up to a
  // second), and his plain Enter within that was eaten. (The key is not said to be up
  // by it: an Enter that is held and repeats under words that came into the box is
  // still nobody's Enter.)
  typed() {
    if (this.down?.key === 'enter') this.down = { ...this.down, gap: null, typed: true };
  }

  // Whether `key`, a character that just came into the box, is the repeat of the digit
  // that answered a card and is still down: the keyboard went to the box with the answer,
  // and the key's repeats wrote "111…" there. A key that is down repeats well within
  // HELD_MS: the same digit later than that is pressed anew, also where nobody heard the
  // first one let go (in another window).
  heldDigit(key) {
    const was = this.down;
    if (!/^[1-9]$/.test(key) || was?.key !== key) return false;
    return Date.now() - was.at < HELD_MS && this.repeat(key);
  }

  // Whether the card is in its first moment (FRESH_MS), counted from when it appeared or,
  // later, from when the keyboard was brought to it.
  fresh(ask) {
    return this.freshSince(this.state(ask).shownAt);
  }

  // The same of whatever appeared, or was handed the keyboard, at `at`: a sheet asks
  // here too (sheet.js `freshSheet`), so the moment is one rule for both.
  freshSince(at) {
    return Date.now() - at < FRESH_MS;
  }

  // Whether the card has the keyboard: the card itself, or a field of its form. By what
  // the pane draws by (keyboard.js `place`).
  has(ask) {
    return this.v.keyboard.place() === 'card' || this.inField(ask);
  }

  // Whether a field of the card's form has the keyboard.
  inField(ask) {
    const keyboard = this.v.keyboard;
    return [...(this.held.get(ask.id)?.inputs.values() ?? [])].some(input => keyboard.holds(input));
  }

  // Whether a digit would answer the card now: it has the keyboard, or the pane itself
  // has it and the box holds no draft (main.js `rootKey`). Never on a form, nor where
  // Claude Code asked that no single key approves (`digit`).
  digits(ask) {
    if (this.blind(ask)) return false; // (a digit is a letter for the box then: main.js `rootKey`)
    if (isForm(ask) || (ask.kind !== 'question' && guarded(ask))) return false;
    const at = this.v.keyboard.place();
    return at === 'card' || (at === 'pane' && !this.v.sheet && this.v.composer.empty());
  }

  // Whether the keyboard is where the key that brings it to the card is taken (the box,
  // the pane itself, a text of the conversation that was pressed: none of the pane's
  // places then) and the card's digits would not answer from there. Not wherever none of
  // the pane's places has it: in a terminal, or in the pane's tab shown again with
  // nothing in the pane holding the keyboard, the key is not heard (keyboard.js `onText`).
  away(ask) {
    const keyboard = this.v.keyboard;
    const at = keyboard.place();
    const heard = at === 'box' || at === 'pane' || (at === null && keyboard.onText());
    return heard && !this.digits(ask);
  }

  // The keyboard to a card: a form's first field, else the card itself. Its first moment
  // starts again: a key on its way when the keyboard came (an agent key brings it to a
  // card that stood there a while) was meant for where the keyboard was before. Not when
  // the person's own key brought it (`own`): the key after that one is the card's.
  focus(ask, { own = false } = {}) {
    const st = this.state(ask);
    if (!own) st.shownAt = Date.now();
    const first = isForm(ask) ? [...st.inputs.values()][0] : null;
    return (first ?? this.v.keyboard.card).focus();
  }

  // The text fields of the forms servers ask for. The kit lets state be made anywhere but
  // while drawing, so they are made when the ask arrives.
  prepareForms() {
    for (const ask of this.session.state.asks) {
      // (None for a form that is not filled in here: `elicitUnshown`. And of any form
      // no more than a card holds: `elicitFields`.)
      if (!isForm(ask) || elicitUnshown(ask.request)) continue;
      for (const field of elicitFields(ask.request)) if (typedField(field)) this.formInput(ask, field, true);
    }
  }

  formInput(ask, field, make = false) {
    const st = this.state(ask);
    let input = st.inputs.get(field.key);
    if (!input && make) {
      st.form = ask; // (whose fields these are, for when the card is gone: `fieldsHome`)
      input = InputState.new({
        placeholder: formatSays(field),
        value: begins(field),
      });
      // Enter in a field sends the form, but not in the form's first moment, and not as
      // the repeat of an Enter that is still down (the one that answered the card before
      // this form, or one pressed in that first moment): see `repeat`.
      input.on('submit', (_e, cx) => {
        if (!this.goesDown('enter')) return;
        if (!this.fresh(ask)) cx.spawn(async cx => this.submitForm(ask, cx));
      });
      // While a field has the keyboard, the pane must not take its keys for the box. It
      // is drawn while its card is the one on show. (The card says "enter sends" while
      // the keyboard is in a field: drawn again when it comes and goes.)
      this.v.keyboard.field(input, {
        drawn: () => this.session.state.asks[0]?.id === ask.id,
        took: cx => cx.notify(),
        lost: cx => cx.notify(),
        // (Shift+Tab: the form's text field before this one, as the form lists them.)
        before: () => {
          const typed = elicitFields(ask.request)
            .map(f => st.inputs.get(f.key))
            .filter(Boolean);
          return typed[typed.indexOf(input) - 1] ?? null;
        },
      });
      input.on('change', (_e, cx) => {
        if (st.error) {
          st.error = null;
          st.errorKey = null;
          cx.notify();
        }
      });
      st.inputs.set(field.key, input);
    }
    return input;
  }

  // A click on a choice of a form's field: of one choice, it is picked (and let go by a
  // second click, where the field is not needed); of several, it is picked or let go.
  pickChoice(ask, field, value, cx) {
    // (Of a card that waits, asked before anything changes: `waits`.)
    if (!this.waits(ask)) return undefined;
    if (this.blind(ask)) return this.unseenSays(ask, cx);
    const st = this.state(ask);
    const now = st.values.get(field.key);
    if (field.type === 'several') {
      const had = Array.isArray(now) ? now : [];
      st.values.set(field.key, had.includes(value) ? had.filter(x => x !== value) : [...had, value]);
    } else st.values.set(field.key, now === value && !field.required ? undefined : value);
    st.error = null;
    st.errorKey = null;
    return cx.notify();
  }

  // Whether a card still waits for an answer from here: it is among the asks, the very
  // one (a request that came under the id of one taken back is another card's), and no
  // answer of it is on its way (`out`). Every door an answer goes through asks it first
  // (`answer`, `submitForm`, `submitQuestions`, `respond`), and every door that changes
  // what a card holds (`pickOption`, `pickChoice`, `answerWithText`, the arrows of
  // `key`), BEFORE it changes anything; one asked for a card
  // that waits no more answers nothing and says nothing. The second click of two lands
  // on the drawing of before the first (the frame after an answer has no card), two
  // presses of a key are both spawned before the first runs, another pane's answer
  // closes a card one frame before it goes. The daemon had the question no more and
  // said so: the pane wrote "Not answered: the question was already answered" over
  // his own answer, which had counted, put the words of his "no" back in the box
  // though Claude had them, and a form went twice.
  waits(ask) {
    return this.session.state.asks.includes(ask) && !this.out.has(ask.id);
  }

  async submitForm(ask, cx) {
    if (!this.waits(ask)) return undefined;
    if (this.blind(ask)) return this.unseenSays(ask, cx);
    const st = this.state(ask);
    // The one door of a form's yes (its button, Enter in a field). A form with fields
    // or choices the card does not show sends nothing: the answer would be silent on
    // what the person never saw. The card says it, here as a refusal.
    if (elicitUnshown(ask.request)) {
      st.error = UNSHOWN_SAYS;
      return cx.notify();
    }
    const fields = elicitFields(ask.request);
    const values = new Map(st.values);
    for (const [key, input] of st.inputs) values.set(key, input.value());
    const answer = elicitAnswer(fields, values);
    if (answer.error) {
      st.error = answer.error;
      st.errorKey = answer.key;
      st.inputs.get(answer.key)?.focus();
      return cx.notify();
    }
    // What was typed into its fields (not what a field began with): the card holds it,
    // and with no card coming back for an answer that failed it is the box's, joined, as
    // a message's words (`wordsBack`; composer.js `asMessage`). It was in no other place.
    const typed = this.typedIn(ask, st);
    const form = { action: 'accept', content: answer.content };
    const sent = await this.respond(ask, form, cx);
    if (sent || !typed.length || this.session.state.asks.some(a => a.id === ask.id)) return;
    this.wordsBack(ask, { text: typed.join('\n') }, cx, null, form);
  }

  // The choice `key` of a card; the words in the box go with a "no", a paste that was
  // folded there in full. They are used then; what is attached to the box is not (an
  // answer is words only) and stays for the next message. An answer that did not get
  // through gives the words back (`wordsBack`): they were in no other place.
  async answer(ask, key, cx, text) {
    // (Of a card that waits: `waits`.)
    if (!this.waits(ask)) return undefined;
    // (Any choice but the "no": of a card that is not drawn, `blind`.)
    if (key !== 'deny' && this.blind(ask)) return this.unseenSays(ask, cx);
    // (Nor of a file tool whose path the card does not hold whole: askwords.js
    // `pathUnshown`. The card has no button for it; this is the door every key and
    // command comes through.)
    if (key !== 'deny' && ask.kind === 'permission' && pathUnshown(ask.request)) {
      this.cardSays(ask, `Not answered: ${pathSays(pathUnshown(ask.request))}`);
      return void cx.notify();
    }
    // (A shell line or a "/" line in the box is no word of his to Claude: the "no" of a
    // click or of Esc goes without it, and it stays where it is, as Enter there would
    // not have given it to the card. composer.js `forNo`.)
    // (Nor where the "no" has no place for words, a server's request that is no form:
    // the draft stays in the box, his until he sends it. `noSays`.)
    const goes = key === 'deny' && noSays(ask);
    // A "no" that takes the box's words is for the box of the moment it was pressed, and
    // a paste still being read is part of that box, as it is of an Enter's (composer.js
    // `asPressed`): the words went without it, the box was emptied, and the paste landed
    // there alone. Nothing is answered then, by any door of a "no" (Esc, its button, its
    // digit, Enter on the choice: all come here), and the line says so while the read
    // goes on and the card waits. A "no" that takes nothing from the box (an empty one,
    // a "/" line, a shell line: `forNo`) goes at once, as a yes does.
    // (`text`: the box's own Enter brought the words, and has waited for the paste.)
    const c = this.v.composer;
    if (goes && text === undefined && c.pasting && c.forNo()) {
      this.cardSays(ask, PASTE_READ, () => Boolean(c.pasting));
      return void cx.notify();
    }
    const said = !goes ? '' : (text ?? c.forNo());
    const response = responseFor(ask, key, said);
    if (said) this.wordsUsed(ask, cx, said);
    const sent = await this.respond(ask, response, cx);
    if (!sent) return this.wordsHome(ask, cx);
    if (key === 'deny') this.wordsSkipped(ask, cx);
  }

  // A "no" got through on a question card that held answers typed in the box (Enter
  // under a card of several questions makes the words one question's answer; then Esc,
  // or Skip): "The user declined." carries none of them, and they were nowhere else.
  // They are the box's again, above what it holds, with a line. (As words the log shows
  // nothing of, whatever the "no" itself said: `wordsBack` is not asked whether they
  // arrived.)
  wordsSkipped(ask, cx) {
    if (!this.words.has(ask.id)) return;
    this.lost = { id: ask.id, line: SKIPPED };
    this.wordsHome(ask, cx, false);
  }

  // The words the box held go to a card: the box is emptied of them. From here until
  // the answer got through or they are in the box again they are kept beside the draft,
  // as a message on its way is (composer.js `keepUnsent`): the answer may be out for
  // most of a minute over a link that hangs, and words typed for one question of
  // several stay on the card until the last is answered. A mod that is loaded again or
  // an app that quits meanwhile took them along; the next pane of the conversation now
  // finds them and puts them in its box, with a line (composer.js `takeLeft`).
  // `said`: the words as they go with the answer; `at`: the question they answer, on a
  // card that holds them itself (null: they go with a "no").
  wordsUsed(ask, cx, said, at = null) {
    const c = this.v.composer;
    const taken = c.taken();
    const kept = `words-${(this.wordsSeq += 1)}`;
    c.keepUnsent(kept, { text: said, was: taken.text, card: true });
    // (Words typed for a question that had some: those are replaced.)
    const had = this.words.get(ask.id) ?? [];
    const replaced = had.filter(w => at !== null && w.at === at);
    for (const w of replaced) c.keepUnsent(w.kept, null);
    this.words.set(ask.id, [
      ...had.filter(w => at === null || w.at !== at),
      { kept, taken, said, at, toolId: ask.toolId ?? null },
    ]);
    c.clearText(cx);
    // (Said of the files: it goes when the last of them is taken off or sent.)
    if (c.files.length)
      this.v.errorWhile('What is attached stays in the box: an answer is words only', () => c.files.length > 0);
    // (And went with no answer: a further Enter under a card whose every question has
    // one puts the new words in the first one's place. The words it had are nowhere
    // else, so they are the box's again, and a line says why they are there.)
    for (const w of replaced) c.giveBack(w.taken, cx);
    for (const w of replaced)
      this.backSays(
        'Your new words replaced the answer typed for the first question: the earlier words are back in the box.',
        w.taken.text
      );
    return taken;
  }

  // A line above the box that speaks of a card stands while that card is the one above
  // the box, and goes with it, whoever answers it and however (main.js `errorWhile`).
  // The one place for such a line: said plainly, it stood on over a card that was
  // answered until the next turn began ("Pick an answer for every question first"
  // after the answer went). `also`: …and only while this holds too.
  cardSays(ask, text, also = null) {
    const { id } = ask;
    this.v.errorWhile(text, () => this.session.state.asks[0]?.id === id && (!also || also()));
  }

  // …and one that speaks of words that are back in the box: while the box shows them
  // (composer.js `shown`, as its own "Back in the box" asks), typed at or not. Said
  // once more of further words (several answers typed on one card come home one by
  // one), it stands while any of them is there.
  backSays(line, words) {
    const c = this.v.composer;
    const further = this.home?.line === line && this.v.error === line;
    const texts = [...(further ? this.home.texts : []), words];
    this.home = { line, texts };
    this.v.errorWhile(
      line,
      c.byText(() => texts.some(text => c.shown({ text })))
    );
  }

  // The words a card had from the box are kept beside the draft no longer: its answer
  // got through with them, or they are in the box again.
  wordsOver(id, only = null) {
    const held = this.words.get(id) ?? [];
    const over = only ?? held;
    for (const w of over) this.v.composer.keepUnsent(w.kept, null);
    const stay = held.filter(w => !over.includes(w));
    if (stay.length) this.words.set(id, stay);
    else this.words.delete(id);
  }

  // The card's answer did not get through, or the card went with none from here: the
  // words it had from the box are the box's again (`wordsBack`), in the order they were
  // typed. Not those that are an answer on a question card that is back on screen: the
  // card still holds them, and they stay kept with it.
  // The answers of a question card come in its questions' order (typed for the second
  // question first, they are under those of the first), the words of a "no" last.
  // `went`: they were sent with an answer, which may have arrived all the same.
  wordsHome(ask, cx, went = true) {
    const there = this.session.state.asks.some(a => a.id === ask.id);
    const place = w => w.at ?? Infinity;
    const back = (this.words.get(ask.id) ?? [])
      .filter(w => !there || w.at === null)
      .sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
    // (Each goes in above what is there: the last one first.)
    for (const w of [...back].reverse()) this.wordsBack(ask, w.taken, cx, went ? w.said : null);
    this.wordsOver(ask.id, back);
  }

  // The answer that took the box's words did not get through: they are in the box again
  // as they stood. Not where the log shows what Claude Code made of the call with the
  // words in it (a refusal names what the person said, a question its answer): the
  // answer arrived all the same, and only its reply was lost. A call that ended any
  // other way (allowed from another pane, cut off) took the words to nobody: they come
  // back (`settleWords` asks the same of the words it takes out of the box). Where no
  // card came back for them (Claude Code ended, took its question back, or had its
  // answer from elsewhere), a line says why they are there. `said`: the words as they
  // went with the answer.
  // `form`: they are what was typed in a form's fields (`taken`: joined, with no paste),
  // and this the answer the form sent. The log shows that it arrived where its copy of
  // the answer Claude Code got is this very one (store.js `filled`): the fields are with
  // Claude Code, and nothing is said, as after a plain click whose reply was lost. Where
  // the log shows an answer that is not known to be this one (another pane's, or one the
  // log holds cut), the fields come back and the line says that much: "Not answered" was
  // read as "send it again", and the fields went a second time, as a message.
  wordsBack(ask, taken, cx, said, form = null) {
    const s = this.session.state;
    const tool = ask.toolId ? s.tools.get(ask.toolId) : null;
    const words = String(said ?? '').trim();
    if (tool?.result && words && resultText(tool.result).includes(words)) return;
    if (form && JSON.stringify(s.filled.get(ask.id)) === JSON.stringify(form)) return;
    this.v.composer.giveBack(taken, cx);
    if (!s.asks.some(a => a.id === ask.id)) {
      const lost = this.lost?.id === ask.id ? this.lost.line : null;
      // (No such line, and no card: the log shows an answer, `respond`.)
      this.backSays(
        form && !lost
          ? 'This question was answered, perhaps not by this form. What you typed in it is back in the box: look above before sending it.'
          : `${lost ?? NO_LONGER_WAITS} ${form ? 'What you typed in the form is' : 'Your words are'} back in the box.`,
        taken.text
      );
    }
    // (Remembered: the log may yet show that the answer arrived, `settleWords`. Not of a
    // form: what the log shows of its answer was asked above.)
    if (!form) this.back = tool && words ? { toolId: ask.toolId, words: taken.text, said: words } : null;
    cx.notify();
  }

  // Words that were given back arrived all the same: the answer got through, only its
  // reply was lost, and the log now shows what Claude Code made of the call, with those
  // words in it (a refusal names what the person said, a question its answer). The box's
  // copy goes, as a message's does (composer.js `settleUnsent`): sent from there, Claude
  // got the words of the "no" a second time. Only as they were given back, above whatever
  // was typed since; changed, they are the person's. Not where the call ended otherwise
  // (answered anew with a yes, cut off): the words reached nobody. Looked for at every
  // frame, with the box's own look at the log.
  settleWords(cx) {
    const back = this.back;
    if (!back) return;
    const tool = this.session.state.tools.get(back.toolId);
    if (tool && !tool.result) return;
    this.back = null;
    if (!tool || !resultText(tool.result).includes(back.said)) return;
    const c = this.v.composer;
    // What the box holds besides them: '' when they are all of it, what was typed under
    // them since, or null: they were changed, and are the person's.
    const besides = () => {
      const now = c.text();
      if (now === back.words) return '';
      return now.startsWith(`${back.words}\n`) ? now.slice(back.words.length + 1) : null;
    };
    if (besides() === null) return;
    cx.timer.after(0, cx => {
      const rest = besides();
      if (rest === null) return;
      // (What stays is not made a shell line or a command by that: composer.js `opens`.)
      const opened = Boolean(rest) && c.opens(c.text(), rest);
      if (rest) c.setText(opened ? `\n${rest}` : rest, cx);
      else c.clearText(cx);
      // (The line that said they were back goes with them: `backSays`.)
      if (opened) c.sayOpened();
      cx.notify();
    });
  }

  // Esc, on the card or anywhere in the pane: a form is cancelled, any other card gets
  // its "no".
  deny(ask, cx) {
    cx.spawn(async cx =>
      isForm(ask)
        ? this.respond(ask, { action: 'cancel' }, cx)
        : this.answer(ask, 'deny', cx)
    );
  }

  // True when the answer got through.
  async respond(ask, response, cx) {
    // (Of a card that waits, `waits`: a form's Decline and its Esc come straight here.)
    if (!this.waits(ask)) return false;
    const s = this.session.state;
    // Shown as answered at once; the log confirms it.
    dropAsk(s, ask.id, response.behavior === 'deny' ? 'deny' : 'allow', Date.now());
    // (A line above the box that spoke of this card goes with it, not at the log's word:
    // the frame asks, main.js `lineNow`.)
    const tool = ask.toolId ? s.tools.get(ask.toolId) : null;
    const saidBefore = tool?.feedback;
    if (tool && response.feedback) tool.feedback = response.feedback;
    const { feedback: _feedback, ...payload } = response;
    cx.notify();
    // At once, and again below: the card that had the keyboard is drawn no more, and
    // with the keyboard nowhere until the answer is confirmed nobody would hear the key
    // that answered being let go (the next card would take its next press for a repeat).
    this.v.takeKeyboard();
    let sent = true;
    this.out.add(ask.id);
    this.lost = null;
    try {
      await this.session.respond(ask.id, payload);
    } catch (e) {
      sent = false;
      // The daemon's own word that the question waits no more (`over`: another pane
      // answered it first, or Claude Code took it back): no card comes back for it,
      // whatever the log has said of it so far, and the answer reached nobody.
      const over = Boolean(e?.over);
      // Else back on screen to answer again, unless the log closed it meanwhile (the
      // answer arrived all the same and only its reply was lost, or Claude Code waits
      // no more).
      if (!over && reopenAsk(this.session.state, ask)) {
        // (Until it is answered once more, by whom and whenever.)
        this.cardSays(ask, `Answer not sent: ${e?.message ?? e}. The question is open again: answer it once more.`);
        // The words of a "no" that did not get through are the call's no longer: the
        // answer that follows says its own, or none (they would stay on its row, as
        // what the person said, under a plain "no").
        if (tool && response.feedback) tool.feedback = saidBefore;
      } else {
        // No card to answer again: said, unless the log shows an answer (this one,
        // whose reply alone was lost, or another pane's: the conversation has it).
        const answered = !over && ['allow', 'deny', 'error'].includes(s.closed.get(ask.id));
        if (!answered) {
          this.lost = {
            id: ask.id,
            line: over
              ? 'Not answered: the question was already answered (or taken back).'
              : NO_LONGER_WAITS,
          };
          this.v.error = this.lost.line;
        }
        if (over && tool && response.feedback) tool.feedback = saidBefore;
      }
    }
    this.out.delete(ask.id);
    // (It has the words. Not, with a "no", the answers typed on a question card: those
    // went with nothing, and `answer` gives them back.)
    const went = (this.words.get(ask.id) ?? []).filter(w => w.at === null);
    if (sent) this.wordsOver(ask.id, response.behavior === 'deny' ? went : null);
    if (!this.session.state.asks.some(a => a.id === ask.id)) this.forget(ask.id);
    // To the box; with the box empty, to the next card that waits, as if it arrived now
    // (several calls asked at once: each card is answered from the keyboard in its turn).
    // Not where that card has the keyboard already: it was drawn while this answer was
    // on its way, over the same element, and its first moment began then. And only from
    // where the answer left the keyboard (the box, a card, the pane itself): the person
    // who went on meanwhile, to a terminal or another pane, the find bar, a sheet, a
    // field of the next form, keeps it there, as when a card arrives.
    const next = this.session.state.asks[0];
    const at = this.v.keyboard.where();
    const stays = next && !isForm(next) && at === 'card' && this.v.composer.empty();
    if ((at === 'box' || at === 'card' || at === 'pane') && !stays) this.v.takeKeyboard();
    cx.notify();
    return sent;
  }

  // A click on an option of a question card, or its digit. Of a card that waits
  // (`waits`: asked first, as at every other door), and not while the answer this very
  // pick sends is on its way (`sending`): the pick was toggled before anything was
  // asked, so the second click of two on a single question's option took the pick back
  // (the card then said "Pick an answer for every question first" over the answer he
  // had clicked), or picked on a card that was gone.
  pickOption(ask, qi, oi, cx) {
    if (!this.waits(ask)) return undefined;
    if (this.blind(ask)) return this.unseenSays(ask, cx);
    const st = this.state(ask);
    if (st.sending) return undefined;
    const q = questionsOf(ask)[qi];
    const had = st.picked.get(qi) ?? [];
    if (q?.multiSelect)
      st.picked.set(
        qi,
        had.includes(oi) ? had.filter(x => x !== oi) : [...had, oi]
      );
    else st.picked.set(qi, had.includes(oi) ? [] : [oi]);
    cx.notify();
    // One question with one choice needs no second step.
    const questions = questionsOf(ask);
    if (questions.length === 1 && !q?.multiSelect && st.picked.get(qi).length) {
      st.sending = true;
      cx.spawn(async cx => {
        try {
          await this.submitQuestions(ask, cx);
        } finally {
          st.sending = false;
        }
      });
    }
    return undefined;
  }

  // The digit of a choice, pressed on the card (no command answers one). Not in the
  // card's first moment, not on a form (its fields are its answer), and no approval where
  // Claude Code asked that a single key does not give one.
  digit(ask, n, cx) {
    if (!this.waits(ask) || this.fresh(ask) || isForm(ask)) return undefined;
    if (ask.kind === 'question') return this.pickNumber(ask, n, cx);
    const choice = guarded(ask) ? null : choicesOf(ask)[n - 1];
    return choice ? this.answer(ask, choice.key, cx) : undefined;
  }

  // The nth option of a question card, counting across its questions.
  pickNumber(ask, n, cx) {
    let seen = 0;
    const questions = questionsOf(ask);
    for (let qi = 0; qi < questions.length; qi += 1) {
      const count = optionsOf(questions[qi]).length;
      if (n <= seen + count) return this.pickOption(ask, qi, n - seen - 1, cx);
      seen += count;
    }
  }

  // True when the answers got through, as `respond`: false too where nothing was sent
  // (a question is still open).
  async submitQuestions(ask, cx) {
    if (!this.waits(ask)) return false;
    if (this.blind(ask)) {
      this.unseenSays(ask, cx);
      return false;
    }
    const st = this.state(ask);
    if (!questionsAnswered(ask, st.picked, st.other)) {
      // (While the card waits and a question of it has no answer.)
      this.cardSays(
        ask,
        questionsOf(ask).length ? 'Pick an answer for every question first' : unshownQuestion(ask),
        () => !questionsAnswered(ask, st.picked, st.other)
      );
      cx.notify();
      return false;
    }
    const sent = await this.respond(ask, questionResponse(ask, st.picked, st.other), cx);
    // (An answer that did not get through leaves the words on the card that came back;
    // with no card to come back to they are the box's again.)
    if (!sent) this.wordsHome(ask, cx);
    return sent;
  }

  // Text sent from the box while a prompt is open: a reason for a "no", or an answer of one's own.
  async answerWithText(text, cx) {
    const ask = this.session.state.asks[0];
    // (Of a card that waits, asked before the words leave the box: `waits`.)
    if (!ask || !this.waits(ask)) return;
    // Under a card that is not drawn (`blind`) words are an answer only as the words
    // of a "no": for a question nobody read, or a card that takes no words, they stay
    // in the box.
    if (this.blind(ask) && (ask.kind === 'question' || !noSays(ask))) return this.unseenSays(ask, cx);
    if (isForm(ask)) {
      // A form is answered in its own fields: the words stay in the box. (The line
      // while the form waits: it stood on over a form that was sent or cancelled.)
      // One that has no fields to fill in here (`elicitUnshown`) says what it can take.
      this.cardSays(
        ask,
        elicitUnshown(ask.request)
          ? `Not sent: the form above can only be declined here (${escSays(ask)}).`
          : `Fill in the form above first (${escSays(ask)})`
      );
      return cx.notify();
    }
    if (!noSays(ask)) {
      // Nor does a server's request that is no form take words, with a yes or a "no":
      // they stay in the box, and the line stays while its card waits.
      this.cardSays(ask, `Not sent: the card above takes no words. Accept or decline it first (${escSays(ask)}).`);
      return cx.notify();
    }
    if (ask.kind === 'question') {
      const st = this.state(ask);
      const questions = questionsOf(ask);
      // (No question to answer: the words stay in the box, his until he sends them.)
      if (!questions.length) {
        this.cardSays(ask, unshownQuestion(ask));
        return cx.notify();
      }
      const open = questions.findIndex(
        (_, i) =>
          !(st.picked.get(i) ?? []).length && !(st.other.get(i) ?? '').trim()
      );
      const at = open < 0 ? 0 : open;
      st.other.set(at, text);
      this.wordsUsed(ask, cx, text, at);
      if (!questionsAnswered(ask, st.picked, st.other)) return cx.notify();
      await this.submitQuestions(ask, cx);
      return;
    }
    await this.answer(ask, 'deny', cx, text);
  }

  // A key on the card that has the keyboard (and a digit typed on the pane itself).
  key(e, cx) {
    const ask = this.session.state.asks[0];
    if (!ask) return;
    // A card that is not drawn takes no key as an answer (`blind`: nothing of it is
    // read, and nothing here reads its request, which is what could not be drawn):
    // Enter and a digit do nothing, any other key is typed into the box, as under a
    // card. (Esc is the pane's, and is its "no".)
    if (this.blind(ask)) {
      if (e.key === 'enter' || /^[1-9]$/.test(e.key)) return cx.stop_propagation();
      return void this.v.composer.type(e, cx);
    }
    const key = e.key;
    const st = this.state(ask);
    const choices = choicesOf(ask);
    const stopIt = () => cx.stop_propagation();
    // The digit of a choice. With Option it is a character (¡ on a Mac), as with Cmd or
    // Ctrl it is another key.
    const digit =
      /^[1-9]$/.test(key) &&
      !e.modifiers?.platform &&
      !e.modifiers?.control &&
      !e.modifiers?.alt;
    // A key held down is no answer: its repeats go on past a card's first moment (the
    // key that answered the card before, still down when this one took the keyboard).
    // Asked of every such key going down, whatever comes of it: see `repeat`.
    // (Said of every Enter and digit the card itself takes, also in its first moment:
    // pressed then and held, the key's repeats answered once the moment was over. Not
    // on a form: its fields say their own Enter.)
    const held =
      (key === 'enter' || /^[1-9]$/.test(key)) &&
      (isForm(ask) ? this.repeat(key) : !this.goesDown(key) || Boolean(e.is_held));
    // A card that just appeared takes no answer for a moment. Esc ("no") is always taken:
    // it is not this door's, but the pane's one Esc (commands.js KEYS, `v.escape`: what
    // is open closes first, then the card gets its "no").
    // A letter typed in that moment goes to the box, as it does later: a card takes the
    // keyboard only from an empty box, so these are the first letters of the next
    // message. Not a digit (it may be an answer on its way to the card before), and not
    // on a form, whose fields take the typing themselves.
    if (this.fresh(ask)) {
      if (isForm(ask) || digit || !this.v.composer.type(e, cx)) stopIt();
      return;
    }
    // A form's fields take the typing themselves.
    if (isForm(ask)) return;
    if (held) return stopIt();
    if (digit) {
      stopIt();
      return void cx.spawn(async cx => this.digit(ask, Number(key), cx));
    }
    if (key === 'enter') {
      stopIt();
      if (!enterAlone(e)) return;
      if (ask.kind === 'question')
        return void cx.spawn(async cx => this.submitQuestions(ask, cx));
      const choice = choices[st.cursor] ?? choices[0];
      if (choice) cx.spawn(async cx => this.answer(ask, choice.key, cx));
      return;
    }
    if (key === 'right' || key === 'down' || key === 'left' || key === 'up') {
      stopIt();
      const by = key === 'right' || key === 'down' ? 1 : -1;
      if (choices.length && this.waits(ask))
        st.cursor = (st.cursor + by + choices.length) % choices.length;
      return cx.notify();
    }
    // Typing goes to the box: the text becomes the answer's words. Tab only takes the
    // keyboard there.
    if (key === 'tab') return this.v.composer.focus();
    this.v.composer.type(e, cx);
  }
}
