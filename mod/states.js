// What the stream's rarer states say to the person, in plain words: plan limits, retries,
// login trouble, a process that ended. Pure: the store and the view call these.
import { oneLine, span } from './format.js';
import { FAULT_LISTED, isBusy } from './store.js';

const WINDOWS = {
  five_hour: '5 hour',
  seven_day: 'weekly',
  seven_day_opus: 'weekly Opus',
  seven_day_sonnet: 'weekly Sonnet',
  seven_day_overage_included: 'weekly',
  overage: 'extra usage',
};

// A line for a change in the plan's limits: { level, text }, or null when the news is none
// (still allowed, or the same warning again). `info` is a rate_limit_event's
// rate_limit_info, `before` the one before it, `now` the event's time in ms.
// resetsAt is epoch seconds; utilization a fraction (0 to 1, more when past the cap).
export function limitNote(info, before, now) {
  if (!info?.status || info.status === 'allowed') return null;
  if (
    before?.status === info.status &&
    before?.rateLimitType === info.rateLimitType
  )
    return null;
  const name = WINDOWS[info.rateLimitType];
  const limit = name ? `the ${name} limit` : 'a usage limit';
  const left = info.resetsAt ? info.resetsAt * 1000 - now : 0;
  const resets = left > 0 ? `resets in ${span(left)}` : '';
  if (info.status === 'rejected') {
    const extra = info.isUsingOverage ? 'now on extra usage' : '';
    return {
      level: info.isUsingOverage ? 'warning' : 'error',
      text: `Reached ${limit}${[extra, resets]
        .filter(Boolean)
        .map(x => `, ${x}`)
        .join('')}`,
    };
  }
  const used =
    typeof info.utilization === 'number'
      ? ` (${Math.round(info.utilization * 100)}% used)`
      : '';
  return {
    level: 'warning',
    text: `Close to ${limit}${used}${resets ? `, ${resets}` : ''}`,
  };
}

const CAUSES = {
  authentication_failed: 'not logged in',
  oauth_org_not_allowed: 'this login is not allowed here',
  account_on_hold: 'the account is on hold',
  verification_required: 'the account needs to be verified',
  billing_error: 'the usage limit is reached',
  rate_limit: 'rate limited',
  overloaded: 'the API is overloaded',
  invalid_request: 'the request was refused',
  model_not_found: 'the model was not found',
  server_error: 'the API had an error',
  max_output_tokens: 'the answer hit its length limit',
  cloud_credential_error: 'the cloud credentials are not available',
};

// Why a request is tried again. `code` is api_retry's `error` (a closed set of names),
// `status` its HTTP status: null when no answer came at all.
export function retryCause(code, status) {
  const known = CAUSES[code];
  if (known)
    return status && code === 'server_error'
      ? `${known} (HTTP ${status})`
      : known;
  return status ? `HTTP ${status}` : 'no answer from the API';
}

// What to do about a failed request, by the code on its message; null when the message
// says all there is. The pane has no /login: that is the terminal's.
export function errorHelp(code, text) {
  switch (code) {
    case 'authentication_failed':
      return "Nobody is logged in to Claude Code on Claude's machine. /terminal opens it in a terminal: log in there with /login, then send the message again.";
    case 'oauth_org_not_allowed':
      return 'This login cannot be used here. /terminal opens Claude Code in a terminal: /login there with another account.';
    case 'account_on_hold':
    case 'verification_required':
      return 'The account needs attention before it can be used: /terminal opens Claude Code in a terminal, which says what to do.';
    case 'cloud_credential_error':
      return 'The cloud credentials (Vertex, Bedrock) are missing or have expired. Refresh them in a terminal, then send the message again.';
    case 'billing_error':
      return 'The plan has no usage left for now: /usage shows the limits and when they reset.';
    case 'rate_limit':
      return 'Wait, then send the message again. /usage shows the plan\'s limits and when they reset.';
    case 'overloaded':
    case 'server_error':
      return 'The trouble is on the API side and usually passes: try again in a moment.';
    case 'model_not_found':
      return 'This model is not available here: /model picks another.';
    case 'invalid_request':
      return /too long|too large|exceeds|token limit/i.test(String(text ?? ''))
        ? 'The conversation no longer fits: /compact shortens it, /clear starts a new one.'
        : null;
    default:
      return null;
  }
}

