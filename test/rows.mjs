// Replays a fixture and prints each row as its line reads in the pane, and what unfolding
// it would show: for looking at tool rows and notices without the app.
// usage: node test/rows.mjs fixtures/rows.jsonl [--body]
import { readFileSync } from 'node:fs';

import { apply, createState } from '../mod/store.js';
import { deniedReason, describe, errorText } from '../mod/tools.js';

const file = process.argv[2];
const bodies = process.argv.includes('--body');
const state = createState();
for (const line of readFileSync(file, 'utf8').split('\n'))
  if (line) apply(state, JSON.parse(line));

const flat = (s, n = 150) => {
  const t = String(s ?? '').replace(/\s+/g, ' ');
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const indent = (text, pad) =>
  String(text)
    .split('\n')
    .slice(0, 14)
    .map(l => `${pad}    │ ${l}`)
    .join('\n');

function body(d, row, pad) {
  if (d.body === 'list')
    return indent((d.list ?? []).join('\n') || '(nothing)', pad);
  if (d.body === 'links')
    return indent(
      [
        ...(d.links ?? []).map(l => `${l.title}  <${l.url}>`),
        d.text ? `-- ${flat(d.text)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      pad
    );
  if (d.body === 'todos')
    return indent(
      (d.todos ?? []).map(t => `[${t.status}] ${t.content}`).join('\n'),
      pad
    );
  if (d.body === 'question')
    return indent(
      (d.questions ?? [])
        .map(
          q =>
            `${q.question} → ${JSON.stringify(d.answers?.[q.question] ?? null)}`
        )
        .join('\n'),
      pad
    );
  if (d.body === 'findings')
    return indent(
      (d.findings ?? [])
        .map(
          f =>
            `${f.file}:${f.line ?? ''}  ${f.short_summary ?? f.summary}  [${f.category ?? ''} ${f.outcome ?? f.verdict ?? ''}]`
        )
        .join('\n'),
      pad
    );
  if (d.body === 'output') return indent(d.output || '(no output)', pad);
  if (d.body === 'plan') return indent(d.plan || '(no plan)', pad);
  if (d.body === 'text') return indent(d.text || '(nothing)', pad);
  if (d.body === 'agent') return indent(`report: ${flat(d.report)}`, pad);
  return indent(`(${d.body})`, pad);
}

function show(items, pad) {
  for (const it of items) {
    if (it.kind === 'tool') {
      const d = describe(it, state.session.cwd);
      const line = [d.title, d.detail, d.meta && `· ${d.meta}`]
        .filter(Boolean)
        .join('  ');
      const mark = it.state === 'done' ? ' ' : `[${it.state}] `;
      console.log(
        `${pad}${d.open ? '▾' : '▸'} ${mark}${flat(line, 170)}   <${it.name}:${d.body}>`
      );
      if (it.state === 'denied')
        console.log(`${pad}    ${deniedReason(it) || '(refused by the person)'}`);
      if (it.state === 'error')
        console.log(`${pad}    ! ${flat(errorText(it))}`);
      if (bodies) console.log(body(d, it, pad));
      if (it.children?.length) show(it.children, `${pad}      `);
    } else if (it.kind === 'user')
      console.log(`${pad}USER  ${flat(it.text, 110)}`);
    else if (it.kind === 'text')
      console.log(`${pad}      ${flat(it.text, 110)}`);
    else if (it.kind === 'notice')
      console.log(
        `${pad}NOTE  (${it.level}/${it.subtype}) ${it.plugin ? `${it.plugin}: ` : ''}${flat(it.text)}`
      );
    else if (it.kind === 'error')
      console.log(`${pad}ERROR (${it.code}) ${flat(it.text)}`);
    else if (it.kind === 'turn') {
      if (it.failed && !it.echo)
        console.log(`${pad}TURN  failed: ${flat(it.error)}`);
    } else if (it.kind === 'compact')
      console.log(
        `${pad}COMPACT ${it.preTokens ?? ''} ${flat(it.summary, 80)}`
      );
    else if (it.kind !== 'thinking')
      console.log(`${pad}${it.kind.toUpperCase()}`);
  }
}
show(state.items, '');
const run = state.run;
console.log('---');
console.log(
  `run: ${run.state}${run.retry ? ` retry ${JSON.stringify(run.retry)}` : ''}${run.exit ? ` exit ${JSON.stringify(run.exit)}` : ''}`
);
if (state.auth) console.log('auth:', JSON.stringify(state.auth));
if (state.rateLimit) console.log('limit:', JSON.stringify(state.rateLimit));
if (state.pluginStatus.size)
  console.log('plugin status:', JSON.stringify([...state.pluginStatus]));
if (state.toasts.length) console.log('toasts:', JSON.stringify(state.toasts));
console.log('unknown:', JSON.stringify([...state.unknown]));
