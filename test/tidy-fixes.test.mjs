// What the second pass of reviews left open in the cards and the box, each on a real pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { given } from './stubs/tree.mjs';

holdClock();

// -- a tall card in a short pane --------------------------------------------------------------------

// A pane at the recorded permission request, asking about a command of `lines` lines.
async function tallCard(lines = 60) {
  farSide();
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 86 });
  const ask = v.session.state.asks[0];
  ask.request.input.command = Array.from(
    { length: lines },
    (_, i) => `echo ${i}`
  ).join('\n');
  const box = `${v.key}-ask-${ask.id}:all`;
  const pane = {
    v,
    cx,
    box,
    // What the drawn body is told: how tall it may be, and how tall it is when opened.
    body: (from = 0) => {
      const drawn = v.render(cx);
      const id = `${box}:box:${from}`;
      return {
        max: given(drawn, id, 'max_h')?.[0],
        height: given(drawn, id, 'h')?.[0] ?? null,
        scrolls: Boolean(given(drawn, id, 'overflow_y_scrollbar')),
        // The kit says how tall it drew the body, and how much the conversation has left.
        laid(height, view) {
          v.viewH = view;
          given(drawn, id, 'on_size_change')[0]({ height }, cx);
        },
      };
    },
  };
  return pane;
}

test('a tall card leaves the box on screen: its body takes the room the pane has left, and scrolls in it', async () => {
  const pane = await tallCard();
  const { v, cx } = pane;
  v.size = { width: 900, height: 460 };
  // Before the card the conversation had 330 px: the card's first frame goes by that and
  // a guess at its other parts.
  v.viewH = 330;
  let body = pane.body();
  assert.equal(body.max, 100);
  assert.equal(body.scrolls, true);
  // The kit says what came of it: the body 100 px, the conversation left with 90.
  const before = cx.notified;
  body.laid(100, 90);
  assert.ok(cx.notified > before, 'drawn again with the sizes');
  body = pane.body();
  assert.equal(
    body.max,
    150,
    'all but 40 px of what the conversation had to spare'
  );
  // Settled: the body as tall as allowed, 40 px of the conversation left.
  body.laid(150, 40);
  assert.equal(pane.body().max, 150);
  // The box under it grows (a draft of several lines) until the card stands over the
  // pane's edge: the body steps down, to its floor of three lines and no further.
  body = pane.body();
  body.laid(150, 0);
  assert.equal(pane.body().max, 70);
  pane.body().laid(70, 0);
  assert.equal(pane.body().max, 69);
  pane.body().laid(69, 0);
  assert.equal(pane.body().max, 69);
  // Room again (the draft was sent): the body takes it back.
  pane.body().laid(69, 200);
  assert.equal(pane.body().max, 229);
});

test('a card in a pane with room is drawn whole, and an opened one pages inside its room', async () => {
  const pane = await tallCard();
  const { v } = pane;
  v.size = { width: 900, height: 1000 };
  v.viewH = 800;
  let body = pane.body();
  assert.equal(body.max, 570);
  assert.equal(body.height, null, 'closed: as tall as its 24 lines');
  // Opened: a page of a hundred lines in a window of 22, or of what the room allows.
  v.open.set(pane.box, true);
  body = pane.body();
  assert.equal(body.height, 22 * 19 + 12);
  body.laid(22 * 19 + 12, 0);
  body = pane.body();
  assert.equal(body.height, 22 * 19 + 12 - 80, 'no room: the window is lower');
  // (A height and no cap beside it: only so the kit scrolls the body.)
  assert.equal(body.max, undefined);
});

test('the box says when it grew or shrank under a card, and only then', async () => {
  const pane = await tallCard();
  const { v, cx } = pane;
  // The box's outermost element carries it: found as the handler of the drawing's root.
  const { elements } = await import('./stubs/tree.mjs');
  const root = elements(v.composer.render(v.t))[0];
  const handler = root.calls.find(([name]) => name === 'on_size_change')[1][0];
  handler({ height: 96 }, cx);
  const before = cx.notified;
  handler({ height: 96 }, cx);
  assert.equal(cx.notified, before, 'the same height: nothing to do');
  handler({ height: 140 }, cx);
  assert.equal(
    cx.notified,
    before + 1,
    'a line more: the card over it is drawn again'
  );
  // Without a card over it, the box growing is no reason to draw the pane.
  farSide();
  const plain = await realPane();
  const quiet = elements(plain.v.composer.render(plain.v.t))[0];
  quiet.calls.find(([name]) => name === 'on_size_change')[1][0](
    { height: 140 },
    plain.cx
  );
  assert.equal(plain.cx.notified, 0);
});

