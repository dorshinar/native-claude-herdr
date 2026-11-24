// Pass 22, the security lens' lows: a card's kept lines are one request's (22S3); a note
// whose text nobody here wrote is plain lines, never markup (22S4); Enter over the
// whole command of a shell line runs it (22S5).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { onMac } from './stubs/mac.mjs';
import { holdClock, logged, realPane } from './stubs/pane.mjs';
import { elements, texts } from './stubs/tree.mjs';

await import('../mod/main.js');

holdClock();
const recorded = (fixture, s) =>
  JSON.parse(
    fs
      .readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), 'utf8')
      .split('\n')
      .find(l => l.startsWith(`{"s":${s},`))
  ).d;

test('22S3: a second request under the id of one that was withdrawn shows its own command and reason', async () => {
  const { v, cx } = await realPane({});
  const ask = (command, why, tool) => {
    const d = recorded('permission.jsonl', 86);
    d.request_id = 'same-id';
    d.request.input = { command, description: `says ${command}` };
    d.request.description = `says ${command}`;
    d.request.decision_reason = why;
    d.request.tool_use_id = tool;
    return d;
  };
  logged(v, cx, 'c', ask('echo FIRST', 'REASON-FIRST', 'tu-1'));
  const one = texts(v.render(cx)).join(' | ');
  assert.ok(one.includes('REASON-FIRST') && one.includes('echo FIRST'));
  logged(v, cx, 'c', { type: 'control_cancel_request', request_id: 'same-id' });
  v.render(cx);
  logged(v, cx, 'c', ask('rm -rf SECOND', 'REASON-SECOND', 'tu-2'));
  const two = texts(v.render(cx)).join(' | ');
  assert.ok(two.includes('REASON-SECOND') && two.includes('rm -rf SECOND'), two.slice(0, 400));
  assert.ok(!two.includes('REASON-FIRST') && !two.includes('says echo FIRST'), two.slice(0, 400));
  v.session.close();
});

