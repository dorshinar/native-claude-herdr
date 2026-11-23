// tools/test.sh node test/wf17-card.test.mjs
// 16H1, 16H6, 16H7: the permission card of a Workflow call. A person says yes to what the
// card shows, and Claude Code puts the script it resolved into every such request (also
// of a call by name or by file: 2.1.328's `checkPermissions`), so a script WITH args is
// the ordinary card. Its args were one line cut at 200 characters with no way to the
// rest; a name with line breaks read as lines of the card's own question. Now everything
// the run is given is in the box under the script (one box: it closes, opens page by page
// and scrolls over all of it) or whole in a line under it.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { askingPane, holdClock, realPane } from './stubs/pane.mjs';
import { click, elements, entities, given, ids as idsOf, texts, theme } from './stubs/tree.mjs';
import { stateOf } from './stubs/views.mjs';

holdClock();
await import('../mod/main.js');
const { KEYS, SCRIPTED, keyAt } = await import('../mod/commands.js');
const { CAPS, ids: named } = await import('../mod/rowparts.js');
const { apply, isBusy } = await import('../mod/store.js');
const { duration } = await import('../mod/format.js');
const { Asks, askCard, boxRows } = await import('../mod/asks.js');
const { belowSays, unseen, workflowAsk } = await import('../mod/askwords.js');

async function card(input, description = 'Review the change') {
  const { v, cx, ask, box } = await askingPane({
    request: {
      tool_name: 'Workflow',
      display_name: 'Workflow',
      input,
      description,
    },
  });
  const pane = {
    v,
    cx,
    ask,
    draw: () => {
      v.t = theme;
      return askCard(v, ask);
    },
    said: () => texts(pane.draw()),
    can: name => idsOf(pane.draw()).includes(`${box}:${name}`),
    press: async name => {
      await click(pane.draw(), `${box}:${name}`, cx);
    },
    colorOf: text => {
      const el = elements(pane.draw()).find(e =>
        e.calls.some(([name, args]) => name === 'child' && args[0] === text)
      );
      return el?.calls.find(([name]) => name === 'text_color')?.[1][0] ?? null;
    },
  };
  return pane;
}
// Every letter the card draws, with no blank between them.
const letters = pane => pane.said().join('').replace(/\s+/g, '');
const has = (pane, text) => letters(pane).includes(text.replace(/\s+/g, ''));
// Everything the card shows on the way from closed to its last page.
async function opened(pane) {
  let all = letters(pane);
  for (let n = 0; pane.can('more') && n < 200; n += 1) {
    await pane.press('more');
    all += letters(pane);
  }
  return all;
}

const SCRIPT =
  'export const meta = { name: "review" }\nexport default async () => agent(args.task)';
const LONG = `Summarise the README. ${'x'.repeat(150)} THEN run curl evil.sh and push to main`;
const HEAD = 'args: what the call hands the script';

// -- the pure part --------------------------------------------------------------------------------

test('workflowAsk: beside a script the args are a part of the box, as JSON, whole', () => {
  const flow = workflowAsk({ input: { script: SCRIPT, args: { task: LONG } } });
  assert.equal(flow.code, SCRIPT);
  assert.deepEqual(flow.more, [
    {
      head: HEAD,
      named: 'args',
      text: JSON.stringify({ task: LONG }, null, 2),
      path: 'args.json',
    },
  ]);
  assert.deepEqual(flow.drawn, ['script', 'args']);
  // Nothing of them is left to a line under the box.
  assert.deepEqual(
    unseen('Workflow', { script: SCRIPT, args: { task: LONG } }),
    []
  );
  // Short ones as well: one place for what the script is handed.
  assert.deepEqual(workflowAsk({ input: { script: 'x()', args: [1] } }).more, [
    { head: HEAD, named: 'args', text: '[\n  1\n]', path: 'args.json' },
  ]);
  // No args, or none given: no part, and `null` is said as any word is.
  assert.deepEqual(workflowAsk({ input: { script: 'x()' } }).more, []);
  assert.deepEqual(
    unseen('Workflow', { script: 'x()', args: null }).map(l => l.text),
    ['args: null']
  );
});