test('a plan card takes two fifths of the pane, or the room there is', async () => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'plan.jsonl' });
  const { createState, apply } = await import('../mod/store.js');
  const fs = await import('node:fs');
  // The recording goes on past its plan: stand at the card.
  const fresh = createState();
  for (const line of fs
    .readFileSync(new URL('../fixtures/plan.jsonl', import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)) {
    apply(fresh, JSON.parse(line));
    if (fresh.asks[0]?.kind === 'plan') break;
  }
  Object.assign(v.session.state, fresh);
  const ask = v.session.state.asks[0];
  assert.equal(ask.kind, 'plan');
  const id = `${v.key}-plan-${ask.id}`;
  const max = () => given(v.render(cx), id, 'max_h')[0];
  v.size = { width: 900, height: 1000 };
  v.viewH = 800;
  assert.equal(max(), 400);
  v.size = { width: 900, height: 400 };
  v.viewH = 300;
  assert.equal(max(), 70, 'a short pane: what is left, not two fifths of it');
  given(v.render(cx), id, 'on_size_change')[0]({ height: 70 }, cx);
  v.viewH = 110;
  assert.equal(max(), 140);
});

// -- the mode list offers what the model in use takes ------------------------------------------------

const { REFUSED } = await import('./stubs/far.mjs');
const { apply } = await import('../mod/store.js');

