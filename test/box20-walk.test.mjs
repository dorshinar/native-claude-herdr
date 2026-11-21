// tools/test.sh node test/box20-walk.test.mjs
// Random orders of one person's sends through the real pane (pass 11's walk, 11C).
// The person types a message of its own name ("m3 words") into an empty box and sends it,
// presses Enter on a box that holds exactly one such message, adds to the box, clears it.
// The far side answers or not; the log shows a message, starts it or gives it back; frames,
// the moment after them, the clock's second, a reload of the mod.
// Counted at the end of each walk: a message's words twice in the box; a message that is
// nowhere (not started, not in the box, no row, not on ↑) though the person never took it
// out; a send under a name the log already gave back; a copy left in the box of a message
// that was started; a red "Not sent" over a message the ledger knows arrived.
// The suite runs a fixed list of seeds (those that failed before the box kept its marks
// among them); the long count by hand: BOX20_WALKS=450 BOX20_FROM=1 (two walks a seed).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, lifecycle, realPane, storage } from './stubs/pane.mjs';
import { texts } from './stubs/tree.mjs';
const { appHome } = await import('herdr');

await import('../mod/main.js');
const { apply } = await import('../mod/store.js');

holdClock();

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const turns = async (n = 12) => {
  for (let i = 0; i < n; i += 1)
    await new Promise(resolve => setImmediate(resolve));
};

async function walk(seed, busy, steps, reloads) {
  const rand = rng(seed);
  const pick = list => list[Math.floor(rand() * list.length)];
  const st = storage();
  globalThis.__disk.files.set(`${appHome()}/mods/my-claude/send.py`, 'pass');
  const truth = new Map(); // uuid → { k, arrived, q, s, c }
  const calls = []; // { cmd, resolve, pane, done }
  const trace = [];
  const flags = [];
  let pane = 0;
  let cur = null;
  const lines = []; // what the log holds beyond the fixture
  farSide({
    ops: {
      user: cmd =>
        new Promise(resolve => {
          const k = /^m(\d+) words$/.exec(cmd.text)?.[1] ?? '?';
          const known = truth.get(cmd.uuid);
          if (known?.c)
            flags.push(`stale: m${k} sent under a name the log gave back`);
          if (!known)
            truth.set(cmd.uuid, {
              k,
              arrived: rand() < 0.7,
              q: false,
              s: false,
              c: false,
            });
          calls.push({ cmd, resolve, pane, done: false });
        }),
    },
  });
  const open = async () => {
    pane += 1;
    const made = await realPane(
      busy ? { fixture: 'interrupt.jsonl', until: 172 } : {}
    );
    cur = made;
    const s = made.v.session.state;
    for (const [k, d] of lines) apply(s, { s: s.seq + 1, t: Date.now(), k, d });
    s.returned = [];
    made.v.session.settle();
    made.v.changed(made.cx);
    await made.cx.settle();
  };
  await open();
  const box = () => cur.v.composer.text();
  const set = text => {
    const c = cur.v.composer;
    c.input.text = text;
    c.input.set_selected_range({ start: text.length, end: text.length });
    c.changed(cur.cx);
  };
  const log = (k, d) => {
    lines.push([k, d]);
    const s = cur.v.session.state;
    apply(s, { s: s.seq + 1, t: Date.now(), k, d });
    cur.v.session.settle();
    cur.v.changed(cur.cx);
  };
  let made = 0;
  const dropped = new Set(); // messages the person took out of the box or changed there
  const inBox = () => [...box().matchAll(/m(\d+) words/g)].map(m => m[1]);
  const frame = () => {
    const said = texts(cur.cx.frame(cur.v));
    return said;
  };
  const acts = {
    async send() {
      if (box() === '') {
        made += 1;
        set(`m${made} words`);
      } else if (!/^m\d+ words$/.test(box())) return false;
      trace.push(`enter(${box()})`);
      cur.v.composer.submit(cur.cx, { person: true });
      await turns();
      return true;
    },
    async edit() {
      if (!box()) return false;
      for (const k of inBox()) dropped.add(k);
      set(`${box()} and more`);
      cur.v.composer.saveDraft();
      trace.push('edit');
      return true;
    },
    async clear() {
      if (!box()) return false;
      for (const k of inBox()) dropped.add(k);
      set('');
      cur.v.composer.saveDraft();
      trace.push('clear');
      return true;
    },
    async answer() {
      const out = calls.filter(c => !c.done && c.pane === pane);
      if (!out.length) return false;
      const call = pick(out);
      call.done = true;
      const t = truth.get(call.cmd.uuid);
      const ok = t.arrived && rand() < 0.5;
      trace.push(
        `${ok ? 'ok' : 'none'}(m${t.k}${t.arrived ? '' : ', never arrived'})`
      );
      call.resolve(
        ok ? { ok: true } : { ok: false, error: 'no answer (sending)' }
      );
      await turns();
      await cur.cx.settle();
      return true;
    },
    async logs() {
      const can = [...truth].filter(([, t]) => t.arrived && !t.s && !t.c);
      if (!can.length) return false;
      const [uuid, t] = pick(can);
      if (!t.q) {
        t.q = true;
        trace.push(`log:u(m${t.k})`);
        log('u', {
          type: 'user',
          uuid,
          text: `m${t.k} words`,
          images: [],
          files: [],
        });
      } else if (rand() < 0.5) {
        t.s = true;
        trace.push(`log:started(m${t.k})`);
        log('c', lifecycle(uuid, 'started'));
      } else {
        t.c = true;
        trace.push(`log:cancelled(m${t.k})`);
        log('c', lifecycle(uuid, 'cancelled'));
      }
      await turns(2);
      return true;
    },
    async both() {
      // Shown and given back in one read.
      const can = [...truth].filter(([, t]) => t.arrived && !t.q);
      if (!can.length) return false;
      const [uuid, t] = pick(can);
      t.q = true;
      t.c = true;
      trace.push(`log:u+cancelled(m${t.k})`);
      const s = cur.v.session.state;
      const one = {
        type: 'user',
        uuid,
        text: `m${t.k} words`,
        images: [],
        files: [],
      };
      const two = lifecycle(uuid, 'cancelled');
      lines.push(['u', one], ['c', two]);
      apply(s, { s: s.seq + 1, t: Date.now(), k: 'u', d: one });
      apply(s, { s: s.seq + 1, t: Date.now(), k: 'c', d: two });
      cur.v.session.settle();
      cur.v.changed(cur.cx);
      return true;
    },
    async frame() {
      frame();
      trace.push('frame');
      return true;
    },
    async moment() {
      cur.cx.elapse(0);
      trace.push('0ms');
      return true;
    },
    async second() {
      cur.v.composer.saveDraft();
      cur.cx.elapse(10);
      trace.push('1s');
      return true;
    },
    async reload() {
      if (!reloads) return false;
      trace.push('RELOAD');
      cur.v.session.close();
      await open();
      return true;
    },
  };
  const names = [
    'send',
    'send',
    'answer',
    'answer',
    'logs',
    'logs',
    'both',
    'frame',
    'moment',
    'second',
    'edit',
    'clear',
    'reload',
  ];
  for (let i = 0; i < steps; i += 1) await acts[pick(names)]();
  // To rest: every answer in, every message that arrived started or given back.
  trace.push('| rest');
  for (let i = 0; i < 40; i += 1) {
    const a = await acts.answer();
    const b = await acts.logs();
    if (rand() < 0.5) await acts.frame();
    if (rand() < 0.5) await acts.moment();
    if (!a && !b) break;
  }
  frame();
  cur.cx.elapse(0);
  await cur.cx.settle();
  const said = frame();
  cur.cx.elapse(10);
  await cur.cx.settle();
  // -- what stands
  const s = cur.v.session.state;
  const c = cur.v.composer;
  const text = box();
  for (let k = 1; k <= made; k += 1) {
    const mine = [...truth].filter(([, t]) => t.k === String(k));
    const started = mine.some(([, t]) => t.s);
    const times = text.split(`m${k} words`).length - 1;
    if (times > 1 && !dropped.has(String(k))) flags.push(`twice: m${k} stands ${times} times in the box`);
    const row = s.items.some(
      r => r.kind === 'user' && (r.text ?? '').includes(`m${k} words`)
    );
    const up = c.sent.some(x => String(x?.text ?? x).includes(`m${k} words`));
    if (!started && !dropped.has(String(k)) && !times && !row && !up)
      flags.push(`lost: m${k} is nowhere`);
    if (started && times && !dropped.has(String(k)))
      flags.push(`copy: m${k} was started and its copy stands in the box`);
  }
  // The box's red line is about a send that got no answer (the last of those the log
  // had not shown by then): false where the ledger says of every such message that it
  // arrived.
  const none = [...cur.v.session.sent.values()].filter(m => m.answer === 'none');
  if (/^Not sent/.test(c.error ?? '') && none.every(m => m.log === 'shown'))
    flags.push('red: "Not sent" over a message the ledger says arrived');
  if (
    said.includes('Not sent') &&
    ![...cur.v.session.sent.values()].some(
      m => m.answer === 'none' && !m.log
    ) &&
    !s.items.some(r =>
      ['cancelled', 'discarded', 'refused'].includes(r.delivery)
    )
  )
    flags.push('red: a "Not sent" bubble with nothing unsent');
  cur.v.session.close();
  st.end();
  return { flags, trace: trace.join(' '), box: text };
}

