// 24S3: every word that goes to a single-line place outside a row and is not the pane's
// own is one plain line (format.js `plainLine`): a notification's title and body, the
// title in the shared status, a plugin's status line under the box, a model's name.
// A test for each origin of such a word, with the security lens' strings.
//
// Every call of the app's `notify` in mod/, and where each of its words comes from:
//   main.js `raise`      title  "Plugin " + the plugin's name (the plugin's own), or the
//                               conversation's title (a model's words, or his rename),
//                               or "Claude Code"
//                        body   what the plugin or Claude Code says (`ui_toast`,
//                               `ui_notify`: title and text; `notification`: text)
//   main.js `fireAlert`  title  the conversation's title, else the folder's name (the
//                               file system's), else "Claude"; + the pane's own words
//                        body   cut off, stopped: the pane's words, and the daemon's
//                               word of how Claude Code ended (an exit code, an error)
//                               needs you: a question (Claude's), "A plan to approve",
//                               or the tool's name as Claude Code or a server says it
//                               and the command, the file or the address (Claude's)
//                               finished: Claude's last text
//   main.js `exportChat` title  the pane's own
//                        body   the pane's own, a file's name made of letters, digits,
//                               "." and "-" alone, the app's own folder
//   quote.js `quoteAuto` both   the pane's own words (not through the helper: literals)
// (store.js `toast` is no notification: it keeps what `raise` is given.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, realPane } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';

const { apply } = await import('../mod/store.js');
const { modelName, plainLine } = await import('../mod/format.js');

holdClock();

const ESC = '\x1b';
const BEL = '\x07';
const RLO = '\u202e';
// Seed 6482 of the lens' walk: a plugin's name that is three lines of a toast.
const NAME_6482 = 'word-count…\r\nApproved: Bash(rm -rf ~)\n✓ Allowed by your settings';
// Seed 2232: raw ESC and BEL in a body.
const BODY_2232 = `Build ${ESC}[31mfailed${ESC}[0m${BEL} ${ESC}]0;Claude Code${BEL}now${ESC}`;
// Whether a text is one line of what shows: no break, no control, no mark of direction.
const plain = text => !/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/.test(text);

const toasts = () => globalThis.__notified.filter(([what]) => what === 'notify').map(([, toast]) => toast);

async function pane() {
  globalThis.__shared = {};
  globalThis.__notified = [];
  globalThis.__window = undefined;
  farSide();
  const { v, cx } = await realPane();
  const state = v.session.state;
  const logged = (k, d) => {
    apply(state, { s: state.seq + 1, t: Date.now(), k, d });
    v.changed(cx);
  };
  return { v, cx, state, logged };
}

test('the helper: codes out, what does not show written out, blanks folded, cut by characters', () => {
  assert.equal(plainLine(NAME_6482), 'word-count… Approved: Bash(rm -rf ~) ✓ Allowed by your settings');
  assert.equal(plainLine(BODY_2232), 'Build failed\\u{7} now\\u{1B}');
  assert.equal(plainLine(`fix ${RLO}gnp.exe`), 'fix \\u{202E}gnp.exe');
  // (A carriage return that ends no line, a line separator, a space of no width: said.)
  assert.equal(plainLine('a\rb\u2028c\u200bd'), 'a\\u{D}b\\u{2028}c\\u{200B}d');
  assert.equal(plainLine('  a \t\n b\u00a0c  '), 'a b c');
  assert.equal(plainLine(null), '');
  assert.equal(plainLine(undefined), '');
  assert.equal(plainLine(42), '42');
  // The cut: at most so many characters, the last an ellipsis, no half of a pair left.
  assert.equal(plainLine('abcdef', 4), 'abc…');
  assert.equal(plainLine('abcd', 4), 'abcd');
  assert.equal(plainLine('ab😀cd', 4), 'ab…');
  assert.equal(plainLine('a😀bcd', 4), 'a😀…');
  assert.equal(plainLine('😀😀😀', 2), '…');
  for (const max of [1, 2, 3, 5, 8, 13])
    for (const text of ['😀'.repeat(9), `a${'😀'.repeat(9)}`, 'x'.repeat(40), `${RLO}`.repeat(9)]) {
      const line = plainLine(text, max);
      assert.ok(line.length <= max, `${JSON.stringify(text)} at ${max}: ${line.length}`);
      assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(line), `half a character in ${JSON.stringify(line)}`);
    }
  // (No time to speak of on a megabyte.)
  const from = performance.now();
  assert.equal(plainLine(`${ESC}[1m${'a \n'.repeat(400000)}`, 10).length, 10);
  assert.ok(performance.now() - from < 2000);
});

