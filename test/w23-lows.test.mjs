// tools/test.sh node test/w23-lows.test.mjs
// 23T6, the lows: changes of one line that the whole suite did not see, each in a state
// the table marks as one a person reaches (/tmp/p23-testsjs/lived-reachable.tsv):
//   M016 asks.js: a server's form said a value was wrong; a key in that field takes the
//        line away, and the field's red mark with it;
//   M024 asks.js: a card's scroll area drawn again after another one starts at its top:
//        what was scrolled of it before does not count as seen;
//   M059 findbar.js: other words in the find bar: the rows marked for the words before
//        are not marked while the new search goes on;
//   M069 highlight.js: a quote that is not closed ends at its line's end; a backtick's
//        text goes over lines;
//   M081 kept.js: an empty file of a draft is the draft, whatever the app's old storage
//        still holds under that name;
//   M100 main.js: Claude Code ended badly: its six last lines;
//   M188 store.js: a second turn counts its tokens from nothing;
//   M212 transcript.js: a row that was drawn, or threw, leaves no budget behind.
// (M092, the names a rewind lists, is held by test/store7-pane.test.mjs: checked.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

holdClock();
await import('../mod/main.js');
const { apply, createState } = await import('../mod/store.js');
const { highlight } = await import('../mod/highlight.js');
const { rowOrError } = await import('../mod/transcript.js');
const { findCommand } = await import('../mod/findbar.js');
const { askCard } = await import('../mod/asks.js');

const RECORDED = fs
  .readFileSync(
    new URL('../fixtures/elicitation.jsonl', import.meta.url),
    'utf8'
  )
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));

test('23T6 M016: a form said "… is needed"; a key in that field takes the line away and the mark off the field', async t => {
  farSide({});
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  for (const line of RECORDED) {
    if (line.s > 6) break;
    const env = structuredClone(line);
    if (env.s === 6) {
      env.d.request.requested_schema.properties = {
        name: { type: 'string', title: 'Name' },
      };
      env.d.request.requested_schema.required = ['name'];
      delete env.d.request.property_order;
    }
    apply(v.session.state, env);
  }
  const ask = v.session.state.asks[0];
  v.changed(cx);
  cx.frame(v);
  cx.elapse(1000);
  cx.frame(v);
  const st = v.asks.state(ask);
  await v.asks.submitForm(ask, cx);
  assert.equal(st.error, '"Name" is needed');
  assert.ok(texts(cx.frame(v)).includes('"Name" is needed'));
  assert.equal(st.errorKey, 'name');
  // The field's edge is the colour of a fault.
  const edge = () => {
    // (The card drawn with a theme whose colours are their names: a frame's are one.)
    v.t = theme;
    const field = elements(askCard(v, ask)).find(el => el.kind === 'Input.new');
    return field.calls.find(([name]) => name === 'border_color')[1][0];
  };
  assert.equal(edge(), 'bad', 'the field is marked');
  // He types in it.
  const input = st.inputs.get('name');
  input.set_value('x');
  input.say('change', {});
  assert.equal(st.error, null);
  assert.equal(st.errorKey, null);
  assert.equal(edge(), 'line', 'the mark is gone with the line');
  assert.ok(!texts(cx.frame(v)).includes('"Name" is needed'));
});

test('23T6 M024: a scroll area of a card that is drawn again after another starts at its top: its end is not seen yet', async t => {
  farSide({});
  const { v, cx } = await realPane({});
  t.after(() => v.session.close());
  const a = v.asks;
  a.sends('card-1');
  a.body = { id: 'card-1', inner: 1000, height: 200 };
  assert.equal(a.ended(), false);
  // Scrolled to its end.
  a.looked('card-1', { top: 800, dy: 0, total: 1000, viewH: 200 }, cx);
  assert.equal(a.ended(), true);
  // Another area is shown (the card's next page), then this one again: the kit is sent
  // to its top, and nothing of it counts as seen.
  a.sends('card-2');
  assert.equal(a.ended(), false);
  a.sends('card-1');
  assert.equal(a.port, null);
  assert.equal(
    a.ended(),
    false,
    'its end was seen before it was drawn anew: not now'
  );
});