// Why Claude Code's process ended, when its last words say so: { title, help }, or null
// (then the exit code and those words are all there is). `exit` is { code, error, stderr }.
export function exitHelp(exit) {
  const said = (exit?.stderr ?? []).join('\n');
  if (
    /not logged in|\/login|claude auth login|authentication required|sign in again|oauth token|invalid api key|invalid auth token|authentication_error/i.test(
      said
    )
  )
    return {
      title: 'Claude Code stopped: nobody is logged in',
      help: '/terminal opens Claude Code in a terminal. Log in there with /login, then press Restart here.',
    };
  if (
    /could not load .*credentials|default credentials|reauth|invalid_grant|invalid_rapt|gcloud auth|aws sso login|token (?:has |is )?expired|security token/i.test(
      said
    )
  )
    return {
      title:
        'Claude Code stopped: the cloud credentials are missing or have expired',
      help: 'Refresh them in a terminal (the same way as for the terminal Claude Code), then press Restart.',
    };
  return null;
}

// Whether Claude Code ended with an error under a helper that lives on. (An exit code a
// helper left behind when it ended too says nothing: it ends Claude Code itself.)
export const exitedBadly = run =>
  run.state === 'exited' && run.exit?.code !== 0 && run.exit?.code !== null && run.exit?.code !== undefined;

// How a conversation stands, in one word: the first of these that holds. The header's
// dot and word, the greeting, the note under the conversation, "/status" and Herdr's
// word for the pane each say it in their own way (`STANDS`, main.js); none of them works
// it out again.
//   offline     Claude's machine is not reached
//   connecting  it is being reached, or the log is being read anew
//   frozen      the helper's process is stopped: nothing reaches it until it is continued
//   terminal    the conversation went on in a terminal: nothing of it runs here, whatever
//               its helper does or its log left running
//   failed      Claude Code ended with an error, or did not start
//   cut         helper and Claude Code were ended from outside in the middle of a turn
//   asleep      no helper runs, or Claude Code ended by itself: until a message wakes it
//   unstarted   the folder waits for the person's word: Claude Code was not started
//   asking      Claude waits for an answer
//   working     a turn is under way
//   starting    Claude Code was started and has said nothing yet
//   rest        nothing is under way
// `link: false` passes over the first two: how it stood when it was last heard of (a link
// that drops under a turn says nothing of the turn).
// `session`: its `link`, `frozen`, and the `state` read from the log (transport.js).
export function standsAs(session, { link = true } = {}) {
  const at = session.link;
  if (link && (at === 'offline' || at === 'connecting')) return at;
  const s = session.state;
  const run = s.run;
  const gone = at === 'stopped' || run.state === 'exited';
  if (session.frozen && !gone) return 'frozen';
  if (run.handedOff) return 'terminal';
  if (exitedBadly(run) || (gone && run.exit?.error)) return 'failed';
  if (gone) return run.cut ? 'cut' : 'asleep';
  if (run.untrusted) return 'unstarted';
  if (s.asks.length) return 'asking';
  if (isBusy(s)) return 'working';
  return run.state === 'starting' ? 'starting' : 'rest';
}

// A conversation that is not being read ("offline"), as the two places that say so say
// it: the note under a pane's rows (`note`) and the greeting of an empty pane (`title`,
// and `detail` under it). By what keeps it from being read (transport.js `away`): only
// a link that is down is "Not connected"; where Claude's machine answered and the
// answer was no answer to a read, or the pane's own code threw under the reading, the
// link is there and the conversation is not read. That it is tried again is said here,
// once (the session's words say only what happened). A fault of the pane's own is
// listed in "/status": said where it is the pane's.
const AWAY = {
  link: { head: 'Not connected', title: 'Cannot reach Claude Code', back: 'when the link is back' },
  read: { head: 'Not reading the conversation', title: 'Cannot read the conversation', back: 'once it is read again' },
};
export function awaySays(session) {
  const { head, title, back } = !session.away || session.away === 'link' ? AWAY.link : AWAY.read;
  const why = session.error ? oneLine(session.error, 200) : '';
  const look = session.away === 'own' ? ` ${FAULT_LISTED}` : '';
  return {
    title,
    detail: why ? `${session.error}${look && `.${look}`}` : '',
    note: `${head}${why ? `: ${why}` : ''}.${look} Trying again; what Claude does meanwhile shows ${back}.`,
  };
}

