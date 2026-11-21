// What Claude Code takes out of a message that reaches it as typed by the person: the one
// oracle, `reads(message, known)`. Its rules are Claude Code's own (2.1.328), not the
// mod's: each says above it where it comes from.
//   "the binary": the function as it stands in the installed program's own text
//     (`strings` of ~/.local/share/claude/versions/2.1.328; the names in brackets are
//     the minified ones there, to find it again), copied, not paraphrased;
//   "seen live": held against a real session's own file (LOG.md, the ledger);
//   "inferred": neither; a guess that errs toward reading more.
// A rule that is in the binary and was also seen live says both.
import path from 'node:path';

// The four marks after which a name begins as after a blank. (The binary [gYt, s8]:
// `[\s。、？！]`; seen live: "…。@/tmp/…" came back with the file's words and no tool call,
// "`@/tmp/…`", "(@/tmp/…)", "@@/tmp/…", "\@/tmp/…" and a zero-width space after the "@"
// did not.)
export const MARKS = '。、？！';
const BEGINS = `(^|[\\s${MARKS}])`;
// A letter, a digit or "_" of ASCII at that place. (The binary [_Yt].)
const wordy = (word, i) => {
  const c = word.charCodeAt(i);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || c === 95 || (c >= 97 && c <= 122);
};

