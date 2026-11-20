// What the mod keeps from one start of the app to the next (mod/kept.js), against an app
// that keeps things as the real one does (stubs/keeps.mjs): each copy of the mod has its
// own view of the mod's storage and writes the whole file from it (4A10: an older pane's
// write took a newer tab's conversation and other panes' drafts out of the file).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

const clock = holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { keep, kept, keepTabRecord, tabRecord, takeOver } =
  await import('../mod/kept.js');
const { forgetAll } = await import('../mod/agent.js');

const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
const TABS = ['A', 'B', 'C'];
const show = tab => {
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/w',
      tabs: TABS.map(id => ({ id, active: id === tab })),
    },
  ];
};

// An app that keeps things, with three tabs and nobody on the far side. `end()` after.
function world() {
  farSide();
  const app = appKeeps();
  const made = [];
  globalThis.__panes = TABS.map(id => ({
    pane: `p${id}`,
    mod: 'my-claude',
    tab: id,
  }));
  globalThis.__shared = {};
  show('A');
  // A pane as the app makes it in a copy of the mod: shown in `tab` (or, with `drawn`
  // false, made and never drawn), and started as far as it gets by itself.
  app.pane = async (copy, tab, { drawn = true } = {}) => {
    const cx = context();
    cx.started = true;
    const v = new MyClaude();
    made.push(v);
    globalThis.__props = copy.props ?? undefined;
    show(tab);
    copy.run(() => {
      v.init({}, cx);
      if (!drawn) return;
      v.render(cx);
      cx.elapse(120);
    });
    await app.settled();
    await turns();
    const pane = {
      v,
      cx,
      copy,
      // The person types (the box holds `text`), and the pane's clock comes by.
      async types(text) {
        v.composer.input.text = text;
        copy.run(() => {
          v.composer.changed(cx);
          cx.elapse(1000);
        });
        await app.settled();
      },
    };
    return pane;
  };
  // The app ends and starts again.
  app.again = () => {
    for (const v of made.splice(0)) v.session?.close();
    forgetAll();
    app.restart();
  };
  app.over = () => {
    app.again();
    app.end();
    for (const name of ['__panes', '__spaces', '__shared', '__props'])
      globalThis[name] = undefined;
  };
  return app;
}

// The app's old storage lost a tab's record (seen on the person's window, 2026-11-19: two
// of four tabs were not in the file any more), and nothing else was told: the pane's
// stand-in, a terminal that outlives the app, still names the conversation.
test('a tab nobody kept a record of goes by what its stand-in says: no new conversation is made up', async () => {
  const app = world();
  try {
    globalThis.__terminals = [
      {
        address: 't9',
        state: 'live',
        created_ms: 1,
        labels: { 'my-claude.agent': 'pB', 'my-claude.slot': 'p0123456789ab' },
      },
    ];
    const b = await app.pane(app.copy(), 'B');
    assert.equal(b.v.slot, 'p0123456789ab');
    assert.equal(tabRecord('B').slot, 'p0123456789ab', 'kept from now on');
    // Another pane's stand-in says nothing of this one: its conversation is new.
    const c = await app.pane(app.copy(), 'C');
    assert.match(c.v.slot, /^p[0-9a-f]{12}$/);
    assert.notEqual(c.v.slot, 'p0123456789ab');
    // What is kept comes first, whatever a stand-in says.
    keepTabRecord('A', { slot: 'p00000000kept', cwd: '/w', machine: null });
    globalThis.__terminals.push({
      address: 't8',
      state: 'live',
      created_ms: 2,
      labels: { 'my-claude.agent': 'pA', 'my-claude.slot': 'p0000000other' },
    });
    const a = await app.pane(app.copy(), 'A');
    assert.equal(a.v.slot, 'p00000000kept');
  } finally {
    globalThis.__terminals = undefined;
    app.over();
  }
});

