// tools/test.sh node test/store7-pane.test.mjs
// The pane with what the fifth pass found: "Go back" brings a long message back whole,
// says which files a rewind left as they were, and offers the turn's first message where
// a message has no checkpoint of its own; a long message a Stop gives back is the pane's
// own copy of it; a turn auto mode ended rings as a turn that ended; the header counts
// what runs without reading every call at every frame.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane, stood, storage } from './stubs/pane.mjs';
import { OPS } from './stubs/sheet-data.mjs';
import { click, ids, texts, theme } from './stubs/tree.mjs';

await import('../mod/main.js');
const { sheetKey, sheetView } = await import('../mod/sheet.js');
const { rewindChoices, rewindTargets } = await import('../mod/sheets.js');
const { apply, cutOut } = await import('../mod/store.js');

holdClock();

// What the daemon writes of a string longer than `limit` (bridge.py `shrink`).
const shrunk = (text, limit) =>
  text.length > limit
    ? `${text.slice(0, limit / 2)}\n… [${text.length - limit} characters cut] …\n${text.slice(-limit / 2)}`
    : text;
const LONG = Array.from(
  { length: 1300 },
  (_, i) => `line ${i} of a pasted log`
).join('\n');

// A pane whose rewind sheet shows the choices for a message of the person: the newest,
// or the one with this uuid. `rewind`: what the daemon answers to the rewind itself;
// `look`: to the look before it.
async function picked({
  rewind = () => ({ ok: true }),
  look = () => OPS.rewind,
  uuid = null,
  row = null,
} = {}) {
  const pane = {};
  pane.far = farSide({
    ops: { rewind: cmd => (cmd.dry ? look(cmd, pane) : rewind(cmd, pane)) },
  });
  Object.assign(pane, await realPane({ fixture: 'background.jsonl' }));
  const all = rewindTargets(pane.v.session.state);
  pane.message = uuid ? all.find(r => r.uuid === uuid) : all[0];
  if (row) Object.assign(pane.message, row);
  pane.v.openRewind(pane.cx, pane.message);
  await pane.cx.settle();
  assert.equal(pane.v.sheet.uuid, pane.message.uuid);
  return pane;
}
const press = async ({ v, cx }, key) => {
  sheetKey(stood(v), { key }, cx);
  await cx.settle();
};
const logged = ({ v, cx }, k, d) => {
  const s = v.session.state;
  apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.changed(cx);
};

// -- 5B1: "Go back to before this message" ---------------------------------------------------------

test("going back puts the message into the box whole, as the daemon read it from the file, not the row's cut copy", async () => {
  // Read back after a daemon's start, the row has the log's copy: 16,000 characters and
  // the line that says how many went.
  const cut = shrunk(LONG, 16000);
  assert.equal(cutOut(cut), LONG.length - 16000);
  for (const choice of ['1', '2', '4']) {
    const pane = await picked({
      rewind: () => ({ ok: true, text: LONG }),
      row: { text: cut },
    });
    await press(pane, choice);
    assert.equal(pane.v.composer.text().length, LONG.length, choice);
    assert.equal(pane.v.composer.text(), LONG, choice);
    assert.equal(pane.v.error, null, choice);
    assert.equal(pane.v.sheet, null, choice);
  }
  // "Restore code" alone leaves the conversation, and the box.
  const code = await picked({
    rewind: () => ({ ok: true, text: LONG }),
    row: { text: cut },
  });
  await press(code, '3');
  assert.equal(code.v.composer.text(), '');
});

test('…and where no whole text came, the cut one is not put there without a word', async () => {
  // (A daemon of an earlier build answers without the text.)
  const cut = shrunk(LONG, 16000);
  const pane = await picked({ row: { text: cut } });
  await press(pane, '2');
  assert.equal(pane.v.composer.text(), cut);
  assert.match(pane.v.error, /too long to bring back whole/);
  assert.equal(LONG.length - 16000, 16689);
  assert.ok(pane.v.error.includes('about 17k characters'), pane.v.error);
  // The conversation starts over under it: the line stays while the box holds that text.
  logged(pane, 'b', { type: 'spawn', cwd: '/w' });
  assert.match(pane.v.error, /too long to bring back whole/);
  // Mended by hand, or thrown away: nothing left to warn of.
  pane.v.composer.input.text = 'the part that matters';
  pane.v.changed(pane.cx);
  assert.equal(pane.v.error, null);
});

