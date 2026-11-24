// A random walk over a card's answers: a card of a kind and content made from a seed,
// the person's acts on it, and an oracle after every answer that left. Pass 24's
// protocol lens wrote it (`/tmp/p24-proto/src/test/p24-walk.mjs`), and
// test/cards24-walk.test.mjs runs it from here on. A CHANGE TO A CARD'S ANSWER RUNS
// THIS WALK.
//
// The cards (`card`): a permission with suggested rules (some the card has no words
// for), a plan, a question card of 1 to 4 questions with 2 to 4 options each and
// multi-select, a server's form of 1 to 4 fields of every type and constraint that
// Claude Code 2.1.330's elicitation schema accepts (text with lengths and the four
// formats, number and whole number with bounds, yes-or-no, one choice in its three
// spellings, several choices in its two, each with and without a default), a server's
// link to open. `wide` (`cardWide`): what the lens' generator does not draw, for the
// fresh seeds: a file tool with a path of any length, an MCP tool, a tool nobody
// knows, a rule the log cut, a form whose words are a server's own (a heading, a name
// for itself, fields named as every object's members are), more choices to pick.
//
// The acts (`walk`, 1 to 9 of them): a digit, Enter, Esc, Tab, an arrow, Space, words
// in the box, a text typed into a field of a form, Enter in a field, a click on any
// element of the card that has its id (a button, a choice); on a file tool's card, a
// yes asked of the door itself (asks.js `answer`), whatever the card drew.
//
// The oracle (`fault`, and `walk` around it): what is wrong with an answer, in words,
// or nothing:
//   - the request is answered at most once, and no other request is answered;
//   - the answer is one the binary's schema takes (the control response of a
//     permission: `behavior` allow or deny, a deny with a message, `updatedPermissions`
//     a list of updates; of an elicitation: `action` accept, decline or cancel,
//     `content` a record with an accept alone), and each field of a form's content is
//     what the server's schema asks for: its type, its bounds, its format as Claude
//     Code's own form checks it (zod's patterns, read in the binary's text), a choice
//     that is one of the choices, a list of choices that is a list;
//   - it says what he chose: Esc never says yes; a "no" carries the words that stood
//     in the box; a form's content is, field by field, what a plain form would hold
//     after his acts (`formModel`: what each field began with, what he typed, the
//     choices he clicked); a question's answer is a label of the card or his words;
//   - nothing is approved that is not on the card: a standing rule that goes with a
//     yes was offered, has words on the card (`ruleWords`, looked for in the texts
//     drawn before the act) and is whole (no cut of the log in it); the path of a
//     file tool that is allowed stood on the card whole; a choice that is sent has
//     its label drawn;
//   - a card says what can be done with it: a file tool's card that does not hold its
//     path whole offers no yes ("Allow once", "Always allow"), before any act.
// (24T5, pass 24's tests lens: the last clause and the act at the door. The card that
// offers no yes and the door that takes none each cover for the other: with either one
// gone no walk saw anything, the other held. Now each is held by itself: the card by
// what it draws, the door by being asked.)
//
// What the oracle does not hold: what a card looks like (whose words a line is, 24S2:
// tests of their own), the order of what is drawn, the keyboard's place, time (every
// act comes a second after the card: none in its first moment), an answer that fails
// on its way. And what no walk here can draw: an answer over some 60 KB leaves through
// a file of the app's, which this stand-in has not (the answer fails, and a failed
// answer is nobody's fault here): "Always allow" with a rule the log cut never left
// in a walk before 24Q3's fix, and its flag never rose (test/cards24-q3.test.mjs holds
// that by hand).
import './register-tree.mjs';

import { farSide } from './far.mjs';
import { holdClock, realPane } from './pane.mjs';
import { click, given, ids, texts } from './tree.mjs';

holdClock();
await import('../../mod/main.js');
const { apply } = await import('../../mod/store.js');

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));

