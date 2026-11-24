// What covers the transcript: every sheet opened on a real pane over a scripted far side
// and read back from what was built. `golden/sheets.json` holds the words of each, so a
// change in how sheets are opened or framed shows as a change in what one says.
// (UPDATE_GOLDEN=1 writes that file anew: look at its diff before keeping it.)
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { LOST, REFUSED, farSide } from './stubs/far.mjs';
import { ANSWERS, BRIDGE, OPENED, OPS, STATES } from './stubs/sheet-data.mjs';
import { letGo, realPane, stood } from './stubs/pane.mjs';
import { click, elements, given, ids, texts, theme } from './stubs/tree.mjs';

// Times in the drawings ("3h ago", "resets in 2h") are told from one fixed moment.
const NOW = Date.parse('2026-11-18T12:00:00Z');
Date.now = () => NOW;

await import('../mod/main.js');
const { SHEETS, sheetKey, sheetView } = await import('../mod/sheet.js');

// The sheet that covers the transcript, by name; its list's pick.
const shown = v => v.sheet?.what ?? null;
const pickOf = v => v.sheet.pick;

// (The Conversation sheet names the helper by the pane's slot, "mc-<slot>": said
// here as of the slot "t", which is what the kept words hold.)
const said = v =>
  texts(sheetView(v, theme)).map(text => text.replaceAll(v.key, 'mc-t'));
const key = (v, cx, name) => {
  sheetKey(stood(v), { key: name }, cx);
  letGo(v, cx, name);
};
// Each sheet's command, as typed.
const COMMANDS = [
  'resume',
  'status',
  'tasks',
  'usage',
  'context',
  'rewind',
  'help',
  'mcp',
  'permissions',
  'hooks',
  'memory',
  'diff',
  'skills',
  'agents',
  'plugin',
  'todos',
  'config',
  'sandbox',
  'chrome',
  'release-notes',
  'stats',
  'color',
  'rename',
];

async function opened(name, { fixture, far = {}, args = '' } = {}) {
  const side = farSide({ control: ANSWERS, bridge: BRIDGE, ops: OPS, ...far });
  const { v, cx } = await realPane({ fixture });
  await v.runLocal(name, args, cx);
  await cx.settle();
  return { v, cx, far: side };
}

// Sheets that are opened by something else than their command.
const OTHERS = {
  async file() {
    const pane = await opened('help');
    pane.v.openFile(pane.cx, 'src/a.js', 3);
    await pane.cx.settle();
    return pane;
  },
  async 'file missing'() {
    const pane = await opened('help');
    globalThis.__readTextFile = async () => null;
    try {
      pane.v.openFile(pane.cx, '/nowhere/a.js', null);
      await pane.cx.settle();
    } finally {
      globalThis.__readTextFile = undefined;
    }
    return pane;
  },
  async btw() {
    return opened('btw', { args: 'what is this?' });
  },
  async trust() {
    const pane = await opened('help');
    await pane.v.changeFolder('/x', pane.cx);
    return pane;
  },
  // A 1M model whose window the person's settings set to 600k: the sheet says whose number it is.
  async 'context, a window from the settings'() {
    return opened('context', {
      far: {
        control: {
          ...ANSWERS,
          get_context_usage: STATES.context[1].data,
        },
      },
    });
  },
  async 'output style'() {
    return opened('output-style', { fixture: 'background.jsonl' });
  },
  async 'rewind to a message'() {
    const pane = await opened('rewind', { fixture: 'background.jsonl' });
    key(pane.v, pane.cx, 'down');
    key(pane.v, pane.cx, 'enter');
    await pane.cx.settle();
    return pane;
  },
  async 'a task open'() {
    const pane = await opened('tasks', { fixture: 'background.jsonl' });
    pane.v.openTasks(pane.cx, 'bouz7t4p0');
    await pane.cx.settle();
    return pane;
  },
  async 'recorded usage'() {
    const pane = await opened('help');
    const path = new URL('../fixtures/usage-limits.json', import.meta.url).pathname;
    globalThis.__readTextFile = async () => fs.readFileSync(path, 'utf8');
    try {
      await pane.v.command(`usage:${path}`, pane.cx);
    } finally {
      globalThis.__readTextFile = undefined;
    }
    return pane;
  },
};