test('23T6 M059: other words in the find bar: the rows of the words before are not marked while the new search goes on', async t => {
  farSide({});
  const { v, cx } = await realPane({ fixture: 'rows.jsonl' });
  t.after(() => v.session.close());
  cx.frame(v);
  const rows = v.session.state.items;
  const word = text => /[a-z]{5,}/i.exec(text ?? '')?.[0];
  const first = word(
    rows.find(row => row.kind === 'text' && word(row.text))?.text
  );
  assert.ok(first, 'the recording has a word to find');
  findCommand(v, first, cx);
  cx.elapse(50);
  const f = v.find;
  assert.equal(f.busy, false);
  const before = new Set(f.marks);
  assert.ok(before.size > 0, `rows hold "${first}"`);
  // The next search takes more than one slice of time: every look at the clock is late.
  const held = globalThis.__held;
  const now = Date.now;
  Date.now = () => (held.now += 50);
  try {
    findCommand(v, 'words that no row of the recording holds, zq23', cx);
  } finally {
    Date.now = now;
  }
  assert.equal(f.busy, true, 'the search goes on');
  assert.equal(f.marks.size, 0, 'no row is marked for the words before');
  assert.deepEqual(f.stops, []);
  // It ends: nothing was found.
  for (let turn = 0; turn < 400 && f.busy; turn += 1) cx.elapse(1);
  assert.equal(f.busy, false);
  assert.equal(f.marks.size, 0);
});

test("23T6 M069: a quote that is not closed ends with its line; a backtick's text goes over lines", () => {
  const kinds = (code, lang = 'js') =>
    highlight(code, lang).map(line => line.map(([text, kind]) => [text, kind]));
  const open = kinds('const a = "not closed\nconst b = 1;');
  assert.equal(open.length, 2);
  // The second line is code again: its `const` is a keyword, not a string's words.
  const second = open[1];
  const kindOf = (line, text) => line.find(([piece]) => piece === text)?.[1];
  assert.ok(kindOf(second, 'const'), JSON.stringify(second));
  assert.notEqual(kindOf(second, 'const'), 'string');
  assert.equal(kindOf(open[0], 'const'), kindOf(second, 'const'));
  assert.ok(
    open[0].some(
      ([piece, kind]) => kind === 'string' && piece.includes('not closed')
    ),
    JSON.stringify(open[0])
  );
  // A template's text is a string on both of its lines.
  const template = kinds('const t = `one\ntwo`;\nconst c = 2;');
  assert.ok(
    template[1].some(
      ([piece, kind]) => kind === 'string' && piece.includes('two')
    ),
    JSON.stringify(template[1])
  );
  assert.notEqual(kindOf(template[2], 'const'), 'string');
});

test('23T6 M100: Claude Code ended badly: the note has the six last lines it said, no more and no fewer', async t => {
  farSide({});
  const { v } = await realPane({});
  t.after(() => v.session.close());
  const s = v.session.state;
  v.session.link = 'stopped';
  s.run.state = 'exited';
  s.run.exit = {
    code: 1,
    stderr: Array.from({ length: 9 }, (_, i) => `last words ${i + 1}`),
  };
  const said = texts(v.stoppedNote(theme));
  assert.ok(
    said.includes('Claude Code stopped (exit 1)'),
    JSON.stringify(said)
  );
  assert.deepEqual(
    said.filter(text => text.startsWith('last words')),
    [
      'last words 4',
      'last words 5',
      'last words 6',
      'last words 7',
      'last words 8',
      'last words 9',
    ]
  );
});

test('23T6 M188: a second turn counts its tokens from nothing', () => {
  const state = createState();
  let seq = 0;
  const line = (k, d) => apply(state, { s: (seq += 1), t: 1000 + seq, k, d });
  const delta = tokens =>
    line('c', {
      type: 'stream_event',
      parent_tool_use_id: null,
      event: { type: 'message_delta', usage: { output_tokens: tokens } },
    });
  const stop = () =>
    line('c', {
      type: 'stream_event',
      parent_tool_use_id: null,
      event: { type: 'message_stop' },
    });
  line('c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' });
  line('u', { type: 'user', uuid: 'u1', text: 'one', images: [], files: [] });
  assert.ok(state.run.since > 0, 'a turn began');
  delta(100);
  assert.equal(state.run.tokens, 100);
  stop();
  // A second message of the same turn counts on top of the first.
  delta(40);
  assert.equal(state.run.tokens, 140);
  stop();
  line('c', {
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'done',
    usage: {},
  });
  assert.equal(state.run.since, 0, 'the turn ended');
  line('u', { type: 'user', uuid: 'u2', text: 'two', images: [], files: [] });
  assert.ok(state.run.since > 0, 'the second began');
  assert.equal(state.run.tokens, 0);
  delta(50);
  assert.equal(state.run.tokens, 50, 'not on top of the first turn');
});

test('23T6 M212: a row that was drawn, and one that threw, leave no budget on the pane', async t => {
  farSide({});
  const { v } = await realPane({});
  t.after(() => v.session.close());
  v.cache ??= new Map();
  rowOrError(v, { id: 'ok', kind: 'text', rev: 1, text: 'fine' });
  assert.equal(v.budget, null, 'after a row that was drawn');
  rowOrError(v, {
    id: 'bad',
    kind: 'text',
    rev: 1,
    get text() {
      throw new TypeError('no words');
    },
  });
  assert.equal(v.budget, null, 'after a row that threw');
});
