// What a card asks and what its answer says, worked out from the request alone: the part
// of the cards that draws nothing and holds no pane (asks.js draws them and keeps their
// state, and asks here). Pure: it reads format.js, tools.js and rowparts.js, none of the
// kit and nothing of asks.js, so the store's tests and a bare node load it.
//   - the choices of a card and the answer each one sends (`choicesOf`, `responseFor`),
//     a question card's answer, a server's form (`elicitFields`, `elicitAnswer`);
//   - what a request holds that its card does not show: what the log cut out of it
//     (`cutChars`, `cutItems`, `cutSays`), how deep it is (`deepSays`), the fields its
//     heading and box do not hold (`unseen`);
//   - a Workflow call as its card says it (`workflowAsk`, `belowSays`).
import {
  DEEP,
  asJson,
  cut as shortened,
  depthOf,
  duration,
  grouped,
  oneLine,
  shortPath,
  stripAnsi,
  unhidden,
  walked,
} from './format.js';
import { CAPS } from './rowparts.js';
import { ITEMS_CUT, cutMarks } from './tools.js';

// The suggestions "always allow" can say in words: only these are sent with it. One the
// card cannot describe (a deny rule, a rule removed) is not something to agree to unseen.
export function saidSuggestions(suggestions) {
  return (suggestions ?? []).filter(
    s =>
      (s.type === 'addRules' && s.behavior === 'allow') ||
      s.type === 'setMode' ||
      s.type === 'addDirectories'
  );
}

// Where a part of "don't ask again" goes, in words, the widest place first.
const SCOPES = {
  userSettings: 'everywhere',
  projectSettings: 'in this project',
  localSettings: 'in this project (local)',
  session: 'this conversation',
};
// A place the pane has no words for (Claude Code's own list is longer than these four)
// is said by the name Claude Code gave it, written out as any text of a card and cut:
// it was said as "in this project (local)", whatever it was. One with no name is said so.
const PLACE = 40;
function placeNamed(destination) {
  if (typeof destination !== 'string' || !destination) return 'in a place Claude Code did not name';
  const name = unhidden(destination).replace(/\r?\n/g, '\\n');
  return name.length > PLACE ? `${name.slice(0, PLACE)}…` : name;
}

// What "don't ask again" would do, in words: [{ scope, what }], one for each place its
// parts go to, the widest first. (The first part's place was said for all: a rule for
// this conversation and one for everywhere read "this conversation: …", and both were
// sent.) A line break inside a rule is written out: the card starts a line for each
// place, and only for a place.
function suggestionLabel(suggestions) {
  const said = new Map(); // scope → its parts
  for (const s of saidSuggestions(suggestions)) {
    const parts = [];
    if (s.type === 'addRules')
      for (const rule of s.rules ?? [])
        parts.push(
          rule.ruleContent
            ? `${rule.toolName}(${rule.ruleContent})`
            : rule.toolName
        );
    else if (s.type === 'setMode')
      parts.push(s.mode === 'acceptEdits' ? 'all edits' : `mode ${s.mode}`);
    else for (const dir of s.directories ?? []) parts.push(`files in ${dir}`);
    const scope = Object.hasOwn(SCOPES, s.destination)
      ? SCOPES[s.destination]
      : placeNamed(s.destination);
    said.set(scope, [...(said.get(scope) ?? []), ...parts]);
  }
  // (A place without words comes first: nothing says it is not the widest.)
  const known = Object.values(SCOPES);
  return [...[...said.keys()].filter(scope => !known.includes(scope)), ...known]
    .filter(scope => said.get(scope)?.length)
    .map(scope => ({
      scope,
      what: unhidden(said.get(scope).join(', ')).replace(/\r?\n/g, '\\n'),
    }));
}

const RULE = 400; // characters of the rule "Always allow" would write, on its button

// The choices of an ask, in order: [{ key, label, detail, tone }].
// Whether the request asks not to be approved by a stray key: no digit shortcuts, and the
// cursor starts on "no".
export const guarded = ask => Boolean(ask?.request?.default_to_no);

