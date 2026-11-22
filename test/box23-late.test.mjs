// tools/test.sh node test/box23-late.test.mjs
// 12C1: the copies a pane before had marked in the draft it kept (`at` / `end` in the
// file beside the draft) were read by the start that has the kept files in time
// (composer.js `init`) and not by the one whose files answer after the pane started
// (`late`): there the kept draft went in as one text with no mark, a copy that is not
// all of the box stayed when the log showed its message, and Enter said the message a
// second time. The same kept files through every start, and the same asked of the box
// after the log shows the message: what the box holds, and what Enter then sends.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import {
  flush,
  holdClock,
  lifecycle,
  realPane,
  storage,
} from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');
const { tokenOf } = await import('../mod/input.js');

holdClock();

const types = (v, cx, text) => {
  v.composer.input.text = text;
  v.composer.input.set_selected_range({ start: text.length, end: text.length });
  v.composer.changed(cx);
};
// Lines arrive in the pane's log, in one read.
const reads = (v, cx, ...lines) => {
  const s = v.session.state;
  for (const [k, d] of lines) apply(s, { s: s.seq + 1, t: Date.now(), k, d });
  v.session.settle();
  v.changed(cx);
};
async function moment(cx) {
  await cx.settle();
  cx.elapse(10);
  await cx.settle();
}
// A frame and the moment after it.
const drawn = (v, cx) => {
  const said = texts(cx.frame(v));
  cx.elapse(0);
  return said;
};
const u = (uuid, text) => [
  'u',
  { type: 'user', uuid, text, images: [], files: [] },
];
const started = uuid => ['c', lifecycle(uuid, 'started')];
const BUSY = { fixture: 'interrupt.jsonl', until: 172 }; // a turn runs

const PASTE = 'alpha\nbeta\ngamma';
const TOKEN = tokenOf(1, PASTE);
// A pasted text that begins as a shell line does: sent, and back in the box with no
// answer, it stands there as a token again (composer.js `asMessage`).
const LOG = '!! build failed\nexit 2';
const LOG_TOKEN = tokenOf(1, LOG);
const copy = (uuid, text, at) => ({
  text,
  uuid,
  files: [],
  drafted: true,
  at,
  end: at + text.length,
});

