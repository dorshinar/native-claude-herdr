// tools/test.sh node test/box18-box.test.mjs
// The box, pass 18. The rule of 17R1: what a key acts on is the box as it was when the
// key was pressed, plus a paste that was already on its way then, once it has been read;
// never what the box holds later, and never silently less than what he saw himself
// send. The box's Enter had the rule. Beside it:
// 18H2: an empty box, a paste whose read takes over a second and a half, Enter: the
//   Enter gave up and said nothing; the paste landed and sat there unsent.
// 18H3: a copied file that was attached already changes nothing in the box: the Enter
//   that waited for it said "the paste could not be read".
// 18W2: "…Press Enter again to send without it" stood over a shell line and a "/"
//   line, which the next Enter runs.
// 18R2: a command that sends the box's words (`send`, `sendnow`) waited the read out
//   with no bound and then sent whatever the box held.
// 18R3: a card's "no" took the box's words while a paste into them was being read: the
//   words went without it, and the paste landed alone in the emptied box.
// 18S1: a paste read after the Enter made a "/" line of a box that showed none, and the
//   Enter carried it out: "/mode bypass" from a clipboard he had not seen.
// And Ctrl+Enter over an empty box with a paste on its way did nothing with the paste;
// two keys that waited for one paste were both asked before either acted.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs, { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, letGo, logged, realPane, released } from './stubs/pane.mjs';
import { click, given } from './stubs/tree.mjs';

await import('../mod/main.js');
const { cardTakes, keysOn, runScripted } = await import('../mod/commands.js');
const { choicesOf } = await import('../mod/askwords.js');

holdClock();

const STILL_READ =
  'Not sent: the paste is still being read. Press Enter again once it is in the box.';
const WAS_READ = 'Not sent: the paste was still being read. Press Enter again.';
const NOT_READ =
  'Not sent: the paste could not be read. Press Enter again to go on without it.';
const NOT_PASTED = 'Not pasted: the clipboard could not be read. Paste again.';
const PASTE_READ =
  'Not answered: the paste is still being read. Answer again once it is in the box.';
const ONLY_ENTER =
  'Not sent: press Enter in the pane for a command or a shell line';
const HANGS = 13000; // past the deadline of a read the app dropped (12 s)
const ERROR = 'TypeError: x is undefined';
const NOTES = '/Users/x/notes.txt';
const copied = (...paths) => paths.map(path => `file\t${path}\n`).join('');

const keys = (c, text) => {
  c.input.replace(text);
  c.input.say('change', {});
};
const turns = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
};
const line = (fixture, s) =>
  JSON.parse(
    fs
      .readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), 'utf8')
      .split('\n')
      .find(l => l.startsWith(`{"s":${s},`))
  ).d;