async function drawings() {
  const out = {};
  for (const name of COMMANDS) {
    out[`${name}, nothing said yet`] = said((await opened(name)).v);
    out[`${name}, a conversation`] = said(
      (await opened(name, { fixture: 'background.jsonl' })).v
    );
    out[`${name}, Claude Code refuses`] = said(
      (
        await opened(name, {
          far: {
            control: new Proxy({}, { get: () => REFUSED('not now') }),
            bridge: new Proxy(
              {},
              {
                get: (_t, k) =>
                  k === 'status' ? undefined : new Error('it broke'),
              }
            ),
          },
        })
      ).v
    );
  }
  for (const [name, open] of Object.entries(OTHERS))
    out[name] = said((await open()).v);
  return out;
}

const GOLDEN = new URL('./golden/sheets.json', import.meta.url);

test('every sheet says what it said', async () => {
  const now = await drawings();
  if (process.env.UPDATE_GOLDEN) {
    fs.mkdirSync(new URL('./golden/', import.meta.url), { recursive: true });
    fs.writeFileSync(GOLDEN, `${JSON.stringify(now, null, 1)}\n`);
    // Written, not compared: against the file it just wrote this would pass whatever the
    // sheets say, and a run with the variable left set would never fail again.
    assert.fail('golden/sheets.json was written anew: look at its diff, then run without UPDATE_GOLDEN');
  }
  const before = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  for (const name of Object.keys(before))
    assert.deepEqual(now[name], before[name], name);
  assert.deepEqual(Object.keys(now), Object.keys(before));
});

test('a sheet that waits for its answer says so', async () => {
  const lost = new Proxy(
    {},
    { get: (_t, k) => (k === 'status' ? undefined : LOST) }
  );
  for (const [name, words] of [
    ['usage', 'Reading usage…'],
    ['context', 'Measuring the context…'],
    ['mcp', 'Asking Claude Code…'],
    ['diff', 'Asking Claude Code…'],
    ['config', 'Asking Claude Code…'],
    ['resume', 'Reading the conversations…'],
    ['release-notes', "Reading on Claude's machine…"],
  ]) {
    farSide({ control: lost, bridge: lost });
    const { v, cx } = await realPane();
    void v.runLocal(name, '', cx);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(said(v).includes(words), `${name}: ${said(v).join(' | ')}`);
  }
});

test('Esc closes any sheet and gives the keyboard back to the box', async () => {
  for (const name of COMMANDS) {
    const { v, cx } = await opened(name);
    assert.ok(shown(v), name);
    v.composer.input.focused = false;
    key(v, cx, 'escape');
    assert.equal(shown(v), null, name);
    assert.equal(v.composer.input.focused, true, name);
  }
});

test('Esc closes a sheet also after a click inside it took the keyboard to the pane', async () => {
  const { v, cx } = await opened('usage');
  v.rootKey({ key: 'escape' }, cx);
  assert.equal(shown(v), null);
  assert.equal(v.composer.input.focused, true);
  // Any other key that reaches the pane while a sheet is open is not typed into the box.
  const again = await opened('usage');
  again.v.rootKey({ key: 'a', key_char: 'a' }, again.cx);
  assert.equal(shown(again.v), 'usage');
  assert.equal(again.v.composer.text(), '');
});

// The sheet lies over the conversation: a wheel turned over it (its list at an end, or a
// sheet with nothing to scroll) went on to the conversation under it and scrolled that.
test('the wheel over a sheet stops there: the conversation under it does not scroll', async () => {
  const { sheetVeil } = await import('../mod/sheet.js');
  const { v } = await opened('help');
  const wheel = given(sheetVeil(v, theme), `${v.key}-veil`, 'on_scroll_wheel');
  assert.ok(wheel, 'the veil hears the wheel');
  let stopped = 0;
  wheel[0]({ delta: { y: -120 } }, { stop_propagation: () => (stopped += 1) });
  assert.equal(stopped, 1);
});

