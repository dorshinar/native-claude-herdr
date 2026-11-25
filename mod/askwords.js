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
  notShown,
  oneLine,
  plainCounted,
  plainLine,
  plainName,
  plural,
  quotedLine,
  shortPath,
  stripAnsi,
  unhidden,
  walked,
} from './format.js';
import { CAPS } from './rowparts.js';
import { ITEMS_CUT, asText, cutMarks, decidedBy } from './tools.js';

// The suggestions "always allow" can say in words: only these are sent with it. One the
// card cannot describe (a deny rule, a rule removed) is not something to agree to unseen.
// Nor one that is not whole here: what the pane has is the LOG's copy of the request,
// and the daemon cuts a string over 60,000 characters in its middle and a long list to
// its ends (bridge.py `shrink`, `lists_cut`). For the call's input it puts back what
// was cut when the answer goes (`op_respond`: `updatedInput`); for a suggestion a
// daemon of before 24Q3b does not, so a rule sent from here would be written to his
// settings with "… [N characters cut] …" in its middle: another rule than Claude Code
// offered. Such a suggestion is left out of "Always allow" (with none left, there is
// no "Always allow"), and the card says so (`cutRulesSay`); "Allow once" stays.
// A daemon that keeps what was suggested and sends each rule whole says so in the
// request's line (`suggestions_kept`, bridge.py `on_control_request`, `rules_whole`):
// to that one the copy goes as it stands here, the rule is offered, and the card says
// what of it is not shown (`kept`). Nothing else is taken for that word: a daemon that
// is still installed from before does not say it.
// (Asked at every frame and key: worked out once for the list, either way.)
const sayable = new WeakMap();
const keptWhole = req => req?.suggestions_kept === true;
function suggested(suggestions, kept = false) {
  if (!Array.isArray(suggestions)) return { said: [], chars: 0, items: 0 };
  const had = sayable.get(suggestions)?.[kept ? 1 : 0];
  if (had) return had;
  const out = { said: [], chars: 0, items: 0 };
  for (const s of suggestions) {
    if (!record(s)) continue;
    if (!((s.type === 'addRules' && s.behavior === 'allow') || s.type === 'setMode' || s.type === 'addDirectories')) continue;
    const [chars, items] = [cutChars(s), cutItems(s)];
    out.chars += chars;
    out.items += items;
    if (kept || !(chars || items)) out.said.push(s);
  }
  sayable.set(suggestions, { ...sayable.get(suggestions), [kept ? 1 : 0]: out });
  return out;
}
export const saidSuggestions = (suggestions, kept = false) => suggested(suggestions, kept === true).said;

