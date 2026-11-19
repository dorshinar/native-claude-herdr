// Cuts an assistant's text into the parts the pane draws differently: prose (the native
// markdown view), fenced code, mermaid diagrams, text figures and GitHub alerts. Pure.

// The line that opens a fenced block: up to three spaces, three or more "`" or "~", the
// language's name, and no "`" after that. [line, indent, marks, name], or null. (Read by
// hand: a pattern for it shares a long line out between its parts in every way there
// is before it gives up, and so did `(.*)$` at an alert's end, which stops at a lone
// carriage return.)
function fenceOf(line) {
  let from = 0;
  while (from < 3 && line[from] === ' ') from += 1;
  const mark = line[from];
  if (mark !== '`' && mark !== '~') return null;
  let to = from;
  while (line[to] === mark) to += 1;
  if (to - from < 3 || line.includes('`', to)) return null;
  return [line, line.slice(0, from), line.slice(from, to), /^\s*(\S*)/.exec(line.slice(to))[1]];
}
const ALERT = /^ {0,3}>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*([^\n]*)$/i;
const DIAGRAMS = new Set(['mermaid', 'mmd']);

// Returns [{ type: "md" | "code" | "mermaid" | "figure" | "alert", text, raw?, lang?, open?, level? }].
// `open`: the fence has not been closed yet (the text is still streaming).
export function segments(text) {
  const out = [];
  const lines = String(text ?? '').split('\n');
  let prose = [];
  const flush = () => {
    const joined = prose.join('\n');
    // `raw`: as Claude wrote it, which is what a find reads.
    if (joined.trim())
      out.push({ type: 'md', text: linkPaths(pictureLinks(hardBreaks(joined))), raw: joined });
    prose = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = fenceOf(line);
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

// The native markdown view draws no pictures and fetches none: `![alt](address)` would
// leave nothing on screen. It becomes a link with the picture's words, which the pane's
// own opener takes. Not inside code (a span, an indented block), where it is text about
// markdown, and only what is a picture: "![a][b]" needs its "[b]:" line to be one.
//
// A picture's words have no "[" in them, its address no blank and brackets only in pairs
// ("…/Tree_(graph).png"), a tag no "<": each ends before the next one begins, so a line
// is read once however many it has. (Words up to any "]" and an address up to any ")"
// were read from every "![" to the line's end: 9 s for 30,000 of them in one line.)
const ADDRESS = String.raw`(?:[^()\s]|\([^()\s]*\))+`;
const TITLE = String.raw`(?:\s+"[^"\n]*")?`;
const LINKED_PICTURE = new RegExp(
  String.raw`\[!\[([^[\]\n]*)\]\(${ADDRESS}${TITLE}\)\]\((${ADDRESS})\)`,
  'g'
);
const PICTURE = new RegExp(String.raw`!\[([^[\]\n]*)\]\((${ADDRESS})${TITLE}\)`, 'g');
const NAMED_PICTURE = /!(\[([^[\]\n]+)\]\[([^\]\n]*)\])/g;
const IMG = /<img\b[^<>]*>/gi;
export function pictureLinks(text) {
  const source = String(text ?? '');
  if (!source.includes('![') && !/<img\b/i.test(source)) return source;
  const named = new Set();
  for (const [, name] of source.matchAll(/^ {0,3}\[([^\]\n]+)\]:\s*\S/gm))
    named.add(name.trim().toLowerCase());
  const words = alt => alt.trim() || 'picture';
  const rewrite = part =>
    part
      // A picture that is itself a link ("[![badge](a.svg)](target)"): one link, to the target.
      .replace(LINKED_PICTURE, (all, alt, target) => `[${words(alt)}](${target})`)
      .replace(PICTURE, (all, alt, address) => `[${words(alt)}](${address})`)
      // "![alt][name]", its address on a line of its own further down.
      .replace(NAMED_PICTURE, (all, link, alt, name) =>
        named.has((name || alt).trim().toLowerCase()) ? link : all
      )
      .replace(IMG, tag => {
        const address = /\bsrc\s*=\s*["']([^"'\s]+)["']/i.exec(tag)?.[1];
        const alt = /\balt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1]?.trim();
        return address ? `[${alt || 'picture'}](${address})` : tag;
      });
  let block = false; // inside an indented code block
  let blank = true; // the line before was empty (or there was none)
  return source
    .split('\n')
    .map(line => {
      const indented = /^(?: {4}|\t)/.test(line);
      const empty = !line.trim();
      // Indented code begins after a blank line and goes on while lines stay indented.
      block = indented && (block || blank);
      blank = empty;
      if (block) return line;
      return line
        .split(/(`+[^`]*`+)/)
        .map((part, i) => (i % 2 ? part : rewrite(part)))
        .join('');
    })
    .join('\n');
}

// A file named in inline code (`src/app.ts`, `lib/x.py:42`) becomes a link the pane opens
// in its file view. Only what looks like a path: no spaces, a folder or a line number, and
// a file extension.
const PATH =
  /^(?:~\/|\.{0,2}\/)?[\w@.+-]+(?:\/[\w@.+()[\]-]+)*\.[A-Za-z][A-Za-z0-9]{0,7}(?::\d+(?::\d+)?)?$/;
export function isPath(text) {
  const s = String(text ?? '');
  if (s.length > 200 || !PATH.test(s)) return false;
  if (/^\d+(\.\d+)+$/.test(s)) return false; // a version number
  return s.includes('/') || /:\d+/.test(s);
}

export function linkPaths(text) {
  return String(text ?? '').replace(
    /(^|[^`[\w])`([^`\s]+)`(?![`\]])/gm,
    (all, before, inner) =>
      isPath(inner) ? `${before}[\`${inner}\`](mc-file:${encodeURI(inner)})` : all
  );
}

// What a link that is not a web address points at: { path, line } for the file view.
export function fileTarget(url) {
  let s = String(url ?? '');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !s.startsWith('file://')) return null;
  if (/^(mailto|tel|data|javascript):/i.test(s)) return null;
  s = s.replace(/^mc-file:/, '').replace(/^file:\/\//, '');
  try {
    s = decodeURI(s);
  } catch {
    // Kept as written.
  }
  let line = null;
  const hash = /#L(\d+)(?:-L?\d+)?$/.exec(s);
  const colon = /:(\d+)(?::\d+)?$/.exec(s);
  if (hash) {
    line = Number(hash[1]);
    s = s.slice(0, hash.index);
  } else if (colon) {
    line = Number(colon[1]);
    s = s.slice(0, colon.index);
  }
  s = s.replace(/#[\s\S]*$/, '');
  return s ? { path: s, line } : null;
}

// The plain text of some markdown, for one-line previews.
export function plain(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^[\]]*\]\([^()]*\)/g, '')
    .replace(/\[([^[\]]*)\]\([^()]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
    .replace(/^[ \t]*[-*+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
