// tools/test.sh node test/h17-box.test.mjs
// The box, pass 17.
// 17H6: Enter on a "!" line with a file under a card says "…Take the file off to run the
// line". The file taken off, the line stood on: under a card the log says nothing, and
// only the log's next word asked whether the line still held.
// 17H7: on a Mac an Enter waits for the paste's read (r16-paste). The card that stood at
// the Enter went in that wait, answered in another pane or taken back: with none behind
// it the words went to Claude as a message; with one behind, the line said that one
// "arrived after you pressed Enter", and it stood there before. An Enter pressed while a
// card stood is for that card: gone after the wait, nothing is sent or answered, the
// words stay, and the line says what is so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs, { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  askingPane,
  holdClock,
  letGo,
  logged,
  realPane,
} from './stubs/pane.mjs';
import { click, ids } from './stubs/tree.mjs';

await import('../mod/main.js');
const { keysOn } = await import('../mod/commands.js');
const { BoxMarks } = await import('../mod/boxmarks.js');

holdClock();

const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const enter = async (c, cx) => {
  keys(c, '\n');
  c.input.say('submit', {});
  await cx.settle();
  letGo(c.v, cx, 'enter');
};

// -- 17H6 -----------------------------------------------------------------------------------------

const FILE_LINE =
  'Not sent: a "!" line with a file attached is no shell command, and no answer to what Claude asks. Take the file off to run the line.';

// A permission card waiting, "!git status" and a file in the box, Enter pressed.
async function shellAndFile() {
  const pane = await askingPane({
    far: { ops: { bash: { ok: true }, respond: { ok: true } } },
  });
  const { v, cx } = pane;
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  pane.draw();
  cx.elapse(3000);
  keys(c, '!git status');
  c.attach('/w/a.txt', cx);
  pane.draw();
  await enter(c, cx);
  assert.equal(v.error, FILE_LINE);
  assert.equal(c.text(), '!git status');
  return pane;
}

test('17H6: the file taken off by its chip: "Take the file off to run the line" goes at once, with no word of the log', async () => {
  const pane = await shellAndFile();
  const { v, cx } = pane;
  const c = v.composer;
  const chip = `${v.key}-chip-x-${c.files[0].id}`;
  assert.ok(ids(pane.draw()).includes(chip), 'the file has its chip');
  await click(pane.draw(), chip, cx);
  await cx.settle();
  assert.equal(c.files.length, 0);
  assert.equal(v.error, null);
  assert.equal(c.text(), '!git status', 'the line is as it was');
  assert.equal(v.session.state.asks.length, 1, 'the card waits on');
  // …and Enter now runs it, as the line said.
  await enter(c, cx);
  assert.deepEqual(
    pane.side.asked.filter(a => a.op === 'bash').map(a => a.command),
    ['git status']
  );
  assert.deepEqual(pane.answers(), []);
  v.session.close?.();
});

test('17H6: one of two files taken off: the line still holds, and stays', async () => {
  const pane = await shellAndFile();
  const { v, cx } = pane;
  const c = v.composer;
  c.attach('/w/b.txt', cx);
  c.detach(c.files[0].id, cx);
  await cx.settle();
  assert.equal(c.files.length, 1);
  assert.equal(v.error, FILE_LINE);
  c.detach(c.files[0].id, cx);
  assert.equal(v.error, null);
  v.session.close?.();
});

test('17H6: a line that speaks of something else is not taken away with a file', async () => {
  const pane = await shellAndFile();
  const { v, cx } = pane;
  const c = v.composer;
  v.errorWhile('Something that still holds', () => true);
  c.detach(c.files[0].id, cx);
  assert.equal(v.error, 'Something that still holds');
  v.session.close?.();
});

// -- 17H7 -----------------------------------------------------------------------------------------

const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};
const TAKEN =
  'Not sent: what Claude asked was answered or taken back while the paste was being read. Your words are still in the box.';
const ARRIVED =
  'Not sent: what Claude asks above arrived after you pressed Enter, while the paste was being read. Your words are still in the box.';
const ERROR = 'TypeError: x is undefined';
const WORDS = `no, fix this first: ${ERROR}`;

const permission = () =>
  JSON.parse(
    fs
      .readFileSync(
        new URL('../fixtures/permission.jsonl', import.meta.url),
        'utf8'
      )
      .split('\n')
      .find(line => line.startsWith('{"s":86,'))
  ).d;