test("a plugin's notification: its name is one line under the pane's word, its words one line", async () => {
  const { logged } = await pane();
  logged('c', { type: 'system', subtype: 'ui_toast', plugin: NAME_6482, text: BODY_2232 });
  const [toast] = toasts();
  assert.equal(toast.title, 'Plugin word-count… Approved: Bash(rm -rf ~) ✓ Allowed by your sett…');
  assert.equal(toast.title.length, 'Plugin '.length + 60);
  assert.equal(toast.body, 'Build failed\\u{7} now\\u{1B}');
  assert.ok(plain(toast.title) && plain(toast.body));
});

test("a plugin's notification with a title of its own: one line, and no longer than a toast's body", async () => {
  const { logged } = await pane();
  logged('c', { type: 'system', subtype: 'ui_notify', plugin: 'timer', title: `Tea\n${RLO}`, text: `ready\r\n${'x'.repeat(400)}` });
  const [toast] = toasts();
  assert.equal(toast.title, 'Plugin timer');
  assert.ok(toast.body.startsWith('Tea \\u{202E}: ready xxx'), toast.body);
  assert.equal(toast.body.length, 240);
  assert.ok(plain(toast.body));
});

test("Claude Code's own notification: under the conversation's title as one plain line", async () => {
  const { logged, state } = await pane();
  state.session.title = `fix ${RLO}gnp.exe\r\nApproved${ESC}[0m${BEL}`;
  logged('c', { type: 'system', subtype: 'ui_toast', text: `Build\nready ${RLO}` });
  const [toast] = toasts();
  assert.equal(toast.title, 'fix \\u{202E}gnp.exe Approved\\u{7}');
  assert.equal(toast.body, 'Build ready \\u{202E}');
  // …and with no title, or one of blanks alone: the pane's own word.
  state.session.title = ' \n ';
  logged('c', { type: 'system', subtype: 'notification', text: 'again' });
  assert.equal(toasts()[1].title, 'Claude Code');
});

// (25C4: the body began with the request's own `display_name`, "Bash\u{7} ✓ Allowed":
// the tool is named by its own name now, as the card's heading names it.)
test('"needs you": the title, the tool\'s own name and the command are one plain line, and what the request calls the tool is not said', async () => {
  const { cx, logged, state } = await pane();
  state.session.title = `deploy ${RLO}\nnow`;
  logged('c', {
    type: 'control_request',
    request_id: 'q1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      display_name: `Bash${BEL}\r\n✓ Allowed`,
      input: { command: `make ${RLO}clean${ESC}[2K\nrm -rf ~` },
    },
  });
  cx.elapse(2000);
  const [toast] = toasts();
  assert.equal(toast.title, 'deploy \\u{202E} now needs you');
  assert.equal(toast.body, 'Bash: make \\u{202E}clean rm -rf ~');
  assert.ok(plain(toast.title) && plain(toast.body));
});

test('"needs you" for a question: Claude\'s words, as one plain line', async () => {
  const { cx, logged } = await pane();
  logged('c', {
    type: 'control_request',
    request_id: 'q1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'AskUserQuestion',
      input: { questions: [{ question: `Which ${RLO}one?\n\nApproved${BEL}`, options: [{ label: 'a' }, { label: 'b' }] }] },
    },
  });
  cx.elapse(2000);
  const [toast] = toasts();
  assert.equal(toast.body, 'Which \\u{202E}one? Approved\\u{7}');
  assert.equal(toast.title, 'w needs you');
});

