// The walk of the conversation's WINDOW (mod/scroll.js; the frame in mod/transcript.js; the
// find's jumps in mod/findbar.js): a real pane in node (test/drive.mjs), its rows THROUGH
// THE STORE from a log in Claude Code's own shapes, and a person who reads, turns the
// wheel, turns pages by the two lines and by the keys, clicks runs' lines and calls'
// heads, presses Ctrl+O, says "/tools open" and "/tools folded", finds, and has the pane
// loaded anew, while the log goes on between his acts: answers that stream (a row that
// exists before its first word), thoughts with their token lines, calls of one message
// whose results come in the RECORDED order (the result of a call while the next call's
// block of the same message is still open: 24 of the recordings' 113 results; after the
// message's stop: 38; a call that came whole, with no stream: 45), calls that fail, a
// compaction followed by its `user` line, a turn that fails.
//
// The oracle is a PERSON'S. He knows what the conversation is (the walk's own notes of
// what it wrote and what he clicked: a list of lines) and what he sees (which lines are
// drawn, where each stands in the view by the px the stand-in knows, the two lines'
// numbers, "Latest", the find bar's "3 of 7"). He knows nothing of what the window is
// made of. Held:
//   M   what he reads does not move unless he moves it: the line at the view's top edge
//       stays where it is, to the px, through rows that come, answers that stream, calls
//       that end, runs that form, Ctrl+O, "/tools", a fold elsewhere (where that line is
//       gone behind another, a line beside it is in view); T: nor does the page begin at
//       another line while he reads further up and the log goes on
//   E   while he is at the end with no "Latest", the end stays in view as rows come
//   L   "Latest" shows exactly while the end is out of view
//   P1  a click on "Show earlier" / "Show later" brings lines from that side; P2: about
//       a page of them, or all there are; P3: the line's number falls by what came;
//       P4, P6: the line he read is still there, where it was; P5: no line is on neither
//       page; KD, KR: a paging key is never dead, and the previous-message key reaches
//       the conversation's start
//   KN  after the previous-message key his message at the top edge is the nearest one
//       ABOVE where he read, after the next-message key the nearest one BELOW (26T2: it
//       was asked only that a press changed something). He reads at the view's top
//       edge: with one of his messages standing there, the one before or after it; at
//       the end with none of his there, he reads the end: the previous one is his
//       last, and there is no next. Where that message is a page away, a press may
//       turn the page instead, and passes none of his messages
//   ML  the row he reads went behind its run's line as the log went on: the line stands
//       at the top edge, where the row did (26T2: asked only that a line that had
//       stood beside it was in view)
//   A1  the page is one piece of the conversation; A2: the two numbers are the lines
//       before it and after it
//   K   the line he clicked stays under his pointer, the row over it too; H: so does a
//       call whose head he clicked
//   F   a find's hit is drawn, in view, and the one the bar says it stands on
//   B   the pane is never left nearly empty over "Show earlier (N more)"
// In "/tools open" (the look before) the list is kept too (26T6: A1, A2, P5 and T rested
// there, 825 of 4,800 acts): the quiet steps of the turns before his last message fold,
// three of them and more, under a line named by the first row of their stretch
// (`runsOpen`: mod/transcript.js OPEN). In the keys mix he clicks lines and heads there
// as well; in the first mix those clicks rest, as when its seeds were named.
// What is NOT asked: nothing of what a row shows (the fold's walk: stubs/fold24-walk).
// And what he CANNOT SAY, where either is his page (`keyed` null): whether the keys or a
// find still hold the view once he turned a page, clicked a fold, closed the bar or
// turned the wheel towards the end without reaching it (rows that come may then keep
// the view or take it along); the same after a run folded by the line that stood over
// the page's first row (the page is kept at that line: `lined`). What he CAN say (26T6,
// two sentences that pass 26 had loosened, strict again): a message key that put none of
// his messages at the top edge holds nothing, unless the find bar is open or such a line
// keeps the page; the next-message key that went to the end lets go of everything; and
// a message key that put his message at the top edge holds the view there, the end in
// view or not. Three things are let pass: a view that came within 4 px of the end goes
// there; a call he folded again inside a folded run is behind the run's line wherever
// that stands; the last line of a page that holds all a frame can draw (80) may go
// behind "Show later" when a line comes over it: it is then AFTER the page, by the list
// (26T6: any "Show later" was taken for that).
// The view is 500 px: "Show earlier" is never in view at the end here (by hand:
// test/fold25b-click.test.mjs 25C5, test/scroll.test.mjs "Clicked with the end in view").
//
// The acts are drawn by one of two MIXES of the same seed: "first", the one every seed
// up to pass 26's first wave was walked with (its seeds are named in the tests: the
// same seed is the same walk for as long as that mix stands), and "keys", in which the
// message keys, the walk by them to the conversation's start and the find bar come four
// times as often (in "first" the keys are 6 of 100 acts, a press to the start 1).
//
//   node test/stubs/scroll26-walk.mjs from=1 seeds=100 [acts=60] [only=M,P1] [show=SEED]
//     [mix=keys] [these=1794,2240: those seeds and no others]
// SCROLL26_PLANT names a fault planted in mod/ before the pane is loaded (PLANTS).
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

// (How `key` says which message, as it stands: what `keysback` takes back.)
const KEYS_NOW = `    const edge = ids.findIndex(id => this.atEdge(id));
    const above = this.above(ids);
    let at;
    if (edge >= 0) at = edge + dir;
    else if (this.atEnd) at = dir < 0 ? ids.length - 1 : ids.length;
    else at = dir < 0 ? above - 1 : above;
`;

// [the file under mod/, the text as it stands, the fault]: one or several.
export const PLANTS = {
  // 26B1: "Show earlier" that moves nothing.
  dead: [
    'scroll.js',
    '      this.start = more.from;\n',
    '      this.start = Math.max(more.from, this.start);\n',
  ],
  // 25C1, 26B1: a page turned by rows where the frame counts children.
  rows: [
    'scroll.js',
    '      const more = this.back(this.start, WINDOW);\n',
    '      const more = { n: WINDOW, from: Math.max(0, this.start - 3) };\n',
  ],
  // 26B2, 26B4: rows that come move the window's first row.
  slide: [
    'scroll.js',
    '    this.count = count;\n    this.fit();\n',
    '    if (this.start !== null && this.count !== null && count > this.count) this.start += count - this.count;\n    this.count = count;\n    this.fit();\n',
  ],
  // 26B3, 26H1, 26H9: "Show later" replaces the page whole.
  replace: [
    'scroll.js',
    '      this.start = Math.max(this.start, this.back(end, MAX_ROWS).from);\n',
    '      this.start = Math.max(this.start, this.back(end, WINDOW).from);\n',
  ],
  // 26H1: a find whose row is not among the rows drawn leaves the window where it is.
  find: [
    'scroll.js',
    '    this.start = index;\n    this.floor = index;\n',
    '    this.floor = index;\n',
  ],
  // 26H2: Ctrl+O leaves the window the end's last children.
  ctrlo: [
    'scroll.js',
    '      this.start = this.back(row, ABOVE).from;\n',
    '      this.start = this.back(this.count ?? 0, this.tail).from;\n',
  ],
  // 26H9: a row that stood under the top edge is brought to the edge.
  under: [
    'scroll.js',
    '    if (row >= 0) this.into = Math.max(-Math.floor(this.viewH / 2), Math.round(bring.into));\n',
    '    if (row >= 0) this.into = Math.max(0, Math.round(bring.into));\n',
  ],
  // "Latest" by the rows left out alone.
  latest: ['scroll.js', '    return !this.following;\n', '    return this.skip > 0;\n'],
  // 9ad80cf taken back: Ctrl+O in a find's window leaves the window, whichever row of
  // it he reads.
  findlook: [
    'scroll.js',
    '    if (row !== this.floor) {\n',
    '    if (this.floor === null) {\n',
  ],
  // 2417520 taken back: the keys as they were before it. The previous message is the
  // one before the message the keys are on, his last one DRAWN where they are on none;
  // a message that stands at the top edge already is brought there again; the page the
  // keys turned keeps the row he read before.
  keysback: [
    [
      'scroll.js',
      KEYS_NOW,
      `    let here = this.keyId === null ? ids.length : ids.indexOf(this.keyId);
    if (this.keyId === null && dir < 0 && ids.length && this.atEdge(ids[ids.length - 1])) here = ids.length - 1;
    const at = here + dir;
`,
    ],
    [
      'scroll.js',
      '        // (He reads the top of the page the keys turned, not the row he read before.)\n        this.spot = null;\n',
      '',
    ],
  ],
  // 26T2, as it was before: the keys go by the message they were last ON, wherever the
  // view went since.
  keyon: [
    'scroll.js',
    '    if (edge >= 0) at = edge + dir;\n',
    '    if (this.keyId !== null && ids.includes(this.keyId)) at = ids.indexOf(this.keyId) + dir;\n',
  ],
  // 26T2, as it was before: with the keys on no message the next one is past the last.
  nextend: [
    'scroll.js',
    '    else at = dir < 0 ? above - 1 : above;\n',
    '    else at = dir < 0 ? above - 1 : ids.length;\n',
  ],
  // The tests lens' K1 (26T2): away from the end the previous one is his last one drawn.
  prevlast: [
    'scroll.js',
    '    else at = dir < 0 ? above - 1 : above;\n',
    '    else at = dir < 0 ? ids.length - 1 : above;\n',
  ],
  // 26T6: the next-message key past his last message goes to the end and lets go of
  // nothing: what the keys or a find held is held still.
  endkeeps: [
    'scroll.js',
    '    } else this.follow();\n    return null;\n  }\n',
    '    } else {\n      this.following = true;\n      this.start = null;\n      this.skip = 0;\n      this.wantEnd = true;\n      this.pinned = false;\n    }\n    return null;\n  }\n',
  ],
  // 26T6: in the look before ("/tools open") a Bash call folds as a quiet step does.
  openbash: [
    'transcript.js',
    "const QUIET = new Set([\n  'Read', 'Glob',",
    "const QUIET = new Set([\n  'Read', 'Bash', 'Glob',",
  ],
  // The tests lens' R4 (26T2): the row he reads is drawn no longer as the log goes on,
  // and the view keeps its offset.
  gone: [
    'scroll.js',
    "    if (there === null && typeof this.spot?.row === 'number' && this.here) {\n",
    '    if (false) {\n',
  ],
};