// A pane on a Mac whose clipboard script answers when the test lets it (as
// h17-box.test.mjs has it). `fixture`, `until`: a recording to stand in, at its card;
// `request`: what the test adds to that card's request.
async function onMac(
  t,
  { fixture = null, until = Infinity, request = null } = {}
) {
  const side = farSide({
    ops: { respond: { ok: true }, user: { ok: true }, bash: { ok: true } },
  });
  const far = globalThis.__exec;
  const runs = [];
  const home = mkdtempSync(`${tmpdir()}/mc-box18-`);
  globalThis.__window = { platform: 'macos', active: true };
  globalThis.__appHome = home;
  globalThis.__exec = (cmd, args, options) =>
    cmd === 'osascript'
      ? new Promise((resolve, reject) => runs.push({ args, resolve, reject }))
      : far(cmd, args, options);
  const { v, cx } = await realPane(fixture ? { fixture, until } : {});
  // (A test of the table makes many panes: each has its own home, and the last one's
  // stand-ins are the ones in place until the test is over.)
  t.after(() => {
    v.session.close();
    rmSync(home, { recursive: true, force: true });
    globalThis.__appHome = undefined;
    globalThis.__window = undefined;
    globalThis.__exec = far;
  });
  if (request) Object.assign(v.session.state.asks[0].request, request);
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  cx.read_from_clipboard = () => cx.clipboard;
  const box = name => keysOn('box', 'macos').find(k => k.keystroke === name);
  let cards = 0;
  const mac = {
    v,
    cx,
    c,
    side,
    runs,
    // ⌘V with `text` on the clipboard ('': a picture or copied files, no text).
    async paste(text) {
      cx.clipboard = text;
      box('cmd-v').run(v, cx);
      await turns();
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      // (One read at a time here, and its script asked before the test goes on: the
      // read makes a real folder first, and a script asked late is taken by whichever
      // pane a test made next.)
      assert.ok(c.pasting && runs.length === 1, 'a paste is under way, its script asked');
    },
    // The script answers (`out`: what it prints; an Error: it fails): the paste lands.
    async lands(out = '') {
      for (let i = 0; i < 500 && !runs.length; i += 1) await turns();
      const run = runs.shift();
      if (out instanceof Error) run.reject(out);
      else run.resolve({ code: 0, stdout: out, stderr: '' });
      await turns();
      // (While another paste is still being read, a key that waits has not ended.)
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
    type(text) {
      for (const ch of text) keys(c, ch);
    },
    // The doors that send from the box.
    async enter() {
      keys(c, '\n');
      c.input.say('submit', {});
      await turns();
      letGo(v, cx, 'enter');
    },
    async button() {
      click(v.render(cx), `${v.key}-send`, cx);
      await turns();
    },
    async ctrlEnter() {
      released(v, 'enter');
      box('ctrl-enter').run(v, cx);
      await turns();
    },
    async scripted(name) {
      runScripted(v, name, cx);
      await turns();
    },
    // A permission card arrives and has stood for a while; answers it.
    arrives(more = {}) {
      const d = line('permission.jsonl', 86);
      d.request_id = `card-${(cards += 1)}`;
      d.request.tool_use_id = `tu-${cards}`;
      Object.assign(d.request, more);
      logged(v, cx, 'c', d);
      return mac.stands();
    },
    // The card that waits has been on screen for a while: past its first moment.
    stands() {
      v.render(cx);
      cx.elapse(3000);
      return v.session.state.asks[0];
    },
    takenBack: id =>
      logged(v, cx, 'c', { type: 'control_cancel_request', request_id: id }),
    // The doors of a card's "no" (and of any of its choices).
    async esc() {
      v.escape(cx);
      await turns();
    },
    async click(key) {
      const ask = v.session.state.asks[0];
      click(v.render(cx), `${v.key}-ask-${ask.id}-${key}`, cx);
      await turns();
    },
    async formButton(key) {
      const ask = v.session.state.asks[0];
      click(v.render(cx), `${v.key}-el-${ask.id}-${key}`, cx);
      await turns();
    },
    // A key on the card.
    async key(key) {
      released(v, key);
      const e = {
        key,
        key_char: key.length === 1 ? key : undefined,
        modifiers: {},
        is_held: false,
      };
      given(v.render(cx), `${v.key}-asks`, 'on_key_down')[0](e, cx);
      await turns();
    },
    async digit(key) {
      const at = choicesOf(v.session.state.asks[0]).findIndex(
        choice => choice.key === key
      );
      await mac.key(String(at + 1));
    },
    // The arrows to the choice, then Enter.
    async chosen(key) {
      const ask = v.session.state.asks[0];
      const at = choicesOf(ask).findIndex(choice => choice.key === key);
      for (let i = 0; i < 9 && v.asks.state(ask).cursor !== at; i += 1) await mac.key('right');
      assert.equal(choicesOf(ask)[v.asks.state(ask).cursor].key, key);
      await mac.key('enter');
    },
    // All that was asked of the far side: what sends, runs, answers or sets something,
    // and whatever else (a command of the pane asks by an op of its own).
    went: () =>
      side.asked.map(a =>
        a.op === 'user'
          ? `user${a.person ? '' : ' (nobody’s)'}: ${a.text}${a.files.length ? ` + ${a.files.join(' ')}` : ''}`
          : a.op === 'bash'
            ? `bash: ${a.command}`
            : a.op === 'respond'
              ? `respond ${a.request_id}: ${JSON.stringify(a.response)}`
              : a.op === 'control'
                ? `control: ${JSON.stringify(a.request)}`
                : `${a.op ?? a.verb ?? 'asked'}: ${JSON.stringify(a)}`
      ),
  };
  return mac;
}

// -- 18H2 -----------------------------------------------------------------------------------------

for (const [what, clipboard, out, box, files] of [
  ['a picture', '', copied('/Users/x/shot.png'), '', 1],
  ['a text', ERROR, '', ERROR, 0],
])
  test(`18H2: an empty box, ${what} whose read takes two seconds, Enter: the line says so, leaves when it is in the box, and the next Enter sends it`, async t => {
    const mac = await onMac(t);
    const { v, c } = mac;
    await mac.paste(clipboard);
    await mac.enter();
    await mac.passes(1300);
    assert.equal(v.error, null, 'it still waits');
    await mac.passes(200);
    assert.equal(v.error, STILL_READ);
    await mac.passes(500);
    await mac.lands(out);
    assert.deepEqual(mac.went(), [], 'the Enter he gave up on does not fire');
    assert.deepEqual([c.text(), c.files.length], [box, files]);
    assert.equal(v.error, null, 'the line goes when the paste is in the box');
    await mac.enter();
    await mac.cx.settle();
    assert.equal(mac.went().length, 1);
    assert.equal(c.empty(), true);
  });

test('18H2: an empty box and a read the app dropped: "still being read" until the read ends; then the box says it was not pasted, and no "Not sent" stands over nothing', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  await mac.paste('');
  await mac.enter();
  await mac.passes(1600);
  assert.equal(v.error, STILL_READ);
  await mac.passes(HANGS);
  assert.equal(c.pasting, null);
  assert.equal(v.error, null);
  assert.equal(c.error, NOT_PASTED);
  assert.deepEqual(mac.went(), []);
});

test('18H2: an empty box, and after two seconds the clipboard held nothing: the line leaves with the read', async t => {
  const mac = await onMac(t);
  await mac.paste('');
  await mac.enter();
  await mac.passes(2000);
  assert.equal(mac.v.error, STILL_READ);
  await mac.lands('');
  assert.equal(mac.v.error, null);
  assert.deepEqual(mac.went(), []);
});

test('18H2: the line is the Enter’s: his next Enter takes it off, and waits anew', async t => {
  const mac = await onMac(t);
  await mac.paste(ERROR);
  await mac.enter();
  await mac.passes(1600);
  assert.equal(mac.v.error, STILL_READ);
  await mac.enter();
  assert.equal(mac.v.error, null);
  await mac.passes(200);
  await mac.lands();
  assert.deepEqual(mac.went(), [`user: ${ERROR}`]);
});

