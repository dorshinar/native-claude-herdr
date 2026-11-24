// A random walk over the pane's LINK: the real pane (main.js), its box and its session
// (transport.js) over a seeded far side, with a person's oracle at the end of each walk
// and while it goes. Pass 24's robustness lens wrote it (`/tmp/p24-throws/walk.mjs`), and
// test/r24-walk.test.mjs runs it from here on. A CHANGE TO transport.js RUNS THIS.
//
// The far side (`world`): one slot, its daemons one after the other (each with a log of
// its own and a generation), and what each call is answered with, by its kind (`ensure`,
// `status`, a read: `tail`, a `send`, `hc run`): right, or as the walk set it for the
// next calls of that kind (MODES): `late` (right, 20 s on, or when the next call is
// made), `never`, `error` (the link's words, exit 255), `half` (the first half of the
// answer, exit 0), `shape` (JSON of another shape: SHAPES), `older` (what the daemon
// before this one would have said), `stale` (a daemon of another generation, "being put
// to sleep", "rewound"), `lostsend` (done there, and the answer never comes).
// The reader of this far side SAYS HOW MANY BYTES IT SENT (`n` in its header), as
// tail.py does (24R1b; READER 'today': a reader of before that, as one that is still
// installed on a machine may be: no `n`, and a log's start marked "snapshot": for that
// reader a log's start cut on a line's end is still taken, and such a walk is flagged
// `rows-differ`: test/r24-read.test.mjs pins which cuts).
//
// The acts (ACTS; a walk is 12 of them, then the world mends and 200 s pass):
//   send        he types a message and presses Enter (not while the box holds words)
//   again       he presses Enter on what the box holds (a message that came back)
//   wait S      S seconds pass
//   mode K M N  the next N calls of kind K are answered as M
//   drop, back  the link goes, the link returns
//   replace     another daemon takes the slot (its log starts over, the history first)
//   kill        the daemon dies
//   reload      the mod is loaded again: the pane closes, another opens on the same keeps
//   jump        eight hours pass in one step (a laptop that slept)
//   close       the pane closes, and a minute passes
// Each walk is drawn from its seed AS IT GOES (what an act does depends on the pane: no
// send while the box holds words), exactly as the lens' walk drew it: its seeds are the
// same walks here. What was done is kept as a script (`trace`: every drawn number in
// it), which `once` runs again as it stands and `shrunk` shortens.
//
// The oracle (a flag's kind):
//   lost-silently             a message he sent is in no log, and nothing tells him: not
//                             the box (his words back), not a "Not sent" line, not a row
//   same-daemon-took-it-twice one daemon handed one message to Claude twice (a resend
//                             under another name: `sendsAs`)
//   sent-more-than-pressed    a message reached Claude more often than he pressed Enter
//   one-name-twice            …and under one name
//   arrived-and-still-in-box  the log shows a message, the link is live, and his box
//                             still holds it (not where the pane said it may have run)
//   rows-differ               once the link is back: the pane's user rows are not the
//                             log's, in order, none twice, none missing
//   asleep-on-older-log       the same, of a pane that sleeps over the log it read
//                             while the slot has a newer one that nobody writes any
//                             more (24R5, see below)
//   link-not-back             the world mended 200 s ago and the pane is not reading
//   line-stays                …or it is, and still says a line about the link
//   not-connected-while-link-up  "Not connected" for a minute with the link up and no
//                             fault of the far side in the two minutes before
//   raw-js-on-line, raw-js-under-box  a JS message where a sentence should stand
//   own-fault                 the pane's own code threw under the reading
//   timer-after-close         a pane that closed left a repeating timer
//   calls-after-close         …or still calls the far side a minute after it closed, or
//                             more than CLOSED_MOST times in that minute (what a closing
//                             pane has under way ends by its deadlines: the lens saw 3
//                             to 22 short calls, and so does this walk)
//   spin-at-rest              more than 12 calls in the last minute of a mended world
//   submit-threw, unhandled, walk-threw, frame-threw   something threw
//
// NOT HELD AGAINST THE PANE (each looked at with its shortest walk):
//   - "stopped" is a state to rest in: a log nobody writes was read to its end.
//   - A pane that sleeps while a daemon lives (somebody else woke the conversation)
//     learns it from its clock, and only while it is drawn (main.js `lookAgain`, every
//     30 s): so while the world mends he LOOKS at the pane, a frame a second, and the
//     rows are held from then on. (Seed 500488: `born; kill; mode send lostsend 1;
//     jump; replace; send 1`.)
//   - A message that the pane said "may have run" (`maybeRan`) stays in the box by
//     design, and a pane loaded again restores the box's words with no word of that:
//     the oracle remembers which messages the pane ever said it of (11 of the lens'
//     seeds: `born; send 3; kill; wait 1; replace; reload`).
//   - (No longer: `asleep-on-older-log`, 24R5, seed 2000482: `born; kill; jump;
//     replace; mode send half 1; send 2; kill`. The conversation was woken elsewhere
//     and ended again before this pane looked: `lookAgain` heard "no daemon" and the
//     pane stayed on the log it had read, without the rows the newer log has, until a
//     reload or his next message. It asks the reader now whether the log started over
//     (transport.js `startedOver`); PLANTS.asleep is the pane of before.)
//   - A new daemon does not know the names the one before took (bridge.py `written` is
//     the daemon's own): a message sent again to the next daemon is handed again, once
//     for each Enter. `sent-more-than-pressed` holds that line.
//
// WHAT NO WALK DRAWS: a card answered around a reload, a "!" line, a paste, /terminal,
// a part of the frame that throws, `renew` beyond `ensure`'s "stale", a second pane
// on the slot, a far machine, a frame before the world mends. (The lens left the first
// two undone; they are not here either: the far side would need the daemon's shell
// rows and a card's request and answer, and the box's own rules for a line that comes
// back, each a judgement of the oracle's that nobody has made yet.)
import './register-tree.mjs';

