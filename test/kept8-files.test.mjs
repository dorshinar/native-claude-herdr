// tools/test.sh node test/kept8-files.test.mjs
// 5R7: when what is kept for a conversation goes (mod/kept.js `leaving`, `sweep`). The
// files under data/my-claude/kept/ were never removed (a draft, megabytes of pasted
// texts, three files per conversation that was ever opened), and the records of tabs
// were cut to 300 by when they were first told, not by when they were last used.
// The rule: the person closes a conversation's pane and its files go with it (not when
// the app quits, nor when the mod's files are saved); and once per run of the app the
// files nobody wrote or opened for thirty days go, unless a tab's record, a daemon or a
// pane of this run still names their conversation.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const { turns, world } = await import('./robust5-world.mjs');
const { keep, keepTabRecord, sweep, tabRecord } =
  await import('../mod/kept.js');

const DAY = 24 * 3600 * 1000;
const KEPT = 'p00000000kept';
const of = slot => name => name.endsWith(`-${slot}`);

// The world of the other storage tests, with the three programs the mod runs on this
// computer for its files: `touch -c` (a file was used now), `find … -mtime +N` (the
// files not written for more than N days) and `chmod`. `app.aged(name, days)` makes a
// file as old as that; `app.ran` is every such call.
function files() {
  const app = world();
  const far = globalThis.__exec;
  const age = new Map(); // a file's name → when it was last written or touched
  const base = path => path.slice(path.lastIndexOf('/') + 1);
  app.ran = [];
  app.aged = (name, days) => age.set(name, Date.now() - days * DAY);
  app.find = { code: 0 };
  globalThis.__exec = async (cmd, args, options) => {
    if (!['touch', 'find', 'chmod'].includes(cmd))
      return far(cmd, args, options);
    app.ran.push([cmd, ...args.map(base)]);
    if (cmd === 'touch') {
      if (app.names().includes(base(args.at(-1))))
        age.set(base(args.at(-1)), Date.now());
      return { code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'chmod') return { code: 0, stdout: '', stderr: '' };
    const days = Number(args[args.indexOf('-mtime') + 1]);
    const old = app
      .names()
      .filter(name => Date.now() - (age.get(name) ?? Date.now()) > days * DAY);
    // (A `find` that fails in part still prints what it found.)
    return {
      code: app.find.code,
      stdout: old.map(name => `${args[0]}/${name}\n`).join(''),
      stderr: app.find.code ? 'find: no' : '',
    };
  };
  // The pane closes. `person`: the person closed it (it leaves the app's list of panes
  // a moment into the call); else the app quits, and its panes stay listed.
  // `ms`: how long the app lets the closing pane's clock run (a quarter of a second, when
  // its timers come in time).
  app.closes = async (
    a,
    { person = true, pane = `p${a.v.p.tab}`, ms = 250 } = {}
  ) => {
    let done = false;
    a.copy.run(() => a.v.close(a.cx)).then(() => (done = true));
    await turns();
    if (person)
      globalThis.__panes = globalThis.__panes.filter(p => p.pane !== pane);
    a.copy.run(() => a.cx.elapse(ms));
    await turns();
    await app.settled();
    await turns();
    if (ms >= 250) assert.equal(done, true, 'the close came to its end');
  };
  // A pane with a slot of its own learns its tab when it was on screen for a moment.
  app.shown = async a => {
    for (let second = 0; second < 3; second += 1) await a.frame(1000);
    assert.equal(a.v.p.tab, 'A');
  };
  return app;
}

// -- the person closes the pane ----------------------------------------------------------------

for (const props of [null, { slot: 'own-slot', cwd: '/w' }]) {
  const how = props ? 'with props' : 'without props';
  test(`5R7: the person closes a pane (${how}): the files of its conversation go with it, a draft and what was pasted too`, async () => {
    const app = files();
    try {
      const a = await app.pane(app.copy(props), 'A');
      if (props) await app.shown(a);
      const long = Array.from(
        { length: 40 },
        (_, i) => `pasted line ${i}`
      ).join('\n');
      await a.types(long);
      await a.types(`${a.v.composer.text()} and a draft`);
      const mine = of(a.v.slot);
      assert.deepEqual(
        app.names().filter(mine).filter(app.file).length,
        2,
        'a draft and what was pasted are kept'
      );
      assert.equal(app.names().filter(mine).length, 3);

      await app.closes(a);
      assert.deepEqual(app.names().filter(mine), []);
    } finally {
      app.over();
    }
  });

  test(`5R7: the app quits (${how}): its panes are closed too, and stay listed: nothing is removed, the draft is in the box at the next start`, async () => {
    const app = files();
    try {
      const a = await app.pane(app.copy(props), 'A');
      if (props) await app.shown(a);
      await a.types('a draft');
      await app.closes(a, { person: false });
      assert.equal(app.file(`draft-${a.v.slot}`), 'a draft');
      app.again();
      const back = await app.pane(app.copy(props, { restored: true }), 'A');
      assert.equal(back.v.composer.text(), 'a draft');
    } finally {
      app.over();
    }
  });
}

// Seen in the app (0.1.16, Linux): a closed pane was out of the list 5 ms into the call;
// the closing pane's timers came late and in bursts (those of 20 to 100 ms at 117, those
// of 130 to 200 at 230), and the copy was ended at 250: a look at 200 ms alone came too
// late to remove anything every other time.
test('5R7: the pane is looked for as soon as the call begins and a few times after: its files go at the first look that finds it gone, not at the last', async () => {
  const app = files();
  try {
    const a = await app.pane(app.copy(), 'A');
    await a.types('a draft');
    await app.closes(a, { ms: 0 });
    assert.deepEqual(app.names().filter(of(a.v.slot)), []);
    // Still listed at the first looks (a pane was seen to leave the list 100 ms in, on
    // another build): gone at a later one.
    globalThis.__panes.push({ pane: 'pB2', mod: 'my-claude', tab: 'B' });
    const b = await app.pane(app.copy(), 'B');
    await b.types('a draft');
    b.copy.run(() => b.v.close(b.cx));
    b.copy.run(() => b.cx.elapse(60));
    await turns();
    assert.equal(app.file(`draft-${b.v.slot}`), 'a draft', 'listed: not yet');
    globalThis.__panes = globalThis.__panes.filter(p => p.tab !== 'B');
    b.copy.run(() => b.cx.elapse(60));
    await turns();
    await app.settled();
    assert.deepEqual(app.names().filter(of(b.v.slot)), []);
  } finally {
    app.over();
  }
});

test('5R7: a pane that cannot tell whether it left the list (its tab is not known to it) keeps its files', async () => {
  const app = files();
  try {
    const a = await app.pane(app.copy({ slot: 'own-slot', cwd: '/w' }), 'A');
    assert.equal(
      a.v.p.tab ?? null,
      null,
      'not on screen long enough to know its tab'
    );
    await a.types('a draft');
    await app.closes(a, { pane: 'pA' });
    assert.equal(app.file('draft-own-slot'), 'a draft');
  } finally {
    app.over();
  }
});

test('5R7: a pane that knows its own name in the app goes by that: closed, its files go though its tab still has a pane of the mod', async () => {
  const app = files();
  try {
    const a = await app.pane(app.copy({ slot: 'own-slot', cwd: '/w' }), 'A');
    a.v.keyboard.paneId = 'pA'; // (as a press of the mouse in it tells it)
    globalThis.__panes.push({ pane: 'pA2', mod: 'my-claude', tab: 'A' });
    await a.types('a draft');
    await app.closes(a, { pane: 'pA' });
    assert.deepEqual(app.names().filter(of('own-slot')), []);
  } finally {
    app.over();
  }
});

test('5R7: a message that was on its way when the person closed the pane stays in its file: the next pane of the conversation offers it', async () => {
  const app = files();
  try {
    const props = { slot: 'own-slot', cwd: '/w' };
    const a = await app.pane(app.copy(props), 'A');
    await app.shown(a);
    await a.types('a draft');
    a.v.composer.keepUnsent(1, { text: 'deploy it', uuid: 'u1', files: [] });
    await app.closes(a);
    assert.deepEqual(app.names().filter(of('own-slot')), ['sending-own-slot']);

    globalThis.__panes.push({ pane: 'pA', mod: 'my-claude', tab: 'A' });
    const back = await app.pane(app.copy(props), 'A');
    assert.equal(back.v.composer.text(), 'deploy it');
    assert.match(back.v.failed?.text ?? '', /^Back in the box/);
    // Opened anew, as a conversation this run never read: each key has its file again.
    assert.equal(app.names().filter(of('own-slot')).length, 3);
  } finally {
    app.over();
  }
});

test('5R7: two panes have one conversation: the person closes one, and the files stay for the other', async () => {
  const app = files();
  try {
    const props = { slot: 'own-slot', cwd: '/w' };
    const a = await app.pane(app.copy(props), 'A');
    await app.shown(a);
    const b = await app.pane(app.copy(props), 'B');
    await b.types('typed in the other pane');
    await app.closes(a);
    assert.equal(app.file('draft-own-slot'), 'typed in the other pane');
    // …and go with the last of them.
    b.v.p.tab = 'B';
    await app.closes(b);
    assert.deepEqual(app.names().filter(of('own-slot')), []);
  } finally {
    app.over();
  }
});

test("5R7: where the app's old storage still holds a text for the conversation, an empty file stays in its place: the text of before is not back when the conversation is opened again", async () => {
  const app = files();
  try {
    const first = app.copy();
    first.storage.setItem(
      'tab:A',
      JSON.stringify({ slot: 'slot-of-a', cwd: '/a', machine: null })
    );
    first.storage.setItem('draft:slot-of-a', 'sent long ago');
    app.storeWrites = 0;
    app.restart();
    const a = await app.pane(app.copy(), 'A');
    assert.equal(a.v.composer.text(), 'sent long ago', 'taken over once');
    await a.types('');
    await app.closes(a);
    assert.deepEqual(app.names().filter(of('slot-of-a')), ['draft-slot-of-a']);
    assert.equal(app.file('draft-slot-of-a'), '');

    // The tab is still there (it had other panes), and a new pane is opened in it.
    globalThis.__panes.push({ pane: 'pA', mod: 'my-claude', tab: 'A' });
    const again = await app.pane(app.copy(), 'A');
    assert.equal(again.v.slot, 'slot-of-a');
    assert.equal(again.v.composer.text(), '');
  } finally {
    app.over();
  }
});

// -- a tab's record ----------------------------------------------------------------------------

test("5R7: a tab's record says when a pane last began by it (not more often than once a day), and the list is cut by that: a tab in use is not among those dropped", async () => {
  const app = files();
  try {
    keepTabRecord('A', { slot: KEPT, cwd: '/w', machine: null });
    const told = tabRecord('A').at;
    clock.now += 2 * DAY;
    for (let n = 0; n < 299; n += 1)
      keepTabRecord(`other-${n}`, { slot: `p${n}`, cwd: '/w', machine: null });
    assert.equal(
      Object.keys(globalThis.__shared['my-claude.tabs']).length,
      300
    );

    // A pane begins by it: its time is now.
    const a = await app.pane(app.copy(), 'A');
    assert.equal(a.v.slot, KEPT);
    assert.ok(tabRecord('A').at >= told + 2 * DAY, 'told anew, with the time of now');
    // One more tab is told, and the list is cut: the tab in use stays (first told, it
    // was the oldest of all), one of the others went.
    clock.now += 1000;
    keepTabRecord('one-more', { slot: 'p999', cwd: '/w', machine: null });
    assert.equal(
      Object.keys(globalThis.__shared['my-claude.tabs']).length,
      300
    );
    assert.equal(tabRecord('A')?.slot, KEPT);
    assert.equal(tabRecord('one-more')?.slot, 'p999');

    // Begun again within the day: nothing is told (telling draws every mod again).
    app.again();
    const before = globalThis.__shared['my-claude.tabs'];
    clock.now += DAY / 2;
    await app.pane(app.copy(), 'A');
    assert.equal(globalThis.__shared['my-claude.tabs'], before);
  } finally {
    app.over();
  }
});

// -- once per run of the app -------------------------------------------------------------------

// Files as earlier runs left them, each forty days old.
async function left(app, slots) {
  for (const slot of slots) {
    keep.setItem(`draft:${slot}`, `a draft of ${slot}`);
    keep.setItem(`pastes:${slot}`, '[[1,"pasted"]]');
  }
  await app.settled();
  for (const name of app.names()) app.aged(name, 40);
  app.restart();
}

test('5R7: once per run the files nobody wrote or opened for thirty days go, unless a tab, a daemon or a pane of this run still names their conversation', async () => {
  const app = files();
  try {
    await left(app, ['gone', 'of-a-tab', 'of-a-daemon', 'opened', 'written']);
    keepTabRecord('B', { slot: 'of-a-tab', cwd: '/w', machine: null });
    app.aged('pastes-written', 29);
    await app.pane(app.copy({ slot: 'opened', cwd: '/w' }), 'A');
    // (Whatever its files' age says.)
    for (const name of app.names().filter(of('opened'))) app.aged(name, 40);

    await sweep(() => ['of-a-daemon']);
    const slots = [
      ...new Set(app.names().map(name => name.slice(name.indexOf('-') + 1))),
    ];
    assert.deepEqual(slots.sort(), [
      'of-a-daemon',
      'of-a-tab',
      'opened',
      'written',
    ]);
    assert.equal(
      app.file('draft-written'),
      'a draft of written',
      'one of its files is newer'
    );

    // Once: what has aged since stays until the app's next run.
    app.aged('pastes-written', 31);
    await sweep(() => []);
    assert.equal(app.file('draft-written'), 'a draft of written');
    app.restart();
    await sweep(() => []);
    assert.deepEqual(app.names().filter(of('written')), []);
  } finally {
    app.over();
  }
});

test('5R7: a pane that begins touches its draft: a conversation that is opened, though nothing is typed in it, is not thirty days unused', async () => {
  const app = files();
  try {
    await left(app, ['own-slot']);
    const a = await app.pane(app.copy({ slot: 'own-slot', cwd: '/w' }), 'A');
    assert.equal(a.v.composer.text(), 'a draft of own-slot');
    assert.deepEqual(
      app.ran.filter(([cmd]) => cmd === 'touch'),
      [['touch', '-c', 'draft-own-slot']]
    );
    // The app's next run, a day later, sweeps before that pane is shown.
    app.again();
    clock.now += DAY;
    await sweep(() => []);
    assert.equal(app.file('draft-own-slot'), 'a draft of own-slot');
  } finally {
    app.over();
  }
});

test("5R7: nothing is removed where the files' ages cannot be asked (`find` fails)", async () => {
  const app = files();
  try {
    await left(app, ['gone']);
    app.find.code = 1;
    await sweep(() => []);
    assert.equal(app.file('draft-gone'), 'a draft of gone');
  } finally {
    app.over();
  }
});

test("5R7: the pane asks for the sweep a minute into its life, with the conversations the app's terminals show a daemon for", async () => {
  const app = files();
  try {
    await left(app, ['gone', 'of-a-daemon']);
    globalThis.__terminals = [
      {
        address: 't7',
        state: 'live',
        created_ms: 1,
        name: 'mc-of-a-daemon',
        labels: {},
      },
    ];
    const a = await app.pane(app.copy(), 'A');
    a.copy.run(() => a.cx.elapse(59_000));
    await turns();
    assert.equal(app.file('draft-gone'), 'a draft of gone', 'not yet');
    a.copy.run(() => a.cx.elapse(1000));
    await turns();
    await turns();
    assert.deepEqual(app.names().filter(of('gone')), []);
    assert.equal(app.file('draft-of-a-daemon'), 'a draft of of-a-daemon');
  } finally {
    app.over();
  }
});