// A pane on a Mac whose clipboard script answers when the test lets it (as
// r16-paste.test.mjs has it), at rest, with no card.
async function onMac(t, ops = {}) {
  const side = farSide({
    ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true }, ...ops },
  });
  const base = globalThis.__exec;
  const runs = [];
  let keyed = 0; // pastes keyed, and the scripts asked for them (`asked`)
  let scripts = 0;
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-h17-box-`);
  globalThis.__exec = (cmd, args, options) =>
    cmd === 'osascript'
      ? new Promise((resolve, reject) => ((scripts += 1), runs.push({ args, resolve, reject })))
      : base(cmd, args, options);
  const { v, cx } = await realPane();
  t.after(() => {
    v.session.close();
    rmSync(globalThis.__appHome, { recursive: true, force: true });
    globalThis.__appHome = undefined;
    globalThis.__window = undefined;
    globalThis.__exec = base;
  });
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  cx.read_from_clipboard = () => cx.clipboard;
  const key = keysOn('box', 'macos').find(k => k.keystroke === 'cmd-v');
  let cards = 0;
  const mac = {
    v,
    cx,
    c,
    side,
    // Every paste keyed so far has asked its script. A read makes a real folder first
    // (`fs.mkdir`), so the script of a paste keyed behind another is asked some real
    // time after the first is over, and after its own deadline too where the test let
    // thirteen seconds pass at once: left in `runs`, it was answered in place of a
    // later paste's, whose read then got '' (the walk failed about once in a hundred
    // seeds, on another seed each run).
    async asked() {
      for (let i = 0; i < 5000 && scripts < keyed; i += 1) await turns();
      assert.equal(scripts, keyed, 'every paste asked its script');
    },
    async paste(text) {
      keyed += 1;
      cx.clipboard = text;
      key.run(v, cx);
      await turns();
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      assert.ok(c.pasting, 'a paste is under way');
    },
    // The script answers (`out`: what it prints; an Error: it fails): the paste lands.
    async lands(out = '') {
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      const run = runs.shift();
      if (out instanceof Error) run.reject(out);
      else run.resolve({ code: 0, stdout: out, stderr: '' });
      await turns();
      // (While another paste is still being read, an Enter that waits has not ended.)
      if (!c.pasting) await cx.settle();
    },
    // Time passes, the script still silent.
    async passes(ms) {
      cx.elapse(ms);
      await turns();
    },
    // The box's text set by the person (all selected and typed over), the cursor at its end.
    put(text) {
      c.setValue(text);
      c.setRange({ start: text.length, end: text.length });
      c.changed(cx, { person: true });
    },
    runs,
    type(text) {
      for (const ch of text) keys(c, ch);
    },
    async enter() {
      keys(c, '\n');
      c.input.say('submit', {});
      await turns();
      letGo(v, cx, 'enter');
    },
    // A permission card arrives; answers its id.
    arrives() {
      const d = permission();
      d.request_id = `card-${(cards += 1)}`;
      d.request.tool_use_id = `tu-${cards}`;
      logged(v, cx, 'c', d);
      v.render(cx);
      return d.request_id;
    },
    takenBack: id =>
      logged(v, cx, 'c', { type: 'control_cancel_request', request_id: id }),
    elsewhere: id =>
      logged(v, cx, 'u', {
        type: 'control_response',
        response: {
          subtype: 'success',
          request_id: id,
          response: { behavior: 'allow' },
        },
      }),
    first: () => v.session.state.asks[0]?.id ?? null,
    answers: () =>
      side.asked
        .filter(a => a.op === 'respond')
        .map(a => [a.request_id, a.response]),
    went: () =>
      side.asked
        .filter(a => a.op === 'user' || a.op === 'bash')
        .map(a => a.text ?? `!${a.command}`),
  };
  return mac;
}

// A card stands and has for a while; under it "no, fix this first: ⌘V ⏎": Enter pressed
// while the clipboard is still being read. Answers the card's id.
async function pressedUnder(mac, words = 'no, fix this first: ') {
  const id = mac.arrives();
  mac.cx.elapse(3000);
  mac.type(words);
  await mac.paste(ERROR);
  await mac.enter();
  assert.deepEqual(mac.answers(), []);
  assert.deepEqual(mac.went(), [], 'Enter waits for the paste');
  return id;
}

const WAYS = {
  'is taken back': (mac, id) => mac.takenBack(id),
  'is answered in another pane': (mac, id) => mac.elsewhere(id),
};

for (const [how, goes] of Object.entries(WAYS)) {
  test(`17H7: the card of the Enter ${how} during the paste's wait, none behind: the words are no message to Claude, they stay with a line`, async t => {
    const mac = await onMac(t);
    const { v, c } = mac;
    const id = await pressedUnder(mac);
    goes(mac, id);
    assert.equal(mac.first(), null);
    await mac.lands();
    assert.deepEqual(mac.went(), [], 'nothing went to Claude');
    assert.deepEqual(mac.answers(), []);
    assert.equal(
      c.text(),
      WORDS,
      'the words are in the box, the paste landed in them'
    );
    assert.equal(v.error, TAKEN);
  });

  test(`17H7: the card of the Enter ${how} during the wait, another stood behind it: that one is not answered, and the line does not say it arrived after the Enter`, async t => {
    const mac = await onMac(t);
    const { v, c } = mac;
    const id = mac.arrives();
    const behind = mac.arrives();
    mac.cx.elapse(3000);
    mac.type('no, fix this first: ');
    await mac.paste(ERROR);
    await mac.enter();
    goes(mac, id);
    assert.equal(mac.first(), behind);
    await mac.lands();
    assert.deepEqual(mac.answers(), [], 'the card behind got no answer');
    assert.deepEqual(mac.went(), []);
    assert.equal(mac.first(), behind, 'it waits');
    assert.equal(c.text(), WORDS);
    assert.equal(v.error, TAKEN);
    assert.equal(v.asks.words.size, 0, 'the card holds none of the words');
  });
}

