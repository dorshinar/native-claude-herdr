// tools/test.sh node test/main14-box.test.mjs
// Pass 14, the box's rule again: words the pane puts in the box, or leaves at its top,
// are never a shell line or a command with what stands under them.
// 14C1: a scripted send, a paste under way and a second one keyed behind it.
// 14C2: a command a pane that closed left on its way has the answer of every other
// command that comes back: where ↑ brings it back, not a token above the draft.
// 14C4: a path is words to `withAbove` too. 14C5: a quote under a name not listed yet.
// 14H1: a copy cut from the box's top leaves no "!" line or command of his next line.
// 14H2: a paste under way is a box that is not empty.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  holdClock,
  lifecycle,
  logged,
  realPane,
  storage,
} from './stubs/pane.mjs';

const { appHome } = await import('herdr');

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');
const { SCRIPTED, namesCommand } = await import('../mod/commands.js');
const { quoteText } = await import('../mod/quote.js');

holdClock();

const BUSY = { fixture: 'interrupt.jsonl', until: 172 }; // a turn runs
const NO_ANSWER = { ok: false, error: 'no answer (sending)' };
const DRAFT = 'and then tell me what changed';
const types = (v, cx, text) => {
  v.composer.setValue(text);
  v.composer.input.set_selected_range({ start: text.length, end: text.length });
  v.composer.changed(cx);
};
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
// The clipboard is still being read: a paste keyed now lands behind it. Answers what
// lets the read end, and the paste's own end.
function keyed(c, cx, text) {
  let land;
  const read = new Promise(resolve => (land = resolve)).then(() => {
    if (c.pasting === read) c.pasting = null;
  });
  c.pasting = read;
  return { land, done: text === null ? read : c.paste(cx, text) };
}

for (const second of ['!touch /tmp/ran-by-send', '/mode bypass'])
  test(`14C1: a scripted send behind a paste, and a second paste keyed before the first lands ("${second}"): nothing runs, the line says why`, async t => {
    const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
    const { v, cx } = await realPane();
    t.after(() => v.session.close());
    const c = v.composer;
    c.input.focus();
    const first = keyed(c, cx, null);
    const going = SCRIPTED.send(v, null, cx);
    await cx.settle();
    const landed = c.paste(cx, second);
    first.land();
    await going;
    await landed;
    await cx.settle();
    assert.deepEqual(
      far.asked
        .map(a => a.op)
        .filter(op => ['user', 'bash', 'control', 'mode'].includes(op)),
      []
    );
    assert.equal(c.text(), second, 'what was pasted is in the box');
    // (18R2: a paste keyed after the command is no part of what the command was for,
    // as one keyed after an Enter is none of that Enter's: 17R1's line. Before, the
    // command waited for it too, read the box anew and refused it as a command.)
    assert.equal(
      v.error,
      'Not sent: the paste was still being read. Look at the box, then press Enter again.'
    );
  });

for (const command of ['/deploy', '/rename new name', '/compact'])
  test(`14C2: "${command}" was on its way when the pane closed, and a draft was kept: the draft is the box, the command is where ↑ brings it back`, async t => {
    const far = farSide({ ops: { user: { ok: true } } });
    const keeps = storage();
    t.after(() => keeps.end());
    globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
    keeps.set('draft:t', DRAFT);
    keeps.set(
      'sending:t',
      JSON.stringify([{ text: command, uuid: 'M-1', files: [] }])
    );
    const { v, cx } = await realPane();
    t.after(() => v.session.close());
    await cx.settle();
    const c = v.composer;
    assert.equal(c.text(), DRAFT);
    assert.equal(c.sent[0], command);
    assert.equal(
      v.error,
      `"${command}" was on its way when the pane closed, and may or may not have arrived: look above. It is kept: ↑ in an empty box brings it back.`
    );
    await enter(v, cx);
    assert.deepEqual(
      ops(far, 'user').map(a => a.text),
      [DRAFT]
    );
  });

test('14C2: alone it is the box, as it was typed, and said as any message a pane left on its way', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set(
    'sending:t',
    JSON.stringify([{ text: '/rename new name', uuid: 'M-1', files: [] }])
  );
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  assert.equal(v.composer.text(), '/rename new name');
  assert.match(
    v.error,
    /^Back in the box: the pane closed while this was being sent\./
  );
});