// What is made of each word: `says` beside the header's dot, `tone` the dot's colour (a
// name of the theme's), `herdr` Herdr's word for the pane ("blocked": nothing goes on
// until the person does something).
// `unseen`: Herdr's word only until the person has looked at the pane, and "idle" from
// then on (main.js `standing`). A turn cut off from outside (the machine's memory guard
// took helper and Claude Code) or a Claude Code that ended with an error was "idle":
// after "working" Herdr shows that as "Done" and rings for it as for a turn that
// finished, while the pane's own head says "cut off".
export const STANDS = {
  offline: { says: 'offline', tone: 'bad', herdr: 'idle' },
  connecting: { says: 'connecting', tone: 'warn', herdr: 'idle' },
  frozen: { says: 'process stopped', tone: 'warn', herdr: 'blocked' },
  terminal: { says: 'in a terminal', tone: 'dim', herdr: 'idle' },
  failed: { says: 'stopped', tone: 'bad', herdr: 'blocked', unseen: true },
  cut: { says: 'cut off', tone: 'warn', herdr: 'blocked', unseen: true },
  asleep: { says: 'asleep', tone: 'dim', herdr: 'idle' },
  unstarted: { says: 'not started', tone: 'dim', herdr: 'blocked' },
  asking: { says: 'needs you', tone: 'blocked', herdr: 'blocked' },
  working: { says: 'working', tone: 'working', herdr: 'working' },
  starting: { says: '', tone: 'ok', herdr: 'idle' },
  rest: { says: '', tone: 'ok', herdr: 'idle' },
};

// True once the pane knows how its conversation stands now: its log was read to its end.
// Until then `standsAs` speaks of the past. A log longer than one answer comes in pieces
// (`behind`), and each piece ends where the conversation once stood: in a turn, at a
// card (a 7.7 MB log stood "working" at 15 of its 21 piece ends, and is at rest). A log
// nobody writes (`deadLog`) ends where its daemon was when it went, and what became of
// a turn it left there is said a moment after the last piece (transport.js
// `sleepUntilWoken`: the link is "stopped" from then on; a read that fails in that
// moment leaves it "offline", the word on the turn still to come). Nothing of the past is told
// to Herdr: not under the shared key (main.js `publish`), not through the stand-in
// (agent.js `tick`), which would ring "Done" for a conversation that is at rest.
export const readToEnd = session =>
  Boolean(session.snapshotAt) && !session.behind && !(session.deadLog && session.link !== 'stopped');

// The link's word for "/status": the header's where the link is no more (it read
// "stopped" under a header that said "asleep").
export const linkSays = session =>
  session.link === 'stopped' ? STANDS[standsAs(session)].says : session.link;

// The addresses in the lines a login command printed, for the person to open.
export function linksIn(lines) {
  const found = [];
  for (const line of lines ?? [])
    for (const m of String(line).matchAll(/https?:\/\/[^\s<>"')\]]+/g))
      if (!found.includes(m[0])) found.push(m[0]);
  return found;
}

// A recorded answer to get_usage with its reset times moved as far from `now` as they
// stood from its `recorded_at`, so that a recording shows as it did when it was made.
export function rebaseUsage(info, now) {
  const then = Date.parse(info?.recorded_at ?? '');
  if (!Number.isFinite(then) || !info.rate_limits) return info;
  const move = w => {
    const at = Date.parse(w?.resets_at ?? '');
    return Number.isFinite(at) ? { ...w, resets_at: new Date(at + now - then).toISOString() } : w;
  };
  const limits = {};
  for (const [key, value] of Object.entries(info.rate_limits))
    limits[key] = Array.isArray(value) ? value.map(move) : move(value);
  return { ...info, rate_limits: limits };
}