test('the close button and a click beside the sheet close it', async () => {
  const { sheetVeil } = await import('../mod/sheet.js');
  const { v, cx } = await opened('help');
  click(sheetView(v, theme), `${v.key}-sheet-x`, cx);
  assert.equal(shown(v), null);
  const again = await opened('help');
  given(sheetVeil(again.v, theme), `${again.v.key}-veil`, 'on_mouse_down')[1](
    {},
    again.cx
  );
  assert.equal(shown(again.v), null);
  assert.equal(again.v.composer.input.focused, true);
});

test('earlier conversations: arrows walk the list, Enter resumes the pick', async () => {
  const { v, cx, far } = await opened('resume');
  assert.equal(pickOf(v), 0);
  key(v, cx, 'down');
  assert.equal(pickOf(v), 1);
  key(v, cx, 'down');
  assert.equal(pickOf(v), 0);
  key(v, cx, 'up');
  assert.equal(pickOf(v), 1);
  key(v, cx, 'enter');
  await cx.settle();
  assert.deepEqual(far.sent(), ['restart {"resume":"S2","reason":"resume"}']);
  assert.equal(shown(v), null);
});

test('earlier conversations: a click resumes that one', async () => {
  const { v, cx, far } = await opened('resume');
  click(sheetView(v, theme), `${v.key}-session-0`, cx);
  await cx.settle();
  assert.deepEqual(far.sent(), ['restart {"resume":"S1","reason":"resume"}']);
});

test('rewind: pick a message, see what would change, choose by number', async () => {
  const { v, cx, far } = await opened('rewind', {
    fixture: 'background.jsonl',
  });
  key(v, cx, 'down');
  assert.equal(pickOf(v), 1);
  key(v, cx, 'enter');
  await cx.settle();
  const dry = far.asked.filter(a => a.op === 'rewind');
  assert.equal(dry.length, 1);
  assert.equal(dry[0].dry, true);
  assert.ok(
    said(v).some(line => /1 file changed since: a\.js/.test(line)),
    said(v).join(' | ')
  );
  // Backspace goes back to the list.
  key(v, cx, 'backspace');
  assert.ok(said(v).includes('Go back to before which message?'));
  key(v, cx, 'enter');
  await cx.settle();
  key(v, cx, '2'); // the conversation only
  await cx.settle();
  const done = far.asked.filter(a => a.op === 'rewind').pop();
  assert.deepEqual(
    {
      code: done.code,
      conversation: done.conversation,
      fork: done.fork,
      dry: done.dry,
    },
    { code: false, conversation: true, fork: false, dry: undefined }
  );
  assert.equal(shown(v), null);
});

test('one of a few: a number or Enter picks, and the sheet closes', async () => {
  const { v, cx, far } = await opened('output-style', {
    fixture: 'background.jsonl',
  });
  assert.equal(shown(v), 'choice');
  // (Opened a second ago: a list takes no pick in its first moment, cards4-keys.test.mjs.)
  v.sheet.shownAt -= 1000;
  key(v, cx, '4');
  await cx.settle();
  assert.deepEqual(far.sent(), ['user /output-style Explanatory']);
  assert.equal(shown(v), null);
  // Arrows start from the style in use.
  const again = await opened('output-style', { fixture: 'background.jsonl' });
  const styles = again.v.session.state.outputStyles;
  const current = Math.max(0, styles.indexOf(again.v.session.state.session.outputStyle ?? 'default'));
  assert.equal(pickOf(again.v), current);
  again.v.sheet.shownAt -= 1000;
  key(again.v, again.cx, 'down');
  key(again.v, again.cx, 'enter');
  await again.cx.settle();
  assert.deepEqual(again.far.sent(), [`user /output-style ${styles[(current + 1) % styles.length]}`]);
});

// (The folder question's keys, and when it opens by itself: trust.test.mjs, which has a
// clock to move.)

test('a side question keeps the keyboard in the box, and a second one follows up', async () => {
  const { v, cx, far } = await OTHERS.btw();
  assert.equal(shown(v), 'btw');
  assert.equal(v.keyboard.sheet.focused, false);
  await v.runLocal('btw', 'and then?', cx);
  await cx.settle();
  const asked = far.asked.filter(a => a.request?.subtype === 'side_question');
  assert.deepEqual(asked[1].request.history, [
    { question: 'what is this?', response: 'An answer on the side.' },
  ]);
  assert.ok(said(v).includes('and then?'));
});

