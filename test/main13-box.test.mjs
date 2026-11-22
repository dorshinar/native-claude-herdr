// tools/test.sh node test/main13-box.test.mjs
// Pass 13: words the pane puts in the box are never a shell line or a command with what
// stands under them (composer.js `withAbove`: 13H1, 13H3, 13R1; 12T7 was the first of
// the class). Each case ends with what Enter sends: never `op: bash`, never a command
// with the person's draft for its arguments.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, logged, realPane, storage } from './stubs/pane.mjs';

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

const LOG = [
  "! LaTeX Error: File `foo.sty' not found.",
  ...Array.from({ length: 30 }, (_, i) => `l.${i} of the log`),
  'rm -rf build',
].join('\n');
const BUSY = { fixture: 'interrupt.jsonl', until: 172 }; // a turn runs
const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: text.length, end: text.length });
  v.composer.changed(cx);
};
// Lines arrive in the pane's log, in one read.
const reads = (v, cx, ...lines) => {
  const st = v.session.state;
  for (const [k, d] of lines) apply(st, { s: st.seq + 1, t: Date.now(), k, d });
  v.session.settle();
  v.changed(cx);
};
const enter = async (v, cx) => {
  await v.composer.submit(cx, { person: true });
  await cx.settle();
};
const ops = (far, op) => far.asked.filter(a => a.op === op);
const NO_ANSWER = { ok: false, error: 'no answer (sending)' };
// The files are taken off, and Enter: what went, by op.
async function sendsBare(far, v, cx) {
  for (const f of [...v.composer.files]) v.composer.detach(f.id, cx);
  const before = far.asked.length;
  await enter(v, cx);
  return far.asked.slice(before).map(a => a.op).filter(Boolean);
}
const noCommand = (c, what) => {
  assert.notEqual(c.mode, 'bash', `${what}: the box is no "!" line`);
  assert.equal(/^[!/]/.test(c.text()), false, `${what}: and begins as no command`);
};

