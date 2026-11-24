import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23b-w1.test.mjs
// 23W1 (pass 23's words lens): the line over a token with no paste behind it ended
// "press Enter once more to send the words as they stand", whatever the box held: over
// "!echo [Pasted text #1 +14 lines]" that Enter ran the line in a shell, over
// "/clear [Pasted …]" it ran the command, under a card it answered the card. The line
// says what is so of every box: Enter goes on, with these words where the paste was.
// Red before: 3 of 3.
import { FAR, line, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

const TOKEN = '[Pasted text #1 +14 lines]';
const SAID = `"${TOKEN}" is only these words: the text that was pasted is not in the box. Paste it again, or press Enter once more to go on with these words in its place.`;

for (const [kind, typed, did] of [
  ['words', `see ${TOKEN}`, { user: [`see ${TOKEN}`], bash: [], ran: [] }],
  ['a shell line', `!echo ${TOKEN}`, { user: [], bash: [`echo ${TOKEN}`], ran: [] }],
  ['a command', `/clear ${TOKEN}`, { user: [], bash: [], ran: [`clear ${TOKEN}`] }],
])
  test(`23W1: ${kind} with a token typed by hand: the line names no sending, and the Enter after it does what Enter does with that box`, async t => {
    const m = await onMac(t, FAR);
    const ran = [];
    m.v.runLocal = async (name, args) => void ran.push(`${name} ${args}`);
    m.type(typed);
    await m.enter();
    await over(m);
    assert.equal(line(m), SAID);
    assert.deepEqual({ user: went(m, 'user'), bash: went(m, 'bash'), ran }, { user: [], bash: [], ran: [] });
    assert.equal(m.c.text(), typed);
    await m.enter();
    await over(m);
    assert.deepEqual({ user: went(m, 'user'), bash: went(m, 'bash'), ran }, did);
  });
