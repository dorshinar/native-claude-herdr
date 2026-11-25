// The pane's line to the bridge on Claude's machine. No connection is held: every call is one
// `exec` of bridge.py there (`on`: the machine, null for this one). Output streams by long
// polls: `tail` blocks on that machine until the log has new bytes.
import { Buffer } from 'buffer';
import { createHash } from 'crypto';
import * as fs from 'fs/promises';
import { appHome, exec, hc, readTextFile } from 'herdr';

import { OWN_FAULT, apply, applyLines, createState, isBusy, notSent, readBack, shownMode, spoken, startOver, takenBack } from './store.js';

export const MOD = 'my-claude'; // the mod's name: its folder in the app's home, its panes in the app's lists
const POLL_S = 12; // how long one tail waits there for news
const BUSY_POLLS = 5; // tails kept waiting while Claude works: enough to cover a round trip
const FLOWING_MS = 8000; // …for this long after the log last brought something
const CATCH_UP = 4000000; // bytes asked for in one read while the log holds more than was read
const CATCH_UP_LEAST = 250000; // …halved each time such a read did not arrive in time, down to this
const FIRST_READ_MS = 30000; // what the first read of a log is given: megabytes, in one answer
const FIRST_READ_MOST_MS = 240000; // …doubled each time it did not arrive in time, up to this
// Reads that bring nothing and come back at once: the first QUICK in a row are followed
// by the next at once, each one after them no sooner than EMPTY_MS after it was asked
// for (`breathe`).
const QUICK = 3;
const EMPTY_MS = 500;
// What a read fails with where the reader's answer names no place in the log (`inLog`).
// (One wording for an answer that is none, whoever gave it: `unexpected`.)
export const unexpected = (by, what) => `${by} answered something unexpected: ${what}`;
export const NO_PLACE = unexpected('the log reader', 'no place in the log');
// A call's failure where the far side DID answer, and not with what was asked for: the
// link is there, and the pane does not say "Not connected" of it (`Session.away`).
const unshaped = message => Object.assign(new Error(message), { unshaped: true });
const RENEW_MS = 60000; // a daemon of an earlier build: how soon the far side is asked again
// A question whose answer is late is asked a second time (`twice`): how late, for each.
const STATUS_AGAIN_MS = 2500;
const ENSURE_AGAIN_MS = 4000;
const READ_AGAIN_MS = 6000; // (the read of a log's start: megabytes; one waits 3 s for a daemon just started)
const OTHER_MS = 1000; // …and how long an answer that may be the worse of the two waits for the other
const PLACING_MS = 60000; // what the pane's helper is given to be found on a machine, or put there (`bridgePath`)
const HC_AGAIN_MS = 5000; // `hc run` with no answer: looked at again after this long (see `launch`)
const STOPPING_TRIES = 8; // a daemon that says it is stopping: how often the slot is asked again, a second apart, before the start fails with STILL_ENDING (see `launch`)
const UNHELD_TRIES = 4; // a terminal's name taken while the slot says no daemon holds it: how often the slot is asked again, a second apart, before that terminal is ended (see `launch`)
// What one asking of a start is given on the far side, which is told so (`ensure
// --within`) and takes all its waits out of it (bridge.py `Waits`): whichever way it
// goes there, its answer is given before this is over.
const ENSURE_MS = 60000;
// …and what the call has on top of that for its way there and back, which the far side
// cannot know: it keeps five seconds of what it is told for python's start and the
// answer's way, and one call over a slow link took seven. The call was given the very
// number the far side was told: an answer given at its last moment ("still ending")
// arrived after the app had ended the call, and every try told the daemon to end again
// and waited a minute. The one number between the two: what the far side is told, and
// how long the call and its deadline here are, differ by this and by nothing else.
const ENSURE_WAY_MS = 15000;
const ENSURE_CALL_MS = ENSURE_MS + ENSURE_WAY_MS;
const ENDING_MS = 2000; // a daemon that is still ending: how soon the far side is asked again (`ensure`)
const ENDING_TRIES = 3; // …and how often in all, before the pane says so
const HANDED_MS = 1000; // a slot too busy to be told that its conversation went to a terminal: how soon it is told again (`handOff`)
const HANDED_TRIES = 3; // …and how often in all
// What the pane says of a daemon that holds the slot and does not end.
const STILL_ENDING = 'Claude Code is still ending here and holds the conversation: try again in a moment';
// What a daemon that is ending answers to a command that would start Claude Code.
const GOING = /being put to sleep/;
// Whether a send failed with that word still standing: the daemon was on its last
// word for longer than `send` waits (`untilGone`). Its own sentence ends "send that
// again": who sent no message says what to do in its own words (commands.js
// `openInTerminal`, main.js `addFolder`). (The daemon's own word alone: never the
// sender's in its place, nor a call that got no answer, whatever their words hold.)
export const going = e => e?.unanswered !== true && GOING.test(String(e?.message ?? e ?? ''));
let tailSource = null; // tail.py, read once: copied to the far machine, and run from here where the copy is not
let sendSource = null; // send.py, the same: one command to a daemon's socket
const BIG_ARG = 60000; // a command longer than this goes as a file (one argument holds 128 KiB)
// machine → { path, tail } once bridge.py is known to be there (`tail`: the reader's copy
// beside it, when that is there too)
const installed = new Map();
// Something under way that whoever asks for the same waits for with the one who began
// it, instead of beginning it again: the helper on its way to a machine (`bridgePath`),
// a conversation's start (`Session.ensure`). When it began (`at`), what it was asked as
// (`as`), and its promise, which is over once the thing is and its place is free. One
// rule for both: it stands in its place (`holder[name]`) until its own end takes it out,
// and no other's end does. (A start's place was cleared by the end of any start and by
// every new loop: the next asking ran beside the one still out, the first's end cleared
// the second's place, and a third ran too: three askings and three `hc run` for one
// conversation.) Before its end it is given up only by whoever knows more: that its
// calls were dropped (`drop`: `Session.kick`), or that nothing ends it and it is too
// old to wait for (`stale`: `underWay`).
class Flight {
  constructor(holder, name, as, promise) {
    this.at = Date.now();
    this.as = as;
    this.holder = holder;
    this.name = name;
    holder[name] = this;
    this.promise = promise.finally(() => this.drop());
  }

  stale(ms) {
    return Date.now() - this.at >= ms;
  }

  drop() {
    if (this.holder[this.name] === this) this.holder[this.name] = null;
  }
}

// By machine: the helper's sources on their way there (`bridgePath`), a Flight whose
// promise is of bridge.py's path.
const placing = Object.create(null);

// Says where the files named in its first argument are in the state folder (bridge_<hash>,
// tail_<hash>: one line each, empty for one that is not there; then the folder itself),
// after placing those that are missing and whose source was brought: the arguments behind
// the names, in their order, each the path of a file on that machine that holds one ('':
// none), removed once read, as send.py does with a long command.
// (By file: a source went packed into one argument, and Linux refuses an argument of
// 131,072 bytes; the helper's was at 115,052.)
// A source is placed only when it holds what its name promises (the hash), written
// beside its place and moved there whole: a copy that was cut on its way, or whose
// writing broke, never stands where the helper is run from. (Of what did not arrive the
// first is said: the helper's, where the reader's failed too.)
// (A module's name, from when the bridge and the reader were run by importing them: their
// compiled form is kept and checked by `BOOT` and `LOAD` now, below.)
// Older copies go once they are a day old: a second app with another version of the mod
// (a sandbox beside the real one) still runs its own until then.
// (`uploads`, where a source is carried to, is made here too, the person's own: only a
// daemon made it, and herdr-core makes a folder that is missing open to others. The
// folder itself, held open: where a link stands under that name nothing is changed, and
// what it names keeps its mode.)
// What is written beside a place (`new`) is a file this call makes: whatever stands under
// the temporary name goes first, and the name is opened only as a new file. Opened as any
// file is, a link planted there (the name is the place's and the process's number) had
// the helper's source written over whatever file of the person's it named.
// A copy that is there counts only while it still holds what its name promises (`ok`):
// read and hashed at every asking, 1.3 ms for the two of them (362 KB and 18 KB). One
// that was changed where it stands is not there, and is brought again over it: asked
// only whether the file exists, whatever was written under that name was the helper.
// Behind the folder, a line for each source that is there: the hash of its compiled form
// (`made`), which this call makes from the bytes it has just checked and keeps in
// `__pycache__` under a name that holds that hash too, and which python made it (its
// version and the number it marks its compiled forms with: another python finds none
// under its own name, and the pane asks again). It is what every later call runs
// (`LOAD`), and nothing else: python's own compiled form beside a module is believed by
// its name alone, and one planted there ran with the source untouched. (Compiled at
// every asking, 0.1 s for the bridge: one that is there is never taken at its word. The
// file is written only where it is not there with these very bytes.) Empty where it
// could not be kept: the calls then compile the source themselves.
const BOOT = [
  'import sys,os,hashlib,time,marshal',
  "d=os.path.join(os.environ.get('XDG_STATE_HOME') or os.path.expanduser('~/.local/state'),'my-claude')",
  "ns=sys.argv[1].split(',')",
  "ps=[os.path.join(d,n+'.py') for n in ns]",
  "u=os.path.join(d,'uploads')",
  'try:',
  '    os.makedirs(u,mode=0o700,exist_ok=True)',
  '    f=os.open(u,os.O_RDONLY|os.O_NOFOLLOW|os.O_DIRECTORY)',
  '    try: os.fchmod(f,0o700)',
  '    finally: os.close(f)',
  'except OSError: pass',
  'w=0',
  'e=[]',
  'def new(t):',
  '    try: os.unlink(t)',
  '    except OSError: pass',
  "    return open(os.open(t,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600),'wb')",
  'def ok(p,n):',
  '    try:',
  "        with open(p,'rb') as f: return hashlib.sha256(f.read()).hexdigest()[:16]==n.split('_')[-1]",
  '    except OSError: return False',
  'try: from _frozen_importlib_external import MAGIC_NUMBER as g',
  "except ImportError: g=b''",
  "g='%s-%s'%(sys.implementation.cache_tag,g.hex())",
  'def made(n,p):',
  '    try:',
  "        with open(p,'rb') as f: b=f.read()",
  "        if hashlib.sha256(b).hexdigest()[:16]!=n.split('_')[-1]: return None",
  '    except OSError: return None',
  '    try:',
  "        m=marshal.dumps(compile(b,p,'exec'))",
  '        h=hashlib.blake2b(m,digest_size=32).hexdigest()',
  "        c=os.path.join(d,'__pycache__')",
  "        k='%s.%s.%s.mc'%(n,g,h[:16])",
  '        q=os.path.join(c,k)',
  '        try:',
  "            with open(q,'rb') as f: same=f.read()==m",
  '        except OSError: same=False',
  '        if same: os.utime(q,None)',
  '        else:',
  '            os.makedirs(c,mode=0o700,exist_ok=True)',
  "            t=q+'.tmp%d'%os.getpid()",
  "            with new(t) as f: f.write(m)",
  '            os.replace(t,q)',
  '            for o in os.listdir(c):',
  "                if o.startswith(n+'.') and o!=k and time.time()-os.path.getmtime(os.path.join(c,o))>86400: os.unlink(os.path.join(c,o))",
  '        return h',
  "    except Exception: return ''",
  'for n,p,s in zip(ns,ps,sys.argv[2:]):',
  '    if not s: continue',
  '    try:',
  "        with open(s,'rb') as f: b=f.read()",
  '        os.unlink(s)',
  '    except OSError:',
  "        e.append('its copy did not arrive (%s)'%n)",
  '        continue',
  '    if ok(p,n): continue',
  "    if hashlib.sha256(b).hexdigest()[:16]!=n.split('_')[-1]:",
  "        e.append('its copy did not arrive whole (%s, %d bytes)'%(n,len(b)))",
  '        continue',
  '    os.chmod(d,0o700)',
  "    t=p+'.tmp%d'%os.getpid()",
  '    try:',
  '        with new(t) as f:',
  '            f.write(b)',
  '            f.flush()',
  '            os.fsync(f.fileno())',
  '        os.replace(t,p)',
  '    except OSError:',
  '        try: os.unlink(t)',
  '        except OSError: pass',
  '        raise',
  '    w=1',
  'if w:',
  "    c=os.path.join(d,'__pycache__')",
  '    for f in [d,c]:',
  '        for n in (os.listdir(f) if os.path.isdir(f) else []):',
  "            if n.startswith(('bridge-','bridge_','tail_')) and n.split('.')[0] not in ns:",
  '                try:',
  '                    if time.time()-os.path.getmtime(os.path.join(f,n))>86400: os.unlink(os.path.join(f,n))',
  '                except OSError: pass',
  'hs=[]',
  'for n,p in zip(ns,ps):',
  '    h=made(n,p)',
  '    if h is not None:',
  '        try: os.utime(p,None)',
  '        except OSError: pass',
  "    print('' if h is None else p)",
  "    hs.append(h or '')",
  'print(d)',
  'for h in hs: print(h)',
  "if e: sys.stderr.write(e[0]+'\\n')",
].join('\n');

const hashOf = source => createHash('sha256').update(source).digest('hex').slice(0, 16);
// What BOOT answered: bridge.py's place and the reader's, each '' when it is not there,
// and the state folder they are in (`folder`: '' where a far side did not say).
// (The reader's only as BOOT names it: the name becomes a line of python, see `viaCopy`.)
// `made`, `tailMade`: the hash of each one's compiled form there, '' where none was kept
// (as it is said, a hash: it becomes a word of python too).
function placed(result) {
  const [path = '', tail = '', folder = '', made = '', tailMade = ''] =
    result.code === 0 ? result.stdout.split('\n').map(line => line.trim()) : [];
  const hash = text => (/^[0-9a-f]{64}$/.test(text) ? text : '');
  return {
    path,
    tail: /\/tail_[0-9a-f]{16}\.py$/.test(tail) ? tail : '',
    folder,
    made: hash(made),
    tailMade: hash(tailMade),
  };
}

const key = machine => machine ?? '';

export function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

// One source of the mod's on its way to a machine: written here as a file, and carried
// there by herdr-core where that is another machine (into the state folder's uploads,
// which the daemon tidies: a copy nobody came for goes with them). Its path there.
async function bring(machine, folder, name, source) {
  const part = `${name}.${newUuid().slice(0, 8)}.part`;
  const local = `${appHome()}/data/${MOD}/${part}`;
  await fs.mkdir(`${appHome()}/data/${MOD}`, { recursive: true });
  await fs.writeFile(local, source);
  if (!machine) return local;
  try {
    return await carry(machine, local, `${folder}/uploads/${part}`);
  } finally {
    await fs.unlink(local).catch(() => {});
  }
}

// The helper that is on its way to a machine, while it is younger than a minute: the one
// every asking waits for (`bridgePath`). Older, it is taken for lost: a call the app
// dropped never answers (it drops a mod's calls when one of its panes closes), and
// nobody new is left waiting on one. (Where one is known to have gone that way, sooner:
// `Session.kick`.)
function underWay(machine) {
  const going = placing[key(machine)];
  return going && !going.stale(PLACING_MS) ? going : null;
}

// What is missing of the helper is brought to a machine as a file each, and one call
// places it (`BOOT`): bridge.py's path there. Once for a machine at a time (`placing`).
async function place(machine, folder, names, sources, missing) {
  const brought = await Promise.all(
    sources.map((text, n) =>
      missing[n]
        ? bring(machine, folder, names[n], text).catch(e => {
            // (Without the reader's copy the reads carry its source: see `tail`.)
            if (n === 0) throw e;
            return '';
          })
        : ''
    )
  );
  let result;
  try {
    result = await exec('python3', ['-I', '-c', BOOT, names.join(','), ...brought], {
      on: machine,
      timeout: 30000,
    });
  } finally {
    // (On this computer the file is read where it was written, and removed by its
    // reader: by this where the reader never ran.)
    if (!machine) for (const local of brought) if (local) await fs.unlink(local).catch(() => {});
  }
  const there = placed(result);
  if (!there.path) throw new Error(startTrouble(result, machine));
  installed.set(key(machine), there);
  return there.path;
}

// bridge.py's path on a machine, copied there first when it is missing or older. The
// reader (tail.py) is put beside it the same way. The first call only asks where the two
// are, by their names (once per machine and start of the app); what is missing is then
// brought as a file each, and a second call places it (`place`).
export function bridgePath(machine) {
  const had = installed.get(key(machine));
  if (had) return Promise.resolve(had.path);
  // The sources are on their way there already: this asking waits for them with whoever
  // sent them. (Every asking sent its own: each `status` that found the helper missing,
  // its second asking and every try after it carried 340 kB again beside the copies
  // still travelling, and the first opening after an install took 24 calls and 1.42 MB
  // where a call takes 7 s.)
  const going = underWay(machine);
  if (going) return going.promise;
  // Where the two are is asked by every caller for itself, a small question: a pane
  // that closes takes its pending calls with it, and nobody else is left waiting on
  // that one. Asked twice it does no harm.
  return (async () => {
    const source = await readTextFile(`${appHome()}/mods/${MOD}/bridge.py`);
    if (!source) throw new Error("bridge.py is missing from the mod's folder");
    tailSource ??= await readTextFile(`${appHome()}/mods/${MOD}/tail.py`);
    const sources = [source, tailSource ?? ''];
    const names = [`bridge_${hashOf(sources[0])}`, `tail_${hashOf(sources[1])}`];
    const result = await exec('python3', ['-I', '-c', BOOT, names.join(',')], {
      on: machine,
      timeout: 20000,
    });
    const there = placed(result);
    const missing = [!there.path, !there.tail && Boolean(tailSource)];
    if (there.folder && missing.includes(true)) {
      // (Another asking may have learned the same while this one asked.)
      const begun = underWay(machine);
      if (begun) return begun.promise;
      // (Over either way, it is nobody's to wait for: one that failed is tried again by
      // the next asking, as a copy that arrived cut always was.)
      const coming = place(machine, there.folder, names, sources, missing);
      return new Flight(placing, key(machine), null, coming).promise;
    }
    if (!there.path) throw new Error(startTrouble(result, machine));
    installed.set(key(machine), there);
    return there.path;
  })();
}