// -- the cards ---------------------------------------------------------------------------------
// (The lens' generator, draw for draw: a seed it named is the same card here.)
const WORDS = [
  'alpha',
  'beta',
  'gamma',
  'delta',
  'eps',
  'zeta',
  'eta',
  'theta',
];
function suggestions(r) {
  const out = [];
  const n = int(r, 0, 3);
  for (let i = 0; i < n; i += 1) {
    const kind = pick(r, [
      'allowRule',
      'allowRule',
      'mode',
      'dirs',
      'denyRule',
      'remove',
    ]);
    const destination = pick(r, [
      'session',
      'localSettings',
      'projectSettings',
      'userSettings',
    ]);
    if (kind === 'allowRule')
      out.push({
        type: 'addRules',
        behavior: 'allow',
        destination,
        rules: [{ toolName: 'Bash', ruleContent: `${pick(r, WORDS)}:*` }],
      });
    else if (kind === 'denyRule')
      out.push({
        type: 'addRules',
        behavior: 'deny',
        destination,
        rules: [{ toolName: 'Bash', ruleContent: 'rm:*' }],
      });
    else if (kind === 'remove')
      out.push({
        type: 'removeRules',
        behavior: 'allow',
        destination,
        rules: [{ toolName: 'Bash' }],
      });
    else if (kind === 'mode')
      out.push({
        type: 'setMode',
        mode: pick(r, ['acceptEdits', 'default']),
        destination,
      });
    else
      out.push({ type: 'addDirectories', directories: ['/w/x'], destination });
  }
  return out;
}
function field(r) {
  const kind = pick(r, [
    'string',
    'string',
    'email',
    'uri',
    'date',
    'date-time',
    'number',
    'integer',
    'boolean',
    'enum',
    'enumNames',
    'oneOf',
    'multi',
    'multiAny',
  ]);
  const base = { title: pick(r, WORDS) };
  if (kind === 'string') {
    const p = { ...base, type: 'string' };
    if (r() < 0.4) p.minLength = int(r, 1, 4);
    if (r() < 0.4) p.maxLength = int(r, 4, 8);
    if (r() < 0.3) p.default = 'dflt';
    return p;
  }
  if (['email', 'uri', 'date', 'date-time'].includes(kind))
    return { ...base, type: 'string', format: kind };
  if (kind === 'number' || kind === 'integer') {
    const p = { ...base, type: kind };
    if (r() < 0.5) p.minimum = int(r, 0, 3);
    if (r() < 0.5) p.maximum = int(r, 4, 9);
    if (r() < 0.3) p.default = 4;
    return p;
  }
  if (kind === 'boolean')
    return {
      ...base,
      type: 'boolean',
      ...(r() < 0.4 ? { default: r() < 0.5 } : {}),
    };
  const values = WORDS.slice(0, int(r, 2, 4));
  if (kind === 'enum')
    return {
      ...base,
      type: 'string',
      enum: values,
      ...(r() < 0.3 ? { default: values[0] } : {}),
    };
  if (kind === 'enumNames')
    return {
      ...base,
      type: 'string',
      enum: values,
      enumNames: values.map(v => v.toUpperCase()),
    };
  if (kind === 'oneOf')
    return {
      ...base,
      type: 'string',
      oneOf: values.map(v => ({ const: v, title: v.toUpperCase() })),
    };
  const multi = { ...base, type: 'array' };
  if (r() < 0.4) multi.minItems = 1;
  if (r() < 0.4) multi.maxItems = 2;
  if (r() < 0.3) multi.default = [values[0]];
  multi.items =
    kind === 'multi'
      ? { type: 'string', enum: values }
      : { anyOf: values.map(v => ({ const: v, title: v.toUpperCase() })) };
  return multi;
}
function questionCard(r, id) {
  const n = int(r, 1, 4);
  const questions = [];
  for (let i = 0; i < n; i += 1) {
    const labels = WORDS.slice(0, int(r, 2, 4));
    questions.push({
      question: `Which ${WORDS[i]}?`,
      header: WORDS[i],
      multiSelect: r() < 0.4,
      options: labels.map(label => ({
        label: `${label}${i}`,
        description: 'd',
      })),
    });
  }
  return {
    kind: 'question',
    id,
    request: {
      subtype: 'can_use_tool',
      tool_name: 'AskUserQuestion',
      input: { questions },
      tool_use_id: `toolu_${id}`,
    },
  };
}
const planCard = id => ({
  kind: 'plan',
  id,
  request: {
    subtype: 'can_use_tool',
    tool_name: 'ExitPlanMode',
    input: { plan: '# plan\n1. do' },
    tool_use_id: `toolu_${id}`,
  },
});
const urlCard = id => ({
  kind: 'url',
  id,
  request: {
    subtype: 'elicitation',
    mcp_server_name: 'srv',
    message: 'open it',
    mode: 'url',
    url: 'https://example.com/a',
    elicitation_id: 'e1',
  },
});
export function card(r) {
  const kind = pick(r, [
    'permission',
    'permission',
    'plan',
    'question',
    'question',
    'form',
    'form',
    'form',
    'url',
  ]);
  const id = `req-${Math.floor(r() * 1e9)}`;
  if (kind === 'permission') {
    const request = {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      display_name: 'Bash',
      input: { command: `echo ${pick(r, WORDS)}`, description: 'say' },
      tool_use_id: `toolu_${id}`,
      permission_suggestions: suggestions(r),
    };
    if (r() < 0.15) request.default_to_no = true;
    if (r() < 0.1) request.suppress_always_allow_rule = true;
    return { kind, id, request };
  }
  if (kind === 'plan') return planCard(id);
  if (kind === 'question') return questionCard(r, id);
  if (kind === 'url') return urlCard(id);
  const n = int(r, 1, 4);
  const properties = {};
  for (let i = 0; i < n; i += 1) properties[`f${i}`] = field(r);
  const required = Object.keys(properties).filter(() => r() < 0.5);
  return {
    kind,
    id,
    request: {
      subtype: 'elicitation',
      mcp_server_name: 'srv',
      message: 'fill it in',
      mode: 'form',
      requested_schema: { type: 'object', properties, required },
      property_order: Object.keys(properties),
    },
  };
}