test('17H7: the card of the Enter goes and another arrives in the wait: the same, the Enter was for the first', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  const id = await pressedUnder(mac);
  mac.takenBack(id);
  const late = mac.arrives();
  await mac.lands();
  assert.deepEqual(mac.answers(), []);
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.first(), late);
  assert.equal(c.text(), WORDS);
  assert.equal(v.error, TAKEN);
});

test('17H7: "arrived after you pressed Enter" is said only where no card stood at the Enter', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  mac.type('fix this error: ');
  await mac.paste(ERROR);
  await mac.enter();
  const id = mac.arrives();
  await mac.lands();
  assert.deepEqual(mac.answers(), []);
  assert.equal(mac.first(), id);
  assert.equal(c.text(), `fix this error: ${ERROR}`);
  assert.equal(v.error, ARRIVED);
});

test('17H7: the line goes when the box changes, and his next Enter sends the words as a message', async t => {
  const mac = await onMac(t);
  const { v, cx, c } = mac;
  const id = await pressedUnder(mac);
  mac.takenBack(id);
  await mac.lands();
  assert.equal(v.error, TAKEN);
  mac.type('!');
  assert.equal(v.error, null);
  await mac.enter();
  await cx.settle();
  assert.deepEqual(mac.went(), [`${WORDS}!`]);
  assert.equal(c.text(), '');
});

test('17H7: the line goes with the card that stands first now, and his next Enter under that card answers it with the words', async t => {
  const mac = await onMac(t);
  const { v, cx, c } = mac;
  const id = mac.arrives();
  const behind = mac.arrives();
  cx.elapse(3000);
  mac.type('no, fix this first: ');
  await mac.paste(ERROR);
  await mac.enter();
  mac.takenBack(id);
  await mac.lands();
  assert.equal(v.error, TAKEN);
  await mac.enter();
  await cx.settle();
  const [[to, answer], ...more] = mac.answers();
  assert.equal(to, behind);
  assert.equal(answer.behavior, 'deny');
  assert.ok(answer.message.endsWith(WORDS), answer.message);
  assert.deepEqual(more, []);
  assert.equal(c.text(), '');
  assert.equal(v.error, null);
});

test('17H7: the card behind is taken back too: the line about the first goes with it, the words stay', async t => {
  const mac = await onMac(t);
  const { v, cx, c } = mac;
  const id = mac.arrives();
  const behind = mac.arrives();
  cx.elapse(3000);
  mac.type('no, fix this first: ');
  await mac.paste(ERROR);
  await mac.enter();
  mac.takenBack(id);
  await mac.lands();
  assert.equal(v.error, TAKEN);
  mac.takenBack(behind);
  assert.equal(v.error, null);
  assert.equal(c.text(), WORDS);
});