test('a side question Claude Code has no answer to says so, and is no part of the next one', async () => {
  for (const nothing of [{ response: null }, {}, { response: '  ' }]) {
    const { v, cx, far } = await opened('btw', {
      args: 'what is this?',
      far: { control: { ...ANSWERS, side_question: request => (request.question === 'and then?' ? { response: 'This.' } : nothing) } },
    });
    assert.ok(said(v).includes('No answer available.'), JSON.stringify(nothing));
    assert.equal(said(v).includes('Thinking…'), false);
    await v.runLocal('btw', 'and then?', cx);
    await cx.settle();
    const asked = far.asked.filter(a => a.request?.subtype === 'side_question');
    assert.deepEqual(asked[1].request.history, []);
    assert.ok(said(v).includes('No answer available.'));
  }
});

test('help: a command with other names does not end in two parentheses in a row', async () => {
  const { v } = await opened('help');
  const lines = said(v).join('\n').split('\n');
  assert.equal(lines.some(line => line.includes('(also /quit)')), true);
  assert.deepEqual(lines.filter(line => /\)\s*\(/.test(line)), []);
});

test('the session sheet and the help sheet close when asked for again', async () => {
  for (const name of ['status', 'help']) {
    const { v, cx } = await opened(name);
    await v.runLocal(name, '', cx);
    assert.equal(shown(v), null, name);
  }
});

test('MCP: a button asks, then the sheet is read again', async () => {
  const { v, cx, far } = await opened('mcp');
  click(sheetView(v, theme), `${v.key}-mcp-re-1`, cx);
  await cx.settle();
  assert.deepEqual(far.sent(), [
    'control mcp_status wait=30',
    'control mcp_reconnect wait=30',
    'control mcp_status wait=30',
  ]);
});

test('background work: a task opened shows its output, read from Claude Code', async () => {
  const { v, far } = await OTHERS['a task open']();
  assert.deepEqual(far.sent(), ['control get_task_output wait=10']);
  assert.ok(said(v).includes('one\ntwo'), said(v).join(' | '));
});

test('a wide sheet: a file and the diff', async () => {
  // The width is said in one place: the veil's box around the sheet.
  const { sheetVeil } = await import('../mod/sheet.js');
  const width = v =>
    elements(sheetVeil(v, theme))
      .flatMap(el => el.calls.filter(([name]) => name === 'max_w'))
      .map(([, args]) => args[0]);
  assert.deepEqual(width((await OTHERS.file()).v), [1040]);
  assert.deepEqual(width((await opened('diff')).v), [1040]);
  assert.deepEqual(width((await opened('mcp')).v), [720]);
});

test('no two elements of a sheet share an id', async () => {
  for (const name of COMMANDS) {
    const { v } = await opened(name, { fixture: 'background.jsonl' });
    const all = ids(sheetView(v, theme));
    assert.equal(
      new Set(all).size,
      all.length,
      `${name}: ${all.filter((id, i) => all.indexOf(id) !== i)}`
    );
  }
});

// -- the registry: one way to open, close, draw, size and key a sheet ----------------------------

const EVERY = [{}, { loading: true }, { asleep: true }, { asleep: true, handedOff: true }, { error: 'it broke' }];

test('every entry of the registry draws in every state, on an empty pane and a full one', async () => {
  for (const fixture of [undefined, 'background.jsonl']) {
    farSide();
    const { v } = await realPane({ fixture });
    for (const [what, entry] of Object.entries(SHEETS))
      for (const own of [...EVERY, { data: {} }, ...STATES[what]]) {
        const kept = (v.kept[what] = own.kept ?? {});
        v.sheet = { what, pick: 0, ...OPENED[what], ...own, kept };
        const drawn = sheetView(v, theme);
        const words = texts(drawn);
        const title = typeof entry.title === 'function' ? entry.title(v) : entry.title;
        if (title) assert.equal(words[0], title, `${what} ${JSON.stringify(Object.keys(own))}`);
        assert.ok(words.includes('esc'), what);
        const all = ids(drawn);
        assert.equal(new Set(all).size, all.length, `${what}: an id twice`);
      }
  }
});