test('a message that is whole in its row goes back as it is, with no line; one without words puts nothing', async () => {
  const plain = await picked();
  await press(plain, '2');
  assert.equal(plain.v.composer.text(), plain.message.text);
  assert.equal(plain.v.error, null);
  // The daemon's word counts where it differs from the row (a row the pane shortened).
  const told = await picked({
    rewind: () => ({ ok: true, text: 'as the file has it' }),
  });
  await press(told, '2');
  assert.equal(told.v.composer.text(), 'as the file has it');
  // Only pictures: no text in the answer, none in the row.
  const pictures = await picked({ row: { text: '' } });
  await press(pictures, '2');
  assert.equal(pictures.v.composer.text(), '');
  assert.equal(pictures.v.error, null);
});

// -- 5Q2: what a real rewind of the files answers -----------------------------------------------------

test('"Restore code" says how many files Claude Code did not restore, instead of closing as if all went back', async () => {
  const left = /^2 files were not restored/;
  const pane = await picked({
    rewind: () => ({ ok: true, files: { canRewind: true, skippedLinks: 2 } }),
  });
  await press(pane, '3');
  assert.equal(pane.v.sheet, null);
  assert.match(pane.v.error, left);
  // Said until the next turn begins, whatever the log brings meanwhile.
  logged(pane, 'b', { type: 'branch', name: 'main' });
  assert.match(pane.v.error, left);
  logged(pane, 'c', {
    type: 'stream_event',
    event: { type: 'message_start', message: { id: 'next' } },
  });
  assert.equal(pane.v.error, null);
  // One file, in the singular. Asked while a turn runs: that turn's end is not the next
  // turn's beginning.
  const one = await picked({
    rewind: () => ({ ok: true, files: { canRewind: true, skippedLinks: 1 } }),
  });
  const begins = id =>
    logged(one, 'c', { type: 'stream_event', event: { type: 'message_start', message: { id } } });
  begins('running');
  one.cx.elapse(1000);
  await press(one, '3');
  assert.match(one.v.error, /^1 file was not restored/);
  logged(one, 'b', { type: 'branch', name: 'main' });
  assert.match(one.v.error, /^1 file was not restored/);
  logged(one, 'c', { type: 'result', subtype: 'success', num_turns: 1 });
  assert.match(one.v.error, /^1 file was not restored/);
  one.cx.elapse(1000);
  begins('next');
  assert.equal(one.v.error, null);
});

test('…with the conversation it stays through the start that follows, beside the words in the box', async () => {
  const pane = await picked({
    rewind: () => ({ ok: true, files: { canRewind: true, skippedLinks: 3 } }),
  });
  await press(pane, '1');
  assert.equal(pane.v.composer.text(), pane.message.text);
  assert.match(pane.v.error, /^3 files were not restored/);
  // Claude Code is started again for the conversation that went back.
  logged(pane, 'b', { type: 'reset', reason: 'rewind' });
  logged(pane, 'b', { type: 'spawn', cwd: '/w' });
  assert.match(pane.v.error, /^3 files were not restored/);
});

test('…a list of them names the first few; none left out, or no word of it, says nothing', async () => {
  // (Paths under the conversation's folder go by what follows it.)
  const named = await picked({
    rewind: (_cmd, { v }) => ({
      ok: true,
      files: {
        canRewind: true,
        skippedLinks: ['a.js', 'src/b.js', 'c.js', 'd.js'].map(name => `${v.cwd}/${name}`).concat('/elsewhere/e.js'),
      },
    }),
  });
  await press(named, '3');
  assert.match(
    named.v.error,
    /^5 files were not restored: a\.js, src\/b\.js, c\.js…/
  );
  for (const files of [
    { canRewind: true, skippedLinks: 0 },
    { canRewind: true },
    { canRewind: true, skippedLinks: [] },
    undefined,
  ]) {
    const pane = await picked({ rewind: () => ({ ok: true, files }) });
    await press(pane, '3');
    assert.equal(pane.v.error, null, JSON.stringify(files ?? null));
    assert.equal(pane.v.sheet, null);
  }
});

// -- 4V3: a message a running turn took in -------------------------------------------------------------