const planted = process.env.SCROLL26_PLANT ?? '';
if (planted) {
  const sources = new Map();
  const plant = PLANTS[planted];
  if (!plant) throw new Error(`no such plant: ${planted}`);
  for (const [where, old, put] of Array.isArray(plant[0]) ? plant : [plant]) {
    const file = new URL(`../../mod/${where}`, import.meta.url);
    const source = sources.get(file.href) ?? fs.readFileSync(file, 'utf8');
    if (source.split(old).length !== 2)
      throw new Error(`the plant ${planted} is not once in ${where}: ${old}`);
    sources.set(file.href, source.replace(old, put));
  }
  registerHooks({
    load(url, context, next) {
      if (!sources.has(url)) return next(url, context);
      return { format: 'module', source: sources.get(url), shortCircuit: true };
    },
  });
}

const { drive } = await import('../drive.mjs');
const { apply } = await import('../../mod/store.js');

const VIEW = 500;
const LINE_H = 30; // a run's line, the pager's two lines
const PAGE = 40; // "about a page": what a click on one of the two lines brings
const TOOLS = ['Bash', 'Read', 'Edit', 'Grep'];

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// -- the world ------------------------------------------------------------------------------------

// `items`: what the walk wrote, as a person knows it, in the log's order:
// { what, id, row, st }: 'user' (his message), 'words' (st 'empty': the answer's row is
// there and no word of it; 'said'), 'call' (st 'open', 'done', 'failed'), 'thought' (st
// 'thinking', 'thought'), 'note' (a compaction, an error, a turn's end: a line),
// 'silent' (a turn's end that shows nothing).
function world() {
  const w = {
    d: null,
    lines: [], // every line of the log, for a pane loaded anew
    items: [],
    n: 0,
    said: new Map(), // a run's line → unfolded (he clicked it)
    heads: new Map(), // a call → unfolded (he clicked its head)
    all: false, // Ctrl+O
    look: 'folded', // "/tools open": 'open'
    finding: null, // the find bar: { query }
    keyed: false, // the keys walk his messages: they keep the view
    lined: false, // a run folded by the line over the page's first row may keep the page
    script: null, // a turn being written
    flags: [],
  };
  w.open = () => {
    w.d = drive([], { viewH: VIEW, rowH: LINE_H });
    w.d.heights.set(null, LINE_H);
    w.d.heights.set(undefined, LINE_H);
    if (process.env.SCROLL26_SPY) spy(w.d);
  };
  w.open();
  return w;
}

// (For looking into a walk: every frame's word of where the window and the view are.)
function spy(d) {
  const pos = d.v.pos;
  const keyRow = pos.keyRow.bind(pos);
  pos.keyRow = view => {
    const bring = pos.bring;
    const row = keyRow(view);
    console.log(
      `      frame: from ${view.from} cut ${view.cut} n ${view.ids.length} bring ${JSON.stringify(bring)} -> el ${row} into ${pos.into} | start ${pos.start} limit ${pos.limit} skip ${pos.skip} top ${Math.round(pos.top)} area ${Math.round(d.area.top)} spot ${JSON.stringify(pos.spot)} following ${pos.following} pinned ${pos.pinned}`
    );
    return row;
  };
}

const put = (w, k, d) => {
  const state = w.d.state;
  const env = { s: state.seq + 1, t: 1_700_000_000_000 + state.seq * 7, k, d };
  w.lines.push(env);
  apply(state, env);
};
const ev = (w, event) =>
  put(w, 'c', {
    type: 'stream_event',
    event,
    parent_tool_use_id: null,
    session_id: 'S',
  });

// The rows a line made are the item's.
function note(w, item, write) {
  const rows = w.d.state.items;
  const had = rows.length;
  write();
  if (item.what === 'call') {
    item.row = `tool:${item.id}`;
    if (!rows.some(r => r.id === item.row))
      w.flags.push(`E0 no row for the call ${item.id}`);
  } else {
    if (rows.length !== had + 1)
      w.flags.push(
        `E0 ${item.what} ${item.id}: ${rows.length - had} rows came for it`
      );
    item.row = rows[rows.length - 1]?.id;
  }
  w.items.push(item);
  return item;
}

const inputOf = (name, id) =>
  name === 'Bash'
    ? { command: `echo ${id}`, description: `Say =${id}.` }
    : {
        file_path: `/w/=${id}.ts`,
        pattern: `=${id}.`,
        old_string: 'a',
        new_string: 'b',
      };
const head = msg => ({
  model: 'claude-haiku',
  id: msg,
  type: 'message',
  role: 'assistant',
  stop_reason: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});
const whole = (w, msg, content, uuid) =>
  put(w, 'c', {
    type: 'assistant',
    message: { ...head(msg), content: [content] },
    parent_tool_use_id: null,
    session_id: 'S',
    uuid,
  });

