// tools/test.sh node test/r16-paste.test.mjs
// 16R3: on a Mac a paste waits for a script that reads the clipboard, and an Enter
// pressed meanwhile waits for the paste (keys7-paste). What the Enter does was asked
// only after that wait: a card that arrived in it was answered by an Enter pressed
// before the card existed (a permission card got "no" with his words). No card is
// answered that he did not answer: the Enter is of the moment it was pressed. Where
// another card stands first after the wait than did before it (or one where none did),
// the words stay in the box with a line, which goes with that card or with the next
// change of the box. A card that stood before and still stands is answered as before.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs, { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, letGo, logged, realPane } from './stubs/pane.mjs';

await import('../mod/main.js');
const { keysOn } = await import('../mod/commands.js');

holdClock();

const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};
const LINE =
  'Not sent: what Claude asks above arrived after you pressed Enter, while the paste was being read. Your words are still in the box.';
const ERROR = 'TypeError: x is undefined';
const WORDS = `fix this error: ${ERROR}`;

// A request as a recording has it, under a name of its own.
const recorded = (file, s) =>
  JSON.parse(
    fs
      .readFileSync(new URL(`../fixtures/${file}`, import.meta.url), 'utf8')
      .split('\n')
      .find(line => line.startsWith(`{"s":${s},`))
  ).d;
const CARDS = {
  'a permission card': () => recorded('permission.jsonl', 86),
  'a question': () => recorded('question.jsonl', 117),
  "a server's form": () => recorded('elicitation.jsonl', 6),
  "a server's link to open": () => ({
    type: 'control_request',
    request: {
      subtype: 'elicitation',
      mcp_server_name: 'jira',
      message: 'Sign in to Jira to continue',
      mode: 'url',
      url: 'https://example.com/auth',
    },
  }),
};

