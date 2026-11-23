// tools/test.sh node
// A pane, its Session and its Composer say what they hold where they are made (main.js
// `init`, the two constructors), each field with what it means: none appears at its first
// write. Read from the code itself: every name the code reads of one of them is a field
// a fresh one has, or one of its methods; and one that has been through a conversation
// holds nothing a fresh one lacks. What the pane's clock goes by to leave a read of the
// log's start alone is such a field too, not the words the loop writes for the stats.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { LOST, farSide, piece } from './stubs/far.mjs';
import { context, holdClock, realPane } from './stubs/pane.mjs';
import { ANSWERS, BRIDGE, OPS } from './stubs/sheet-data.mjs';

const { default: MyClaude } = await import('../mod/main.js');
const { Session } = await import('../mod/transport.js');
const { Composer } = await import('../mod/composer.js');
const { openFind } = await import('../mod/findbar.js');

holdClock();

// -- fresh ones -----------------------------------------------------------------------------------------

// A pane as `init` leaves it, before it starts (one opened without props waits like
// this for its first frame).
class Waiting extends MyClaude {
  begin() {}
}
function freshPane(props = undefined) {
  globalThis.__props = props;
  const cx = context();
  const v = new Waiting();
  try {
    v.init({}, cx);
  } finally {
    globalThis.__props = undefined;
  }
  return v;
}
// One opened with a conversation of its own (it starts at once), one opened with nothing.
const freshPanes = () => [freshPane({ slot: 't', cwd: '/w' }), freshPane()];
const freshSession = () =>
  new Session({ slot: 't', machine: null, cwd: '/w', opts: {}, resume: null });
const freshComposer = () => new Composer(freshPane());

// -- what the code reads --------------------------------------------------------------------------------

const MOD = new URL('../mod/', import.meta.url);
const sources = Object.fromEntries(
  fs
    .readdirSync(MOD)
    .filter(name => name.endsWith('.js'))
    .map(name => [name, fs.readFileSync(new URL(name, MOD), 'utf8')])
);
// The text of a class: from its first line to the `}` that ends it.
function classOf(file, head) {
  const text = sources[file];
  const at = text.indexOf(head);
  assert.ok(at >= 0, `${file} has ${head}`);
  return text.slice(at, text.indexOf('\n}\n', at));
}
// The names that follow one of `owners` and a dot, in `text`.
const after = (text, owners) =>
  [
    ...text.matchAll(
      new RegExp(`(?<![\\w.'/])(?:${owners})\\.(?!js\\b)([A-Za-z_]\\w*)`, 'g')
    ),
  ].map(match => match[1]);
// Every other file's names, each with its file.
const elsewhere = (owners, skip = []) =>
  Object.entries(sources)
    .filter(([file]) => !skip.includes(file))
    .flatMap(([file, text]) => after(text, owners).map(name => [file, name]));
// Where the same letter names something else than the pane: a form's value (askwords.js,
// screens-text.js), a number (mermaid-layout.js), the frame's window of rows
// (findbar.js `view`).
const ELSE = {
  'askwords.js': ['trim', 'length'],
  'screens-text.js': ['length'],
  'mermaid-layout.js': ['toFixed'],
  'findbar.js': ['ids', 'cut'],
};

const READ = {
  pane: [
    ...after(classOf('main.js', 'export default class MyClaude'), 'this').map(
      name => ['main.js', name]
    ),
    ...elsewhere('this\\.v|this\\.view|v|view', ['main.js']).filter(
      ([file, name]) => !ELSE[file]?.includes(name)
    ),
  ],
  session: [
    ...after(classOf('transport.js', 'export class Session'), 'this').map(
      name => ['transport.js', name]
    ),
    ...elsewhere('(?:this\\.v|this\\.view|this|v|view)\\.session'),
  ],
  composer: [
    ...after(classOf('composer.js', 'export class Composer'), 'this').map(
      name => ['composer.js', name]
    ),
    // (Above the class a function takes the composer by that name.)
    ...after(sources['composer.js'], 'composer').map(name => [
      'composer.js',
      name,
    ]),
    ...elsewhere('(?:this\\.v|this\\.view|this|v|view)\\.composer'),
  ],
};
// The names of `read` that `fresh` has neither as a field nor as a method.
const lacking = (read, fresh) => [
  ...new Set(
    read.filter(([, name]) => !(name in fresh)).map(pair => pair.join(': '))
  ),
];

test('a fresh pane has every field the code reads of a pane', () => {
  assert.ok(READ.pane.length > 400, 'the code was read');
  for (const pane of freshPanes()) assert.deepEqual(lacking(READ.pane, pane), []);
});

test('a fresh Session has every field the code reads of a session', () => {
  assert.ok(READ.session.length > 200, 'the code was read');
  assert.deepEqual(lacking(READ.session, freshSession()), []);
});

test('a fresh Composer has every field the code reads of a composer', () => {
  assert.ok(READ.composer.length > 200, 'the code was read');
  assert.deepEqual(lacking(READ.composer, freshComposer()), []);
});

