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
async function onMac(t) {
  const side = farSide({
    ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } },
  });
  const base = globalThis.__exec;
  const runs = [];
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-h17-box-`);
  globalThis.__exec = (cmd, args, options) =>
    cmd === 'osascript'
      ? new Promise((resolve, reject) => runs.push({ args, resolve, reject }))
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
    async paste(text) {
      cx.clipboard = text;
      key.run(v, cx);
      await turns();
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      assert.ok(c.pasting, 'a paste is under way');
    },
    async lands() {
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      runs.shift().resolve({ code: 0, stdout: '', stderr: '' });
      await turns();
      await cx.settle();
    },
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