test('14C2: two commands and a message left on their way: the message is the box, both commands are kept, and one line says both things', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: '/compact', uuid: 'M-1', files: [] },
      { text: 'look at the tests', uuid: 'M-2', files: [] },
      { text: '/deploy', uuid: 'M-3', files: [] },
    ])
  );
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  const c = v.composer;
  assert.equal(c.text(), 'look at the tests');
  assert.deepEqual(c.sent.slice(0, 2), ['/deploy', '/compact']);
  assert.match(
    v.error,
    /^Back in the box: the pane closed while this was being sent\..* "\/compact" and "\/deploy" were on their way when the pane closed/
  );
  assert.match(v.error, /They are kept: ↑ in an empty box brings them back\.$/);
});

test('14C2: the same for one that waited aside while the box was typed in', async t => {
  farSide({ ops: { user: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, 'words of this pane');
  c.late(
    {
      sending: JSON.stringify([{ text: '/deploy', uuid: 'M-1', files: [] }]),
      draft: DRAFT,
      pastes: '[]',
    },
    cx
  );
  assert.equal(c.text(), 'words of this pane');
  // The box is emptied: the kept draft comes, and the command does not stand above it.
  types(v, cx, '');
  cx.elapse(0);
  await cx.settle();
  assert.equal(c.said(), DRAFT);
  assert.equal(c.sent[0], '/deploy');
  assert.match(v.error, /^"\/deploy" was on its way when the pane closed/);
});

test('14C4: a sentence that begins with a path, not sent, above what was typed since: his words as he typed them, and no line calls it a command', async t => {
  let fail = true;
  const far = farSide({
    ops: { user: () => (fail ? NO_ANSWER : { ok: true }) },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, '/tmp/out.png looks wrong');
  c.picks.closed = 'slash|/tmp/out.png looks wrong';
  const going = c.submit(cx, { person: true });
  types(v, cx, DRAFT);
  await going;
  await cx.settle();
  assert.equal(c.text(), `/tmp/out.png looks wrong\n${DRAFT}`);
  assert.equal(c.error, 'Not sent: no answer (sending)');
  fail = false;
  await enter(v, cx);
  assert.equal(
    ops(far, 'user').at(-1).text,
    `/tmp/out.png looks wrong\n${DRAFT}`
  );
});

test('14C4: …and left on its way by a pane that closed, above the kept draft', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', DRAFT);
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: '/tmp/out.png looks wrong', uuid: 'M-1', files: [] },
    ])
  );
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  assert.equal(v.composer.text(), `/tmp/out.png looks wrong\n${DRAFT}`);
  assert.doesNotMatch(v.error, /token|command/);
});

test('14C4, 14C5: one answer to "is a command for Claude Code": listed, or shaped as a name; with `listed`, the shape only while nothing is listed', () => {
  const listed = [
    { name: 'compact' },
    { name: 'review', aliases: ['rv'] },
    { name: 'odd.name' },
  ];
  for (const text of [
    '/deploy',
    '/deploy now',
    '/plugin:skill x',
    '/mcp__s__p',
    '/rv this',
  ])
    assert.equal(namesCommand(text, listed), true, text);
  assert.equal(
    namesCommand('/odd.name x', listed),
    true,
    'a listed name of any shape'
  );
  for (const text of [
    '/tmp/out.png looks wrong',
    '/odd.name x',
    '/a/b',
    ' /deploy',
    '/',
    'hello',
    '!ls',
    '/rename x',
  ])
    assert.equal(namesCommand(text, []), false, text);
  assert.equal(
    namesCommand('/deploy now', listed, { listed: true }),
    false,
    'not listed, and a list is there'
  );
  assert.equal(
    namesCommand('/deploy now', [], { listed: true }),
    true,
    'no list yet'
  );
  assert.equal(namesCommand('/rv this', listed, { listed: true }), true);
});

