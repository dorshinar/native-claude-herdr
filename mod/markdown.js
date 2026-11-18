// Cuts an assistant's text into the parts the pane draws differently: prose (the native
// markdown view), fenced code, mermaid diagrams, text figures and GitHub alerts. Pure.

const FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const ALERT = /^ {0,3}>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i;
const DIAGRAMS = new Set(['mermaid', 'mmd']);

// Returns [{ type: "md" | "code" | "mermaid" | "figure" | "alert", text, lang?, open?, level? }].
// `open`: the fence has not been closed yet (the text is still streaming).
export function segments(text) {
  const out = [];
  const lines = String(text ?? '').split('\n');
  let prose = [];
  const flush = () => {
    const joined = prose.join('\n');
    if (joined.trim()) out.push({ type: 'md', text: hardBreaks(joined) });
    prose = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    if (fence) {
      const [, indent, marks, info] = fence;
      const lang = info.toLowerCase();
      const body = [];
      let closed = false;
      i += 1;
      while (i < lines.length) {
        const candidate = lines[i];
        const trimmed = candidate.trim();
        if (
          trimmed.startsWith(marks[0].repeat(marks.length)) &&
          /^[`~]+$/.test(trimmed) &&
          trimmed.length >= marks.length
        ) {
          closed = true;
          i += 1;
          break;
        }
        body.push(
          indent && candidate.startsWith(indent)
            ? candidate.slice(indent.length)
            : candidate
        );
        i += 1;
      }
      flush();
      const code = body.join('\n');
      if (DIAGRAMS.has(lang))
        out.push({ type: 'mermaid', text: code, open: !closed });
      else if (lang === 'figure')
        out.push({ type: 'figure', text: code, open: !closed });
      else out.push({ type: 'code', lang, text: code, open: !closed });
      continue;
    }
    const alert = ALERT.exec(line);
    if (alert) {
      const body = alert[2] ? [alert[2]] : [];
      i += 1;
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
        body.push(lines[i].replace(/^ {0,3}>\s?/, ''));
        i += 1;
      }
      flush();
      out.push({
        type: 'alert',
        level: alert[1].toUpperCase(),
        text: body.join('\n'),
      });
      continue;
    }
    prose.push(line);
    i += 1;
  }
  flush();
  return out;
}

// A figure's line as coloured runs: "{warn:disk full}" marks a run, not nested.
// Returns [[text, tone | null]].
const TONES = new Set(['accent', 'warn', 'ok', 'note', 'dim', 'strong']);
export function figureRuns(line) {
  const runs = [];
  let at = 0;
  const re = /\{([a-z]+):([^{}]*)\}/g;
  let m;
  while ((m = re.exec(line))) {
    if (!TONES.has(m[1])) continue;
    if (m.index > at) runs.push([line.slice(at, m.index), null]);
    runs.push([m[2], m[1]]);
    at = m.index + m[0].length;
  }
  if (at < line.length) runs.push([line.slice(at), null]);
  return runs;
}

// Claude Code's terminal keeps the line breaks Claude writes (a poem, an address), where
// plain markdown joins such lines into one. Two trailing spaces make each break a hard one,
// except where a new line means structure (tables, lists, headings, quotes, rules).
const STRUCTURE = /^\s*(?:[-*+]\s|\d+[.)]\s|#{1,6}\s|>|\||```|~~~|---+\s*$|===+\s*$|\*\*\*+\s*$|<)/;
export function hardBreaks(text) {
  const lines = String(text ?? '').split('\n');
  for (let i = 0; i < lines.length - 1; i += 1) {
    const line = lines[i];
    const next = lines[i + 1];
    if (!line.trim() || !next.trim()) continue;
    if (line.endsWith('  ') || line.endsWith('\\')) continue;
    if (STRUCTURE.test(line) || STRUCTURE.test(next)) continue;
    lines[i] = `${line}  `;
  }
  return lines.join('\n');
}

// The plain text of some markdown, for one-line previews.
export function plain(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
