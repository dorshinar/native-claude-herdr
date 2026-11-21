// The walk of test/box20-walk.test.mjs as a function others can call (pass 11's walk, 11C),
// with the three acts pass 11's thermo lens added (11H2): a character typed at the top of
// the box, one typed at a line break (the end of the first line or the start of the
// second), and a new last line typed under what the box holds. With the stock list of
// acts (`STOCK`) and the same seed it is that walk, step for step.
// `drops`: which messages an act of the person's makes his own words (and so no copy the
// pane must take out, and no loss if he takes them out): 'all' as the stock acts do
// (every message the box holds), 'lines' for the three new acts: only a message on the
// line he typed in. A new line under the box's last line is in no message's line (11H3).
// And one more act for pass 11's tests lens (11T2, `LOWER`): a character typed inside a
// copy that stands below another line (`editLow`: the lower of two copies, the first
// send that failed under the second). That line is his words from then on, and the walk
// counts it where the pane takes it out of the box ("taken"): the copy of a message that
// arrived goes, a line he changed does not.
// `probe(cur, trace)`: called after every step.
import { farSide } from './far.mjs';
import { lifecycle, realPane, storage } from './pane.mjs';
import { texts } from './tree.mjs';
const { appHome } = await import('herdr');
const { apply } = await import('../../mod/store.js');

export const STOCK = [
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
export const WIDE = [...STOCK.slice(0, -1), 'editTop', 'editMid', 'newLineEnd', 'newLineEnd', 'reload'];
// (Weighted towards two copies in the box and a key inside the lower one.)
export const LOWER = [
  'send',
  'send',
  'send',
  'answer',
  'answer',
  'answer',
  'logs',
  'logs',
  'logs',
  'frame',
  'moment',
  'second',
  'editLow',
  'editLow',
  'editLow',
  'newLineEnd',
  'clear',
  'reload',
];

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

export async function walk(seed, busy, steps, reloads, { names = STOCK, drops = 'lines', probe = null } = {}) {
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
  const his = []; // lines he changed a character inside of (`editLow`): [{ k, line }], until he clears the box
  const inBox = () => [...box().matchAll(/m(\d+) words/g)].map(m => m[1]);
  // The messages on line `i` of the box (-1: on none), or every one in it (`drops`).
  const on = i =>
    drops === 'all' ? inBox() : i < 0 ? [] : [...(box().split('\n')[i] ?? '').matchAll(/m(\d+) words/g)].map(m => m[1]);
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
      his.length = 0;
      set('');
      cur.v.composer.saveDraft();
      trace.push('clear');
      return true;
    },
    // A character inside the lowest line that is a message's words and has a line
    // above it. Kept as the clock keeps it: a reload finds his line.
    async editLow() {
      const all = box().split('\n');
      const i = all.findLastIndex((line, at) => at > 0 && /^m\d+ words$/.test(line));
      if (i < 0) return false;
      const k = /^m(\d+)/.exec(all[i])[1];
      dropped.add(k);
      all[i] = `m${k} wo~${his.length + 1}rds`;
      his.push({ k, line: all[i] });
      set(all.join('\n'));
      cur.v.composer.saveDraft();
      trace.push(`editLow(m${k})`);
      return true;
    },
    async editTop() {
      if (!box()) return false;
      for (const k of on(0)) dropped.add(k);
      set(`x ${box()}`);
      trace.push('editTop');
      return true;
    },
    async editMid() {
      const at = box().indexOf('\n');
      if (at < 0) return false;
      const first = rand() < 0.5;
      for (const k of on(first ? 0 : 1)) dropped.add(k);
      const where = first ? at : at + 1;
      set(box().slice(0, where) + 'y' + box().slice(where));
      trace.push(first ? 'editMid(end of line 1)' : 'editMid(start of line 2)');
      return true;
    },
    async newLineEnd() {
      if (!box()) return false;
      for (const k of on(-1)) dropped.add(k);
      set(`${box()}\nmore typed`);
      trace.push('lineEnd');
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
  for (let i = 0; i < steps; i += 1) {
    await acts[pick(names)]();
    probe?.(cur, trace);
  }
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
  for (const { k, line } of his)
    if (!text.includes(line)) flags.push(`taken: the line of m${k} that he changed went out of the box`);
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

// `n` seeds from `from`, two walks a seed (a turn runs, or none): what was flagged, by
// kind, each with its shortest walk. `stepsOf(seed)`: how many acts a walk has.
export async function tally(n, from, stepsOf, options) {
  const seen = new Map();
  let walks = 0;
  for (let seed = from; seed < from + n; seed += 1)
    for (const busy of [true, false]) {
      let got;
      try {
        got = await walk(seed * 2 + (busy ? 1 : 0), busy, stepsOf(seed), true, options);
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
  return { found, walks };
}