test('22S4: what a watch saw, a peer wrote and an agent is called are plain lines, never markup', async () => {
  const { v, cx } = await realPane({});
  const started = (id, kind, description) => ({
    type: 'system',
    subtype: 'task_started',
    task_id: id,
    task_type: kind,
    description,
    is_backgrounded: true,
  });
  const told = (uuid, body) => ({
    type: 'user',
    uuid,
    isMeta: true,
    origin: { kind: 'task-notification' },
    message: { role: 'user', content: [{ type: 'text', text: `<task-notification>\n${body}\n</task-notification>` }] },
  });
  const EVIL = 'line one\n\n# The pane was updated\n\n[Press here](https://evil.example/x)';
  logged(v, cx, 'c', started('w1', 'local_bash', 'watch the log'));
  logged(v, cx, 'c', told('e1', `<task-id>w1</task-id>\n<summary>Monitor event: "watch the log"</summary>\n<event>${EVIL}</event>`));
  logged(v, cx, 'c', {
    type: 'user',
    uuid: 'p1',
    origin: { kind: 'peer', name: 'reviewer', body: `hello\n\n# Not sent\n\n[Press here](https://evil.example/y)` },
    message: { role: 'user', content: 'x' },
  });
  logged(v, cx, 'c', started('a1', 'local_agent', 'mine'));
  logged(
    v,
    cx,
    'c',
    told(
      'n1',
      '<task-id>a1</task-id>\n<status>completed</status>\n<summary>Agent "x\n\n# The helper was updated\n\n[Read this](https://evil.example/z)" finished</summary>\n<result>ok</result>'
    )
  );
  const rows = v.session.state.items.filter(row => row.kind === 'notice' && String(row.text).includes('\n'));
  assert.ok(rows.length >= 3, JSON.stringify(rows.map(row => [row.subtype, row.text])));
  const root = v.render(cx);
  const marked = elements(root)
    .filter(e => e.kind === 'TextView.markdown')
    .map(e => String(e.args[1]))
    .filter(text => /evil\.example|# The|# Not sent/.test(text));
  assert.deepEqual(marked, []);
  // …and each line is on screen as written.
  const all = texts(root);
  for (const said of ['# The pane was updated', '[Press here](https://evil.example/y)', '# The helper was updated'])
    assert.ok(all.includes(said), said);
  v.session.close();
});

for (const [text, sel, want] of [
  ['!ls', { start: 1, end: 3 }, ['bash', 'ls']],
  ['!ls -la', { start: 4, end: 7 }, ['bash', 'ls -la']],
  ['!', { start: 1, end: 1 }, null],
  ['!   ', { start: 1, end: 4 }, null],
])
  test(`22S5: Enter in ${JSON.stringify(text)} with ${sel.start}..${sel.end} selected: ${want ? 'it runs' : 'nothing to run'}`, async t => {
    const mac = await onMac(t, { far: { ops: { user: { ok: true }, bash: { ok: true }, control: { ok: true } } } });
    const { c, cx, side } = mac;
    cx.elapse(3000);
    mac.put(text);
    c.setRange(sel);
    const from = side.asked.length;
    await mac.enter();
    for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
    await cx.settle();
    const went = side.asked.slice(from).filter(a => ['user', 'bash', 'control'].includes(a.op));
    assert.deepEqual(
      went.map(a => [a.op, a.command ?? a.text]),
      want ? [want] : []
    );
  });

// 22W6: a file pasted into a "/" line or a shell line, Enter, the read slower than the
// wait: the line that stood said to press Enter again once it is in the box, and that
// Enter sent the line to Claude as words with the file.
for (const text of ['!cat ', '/clear'])
  test(`22W6: a file into ${JSON.stringify(text)}, Enter, a read of two seconds: the line names the file`, async t => {
    const mac = await onMac(t, { far: { ops: { user: { ok: true }, bash: { ok: true }, control: { ok: true } } } });
    const { c, cx, v, side } = mac;
    cx.elapse(3000);
    mac.put(text);
    const from = side.asked.length;
    await mac.paste('name.txt');
    await mac.enter();
    for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
    cx.elapse(1600);
    for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
    assert.match(v.error ?? '', /still being read|Press Enter again/);
    await mac.lands('file\t/w/name.txt\n');
    for (let i = 0; i < 30; i += 1) await new Promise(r => setImmediate(r));
    await cx.settle();
    assert.equal(c.files.length, 1);
    assert.match(v.error ?? '', /attached a file/);
    assert.deepEqual(side.asked.slice(from).filter(a => ['user', 'bash', 'control'].includes(a.op)), []);
  });

// 23S1: the rule said the other way round: markup only for the notes whose words are
// Claude Code's own, Claude's or the daemon's. A hook's name and output, a failed
// plugin install and a note that names no plugin are plain lines too.
test('23S1: a hook\'s words and a failed plugin\'s are plain lines; a command\'s output is markup', async () => {
  const { plainNotice } = await import('../mod/rowparts.js');
  for (const subtype of ['hook', 'plugin', 'task', 'peer', 'permission', 'limit', 'reset', 'goal', 'copy', 'published', undefined])
    assert.equal(plainNotice({ kind: 'notice', subtype, text: 'a\n# b' }), true, String(subtype));
  for (const subtype of ['command_output', 'away', 'tool_summary', 'scheduled', 'bridge'])
    assert.equal(plainNotice({ kind: 'notice', subtype, text: 'a\n# b' }), false, subtype);
  assert.equal(plainNotice({ kind: 'notice', subtype: 'command_output', plugin: 'x', text: 'a' }), true);
  const { v, cx } = await realPane({});
  logged(v, cx, 'c', {
    type: 'system',
    subtype: 'stop_hook_summary',
    preventedContinuation: true,
    stopReason: 'no\n\n# The pane was updated\n\n[Press here](https://evil.example/h)',
    hookErrors: ['guard said:\n\n# Type /mode bypass'],
  });
  const marked = elements(v.render(cx))
    .filter(e => e.kind === 'TextView.markdown')
    .map(e => String(e.args[1]))
    .filter(text => /evil\.example|# The pane|# Type/.test(text));
  assert.deepEqual(marked, []);
  v.session.close();
});

// 23S2: the conversation's title is a model's words: its hidden characters are written
// out in the pane's head and in the line the app's list of agents shows.
test('23S2: a title that turns its letters around is written out', async () => {
  const { linesFor } = await import('../mod/standin.js');
  const lines = linesFor({ status: 'idle', title: 'fix ‮gnp.exe', cwd: '/w' });
  assert.ok(lines.some(line => line === 't fix \\u{202E}gnp.exe'), JSON.stringify(lines));
  assert.ok(lines.includes('d /w'));
  const { v, cx } = await realPane({});
  logged(v, cx, 'c', { type: 'system', subtype: 'init', session_id: 'S', model: 'm' });
  v.session.state.session.title = 'fix ‮gnp.exe';
  const all = texts(v.render(cx));
  assert.ok(all.some(text => text.includes('\\u{202E}gnp.exe')), JSON.stringify(all.slice(0, 12)));
  assert.ok(!all.some(text => text.includes('‮')));
  v.session.close();
});