// "queued: after that say bye" was sent while the turn before it ran.
const TAKEN = '794c734b-5df8-4b25-87da-eea8fff0d296';
const BEGAN = '54599ee5-d58d-451e-8c17-3df594e3c298';
const WHY =
  'this message was sent while Claude worked, and Claude Code keeps the files only as they were when a turn began: go back to the message that began that turn';
const noCheckpoint = began => () => ({
  ok: true,
  files: {
    canRewind: false,
    error: 'No file checkpoint found for this message.',
  },
  files_error: WHY,
  ...(began ? { began } : {}),
});

test('a message a running turn took in: the sheet offers the message that began that turn', async () => {
  const pane = await picked({ uuid: TAKEN, look: noCheckpoint(BEGAN) });
  const { v } = pane;
  const choices = rewindChoices(v.sheet, v.session.state);
  assert.deepEqual(
    choices.map(c => [c.key, c.off]),
    [
      ['both', true],
      ['conversation', false],
      ['code', true],
      ['fork', false],
      ['began', false],
    ]
  );
  const said = texts(sheetView(v, theme));
  assert.ok(said.includes(`Code cannot be restored: ${WHY}`), said.join(' | '));
  assert.ok(said.includes("Go back to the turn's start"), said.join(' | '));
  // Its number opens the sheet on that message, and asks what would change there.
  pane.far.asked.length = 0;
  await press(pane, '5');
  assert.equal(v.sheet?.what, 'rewind');
  assert.equal(v.sheet.uuid, BEGAN);
  assert.match(v.sheet.text, /^look at @hello\.py/);
  assert.deepEqual(
    pane.far.asked.filter(a => a.op === 'rewind').map(a => [a.uuid, a.dry]),
    [[BEGAN, true]]
  );
  // Nothing was rewound by the way.
  assert.equal(v.composer.text(), '');
});

test('…a click on it does the same; without a name for that message, or one the pane has no row of, nothing is offered', async () => {
  const pane = await picked({ uuid: TAKEN, look: noCheckpoint(BEGAN) });
  assert.ok(
    ids(sheetView(pane.v, theme)).includes(`${pane.v.key}-rw-do-began`)
  );
  click(sheetView(pane.v, theme), `${pane.v.key}-rw-do-began`, pane.cx);
  await pane.cx.settle();
  assert.equal(pane.v.sheet.uuid, BEGAN);
  for (const began of [null, 'not-a-message-here']) {
    const none = await picked({ uuid: TAKEN, look: noCheckpoint(began) });
    assert.deepEqual(
      rewindChoices(none.v.sheet, none.v.session.state).map(c => c.key),
      ['both', 'conversation', 'code', 'fork'],
      String(began)
    );
    await press(none, '5');
    assert.equal(none.v.sheet.uuid, TAKEN);
  }
});

// -- 5B1: a queued message a Stop gives back ------------------------------------------------------------

test("a long message given back to the box is the pane's own copy of what it sent, not the log's cut one", async () => {
  // (A command too long for one argument goes by a file under the app's folder: the far
  // side of the tests reads one argument, so it is given the file's text as one.)
  const kept = storage();
  farSide();
  const exec = globalThis.__exec;
  globalThis.__exec = async (cmd, args, options) => {
    const at = args.indexOf('-S') + 4;
    if (!String(args[at]).startsWith('@')) return exec(cmd, args, options);
    const json = await globalThis.__disk.readFile(args[at].slice(1));
    return exec(cmd, args.with(at, Buffer.from(String(json)).toString('base64')), options);
  };
  const { v, cx } = await realPane({ fixture: 'twoturns.jsonl', until: 20 });
  const pane = { v, cx };
  const whole = Array.from(
    { length: 5000 },
    (_, i) => `row ${i} of what was pasted`
  ).join('\n');
  assert.equal(whole.length > 60000, true);
  // Sent while Claude works: it waits in the queue, where the log has it cut.
  const entry = v.session.post({ text: whole, person: true });
  await entry.sent;
  logged(pane, 'c', {
    type: 'stream_event',
    event: { type: 'message_start', message: { id: 'busy' } },
  });
  logged(pane, 'u', {
    type: 'user',
    uuid: entry.uuid,
    text: shrunk(whole, 60000),
    images: [],
    files: [],
  });
  assert.equal(v.session.state.queue.length, 1);
  assert.equal(cutOut(v.session.state.queue[0].text) > 0, true);
  // A Stop gives it back.
  logged(pane, 'c', {
    type: 'command_lifecycle',
    command_uuid: entry.uuid,
    state: 'cancelled',
  });
  const back = v.session.takeReturned();
  assert.equal(back.length, 1);
  assert.equal(back[0].text.length, whole.length);
  assert.equal(back[0].text, whole);
  assert.equal(back[0].reason, 'cancelled');
  // One the pane has no copy of (sent before the mod was saved) comes as the log has it.
  logged(pane, 'u', {
    type: 'user',
    uuid: 'elsewhere',
    text: shrunk(whole, 60000),
    images: [],
    files: [],
  });
  logged(pane, 'c', {
    type: 'command_lifecycle',
    command_uuid: 'elsewhere',
    state: 'cancelled',
  });
  assert.equal(v.session.takeReturned()[0].text, shrunk(whole, 60000));
  // A short one is what it was.
  const short = v.session.post({ text: 'and this', person: true });
  await short.sent;
  logged(pane, 'u', {
    type: 'user',
    uuid: short.uuid,
    text: 'and this',
    images: [],
    files: [],
  });
  logged(pane, 'c', {
    type: 'command_lifecycle',
    command_uuid: short.uuid,
    state: 'cancelled',
  });
  assert.equal(v.session.takeReturned()[0].text, 'and this');
  v.session.close();
  kept.end();
});