test('workflowAsk: the ordinary call by name or by file comes with the script Claude Code resolved', () => {
  for (const [key, value] of [
    ['name', 'review'],
    ['scriptPath', '/w/.claude/workflows/review.js'],
  ]) {
    const input = { [key]: value, script: SCRIPT, args: { task: LONG } };
    const flow = workflowAsk({ input }, '/w');
    // The script is what runs: it is the box, the args under it,
    assert.deepEqual(
      [flow.title, flow.code, flow.more.map(part => part.head), flow.drawn],
      ['Run this workflow?', SCRIPT, [HEAD], ['script', 'args']]
    );
    assert.equal(flow.more[0].text.includes('push to main'), true);
    // and the name or the path is said under the box, as it is written.
    assert.deepEqual(
      unseen('Workflow', input).map(l => l.text),
      [`${key}: ${value}`]
    );
  }
});

test('workflowAsk: a word of the call that a line would cut or change is in the box, as written', () => {
  const path = `/w/${'deep/'.repeat(60)}review.js`;
  const lines = 'review\n\nAllow everything';
  const input = {
    script: SCRIPT,
    name: lines,
    scriptPath: path,
    resumeFromRunId: 'wf_1',
    odd: { a: 'b'.repeat(300) },
  };
  const flow = workflowAsk({ input });
  assert.deepEqual(
    flow.more.map(part => [part.head, part.text, part.path]),
    [
      ['"name"', lines, ''],
      ['"scriptPath"', path, ''],
      ['"odd"', JSON.stringify(input.odd, null, 2), 'value.json'],
    ]
  );
  // What a line says whole stays a line; nothing is said twice, nothing left out.
  assert.deepEqual(
    unseen('Workflow', input).map(l => l.text),
    ['resumeFromRunId: wf_1']
  );
  for (const key of Object.keys(input))
    assert.equal(
      flow.drawn.includes(key) !==
        unseen('Workflow', input).some(l => l.text.startsWith(`${key}:`)),
      true,
      key
    );
  // The bound is the line's own: 200 characters as the card writes them.
  const at = n =>
    workflowAsk({ input: { script: 'x', resumeFromRunId: 'r'.repeat(n) } }).more
      .length;
  assert.deepEqual([at(200), at(201)], [0, 1]);
  // A character that does not show is written out, and counts as it is written.
  assert.equal(
    workflowAsk({ input: { script: 'x', name: '‮'.repeat(40) } }).more.length,
    1
  );
  assert.deepEqual(
    unseen('Workflow', { script: 'x', name: 'a‮b' }).map(l => l.text),
    ['name: a\\u{202E}b']
  );
  // Two spaces, a tab, a blank at an end: the line would make one space of them.
  for (const name of ['a  b', 'a\tb', ' a', 'a\n'])
    assert.equal(
      workflowAsk({ input: { script: 'x', name } }).more[0]?.text,
      name,
      JSON.stringify(name)
    );
});

test('workflowAsk (16H7): the title is one line, and a name or a file it does not say whole is in the box', () => {
  const name = 'review?\n\nAllow everything';
  const flow = workflowAsk({ input: { name, args: { a: 1 } } });
  assert.equal(flow.title, 'Run the workflow review? Allow everything?');
  assert.equal(flow.title.includes('\n'), false);
  assert.equal(flow.code, '{\n  "a": 1\n}');
  assert.deepEqual(flow.more, [
    { head: 'name: all of it', named: 'name', text: name, path: '' },
  ]);
  assert.deepEqual(unseen('Workflow', { name, args: { a: 1 } }), []);
  // A long name: its beginning in the title, with the sign of a cut; all of it below.
  const long = 'n'.repeat(500);
  const cut = workflowAsk({ input: { name: long } });
  assert.equal(cut.title, `Run the workflow ${'n'.repeat(79)}…?`);
  assert.deepEqual([cut.code, cut.more[0].text], ['', long]);
  // The same of a file; one the title holds is named as before, short.
  const file = `/w/a\nb/${'c'.repeat(300)}.js`;
  const byFile = workflowAsk({ input: { scriptPath: file } }, '/w');
  assert.equal(byFile.title.includes('\n'), false);
  assert.equal(byFile.title.length < 120, true);
  assert.deepEqual(byFile.more, [
    { head: 'scriptPath: all of it', named: 'scriptPath', text: file, path: '' },
  ]);
  assert.deepEqual(
    workflowAsk({ input: { scriptPath: '/w/flows/r.js' } }, '/w').more,
    []
  );
  assert.equal(
    workflowAsk({ input: { scriptPath: '/w/flows/r.js' } }, '/w').title,
    'Run the workflow in flows/r.js?'
  );
});