test('18H2: a read that ends in time with nothing over an empty box: nothing is said of an Enter that had nothing to send', async t => {
  const mac = await onMac(t);
  await mac.paste('');
  await mac.enter();
  await mac.lands('');
  assert.equal(mac.v.error, null);
  assert.deepEqual(mac.went(), []);
});

// -- 18H3 -----------------------------------------------------------------------------------------

test('18H3: a copied file that is attached already, pasted again, Enter during the read: the message goes with the file, and nothing says the paste could not be read', async t => {
  const mac = await onMac(t);
  const { v, c, cx } = mac;
  c.attach(NOTES, cx);
  mac.type('look: ');
  await mac.paste('');
  await mac.enter();
  await mac.passes(50);
  await mac.lands(copied(NOTES));
  await cx.settle();
  assert.deepEqual(mac.went(), [`user: look: + ${NOTES}`]);
  assert.equal(v.error, null);
  assert.equal(c.empty(), true);
});

test('18H3: …and where that read took two seconds: "still being read", gone when it has been read; the next Enter sends', async t => {
  const mac = await onMac(t);
  const { v, c, cx } = mac;
  c.attach(NOTES, cx);
  mac.type('look: ');
  await mac.paste('');
  await mac.enter();
  await mac.passes(2000);
  assert.equal(v.error, STILL_READ);
  await mac.lands(copied(NOTES));
  assert.equal(v.error, null);
  assert.deepEqual(mac.went(), []);
  await mac.enter();
  await cx.settle();
  assert.deepEqual(mac.went(), [`user: look: + ${NOTES}`]);
});

test('18H3: two copied files, one of them attached already: both go', async t => {
  const mac = await onMac(t);
  const { c, cx } = mac;
  c.attach(NOTES, cx);
  mac.type('look: ');
  await mac.paste('');
  await mac.enter();
  await mac.lands(copied(NOTES, '/Users/x/more.txt'));
  await cx.settle();
  assert.deepEqual(mac.went(), [`user: look: + ${NOTES} /Users/x/more.txt`]);
});

test('18H3: a copied file the box refuses is read, and is not in the box: the words do not go without it, and the box says why it is not attached', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  mac.type('look: ');
  await mac.paste('');
  await mac.enter();
  await mac.lands(copied('/Users/x/a"b.txt'));
  assert.deepEqual(mac.went(), []);
  assert.equal(v.error, WAS_READ);
  assert.match(c.error, /^Not attached: a"b\.txt has /);
  assert.equal(c.text(), 'look: ');
});

test('18H3: one file attached, one refused: the same, nothing goes', async t => {
  const mac = await onMac(t);
  mac.type('look: ');
  await mac.paste('');
  await mac.enter();
  await mac.lands(copied(NOTES, '/Users/x/a"b.txt'));
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.v.error, WAS_READ);
  assert.equal(mac.c.files.length, 1);
});

test('18H3: a text that lands in the search of earlier prompts is read, and is not in the box: the draft under the search does not go', async t => {
  const mac = await onMac(t);
  const { c } = mac;
  mac.type('fix this error: ');
  await mac.paste(ERROR);
  await mac.enter();
  c.openSearch(mac.cx);
  await mac.lands();
  assert.equal(c.search.input.value(), ERROR, 'the paste went into the search');
  assert.deepEqual(mac.went(), []);
  assert.equal(c.text(), 'fix this error: ');
});

// -- 18W2 -----------------------------------------------------------------------------------------

for (const [what, box, then] of [
  ['words', 'look at this: ', 'user: look at this:'],
  ['a shell line', '!ls', 'bash: ls'],
  [
    'a "/" line',
    '/model opus',
    'control: {"subtype":"set_model","model":"opus"}',
  ],
])
  test(`18W2: the paste could not be read, over ${what}: the line names no sending, and Enter again goes on without the paste`, async t => {
    const mac = await onMac(t);
    mac.type(box);
    await mac.paste('');
    await mac.enter();
    await mac.lands(new Error('osascript: not allowed'));
    assert.deepEqual(mac.went(), []);
    assert.equal(mac.v.error, NOT_READ);
    assert.doesNotMatch(mac.v.error.replace(/^Not sent: /, ''), /\bsen[dt]\b/);
    await mac.enter();
    await mac.cx.settle();
    assert.deepEqual(mac.went(), [then]);
  });

// -- 18R2 -----------------------------------------------------------------------------------------