// Before any scan, Claude Code blanks out what it takes for a reference to something
// that is no file: `@[label](claude-ref:… "…")`, a Google Docs link written so, and an
// "@[…]" that is no path. The "@" stays, the rest becomes blanks (line breaks stay),
// and a closed one keeps its last character. (The binary [_B], copied statement by
// statement with its own one-letter names: it is long, and its odd corners are what a
// fuzz is for. One of them: `first`, the first "@[" of the whole message, is never
// forgotten, so a later whole reference blanks everything since. Seen live only in
// that such references attach nothing: quote7, pane9.)
const REF =
  /@\[[^[\]\n]{1,200}\]\((?:claude-ref:[A-Za-z0-9:_.=;-]{0,161} "[^"\n]{1,200}"|https:\/\/docs\.google\.com\/(?:document|spreadsheets|presentation)\/d\/[\w-]{16,})\)/uy;
const least = (a, b) => (a === -1 ? b : b === -1 ? a : Math.min(a, b));
const lineEnd = (e, at) => {
  const o = e.indexOf('\n', at);
  return o === -1 ? e.length : o;
};
// (The binary [Ye]: "@[x]" with no blank inside and a path going on after it.)
const pathGoesOn = (e, from, to) => {
  const a = e[to + 1];
  return !/\s/.test(e.slice(from, to)) && (a === '/' || (a === '.' && wordy(e, to + 2)));
};
function span(list, start, end, closed) {
  while ((list.at(-1)?.start ?? -1) >= start) list.pop();
  const last = list.at(-1);
  if (last !== undefined && last.end > start) {
    if (end > last.end) [last.end, last.closed] = [end, closed];
    return;
  }
  list.push({ start, end, closed });
}
export function masked(e) {
  if (!e.includes('@[')) return e;
  const r = [];
  let [o, a, d, u, g, first, h, b, P, S] = [-1, -1, 0, 0, -1, -1, -1, false, -1, 0];
  while (S < e.length) {
    const R = e[S];
    if (R === '\n') {
      g = u > 0 ? least(g, o) : -1;
      [o, h, P, a, d] = [-1, -1, -1, -1, 0];
      S += 1;
      continue;
    }
    const T = e[S + 1];
    if (
      R === '\\' &&
      (T === '(' || T === ')' || T === '\\' || T === '[' || (T === ']' && e[S + 2] !== '('))
    ) {
      if (T === ']' && g !== -1) span(r, g, S + 2, true);
      if (T === ']' && P !== -1) {
        span(r, P, S + 2, true);
        P = -1;
      }
      S += 2;
      continue;
    }
    if (R === '@' && T === '[') {
      first = least(first, S);
      REF.lastIndex = S;
      const L = REF.exec(e);
      const H = least(g, o);
      if (L !== null && H === -1) {
        span(r, first, S + L[0].length, true);
        a = least(a, S);
        b = true;
        S += L[0].length;
        continue;
      }
      if (L !== null) {
        S = lineEnd(e, S);
        span(r, first, S, false);
        b = true;
        continue;
      }
      if (o === -1 && g === -1) [o, h] = [first, S];
      P = S;
      u += 1;
      S += 2;
      continue;
    }
    if (R === '[' && u > 0) u += 1;
    else if (R === ']' && u > 0) {
      u -= 1;
      if (g !== -1 && T !== '(') span(r, g, S + 1, true);
      if (P !== -1 && T !== '(' && !pathGoesOn(e, P + 2, S)) span(r, P, S + 1, true);
      P = -1;
      if (u === 0 && T !== '(') {
        if (h !== -1 && !pathGoesOn(e, h + 2, S)) span(r, h, S + 1, true);
        [o, g, h] = [-1, -1, -1];
      }
    }
    const A = R === ']' && e.startsWith('](claude-ref:', S);
    if (first !== -1 && (A || (R === ']' && e.startsWith('](https://docs.google.com/', S)))) {
      const L = e.indexOf(A ? '")' : ')', S);
      S = lineEnd(e, L === -1 ? e.length : L);
      span(r, first, S, false);
      b = true;
      continue;
    }
    const k = R === ')' && d === 0;
    if ((R === ']' && T === '(') || (R === '"' && T === ')') || k) {
      let L = least(least(g, o), k ? -1 : a);
      if (L === -1 && b && R === '"') L = first;
      if (L !== -1) {
        const H = S;
        S = lineEnd(e, S);
        span(r, L, S, false);
        if (e.slice(H, S).includes('](claude-ref:')) b = true;
        continue;
      }
    }
    if (R === '(') d += 1;
    else if (R === ')' && d > 0) d -= 1;
    S += 1;
  }
  let out = '';
  let from = 0;
  for (const { start, end, closed } of r) {
    const blank = e.slice(start + 1, closed ? end - 1 : end).replace(/[^\n]/g, ' ');
    out += `${e.slice(from, start)}@${blank}${closed ? e[end - 1] : ''}`;
    from = end;
  }
  return out + e.slice(from);
}

// The words of a message that name something with "@": each blank-separated word, from
// its first "@" that begins it or follows a mark, to its end, the end moved back while
// the characters on its two sides are of one kind (so to after the last letter, digit
// or "_": `@notes.` is `notes`). With `colon`, only a word with a ":" after the first
// character of its name, and the end no nearer than that. (The binary [kyo]; seen
// live: `@notes.` attached `notes`.)
function words(text, colon) {
  const out = [];
  if (!text.includes('@')) return out;
  for (const [word] of text.matchAll(/[^\s]+/g)) {
    let at = word.indexOf('@');
    while (at > 0 && !MARKS.includes(word[at - 1])) at = word.indexOf('@', at + 1);
    if (at === -1) continue;
    const from = colon ? word.indexOf(':', at + 2) : at;
    if (from === -1) continue;
    let end = word.length;
    while (end >= from + 2 && wordy(word, end - 1) === wordy(word, end)) end -= 1;
    if (end >= from + 2) out.push(word.slice(at + 1, end));
  }
  return out;
}

// The names of files in a message, as written: every `@"name"` where a name may begin
// (but one that ends in " (agent)"), and then ALSO every word above that does not begin
// with a quotation mark, the words between the quotation marks too. (The binary [aXn];
// seen live: `@"README.md @/other"` read both.)
function fileNames(text) {
  const out = [];
  for (const m of text.matchAll(new RegExp(`${BEGINS}@"([^"]+)"`, 'g')))
    if (!m[2].endsWith(' (agent)')) out.push(m[2]);
  return [...out, ...words(text, false).filter(name => !name.startsWith('"'))];
}
// The file such a name is read as: up to a "#" ("#L3-5" is a range of its lines).
// (The binary [lWs]; seen live: "@note#2.txt" attached the file `note`.) And without
// the blanks at its ends (seen live: `@"sp "` attached the file `sp`; that it is every
// blank of JavaScript's `trim`: inferred).
export function fileOf(name) {
  const found = name.match(/^([^#]+)(?:#L(\d+)(?:-(\d+))?)?(?:#[^#]*)?$/);
  return (found ? found[1] : name).trim();
}
// Where that file is: "~" and "~/…" are the person's home folder (seen live), any
// other name is taken from the conversation's folder. (Both folders are stand-ins. That
// "~name" is no other person's home: inferred.)
export const CWD = '/conversation';
export const HOME = '/home/person';
export function fileAt(name) {
  const from = name === '~' ? HOME : name.startsWith('~/') ? HOME + name.slice(1) : name;
  return path.posix.resolve(CWD, from);
}
// A file of the conversation's folder by its own name there, which nothing expands.
export const fileIn = name => path.posix.resolve(CWD, `./${name}`);

// The agents a message names, as written: `@"name (agent)"` and `@agent-name`, each
// where a name may begin. The message is read whole, not word by word: an "@agent-"
// after a mark is found inside a word and between quotation marks, where the scan for
// files reads one name ("@notes！@agent-x": the file, and the agent). (The binary [uGo].
// Seen live: a name ending " (agent)" is an agent mention.)
function agentNames(text) {
  const out = [];
  for (const m of text.matchAll(new RegExp(`${BEGINS}@"([\\w:.@-]+) \\(agent\\)"`, 'g')))
    out.push(m[2]);
  for (const m of text.matchAll(new RegExp(`${BEGINS}@(agent-[\\w:.@-]+)`, 'g')))
    out.push(m[2]);
  return out;
}
// The agent such a name is: the name without its first "agent-", wherever that stands
// (`@"my-agent-x (agent)"` is the agent "my-x"), when the session has one of that name.
// (The binary [Yjs].)
const agentOf = name => name.replace('agent-', '');

// The resources of MCP servers a message names: a word of the scan above with a ":",
// "server:uri", cut at its first ":". (The binary [n3s, Qjs].) It is read when a
// connected server has that name and lists that very uri: `known.servers` are the
// names; that the uri is listed is taken as given. With no names known, every name a
// server could have (letters, digits, "_", "." and "-": inferred).
function resourceNames(text) {
  return words(text, true).filter(name => {
    const [server, ...rest] = name.split(':');
    return server && rest.join(':');
  });
}
const SERVER = /^[A-Za-z0-9_.-]+$/;

// The commands and skills a message names so that the Skill tool may run one that only
// the person may run ("disable-model-invocation", or user-invocable only): "/name"
// after a blank or at the very start, with a blank or the end after it; no mark counts
// here. (The binary [HTa, qe]: `(?<!\S)/name(?=$|\s)`, tried on every message of the
// turn that came from the person, for the name Claude gives the tool. Not seen live.)
// The other thing Claude Code makes of such a word, a note to the model that a skill
// was mentioned ([Tut, Mgo, Lgo]: the same places, names of `[a-zA-Z][a-zA-Z0-9.:_-]*`,
// but for those at the head of a message that begins with "/"), names no more than
// this does. With no names known: every such word.
const plain = name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function skillNames(text, names) {
  if (names)
    return names.filter(name => new RegExp(`(?<!\\S)/${plain(name)}(?=$|\\s)`).test(text));
  return [...text.matchAll(/(?<!\S)\/(\S+)(?=$|\s)/g)].map(m => m[1]);
}

const unique = list => [...new Set(list)];

// Everything Claude Code takes from `message`. `known`, each where a reading depends on
// it and each optional (unknown: the reading that takes most): `agents` the session's
// agent names, `servers` its MCP servers' names, `commands` the names of its commands
// and skills.
//   files: where each file read into the message is (`fileAt`);
//   agents: the session's agents it names;
//   resources: "server:uri" of each resource read;
//   skills: the names for which the Skill tool's bar is lifted.
// Not here, because a message of the pane's cannot have them (the binary): another
// session named with "@" ([Dmo]: only with the text as it was typed in Claude Code's
// own box). And not followed: a "/command" that begins the message (it runs: the box's
// own rule).
//   keywords: the words Claude Code takes for the person's own order ([hYt]'s pattern:
//     "ultrathink" raises the turn's effort, "ultracode" asks for the Workflow tool),
//     in a message of human origin, as the daemon's are. Read from the message as it
//     is: whether Claude Code looks past a quoted line was not read.
export function reads(message, known = {}) {
  const text = masked(String(message));
  return {
    keywords: unique((String(message).match(/ultra(?:code|plan|review|think)/gi) ?? []).map(word => word.toLowerCase())),
    files: unique(fileNames(text).map(fileOf).map(fileAt)),
    agents: unique(agentNames(text).map(agentOf)).filter(
      name => !known.agents || known.agents.includes(name)
    ),
    resources: unique(resourceNames(text)).filter(name => {
      const server = name.split(':')[0];
      return known.servers ? known.servers.includes(server) : SERVER.test(server);
    }),
    skills: unique(skillNames(text, known.commands)),
  };
}
// Whether nothing at all is read.
export const nothing = read =>
  !read.files.length &&
  !read.agents.length &&
  !read.resources.length &&
  !read.skills.length &&
  !read.keywords.length;

// The parts of it by themselves, as written in the message (tests older than `reads`).
export const attached = message => fileNames(masked(message));
export const agents = message => agentNames(masked(message));
export const resources = message =>
  resourceNames(masked(message)).filter(name => SERVER.test(name.split(':')[0]));