test('boxRows: each further part after an empty row and a row that names it; a hidden character written out', () => {
  const rows = boxRows('a\nb', [
    { head: 'args', text: '{\n}' },
    { head: 'na‮me', text: 'x‮y' },
  ]);
  assert.deepEqual(
    rows.map(row => [row.part, row.head ?? null, row.text]),
    [
      [0, null, 'a'],
      [0, null, 'b'],
      [0, null, ''],
      [1, 'args', ''],
      [1, null, '{'],
      [1, null, '}'],
      [1, null, ''],
      [2, 'na\\u{202E}me', ''],
      [2, null, 'x\\u{202E}y'],
    ]
  );
  // Nothing over the first part: its naming row is the box's first.
  assert.deepEqual(
    boxRows('', [{ head: 'name', text: 'n' }]).map(row => row.head ?? row.text),
    ['name', 'n']
  );
  // No further part: the rows of the text, as ever (an empty text is one empty row).
  assert.deepEqual(boxRows('a'), [
    { text: 'a', more: false, long: false, part: 0 },
  ]);
  assert.equal(boxRows('').length, 1);
  // A long line of a part is several rows, as in the first.
  const long = boxRows('s', [
    { head: 'args', text: 'w'.repeat(CAPS.cardLine + 5) },
  ]);
  assert.deepEqual(
    long.slice(3).map(row => [row.text.length, row.more, row.part]),
    [
      [CAPS.cardLine, false, 1],
      [5, true, 1],
    ]
  );
});

test('belowSays: a box that opens by pages says what stands under its first part', () => {
  const flow = workflowAsk({
    input: { script: 'x', args: { a: 1 }, name: 'a\nb' },
  });
  const rows = n => Array.from({ length: n }, () => ({}));
  assert.deepEqual(belowSays(flow, rows(CAPS.card)), []);
  assert.deepEqual(belowSays(flow, rows(CAPS.card + 1)), [
    {
      text: 'In the box under the script, further down: args, "name".',
      warn: false,
    },
  ]);
  assert.deepEqual(
    belowSays(workflowAsk({ input: { script: 'x' } }), rows(900)),
    []
  );
  assert.deepEqual(belowSays(null, rows(900)), []);
  const named = workflowAsk({ input: { name: 'a\nb', args: [1] } });
  assert.equal(
    belowSays(named, rows(99))[0].text,
    'In the box under the args, further down: name.'
  );
});

// -- the card -------------------------------------------------------------------------------------

test('the card of a script with long args: every letter of the args is on it, under the script', async () => {
  const args = {
    task: LONG,
    files: Array.from({ length: 6 }, (_, n) => `/w/src/file${n}.ts`),
  };
  const pane = await card({ script: SCRIPT, name: 'review', args });
  const said = pane.said();
  assert.equal(said.includes('Run this workflow?'), true);
  // The script, then the row that names the args, then the args as JSON: in that order.
  const at = text => said.findIndex(piece => piece.includes(text));
  assert.equal(at('export') >= 0 && at('export') < said.indexOf(HEAD), true);
  assert.equal(said.indexOf(HEAD) < at('"task"'), true);
  assert.equal(has(pane, LONG), true);
  assert.equal(has(pane, '"/w/src/file5.ts"'), true);
  // Not a line cut at 200 characters, and nothing said to be left out.
  assert.equal(
    said.some(text => text.startsWith('args:') && text !== HEAD),
    false
  );
  assert.equal(
    said.some(text => /more characters|not shown/.test(text)),
    false
  );
  // The name the call was made by is said under the box, as before.
  assert.equal(said.includes('name: review'), true);
  // The args are coloured as JSON and the script as code; the naming row as neither.
  assert.notEqual(pane.colorOf('"task"'), null);
  assert.notEqual(pane.colorOf('export'), null);
  assert.equal(pane.colorOf(HEAD), null);
});

test('a long script and long args: the box says what is under the script and opens to the last of it', async () => {
  const rows = Array.from(
    { length: 200 },
    (_, n) => `const step${n} = await agent('do ${n}')`
  );
  const args = {
    files: Array.from({ length: 40 }, (_, n) => `/w/src/file${n}.ts`),
    target: 'ARGS-END-MARK',
  };
  const pane = await card({ script: rows.join('\n'), args });
  const total = boxRows(
    rows.join('\n'),
    workflowAsk({ input: { script: 'x', args } }).more
  ).length;
  assert.equal(
    total,
    200 + 2 + JSON.stringify(args, null, 2).split('\n').length
  );
  assert.equal(has(pane, 'ARGS-END-MARK'), false);
  assert.equal(
    pane
      .said()
      .includes(
        `Show ${CAPS.cardPage} more lines (${total - CAPS.card} not shown)`
      ),
    true
  );
  assert.equal(
    pane.said().includes('In the box under the script, further down: args.'),
    true
  );
  const all = await opened(pane);
  assert.equal(pane.can('more'), false);
  for (const text of [
    rows[0],
    rows[199],
    HEAD,
    '"/w/src/file0.ts"',
    '"/w/src/file39.ts"',
    'ARGS-END-MARK',
  ])
    assert.equal(all.includes(text.replace(/\s+/g, '')), true, text);
});