test('17H7: a card that stood at the Enter and still stands is answered, as before', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  const id = await pressedUnder(mac);
  await mac.lands();
  const [[to, answer], ...more] = mac.answers();
  assert.equal(to, id);
  assert.ok(answer.message.endsWith(WORDS), answer.message);
  assert.deepEqual(more, []);
  assert.equal(c.text(), '');
  assert.equal(v.error, null);
});

test('17H7: a "!" line pressed under a card that goes in the wait still runs: it was never the card\'s', async t => {
  const mac = await onMac(t);
  const { v } = mac;
  const id = await pressedUnder(mac, '!echo ');
  mac.takenBack(id);
  await mac.lands();
  assert.deepEqual(mac.went(), [`!echo ${ERROR}`]);
  assert.deepEqual(mac.answers(), []);
  assert.notEqual(v.error, TAKEN);
});

// -- 17R1 -----------------------------------------------------------------------------------------
// An Enter pressed while a paste is being read waited for it, then read the box anew and
// sent or ran whatever it held by then. A read the app dropped ends at its 12 s
// deadline: the Enter fired on a "!rm -rf bui" he was typing, on other words, on the
// paste alone in a box he had emptied, on his words without the picture. An Enter is
// for the box of the moment it was pressed, plus the paste; else nothing goes.

const STILL_READ = 'Not sent: the paste is still being read. Press Enter again once it is in the box.';
const WAS_READ = 'Not sent: the paste was still being read. Press Enter again.';
// (18W2: "to go on without it": the next Enter runs a shell line or a "/" line, and sends words.)
const NOT_READ = 'Not sent: the paste could not be read. Press Enter again to go on without it.';
const NOT_PASTED = 'Not pasted: the clipboard could not be read. Paste again.';
const HANGS = 13000; // past the deadline of a read the app dropped (12 s)
const bash = mac => mac.side.asked.filter(a => a.op === 'bash').map(a => a.command);

// "fix this error: ⌘V ⏎" with no card: the words, the paste keyed, Enter while it is read.
async function pressedOn(mac, words = 'fix this error: ', clipboard = ERROR) {
  mac.type(words);
  await mac.paste(clipboard);
  await mac.enter();
  assert.deepEqual(mac.went(), [], 'Enter waits for the paste');
}

// What he does while the Enter waits: [what, the keys, the box after them].
const MEANWHILE = [
  ['makes the box a shell line', mac => (mac.put(''), mac.type('!rm -rf bui')), '!rm -rf bui'],
  ['types on', mac => mac.type(' and more words he has not sent'), null],
  ['empties the box', mac => mac.put(''), ''],
];

for (const [what, does] of MEANWHILE) {
  test(`17R1: the read hangs and he ${what}: when the read ends nothing is sent and nothing runs`, async t => {
    const mac = await onMac(t);
    await pressedOn(mac);
    does(mac);
    for (const ms of [1000, 400, 200, 3000, 4000, 3000, 2000, 7000]) {
      await mac.passes(ms);
      assert.deepEqual(mac.went(), [], `nothing went (${ms} ms more)`);
    }
    assert.equal(mac.c.pasting, null, 'the read is over');
    assert.deepEqual(bash(mac), []);
    assert.deepEqual(mac.answers(), []);
  });

  test(`17R1: the read answers at once, and he ${what} before it does: nothing is sent, and a line says so`, async t => {
    const mac = await onMac(t);
    await pressedOn(mac);
    does(mac);
    await mac.lands();
    assert.deepEqual(mac.went(), []);
    assert.deepEqual(bash(mac), []);
    assert.equal(mac.v.error, WAS_READ);
  });
}

test('17R1: a card stood at the press, the read hangs, he types a "!" line meanwhile: it does not run, the card is not answered', async t => {
  const mac = await onMac(t);
  mac.arrives();
  mac.cx.elapse(3000);
  await pressedOn(mac, 'no, like this: ', '');
  mac.put('');
  mac.type('!git status');
  await mac.passes(HANGS);
  assert.deepEqual(bash(mac), []);
  assert.deepEqual(mac.went(), []);
  assert.deepEqual(mac.answers(), []);
  assert.equal(mac.c.text(), '!git status');
});