// -- nothing appears later --------------------------------------------------------------------------------

const added = (used, fresh) =>
  Object.keys(used).filter(name => !Object.hasOwn(fresh, name));

test('a pane that has been through a conversation, its session and its composer hold no field a fresh one lacks', async () => {
  farSide({ control: ANSWERS, bridge: BRIDGE, ops: OPS });
  const { v, cx } = await realPane({ fixture: 'permission.jsonl' });
  // The log brought something; frames; the clocks; a find; every row unfolded; the
  // list of what runs; a message typed and sent; Esc.
  v.changed(cx);
  v.render(cx);
  cx.elapse(3000);
  openFind(v, cx);
  v.render(cx);
  v.escape(cx);
  v.toggleDetails(cx);
  v.openTasks(cx, null);
  await cx.settle();
  v.render(cx);
  v.sheet = null;
  v.composer.setValue('go on');
  v.composer.input.say('change', {}, cx);
  v.composer.input.say('submit', {});
  await cx.settle();
  cx.elapse(3000);
  v.render(cx);
  await cx.settle();
  for (const pane of freshPanes()) assert.deepEqual(added(v, pane), []);
  assert.deepEqual(added(v.session, freshSession()), []);
  assert.deepEqual(added(v.composer, freshComposer()), []);
});

// -- the read of the log's start --------------------------------------------------------------------------

async function until(what, holds) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail(`it never came: ${what}`);
}

test("the clock leaves a read of the log's start alone by a field of the session, not by the words the loop writes for the stats", async () => {
  const s = freshSession();
  s.link = 'live';
  s.lastPollAt = Date.now() - 60000;
  assert.equal(s.stall(), 'silent');
  s.firstRead = true;
  assert.equal(s.stall(), null, "the log's start is on its way");
  s.firstRead = false;
  s.phase = 'snapshot';
  assert.equal(s.stall(), 'silent', 'the words alone say nothing');
});

test("…which the loop sets for as long as the log's start is on its way, and no longer", async () => {
  const open = [];
  farSide({
    bridge: {
      status: {
        alive: true,
        log: true,
        meta: { state: 'idle', session_id: 'S' },
      },
    },
    tail: call =>
      new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const s = freshSession();
  const cx = context();
  assert.equal(s.firstRead, false);
  const done = s.run(cx);
  await until("the log's start is asked for", () => open.length === 1);
  assert.equal(s.firstRead, true);
  assert.equal(s.phase, 'snapshot', 'the words for the stats, beside it');
  // Half a minute and it has not come: megabytes over a slow link, no silence.
  cx.elapse(30000);
  assert.equal(s.stall(), null);
  open[0].answer(
    piece(0, [{ s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } }])
  );
  await until('it reads on', () => open.length === 2);
  assert.equal(s.firstRead, false);
  assert.equal(s.phase, 'stream: 1 waiting');
  cx.elapse(30000);
  assert.equal(s.stall(), 'silent');
  s.close();
  open[1].answer(piece(s.offset));
  await done;
});

test('the words for the stats follow the loop from one station to the next, and the field beside them is set at one only', async () => {
  const open = [];
  let asked = 0;
  farSide({
    bridge: {
      // (The first asking of the slot is never answered: a call the app dropped.)
      status: () =>
        (asked += 1) === 1
          ? LOST
          : { alive: true, log: true, meta: { state: 'idle', session_id: 'S' } },
    },
    tail: call =>
      new Promise(resolve => open.push({ ...call, answer: resolve })),
  });
  const s = freshSession();
  const cx = context();
  const where = () => [s.phase, s.firstRead];
  assert.deepEqual(where(), [null, false]);
  const done = s.run(cx);
  await until('it asks how the slot stands', () => asked === 1);
  assert.deepEqual(where(), ['ensure', false]);
  // No answer: the call ends at its deadline, and the words say why the loop failed.
  cx.elapse(10000);
  s.tick();
  await until('the call ended', () => s.link === 'offline');
  assert.deepEqual(where(), ['failed: no answer (status)', false]);
  cx.elapse(1000);
  await until("the log's start is asked for", () => open.length === 1);
  assert.deepEqual(where(), ['snapshot', true]);
  open[0].answer(
    piece(0, [{ s: 1, t: 1, k: 'c', d: { type: 'system', subtype: 'init' } }])
  );
  await until('it reads on', () => open.length === 2);
  assert.deepEqual(where(), ['stream: 1 waiting', false]);
  // The daemon wrote its last line: the conversation sleeps where the loop stood.
  open[1].answer(
    piece(
      open[1].offset,
      [{ s: 2, t: 1, k: 'b', d: { type: 'bridge_exit' } }],
      { alive: false }
    )
  );
  await until('it sleeps', () => s.link === 'stopped');
  assert.deepEqual(where(), ['stream: applying', false]);
  s.close();
  await done;
  assert.deepEqual(where(), ['stream ended', false]);
});