test('13H1: a pasted log behind its token, sent with a picture, not sent: still a token; the picture taken off, Enter sends words', async t => {
  let fail = true;
  const far = farSide({ ops: { user: () => (fail ? NO_ANSWER : { ok: true }), bash: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  types(v, cx, LOG);
  assert.match(c.text(), /^\[Pasted text #1 \+32 lines\]$/);
  await enter(v, cx);
  noCommand(c, 'not sent');
  assert.equal(c.said(), LOG);
  assert.equal(c.error, 'Not sent: no answer (sending)', 'a paste he made himself needs no word');
  fail = false;
  assert.deepEqual(await sendsBare(far, v, cx), ['user']);
  assert.deepEqual(ops(far, 'bash'), []);
});

test('13H1: "!ls" typed with a picture, no answer, words typed since: a token above them; the picture off, Enter sends words', async t => {
  let fail = true;
  const far = farSide({ ops: { user: () => (fail ? NO_ANSWER : { ok: true }), bash: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  types(v, cx, '!ls');
  const going = c.submit(cx, { person: true });
  types(v, cx, 'and the tests');
  await going;
  await cx.settle();
  assert.equal(c.said(), '!ls\nand the tests');
  noCommand(c, 'above what he typed');
  // (13W1: he pasted nothing: the line says what the token is and what Enter does.)
  assert.equal(
    c.error,
    'Not sent: no answer (sending) What you typed with "!" stands in the box as a paste\'s token: Enter here says it to Claude as words, not as a "!" line.'
  );
  fail = false;
  assert.deepEqual(await sendsBare(far, v, cx), ['user']);
  assert.deepEqual(ops(far, 'bash'), []);
});

test('13H1: a pasted log with a file, given back by a Stop above a draft, or left by a pane that closed: a token', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  types(v, cx, 'my draft');
  logged(v, cx, 'u', { type: 'user', uuid: 'elsewhere-1', text: LOG, images: ['/far/shot.png'], files: [] });
  logged(v, cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  assert.equal(v.composer.said(), `${LOG}\nmy draft`);
  noCommand(v.composer, 'given back');
  assert.deepEqual(await sendsBare(far, v, cx), ['user']);
  // Left by a pane that closed.
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('sending:t', JSON.stringify([{ text: LOG, files: [{ path: '/w/a.txt', there: '/far/a.txt' }] }]));
  const next = await realPane();
  t.after(() => next.v.session.close());
  noCommand(next.v.composer, 'left by a pane');
  assert.equal(next.v.composer.said(), LOG);
  assert.deepEqual(await sendsBare(far, next.v, next.cx), ['user']);
  assert.deepEqual(ops(far, 'bash'), []);
});

test('13H3, 13C3: a Claude Code command whose send got no answer, with words typed since: the draft is as it was, the command is where ↑ brings it back, and the line says so', async t => {
  let fail = true;
  const far = farSide({ ops: { user: () => (fail ? NO_ANSWER : { ok: true }) } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, '/deploy');
  c.picks.closed = 'slash|/deploy';
  const going = c.submit(cx, { person: true });
  types(v, cx, 'and then tell me what changed');
  await going;
  await cx.settle();
  assert.equal(c.text(), 'and then tell me what changed');
  assert.equal(c.error, 'Not sent: no answer (sending). "/deploy" is kept: ↑ in an empty box brings it back.');
  assert.equal(c.sent[0], '/deploy');
  fail = false;
  await enter(v, cx);
  assert.equal(ops(far, 'user').at(-1).text, 'and then tell me what changed');
  // Alone, it is as he typed it: Enter tries the command again.
  const two = await realPane();
  t.after(() => two.v.session.close());
  fail = true;
  types(two.v, two.cx, '/deploy');
  two.v.composer.picks.closed = 'slash|/deploy';
  await enter(two.v, two.cx);
  assert.equal(two.v.composer.text(), '/deploy');
  assert.equal(two.v.composer.error, 'Not sent: no answer (sending)');
});

// 13T1. The same through a start: the one test above goes through the send's catch,
// which keeps the command for ↑ and no longer asks `withAbove`.
test('13T1: "/deploy" left on its way by a pane that closed, above the draft kept with it: a token, a line says so, and Enter sends words', async t => {
  const far = farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', 'and then tell me what changed');
  keeps.set('sending:t', JSON.stringify([{ text: '/deploy', uuid: 'd-1', files: [] }]));
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  assert.equal(c.said(), '/deploy\nand then tell me what changed');
  noCommand(c, 'the next pane');
  assert.match(v.error ?? '', /"\/deploy" stands in the box as a paste's token: Enter here says it to Claude as words, not as the command\.$/);
  await enter(v, cx);
  // (Words: a blank stands before the "/", and Claude Code carries out no command.)
  assert.deepEqual(
    ops(far, 'user').map(a => a.text),
    [' /deploy\nand then tell me what changed']
  );
});

// 13C3: what is a command that comes back, and whose files the box gets.
for (const [what, images] of [
  ['with a picture', [{ path: '/far/up/shot.png', local: null }]],
  ['with nothing attached', []],
])
  test(`13C3: a waiting message that begins with a path, ${what}, given back over a draft: words above the draft, no command "not carried out"`, async t => {
    farSide({ ops: { user: { ok: true } } });
    // (One message waits behind the turn: the fixture's.)
    const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
    t.after(() => v.session.close());
    const c = v.composer;
    const went = v.session.state.queue[0];
    went.text = '/tmp/out.png looks wrong';
    went.images = images;
    types(v, cx, 'a draft of his');
    reads(v, cx, ['c', lifecycle(went.uuid, 'cancelled')]);
    cx.elapse(0);
    await cx.settle();
    assert.match(c.said(), /^\/tmp\/out\.png looks wrong\na draft of his$/);
    assert.equal(c.files.length, images.length, 'its picture came with its words');
    assert.doesNotMatch(String(v.error ?? ''), /carried out/);
    assert.equal(c.sent.includes('/tmp/out.png looks wrong'), false, 'not kept for ↑ as a command');
  });

// 13T10 (c10, c92). A command of the pane's that went to Claude Code as typed and
// waited behind the turn, given back by a Stop: where ↑ brings it back, or into an
// empty box as it was typed. Never a token: Enter would say it to Claude as words.
for (const [what, draft] of [
  ['over a draft: the draft is as it was, and the command is where ↑ brings it back', 'a draft of his'],
  ['into an empty box: as it was typed, and Enter sends it as the command again', ''],
])
  test(`13T10: "/rename x" that waited, given back by a Stop ${what}`, async t => {
    const far = farSide({ ops: { user: { ok: true } } });
    const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
    t.after(() => v.session.close());
    const c = v.composer;
    const went = v.session.state.queue[0];
    went.text = '/rename x';
    went.images = [];
    types(v, cx, draft);
    reads(v, cx, ['c', lifecycle(went.uuid, 'cancelled')]);
    cx.elapse(0);
    await cx.settle();
    if (draft) {
      assert.equal(c.text(), draft);
      assert.equal(v.error, '"/rename x" was not carried out. It is kept: ↑ in an empty box brings it back.');
      assert.equal(c.sent[0], '/rename x');
      return;
    }
    assert.equal(c.text(), '/rename x');
    assert.equal(v.error ?? null, null);
    await enter(v, cx);
    assert.equal(ops(far, 'user').at(-1).text, '/rename x');
  });

// 13T7. A command that went with a file is words with a file, on both ways back: it
// comes into the box with its file, above the draft, and is not kept for ↑ without it.
test('13T7: "/deploy" sent with a picture, no answer, words typed since: back in the box above them with its picture, a token', async t => {
  const far = farSide({ ops: { user: NO_ANSWER } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.reattach({ there: '/far/shot.png', path: '/w/shot.png' });
  types(v, cx, '/deploy');
  c.picks.closed = 'slash|/deploy';
  const going = c.submit(cx, { person: true });
  types(v, cx, 'and then tell me what changed');
  await going;
  await cx.settle();
  assert.equal(ops(far, 'user').length, 1);
  assert.equal(c.said(), '/deploy\nand then tell me what changed');
  assert.equal(c.files.length, 1, 'its picture came with its words');
  noCommand(c, 'not sent');
  assert.equal(c.sent.includes('/deploy'), false, 'not kept for ↑ as a command');
  assert.equal(
    c.error,
    'Not sent: no answer (sending) "/deploy" stands in the box as a paste\'s token: Enter here says it to Claude as words, not as the command.'
  );
});

test('13T7: "/deploy" that waited with a picture, given back by a Stop over a draft: in the box above the draft with its picture, no command "not carried out"', async t => {
  farSide({ ops: { user: { ok: true } } });
  // (One message waits behind the turn: the fixture's.)
  const { v, cx } = await realPane({ fixture: 'interrupt.jsonl', until: 174 });
  t.after(() => v.session.close());
  const c = v.composer;
  const went = v.session.state.queue[0];
  went.text = '/deploy';
  went.images = [{ path: '/far/up/shot.png', local: null }];
  types(v, cx, 'a draft of his');
  reads(v, cx, ['c', lifecycle(went.uuid, 'cancelled')]);
  cx.elapse(0);
  await cx.settle();
  assert.equal(c.said(), '/deploy\na draft of his');
  assert.equal(c.files.length, 1, 'its picture came with its words');
  noCommand(c, 'given back');
  assert.doesNotMatch(String(v.error ?? ''), /carried out/);
  assert.equal(c.sent.includes('/deploy'), false, 'not kept for ↑ as a command');
});

test('13R1: a message of files alone ahead of a kept "!" draft that waited aside, above what the next pane holds: the draft is a token, and with the file off Enter sends words', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', 'rm these words');
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: '', uuid: 'f-1', files: [{ path: '/w/a.txt', there: '/far/up/1-a.txt' }] },
      { text: '!ls -la', pastes: [], draft: true, copies: [] },
    ])
  );
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  assert.equal(v.composer.said(), '!ls -la\nrm these words');
  noCommand(v.composer, 'the next pane');
  assert.match(v.error ?? '', /What you typed with "!" stands in the box as a paste's token: Enter here says it to Claude as words, not as a "!" line\.$/);
  assert.deepEqual(await sendsBare(far, v, cx), ['user']);
  assert.deepEqual(ops(far, 'bash'), []);
});

// 13T8. With no message ahead of it nothing was on its way, and nobody else says a
// line: the token is still said, by the start itself and by a late one.
const TOKEN_OF_A_LINE =
  'What you typed with "!" stands in the box as a paste\'s token: Enter here says it to Claude as words, not as a "!" line.';
const WAITED_ASIDE = JSON.stringify([{ text: '!ls -la', pastes: [], draft: true, copies: [] }]);

test('13T8: a kept "!" draft that waited aside, alone, above what the next pane holds: a token, and the line says what it is', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', 'rm these words');
  keeps.set('sending:t', WAITED_ASIDE);
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  assert.equal(v.composer.said(), '!ls -la\nrm these words');
  noCommand(v.composer, 'the next pane');
  assert.equal(v.error, TOKEN_OF_A_LINE);
  assert.deepEqual(await sendsBare(far, v, cx), ['user']);
  assert.deepEqual(ops(far, 'bash'), []);
});

test('13T8: the same read late, into a box that is still empty: a token above the kept draft, and the line says what it is', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  v.composer.late({ draft: 'rm these words', pastes: null, sending: WAITED_ASIDE }, cx);
  await cx.settle();
  assert.equal(v.composer.said(), '!ls -la\nrm these words');
  noCommand(v.composer, 'read late');
  assert.equal(v.error, TOKEN_OF_A_LINE);
  assert.deepEqual(await sendsBare(far, v, cx), ['user']);
  assert.deepEqual(ops(far, 'bash'), []);
});

// 13T2. The token is made of the draft's words with its pastes written out: made of
// the text as it stood, the paste's own token was words inside it, and its text was lost.
test('13T2: a kept "!" draft that holds a paste, made a token above the next pane\'s words: the paste\'s text is still what Enter sends', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  const { tokenOf } = await import('../mod/input.js');
  keeps.set('draft:t', 'rm these words');
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: '', uuid: 'f-1', files: [{ path: '/w/a.txt', there: '/far/up/1-a.txt' }] },
      { text: `!ls ${tokenOf(1, 'a\nb\nc')}`, pastes: [[1, 'a\nb\nc']], draft: true, copies: [] },
    ])
  );
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  assert.equal(v.composer.said(), '!ls a\nb\nc\nrm these words');
  noCommand(v.composer, 'the next pane');
  assert.deepEqual(await sendsBare(far, v, cx), ['user']);
  assert.equal(ops(far, 'user').at(-1).text, '!ls a\nb\nc\nrm these words');
  assert.deepEqual(ops(far, 'bash'), []);
});

test('nothing lands under words that begin as a shell line: a lone "!" in the box, given back by the log with one typed after it: that one goes above', async t => {
  const calls = [];
  const far = farSide({
    ops: { user: cmd => new Promise(resolve => calls.push({ cmd, resolve })), bash: { ok: true } },
  });
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  const c = v.composer;
  // "!" hangs; the next is taken; then "!" gets no answer and is back as he typed it.
  types(v, cx, '!');
  const first = c.submit(cx, { person: true });
  await cx.settle();
  types(v, cx, 'run the tests');
  const second = c.submit(cx, { person: true });
  await cx.settle();
  calls[1].resolve({ ok: true });
  await second;
  calls[0].resolve(NO_ANSWER);
  await first;
  await cx.settle();
  assert.equal(c.text(), '!');
  // The log: both had arrived, and a Stop gave both back.
  const [a, b] = calls.map(call => call.cmd.uuid);
  reads(
    v,
    cx,
    ['u', { type: 'user', uuid: a, text: '!', images: [], files: [] }],
    ['u', { type: 'user', uuid: b, text: 'run the tests', images: [], files: [] }],
    ['c', lifecycle(a, 'cancelled')],
    ['c', lifecycle(b, 'cancelled')]
  );
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  cx.frame(v);
  cx.elapse(0);
  await cx.settle();
  assert.equal(c.text(), 'run the tests\n!', 'above it, not under it');
  assert.notEqual(c.mode, 'bash');
  calls.length = 0;
  c.submit(cx, { person: true });
  await cx.settle();
  assert.deepEqual(ops(far, 'bash'), []);
});

// 13R2. A message that waits aside for an empty box is its pane's: asked by the ledger
// alone, a second pane of the conversation that started meanwhile was handed it too.
test('13R2: a named message that waits aside in one pane is not handed to a second pane that starts meanwhile: in one box, once', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  const one = await realPane(BUSY);
  t.after(() => one.v.session.close());
  types(one.v, one.cx, 'typed since');
  one.v.composer.late(
    { draft: null, pastes: null, sending: JSON.stringify([{ text: 'deploy it', uuid: 'M-1', files: [] }]) },
    one.cx
  );
  await one.cx.settle();
  assert.equal(one.v.composer.text(), 'typed since');
  const two = await realPane(BUSY);
  t.after(() => two.v.session.close());
  await two.cx.settle();
  assert.equal(two.v.composer.text(), '', 'the second pane has nothing of it');
  assert.equal(two.v.session.sent.has('M-1'), false);
  types(one.v, one.cx, '');
  await one.cx.settle();
  one.cx.elapse(10);
  await one.cx.settle();
  assert.equal(one.v.composer.text(), 'deploy it', 'it comes to the box of the pane it waited in');
});