// A pane whose list of models has one that takes auto mode (opus) and one that does not.
async function withModels(model, control = {}) {
  const far = farSide({ control });
  const { v, cx } = await realPane();
  const s = v.session.state;
  apply(s, { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init', permissionMode: 'default', model } });
  s.models = [
    { value: 'default', displayName: 'Default', resolvedModel: 'claude-old-1' },
    { value: 'opus', displayName: 'Opus', resolvedModel: 'claude-opus-9', supportsAutoMode: true },
  ];
  // The modes the list under the box offers, read from what it draws when opened.
  const offered = () => {
    const c = v.composer;
    let rows = null;
    const options = c.options.bind(c);
    c.options = (t, list, onPick) => {
      rows = list.map(row => row.key);
      return options(t, list, onPick);
    };
    c.picker = 'mode';
    c.render(v.t);
    c.picker = null;
    c.options = options;
    return rows;
  };
  return { v, cx, s, far, offered };
}

test('the mode list offers auto only where the model in use takes it, as Shift+Tab does', async () => {
  const old = await withModels('claude-old-1');
  assert.deepEqual(old.offered(), ['default', 'acceptEdits', 'plan', 'bypassPermissions']);
  const opus = await withModels('claude-opus-9');
  assert.ok(opus.offered().includes('auto'));
  // The mode in force is in the list whatever the list of models says of it.
  old.s.session.mode = 'auto';
  assert.ok(old.offered().includes('auto'));
});

test('auto mode that Claude Code refused is not offered again, until the model is another', async () => {
  const refusal = REFUSED('Auto mode is not available for this model', 'auto_mode_model');
  const p = await withModels('claude-opus-9', { set_permission_mode: refusal });
  assert.ok(p.offered().includes('auto'));
  await p.v.setMode('auto', p.cx);
  assert.equal(p.v.error, 'Mode not changed: Auto mode is not available for this model');
  assert.equal(p.offered().includes('auto'), false, 'the list');
  // Nor is it a step of the walk: after plan comes the first mode again.
  p.s.session.mode = 'plan';
  p.far.asked.length = 0;
  await p.v.composer.cycleMode(p.cx, { bypass: false });
  assert.deepEqual(
    p.far.asked.map(a => a.request?.mode),
    ['default']
  );
  // Another model: what was said of the last one does not hold for it.
  p.s.session.model = 'claude-opus-10';
  p.s.models[1].resolvedModel = 'claude-opus-10';
  assert.ok(p.offered().includes('auto'));
  // A refusal for another reason (a mode that does not exist) hides nothing.
  const other = await withModels('claude-opus-9', { set_permission_mode: REFUSED('no', 'invalid_mode') });
  await other.v.setMode('auto', other.cx);
  assert.ok(other.offered().includes('auto'));
});

test("the log's own copy of the refusal says the same: another pane of the conversation stops offering auto too", async () => {
  const p = await withModels('claude-opus-9');
  const log = (k, d) => apply(p.s, { s: p.s.seq + 1, t: Date.now(), k, d });
  log('u', { type: 'control_request', request_id: 'm1', request: { subtype: 'set_permission_mode', mode: 'auto' } });
  log('c', {
    type: 'control_response',
    response: { subtype: 'error', request_id: 'm1', error: 'not for this account', error_code: 'auto_mode_unavailable' },
  });
  assert.equal(p.offered().includes('auto'), false);
  // Claude Code started again: the next one may take it.
  log('b', { type: 'exit', code: 0 });
  assert.ok(p.offered().includes('auto'));
});

// -- a card names a path as the rows do --------------------------------------------------------------

const { texts } = await import('./stubs/tree.mjs');

test("a card shortens a path with the home folder of Claude's machine, as the rows do", async () => {
  farSide();
  // A home no path's shape gives away: only the daemon's word says it.
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 86, cwd: '/w' });
  v.session.state.session.cwd = '/data/people/dor/proj';
  v.session.state.session.home = '/data/people/dor';
  const ask = v.session.state.asks[0];
  const title = (tool_name, input) => {
    Object.assign(ask.request, { tool_name, display_name: tool_name, input });
    v.cache.clear();
    return texts(v.render(cx)).find(text => text.endsWith('?'));
  };
  assert.equal(title('Write', { file_path: '/data/people/dor/notes/a.txt', content: 'x' }), 'Write ~/notes/a.txt?');
  assert.equal(title('Edit', { file_path: '/data/people/dor/.zshrc', old_string: 'a', new_string: 'b' }), 'Edit ~/.zshrc?');
  assert.equal(title('Read', { file_path: '/data/people/dor/.ssh/config' }), 'Read ~/.ssh/config?');
  // Under the folder itself a path stays relative.
  assert.equal(title('Write', { file_path: '/data/people/dor/proj/src/a.js', content: 'x' }), 'Write src/a.js?');
});

// -- what a command of Claude Code's own printed ----------------------------------------------------

const { createState } = await import('../mod/store.js');

test("what Claude Code's own command printed is the same row live and read back", () => {
  // As recorded (2.1.327) for "/context" sent to Claude Code, live and from its file.
  const printed = '## Context Usage\n\n**Tokens:** 28.2k / 200k (14%)\n\n| Category | Tokens |\n|---|---|\n| Messages | 6.5k |';
  const wrapped = `<local-command-stdout>${printed}\n\n</local-command-stdout>`;
  const ways = {
    live: [
      ['u', { type: 'user', uuid: 'u1', text: '/context', images: [], files: [] }],
      ['c', { type: 'system', subtype: 'session_state_changed', state: 'running' }],
      [
        'c',
        {
          type: 'assistant',
          uuid: 'o1',
          parent_tool_use_id: null,
          local_command_source: wrapped,
          local_command_run: { command: 'context', args: '' },
          message: { id: 'm1', model: '<synthetic>', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: printed }] },
        },
      ],
      ['c', { type: 'result', subtype: 'success', is_error: false, num_turns: 0, duration_api_ms: 0, result: printed, uuid: 'r1' }],
      ['c', { type: 'system', subtype: 'session_state_changed', state: 'idle' }],
    ],
    history: [
      [
        'h',
        {
          type: 'user',
          uuid: 'c0',
          isMeta: true,
          message: { role: 'user', content: '<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>' },
        },
      ],
      [
        'h',
        {
          type: 'user',
          uuid: 'u1',
          message: {
            role: 'user',
            content: '<command-name>/context</command-name>\n            <command-message>context</command-message>\n            <command-args></command-args>',
          },
        },
      ],
      ['h', { type: 'system', subtype: 'local_command', uuid: 'o1', level: 'info', isMeta: false, content: wrapped }],
    ],
  };
  // What a person sees of it: the rows that draw something, by kind and words.
  const seen = {};
  for (const [way, lines] of Object.entries(ways)) {
    const state = createState();
    lines.forEach(([k, d], i) => apply(state, { s: i + 1, t: 1000 + i, k, d }));
    seen[way] = state.items
      .filter(row => !(row.kind === 'turn' && row.local))
      .map(row => `${row.kind}${row.subtype ? ` ${row.subtype}` : ''}: ${row.text}`);
    // Nothing of it counts as Claude's answer (what /copy copies, what a finished turn is announced with).
    assert.equal(state.items.some(row => row.kind === 'text'), false, way);
  }
  assert.deepEqual(seen.history, ['user: /context', `notice command_output: ${printed}`]);
  assert.deepEqual(seen.live, seen.history);
});