// -- 5Q1: the alert ----------------------------------------------------------------------------------

async function unseen() {
  globalThis.__shared = {};
  globalThis.__notified = [];
  globalThis.__window = undefined;
  farSide();
  const pane = await realPane();
  const begins = () => {
    logged(pane, 'u', {
      type: 'user',
      uuid: 'u1',
      text: 'do it',
      images: [],
      files: [],
    });
    logged(pane, 'c', {
      type: 'stream_event',
      event: { type: 'message_start', message: { id: 'm1' } },
    });
  };
  const aborts = more => {
    logged(pane, 'c', {
      type: 'user',
      uuid: 'i1',
      message: {
        role: 'user',
        content: [{ type: 'text', text: '[Request interrupted by user]' }],
      },
    });
    logged(pane, 'c', {
      type: 'result',
      subtype: 'error_during_execution',
      is_error: true,
      num_turns: 1,
      ...more,
    });
  };
  const sounds = () =>
    globalThis.__notified
      .filter(([what]) => what === 'sound')
      .map(([, name]) => name);
  return { ...pane, begins, aborts, sounds };
}

test('a turn auto mode ended by itself rings as a turn that ended, and waits to be looked at; a Stop does neither', async () => {
  const auto = await unseen();
  auto.begins();
  auto.cx.elapse(3000);
  auto.aborts({ stopped_by_permission_check: true });
  auto.cx.elapse(2000);
  assert.deepEqual(auto.sounds(), ['done']);
  assert.equal(auto.v.standing(), 'done');
  // The same end without the mark is the person's Stop: nothing to tell them.
  const stop = await unseen();
  stop.begins();
  stop.cx.elapse(3000);
  stop.aborts({});
  stop.cx.elapse(2000);
  assert.deepEqual(stop.sounds(), []);
  assert.equal(stop.v.standing(), 'idle');
});

// -- 5P1: the header's count ---------------------------------------------------------------------------

test("frames with nothing changed read the conversation's calls once for the header's count; a change is counted at the next frame", async () => {
  farSide();
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  const state = v.session.state;
  let walks = 0;
  const values = state.tools.values.bind(state.tools);
  state.tools.values = () => {
    walks += 1;
    return values();
  };
  const header = () => texts(v.header(theme));
  for (let frame = 0; frame < 50; frame += 1) header();
  assert.equal(walks, 1);
  assert.ok(!header().some(text => /running/.test(text)), header().join(' | '));
  // An agent's call arrives: the very next frame counts it.
  logged({ v, cx }, 'c', {
    type: 'assistant',
    message: {
      id: 'm-new',
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'new-agent',
          name: 'Agent',
          input: { description: 'Look', prompt: 'look' },
        },
      ],
    },
  });
  assert.ok(header().includes('1 running'), header().join(' | '));
  for (let frame = 0; frame < 50; frame += 1) header();
  assert.equal(walks, 2);
});