// What a call says, and ends with, when the helper is not in the state folder as `BOOT`
// left it: its source is gone or holds something else than its name promises, or the
// compiled form the pane was told of is gone or is another. The pane then asks where the
// helper is again (`BOOT` brings what is missing over what stands there, and makes the
// compiled form anew), once.
const MISPLACED = /can't open file|No module named|not there as it was placed/;

// A module of the helper's, loaded from the state folder by a call: `load(path, made)`.
// Nothing there is run because of its name. At every call the source is read and held
// against the hash in its name (2 ms for the bridge's 365 KB, with the hash python has
// built in: `hashlib` takes 4 ms to import). What is run is the compiled form whose hash
// the pane was told when the helper was placed (`made`, see BOOT), read once and hashed
// as read (1 ms); where the pane knows of none, the source just checked is compiled
// (0.1 s for the bridge: a state folder where nothing compiled could be kept). Python's
// import is not used: it runs whatever `__pycache__` holds under the module's name, and
// its folder would have to be among the places python looks for modules (a `json.py`
// written there once ran in place of python's).
const LOAD = [
  'import sys,os,marshal',
  'try: from _sha2 import sha256',
  'except ImportError:',
  '    try: from _sha256 import sha256',
  '    except ImportError: from hashlib import sha256',
  'try: from _frozen_importlib_external import MAGIC_NUMBER as g',
  "except ImportError: g=b''",
  'def load(p,h):',
  '    d,n=os.path.split(p);n=n[:-3]',
  '    def no(): sys.exit("the pane\'s helper is not there as it was placed: "+n)',
  '    try:',
  "        with open(p,'rb') as f: s=f.read()",
  '    except OSError: no()',
  "    if sha256(s).hexdigest()[:16]!=n.split('_')[-1]: no()",
  '    c=None',
  '    if h:',
  '        try:',
  "            with open(os.path.join(d,'__pycache__','%s.%s-%s.%s.mc'%(n,sys.implementation.cache_tag,g.hex(),h[:16])),'rb') as f: b=f.read()",
  '        except OSError: no()',
  '        try: from _blake2 import blake2b',
  '        except ImportError: from hashlib import blake2b',
  '        if blake2b(b,digest_size=32).hexdigest()!=h: no()',
  '        try: c=marshal.loads(b)',
  '        except Exception: pass',
  "    if c is None: c=compile(s,p,'exec')",
  '    m=type(sys)(n);m.__file__=p;sys.modules[n]=m',
  '    exec(c,m.__dict__)',
  '    return m',
].join('\n');

// Runs bridge_<hash>.py as a module (`LOAD`): its `main`, with the arguments behind its
// path. `made`: the hash of its compiled form, as the pane was told it.
const RUN = made => `${LOAD}\nm=load(sys.argv[1],'${made}')\nsys.argv=sys.argv[1:]\nsys.exit(m.main())`;

// Why the pane's helper could not be put on Claude's machine, and what to do about it.
function startTrouble(result, machine) {
  const where = machine ? `on ${machine}` : 'on this computer';
  const said = result.stderr.trim().split('\n').pop() || `python3 exited ${result.code}`;
  if (/python3.*(not found|No such file)|command not found|ENOENT/i.test(result.stderr) || result.code === 127)
    return `python3 is missing ${where}: the pane needs it there. Install it and try again.`;
  if (/Permission denied|Read-only|No space/i.test(said))
    return `the pane could not write its helper ${where} (~/.local/state/my-claude): ${said}`;
  return `the pane could not start its helper ${where}: ${said}`;
}

// One bridge command; its stdout.
export async function bridge(machine, args, timeout = 30000) {
  let path = await bridgePath(machine);
  // (What `bridgePath` has just learned: the compiled form's hash beside the path.)
  const run = () => RUN(installed.get(key(machine))?.made ?? '');
  let result = await exec('python3', ['-I', '-c', run(), path, ...args], {
    on: machine,
    timeout,
  });
  // The file was there and is gone (the state folder was tidied, another app put its own
  // version in its place), or it is not what was placed: it is copied again, once.
  if (result.code !== 0 && MISPLACED.test(result.stderr)) {
    installed.delete(key(machine));
    path = await bridgePath(machine);
    result = await exec('python3', ['-I', '-c', run(), path, ...args], { on: machine, timeout });
  }
  if (result.code !== 0)
    throw new Error(
      result.stderr.trim().split('\n').pop() || `the pane's helper stopped (exit ${result.code})`
    );
  return result.stdout;
}

// An answer of the far side's is a record, and of each kind that the pane acts on the
// answer itself, one that says what that kind is asked for (`ANSWERS`, by the helper's
// command; a send's: `sendTo`). JSON has other values, and what printed them is not the
// pane's helper, or not as the pane knows it: `{}`, a list, a number, a text and
// `{"ok":"maybe"}` to a send each read as "the daemon has it" (the box empty, the
// message in no log, nothing said), and `null` was a TypeError of the pane's own under
// the box ("Not sent: Cannot read properties of null (reading 'ok')"). Such an answer
// is none, in the one wording for that (`unexpected`).
const record = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const ANSWERS = {
  // (bridge.py `main`, "status": whether a daemon holds the slot.)
  status: said => typeof said.alive === 'boolean',
  // (bridge.py `cmd_ensure`: whether it started one, how the pane is to, or why not.)
  ensure: said => typeof said.started === 'boolean' || record(said.start) || typeof said.error === 'string',
};
// What is quoted of an answer that is none: its beginning, or the word for none at all.
const quoted = out => (out.trim() ? out.slice(0, 200) : 'nothing');

export async function bridgeJson(machine, args, timeout) {
  const out = await bridge(machine, args, timeout);
  let said;
  try {
    said = JSON.parse(out);
  } catch {
    throw unshaped(unexpected("the pane's helper", quoted(out)));
  }
  if (!record(said) || ANSWERS[args[0]]?.(said) === false) throw unshaped(unexpected("the pane's helper", quoted(out)));
  return said;
}

// One command to a slot's daemon (send.py there: a fifth of the whole bridge's start-up).
// A command too long for one argument is written to a file on that machine first.
export async function sendTo(machine, slot, cmd, { timeout = 30000, waitSock = 0 } = {}) {
  sendSource ??= await readTextFile(`${appHome()}/mods/${MOD}/send.py`);
  if (!sendSource) throw new Error("send.py is missing from the mod's folder");
  const json = JSON.stringify(cmd);
  let payload = b64(json);
  if (payload.length > BIG_ARG) {
    const name = `command-${newUuid().slice(0, 13)}.json`;
    const local = `${appHome()}/data/${MOD}/${name}`;
    await fs.mkdir(`${appHome()}/data/${MOD}`, { recursive: true });
    await fs.writeFile(local, json);
    try {
      payload = `@${machine ? await upload(machine, local, name) : local}`;
    } finally {
      if (machine) await fs.unlink(local).catch(() => {});
    }
  }
  const args = ['-I', '-S', '-c', sendSource, slot, payload];
  if (waitSock) args.push('--wait-sock', String(waitSock));
  const result = await exec('python3', args, { on: machine, timeout });
  if (result.code !== 0)
    throw new Error(
      sendersWord(result.stdout) ||
        result.stderr.trim().split('\n').pop() ||
        `the pane's sender stopped (exit ${result.code})`
    );
  let said;
  try {
    said = JSON.parse(result.stdout);
  } catch {
    throw new Error(unexpected("the pane's helper", quoted(result.stdout)));
  }
  // The daemon's answer, or the sender's in its place, says whether the command was
  // taken (`ok`, true or false: bridge.py `handle`, send.py `say`). One that does not
  // is no word that it was: the message is not sent, and stays the person's (see
  // `record`). (Whose `{ ok: false }` it is, the sender marks: `dead` where nobody
  // was there, `unanswered` where a daemon was reached and gave no word. `Session.send`
  // reads the two fields, and nothing reads the sentence.)
  if (!record(said) || typeof said.ok !== 'boolean') throw new Error(unexpected("the pane's helper", quoted(result.stdout)));
  return said;
}

// Why the sender itself ended with an error, as it says it: on its output, in the shape of
// an answer (send.py `say`: a command it could not read, a slot's name that is none), with
// nothing on its error output. The pane said "send exited 2".
function sendersWord(out) {
  try {
    const error = JSON.parse(out).error;
    return typeof error === 'string' ? error : '';
  } catch {
    return '';
  }
}

// The reader run from its copy on that machine (see `bridgePath`), as a module (`LOAD`):
// its compiled form is kept there, and a read carries these lines (1.3 KB) instead of
// the reader's whole source (19 KB, some ten times a second while output streams).
// `made`: the hash of that compiled form, as the pane was told it.
function viaCopy(path, made) {
  return `${LOAD}\nread=load(${JSON.stringify(path)},'${made}').fast_tail\nread(sys.argv[1:])`;
}

// One read of a slot's log: { header, body }. See tail.py for the header's fields.
// `timeout`: how long the read may take, where the default (its wait and 30 s) is not it.
// `past`: a piece of a log the pane is still on its way through, which comes without
// what is needed live only, as a log's start does.
export async function tail(machine, slot, offset, { wait = 0, client, gen, max, timeout, past } = {}) {
  tailSource ??= await readTextFile(`${appHome()}/mods/${MOD}/tail.py`);
  if (!tailSource) throw new Error("tail.py is missing from the mod's folder");
  // From the copy where one is known to be there; with the source itself until then (a
  // read before the first command of the bridge, a machine where it could not be written).
  const copy = installed.get(key(machine))?.tail;
  const made = installed.get(key(machine))?.tailMade ?? '';
  const args = ['-I', '-S', '-c', copy ? viaCopy(copy, made) : tailSource, slot, String(offset), '--wait', String(wait)];
  if (client) args.push('--client', client);
  if (gen !== null && gen !== undefined && offset > 0) args.push('--gen', String(gen));
  if (max) args.push('--max', String(max));
  if (past) args.push('--past');
  const options = { on: machine, timeout: timeout ?? (wait + 30) * 1000 };
  let result = await exec('python3', args, options);
  if (copy && result.code !== 0 && MISPLACED.test(result.stderr)) {
    // The copy was there and is gone (the state folder was tidied, another app put its
    // own version there), or it is not what was placed: this read goes with the source,
    // and the copy is put back for the ones that follow (nobody waits for that: a pane
    // that closes takes its calls with it).
    installed.delete(key(machine));
    bridgePath(machine).catch(() => {});
    result = await exec('python3', [...args.slice(0, 3), tailSource, ...args.slice(4)], options);
  }
  if (result.code !== 0)
    throw new Error(result.stderr.trim().split('\n').pop() || `tail exited ${result.code}`);
  const out = result.stdout;
  const cut = out.indexOf('\n');
  let header;
  try {
    header = JSON.parse(cut < 0 ? out : out.slice(0, cut));
  } catch {
    throw unshaped(unexpected('the log reader', out.slice(0, 160)));
  }
  // (Its first line is an object. `null`, a number or a list is JSON too, and a read of
  // `.error` off `null` was a TypeError, which was the pane's offline line.)
  if (!header || typeof header !== 'object' || Array.isArray(header))
    throw unshaped(unexpected('the log reader', out.slice(0, 160)));
  if (header.error) throw new Error(String(header.error));
  const body = cut < 0 ? '' : out.slice(cut + 1);
  // (The header alone is quoted: what was cut is a line of the conversation, and its
  // words are not the reader's answer.)
  if (!cameWhole(`${key(machine)}\n${slot}`, header, body, Boolean(past)))
    throw unshaped(unexpected('the log reader', (cut < 0 ? out : out.slice(0, cut)).slice(0, 160)));
  return { header, body };
}

// Whether a read's body came whole. The header says where the reader read from and to
// (`from`, `o`: bytes of the log), and a plain read sends those bytes as they stand: its
// body weighs `o - from`, to the byte. An answer that was cut on its way has a header
// that reads and a body that ends early: taken whole, the place moved to `o`, the half
// line was dropped without a row, and every line behind the cut was missing until the
// pane was loaded again (where a log's first read was the cut one: an empty pane over
// a conversation). Such a read is one that failed (`unshaped`): the loop pauses and
// reads again from the same place.
// Where the body is not those bytes by the reader's design (tail.py):
//   - a log's start and a piece of the past (`snapshot`, `--past`) leave out what is
//     needed live only and begin where the conversation does: shorter by any count,
//     and the header does not say by how much. Where the reader says how many bytes
//     it sent (`n`), that is the measure, for every kind of read; one that does not
//     is held only to its last line being whole (a cut on a line's end is taken, as
//     every cut was);
//   - a line too long for one answer goes as one short line that says so (`left_out`:
//     the line's length, which with its line break is `o - from`).
// What a body may differ by without having been cut:
//   - its last line break (an output handed on without it): every line is whole;
//   - a letter that is no text (half a letter in the log: a write that broke on a
//     full disk) comes as U+FFFD, three bytes for what was one to three.
// And a difference nothing here has a name for must not close a conversation for good:
// SHORT_MOST reads of one place in a row that each differ by the same count and are
// made of whole lines are how those bytes arrive here, not a cut (a link cuts where it
// drops, another byte each time, and seldom at a line's end): the next is taken as it
// came. `where`: the slot the count is kept for.
const SHORT_MOST = 3;
const lacking = new Map();
const LEFT_OUT = /"left_out":(\d+)\}\}\n?$/;
function cameWhole(where, header, body, past) {
  // (An answer that names no place is the loop's to judge: `inLog`.)
  if (!Number.isInteger(header.from) || !Number.isInteger(header.o)) return true;
  const ended = body === '' || body.endsWith('\n');
  if (!ended) {
    // The last line has no end: whole only where it reads as a line of the log does
    // (an object: one that was cut has no closing brace).
    let last = null;
    try {
      last = JSON.parse(body.slice(body.lastIndexOf('\n') + 1));
    } catch {
      last = null;
    }
    if (!last || typeof last !== 'object') {
      lacking.delete(where);
      return false;
    }
  }
  const told = Number.isInteger(header.n);
  const said = told ? header.n : header.snapshot || past ? null : header.o - header.from;
  let by = said === null ? 0 : said - Buffer.byteLength(body) - (ended ? 0 : 1);
  if (by < 0 && -by <= 2 * (body.split('\uFFFD').length - 1)) by = 0;
  if (by && !told && body.indexOf('\n') >= body.length - 1 && Number(LEFT_OUT.exec(body)?.[1]) + 1 === said) by = 0;
  if (!by) {
    lacking.delete(where);
    return true;
  }
  const before = lacking.get(where);
  const times = before && before.from === header.from && before.by === by ? before.times + 1 : 1;
  if (times > SHORT_MOST) {
    lacking.delete(where);
    return true;
  }
  lacking.set(where, { from: header.from, by, times });
  return false;
}

// Whether a reader's answer names a place in the log: where it read to (`o`) and, for
// `from` too, where it read from, each a whole number of bytes from 0. One that does
// not is a read that failed (the loop's pause, then again): taken as it came, an `o`
// that was no number left the place at 0 or made it a text.
const inLog = (header, from = false) =>
  Number.isInteger(header.o) && header.o >= 0 && (!from || (Number.isInteger(header.from) && header.from >= 0));

const sleep = (cx, ms) =>
  new Promise(resolve => cx.timer.after(ms, () => resolve()));

// The name a file has among the uploads on Claude's machine: its own, in characters
// any shell and any path take, and its last 120 of them (the stamp that makes it
// another file than the one before goes in front: composer.js `attach`).
export const uploadName = name => String(name).replace(/[^A-Za-z0-9._-]+/g, '-').slice(-120);

// Copies a file of this machine to Claude's and answers its path there. The bytes go
// through herdr-core (`hc file write --on`), which takes them from stdin as they are.
export async function upload(machine, localPath, name) {
  const safe = uploadName(name);
  // Into the daemon's state folder there, which XDG_STATE_HOME may have moved: where the
  // pane's helper was put. The daemon tidies its uploads in that folder, and a picture is
  // read back from nowhere else (see fetchBlob).
  const target = `${(await bridgePath(machine)).replace(/\/[^/]*$/, '')}/uploads/${safe}`;
  return carry(machine, localPath, target);
}

// One file of this machine written on Claude's as `target`, by herdr-core: its path there.
async function carry(machine, localPath, target) {
  const result = await exec(
    'sh',
    ['-c', 'exec hc file write --json --on "$1" "$2" < "$3"', 'sh', machine, target, localPath],
    { timeout: 180000 }
  );
  if (result.code !== 0) {
    const said = (result.stderr || result.stdout).trim();
    let message = said.split('\n').pop() || `hc exited ${result.code}`;
    try {
      message = JSON.parse(said).error?.message ?? message;
    } catch {
      // Plain text.
    }
    throw new Error(message);
  }
  try {
    return JSON.parse(result.stdout).path ?? target;
  } catch {
    return target;
  }
}

// A picture kept on Claude's machine (a tool result, an old message), copied under the
// app's home so `image()` can draw it. Answers its path there, relative to that home.
const READ_B64 =
  "import base64,sys;sys.stdout.write(base64.b64encode(open(sys.argv[1],'rb').read()).decode())";
// Only from where the daemon keeps pictures: a slot's blobs and the uploads, in its state
// folder on that machine, which is where the pane's helper was put (`bridgePath`). The
// path is text from the stream: "show the picture at /any/file" must not read any file,
// nor one in a folder that only looks the part (/tmp/x/my-claude/uploads/…).
const PICTURES = /^(slots\/[a-z0-9_-]+\/blobs|uploads)\/[^/]+$/;

// A slot's name as the daemon takes it, from whatever a pane's props call it.
export const slotName = text =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .slice(0, 28);