for (const name of ['send', 'sendnow']) {
  // (13H4, 14C1: why the command waited at all.)
  for (const ms of [0, 50, 1300])
    test(`18R2: a scripted paste and "${name}" right behind it, the read answers after ${ms} ms: the words go once, with the paste, as nobody's own`, async t => {
      const mac = await onMac(t);
      const { v, cx } = mac;
      mac.type('fix this error: ');
      cx.clipboard = ERROR;
      runScripted(v, 'paste', cx);
      const done = runScripted(v, name, cx);
      await turns();
      assert.deepEqual(mac.went(), [], 'the command waits for the paste');
      if (ms) await mac.passes(ms);
      await mac.lands();
      await done;
      assert.deepEqual(mac.went(), [
        `user (nobody’s): fix this error: ${ERROR}`,
      ]);
      assert.equal(v.error, null);
    });

  test(`18R2: "${name}" while the read hangs: it gives up after a second and a half and says so; what he types meanwhile is never sent`, async t => {
    const mac = await onMac(t);
    const { v, c } = mac;
    mac.type('fix this error: ');
    await mac.paste(ERROR);
    let over = false;
    runScripted(v, name, mac.cx).then(() => (over = true));
    await turns();
    mac.put('');
    mac.type('do not deploy yet, I am still thinking');
    await mac.passes(1300);
    assert.equal(over, false, 'it still waits');
    await mac.passes(200);
    assert.equal(
      over,
      true,
      'the command is over: the next one is not held back for twelve seconds'
    );
    assert.equal(v.error, STILL_READ);
    for (const ms of [3000, 4000, 3000, 2000, 7000]) {
      await mac.passes(ms);
      assert.deepEqual(mac.went(), [], `nothing went (${ms} ms more)`);
    }
    assert.equal(c.pasting, null, 'the read is over');
    assert.match(c.text(), /do not deploy yet, I am still thinking/);
  });

  test(`18R2: "${name}", the paste lands after four seconds in a box he emptied: the paste alone is not sent`, async t => {
    const mac = await onMac(t);
    mac.type('fix this error: ');
    await mac.paste(ERROR);
    await mac.scripted(name);
    mac.put('');
    await mac.passes(4000);
    await mac.lands();
    assert.deepEqual(mac.went(), []);
    assert.equal(mac.c.text(), ERROR);
  });

  test(`18R2: "${name}", he types on while the read answers at once: nothing is sent, and a line says so`, async t => {
    const mac = await onMac(t);
    mac.type('fix this error: ');
    await mac.paste(ERROR);
    await mac.scripted(name);
    mac.type(' and more words he has not sent');
    await mac.lands();
    assert.deepEqual(mac.went(), []);
    assert.equal(mac.v.error, WAS_READ);
  });

  test(`18R2: "${name}" and a picture whose read fails: the words do not go without it, and the line says so`, async t => {
    const mac = await onMac(t);
    mac.type('look at this picture: ');
    await mac.paste('');
    await mac.scripted(name);
    await mac.lands(new Error('osascript: not allowed'));
    assert.deepEqual(mac.went(), []);
    assert.equal(mac.c.text(), 'look at this picture: ');
    assert.equal(mac.v.error, NOT_READ);
  });

  test(`18R2: "${name}" and a paste that brings a shell line into the empty box: nothing runs, and a line says why`, async t => {
    const mac = await onMac(t);
    await mac.paste('!touch /tmp/ran-by-send');
    await mac.scripted(name);
    await mac.lands();
    assert.deepEqual(mac.went(), []);
    assert.equal(mac.c.text(), '!touch /tmp/ran-by-send');
    assert.match(mac.v.error, /^Not sent: /);
  });

  test(`18R2: "${name}" over a "/" line with a paste that lands in time: refused as it is with no paste`, async t => {
    const mac = await onMac(t);
    mac.type('/model ');
    await mac.paste('opus');
    await mac.scripted(name);
    await mac.lands();
    assert.deepEqual(mac.went(), []);
    assert.equal(mac.c.text(), '/model opus');
    assert.equal(mac.v.error, ONLY_ENTER);
  });

  test(`18R2: "${name}" under a card with a paste that lands in time: no command answers a card`, async t => {
    const mac = await onMac(t);
    mac.arrives();
    mac.type('no: ');
    await mac.paste(ERROR);
    await mac.scripted(name);
    await mac.lands();
    assert.deepEqual(mac.went(), []);
    assert.equal(
      mac.v.error,
      'Not sent: answer what Claude asks in the pane first'
    );
    assert.equal(mac.c.text(), `no: ${ERROR}`);
  });
}

test('18R2: two scripted sends behind one paste: the words go once', async t => {
  const mac = await onMac(t);
  const { v, cx } = mac;
  mac.type('fix this error: ');
  await mac.paste(ERROR);
  runScripted(v, 'send', cx);
  const second = runScripted(v, 'send', cx);
  await turns();
  await mac.lands();
  await second;
  await cx.settle();
  assert.deepEqual(mac.went(), [`user (nobody’s): fix this error: ${ERROR}`]);
});

// -- Ctrl+Enter over an empty box ------------------------------------------------------------------

test('Ctrl+Enter with a paste keyed into the empty box: the paste is that key’s, and goes when it has been read', async t => {
  const mac = await onMac(t);
  await mac.paste(ERROR);
  await mac.ctrlEnter();
  assert.deepEqual(mac.went(), []);
  await mac.lands();
  assert.deepEqual(mac.went(), [`user: ${ERROR}`]);
  assert.equal(mac.c.text(), '');
});

test('Ctrl+Enter with a paste keyed into the empty box, and the read hangs: it says so', async t => {
  const mac = await onMac(t);
  await mac.paste(ERROR);
  await mac.ctrlEnter();
  await mac.passes(1600);
  assert.equal(mac.v.error, STILL_READ);
  await mac.passes(HANGS);
  assert.deepEqual(mac.went(), []);
});

// -- 18R3 -----------------------------------------------------------------------------------------

