// tools/test.sh node test/pane11-stands.test.mjs
// How a conversation stands was worked out four times from the same facts (Herdr's word,
// the header's dot and word, the greeting, the note under the conversation), and each
// mending reached one copy: the header said "asleep" right above the note "Claude was cut
// off…", and Herdr heard "idle" while the folder question waited. One pure `standsAs`
// answers one word now, and the four say it in their own way.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { elements, texts, theme } from './stubs/tree.mjs';

const { STANDS, linkSays, standsAs } = await import('../mod/states.js');

holdClock();

// A session as `standsAs` reads one: the link, whether the helper's process was found
// stopped, and what the log left of the run.
const session = ({ link = 'live', frozen = null, asks = [], ...run } = {}) => ({
  link,
  frozen,
  state: { asks, run: { state: 'idle', since: 0, ...run } },
});
const EXIT1 = { state: 'exited', exit: { code: 1, error: null } };
const TERMINAL = { handedOff: 'terminal' };
const ASK = [{ id: 'a' }];

// [what holds, the word, the word with the link passed over]
const TABLE = [
  ['nothing under way', {}, 'rest', 'rest'],
  [
    'Claude Code started and has said nothing',
    { state: 'starting' },
    'starting',
    'starting',
  ],
  ['a turn', { state: 'running' }, 'working', 'working'],
  [
    'a turn the store only counts',
    { state: 'starting', since: 5 },
    'working',
    'working',
  ],
  ['a card', { state: 'requires_action', asks: ASK }, 'asking', 'asking'],
  ['a card under a turn', { state: 'running', asks: ASK }, 'asking', 'asking'],
  [
    'the folder question',
    { state: 'stopped', untrusted: '/w' },
    'unstarted',
    'unstarted',
  ],
  [
    '…whatever the store still calls running',
    { untrusted: '/w', since: 5 },
    'unstarted',
    'unstarted',
  ],
  ['no helper', { link: 'stopped', state: 'stopped' }, 'asleep', 'asleep'],
  [
    'no helper, the folder question left',
    { link: 'stopped', untrusted: '/w' },
    'asleep',
    'asleep',
  ],
  [
    'Claude Code ended by itself, exit 0',
    { state: 'exited', exit: { code: 0 } },
    'asleep',
    'asleep',
  ],
  [
    'a turn cut from outside',
    { link: 'stopped', state: 'stopped', cut: true },
    'cut',
    'cut',
  ],
  [
    "a helper's end the reading has not come to yet",
    { link: 'live', state: 'stopped', cut: true },
    'rest',
    'rest',
  ],
  ['Claude Code ended with an error', EXIT1, 'failed', 'failed'],
  [
    '…and a signal',
    { state: 'exited', exit: { code: -9 } },
    'failed',
    'failed',
  ],
  [
    'Claude Code did not start',
    { state: 'exited', exit: { code: null, error: 'no such file' } },
    'failed',
    'failed',
  ],
  [
    '…and the helper ended after it',
    { link: 'stopped', state: 'stopped', exit: { error: 'no such file' } },
    'failed',
    'failed',
  ],
  [
    'an exit code left by a helper that ended',
    { link: 'stopped', state: 'stopped', exit: { code: 143 } },
    'asleep',
    'asleep',
  ],
  ['in a terminal, its helper reading on', TERMINAL, 'terminal', 'terminal'],
  [
    'in a terminal, no helper',
    { link: 'stopped', state: 'stopped', ...TERMINAL },
    'terminal',
    'terminal',
  ],
  [
    'in a terminal, whatever its log left running',
    { ...TERMINAL, since: 5, asks: ASK },
    'terminal',
    'terminal',
  ],
  [
    'in a terminal after a failed start',
    { ...TERMINAL, ...EXIT1 },
    'terminal',
    'terminal',
  ],
  [
    'a helper whose process is stopped',
    { frozen: { pid: 7 }, state: 'running' },
    'frozen',
    'frozen',
  ],
  [
    '…of a conversation in a terminal',
    { frozen: { pid: 7 }, ...TERMINAL },
    'frozen',
    'frozen',
  ],
  [
    '…found so, then gone',
    { frozen: { pid: 7 }, link: 'stopped', state: 'stopped' },
    'asleep',
    'asleep',
  ],
  [
    '…whose Claude Code had ended',
    { frozen: { pid: 7 }, ...EXIT1 },
    'failed',
    'failed',
  ],
  // What the link itself says comes first, and is passed over for how it stood.
  [
    'not reached, under a turn',
    { link: 'offline', state: 'running' },
    'offline',
    'working',
  ],
  [
    'not reached, a card waiting',
    { link: 'offline', asks: ASK },
    'offline',
    'asking',
  ],
  [
    'not reached, in a terminal',
    { link: 'offline', ...TERMINAL },
    'offline',
    'terminal',
  ],
  [
    'being reached',
    { link: 'connecting', state: 'starting' },
    'connecting',
    'starting',
  ],
  [
    'being reached after a sleep',
    { link: 'connecting', state: 'stopped' },
    'connecting',
    'rest',
  ],
  [
    'being reached, Claude Code had failed',
    { link: 'connecting', ...EXIT1 },
    'connecting',
    'failed',
  ],
  [
    'being reached, the folder question',
    { link: 'connecting', untrusted: '/w' },
    'connecting',
    'unstarted',
  ],
];