test('every sheet of the registry has a state with data in these tests, and a title and a body', () => {
  assert.deepEqual(Object.keys(STATES).sort(), Object.keys(SHEETS).sort());
  for (const [what, entry] of Object.entries(SHEETS)) {
    assert.ok(entry.title !== undefined, `${what}: title`);
    assert.equal(typeof entry.body, 'function', `${what}: body`);
    assert.ok(!(entry.ask && entry.load), `${what}: asks or loads, not both`);
  }
});

test('where a sheet\'s reading stands is said the same way by every sheet', async () => {
  farSide();
  const { v } = await realPane();
  for (const [what, entry] of Object.entries(SHEETS)) {
    const draw = own => {
      v.sheet = { what, pick: 0, kept: {}, ...own };
      return texts(sheetView(v, theme));
    };
    const failed = draw({ error: 'it broke' });
    assert.ok(failed.some(line => line.endsWith('it broke')), `${what}: ${failed.join(' | ')}`);
    assert.ok(draw({ asleep: true }).some(line => /^This conversation is asleep/.test(line)), what);
    assert.ok(draw({ asleep: true }).includes('Wake it and ask'), what);
    // Nothing is offered for a conversation that went to a terminal.
    const gone = draw({ asleep: true, handedOff: true });
    assert.ok(gone.some(line => /^This conversation went to a terminal/.test(line)), what);
    assert.ok(!gone.includes('Wake it and ask'), what);
    if (entry.ask || entry.waiting) assert.ok(draw({ loading: true }).length >= 3, what);
  }
});

test('a sheet never wakes a sleeping conversation by itself', async () => {
  for (const name of COMMANDS) {
    const far = farSide({ daemon: 'dead', control: ANSWERS, bridge: BRIDGE, ops: OPS });
    const { v, cx } = await realPane();
    await v.runLocal(name, '', cx);
    await cx.settle();
    // The tasks sheet reads once a second while it is open.
    v.kept.tasks = { open: 't1', out: new Map() };
    const { sheetTick } = await import('../mod/sheet.js');
    sheetTick(v, cx);
    await cx.settle();
    assert.equal(far.started(), false, `${name} started Claude Code`);
    assert.equal(shown(v), name === 'color' ? 'choice' : name, name);
    // One that needs a running Claude Code says so, and offers to wake it.
    if (SHEETS[shown(v)].ask) {
      assert.ok(said(v).includes('Wake it and ask'), `${name}: ${said(v).join(' | ')}`);
      assert.equal(v.sheet.asleep, true, name);
    }
  }
});

test('the person asks: "Wake it and ask" starts Claude Code and shows the answer', async () => {
  const far = farSide({ daemon: 'dead', control: ANSWERS });
  const { v, cx } = await realPane();
  await v.runLocal('context', '', cx);
  await cx.settle();
  assert.equal(far.started(), false);
  click(sheetView(v, theme), `${v.key}-sheet-wake`, cx);
  await cx.settle();
  assert.equal(far.started(), true);
  assert.ok(said(v).includes('50k of 200k tokens (25%)'), said(v).join(' | '));
});

test('a conversation that went to a terminal: the sheet says so, offers nothing, starts nothing', async () => {
  const far = farSide({ daemon: 'dead', control: ANSWERS });
  const { v, cx } = await realPane();
  v.session.wentToTerminal();
  for (const name of ['usage', 'mcp', 'config']) {
    await v.runLocal(name, '', cx);
    await cx.settle();
    const words = said(v);
    assert.ok(words.some(line => /^This conversation went to a terminal/.test(line)), `${name}: ${words.join(' | ')}`);
    assert.ok(!words.includes('Wake it and ask'), name);
    assert.ok(!ids(sheetView(v, theme)).includes(`${v.key}-sheet-wake`), name);
  }
  assert.equal(far.started(), false);
  assert.equal(v.session.handedOff, true);
});

test('a button of the MCP sheet does not wake a conversation that fell asleep under it', async () => {
  const far = farSide({ control: ANSWERS });
  const { v, cx } = await realPane();
  await v.runLocal('mcp', '', cx);
  await cx.settle();
  const drawn = sheetView(v, theme);
  far.daemon = 'dead';
  click(drawn, `${v.key}-mcp-re-1`, cx);
  await cx.settle();
  assert.equal(far.started(), false);
  assert.ok(said(v).includes('Wake it and ask'));
});