test('17R1: the Enter gives up after a second and a half and says so; the paste that lands later is in the box, and the next Enter sends it', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  await pressedOn(mac);
  await mac.passes(1300);
  assert.equal(v.error, null, 'it still waits');
  await mac.passes(200);
  assert.equal(v.error, STILL_READ);
  assert.equal(c.text(), 'fix this error: ', 'the box is as it was');
  await mac.passes(400);
  await mac.lands();
  assert.deepEqual(mac.went(), [], 'the Enter he gave up on does not fire');
  assert.equal(c.text(), WORDS17R);
  assert.equal(v.error, null, 'the line goes when the box changes');
  await mac.enter();
  await mac.cx.settle();
  assert.deepEqual(mac.went(), [WORDS17R]);
});

test('17R1: a picture whose read fails: the words do not go without it, and the line says so', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  await pressedOn(mac, 'look at this picture: ', '');
  await mac.lands(new Error('osascript: not allowed'));
  assert.deepEqual(mac.went(), []);
  assert.equal(c.text(), 'look at this picture: ');
  assert.equal(v.error, NOT_READ);
  assert.equal(c.error, NOT_PASTED);
  // Enter again, as the line says: without it.
  await mac.enter();
  await mac.cx.settle();
  assert.deepEqual(mac.went(), ['look at this picture:']);
  assert.equal(v.error, null);
});

test('17R1: a picture whose read the app dropped: "still being read" after a second and a half, "could not be read" when the read ends; nothing is sent', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  await pressedOn(mac, 'look at this picture: ', '');
  await mac.passes(1600);
  assert.equal(v.error, STILL_READ);
  await mac.passes(HANGS);
  assert.equal(c.pasting, null);
  assert.deepEqual(mac.went(), []);
  assert.equal(c.text(), 'look at this picture: ');
  assert.equal(v.error, NOT_READ);
  assert.equal(c.error, NOT_PASTED);
});

test('17R1: a clipboard that holds nothing: the same, nothing is sent', async t => {
  const mac = await onMac(t);
  await pressedOn(mac, 'look at this: ', '');
  await mac.lands('');
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.v.error, NOT_READ);
});

const WORDS17R = `fix this error: ${ERROR}`;

for (const ms of [0, 50, 1300])
  test(`17R1: the ordinary case: ⌘V, Enter at once, the read lands after ${ms} ms: sent once, with the paste`, async t => {
    const mac = await onMac(t);
    await pressedOn(mac);
    if (ms) await mac.passes(ms);
    await mac.lands();
    assert.deepEqual(mac.went(), [WORDS17R]);
    assert.equal(mac.c.text(), '');
    assert.equal(mac.v.error, null);
  });

test('17R1: the ordinary case with a copied file: sent once, the file with it', async t => {
  const mac = await onMac(t);
  const { c } = mac;
  await pressedOn(mac, 'look at ', 'notes.txt');
  await mac.passes(50);
  await mac.lands('file\t/Users/x/notes.txt\n');
  await mac.cx.settle();
  const sent = mac.side.asked.filter(a => a.op === 'user');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'look at');
  assert.equal(c.files.length, 0, 'the file went with it');
});

test('17R1: Enter twice on one wait: sent once', async t => {
  const mac = await onMac(t);
  await pressedOn(mac);
  await mac.enter();
  await mac.lands();
  assert.deepEqual(mac.went(), [WORDS17R]);
  assert.equal(mac.v.error, null, 'and no line over the emptied box');
});

test('17R1: a second paste keyed after the Enter is no part of what he pressed Enter on: nothing is sent', async t => {
  const mac = await onMac(t);
  await pressedOn(mac);
  await mac.paste(' and a second paste');
  await mac.lands();
  await mac.lands();
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.v.error, WAS_READ);
  assert.equal(mac.c.text(), `${WORDS17R} and a second paste`);
});

test('17R1: a file taken off during the wait: nothing is sent', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.attach('/w/a.txt', cx);
  await pressedOn(mac);
  c.detach(c.files[0].id, cx);
  await mac.lands();
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.v.error, WAS_READ);
});

test('17R1: Enter on a shell line, the paste lands before its "!": words now, and they are not sent', async t => {
  const mac = await onMac(t);
  const { c } = mac;
  await mac.paste(ERROR);
  mac.type('!');
  assert.equal(c.bang, true);
  mac.type('ls');
  await mac.enter();
  await mac.lands();
  assert.equal(c.bang, false, 'the paste made words of the line');
  assert.deepEqual(mac.went(), []);
  assert.deepEqual(bash(mac), []);
  assert.equal(mac.v.error, WAS_READ);
});

