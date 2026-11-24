// For the tests of folded tool calls (test/fold24-*.test.mjs): rows made by hand, and
// what a drawing shows of them, read from the kit's calls as test/drive.mjs notes them.
import fs from 'node:fs';

const fixtures = new URL('../../fixtures/', import.meta.url);

// The recordings, by name.
export const recordings = () =>
  fs.readdirSync(fixtures).filter(n => n.endsWith('.jsonl'));
export const linesOf = name =>
  fs
    .readFileSync(new URL(name, fixtures), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));

// A command that printed two lines; `name`: another tool, with a file for its input.
export const call = (n, name = 'Bash', more = {}) => ({
  id: `tool:c${n}`,
  kind: 'tool',
  toolId: `c${n}`,
  name,
  rev: 1,
  state: 'done',
  input:
    name === 'Bash'
      ? { command: `echo ${n}`, description: `Say ${n}` }
      : { file_path: `/w/f${n}.ts`, pattern: `p${n}` },
  result: { content: `printed ${n}\nsecond line of ${n}` },
  ...more,
});
export const failed = (n, name = 'Bash') =>
  call(n, name, {
    state: 'error',
    result: { content: `it broke at ${n}`, isError: true },
  });
export const thought = (n, more = {}) => ({
  id: `think:${n}`,
  kind: 'thinking',
  rev: 1,
  text: `pondering ${n}`,
  ms: 2000,
  streaming: false,
  ...more,
});
export const words = (n, text = `Answer ${n}.`) => ({
  id: `a${n}`,
  kind: 'text',
  rev: 1,
  text,
});
export const person = (n, text = `question ${n}`) => ({
  id: `u${n}`,
  kind: 'user',
  rev: 1,
  uuid: `uu${n}`,
  text,
});

// What the scroll area holds between its top and its end, child by child: a row by its
// id, a run's line by the run's ("fold:…").
export const kids = d =>
  d.v.pos.keys.filter(key => key.startsWith('row-')).map(key => key.slice(4));

// Every word the last frame put on screen, the rows' own views with it.
export const said = d =>
  d.seen.calls.flatMap(([name, args]) =>
    name === 'child' && typeof args[0] === 'string' ? [args[0]] : []
  );

// What the line of the run `id` says, its two parts as one sentence; null when no such
// line is drawn.
export function lineSays(d, id) {
  const calls = d.seen.calls;
  const at = calls.findIndex(
    ([name, args]) => name === 'id' && args[0] === `${d.v.key}-${id}`
  );
  if (at < 0) return null;
  const out = [];
  for (let i = at + 1; i < calls.length && calls[i][0] !== 'id'; i += 1)
    if (calls[i][0] === 'child' && typeof calls[i][1][0] === 'string')
      out.push(calls[i][1][0]);
  return out.join(' ');
}

// The lines some calls of the kit draw: `heads` (a call's own line), `thoughts` and
// runs' lines (`h(24)`: both are that tall), `lines` (of output, of code, of a diff, of
// the person's message), `bodies` (what unfolding a call shows, whatever is in it).
export function counted(calls) {
  const n = { heads: 0, small: 0, lines: 0, bodies: 0 };
  calls.forEach(([name, args], i) => {
    if (name === 'min_h' && args[0] === 26) n.heads += 1;
    if (name === 'h' && args[0] === 24) n.small += 1;
    if (name === 'min_h' && (args[0] === 18 || args[0] === 19)) n.lines += 1;
    if (name === 'pl' && args[0] === 28 && calls[i + 1]?.[0] === 'pr')
      n.bodies += 1;
  });
  return n;
}

// A row changed, as a line of the log changes it: its own count and the state's go on,
// and the pane is told and drawn.
export function change(d, row, patch) {
  Object.assign(row, patch);
  row.rev += 1;
  d.state.rev += 1;
  d.v.changed();
  return d.draw();
}
