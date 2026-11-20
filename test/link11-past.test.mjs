// tools/test.sh node test/link11-past.test.mjs
// A pane on its way through a log longer than one answer (transport.js `stream`, while
// `behind`): only the first answer was without what is needed live only (tail.py
// `snapshot_lines`), the rest came as it stands in the file. Now each piece of the past is
// asked for the same way (`--past`), and what the pane shows at the end is what it showed
// when the rest came whole: checked here with the reader itself, over the recorded logs.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { applyLines, createState } from '../mod/store.js';

import { farSide, piece } from './stubs/far.mjs';
import { context, settled, until } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
const TAIL = new URL('../mod/tail.py', import.meta.url).pathname;
const FIXTURES = new URL('../fixtures/', import.meta.url).pathname;

// A long log made of the recorded ones, their lines again and again under new names (as
// the reviewer's /tmp/mc-p6-perf/gen.mjs makes one): one start of a daemon at its head,
// and then turn after turn.
const NO_START =
  /"type":"(bridge|reset|exit|bridge_exit|reaped|handed_off|untrusted|history_begin|history_end|history|spawn)"/;
function longLog(names, rounds) {
  const recorded = names.map(name =>
    fs
      .readFileSync(`${FIXTURES}${name}.jsonl`, 'utf8')
      .split('\n')
      .filter(Boolean)
  );
  const lines = [
    '{"s":1,"t":1700000000000,"k":"b","d":{"type":"bridge","version":2,"pid":1,"cwd":"/w"}}',
  ];
  for (let round = 1; round <= rounds; round += 1) {
    const tag = round.toString(36).padStart(4, '0');
    for (const log of recorded)
      for (const line of log) {
        if (/"k":"b"/.test(line.slice(0, 48)) && NO_START.test(line)) continue;
        lines.push(
          line
            .replace(/^\{"s":\d+/, `{"s":${lines.length + 1}`)
            .replace(/toolu_([A-Za-z0-9]{4})/g, `toolu_${tag}`)
            .replace(/msg_([A-Za-z0-9]{4})/g, `msg_${tag}`)
            .replace(
              /\b([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{8})([0-9a-f]{4})\b/g,
              (_, a, b, c, d, e) => `${a}-${b}-${c}-${d}-${e}${tag}`
            )
            .replace(/"task_id":"([A-Za-z0-9]{2})/g, `"task_id":"${tag}`)
        );
      }
  }
  return `${lines.join('\n')}\n`;
}

// The log read as a pane reads it: its start, then piece after piece while there is more.
// `past`: each piece asked for as the past (the new way), or plainly (as it was).
function read(state, slot, most, past) {
  const env = { ...process.env, XDG_STATE_HOME: state };
  const answers = [];
  let at = 0;
  for (let n = 0; n < 500; n += 1) {
    const args = ['-I', '-S', TAIL, slot, String(at), '--max', String(most)];
    if (n && past) args.push('--past');
    const done = spawnSync('python3', args, { env, maxBuffer: 64 << 20 });
    assert.equal(done.status, 0, done.stderr.toString());
    const out = done.stdout.toString();
    const cut = out.indexOf('\n');
    const header = JSON.parse(out.slice(0, cut));
    answers.push({ header, body: out.slice(cut + 1) });
    assert.equal(header.from, at);
    at = header.o;
    if (!header.more) return answers;
  }
  throw new Error('the log never ended');
}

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
// What the pane has of a log once it has read these answers.
function shown(answers) {
  const state = createState();
  for (const { body } of answers) applyLines(state, body);
  return {
    rows: state.items.map(row =>
      JSON.stringify(Object.fromEntries(SHOWN.map(key => [key, row[key]])))
    ),
    session: state.session,
    usage: state.usage,
    run: { state: state.run.state, said: state.run.said },
    asks: state.asks.length,
    queue: state.queue.length,
  };
}

test('a long log read with every piece of the past filtered shows what it showed when the rest came whole', () => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-link11-past-'));
  try {
    const names = fs
      .readdirSync(FIXTURES)
      .filter(name => name.endsWith('.jsonl'))
      .map(name => name.slice(0, -6));
    const sets = [
      names,
      ['twoturns'],
      ['tools', 'rows', 'subagent', 'twoturns', 'background'],
    ];
    for (const [n, set] of sets.entries()) {
      const slot = `past${n}`;
      const log = longLog(set, 3);
      fs.mkdirSync(`${state}/my-claude/slots/${slot}`, { recursive: true });
      fs.writeFileSync(`${state}/my-claude/slots/${slot}/events.jsonl`, log);
      const most = Math.max(20000, Math.floor(log.length / 9));
      const plainly = read(state, slot, most, false);
      const filtered = read(state, slot, most, true);
      assert.ok(plainly.length > 3, `${plainly.length} answers`);
      assert.deepEqual(shown(filtered), shown(plainly), set.join(' '));
      // And it is less to carry: the pieces of finished messages, the turns' repeated `init`.
      const bytes = answers =>
        answers.reduce((sum, answer) => sum + answer.body.length, 0);
      assert.ok(
        bytes(filtered) < bytes(plainly) * 0.95,
        `${bytes(filtered)} of ${bytes(plainly)} bytes`
      );
      assert.equal(filtered.at(-1).header.o, Buffer.byteLength(log));
    }
  } finally {
    fs.rmSync(state, { recursive: true, force: true });
  }
});

test('the pane asks for a piece of the past as the past, and for news plainly', async () => {
  const INIT = { s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } };
  const open = [];
  const far = farSide({
    bridge: {
      status: {
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      },
    },
    tail: call =>
      call.offset === 0
        ? piece(0, [INIT], { more: true })
        : new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  // (What each read was asked with, word for word.)
  const exec = globalThis.__exec;
  const asked = [];
  globalThis.__exec = (program, args, options) => {
    if (args.includes('--wait')) asked.push(args.slice(4));
    return exec(program, args, options);
  };
  const s = new Session({ slot: 't', machine: null, cwd: '/w' });
  s.run(context());
  await until('it reads on, a piece of the past', () => open.length === 1);
  assert.deepEqual(
    [asked[0].includes('--past'), asked[1].includes('--past'), asked[1].at(-1)],
    [false, true, '--past']
  );
  assert.equal(open[0].max, 4000000);
  open[0].answer(
    piece(open[0].offset, [{ s: 2, t: 2, k: 'c', d: { type: 'x' } }])
  );
  await until('it is level, and waits for news', () => open.length === 2);
  await settled();
  assert.deepEqual(
    [asked[2].includes('--past'), asked[2].includes('--max'), far.tails.length],
    [false, false, 3]
  );
  s.close();
});
