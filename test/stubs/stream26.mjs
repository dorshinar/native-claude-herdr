// ONE stand-in stream of Claude Code for the walks (26C5): a turn's lines as the program
// and the pane's daemon write them, in the shapes and in the ORDER of the recordings
// (fixtures/permission.jsonl, tools.jsonl, twoturns.jsonl, limits.jsonl, auth.jsonl).
// The window's walk (stubs/scroll26-walk.mjs) and the fold's (stubs/fold24-walk.mjs) both
// write their logs by this. (They had a stream each. The fold's wrote every result
// after its message's stop; in fixtures/tools.jsonl and twoturns.jsonl 11 of the 22
// results each come while a later block of the same message is still open:
// test/scroll26b-stream.test.mjs counts them. The recorded order was in the window's
// walk alone.)
//
// What is here is what a recording backs, and no more: a result that comes while the
// next call's block is open is a plain result (a request for permission there is in no
// recording: a walk writes its requests after the message's stop).
//
// Each line is { k, d, m }: `k`, `d` as the log has them (the walk gives the line its
// number and its time), `m` what a PERSON knows from it, or null:
//   ['person', id]        his message
//   ['thought', id]       a thought begins; ['thought-over', id]: it is whole;
//                         ['thought-done', id]: its block ended
//   ['answer', id]        an answer's row is there, with no word of it yet;
//                         ['words', id]: a piece of it came; ['answer-whole', id]
//   ['call', id, name]    a call's row is there; ['call-whole', id]: its input is whole
//   ['break', id]         a compaction, a turn's end
// A walk says the rest by its own lines (`result`): how each call ended.

export const head = msg => ({
  model: 'claude-haiku',
  id: msg,
  type: 'message',
  role: 'assistant',
  stop_reason: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});

const line = (d, m = null) => ({ k: 'c', d, m });
const ev = (event, m = null) =>
  line(
    { type: 'stream_event', event, parent_tool_use_id: null, session_id: 'S' },
    m
  );

// A block that came whole: the `assistant` line Claude Code writes before a block's
// stop, and alone where nothing was streamed.
export const whole = (msg, content, uuid, m = null) =>
  line(
    {
      type: 'assistant',
      message: { ...head(msg), content: [content] },
      parent_tool_use_id: null,
      session_id: 'S',
      uuid,
    },
    m
  );

// His message: the daemon's line, then Claude Code's copy of it.
export const person = (uuid, text) => [
  {
    k: 'u',
    d: { type: 'user', uuid, text, images: [], files: [], local: null },
    m: ['person', uuid],
  },
  line({
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text }] },
    session_id: 'S',
    parent_tool_use_id: null,
    uuid,
    isReplay: true,
  }),
];

// A call's end.
export const result = (id, content, bad, uuid, m = null) =>
  line(
    {
      type: 'user',
      parent_tool_use_id: null,
      session_id: 'S',
      uuid,
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: id, content, is_error: bad },
        ],
      },
    },
    m
  );

// A compaction, and the `user` line Claude Code writes after it (limits.jsonl: the
// summary; the store keeps it in the compaction's own row).
export const compaction = (uuid, summary) => [
  line(
    {
      type: 'system',
      subtype: 'compact_boundary',
      compact_metadata: {
        trigger: 'auto',
        pre_tokens: 168400,
        post_tokens: 9200,
      },
      uuid,
      session_id: 'S',
    },
    ['break', uuid]
  ),
  line({
    type: 'user',
    isCompactSummary: true,
    parent_tool_use_id: null,
    message: {
      role: 'user',
      content:
        'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\nSummary:\n1. It went well.',
    },
    session_id: 'S',
    uuid: summary,
  }),
];

// A turn's end (limits.jsonl): the line that says how long it took.
export const turnEnd = uuid =>
  line(
    {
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
      uuid,
    },
    ['break', uuid]
  );