// -- the stand-in: the app's own storage, as the probe found it ----------------------------------

test("the stand-in's storage is the app's: each copy has its own view of it, as the file was when the copy was made, and a write is the whole file from that view", () => {
  const app = appKeeps();
  try {
    const a = app.copy();
    a.run(() => localStorage.setItem('k1', 'from a'));
    const b = app.copy();
    b.run(() => {
      assert.equal(
        localStorage.getItem('k1'),
        'from a',
        'made after it was written'
      );
      localStorage.setItem('k2', 'from b');
    });
    assert.deepEqual(app.store(), { k1: 'from a', k2: 'from b' });
    a.run(() => {
      assert.equal(
        localStorage.getItem('k2'),
        undefined,
        'written after this copy was made'
      );
      localStorage.setItem('k3', 'from a');
    });
    assert.deepEqual(
      app.store(),
      { k1: 'from a', k3: 'from a' },
      "the newer copy's key is gone from the file"
    );
    b.run(() =>
      assert.equal(
        localStorage.getItem('k2'),
        'from b',
        'its own view still has it'
      )
    );
    // After a start of the app a copy has what the file holds.
    app.restart();
    app.copy().run(() => assert.equal(localStorage.getItem('k2'), undefined));
  } finally {
    app.end();
  }
});

test('the stand-in gives a pane with props another storage when the app brings it back: their keys are sorted then', () => {
  const app = appKeeps();
  try {
    const props = { slot: 's1', cwd: '/w' };
    app
      .copy(props)
      .run(() => localStorage.setItem('k', 'written when it was made'));
    app.restart();
    const back = app.copy(props, { restored: true });
    assert.deepEqual(Object.keys(back.props), ['cwd', 'slot']);
    back.run(() => assert.equal(localStorage.getItem('k'), undefined));
    // Props that are sorted as written, and a pane without props, keep their file.
    app
      .copy({ cwd: '/w', slot: 's1' })
      .run(() => localStorage.setItem('k', 'sorted'));
    app
      .copy({ cwd: '/w', slot: 's1' }, { restored: true })
      .run(() => assert.equal(localStorage.getItem('k'), 'sorted'));
  } finally {
    app.end();
  }
});

// -- the panes ---------------------------------------------------------------------------------

test("two panes without props: the older one saves a draft after the newer one's conversation was written down, and after the app's next start each has its own conversation", async () => {
  const app = world();
  try {
    const a = await app.pane(app.copy(), 'A');
    const b = await app.pane(app.copy(), 'B');
    assert.equal(a.v.ready && b.v.ready, true);
    const [slotA, slotB] = [a.v.slot, b.v.slot];
    assert.notEqual(slotA, slotB);
    await a.types("the older pane's draft");

    app.again();
    // The newer tab is the one shown at the start.
    const b2 = await app.pane(app.copy(), 'B');
    assert.equal(b2.v.slot, slotB, 'its own conversation, none made up');
    const a2 = await app.pane(app.copy(), 'A');
    assert.equal(a2.v.slot, slotA);
    assert.equal(a2.v.composer.text(), "the older pane's draft");
    assert.equal(app.storeWrites, 0, "nothing writes the app's own storage");
    assert.equal(globalThis.__shared['my-claude.kept'], undefined, 'and no choice was made up');
  } finally {
    app.over();
  }
});