const WORDS = 'no, fix this first: ';
const WORKFLOW = {
  tool_name: 'Workflow',
  display_name: 'Workflow',
  input: { script: 'run()' },
};
// The cards whose "no" takes words: [what, the pane at it, the doors of its "no"].
const NO = {
  Esc: mac => mac.esc(),
  'its button': mac => mac.click('deny'),
  'its digit': mac => mac.digit('deny'),
  'Enter on the choice': mac => mac.chosen('deny'),
};
const CARDS = [
  ['a permission card', {}, NO],
  ['a plan', { fixture: 'plan.jsonl', until: 89 }, NO],
  [
    'a Workflow card',
    { fixture: 'permission.jsonl', until: 86, request: WORKFLOW },
    NO,
  ],
  [
    'a question',
    { fixture: 'question.jsonl', until: 117 },
    { Esc: NO.Esc, Skip: mac => mac.click('skip') },
  ],
];
// The card of the table, waiting, past its first moment.
async function under(t, pane) {
  const mac = await onMac(t, pane);
  const ask = pane.fixture ? mac.stands() : mac.arrives();
  assert.ok(ask, 'a card waits');
  return { mac, ask };
}
const answers = mac =>
  mac.side.asked.filter(a => a.op === 'respond').map(a => a.response);
const said = response => response.message ?? '';

for (const [card, pane, doors] of CARDS)
  for (const [door, no] of Object.entries(doors)) {
    test(`18R3: ${card}, words in the box and a paste being read, "no" by ${door}: not answered, and the line says so; with the paste in the box the same "no" takes both`, async t => {
      const { mac, ask } = await under(t, pane);
      const { v, c } = mac;
      mac.type(WORDS);
      await mac.paste(ERROR);
      await no(mac);
      assert.deepEqual(answers(mac), [], 'no answer went');
      assert.equal(v.session.state.asks[0]?.id, ask.id, 'the card waits on');
      assert.equal(c.text(), WORDS, 'the box is as it was');
      assert.equal(v.error, PASTE_READ);
      await mac.lands();
      assert.equal(
        v.error,
        null,
        'the line leaves when the paste is in the box'
      );
      assert.equal(c.text(), `${WORDS}${ERROR}`);
      assert.deepEqual(answers(mac), []);
      await no(mac);
      await mac.cx.settle();
      assert.equal(answers(mac).length, 1);
      assert.ok(
        said(answers(mac)[0]).endsWith(`${WORDS}${ERROR}`),
        said(answers(mac)[0])
      );
      assert.equal(c.text(), '');
    });

    for (const [what, box] of [
      ['an empty box', ''],
      ['a "/" line', '/model opus'],
      ['a shell line', '!git status'],
    ])
      test(`18R3: ${card}, ${what} and a paste being read, "no" by ${door}: it takes no words, and goes at once`, async t => {
        const { mac } = await under(t, pane);
        const { v, c } = mac;
        mac.type(box);
        await mac.paste(ERROR);
        await no(mac);
        assert.equal(answers(mac).length, 1);
        assert.doesNotMatch(
          said(answers(mac)[0]),
          /model opus|git status|TypeError/
        );
        assert.notEqual(v.error, PASTE_READ);
        assert.equal(c.text(), box, 'the box is as it was');
        await mac.lands();
        assert.equal(c.text(), `${box}${ERROR}`, 'and the paste lands in it');
        assert.equal(answers(mac).length, 1);
      });
  }

test('18R3: a yes takes no words: it goes at once, and words and paste stay the box’s', async t => {
  const { mac } = await under(t, {});
  mac.type(WORDS);
  await mac.paste(ERROR);
  await mac.click('allow');
  assert.deepEqual(answers(mac), [{ behavior: 'allow' }]);
  await mac.lands();
  assert.equal(mac.c.text(), `${WORDS}${ERROR}`);
  assert.notEqual(mac.v.error, PASTE_READ);
});

for (const [what, pane, doors] of [
  [
    'a form',
    { fixture: 'elicitation.jsonl', until: 6 },
    {
      'Esc cancels it': [mac => mac.esc(), { action: 'cancel' }],
      Decline: [mac => mac.formButton('decline'), { action: 'decline' }],
    },
  ],
])
  for (const [door, [no, answer]] of Object.entries(doors))
    test(`18R3: ${what}'s "no" has no place for words (${door}): it goes at once, the words stay and the paste lands with them`, async t => {
      const { mac } = await under(t, pane);
      mac.type(WORDS);
      await mac.paste(ERROR);
      await no(mac);
      assert.deepEqual(answers(mac), [answer]);
      assert.equal(mac.c.text(), WORDS);
      await mac.lands();
      assert.equal(mac.c.text(), `${WORDS}${ERROR}`);
    });

test('18R3: a server’s request that is no form: Esc declines it at once, the words stay', async t => {
  const mac = await onMac(t);
  logged(mac.v, mac.cx, 'c', {
    type: 'control_request',
    request_id: 'r-1',
    request: {
      subtype: 'elicitation',
      mcp_server_name: 'jira',
      message: 'Sign in to Jira to continue',
      mode: 'url',
      url: 'https://example.com/auth',
      elicitation_id: 'e-1',
    },
  });
  mac.stands();
  mac.type(WORDS);
  await mac.paste(ERROR);
  await mac.esc();
  assert.deepEqual(answers(mac), [{ action: 'decline' }]);
  await mac.lands();
  assert.equal(mac.c.text(), `${WORDS}${ERROR}`);
});

test('18R3: the line leaves with its card, whoever answered it', async t => {
  const { mac, ask } = await under(t, {});
  mac.type(WORDS);
  await mac.paste(ERROR);
  await mac.esc();
  assert.equal(mac.v.error, PASTE_READ);
  mac.takenBack(ask.id);
  assert.equal(mac.v.error, null);
  assert.equal(mac.c.text(), WORDS);
  await mac.lands();
  assert.deepEqual(answers(mac), []);
});