// What a pane before this one left (the draft, what was pasted into it, the file beside
// it with each copy's mark), the message the log then shows, and what the box is after
// that: `rest` as the box that took the draft as it was kept shows it, `said` as it
// goes out; `as`: the name Enter sends it under, null for a new one. `above`: what the
// box holds above the kept draft (a message that was still on its way comes back there).
// `key`: before the log shows it he types in the box, [what stood there, what stands
// there now]; `quiet`: nothing under the box says that a message is in it; `then`: what
// the case shows, where no copy goes; `todo`: by start, where the code does not hold it.
const GOES = 'the log shows the message, its copy goes, and Enter sends the rest once';
const KEPT = [
  {
    name: 'a line under the copy',
    draft: 'deploy it once\nand then rest',
    sending: [copy('u-1', 'deploy it once', 0)],
    rest: 'and then rest',
    said: 'and then rest',
    as: null,
  },
  {
    name: 'two copies',
    draft: 'first one\nsecond one',
    sending: [copy('u-1', 'first one', 0), copy('u-2', 'second one', 10)],
    rest: 'second one',
    said: 'second one',
    as: 'u-2',
  },
  {
    name: 'the copy under a paste and above a line',
    draft: `${TOKEN}\ndeploy it once\nand then rest`,
    pastes: [[1, PASTE]],
    sending: [copy('u-1', 'deploy it once', TOKEN.length + 1)],
    rest: `${TOKEN}\nand then rest`,
    said: `${PASTE}\nand then rest`,
    as: null,
  },
  {
    name: 'two copies, the second one arrives',
    draft: 'first one\nsecond one\nand a line',
    sending: [copy('u-0', 'first one', 0), copy('u-1', 'second one', 10)],
    rest: 'first one\nand a line',
    said: 'first one\nand a line',
    // (The first copy's message is still the box's, and his line under it is not its
    // words: what Enter sends is a new message.)
    as: null,
  },
  {
    name: 'the copy under a message that was still on its way',
    draft: 'deploy it once\nand then rest',
    sending: [
      { text: 'on its way', uuid: 'u-9', files: [] },
      copy('u-1', 'deploy it once', 0),
    ],
    above: 'on its way\n',
    rest: 'and then rest',
    said: 'and then rest',
    as: null,
  },
  // 12T1: two sends got no answer, the second one's copy came back above the first
  // one's: the kept file names them in the order they were sent, the draft has them in
  // the other. The marks are the text's order (boxmarks.js: `reach` is the last one's
  // end, and a key behind it reads no change): taken in the file's order, a key in the
  // lower copy left its mark, and the changed line was cut when its message arrived.
  {
    name: "two copies, the later one's above, and a key in the lower one",
    then: 'his changed line is no copy: the log shows its message, the line stays whole, and Enter sends the box',
    draft: 'second one\nfirst one',
    sending: [copy('u-1', 'first one', 11), copy('u-2', 'second one', 0)],
    order: ['u-2', 'u-1'],
    key: ['first one', 'first Xone'],
    rest: 'second one\nfirst Xone',
    said: 'second one\nfirst Xone',
    as: null,
  },
  // 12T2: the copy stands in the draft as a token, and the kept file has its words
  // written out: compared as the draft shows them it had no mark, stayed under his
  // line when the log showed the message, and Enter said it a second time.
  {
    name: "the copy is a paste's token, above a line",
    draft: `${LOG_TOKEN}\nand then rest`,
    pastes: [[1, LOG]],
    sending: [{ ...copy('u-1', LOG, 0), end: LOG_TOKEN.length }],
    rest: 'and then rest',
    said: 'and then rest',
    as: null,
    // (Found writing this, not fixed here: the kept draft that waits aside is written
    // out, begins with "!" then, and goes into the box as one token of all of it
    // (`asMessage`), with no mark: the copy stays, and Enter says the message again.)
    todo: Object.fromEntries(
      ['late, typed since', 'late, typed since, and the pane closed'].map(start => [
        start,
        'a kept draft that begins with such a token comes back from aside as one token, and its copy has no mark',
      ])
    ),
  },
  // 12T3: the two kept files are written at different moments: the one beside the
  // draft still says "ok" at 0..2, the draft says "ok then". No copy, and the message
  // is over: taken for one all the same, the start whose files answer late said "Still
  // in the box: this was sent…" over words that are his. (The start that has them in
  // time lets such a mark go at its first splice: boxmarks.js `across`.)
  {
    name: 'a mark the draft no longer has as lines of its own',
    then: 'the words are his: nothing is said of a message, the log shows it, the line stays whole, and Enter sends it as a new one',
    draft: 'ok then',
    sending: [copy('u-1', 'ok', 0)],
    quiet: true,
    rest: 'ok then',
    said: 'ok then',
    as: null,
  },
];

