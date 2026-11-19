// What the log reader (tail.py) gives a pane that opens, read by the pane's own store: at
// whatever moment it opens, it shows what a pane that was open all along shows.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { applyLines, createState } from '../mod/store.js';

// tail.py's own snapshot of a log as it stood after each of its lines, in one run of
// python: for each a line with the snapshot's length, then the snapshot.
const DRIVER = [
  'import sys, importlib.util',
  'spec = importlib.util.spec_from_file_location("tail", sys.argv[1])',
  'tail = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(tail)',
  'raw = open(sys.argv[2], "rb").read().splitlines(keepends=True)',
  'for n in range(1, len(raw) + 1):',
  '    open(sys.argv[3], "wb").write(b"".join(raw[:n]))',
  '    lines, _ = tail.snapshot_lines(sys.argv[3])',
  '    body = b"".join(line + b"\\n" for line in lines)',
  '    sys.stdout.buffer.write(b"%d\\n" % len(body) + body)',
].join('\n');

function snapshotsAfterEachLine(lines) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-opened-'));
  try {
    fs.writeFileSync(
      path.join(folder, 'whole'),
      lines.map(line => `${line}\n`).join('')
    );
    const out = execFileSync('python3', [
      '-I',
      '-S',
      '-c',
      DRIVER,
      new URL('../mod/tail.py', import.meta.url).pathname,
      path.join(folder, 'whole'),
      path.join(folder, 'so-far'),
    ]);
    const all = [];
    let at = 0;
    for (let n = 0; n < lines.length; n += 1) {
      const cut = out.indexOf(10, at);
      const length = Number(out.subarray(at, cut).toString());
      all.push(out.subarray(cut + 1, cut + 1 + length).toString());
      at = cut + 1 + length;
    }
    return all;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

let seq = 0;
const line = (k, d) =>
  JSON.stringify({ s: (seq += 1), t: 1795000000000 + seq * 40, k, d });
const said = d => line('c', d);
const streamed = (event, more = {}) =>
  said({ type: 'stream_event', parent_tool_use_id: null, event, ...more });
const began = (index, block) =>
  streamed({ type: 'content_block_start', index, content_block: block });
const piece = (index, delta) =>
  streamed({ type: 'content_block_delta', index, delta });
const whole = (id, ...content) =>
  said({
    type: 'assistant',
    parent_tool_use_id: null,
    message: { id, role: 'assistant', model: 'claude-x', content },
  });
// The end Claude Code writes itself for a response it stopped reading.
const givenUp = (id, from) =>
  streamed(
    { type: 'message_stop' },
    {
      api_message_id: id,
      abandoned_blocks: { api_message_id: id, from_block_index: from },
    }
  );
const opening = () => [
  line('b', { type: 'bridge', version: 2, pid: 1, cwd: '/w' }),
  line('b', { type: 'spawn', cwd: '/w', model: 'claude-x' }),
  said({
    type: 'system',
    subtype: 'init',
    cwd: '/w',
    model: 'claude-x',
    session_id: 'S1',
  }),
  line('u', {
    type: 'user',
    uuid: 'u-1',
    text: 'Move the tables',
    images: [],
    files: [],
  }),
];

const SHOWN = [
  'id',
  'kind',
  'text',
  'name',
  'state',
  'input',
  'result',
  'streaming',
  'final',
];
const rows = text => {
  const state = createState();
  applyLines(state, text);
  return state.items.map(row =>
    JSON.stringify(Object.fromEntries(SHOWN.map(key => [key, row[key]])))
  );
};

function sameAtEveryMoment(lines) {
  const opened = snapshotsAfterEachLine(lines);
  for (let n = 1; n <= lines.length; n += 1) {
    const live = rows(
      lines
        .slice(0, n)
        .map(text => `${text}\n`)
        .join('')
    );
    assert.deepEqual(
      rows(opened[n - 1]),
      live,
      `opened after line ${n}: ${lines[n - 1].slice(0, 160)}`
    );
  }
}

test('a pane that opens after a response was given up and asked for again without streaming shows no row of the first try', () => {
  const lines = [
    ...opening(),
    // The stream stalls in the thought; Claude Code closes the response itself.
    streamed({ type: 'message_start', message: { id: 'msg_a' } }),
    began(0, { type: 'thinking', thinking: '' }),
    piece(0, { type: 'thinking_delta', thinking: 'Let me' }),
    givenUp('msg_a', 0),
    // The same request without streaming: whole messages under another name, no beginning.
    whole('msg_b', { type: 'thinking', thinking: 'Let me see' }),
    whole('msg_b', { type: 'text', text: 'Moving the first table.' }),
    whole('msg_b', {
      type: 'tool_use',
      id: 'toolu_1',
      name: 'Bash',
      input: { command: 'mv a b' },
    }),
    said({
      type: 'user',
      parent_tool_use_id: null,
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_1', content: 'moved' },
        ],
      },
    }),
    // Then a response that streams and ends as they all do.
    streamed({ type: 'message_start', message: { id: 'msg_c' } }),
    began(0, { type: 'text', text: '' }),
    piece(0, { type: 'text_delta', text: 'Done' }),
    whole('msg_c', { type: 'text', text: 'Done.' }),
    streamed({ type: 'content_block_stop', index: 0 }),
    streamed({ type: 'message_stop' }),
    said({ type: 'result', subtype: 'success', is_error: false, num_turns: 1 }),
  ];
  sameAtEveryMoment(lines);
  // While the call of the second try runs: a thought, an answer and a call, each once.
  const then = lines.findIndex(text => text.includes('tool_result'));
  const kinds = rows(
    snapshotsAfterEachLine(lines.slice(0, then))[then - 1]
  ).map(row => JSON.parse(row).kind);
  assert.deepEqual(kinds, ['user', 'thinking', 'text', 'tool']);
});

test('a pane that opens after the person stopped a call that was still being written shows it as the pane that saw it does', () => {
  const lines = [
    ...opening(),
    streamed({ type: 'message_start', message: { id: 'msg_a' } }),
    began(0, { type: 'text', text: '' }),
    piece(0, { type: 'text_delta', text: "I'll move" }),
    // What was written of the answer gets a message at the Stop; the call does not.
    began(1, { type: 'tool_use', id: 'toolu_9', name: 'Bash', input: {} }),
    piece(1, { type: 'input_json_delta', partial_json: '{"command":"mv a b"' }),
    line('u', {
      type: 'control_request',
      request_id: 'mc-1-5',
      request: { subtype: 'interrupt' },
    }),
    whole('msg_a', { type: 'text', text: "I'll move the" }),
    streamed({ type: 'content_block_stop', index: 0 }),
    givenUp('msg_a', 1),
    said({ type: 'result', subtype: 'error_during_execution', is_error: true }),
  ];
  sameAtEveryMoment(lines);
  const last = rows(snapshotsAfterEachLine(lines).at(-1)).map(row =>
    JSON.parse(row)
  );
  const call = last.find(row => row.kind === 'tool');
  assert.deepEqual(
    [call.state, call.input],
    ['interrupted', { command: 'mv a b' }]
  );
});