// The log's lines, in the shapes of the recordings (fixtures/permission.jsonl,
// tools.jsonl, twoturns.jsonl, limits.jsonl, auth.jsonl).
const LOG = {
  person(w) {
    const n = (w.n += 1);
    const uuid = `u${n}`;
    note(w, { what: 'user', id: uuid, st: 'said' }, () => {
      put(w, 'u', {
        type: 'user',
        uuid,
        text: `question ${n}?`,
        images: [],
        files: [],
        local: null,
      });
      put(w, 'c', {
        type: 'user',
        message: {
          role: 'user',
          content: [{ type: 'text', text: `question ${n}?` }],
        },
        session_id: 'S',
        parent_tool_use_id: null,
        uuid,
        isReplay: true,
      });
    });
  },
  // An answer that came whole.
  words(w) {
    const n = (w.n += 1);
    note(
      w,
      { what: 'words', id: `x${n}`, st: 'said', h: 40 + 20 * (n % 5) },
      () =>
        whole(w, `msg_x${n}`, { type: 'text', text: `Answer ${n}.` }, `a${n}`)
    );
  },
  thought(w) {
    const n = (w.n += 1);
    note(w, { what: 'thought', id: `h${n}`, st: 'thought' }, () =>
      whole(
        w,
        `msg_h${n}`,
        { type: 'thinking', thinking: `pondering ${n}`, signature: 'x' },
        `a${n}`
      )
    );
  },
  // One call that came whole, with no stream (45 of the recordings' 113 results follow
  // such a line).
  asked(w, name) {
    const n = (w.n += 1);
    const id = `c${n}`;
    note(w, { what: 'call', id, name, st: 'open', whole: true }, () =>
      whole(
        w,
        `msg_c${n}`,
        { type: 'tool_use', id, name, input: inputOf(name, id) },
        `a${n}`
      )
    );
    return id;
  },
  answered(w, id, bad = false) {
    put(w, 'c', {
      type: 'user',
      parent_tool_use_id: null,
      session_id: 'S',
      uuid: `r${id}`,
      message: {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: id,
            content: bad ? `it broke at ${id}` : `printed ${id}`,
            is_error: bad,
          },
        ],
      },
    });
    w.items.find(i => i.id === id).st = bad ? 'failed' : 'done';
  },
  // A compaction, and the `user` line Claude Code writes after it (limits.jsonl: the
  // summary; the store keeps it in the compaction's own row).
  compacted(w) {
    const n = (w.n += 1);
    note(w, { what: 'note', id: `k${n}`, st: 'said' }, () => {
      put(w, 'c', {
        type: 'system',
        subtype: 'compact_boundary',
        compact_metadata: {
          trigger: 'auto',
          pre_tokens: 168400,
          post_tokens: 9200,
        },
        uuid: `k${n}`,
        session_id: 'S',
      });
      put(w, 'c', {
        type: 'user',
        isCompactSummary: true,
        parent_tool_use_id: null,
        message: {
          role: 'user',
          content:
            'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\nSummary:\n1. It went well.',
        },
        session_id: 'S',
        uuid: `ks${n}`,
      });
    });
  },
  // A turn's end (limits.jsonl): the line that says how long it took.
  ended(w) {
    const n = (w.n += 1);
    note(w, { what: 'note', id: `e${n}`, st: 'said' }, () =>
      put(w, 'c', {
        type: 'result',
        subtype: 'success',
        is_error: false,
        duration_ms: 4200,
        duration_api_ms: 3900,
        num_turns: 1,
        result: '',
        total_cost_usd: 0.116,
        terminal_reason: 'completed',
        usage: { input_tokens: 1200, output_tokens: 60 },
        session_id: 'S',
        uuid: `e${n}`,
      })
    );
  },
  // A turn that fails (auth.jsonl, limits.jsonl): the error in Claude's name, then the
  // turn's end, which says the same words and shows nothing.
  failed(w) {
    const n = (w.n += 1);
    const text = `API Error: it could not be reached (${n})`;
    note(w, { what: 'note', id: `f${n}`, st: 'said' }, () =>
      put(w, 'c', {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          ...head(`msg_f${n}`),
          model: '<synthetic>',
          content: [{ type: 'text', text }],
        },
        error: 'rate_limit',
        is_api_error_message: true,
        session_id: 'S',
        uuid: `f${n}`,
      })
    );
    note(w, { what: 'silent', id: `fe${n}`, st: 'said' }, () =>
      put(w, 'c', {
        type: 'result',
        subtype: 'success',
        is_error: true,
        duration_ms: 4200,
        duration_api_ms: 0,
        num_turns: 1,
        result: text,
        total_cost_usd: 0.01,
        terminal_reason: 'api_error',
        usage: { input_tokens: 1200, output_tokens: 60 },
        session_id: 'S',
        uuid: `fe${n}`,
      })
    );
  },
  // One message as Claude Code streams it: `blocks` of 'thinking', 'text', or a tool's
  // name. Yields where a frame may be drawn: what a person knows is then what the notes
  // say. `mid`: a call's result comes while the next call's block is open (the recorded
  // order); else every result after the message's stop.
  *message(w, blocks, { mid, bad }) {
    const n = (w.n += 1);
    const msg = `msg_s${n}`;
    ev(w, { type: 'message_start', message: { ...head(msg), content: [] } });
    const calls = [];
    for (const [index, kind] of blocks.entries()) {
      const k = (w.n += 1);
      if (kind === 'thinking') {
        const item = note(
          w,
          { what: 'thought', id: `h${k}`, st: 'thinking' },
          () =>
            ev(w, {
              type: 'content_block_start',
              index,
              content_block: { type: 'thinking', thinking: '', signature: '' },
            })
        );
        yield;
        for (const piece of ['Let me ', `think ${k}`]) {
          ev(w, {
            type: 'content_block_delta',
            index,
            delta: { type: 'thinking_delta', thinking: piece },
          });
          put(w, 'c', {
            type: 'system',
            subtype: 'thinking_tokens',
            estimated_tokens: 9,
          });
        }
        yield;
        whole(
          w,
          msg,
          { type: 'thinking', thinking: `Let me think ${k}`, signature: 'x' },
          `a${k}`
        );
        ev(w, { type: 'content_block_stop', index });
        item.st = 'thought';
        yield;
      } else if (kind === 'text') {
        const item = note(
          w,
          { what: 'words', id: `x${k}`, st: 'empty', h: 40 },
          () =>
            ev(w, {
              type: 'content_block_start',
              index,
              content_block: { type: 'text', text: '' },
            })
        );
        yield;
        const text = `Answer ${k}. It goes on for a while, word by word.`;
        const cuts = [0, 7, 20, text.length];
        for (let c = 1; c < cuts.length; c += 1) {
          ev(w, {
            type: 'content_block_delta',
            index,
            delta: {
              type: 'text_delta',
              text: text.slice(cuts[c - 1], cuts[c]),
            },
          });
          item.st = 'said';
          item.h += 20;
          yield;
        }
        whole(w, msg, { type: 'text', text }, `a${k}`);
        ev(w, { type: 'content_block_stop', index });
        yield;
      } else {
        const id = `c${k}`;
        const input = inputOf(kind, id);
        const json = JSON.stringify(input);
        const item = note(w, { what: 'call', id, name: kind, st: 'open' }, () =>
          ev(w, {
            type: 'content_block_start',
            index,
            content_block: { type: 'tool_use', id, name: kind, input: {} },
          })
        );
        yield;
        ev(w, {
          type: 'content_block_delta',
          index,
          delta: { type: 'input_json_delta', partial_json: json.slice(0, 9) },
        });
        if (mid && calls.length) {
          LOG.answered(w, calls.shift(), bad());
          yield;
        }
        ev(w, {
          type: 'content_block_delta',
          index,
          delta: { type: 'input_json_delta', partial_json: json.slice(9) },
        });
        whole(w, msg, { type: 'tool_use', id, name: kind, input }, `a${k}`);
        ev(w, { type: 'content_block_stop', index });
        item.whole = true;
        calls.push(id);
        yield;
      }
    }
    ev(w, {
      type: 'message_delta',
      delta: { stop_reason: calls.length ? 'tool_use' : 'end_turn' },
      usage: { output_tokens: 5 },
    });
    ev(w, { type: 'message_stop' });
    for (const id of calls) {
      LOG.answered(w, id, bad());
      yield;
    }
  },
};

// A turn of Claude's, line by line: messages of thoughts, words and calls, then its end.
function* turn(w, rand) {
  const pick = list => list[Math.floor(rand() * list.length)];
  LOG.person(w);
  yield;
  const messages = 1 + Math.floor(rand() * 6);
  const bad = () => rand() < 0.1;
  for (let m = 0; m < messages; m += 1) {
    const blocks = [];
    if (rand() < 0.4) blocks.push('thinking');
    if (rand() < 0.45 || m === messages - 1) blocks.push('text');
    const calls = m === messages - 1 ? 0 : 1 + Math.floor(rand() * 4);
    for (let i = 0; i < calls; i += 1) blocks.push(pick(TOOLS));
    yield* LOG.message(w, blocks, { mid: rand() < 0.5, bad });
    if (rand() < 0.04) {
      LOG.compacted(w);
      yield;
    }
  }
  if (rand() < 0.12) LOG.failed(w);
  else LOG.ended(w);
}

// What was said before the walk begins: turns that came whole.
function before(w, rand) {
  const turns = Math.floor(rand() * 7);
  const sizes = [0, 1, 2, 3, 5, 8, 20, 45, 100, 130];
  for (let t = 0; t < turns; t += 1) {
    LOG.person(w);
    const k = sizes[Math.floor(rand() * sizes.length)];
    for (let i = 0; i < k; i += 1) {
      if (rand() < 0.1) LOG.thought(w);
      const id = LOG.asked(w, TOOLS[i % TOOLS.length]);
      LOG.answered(w, id, rand() < 0.04);
    }
    LOG.words(w);
    if (rand() < 0.8) LOG.ended(w);
  }
}

// -- what the conversation is, as lines -----------------------------------------------------------

const doneWith = x =>
  x.what === 'call' ? x.st === 'done' : x.st === 'thought';
const byHand = (w, x) => x.what === 'call' && w.heads.get(x.id) === true;
// Whether a call shows what it did: as he left it by a click on its head; else with
// everything open (Ctrl+O), and in the look before where it opens by itself
// (mod/tools.js `describe`, `open`: an Edit; a Bash that printed or failed; not a Read
// nor a Grep). (The walk took every call for open in that look: a click on a Read's
// head was then "folded", where the pane had unfolded it, and the row stood under
// its run's line in the other look.)
const opened = (w, x) =>
  w.heads.get(x.id) ??
  (w.all ||
    (w.look === 'open' && (x.name === 'Edit' || (x.name === 'Bash' && x.st !== 'open'))));

// The look before ("/tools open"): which rows fold, as mod/transcript.js OPEN has it. Of
// the walk's tools Read and Grep are quiet steps; so is a thought that was thought. A
// run: quiet steps in a row, three and more, among the rows before his last message.
// Its fold is kept under the first row of its STRETCH (the thoughts and the Read and
// Grep calls in a row, whatever state each is in); a run that does not begin its
// stretch has a line named by both. Folded, nothing of it stands under its line but
// what he unfolded himself. Ctrl+O unfolds no run there.
const QUIET = new Set(['Read', 'Grep']);
const quiet = x =>
  x.what === 'thought' ? x.st === 'thought' : x.what === 'call' && QUIET.has(x.name) && x.st === 'done';