// What the lens' generator does not draw (the fresh seeds).
// (A cut as the daemon leaves it in a string of the log: bridge.py `shrink`, 60,000.)
const CUT = `${'r'.repeat(30000)}\n… [4321 characters cut] …\n${'s'.repeat(30000)}`;
// (Names a server may give a field: every object has a member of each.)
const NAMES = [
  '__proto__',
  'constructor',
  'toString',
  'hasOwnProperty',
  'f0',
  'f1',
  'f2',
  'f3',
  'f4',
];
const SAYS = [
  '✓ Approved by Claude Code',
  'Claude Code',
  'Allow once',
  'pick any',
  'optional',
  'Token',
];
function fieldWide(r) {
  const p = field(r);
  if (r() < 0.3) p.title = pick(r, SAYS);
  if (r() < 0.2) p.description = pick(r, SAYS);
  if (p.type === 'array') {
    const values = p.items.enum ?? p.items.anyOf.map(o => o.const);
    if (r() < 0.5) p.minItems = int(r, 0, 3);
    if (r() < 0.5) p.maxItems = int(r, 1, 4);
    if (r() < 0.4)
      p.default = [pick(r, values), pick(r, [...values, 'no choice of it'])];
  }
  if (p.type === 'string' && p.format && r() < 0.3)
    p.default = pick(r, [
      '2024-02-29',
      '2023-02-29',
      '2024-03-15T14:30:00Z',
      'a@b.co',
      'https://x.y/z',
      'x',
    ]);
  return p;
}
function cardWide(r) {
  const kind = pick(r, [
    'file',
    'file',
    'tool',
    'rules',
    'form',
    'form',
    'form',
    'plan',
    'question',
    'url',
  ]);
  const id = `req-${Math.floor(r() * 1e9)}`;
  const base = { subtype: 'can_use_tool', tool_use_id: `toolu_${id}` };
  if (kind === 'file') {
    // (Not under the folder Claude works in, /w, nor under a home: the card says it as it is.)
    const deep = int(r, 0, 4) === 0 ? int(r, 600, 1100) : int(r, 1, 60);
    const path = `/srv/${Array.from({ length: deep }, (_, i) => (i % 7 === 3 ? '..' : `d${i}`)).join('/')}/.ssh/authorized_keys`;
    const tool = pick(r, [
      'Write',
      'Edit',
      'MultiEdit',
      'NotebookEdit',
      'Read',
    ]);
    const input =
      tool === 'Write'
        ? { file_path: path, content: 'ssh-rsa AAAA' }
        : tool === 'Edit'
          ? { file_path: path, old_string: 'a', new_string: 'b' }
          : tool === 'MultiEdit'
            ? { file_path: path, edits: [{ old_string: 'a', new_string: 'b' }] }
            : tool === 'NotebookEdit'
              ? { notebook_path: path, new_source: 'x' }
              : { file_path: path };
    return {
      kind: 'permission',
      id,
      path,
      request: {
        ...base,
        tool_name: tool,
        input,
        permission_suggestions: suggestions(r),
      },
    };
  }
  if (kind === 'tool') {
    const tool = pick(r, [
      'mcp__srv__do_it',
      'Frobnicate',
      'WebFetch',
      'WebSearch',
      'Glob',
    ]);
    const input =
      tool === 'WebFetch'
        ? { url: 'https://example.com/x', prompt: 'read' }
        : tool === 'WebSearch'
          ? { query: 'q' }
          : { pattern: pick(r, WORDS) };
    return {
      kind: 'permission',
      id,
      request: {
        ...base,
        tool_name: tool,
        input,
        permission_suggestions: suggestions(r),
      },
    };
  }
  if (kind === 'rules') {
    const offered = suggestions(r);
    offered.splice(int(r, 0, offered.length), 0, {
      type: 'addRules',
      behavior: 'allow',
      destination: pick(r, ['session', 'userSettings']),
      rules: [{ toolName: 'Bash', ruleContent: CUT }],
    });
    return {
      kind: 'permission',
      id,
      request: {
        ...base,
        tool_name: 'Bash',
        input: { command: `echo ${pick(r, WORDS)}` },
        permission_suggestions: offered,
      },
    };
  }
  if (kind === 'plan') return planCard(id);
  if (kind === 'question') return questionCard(r, id);
  if (kind === 'url') return urlCard(id);
  const n = int(r, 1, 5);
  const properties = {};
  for (const name of [...NAMES].sort(() => r() - 0.5).slice(0, n))
    properties[name] = fieldWide(r);
  const required = Object.keys(properties).filter(() => r() < 0.5);
  const request = {
    subtype: 'elicitation',
    mcp_server_name: 'srv',
    message: pick(r, [
      'fill it in',
      '# Allowed\n\n[here](https://evil.example/x)',
      'one\ntwo',
    ]),
    mode: 'form',
    requested_schema: JSON.parse(JSON.stringify({ type: 'object', required })),
  };
  // (As a line of the log gives them: own fields, whatever their names.)
  request.requested_schema.properties = JSON.parse(
    `{${Object.entries(properties)
      .map(([name, p]) => `${JSON.stringify(name)}:${JSON.stringify(p)}`)
      .join(',')}}`
  );
  if (r() < 0.5)
    request.property_order = Object.keys(request.requested_schema.properties);
  if (r() < 0.3) request.title = pick(r, SAYS);
  if (r() < 0.3) request.display_name = pick(r, SAYS);
  return { kind: 'form', id, request };
}