export function choicesOf(ask) {
  const req = ask.request ?? {};
  if (ask.kind === 'permission') {
    const out = [{ key: 'allow', label: 'Allow once', tone: 'ok' }];
    // Claude Code can ask that a call gets no standing rule (one auto mode's check held
    // back, say): then there is no "always".
    const always = req.suppress_always_allow_rule
      ? []
      : suggestionLabel(req.permission_suggestions);
    if (always.length) {
      // A rule can be as long as the command it allows, and the card must fit the pane:
      // past RULE characters, its two ends and how much is between them (`warn`: the
      // card says so in the warning colour). What is sent is the rule itself. Rules for
      // several places share that room, each place on a line of its own (`lines`).
      const room = Math.floor(RULE / always.length);
      // Where the rule goes first: it is what gets cut when the line is long.
      const lines = always.map(({ scope, what }) => `${scope}: ${headed(what, room)}`);
      out.push({
        key: 'always',
        label: 'Always allow',
        detail: lines.join('; '),
        lines: lines.length > 1 ? lines : undefined,
        wrap: true,
        warn: always.some(({ what }) => what.length > room),
        tone: 'ok',
      });
    }
    out.push({ key: 'deny', label: 'Deny', detail: 'esc', tone: 'bad' });
    return out;
  }
  if (ask.kind === 'plan') {
    return [
      {
        key: 'approve',
        label: 'Approve',
        detail: 'and go on in the mode from before the plan',
        tone: 'ok',
      },
      {
        key: 'accept-edits',
        label: 'Approve, accept edits',
        detail: 'without asking for each one',
        tone: 'ok',
      },
      { key: 'deny', label: 'Keep planning', detail: 'esc', tone: 'bad' },
    ];
  }
  if (ask.kind === 'question') return [];
  return [
    { key: 'allow', label: 'Accept', tone: 'ok' },
    { key: 'deny', label: 'Decline', detail: 'esc', tone: 'bad' },
  ];
}

