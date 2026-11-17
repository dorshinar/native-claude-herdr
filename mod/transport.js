// The pane's line to the bridge on Claude's machine. No connection is held: every call is one
// `exec` of bridge.py there (`on`: the machine, null for this one). Output streams by long
// polls: `tail` blocks on that machine until the log has new bytes.
import { Buffer } from 'buffer';
import { createHash } from 'crypto';
import { appHome, exec, readTextFile } from 'herdr';
import { deflateSync } from 'zlib';

import { apply, applyLines, createState, reset } from './store.js';

const MOD = 'my-claude';
const POLL_S = 25; // how long one tail waits there for news
const installed = new Map(); // machine → { path } once bridge.py is known to be there
const installing = new Map();

// Writes its second argument to the state folder as bridge-<hash>.py, or only says where it is.
const BOOT = [
  'import sys,os,base64,zlib',
  "d=os.path.join(os.environ.get('XDG_STATE_HOME') or os.path.expanduser('~/.local/state'),'my-claude')",
  "p=os.path.join(d,'bridge-%s.py'%sys.argv[1])",
  'if len(sys.argv)>2:',
  '    os.makedirs(d,exist_ok=True)',
  "    t=p+'.tmp%d'%os.getpid()",
  "    open(t,'wb').write(zlib.decompress(base64.b64decode(sys.argv[2])))",
  '    os.replace(t,p)',
  '    for n in os.listdir(d):',
  "        if n.startswith('bridge-') and n.endswith('.py') and n!=os.path.basename(p):",
  '            try: os.unlink(os.path.join(d,n))',
  '            except OSError: pass',
  "print(p if os.path.exists(p) else '')",
].join('\n');

const key = machine => machine ?? '';

export function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

// bridge.py's path on a machine, copied there first when it is missing or older.
export function bridgePath(machine) {
  const had = installed.get(key(machine));
  if (had) return Promise.resolve(had.path);
  if (installing.has(key(machine))) return installing.get(key(machine));
  const work = (async () => {
    const source = await readTextFile(`${appHome()}/mods/${MOD}/bridge.py`);
    if (!source) throw new Error("bridge.py is missing from the mod's folder");
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
    let result = await exec('python3', ['-I', '-c', BOOT, hash], {
      on: machine,
      timeout: 20000,
    });
    let path = result.code === 0 ? result.stdout.trim() : '';
    if (!path) {
      const packed = Buffer.from(deflateSync(source)).toString('base64');
      result = await exec('python3', ['-I', '-c', BOOT, hash, packed], {
        on: machine,
        timeout: 30000,
      });
      path = result.code === 0 ? result.stdout.trim() : '';
      if (!path)
        throw new Error(
          `could not install the bridge: ${result.stderr.trim().split('\n').pop() || `python3 exited ${result.code}`}`
        );
    }
    installed.set(key(machine), { path });
    return path;
  })();
  installing.set(key(machine), work);
  work.then(
    () => installing.delete(key(machine)),
    () => installing.delete(key(machine))
  );
  return work;
}

// One bridge command; its stdout.
export async function bridge(machine, args, timeout = 30000) {
  const path = await bridgePath(machine);
  const result = await exec('python3', ['-I', path, ...args], {
    on: machine,
    timeout,
  });
  if (result.code !== 0)
    throw new Error(
      result.stderr.trim().split('\n').pop() || `bridge exited ${result.code}`
    );
  return result.stdout;
}

export async function bridgeJson(machine, args, timeout) {
  const out = await bridge(machine, args, timeout);
  try {
    return JSON.parse(out);
  } catch {
    throw new Error(`the bridge answered something else: ${out.slice(0, 200)}`);
  }
}

const sleep = (cx, ms) =>
  new Promise(resolve => cx.timer.after(ms, () => resolve()));