// How the pane came by those files.
const STARTS = {
  // They answered in time: the box is made with them.
  init: async (st, k) => {
    st.set('draft:t', k.draft);
    if (k.pastes) st.set('pastes:t', JSON.stringify(k.pastes));
    st.set('sending:t', JSON.stringify(k.sending));
    const { v, cx } = await realPane(BUSY);
    return { v, cx, rest: k.rest };
  },
  // They answered after the pane had started without them, the box still empty.
  late: async (st, k) => {
    const { v, cx } = await realPane(BUSY);
    v.composer.late(found(k), cx);
    await cx.settle();
    return { v, cx, rest: k.rest };
  },
  // …and he had typed by then: the kept draft waits, and comes written out when the
  // box is empty.
  'late, typed since': async (st, k) => {
    const { v, cx } = await realPane(BUSY);
    types(v, cx, 'typed since');
    v.composer.late(found(k), cx);
    await cx.settle();
    assert.equal(v.composer.text(), 'typed since');
    types(v, cx, '');
    await moment(cx);
    return { v, cx, rest: k.said };
  },
  // …or the pane closed before the box was empty: the next one has the kept draft
  // above what he typed (`under`), from the file beside the draft.
  'late, typed since, and the pane closed': async (st, k) => {
    const one = await realPane(BUSY);
    types(one.v, one.cx, 'typed since');
    one.v.composer.late(found(k), one.cx);
    await one.cx.settle();
    one.v.composer.saveDraft();
    one.v.session.close();
    const { v, cx } = await realPane(BUSY);
    return { v, cx, rest: k.said, under: '\ntyped since' };
  },
};
const found = k => ({
  draft: k.draft,
  pastes: k.pastes ? JSON.stringify(k.pastes) : null,
  sending: JSON.stringify(k.sending),
});

for (const k of KEPT)
  for (const [start, begin] of Object.entries(STARTS))
    test(`${k.name} (${start}): ${k.then ?? GOES}`, { todo: k.todo?.[start] }, async t => {
      const st = storage();
      t.after(() => st.end());
      globalThis.__disk.files.set(
        `${appHome()}/mods/my-claude/send.py`,
        'pass'
      );
      const calls = [];
      farSide({
        ops: {
          user: cmd => new Promise(resolve => calls.push({ cmd, resolve })),
        },
      });
      const { v, cx, rest, under = '' } = await begin(st, k);
      t.after(() => v.session.close());
      const above = k.above ?? '';
      assert.equal(
        v.composer.said(),
        `${above}${expand(k.draft, k)}${under}`,
        'the box holds the kept draft'
      );
      const first = drawn(v, cx);
      await moment(cx);
      if (k.quiet)
        assert.deepEqual(
          first.filter(x => /^(Still|Back) in the box/.test(x)),
          [],
          'no line under the box speaks of a message in it'
        );
      if (k.order)
        assert.deepEqual(
          v.composer.marks.copies.map(m => m.uuid),
          k.order,
          "the marks stand in the text's order"
        );
      if (k.key) {
        types(v, cx, v.composer.text().replace(...k.key));
        drawn(v, cx);
        await moment(cx);
        assert.equal(
          v.composer.copyOf('u-1') ?? null,
          null,
          'a key inside the copy ends its mark'
        );
      }
      const arrived = k.sending.find(m => m.uuid === 'u-1');
      reads(v, cx, u('u-1', arrived.text), started('u-1'));
      drawn(v, cx);
      await moment(cx);
      drawn(v, cx);
      await moment(cx);
      assert.equal(
        v.composer.text(),
        `${above}${rest}${under}`,
        'the copy of the message that arrived is out of the box, and nothing else is'
      );
      v.composer.submit(cx, { person: true });
      await cx.settle();
      for (let i = 0; i < 80 && !calls.length; i += 1) await flush();
      assert.equal(calls.length, 1);
      const sent = calls[0].cmd;
      assert.equal(sent.text, `${above}${k.said}${under}`);
      assert.notEqual(
        sent.uuid,
        'u-1',
        'the message that arrived is not said again'
      );
      if (k.as && !under) assert.equal(sent.uuid, k.as);
      else
        assert.ok(
          !k.sending.some(m => m.uuid === sent.uuid),
          'a new message, under a new name'
        );
      calls.forEach(c => c.resolve({ ok: true }));
      await cx.settle();
    });

// The kept draft as it goes out.
function expand(draft, k) {
  return (k.pastes ?? []).reduce(
    (said, [n, whole]) => said.replace(tokenOf(n, whole), () => whole),
    draft
  );
}