import { flush, holdClock, realPane, storage } from './pane.mjs';

await import('../../mod/main.js');
const { awaySays } = await import('../../mod/states.js');
const { newUuid } = await import('../../mod/transport.js');
holdClock();

const unhandled = [];
process.on('unhandledRejection', e =>
  unhandled.push(
    String(e?.stack ?? e)
      .split('\n')
      .slice(0, 3)
      .join(' | ')
  )
);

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

const LINK_ERR = 'ssh: connect to host box port 22: Connection timed out';
export const MODES = [
  'right',
  'late',
  'never',
  'error',
  'half',
  'shape',
  'older',
  'stale',
  'lostsend',
];
export const KINDS = ['ensure', 'status', 'tail', 'send', 'hc'];
const SHAPES = [
  'null',
  '[]',
  '"x"',
  '5',
  '{}',
  '{"o":"7"}',
  '{"from":-1,"o":3}',
  '{"ok":"maybe"}',
  '{"alive":"x","meta":"y"}',
  '{"from":0,"o":1e99,"alive":true}',
];
export const ACTS = [
  'send',
  'send',
  'again',
  'wait',
  'wait',
  'mode',
  'mode',
  'mode',
  'drop',
  'back',
  'replace',
  'kill',
  'reload',
  'jump',
  'close',
];
const CLOSED_MOST = 30;
const RAW =
  /Cannot read prop|is not a function|undefined \(reading|is not iterable|\[object /;

// The far side. `reader`: 'says' (its header says the body's bytes, `n`) or 'today'.
function world(reader) {
  const w = {
    link: true,
    daemon: null,
    gens: 0,
    serial: 0,
    got: new Map(), // uuid -> times a daemon handed it to Claude
    names: new Map(), // text -> the uuids it went out under
    script: { ensure: [], status: [], tail: [], send: [], hc: [] },
    waits: [], // { due, done }: reads that wait on the far side for news
    late: [], // answers held until later
    calls: [],
    lastFault: -Infinity,
    oldLog: null,
    told: [],
    by: [], // text@generation, each time a daemon handed a message to Claude
  };
  const line = (k, d) =>
    `${JSON.stringify({ s: (w.serial += 1), t: Date.now(), k, d })}\n`;
  w.spawn = () => {
    w.gens += 1;
    if (w.daemon) w.oldLog = { text: w.daemon.text, gen: w.daemon.gen };
    w.daemon = { gen: w.gens, alive: true, uuids: new Set(), text: '' };
    w.daemon.text += line('b', {
      type: 'bridge',
      version: 1,
      pid: 100 + w.gens,
      cwd: '/w',
    });
    if (w.told.length) {
      w.daemon.text += line('b', {
        type: 'history_begin',
        session_id: 'S',
        count: w.told.length,
      });
      for (const m of w.told)
        w.daemon.text += line('h', {
          type: 'user',
          uuid: m.uuid,
          sessionId: 'S',
          timestamp: new Date(Date.now()).toISOString(),
          message: { role: 'user', content: m.text },
        });
      w.daemon.text += line('b', { type: 'history_end', session_id: 'S' });
    }
    w.daemon.text += line('c', {
      type: 'system',
      subtype: 'init',
      session_id: 'S',
      model: 'm',
    });
    w.daemon.text += line('c', {
      type: 'system',
      subtype: 'session_state_changed',
      state: 'idle',
    });
    w.news();
  };
  w.kill = () => {
    if (w.daemon) w.daemon.alive = false;
    w.news();
  };
  w.news = () => {
    for (const x of w.waits.splice(0)) x.done();
  };
  // The names of the messages the log holds, in its order.
  w.users = () =>
    (w.daemon?.text ?? '')
      .split('\n')
      .filter(Boolean)
      .map(l => JSON.parse(l))
      .filter(l => l.k === 'u' || l.k === 'h')
      .map(l => l.d.uuid);
  // Every name a text went out under.
  w.under = text => {
    const found = new Set(w.names.get(text) ?? []);
    for (const src of [w.daemon?.text ?? '', w.oldLog?.text ?? ''])
      for (const l of src.split('\n'))
        if (l.includes(`"${text}"`)) found.add(JSON.parse(l).d.uuid);
    return [...found];
  };
  w.tick = () => {
    const now = Date.now();
    for (const held of [w.waits, w.late])
      for (const x of [...held])
        if (now >= x.due) {
          held.splice(held.indexOf(x), 1);
          x.done();
        }
  };
  const out = v => ({
    code: 0,
    stdout: typeof v === 'string' ? v : JSON.stringify(v),
    stderr: '',
  });
  const err = text => ({ code: 255, stdout: '', stderr: text });
  // One call's answer, as the walk set it for its kind.
  const bent = async (
    kind,
    right,
    { older = null, stale = null, text = null } = {}
  ) => {
    const mode = w.script[kind].shift() ?? 'right';
    w.calls.push({ at: Date.now(), kind, mode });
    // (An answer held for later is let go soon after the next call is made.)
    for (const x of w.late) x.due = Math.min(x.due, Date.now() + 300);
    if (!w.link) {
      w.lastFault = Date.now();
      // (A link that is down: an error at once, or nothing ever.)
      return mode === 'never' ? new Promise(() => {}) : err(LINK_ERR);
    }
    if (mode !== 'right') w.lastFault = Date.now();
    switch (mode) {
      case 'late': {
        const value = text ? await text() : await right();
        await new Promise(done =>
          w.late.push({ due: Date.now() + 20000, done })
        );
        return out(value);
      }
      case 'never':
        return new Promise(() => {});
      case 'lostsend':
        await (text ?? right)();
        return new Promise(() => {});
      case 'error':
        return err(LINK_ERR);
      case 'half': {
        const whole = text ? await text() : JSON.stringify(await right());
        return out(whole.slice(0, Math.max(1, Math.floor(whole.length / 2))));
      }
      case 'shape':
        return out(
          SHAPES[w.serial % SHAPES.length] + (kind === 'tail' ? '\n' : '')
        );
      case 'older':
        return out(older ? await older() : text ? await text() : await right());
      case 'stale':
        return out(stale ? await stale() : text ? await text() : await right());
      default:
        return out(text ? await text() : await right());
    }
  };
  const status = () => ({
    alive: Boolean(w.daemon?.alive),
    log: Boolean(w.daemon),
    meta: w.daemon
      ? { state: 'idle', session_id: 'S', pid: 100 + w.daemon.gen }
      : {},
  });
  // A read's answer as the reader writes it: the header, then the bytes.
  const answer = (header, body, first = false) => {
    const says =
      reader === 'today'
        ? first && body
          ? { snapshot: true }
          : {}
        : { n: Buffer.byteLength(body) };
    return `${JSON.stringify({ ...header, ...says })}\n${body}`;
  };
  w.hc = async args => {
    if (args[0] !== 'run') return { code: 0, stdout: '{}', stderr: '' };
    const mode = w.script.hc.shift() ?? 'right';
    w.calls.push({ at: Date.now(), kind: 'hc', mode });
    if (!w.link) return err(LINK_ERR);
    if (mode === 'never') return new Promise(() => {});
    if (mode === 'error') return err('hc: no such machine');
    if (!w.daemon?.alive) w.spawn();
    if (mode === 'lostsend') return new Promise(() => {});
    return { code: 0, stdout: '{}', stderr: '' };
  };
  w.exec = async (_program, args) => {
    const option = name =>
      args.includes(name) ? args[args.indexOf(name) + 1] : null;
    if (args.includes('-S')) {
      if (args.includes('--wait')) {
        const offset = Number(args[5]);
        const wait = Number(option('--wait'));
        const gen = option('--gen') === null ? null : Number(option('--gen'));
        const rewound = d =>
          answer(
            { from: 0, o: 0, alive: d.alive, g: d.gen, rewound: true },
            ''
          );
        const now = () => {
          const d = w.daemon;
          if (!d)
            return answer({ from: offset, o: offset, alive: false, g: 0 }, '');
          const size = Buffer.byteLength(d.text);
          if ((gen !== null && gen !== d.gen) || offset > size)
            return rewound(d);
          const body = Buffer.from(d.text).subarray(offset).toString();
          return answer(
            { from: offset, o: size, alive: d.alive, g: d.gen },
            body,
            offset === 0
          );
        };
        const text = async () => {
          const d = w.daemon;
          if (!d) return '{"error":"no log"}\n';
          const size = Buffer.byteLength(d.text);
          if ((gen !== null && gen !== d.gen) || offset > size)
            return rewound(d);
          // (Nothing new: the reader waits there for news, or for its time to pass.)
          if (offset >= size && wait > 0 && d.alive)
            await new Promise(done =>
              w.waits.push({ due: Date.now() + wait * 1000, done })
            );
          return now();
        };
        if (!w.daemon && w.link && (w.script.tail[0] ?? 'right') === 'right') {
          w.script.tail.shift();
          w.calls.push({ at: Date.now(), kind: 'tail', mode: 'right' });
          return {
            code: 0,
            stdout: '{"from":0,"o":0,"alive":false}\n',
            stderr: '',
          };
        }
        // What the daemon before this one would have said: its generation, its log.
        const older = async () => {
          const o = w.oldLog;
          if (!o) return text();
          const size = Buffer.byteLength(o.text);
          const from = Math.min(offset, size);
          return answer(
            { from, o: size, alive: true, g: o.gen },
            Buffer.from(o.text).subarray(from).toString(),
            from === 0
          );
        };
        const stale = async () =>
          answer(
            {
              from: 0,
              o: 0,
              alive: true,
              g: w.daemon?.gen ?? 0,
              rewound: true,
            },
            ''
          );
        return bent('tail', null, { older, stale, text });
      }
      const cmd = JSON.parse(Buffer.from(args[5], 'base64').toString());
      const take = async () => {
        const d = w.daemon;
        if (!d?.alive)
          return { ok: false, error: 'bridge is not running', dead: true };
        if (cmd.op === 'user' && !d.uuids.has(cmd.uuid)) {
          d.uuids.add(cmd.uuid);
          w.got.set(cmd.uuid, (w.got.get(cmd.uuid) ?? 0) + 1);
          w.told.push({ uuid: cmd.uuid, text: cmd.text });
          w.by.push(`${cmd.text}@${d.gen}`);
          if (!w.names.has(cmd.text)) w.names.set(cmd.text, []);
          w.names.get(cmd.text).push(cmd.uuid);
          d.text += line('u', {
            type: 'user',
            uuid: cmd.uuid,
            text: cmd.text,
            images: [],
            files: [],
          });
          w.news();
        }
        if (cmd.op === 'status') return { ok: true, state: 'idle' };
        return { ok: true };
      };
      return bent('send', take, {
        stale: async () =>
          JSON.stringify({
            ok: false,
            error: 'this conversation is being put to sleep: send that again',
          }),
      });
    }
    if (!String(args[3] ?? '').endsWith('.py'))
      return { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
    const verb = args[4];
    if (verb === 'ensure') {
      const right = async () =>
        w.daemon?.alive
          ? { started: false, stale: false, meta: status().meta }
          : {
              start: { argv: ['python3', 'bridge_abc.py', 'serve', 't'] },
              name: 'mc-t',
              cwd: '/w',
              meta: {},
            };
      return bent('ensure', right, {
        stale: async () =>
          JSON.stringify({
            started: false,
            stale: true,
            holds: ['shells'],
            meta: status().meta,
          }),
        older: async () =>
          JSON.stringify({ started: false, ending: true, meta: {} }),
      });
    }
    if (verb === 'status')
      return bent('status', async () => status(), {
        older: async () =>
          JSON.stringify({
            alive: true,
            log: true,
            meta: { state: 'idle', session_id: 'OLD', stopping: true },
          }),
      });
    w.calls.push({ at: Date.now(), kind: verb, mode: 'right' });
    if (!w.link) return err(LINK_ERR);
    return out({});
  };
  return w;
}

const turn = async (n = 6) => {
  for (let i = 0; i < n; i += 1) await flush();
};

// The faults a test plants to see that the oracle sees them (`once`'s `plant`): each is
// laid over a pane's session as it opens.
export const PLANTS = {
  // A send that failed is written down as one the daemon has (the lens' plant: 68 of
  // its 300 walks flagged `lost-silently`).
  had(s) {
    s.hand = async function hand(entry, cmd, how = {}) {
      entry.answer = 'waiting';
      this.told();
      try {
        await this.send(cmd, 30000, how);
      } catch (e) {
        entry.why = String(e?.message ?? e);
      }
      entry.answer = 'had';
      this.told();
      return entry.uuid;
    };
  },
  // The same message sent again goes out under a new name (`same-daemon-took-it-twice`).
  newname(s) {
    s.sendsAs = () => newUuid();
  },
  // A pane that sleeps does not ask whether its log started over (`asleep-on-older-log`:
  // the pane of before 24R5).
  asleep(s) {
    s.startedOver = async () => false;
  },
};

async function open(w, plant) {
  globalThis.__exec = w.exec;
  globalThis.__hc = w.hc;
  const { v, cx } = await realPane();
  const s = v.session;
  if (plant) PLANTS[plant](s);
  s.link = 'connecting';
  s.run(cx);
  return { v, cx, s };
}

// The pane's user rows by their names, then the names that wait.
const userRows = s => [
  ...s.state.items
    .filter(i => String(i.id ?? '').startsWith('user:'))
    .map(i => String(i.id).replace(/^user:/, '')),
  ...s.state.queue.map(q => q.uuid),
];

// One walk: { seed, acts } drawn from the seed as it goes, or { seed, script } run as it
// stands (a script: what `trace` holds, [name, ...numbers and words] each).
// `plant`: a fault to lay over the pane (PLANTS); `reader`: see `world`.
// Answers { flags: [{ kind, more }], trace, calls }.
export async function once(
  { seed, acts = 12, script = null },
  { plant = null, reader = 'says' } = {}
) {
  const r = rng(seed);
  const pick = list => list[Math.floor(r() * list.length)];
  const st = storage();
  const disk = globalThis.__disk;
  const covers = disk.covers.bind(disk);
  disk.covers = path => !String(path).includes('/mods/') && covers(path);
  const w = world(reader);
  const flags = [];
  const flag = (kind, more = '') => flags.push({ kind, more });
  const trace = [];
  let p = null;
  try {
    // (Whether a daemon is there when the pane opens: a script's first word.)
    const born = script ? script[0]?.[0] === 'born' : r() < 0.8;
    if (born) {
      w.spawn();
      trace.push(['born']);
    }
    p = await open(w, plant);
    const sent = new Map(); // text -> { presses }
    let n = 0;
    let closed = false;
    let lineSince = null; // since when "Not connected" stands with the link up and no fault near
    // The messages the pane ever said may have run after all (a daemon died with them
    // waiting): such a one stays in the box by design, and a pane loaded again has
    // the box's words and no word of that.
    const mayHaveRun = new Set();
    const noted = () => {
      for (const m of [...p.s.sent.values(), ...p.s.state.returned])
        if (m.maybeRan || m.log?.maybeRan) mayHaveRun.add(m.text);
    };
    const look = () => {
      const s = p.s;
      noted();
      if (s.link === 'offline') {
        const says = awaySays(s).note;
        const linkish = !s.away || s.away === 'link';
        if (linkish && w.link && Date.now() - w.lastFault > 120000)
          lineSince ??= Date.now();
        else lineSince = null;
        if (RAW.test(says)) flag('raw-js-on-line', says.slice(0, 160));
        if (s.away === 'own') flag('own-fault', String(s.phase).slice(0, 160));
      } else lineSince = null;
      if (lineSince !== null && Date.now() - lineSince > 60000) {
        flag('not-connected-while-link-up', String(s.error));
        lineSince = null;
      }
      const under = String(p.v.composer.error ?? '');
      if (RAW.test(under)) flag('raw-js-under-box', under.slice(0, 160));
    };
    // `watched`: he looks at the pane, which is drawn once a second (a frame is what
    // lets a pane that sleeps ask whether its conversation was woken from elsewhere:
    // main.js `lookAgain`).
    let watched = false;
    const pass = async seconds => {
      for (let step = 0; step < seconds * 4; step += 1) {
        await turn();
        p.cx.elapse(250);
        w.tick();
        if (watched && step % 4 === 0) {
          try {
            p.cx.frame(p.v);
          } catch (e) {
            flag('frame-threw', String(e?.message ?? e).slice(0, 160));
          }
        }
      }
      await turn();
    };
    const elapse = async seconds => {
      for (let left = seconds; left > 0; left -= 5) {
        await pass(Math.min(5, left));
        look();
      }
    };
    const press = () => {
      p.v.composer.submit(p.cx, { person: true }).catch(e => flag('submit-threw', String(e?.message ?? e)));
    };
    const steps = script ? script.filter(([name]) => name !== 'born') : null;
    for (let i = 0; !closed && (steps ? i < steps.length : i < acts); i += 1) {
      const [act, ...arg] = steps ? steps[i] : [pick(ACTS)];
      const num = (at, draw) =>
        arg[at] === undefined ? draw() : Number(arg[at]);
      switch (act) {
        case 'send': {
          if (p.v.composer.text()) break;
          const text = `m${(n += 1)}-${seed}`;
          sent.set(text, { presses: 1 });
          p.v.composer.setText(text, p.cx);
          press();
          const secs = num(0, () => 1 + Math.floor(r() * 3));
          trace.push(['send', secs]);
          await elapse(secs);
          break;
        }
        case 'again': {
          // He presses Enter on what the box holds (a message that came back).
          const text = p.v.composer.text();
          if (!text || !sent.has(text)) break;
          sent.get(text).presses += 1;
          press();
          const secs = num(0, () => 1 + Math.floor(r() * 3));
          trace.push(['again', secs]);
          await elapse(secs);
          break;
        }
        case 'wait': {
          const secs = num(0, () => pick([1, 3, 8, 20, 50, 130]));
          trace.push(['wait', secs]);
          await elapse(secs);
          break;
        }
        case 'mode': {
          const kind =
            arg[0] ??
            pick(['ensure', 'status', 'tail', 'tail', 'send', 'send', 'hc']);
          const mode = arg[1] ?? pick(MODES);
          const times = num(2, () => pick([1, 1, 2, 5]));
          for (let k = 0; k < times; k += 1) w.script[kind].push(mode);
          trace.push(['mode', kind, mode, times]);
          break;
        }
        case 'drop':
          w.link = false;
          w.lastFault = Date.now();
          w.waits.splice(0); // (calls on a dropped link never answer)
          trace.push(['drop']);
          break;
        case 'back':
          w.link = true;
          w.lastFault = Date.now();
          trace.push(['back']);
          break;
        case 'replace':
          if (!w.daemon) break;
          w.spawn();
          trace.push(['replace']);
          break;
        case 'kill':
          w.kill();
          trace.push(['kill']);
          break;
        case 'jump':
          // A laptop that slept: eight hours in one step, every call out is long dead.
          w.waits.splice(0);
          w.late.splice(0);
          p.cx.elapse(8 * 3600 * 1000 - 1000);
          w.lastFault = Date.now();
          trace.push(['jump']);
          await elapse(2);
          break;
        case 'reload': {
          const old = p;
          noted();
          old.v.close(old.cx).catch(() => {});
          await turn();
          p = await open(w, plant);
          trace.push(['reload']);
          await elapse(1);
          if (old.cx.timer.every().length)
            flag('timer-after-close', String(old.cx.timer.every()));
          break;
        }
        case 'close': {
          if (!steps && r() < 0.6) break;
          p.v.close(p.cx).catch(() => {});
          await turn(12);
          const before = w.calls.length;
          const timers = p.cx.timer.every();
          if (timers.length) flag('timer-after-close', String(timers));
          for (let k = 0; k < 240; k += 1) {
            await turn(2);
            p.cx.elapse(250);
            w.tick();
          }
          const minute = w.calls.length - before;
          // …and the minute after that one: nothing.
          for (let k = 0; k < 240; k += 1) {
            await turn(2);
            p.cx.elapse(250);
            w.tick();
          }
          const later = w.calls.length - before - minute;
          if (minute > CLOSED_MOST || later)
            flag(
              'calls-after-close',
              `${minute} in the first minute, ${later} in the second`
            );
          trace.push(['close']);
          closed = true;
          break;
        }
        default:
      }
    }
    if (!closed) {
      // The world mends: the link is back, every answer is right, what was held comes.
      w.link = true;
      for (const k of Object.keys(w.script)) w.script[k].length = 0;
      w.lastFault = Date.now();
      watched = true;
      await elapse(200);
      const s = p.s;
      const box = String(p.v.composer.text() ?? '');
      const under = String(p.v.composer.error ?? '');
      // 1. the line
      if (s.link !== 'stopped' && s.link !== 'live')
        flag(
          'link-not-back',
          `${s.link} away=${s.away} error=${s.error} phase=${s.phase}`
        );
      if (s.link !== 'offline' && (s.away || s.error))
        flag('line-stays', `${s.away} ${s.error}`);
      // 2. the rows are the log's
      if (w.daemon && s.link !== 'offline') {
        const rows = userRows(s);
        const logs = w.users();
        if (JSON.stringify(rows) !== JSON.stringify(logs))
          flag(
            s.link === 'stopped' && s.gen !== w.daemon.gen
              ? 'asleep-on-older-log'
              : 'rows-differ',
            `pane ${rows.length} log ${logs.length}`
          );
      }
      // 3. every message: once, or told
      for (const [text, m] of sent) {
        const entry = [...s.sent.values()].find(e => e.text === text);
        const names = w.under(text);
        const times = names.reduce(
          (sum, uuid) => sum + (w.got.get(uuid) ?? 0),
          0
        );
        const inBox = box.includes(text);
        const told =
          inBox ||
          under.includes('Not sent') ||
          Boolean(entry?.failed) ||
          s.state.returned.some(x => x.text === text);
        if (times > m.presses)
          flag('sent-more-than-pressed', `${text} ${times}>${m.presses}`);
        if (times > 1 && names.length === 1)
          flag('one-name-twice', `${text} ${times}`);
        if (times === 0 && !told)
          flag(
            'lost-silently',
            `${text} answer=${entry?.answer} log=${JSON.stringify(entry?.log)} box=${entry?.box} under=${under.slice(0, 60)}`
          );
        if (
          times >= 1 &&
          !entry?.log?.maybeRan &&
          !mayHaveRun.has(text) &&
          inBox &&
          w.users().some(u => names.includes(u)) &&
          s.link === 'live'
        )
          flag(
            'arrived-and-still-in-box',
            `${text} answer=${entry?.answer} log=${JSON.stringify(entry?.log)}`
          );
      }
      for (const one of new Set(w.by))
        if (w.by.filter(x => x === one).length > 1)
          flag('same-daemon-took-it-twice', one);
      // 4. reads do not spin: the last minute, at rest
      const since = Date.now() - 60000;
      const perMin = w.calls.filter(c => c.at >= since).length;
      if (perMin > 12)
        flag('spin-at-rest', `${perMin} calls a minute, ${s.link}`);
      p.v.close(p.cx).catch(() => {});
      await turn();
    }
  } catch (e) {
    flag(
      'walk-threw',
      String(e?.stack ?? e)
        .split('\n')
        .slice(0, 4)
        .join(' | ')
    );
    p?.s.close();
  }
  await turn(12);
  if (unhandled.length)
    flag('unhandled', unhandled.splice(0).join(' || ').slice(0, 300));
  disk.covers = covers;
  st.end();
  return { flags, trace, calls: w.calls.length };
}

// A script as a line of text, and back.
export const show = script => script.map(act => act.join(' ')).join('; ');
export const walkOf = text =>
  text
    .split(';')
    .map(act => act.trim().split(/\s+/))
    .filter(act => act[0]);

// A walk that has a flag of that kind, made as short as it gets before `until`
// (performance.now()): acts taken out one at a time, from the end, for as long as the
// flag stays; then each wait and each count made smaller. { script, flag }, or null
// where the walk has no such flag.
export async function shrunk(walk, kind, how = {}, until = Infinity) {
  const first = await once(walk, how);
  let flag = first.flags.find(f => f.kind === kind);
  if (!flag) return null;
  let script = first.trace;
  const tried = async less => {
    const got = await once({ seed: walk.seed, script: less }, how);
    const found = got.flags.find(f => f.kind === kind);
    if (!found) return false;
    script = less;
    flag = found;
    return true;
  };
  for (let again = true; again && performance.now() < until;) {
    again = false;
    for (let i = script.length - 1; i >= 0 && performance.now() < until; i -= 1)
      if (
        script[i][0] !== 'born' &&
        (await tried([...script.slice(0, i), ...script.slice(i + 1)]))
      )
        again = true;
  }
  for (let i = 0; i < script.length && performance.now() < until; i += 1) {
    const [name, ...arg] = script[i];
    const less =
      name === 'wait' && Number(arg[0]) > 1
        ? ['wait', 1]
        : name === 'mode' && Number(arg[2]) > 1
          ? ['mode', arg[0], arg[1], 1]
          : null;
    if (less)
      await tried([...script.slice(0, i), less, ...script.slice(i + 1)]);
  }
  return { script, flag };
}