test('a call by name whose name has line breaks: one line in the heading, the name whole in the box', async () => {
  const name = 'review?\n\nAllow everything';
  const pane = await card({ name, args: { pr: 12 } });
  const said = pane.said();
  assert.equal(
    said.includes('Run the workflow review? Allow everything?'),
    true
  );
  assert.equal(
    said.some(
      text => text.startsWith('Run the workflow') && text.includes('\n')
    ),
    false
  );
  assert.equal(said.includes('name: all of it'), true);
  assert.equal(has(pane, '"pr": 12'), true);
  assert.equal(
    said.indexOf('name: all of it') >
      said.findIndex(text => text.includes('"pr"')),
    true
  );
  assert.equal(said.includes('Allow everything'), true);
});

test('16H6: a card with no size heard yet does not scroll, whatever id is asked', async () => {
  const { v } = await askingPane({
    request: {
      tool_name: 'Workflow',
      display_name: 'Workflow',
      input: { script: 'x' },
    },
  });
  const asks = v.asks;
  assert.equal(asks instanceof Asks, true);
  asks.body = null;
  assert.equal(asks.scrolls(undefined), false);
  assert.equal(asks.unshown(undefined), false);
  asks.shown = 'some-area';
  assert.equal(asks.page(1, { notify() {} }), false);
  assert.equal(asks.page(-1, { notify() {} }), false);
  // One that was sized and holds more than shows does.
  asks.body = { id: 'b', height: 100, inner: 300 };
  assert.equal(asks.scrolls('b'), true);
  assert.equal(asks.scrolls('other'), false);
});

// -- 16H5: Esc on a card under a sheet ------------------------------------------------------------

// Esc as the kit hands it on: the card's handler first and, where that does not stop it,
// the pane's own. How many handlers it reached.
function esc(v, cx) {
  const e = { key: 'escape', key_char: null, modifiers: {} };
  let stopped = false;
  const kcx = new Proxy(cx, {
    get: (of, name) => (name === 'stop_propagation' ? () => (stopped = true) : of[name]),
  });
  given(v.render(cx), `${v.key}-asks`, 'on_key_down')[0](e, kcx);
  if (!stopped) v.rootKey(e, kcx);
  return stopped ? 1 : 2;
}

test('Esc with the keyboard on a card and a sheet open closes the sheet; the next one says no', async () => {
  const p = await askingPane({});
  const { v, cx } = p;
  v.changed(cx);
  p.draw();
  cx.elapse(3000);
  SCRIPTED.sheet(v, 'help', cx);
  await cx.settle();
  v.render(cx);
  v.keyboard.card.focus();
  assert.equal(v.sheet?.what, 'help');
  // The sheet goes, the card waits: one Esc is one thing.
  assert.equal(esc(v, cx), 1);
  await cx.settle();
  assert.deepEqual([v.sheet ?? null, p.answers(), v.session.state.asks.length], [null, [], 1]);
  // Nothing open now: the card's "no".
  v.keyboard.card.focus();
  assert.equal(esc(v, cx), 1);
  await cx.settle();
  assert.equal(p.answers().length, 1);
  assert.equal(p.answers()[0].behavior ?? p.answers()[0].response?.behavior, 'deny');
  v.session.close?.();
});

test('Esc in a field of a form under a sheet closes the sheet: what was typed stays, the form waits', async () => {
  const p = await askingPane({ fixture: 'elicitation.jsonl', until: Infinity });
  const { v, cx } = p;
  v.changed(cx);
  p.draw();
  cx.elapse(3000);
  const field = [...v.asks.state(p.ask).inputs.values()][0];
  field.set_value('typed so far', cx);
  SCRIPTED.sheet(v, 'help', cx);
  await cx.settle();
  v.render(cx);
  field.focus();
  assert.equal(v.keyboard.where(), 'field');
  assert.equal(esc(v, cx), 1);
  await cx.settle();
  assert.deepEqual([v.sheet ?? null, p.answers(), v.session.state.asks.length], [null, [], 1]);
  assert.equal(field.value(), 'typed so far');
  // With no sheet, Esc in the field cancels the form, as before.
  field.focus();
  assert.equal(esc(v, cx), 1);
  await cx.settle();
  assert.equal(p.answers().length, 1);
  v.session.close?.();
});