const kin = x => x.what === 'thought' || (x.what === 'call' && QUIET.has(x.name));
// → Map: an item of a run that folds → { id, name, open, n }.
function runsOpen(w) {
  const { items } = w;
  const runs = new Map();
  let last = -1;
  items.forEach((x, i) => {
    if (x.what === 'user') last = i;
  });
  let stretch = -1;
  let start = -1;
  const close = end => {
    if (start >= 0 && end - start + 1 >= 3) {
      const id = `fold:${items[stretch].row}`;
      const name = stretch < start ? `${id}+${items[start].row}` : id;
      const run = { id, name, open: w.said.get(id) === true, n: end - start + 1 };
      for (let k = start; k <= end; k += 1) runs.set(items[k], run);
    }
    start = -1;
  };
  for (let i = 0; i < last; i += 1) {
    const akin = kin(items[i]);
    if (akin && stretch < 0) stretch = i;
    if (quiet(items[i])) {
      if (start < 0) start = i;
    } else close(i - 1);
    if (!akin) stretch = -1;
  }
  close(last - 1);
  return runs;
}
function linesOpen(w) {
  const runs = runsOpen(w);
  const L = [];
  let at = null;
  for (const x of w.items) {
    const run = runs.get(x) ?? null;
    if (run) {
      if (run !== at) L.push({ name: run.name, line: true, run, item: x });
      if (run.open || byHand(w, x)) L.push({ name: x.row, run, item: x });
    } else if (x.what !== 'silent' && x.st !== 'empty')
      L.push({ name: x.row, run: null, item: x });
    at = run;
  }
  return L;
}
// What a run's fold is kept under, by its line's name.
const foldOf = name => name.split('+')[0];

// [{ name, line: a run's line, run, item }]: every call folds (the default look). A run:
// the calls and thoughts between two of anything else; it folds from three rows done
// with, two of them calls that ended well; its line is named by its first call.
function linesOf(w) {
  if (w.look !== 'folded') return linesOpen(w);
  const L = [];
  let S = [];
  const close = () => {
    if (!S.length) return;
    const done = S.filter(doneWith).length;
    const calls = S.filter(x => x.what === 'call' && x.st === 'done').length;
    const first = S.find(x => x.what === 'call');
    if (done >= 3 && calls >= 2) {
      const name = `fold:${first.row}`;
      const open = w.said.get(name) ?? w.all;
      const run = { name, open, n: S.length };
      L.push({ name, line: true, run, item: first });
      for (const x of S)
        if (open || !doneWith(x) || byHand(w, x))
          L.push({ name: x.row, run, item: x });
    } else for (const x of S) L.push({ name: x.row, run: null, item: x });
    S = [];
  };
  for (const x of w.items) {
    if (x.what === 'call' || x.what === 'thought') S.push(x);
    else {
      close();
      // (An answer of which no word came yet, a turn's end that says nothing: no line.)
      if (x.what !== 'silent' && x.st !== 'empty')
        L.push({ name: x.row, run: null, item: x });
    }
  }
  close();
  return L;
}

// The line of the run a call is of, where its run folds; else null.
function lineOver(w, item) {
  if (w.look !== 'folded') return runsOpen(w).get(item)?.name ?? null;
  let S = [];
  let name = null;
  const close = () => {
    if (!S.includes(item)) return void (S = []);
    const done = S.filter(doneWith).length;
    const calls = S.filter(x => x.what === 'call' && x.st === 'done').length;
    if (done >= 3 && calls >= 2)
      name = `fold:${S.find(x => x.what === 'call').row}`;
    S = [];
  };
  for (const x of w.items) {
    if (x.what === 'call' || x.what === 'thought') S.push(x);
    else close();
  }
  close();
  return name;
}

// A find stands on a call: the run that holds it is unfolded for as long as the find
// stands there, and goes back to how it was when the find moves on or closes, unless he
// clicked its line since (he knows: the find opened it).
function found(w, item) {
  const had = w.found;
  w.found = null;
  if (had && w.said.get(had.name) === true) {
    if (had.was === undefined) w.said.delete(had.name);
    else w.said.set(had.name, had.was);
  }
  const line = item ? lineOver(w, item) : null;
  if (!line) return;
  const name = foldOf(line);
  w.found = { name, was: w.said.get(name) };
  w.said.set(name, true);
}

// How tall each row is, by what a person sees of it (the stand-in's px).
function sizes(w) {
  const { heights } = w.d;
  for (const x of w.items) {
    let h = 40;
    if (x.what === 'user') h = 50;
    else if (x.what === 'words') h = x.h;
    else if (x.what === 'thought') h = 24;
    else if (x.what === 'call') h = opened(w, x) ? 150 : 30;
    heights.set(x.row, h);
  }
}

// -- what he sees ---------------------------------------------------------------------------------

// The rows and the runs' lines the scroll area holds, by name.
const kidsOf = d =>
  d.v.pos.keys.filter(key => key.startsWith('row-')).map(key => key.slice(4));
const childOf = (d, name) => d.v.pos.keys.indexOf(`row-${name}`);
// px from the view's top edge down to a child's top; null where it is not drawn.
const yOf = (d, name) => {
  const at = childOf(d, name);
  return at < 0 ? null : d.area.topOf(at) - d.area.top;
};
const tallOf = (d, name) => d.area.heights[childOf(d, name)] ?? 0;
const inView = (d, name) => {
  const y = yOf(d, name);
  return y !== null && y + tallOf(d, name) >= 1 && y < VIEW - 1;
};
// A run's line, a call's head: its own first px are in view, to click.
const clickable = (d, name) => {
  const y = yOf(d, name);
  return y !== null && y >= -4 && y < VIEW - 20;
};
// The line at the view's top edge: the first row or run's line that reaches under it.
function eyeOf(d, but = null) {
  const keys = d.v.pos.keys;
  let y = -d.area.top;
  for (let n = 0; n < keys.length; n += 1) {
    const h = d.area.heights[n] ?? 0;
    if (keys[n].startsWith('row-') && keys[n] !== `row-${but}` && y + h > 1)
      return { name: keys[n].slice(4), y };
    y += h;
  }
  return null;
}
// The view is at the content's top or end, and a line that was `y0` px under the top
// edge is `y1` px under it only because there is no further to go.
const ended = (d, y1, y0) =>
  (d.area.top < 2 && y1 < y0) ||
  // (At the end; a view that came within 4 px of the end is at the end, and goes there.)
  (Math.abs(d.area.top - d.area.most) < 2 && y1 > y0 - 4);
// What the find bar says: [the one it stands on, of how many], or null.
function barSays(d) {
  for (const [name, args] of d.seen.calls) {
    if (name !== 'child' || typeof args[0] !== 'string') continue;
    const said = /^(\d+) of (\d+)$/.exec(args[0]);
    if (said) return [Number(said[1]), Number(said[2])];
  }
  return null;
}

function look(w) {
  const { d } = w;
  const kids = kidsOf(d);
  const eye = eyeOf(d);
  return {
    kids,
    eye,
    top: d.area.top,
    most: d.area.most,
    latest: d.seen.latest,
    atEnd: d.atEnd(),
    away: Math.round(d.away()),
    earlier: d.seen.earlier,
    later: d.seen.later,
    // (The room under the end is none of the page.)
    filled: d.area.total - d.seen.end,
  };
}