test('a sheet opened with its data asks for nothing', async () => {
  const { openSheet } = await import('../mod/sheet.js');
  const far = farSide({ control: ANSWERS });
  const { v, cx } = await realPane();
  openSheet(v, 'usage', { data: ANSWERS.get_usage }, cx);
  await cx.settle();
  assert.deepEqual(far.sent(), []);
  assert.equal(v.sheet.loading, false);
  assert.ok(said(v).includes('Cost'));
});

test('a sheet keeps what it says it keeps from one opening to the next, and nothing else', async () => {
  farSide({ control: ANSWERS });
  const { v, cx } = await realPane({ fixture: 'background.jsonl' });
  v.openTasks(cx, 'bouz7t4p0');
  await cx.settle();
  key(v, cx, 'escape');
  await v.runLocal('tasks', '', cx);
  await cx.settle();
  // The task that was unfolded is unfolded again, with what was read of it.
  assert.ok(said(v).includes('one\ntwo'), said(v).join(' | '));
  // A list's pick starts over.
  const resume = await opened('resume');
  key(resume.v, resume.cx, 'down');
  key(resume.v, resume.cx, 'escape');
  await resume.v.runLocal('resume', '', resume.cx);
  await resume.cx.settle();
  assert.equal(pickOf(resume.v), 0);
});

test('an answer that comes after its sheet was closed or replaced changes nothing on screen', async () => {
  let release;
  const held = new Promise(resolve => (release = resolve));
  farSide({ control: { ...ANSWERS, get_usage: undefined } });
  const { v, cx } = await realPane();
  const ask = v.session.ask.bind(v.session);
  v.session.ask = async (request, options) => {
    if (request.subtype === 'get_usage') await held;
    return ask(request, options);
  };
  await v.runLocal('usage', '', cx);
  const first = v.sheet;
  await v.runLocal('help', '', cx);
  release();
  await cx.settle();
  assert.equal(shown(v), 'help');
  assert.notEqual(v.sheet, first);
  assert.equal(v.sheet.data, undefined);
});

test('a file: one code view lives at a time, and the one before is let go', async () => {
  farSide();
  const { v, cx } = await realPane();
  v.openFile(cx, 'a.js', null);
  await cx.settle();
  assert.equal(v.kept.file.editor, v.sheet.state);
  let released = 0;
  v.kept.file.editor = { release: () => (released += 1) };
  key(v, cx, 'escape');
  v.openFile(cx, 'b.js', 2);
  await cx.settle();
  assert.equal(released, 1);
  assert.equal(shown(v), 'file');
  assert.equal(said(v)[0], 'b.js:2');
  // A path under home is the home of Claude's machine.
  v.session.state.session.home = '/data/dor';
  v.openFile(cx, '~/notes.md', null);
  assert.equal(v.sheet.path, '/data/dor/notes.md');
});

test('rewind on a conversation that sleeps: nothing is started to look, and the conversation alone can go back', async () => {
  const { rewindChoices } = await import('../mod/sheets.js');
  const { v, cx, far } = await opened('rewind', {
    fixture: 'background.jsonl',
    far: { daemon: 'dead' },
  });
  key(v, cx, 'enter');
  await cx.settle();
  assert.deepEqual(far.sent(), ['rewind']);
  assert.equal(far.started(), false);
  assert.ok(
    said(v).includes('Code cannot be restored: the conversation is asleep'),
    said(v).join(' | ')
  );
  assert.deepEqual(
    rewindChoices(v.sheet, v.session.state)
      .filter(choice => !choice.off)
      .map(choice => choice.key),
    ['conversation', 'fork']
  );
  // The person's choice is theirs to start it for.
  key(v, cx, '2');
  await cx.settle();
  assert.equal(far.started(), true);
  assert.equal(shown(v), null);
});