test('17R1: the line goes at his next Enter, whatever that Enter does', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  await pressedOn(mac);
  mac.type(' more');
  await mac.lands();
  assert.equal(v.error, WAS_READ);
  // (Earlier prompts are looked through: Enter there picks one, and sends nothing.)
  c.openSearch(mac.cx);
  await c.submit(mac.cx, { person: true });
  assert.notEqual(v.error, WAS_READ);
  assert.deepEqual(mac.went(), []);
});

// A walk: boxes, pastes, what he does while the Enter waits, cards, and reads that take
// 0 to 13 s, fail, or bring a file. Whatever goes is the box of the press plus the
// paste, once; where he changed the box meanwhile, the read took longer than the Enter
// waits, or the paste brought nothing, nothing goes at all.
const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

// (More of them: H17_SEEDS=40 tools/test.sh node test/h17-box.test.mjs)
const SEEDS = Array.from({ length: Number(process.env.H17_SEEDS) || 6 }, (_, i) => i + 1);

for (const seed of SEEDS)
  test(`17R1: a walk (seed ${seed}): nothing is sent or run but the box of the press plus the paste`, async t => {
    const mac = await onMac(t);
    const { c, cx, side } = mac;
    const rand = rng(seed);
    const pick = list => list[Math.floor(rand() * list.length)];
    let sends = 0;
    const quiet = [];
    for (let round = 0; round < 40; round += 1) {
      // The box before the paste, and a card or none.
      const before = pick(['fix this: ', '', '!echo ', 'two\nlines ', ' /clear is not what I mean ']);
      mac.put(before);
      const card = rand() < 0.3 ? mac.arrives() : null;
      if (card) cx.elapse(3000);
      const brings = pick(['text', 'text', 'text', 'file', 'nothing', 'fails']);
      const clip = brings === 'text' ? `P${round}` : brings === 'file' ? 'name.txt' : '';
      await mac.paste(clip);
      const more = rand() < 0.3 ? ' x' : '';
      mac.type(more);
      const shell = c.bang;
      const had = side.asked.length;
      await mac.enter();
      // What he does meanwhile; `dirty`: it changed the box, or the cards.
      const act = pick(['none', 'none', 'none', 'types', 'empties', 'shell', 'again', 'paste', 'card', 'gone']);
      const pressed = c.text();
      if (act === 'types') mac.type('z');
      if (act === 'empties') mac.put('');
      if (act === 'shell') (mac.put(''), mac.type('!rm -rf bui'));
      if (act === 'again') await mac.enter();
      if (act === 'paste') await mac.paste('Q');
      if (act === 'card') mac.arrives();
      if (act === 'gone' && card) mac.takenBack(card);
      const dirty = c.text() !== pressed || act === 'paste';
      // The read: when it answers, and with what.
      const after = pick([0, 0, 50, 400, 1300, 1600, 5000, HANGS]);
      if (after) await mac.passes(after);
      if (after < HANGS) {
        const out = brings === 'fails' ? new Error('no') : brings === 'file' ? `file\t/w/f${round}.txt\n` : '';
        await mac.lands(out);
      }
      // (Every read ends, answered or at its deadline.)
      for (let i = 0; i < 4 && c.pasting; i += 1) {
        if (mac.runs.length) await mac.lands('');
        else await mac.passes(HANGS);
      }
      assert.equal(c.pasting, null);
      await mac.asked();
      mac.runs.splice(0);
      await cx.settle();
      await turns();
      const went = side.asked.slice(had).filter(a => ['user', 'bash', 'respond'].includes(a.op));
      // What may go: the box of the press with the paste where the cursor was, once.
      const text = (brings === 'text' ? `${before}${clip}${more}` : `${before}${more}`).trimEnd();
      const file = brings === 'file';
      const soon = after + 120 <= 1500; // (the Enter's key is let go 120 ms after it went down)
      // Words are a card's (commands.js `cardTakes`): the Enter is for the card that stood
      // at the press, and for none that came since (16R3, 17H7). A "!" line and a box of
      // files alone never were a card's: they go as they would with no card; but a "!"
      // line with a file under a card is neither a command nor an answer, and stays.
      const words = Boolean(text.trim()) && !text.startsWith('/') && !shell;
      const came = act === 'card' && !card;
      const went17H7 = act === 'gone' && Boolean(card);
      const stands = (Boolean(card) && act !== 'gone') || act === 'card';
      const may =
        !dirty &&
        soon &&
        (brings === 'text' || file) &&
        text !== '!' &&
        !(words && (came || went17H7)) &&
        !(shell && file && stands);
      const told = `seed ${seed} round ${round}: ${JSON.stringify({ before, brings, more, act, after, card: Boolean(card) })} → ${JSON.stringify(went.map(a => [a.op, a.text ?? a.command ?? a.response?.message]))}`;
      if (!may) assert.equal(went.length, 0, told);
      assert.ok(went.length <= 1, told);
      for (const a of went) {
        // (A "!" line runs; with a file it is words for Claude, as Enter on it always was.)
        if (a.op === 'bash') assert.deepEqual([`!${a.command}`, shell && !file], [text, true], told);
        else if (a.op === 'user') assert.deepEqual([a.text, !(words && stands) && (!shell || file)], [text, true], told);
        else assert.ok(words && stands && String(a.response.message).endsWith(text.trim()), told);
      }
      sends += went.length;
      if (may && !went.length) quiet.push(told);
      // The round is over: the cards went, the box is empty.
      for (const ask of [...mac.v.session.state.asks]) mac.takenBack(ask.id);
      for (const f of [...c.files]) c.detach(f.id, cx);
      mac.put('');
      await cx.settle();
    }
    // (The walk does send: a rule that sent nothing at all would pass the lines above.
    // Where it might have and did not: an empty box and nothing to say of it.)
    assert.ok(sends >= 1, `seed ${seed}: ${sends} sends`);
    assert.deepEqual(quiet, [], quiet.join('\n'));
  });