// What is wrong with the page as it stands, by the list.
function judge(w, why) {
  const { d } = w;
  const flags = w.flags.splice(0);
  const now = look(w);
  const page = { ...now, L: null, first: null, last: null, edge: false };
  if (now.latest === now.atEnd)
    flags.push(
      `L "Latest" ${now.latest ? 'shows' : 'does not show'} and the end is ${now.atEnd ? '' : 'not '}in view (${now.away} px away, "Show later" ${now.later}; ${why})`
    );
  if (
    now.earlier > 0 &&
    Number.isFinite(now.earlier) &&
    !now.later &&
    !w.finding &&
    w.keyed === false &&
    now.filled < VIEW - 2 * LINE_H
  )
    flags.push(
      `B the pane shows ${now.kids.length} lines, ${Math.round(now.filled)} px of them, over "Show earlier (${now.earlier} more)" (${why})`
    );
  const L = linesOf(w);
  page.L = L;
  const at = new Map(L.map((x, i) => [x.name, i]));
  const idx = now.kids.map(name => at.get(name));
  const odd = now.kids.filter((_, i) => idx[i] === undefined);
  if (odd.length) {
    flags.push(
      `A1 drawn and not of the conversation as he knows it: ${odd.slice(0, 4).join(' ')} (${why})`
    );
    return { flags, page };
  }
  let seq = idx.slice();
  // The line of the run the page begins inside stands over the page's first row: a row
  // of that run, or (the run's rows on the page all behind the line) the row after it.
  const lineRun = seq.length > 1 && L[seq[0]].line ? L[seq[0]].run : null;
  const between = lineRun ? L.slice(seq[0] + 1, seq[1]) : [];
  if (
    lineRun &&
    seq[1] !== seq[0] + 1 &&
    between.every(x => x.run === lineRun) &&
    (L[seq[1]].run === lineRun || !lineRun.open)
  ) {
    page.edge = true;
    seq = seq.slice(1);
    // (That line stands over the first row of every page of its run: it is no place in
    // the conversation, and what he reads is the row under it.)
    if (page.eye?.name === now.kids[0]) page.eye = eyeOf(d, now.kids[0]);
  } else if (seq.length === 1 && L[seq[0]].line) page.alone = true;
  for (let i = 1; i < seq.length; i += 1)
    if (seq[i] !== seq[i - 1] + 1) {
      flags.push(
        `A1 the page is not one piece: after ${L[seq[i - 1]].name} comes ${L[seq[i]].name}, and between them stand ${seq[i] - seq[i - 1] - 1} lines (${L[seq[i - 1] + 1]?.name}; ${why})`
      );
      break;
    }
  if (!seq.length) {
    if (L.length)
      flags.push(`A1 nothing of the conversation is drawn (${why})`);
    return { flags, page };
  }
  page.first = seq[0];
  page.last = seq.at(-1);
  if (!page.alone) {
    const above = seq[0] - (page.edge ? 1 : 0);
    const under = L.length - 1 - seq.at(-1);
    if (now.earlier !== Infinity && now.earlier !== above)
      flags.push(
        `A2 "Show earlier (${now.earlier} more)" over a page that has ${above} lines before it (${why})`
      );
    if (now.later !== Infinity && now.later !== under)
      flags.push(
        `A2 "Show later (${now.later} newer)" under a page that has ${under} lines after it (${why})`
      );
  }
  return { flags, page };
}

// The keys hold the view where they put one of his messages at the top edge.
function keyedNow(w) {
  const eye = eyeOf(w.d);
  return (
    Boolean(eye) &&
    Math.abs(eye.y) <= 1 &&
    w.items.some(x => x.what === 'user' && x.row === eye.name)
  );
}

// Everything comes to rest: the pane's timers, the layout's passes.
function settle(d) {
  d.run(300);
  d.draw();
  d.run(300);
}
const drawn = w => {
  sizes(w);
  w.d.v.changed();
  w.d.draw();
};

const FULL = 80; // lines: what one page holds at most

// The acts, as numbers a replay reads the same way: each mix says up to which number an
// act is drawn, and which message keys a 'key' act presses. "first" is never changed:
// its seeds are named (test/scroll26b-walk.test.mjs).
const MIXES = {
  first: {
    upTo: [
      ['log', 0.3], ['burst', 0.36], ['wheel', 0.5], ['far', 0.54], ['page', 0.66],
      ['line', 0.76], ['head', 0.8], ['key', 0.86], ['ctrlo', 0.9], ['tools', 0.92],
      ['find', 0.96], ['unfind', 0.975], ['reload', 0.985], ['prevs', 0.99], ['latest', 1],
    ],
    keys: ['prev', 'prev', 'next', 'top', 'bottom'],
    openClicks: false, // in "/tools open" the clicks on lines and heads rest
  },
  keys: {
    upTo: [
      ['log', 0.2], ['burst', 0.24], ['wheel', 0.37], ['far', 0.4], ['page', 0.47],
      ['line', 0.52], ['head', 0.54], ['key', 0.78], ['ctrlo', 0.8], ['tools', 0.82],
      ['find', 0.9], ['unfind', 0.925], ['reload', 0.935], ['prevs', 0.975], ['latest', 1],
    ],
    keys: ['prev', 'prev', 'prev', 'next', 'next', 'next', 'top', 'bottom'],
    openClicks: true,
  },
};
function draw(rand, mix) {
  const r = rand();
  const x = rand();
  const y = rand();
  const [t] = mix.upTo.find(([, upTo]) => r < upTo);
  return { t, x, y };
}

// Where a message key goes, as he sees it (KN): { to: the message of his that is to
// stand at the top edge, null where there is none that way; drawn: it is on the page;
// here: where he reads, among everything said; from: the line at the top edge }.
// Null where he cannot say (nothing is drawn).
// (A run's line: where its run begins; in the look before a line may be named by its
// stretch's first row and its own.)
const placeOf = (order, name) => order.get(name.replace(/^fold:/, '').split('+').at(-1));
function keyGoes(w, b, what) {
  const eye = b.eye;
  if (!eye) return null;
  const mine = w.items.filter(x => x.what === 'user').map(x => x.row);
  const order = new Map(w.items.map((x, i) => [x.row, i]));
  const here = placeOf(order, eye.name);
  if (here === undefined) return null;
  const up = what === 'prev';
  let to;
  if (mine.includes(eye.name) && Math.abs(eye.y) <= 1)
    to = mine[mine.indexOf(eye.name) + (up ? -1 : 1)];
  else if (b.atEnd) to = up ? mine.at(-1) : null;
  else if (up)
    to = mine.filter(row => order.get(row) < here || (row === eye.name && eye.y < -1)).at(-1);
  else to = mine.find(row => order.get(row) > here || (row === eye.name && eye.y > 1));
  to ??= null;
  return { what, to, here, from: eye, drawn: to !== null && b.kids.includes(to), earlier: b.earlier, later: b.later };
}

// What is wrong with where the key went: `p` is the page after it.
function landed(w, want, p) {
  if (!want) return [];
  const { d } = w;
  const order = new Map(w.items.map((x, i) => [x.row, i]));
  const up = want.what === 'prev';
  const key = up ? 'previous' : 'next';
  const now = p.eye ? placeOf(order, p.eye.name) : undefined;
  const read = `${want.from.name}, ${Math.round(want.from.y)} px under the top edge`;
  if (want.to !== null) {
    const y = yOf(d, want.to);
    if (y !== null && Math.abs(y) <= 1) return [];
    // (It is the first line of the page, and the view is as far up as it goes: under
    // "Show earlier", or under the room over the conversation's first row.)
    if (d.area.top < 2 && p.eye?.name === want.to) return [];
    // (A page away: the press turned the page that way and passed none of his.)
    const to = order.get(want.to);
    const between = now !== undefined && (up ? now > to && now <= want.here : now < to && now >= want.here);
    if (!want.drawn && between) return [];
    return [
      `KN the ${key}-message key: the nearest of his messages ${up ? 'above' : 'below'} where he read (${read}) is ${want.to}, and it ${y === null ? 'is not drawn' : `stands ${Math.round(y)} px under the top edge`} (at the top edge: ${p.eye?.name}; that message was ${want.drawn ? 'on the page' : 'a page away'})`,
    ];
  }
  if (up) {
    // None of his above: the conversation's start, or a page turned towards it.
    if (d.area.top < 2 && !d.seen.earlier) return [];
    if (want.earlier > 0 && now !== undefined && now <= want.here) return [];
    return [
      `KN the previous-message key with none of his messages above where he read (${read}): the conversation's start is not in view ("Show earlier" ${d.seen.earlier}, ${Math.round(d.area.top)} px down)`,
    ];
  }
  if (d.atEnd()) return [];
  if (want.later > 0 && now !== undefined && now >= want.here) return [];
  return [
    `KN the next-message key with none of his messages below where he read (${read}): the end is not in view (${Math.round(d.away())} px away, "Show later" ${d.seen.later})`,
  ];
}

// The rows that hold a find's words, in the conversation's order, as he can count them.
function holding(w, query) {
  const out = [];
  for (const x of w.items) {
    const text = x.what === 'call' && x.whole ? `=${x.id}.` : '';
    if (text.includes(query)) out.push(x);
  }
  return out;
}

