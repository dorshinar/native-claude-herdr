// node --test test/
// The folded runs of quiet steps in a long conversation (mod/transcript.js `foldRuns`):
// what a frame builds of them when nothing changed, which rows a line of the log makes it
// read, and that reading only those gives what reading them all would. Then: one
// function for a fold's click, and when a row shows nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { drive } from './drive.mjs';
import { stateOf } from './stubs/views.mjs';

const { apply, createState, dropAsk } = await import('../mod/store.js');
const { foldRuns, rowElement, shows } = await import('../mod/transcript.js');

const fixtures = new URL('../fixtures/', import.meta.url);
const linesOf = name =>
  fs
    .readFileSync(new URL(name, fixtures), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));

// A long conversation: of every six rows a message of the person, four reads, an answer.
// `seen.reads`: how often the kind was asked (what `foldRuns` reads of a row first) of a
// row that no frame draws: one of all but the last two hundred.
function long(total) {
  const seen = { reads: 0 };
  const rows = [];
  for (let n = 1; n <= total; n += 1) {
    const k = n % 6;
    const row =
      k === 0
        ? {
            id: `u${n}`,
            kind: 'user',
            rev: 1,
            uuid: `uu${n}`,
            text: `question ${n}`,
          }
        : k === 5
          ? { id: `a${n}`, kind: 'text', rev: 1, text: `Answer ${n}.` }
          : {
              id: `tool:r${n}`,
              kind: 'tool',
              toolId: `r${n}`,
              name: 'Read',
              rev: 1,
              state: 'done',
              input: { file_path: `/w/f${n}.ts` },
              result: { content: 'x' },
            };
    rows.push(
      new Proxy(row, {
        get(target, key) {
          if (key === 'kind' && n <= total - 200) seen.reads += 1;
          return target[key];
        },
      })
    );
  }
  return { rows, seen };
}

// One line of the log, as the daemon writes it.
const line = (state, k, d) =>
  apply(state, { s: state.seq + 1, t: 1_700_000_000_000, k, d });
// An answer being written, piece by piece.
const streamed = (state, pieces) => {
  line(state, 'c', {
    type: 'stream_event',
    event: {
      type: 'message_start',
      message: { id: 'msg_new', role: 'assistant', content: [] },
    },
  });
  line(state, 'c', {
    type: 'stream_event',
    event: {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' },
    },
  });
  return pieces.map(
    text => () =>
      line(state, 'c', {
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text },
        },
      })
  );
};

test('a frame that follows no change builds nothing of the folded runs, however many there are', () => {
  const { rows } = long(6000);
  const d = drive(rows);
  for (let i = 0; i < 5; i += 1) d.draw();
  assert.equal(foldRuns(d.state.items, d.state).length, 1000);
  // Every entry put into a Map while idle frames are drawn. (It was 2,066 a frame: two
  // maps of the thousand runs.)
  const RealMap = globalThis.Map;
  let entries = 0;
  globalThis.Map = class extends RealMap {
    set(key, value) {
      entries += 1;
      return super.set(key, value);
    }
  };
  try {
    for (let i = 0; i < 10; i += 1) d.draw();
  } finally {
    globalThis.Map = RealMap;
  }
  assert.ok(
    entries / 10 < 100,
    `${entries / 10} map entries made in an idle frame`
  );
});

test('a line of the log makes the pane read the rows it changed, not all six thousand', () => {
  const { rows, seen } = long(6000);
  const d = drive(rows);
  d.draw();
  // (Rows put there by hand: the first line applied says from where the log tells all.)
  line(d.state, 'c', {
    type: 'system',
    subtype: 'status',
    status: 'requesting',
  });
  d.v.changed();
  d.draw();
  const runs = foldRuns(d.state.items, d.state);
  // An answer arrives in forty pieces, each a line of the log and a frame.
  seen.reads = 0;
  const pieces = streamed(
    d.state,
    Array.from({ length: 40 }, (_, i) => `word${i} `)
  );
  for (const piece of pieces) {
    piece();
    d.v.changed();
    d.draw();
  }
  const row = d.state.items.at(-1);
  assert.equal(row.kind, 'text');
  assert.ok(row.text.startsWith('word0 word1 '), 'the pieces arrived');
  // (It was 12,000 at each piece: every row, twice.)
  assert.equal(seen.reads, 0, 'old rows read while the answer was written');
  assert.equal(
    foldRuns(d.state.items, d.state),
    runs,
    'the same runs, not found again'
  );
  // The person's next message: the turn before it is read for its runs, and no more.
  seen.reads = 0;
  line(d.state, 'u', {
    type: 'user',
    uuid: 'next',
    text: 'and now?',
    images: [],
    files: [],
  });
  line(d.state, 'c', {
    type: 'user',
    uuid: 'next',
    message: { role: 'user', content: 'and now?' },
  });
  d.v.changed();
  d.draw();
  assert.equal(seen.reads, 0, 'old rows read for a new message');
  assert.equal(d.state.items.at(-1).kind, 'user');
});