test('6H1 standsAs: one word for how a conversation stands, the first that holds', () => {
  for (const [what, facts, word, known] of TABLE) {
    assert.equal(standsAs(session(facts)), word, what);
    assert.equal(
      standsAs(session(facts), { link: false }),
      known,
      `${what}, the link passed over`
    );
  }
});

test("6H1 every word has what the header says of it, its colour and Herdr's word", () => {
  const words = new Set(TABLE.flatMap(([, , word, known]) => [word, known]));
  assert.deepEqual(
    [...words].sort(),
    Object.keys(STANDS).sort(),
    'the table meets every word, and no other'
  );
  for (const [word, { says, tone, herdr }] of Object.entries(STANDS)) {
    assert.equal(typeof says, 'string', word);
    assert.ok(['ok', 'dim', 'warn', 'bad', 'blocked', 'working'].includes(tone), `${word}: ${tone}`);
    assert.ok(
      ['idle', 'working', 'blocked'].includes(herdr),
      `${word}: ${herdr}`
    );
  }
  // Only a conversation that goes on by itself is green, and only one at rest says nothing.
  assert.deepEqual(
    Object.keys(STANDS).filter(word => !STANDS[word].says),
    ['starting', 'rest']
  );
});

// The dot's colour and the word beside it, as the header draws them.
function head(v) {
  const drawn = v.header(theme);
  const dot = elements(drawn).find(el =>
    el.calls.some(([name, args]) => name === 'size' && args[0] === 7)
  );
  const call = name => dot.calls.find(([n]) => n === name)?.[1] ?? null;
  const said = new Set(Object.values(STANDS).map(entry => entry.says));
  return {
    color: call('bg')[0],
    pulses: Boolean(call('loop')),
    words: texts(drawn).filter(word => said.has(word)),
  };
}

// A pane whose Claude Code works on the message "go".
async function atWork() {
  farSide({ daemon: 'dead' });
  const { v, cx } = await realPane();
  logged(v, cx, 'b', { type: 'spawn', argv: ['-p'] });
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'init',
    session_id: 'S',
    model: 'm',
  });
  logged(v, cx, 'u', { type: 'user', uuid: 'u1', text: 'go' });
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'session_state_changed',
    state: 'running',
  });
  return { v, cx };
}

test('6W1 the header over a conversation whose turn was cut says "cut off", not "asleep"', async () => {
  const { v, cx } = await atWork();
  try {
    assert.deepEqual(head(v), {
      color: 'working',
      pulses: true,
      words: ['working'],
    });
    // Helper and Claude Code ended from outside, with no word.
    logged(v, cx, 'b', { type: 'bridge_exit' });
    v.session.link = 'stopped';
    assert.deepEqual(head(v), {
      color: 'warn',
      pulses: false,
      words: ['cut off'],
    });
    const shown = texts(v.render(cx));
    assert.ok(
      shown.some(text => /cut off in the middle of its work/.test(text)),
      'the note under it'
    );
    assert.equal(shown.includes('asleep'), false);
    // "/status" says the header's word for a link that is no more.
    assert.equal(linkSays(v.session), 'cut off');
    await v.runLocal('status', '', cx);
    const sheet = texts(v.render(cx));
    assert.ok(
      sheet.some(text => text.startsWith('cut off')),
      sheet.join(' | ')
    );
    assert.equal(
      sheet.some(text => /^stopped\b/.test(text)),
      false
    );
  } finally {
    v.session.close();
  }
});