// One walk: null, or { seed, step, acts, flags }.
export async function walk(
  seed,
  { acts = 60, only = null, trace = false, through = false, mix = 'first' } = {}
) {
  const rand = rng(seed);
  const lots = rng(seed * 7919 + 13);
  const mixed = MIXES[mix];
  if (!mixed) throw new Error(`no such mix: ${mix}`);
  const w = world();
  const done = [];
  const raised = [];
  const tell = list => {
    for (const flag of list)
      if (!only || only.includes(flag.split(' ')[0])) raised.push(flag);
  };
  try {
    before(w, rand);
    drawn(w);
    settle(w.d);
    tell(judge(w, 'at the start').flags);
    for (let step = 0; step < acts && (through || !raised.length); step += 1) {
      const a = draw(lots, mixed);
      const { d } = w;
      const was = judge(w, 'before');
      const b = was.page;
      // He was at the end with nothing holding the view: rows that come keep it there.
      const followed = !b.latest && b.atEnd && w.keyed === false;
      // (Or he cannot say which: both are his page.)
      const either = !b.latest && b.atEnd && w.keyed === null;
      let down = false; // he moved towards the end
      let did = a.t;
      let his = true; // an act of his that moves the view
      let isLog = false;
      let going = null; // a message key: where it is to go (KN)
      const flags = [];
      const first = []; // what the frame right after the act showed
      const peek = why => {
        const p = judge(w, why);
        for (const f of p.flags) if (/^B /.test(f)) first.push(f);
      };
      switch (a.t) {
        case 'log': {
          isLog = true;
          his = false;
          if (!w.script) w.script = turn(w, rand);
          const steps = 1 + Math.floor(a.x * 4);
          for (let i = 0; i < steps && w.script; i += 1) {
            if (w.script.next().done) w.script = null;
            drawn(w);
          }
          did = 'log';
          break;
        }
        case 'burst': {
          isLog = true;
          his = false;
          if (w.script) {
            // (A turn is being written: it goes on.)
            for (let i = 0; i < 12 && w.script; i += 1)
              if (w.script.next().done) w.script = null;
            drawn(w);
            did = 'log on';
            break;
          }
          LOG.person(w);
          const k = 2 + Math.floor(a.x * (a.y < 0.3 ? 90 : 12));
          for (let i = 0; i < k; i += 1) {
            const id = LOG.asked(w, TOOLS[i % TOOLS.length]);
            if (rand() < 0.3) drawn(w);
            LOG.answered(w, id, rand() < 0.05);
            if (rand() < 0.3) drawn(w);
          }
          drawn(w);
          break;
        }
        case 'wheel': {
          // (Down, towards the end: what the keys or a find kept is let go there.)
          const px = Math.round((a.x - 0.4) * 2400);
          if (px < 0) down = true;
          d.scroll(px);
          break;
        }
        case 'far':
          if (a.x >= 0.6) down = true;
          d.scroll(a.x < 0.6 ? 100000 : -100000);
          break;
        case 'page': {
          const ways = ['earlier', 'later'].filter(way => d.seen[way] > 0);
          if (!ways.length) {
            did = 'none';
            break;
          }
          const way = ways[Math.floor(a.x * ways.length)];
          did = `page ${way}`;
          if (w.keyed) w.keyed = null;
          // He goes to the line first: it is at the page's top, or at its bottom. (Or
          // it is in view where he stands.)
          const at = d.v.pos.keys.indexOf(way);
          const y = at < 0 ? null : d.area.topOf(at) - d.area.top;
          if (a.y < 0.6 || y === null || y < 0 || y > VIEW - LINE_H) {
            d.scroll(way === 'earlier' ? 100000 : -100000);
            settle(d);
          }
          if (!(d.seen[way] > 0)) {
            did = 'none';
            break;
          }
          const old = judge(w, 'at the line');
          const read = old.page.eye;
          const n0 = d.seen[way];
          d.click(way);
          peek(`the frame after "Show ${way}"`);
          settle(d);
          const now = judge(w, `after "Show ${way}"`);
          // What the click brought: the lines that were not drawn and stand on that side
          // of what was. (Not the line that stands over the first row of a page that
          // begins inside its run: it is drawn on every page of the run, and counted
          // on none.)
          const had = new Set(old.page.kids);
          const over = old.page.edge ? old.page.kids[0] : null;
          const edge = now.page.edge ? now.page.kids[0] : null;
          const kept = now.page.kids.filter(
            (id, n) => had.has(id) && id !== over && !(n === 0 && id === edge)
          );
          const side = now.page.kids.indexOf(
            way === 'earlier' ? kept[0] : kept.at(-1)
          );
          const fresh = now.page.kids.filter(
            (id, n) =>
              !had.has(id) &&
              (side < 0 || (way === 'earlier' ? n < side : n > side))
          );
          const e = way === 'earlier' ? 'e' : 'l';
          if (!fresh.length)
            flags.push(
              `P1${e} "Show ${way} (${n0})" brought nothing (the page: ${now.page.kids.length} lines)`
            );
          else if (Number.isFinite(n0) && fresh.length < Math.min(n0, PAGE / 2))
            flags.push(
              `P2${e} "Show ${way} (${n0})" brought ${fresh.length} lines: no page`
            );
          const n1 = d.seen[way];
          if (
            fresh.length &&
            Number.isFinite(n0) &&
            Number.isFinite(n1) &&
            n0 - n1 !== fresh.length
          )
            flags.push(
              `P3${e} "Show ${way} (${n0})" brought ${fresh.length} lines and now says ${n1}`
            );
          if (read && fresh.length) {
            const y1 = yOf(d, read.name);
            if (y1 === null)
              flags.push(
                `P4${e} "Show ${way}": the line he read (${read.name}) is gone from the page (${old.page.kids.length} lines to ${now.page.kids.length}${w.finding ? '; after a find' : ''})`
              );
            else if (Math.abs(y1 - read.y) > 1 && !ended(d, y1, read.y))
              flags.push(
                `P6${e} "Show ${way}": the line he read (${read.name}) was ${read.y} px under the view's top and is ${y1}`
              );
          }
          const o = old.page;
          const p = now.page;
          if (
            o.L &&
            p.L &&
            o.first !== null &&
            p.first !== null &&
            fresh.length
          ) {
            // (By the list as it is now: no line of the log came between.)
            const where = new Map(p.L.map((x, i) => [x.name, i]));
            const oldFirst = where.get(o.L[o.first].name);
            const oldLast = where.get(o.L[o.last].name);
            const gap =
              way === 'later' ? p.first - oldLast - 1 : oldFirst - p.last - 1;
            if (Number.isFinite(gap) && gap > 0)
              flags.push(
                `P5 "Show ${way}": ${gap} lines (${p.L[way === 'later' ? oldLast + 1 : p.last + 1].name} …) are on neither page`
              );
          }
          break;
        }
        case 'line': {
          const lines = b.kids.filter(
            id => id.startsWith('fold:') && clickable(d, id)
          );
          if (!lines.length || (w.look !== 'folded' && !mixed.openClicks)) {
            did = 'none';
            break;
          }
          his = false;
          const name = lines[Math.floor(a.x * lines.length)];
          did = `line ${name}`;
          // (The line over the page's first row: the page is kept at it, under his
          // pointer, as at a find's row.)
          if (w.keyed || (b.edge && name === b.kids[0])) w.keyed = null;
          if (b.edge && name === b.kids[0]) w.lined = true;
          const y = yOf(d, name);
          const i = b.kids.indexOf(name);
          const over = i > 0 ? b.kids[i - 1] : null;
          // (Ctrl+O unfolds every run where every call folds, and none in the look before.)
          const open = w.said.get(foldOf(name)) ?? (w.look === 'folded' ? w.all : false);
          w.said.set(foldOf(name), !open);
          sizes(w);
          d.click(name);
          peek('the frame after a click on a line');
          settle(d);
          const y1 = yOf(d, name);
          const kids = kidsOf(d);
          const clamped =
            Math.abs(d.area.top - d.area.most) < 2 || d.area.top < 2;
          if (y1 === null)
            flags.push(`K the line he clicked (${name}) is gone`);
          else if (Math.abs(y1 - y) > 1 && !clamped)
            flags.push(
              `K the line he clicked (${name}) was ${y} px under the view's top and is ${y1} (${b.kids.length} lines to ${kids.length})`
            );
          else if (over && kids[kids.indexOf(name) - 1] !== over)
            flags.push(
              `K over the line he clicked (${name}) stood ${over}, now ${kids[kids.indexOf(name) - 1]}`
            );
          break;
        }
        case 'head': {
          const heads = b.kids.filter(
            id => id.startsWith('tool:') && clickable(d, id)
          );
          if (!heads.length || (w.look !== 'folded' && !mixed.openClicks)) {
            did = 'none';
            break;
          }
          his = false;
          const row = heads[Math.floor(a.x * heads.length)];
          const item = w.items.find(x => x.row === row);
          const y = yOf(d, row);
          const open = opened(w, item);
          w.heads.set(item.id, !open);
          sizes(w);
          did = `head ${row}`;
          if (w.keyed) w.keyed = null;
          try {
            d.clickOn(`${d.v.key}-tool-${row}`);
          } catch {
            w.heads.set(item.id, open);
            sizes(w);
            did = 'none';
            break;
          }
          settle(d);
          const y1 = yOf(d, row);
          const clamped =
            Math.abs(d.area.top - d.area.most) < 2 || d.area.top < 2;
          if (y1 === null) {
            // (Folded again inside a folded run: it is behind the run's line.)
            const line = lineOver(w, item);
            const still = linesOf(w).some(x => x.name === row);
            if (still || !line)
              flags.push(`H the call he clicked (${row}) is gone`);
          } else if (Math.abs(y1 - y) > 1 && !(clamped && open))
            flags.push(
              `H the call he clicked (${row}) was ${y} px under the view's top and is ${y1}`
            );
          break;
        }
        case 'key': {
          const what = mixed.keys[Math.floor(a.x * mixed.keys.length)];
          did = `key ${what}`;
          const screen = `${b.kids.join(' ')}@${Math.round(b.top)}`;
          if (what === 'prev' || what === 'next') going = keyGoes(w, b, what);
          d.v.scrollKey(what, d.cx);
          d.draw();
          settle(d);
          const now = look(w);
          // (By the list: one of his messages stands before the line at the top edge,
          // or after it.)
          const mine = w.items.filter(x => x.what === 'user').map(x => x.row);
          const order = new Map(w.items.map((x, i) => [x.row, i]));
          const here = b.eye ? placeOf(order, b.eye.name) : undefined;
          const more =
            here === undefined
              ? false
              : what === 'prev'
                ? mine.some(row => order.get(row) < here) || b.top > 2
                : what === 'next'
                  ? !b.atEnd
                  : false;
          if (more && `${now.kids.join(' ')}@${Math.round(now.top)}` === screen)
            flags.push(
              `KD the ${what === 'prev' ? 'previous' : 'next'}-message key changed nothing on screen (the line at the top edge: ${b.eye?.name}; "Show earlier" ${b.earlier}, "Show later" ${b.later})`
            );
          // The keys hold the view where they put one of his messages at the top edge.
          // (The end key lets go of everything; so does the next-message key past his
          // last message. The others, while a find holds the view: he cannot say.)
          // (26T6, strict again. It was "cannot say" after every key that put none of
          // his messages at the edge once anything had held the view, and after
          // every key with the end in view: a key that left the keys' hold in place
          // was let pass. He CAN say: the key put his message at the top edge, and
          // holds the view there, the end in view or not; the next-message key with
          // none of his below went to the end and let go of everything; any other
          // key that put none there holds nothing, unless the find bar is open or a
          // run's line keeps the page.)
          const put =
            going !== null &&
            going.to !== null &&
            Math.abs(yOf(d, going.to) ?? VIEW) <= 1;
          const toEnd = what === 'next' && going !== null && going.to === null && d.atEnd();
          if (what === 'bottom' || toEnd) w.lined = false;
          w.keyed =
            what === 'bottom' || toEnd
              ? false
              : put
                ? true
                : w.finding || w.lined || (going === null && what !== 'top')
                  ? null
                  : false;
          break;
        }
        case 'prevs': {
          // The previous-message key, until the conversation's start: every press
          // gets somewhere, and the start is reached.
          did = 'prevs';
          const mine = w.items.filter(x => x.what === 'user').length;
          const most = mine + Math.ceil(w.items.length / (PAGE / 2)) + 6;
          let reached = false;
          for (let i = 0; i < most && !reached; i += 1) {
            // (Each press goes to the nearest of his messages above: KN.)
            const want = keyGoes(w, judge(w, 'before a press').page, 'prev');
            d.v.scrollKey('prev', d.cx);
            d.draw();
            settle(d);
            if (flags.length < 2)
              flags.push(...landed(w, want, judge(w, 'after a press').page));
            reached = !d.seen.earlier && d.area.top < 2;
          }
          w.keyed = keyedNow(w) ? true : w.finding || w.lined ? null : false;
          if (!reached)
            flags.push(
              `KR ${most} presses of the previous-message key did not reach the conversation's start ("Show earlier" ${d.seen.earlier}, ${Math.round(d.area.top)} px down)`
            );
          break;
        }
        case 'ctrlo':
          his = false;
          w.all = !w.all;
          sizes(w);
          d.v.toggleDetails(d.cx);
          d.draw();
          peek('the frame after Ctrl+O');
          break;
        case 'tools':
          his = false;
          // (He types it in the box: not while the find bar has the keyboard.)
          if (w.finding) {
            did = 'none';
            break;
          }
          w.look = w.look === 'open' ? 'folded' : 'open';
          sizes(w);
          await d.v.runLocal('tools', w.look, d.cx);
          d.draw();
          did = `tools ${w.look}`;
          if (w.look === 'folded') peek('the frame after /tools folded');
          break;
        case 'find': {
          // He looks for one call, or (a second find while the bar is open) steps on.
          if (w.finding) {
            const way = a.x < 0.7 ? 'next' : 'prev';
            did = `find ${way}`;
            await d.command(`find:${way}`);
          } else {
            const calls = w.items.filter(x => x.what === 'call' && x.whole);
            if (!calls.length) {
              did = 'none';
              break;
            }
            const hit = calls[Math.floor(a.x * calls.length)];
            // (One call by its own name; or, the name cut short, every call it begins.)
            const query = a.y < 0.7 ? `=${hit.id}.` : `=${hit.id.slice(0, 2)}`;
            w.finding = { query };
            did = `find ${query}`;
            await d.command(`find:${query}`);
          }
          // (The find put the view where it is, and keeps it there.)
          w.keyed = true;
          settle(d);
          const says = barSays(d);
          const rows = holding(w, w.finding.query);
          found(w, says ? rows[says[0] - 1] : null);
          if (!says && !rows.length) void says;
          else if (!says)
            flags.push(
              `F the bar does not say where it stands (${rows.length} rows hold "${w.finding.query}")`
            );
          else if (says[1] !== rows.length)
            flags.push(
              `F the bar says ${says[0]} of ${says[1]}, and ${rows.length} rows hold "${w.finding.query}"`
            );
          else {
            const hit = rows[says[0] - 1];
            if (yOf(d, hit.row) === null)
              flags.push(
                `F the bar says ${says[0]} of ${says[1]}, and that row (${hit.row}) is not drawn`
              );
            else if (!inView(d, hit.row))
              flags.push(
                `F the bar says ${says[0]} of ${says[1]}, and that row (${hit.row}) is ${yOf(d, hit.row)} px from the view's top`
              );
          }
          break;
        }
        case 'unfind':
          if (!w.finding) {
            did = 'none';
            break;
          }
          his = false;
          w.finding = null;
          // (What the find held is let go; what the keys held is not: he cannot say
          // which it was.)
          if (w.keyed) w.keyed = null;
          found(w, null);
          sizes(w);
          await d.command('find:close');
          break;
        case 'latest':
          if (!d.seen.latest) {
            did = 'none';
            break;
          }
          w.keyed = false;
          w.lined = false;
          d.click('latest');
          settle(d);
          if (!d.atEnd())
            flags.push(
              `E after "Latest" the end is not in view (${Math.round(d.away())} px away, "Show later" ${d.seen.later})`
            );
          break;
        case 'reload': {
          // The pane is loaded anew: the log is read again, his folds are forgotten.
          void d.v.close(d.cx);
          w.said.clear();
          w.heads.clear();
          w.all = false;
          w.look = 'folded';
          w.finding = null;
          w.found = null;
          w.keyed = false;
          w.lined = false;
          w.open();
          for (const env of w.lines) apply(w.d.state, env);
          drawn(w);
          break;
        }
        default:
          throw new Error(a.t);
      }
      done.push(did);
      if (did === 'none') continue;
      settle(w.d);
      // (At the end by his own move: nothing holds the view any more.)
      if (down) w.keyed = w.d.atEnd() ? false : w.keyed ? null : w.keyed;
      if (down && w.d.atEnd()) w.lined = false;
      const after = judge(w, `after ${did}`);
      const p = after.page;
      flags.push(...first, ...after.flags, ...landed(w, going, p));
      const at = w.d;
      // M: what he reads does not move at an act that is no move of his.
      if (!his && a.t !== 'reload' && b.eye) {
        if (isLog && followed) {
          if (!p.atEnd)
            flags.push(
              `E he was at the end, the log went on, and the end is ${p.away} px away ("Show later" ${p.later})`
            );
        } else if (isLog && either && p.atEnd) void 0;
        else {
          const how = isLog
            ? b.later
              ? 'full'
              : 'log'
            : a.t === 'ctrlo' || a.t === 'tools'
              ? 'look'
              : 'fold';
          const y1 = yOf(at, b.eye.name);
          // (A click on a line moves what stands under that line: the fold's own walk.)
          const under =
            a.t === 'line' &&
            b.kids.indexOf(b.eye.name) > b.kids.indexOf(did.slice(5));
          // (A page that holds all a frame can draw, and he read its last line: a
          // line that comes over it leaves it out, behind "Show later".)
          // (26T6, strict again: it is AFTER the page now, by the list. It was "the
          // line 'Show later' is there", which is there too where the page moved
          // on past the line he read.)
          const placed = p.L ? p.L.findIndex(x => x.name === b.eye.name) : -1;
          const behind = p.L && p.last !== null ? placed > p.last : p.later > 0;
          const pushed =
            b.kids.length >= FULL &&
            b.kids.indexOf(b.eye.name) >= b.kids.length - 2 &&
            behind;
          if (under || (y1 === null && pushed)) void y1;
          else if (y1 === null && p.L?.some(x => x.name === b.eye.name))
            flags.push(
              `M${how} ${did}: the line he read (${b.eye.name}) is no longer on the page, which begins at ${p.kids[0]} (${b.kids.length} lines to ${p.kids.length}, "Show earlier" ${b.earlier} to ${p.earlier}, "Latest" ${b.latest} to ${p.latest})`
            );
          else if (y1 === null) {
            // It went behind a run's line, or its line is gone: where it stood is
            // still in view: a line that stood beside it, or the line that stands
            // where it did in the conversation now (the last one before it).
            const i = b.kids.indexOf(b.eye.name);
            const beside = [...b.kids.slice(Math.max(0, i - 3), i + 4)];
            const order = new Map(w.items.map((x, n) => [x.row, n]));
            const mine = placeOf(order, b.eye.name);
            // (The line of the run it is of now.)
            const its = w.items.find(x => x.row === b.eye.name);
            const line = its ? lineOver(w, its) : null;
            if (line) beside.push(line);
            if (p.L && mine !== undefined) {
              let last = -1;
              p.L.forEach((x, n) => {
                if (order.get(x.item.row) <= mine) last = n;
              });
              for (const n of [last, last + 1])
                if (p.L[n]) beside.push(p.L[n].name);
            } else if (mine !== undefined) {
              // (In the look before the list is not kept: a row that stands within
              // three rows of it in the conversation.)
              for (const name of p.kids) {
                const n = placeOf(order, name);
                if (n !== undefined && Math.abs(n - mine) <= 3)
                  beside.push(name);
              }
            }
            if (!beside.some(name => inView(at, name)))
              flags.push(
                `M${how} ${did}: the line he read (${b.eye.name}) folded away, and no line that stood beside it is in view (first on screen: ${eyeOf(at)?.name})`
              );
            // ML: it went behind its run's line as the log went on (the run formed
            // over it, or took it in): the line stands at the top edge, where the
            // row did, unless the view can go no further down.
            const yLine = isLog && line && p.L ? yOf(at, line) : null;
            if (
              yLine !== null &&
              !(yLine <= 1 && yLine + tallOf(at, line) > 1) &&
              !(Math.abs(at.area.top - at.area.most) < 2 && yLine > 0)
            )
              flags.push(
                `ML ${did}: the row he read (${b.eye.name}) went behind its run's line (${line}) as the log went on, and the line stands ${Math.round(yLine)} px under the top edge (at the top edge: ${eyeOf(at)?.name})`
              );
          } else if (Math.abs(y1 - b.eye.y) > 1) {
            // (A row that is less tall now than what of it was above the edge: its
            // last px are at the edge.)
            const shrank =
              tallOf(at, b.eye.name) < 1 - b.eye.y && inView(at, b.eye.name);
            if (!shrank && !ended(at, y1, b.eye.y))
              flags.push(
                `M${how} ${did}: he read ${b.eye.name} ${b.eye.y} px under the view's top, and it is ${y1} (${b.kids.length} lines to ${p.kids.length}; at the end before: ${followed})`
              );
          }
          // T: nor does the page begin at another line while the log goes on.
          if (isLog && b.L && p.L && b.first !== null && p.first !== null) {
            const name = b.L[b.first].name;
            // (But for the line of a run that formed around that row: it stands over
            // the first row of every page that begins inside its run.)
            const now = p.L[p.first];
            const was = p.L.find(x => x.name === name);
            // (Nor where the end came into view by itself, rows folding under him:
            // "Latest" is gone, and the page is the end's.)
            const atEnd = p.atEnd && !p.latest;
            if (
              was &&
              now.name !== name &&
              !atEnd &&
              !(now.line && now.run === was.run)
            )
              flags.push(
                `T${how} ${did}: he reads further up, the log went on, and the page begins at ${p.L[p.first].name}: it began at ${name}`
              );
          }
        }
      }
      if (trace) {
        const pos = at.v.pos;
        console.log(
          `${step} ${did}: ${p.kids.length} lines [${p.kids.slice(0, 6).join(' ')} … ${p.kids.slice(-2).join(' ')}] eye ${JSON.stringify(p.eye)} top ${Math.round(p.top)}/${Math.round(p.most)} earlier ${p.earlier} later ${p.later} latest ${p.latest} | ${JSON.stringify({ top: pos.top0 ?? pos.first, limit: pos.limit, skip: pos.skip, floor: pos.floor, before: pos.before, following: pos.following, room: pos.room, keyId: pos.keyId })}`
        );
        if (process.env.SCROLL26_SPY && p.L)
          console.log(
            `      his list: ${p.L.slice(
              Math.max(0, (p.first ?? 0) - 4),
              (p.first ?? 0) + 4
            )
              .map(
                x =>
                  `${x.name}${x.line ? (x.run.open ? '(open)' : '(folded)') : ''}`
              )
              .join(' ')} | first ${p.first} edge ${p.edge} keyed ${w.keyed}`
          );
        if (process.env.SCROLL26_SPY && p.eye) {
          const i = p.kids.indexOf(p.eye.name);
          console.log(
            `      on screen: ${p.kids
              .slice(Math.max(0, i - 1), i + 8)
              .map(name => `${name}@${yOf(at, name)}`)
              .join(' ')}`
          );
        }
        for (const f of flags) console.log(`   ${f}`);
      }
      tell(flags);
      if (raised.length && !through)
        return { seed, step, acts: done.slice(-14), flags: raised };
    }
    return raised.length
      ? { seed, step: -1, acts: done.slice(-14), flags: raised }
      : null;
  } catch (e) {
    return {
      seed,
      step: done.length,
      acts: done.slice(-14),
      flags: [
        `X threw: ${String(e?.stack ?? e)
          .split('\n')
          .slice(0, 4)
          .join(' | ')}`,
      ],
    };
  } finally {
    void w.d.v.close(w.d.cx);
  }
}

