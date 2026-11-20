// tools/test.sh node test/pane11-says.test.mjs
// What the pane says in a few places, where the words were too long for their one row,
// said what happened and not what to do, or named a label that is not on screen.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { UNNAMED } = await import('../mod/quote.js');
const { earlierLine } = await import('../mod/steps.js');
const { notWhole } = await import('../mod/composer.js');
const { apply, createState } = await import('../mod/store.js');
const { sendTo } = await import('../mod/transport.js');

const put = (s, k, d) => apply(s, { s: s.seq + 1, t: 1, k, d });
const notes = s => s.items.filter(row => row.kind === 'notice').map(row => row.text);

test('6W11 the word over the box after a quote that names a file fits one row with how long the quote is', () => {
  // (It read 88 characters on a line that does not wrap: about 510 px of a pane's width.)
  const longest = `Quoted 999 lines · ${UNNAMED}`;
  assert.ok(longest.length <= 70, `${longest.length}: ${longest}`);
  assert.match(UNNAMED, /"@"/);
  assert.match(UNNAMED, /backticks/);
  assert.match(UNNAMED, /no file is attached/);
});

test('6W12 a read of earlier steps that failed says what a click does first: the reason, however long, is what a short row cuts', () => {
  const rec = { rows: [{}], row: {}, reading: false, before: 3, failed: `ssh: ${'no route to host; '.repeat(11)}` };
  const line = earlierLine({}, rec);
  assert.ok(line.says.startsWith('Try again: could not read the earlier steps ('), line.says);
  assert.equal(typeof line.ask, 'function');
  // The reason is cut to 80 characters: the whole line fits a row of the widest pane.
  assert.ok(line.says.length <= 46 + 80, `${line.says.length}`);
  assert.ok(line.says.endsWith('…)'));
  // Nothing read yet: "the steps".
  assert.equal(
    earlierLine({}, { ...rec, rows: [], failed: 'no answer (steps)' }).says,
    'Try again: could not read the steps (no answer (steps))'
  );
});

test('6W13 a message that came back cut says what to do before it is sent', () => {
  assert.equal(
    notWhole(79000),
    'This message was too long to bring back whole: about 79k characters are missing from its middle. Fill the gap marked "characters cut" before you send it.'
  );
});

test('6W13 the line under a message that is shown cut names what is on screen: the arrow under it, then "Restore conversation"', () => {
  const long = Array.from({ length: 4000 }, (_, i) => `line ${i} of a pasted log`).join('\n');
  const cut = `${long.slice(0, 30000)}\n… [${long.length - 60000} characters cut] …\n${long.slice(-30000)}`;
  const s = createState();
  put(s, 'u', { type: 'user', uuid: 'u1', text: cut, images: [], files: [] });
  const [note] = notes(s);
  assert.match(note, /^This message is shown cut: about 43k characters are missing from its middle\. /);
  assert.ok(
    note.endsWith('Claude has all of it: the arrow under the message, then "Restore conversation", brings it back whole.'),
    note
  );
  assert.equal(note.includes('"Go back"'), false, 'no label of the pane reads "Go back"');
});

test("6W14 a sender that ended with nothing to say is said as the pane's sender, not as \"send exited\"", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-pane11-says-'));
  fs.mkdirSync(path.join(home, 'mods', 'my-claude'), { recursive: true });
  fs.writeFileSync(path.join(home, 'mods', 'my-claude', 'send.py'), '# stand-in');
  globalThis.__appHome = home;
  globalThis.__exec = async () => ({ code: 2, stdout: '', stderr: '' });
  try {
    await assert.rejects(sendTo(null, 't', { op: 'status' }), {
      message: "the pane's sender stopped (exit 2)",
    });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    globalThis.__appHome = undefined;
  }
});