test("a pane's draft, and what was pasted into it, are still there after another pane wrote its own", async () => {
  const app = world();
  try {
    const a = await app.pane(app.copy(), 'A');
    const b = await app.pane(app.copy(), 'B');
    const long = Array.from({ length: 40 }, (_, i) => `pasted line ${i}`).join(
      '\n'
    );
    await b.types(long);
    assert.match(b.v.composer.text(), /^\[Pasted text #1 \+\d+ lines\]$/);
    await a.types("a's words");
    await b.types(`${b.v.composer.text()} and b's words`);
    await a.types("a's words, more of them");

    app.again();
    const a2 = await app.pane(app.copy(), 'A');
    const b2 = await app.pane(app.copy(), 'B');
    assert.equal(a2.v.composer.text(), "a's words, more of them");
    assert.equal(b2.v.composer.said(), `${long} and b's words`);
    // Sent, or taken out: nothing of it is back at the next start.
    await b2.types('');
    b2.v.composer.pastes.clear();
    b2.v.composer.savePastes();
    await app.settled();
    // (The files of a conversation that was opened stay, empty: 5R3.)
    assert.deepEqual(app.names().filter(name => app.file(name)), [`draft-${a2.v.slot}`]);
    app.again();
    const b3 = await app.pane(app.copy(), 'B');
    assert.equal(b3.v.composer.text(), '');
  } finally {
    app.over();
  }
});

test('a pane with props has its draft after the app brought it back, though the app gives it another storage then', async () => {
  const app = world();
  try {
    const props = { slot: 'own-slot', cwd: '/w' };
    const made = await app.pane(app.copy(props), 'A');
    assert.equal(made.v.slot, 'own-slot');
    await made.types('typed in the pane as tab.new made it');
    app.again();
    const back = await app.pane(app.copy(props, { restored: true }), 'A');
    assert.equal(
      back.v.composer.text(),
      'typed in the pane as tab.new made it'
    );
  } finally {
    app.over();
  }
});

// -- what the old storage held -------------------------------------------------------------------

const OLD = {
  'tab:A': JSON.stringify({ slot: 'slot-of-a', cwd: '/a', machine: 'far' }),
  'draft:slot-of-a': 'a draft of before [Pasted text #2 +1 lines]',
  'pastes:slot-of-a': JSON.stringify([[2, 'what was pasted before']]),
  'sending:slot-of-a': JSON.stringify([
    { text: 'on its way when the app ended', files: [] },
  ]),
  'quote:auto': 'off',
};
const fill = (app, entries) => {
  const first = app.copy();
  for (const [key, value] of Object.entries(entries))
    first.storage.setItem(key, value);
  app.storeWrites = 0;
};

test('what the old storage held is taken over once: the conversation of a tab, its draft, what was pasted, a message on its way, a choice', async () => {
  const app = world();
  try {
    fill(app, OLD);
    const before = app.disk.files.get(app.storePath());
    app.restart();

    const a = await app.pane(app.copy(), 'A');
    assert.equal(
      a.v.slot,
      'slot-of-a',
      'the conversation it had, none made up'
    );
    assert.deepEqual([a.v.p.cwd, a.v.p.machine], ['/a', 'far']);
    assert.equal(
      a.v.composer.text(),
      'on its way when the app ended\na draft of before [Pasted text #2 +1 lines]'
    );
    assert.equal(a.v.composer.pastes.get(2), 'what was pasted before');
    assert.equal(keep.getItem('quote:auto'), 'off');
    // In the places of its own from now on, and the old storage as it was.
    assert.deepEqual(
      { ...tabRecord('A'), at: 0 },
      { slot: 'slot-of-a', cwd: '/a', machine: 'far', at: 0 }
    );
    assert.equal(
      app.file('draft-slot-of-a'),
      'on its way when the app ended\na draft of before [Pasted text #2 +1 lines]'
    );
    assert.equal(app.file('pastes-slot-of-a'), OLD['pastes:slot-of-a']);
    assert.equal(app.disk.files.get(app.storePath()), before);
    assert.equal(app.storeWrites, 0);

    // The draft is sent, the choice taken back: neither is back at the next start,
    // though the old storage still holds them.
    await a.types('');
    keep.removeItem('quote:auto');
    assert.equal(
      app.file('draft-slot-of-a'),
      '',
      'an empty file says the old draft was taken over'
    );
    assert.equal(app.file('sending-slot-of-a'), '');
    app.again();
    const again = await app.pane(app.copy(), 'A');
    assert.equal(again.v.slot, 'slot-of-a');
    assert.equal(again.v.composer.text(), '');
    assert.equal(keep.getItem('quote:auto'), null);
  } finally {
    app.over();
  }
});

test("after a save of the mod's files every copy hands on its own view of the old storage: a pane that is never drawn before the app ends has its conversation at the next start", async () => {
  const app = world();
  try {
    // As the old code left it: the newer pane wrote down its tab's conversation, then
    // the older one saved its draft, and the file lost the newer tab.
    const older = app.copy();
    older.storage.setItem(
      'tab:A',
      JSON.stringify({ slot: 'slot-of-a', cwd: '/a', machine: null })
    );
    const newer = app.copy();
    newer.storage.setItem(
      'tab:B',
      JSON.stringify({ slot: 'slot-of-b', cwd: '/b', machine: null })
    );
    newer.storage.setItem('draft:slot-of-b', "the newer pane's draft");
    older.storage.setItem('draft:slot-of-a', "the older pane's draft");
    assert.equal(
      app.store()['tab:B'],
      undefined,
      'the file no longer has the newer tab'
    );
    app.storeWrites = 0;

    // The mod's files are saved: every copy is made again, with the view it had. Tab A
    // is shown; tab B's pane is made and not drawn.
    const a = await app.pane(older, 'A');
    assert.equal(a.v.slot, 'slot-of-a');
    assert.equal(a.v.composer.text(), "the older pane's draft");
    const b = await app.pane(newer, 'B', { drawn: false });
    assert.equal(b.v.ready, false);

    app.again();
    const back = await app.pane(app.copy(), 'B');
    assert.equal(
      back.v.slot,
      'slot-of-b',
      'its own conversation, none made up'
    );
    assert.equal(app.storeWrites, 0);
    // Drawn before the app ends, a pane takes its draft from its own view too. (Another
    // course of the same events: what the start above wrote is not there.)
    app.again();
    globalThis.__shared = {};
    for (const name of app.names()) app.disk.files.delete(`${app.root}/data/my-claude/kept/${name}`);
    const drawn = await app.pane(newer, 'B');
    assert.equal(drawn.v.slot, 'slot-of-b');
    assert.equal(drawn.v.composer.text(), "the newer pane's draft");
  } finally {
    app.over();
  }
});

test('a tab whose conversation nobody has told is looked up in the old storage, and told from there; what every copy reads comes first', () => {
  const app = world();
  try {
    fill(app, OLD);
    app.restart();
    const copy = app.copy();
    copy.run(() => {
      assert.equal(tabRecord('B'), null);
      assert.equal(tabRecord('A').slot, 'slot-of-a');
    });
    assert.equal(
      globalThis.__shared['my-claude.tabs'].A.slot,
      'slot-of-a',
      'told to every copy'
    );
    // Another copy, whose view of the old storage has nothing, reads it there.
    app.restart();
    assert.equal(tabRecord('A').slot, 'slot-of-a');
    keepTabRecord('A', { slot: 'newer', cwd: '/n', machine: null });
    copy.run(() => assert.equal(tabRecord('A').slot, 'newer'));
    // A copy that is made hands on the tabs that exist, and no others.
    globalThis.__shared = {};
    const more = app.copy();
    more.storage.setItem('tab:C', JSON.stringify({ slot: 'slot-of-c' }));
    more.storage.setItem(
      'tab:gone',
      JSON.stringify({ slot: 'of a tab that was closed' })
    );
    app.storeWrites = 0;
    more.run(() => takeOver());
    assert.deepEqual(
      Object.keys(globalThis.__shared['my-claude.tabs']).sort(),
      ['A', 'C']
    );
    assert.deepEqual(globalThis.__shared['my-claude.kept'], {
      'quote:auto': 'off',
    });
    assert.equal(app.storeWrites, 0);
  } finally {
    app.over();
  }
});

// -- the files -----------------------------------------------------------------------------------

test("a conversation's file is written one write at a time, the newest text last; nothing kept leaves no file", async () => {
  const app = appKeeps();
  try {
    for (const text of ['one', 'two', 'three']) kept.of('s').draft.set(text);
    assert.equal(
      kept.of('s').draft.get(),
      'three',
      'read at once, by every copy'
    );
    await app.settled();
    assert.equal(app.file('draft-s'), 'three');
    const writes = app.disk.calls.filter(([name]) => /^write/.test(name));
    assert.deepEqual(writes, [
      ['writeTextFile', 'data/my-claude/kept/draft-s'],
      ['writeTextFile', 'data/my-claude/kept/draft-s'],
    ]);
    assert.equal(app.disk.mixed, 0);
    kept.of('s').draft.set('');
    kept.of('s').sending.set('[]');
    kept.of('s').sending.remove();
    await app.settled();
    assert.deepEqual(app.names(), []);
    assert.equal(app.storeWrites, 0);
  } finally {
    app.end();
  }
});

test('a file that no longer holds what this run saw there is read again and written over; a text of more than a megabyte is kept all the same', async () => {
  const app = appKeeps();
  try {
    const path = `${app.root}/data/my-claude/kept/draft-s`;
    kept.of('s').draft.set('mine');
    await app.settled();
    app.disk.files.set(path, "another window's");
    kept.of('s').draft.set('mine, newer');
    await app.settled();
    assert.equal(app.file('draft-s'), 'mine, newer');
    // More than writeTextFile takes: written in place, one write at a time.
    const large = 'x'.repeat(1024 * 1024 + 10);
    kept.of('s').pastes.set(large);
    kept.of('s').pastes.set(`${large}y`);
    await app.settled();
    assert.equal(app.file('pastes-s'), `${large}y`);
    assert.equal(app.disk.mixed, 0);
    // And read back at the next start, then small again.
    app.restart();
    const cx = context();
    cx.started = true;
    const { opened } = await import('../mod/kept.js');
    let started = 0;
    opened('s', cx, () => (started += 1));
    assert.equal(started, 0, 'not before the files were read');
    await app.settled();
    await turns();
    assert.equal(started, 1);
    assert.equal(kept.of('s').pastes.get(), `${large}y`);
    assert.equal(kept.of('s').draft.get(), 'mine, newer');
    kept.of('s').pastes.set('[]');
    await app.settled();
    assert.equal(app.file('pastes-s'), '[]');
    // Read already: the next pane of this conversation starts at once.
    opened('s', cx, () => (started += 1));
    assert.equal(started, 2);
  } finally {
    app.end();
  }
});

test("a call the app dropped (its pane closed) holds nothing back: the next pane of the conversation starts, and its draft is written", async () => {
  const app = appKeeps();
  try {
    const { opened } = await import('../mod/kept.js');
    const cx = context();
    cx.started = true;
    // A pane asks for what is kept, and closes before the answer: none ever comes.
    app.disk.lost.add('readTextFile');
    let first = 0;
    opened('s', cx, () => (first += 1));
    await turns();
    app.disk.lost.clear();
    let second = 0;
    opened('s', cx, () => (second += 1));
    await turns();
    assert.deepEqual([first, second], [0, 1]);
    // A write on its way when its pane closed.
    app.disk.lost.add('writeTextFile');
    kept.of('s').draft.set('of the pane that closed');
    await turns();
    app.disk.lost.clear();
    kept.of('s').draft.set('of the next pane');
    await turns();
    assert.equal(app.file('draft-s'), '', 'one write of a file at a time: not yet (empty since it was opened)');
    clock.now += 16000;
    kept.of('s').draft.set('of the next pane, a moment later');
    await turns();
    assert.equal(app.file('draft-s'), 'of the next pane, a moment later');
  } finally {
    app.end();
  }
});