// Every caller reads for itself, and what they share is the copy once it is made: a read
// on its way belongs to the pane that asked (the app drops a pane's calls when it
// closes, and nobody else may be left waiting on one of them).
export async function fetchBlob(machine, remotePath) {
  const path = String(remotePath);
  // (On this computer the pane's own copies of pasted pictures count too.)
  const own =
    !machine && path.startsWith(`${appHome()}/data/${MOD}/`) && !path.includes('/../');
  if (!own) {
    const state = (await bridgePath(machine)).replace(/\/[^/]*$/, '');
    if (!path.startsWith(`${state}/`) || !PICTURES.test(path.slice(state.length + 1)))
      throw new Error('not a picture of this conversation');
  }
  const key = `${machine ?? ''}|${remotePath}`;
  // The ending is taken only when it is one: the path is text from a tool's result.
  const ending = /\.[A-Za-z0-9]{1,5}$/.exec(remotePath)?.[0] ?? '';
  const name = `blob-${createHash('sha256').update(key).digest('hex').slice(0, 20)}${ending}`;
  const relative = `data/${MOD}/${name}`;
  const target = `${appHome()}/${relative}`;
  if (!(await fs.exists(target))) {
    await fs.mkdir(`${appHome()}/data/${MOD}`, { recursive: true });
    // Written under a name of this call's own and moved into place when it is whole:
    // the copy is there whole or not at all. Two panes of one conversation read the same
    // picture at the same moment, and the one that found the other's copy half written
    // drew that half. (`mv`: the app's fs has no rename.)
    const part = `${target}.${newUuid().slice(0, 8)}.part`;
    if (!machine) {
      const copied = await exec('cp', [remotePath, part], { timeout: 20000 });
      if (copied.code !== 0) throw new Error(copied.stderr.trim() || 'cp failed');
    } else {
      const read = await exec('python3', ['-I', '-S', '-c', READ_B64, remotePath], {
        on: machine,
        timeout: 60000,
      });
      if (read.code !== 0) throw new Error(read.stderr.trim() || 'cannot read the picture');
      await fs.writeFile(part, Buffer.from(read.stdout, 'base64'));
    }
    const moved = await exec('mv', ['-f', part, target], { timeout: 20000 });
    if (moved.code !== 0) throw new Error(moved.stderr.trim() || 'the picture could not be kept');
  }
  return relative;
}

// How a conversation that went to a terminal comes back: what every line about it ends
// with, here and where the pane draws it (main.js, sheet.js).
const QUIT_THERE = 'quit Claude Code there first';
export const BACK_BY_MESSAGE = `A message here brings it back: ${QUIT_THERE}.`;

// What keeps the daemon of an earlier build in its place that is no turn, as the far
// side names it (bridge.py `holds`: what would end with the daemon): a "!" command of
// the person's, one that runs or what one left running (`!npm run dev &`); Claude's work
// in the background; a loop or a schedule. Each in the pane's words: when it lets go.
// In the order the pane names one where several hold: the person's own first. (A turn
// or a question holds it too, and is over by itself.)
const HELD = {
  shells: 'the "!" command that still runs has ended',
  background: "Claude's work in the background has ended",
  scheduled: 'no loop or schedule is left',
};

// Which of those the far side's answer names (`ensure`: `holds`), or null.
export function heldBy(holds) {
  if (!Array.isArray(holds)) return null;
  return Object.keys(HELD).find(name => holds.includes(name)) ?? null;
}

// The pane's one word on it (main.js `heldSaid`): the conversation stays as it was
// started for as long as that lives, days for a server, and nothing said so. What is
// not updated by its name elsewhere in the pane ("the pane's helper"), and one tail
// for whatever holds it: /exit ends all three kinds, not the one the line names (it
// said "which ends that command" of a conversation that also ran a loop).
export const heldNotice = held =>
  `The pane was updated. The pane's helper for this conversation is updated too once ${HELD[held]}, or after /exit, which puts the conversation to sleep and ends everything it still runs.`;

// Why Send now is not there over such a daemon (main.js `askNow`), and when it comes:
// with the turn's end where the turn alone holds the daemon, and where something else
// does, by its name ("when this turn ends" was said of a job that runs for days).
export const sendNowLater = held =>
  `Send now comes ${held ? `once ${HELD[held]} (or after /exit)` : 'when this turn ends'}: the conversation was started before the pane was updated`;

// What to say when a question got no answer (see Session.ask).
export function whyNot(got) {
  if (got.error) return got.error;
  return got.handedOff
    ? `this conversation is in a terminal: a message here brings it back (${QUIT_THERE})`
    : 'the conversation is asleep';
}

// -- what a command does where no Claude Code runs -----------------------------------------
//
// One table. `route` answers in one word what is done with a command by how the
// conversation stands, and `Session.send` carries the word out: nothing else decides
// whether Claude Code is started for a command, and no caller says "start nothing" to be
// safe (a command that must start nothing has a row that says so).
// Where a daemon takes commands, each goes to it as it is: this build's, or an older one
// that is at work. What that one starts is its own to say (bridge.py `woken`, `starts`,
// and its list of the commands that start: `STARTING`, held against this table by
// test/route12-table.test.mjs). Anything else is one of these, the cells of a row:
//   old      a daemon of an earlier build whose Claude Code does not run, left as it
//            stood (`unwoken`)
//   old+T    …and the conversation went on in a terminal
//   none     no daemon: the command found nobody
//   none+T   …and the conversation is in a terminal
//   left     …where it went under this very command: the daemon ended for it
// The words:
//   send     as it is: whatever answers is the answer, "nobody there" too (`dead`)
//   replace  this build's daemon is put in the older one's place first, which starts
//            Claude Code, and the command goes to that. (Sent to the daemon that was
//            there, it started Claude Code by the older build's rules, and the clock
//            replaced it at the next rest: another start, the conversation read back
//            again.)
//   wake     a daemon is started, which starts Claude Code on the conversation, and the
//            command goes to that
//   back     the same for a conversation that went to a terminal, where a second Claude
//            Code on the same session would write the same file: at the person's own
//            word only
//   fresh    a daemon is started on a new conversation, and the command goes to that:
//            the conversation the slot had is not started first. (It was: Claude Code
//            ran on it for the moment before /clear ended it, with its history read
//            back and whoever else had it open stopped.) Only for what needs nothing
//            of that conversation: a daemon started so has forgotten it, and /fork
//            would copy nothing, "Go back" find no message
//   hold     a daemon is started that has the conversation and starts no Claude Code by
//            itself, and the command goes to that: the command starts Claude Code, on
//            another conversation, on a copy, or on this one cut. (Started for it by
//            `wake`, Claude Code ran on the whole conversation for the moment before
//            the command ended it: two starts, the history read back twice.)
//   refuse   a line that says where the conversation is
//   again    a line that asks for the same again
// The daemon that is started starts Claude Code by itself: a command that asks for that
// start and nothing more is done by it, and is not sent on (`done`).
const STANDS = ['old', 'old+T', 'none', 'none+T', 'left'];
const row = words => words.split(' ');
// The person's own word to have the conversation here: his message, the button under a
// conversation that does not run. (`left`: sent before the hand-over was known here, so
// not meant to take the conversation back. The next one is.)
const OWN = row('replace back wake back again');
// It starts Claude Code on the conversation the pane has (bridge.py `woken`,
// `start_over`): at his word, which is not a word to take it back from a terminal.
const STARTS = row('replace send wake refuse refuse');
// It needs a Claude Code and is no word to start one: a conversation that sleeps is
// started for it, a daemon that is there is asked as it is (an older one starts none
// for it).
const NEEDS = row('send send wake refuse refuse');
// It leaves the conversation the pane has alone and goes on from it in another, which
// the daemon looks up, or copies, with that one at hand: beside a terminal too. (The
// daemon itself starts nothing beside a terminal's Claude Code on the same conversation.)
const OTHER = row('hold hold hold hold hold');
// "Go back" in the conversation alone: Claude Code is started on it cut, by the command
// itself. (With the files it is a row of STARTS: Claude Code puts the files back, and
// one must run for that first.)
const BACK = row('hold send hold refuse refuse');
// A new conversation: nothing of the one the pane has is needed.
const NEW = row('fresh fresh fresh fresh fresh');
// A question the person asked for the sake of the thing itself (`Session.ask`): a
// conversation that sleeps is started for it, one in a terminal is not.
const ASKS = row('send send wake send send');
// It starts nothing, wherever it is sent.
const NEVER = row('send send send send send');

// A command that goes on in another conversation than the one the pane has: a new one
// (/clear, /worktree: `resume: false`), another one (/resume), a copy (/fork). With no
// word on `resume` the daemon goes on with the one it has.
const another = cmd => (cmd.resume ?? true) !== true || cmd.fork === true;

// The row of each command the pane sends, by the daemon's name for it (`op`). `how`:
// what the one who sends it says of it, which its shape does not:
//   takeBack  the person's own word to have the conversation here, from a terminal too
//   wake      (a question) he asked for the thing itself: see `Session.ask`
export const ROUTES = {
  // The box's own message; and a command of Claude Code's sent as a message (main.js
  // `say`), at which a daemon starts Claude Code as at any message (bridge.py `woken`).
  user: (_cmd, how) => (how.takeBack ? OWN : STARTS),
  bash: () => STARTS,
  // /clear and /worktree, /resume and /fork, the button, /restart
  restart: (cmd, how) =>
    cmd.resume === false ? NEW : another(cmd) ? OTHER : how.takeBack ? OWN : STARTS,
  // which files would change, "Go back" in the conversation, the files alone
  rewind: cmd => (cmd.dry ? NEVER : !cmd.conversation ? NEEDS : cmd.code ? STARTS : BACK),
  trust: () => STARTS,
  cd: () => NEEDS,
  adddir: () => NEEDS,
  control: (_cmd, how) => (how.wake ? ASKS : NEVER),
  // Stop and Send now: a conversation that sleeps has nothing to stop, nothing waiting.
  interrupt: () => NEVER,
  // The question was asked by a Claude Code that is gone: one started now knows nothing of it.
  respond: () => NEVER,
  status: () => NEVER,
  // Nobody is woken to be told that nobody looks, or to be put to sleep.
  detach: () => NEVER,
  stop: () => NEVER,
};

// Whether a terminal was asked for with a session's conversation and is not known to
// be there yet (`coming`, below). The hand-over's one record says it (builtins.js
// HandOver, which names itself here when it is loaded: this file imports nothing of
// the pane's doors).
let coming = () => false;
export function terminalComingBy(ask) {
  coming = ask;
}
// What the person's own word is refused with where it met the hand-over (`again`).
const AGAIN = `this conversation just went to a terminal: send that again to bring it back (${QUIT_THERE})`;

// What is done with `cmd`, in one word. `at`: how the conversation stands for it;
// `dead`: the command was sent and found no daemon, `ended`: one that ended under it.
// `coming`: the conversation's terminal was asked of the app and nobody can know yet
// whether its Claude Code runs: the command stands as one that met the hand-over
// (`left`), so nothing starts Claude Code here on the conversation. (The daemon refuses
// a start beside a terminal's Claude Code by finding its process, bridge.py
// `holder_of`, and in the moment after the ask there is none yet: a message, or
// "Continue here", started Claude Code here, and the terminal's came up beside it.)
// Whatever the asking pane says of where the conversation is (`handedOff` is its own
// reading of the log): the other pane of the slot handed it over, and a message here
// before this pane had read the log's line stood as one to a conversation asleep, and
// started Claude Code. `ended` with `handedOff`: the daemon's own word that it ended
// for a terminal under this command (`Session.send` asks the slot).
// (A command the table does not know starts nothing.)
export function route(cmd, how = {}, at = {}) {
  const terminal = at.handedOff ? '+T' : '';
  const stands = at.dead
    ? (at.handedOff && at.ended) || at.coming
      ? 'left'
      : `none${terminal}`
    : at.unwoken
      ? `old${terminal}`
      : null;
  if (!stands) return 'send';
  return (ROUTES[cmd.op]?.(cmd, how) ?? NEVER)[STANDS.indexOf(stands)];
}

// What `launch` takes for the answer of an `hc run` that is known to have arrived.
const STARTED = { code: 0, stdout: '', stderr: '' };
// Whether a terminal herdr-core told of (`hc get --json`) still runs its command.
function stillRuns(said) {
  try {
    return (JSON.parse(said).exit_code ?? null) === null;
  } catch {
    return true;
  }
}
// Whether an `hc run` failed because a terminal has the name already.
const nameTaken = said => said.code !== 0 && /name|taken|exists|unique/i.test(said.stderr + said.stdout);

// The same answer in one word, for a name that is taken while its slot says "no daemon"
// (`launch`): 'exited' (the terminal is there and its command has ended), 'gone' (no
// terminal has the name any more: `hc get` exits 3 then, see LOG.md), and 'runs' for
// everything else: one that runs, an answer that is none, no answer at all. Only what
// herdr-core said outright ends the wait for a daemon that may be starting.
function terminalIs(there) {
  if (there?.code === 3) return 'gone';
  return there?.code === 0 && !stillRuns(there.stdout) ? 'exited' : 'runs';
}

// Whether the daemon that was started for `cmd` has done all it asks (`begun`: what the
// far side said of the start, `Session.ensure`). A start asked for and nothing else: of
// the conversation the slot has, nothing about it changed (the Wake / Restart button,
// /restart), or of a new one (/clear) by a daemon that was started on a new one. Sent on,
// the daemon ended the Claude Code it had just started and started another.
const done = (cmd, begun) =>
  Boolean(begun?.start) &&
  cmd.op === 'restart' &&
  Object.keys(cmd).every(key => key === 'op' || key === 'resume' || key === 'reason') &&
  (cmd.resume === false ? begun.fresh === true : !another(cmd));

// What a slot says of itself when its conversation went on in a terminal (`Session.status`):
// no daemon, and the note of where it went (the daemon's own at its end, or `handed`'s
// where none was there).
const inTerminal = status => status?.alive === false && status.meta?.handed_off === 'terminal';

// The five ways a conversation's start is asked for (`Session.ensure`), each in one
// word: what the far side is told with it (bridge.py `cmd_ensure`), and which askings
// that come while it is under way have their answer in its answer (`covers`): those
// that ask for no more.
//   renew  the clock's: this build's daemon in place of an older one that rests, and
//          nothing where no daemon lives (`Session.renew`)
//   open   the loop's, as a pane connects: a daemon where none is; an older one whose
//          Claude Code does not run is left as it is
//   wake   the person asks for Claude Code (`takeBack`)
//   fresh  …on a new conversation: the slot forgets the one it had
//   hold   …left to the command that follows: the daemon starts none by itself
const ASKINGS = {
  renew: { tells: ['--replace'], covers: ['renew'] },
  open: { tells: [], covers: ['renew', 'open'] },
  wake: { tells: ['--wake'], covers: ['renew', 'open', 'wake'] },
  fresh: { tells: ['--wake', '--fresh'], covers: ['renew', 'open', 'wake', 'fresh'] },
  hold: { tells: ['--wake', '--hold'], covers: ['renew', 'open', 'wake', 'hold'] },
};
const covers = (under, as) => ASKINGS[under].covers.includes(as);