const N = Number(process.env.BOX20_WALKS ?? 150);
const FROM = Number(process.env.BOX20_FROM ?? 1);

test(`the walk: ${N * 2} random orders, nothing lost, nothing under a name the log gave back, nothing twice, no copy left`, async () => {
  const seen = new Map();
  let walks = 0;
  for (let seed = FROM; seed < FROM + N; seed += 1)
    for (const busy of [true, false]) {
      let got;
      try {
        got = await walk(seed * 2 + (busy ? 1 : 0), busy, 6 + (seed % 9), true);
      } catch (e) {
        got = { flags: [`threw: ${String(e?.stack ?? e).split('\n').slice(0, 3).join(' / ')}`], trace: '', box: '' };
      }
      walks += 1;
      for (const flag of got.flags) {
        const kind = flag.replace(/m\d+/g, 'mN').replace(/\d+ times/, 'n times');
        const had = seen.get(kind) ?? { n: 0, first: null };
        had.n += 1;
        if (!had.first || got.trace.length < had.first.trace.length)
          had.first = { seed, busy, trace: got.trace, box: got.box, flag };
        seen.set(kind, had);
      }
    }
  const found = [...seen].map(
    ([kind, { n, first }]) =>
      `${n}x ${kind}\n    shortest: seed ${first.seed} busy ${first.busy}: ${first.trace}\n    box: ${JSON.stringify(first.box)} (${first.flag})`
  );
  assert.deepEqual(found, [], `${walks} walks`);
});
