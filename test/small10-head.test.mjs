// Two small things a pane said that were not so (5C3).
// - While the folder waits to be trusted Claude Code is not started and nothing runs, and
//   the header's dot was green with no word: green says "running here".
// - Every pane that shows a recorded log without a slot of its own is "check": they all
//   wrote their `stats` into the one file stats-check.json, the last one over the others.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { context, holdClock, realPane, storage } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

const WORDS = [
  'in a terminal',
  'not started',
  'asleep',
  'working',
  'needs you',
  'offline',
  'connecting',
];
// The dot's colour and the word beside it, as the header draws them.
function head(v) {
  const drawn = v.header(theme);
  const dot = elements(drawn).find(el =>
    el.calls.some(([name, args]) => name === 'size' && args[0] === 7)
  );
  const call = name => dot.calls.find(([n]) => n === name)?.[1] ?? null;
  // The word is drawn in the dot's colour.
  const word = elements(drawn).find(el =>
    el.calls.some(([name, args]) => name === 'child' && WORDS.includes(args[0]))
  );
  const tint = word?.calls.find(([n]) => n === 'text_color')?.[1][0] ?? null;
  return {
    color: call('bg')[0],
    pulses: Boolean(call('loop')),
    words: texts(drawn).filter(w => WORDS.includes(w)),
    tint,
  };
}
const logged = (v, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
};

test('while the folder waits to be trusted nothing runs here: the dot is dim and the header says "not started"', async () => {
  farSide();
  const { v } = await realPane();
  try {
    assert.deepEqual(
      head(v),
      { color: 'ok', pulses: false, words: [], tint: null },
      'at rest here'
    );
    // The daemon's word: Claude Code was not started, the folder waits for the person's.
    logged(v, 'b', { type: 'untrusted', cwd: '/w', root: null });
    assert.equal(v.session.link, 'live');
    assert.equal(v.session.state.run.untrusted, '/w');
    assert.deepEqual(head(v), {
      color: 'dim',
      pulses: false,
      words: ['not started'],
      tint: 'dim',
    });
    // What the link itself says comes first; a helper that ended is "asleep", as ever.
    for (const [link, color, word] of [
      ['offline', 'bad', 'offline'],
      ['connecting', 'warn', 'connecting'],
      ['stopped', 'dim', 'asleep'],
    ]) {
      v.session.link = link;
      assert.deepEqual(
        head(v),
        { color, pulses: false, words: [word], tint: color },
        link
      );
    }
    v.session.link = 'live';
    // Trusted: Claude Code is started, and the dot says what it does from there.
    logged(v, 'b', { type: 'spawn', cwd: '/w' });
    assert.equal(v.session.state.run.untrusted, null);
    assert.equal(head(v).words.includes('not started'), false);
    assert.notEqual(head(v).color, 'dim');
  } finally {
    v.session.close();
  }
});

test('…and it is not a conversation in a terminal, nor does anything pulse', async () => {
  farSide();
  const { v } = await realPane();
  try {
    logged(v, 'b', { type: 'untrusted', cwd: '/w', root: '/w' });
    // (Whatever the store still calls running: nothing does where Claude Code was not started.)
    v.session.state.run.since = Date.now();
    assert.deepEqual(head(v), {
      color: 'dim',
      pulses: false,
      words: ['not started'],
      tint: 'dim',
    });
    v.session.wentToTerminal();
    assert.deepEqual(head(v).words, ['in a terminal']);
  } finally {
    v.session.close();
  }
});

// -- the stats file of a recorded log ---------------------------------------------------------------

// A pane as `identity` names it for these props, not drawn; `stats` writes its file.
function paneOf(props) {
  const cx = context();
  const v = new MyClaude();
  v.init({}, cx);
  v.start(v.identity(props), cx);
  return v;
}

test('a recorded log shown without a slot of its own names its stats file by the log: two of them no longer write one file', async () => {
  farSide();
  const kept = storage();
  try {
    const written = () =>
      [...kept.app.disk.files.keys()]
        .map(path => path.slice(path.lastIndexOf('/') + 1))
        .filter(name => name.startsWith('stats-'))
        .sort();
    const tools = paneOf({ fixture: '/x/fixtures/tools.jsonl' });
    const rows = paneOf({ fixture: '/home/me/My Logs/Every Row.v2.jsonl' });
    assert.deepEqual([tools.slot, rows.slot], ['check', 'check']);
    await tools.writeStats();
    await rows.writeStats();
    assert.deepEqual(written(), [
      'stats-fixture-every-row-v2.json',
      'stats-fixture-tools.json',
    ]);
    // Each holds its own pane's numbers.
    const folder = `${kept.app.root}/data/my-claude`;
    assert.equal(
      typeof JSON.parse(
        kept.app.disk.files.get(`${folder}/stats-fixture-tools.json`)
      ).polls,
      'number'
    );
    // A slot of its own is the name, with a recorded log or without; so is a live pane's.
    await paneOf({
      slot: 'mine',
      fixture: '/x/fixtures/tools.jsonl',
    }).writeStats();
    await paneOf({ slot: 'live-one' }).writeStats();
    // (A live pane somebody named "check" is no recorded log.)
    await paneOf({ slot: 'check' }).writeStats();
    assert.deepEqual(written(), [
      'stats-check.json',
      'stats-fixture-every-row-v2.json',
      'stats-fixture-tools.json',
      'stats-live-one.json',
      'stats-mine.json',
    ]);
    // A name as long as a path allows is cut as a slot's is.
    await paneOf({
      fixture: `/x/${'a-very-long-name-of-a-recorded-log'.repeat(3)}.jsonl`,
    }).writeStats();
    assert.equal(written()[1], 'stats-fixture-a-very-long-name-of-.json');
  } finally {
    kept.end();
  }
});