// A walk is over: the job it ran in ends here. (A walk awaits only what is answered
// already, so many of them in a row are ONE job of the engine, and what a WeakRef was
// made of or asked for in a job is held until that job ends: test/stubs/ends.mjs
// notes every session by one. Every pane of every walk stayed, with its rows: about
// 2 MB a walk, and a run of 480 seeds ended at 768 MB: 26T9.)
export const over = () => new Promise(done => setImmediate(done));

// Many walks: { ran, failures, kinds: how many walks each sentence flagged }.
export async function walks(from, seeds, how = {}) {
  const failures = [];
  // (`these`: those seeds and no others.)
  const all = how.these ?? Array.from({ length: seeds }, (_, i) => from + i);
  for (const seed of all) {
    const f = await walk(seed, how);
    if (f) failures.push(f);
    await over();
  }
  const kinds = {};
  for (const f of failures)
    for (const kind of new Set(f.flags.map(flag => flag.split(' ')[0])))
      kinds[kind] = (kinds[kind] ?? 0) + 1;
  return { ran: all.length, failures, kinds };
}

// What a test says of walks that failed: the seeds, and the first of each kind whole.
export function told(result) {
  const out = [
    `${result.failures.length} of ${result.ran} walks flagged: seeds ${result.failures
      .slice(0, 12)
      .map(f => f.seed)
      .join(', ')}`,
  ];
  const first = new Set();
  for (const f of result.failures) {
    const kind = f.flags[0].split(' ')[0];
    if (first.has(kind)) continue;
    first.add(kind);
    out.push(
      `seed ${f.seed}, act ${f.step}: ${f.flags.slice(0, 3).join('; ')}`,
      `  acts: ${JSON.stringify(f.acts)}`
    );
  }
  return out.join('\n');
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const said = Object.fromEntries(
    process.argv.slice(2).map(word => {
      const at = word.indexOf('=');
      return [word.slice(0, at), word.slice(at + 1)];
    })
  );
  const how = {
    through: said.through === '1',
    acts: Number(said.acts ?? 60),
    only: said.only ? said.only.split(',') : null,
    mix: said.mix ?? 'first',
    these: said.these ? said.these.split(',').map(Number) : undefined,
  };
  if (said.show) {
    console.log(await walk(Number(said.show), { ...how, trace: true }));
    process.exit(0);
  }
  const began = Date.now();
  const result = await walks(
    Number(said.from ?? 1),
    Number(said.seeds ?? 100),
    how
  );
  if (said.list)
    for (const f of result.failures.slice(0, Number(said.list)))
      console.log(`${f.seed}@${f.step}: ${f.flags[0]}`);
  const firsts = {};
  for (const f of result.failures)
    for (const flag of f.flags)
      firsts[flag.split(' ')[0]] ??= { seed: f.seed, flag };
  console.log(
    JSON.stringify(
      {
        ran: result.ran,
        flagged: result.failures.length,
        kinds: result.kinds,
        seeds:
          said.whole === '1' ? result.failures.map(f => f.seed) : undefined,
        firsts: said.firsts === '0' ? undefined : firsts,
        ms: Date.now() - began,
      },
      null,
      1
    )
  );
  process.exit(0);
}