// A pane on a Mac whose clipboard script answers when the test lets it (as
// keys7-paste.test.mjs has it), at rest, with no card.
async function onMac(t, far = {}) {
  const side = farSide(far);
  const base = globalThis.__exec;
  const runs = [];
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-r16-paste-`);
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
    runs,
    // Cmd+V with this in the clipboard: the script is started and has not answered.
    async paste(text) {
      cx.clipboard = text;
      key.run(v, cx);
      await turns();
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      assert.ok(c.pasting, 'a paste is under way');
    },
    // The script answers: the paste lands.
    async lands() {
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      runs.shift().resolve({ code: 0, stdout: '', stderr: '' });
      await turns();
      await cx.settle();
    },
    type(text) {
      for (const ch of text) {
        c.input.replace(ch);
        c.input.say('change', {});
      }
    },
    // The box's own Enter: its line break at the cursor, then "submit". Let go after.
    async enter() {
      c.input.replace('\n');
      c.input.say('change', {});
      c.input.say('submit', {});
      await turns();
      letGo(v, cx, 'enter');
    },
    // A card arrives; answers its id.
    arrives(kind) {
      const d = CARDS[kind]();
      d.request_id = `card-${(cards += 1)}`;
      if (d.request.tool_use_id) d.request.tool_use_id = `tu-${cards}`;
      logged(v, cx, 'c', d);
      v.render(cx);
      return d.request_id;
    },
    // Another pane of the conversation answered it.
    elsewhere(id) {
      logged(v, cx, 'u', {
        type: 'control_response',
        response: {
          subtype: 'success',
          request_id: id,
          response: { behavior: 'allow' },
        },
      });
    },
    first: () => v.session.state.asks[0]?.id ?? null,
    answers: () =>
      side.asked.filter(a => a.op === 'respond').map(a => [a.request_id, a.response]),
    went: () =>
      side.asked
        .filter(a => a.op === 'user' || a.op === 'bash')
        .map(a => a.text ?? `!${a.command}`),
  };
  return mac;
}

// "fix this error: ⌘V ⏎": the words typed, the paste keyed, Enter pressed while the
// clipboard is still being read.
async function pressed(mac, words = 'fix this error: ') {
  mac.type(words);
  await mac.paste(ERROR);
  await mac.enter();
  assert.deepEqual(mac.answers(), []);
  assert.deepEqual(mac.went(), [], 'Enter waits for the paste');
}

for (const kind of Object.keys(CARDS))
  test(`16R3: ${kind} that arrives while Enter waits for its paste is not answered by that Enter`, async t => {
    const mac = await onMac(t);
    const { v, c } = mac;
    await pressed(mac);
    const id = mac.arrives(kind);
    await mac.lands();
    assert.deepEqual(
      mac.answers(),
      [],
      'the card he has not seen got no answer'
    );
    assert.deepEqual(mac.went(), [], 'and nothing went to Claude behind it');
    assert.equal(mac.first(), id, 'it waits');
    assert.equal(
      c.text(),
      WORDS,
      'the words are in the box, the paste landed in them'
    );
    assert.equal(v.error, LINE);
    assert.equal(v.asks.words.size, 0, 'the card holds none of them');
  });

test('16R3: the line goes with the card it spoke of, and the words stay', async t => {
  const mac = await onMac(t);
  const { v, cx, c } = mac;
  await pressed(mac);
  const id = mac.arrives('a permission card');
  await mac.lands();
  assert.equal(v.error, LINE);
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: id });
  assert.equal(v.error, null);
  assert.equal(c.text(), WORDS);
});

test('16R3: the line goes when the box changes', async t => {
  const mac = await onMac(t);
  const { v } = mac;
  await pressed(mac);
  mac.arrives('a permission card');
  await mac.lands();
  assert.equal(v.error, LINE);
  mac.type('!');
  assert.equal(v.error, null);
});

test('16R3: his next Enter, with the card on screen, answers it with the words', async t => {
  const mac = await onMac(t);
  const { v, cx, c } = mac;
  await pressed(mac);
  const id = mac.arrives('a permission card');
  await mac.lands();
  cx.elapse(3000);
  await mac.enter();
  await cx.settle();
  const [[to, answer], ...more] = mac.answers();
  assert.equal(to, id);
  assert.equal(answer.behavior, 'deny');
  assert.ok(answer.message.endsWith(WORDS), answer.message);
  assert.deepEqual(more, []);
  assert.equal(c.text(), '');
  assert.equal(v.error, null);
});

test('16R3: a card that stood before the Enter and still stands after the paste is answered, as before', async t => {
  const mac = await onMac(t);
  const { cx, c } = mac;
  const id = mac.arrives('a permission card');
  cx.elapse(3000);
  await pressed(mac);
  // (A second card comes behind it meanwhile: the first is still the one he answered.)
  const behind = mac.arrives('a permission card');
  await mac.lands();
  const [[to, answer], ...more] = mac.answers();
  assert.equal(to, id);
  assert.equal(answer.behavior, 'deny');
  assert.ok(answer.message.endsWith(WORDS), answer.message);
  assert.deepEqual(more, [], 'the card behind it got none');
  assert.equal(mac.first(), behind);
  assert.equal(c.text(), '');
});

test('16R3: the card he answered went meanwhile and another stands first: that one is not answered', async t => {
  const mac = await onMac(t);
  const { v, cx, c } = mac;
  const id = mac.arrives('a permission card');
  cx.elapse(3000);
  await pressed(mac);
  mac.elsewhere(id);
  const next = mac.arrives('a permission card');
  await mac.lands();
  assert.deepEqual(mac.answers(), []);
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.first(), next);
  assert.equal(c.text(), WORDS);
  // (17H7: the Enter was for the card that went, and the line says that.)
  assert.equal(
    v.error,
    'Not sent: what Claude asked was answered or taken back while the paste was being read. Your words are still in the box.'
  );
});

test('16R3: the send button and Ctrl+Enter wait for the paste too, and answer no card that came in the wait', async t => {
  const mac = await onMac(t);
  const { v, cx, c } = mac;
  mac.type('fix this error: ');
  await mac.paste(ERROR);
  const going = c.submit(cx, { person: true });
  await turns();
  const id = mac.arrives('a permission card');
  await mac.lands();
  assert.equal(await going, null);
  assert.deepEqual(mac.answers(), []);
  assert.equal(mac.first(), id);
  assert.equal(c.text(), WORDS);
  assert.equal(v.error, LINE);
});

test('16R3: a shell line is no answer to a card: it runs under the one that came, as it does under any', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  mac.type('!echo ');
  assert.equal(c.mode, 'bash');
  await mac.paste('one');
  await mac.enter();
  const id = mac.arrives('a permission card');
  await mac.lands();
  assert.deepEqual(mac.went(), ['!echo one']);
  assert.deepEqual(mac.answers(), []);
  assert.equal(mac.first(), id, 'the card waits on');
  assert.equal(v.error, null);
});

test('16R3: no card before and none after: the message goes with its paste, as before', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  await pressed(mac);
  await mac.lands();
  assert.deepEqual(mac.went(), [WORDS]);
  assert.equal(c.text(), '');
  assert.equal(v.error, null);
});

test('16R3: an Enter that waited for no paste answers the card that stands, as before', async t => {
  const mac = await onMac(t);
  const { cx, c } = mac;
  const id = mac.arrives('a permission card');
  cx.elapse(3000);
  mac.type('not this one');
  await mac.enter();
  await cx.settle();
  assert.deepEqual(
    mac.answers().map(([to, a]) => [to, a.behavior]),
    [[id, 'deny']]
  );
  assert.equal(c.text(), '');
});