test('/status says which messages of Claude Code the pane could not read, and the goal', async () => {
  const { v } = await opened('status');
  const after = name => {
    const lines = said(v);
    return lines.includes(name) ? lines[lines.indexOf(name) + 1] : null;
  };
  assert.equal(after('Not understood'), null);
  assert.equal(after('Goal'), null);
  v.session.state.unknown.set('new_kind', 3);
  v.session.state.unknown.set('system/new_note', 1);
  v.session.state.goal = { condition: 'all tests pass', checks: 2, reason: null };
  assert.equal(after('Not understood'), '2 kinds of message: new_kind ×3, system/new_note ×1');
  assert.equal(after('Goal'), 'all tests pass (2 checks)');
});

test('/btw: a question whose request is tried again says so while it waits', async () => {
  const { v } = await opened('btw', { args: 'what is this?' });
  v.sheet.items.push({ question: 'and this?', response: null, error: null });
  assert.ok(said(v).includes('Thinking…'));
  v.session.state.aside = { attempt: 2, max: 10, error: 'HTTP 529' };
  assert.ok(said(v).includes('Retrying (2/10): HTTP 529…'), said(v).join(' | '));
  assert.ok(!said(v).includes('Thinking…'));
});

test('plugins are not reloaded under a running turn: Claude Code is asked to refuse, and one that cannot is not asked', async () => {
  const reload = async (capabilities, busy) => {
    const pane = await opened('plugin');
    pane.v.session.state.session.capabilities = capabilities;
    pane.v.session.state.run.state = busy ? 'running' : 'idle';
    await click(sheetView(pane.v, theme), `${pane.v.key}-scr-pl-reload`, pane.cx);
    await pane.cx.settle();
    return {
      asked: pane.far.asked.filter(a => a.request?.subtype === 'reload_plugins'),
      said: said(pane.v),
    };
  };
  const BUSY = 'Claude is working: reload when the turn has ended.';
  // A Claude Code that says it refuses while busy is asked to: its answer is the answer.
  let got = await reload(['reload_plugins_refuse_if_busy_v1'], true);
  assert.equal(got.asked.length, 1);
  assert.equal(got.asked[0].request.refuse_if_busy, true);
  // One that does not say so may reload under the turn: nothing is asked of it meanwhile.
  got = await reload([], true);
  assert.deepEqual(got.asked, []);
  assert.ok(got.said.includes(BUSY), got.said.join(' | '));
  // Between turns it is asked like the other.
  got = await reload([], false);
  assert.equal(got.asked.length, 1);
});

test('a reload of the plugins tells the pane its commands and agents: the daemon keeps that answer out of the log', async () => {
  const reloaded = {
    commands: [{ name: 'deploy', description: 'Ship it' }, { name: 'release:notes', description: '' }],
    agents: [{ name: 'reviewer', description: 'Reads the diff' }],
    plugins: [{ name: 'shipping', source: 'shipping@acme' }],
    mcpServers: [],
    error_count: 0,
  };
  const pane = await opened('plugin', { far: { control: { ...ANSWERS, reload_plugins: reloaded } } });
  const s = pane.v.session.state;
  s.commands = [{ name: 'compact', description: '' }];
  s.session.agents = ['general-purpose'];
  await click(sheetView(pane.v, theme), `${pane.v.key}-scr-pl-reload`, pane.cx);
  await pane.cx.settle();
  assert.ok(said(pane.v).includes('Reloaded: 1 plugin.'), said(pane.v).join(' | '));
  // The box's "/" list and the agents the pane names are those of the reloaded plugins.
  assert.deepEqual(s.commands, reloaded.commands);
  assert.deepEqual(s.agentsInfo, reloaded.agents);
  assert.deepEqual(s.session.agents, ['reviewer']);
  // An answer that names neither leaves both.
  const bare = await opened('plugin', { far: { control: { ...ANSWERS, reload_plugins: { plugins: [], error_count: 0 } } } });
  bare.v.session.state.commands = [{ name: 'compact', description: '' }];
  bare.v.session.state.session.agents = ['general-purpose'];
  await click(sheetView(bare.v, theme), `${bare.v.key}-scr-pl-reload`, bare.cx);
  await bare.cx.settle();
  assert.deepEqual(bare.v.session.state.commands, [{ name: 'compact', description: '' }]);
  assert.deepEqual(bare.v.session.state.session.agents, ['general-purpose']);
});