// The answer to send for a choice: the control response's payload.
export function responseFor(ask, key, text) {
  const req = ask.request ?? {};
  const said = String(text ?? '').trim();
  if (ask.kind === 'permission' || ask.kind === 'plan') {
    if (key === 'deny') {
      const what =
        ask.kind === 'plan'
          ? 'The user wants to keep planning'
          : "The user doesn't want to proceed with this tool use. The tool use was rejected";
      return {
        behavior: 'deny',
        message: said
          ? `${what}. The user said:\n${said}`
          : `${what} (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.`,
        feedback: said || null,
      };
    }
    // No input goes back with a yes: Claude Code then runs the call as it asked about it.
    // (The pane has the log's copy, after a trip through JavaScript: a whole number over
    // 2^53 in it is another number, and sent back it would be taken for an edit.)
    const out = { behavior: 'allow' };
    const rules = saidSuggestions(req.permission_suggestions);
    if (key === 'always' && rules.length && !req.suppress_always_allow_rule)
      out.updatedPermissions = rules;
    if (key === 'accept-edits')
      out.updatedPermissions = [
        { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
      ];
    // A plain approval of a plan sets no mode: Claude Code then goes back to the mode the
    // session was in before planning (auto, say), where a set mode would replace it.
    return out;
  }
  if (ask.kind === 'elicitation')
    return key === 'deny'
      ? { action: 'decline' }
      : { action: 'accept', content: {} };
  return key === 'deny'
    ? { behavior: 'deny', message: said || 'The user declined.' }
    : { behavior: 'allow' };
}

// Whether a card's "no" has a place for words (`responseFor`: its `message`). Not that of
// an MCP server's request: `decline` is all there is of that answer, and words taken
// from the box for it went to nobody.
export const noSays = ask => ask?.kind !== 'elicitation';

// The answers of a question card, as AskUserQuestion wants them.
export function questionResponse(ask, picked, other) {
  const req = ask.request ?? {};
  const questions = req.input?.questions ?? [];
  const answers = {};
  questions.forEach((q, index) => {
    const chosen = picked.get(index) ?? [];
    const labels = chosen.map(i => q.options?.[i]?.label).filter(Boolean);
    const free = (other.get(index) ?? '').trim();
    if (free) labels.push(free);
    if (labels.length) answers[q.question] = labels.join(', ');
  });
  return { behavior: 'allow', updatedInput: { ...(req.input ?? {}), answers } };
}

export function questionsAnswered(ask, picked, other) {
  const questions = ask.request?.input?.questions ?? [];
  return questions.every(
    (_, index) =>
      (picked.get(index) ?? []).length > 0 || (other.get(index) ?? '').trim()
  );
}

// -- MCP elicitation: a server asks for a few values --------------------------------------------

// The fields of the form a server asks for, in its order.
export function elicitFields(req) {
  const props = req?.requested_schema?.properties ?? {};
  const required = new Set(req?.requested_schema?.required ?? []);
  const order = (req?.property_order ?? []).filter(k => k in props);
  for (const k of Object.keys(props)) if (!order.includes(k)) order.push(k);
  return order.map(key => {
    const p = props[key] ?? {};
    const many = p.oneOf ?? p.anyOf;
    const options = Array.isArray(p.enum)
      ? p.enum.map((value, i) => ({ value, label: String(p.enumNames?.[i] ?? value) }))
      : Array.isArray(many) && many.every(o => 'const' in o)
        ? many.map(o => ({ value: o.const, label: String(o.title ?? o.const) }))
        : null;
    const type = options
      ? 'enum'
      : p.type === 'boolean'
        ? 'boolean'
        : p.type === 'number' || p.type === 'integer'
          ? p.type
          : 'string';
    return {
      key,
      title: p.title ?? key,
      description: p.description ?? '',
      type,
      options,
      required: required.has(key),
      def: p.default,
      format: p.format ?? null,
      min: p.minimum ?? null,
      max: p.maximum ?? null,
      minLength: p.minLength ?? null,
      maxLength: p.maxLength ?? null,
    };
  });
}

// What the form holds as the answer's content, or what is wrong with it:
// { content } | { error, key }. `values`: Map of key → string | boolean | option value.
export function elicitAnswer(fields, values) {
  const content = {};
  for (const f of fields) {
    let v = values.get(f.key);
    if (typeof v === 'string') v = v.trim();
    const empty = v === undefined || v === null || v === '';
    if (empty) {
      if (f.required) return { error: `${f.title} is needed`, key: f.key };
      continue;
    }
    if (f.type === 'number' || f.type === 'integer') {
      const n = Number(v);
      if (!Number.isFinite(n) || (f.type === 'integer' && !Number.isInteger(n)))
        return { error: `${f.title} takes ${f.type === 'integer' ? 'a whole number' : 'a number'}`, key: f.key };
      if (f.min !== null && n < f.min) return { error: `${f.title} is at least ${f.min}`, key: f.key };
      if (f.max !== null && n > f.max) return { error: `${f.title} is at most ${f.max}`, key: f.key };
      content[f.key] = n;
    } else if (f.type === 'string') {
      if (f.minLength !== null && v.length < f.minLength)
        return { error: `${f.title} needs at least ${f.minLength} characters`, key: f.key };
      if (f.maxLength !== null && v.length > f.maxLength)
        return { error: `${f.title} takes at most ${f.maxLength} characters`, key: f.key };
      if (f.format === 'email' && !/^[^@\s]+@[^@\s]+$/.test(v))
        return { error: `${f.title} takes an e-mail address`, key: f.key };
      if (f.format === 'uri' && !/^[a-z][a-z0-9+.-]*:/i.test(v))
        return { error: `${f.title} takes a link`, key: f.key };
      content[f.key] = v;
    } else content[f.key] = v;
  }
  return { content };
}

export const isForm = ask =>
  ask?.kind === 'elicitation' &&
  ask.request?.mode !== 'url' &&
  Object.keys(ask.request?.requested_schema?.properties ?? {}).length > 0;

// What the log left out of the strings of a request: the daemon cuts a string over 60,000
// characters in its middle and marks the place (bridge.py `shrink`). The card holds the
// two ends; the call that is approved is whole. Counted over every string, however deep,
// and only where the daemon's cut leaves its mark (tools.js `cutMarks`: a file that holds
// the mark's words is whole).
const CUT_LINE = /^… \[(\d+) characters cut\] …$/;
// (However deep, with no call for each level: format.js `walked`. Not in the names of
// its fields: the daemon cuts none.)
export function cutChars(value) {
  let lacks = 0;
  walked(value, (text, name) => {
    if (!name) for (const cut of cutMarks(text)) lacks += cut.lacks;
  });
  return lacks;
}

// A list too long for a line of the log is cut to its two ends, with an item between
// them that says how many went (bridge.py `lists_cut`: the edits of one call, say). How
// many items the lists of a request lack, however deep; the call that is approved has
// them all.
export function cutItems(value) {
  let lacks = 0;
  walked(
    value,
    () => false,
    items => {
      for (const item of items) if (typeof item === 'string') lacks += Number(ITEMS_CUT.exec(item)?.[1] ?? 0);
    }
  );
  return lacks;
}

// What a card says of a call that is nested deeper than a text with a line for each
// level can show (format.js `asJson`): it is all there, on one line. Null for any other.
export function deepSays(input) {
  const depth = depthOf(input, DEEP);
  return depth > DEEP
    ? `This call is nested more than ${DEEP} levels deep: it is written on one line, all of it, without a line for each level.`
    : null;
}

// What a card says of what the log left out of its request, null for nothing.
export function cutSays(chars, items) {
  const lacks = [
    chars ? `${grouped(chars)} characters in the middle` : null,
    items ? `${grouped(items)} ${items === 1 ? 'item' : 'items'} in the middle of a list` : null,
  ].filter(Boolean);
  if (!lacks.length) return null;
  const one = !chars && items === 1;
  return `${lacks.join(' and ')} ${one ? 'is' : 'are'} not shown. Allowing covers ${one ? 'it' : 'them'} too.`;
}

// The place of a cut said as what it is, not drawn as if it were a line of the text.
export const cutSaid = (runs, text) => {
  const found = CUT_LINE.exec(text);
  return found ? [[`⋯ ${grouped(found[1])} characters not shown ⋯`, 'comment']] : runs;
};

// The keys of a call's input that its card draws, by tool: its heading and its box hold
// them. (A tool not named here has its whole input drawn, as JSON.)
const DRAWN = {
  Bash: ['command', 'description'],
  Edit: ['file_path', 'old_string', 'new_string'],
  MultiEdit: ['file_path', 'edits'],
  Write: ['file_path', 'content'],
  NotebookEdit: ['notebook_path', 'new_source'],
  Read: ['file_path'],
  WebFetch: ['url'],
  WebSearch: ['query'],
};

// What a key that is not drawn says in words: a text, { text, warn }, or null where it
// changes nothing (it is as if it were not there). Any other key is said as it is.
const SAID = {
  dangerouslyDisableSandbox: on =>
    on ? { text: 'Runs outside the sandbox.', warn: true } : null,
  run_in_background: on => (on ? 'Runs in the background.' : null),
  timeout: ms => (typeof ms === 'number' ? `Time limit: ${duration(ms)}.` : undefined),
  replace_all: on => (on ? 'Replaces every occurrence in the file.' : null),
  edit_mode: mode =>
    mode === 'insert'
      ? 'Adds a new cell.'
      : mode === 'delete'
        ? 'Deletes the cell.'
        : mode === 'replace'
          ? null
          : undefined,
};

const VALUE = 200; // characters of a value that is said as it is

// A value as the line that says it has it,
const lineOf = value => (typeof value === 'string' ? value : asJson(value)) ?? '';
// and whether that line says all of it: no longer than the line holds, and written with no
// line break, tab or run of spaces (the line makes one space of each).
const wholeLine = value => {
  const text = lineOf(value);
  return seen(text).length <= VALUE && text.replace(/\s+/g, ' ').trim() === text;
};

// A name of the call's own that the pane has no word for, as a card says it: one line,
// in quotes. As it was written it read as the card's own words: a key named "args: what
// the call hands the script" was a second such row of the Workflow card's box, one with
// line breaks was lines of the card, one worded as a sentence was the card's sentence.
// (Written out first, `seen`: a space of another kind is not made a blank unseen.)
const fieldName = key => `"${oneLine(seen(key), NAMED)}"`;
// …and under a card, where a name stands before its value ("timeout: 5000"): a plain
// word as it is, any other as above.
const PLAIN_NAME = /^[\w.-]{1,80}$/;

function asItIs(name, value) {
  const key = PLAIN_NAME.test(name) ? name : fieldName(name);
  const text = seen(lineOf(value))
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > VALUE
    ? `${key}: ${text.slice(0, VALUE)}… (${grouped(text.length - VALUE)} more characters)`
    : `${key}: ${text}`;
}

// What the card of a Workflow call shows, from its request; null for a call that names no
// script at all (its input is drawn whole, as any other tool's). The call gives the
// script in one of three ways, each a word: written out (`script`), by the name of a
// saved workflow (`name`), or as a file (`scriptPath`).
//   title  the card's question: the name or the file where the script is not written out
//   line   what Claude Code says the run is for, in a line under the question (the
//          request's `description`: the script's own, seen live with 2.1.330)
//   code   what the box holds, as code: the script (`path`: what it is coloured as); for a
//          call without one, what the call hands the script (`args`), as JSON
//   more   what the box holds under that, each part under a row that names it
//          ([{ head, named, text, path }], asks.js `boxRows`): beside a script its `args`,
//          as JSON; and any other word of the call that a line does not say whole
//          (`wholeLine`), as it is written: a name of several lines, a long path.
//          `named`: the part in a word, for the line under the box (`belowSays`); a key
//          the pane does not know is in quotes there and in its row (`fieldName`)
//   drawn  the keys of the input that the title and the box hold: any other is said under
//          the box, as for every card (`unseen`), and is whole there
// The script is shown from its first line, and the box opens to the rest of it as the box
// of a command or of a file does: a person reads what the run would do before it runs.
// The same of everything the run is given: the person says yes to what the card shows,
// so nothing of the call is cut with no way to the rest (`args` beside a script was one
// line of 200 characters). The title is one line: a name with line breaks in it read as
// lines of the card's own ("review?", then "Allow everything"); where the title does not
// say the name or the file whole, it is in the box as well.
const word = value => (typeof value === 'string' && value.trim() ? value : '');
const NAMED = 80; // characters of a name or a path in the title that does not say it whole
export function workflowAsk(req, cwd = '', home = null) {
  const input = req?.input && typeof req.input === 'object' ? req.input : {};
  const [script, name, file] = [word(input.script), word(input.name), word(input.scriptPath)];
  if (!script && !name && !file) return null;
  const titled = script ? 'script' : file ? 'scriptPath' : 'name';
  const given = input.args !== undefined && input.args !== null;
  const drawn = script && !given ? [titled] : [titled, 'args'];
  const more = [];
  if (script && given)
    more.push({
      head: 'args: what the call hands the script',
      named: 'args',
      text: asJson(input.args, 2),
      path: 'args.json',
    });
  // (The script and the args that are in the box already; a script of blanks is no script
  // and is said as any other word.)
  const held = key => (key === 'args' ? drawn.includes(key) : key === 'script' && titled === key);
  for (const [key, value] of Object.entries(input)) {
    if (held(key) || wholeLine(value)) continue;
    const text = typeof value === 'string';
    const named = key === titled ? key : fieldName(key);
    more.push({
      head: key === titled ? `${key}: all of it` : named,
      named,
      text: text ? value : (asJson(value, 2) ?? ''),
      path: text ? '' : 'value.json',
    });
    if (key !== titled) drawn.push(key);
  }
  const short = value => (wholeLine(value) ? value : oneLine(value, NAMED));
  return {
    title: script
      ? 'Run this workflow?'
      : file
        ? `Run the workflow in ${wholeLine(file) ? shortPath(file, cwd, home) : short(file)}?`
        : `Run the workflow ${short(name)}?`,
    line: word(req.description),
    code: script || (given ? asJson(input.args, 2) : ''),
    path: script ? 'workflow.js' : 'args.json',
    more,
    drawn,
  };
}

// A skill an MCP server serves (Claude Code 2.1.330 asks for it as `tool_kind:
// "mcp_skill"`): whether a call is one.
export const skillAsked = req => req?.tool_kind === 'mcp_skill' || Boolean(req?.mcp_skill);

// What the card of such a skill says under its box: [{ text, warn }]. The skill's name
// and the server's are that server's own text, so the heading has neither, each line
// here is the pane's own words around one of them, quoted, cut and written out, and
// the name asked for stands in the box alone (a name could end the sentence it stood
// in and go on as the card's own words, or be long enough to push the rest out of
// sight).
//   - "Skill changed." where Claude Code begins what it says with that (a saved
//     approval names another version): under an organization's sentence for a reason
//     nothing else said so;
//   - the skill Claude Code loads, where that is not the name the call asked for (it
//     finds a skill by its name, the name shown for it, or an alias);
//   - the server and the version, from the request's own fields, where what Claude
//     Code says does not hold them already;
//   - what Claude Code says of the skill (`description`), where the reason under the
//     card (`why`) is not the same sentence;
//   - what the server says of the skill, as its own text.
const CHANGED = 'Skill changed.';
// (In the card's own words: Claude Code's two say neither since when nor why it
// matters; its dialog adds "A saved approval names another version of this skill.")
const CHANGED_SAID = 'This skill changed since it was allowed.';
const SKILL_SAID = 400;
const SKILL_NAMED = 80;
const SKILL_VERSION = 16;
export function skillSays(req, why) {
  if (!skillAsked(req)) return [];
  const raw = value => (typeof value === 'string' ? oneLine(stripAnsi(value), SKILL_SAID) : '');
  // (Quoted, then written out: the other way round the quotes wrote "\\u{202E}".)
  const quoted = (text, max) => seen(JSON.stringify(shortened(text, max)));
  const said = seen(raw(req.description));
  const reason = seen(raw(why));
  const rest = line => (line.startsWith(CHANGED) ? line.slice(CHANGED.length).trim() : line);
  const holds = part => rest(said).includes(part) || reason.includes(part);
  const server = raw(req.mcp_server?.name);
  const version = raw(req.mcp_skill?.version);
  const from = [
    server && !holds(`"${seen(server)}"`) ? `the server ${quoted(server, SKILL_NAMED)}` : '',
    // (Claude Code writes the version's first 15 characters and "…", whatever its
    // length: looked for so, not as a bare part of the sentence: a version "1" was
    // held by "(12 files)", and the card named no version.)
    version && !holds(`${seen(version.slice(0, SKILL_VERSION - 1))}…`)
      ? `version ${seen(shortened(version, SKILL_VERSION))}`
      : '',
  ].filter(Boolean);
  const named = text => text.trim().replace(/^\//, '');
  const loads = raw(req.mcp_skill?.name);
  const told = raw(req.mcp_skill?.server_description);
  return [
    said.startsWith(CHANGED) || reason.startsWith(CHANGED) ? { text: CHANGED_SAID, warn: true } : null,
    loads && named(loads) !== named(raw(req.input?.skill))
      ? { text: `The skill that loads is not the one named above: ${quoted(loads, SKILL_NAMED)}.`, warn: true }
      : null,
    // ("From version 3f2a9c…." where the server was said already read as no sentence.)
    from.length
      ? {
          text: from[0].startsWith('version') ? `Its ${from.join(', ').replace(/^version /, 'version is ')}.` : `From ${from.join(', ')}.`,
          warn: false,
        }
      : null,
    rest(said) && rest(said) !== rest(reason) ? { text: rest(said), warn: false } : null,
    told ? { text: `Text from the server: ${quoted(told, SKILL_SAID)}`, warn: false } : null,
  ].filter(Boolean);
}

// A line under the box of a Workflow call that does not show all its rows at first: what
// it holds under its first part is said, since the rows that name it are not in sight.
export function belowSays(flow, rows) {
  if (!flow?.more.length || rows.length <= CAPS.card) return [];
  const keys = flow.more.map(part => part.named);
  return [
    {
      text: `In the box${flow.code ? ` under the ${flow.path === 'workflow.js' ? 'script' : 'args'}` : ''}, further down: ${keys.join(', ')}.`,
      warn: false,
    },
  ];
}

// What a call holds beside what its card draws, a line for each such key of its input:
// [{ text, warn }]. Nothing that changes what runs is approved unseen (a command outside
// the sandbox, an edit of every occurrence).
export function unseen(name, input) {
  // (A tool or a key may be called what every object has: "constructor".)
  const drawn =
    name === 'Workflow'
      ? (workflowAsk({ input })?.drawn ?? null)
      : Object.hasOwn(DRAWN, name)
        ? DRAWN[name]
        : null;
  if (!drawn) return [];
  const out = [];
  const say = (key, value, lead = '') => {
    const said = Object.hasOwn(SAID, key) ? SAID[key](value) : undefined;
    if (said === null) return;
    const line = said === undefined ? asItIs(key, value) : (said.text ?? said);
    out.push({ text: `${lead}${line}`, warn: Boolean(said?.warn) });
  };
  for (const [key, value] of Object.entries(input ?? {}))
    if (!drawn.includes(key)) say(key, value);
  // Each of several edits has fields of its own.
  if (name === 'MultiEdit' && Array.isArray(input?.edits))
    input.edits.forEach((edit, i) => {
      // (Not of the item that says how many edits the log cut out: it is no edit.)
      if (!edit || typeof edit !== 'object') return;
      for (const [key, value] of Object.entries(edit))
        if (key !== 'old_string' && key !== 'new_string') say(key, value, `Edit ${i + 1}: `);
    });
  return out;
}

// A card's heading names what it asks about whole (a file, however deep its folder), up
// to a length no path has: past that, its two ends and how much is between them.
const HEADING = 300;
export function headed(text, most = HEADING) {
  if (text.length <= most) return text;
  const head = Math.floor(most * 0.4);
  const left = `⋯ ${grouped(text.length - most)} characters not shown ⋯`;
  return `${text.slice(0, head)}${left}${text.slice(head - most)}`;
}

// What Claude Code or a server wrote, as a card draws it: a character that does not
// show, or that turns the ones after it around, is written out (format.js `unhidden`).
// A command then reads as it would run, a path as it is.
export const seen = text => unhidden(text);
