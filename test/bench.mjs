// How long the pure parts take on a long real session: node test/bench.mjs <fixture>
import { readFileSync } from 'node:fs';

import { highlight, languageOf } from '../mod/highlight.js';
import { segments } from '../mod/markdown.js';
import { diagram } from '../mod/mermaid-layout.js';
import { applyLines, createState } from '../mod/store.js';
import { describe, diffLines } from '../mod/tools.js';

const file = process.argv[2];
const text = readFileSync(file, 'utf8');
let t = performance.now();
const state = createState();
applyLines(state, text);
console.log(
  'apply',
  Math.round(performance.now() - t),
  'ms for',
  state.items.length,
  'rows,',
  Math.round(text.length / 1024),
  'KB'
);
const rows = state.items.slice(-Number(process.argv[3] ?? 120));
const cost = { text: 0, tool: 0, n: { text: 0, tool: 0 }, worst: [] };
for (const row of rows) {
  const t0 = performance.now();
  if (row.kind === 'text') {
    for (const part of segments(row.text)) {
      if (part.type === 'code') highlight(part.text, part.lang);
      else if (part.type === 'mermaid') diagram(part.text);
    }
    cost.text += performance.now() - t0;
    cost.n.text += 1;
  } else if (row.kind === 'tool') {
    const d = describe(row, '/x');
    if (d.body === 'diff') {
      const lines = diffLines(row).slice(0, 28);
      highlight(lines.map(l => l.text).join('\n'), languageOf(d.path));
    } else if (d.body === 'code' && d.code)
      highlight(d.code, languageOf(d.path));
    cost.tool += performance.now() - t0;
    cost.n.tool += 1;
  }
  cost.worst.push([
    Math.round(performance.now() - t0),
    row.kind,
    row.name ?? '',
    (row.text ?? '').length,
  ]);
}
cost.worst.sort((a, b) => b[0] - a[0]);
console.log(
  'derive last',
  rows.length,
  'rows: text',
  Math.round(cost.text),
  'ms /',
  cost.n.text,
  ' tool',
  Math.round(cost.tool),
  'ms /',
  cost.n.tool
);
console.log('worst:', cost.worst.slice(0, 6));
