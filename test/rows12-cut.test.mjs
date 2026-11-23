// tools/test.sh node test/rows12-cut.test.mjs
// 7B5: the log's copy of a long string is its first half-a-limit characters, a line that
// says how many went, and its last half-a-limit (bridge.py `shrink`; the limits are
// 16,000, 60,000 and 500,000). A row asked for that line anywhere in a text over 16,000
// characters, and a card anywhere in any string: a long text that only quotes the line
// was said to be cut, and a card for a file that holds the line said that characters in
// its middle were not shown. One rule now (tools.js `cutMarks`), for both: a mark counts
// only where `shrink` leaves one. The daemon counts characters as python does (an emoji
// is one), a string here counts units (an emoji is two): the copies below are made by the
// daemon's own `shrink`.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { apply, createState, cutOut } from '../mod/store.js';

const { cutMarks } = await import('../mod/tools.js');
const { cutChars, cutSays } = await import('../mod/askwords.js');

const LIMITS = [16000, 60000, 500000];
const line = n => `\n… [${n} characters cut] …\n`;
const chars = text => [...text].length; // as python counts them

// A text of `count` characters with an emoji at each end of both halves a cut leaves:
// the first and the last character of the text, and the two a cut at `limit` stands
// between.
function withEmoji(count, limit) {
  const all = Array.from({ length: count }, (_, i) =>
    String.fromCharCode(97 + (i % 26))
  );
  for (const at of [0, limit / 2 - 1, count - limit / 2, count - 1])
    all[at] = '😀';
  return all.join('');
}