export function newUuid() {
  const hex = createHash('sha256')
    .update(`${Date.now()}-${Math.random()}-${Math.random()}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// One pane's session: the daemon's slot on a machine, its log offset, and the state read from it.
export class Session {
  constructor({ slot, machine, cwd, opts, resume }) {
    this.slot = slot;
    this.machine = machine ?? null;
    this.cwd = cwd ?? null;
    this.opts = opts ?? {};
    this.resume = resume ?? null;
    this.state = createState();
    this.offset = 0;
    this.link = 'connecting'; // connecting | live | offline | stopped
    this.error = null;
    this.outbox = []; // messages typed here that the log has not echoed yet
    this.meta = null;
    this.closed = false;
    this.polls = 0;
    this.onChange = null;
    this.starting = null;
  }

  // Starts the daemon when it is not running. Safe to call again.
  ensure(extra) {
    if (this.starting) return this.starting;
    const args = ['ensure', this.slot];
    if (this.cwd) args.push('--cwd', this.cwd);
    const opts = { ...this.opts, ...(extra?.opts ?? {}) };
    if (Object.keys(opts).length)
      args.push('--opts', b64(JSON.stringify(opts)));
    const resume = extra?.resume ?? this.resume;
    if (resume) args.push('--resume', resume);
    if (extra?.fresh) args.push('--fresh');
    if (extra?.restart) args.push('--restart');
    this.starting = bridgeJson(this.machine, args, 60000).then(
      reply => {
        this.starting = null;
        if (reply.error) throw new Error(reply.error);
        this.meta = reply.meta ?? this.meta;
        this.resume = null;
        return reply;
      },
      e => {
        this.starting = null;
        throw e;
      }
    );
    return this.starting;
  }

  // The loop: lives in one cx.spawn task for as long as the pane does.
  async run(cx) {
    let failures = 0;
    for (;;) {
      if (this.closed) return;
      try {
        if (this.link !== 'live') {
          await this.ensure();
          this.link = 'live';
          this.error = null;
          cx.notify();
        }
        const wait = this.offset === 0 ? 0 : POLL_S;
        const out = await bridge(
          this.machine,
          ['tail', this.slot, String(this.offset), '--wait', String(wait)],
          (wait + 30) * 1000
        );
        if (this.closed) return;
        const cut = out.indexOf('\n');
        const header = JSON.parse(cut < 0 ? out : out.slice(0, cut));
        const body = cut < 0 ? '' : out.slice(cut + 1);
        if (header.snapshot || header.rewound) reset(this.state);
        const took = body ? applyLines(this.state, body) : 0;
        this.offset = header.o ?? this.offset;
        this.polls += 1;
        failures = 0;
        this.settleOutbox();
        const dead = header.alive === false;
        if (dead && this.link === 'live' && !header.more) {
          // The daemon is gone (reaped while idle, or the machine restarted): the next
          // message starts it again and the session resumes.
          this.link = 'stopped';
          if (this.state.run.state !== 'exited')
            apply(this.state, {
              k: 'b',
              t: Date.now(),
              d: { type: 'bridge_exit' },
            });
          cx.notify();
          await this.untilWoken(cx);
          continue;
        }
        if (took || header.snapshot) {
          this.onChange?.(cx);
          cx.notify();
        }
      } catch (e) {
        if (this.closed) return;
        failures += 1;
        this.link = 'offline';
        this.error = String(e?.message ?? e);
        cx.notify();
        await sleep(cx, Math.min(15000, 500 * 2 ** Math.min(failures, 5)));
      }
    }
  }

  // A stopped session sleeps until something is sent.
  async untilWoken(cx) {
    this.wake = null;
    await new Promise(resolve => {
      this.wake = resolve;
    });
    this.wake = null;
    this.link = 'connecting';
    cx.notify();
  }

  settleOutbox() {
    if (!this.outbox.length) return;
    const s = this.state;
    this.outbox = this.outbox.filter(
      m =>
        !s.byId.has(`user:${m.uuid}`) &&
        !s.queue.some(q => q.uuid === m.uuid) &&
        !m.failed
    );
  }

  // One command for the daemon; restarts a daemon that is gone, once.
  async send(cmd, timeout = 30000) {
    const args = ['send', this.slot, b64(JSON.stringify(cmd))];
    let reply = await bridgeJson(this.machine, args, timeout);
    if (reply.dead) {
      await this.ensure({ restart: false });
      this.wake?.();
      reply = await bridgeJson(this.machine, args, timeout);
    }
    if (reply.ok === false)
      throw new Error(reply.error ?? 'the bridge refused');
    return reply;
  }

  // A message from the box. Shown at once; the log confirms it.
  async user({ text, images, files, local, priority }) {
    const uuid = newUuid();
    const entry = {
      uuid,
      text,
      images: images ?? [],
      files: files ?? [],
      local: local ?? null,
      at: Date.now(),
      failed: null,
    };
    this.outbox.push(entry);
    try {
      await this.send({
        op: 'user',
        uuid,
        text,
        images: entry.images,
        files: entry.files,
        local: entry.local,
        priority,
      });
    } catch (e) {
      entry.failed = String(e?.message ?? e);
      throw e;
    }
    return uuid;
  }

  control(request, wait = 0) {
    return this.send({ op: 'control', request, wait }, (wait + 30) * 1000);
  }

  respond(requestId, response) {
    return this.send({ op: 'respond', request_id: requestId, response });
  }

  interrupt(cancelQueued = true) {
    return this.send({ op: 'interrupt', cancel_queued: cancelQueued });
  }

  restart(options) {
    return this.send({ op: 'restart', ...options }, 60000);
  }

  close() {
    this.closed = true;
    this.wake?.();
  }
}