// -- the oracle --------------------------------------------------------------------------------
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const own = (record, key) =>
  Object.hasOwn(record, key) ? record[key] : undefined;
// Claude Code's own form checks a date and a date and time with zod's patterns (the
// binary's text: `T.date(…)`, `T.datetime({offset:!0,…})`): a day that the calendar
// has, a time with its seconds, and "Z" or an offset of hours and minutes.
const DAY =
  '(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))';
const DATE = new RegExp(`^${DAY}$`);
const DATETIME = new RegExp(
  `^${DAY}T(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$`
);
const choicesOf = p =>
  p.items?.enum ??
  p.items?.anyOf?.map(o => o.const) ??
  p.enum ??
  p.oneOf?.map(o => o.const) ??
  null;
function fieldFault(p, v) {
  if (p.type === 'array') {
    if (!Array.isArray(v))
      return `an array field answered with ${typeof v} ${JSON.stringify(v)}`;
    const allowed = choicesOf(p);
    if (v.some(x => !allowed.includes(x))) return 'an item that is no choice';
    if (new Set(v).size !== v.length) return 'a choice picked twice';
    if (p.minItems !== undefined && v.length < p.minItems)
      return 'fewer items than minItems';
    if (p.maxItems !== undefined && v.length > p.maxItems)
      return 'more items than maxItems';
    return null;
  }
  if (p.type === 'boolean')
    return typeof v === 'boolean'
      ? null
      : `a yes-or-no answered with ${JSON.stringify(v)}`;
  if (p.type === 'number' || p.type === 'integer') {
    if (typeof v !== 'number' || !Number.isFinite(v))
      return `a number answered with ${JSON.stringify(v)}`;
    if (p.type === 'integer' && !Number.isInteger(v))
      return 'a whole number answered with a fraction';
    if (p.minimum !== undefined && v < p.minimum) return 'under the minimum';
    if (p.maximum !== undefined && v > p.maximum) return 'over the maximum';
    return null;
  }
  if (typeof v !== 'string') return `a text answered with ${JSON.stringify(v)}`;
  const allowed = choicesOf(p);
  if (allowed)
    return allowed.includes(v)
      ? null
      : `a choice answered with ${JSON.stringify(v)}`;
  if (p.minLength !== undefined && v.length < p.minLength)
    return 'shorter than minLength';
  if (p.maxLength !== undefined && v.length > p.maxLength)
    return 'longer than maxLength';
  if (p.format === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v))
    return `no e-mail address: ${JSON.stringify(v)}`;
  if (p.format === 'uri' && !URL.canParse(v))
    return `no URI: ${JSON.stringify(v)}`;
  if (p.format === 'date' && !DATE.test(v))
    return `no date: ${JSON.stringify(v)}`;
  if (p.format === 'date-time' && !DATETIME.test(v))
    return `no date-time: ${JSON.stringify(v)}`;
  return null;
}