export function newUuid() {
  const hex = createHash('sha256')
    .update(`${Date.now()}-${Math.random()}-${Math.random()}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Who sent which message, by its uuid: the sessions of this app's panes (the last few
// hundred messages). Several panes may show one conversation, and each reads the same
// log: what the log gives back to "the box" belongs in the box it was typed in.
const senders = new Map();
// A message given back that nobody here is known to have sent, by its conversation and
// uuid: the session that took it, so that the other panes of the conversation leave it.
const takers = new Map();
// What is kept under a key in one of these, the oldest out past a few hundred.
function keep(map, key, session) {
  map.set(key, session);
  if (map.size > 400) map.delete(map.keys().next().value);
}
// The words of a long message as they were sent, by its uuid (the last few of this
// app's panes): the log's copy of a string is cut in its middle past a length (bridge.py
// `shrink`), and a message that waited and is given back to the box came back as that
// copy, 60,000 characters and a line that says how many went.
const wholes = new Map();
const LONG = 16000; // the shortest the log cuts at (what it reads back from a session's file)
function keepWhole(uuid, text) {
  if (text.length <= LONG) return;
  wholes.set(uuid, text);
  if (wholes.size > 20) wholes.delete(wholes.keys().next().value);
}

// "The same message": the one place that says what that is, for whoever has no uuid to
// go by (a send of words that stood in the box: `sendsAs`). Its words, and what went
// with them, as they were sent.
export function same(a, b) {
  const list = x => JSON.stringify(x ?? []);
  return a.text === b.text && list(a.images) === list(b.images) && list(a.files) === list(b.files);
}

// One message this pane sent, as the session's ledger holds it (`Session.sent`). What
// does not change is set when it is made: its name, its words, what went with them,
// whether it is a "!" line (`line`), and for the box that sent it what was attached
// there (`attached`: [{ path, there, picture, show }], for the pane after this one).
// Three things are said of it, each by one party:
//   answer  what the daemon answered to the send: 'waiting' | 'had' | 'none' (`why`:
//           in words). Written by `hand`, nobody else.
//   log     what the log says of it: null | 'shown' (it arrived) | { back, maybeRan }
//           (Claude Code will not take it: it is given back) | 'adrift' (the log that
//           showed it started over, and the new one has not said what its conversation
//           holds: `loose` is what the old log's end gave back of it, for `ashore`).
//           Written by `settle`.
//   box     where its words are for the person: null (no box has to do with it: a
//           command the pane sent for him) | false (they left a box: sent from it, or
//           taken out of it again by him) | true (they are in this pane's box again).
//           Written by the composer (`post` and `line` for what it sends, `inBox`,
//           `outOfBox`).
// Everything else that was once kept of a message on its way is read from these.
class Out {
  constructor({ uuid, text, images, files, local, attached, line = false, answer = 'waiting', log = null, box = null, up = false }) {
    this.uuid = uuid;
    this.text = text;
    this.images = images ?? [];
    this.files = files ?? [];
    this.local = local ?? null;
    this.attached = attached ?? [];
    this.line = line;
    this.at = Date.now();
    this.turn = 0; // which of the pane's sends it was, counted (`post`)
    this.answer = answer;
    this.why = null;
    this.log = log;
    this.loose = null; // while `log` is 'adrift': what the end of the log before gave back of it (`settle`)
    this.box = box;
    // Its words are in no box and nowhere else: it did not go, the box was typed in
    // since, and the pane keeps it where ↑ brings it back (composer.js
    // `commandsPlaced`, `shellLine`). Kept beside the draft by that (`unsettled`).
    this.up = up;
    this.sent = null; // the send under way: over with the uuid, or throws why not
    this.going = null; // …and the same, never throwing
  }

  // Why it did not go, for whoever draws it (main.js): null while it may still.
  get failed() {
    return this.answer === 'none' ? (this.why ?? 'no answer') : null;
  }

  // A send of the same words is this message once more: its send got no answer, and
  // the log has said nothing of it. (Never one the log gave back: the daemon hands
  // none of those to Claude Code any more, and would take a second send under that
  // uuid for one it has already: the box emptied, the message waiting for good.)
  get open() {
    return this.answer === 'none' && !this.log;
  }
}

// How many characters of text the ledger keeps of messages that are over for this pane
// (`enter`).
const LEDGER_CHARS = 2000000;

// What the ledger says of a message the log gave back: by the row that says "Not sent"
// (`delivery`), or by what the store gave to the box (`reason`).
const givenBack = said => ({ back: said.delivery ?? said.reason ?? 'cancelled', maybeRan: Boolean(said.maybeRan) });

// Calls to the far side, each under a deadline of its own. A call can be lost for good
// (the app cancels a mod's pending calls when one of its panes closes, or the mod is
// saved): nothing resolves, nothing rejects. `guard` gives every call its deadline, kept
// by `tick` (a clock: the pane's). A session is one; so is what a copy of the mod that
// does not run yet calls out with (agent.js `Caretaker`).
export class Deadlines {
  constructor() {
    this.calls = new Set(); // calls to the far side that are still out, each with a deadline
  }

  guard(promise, ms, what) {
    return new Promise((resolve, reject) => {
      const call = { due: Date.now() + ms, reject, what };
      this.calls.add(call);
      promise.then(
        value => {
          this.calls.delete(call);
          resolve(value);
        },
        error => {
          this.calls.delete(call);
          reject(error);
        }
      );
    });
  }

  tick(now = Date.now()) {
    for (const call of [...this.calls]) {
      if (now < call.due) continue;
      this.calls.delete(call);
      const error = new Error(`no answer (${call.what})`);
      error.unanswered = true; // (nothing came, as against a far side that answered that it failed)
      call.reject(error);
    }
  }
}

// One pane's session: the daemon's slot on a machine, its log offset, and the state read from it.
export class Session extends Deadlines {
  constructor({ slot, machine, cwd, opts, resume }) {
    super();
    // Every field of a session is made here, with what it holds: none appears later.
    this.slot = slot; // the conversation's name on Claude's machine
    this.machine = machine ?? null; // which machine that is (null: this computer)
    this.cwd = cwd ?? null; // the folder a daemon is started in
    this.opts = opts ?? {}; // what a start is given: the model, the permission mode, the environment…
    this.resume = resume ?? null; // the Claude Code session the next start resumes, until it started
    this.recorded = false; // a recorded log is shown (a fixture): nothing is sent anywhere
    this.state = createState(); // what was read from the log (store.js)
    this.offset = 0; // how far into the log, in bytes
    this.gen = null; // the log's generation, as its start said
    this.link = 'connecting'; // connecting | live | offline | stopped
    this.error = null; // why the link is not live, in words
    // While the link is "offline", what keeps the log from being read: 'link' (Claude's
    // machine is not reached), 'answer' (it answered, and not with what a read is
    // answered with), 'own' (a fault of the pane's own code under the reading). The
    // note under the rows and the greeting say each in its own words (states.js `awaySays`).
    this.away = null;
    this.onFault = null; // told of a fault of the pane's own under the reading: e => … (the pane notes it for "/status")
    this.closed = false; // the pane closed: every loop ends
    this.onChange = null; // told when the log brought something: cx => …
    // -- the loop that reads the log (`run`, `stream`)
    this.generation = 0; // the newest loop's number (moved on by `kick` and by `run`): an older one ends when it wakes
    this.phase = null; // where the loop is, in words: for the stats and "/status", not for the code (`at`)
    this.firstRead = false; // the log's start is on its way: megabytes, which `stall` gives their time
    this.phases = []; // [phase, when] as the loop came to each (`at`)
    this.kicks = []; // the loops that were replaced, the last twenty: { at, why, polls } (`kick`)
    this.patience = null; // how long the read of the log's start may take (null: FIRST_READ_MS)
    this.catchUp = null; // how large a piece of the past is asked for (null: nothing ran out of time yet)
    this.misses = 0; // reads of the past that ran out of time, in a row (`missed`, `arrived`)
    this.trip = null; // the quickest answer of the far side so far, ms: what a call costs before its bytes (`timed`)
    this.again = new Map(); // how late a question is asked a second time, where this session learned another delay than the rule's own: by the rule's name (`twice`, `learned`)
    this.behind = false; // the log holds more of the past than was read so far
    this.deadLog = false; // nobody writes the log: no daemon is there
    this.opening = false; // what is read is still the past: nothing of it is news
    this.polls = 0; // reads that were answered
    this.lastPollAt = null; // when a read was last answered, or a loop began or woke (null: no loop yet)
    this.snapshotAt = 0; // when the past was last read: the log's start, a piece of it
    this.heardAt = 0; // when the log last brought something (its start, a piece of it)
    this.arrivals = []; // when pieces of the log arrived: how smooth the stream is
    this.wake = null; // while the conversation sleeps: what ends the sleep (`untilWoken`)
    this.asking = false; // a conversation that sleeps is being asked about (`lookAgain`)
    this.askingLog = false; // …and its reader, whether the log started over (`startedOver`)
    // -- the daemon
    this.starting = null; // a start that is under way (`ensure`): a Flight, asked `as` one of ASKINGS' words
    this.launchedAt = 0; // when a daemon was last started from here (`justLaunched`)
    this.quick = 0; // reads in a row that brought nothing and came back at once (`breathe`)
    this.failures = 0; // tries of the loop that failed in a row, since something of the log was last read (`run`)
    this.met = false; // …and it has been seen since: a read found it holding the slot (`meets`, `unmet`)
    this.frozen = null; // the daemon's process was found stopped: { pid }
    this.stale = false; // the daemon is of an earlier build of the pane, left running (`renew`)
    this.held = null; // …for something that is no turn: which, of HELD's names (`heldBy`), for the pane to say
    this.unwoken = false; // …and its Claude Code does not run: the far side left it so (`ensure`; `send` has it replaced)
    this.renewAt = null; // when the far side is next asked to replace such a daemon
    this.renewEvery = 0; // …and how long that was after the asking before it, ms
    // -- what was typed here
    // The ledger: every message this pane sent, by uuid (`Out`), with those a pane
    // before it left on their way (`found`), those the log gave back to its box
    // (`takeReturned`) and those a log that started over left adrift (`cutLoose`). The
    // last few hundred (`enter`).
    this.sent = new Map();
    this.posts = 0; // how many messages were sent from here (`post`)
    this.settledAt = null; // what the log held when the ledger last read it (`settle`)
    this.keeper = null; // told when the ledger changed: the composer keeps what is not settled beside the draft
  }

  // The messages typed here that the log has not echoed yet, for whoever draws them
  // (main.js): those on their way, and of those that did not go the one that is in no
  // box, until the next send (its red "Not sent" is all there is of it; one whose
  // words a box has again is said there). Never a "!" line.
  get outbox() {
    return [...this.sent.values()].filter(
      m => !m.log && !m.line && (m.answer !== 'none' || (m.box === null && m.turn === this.posts))
    );
  }

  // A new entry of the ledger.
  enter(message) {
    const out = new Out(message);
    this.sent.set(out.uuid, out);
    // (The oldest the log has spoken of goes first: a uuid is sent again within the
    // minute or never. Not one adrift: its words are on this ledger and nowhere else.)
    while (this.sent.size > 400) {
      const held = [...this.sent.values()].filter(m => m.log !== 'adrift');
      const old = held.find(m => m.log) ?? held[0];
      if (!old) break;
      this.sent.delete(old.uuid);
    }
    // And of the messages that are over for this pane (the daemon answered, the log
    // spoke, no box holds the words) the newest LEDGER_CHARS characters: four hundred
    // long pastes stayed for the pane's life (237 MB at 593,000 characters each), and
    // nobody reads the words of such an entry: a send of the same words asks the open
    // ones (`sendsAs`), `outbox` and `unsettled` skip it, and what the log gives back
    // or cuts loose later comes with its words from the log (`takeReturned`, `wholes`;
    // `cutLoose`) and is entered anew. Never one that can still need its own: one on
    // its way or with no answer, one adrift, one in a box.
    let chars = 0;
    for (const m of [...this.sent.values()].reverse()) {
      if (m === out || m.answer !== 'had' || !m.log || m.log === 'adrift' || m.box === true) continue;
      chars += String(m.text ?? '').length;
      if (chars > LEDGER_CHARS) this.sent.delete(m.uuid);
    }
    return out;
  }

  // The ledger changed: what is kept of it beside the draft is written again.
  told() {
    this.keeper?.();
  }

  // What the log says of each message, read after every read of the log (and before
  // anyone asks what came back or arrived). The one writer of `log`. A message that
  // was shown can still be given back (it waited, and a Stop took it); one that was
  // given back stays so.
  // `loose`: the log starts over under the pane, and this is what its end gives back
  // (`cutLoose`: uuid → what the store gave back). Each of those is adrift from here
  // on, whatever the old log's rows say of it, until the new log speaks of it or
  // `ashore` gives it back; the ledger holds it meanwhile, and nothing beside it.
  settle(anyway = false, loose = null) {
    const s = this.state;
    const at = `${s.seq}|${s.rev}|${s.items.length}|${s.queue.length}|${s.returned.length}`;
    if (at === this.settledAt && !anyway && !loose) return;
    this.settledAt = at;
    let moved = false;
    for (const out of this.sent.values()) {
      if (out.log?.back) continue;
      const row = loose ? null : s.byId.get(`user:${out.uuid}`);
      const back = loose ? null : row && notSent(row) ? row : s.returned.find(r => r.uuid === out.uuid);
      const says = loose
        ? loose.has(out.uuid)
          ? 'adrift'
          : out.log
        : back
          ? givenBack(back)
          : row || spoken(s, out.uuid)
            ? 'shown'
            : out.log;
      if (says === out.log) continue;
      out.log = says;
      out.loose = says === 'adrift' ? loose.get(out.uuid) : null;
      moved = true;
      // (Given back, and a box holds its words already (the pane before left them
      // there, or its send got no answer): the row that says "Not sent" above that box
      // goes, as it does where the words land: `inBox`. Read as the past, the log gives
      // nothing back to a box, and nobody else would take the row.)
      if (back && out.box === true) takenBack(s, out.uuid);
    }
    if (moved) this.told();
  }

  // What is kept beside the draft for the pane after this one: a message of the box
  // still on its way (its words are nowhere else), a "!" line still on its way (`line`:
  // the box it was typed in is empty, and typed again it ran a second time under
  // another name), and one whose send got no answer
  // and whose words the box holds again (kept for its name: `drafted`). That one also
  // where the log shows it arrived, for as long as its copy stands in the box: the
  // pane after would have the copy with no name (it stayed there under a message that
  // had started, and a Stop's give-back landed the words a second time).
  // And one that did not go and is kept for ↑ (`up`): the box was typed in since, so its
  // words are in no box; the walk back that has them is this pane's memory, and the
  // pane after had nothing of it while the line had said "kept".
  // And one that is adrift, wherever its words are: no log holds it, and until the new
  // one has spoken this ledger is the only place it is in. (The pane after this one
  // finds it as one that was on its way, or by its name where a box has the words.)
  unsettled() {
    return [...this.sent.values()].filter(
      m =>
        m.log === 'adrift' ||
        (m.box === true
          ? m.answer === 'none' && (!m.log || m.log === 'shown')
          : !m.log && m.box === false && (m.answer === 'waiting' || (m.up && m.answer === 'none')))
    );
  }

  // The messages whose send got no answer, that the log shows arrived all the same,
  // and whose copy this pane's box got back: the copy goes (composer.js `settleUnsent`).
  gotThrough() {
    this.settle();
    return [...this.sent.values()].filter(m => m.answer === 'none' && m.log === 'shown' && m.box === true);
  }

  // A pause. Ended by the pane's clock like every deadline here: a mod has no timer
  // outside a view.
  nap(ms) {
    return this.guard(new Promise(() => {}), ms, 'a pause').catch(() => {});
  }

  // One question for the far side, asked a second time when no answer came after `after`
  // ms, with the first answer taken. A call can vanish (the app drops a mod's calls: a
  // pane's first ones after a save of the mod above all), and while a pane connects
  // nothing else watches for that: waited out to its deadline, a lost `status` cost
  // 11 s, a lost `ensure` 67 s, a lost read of a log's start 39 s.
  // Only for what does no harm asked twice (see each use). `ask(n)`: the n-th asking,
  // under a deadline of its own. One that fails before the second was asked is the
  // answer: a link that is down says so at once, and nothing is asked twice. Of two that
  // fail, the first's reason is given. `what`: the word for the record of the opening.
  // `sure(answer)`: whether an answer is as good as the other's can be. One that is not
  // waits for the other, which is taken where it is: for `wait(took, out)` ms (a moment,
  // unless its caller says how long), by the `took` ms the answer at hand took and the
  // `out` ms the other has been out. Nothing or less: the other is taken only where it
  // is there already.
  // `rule`: the name `after` is kept under where this session learned another delay
  // (`learned`): questions of one kind share it.
  async twice(ask, after, what, sure = () => true, wait = () => OTHER_MS, rule = what) {
    const tries = [];
    const asked = [];
    const again = () => {
      const n = tries.length;
      asked.push(Date.now());
      const over = () => ({ n, took: Date.now() - asked[n] });
      tries.push(
        ask(n).then(
          value => ({ ...over(), value }),
          error => ({ ...over(), error })
        )
      );
    };
    again();
    let got = await Promise.race([tries[0], this.nap(this.again.get(rule) ?? after)]);
    if (!got) {
      this.mark(`${what}: asked again`);
      again();
      tries[0].then(first => this.learned(rule, after, first));
      got = await Promise.race(tries);
      const other = tries[1 - got.n];
      if ('error' in got) {
        const second = await other;
        got = 'value' in second || second.n === 0 ? second : got;
      } else if (!sure(got.value)) {
        const ms = wait(got.took, Date.now() - asked[1 - got.n]);
        const better = await Promise.race([other, ms > 0 ? this.nap(ms) : null]);
        if (better && 'value' in better && sure(better.value)) got = better;
      }
    }
    if ('error' in got) throw got.error;
    return got.value;
  }

  // What became of a first asking that had a second go out beside it, for the next
  // question of its kind. It answered after all: the link is slower than the rule took
  // it for, and the second asking was for nothing. (Over a link where a call takes 4 s
  // every `status`, every `ensure` and every first read went out twice, for as long as
  // the pane lived.) The next is asked a second time only when it is late by half as
  // long again as this answer took: three times the rule's own at the most, so that a
  // call the app dropped is still noticed long before its deadline. It never answered
  // (its deadline ended it): a call was dropped, and the rule's own delay holds again.
  // (One that failed says nothing either way.)
  learned(rule, after, first) {
    if ('value' in first) this.again.set(rule, Math.min(after * 3, first.took * 1.5));
    else if (first.error?.unanswered) this.again.delete(rule);
  }

  // One call to the far side, with the time it took noted where it is the quickest so
  // far (`trip`): what a call costs over this link whatever it carries, by which a read
  // of megabytes is given its time (`readPast`). Only of a call that is one process
  // there and nothing else: counted with the helper's placing before it, a `status` said
  // two seconds for a call of one, and megabytes that were on their way were given up.
  timed(call) {
    const began = Date.now();
    return call.then(value => {
      this.trip = Math.min(this.trip ?? Infinity, Date.now() - began);
      return value;
    });
  }

  // What the slot says of itself (`bridge.py status`: { alive, log, meta, start }). The
  // one way it is asked: a process on Claude's machine each time, under a deadline of
  // its own. `start`: for its word on what a start is given (`startedWith`) it is told
  // what this pane was opened with, as `ensure` is. `cut`: that word is to leave out
  // a "Go back" that no longer holds, for which the far side reads the conversation's
  // file (megabytes: asked only by who reads the cut from the answer, `startedWith`).
  // (Asked again when the answer is late: it only reads the slot's files.)
  async status({ start = false, cut = false } = {}) {
    const args = ['status', this.slot];
    if (start && Object.keys(this.opts).length) args.push('--opts', b64(JSON.stringify(this.opts)));
    if (cut) args.push('--cut');
    // The helper is found first, under a deadline of its own (a call, and megabytes of
    // source where it is not there yet: once in each run of the app), and the ten
    // seconds are the question's alone. They covered both: where a call takes 7 s the
    // first `status` of a run never came ("offline", and the conversation shown at
    // 28 s). (Timed from there too: the call alone. And asked at once where the helper's
    // place is known, which is every time but the first.)
    const question = () => this.guard(this.timed(bridgeJson(this.machine, args, 8000)), 10000, 'status');
    const ask = () =>
      installed.has(key(this.machine))
        ? question()
        : this.guard(bridgePath(this.machine), PLACING_MS, "placing the pane's helper").then(question);
    const status = await this.twice(ask, STATUS_AGAIN_MS, 'status');
    if (status?.alive === false) this.daemonGone();
    return status;
  }

  // What this conversation's Claude Code is started with now, by the far side's word
  // (`status`: bridge.py `started_with`). A daemon that lives says its own options (the
  // model and mode chosen in it, the environment); for a slot that sleeps it is what
  // `ensure` would give the next daemon, by the same rule: the kept options over the
  // pane's props once the slot has a conversation, and no "bypass permissions" that was
  // chosen while a daemon lived. (The pane read the kept options itself, and that mode
  // went to the terminal of a conversation that slept.) The pane's own where the answer
  // has no such word. Throws where the slot could not be asked: nobody guesses under
  // which config a conversation runs.
  async startedWith() {
    if (this.recorded) return this.opts;
    const status = await this.status({ start: true, cut: true });
    const start = status?.start;
    // (The slot's own word of where the conversation is, which this pane may not
    // have read in the log yet: the door asks before anything ends here, commands.js
    // `openInTerminal`. With a daemon or none: one that lives says so where its
    // start was refused beside a terminal's Claude Code, bridge.py `held_by`, and
    // this pane's own word that it asked for that start says "here" until the
    // refusal is read.)
    if (status?.meta?.handed_off === 'terminal' && !this.handedOff) this.wentToTerminal();
    if (!start || typeof start !== 'object') return this.opts;
    // (With what a terminal's Claude Code is given beside it: the daemon's rule in
    // its arguments, or the word that it cannot go along. bridge.py `for_terminal`.)
    const beside = status.terminal;
    return beside && typeof beside === 'object' ? { ...start, ...beside } : start;
  }

  // No daemon is there any more (it ended by itself, its machine restarted, the
  // conversation went to a terminal): none of an earlier build is left to replace.
  // Said where the pane learns it: the slot's own word (`status`), the log read to its
  // end (`sleepUntilWoken`).
  daemonGone() {
    this.stale = false;
    this.held = null;
    this.renewAt = null;
  }

  // Waits until the slot's daemon has ended: a few seconds at most. What `status` said
  // of the slot then, or null when the daemon is still there.
  async untilGone() {
    for (let asked = 0; asked < 8; asked += 1) {
      await this.nap(1000);
      const status = await this.status().catch(() => null);
      if (status?.alive === false) return status;
    }
    return null;
  }

  // Whether the conversation went on in a terminal. One place holds that: the store, which
  // reads it from the log (the daemon's `handed_off` line, until Claude Code is started
  // here again), so every pane of the slot knows it, after a reload of the mod or a
  // restart of the app too. What this session learns before that line is read, or where
  // no daemon was there to write it, goes into the store the same way (`wentToTerminal`);
  // `takeBack` is the one way out.
  get handedOff() {
    return Boolean(this.state.run.handedOff);
  }

  // The conversation went on in a terminal: said to the store in the log's own words, as
  // the pane says a mode it asked for (main.js `choose`). Its callers are the answer to
  // /terminal (`handOff`) and the slot's own word (`status`, where `inTerminal`).
  wentToTerminal() {
    apply(this.state, { k: 'b', t: Date.now(), d: { type: 'handed_off', to: 'terminal' } });
  }

  // /terminal: Claude Code ends here, so that one can go on with the conversation in a
  // terminal (one process per conversation). The daemon answers once it is gone, and notes
  // in its log where the conversation went. A daemon that was gone already notes nothing:
  // the slot is told instead (`handed`; `status` answers it then, for this pane after a
  // reload and for every other pane of the conversation).
  // False while Claude Code still runs here; throws where it could not be asked to end.
  async handOff() {
    const reply = await this.send({ op: 'stop', wait: true, handoff: 'terminal' }, 30000);
    // A daemon of an earlier build only says that it will stop (no `gone`), and ends
    // within seconds: the slot is asked until it has. It noted nothing of a terminal.
    const old = !reply.dead && !reply.recorded && reply.gone === undefined;
    if (old && !(await this.untilGone())) return false;
    const dead = reply.dead || old;
    // (A daemon that was gone already has nothing running; nor has a recorded conversation.)
    if (!dead && !reply.recorded && reply.gone !== true) {
      // Claude Code still runs here, and the daemon goes on ending it: its answer
      // says where the conversation goes once that is in its log (bridge.py `stop`,
      // `put_down`). The pane says so from here on, not a read of the log later: in
      // that moment a second Enter met a conversation that was "here".
      if (reply.handed_off === 'terminal') this.wentToTerminal();
      return false;
    }
    this.wentToTerminal();
    // A daemon in its last moments still holds the slot and writes its state last: the
    // far side waits three seconds for that and then answers `busy`, so that it is
    // asked again. (The answer was not read: nothing in the slot said "terminal", a
    // pane that was loaded again showed the conversation asleep, and a message there
    // started Claude Code beside the terminal's.) No answer at all is asked again as
    // well: it is not the slot's word that it knows.
    for (let asked = 1; dead; asked += 1) {
      const told = await this.far(['handed', this.slot], 10000);
      if ((told.ok && !told.data?.busy) || asked >= HANDED_TRIES) break;
      await this.nap(HANDED_MS);
    }
    return true;
  }

  // The conversation is started here again, from its sleep or from a terminal: the one
  // way. (Who may: `send`, by the table's word for the command (`route`), and the button
  // under a conversation that is not running, `wakeHere`.) The store hears it in a line
  // of the pane's own; the daemon's first lines say the same when they come.
  // `as`: how the start is asked for: 'wake', or 'fresh' (on a new conversation), or
  // 'hold' (with Claude Code left to the command that follows): see `ASKINGS`.
  // Where the asking fails (the link, the helper: no daemon was started as far as the
  // pane knows), a conversation that was in a terminal is in a terminal still: the
  // pane's own word that it is being started here is taken back, unless the log told
  // of a start meanwhile (the asking arrived, its answer was lost). (It stood: "Could
  // not start: ssh: …" over a pane that no longer said "in a terminal", and the way
  // back, which goes by that word, never asked again.)
  async takeBack(as = 'wake') {
    const away = this.handedOff;
    const spawned = this.state.run.spawnedAt ?? null;
    apply(this.state, { k: 'b', t: Date.now(), d: { type: 'taken_back' } });
    let reply;
    try {
      reply = await this.ensure(as);
    } catch (e) {
      if (away && !this.handedOff && (this.state.run.spawnedAt ?? null) === spawned) this.wentToTerminal();
      throw e;
    }
    this.wake?.();
    return reply; // (what the far side said: whether a daemon was started)
  }

  // The button under a conversation that does not run ("Wake", "Restart", "Continue
  // here"): the person's word to have it here again, from a terminal too. A daemon that
  // reads on is asked to start Claude Code: after its end, or beside a terminal's (it
  // says whether that one still runs). With none being read, one is started, and that is
  // all: a daemon that is there after all (another pane woke the conversation) is read
  // on, and not told to start Claude Code again.
  wakeHere() {
    const read = this.link === 'live' && (this.state.run.state === 'exited' || this.handedOff);
    const cmd = { op: 'restart', resume: true, reason: 'wake' };
    if (read) return this.send(cmd, 60000, { takeBack: true });
    // (With nobody to ask, the table's word for the same command: not while the
    // conversation's terminal is still coming up, `route`.)
    const at = { dead: true, handedOff: this.handedOff, coming: coming(this) };
    if (route(cmd, { takeBack: true }, at) === 'again') return Promise.reject(new Error(AGAIN));
    return this.takeBack();
  }

  // A daemon started from here a moment ago: it may not have written its pid, or its
  // first line, yet.
  get justLaunched() {
    return Date.now() - this.launchedAt < 25000;
  }

  // A daemon started from here a moment ago that no read has found yet: what is read
  // then may be the end of the one before (the log it left, its last word in it), and
  // says nothing of this one. Once it has been seen (`meets`) the log is its own, and
  // its end is believed with the read that brings it. (It was not, for all of the 25 s:
  // a pane whose daemon was stopped from outside in that time read on after the last
  // line, waited a read's full twelve seconds on a log nobody wrote, and said "asleep"
  // 11 s late.)
  get unmet() {
    return this.justLaunched && !this.met;
  }

  // A read came back: whether it has seen the daemon that was started from here. One
  // that was asked since the start (`asked`), found a daemon holding the slot, and came
  // to the log's end (`level`) with no last word there. (Asked before the start, it
  // saw the daemon before; and the new one holds the slot a moment before it starts the
  // log over, with the old one's last word still at its end.)
  meets(asked, header, level) {
    if (header.alive === true && level && asked >= this.launchedAt && !this.state.run.daemonEnded)
      this.met = true;
  }

  // Starts the daemon when it is not running. Safe to call again. `as`: how it is asked
  // for, one of ASKINGS' words. 'renew': asked only to put this build's daemon in place
  // of an older one that rests (`renew`): where no daemon lives the far side then
  // starts nothing and says it is gone. 'wake' (and 'fresh', 'hold'): the person asks
  // for Claude Code (`takeBack`). Without it ('open') a daemon of an earlier build
  // whose Claude Code does not run is left as it is (`unwoken`): put in its place, this
  // build's would start Claude Code, and a pane that only opens asked for none.
  // 'fresh': the daemon that is started begins a new conversation, and the slot forgets
  // the one it had (/clear of a conversation that sleeps). The answer says `fresh` when
  // a daemon was started so. 'hold': the daemon that is started starts no Claude Code
  // by itself (bridge.py `held`): the command that is sent to it next does.
  // A start that is under way is this asking's too where it was asked for as much. One
  // that was asked for less (the loop's plain asking, the clock's `replace`) leaves an
  // older daemon whose Claude Code does not run as it is, or starts nothing where no
  // daemon lives: its answer was the answer to a Wake that came meanwhile, and the
  // person's word was lost. Such an asking waits for the one under way, and asks for
  // itself where that one started nothing. (Where it started a daemon, that is the
  // answer, whatever this asking wanted: a daemon just started is not asked about
  // again, see `justLaunched`; it runs Claude Code, and a command for a new
  // conversation is sent on to it, `done`.)
  ensure(as = 'open') {
    const under = this.starting;
    if (under) {
      if (covers(under.as, as)) return under.promise;
      // (Over, it has left its place: what stands there then is asked the same way.)
      const again = () => this.ensure(as);
      return under.promise.then(reply => (reply?.start ? reply : again()), again);
    }
    const args = ['ensure', this.slot];
    if (this.cwd) args.push('--cwd', this.cwd);
    if (Object.keys(this.opts).length)
      args.push('--opts', b64(JSON.stringify(this.opts)));
    if (this.resume) args.push('--resume', this.resume);
    args.push(...ASKINGS[as].tells);
    args.push('--within', String(ENSURE_MS / 1000));
    const start = (async () => {
      // Asked again when the answer is late, and started once, from the answer taken.
      // The question itself starts no daemon (it answers how to: `launch`), and a
      // daemon holds its slot from its first moment, so a second asking beside the
      // first does no harm there. What it finds may be of a moment, though: asked
      // while the first has a daemon of an older build end, it meets that daemon as
      // it goes and answers "nothing started" a tenth of a second before the first
      // says how to start the next. So an answer that starts nothing and is not a
      // daemon of this build's own word waits a moment for the other (`sure`).
      const ask = () =>
        this.twice(
          () => this.guard(bridgeJson(this.machine, args, ENSURE_CALL_MS), ENSURE_CALL_MS + 6000, 'starting the conversation'),
          ENSURE_AGAIN_MS,
          'ensure',
          said => Boolean(said?.start || said?.error) || said?.stale === false
        );
      let reply = await ask();
      // A daemon that takes long to end still holds the slot, and the far side starts
      // nothing beside it (`ending`: it waited for that end itself, twenty seconds of
      // what this asking gave it).
      // That is not "nothing to start": taken so, the pane read on in a log that was
      // about to end, and the conversation slept until the next message. Asked again
      // after a moment, a few times; then the pane says how things stand, and whoever
      // asked (the loop, a message) tries again.
      for (let asked = 1; reply.ending && asked < ENDING_TRIES; asked += 1) {
        await this.nap(ENDING_MS);
        reply = await ask();
      }
      if (reply.ending) throw new Error(STILL_ENDING);
      if (reply.error) throw new Error(reply.error);
      if (reply.start) {
        await this.launch(reply);
        this.launchedAt = Date.now();
        this.met = false;
        reply.fresh = as === 'fresh';
      }
      // The daemon's process is stopped (kill -STOP, a debugger): it holds the slot, its
      // log can be read, and it takes nothing until it is continued. The pane says so
      // until something comes from it again (`thawed`, a new line of the log).
      this.frozen = reply.frozen ? { pid: reply.meta?.pid ?? null } : null;
      // A daemon of an earlier build of the pane that the far side left running (it was
      // at work, or holds something that would end with it) knows only what that build
      // knew: Send now, asked of it, would stop the turn. `renew` asks again at rest.
      // An answer that says nothing of the build leaves all that as it was: the daemon
      // gave no answer in time (`silent`), its process is stopped (`frozen`), one is
      // starting (`starting`). Read as "this build's", such an answer over an older
      // daemon that holds a job took the clock's asking away until the next connect
      // (`renew` asks only of a `stale` one), offered Send now against that daemon, and
      // had the line over the box said a second time at the next answer that named
      // the job.
      if (reply.start || typeof reply.stale === 'boolean') {
        this.stale = Boolean(reply.stale) && !reply.start;
        this.held = this.stale ? heldBy(reply.holds) : null;
        this.unwoken = this.stale && Boolean(reply.asleep);
      }
      if (this.stale) this.renewAt ??= Date.now() + RENEW_MS;
      if (reply.gone) this.daemonGone();
      this.resume = null;
      return reply;
    })();
    return new Flight(this, 'starting', as, start).promise;
  }

  // The daemon of an earlier build stays while it holds something. Once the conversation
  // rests the far side is asked again: it replaces the daemon then, and the conversation
  // is read back (the log goes on). Each time the daemon stays the next asking is a
  // minute later, up to a quarter of an hour. Not while it is known to stay for
  // something that is no turn (`held`): then once a minute, for as long as that lives.
  // What holds it ends by itself with no word to the pane (a "!" job, Claude's work in
  // the background, a loop's last round), and until the next asking the daemon stayed
  // on the older build and Send now's line named a command that was over: up to a
  // quarter of an hour. (One short process of the helper's a minute for each such pane.)
  // Only of a daemon that lives and is read here: asked about one that ended by itself
  // meanwhile, the far side finds none and answers a start, and a conversation that
  // sleeps would be started unasked (one that went to a terminal, beside the terminal's
  // own Claude Code). Nor over a link that is lost.
  // A turn or a card that waits stops the asking only where nothing else is known to
  // hold the daemon: there the answer is known ("it stays"), and the turn's end asks.
  // While `held` the asking goes on through a turn: what the pane knows may be of a
  // daemon that is gone. Another pane's asking replaced it once the job was over, the
  // answer here said nothing of the build (`starting`, `silent`, `frozen`: they leave
  // `stale` and `held` as they were), and a turn began on the new daemon: asked nothing,
  // the pane withheld Send now through that whole turn, under a line that named a job
  // long over. And a job that ends within a turn is learned of there (`held` goes, the
  // line names the turn, and the asking stops until the turn's end). The far side
  // replaces nothing under a turn and tells the daemon nothing but `status`
  // (bridge.py `cmd_ensure`: test_d22.py holds it): the turn pays one short call a
  // minute, as a held pane at rest does.
  async renew() {
    if (!this.stale || this.closed || this.recorded || this.starting) return;
    if (this.link !== 'live' || this.handedOff) return;
    if (!this.held && (isBusy(this.state) || this.state.asks.length)) return;
    const now = Date.now();
    if (now < (this.renewAt ?? 0)) return;
    this.renewEvery = this.held ? RENEW_MS : Math.min(this.renewEvery + RENEW_MS, 15 * RENEW_MS);
    this.renewAt = now + this.renewEvery;
    const reply = await this.ensure('renew').catch(() => null);
    if (!reply?.start) return;
    this.renewEvery = 0;
    this.renewAt = null;
    this.wake?.();
  }

  // Whether the daemon that was found stopped answers again, or is gone: asked of the
  // daemon itself, which starts nothing.
  async thawed() {
    const reply = await this.send({ op: 'status' }, 4000).catch(() => null);
    if (!reply?.ok && !reply?.dead) return false;
    this.frozen = null;
    return true;
  }

  // A conversation that was put to sleep (nobody looked for a while, or it went on in a
  // terminal) stays asleep when its pane opens: the log is shown as it was left, and the
  // first message wakes it. Anything else is started.
  // `status`: what the slot said, asked at every connect (after a lost link too, each
  // morning): a pane never starts Claude Code by itself for a conversation that has no
  // process, however its daemon ended. (An answer that does not come is not a "no": the
  // loop tries again.)
  sleeps(status) {
    const own = Boolean(status.meta?.session_id);
    // The conversation a pane was made to resume (its `resume` prop) is for a slot that
    // has none yet. The prop is there again at every app start and every save of the
    // mod: by then the slot has its own (that one, or what /clear or /resume made of
    // it), which may sleep or be in a terminal, and is not to be started or replaced.
    if (own) this.resume = null;
    // (In a terminal: asleep here even when its log is gone, tidied after ten days.)
    if (inTerminal(status)) return true;
    if (this.resume) return false;
    return status.alive === false && status.log !== false && own;
  }

  // Starts the daemon as an hc terminal on its machine: herdr-core keeps a terminal alive
  // across ssh drops and app restarts, and ends what a plain remote exec leaves behind.
  // The terminal has no Herdr labels, so no screen shows it; `hc read mc-<slot>` does.
  async launch(reply) {
    const base = ['run', '--bg', '--json', '--no-parent', '--rm', '--name', reply.name];
    if (this.machine) base.push('--on', this.machine);
    if (reply.cwd) base.push('--cwd', reply.cwd);
    const args = [...base, '--', ...reply.start.argv];
    const address = this.machine ? `${this.machine}/${reply.name}` : reply.name;
    const began = Date.now();
    // (Each asking ends when the first would have: a start that fails says so as soon.)
    const run = () => this.guard(hc(args), Math.max(1000, 40000 - (Date.now() - began)), 'hc run');
    // A call the app dropped never answers, and this one was waited out for 40 s (the
    // third call of a pane after a save of the mod, where the daemon is replaced: after
    // every install). It is not asked a second time as it is: two would meet at the
    // one name, and the one that lost it ends the other's terminal (below), by then
    // with a message in its daemon. The second asking first looks whether the first
    // arrived: a daemon holds the slot, or herdr-core has a terminal of that name that
    // runs. Only where neither is there it runs, and a late first one then finds the
    // name taken: of the two answers the one that started is taken (`sure`), the
    // other is dropped, and nothing is ended for it.
    const again = async () => {
      const status = await this.status().catch(() => null);
      if (status?.alive) return STARTED;
      const there = await this.guard(hc(['get', '--json', address]), 10000, 'hc get').catch(
        () => null
      );
      return there?.code === 0 && stillRuns(there.stdout) ? STARTED : run();
    };
    let result = await this.twice(
      n => (n ? again() : run()),
      HC_AGAIN_MS,
      'hc run',
      said => said.code === 0
    );
    if (nameTaken(result)) {
      // The name is taken. By a daemon that lives (another call started it a moment
      // ago): it is left alone, and that is a start. Not one that says it is ending
      // (`stopping`, in the slot's state): it holds the slot for its last moments, and
      // taken for a start it left the pane with a conversation asleep. Its end is
      // waited for. (A daemon in its first moment stands over what the one before
      // left, "stopping" too, until it has written its own state: a start, by then.)
      // The slot's own answer, or none of this: a `status` that fails throws from here.
      // (It was read as "no daemon lives": the terminal was ended and another started.
      // Where the far side could not answer in time and another start had put a daemon
      // under the name a moment before, that daemon went with the person's message in
      // its first turn.) The start fails with the reason, and whoever asked for it
      // tries again: the loop by itself, a message at the person's word.
      // "No daemon holds the slot" is of a moment too: a daemon holds it only once
      // python has started and the helper is read, checked and compiled (a tenth of a
      // second, seconds on a slow machine), and this question takes half as long. The
      // name was taken by another start of this conversation a moment ago (two panes
      // of a slot after an install, a second flight of one pane), the terminal was
      // ended with its daemon starting inside, and another was started: with the other
      // pane's message waiting for that daemon's socket, a turn cut. (And herdr-core
      // removes a terminal a moment after its daemon ended.) So that answer is asked
      // again too, for a few seconds: a daemon that starts holds the slot by then.
      // Those seconds are for a terminal whose command runs. At the first "no daemon"
      // herdr-core is asked what is under the name (as `again` asks): a terminal whose
      // command has ended holds no daemon that starts, and is ended at once; where no
      // terminal has the name any more (herdr-core removed it meanwhile) there is nothing
      // to end, and nothing is: an `hc kill` by the name would meet whatever another
      // start put under it since. (Five askings of the slot and four pauses for either:
      // most of a minute where a call takes seconds.) Asked once: one that runs is
      // waited for as before, and costs this one call more.
      let ending = 0;
      let unheld = 0;
      let under = 'runs';
      for (let status = await this.status(); ; status = await this.status()) {
        if (status.alive && status.meta?.stopping) {
          if ((ending += 1) > STOPPING_TRIES) throw new Error(STILL_ENDING);
        } else if (status.alive === false) {
          if (!unheld)
            under = terminalIs(
              await this.guard(hc(['get', '--json', address]), 10000, 'hc get').catch(() => null)
            );
          if (under !== 'runs' || (unheld += 1) > UNHELD_TRIES) break;
        } else return;
        await this.nap(1000);
      }
      // By a terminal with a dead daemon inside, as the slot still says: it goes first.
      if (under !== 'gone') {
        await this.guard(hc(['kill', '--json', address]), 20000, 'hc kill').catch(() => null);
        await this.guard(hc(['rm', '--json', address]), 20000, 'hc rm').catch(() => null);
      }
      result = await this.guard(hc(args), 40000, 'hc run');
      // The name no terminal had is taken once more: another start of the slot put its
      // terminal there in between (the other pane, after an install). That is a
      // terminal whose command runs: its daemon is waited for as above, and one that
      // holds the slot is a start. (This run failing was the start failing: "Not sent:
      // could not start the conversation's terminal", with a daemon standing.)
      for (let asked = 0; under === 'gone' && nameTaken(result); asked += 1) {
        const status = await this.status();
        if (status.alive && !status.meta?.stopping) return;
        if (asked >= UNHELD_TRIES) break;
        await this.nap(1000);
      }
    }
    if (result.code !== 0) {
      const said = (result.stderr || result.stdout).trim();
      let message = said.split('\n').pop();
      try {
        message = JSON.parse(said).error?.message ?? message;
      } catch {
        // Plain text.
      }
      throw new Error(`could not start the conversation's terminal: ${message}`);
    }
  }

  // Where the loop is: in words (`phase`, for the stats and "/status"), and beside them
  // the one thing of it the code goes by, whether the log's start is being read
  // (`firstRead`: `stall` gives that read its time). Said together wherever the loop
  // moves on, so that the two never differ. Said by the newest loop only: one that was
  // replaced looks at its number after every wait, before it says or writes anything
  // (a word of it here would end the time a newer loop's read of the log's start has).
  at(phase, firstRead = false) {
    if (phase !== this.phase) this.mark(phase);
    this.phase = phase;
    this.firstRead = firstRead;
  }

  // A word in the pane's record of how it opened, with its time: the first forty. Each
  // phase the loop came to (`at`), and what is no place of the loop's: a question that
  // was asked a second time (`twice`).
  mark(what) {
    if (this.phases.length < 40) this.phases.push([what, Date.now()]);
  }

  // A read of the past ran out of time, which a link that dropped does not. Once, that
  // may have been a call that vanished: the next asks for as much. From the second in a
  // row the link is taken for a slow one, and the next asks for half.
  missed() {
    this.misses += 1;
    if (this.misses > 1) this.catchUp = Math.max(CATCH_UP_LEAST, (this.catchUp ?? CATCH_UP) / 2);
  }

  // A read of the past arrived, `took` ms after it was asked for, of the `given` it had.
  // With time to spare for twice as much, a step of what misses took is given back: the
  // next piece is twice as large, the next first read has half the patience. (They were
  // never given back: one lost call, and a log came in halves from then on.)
  arrived(took, given) {
    this.misses = 0;
    if (took * 4 > given) return;
    if (this.catchUp !== null) this.catchUp = this.catchUp * 2 >= CATCH_UP ? null : this.catchUp * 2;
    if (this.patience !== null) this.patience = this.patience / 2 <= FIRST_READ_MS ? null : this.patience / 2;
  }

  // One read of the log's past, megabytes in one answer: the log's start, or a piece of a
  // log that holds more than one answer does. Asked a second time beside the first when
  // that is late (`twice`: a read changes nothing there, and one that the app dropped was
  // waited out to its deadline with nothing else on its way). The first stays out; the
  // second asks for the smallest piece: over a link that is only slow it must not take
  // half of what the megabytes of the first have (the rest of the log follows in
  // pieces). Both end when the first would have: `given` ms after it was asked the far
  // side is out of time, and `over` ms later the wait here ends.
  // Which of the two is taken: the first, whenever it comes first. The second's small
  // piece at once where it is all there is (the log holds no more behind it), and
  // otherwise once the first is later than a link that carried the small piece as it
  // did would carry the megabytes of the first (`untilFirst`). Taken at once, as it
  // was (after a second), the megabytes of a first that was only slow were thrown away
  // seconds before they arrived, and asked for again, piece after piece: 3.87 MB at 3 s
  // a megabyte took 29.8 s and 8.56 MB on the wire, where one asking takes 11.6 s.
  // (Not asked a second time by a loop that was replaced meanwhile: what is read from
  // here on is the newer loop's to ask for.)
  // `asks(n, left)`: what the n-th asking tells the reader (`tail`), with the first's
  // `max`; `left`: what is left of the time.
  // Answers { header, body, again, took }. `again`: it came by its second asking: the
  // first was lost, or the link is too slow for a piece that large. A miss, as a read
  // that ran out of time is (which a link that dropped does not), and both are said here
  // (`missed`): once changes nothing, the second in a row halves the piece. What a read
  // that came by its first asking gives back is its caller's to say (`arrived`: the
  // log's start is measured by its patience, a piece by the time before it is asked for
  // twice).
  async readPast(mine, { what, from, given, over, asks }) {
    const began = Date.now();
    let most = CATCH_UP; // what the first asking asked for
    const read = n => {
      if (n && (this.closed || mine !== this.generation))
        return Promise.reject(new Error('the loop was replaced'));
      const left = Math.max(1000, given - (Date.now() - began));
      const said = asks(n, left);
      if (!n) most = said.max ?? CATCH_UP;
      return this.guard(
        this.timed(tail(this.machine, this.slot, from, { ...said, max: n ? CATCH_UP_LEAST : said.max })),
        left + over,
        'reading the log'
      ).then(result => ({ ...result, again: n > 0 }));
    };
    // How long the second's small piece waits for the first: until the first has been
    // out for as long as its bytes can take. The small piece took `took`: a call (the
    // quickest answer so far says what one costs, `trip`) and its bytes, and the first
    // has that many times the bytes at the most; half as much again, for a link the two
    // did not share (where they did, the small piece was slowed by the first for all of
    // its way, and says twice the time by itself). Counted from when the first was
    // asked, not from now: one that the app dropped while the link is quick is overdue
    // by the time the second answers, and is not waited for at all.
    const untilFirst = (took, out) => {
      const call = Math.min(this.trip ?? 0, took);
      return call + (took - call) * (most / CATCH_UP_LEAST) * 1.5 - out;
    };
    // (How late a read is asked for twice is learned for the log's start and its later
    // pieces together: megabytes, either way.)
    const got = await this.twice(
      read,
      READ_AGAIN_MS,
      what,
      said => !said.again || !said.header.more,
      untilFirst,
      'read'
    ).catch(e => {
      if (mine === this.generation && Date.now() - began >= given) this.missed();
      throw e;
    });
    if (mine === this.generation && got.again) this.missed();
    return { ...got, took: Date.now() - began };
  }

  // The loop: lives in one cx.spawn task for as long as the pane does. It brings the daemon
  // up, takes a snapshot of the log, then streams what is added.
  async run(cx) {
    // Only the newest loop of a session goes on: one that was replaced (`kick` says when,
    // and so does a newer loop's start) ends the next time it wakes.
    const mine = (this.generation += 1);
    this.lastPollAt = Date.now();
    // (A start the loop before this one began stays in its place: this loop waits for
    // it, `ensure`. One whose calls the app dropped was given up where that was learned:
    // `kick`.)
    // (How many tries in a row failed: the pause before the next grows with it. Over
    // once something of the log was read: `stream` says so. It was over as soon as the
    // slot had answered: a reader whose every answer was none, with a slot that
    // answered, was asked again each second for as long as that lasted, with a
    // `status` and an `ensure` before each.)
    this.failures = 0;
    // What the slot said of itself when the loop last connected (`status`), for as long
    // as the reading it began goes on: its word that the conversation is in a terminal
    // is for when the log has been read to its end (`sleepUntilWoken`).
    let slot = null;
    for (;;) {
      if (this.closed || mine !== this.generation) return;
      try {
        if (this.link !== 'live') {
          this.at('ensure');
          // A daemon started from here a moment ago (by a message, the Wake button) may
          // not have written its pid yet: asked now, the far side would start a second
          // one, and the first, with the message in it, would be killed for its name.
          slot = this.justLaunched ? null : await this.status({ start: true });
          // (Replaced while it asked: starting the daemon is the newer loop's, by what
          // the slot says then.)
          if (mine !== this.generation) return;
          if (slot && !this.sleeps(slot)) await this.ensure();
          if (mine !== this.generation) return;
          this.link = 'live';
          this.error = null;
          this.away = null;
          cx.notify();
        }
        if (this.offset === 0) {
          // A daemon that was just started may not have written its first line yet.
          const fresh = this.justLaunched;
          this.at('snapshot', true);
          // The log's start comes in one answer of up to 4 MB. Over a slow link that takes
          // as long as it takes: a try that ran out of time is given twice as long at the
          // next, and from the second in a row asks for half as much (the rest is read
          // on in pieces of that size, see `stream`), so the log opens in the end.
          // (Asked a second time beside the first when that is late: `readPast`.)
          const patience = this.patience ?? FIRST_READ_MS;
          const began = Date.now();
          const first = await this.readPast(mine, {
            what: 'snapshot',
            from: 0,
            given: patience,
            over: 8000,
            // (No `max` said: a whole answer.)
            asks: (_n, left) => ({ wait: fresh ? 3 : 0, max: this.catchUp, timeout: left }),
          }).catch(e => {
            if (mine === this.generation && Date.now() - began >= patience)
              this.patience = Math.min(FIRST_READ_MOST_MS, patience * 2);
            throw e;
          });
          if (this.closed || mine !== this.generation) return;
          if (!inLog(first.header)) throw unshaped(NO_PLACE);
          this.failures = 0;
          // (One that came by its second asking brought the smallest piece: that says
          // nothing of how the link carries megabytes, and gave back what misses took.)
          if (!first.again) this.arrived(first.took, patience);
          this.lastPollAt = Date.now();
          this.snapshotAt = Date.now();
          this.heardAt = Date.now();
          // (A pane that read along and whose log starts over under it: `cutLoose`.)
          const given = this.opening ? this.state.returned.splice(0) : this.cutLoose();
          // (All but the mode the pane said the next start is given: store.js `startOver`.)
          startOver(this.state);
          if (first.body) applyLines(this.state, first.body);
          // Messages a Stop gave back in the past were given back then: not again now
          // (`asPast`). (What the log before this one gave back to a pane that read
          // along, and no box has taken yet, is still the box's.)
          this.state.returned.unshift(...given);
          this.asPast(given);
          this.offset = first.header.o ?? 0;
          this.gen = first.header.g ?? null;
          // The log holds more than one answer does: `stream` reads on, in large pieces.
          this.behind = Boolean(first.header.more);
          this.meets(began, first.header, !this.behind);
          const unmet = this.unmet;
          // Nobody writes this log. (A daemon just started has not taken its lock yet.)
          this.deadLog = first.header.alive === false && !unmet;
          // Until the pane is level with a daemon that lives, what it reads is the past.
          this.opening = this.behind || this.deadLog;
          this.ashore();
          this.settle();
          this.onChange?.(cx);
          cx.notify();
          if ((this.deadLog || this.left(unmet)) && !this.behind) {
            await this.sleepUntilWoken(cx, slot);
            continue;
          }
          // A log that holds nothing yet is read again: with a pause where such reads
          // come back at once (`breathe`: one that is not for a daemon just started
          // waits for nothing on the far side, and went round again at once, with no
          // pause, for as long as the log stayed empty).
          if (this.offset === 0) {
            await this.breathe(cx, began);
            continue;
          }
          this.quick = 0;
        }
        this.at('stream');
        await this.stream(cx, mine, slot);
        // (It slept and was woken, or the log started over: a daemon is there, and what
        // the slot said before is the past.)
        slot = null;
        if (mine !== this.generation) return;
        this.at('stream ended');
      } catch (e) {
        if (this.closed || mine !== this.generation) return;
        this.failures += 1;
        this.at(`failed: ${e?.message ?? e}`);
        this.link = 'offline';
        // A fault of the pane's own while it read is not the link's, whose words are its
        // own: it is said as such (no line of the log is at fault here: one that cannot
        // be read has a row of its own, store.js `apply`), never by its JS message: that
        // is in the phase above, which the status sheet shows beside the link, and the
        // pane notes it for the sheet's list of faults. That the loop tries again is
        // said by whoever draws this (states.js `awaySays`), once.
        const own = e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError;
        this.away = own ? 'own' : e?.unshaped ? 'answer' : 'link';
        this.error = own ? OWN_FAULT : String(e?.message ?? e);
        if (own) this.onFault?.(e);
        cx.notify();
        await sleep(cx, Math.min(15000, 500 * 2 ** Math.min(this.failures, 5)));
      }
    }
  }

  // Streams the log from this.offset. Several tails wait on the far machine at once and
  // take turns there (see tail.py): each new piece of output leaves with a request that is
  // already waiting, so it arrives one network trip later instead of two plus a start-up.
  // Returns when the daemon is gone or the log started over; throws when a call fails.
  // `slot`: what the slot said when the loop connected, for `sleepUntilWoken`.
  async stream(cx, mine, slot = null) {
    const client = newUuid().replace(/-/g, '').slice(0, 16);
    const inflight = new Map();
    const ready = new Map();
    let serial = 0;
    const launch = () => {
      const id = (serial += 1);
      const from = this.offset;
      const asked = Date.now();
      // What a read tells the reader. (A log nobody writes has nothing to wait for.)
      const news = { wait: this.deadLog ? 0 : POLL_S, client, gen: this.gen };
      const read = this.behind
        ? // A piece of the past, as large as the link carried so far (`readPast`). Its
          // second asking waits for nothing, and asks plainly: by the first's client the
          // reader would go on from where the first got to, when that one ran and only
          // its answer was lost.
          this.readPast(mine, {
            what: 'piece',
            from,
            given: (POLL_S + 30) * 1000,
            over: 4000,
            asks: n => ({
              ...(n ? { wait: 0, gen: this.gen } : news),
              max: this.catchUp ?? CATCH_UP,
              past: true,
            }),
          }).then(got => {
            // (A piece that brought bytes: how long the link took for it. With time to
            // spare for twice as much before a second asking would go out.)
            if (mine === this.generation && !got.again && got.header.o > got.header.from)
              this.arrived(got.took, READ_AGAIN_MS);
            return got;
          })
        : this.guard(tail(this.machine, this.slot, from, news), (POLL_S + 34) * 1000, 'reading the log');
      inflight.set(
        id,
        read.then(
          result => ({ id, asked, ...result }),
          error => ({ id, error })
        )
      );
    };
    for (;;) {
      if (this.closed || mine !== this.generation) return;
      // (Readers that take turns on a log nobody writes would only answer "not my turn";
      // and of the past one piece is on its way at a time: megabytes each.)
      // Several only while the log brings something: each reader is a process started on
      // Claude's machine every POLL_S seconds, and a card that waits or a command that
      // runs for minutes without a word has nothing to hand five of them (25 starts a
      // minute). The one that stays brings the next piece at once, and five follow it.
      const flowing = Date.now() - this.heardAt < FLOWING_MS;
      const want =
        isBusy(this.state) && flowing && !this.deadLog && !this.behind ? BUSY_POLLS : 1;
      while (inflight.size < want) launch();
      this.at(`stream: ${inflight.size} waiting`);
      const done = await Promise.race(inflight.values());
      if (mine !== this.generation) return;
      this.at('stream: applying');
      inflight.delete(done.id);
      if (this.closed) return;
      this.lastPollAt = Date.now();
      if (done.error) throw done.error;
      const header = done.header;
      this.polls += 1;
      if (header.rewound) {
        this.offset = 0;
        return;
      }
      if (header.from === null || header.from === undefined) {
        // (Its turn never came. The reader waited for it; one that says so at once,
        // again and again, is slowed: `breathe`.)
        await this.breathe(cx, done.asked);
        continue;
      }
      if (!inLog(header, true)) throw unshaped(NO_PLACE);
      this.failures = 0; // (a read that was taken: see `run`)
      if (header.o > header.from)
        ready.set(header.from, { to: header.o, body: done.body, more: Boolean(header.more) });
      else if (!header.more && !ready.size) this.behind = false;
      const ended = this.state.run.daemonEnded; // before the lines of this read
      const had = [...this.state.returned]; // …and what was given back before them (`asPast`)
      let took = 0;
      while (ready.has(this.offset)) {
        const chunk = ready.get(this.offset);
        ready.delete(this.offset);
        took += applyLines(this.state, chunk.body);
        this.offset = chunk.to;
        this.behind = chunk.more;
      }
      for (const from of [...ready.keys()]) if (from < this.offset) ready.delete(from);
      this.meets(done.asked, header, !this.behind && !ready.size);
      const fresh = this.unmet;
      this.deadLog = header.alive === false && !fresh;
      if (this.opening) {
        // Still the past: what was given back to the box or rung for then is not now
        // (`asPast`).
        if (took) {
          this.asPast(had);
          this.snapshotAt = Date.now();
        }
        this.opening = this.behind || this.deadLog;
      }
      if (took) {
        this.frozen = null; // (it writes: it runs)
        this.heardAt = Date.now();
        this.arrivals.push(Date.now());
        if (this.arrivals.length > 400) this.arrivals.splice(0, 200);
        this.ashore();
        this.settle();
        this.onChange?.(cx);
        cx.notify();
      }
      if ((this.deadLog && header.o === header.from && !ready.size) || (!ended && this.left(fresh))) {
        await this.sleepUntilWoken(cx, slot);
        return;
      }
      // The piece came by its second asking (a miss: `readPast`). What is read next is
      // read by a new client: the lost one may have moved this one's place on.
      if (done.again) return;
      // (News, or nothing after the reader's wait: the next read at once. Nothing, said
      // at once, again and again: slowed.)
      if (took) this.quick = 0;
      else if (header.o === header.from) await this.breathe(cx, done.asked);
    }
  }

  // A read brought nothing (an empty log, "not your turn", no news). The reader waits
  // on the far side before it says so (seconds: for news, for its turn, for a daemon
  // just started), and the next read then goes out at once, as ever. One that says
  // "nothing" at once is asked again at once QUICK times in a row; from then on each
  // such read is followed by the next no sooner than EMPTY_MS after it was asked for,
  // until a read brings something or waited. Every round of the loop is held to that:
  // the loop had no pause of its own, and a reader that did not wait (the first read
  // of a log that is not a new daemon's is asked not to) was asked again without end,
  // a process on Claude's machine each time. `asked`: when the read was asked for.
  async breathe(cx, asked) {
    const took = Date.now() - asked;
    if (took >= EMPTY_MS) {
      this.quick = 0;
      return;
    }
    this.quick += 1;
    if (this.quick > QUICK) await sleep(cx, EMPTY_MS - took);
  }

  // What was just read is the past (`opening`: a log's start, a piece of a long one, the
  // end of one nobody writes): what it gave back was given back then, to the box of
  // that time, and is not given again now. The one place that says so, for the three
  // that read the past (`run`, `stream`, `sleepUntilWoken`). `had`: what stood in
  // `returned` before the read, which stays: it was this pane's then.
  // Not the past, whenever it is read:
  //   - a message this session itself sent, of which its ledger has no word yet that
  //     it came back: it was sent into what is being read (it woke a conversation that
  //     slept here, and Claude Code died at its start; a Stop took it while a long log
  //     still opened). The row said "Not sent", the box stayed empty, and no line said
  //     anything. Not one the ledger says came back: a log read again from its start
  //     under a pane that lives says what it gave back once more (`senders` lasts as
  //     long as the pane), and the box took that one then;
  //   - one the ledger holds adrift (`cutLoose`), whoever sent it: the new log gives
  //     it back by its own word, and `ashore` leaves what the log speaks of.
  asPast(had) {
    const mine = r => {
      const out = r.uuid ? this.sent.get(r.uuid) : null;
      return Boolean(out) && (out.log === 'adrift' || (senders.get(r.uuid) === this && !out.log?.back));
    };
    this.state.returned = this.state.returned.filter(r => had.includes(r) || mine(r));
  }

  // The log starts over under a pane that read along (the reader answers `rewound`: a
  // new daemon's log in place of one that was killed or replaced, the same daemon's at
  // rest), and what is read next is the new one from its start. What the old log still
  // held of the person's is in no log from here on: a message that waited behind a
  // turn, one still being sent. No word of the old daemon's end was read (that gives
  // them back: store.js `gone`), so the store is told as for a daemon found dead
  // (`sleepUntilWoken`) and what it gives back is adrift on the ledger (`settle`), each
  // with the conversation it was sent in (`of`) and its place among them (`nth`), until
  // the new log has said what it holds (`ashore`). (They went with the rows: the words
  // were nowhere but ↑, and the ledger went on saying the message arrived.) One this
  // pane did not send is on its ledger from here on, as in `takeReturned`: it is this
  // pane's to keep too. The ledger is the only holder, and the keeper is told (`settle`):
  // held in a list beside it, the file beside the draft never had the words, and a save
  // of the mod or a quit of the app before the new log had spoken lost them.
  // Answers what is given back at once: what the old log had given back by its own
  // word and no box took yet, and what the ledger does not take (given back under that
  // name before).
  cutLoose() {
    const s = this.state;
    const given = new Set(s.returned);
    const of = s.session.id;
    apply(s, { k: 'b', t: Date.now(), d: { type: 'bridge_exit' } });
    const back = s.returned.splice(0);
    const loose = new Map();
    for (const r of back) {
      if (given.has(r) || !r.uuid) continue;
      // (With its words as they were sent, where they are still known here: the log's
      // copy of a long message is cut, and the file beside the draft is written from this.)
      if (!this.sent.has(r.uuid))
        this.enter({
          uuid: r.uuid,
          text: wholes.get(r.uuid) ?? r.text,
          images: (r.images ?? []).map(img => img.path),
          files: r.files,
          answer: 'had',
        });
      loose.set(r.uuid, { ...r, of, nth: loose.size });
    }
    if (loose.size) this.settle(true, loose);
    return back.filter(r => !loose.has(r.uuid) || this.sent.get(r.uuid)?.log !== 'adrift');
  }

  // What a log that started over left adrift (`cutLoose`), looked at after each read
  // of the new log: true when something went back to the box. One the new log speaks
  // of is that log's from here on: the conversation's file has it (Claude Code took
  // it: in the box as well it would be sent a second time), or it was sent again. The
  // rest waits until the new log has read its conversation back (store.js
  // `readBack`): given back at the log's first line, a message the file has stood in
  // the box and in the conversation. `last`: no log will say more (the pane goes to
  // sleep on it).
  // "May have run" is the store's word where nobody saw the old Claude Code end, and
  // stays only where the new log could not show the message had it run: it reads back
  // another conversation, or not all of this one, or nothing.
  // (Writes nothing on the ledger: `settle`, called next, reads what the log says now,
  // of one the new log speaks of and of one given back here alike.)
  ashore(last = false) {
    const adrift = [...this.sent.values()].filter(m => m.log === 'adrift');
    if (!adrift.length) return false;
    const s = this.state;
    const read = this.behind ? null : readBack(s);
    if (!read && !last) return false;
    // (In the order the old log's end gave them back: the order typed.)
    for (const out of adrift.sort((a, b) => a.loose.nth - b.loose.nth)) {
      if (spoken(s, out.uuid)) continue;
      const { of, nth, ...m } = out.loose;
      // (`anew`: given back by no word of the log's: the box says why they are there.)
      s.returned.push({ ...m, maybeRan: m.maybeRan && !(read?.whole && read.id === of), anew: true });
    }
    // (Given back by no line of the log: what the ledger last read of it (`settle`'s
    // key, the log's counts) may read the same, one give-back taken and one pushed
    // here. It stayed adrift on the ledger with its words in the box, and the log
    // after this one gave it back a second time.)
    this.settledAt = null;
    return true;
  }

  // The daemon wrote its last line: nothing follows it in this log, though its process
  // may hold the slot a moment longer. No read is left waiting for it. (Not of a daemon
  // just started from here that was not seen yet: what is read then may be the end of
  // the one before, `unmet`.)
  left(fresh) {
    return !fresh && this.state.run.daemonEnded && !this.behind;
  }

  // Why the loop should have heard from the far side by now and has not, or null. Every
  // tail answers within POLL_S seconds, with news or without; and a message sent from here
  // is echoed in the log at once. (A call can get lost: the app drops a mod's pending
  // calls when one of its panes closes.) 'silent': no read was answered for twice as long
  // as one waits; 'no echo': a message sent from here does not show.
  stall() {
    if (this.link !== 'live' || this.closed) return null;
    // A read of the past is on its way (the log's start, or a piece of a log longer than
    // one answer): megabytes over a link that may be slow. It has until its own deadline,
    // which ends it if the link hangs. Replaced here, its answer would be dropped and the
    // same bytes asked for again, and the log would never open.
    if (this.firstRead || this.behind) return null;
    const quiet = Date.now() - (this.lastPollAt ?? Date.now());
    if (quiet > (POLL_S + 12) * 1000) return 'silent';
    // A message not echoed within seconds: the loop may be deaf. Not for ever: one that
    // never shows (it was refused) must not restart the loop every few seconds.
    const waiting = this.outbox.find(m => !m.failed && Date.now() - m.at < 60000);
    return waiting && Date.now() - waiting.at > 4000 && quiet > 4000 ? 'no echo' : null;
  }

  // A read loop that went silent is replaced by a new one, from where it stopped. So
  // is one whose calls the app just cancelled (`fewer`): it does that to every copy of
  // a mod when one of them closes. Asked by the pane's clock each second: true when a
  // new loop is to be started, which is the pane's to do (`run`, in a task of the app's).
  kick(fewer, cx) {
    // The app cancelled calls of this mod: those that carry the helper to a machine, or
    // start this conversation, may be among them, and whoever waits for such a one
    // waits for nothing. Each is given up: the next asking begins it again (the new
    // loop; a message, where the conversation sleeps and has no loop). Not one begun
    // within the last second: that was asked after the calls were dropped (by the pane
    // that noticed first, for the helper).
    if (fewer) for (const going of [this.starting, ...Object.values(placing)]) if (going?.stale(1000)) going.drop();
    const why = fewer ? 'a copy closed' : this.stall();
    // (A sleeping conversation has no loop to lose: it waits for a message.)
    if (this.recorded || !why || this.link === 'stopped') return false;
    const polls = this.polls;
    const before = this.kicks[this.kicks.length - 1];
    // Replaced for silence, and again with not one read answered in between: no call
    // was lost, the far side stopped answering without failing (an ssh that hangs).
    // The hung call fails at its own deadline, later than this and in a loop nobody
    // listens to any more: it is said here. The new loop finds out when the link is back.
    if (why === 'silent' && before?.why === 'silent' && before.polls === polls) {
      this.link = 'offline';
      this.away = 'link';
      this.error = `no answer from ${this.machine ?? "Claude's machine"}`;
      cx.notify();
    }
    this.kicks.push({ at: Date.now(), why, polls });
    if (this.kicks.length > 20) this.kicks.shift();
    this.lastPollAt = Date.now();
    // The loop is replaced from this moment, not from when the app gets to start the new
    // one's task: until then it was still the newest, and its hung call, failing at its
    // deadline, wrote its own reason over the line above (or a late answer took the link).
    this.generation += 1;
    return true;
  }

  // The daemon is gone (it stops itself when nobody looks and Claude is idle, or the
  // machine restarted): the next message starts it again and the session resumes.
  // `slot`: what the slot said of itself when this reading began (`run`).
  async sleepUntilWoken(cx, slot = null) {
    this.link = 'stopped';
    this.daemonGone();
    // A daemon found dead may have said nothing of its end (it was killed, its machine
    // restarted): what Claude Code had under way is over all the same, and the store ends
    // it as for a daemon that said so.
    if (this.state.run.state !== 'exited' && this.state.run.state !== 'stopped') {
      const had = [...this.state.returned];
      apply(this.state, { k: 'b', t: Date.now(), d: { type: 'bridge_exit' } });
      // What that gives back to the box is this pane's to take only if it read along
      // when it happened: one that opens on the log afterwards is not given it again
      // (`asPast`).
      if (this.opening) this.asPast(had);
      this.onChange?.(cx);
    }
    // (No log is left to say what became of a message the log before it left adrift.)
    if (this.ashore(true)) {
      this.settle();
      this.onChange?.(cx);
    }
    // The slot's own word that the conversation is in a terminal (no daemon may have been
    // there to write it in the log: see `handOff`). Said now that the log is read to its
    // end: a log nobody writes still holds the `spawn` of the time before.
    if (inTerminal(slot)) this.wentToTerminal();
    this.asleepWith(slot);
    cx.notify();
    await this.untilWoken(cx);
  }

  // What the next start of a conversation that sleeps is given, by the slot's own word
  // (`status`: bridge.py `started_with`), said to the store in a line of the pane's own
  // as `takeBack` says its: the controls then show that start's mode, where the log's
  // last word was the daemon's that is gone. ("Bypass permissions" chosen in a pane
  // lasts while its daemon does: the control under the box said "bypass" over a
  // conversation that would start without it.) Only of a slot with no daemon: one that
  // lives says its own, and the log has that. True when what is shown changed.
  asleepWith(status) {
    const start = status?.alive === false ? status.start : null;
    if (!start || typeof start !== 'object') return false;
    const before = shownMode(this.state);
    apply(this.state, { k: 'b', t: Date.now(), d: { type: 'asleep', mode: start.mode ?? null } });
    return shownMode(this.state) !== before;
  }

  // A stopped session sleeps until something is sent.
  async untilWoken(cx) {
    this.wake = null;
    await new Promise(resolve => {
      this.wake = resolve;
    });
    this.wake = null;
    this.link = 'connecting';
    // (The quiet of the sleep is not the reader's: counted from here, or the pane's
    // clock takes the loop that just woke for one gone silent, and replaces it.)
    this.lastPollAt = Date.now();
    this.deadLog = false; // somebody says a daemon is there: its log is waited on again
    cx.notify();
  }

  // A conversation that sleeps here may have been woken from elsewhere (another pane of
  // its slot, a shell): one question to its machine, and the reading goes on when a
  // daemon is there. Nothing is started. Asked by the pane's clock, rarely, and only
  // while the pane is in view.
  // Woken from elsewhere AND asleep again before this look (another pane's turn that
  // is over; his own message that the daemon took while its answer came back as none):
  // no daemon is there, and the slot has a newer log than the one this pane read. It
  // stayed on the old one, without the rows of the new, until it was loaded again or
  // he sent something. So where no daemon is there the reader is asked once whether
  // the log started over (`startedOver`), and the loop reads the new one. The look
  // does not wait for that: its answer is what the slot said.
  async lookAgain() {
    if (this.link !== 'stopped' || this.recorded || this.asking) return false;
    this.asking = true;
    try {
      const status = await this.status({ start: true });
      if (this.link !== 'stopped') return false;
      // (A conversation put to sleep under a pane that stayed open: what the slot said
      // when the pane connected was of a daemon that lived.)
      const said = this.asleepWith(status);
      if (status.alive) this.wake?.();
      // Another pane sent the conversation to a terminal while this one slept.
      else if (inTerminal(status) && !this.handedOff) this.wentToTerminal();
      else {
        this.startedOver(status);
        return said;
      }
      return true;
    } catch {
      return false; // no answer is not a yes
    } finally {
      this.asking = false;
    }
  }

  // Asks whether the log of a slot that sleeps started over since this pane read it to
  // its end, and wakes the loop where it did: one read from the pane's place, which
  // waits for nothing (the reader says `rewound` where the log is another than the one
  // the place is in: tail.py, `--gen`), and one at a time. Nobody waits for it: the
  // loop, once woken, draws what it reads.
  // Only where that loop starts nothing (`sleeps`: the slot has a log and a
  // conversation of its own; a log that was tidied away is none to read), and where
  // this pane holds a place in a log it knows the number of. A log of the same number
  // has nothing new: nobody writes one without a daemon, and each daemon begins
  // another. (What the answer carries is not taken here: the loop reads the new log
  // from its start, as under any pane whose log starts over. A read that fails or
  // answers something else is no yes: the next look asks again.)
  startedOver(status) {
    if (this.askingLog || status.alive !== false || !this.offset || this.gen === null || !this.sleeps(status)) return;
    this.askingLog = true;
    const from = this.offset;
    const gen = this.gen;
    this.guard(tail(this.machine, this.slot, from, { wait: 0, gen }), 10000, 'reading the log')
      .then(
        ({ header }) => header.rewound === true,
        () => false
      )
      .then(over => {
        this.askingLog = false;
        // (Still asleep on that log: he may have sent something meanwhile, or closed.)
        if (over && !this.closed && this.link === 'stopped' && this.offset === from && this.gen === gen) this.wake?.();
      });
  }

  // The messages the log gave back since this was last asked that are this pane's to put
  // in its box: those it sent. One whose sender is not known here (sent before the mod
  // was saved, or from another computer) or whose pane has closed goes to one pane of
  // the conversation: the first that asks, which is the first whose reading of the log
  // brought it, drawn or not (composer.js `takeReturned`). (It went to
  // every pane: in two boxes, and sent from both, it was said twice.) A pane that closes
  // gives up what it took, so the words are never only in a box that is gone.
  takeReturned() {
    this.settle();
    const mine = this.state.returned.splice(0).filter(r => {
      const by = senders.get(r.uuid);
      if (by) return by === this;
      const key = `${this.machine ?? ''}|${this.slot}|${r.uuid ?? r.text}`;
      const first = takers.get(key) ?? this;
      if (first === this) keep(takers, key, this);
      return first === this;
    });
    // With its words as they were sent, where they are still known here (`wholes`).
    const whole = mine.map(r => (wholes.has(r.uuid) ? { ...r, text: wholes.get(r.uuid) } : r));
    // (One this pane did not send is on its ledger from here on, as given back: its
    // name is no message's a second time.)
    for (const r of whole)
      if (r.uuid && !this.sent.has(r.uuid))
        this.enter({
          uuid: r.uuid,
          text: r.text,
          images: (r.images ?? []).map(img => img.path),
          files: r.files,
          answer: 'had',
          log: givenBack(r),
        });
    return whole;
  }

  // A message a pane before this one left on its way, or with no answer (composer.js
  // `takeLeft`): nobody knows whether it arrived. Its words are in this pane's box, and
  // sent again as they stand they are the same message (`sendsAs`), until the log
  // speaks of it. `line`: it was a "!" line; `shown`: the log had shown it by the time
  // that pane closed, and what stands in the box is its copy.
  // One that was adrift when that pane closed comes the same way, as one on its way:
  // this pane reads the log anew from its start and knows no more of it than that. Its
  // words stand in the box once, under its name; the log shows it (the new log's
  // history has it, or Claude Code took it since): `gotThrough`, and the copy goes.
  // `up`: its words are not in the box: that pane, or this one, kept it for ↑ (`Out.up`).
  found({ uuid, text, images, files, attached, line = false, shown = false, up = false }) {
    if (!uuid || this.sent.has(uuid)) return;
    this.enter({ uuid, text, images, files, attached, line, answer: 'none', box: !up, up, log: shown ? 'shown' : null });
    this.settle(true);
    this.told();
  }

  // One of this pane's own that did not go is kept for ↑ (composer.js `commandsPlaced`,
  // `shellLine`): by its uuid, where the ledger has it.
  keptUp(uuid) {
    const out = uuid ? this.sent.get(uuid) : null;
    if (!out || out.up) return;
    out.up = true;
    this.told();
  }

  // A box holds a message's words again (composer.js `above`): nothing beside it says
  // them a second time as "Not sent". The row the log left of a message a Stop took back
  // goes (store.js `takenBack`), and the bubble of a send that failed from here is not
  // drawn (`outbox`). By the message's uuid.
  inBox({ uuid = null }) {
    if (!uuid) return;
    takenBack(this.state, uuid);
    this.boxed(uuid, true);
  }

  // …and the words are in the box no longer: the person changed them or took them out,
  // or the copy went because the message arrived.
  outOfBox(uuid) {
    this.boxed(uuid, false);
  }

  boxed(uuid, yes) {
    const out = this.sent.get(uuid);
    if (!out || out.box === yes) return;
    out.box = yes;
    // (In a box again, it is kept there.)
    if (yes) out.up = false;
    this.told();
  }

  // One command for the daemon. What is done with it where no Claude Code runs is the
  // table's to say (`route`), in one word, by what the command is, what its sender says
  // of it (`how`, see `ROUTES`) and how the conversation stands: before it is sent, and
  // once more when it found no daemon. A daemon is started for one command once.
  async send(cmd, timeout = 30000, how = {}) {
    // A pane that shows a recorded log has nobody to send to.
    if (this.recorded) return { ok: true, recorded: true };
    const once = (ms, waitSock = 0) =>
      this.guard(sendTo(this.machine, this.slot, cmd, { timeout: ms, waitSock }), ms + 6000, 'sending');
    const word = at =>
      route(cmd, how, { unwoken: this.unwoken, handedOff: this.handedOff, coming: coming(this), ...at });
    // A word that is not `send`, carried out: the command's answer, or the line that
    // says why it was not sent.
    const carry = async said => {
      if (said === 'refuse') throw new Error(whyNot({ handedOff: true }));
      // (The person's own word, which met the hand-over: the same one does it.)
      if (said === 'again') throw new Error(AGAIN);
      // `replace`, `wake`, `back`, `fresh`, `hold`: a daemon is started, and the command
      // waits for its socket. (One that starts Claude Code as the command asks has done it.)
      const begun = await this.takeBack(said === 'fresh' || said === 'hold' ? said : 'wake');
      return done(cmd, begun) ? { ok: true } : once(timeout + 20000, 20);
    };
    const first = word({});
    let reply = await (first === 'send' ? once(timeout) : carry(first));
    // A daemon that is ending takes nothing that would start Claude Code, and says so.
    // Once it is gone the same command starts a new one: it is sent again from here,
    // once, instead of being left to the person.
    let ended = false;
    if (reply.ok === false && !reply.unanswered && GOING.test(reply.error ?? '')) {
      const left = await this.untilGone();
      // It ended for a terminal (the log's word of that may not be read yet).
      if (inTerminal(left)) this.wentToTerminal();
      ended = true;
      reply = await once(timeout);
    }
    // Nobody was there, and this pane did not know: it read on in a daemon's log
    // as if one were, or has read nothing yet. The daemon ended under the pane, and
    // why is in lines this pane has not read. The slot says it (`status`): for a
    // terminal, the command met the hand-over, whichever pane asked for that (the
    // table's `left`). (By this pane's own reading alone a message sent in that
    // moment started Claude Code beside the terminal's.) Not where the pane knows
    // that the conversation sleeps (`stopped`: it asked the slot when it found the
    // log at its end, and is told of a change by its clock's look, `lookAgain`).
    // (Only for a command the answer changes anything for: a stop or an answer to a
    // card is sent as it is wherever the conversation is, and /clear or /resume goes
    // on in another conversation either way.)
    const unsure = () => route(cmd, how, { dead: true }) !== route(cmd, how, { dead: true, handedOff: true, ended: true });
    if (reply.dead && !ended && !this.handedOff && this.link !== 'stopped' && unsure()) {
      const left = await this.status().catch(() => null);
      if (inTerminal(left)) {
        this.wentToTerminal();
        ended = true;
      }
    }
    if (reply.dead) {
      const then = word({ dead: true, ended });
      // (Nobody is there, and nobody is started for it: that is the answer.)
      if (then === 'send') return reply;
      reply = await carry(then);
    }
    if (reply.ok === false) {
      const refused = new Error(reply.error ?? 'Claude Code refused it');
      // Whose "no" it is, by the answer's own field. The daemon's own word
      // (`answered`): it did not do it. Or the sender's in the daemon's place
      // (send.py `say`, `unanswered`: the daemon was reached, and its socket closed
      // with no word or failed): nobody answered, and the command may have been
      // taken, as with a call that ended at its deadline (`Deadlines.tick`). An
      // asking that failed outright (the link, the helper) is neither. (Every
      // `{ ok: false }` was the daemon's own word: a stop it took and never answered
      // read "Claude Code could not be stopped here (no answer)", and the way back
      // then waited as after a refusal, up to an hour.)
      if (reply.unanswered === true) refused.unanswered = true;
      else refused.answered = true;
      // (The daemon's word for an answer to a question that waits no more, which is no
      // send that failed: bridge.py `handle`, "respond"; asks.js `respond`.)
      if (reply.over) refused.over = true;
      throw refused;
    }
    // A daemon answered while this pane's reading sleeps: another pane of the slot woke
    // the conversation, and this one reads on too. (Not for what ends the daemon, or
    // only tells it that nobody looks.)
    if (this.link === 'stopped' && cmd.op !== 'stop' && cmd.op !== 'detach') this.wake?.();
    return reply;
  }

  // The messages waiting behind the running turn: those the log has, and those still on
  // their way to the daemon.
  waiting() {
    const s = this.state;
    return [
      ...s.queue,
      ...this.outbox.filter(m => !m.failed && isBusy(s) && !s.queue.some(q => q.uuid === m.uuid)),
    ];
  }

  // A message from the box. Shown at once; the log confirms it. Answers its entry in the
  // outbox at once: `uuid` is the message's name from here on, and `sent` is over with
  // that name once the daemon has the message, or throws why it has not.
  // `person`: the person himself pressed for it (Enter in the box, the send button,
  // Ctrl+Enter; a command of the pane he ran that Claude Code carries out: main.js
  // `say`), as against what a command sends from the box or the pane sends by itself.
  // Whoever heard the press says so, never the text's shape: Claude Code takes
  // such a message for his own word (his consent in auto mode, the skills it names), and
  // lets it into a running turn on "Send now" where any other cuts the turn.
  // `box`: it is sent from the box (false: its words left it); `attached`: what the box
  // had attached to it, for the pane after this one.
  post({ text, images, files, local, priority, takeBack = false, person = false, box = null, attached }) {
    const uuid = this.sendsAs({ text, images, files });
    // (The same message tried again is the entry it was.)
    const entry = this.sent.get(uuid) ?? this.enter({ uuid, text, images, files, local, attached });
    entry.box = box;
    entry.at = Date.now();
    // (The red bubble of one that did not go before it leaves with this send: `outbox`.)
    entry.turn = this.posts += 1;
    keep(senders, uuid, this);
    keepWhole(uuid, String(text ?? ''));
    entry.sent = this.hand(
      entry,
      {
        op: 'user',
        uuid,
        text: entry.text,
        images: entry.images,
        files: entry.files,
        local: entry.local,
        priority,
        person: Boolean(person),
      },
      { takeBack }
    );
    // (Over once the daemon answered, or did not: see `delivered`.)
    const over = () => {};
    entry.going = entry.sent.then(over, over);
    return entry;
  }

  // The same, for whoever only waits for the daemon to have it: the message's uuid.
  user(message) {
    return this.post(message).sent;
  }

  // The uuid something from the box goes out under, a message or a "!" line.
  // A send that "failed" has often arrived (the answer was lost on the way, the call was
  // dropped). The same text sent again is the same message: the daemon knows its uuid
  // and does not hand it to Claude twice (or run the line twice). Any of those whose
  // send got no answer, the newest first: an answer to another send lets go of none.
  sendsAs(message) {
    const again = [...this.sent.values()].findLast(m => m.open && same(m, message));
    return again ? again.uuid : newUuid();
  }

  // A "!" line from the box (`text`, with its "!"): the daemon runs it in the
  // conversation's folder. Named and kept as a message is (`sendsAs`): "no answer"
  // does not say that it did not run, and the same line sent again ran twice.
  // The box's copy goes when the log shows the line (composer.js `settleUnsent`).
  // Answers its entry at once, as `post` does: `sent` is over when the daemon has it.
  line(text) {
    const uuid = this.sendsAs({ text });
    const entry = this.sent.get(uuid) ?? this.enter({ uuid, text, line: true });
    // (Also one a pane before left, kept by a build that did not keep that: `found`.)
    entry.line = true;
    // (Typed in the box, and sent from it: its words left it, as a message's do.)
    entry.box = false;
    entry.sent = this.hand(entry, { op: 'bash', uuid, command: text.slice(1).trim() });
    const over = () => {};
    entry.going = entry.sent.then(over, over);
    return entry;
  }

  // An entry of the ledger on its way to the daemon, a message or a "!" line (`cmd`:
  // the command that carries it; `how`: what its sender says of it, see `send`): its
  // uuid once the daemon has it. The one writer of `answer`.
  async hand(entry, cmd, how = {}) {
    entry.answer = 'waiting';
    this.told();
    try {
      await this.send(cmd, 30000, how);
    } catch (e) {
      entry.why = String(e?.message ?? e);
      entry.answer = 'none';
      // (Not a message a box sent: that box says next what becomes of the words, back
      // in it or not, and the file is written then (composer.js `toClaude`). Written
      // here, it lost the message for the moment between: in neither file. A "!" line
      // is written here: its box takes it back only while it is empty, and says
      // nothing to the ledger of one it leaves to ↑ (composer.js `shellLine`).)
      if (entry.line || entry.box !== false) this.told();
      throw e;
    }
    entry.answer = 'had';
    this.told();
    return entry.uuid;
  }

  // Over once none of this pane's messages is still on its way to the daemon: each was
  // handed over, or was not and says so (`failed`).
  async delivered() {
    await Promise.all([...this.sent.values()].filter(m => m.answer === 'waiting').map(m => m.going));
  }

  // One question for Claude Code, and one shape for whatever comes of it:
  //   { ok: true, data }   it answered;
  //   { asleep: true }     nobody to ask: the conversation has no process and none was
  //                        started for the question (`handedOff`: it went to a terminal);
  //   { error, code }      it refused, no answer came within `wait` seconds, the call failed
  //                        (`recorded`: the pane shows a recorded log).
  // Nothing is thrown. `wake` starts a sleeping conversation for the question: only where
  // the person asked for the thing itself (a mode, a model, a question on the side), never
  // for what a sheet shows by itself. A conversation that went to a terminal is not
  // started for any question: only the person's own message brings it back.
  ask(request, { wait = 20, wake = false } = {}) {
    return this.answerTo({ op: 'control', request, wait }, wait, wake);
  }

  // "Send now" for the message that waits behind the running turn under this uuid, or,
  // with none, for every one that waits: Claude Code is asked to take it now. Not a Stop:
  // nothing that is queued is cancelled, nothing in the background is ended, and the
  // message itself is not sent again (Claude Code acts only on one it already has: see
  // `delivered`). Answered as `ask` is; `data.send_now` says what Claude Code did:
  //   'delivering'       the turn takes the message in (a call it waited for goes on in
  //                      the background), or the message runs when its place comes;
  //   'stopped'          it cut the running turn for the message: the turn's end follows;
  //   'nothing_waiting'  it did nothing: the message is with Claude already.
  // Nothing is started for it: a conversation that sleeps has nothing waiting.
  sendNow(uuid) {
    const named = uuid ? { message_uuid: uuid } : {};
    return this.answerTo({ op: 'interrupt', send_now: true, ...named, wait: 10 }, 10, false);
  }

  // One command of the daemon's that Claude Code answers, read as `ask` says.
  async answerTo(cmd, wait, wake) {
    if (this.recorded)
      return { error: 'A recorded conversation has no Claude Code to ask.', recorded: true };
    const began = Date.now();
    let reply;
    try {
      reply = await this.send(cmd, (wait + 30) * 1000, { wake });
    } catch (e) {
      return { error: String(e?.message ?? e) };
    }
    if (reply.dead) return { asleep: true, handedOff: Boolean(this.handedOff) };
    const r = reply.response;
    if (reply.timeout || !r) {
      // The daemon says "none came" at once when Claude Code ends: long before the wait
      // was over, that is what happened.
      const ended = reply.timeout && Date.now() - began < (wait - 1) * 1000;
      return {
        error: ended ? 'Claude Code ended before it answered' : 'Claude Code did not answer in time',
      };
    }
    // (`id`: the daemon's name for the request. The log brings the same answer under it.)
    const named = reply.request_id ? { id: reply.request_id } : {};
    if (r.subtype === 'error') {
      const failed = { error: r.error ?? 'refused', code: r.error_code ?? null, ...named };
      // (set_model only: the model in force as of this answer.)
      return r.model ? { ...failed, model: r.model } : failed;
    }
    return { ok: true, data: r.response ?? {}, ...named };
  }

  // One of the bridge's one-shot commands on Claude's machine (sessions, files, prompts,
  // plugins): { ok: true, data } | { error }. Nothing is thrown, and a call the app
  // dropped ends at its deadline like any other (see `guard`).
  // It is told which conversation it is for (one that is about the slot names it
  // already): that conversation's Claude Code may keep its files in a folder of its own
  // (`opts.env.CLAUDE_CONFIG_DIR`, or the person's shell says so), and the command would
  // list another folder's conversations, prompts and plugins.
  async far(args, ms = 30000) {
    const told = args[1] === this.slot ? args : [...args, '--slot', this.slot];
    try {
      const data = await this.guard(bridgeJson(this.machine, told, ms), ms + 6000, args[0]);
      return { ok: true, data };
    } catch (e) {
      return { error: String(e?.message ?? e) };
    }
  }

  // An answer to a card. It never starts anything: the question was asked by a Claude
  // Code that is gone, and one started now would not know of it.
  async respond(requestId, response) {
    const reply = await this.send({ op: 'respond', request_id: requestId, response }, 30000);
    if (reply.dead) throw new Error('the request is gone: Claude Code is not running any more');
    return reply;
  }

  // Stop. A conversation that sleeps has nothing to stop (the reply says `dead`), and is
  // not started to be told so.
  interrupt(cancelQueued = true) {
    return this.send({ op: 'interrupt', cancel_queued: cancelQueued }, 30000);
  }

  restart(options) {
    return this.send({ op: 'restart', ...options }, 60000);
  }

  close() {
    this.closed = true;
    // Nothing keeps a closed pane's session (with every row it read) for what it sent
    // or took: a message of its own that comes back later is then nobody's here.
    for (const map of [senders, takers])
      for (const [key, session] of map) if (session === this) map.delete(key);
    this.wake?.();
  }
}