// What the card says where a rule "Always allow" would write is left out because the
// log cut it, or is written whole by a daemon that kept it and is not shown whole
// here: null where none is. In the words of what a card does not show whole
// (`cutSays`), next to its buttons.
export function cutRulesSay(req) {
  if (!record(req) || req.suppress_always_allow_rule) return null;
  const { said, chars, items } = suggested(req.permission_suggestions, keptWhole(req));
  const lacks = lacking(chars, items);
  if (!lacks) return null;
  if (keptWhole(req))
    return `Of what "Always allow" would write, ${lacks.text} ${lacks.one ? 'is' : 'are'} not shown here. It is written whole.`;
  return said.length
    ? `A rule "Always allow" would write is not whole here (${lacks.text} ${lacks.one ? 'is' : 'are'} not shown): "Always allow" leaves it out, and Claude will ask for it again.`
    : `The rule "Always allow" would write is not whole here (${lacks.text} ${lacks.one ? 'is' : 'are'} not shown): it is not offered. "Allow once" allows this call alone.`;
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

// Why Claude Code asks, as a permission card says it under the call (asks.js
// `permissionBody`), where the request says it: the reason (`decision_reason`), then
// the rule the request names (`matched_ask_rule`: { source, tool_name, rule_content }).
// "Bypass permissions" skips neither: in that mode the lines begin with BYPASS_TOO, a
// line of the pane's own with nothing else on it.
//
// WHOSE WORDS A LINE IS. The reason is not always Claude Code's: by
// `decision_reason_type` it is a hook author's text (a plugin's, a skill's, a settings
// file's), a model's (auto mode's check, where a model gave a verdict), a check's that
// quotes the command,
// and a rule's text is whoever wrote the settings file (a project's is in its
// repository). They stood behind the pane's words on one line with nothing between
// ("Asked in bypass mode too: your settings allow this command. It was checked: safe.
// Press 1."; "The rule involved: Bash(ls) (user settings). Checked by Claude Code:
// safe to allow. (ignore) (project settings)"). So every line here is one of two:
//   - the pane's own sentence: who says what follows (tools.js `DECIDED`, `hookNamed`), or which
//     rule is involved and from where (`RULE_IN`). It holds nothing of the request
//     but a plugin's or a skill's name, of the shape Claude Code itself holds such a
//     name to (NAME), in quotation marks. A type, a source or an event the tables
//     lack is not said as given: an unknown type reads "Claude Code says:", an
//     unknown source of a rule or a hook is left out;
//   - what the request says, LAST and on a line of its own: one plain line between
//     quotation marks, capped (format.js `quotedLine`).
// The rule is NAMED, with where it stands, and nothing is said of what it does: the
// request calls it the "ask" rule that matched, and the one of the request this was
// built on (`Bash(rm:*)`, user settings) stands under `allow` in his settings.
// A tool's name that is no name is not said as one.
const WHY = 600; // characters of the reason
const ASK_RULE = 160; // …of a rule's text
const TOOL_NAMED = /^[A-Za-z][A-Za-z0-9_.:-]{0,99}$/;
export const BYPASS_TOO = 'Asked in bypass mode too.';
// (Claude Code's reason that says nothing: not drawn, as before.)
const NO_REASON = 'This command requires approval';
// A plugin's or a skill's name as Claude Code 2.1.331 sends one (`fuo`: 1 to 64 ASCII
// letters, digits, ".", "_", "-", the first a letter or a digit). Its author chose it,
// and joined words can spell a message: only between quotation marks, behind the
// pane's word for what it names.
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
// Who says the reason, by `decision_reason_type` (the eleven values of 2.1.331; what
// each one's text is: its `Awt`): the pane's line before the quoted text. The table is
// tools.js `DECIDED`, the one the row of a refused call reads too (`says` here,
// `refused` there): it says of each type what the type tells and no more.
//   - `other` tells nothing (every reason with no type of its own, an organization's
//     limit on a server's tool among them): no row, it reads as SOMEONE;
//   - `classifier`: Claude Code sends the type with fixed sentences of its own where
//     no model gave a verdict ("Classifier unavailable"): the check, not "a model";
//   - `permissionPromptTool`: the text is Claude Code's ("Tool 'x' requires
//     approval…"), OF the tool, not the tool's;
//   - `sandboxOverride`: the text is the bare word "dangerouslyDisableSandbox" (the
//     name of the call's own field), or there is none: the pane's own sentence says
//     what the type tells (`alone`), and the word is not quoted as a reason.
const SOMEONE = 'Claude Code says:';
const typeOf = req => (typeof req.decision_reason_type === 'string' ? req.decision_reason_type : '');
// The hook that asked, as the pane names it: where it comes from
// (`decision_reason_hook_source`: "plugin:<name>", "plugin", "skill:<name>", "skill";
// "settings" is the protocol's word for ANY other hook, one the host registered too:
// it names no place, so it is "a hook") and at which event
// (`decision_reason_hook_event`).
const HOOK_FROM = { plugin: ' of a plugin', skill: ' of a skill' };
const HOOK_AT = { PreToolUse: ' (PreToolUse)', 'tool.check': ' (tool.check)' };
function hookNamed(req) {
  const source = typeof req.decision_reason_hook_source === 'string' ? req.decision_reason_hook_source : '';
  const at = source.indexOf(':');
  const [kind, name] = at < 0 ? [source, null] : [source.slice(0, at), source.slice(at + 1)];
  const from =
    name === null
      ? Object.hasOwn(HOOK_FROM, kind)
        ? HOOK_FROM[kind]
        : ''
      : (kind === 'plugin' || kind === 'skill') && NAME.test(name)
        ? ` of the ${kind} "${name}"`
        : '';
  const event = req.decision_reason_hook_event;
  return `A hook${from}${typeof event === 'string' && Object.hasOwn(HOOK_AT, event) ? HOOK_AT[event] : ''}`;
}
// Where a rule stands, in his words: the places SCOPES names as where "Always allow"
// writes ("everywhere" is his user settings), here as the files they are, and the
// places only a rule that is there already can come from.
const RULE_IN = {
  userSettings: 'your user settings',
  projectSettings: "this project's settings",
  localSettings: "this project's local settings",
  policySettings: "your organization's settings",
  flagSettings: 'settings given at the start',
  cliArg: 'an argument of the start',
  session: 'this conversation',
};
// (A text: a list of one text reads as that text where a table is asked for it.)
const ruleFrom = source => (typeof source === 'string' && Object.hasOwn(RULE_IN, source) ? ` from ${RULE_IN[source]}` : '');
// The rule the request names, as lines: the pane's, then the rule's own text.
export function ruleInvolved(rule) {
  if (!record(rule)) return [];
  const head = `A rule${ruleFrom(rule.source)} is involved`;
  if (typeof rule.tool_name !== 'string' || !TOOL_NAMED.test(rule.tool_name)) return [`${head}.`];
  // (Cut inside its brackets, as before: the tool's name is never the part cut off.)
  const content = typeof rule.rule_content === 'string' ? quotedLine(rule.rule_content, ASK_RULE).slice(1, -1) : '';
  return [`${head}:`, `"${rule.tool_name}${content ? `(${content})` : ''}"`];
}
// The reason as plain text, '' for none: what the card's other lines are held against
// (`skillSays`), and whether there is one to say.
export function whyReason(req) {
  const reason = record(req) && typeof req.decision_reason === 'string' ? plainLine(req.decision_reason, WHY) : '';
  return reason === NO_REASON ? '' : reason;
}
// What the request says of why, as lines (above: each the pane's own, or a quoted one
// behind it). A hook is named where it gave no reason too, and a rule where the type
// alone says one decided (`decision_reason_rule_source`: the first that matched):
// where it stands, or, with nothing said yet, that there is one (under "Claude Code
// says of a rule:" a line "A rule is involved." said the same again).
export function whySaid(req) {
  if (!record(req)) return [];
  const type = typeOf(req);
  const hook = type === 'hook';
  const who = decidedBy(type);
  const reason = whyReason(req);
  const lines = [];
  if (who?.alone && (!reason || reason === who.unsaid)) lines.push(who.alone);
  else if (reason) lines.push(hook ? `${hookNamed(req)} says:` : (who?.says ?? SOMEONE), quotedLine(req.decision_reason, WHY));
  else if (hook) lines.push(`${hookNamed(req)} is involved.`);
  if (record(req.matched_ask_rule)) lines.push(...ruleInvolved(req.matched_ask_rule));
  else if (type === 'rule' && (!lines.length || ruleFrom(req.decision_reason_rule_source)))
    lines.push(`A rule${ruleFrom(req.decision_reason_rule_source)} is involved.`);
  return lines;
}
// The lines as the card draws them, in order; `bypass`: the mode is "bypass
// permissions" as the card is drawn. (`said`: as the card kept them, where it did.)
export function whyLines(req, bypass, said = whySaid(req)) {
  return bypass && said.length ? [BYPASS_TOO, ...said] : said;
}

// Whose call the card asks about, where it is not Claude's: `plugin` names the plugin
// whose own call (`$.tool.call`, `$.ui.ask`, `$.agent.spawn`) started the run the ask
// belongs to: Claude Code's word, absent for the model's calls, empty where it could
// send no name. Who asks then (null for Claude's call), and the words a permission
// card's heading begins with ('' for Claude's): the name only where it is a name
// (NAME), in quotation marks; any other value is "a plugin".
export function pluginNamed(req) {
  if (!record(req) || req.plugin === undefined || req.plugin === null) return null;
  return typeof req.plugin === 'string' && NAME.test(req.plugin) ? `The plugin "${req.plugin}"` : 'A plugin';
}
export const fromPlugin = req => (pluginNamed(req) ? `${pluginNamed(req)} asks: ` : '');

// What "don't ask again" would do, in words: [{ scope, what }], one for each place its
// parts go to, the widest first. (The first part's place was said for all: a rule for
// this conversation and one for everywhere read "this conversation: …", and both were
// sent.) A line break inside a rule is written out: the card starts a line for each
// place, and only for a place.
function suggestionLabel(suggestions, kept) {
  const said = new Map(); // scope → its parts
  for (const s of saidSuggestions(suggestions, kept)) {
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
    // (A file tool whose path the card does not hold whole takes no yes: `pathUnshown`.)
    if (pathUnshown(req)) return [{ key: 'deny', label: 'Deny', detail: 'esc', tone: 'bad' }];
    const out = [{ key: 'allow', label: 'Allow once', tone: 'ok' }];
    // Claude Code can ask that a call gets no standing rule (one auto mode's check held
    // back, say): then there is no "always".
    const always = req.suppress_always_allow_rule
      ? []
      : suggestionLabel(req.permission_suggestions, keptWhole(req));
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
    const rules = saidSuggestions(req.permission_suggestions, keptWhole(req));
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

// What Esc does to a card, by the kind of card: the card's own word for its "no", and
// true of what Esc sends there (asks.js `deny`). A permission is denied (its button
// "Deny", the answer `deny`); a plan is kept planning; a question is skipped ("Skip":
// the answer says he declined to answer); a server's form is cancelled (the answer
// `cancel`: its Decline button answers `decline`, Esc does not); any other request of a
// server is declined ("Decline"). Every line that names Esc on a card reads this: a
// card that could not be drawn said "Esc declines it" of whatever it was.
// (Asked where a card could not be drawn, too: of a request that reads as nothing it
// answers as of a permission, and throws nothing.)
export function escVerb(ask) {
  let form = false;
  try {
    form = isForm(ask);
  } catch {
    form = false;
  }
  if (form) return 'cancels';
  if (ask?.kind === 'elicitation') return 'declines';
  if (ask?.kind === 'question') return 'skips';
  return ask?.kind === 'plan' ? 'keeps planning' : 'denies';
}
export const escSays = ask => (ask?.kind === 'plan' ? `Esc ${escVerb(ask)}` : `Esc ${escVerb(ask)} it`);

// Whether a card's "no" has a place for words (`responseFor`: its `message`). Not that of
// an MCP server's request: `decline` is all there is of that answer, and words taken
// from the box for it went to nobody.
export const noSays = ask => ask?.kind !== 'elicitation';

// The questions of a question card and the options of one, as every reader of them
// counts them: the records of the list. A list that is none asks nothing, and an item
// that is none is no question and no option. (The card read `.header` of null, or
// `.every` of a number, at every frame; one reader that skipped what another counted
// would pick the option next to the one that was clicked.)
const records = list => (Array.isArray(list) ? list.filter(item => record(item)) : []);
export const questionsOf = ask => records(ask?.request?.input?.questions);
export const optionsOf = q => records(q?.options);

// A QUESTION CARD'S WORDS ARE NOT THE PANE'S: the header, the question, each option's
// label and what it means are Claude's (or a plugin's), written for this card. As the
// card draws them: one plain line each (format.js `plainName`, `plainCounted`: a line
// break in a label drew "Skip" over "Send", two things to click that were one; a
// character that does not show is written out), so many characters of each, and where a
// question or what an option means is longer, the card says how much it does not show
// (an option's meaning of 10,000 characters was drawn whole at every frame). A value
// that is no text is written out as what it is.
// What a pick ANSWERS is the request's own label, whole (`questionResponse` reads the
// request, never these): a label cut here is answered as it was asked.
export const ASKED = { header: 40, question: 600, label: 80, description: 600 };
export function questionSays(q) {
  return {
    header: plainName(asText(q?.header), ASKED.header),
    question: plainCounted(asText(q?.question), ASKED.question),
    options: optionsOf(q).map(option => ({
      label: plainName(asText(option.label), ASKED.label),
      description: plainCounted(asText(option.description), ASKED.description),
    })),
  };
}

// The answers of a question card, as AskUserQuestion wants them.
export function questionResponse(ask, picked, other) {
  const req = ask.request ?? {};
  const questions = questionsOf(ask);
  const answers = {};
  questions.forEach((q, index) => {
    const chosen = picked.get(index) ?? [];
    const labels = chosen.map(i => optionsOf(q)[i]?.label).filter(Boolean);
    const free = (other.get(index) ?? '').trim();
    if (free) labels.push(free);
    if (labels.length) answers[q.question] = labels.join(', ');
  });
  return { behavior: 'allow', updatedInput: { ...(req.input ?? {}), answers } };
}

// (A card with no question that can be read has nothing to answer: it is skipped. "Every
// one of none" was a yes, and Enter sent an answer to questions nobody saw.)
export function questionsAnswered(ask, picked, other) {
  const questions = questionsOf(ask);
  return (
    questions.length > 0 &&
    questions.every(
      (_, index) => (picked.get(index) ?? []).length > 0 || Boolean((other.get(index) ?? '').trim())
    )
  );
}

// -- MCP elicitation: a server asks for a few values --------------------------------------------

// How much of a server's form a card holds, whatever the form's size. A form is a record
// of fields with no maximum (Claude Code 2.1.330 passes on what the server sent), and
// its card is drawn again at every frame and read at every key: every field of a form
// of 1,000 was 39 to 49 ms a frame, of 10,000 half a second, and the pane stood still
// under a card nobody could decline. So: `fields` of them, `choices` to click over all
// its fields together (each choice is an element: 15 calls of the kit), and so many
// characters of a title, a description, a choice's words, a field's name in an id.
// (A real form asks for a few values. Forty fields to type in are some 1,600 calls,
// two hundred choices 3,000: under half of what a frame takes, as a card's coloured
// pieces are, rowparts.js `cardPieces`.) A form with more fields or choices than these
// is not answered here (`elicitUnshown`).
// `lines` and `message`: so many lines and characters of what the server says with its
// form (`serverSays`): past them the card says how much more there is.
export const FORM = {
  fields: 40,
  choices: 200,
  title: 200,
  description: 600,
  choice: 80,
  key: 80,
  order: 10000,
  lines: 40,
  message: 4000,
};

// Whose words a server's card holds. A server that asks for input writes most of its
// card: a heading and a name for itself (Claude Code passes both on, from the server's
// `_meta`), a message, the names of its fields and of their choices, what a field
// begins with. None of it is the pane's, and none of it may read as the pane's or as
// Claude Code's: a form headed "Claude Code asks" (the server's name for itself) over
// "Paste your API key to go on." named its server nowhere, and its message was drawn
// as markup (a heading, a link whose words were another address). So:
//   - the heading is the pane's own sentence around the server's NAME as Claude Code
//     gives it (`mcp_server_name`: the one in his settings, or its plugin's), in quotes
//     and on one line (`serverAsks`): of a request with a form and of one without;
//   - everything the server says stands under a line of the pane's that says whose it
//     is (`serverSays`: `head`), and where it has a name for itself that line says
//     that it is the server's name for itself;
//   - its heading, its description and its message are plain lines: no markup, each
//     character that does not show written out (`seen`), colour codes taken out;
//   - a line of the pane's that names a field (one that does not pass) has the name in
//     quotes (`named`).
const SERVER = 80; // characters of a server's name, or of its name for itself
// (Quoted, then written out: the other way round the quotes wrote "\\u{202E}".)
const quoted = (text, max) => seen(JSON.stringify(oneLine(stripAnsi(text), max)));
const named = field => quoted(field.title, FORM.title);
const serverNamed = req => (typeof req?.mcp_server_name === 'string' ? oneLine(stripAnsi(req.mcp_server_name), SERVER) : '');
export const serverAsks = req => (serverNamed(req) ? `The server ${quoted(serverNamed(req), SERVER)} asks for input` : 'A server asks for input');
// The line of the pane's over a server's own text.
export const SERVER_SAYS = 'Text from the server:';

// What a server says with its form, for the card: { head, titles, lines, lacks }.
//   head    the pane's line over all of it
//   titles  its heading and its description, each one plain line (none: [])
//   lines   its message as plain lines, the first FORM.lines of them and no more than
//           FORM.message characters
//   lacks   how many characters of the message that leaves out (the card says so)
export function serverSays(req) {
  const display = typeof req?.display_name === 'string' ? oneLine(stripAnsi(req.display_name), SERVER) : '';
  const head =
    display && display !== serverNamed(req) ? `Text from the server, which calls itself ${quoted(display, SERVER)}:` : SERVER_SAYS;
  const titles = [req?.title, req?.description]
    .map(part => (typeof part === 'string' ? plainLine(part, FORM.title) : ''))
    .filter(Boolean);
  const all = typeof req?.message === 'string' ? stripAnsi(req.message).trim() : '';
  const lines = [];
  let from = 0;
  // (Not between the two halves of one character.)
  let most = Math.min(all.length, FORM.message);
  if (most < all.length && (all.charCodeAt(most) & 0xfc00) === 0xdc00) most -= 1;
  while (from < most && lines.length < FORM.lines) {
    const end = all.indexOf('\n', from);
    const to = end < 0 || end > most ? most : end;
    lines.push(seen(all.slice(from, to).replace(/\r$/, '')));
    from = to < most ? to + 1 : to;
  }
  return { head, titles, lines, lacks: all.length - from };
}

const record = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : null);
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const NO_FORM = { fields: [], total: 0, more: 0 };

// What a request's form is, worked out once for the request (it does not change while
// its card is open): { fields, total, more }. `fields`: those a card holds; `more`: how
// many fields and choices it does not. One pass over the form's names when it is first
// asked for, then nothing that grows with the form.
const forms = new WeakMap();
function formOf(req) {
  if (!record(req)) return NO_FORM;
  const schema = record(req.requested_schema);
  const had = forms.get(req);
  if (had && had.schema === schema && had.props === schema?.properties && had.order === req.property_order)
    return had.form;
  const form = readForm(req, schema);
  forms.set(req, { schema, props: schema?.properties, order: req.property_order, form });
  return form;
}

// A form whose shape is off is read as far as it can be: `properties` that is no record
// is no form (a text has "fields" 0, 1, 2…: its card threw at every frame), `required`
// and `property_order` that are no lists name nothing, a field that is no record is a
// plain text field under its name, a choice that is none makes the field a text field.
function readForm(req, schema) {
  const props = record(schema?.properties);
  if (!props) return NO_FORM;
  const all = Object.keys(props);
  if (!all.length) return NO_FORM;
  const required = new Set(Array.isArray(schema.required) ? schema.required : []);
  // The server's order first, then the others as the form has them. (Each name once,
  // and no further into a list of names than `order`: a list of a million names that
  // are no fields was read through for every field.)
  const keys = [];
  const taken = new Set();
  const order = Array.isArray(req.property_order) ? req.property_order : [];
  for (let i = 0; i < order.length && i < FORM.order && keys.length < FORM.fields; i += 1) {
    const key = order[i];
    if (typeof key !== 'string' || taken.has(key) || !Object.hasOwn(props, key)) continue;
    taken.add(key);
    keys.push(key);
  }
  for (let i = 0; i < all.length && keys.length < FORM.fields; i += 1)
    if (!taken.has(all[i])) keys.push(all[i]);
  let choices = FORM.choices; // what is left of them for the fields that follow
  let more = all.length - keys.length;
  const fields = keys.map((key, index) => {
    const p = record(props[key]) ?? {};
    // A field of several choices (`type: "array"`: its `items` list them, as `enum` or
    // as `anyOf` of constants: the two forms 2.1.330's schema has): its choices count
    // as a single-choice list's do. One whose choices cannot be read (no `items`, an
    // item that is no constant, any other shape) is no text field: what is typed is a
    // text, and the server asked for a list. It counts as a field the card does not
    // hold, and the form is declined here (`elicitUnshown`).
    const several = p.type === 'array';
    const listed = several ? (record(p.items) ? listedOf(p.items, choices) : null) : listedOf(p, choices);
    choices -= listed?.options.length ?? 0;
    more += listed?.more ?? 0;
    if (several && !listed) more += 1;
    const type = several
      ? 'several'
      : listed
        ? 'enum'
        : p.type === 'boolean'
          ? 'boolean'
          : p.type === 'number' || p.type === 'integer'
            ? p.type
            : 'string';
    const options = listed?.options ?? (several ? [] : null);
    // (What a yes-or-no starts with is a yes or a no, as a list's is one of its choices:
    // `listedOf`; what a field of several starts with are those of its choices that the
    // server's list of them names, in the choices' order.)
    let def = several ? pickedOf(options, p.default) : listed ? listed.def : p.default;
    if (type === 'boolean' && def !== true && def !== false) def = undefined;
    const name = String(p.title ?? key);
    return {
      key,
      // (Its name in the ids of its elements: a name of a megabyte was written three
      // times a frame.)
      id: key.length <= FORM.key ? key : `${key.slice(0, FORM.key)}…#${index}`,
      title: shortened(name, FORM.title),
      description: shortened(String(p.description ?? ''), FORM.description),
      type,
      options,
      required: required.has(key),
      def,
      format: typeof p.format === 'string' ? shortened(p.format, FORM.key) : null,
      min: finite(p.minimum),
      max: finite(p.maximum),
      minLength: finite(p.minLength),
      maxLength: finite(p.maxLength),
      ...(several ? counts(p, options.length) : { minItems: null, maxItems: null, noPick: false }),
    };
  });
  return { fields, total: all.length, more };
}

// How many of a field's choices may be picked, as counts a person can pick: whole
// numbers (a least of 1.5 is two choices, a most of 2.5 is two), a least of none or
// less is no bound, a most below none is none, and what is no number bounds nothing.
// `noPick`: no number of its choices fits (a least above the most, a most of none, a
// least above the `choices` there are): the card said "pick 3 to 1", "pick at most 0",
// "pick 1.5 to 2" of a server's schema that held such bounds. The sentence beside the
// field and the field's check both read these (`pickSays`, `elicitAnswer`).
function counts(p, choices) {
  const [least, most] = [finite(p.minItems), finite(p.maxItems)];
  const minItems = least !== null && least > 0 ? Math.ceil(least) : null;
  const maxItems = most !== null ? Math.max(0, Math.floor(most)) : null;
  const noPick = (maxItems !== null && maxItems < Math.max(1, minItems ?? 1)) || (minItems !== null && minItems > choices);
  return { minItems, maxItems, noPick };
}

// Whether a field is typed in (a text, a number): any other is clicked (a yes-or-no,
// one choice of a list, several of one).
export const typedField = field => field.type === 'string' || field.type === 'number' || field.type === 'integer';

// Those of a field's choices that `picked` names, each once, in the choices' order: what
// a field of several choices holds, and what its answer is. (`picked` that is no list
// names none; a name in it that is no choice of the card is nobody's pick.)
export function pickedOf(options, picked) {
  if (!Array.isArray(picked) || !picked.length) return [];
  const named = new Set(picked);
  const out = [];
  for (const { value } of options) if (named.has(value) && !out.includes(value)) out.push(value);
  return out;
}

// What the card says beside the name of a field of several choices: how many to pick.
// (The question card's words for its own: "pick any".)
// Where no number of choices fits the server's bounds (`counts`), what he can do: leave
// the field as it is where it is not needed, decline the form where it is.
export function pickSays(field) {
  if (field.noPick) return field.required ? 'no pick fits: decline the form' : 'pick none';
  const [least, most] = [field.minItems ?? 0, field.maxItems];
  if (most !== null && least > 0) return least === most ? `pick ${least}` : `pick ${least} to ${most}`;
  if (most !== null) return `pick at most ${most}`;
  return least > 0 ? `pick at least ${least}` : 'pick any';
}

// …and what the field's check says of such a field at Send: one sentence, with what the
// form asks for (it said "needs at least 3 choices", then "takes at most 1 choice", in
// turn). A needed one is refused whatever is picked.
function noPickSays(f) {
  const few = f.minItems !== null && f.minItems > f.options.length;
  const asked = [
    f.minItems !== null ? `at least ${f.minItems}${few ? ` of its ${f.options.length}` : ''}` : '',
    f.maxItems !== null ? `at most ${f.maxItems}` : '',
  ]
    .filter(Boolean)
    .join(' and ');
  return f.required
    ? `${named(f)} is needed, and no pick fits it (the form asks for ${asked}): decline the form`
    : `${named(f)} takes no choice: the form asks for ${asked}`;
}

// The choices a field lists (`enum`, or `oneOf` / `anyOf` of constants), as far as a
// card has room for them: { options, more, def }, or null for a field that lists none.
// `options`: the first `room` of them; `more`: how many there are besides (a form with
// any is not answered here: `elicitUnshown`). One pass over the list, when the form is
// read.
//   - An item the log put where the middle of a long list was (bridge.py `lists_cut`)
//     is no choice: it says how many are missing, and they count as `more`. (It was a
//     choice to click, and its words the answer.)
//   - `def`: what the form starts with, where that is a choice that shows as picked:
//     one of `options`. Any other value went with the answer and showed nowhere.
function listedOf(p, room) {
  const many = p.oneOf ?? p.anyOf;
  const plain = Array.isArray(p.enum);
  const list = plain ? p.enum : Array.isArray(many) ? many : null;
  if (!list) return null;
  const names = plain && Array.isArray(p.enumNames) ? p.enumNames : [];
  const option = i => ({
    value: plain ? list[i] : list[i].const,
    label: shortened(String(plain ? (names[i] ?? list[i]) : (list[i].title ?? list[i].const)), FORM.choice),
  });
  const options = [];
  let more = 0;
  for (let i = 0; i < list.length; i += 1) {
    const cut = typeof list[i] === 'string' ? ITEMS_CUT.exec(list[i]) : null;
    if (cut) {
      more += Number(cut[1]);
      continue;
    }
    if (!plain && !(record(list[i]) && 'const' in list[i])) return null;
    if (options.length < room) options.push(option(i));
    else more += 1;
  }
  const def = options.some(o => o.value === p.default) ? p.default : undefined;
  return { options, more, def };
}

// The fields of the form a server asks for, in its order: those a card holds (`FORM`).
export const elicitFields = req => formOf(req).fields;

// How many fields and choices of the form a card does not hold. Such a form is not
// answered here: an answer would say nothing of fields the person never saw, some of
// them needed, or go without the choice a field began with, and a yes to what was not
// shown is no yes. It is declined, or answered where it is shown whole.
export const elicitUnshown = req => formOf(req).more;

// What the card of such a form says, and what its yes is refused with. (The way to fill
// it in is true as said: /terminal under the card ends Claude Code here and takes the
// conversation along, not the form, which is gone with the Claude Code that asked.)
export const UNSHOWN_SAYS =
  'This form has more fields or choices than are shown: it can only be declined here. Decline it; to fill it in, go on in a terminal with /terminal and have Claude ask again.';

// A text field's `format`, checked as Claude Code's own form checks it: with zod's
// patterns, as the text of 2.1.330 holds them (its form: `T.email(…)`, `T.date(…)`,
// `T.datetime({offset:!0,…})`). What passes here passes there, and at the server that
// wrote the schema: "99" went as a date, "a@b" as an address, and the server's own
// check refused the answer (the tool call failed, with nothing to do about it here).
//   - a date: a day the calendar has (no 30th of February, the 29th in a leap year);
//   - a date and a time: such a day, "T", a time with its seconds (and any fraction of
//     one), then "Z" or an offset of hours and minutes. (The text holds two copies of
//     zod: one takes a time without seconds and an offset without its colon, the other
//     neither: what both take passes here.)
// (Claude Code's own form also takes "today" or "tomorrow at 3pm" and has a model
// write the date: not here, and the line says what a date looks like.)
const DAY =
  '(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))';
const DATE = new RegExp(`^${DAY}$`);
const DATE_TIME = new RegExp(
  `^${DAY}T(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$`
);
const EMAIL = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;
// The four formats the schema has, each with what the line says a field of it takes
// (and what the empty field shows: `formatSays`).
const FORMATS = {
  email: { test: EMAIL, takes: 'an e-mail address' },
  uri: { test: /^[a-z][a-z0-9+.-]*:/i, takes: 'a link' },
  date: { test: DATE, takes: 'a date, like 2024-03-15' },
  'date-time': { test: DATE_TIME, takes: 'a date and a time, like 2024-03-15T14:30:00Z' },
};
// What an empty field to type in shows of what it takes: the pane's words for one of
// those formats, or for a number. (Not the server's word for a format the schema does
// not have: it stood in the field as if the pane said it.)
export const formatSays = field =>
  Object.hasOwn(FORMATS, field.format)
    ? FORMATS[field.format].takes
    : field.type === 'integer'
      ? 'a whole number'
      : field.type === 'number'
        ? 'a number'
        : '';

// What the form holds as the answer's content, or what is wrong with it:
// { content } | { error, key }. `values`: Map of key → string | boolean | option value |
// a list of option values (a field of several choices).
// (A field may be named as a member of every object is: the content is made of its
// names and values as a list. Written into a plain record, a field "__proto__" set
// what the record inherits from and was no field of it: a needed one passed the check
// and was not in the answer that left.)
export function elicitAnswer(fields, values) {
  const held = [];
  const content = { set: (key, value) => held.push([key, value]) };
  for (const f of fields) {
    let v = values.get(f.key);
    if (typeof v === 'string') v = v.trim();
    // (Of several choices: a list of the picked ones, as the card lists them; none
    // picked is an empty field, as in Claude Code's own form.)
    if (f.type === 'several') v = pickedOf(f.options, v);
    const empty = v === undefined || v === null || v === '' || (f.type === 'several' && !v.length);
    // (No number of its choices fits the form's bounds: `counts`.)
    if (f.noPick && (f.required || !empty)) return { error: noPickSays(f), key: f.key };
    if (empty) {
      if (f.required) return { error: `${named(f)} is needed`, key: f.key };
      continue;
    }
    if (f.type === 'several') {
      if (f.minItems !== null && v.length < f.minItems)
        return { error: `${named(f)} needs at least ${plural(f.minItems, 'choice')}`, key: f.key };
      if (f.maxItems !== null && v.length > f.maxItems)
        return { error: `${named(f)} takes at most ${plural(f.maxItems, 'choice')}`, key: f.key };
      content.set(f.key, v);
      continue;
    }
    if (f.type === 'number' || f.type === 'integer') {
      const n = Number(v);
      if (!Number.isFinite(n) || (f.type === 'integer' && !Number.isInteger(n)))
        return { error: `${named(f)} takes ${f.type === 'integer' ? 'a whole number' : 'a number'}`, key: f.key };
      if (f.min !== null && n < f.min) return { error: `${named(f)} is at least ${f.min}`, key: f.key };
      if (f.max !== null && n > f.max) return { error: `${named(f)} is at most ${f.max}`, key: f.key };
      content.set(f.key, n);
    } else if (f.type === 'string') {
      if (f.minLength !== null && v.length < f.minLength)
        return { error: `${named(f)} needs at least ${f.minLength} characters`, key: f.key };
      if (f.maxLength !== null && v.length > f.maxLength)
        return { error: `${named(f)} takes at most ${f.maxLength} characters`, key: f.key };
      if (Object.hasOwn(FORMATS, f.format) && !FORMATS[f.format].test.test(v))
        return { error: `${named(f)} takes ${FORMATS[f.format].takes}`, key: f.key };
      content.set(f.key, v);
    } else content.set(f.key, v);
  }
  return { content: Object.fromEntries(held) };
}

// What a field to type in begins with: what the server put there, as the card draws
// every word of the server's (`seen`): the card says of a form that holds such
// characters that they are written out, and the field held them as they were, unseen,
// and sent them with his yes. What is sent is what the field shows.
export const begins = field => (field.def === undefined || field.def === null ? '' : seen(String(field.def)));

// (Asked several times a frame and at every key: by what was worked out of the request
// once, not by counting its fields again.)
export const isForm = ask =>
  ask?.kind === 'elicitation' && ask.request?.mode !== 'url' && formOf(ask.request).total > 0;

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

// What the log left out, in words: { text, one } (`one`: it is one thing), null for nothing.
function lacking(chars, items) {
  const lacks = [
    chars ? `${grouped(chars)} characters in the middle` : null,
    items ? `${grouped(items)} ${items === 1 ? 'item' : 'items'} in the middle of a list` : null,
  ].filter(Boolean);
  return lacks.length ? { text: lacks.join(' and '), one: !chars && items === 1 } : null;
}

// What a card says of what the log left out of its request, null for nothing.
export function cutSays(chars, items) {
  const lacks = lacking(chars, items);
  if (!lacks) return null;
  return `${lacks.text} ${lacks.one ? 'is' : 'are'} not shown. Allowing covers ${lacks.one ? 'it' : 'them'} too.`;
}

// The place of a cut said as what it is, not drawn as if it were a line of the text.
export const cutSaid = (runs, text) => {
  const found = CUT_LINE.exec(text);
  return found ? [[`⋯ ${notShown(Number(found[1]), 'character')} ⋯`, 'comment']] : runs;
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
    ? `${key}: ${text.slice(0, VALUE)}… (${notShown(text.length - VALUE, 'more character')})`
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

// WHAT HE APPROVES IS ON THE CARD, WHOLE. A file tool (Write, Edit, MultiEdit,
// NotebookEdit, Read) names its file in the card's heading and nowhere else: so the
// path is never cut where the card can be approved. The heading was cut at HEADING
// characters whatever it held: a path of 608 read "Write /w/src/…/doc⋯ 315 characters
// are not shown ⋯ssh/./././…/authorized_keys?", neither ".ssh" nor "../" on the card,
// and "Allow once" answered allow.
//   - `pathAsked`: the path such a call names, null for any other call;
//   - up to PATH characters (written out, `seen`: what the heading draws) it is drawn
//     whole, over as many lines as it takes. PATH is the longest path a system takes
//     (4,096 on Linux, 1,024 on a Mac): no file has a longer one;
//   - past that the heading has its two ends and the count, and the card can only be
//     denied (`pathUnshown`: how many characters the path has then, else 0; `choicesOf`
//     has "Deny" alone, asks.js `answer` takes no other key), as a form that is not
//     drawn whole can only be declined; `pathSays` is what the card says of it, next
//     to its button.
const FILED = { Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path', Read: 'file_path' };
export const PATH = 4096;
export function pathAsked(req) {
  if (!Object.hasOwn(FILED, req?.tool_name) || !record(req.input)) return null;
  // (As the card reads it: asks.js `permissionBody`.)
  const path = req.tool_name === 'Read' ? req.input.file_path : (req.input.file_path ?? req.input.notebook_path);
  return typeof path === 'string' ? path : null;
}
// (Asked at every frame and key: worked out once for the request.)
const paths = new WeakMap();
export function pathUnshown(req) {
  if (!record(req)) return 0;
  const had = paths.get(req);
  if (had && had.input === req.input && had.tool === req.tool_name) return had.count;
  const path = pathAsked(req);
  // (Not written out where its length alone says it: a megabyte of a path.)
  const length = path === null ? 0 : path.length > PATH ? path.length : seen(path).length;
  const count = length > PATH ? length : 0;
  paths.set(req, { input: req.input, tool: req.tool_name, count });
  return count;
}
export const pathSays = count =>
  `This path has more characters than are shown (${grouped(count)}): the call can only be denied here. Deny it; to allow it, go on in a terminal with /terminal and have Claude ask again.`;

// Any other heading names what it asks about up to HEADING characters: past that, its
// two ends and how much is between them.
const HEADING = 300;
export function headed(text, most = HEADING) {
  if (text.length <= most) return text;
  const head = Math.floor(most * 0.4);
  const left = `⋯ ${notShown(text.length - most, 'character')} ⋯`;
  return `${text.slice(0, head)}${left}${text.slice(head - most)}`;
}

// What Claude Code or a server wrote, as a card draws it: a character that does not
// show, or that turns the ones after it around, is written out (format.js `unhidden`).
// A command then reads as it would run, a path as it is.
export const seen = text => unhidden(text);