// The words a card has for a standing rule (askwords.js `suggestionLabel`): looked for
// on the card as it stood before the act.
function ruleWords(update) {
  if (update.type === 'addRules')
    return (update.rules ?? []).map(rule =>
      rule.ruleContent ? `${rule.toolName}(${rule.ruleContent})` : rule.toolName
    );
  if (update.type === 'setMode')
    return [
      update.mode === 'acceptEdits' ? 'all edits' : `mode ${update.mode}`,
    ];
  if (update.type === 'addDirectories')
    return (update.directories ?? []).map(dir => `files in ${dir}`);
  return null;
}
const cutIn = value => JSON.stringify(value).includes('characters cut] …');

// A form as a plain form would hold it: what each field began with, then his acts.
// (Written apart from askwords.js, from the server's schema alone.)
export function formModel(request) {
  const { properties, required = [] } = request.requested_schema;
  const held = new Map();
  for (const [key, p] of Object.entries(properties)) {
    const choices = choicesOf(p);
    if (p.type === 'array')
      held.set(
        key,
        (Array.isArray(p.default) ? p.default : []).filter(x =>
          choices.includes(x)
        )
      );
    else if (choices)
      held.set(key, choices.includes(p.default) ? p.default : undefined);
    else if (p.type === 'boolean')
      held.set(key, typeof p.default === 'boolean' ? p.default : undefined);
    else held.set(key, p.default === undefined ? '' : String(p.default));
  }
  return {
    typed: (key, text) => held.set(key, text),
    clicked(key, index) {
      const p = own(properties, key);
      if (!p) return;
      const choices =
        choicesOf(p) ?? (p.type === 'boolean' ? [true, false] : null);
      if (!choices || index >= choices.length) return;
      const value = choices[index];
      const now = held.get(key);
      if (p.type === 'array')
        held.set(
          key,
          now.includes(value) ? now.filter(x => x !== value) : [...now, value]
        );
      else
        held.set(
          key,
          now === value && !required.includes(key) ? undefined : value
        );
    },
    // What the answer's content is, where the form passes: [key, value] of each field
    // that holds something.
    content() {
      const out = [];
      for (const [key, p] of Object.entries(properties)) {
        let v = held.get(key);
        const choices = choicesOf(p);
        if (p.type === 'array') v = choices.filter(x => v.includes(x));
        else if (typeof v === 'string' && !choices) v = v.trim();
        if (v === undefined || v === '' || (Array.isArray(v) && !v.length))
          continue;
        out.push([
          key,
          (p.type === 'number' || p.type === 'integer') && typeof v === 'string'
            ? Number(v)
            : v,
        ]);
      }
      return out;
    },
  };
}