test('reading only what the log changed finds the runs that reading every row finds, at every line of every recording', () => {
  let checked = 0;
  let folded = 0;
  for (const name of fs
    .readdirSync(fixtures)
    .filter(n => n.endsWith('.jsonl'))) {
    const state = createState();
    for (const env of linesOf(name)) {
      apply(state, env);
      const quick = foldRuns(state.items, state);
      // (Copies of the rows: nothing kept for the real ones is found for these.)
      const whole = foldRuns(state.items.map(row => ({ ...row })));
      assert.deepEqual(quick, whole, `${name} at line ${env.s}`);
      checked += 1;
      folded = Math.max(folded, quick.length);
    }
  }
  assert.ok(
    checked > 3000 && folded >= 5,
    `${checked} lines, ${folded} runs at most`
  );
});

test('a late answer to an earlier call is seen at once; so is a row changed without a line of the log, once the store says there was such a change', () => {
  const state = createState();
  const say = text => {
    line(state, 'u', {
      type: 'user',
      uuid: `u-${text}`,
      text,
      images: [],
      files: [],
    });
    line(state, 'c', {
      type: 'user',
      uuid: `u-${text}`,
      message: { role: 'user', content: text },
    });
  };
  const call = (id, name = 'Read') =>
    line(state, 'c', {
      type: 'assistant',
      message: {
        id: `msg_${id}`,
        role: 'assistant',
        content: [
          { type: 'tool_use', id, name, input: { file_path: `/w/${id}.ts` } },
        ],
      },
    });
  const answer = id =>
    line(state, 'c', {
      type: 'user',
      message: {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: id, content: 'x' }],
      },
    });
  say('first');
  for (const id of ['t1', 't2', 't3']) call(id);
  answer('t1');
  answer('t2');
  // The third call has not answered when the person writes again.
  say('second');
  const whole = () => foldRuns(state.items.map(row => ({ ...row })));
  assert.deepEqual(foldRuns(state.items, state), []);
  assert.deepEqual(whole(), []);
  // More arrives after the second message; then the late answer.
  call('t4');
  assert.deepEqual(foldRuns(state.items, state), []);
  answer('t3');
  const runs = foldRuns(state.items, state);
  assert.equal(runs.length, 1, 'the three reads fold');
  assert.deepEqual(runs, whole());
  // An ask answered in the pane changes its call at once, with no line of the log: the
  // store counts such changes, and after one every row is read again. (Here another row
  // was changed by hand meanwhile: only reading them all finds it.)
  state.items.find(row => row.toolId === 't2').state = 'running';
  state.askTools.set('ask-1', 't4');
  state.tools.get('t4').state = 'asking';
  dropAsk(state, 'ask-1', 'allow', 1);
  line(state, 'c', { type: 'system', subtype: 'status', status: 'requesting' });
  assert.deepEqual(foldRuns(state.items, state), []);
});

test('a diagram\'s "Source" is a fold like any other: the view stays where it is', () => {
  const row = {
    id: 'a-diagram',
    kind: 'text',
    rev: 1,
    text: 'Look:\n\n```mermaid\ngraph TD\n  A[Start] --> B[End]\n```\n',
  };
  const d = drive([
    { id: 'u0', kind: 'user', rev: 1, uuid: 'u0', text: 'draw it' },
    row,
  ]);
  const id = `${d.v.key}-md-a-diagram-1:source`;
  let stays = 0;
  const said = d.v.userScrolled.bind(d.v);
  d.v.userScrolled = () => {
    stays += 1;
    said();
  };
  d.clickOn(id);
  assert.equal(d.v.open.get(id), true);
  assert.equal(stays, 1);
  assert.equal(
    stateOf(d.v.rows.views.get(row).entity).draws,
    2,
    'and the row is drawn again'
  );
});

test('a row shows nothing exactly when it is drawn as nothing, in every recording', async () => {
  const { realPane } = await import('./stubs/pane.mjs');
  const { farSide } = await import('./stubs/far.mjs');
  farSide();
  let none = 0;
  let rows = 0;
  for (const name of fs
    .readdirSync(fixtures)
    .filter(n => n.endsWith('.jsonl'))) {
    const total = linesOf(name).at(-1).s;
    for (const part of [0.3, 0.6, 1]) {
      const { v } = await realPane({
        fixture: name,
        until: Math.ceil(total * part),
      });
      for (const row of v.session.state.items) {
        const el = rowElement(v, row, 0);
        assert.equal(
          el === null || el === undefined,
          !shows(row),
          `${name}: ${row.id}`
        );
        rows += 1;
        if (!shows(row)) none += 1;
      }
      v.session.close();
    }
  }
  assert.ok(rows > 500 && none > 5, `${none} of ${rows} rows show nothing`);
});