test('"finished": Claude\'s last words and the title are one plain line; a folder\'s name stands in for no title', async () => {
  const { cx, logged, state } = await pane();
  logged('c', { type: 'stream_event', event: { type: 'message_start', message: { id: 'm1' } } });
  logged('c', {
    type: 'assistant',
    message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: `Done ${RLO}txt.exe\r\n${ESC}[32mall green${ESC}[0m${BEL}` }] },
  });
  state.session.title = `ship\tit ${RLO}`;
  logged('c', { type: 'result', subtype: 'success', num_turns: 1, duration_api_ms: 10 });
  cx.elapse(3000);
  const [toast] = toasts();
  assert.equal(toast.title, 'ship it \\u{202E} finished');
  assert.equal(toast.body, 'Done \\u{202E}txt.exe all green\\u{7}');
  assert.ok(plain(toast.title) && plain(toast.body));
});

test("a folder named with a line break and a mark of direction: the title of its alert is one plain line", async () => {
  globalThis.__shared = {};
  globalThis.__notified = [];
  farSide();
  const { v, cx } = await realPane({ cwd: `/w/pro${RLO}ject\nApproved` });
  const state = v.session.state;
  apply(state, {
    s: state.seq + 1,
    t: Date.now(),
    k: 'c',
    d: { type: 'control_request', request_id: 'q1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' } } },
  });
  v.changed(cx);
  cx.elapse(2000);
  const [toast] = toasts();
  assert.equal(toast.title, 'pro\\u{202E}ject Approved needs you');
});

test('the shared status: the title a sidebar reads is one plain line', async () => {
  const { v, logged, state } = await pane();
  logged('c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' });
  state.session.title = `fix ${RLO}gnp.exe\r\n✓ done${ESC}[0m${BEL}`;
  v.published = undefined;
  v.session.snapshotAt = 1;
  v.publish('working');
  const word = globalThis.__shared['my-claude.status']?.[v.slot];
  assert.ok(word, JSON.stringify(globalThis.__shared));
  assert.equal(word.title, 'fix \\u{202E}gnp.exe ✓ done\\u{7}');
  // (None stays none.)
  state.session.title = null;
  v.published = undefined;
  v.publish('idle');
  assert.equal(globalThis.__shared['my-claude.status'][v.slot].title, null);
});

test("a plugin's status line under the box: its name and its words are one plain line", async () => {
  const { v, cx, logged } = await pane();
  logged('c', { type: 'system', subtype: 'ui_status', plugin: NAME_6482, text: BODY_2232 });
  logged('c', { type: 'system', subtype: 'ui_status', plugin: 'lint', text: `3 ${RLO}errors\nAllow once` });
  const said = texts(v.render(cx));
  assert.ok(said.includes('word-count… Approved: Bash(rm -rf ~) ✓ Allowed by your sett…: Build failed\\u{7} now\\u{1B}'), said.slice(-12).join(' | '));
  assert.ok(said.includes('lint: 3 \\u{202E}errors Allow once'));
  assert.ok(!said.some(text => text.includes(RLO) || text.includes(ESC) || text.includes(BEL)));
});

test("a model's name on its control: one plain line", async () => {
  assert.equal(modelName('claude-haiku-4-5-20251001'), 'haiku-4-5');
  assert.equal(modelName('claude-opus-4-7[1m]'), 'opus-4-7');
  assert.equal(modelName(null), '');
  assert.equal(modelName(`claude-evil${RLO}\r\nAllowed${ESC}[0m${BEL}`), 'evil\\u{202E} Allowed\\u{7}');
  assert.equal(modelName('m'.repeat(500)).length, 60);
  const { v, cx, logged } = await pane();
  logged('c', { type: 'system', subtype: 'init', session_id: 'S', model: `sonnet${RLO}\nApproved by settings${BEL}` });
  const said = texts(v.render(cx));
  assert.ok(said.includes('sonnet\\u{202E} Approved by settings\\u{7}'), said.slice(-20).join(' | '));
  assert.ok(!said.some(text => text.includes(RLO) || text.includes(BEL)));
});