test('/color answered in words still colours the header, and the words are a note', () => {
  const state = createState();
  apply(state, {
    s: 1,
    t: 1,
    k: 'c',
    d: {
      type: 'assistant',
      uuid: 'o2',
      local_command_run: { command: 'color', args: 'blue' },
      message: { id: 'm2', model: '<synthetic>', role: 'assistant', content: [{ type: 'text', text: 'Session color set to: blue' }] },
    },
  });
  assert.equal(state.session.color, 'blue');
  assert.deepEqual(
    state.items.map(row => [row.kind, row.subtype, row.text]),
    [['notice', 'command_output', 'Session color set to: blue']]
  );
});

// -- the line over a message that may have run already ----------------------------------------------

test('"it may have run already" stays over the box as long as the message it speaks of is in it', async () => {
  const MAYBE = /may have run already/;
  const logged = (v, k, d) => {
    const s = v.session.state;
    apply(s, { s: s.seq + 1, t: Date.now(), k, d });
    v.changed();
  };
  const frame = (v, cx) => {
    v.render(cx);
    cx.elapse(0);
  };
  // A queued message, and the daemon dies without a word: back in the box, with the line.
  const killed = async () => {
    farSide();
    const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
    logged(v, 'b', { type: 'bridge_exit' });
    frame(v, cx);
    assert.equal(v.composer.text(), 'queued while busy: say hi after you finish');
    assert.match(v.error, MAYBE);
    return { v, cx, c: v.composer };
  };
  // The conversation is woken to see what Claude Code did: the message is still in the
  // box, and so is what was said of it (it is what the person has to decide about).
  const woken = await killed();
  logged(woken.v, 'b', { type: 'spawn', pid: 7, session_id: 's', argv: [] });
  frame(woken.v, woken.cx);
  assert.match(woken.v.error, MAYBE, 'Claude Code was started again');
  logged(woken.v, 'c', { type: 'system', subtype: 'session_state_changed', state: 'running' });
  logged(woken.v, 'c', { type: 'system', subtype: 'status', status: 'requesting' });
  frame(woken.v, woken.cx);
  assert.match(woken.v.error, MAYBE, 'a turn began');
  // More typed after it: still there. The message taken out of the box: the line goes.
  woken.c.input.text += '\nand one more thing';
  woken.c.changed(woken.cx);
  assert.match(woken.v.error, MAYBE);
  woken.c.setText('something else', woken.cx);
  assert.equal(woken.v.error, null, 'the text it spoke of is gone');
  // (A pane left open keeps what came back to it: the next one would leave it alone.)
  woken.v.session.close();
  // Sent again: the line goes with the message.
  const sent = await killed();
  await sent.c.submit(sent.cx);
  await sent.cx.settle();
  assert.equal(sent.v.error, null);
  sent.v.session.close();
  // Any other line still goes when Claude Code is started again.
  const other = await killed();
  other.c.setText('', other.cx);
  other.v.error = 'Could not stop: no answer';
  logged(other.v, 'b', { type: 'spawn', pid: 8, session_id: 's', argv: [] });
  assert.equal(other.v.error, null);
  other.v.session.close();
});
