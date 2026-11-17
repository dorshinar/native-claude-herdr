// Replays a fixture through the store and prints the transcript as the pane would know it.
// usage: node test/dump.mjs fixtures/tools.jsonl [--until N]
import { readFileSync } from 'node:fs';

import { createState, apply } from '../mod/store.js';

const file = process.argv[2];
const until = process.argv.includes('--until')
  ? Number(process.argv[process.argv.indexOf('--until') + 1])
  : Infinity;
const state = createState();
const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
for (const line of lines) {
  const env = JSON.parse(line);
  if (env.s > until) break;
  apply(state, env);
}
const short = (s, n = 110) => {
  const t = String(s ?? '').replace(/\s+/g, ' ');
  return t.length > n ? t.slice(0, n) + '…' : t;
};
function show(items, pad) {
  for (const it of items) {
    if (it.kind === 'user')
      console.log(
        pad +
          'USER [' +
          it.delivery +
          '] ' +
          short(it.text) +
          (it.images?.length ? ' +' + it.images.length + ' img' : '')
      );
    else if (it.kind === 'text')
      console.log(pad + 'TEXT' + (it.streaming ? '~ ' : ' ') + short(it.text));
    else if (it.kind === 'thinking')
      console.log(
        pad +
          'THINK' +
          (it.streaming ? '~' : '') +
          ' (' +
          it.ms +
          'ms) ' +
          short(it.text, 70)
      );
    else if (it.kind === 'tool') {
      const res = it.result
        ? short(
            typeof it.result.content === 'string'
              ? it.result.content
              : JSON.stringify(it.result.content),
            70
          )
        : '';
      const structured = it.result?.structured
        ? ' {structured:' +
          Object.keys(it.result.structured).slice(0, 6).join(',') +
          '}'
        : '';
      console.log(
        pad +
          'TOOL ' +
          it.name +
          ' [' +
          it.state +
          '] ' +
          short(JSON.stringify(it.input), 80) +
          ' => ' +
          res +
          structured +
          (it.task ? ' task:' + it.task.status : '')
      );
      if (it.children?.length) show(it.children, pad + '    ');
    } else if (it.kind === 'turn')
      console.log(
        pad +
          'TURN ' +
          it.ms +
          'ms $' +
          (it.cost ?? 0).toFixed(4) +
          ' ' +
          (it.tokens ?? '') +
          'tok ' +
          (it.failed ? 'FAILED ' + short(it.error) : '')
      );
    else if (it.kind === 'notice')
      console.log(
        pad + 'NOTE(' + it.level + '/' + it.subtype + ') ' + short(it.text)
      );
    else
      console.log(
        pad +
          it.kind.toUpperCase() +
          ' ' +
          short(JSON.stringify({ ...it, rev: undefined, id: undefined }), 120)
      );
  }
}
show(state.items, '');
console.log('---');
console.log('run:', JSON.stringify(state.run));
const s = state.session;
console.log(
  'session:',
  JSON.stringify({
    ...s,
    tools: s.tools.length,
    skills: s.skills.length,
    plugins: s.plugins.length,
    agents: s.agents.length,
    mcp: s.mcp.length,
    capabilities: undefined,
    slashNames: undefined,
  })
);
console.log(
  'usage:',
  JSON.stringify(state.usage),
  'commands:',
  state.commands.length,
  'models:',
  state.models.length
);
console.log(
  'asks:',
  state.asks.map(a => a.kind + ':' + a.request.tool_name),
  'queue:',
  state.queue.length,
  'todos:',
  JSON.stringify(state.todos),
  'tasks:',
  state.tasks.size
);
console.log(
  'unknown:',
  JSON.stringify([...state.unknown]),
  'suggestion:',
  state.suggestion,
  'returned:',
  JSON.stringify(state.returned)
);