// 13S4. What comes back as a command of the pane's, as typed, is one the pane does send
// to Claude Code as typed ("/rename x"). A row that begins as another of its commands
// was sent by no pane: it stood in an empty box as the command, and Enter ran it.
test('13S4: a given-back message that begins as a pane command the pane never sends is words: a token, and Enter runs no command', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true }, mode: { ok: true }, control: { ok: true } } });
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  const text = '/mode bypass\n\n\n\nplease go on';
  logged(v, cx, 'u', { type: 'user', uuid: 'elsewhere-9', text, images: [], files: [] });
  logged(v, cx, 'c', lifecycle('elsewhere-9', 'cancelled'));
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  noCommand(v.composer, 'given back');
  assert.equal(v.composer.said(), text);
  const before = far.asked.length;
  await enter(v, cx);
  assert.deepEqual(
    far.asked.slice(before).map(a => a.op).filter(Boolean),
    ['user'],
    'words for Claude, and nothing else asked of the daemon'
  );
});


test('13W1: a lone "!" given back by a Stop above a draft: a token, and a line says what it is for as long as it stands', async t => {
  farSide({ ops: { user: { ok: true } } });
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  types(v, cx, 'my draft');
  logged(v, cx, 'u', { type: 'user', uuid: 'elsewhere-3', text: '!', images: [], files: [] });
  logged(v, cx, 'c', lifecycle('elsewhere-3', 'cancelled'));
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  noCommand(v.composer, 'given back');
  assert.equal(v.composer.said(), '!\nmy draft');
  assert.equal(
    v.error,
    'What you typed with "!" stands in the box as a paste\'s token: Enter here says it to Claude as words, not as a "!" line.'
  );
  // The token gone, so is the line.
  types(v, cx, 'my draft');
  v.errorPassed(cx);
  assert.equal(v.error ?? null, null);
});


test("13P1: what the box says is remembered against its text and its pastes: a paste changed under the same token is read anew", async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  const { tokenOf } = await import('../mod/input.js');
  c.pastes.set(1, 'a\nb\nc');
  types(v, cx, `look ${tokenOf(1, 'a\nb\nc')} here`);
  c.pastes.set(1, 'a\nb\nc');
  assert.equal(c.said(), 'look a\nb\nc here');
  assert.equal(c.shown({ uuid: 'x', text: 'b\nc' }), true);
  assert.equal(c.said(), c.said());
  c.pastes.set(1, 'x\ny\nz');
  assert.equal(c.said(), 'look x\ny\nz here');
  assert.equal(c.shown({ uuid: 'x', text: 'b\nc' }), false);
  types(v, cx, 'other words');
  assert.equal(c.said(), 'other words');
  assert.equal(c.shown({ uuid: 'x', text: 'other' }), true);
});