test('14C5: before Claude Code has listed its commands, a quote does not go under "/deploy "', async t => {
  const far = farSide({ ops: { user: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  v.session.state.commands = [];
  types(v, cx, '/deploy ');
  c.picks.closed = 'slash|/deploy ';
  assert.equal(quoteText(v, 'rm the build folder\nand push', cx), false);
  assert.equal(c.text(), '/deploy ');
  assert.deepEqual(ops(far, 'user'), []);
});

for (const [under, what] of [
  ['!important: the build dir is what rm -rf build broke', 'bash'],
  ['/mode bypass is what I had set', 'control'],
  ['/deploy is what I ran', 'command'],
])
  test(`14H1: a copy cut from above "${under.slice(0, 14)}…" when its message arrived after all: an empty line stays above his line, and Enter says it to Claude as words`, async t => {
    let fail = true;
    const far = farSide({
      ops: {
        user: () => (fail ? NO_ANSWER : { ok: true }),
        bash: { ok: true },
      },
    });
    const { v, cx } = await realPane();
    t.after(() => v.session.close());
    const c = v.composer;
    types(v, cx, 'look at the failing test');
    await enter(v, cx);
    assert.match(c.error, /^Not sent/);
    const { uuid } = ops(far, 'user')[0];
    types(v, cx, `look at the failing test\n${under}`);
    assert.ok(c.copyOf(uuid), 'the copy has its mark');
    reads(v, cx, [
      'u',
      {
        type: 'user',
        uuid,
        text: 'look at the failing test',
        images: [],
        files: [],
      },
    ]);
    await cx.settle();
    cx.elapse(10);
    await cx.settle();
    assert.equal(c.text(), `\n${under}`);
    assert.equal(c.mode, null, `no ${what}`);
    assert.equal(
      v.error,
      'An empty line stands above what you typed: without it, Enter would take your first line for a command or a shell command.'
    );
    fail = false;
    const before = far.asked.length;
    await enter(v, cx);
    const went = far.asked.slice(before);
    assert.deepEqual(
      went.map(a => a.op),
      ['user']
    );
    assert.equal(went[0].text.trim(), under);
    assert.equal(
      /^[!/]/.test(went[0].text),
      false,
      'as words: not the first character'
    );
  });

test('14H1: plain words under the copy, or a box that began as a "!" line already: the copy goes with its line break, as ever', async t => {
  const far = farSide({ ops: { user: NO_ANSWER, bash: NO_ANSWER } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, 'look at the failing test');
  await enter(v, cx);
  const { uuid } = ops(far, 'user')[0];
  types(v, cx, 'look at the failing test\nand /tmp/x too');
  reads(v, cx, [
    'u',
    {
      type: 'user',
      uuid,
      text: 'look at the failing test',
      images: [],
      files: [],
    },
  ]);
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  assert.equal(c.text(), 'and /tmp/x too');
  assert.equal(
    c.opens('!ls\n!pwd', '!pwd'),
    false,
    'it was a shell line before'
  );
  assert.equal(
    c.opens('words\n/tmp/x.png shows it', '/tmp/x.png shows it'),
    false,
    'a path is words'
  );
  assert.equal(c.opens('words\n!pwd', '!pwd'), true);
});

const ERR = 'make: *** [all] Error 2\nrm -rf build && make';

test('14H2: a "!" line whose send gets no answer while a paste keyed into the empty box is under way: it is kept for ↑, and the paste lands as words', async t => {
  let answer;
  const far = farSide({
    ops: { bash: () => new Promise(r => (answer = r)), user: { ok: true } },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  types(v, cx, '!make test');
  const going = c.submit(cx, { person: true });
  await cx.settle();
  assert.equal(c.text(), '');
  const paste = keyed(c, cx, ERR);
  answer(NO_ANSWER);
  await going;
  await cx.settle();
  assert.equal(c.text(), '', 'not above what is on its way in');
  assert.equal(c.sent[0], '!make test');
  assert.match(
    v.error,
    /^Not run: no answer \(sending\)\. The shell command is kept: ↑ in an empty box brings it back\.$/
  );
  // (14W5: the box is not free while the paste is on its way in: the line stays.)
  v.errorPassed(cx);
  assert.match(v.error, /The shell command is kept/);
  paste.land();
  await paste.done;
  await cx.settle();
  assert.equal(c.said(), ERR);
  assert.equal(c.mode, null);
  const before = far.asked.length;
  await enter(v, cx);
  assert.deepEqual(
    far.asked.slice(before).map(a => a.op),
    ['user']
  );
});

test('14H2: a command given back by a Stop while a paste is under way: kept for ↑, not joined to what lands', async t => {
  farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const { v, cx } = await realPane(BUSY);
  t.after(() => v.session.close());
  const c = v.composer;
  const paste = keyed(c, cx, DRAFT);
  logged(v, cx, 'u', {
    type: 'user',
    uuid: 'elsewhere-1',
    text: '/deploy',
    images: [],
    files: [],
  });
  logged(v, cx, 'c', lifecycle('elsewhere-1', 'cancelled'));
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  assert.equal(c.text(), '');
  assert.equal(c.sent[0], '/deploy');
  paste.land();
  await paste.done;
  await cx.settle();
  assert.equal(c.text(), DRAFT);
});

test('14H2: words that come back above a paste under way: a "!" line that went as words (a file with it) is a token there, as above any words', async t => {
  let answer;
  const far = farSide({
    ops: { user: () => new Promise(r => (answer = r)), bash: { ok: true } },
  });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  c.files = [{ name: 'a.txt', path: '/w/a.txt', there: Promise.resolve('/there/a.txt') }];
  types(v, cx, '!see');
  const going = c.submit(cx, { person: true });
  await cx.settle();
  const paste = keyed(c, cx, 'rm -rf build');
  answer(NO_ANSWER);
  await going;
  await cx.settle();
  assert.equal(c.mode, null, 'no shell line for the paste to land in');
  paste.land();
  await paste.done;
  await cx.settle();
  assert.notEqual(c.mode, 'bash');
  const before = far.asked.length;
  answer = null;
  const again = c.submit(cx, { person: true });
  await cx.settle();
  answer?.({ ok: true });
  await again;
  assert.deepEqual(
    far.asked.slice(before).map(a => a.op),
    ['user']
  );
});

test('14H1: the words of a "no" that got through after all are taken from above his next line: the same empty line, the same Enter', async t => {
  const far = farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  const words = 'no, use the other file';
  types(v, cx, `${words}\n!ls is what I would run`);
  v.asks.back = { toolId: 'T-1', words, said: words, line: null };
  v.session.state.tools.set('T-1', { result: { content: `The user said: ${words}` } });
  v.asks.settleWords(cx);
  cx.elapse(0);
  await cx.settle();
  assert.equal(c.text(), '\n!ls is what I would run');
  assert.equal(c.mode, null);
  assert.match(v.error, /^An empty line stands above what you typed/);
  await enter(v, cx);
  assert.deepEqual(
    far.asked.map(a => a.op).filter(op => op === 'user' || op === 'bash'),
    ['user']
  );
  // Plain words under them: as ever.
  types(v, cx, `${words}\nand then the tests`);
  v.asks.back = { toolId: 'T-1', words, said: words, line: null };
  v.asks.settleWords(cx);
  cx.elapse(0);
  await cx.settle();
  assert.equal(c.text(), 'and then the tests');
});

// 14R1: "kept: ↑ in an empty box brings it back" holds across a reload.
const LONG = '/investigate why the log starts over under a waiting message';
async function reloaded(pane) {
  pane.cx.elapse(1500);
  await pane.cx.settle();
  pane.v.session.close();
  await pane.cx.settle();
  const next = await realPane();
  await next.cx.settle();
  return next;
}

test('14R1: a command a pane that closed left on its way, kept for ↑: the pane after the next reload has it too, under its name', async t => {
  const far = farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  keeps.set('draft:t', DRAFT);
  keeps.set('sending:t', JSON.stringify([{ text: LONG, uuid: 'M-1', files: [] }]));
  const a = await realPane();
  await a.cx.settle();
  assert.equal(a.v.composer.sent[0], LONG);
  assert.deepEqual(
    JSON.parse(keeps.get('sending:t')).map(m => [m.uuid, m.text, m.up]),
    [['M-1', LONG, true]]
  );
  const b = await reloaded(a);
  t.after(() => b.v.session.close());
  const c = b.v.composer;
  assert.equal(c.text(), DRAFT);
  assert.equal(c.sent[0], LONG, 'where ↑ brings it back, again');
  assert.match(b.v.error, /^"\/investigate .*" was sent, and nothing said that it arrived: look above\. It is kept: ↑/);
  // Brought back and sent, it is the same message: the daemon that has it takes no second.
  types(b.v, b.cx, '');
  types(b.v, b.cx, LONG);
  c.picks.closed = `slash|${LONG}`;
  await enter(b.v, b.cx);
  assert.deepEqual(
    ops(far, 'user').map(m => [m.uuid, m.text]),
    [['M-1', LONG]]
  );
  b.cx.elapse(1500);
  await b.cx.settle();
  assert.equal(JSON.parse(keeps.get('sending:t') ?? '[]').some(m => m.up), false, 'it went: kept no longer');
});

test('14R1: a command whose send got no answer, with words typed since, and a reload: still where ↑ brings it back', async t => {
  const far = farSide({ ops: { user: () => NO_ANSWER } });
  const keeps = storage();
  t.after(() => keeps.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const a = await realPane();
  types(a.v, a.cx, LONG);
  a.v.composer.picks.closed = `slash|${LONG}`;
  const going = a.v.composer.submit(a.cx, { person: true });
  types(a.v, a.cx, DRAFT);
  await going;
  await a.cx.settle();
  assert.match(a.v.error, /^Not sent: .* is kept: ↑ in an empty box brings it back\.$/);
  const { uuid } = ops(far, 'user')[0];
  const b = await reloaded(a);
  t.after(() => b.v.session.close());
  assert.equal(b.v.composer.text(), DRAFT);
  assert.equal(b.v.composer.sent[0], LONG);
  assert.equal(b.v.session.sent.get(uuid)?.up, true);
});

test('14R1: a "!" line whose run got no answer, with words typed since, and a reload: kept for ↑, and no shell line in the box', async t => {
  let answer;
  farSide({ ops: { bash: () => new Promise(r => (answer = r)), user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const a = await realPane();
  types(a.v, a.cx, '!make test');
  const going = a.v.composer.submit(a.cx, { person: true });
  await a.cx.settle();
  types(a.v, a.cx, DRAFT);
  answer(NO_ANSWER);
  await going;
  await a.cx.settle();
  const b = await reloaded(a);
  t.after(() => b.v.session.close());
  assert.equal(b.v.composer.text(), DRAFT);
  assert.equal(b.v.composer.mode, null);
  assert.equal(b.v.composer.sent[0], '!make test');
  assert.match(b.v.error, /^"!make test" was sent, and nothing said that it ran: look above\./);
});

test('14R1: …and into a pane whose box is empty it comes as it was typed', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('sending:t', JSON.stringify([{ text: '!make test', uuid: 'M-1', files: [], line: true, up: true }]));
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  assert.equal(v.composer.text(), '!make test');
  assert.equal(v.composer.mode, 'bash');
  assert.equal(v.session.sent.get('M-1')?.up, false);
});

test('14R2: the line of a command kept for ↑ goes when the log shows the message', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', DRAFT);
  keeps.set('sending:t', JSON.stringify([{ text: '/compact', uuid: 'M-1', files: [] }]));
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  assert.match(v.error, /^"\/compact" was on its way/);
  reads(v, cx, ['u', { type: 'user', uuid: 'M-1', text: '/compact', images: [], files: [] }]);
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  v.errorPassed(cx);
  assert.equal(v.error, null);
  cx.elapse(1500);
  await cx.settle();
  assert.equal(keeps.get('sending:t') ?? null, null, 'and it is kept no longer');
});

test('14S3: a quote does not go under a name Claude Code gave at its start only (a skill, a slash name), nor under a "/" alone left by a cut copy', async t => {
  farSide({ ops: { user: NO_ANSWER } });
  const { v } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  v.session.state.commands = [{ name: 'compact' }];
  v.session.state.session = { ...v.session.state.session, skills: ['my-skill'], slashNames: ['their-name'] };
  for (const text of ['/my-skill ', '/their-name x', '/compact '])
    assert.equal(c.commandIn(text), true, text);
  assert.equal(c.commandIn('/nonsense is'), false, 'a name nobody gave is words, as before');
  // 14S4: what a cut leaves at the box's top.
  assert.equal(c.opens('words\n/', '/'), true, 'the "/" list would open, and Enter take its pick');
  assert.equal(c.opens('words\n/co', '/co'), true);
  assert.equal(c.opens('words\n/x.y is a file', '/x.y is a file'), false);
  // 15S1, turned by 23T1: Enter takes the list's pick only where the list is drawn, and
  // none is for a name with a blank or a line break behind it: "/-clear " goes to
  // Claude Code, which reads it as words (it was a name being typed to Enter, /clear at
  // the list's top). A name shaped as a command's is one still, with the blank or without.
  for (const [rest, opens] of [
    ['/ ', false],
    ['/\n', false],
    ['/-clear ', false],
    ['/:clear\n', false],
    ['/-stop  ', false],
    ['/cle ', true],
    ['/-clear', true],
  ])
    assert.equal(c.opens(`words\n${rest}`, rest), opens, JSON.stringify(rest));
});

test('14S5: a kept entry whose files or pastes are no lists: the pane starts, and the words are in the box', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: 'one', uuid: 'M-1', files: 5 },
      { text: 'two', uuid: 'M-2', files: {}, pastes: 5 },
      { text: 'three', uuid: 'M-3', files: 'ab', pastes: [5] },
      { text: 'four', uuid: 'M-4', files: [null, 7] },
    ])
  );
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  assert.equal(v.composer.text(), 'one\ntwo\nthree\nfour');
  assert.deepEqual(v.composer.files, []);
});

test('15S2: a kept entry whose copies are no list of marks, or whose file has a path that is no text: the pane starts, and the words are in the box', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: 'one', uuid: 'M-1', copies: 5 },
      { text: 'two', uuid: 'M-2', copies: {} },
      { text: 'three', uuid: 'M-3', copies: [null, 7, { uuid: 'x', at: 'a', end: 2 }, { uuid: 'y', at: -1, end: 2 }] },
      { text: 'four', uuid: 'M-4', files: [{ path: 5 }, { path: {} }, { path: ['a'] }] },
    ])
  );
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  assert.equal(v.composer.text(), 'one\ntwo\nthree\nfour');
  assert.deepEqual(v.composer.files, []);
});