for (const [what, out] of [
  ['held nothing', ''],
  ['could not be read', new Error('osascript: not allowed')],
])
  test(`18R3: the clipboard ${what}: the line leaves when the read is over, and a frame is asked for; "no" again takes the words`, async t => {
    const { mac } = await under(t, {});
    const { v, c, cx } = mac;
    mac.type(WORDS);
    await mac.paste('');
    await mac.esc();
    assert.equal(v.error, PASTE_READ);
    v.render(cx);
    const drawn = cx.notified;
    await mac.lands(out);
    assert.ok(
      cx.notified > drawn,
      'the pane is drawn again: nothing else changed on screen'
    );
    assert.equal(v.error, null);
    await mac.esc();
    await cx.settle();
    assert.equal(answers(mac).length, 1);
    assert.ok(said(answers(mac)[0]).endsWith(WORDS.trim()));
    assert.equal(c.text(), '');
  });

test('18R3: a read the app dropped: the "no" is not answered for as long as it hangs, and is when it has ended', async t => {
  const { mac } = await under(t, {});
  const { v } = mac;
  mac.type(WORDS);
  await mac.paste(ERROR);
  for (const ms of [0, 1600, 5000]) {
    if (ms) await mac.passes(ms);
    await mac.click('deny');
    assert.deepEqual(answers(mac), []);
    assert.equal(v.error, PASTE_READ);
  }
  await mac.passes(HANGS);
  assert.equal(mac.c.pasting, null);
  assert.equal(v.error, null);
  await mac.click('deny');
  await mac.cx.settle();
  assert.ok(said(answers(mac)[0]).endsWith(`${WORDS}${ERROR}`));
});

test('18R3: Enter in the box under the card is the box’s own door: it waits for the paste and answers with both', async t => {
  const { mac } = await under(t, {});
  mac.type(WORDS);
  await mac.paste(ERROR);
  await mac.enter();
  assert.deepEqual(answers(mac), []);
  assert.notEqual(mac.v.error, PASTE_READ);
  await mac.lands();
  assert.ok(said(answers(mac)[0]).endsWith(`${WORDS}${ERROR}`));
});

// -- two keys on one wait -------------------------------------------------------------------------

test('two Enters on one wait, under a card, words and a copied file: the first answers the card with the words; the second is asked of the box as that left it, and sends no file alone', async t => {
  const mac = await onMac(t);
  const { v, c } = mac;
  mac.arrives();
  mac.type('two\nlines ');
  await mac.paste('');
  await mac.enter();
  await mac.enter();
  await mac.passes(50);
  await mac.lands(copied(NOTES));
  await mac.cx.settle();
  assert.equal(mac.went().length, 1, mac.went().join('\n'));
  assert.match(mac.went()[0], /^respond card-1: .*two\\nlines"/);
  assert.equal(c.files.length, 1, 'the file stays: an answer is words only');
  assert.equal(v.error, WAS_READ);
});

// -- 18S1 -----------------------------------------------------------------------------------------

const { boxKind } = await import('../mod/commands.js');
const { shownMode } = await import('../mod/store.js');

test('18S1: the kind of a box is its first character, as the box shows it', () => {
  for (const [text, kind] of [
    ['', 'words'],
    ['fix this', 'words'],
    [' /mode bypass', 'words'],
    ['\n/mode bypass', 'words'],
    ['see /tmp/x', 'words'],
    ['/', 'slash'],
    ['/mo', 'slash'],
    ['/mode bypass', 'slash'],
    ['/tmp/out.png looks wrong', 'slash'],
    ['/yolo', 'slash'],
    ['!', 'shell'],
    ['!ls', 'shell'],
  ]) {
    assert.equal(boxKind(text), kind, JSON.stringify(text));
    assert.equal(cardTakes(text), kind === 'words' && Boolean(text.trim()), JSON.stringify(text));
  }
});

const UNSEEN = [
  '/mode bypass',
  '/mode bypass\n',
  '/mode bypass  ',
  '/mode bypassPermissions',
  '/mode bypass\nand more',
  '/clear',
  '/yolo',
  '/add-dir /',
  '/cd /tmp',
  '/exit',
  '/new',
  '/model opus',
  '/compact now',
  '/permissions',
  '/',
  '!touch /tmp/p18',
];
const DOORS = {
  Enter: mac => mac.enter(),
  'the send button': mac => mac.button(),
  'Ctrl+Enter': mac => mac.ctrlEnter(),
  'a scripted send': mac => mac.scripted('send'),
  'a scripted sendnow': mac => mac.scripted('sendnow'),
};
// Nothing at all came of the key: nothing asked of the far side, no sheet, no other
// mode, the conversation as it was.
const nothing = (mac, was, told) => {
  assert.deepEqual(mac.went(), [], told);
  assert.equal(mac.v.sheet ?? null, null, told);
  assert.deepEqual(stands(mac), was, told);
};
const stands = mac => [shownMode(mac.v.session.state), mac.v.session.state.byId.size, mac.v.cwd];

for (const [name, door] of Object.entries(DOORS))
  for (const card of [false, true])
    test(`18S1: an empty box, a clipboard he has not seen, ⌘V and ${name} in one motion${card ? ', under a card' : ''}: a "/" line or a shell line that only the paste made is not carried out`, async t => {
      for (const clip of UNSEEN) {
        const told = JSON.stringify(clip);
        const mac = await onMac(t);
        const { v, c } = mac;
        const ask = card ? mac.arrives() : null;
        mac.cx.elapse(3000);
        const was = stands(mac);
        await mac.paste(clip);
        await door(mac);
        await mac.passes(100);
        await mac.lands();
        await mac.cx.settle();
        nothing(mac, was, told);
        assert.equal(c.text(), clip, `${told}: it is in the box, for him to see`);
        assert.equal(v.error, WAS_READ, told);
        if (card) assert.equal(v.session.state.asks[0]?.id, ask.id, `${told}: the card waits on`);
      }
    });

test('18S1: "/mode bypass" pasted into the empty box with Enter in one motion sets no mode; seen in the box, his next Enter is his', async t => {
  const mac = await onMac(t);
  await mac.paste('/mode bypass');
  await mac.enter();
  await mac.lands();
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.v.error, WAS_READ);
  await mac.enter();
  await mac.cx.settle();
  assert.deepEqual(mac.went(), ['control: {"subtype":"set_permission_mode","mode":"bypassPermissions"}']);
});

