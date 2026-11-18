// A far side for a test: what a slot's daemon and the bridge's one-shot commands answer,
// and what was asked of them, in order.
//   control: { <subtype>: answer | (request) => answer }   Claude Code's answers
//     (TIMEOUT: none came in time; REFUSED(text, code): an error answer)
//   bridge: { <verb>: answer | (args) => answer | Error }  `bridge.py <verb> …`
//   daemon: 'live' | 'dead' (no process: a send says so until `ensure` was asked for)
//   ops: { <op>: reply | (cmd) => reply }                   the daemon's own commands
export const TIMEOUT = Symbol('timeout');
export const REFUSED = (error, code) => ({ refused: error, code });
// A call the app dropped: it never answers (the session's own deadline ends it).
export const LOST = Symbol('lost');

export function farSide({
  control = {},
  bridge = {},
  daemon = 'live',
  ops = {},
} = {}) {
  const far = { asked: [], daemon };
  const out = value => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
  const answer = (from, key, arg) => {
    const value = typeof from[key] === 'function' ? from[key](arg) : from[key];
    return value;
  };
  globalThis.__hc = async () => ({ code: 0, stdout: '{}', stderr: '' });
  globalThis.__exec = async (_cmd, args) => {
    if (args.includes('-S')) {
      if (args.includes('--wait'))
        return {
          code: 0,
          stdout: `{"from":0,"o":0,"alive":${far.daemon === 'live'},"g":0}\n`,
          stderr: '',
        };
      const cmd = JSON.parse(Buffer.from(args[5], 'base64').toString());
      far.asked.push({ to: 'daemon', ...cmd });
      if (far.daemon !== 'live')
        return out({ ok: false, error: 'bridge is not running', dead: true });
      if (cmd.op === 'control') {
        const said = answer(control, cmd.request?.subtype, cmd.request);
        if (said === LOST) return new Promise(() => {});
        if (said === TIMEOUT)
          return out({
            ok: true,
            request_id: 'r',
            response: null,
            timeout: true,
          });
        if (said?.refused)
          return out({
            ok: true,
            response: {
              subtype: 'error',
              error: said.refused,
              error_code: said.code,
            },
          });
        return out({
          ok: true,
          response: { subtype: 'success', response: said ?? {} },
        });
      }
      return out(answer(ops, cmd.op, cmd) ?? { ok: true });
    }
    // The bridge itself: `python3 -I -c <runner> <path> <verb> …`; before that, its install.
    if (!String(args[3] ?? '').endsWith('.py'))
      return { code: 0, stdout: '/x/bridge_abc.py', stderr: '' };
    const verb = args[4];
    far.asked.push({ to: 'bridge', verb, args: args.slice(5) });
    if (verb === 'ensure') {
      far.daemon = 'live';
      return out({ started: false, meta: {} });
    }
    if (verb === 'status')
      return out(
        answer(bridge, 'status') ?? {
          alive: far.daemon === 'live',
          log: true,
          meta: {},
        }
      );
    const said = answer(bridge, verb, args.slice(5));
    if (said === LOST) return new Promise(() => {});
    if (said instanceof Error)
      return { code: 1, stdout: '', stderr: said.message };
    return out(said ?? {});
  };
  // What went to the daemon, in short: "control get_usage wait=25", "restart", "user /x".
  far.sent = () =>
    far.asked
      .filter(a => a.to === 'daemon')
      .map(a =>
        a.op === 'control'
          ? `control ${a.request?.subtype} wait=${a.wait}`
          : a.op === 'user'
            ? `user ${a.text}`
            : a.op === 'restart'
              ? `restart ${JSON.stringify({ ...a, to: undefined, op: undefined })}`
              : a.op
      );
  far.ran = () =>
    far.asked
      .filter(a => a.to === 'bridge')
      .map(a => [a.verb, ...a.args].join(' '));
  far.started = () =>
    far.asked.some(a => a.to === 'bridge' && a.verb === 'ensure');
  return far;
}