// A turn that fails (auth.jsonl, limits.jsonl): the error in Claude's name, then the
// turn's end, which says the same words and shows nothing.
export const turnFailed = (msg, uuid, end, text) => [
  line(
    {
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        ...head(msg),
        model: '<synthetic>',
        content: [{ type: 'text', text }],
      },
      error: 'rate_limit',
      is_api_error_message: true,
      session_id: 'S',
      uuid,
    },
    ['break', uuid]
  ),
  line(
    {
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
      uuid: end,
    },
    ['break', end]
  ),
];

// Where a frame may be drawn: what a person knows is then what the notes said.
export const REST = { rest: true };

// One message as Claude Code streams it. `blocks`, in order, each with a `uuid` for its
// `assistant` line:
//   { kind: 'thinking', id, pieces }           the thought's words, piece by piece
//   { kind: 'text', id, pieces }               an answer; no pieces: one of no word
//   { kind: 'tool', id, name, input }          a call
// Yields lines, REST, and what is the walk's to write: { result: id }, the end of an
// earlier call of this message while the next call's block is open (`mid`: the
// recorded order; then REST), and at the last { after: [ids] }, the calls whose end
// comes after the message's stop, in the order they were made.
export function* message(msg, blocks, { mid = false } = {}) {
  yield ev({ type: 'message_start', message: { ...head(msg), content: [] } });
  const due = [];
  for (const [index, b] of blocks.entries()) {
    const stop = (m = null) => ev({ type: 'content_block_stop', index }, m);
    if (b.kind === 'thinking') {
      yield ev(
        {
          type: 'content_block_start',
          index,
          content_block: { type: 'thinking', thinking: '', signature: '' },
        },
        ['thought', b.id]
      );
      yield REST;
      for (const piece of b.pieces) {
        yield ev({
          type: 'content_block_delta',
          index,
          delta: { type: 'thinking_delta', thinking: piece },
        });
        yield line({
          type: 'system',
          subtype: 'thinking_tokens',
          estimated_tokens: 9,
        });
      }
      yield REST;
      yield whole(
        msg,
        { type: 'thinking', thinking: b.pieces.join(''), signature: 'x' },
        b.uuid,
        ['thought-over', b.id]
      );
      yield stop(['thought-done', b.id]);
      yield REST;
    } else if (b.kind === 'text') {
      yield ev(
        {
          type: 'content_block_start',
          index,
          content_block: { type: 'text', text: '' },
        },
        ['answer', b.id]
      );
      yield REST;
      for (const piece of b.pieces) {
        yield ev(
          {
            type: 'content_block_delta',
            index,
            delta: { type: 'text_delta', text: piece },
          },
          ['words', b.id]
        );
        yield REST;
      }
      yield whole(msg, { type: 'text', text: b.pieces.join('') }, b.uuid, [
        'answer-whole',
        b.id,
      ]);
      yield stop();
      yield REST;
    } else {
      const json = JSON.stringify(b.input);
      yield ev(
        {
          type: 'content_block_start',
          index,
          content_block: {
            type: 'tool_use',
            id: b.id,
            name: b.name,
            input: {},
          },
        },
        ['call', b.id, b.name]
      );
      yield REST;
      yield ev({
        type: 'content_block_delta',
        index,
        delta: { type: 'input_json_delta', partial_json: json.slice(0, 9) },
      });
      if (mid && due.length) {
        yield { result: due.shift() };
        yield REST;
      }
      yield ev({
        type: 'content_block_delta',
        index,
        delta: { type: 'input_json_delta', partial_json: json.slice(9) },
      });
      yield whole(
        msg,
        { type: 'tool_use', id: b.id, name: b.name, input: b.input },
        b.uuid,
        ['call-whole', b.id]
      );
      yield stop();
      due.push(b.id);
      yield REST;
    }
  }
  yield ev({
    type: 'message_delta',
    delta: { stop_reason: due.length ? 'tool_use' : 'end_turn' },
    usage: { output_tokens: 5 },
  });
  yield ev({ type: 'message_stop' });
  yield { after: due };
}