test('18S1: the paste lands before his words and makes a "/" line of them: not carried out', async t => {
  const mac = await onMac(t);
  const { c } = mac;
  mac.type('this folder');
  c.setRange({ start: 0, end: 0 });
  await mac.paste('/add-dir ');
  await mac.enter();
  await mac.lands();
  assert.deepEqual(mac.went(), []);
  assert.equal(c.text(), '/add-dir this folder');
  assert.equal(mac.v.error, WAS_READ);
});

test('18S1: under a card, "/clear" from the clipboard does not go to Claude Code past the card', async t => {
  const mac = await onMac(t);
  const ask = mac.arrives();
  await mac.paste('/clear');
  await mac.enter();
  await mac.lands();
  assert.deepEqual(mac.went(), []);
  assert.equal(mac.v.session.state.asks[0]?.id, ask.id);
  assert.equal(mac.v.error, WAS_READ);
});

// What a paste adds to, it still goes with: the box is of the kind he pressed Enter on.
for (const [what, box, clip, then] of [
  ['words into the empty box', '', 'fix the failing test', 'user: fix the failing test'],
  ['words that begin with a blank and a "/"', '', ' /mode bypass', 'user:  /mode bypass'],
  ['a path behind his words', 'look at ', '/tmp/out.png', 'user: look at /tmp/out.png'],
  ['a "/" line behind his words', 'what does this do: ', '/mode bypass', 'user: what does this do: /mode bypass'],
  ['the rest of a "/" line he typed', '/model ', 'opus', 'control: {"subtype":"set_model","model":"opus"}'],
  ['the rest of a shell line he typed', '!echo ', 'hi', 'bash: echo hi'],
])
  test(`18S1: ${what}: the kind he pressed Enter on, and it goes with the paste`, async t => {
    const mac = await onMac(t);
    mac.type(box);
    await mac.paste(clip);
    await mac.enter();
    await mac.lands();
    await mac.cx.settle();
    assert.deepEqual(mac.went(), [then]);
    assert.equal(mac.v.error, null);
  });

test('18S1: under a card, words from the clipboard into the empty box are the card’s words, as before', async t => {
  const mac = await onMac(t);
  mac.arrives();
  await mac.paste('yes do it');
  await mac.enter();
  await mac.lands();
  await mac.cx.settle();
  assert.equal(mac.went().length, 1);
  assert.match(mac.went()[0], /^respond card-1: .*yes do it/);
});

test('18S1: the paste landed, he saw it, then Enter: carried out as any line he typed', async t => {
  const mac = await onMac(t);
  await mac.paste('/mode bypass');
  await mac.lands();
  assert.equal(mac.c.text(), '/mode bypass');
  await mac.enter();
  await mac.cx.settle();
  assert.deepEqual(mac.went(), ['control: {"subtype":"set_permission_mode","mode":"bypassPermissions"}']);
});

// -- the table --------------------------------------------------------------------------------------
// Every door that sends from the box × the paste's state at the key × the box. What may
// go is what the same door does on a pane with no paste whose box is the box of the
// press with the paste in it (`twin`): that, once, or nothing and a line.

const PASTE = 'PASTED';
const SLASH = '/mode bypass';
const BOXES = {
  empty: '',
  words: 'fix this: ',
  'a "/" line': '/model opus',
  'a shell line': '!echo ',
};
// [the clipboard at the key, when and how the read ends (null: never), the box the door is for]
const STATES = {
  'no paste': null,
  'read and landed before the key': {
    clip: PASTE,
    before: true,
    twin: box => [`${box}${PASTE}`, false],
  },
  'being read, and lands': {
    clip: PASTE,
    after: 50,
    out: '',
    twin: box => [`${box}${PASTE}`, false],
  },
  'being read, and lands as a "/" line': {
    clip: SLASH,
    after: 50,
    out: '',
    kind: true,
    twin: box => [`${box}${SLASH}`, false],
  },
  'being read, a file that is attached already': {
    clip: '',
    after: 50,
    out: copied(NOTES),
    file: true,
    twin: box => [box, true],
  },
  'read as nothing': { clip: '', after: 50, out: '', says: NOT_READ },
  'the read fails': {
    clip: '',
    after: 50,
    out: new Error('no'),
    says: NOT_READ,
  },
  'the read hangs past the bound': {
    clip: PASTE,
    after: null,
    says: STILL_READ,
  },
};
const SENDS = {
  Enter: mac => mac.enter(),
  'the send button': mac => mac.button(),
  'Ctrl+Enter': mac => mac.ctrlEnter(),
  'scripted send': mac => mac.scripted('send'),
  'scripted sendnow': mac => mac.scripted('sendnow'),
};