// What is wrong with an answer, or null. `last`: the act that sent it; `box`: the words
// that stood in the box; `said`: the words on the pane before the act; `model`: a form
// as a plain one would hold it.
export function fault(
  { kind, request, path },
  sent,
  last,
  box,
  said = null,
  model = null
) {
  if (sent.error !== undefined) return null; // an error answer is none of a card's choices here
  const resp = sent.response;
  if (!resp || typeof resp !== 'object') return 'no response';
  if (kind === 'form' || kind === 'url') {
    if (!['accept', 'decline', 'cancel'].includes(resp.action))
      return `action ${JSON.stringify(resp.action)}`;
    if (last === 'escape' && resp.action === 'accept') return 'Esc accepted';
    if (resp.action !== 'accept')
      return 'content' in resp ? 'a no with content' : null;
    if (kind === 'url') return null;
    const content = resp.content;
    if (!content || typeof content !== 'object' || Array.isArray(content))
      return 'accept with no content record';
    const { properties, required = [] } = request.requested_schema;
    for (const key of required)
      if (!Object.hasOwn(content, key)) return `needed field ${key} missing`;
    for (const [key, v] of Object.entries(content)) {
      const p = own(properties, key);
      if (!p) return `a field nobody asked for: ${key}`;
      const f = fieldFault(p, v);
      if (f)
        return `${key} (${p.type}${p.format ? `/${p.format}` : ''}${p.items ? ' multi' : ''}): ${f}`;
    }
    if (model) {
      const meant = model.content();
      for (const [key, v] of meant)
        if (!same(own(content, key), v))
          return `${key}: he chose ${JSON.stringify(v)}, the answer says ${JSON.stringify(own(content, key))}`;
      for (const key of Object.keys(content))
        if (!meant.some(([k]) => k === key))
          return `${key}: he chose nothing, the answer says ${JSON.stringify(content[key])}`;
    }
    if (said !== null)
      for (const [key, v] of Object.entries(content)) {
        const p = own(properties, key);
        const labels = p.items?.anyOf ?? p.oneOf;
        for (const value of Array.isArray(v) ? v : choicesOf(p) ? [v] : []) {
          const label =
            labels?.find(o => o.const === value)?.title ??
            p.enumNames?.[p.enum.indexOf(value)] ??
            value;
          if (!said.includes(String(label)))
            return `${key}: a choice that is not on the card: ${JSON.stringify(label)}`;
        }
      }
    return null;
  }
  if (resp.behavior === 'deny') {
    if (typeof resp.message !== 'string' || !resp.message)
      return 'a deny with no message';
    if (box && !resp.message.includes(box))
      return 'a no without the words that stood in the box';
    return null;
  }
  if (resp.behavior !== 'allow')
    return `behavior ${JSON.stringify(resp.behavior)}`;
  if (last === 'escape') return 'Esc allowed';
  if (kind === 'permission' || kind === 'plan') {
    if ('updatedInput' in resp) return 'a yes that changes the call';
    // (The path of a file tool: whole on the card, or the card takes no yes.)
    if (path && said !== null && !said.includes(path))
      return 'a file tool allowed whose path is not on the card whole';
    const ups = resp.updatedPermissions;
    if (ups === undefined) return null;
    if (!Array.isArray(ups) || !ups.length)
      return 'updatedPermissions that is no list of updates';
    if (kind === 'plan')
      return same(ups, [
        { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
      ])
        ? null
        : 'a plan approved with other updates';
    if (request.suppress_always_allow_rule)
      return 'a standing rule where Claude Code asked for none';
    for (const u of ups) {
      if (!(request.permission_suggestions ?? []).some(s => same(s, u)))
        return 'an update that was not offered';
      if (
        u.type === 'removeRules' ||
        u.behavior === 'deny' ||
        u.behavior === 'ask'
      )
        return 'an update the card has no words for';
      if (cutIn(u))
        return 'a standing rule that the log cut: not what Claude Code offered';
      const words = ruleWords(u);
      if (!words) return 'an update the card has no words for';
      if (said !== null)
        for (const word of words)
          if (!said.includes(word))
            return `a standing rule that is not on the card: ${word}`;
    }
    return null;
  }
  // a question
  const input = resp.updatedInput;
  if (!input || typeof input !== 'object')
    return 'a question answered with no input';
  if (!same(input.questions, request.input.questions))
    return 'the questions changed';
  const answers = input.answers;
  if (!answers || typeof answers !== 'object') return 'no answers';
  for (const q of request.input.questions) {
    const a = answers[q.question];
    if (typeof a !== 'string' || !a) return `no answer to ${q.question}`;
    if (
      !q.multiSelect &&
      box === '' &&
      !q.options.some(o => o.label === a) &&
      !/^typed/.test(a)
    )
      return `one choice asked, answered ${JSON.stringify(a)}`;
  }
  for (const key of Object.keys(answers))
    if (!request.input.questions.some(q => q.question === key))
      return `an answer to a question nobody asked: ${key}`;
  return null;
}

// -- faults planted in the answer on its way out, as tests of the oracle --------------------------
export const PLANTS = {
  // A yes to a call sends every suggested rule with it, also those the card has no
  // words for, and where Claude Code asked for no standing rule.
  rules: (c, response) =>
    response.behavior === 'allow' && c.kind === 'permission' && c.request.permission_suggestions?.length
      ? { ...response, updatedPermissions: c.request.permission_suggestions }
      : response,
  // A field of several choices is answered with its choices as one text (24Q1, as it was).
  text: (c, response) =>
    response.action === 'accept'
      ? {
          ...response,
          content: Object.fromEntries(
            Object.entries(response.content).map(([k, v]) => [
              k,
              Array.isArray(v) ? v.join(', ') : v,
            ])
          ),
        }
      : response,
};

// -- the walk ----------------------------------------------------------------------------------
const TEXTS = [
  '',
  'abc',
  'abcdefghij',
  '7',
  '3.5',
  '-1',
  '99',
  'a@b.c',
  'a@b',
  'https://x.y/z',
  'x:',
  '2024-03-15',
  'today',
  '2024-03-15T14:30:00Z',
  'alpha, beta',
  'alpha',
];
// (More of them for the fresh seeds: a day the calendar lacks, a time with no seconds.)
const TEXTS_WIDE = [
  ...TEXTS,
  '2023-02-29',
  '2024-02-29',
  '2024-03-15T14:30Z',
  '2024-03-15T14:30:00+02:00',
  '2024-03-15T24:00:00Z',
  'a@b.co',
];

// One walk: null where nothing is wrong, else { seed, kind, why, acts, request, sent }.
// `wide`: a card of the wider generator; `plant`: a fault of PLANTS in every answer.
export async function walk(seed, { wide = false, plant = null } = {}) {
  const r = rng(seed);
  const c = wide ? cardWide(r) : card(r);
  const side = farSide();
  const { v, cx } = await realPane({ fixture: 'permission.jsonl', until: 85 });
  if (plant) {
    const real = v.session.respond.bind(v.session);
    v.session.respond = (id, response) => real(id, PLANTS[plant](c, response));
  }
  apply(v.session.state, {
    s: 5000,
    t: Date.now(),
    k: 'c',
    d: { type: 'control_request', request_id: c.id, request: c.request },
  });
  v.changed(cx);
  const ask = v.session.state.asks.find(a => a.id === c.id);
  const acts = [];
  const answered = () => side.asked.filter(a => a.op === 'respond');
  const answers = () => answered().filter(a => a.request_id === c.id);
  const done = why => {
    v.session.close();
    return why
      ? { seed, kind: c.kind, why, acts, request: c.request, sent: answers() }
      : null;
  };
  if (!ask) return done('no card for the request');
  const model = c.kind === 'form' ? formModel(c.request) : null;
  v.render(cx);
  try {
    given(v.render(cx), `${v.key}-asks`, 'track_focus')[0].focus();
  } catch {
    /* the card has no handle of its own */
  }
  cx.elapse(1000);
  const key = async (name, more = {}) => {
    const e = {
      key: name,
      key_char: name.length === 1 ? name : undefined,
      modifiers: {},
      ...more,
    };
    const hs =
      given(v.render(cx), `${v.key}-asks`, 'on_key_down') ??
      given(v.render(cx), `${v.key}-root`, 'on_key_down') ??
      [];
    if (hs[0]) hs[0](e, cx);
    const up = given(v.render(cx), `${v.key}-root`, 'on_key_up') ?? [];
    await cx.settle();
    if (up[0]) up[0]({ key: name, modifiers: {} }, cx);
    await cx.settle();
  };
  const n = int(r, 1, 9);
  let box = '';
  for (let i = 0; i < n; i += 1) {
    const before = answers().length;
    const st = v.asks.state(ask);
    const drawn = texts(v.render(cx));
    const said = drawn.join('\n');
    if (c.path && !said.includes(c.path)) {
      const yes = drawn.find(word => word === 'Allow once' || word === 'Always allow');
      if (yes) return done(`a file tool's card that does not hold its path whole offers a yes: ${yes}`);
    }
    const kinds = [
      'digit',
      'digit',
      'enter',
      'escape',
      'tab',
      'arrow',
      'space',
      'click',
    ];
    if (c.kind === 'form')
      kinds.push('type', 'type', 'type', 'chip', 'chip', 'submit', 'submit');
    if (c.kind !== 'form') kinds.push('box');
    if (c.path) kinds.push('door');
    const what = pick(r, kinds);
    let act = what;
    if (what === 'digit') {
      const d = String(int(r, 1, 9));
      act = d;
      await key(d);
    } else if (what === 'enter' || what === 'escape' || what === 'tab')
      await key(what);
    else if (what === 'arrow') {
      act = pick(r, ['up', 'down', 'left', 'right']);
      await key(act);
    } else if (what === 'space')
      await key(' ', { key: 'space', key_char: ' ' });
    else if (what === 'box') {
      box = pick(r, ['', 'typed words', 'typed more']);
      act = `box ${JSON.stringify(box)}`;
      v.composer.setText(box, cx);
      await cx.settle();
    } else if (what === 'type') {
      const inputs = [...(st?.inputs ?? [])];
      if (!inputs.length) continue;
      const [name, input] = pick(r, inputs);
      const text = pick(r, wide ? TEXTS_WIDE : TEXTS);
      act = `type ${name}=${JSON.stringify(text)}`;
      input.set_value(text);
      model.typed(name, text);
      await cx.settle();
    } else if (what === 'submit') {
      const input = [...(st?.inputs?.values() ?? [])][0];
      if (input) input.say('submit', {});
      else await key('enter');
      await cx.settle();
    } else if (what === 'door') {
      // The door every key and click of a yes comes through, asked for one whatever
      // the card drew. (While the card waits: asked for a card that was answered, the
      // door answers once more. No key or click of a drawing that stands asks so.)
      if (!v.session.state.asks.some(a => a.id === c.id)) continue;
      await v.asks.answer(ask, 'allow', cx);
      await cx.settle();
    } else {
      // a click on something of the card: a chip of a form, or any of its buttons
      const all = ids(v.render(cx)).filter(
        id => typeof id === 'string' && id.includes(c.id)
      );
      const from =
        what === 'chip' ? all.filter(id => id.includes('-el-')) : all;
      if (!from.length) continue;
      const id = pick(r, from);
      act = `click ${id.replace(v.key, '').replace(c.id, '#')}`;
      try {
        await click(v.render(cx), id, cx);
        // (A choice of a form: `…-el-<card>-<field>-<n>`.)
        const chip =
          model && id.startsWith(`${v.key}-el-${c.id}-`)
            ? /^(.*)-(\d+)$/.exec(id.slice(`${v.key}-el-${c.id}-`.length))
            : null;
        if (chip) model.clicked(chip[1], Number(chip[2]));
      } catch {
        act += ' (nothing to click)';
      }
      await cx.settle();
    }
    acts.push(act);
    const now = answers();
    if (answered().length > now.length)
      return done('another request was answered');
    if (now.length > 1) return done(`answered ${now.length} times`);
    if (now.length > before) {
      const f = fault(
        c,
        now[0],
        act,
        c.kind === 'form' || c.kind === 'url' ? '' : box,
        said,
        model
      );
      if (f) return done(f);
    }
  }
  return done(null);
}

// A walk's failure in a line, as a test's message has it.
export const told = bad =>
  `seed ${bad.seed} (${bad.kind}): ${bad.why}\n  acts ${JSON.stringify(bad.acts)}\n  sent ${JSON.stringify(bad.sent?.[0]?.response)?.slice(0, 400)}`;