// -- 17R7 -----------------------------------------------------------------------------------------
// A paste keyed into the empty box, and words come home before it lands (a card's words
// whose answer did not get through): the paste landed at the end of their last line,
// "no: use printf!rm -rf build".

test('17R7: lines put above an empty text that a paste is on its way into end in a line break: the paste lands on a line of its own', () => {
  const marks = new BoxMarks('');
  const mark = marks.lands({ start: 0, end: 0 });
  const e = marks.above([{ uuid: 'u-1', text: 'no: use printf' }]);
  assert.equal(e.ins, 'no: use printf\n');
  assert.equal(marks.text, 'no: use printf\n');
  assert.deepEqual(mark, { start: 15, end: 15 }, 'the paste goes in behind the line break');
  assert.deepEqual(marks.copies, [{ uuid: 'u-1', at: 0, end: 14 }], 'the copy is its own lines');
  // With no paste on its way an empty text gets the lines and nothing else, as before.
  const plain = new BoxMarks('');
  assert.equal(plain.above([{ uuid: 'u-1', text: 'no: use printf' }]).ins, 'no: use printf');
  // …and a text that holds something had its line break already.
  const held = new BoxMarks('draft');
  held.lands({ start: 5, end: 5 });
  assert.equal(held.above([{ uuid: 'u-1', text: 'no' }]).ins, 'no\n');
});

test("17R7: the box: a card's words come home while a paste keyed into the empty box is being read: two lines, words, and nothing runs", async t => {
  let answer = null;
  const mac = await onMac(t, { respond: () => new Promise(resolve => (answer = resolve)) });
  const { c, cx } = mac;
  const card = mac.arrives();
  cx.elapse(3000);
  mac.type('no: use printf');
  await mac.enter();
  await turns();
  assert.equal(c.text(), '', 'the card took the words');
  await mac.paste('!rm -rf build');
  // The answer does not get through, and the card is gone: the words are the box's again.
  mac.takenBack(card);
  answer({ ok: false, error: 'the socket closed' });
  await turns();
  assert.equal(c.text(), 'no: use printf\n');
  await mac.lands();
  assert.equal(c.text(), 'no: use printf\n!rm -rf build');
  assert.equal(c.bang, false);
  cx.elapse(3000);
  await mac.enter();
  await turns();
  await cx.settle();
  assert.deepEqual(mac.went(), ['no: use printf\n!rm -rf build']);
  assert.deepEqual(bash(mac), []);
});