test('14Q2, 14Q3: the spellings Claude Code takes for a command that match no listed name as typed; and a name that begins with "-" or ":" is none', async () => {
  const { reads: read } = await import('../mod/commands.js');
  const listed = [{ name: 'frontend-skills:deslop' }, { name: 'github:review (MCP)' }, { name: 'compact' }];
  for (const text of ['/frontend-skills deslop the file', '/github:review (MCP) pr 12', '/compact now'])
    assert.equal(namesCommand(text, listed, { listed: true }), true, text);
  assert.equal(read('/frontend-skills deslop the file', { commands: listed }).known, true);
  for (const text of ['/frontend-skills other thing', '/github:review pr 12', '/frontend-skills'])
    assert.equal(namesCommand(text, listed, { listed: true }), false, text);
  for (const text of ['/-v is the flag', '/:x', '/-'])
    assert.equal(namesCommand(text, []), false, text);
  assert.equal(namesCommand('/_x', []), true);
});

test('14W2: the line of a message back in the box and of a command kept for ↑, joined: each half for as long as it holds', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', DRAFT);
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: 'look at the tests', uuid: 'M-2', files: [] },
      { text: '/compact', uuid: 'M-1', files: [] },
    ])
  );
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  const back = /^Back in the box: the pane closed while this was being sent\./;
  const kept = /"\/compact" was on its way when the pane closed, and may or may not have arrived: look above\. It is kept: ↑ in an empty box brings it back\.$/;
  assert.match(v.error, back);
  assert.match(v.error, kept);
  // The log shows the command: its half goes, the other stays.
  reads(v, cx, ['u', { type: 'user', uuid: 'M-1', text: '/compact', images: [], files: [] }]);
  await cx.settle();
  assert.match(v.error, back);
  assert.doesNotMatch(v.error, /compact/);
});