// What `door` does where no paste is in play: the box typed, a file attached or not.
async function twin(t, door, box, file, card) {
  const mac = await onMac(t);
  if (card) mac.arrives();
  if (file) mac.c.attach(NOTES, mac.cx);
  mac.type(box);
  await door(mac);
  await mac.cx.settle();
  return {
    went: mac.went().map(w => w.replace(/card-\d+/, 'card')),
    line: mac.v.error,
    box: mac.c.text(),
  };
}

for (const [name, door] of Object.entries(SENDS))
  for (const card of [false, true])
    test(`the table: ${name} × the paste's state × the box, ${card ? 'under a card that stands throughout' : 'no card'}: the box of the press plus the paste, once, or nothing and a line`, async t => {
      let sends = 0;
      for (const [state, paste] of Object.entries(STATES))
        for (const [kind, box] of Object.entries(BOXES)) {
          const cell = `${name}, ${state}, ${kind}`;
          const mac = await onMac(t);
          const { v, c, cx } = mac;
          if (card) mac.arrives();
          if (paste?.file) c.attach(NOTES, cx);
          mac.type(box);
          if (paste) await mac.paste(paste.clip);
          if (paste?.before) await mac.lands('');
          await door(mac);
          if (paste && !paste.before && paste.after !== null) {
            await mac.passes(paste.after);
            await mac.lands(paste.out);
          }
          if (paste?.after === null) {
            await mac.passes(1600);
            assert.equal(v.error, STILL_READ, cell);
            assert.deepEqual(mac.went(), [], cell);
            await mac.passes(HANGS);
          }
          await cx.settle();
          assert.equal(c.pasting, null, cell);
          if (paste?.kind && !box) {
            // (18S1: a "/" line that only the paste made is no act of this key.)
            assert.deepEqual(mac.went(), [], cell);
            assert.equal(v.error, WAS_READ, cell);
            assert.equal(c.text(), SLASH, cell);
          } else if (paste?.says) {
            // Nothing goes, and the box is not emptied; said over anything but an empty
            // box whose read is over.
            assert.deepEqual(mac.went(), [], cell);
            if (paste.after !== null) {
              assert.equal(v.error, box ? paste.says : null, cell);
              assert.equal(c.text(), box, cell);
            } else assert.equal(c.text(), `${box}${PASTE}`, cell);
          } else {
            const [text, file] = paste ? paste.twin(box) : [box, false];
            const same = await twin(t, door, text, file, card);
            assert.deepEqual(
              mac.went().map(w => w.replace(/card-\d+/, 'card')),
              same.went,
              cell
            );
            assert.equal(v.error, same.line, cell);
            assert.equal(c.text(), same.box, cell);
            sends += same.went.length;
          }
        }
      // (The doors do send or answer: a rule that let nothing go would pass the lines
      // above. Not a command under a card: none answers one.)
      if (!card || !name.startsWith('scripted')) assert.ok(sends >= 4, `${name}: ${sends} sends`);
    });

for (const [name, no] of Object.entries(NO))
  test(`the table: a permission card's "no" by ${name} × the paste's state × the box: the words of the press with the paste, or no answer and a line`, async t => {
    let with_ = 0;
    for (const [state, paste] of Object.entries(STATES))
      for (const [kind, box] of Object.entries(BOXES)) {
        const cell = `${name}, ${state}, ${kind}`;
        const mac = await onMac(t);
        const { v, c, cx } = mac;
        mac.arrives();
        if (paste?.file) c.attach(NOTES, cx);
        mac.type(box);
        if (paste) await mac.paste(paste.clip);
        if (paste?.before) await mac.lands('');
        const read = Boolean(c.pasting);
        const takes = cardTakes(box);
        await no(mac);
        if (read && takes) {
          assert.deepEqual(mac.went(), [], cell);
          assert.equal(v.error, PASTE_READ, cell);
          assert.equal(c.text(), box, cell);
        } else {
          // The "no" of the box as it stands at the key, which a paste under way is no
          // part of where the "no" takes nothing from the box.
          const text = paste?.before ? `${box}${PASTE}` : box;
          const same = await twin(t, no, text, Boolean(paste?.file), true);
          assert.deepEqual(
            mac.went().map(w => w.replace(/card-\d+/, 'card')),
            same.went,
            cell
          );
          assert.equal(c.text(), same.box, cell);
          if (cardTakes(text)) with_ += 1;
        }
        const had = mac.went().length;
        if (read) {
          if (paste.after === null) await mac.passes(HANGS);
          else await mac.lands(paste.out);
        }
        await cx.settle();
        assert.equal(c.pasting, null, cell);
        assert.equal(
          mac.went().length,
          had,
          `${cell}: nothing more goes when the read ends`
        );
        assert.notEqual(
          v.error,
          PASTE_READ,
          `${cell}: the line leaves with the read`
        );
      }
    assert.ok(with_ >= 2, `${name}: ${with_} answers with words`);
  });
