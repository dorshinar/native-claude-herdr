// What drawing long blocks costs per frame, against the kit's stand-ins (the app is about
// 3.5 times slower than node): node test/bench-draw.mjs
import './stubs/register.mjs';

import { anything } from './stubs/chain.mjs';

const { ids } = await import('../mod/rowparts.js');
const { rowElement } = await import('../mod/transcript.js');

function pane(open) {
  const real = {
    key: 'k',
    cwd: '/w',
    home: null,
    font: 'mono',
    prose: null,
    cache: new Map(),
    open,
    allOpen: false,
    copied: null,
    imagePath: () => null,
  };
  const rest = anything();
  return new Proxy(real, { get: (o, k) => (k in o ? o[k] : rest) });
}

const tool = (name, over) => ({
  id: `tool:${name}`,
  kind: 'tool',
  name,
  rev: 1,
  state: 'done',
  input: {},
  ...over,
});
const code = n =>
  Array.from(
    { length: n },
    (_, i) => `  const value${i} = compute(${i}, "text ${i}"); // line ${i}`
  ).join('\n');
const blank = n => `${'x\n'.repeat(10)}${'\n'.repeat(n)}end`;

const cases = [
  [
    'Bash, 3,000 blank lines in the output',
    tool('Bash', { input: { command: 'x' }, result: { content: blank(3000) } }),
    null,
  ],
  [
    'Bash, 20,000 lines of output',
    tool('Bash', { input: { command: 'x' }, result: { content: code(20000) } }),
    null,
  ],
  [
    'Read, 2,000 lines (60 KB) of JavaScript',
    tool('Read', {
      input: { file_path: '/w/big.js' },
      result: {
        content: 'x',
        structured: {
          file: { content: code(2000), startLine: 1, numLines: 2000 },
        },
      },
    }),
    'open',
  ],
];

const ms = work => {
  const began = performance.now();
  work();
  return performance.now() - began;
};
const median = list =>
  [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

for (const [name, row, how] of cases) {
  const id = ids.tool('k', row);
  const block = row.name === 'Bash' ? `${id}-out` : id;
  for (const pages of [0, 1, 4, 20]) {
    const open = new Map(how === 'open' ? [[id, true]] : []);
    if (pages) open.set(ids.all(block), pages);
    const v = pane(open);
    const first = ms(() => rowElement(v, row, 0));
    const later = [];
    // (The first hundred frames warm the code up; the next hundred are measured.)
    for (let i = 0; i < 200; i += 1) {
      const took = ms(() => rowElement(v, row, 0));
      if (i >= 100) later.push(took);
    }
    console.log(
      `${name}, ${pages} page${pages === 1 ? '' : 's'} open: first frame ${first.toFixed(2)} ms, then ${median(later).toFixed(3)} ms a frame`
    );
  }
}