test('14W2: …and the other way: the message arrived and its copy went, the command is still kept', async t => {
  farSide({ ops: { user: { ok: true } } });
  const keeps = storage();
  t.after(() => keeps.end());
  keeps.set('draft:t', DRAFT);
  keeps.set(
    'sending:t',
    JSON.stringify([
      { text: 'look at the tests', uuid: 'M-2', files: [] },
      { text: '/compact', uuid: 'M-1', files: [] },
    ])
  );
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  await cx.settle();
  reads(v, cx, ['u', { type: 'user', uuid: 'M-2', text: 'look at the tests', images: [], files: [] }]);
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  assert.equal(v.composer.text(), DRAFT);
  v.errorPassed(cx);
  assert.match(v.error, /^"\/compact" was on its way/);
});

test('14W8: the line about the empty line goes when his first line is plain words', async t => {
  const far = farSide({ ops: { user: NO_ANSWER } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  types(v, cx, 'look at the failing test');
  await enter(v, cx);
  const { uuid } = ops(far, 'user')[0];
  types(v, cx, 'look at the failing test\n!ls');
  reads(v, cx, ['u', { type: 'user', uuid, text: 'look at the failing test', images: [], files: [] }]);
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
  assert.match(v.error, /^An empty line stands above/);
  types(v, cx, '\nrun ls for me');
  assert.equal(v.error, null);
});

// -- 15T9 ---------------------------------------------------------------------------------------

// (c39.)
test('15T9: the line about the empty line above goes when the box no longer begins with one, though what stands there would still run', async t => {
  farSide({ ops: { user: { ok: true }, bash: { ok: true } } });
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const c = v.composer;
  const words = 'no, use the other file';
  types(v, cx, `${words}\n!ls is what I would run`);
  v.asks.back = { toolId: 'T-1', words, said: words, line: null };
  v.session.state.tools.set('T-1', { result: { content: `The user said: ${words}` } });
  v.asks.settleWords(cx);
  cx.elapse(0);
  await cx.settle();
  assert.equal(c.text(), '\n!ls is what I would run');
  assert.match(v.error, /^An empty line stands above what you typed/);
  // He makes a blank of the line break: words, with no empty line above them.
  types(v, cx, ' !ls is what I would run');
  v.changed(cx);
  assert.equal(c.mode, null);
  assert.equal(v.error ?? null, null);
});

// (e15: a "!" line a pane before this one left for ↑ is known as a line on the ledger.)
test('15T9: what a closed pane left for ↑ is put on the ledger as what it was: a "!" line as a line, a message as none', async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  const found = [];
  const real = v.session.found.bind(v.session);
  v.session.found = entry => (found.push(entry), real(entry));
  v.composer.keepUp([
    { uuid: 'up-1', text: '!make test', line: true, shown: true, files: [] },
    { uuid: 'up-2', text: 'and then this', files: [{ path: '/w/a.txt' }] },
  ]);
  assert.deepEqual(
    found.map(m => [m.uuid, m.text, m.line, m.shown, m.up, m.attached]),
    [
      ['up-1', '!make test', true, true, true, []],
      ['up-2', 'and then this', false, false, true, [{ path: '/w/a.txt' }]],
    ]
  );
  assert.deepEqual(
    ['up-1', 'up-2'].map(uuid => v.session.sent.get(uuid)?.line),
    [true, false]
  );
});

// (e40: main.js `errorOf`.)
test('15T9: a line of several parts says those that hold, and goes when none does', async t => {
  farSide();
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  const holds = { one: true, two: true };
  v.errorOf([
    ['One.', () => holds.one],
    ['Two.', () => holds.two],
  ]);
  const said = () => (typeof v.error === 'function' ? v.error() : v.error);
  assert.equal(said(), 'One. Two.');
  holds.one = false;
  v.errorPassed(cx);
  assert.equal(said(), 'Two.');
  // The last part lets go: the line is gone, and a frame is asked for (read alone, the
  // line is empty either way: without the frame the words stay on screen until
  // something else draws the pane).
  let frames = 0;
  const counted = new Proxy(cx, {
    get: (o, k) => (k === 'notify' ? () => (frames += 1) : o[k]),
  });
  holds.two = false;
  v.errorPassed(counted);
  assert.deepEqual([v.error ?? null, frames], [null, 1]);
  v.errorPassed(counted);
  assert.equal(frames, 1, 'once');
});

// (e28, e30: held until now by box23-line and by older files alone. The ledger asked by itself.)
test('15T: one kept for ↑ is written to the kept file at once; of those in no box whose send got no answer only the ones kept for ↑ are kept on', async t => {
  farSide();
  const { v } = await realPane();
  t.after(() => v.session.close());
  const s = v.session;
  const entry = (uuid, more) =>
    s.enter({
      uuid,
      text: `words of ${uuid}`,
      images: [],
      files: [],
      attached: [],
      line: false,
      answer: 'none',
      box: false,
      up: false,
      log: null,
      ...more,
    });
  entry('gone');
  entry('up', { up: true });
  entry('waits', { answer: 'waiting' });
  const kept = () => s.unsettled().map(m => m.uuid).sort();
  assert.deepEqual(kept(), ['up', 'waits']);
  // Kept for ↑ from now on: said to whoever writes the file, once, and it is kept on.
  let told = 0;
  const keeper = s.keeper;
  s.keeper = () => {
    told += 1;
    keeper?.();
  };
  s.keptUp('gone');
  assert.deepEqual([s.sent.get('gone').up, told, kept()], [true, 1, ['gone', 'up', 'waits']]);
  s.keptUp('gone');
  s.keptUp('nowhere');
  assert.equal(told, 1, 'said once, and of nothing the ledger does not have');
});