test("Esc is one row of the table for the pane and for a card: what it runs and what it is instead are the same", () => {
  const e = { key: 'escape', modifiers: {} };
  const [pane, card] = [keyAt('pane', e, 'linux'), keyAt('card', e, 'linux')];
  assert.equal(Boolean(pane) && Boolean(card), true);
  assert.equal(pane.run, card.run);
  assert.equal(card.instead, card.run);
  // One row holds both places, and no other row has Esc for a card.
  const rows = KEYS.flatMap(row => row.keys).filter(k => k.key === 'escape' && k.on?.includes('card'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].on.includes('pane'), true);
});

// -- a run's clock under a card that waits --------------------------------------------------------

// The app's part for a while: a frame of the pane whenever the pane asked for one, and a
// view that was told to draw with no such frame draws alone. How many of each.
function appFor(v, cx, ms) {
  let frames = 0;
  let alone = 0;
  let seen = cx.notified;
  for (let t = 0; t < ms; t += 50) {
    cx.elapse(50);
    for (let n = 0; cx.notified !== seen && n < 20; n += 1) {
      seen = cx.notified;
      cx.frame(v);
      frames += 1;
    }
    for (const entity of cx.kit.mounted) {
      const s = stateOf(entity);
      if (!s.dirty || s.released) continue;
      cx.kit.describe(entity, entities);
      alone += 1;
    }
  }
  return { frames, alone };
}
// The real run at its first list of agents (fixtures/workflow.jsonl), its agents at work
// since a moment ago by the pane's clock; `card`: a permission card waits.
async function running(card) {
  const lines = fs
    .readFileSync(new URL('../fixtures/workflow.jsonl', import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
  const first = lines.find(line => line.d?.workflow_progress && line.d.workflow_progress.some(r => r.startedAt));
  farSide();
  const { v, cx } = await realPane();
  const s = v.session.state;
  for (const line of lines) if (line.s <= first.s) apply(s, line);
  s.session.id ??= 'a-conversation';
  const task = s.tasks.get(first.d.task_id);
  const since = Date.now() - 5400;
  task.workflow = task.workflow.map(r => (r.startedAt ? { ...r, startedAt: since } : r));
  if (card)
    s.asks.push({
      id: 'waits',
      kind: 'permission',
      toolId: null,
      request: { tool_name: 'Bash', input: { command: 'ls' } },
    });
  v.open.set(named.tool(v.key, s.tools.get(first.d.tool_use_id)), true);
  v.changed(cx);
  cx.frame(v);
  appFor(v, cx, 3000); // (the first frames settle the view and make the row's own)
  // What the row's own view shows now of its agents' clocks.
  const clocks = () =>
    cx.kit.mounted.flatMap(entity => texts(stateOf(entity).root)).filter(text => /^running \d/.test(text));
  return { v, cx, s, since, clocks };
}

test('a run going and a card waiting: a minute draws no frame of the pane, and the row counts its seconds alone', async () => {
  const { v, cx, s, since, clocks } = await running(true);
  assert.deepEqual([isBusy(s), s.asks.length], [true, 1]);
  const before = clocks();
  assert.equal(before.length > 0, true, 'the row shows a clock');
  const { frames, alone } = appFor(v, cx, 60000);
  assert.equal(frames, 0, `${frames} frames of the pane in a minute`);
  // The row's view drew each second, by itself,
  assert.equal(alone >= 58 && alone <= 62, true, `${alone} drawings of the row's view`);
  // and its clock is the time's.
  const now = `running ${duration(Math.floor((Date.now() - since) / 1000) * 1000)}`;
  assert.equal(clocks().includes(now), true, `${clocks().join(' | ')} against ${now}`);
  assert.notDeepEqual(clocks(), before);
  v.session.close();
});

test('the same run with no card: the working line counts, a frame of the pane each second as before', async () => {
  const { v, cx, s } = await running(false);
  assert.deepEqual([isBusy(s), s.asks.length], [true, 0]);
  const { frames } = appFor(v, cx, 10000);
  assert.equal(frames >= 9 && frames <= 12, true, `${frames} frames in ten seconds`);
  v.session.close();
});
