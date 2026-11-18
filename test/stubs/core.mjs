// herdr-core for a test: each machine's layout document under a version (read and written
// through `hc connect`; a write on a stale version is refused as a conflict), the
// terminals it runs, and what was asked of it, in order. Made after a far side
// (far.mjs): what is not the core's goes on to that.
//   docs: { <machine, '' for this computer>: the document }
import { FEED } from '../../mod/standin.js';

const done = (stdout = '{}') => ({ code: 0, stdout, stderr: '' });

export function coreSide({ docs = {} } = {}) {
  const far = { exec: globalThis.__exec, hc: globalThis.__hc };
  const core = {
    docs: new Map(
      Object.entries(docs).map(([machine, value]) => [
        machine,
        { value, version: 1 },
      ])
    ),
    calls: [], // the API's calls: 'doc.get', 'doc.set', 'doc.set refused' (stale), 'doc.set failed'
    hc: [], // herdr-core's commands, as their arguments
    told: [], // what stand-ins were told through their fifo: { pane, on, lines }
    terminals: [], // as the app lists them: { address, state, labels, created_ms }
    // (method, params) => void: what happens first (another writer gets in: `write`),
    // or throws what the core says instead of an answer.
    before: null,
    fifo: true, // false: a stand-in's fifo is gone
    doc: (machine = '') => core.docs.get(machine).value,
    // Another writer: the app, at any change of a space or tab.
    write(machine, change) {
      const held = core.docs.get(machine);
      change(held.value);
      held.version += 1;
    },
    // What was run, killed, … : the commands of that verb.
    did: verb => core.hc.filter(args => args[0] === verb),
  };
  let terminal = 8;
  const api = (method, params) => {
    try {
      core.before?.(method, params);
    } catch (e) {
      // What the hook throws is the core's own refusal: an error that is no conflict.
      core.calls.push(`${method} failed`);
      return { error: { message: e.message } };
    }
    const held = core.docs.get(params.on ?? '');
    if (!held) return { error: { message: `no document on ${params.on}` } };
    if (method === 'doc.get') {
      core.calls.push('doc.get');
      return {
        result: { value: structuredClone(held.value), version: held.version },
      };
    }
    if (params.version !== held.version) {
      core.calls.push('doc.set refused');
      return {
        error: { message: 'the document changed', data: { kind: 'conflict' } },
      };
    }
    core.calls.push('doc.set');
    held.value = structuredClone(params.value);
    held.version += 1;
    return { result: { version: held.version } };
  };
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd === 'sh' && args[1]?.includes('hc connect')) {
      const { method, params } = JSON.parse(args[3]);
      return done(
        `${JSON.stringify({ jsonrpc: '2.0', id: 1, ...api(method, params) })}\n`
      );
    }
    if (cmd === 'sh' && args[1] === FEED) {
      core.told.push({
        pane: args[3],
        on: options?.on ?? null,
        lines: args.slice(4),
      });
      return core.fifo ? done('') : { code: 3, stdout: '', stderr: '' };
    }
    return far.exec(cmd, args, options);
  };
  globalThis.__hc = async args => {
    core.hc.push(args);
    const [verb] = args;
    if (verb === 'run') {
      const labels = {};
      args.forEach((arg, i) => {
        if (args[i - 1] !== '--label') return;
        labels[arg.slice(0, arg.indexOf('='))] = arg.slice(
          arg.indexOf('=') + 1
        );
      });
      const on = args.includes('--on') ? args[args.indexOf('--on') + 1] : null;
      const address = `t${(terminal += 1)}`;
      core.terminals.push({
        address: on ? `${on}/${address}` : address,
        state: 'live',
        labels,
        created_ms: Date.now(),
      });
      return done(JSON.stringify({ address }));
    }
    const named = core.terminals.find(t => t.address === args.at(-1));
    if (verb === 'kill' && named) named.state = 'exited';
    if (verb === 'get')
      return named
        ? done(JSON.stringify(named))
        : { code: 1, stdout: '', stderr: 'no such terminal' };
    return done();
  };
  globalThis.__terminals = core.terminals;
  return core;
}