// The daemon's own cut of each [limit, said, text] (`said`: the words of a message,
// which are whole up to 500,000 whatever the line's limit).
function shrunkByDaemon(asked) {
  const driver = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_bridge as tb
bridge = tb.bridge
asked = json.loads(sys.stdin.buffer.read().decode("utf-8"))
print(json.dumps([bridge.shrink(bridge.Said(text) if said else text, None, limit) for limit, said, text in asked]))
`;
  return JSON.parse(
    execFileSync(
      'python3',
      ['-c', driver, new URL('.', import.meta.url).pathname],
      {
        input: JSON.stringify(asked),
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        stdio: ['pipe', 'pipe', 'ignore'],
      }
    )
  );
}

test('7B5 whole and cut at each limit, an emoji on each side of the cut: only what the daemon cut lacks anything', () => {
  // [limit, over]: a text of `limit + over` characters.
  const table = LIMITS.flatMap(limit =>
    [-1, 0, 1, 2, 1234].map(over => [limit, over])
  );
  const texts = table.map(([limit, over]) => withEmoji(limit + over, limit));
  const copies = shrunkByDaemon(
    table.map(([limit], i) => [
      limit === 500000 ? 16000 : limit,
      limit === 500000,
      texts[i],
    ])
  );
  for (const [i, [limit, over]] of table.entries()) {
    const name = `${limit} ${over >= 0 ? '+' : ''}${over}`;
    const copy = copies[i];
    const lacks = Math.max(0, over);
    assert.equal(copy === texts[i], lacks === 0, `${name}: the daemon cut it`);
    const marks = cutMarks(copy);
    assert.deepEqual(
      marks.map(mark => mark.lacks),
      lacks ? [lacks] : [],
      name
    );
    assert.equal(cutOut(copy), lacks, `${name}: the store`);
    assert.equal(
      cutChars({ deep: [{ value: copy }] }),
      lacks,
      `${name}: the card`
    );
    if (!lacks) continue;
    // Where the line stands: half a limit of characters before it, half behind it.
    const [{ at, to }] = marks;
    assert.equal(copy.slice(at, to), line(lacks), name);
    assert.equal(chars(copy.slice(0, at)), limit / 2, name);
    assert.equal(chars(copy.slice(to)), limit / 2, name);
    assert.ok(
      copy.slice(0, at).endsWith('😀') && copy.slice(to).startsWith('😀'),
      name
    );
    // (Counted in units, the halves are longer than half a limit: two emoji in each.)
    assert.equal(at, limit / 2 + 2, name);
  }
});

test('7B5 a whole text that only quotes the line lacks nothing, however long it is', () => {
  // A long text about the cut, the line somewhere in it.
  const quoted = `${'log line\n'.repeat(2000)}${line(1234)}end`;
  assert.equal(quoted.length > 16000, true);
  assert.deepEqual(cutMarks(quoted), []);
  assert.equal(cutOut(quoted), 0);
  assert.equal(cutChars(quoted), 0);
  for (const limit of LIMITS) {
    const half = 'x'.repeat(limit / 2);
    const copy = `${half}${line(77)}${half}`;
    assert.equal(cutOut(copy), 77, `${limit}`);
    // One character more or fewer on a side is not what a cut leaves.
    for (const [name, text] of Object.entries({
      'longer before': `y${copy}`,
      'longer behind': `${copy}y`,
      'shorter before': copy.slice(1),
      'shorter behind': copy.slice(0, -1),
      'nothing cut': `${half}${line(0)}${half}`,
      // Half a limit of units, and fewer characters: an emoji is one to the daemon.
      'units, not characters': `😀${half.slice(2)}${line(77)}${half}`,
    })) {
      assert.deepEqual(cutMarks(text), [], `${limit}, ${name}`);
      assert.equal(cutOut(text), 0, `${limit}, ${name}`);
      assert.equal(cutChars(text), 0, `${limit}, ${name}`);
    }
    // A cut copy of a text that quotes the line: the cut's own line alone counts.
    const about = `${line(5)}${'x'.repeat(limit / 2 - line(5).length)}${line(77)}${half.slice(line(9).length)}${line(9)}`;
    assert.deepEqual(
      cutMarks(about).map(mark => mark.lacks),
      [77],
      `${limit}`
    );
  }
});

test('7B5 copied out of a row and pasted into a message: the message is whole', () => {
  const half = 'x'.repeat(8000);
  const copy = `${half}${line(4000)}${half}`;
  // (Alone it is what a cut copy is, and nobody can tell; with words around it, it is not.)
  for (const text of [
    `look at this: ${copy}`,
    `look at this:\n${copy}`,
    `${copy}\nwhat went wrong here?`,
    `look:\n${copy}\nwhy?`,
  ]) {
    assert.deepEqual(cutMarks(text), [], text.slice(0, 20));
    assert.equal(cutChars({ content: text }), 0);
  }
  const state = createState();
  const put = (k, d) => apply(state, { s: state.seq + 1, t: 1, k, d });
  put('c', { type: 'system', subtype: 'init', session_id: 'S' });
  put('u', {
    type: 'user',
    uuid: 'u1',
    text: `look at this:\n${copy}\nwhat went wrong here?`,
  });
  put('c', {
    type: 'assistant',
    uuid: 'a1',
    message: {
      id: 'm1',
      model: 'x',
      content: [
        { type: 'text', text: `The log has it so:\n${copy}\nIts middle went.` },
      ],
    },
  });
  assert.deepEqual(
    state.items.filter(row => row.subtype === 'cut'),
    []
  );
  // The log's own cut copies of a message and of an answer are said to be cut, as before.
  // (Read back from the session's file: a message that is a row at once.)
  put('h', { type: 'user', uuid: 'u2', message: { role: 'user', content: copy } });
  put('c', {
    type: 'assistant',
    uuid: 'a2',
    message: { id: 'm2', model: 'x', content: [{ type: 'text', text: copy }] },
  });
  assert.deepEqual(
    state.items.filter(row => row.subtype === 'cut').map(row => row.id),
    ['cut:user:u2', 'cut:m2:0']
  );
});

test('7B5 in the box, a cut copy beside other messages still counts: each on lines of its own', () => {
  // (What a Stop gives back goes into the box a message a line: composer.js.)
  const copy = limit =>
    `${'x'.repeat(limit / 2)}${line(limit)}${'x'.repeat(limit / 2)}`;
  assert.equal(cutOut(`${copy(60000)}\n${copy(16000)}\nhalf a thought`), 76000);
  assert.equal(cutOut(`a short one\n${copy(16000)}`), 16000);
  // …and not one that stands in a line with other words.
  assert.equal(cutOut(`a short one ${copy(16000)}`), 0);
  assert.equal(cutOut(`${copy(16000)} and more`), 0);
  // A row is one string of the log: nothing beside it.
  assert.deepEqual(cutMarks(`a short one\n${copy(16000)}`), []);
  assert.equal(cutMarks(`a short one\n${copy(16000)}`, true).length, 1);
});

test('7B5 a card for a file that quotes the line says nothing of characters not shown', () => {
  const input = {
    file_path: '/w/test/x.test.mjs',
    content: "const CUT = 'aaa\n… [1234 characters cut] …\nbbb';\n",
  };
  assert.equal(cutChars(input), 0);
  assert.equal(cutSays(cutChars(input), 0), null);
  const half = 'a'.repeat(30000);
  assert.equal(
    cutSays(
      cutChars({
        file_path: '/w/big.txt',
        content: `${half}${line(1234)}${half}`,
      }),
      0
    ),
    '1,234 characters in the middle are not shown. Allowing covers them too.'
  );
});

test('7B5 an answer that quotes the line keeps its middle when its block ends', () => {
  // Written piece by piece, whole here; its finished block is the log's cut copy. The
  // line the answer quotes stands before the cut's own.
  const whole = `The log says${line(12)}where it shortens a string.\n${'and so on\n'.repeat(7000)}`;
  assert.equal(whole.length > 60000, true);
  const said = `${whole.slice(0, 30000)}${line(whole.length - 60000)}${whole.slice(-30000)}`;
  const state = createState();
  const put = d => apply(state, { s: state.seq + 1, t: 1, k: 'c', d });
  const stream = event => put({ type: 'stream_event', event });
  stream({ type: 'message_start', message: { id: 'm1' } });
  stream({
    type: 'content_block_start',
    index: 0,
    content_block: { type: 'text', text: '' },
  });
  for (let at = 0; at < whole.length; at += 9000)
    stream({
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: whole.slice(at, at + 9000) },
    });
  stream({ type: 'content_block_stop', index: 0 });
  put({
    type: 'assistant',
    message: {
      id: 'm1',
      role: 'assistant',
      model: 'claude-x',
      content: [{ type: 'text', text: said }],
    },
  });
  const row = state.items.find(item => item.kind === 'text');
  assert.equal(row.text.length, whole.length);
  assert.equal(row.text, whole);
  assert.deepEqual(
    state.items.filter(item => item.subtype === 'cut'),
    []
  );
});