test('6W14 "/status" says "asleep" of a conversation that rests, as the header does, and the link\'s own word otherwise', async () => {
  const { v, cx } = await atWork();
  try {
    assert.equal(linkSays(v.session), 'live');
    logged(v, cx, 'c', { type: 'result', subtype: 'success', session_id: 'S' });
    logged(v, cx, 'c', {
      type: 'system',
      subtype: 'session_state_changed',
      state: 'idle',
    });
    logged(v, cx, 'b', { type: 'bridge_exit' });
    v.session.link = 'stopped';
    assert.deepEqual(head(v), {
      color: 'dim',
      pulses: false,
      words: ['asleep'],
    });
    assert.equal(linkSays(v.session), 'asleep');
    v.session.link = 'offline';
    assert.equal(linkSays(v.session), 'offline');
  } finally {
    v.session.close();
  }
});

test('6H1 the header over a Claude Code that ended with an error is not green: "stopped", above the note that says why', async () => {
  const { v, cx } = await atWork();
  try {
    logged(v, cx, 'b', { type: 'exit', code: 1 });
    assert.equal(v.session.link, 'live', 'its helper lives on');
    assert.deepEqual(head(v), {
      color: 'bad',
      pulses: false,
      words: ['stopped'],
    });
    const shown = texts(v.render(cx));
    assert.ok(shown.includes('Claude Code stopped (exit 1)'));
    assert.ok(shown.includes('Restart'));
  } finally {
    v.session.close();
  }
});

test('6H1 Herdr hears "blocked" while the folder question waits, and what was last known while the link is down', async () => {
  farSide();
  const { v, cx } = await realPane();
  try {
    assert.equal(v.standing(), 'idle');
    logged(v, cx, 'b', { type: 'untrusted', cwd: '/w', root: null });
    assert.equal(
      v.standing(),
      'blocked',
      'nothing goes on until the person says so'
    );
    logged(v, cx, 'b', { type: 'spawn', cwd: '/w' });
    assert.equal(v.standing(), 'idle');
    v.session.state.run.since = Date.now();
    assert.equal(v.standing(), 'working');
    // A link that drops under a turn is not the turn's end.
    v.session.link = 'offline';
    assert.equal(v.standing(), 'working');
    v.session.link = 'connecting';
    assert.equal(v.standing(), 'working');
    // In a terminal nothing of it runs here.
    v.session.link = 'live';
    v.session.wentToTerminal();
    assert.equal(v.standing(), 'idle');
  } finally {
    v.session.close();
  }
});

test('6H1 the greeting of an empty conversation goes by the same word', async () => {
  farSide();
  const { v, cx } = await realPane();
  try {
    const greeting = () =>
      texts(v.render(cx)).find(text =>
        /^(Starting Claude Code…|What should we build\?|Cannot reach Claude Code)$/.test(
          text
        )
      );
    assert.equal(
      greeting(),
      'Starting Claude Code…',
      'started, nothing said yet'
    );
    v.session.link = 'connecting';
    assert.equal(greeting(), 'Starting Claude Code…');
    v.session.link = 'offline';
    assert.equal(greeting(), 'Cannot reach Claude Code');
    v.session.link = 'live';
    logged(v, cx, 'c', {
      type: 'system',
      subtype: 'init',
      session_id: 'S',
      model: 'm',
    });
    assert.equal(greeting(), 'What should we build?');
    // The folder question: nothing is being started.
    logged(v, cx, 'b', { type: 'untrusted', cwd: '/w', root: null });
    assert.equal(greeting(), 'What should we build?');
  } finally {
    v.session.close();
  }
});
