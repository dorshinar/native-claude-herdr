// A small syntax colourer: enough for code to read well, no grammar files. Pure.
// `highlight(code, lang)` returns lines, each a list of [text, kind] with kind one of
// keyword, string, comment, number, function, type, constant, property, tag, added, removed,
// meta, or null for plain text.
import { baseName } from './format.js';

const WORDS = text => new Set(text.split(/\s+/).filter(Boolean));

const JS =
  WORDS(`break case catch class const continue debugger default delete do else export extends finally for from function
  if import in instanceof let new of return static super switch this throw try typeof var void while with yield async await
  enum implements interface package private protected public readonly type namespace declare abstract as satisfies keyof infer is`);
const PY =
  WORDS(`and as assert async await break class continue def del elif else except finally for from global if import in is
  lambda nonlocal not or pass raise return try while with yield match case`);
const GO =
  WORDS(`break case chan const continue default defer else fallthrough for func go goto if import interface map package
  range return select struct switch type var`);
const RUST =
  WORDS(`as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub
  ref return self Self static struct super trait type unsafe use where while`);
const CLIKE =
  WORDS(`auto break case catch char class const continue default delete do double else enum extern final finally float for
  goto if import inline int interface long namespace new operator override package private protected public register return short
  signed sizeof static struct switch template this throw throws try typedef union unsigned using virtual void volatile while
  abstract extends implements instanceof synchronized var val fun when object companion data sealed suspend internal let guard
  func defer protocol extension init deinit mutating weak lazy`);
const SH =
  WORDS(`if then else elif fi for while until do done case esac function in select return exit export local readonly
  declare unset set source alias echo cd`);
const RUBY =
  WORDS(`alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue
  retry return self super then undef unless until when while yield require include attr_accessor attr_reader private protected`);
const SQL =
  WORDS(`select from where and or not in is null like between join inner left right outer full on group by order having
  limit offset insert into values update set delete create table index view drop alter add column primary key foreign
  references unique default as distinct union all exists case when then else end with returning concurrently if begin commit`);
const CONSTANTS = WORDS(
  'true false null undefined None True False nil NaN Infinity'
);

const FAMILY = {
  js: {
    words: JS,
    line: '//',
    block: ['/*', '*/'],
    strings: '"\'`',
    template: true,
  },
  py: { words: PY, line: '#', strings: '"\'', triple: true },
  go: { words: GO, line: '//', block: ['/*', '*/'], strings: '"\'`' },
  rust: { words: RUST, line: '//', block: ['/*', '*/'], strings: '"' },
  c: { words: CLIKE, line: '//', block: ['/*', '*/'], strings: '"\'' },
  sh: { words: SH, line: '#', strings: '"\'', vars: true },
  ruby: { words: RUBY, line: '#', strings: '"\'' },
  sql: {
    words: SQL,
    line: '--',
    block: ['/*', '*/'],
    strings: '\'"',
    insensitive: true,
  },
  yaml: { words: new Set(), line: '#', strings: '"\'', keys: true },
  toml: { words: new Set(), line: '#', strings: '"\'', keys: true },
  json: { words: new Set(), strings: '"', keys: true },
  css: { words: new Set(), block: ['/*', '*/'], strings: '"\'', keys: true },
  plain: null,
};

const ALIAS = {
  javascript: 'js',
  jsx: 'js',
  ts: 'js',
  tsx: 'js',
  typescript: 'js',
  mjs: 'js',
  cjs: 'js',
  node: 'js',
  vue: 'js',
  svelte: 'js',
  python: 'py',
  python3: 'py',
  py3: 'py',
  gyp: 'py',
  starlark: 'py',
  bzl: 'py',
  golang: 'go',
  rs: 'rust',
  java: 'c',
  kotlin: 'c',
  kt: 'c',
  swift: 'c',
  cpp: 'c',
  'c++': 'c',
  cc: 'c',
  h: 'c',
  hpp: 'c',
  cs: 'c',
  csharp: 'c',
  scala: 'c',
  dart: 'c',
  php: 'c',
  objc: 'c',
  objectivec: 'c',
  zig: 'c',
  proto: 'c',
  protobuf: 'c',
  graphql: 'c',
  gql: 'c',
  groovy: 'c',
  bash: 'sh',
  shell: 'sh',
  zsh: 'sh',
  fish: 'sh',
  console: 'sh',
  shellsession: 'sh',
  dockerfile: 'sh',
  makefile: 'sh',
  make: 'sh',
  rb: 'ruby',
  postgres: 'sql',
  postgresql: 'sql',
  mysql: 'sql',
  plsql: 'sql',
  sqlite: 'sql',
  yml: 'yaml',
  ini: 'toml',
  conf: 'toml',
  env: 'toml',
  properties: 'toml',
  json5: 'json',
  jsonc: 'json',
  jsonl: 'json',
  scss: 'css',
  less: 'css',
  sass: 'css',
  text: 'plain',
  txt: 'plain',
  plaintext: 'plain',
  '': 'plain',
  output: 'plain',
  log: 'plain',
};

const EXT = {
  js: 'js',
  jsx: 'js',
  ts: 'js',
  tsx: 'js',
  mjs: 'js',
  cjs: 'js',
  py: 'py',
  go: 'go',
  rs: 'rust',
  java: 'c',
  kt: 'c',
  swift: 'c',
  c: 'c',
  h: 'c',
  cpp: 'c',
  cc: 'c',
  hpp: 'c',
  cs: 'c',
  php: 'c',
  scala: 'c',
  dart: 'c',
  proto: 'c',
  graphql: 'c',
  gql: 'c',
  sh: 'sh',
  bash: 'sh',
  zsh: 'sh',
  rb: 'ruby',
  sql: 'sql',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  ini: 'toml',
  json: 'json',
  jsonl: 'json',
  css: 'css',
  scss: 'css',
  html: 'html',
  htm: 'html',
  xml: 'html',
  svg: 'html',
  md: 'md',
  markdown: 'md',
  diff: 'diff',
  patch: 'diff',
  vue: 'html',
  svelte: 'html',
};

// The language of a file, by its name.
export function languageOf(path) {
  const base = baseName(String(path ?? '').toLowerCase());
  if (base === 'dockerfile' || base === 'makefile' || base.startsWith('.env'))
    return 'sh';
  const dot = base.lastIndexOf('.');
  return dot < 0 ? '' : (EXT[base.slice(dot + 1)] ?? '');
}

const familyOf = lang => {
  const name = String(lang ?? '').toLowerCase();
  return FAMILY[name] !== undefined ? name : (ALIAS[name] ?? name);
};
const MARKUP = new Set(['html', 'xml', 'svg', 'markup']);

// Whether colouring a text of this language reads it letter by letter, which takes time
// on a long one (about 1 ms for 1,000 characters). Any other is its lines as they are,
// or told by how each line begins (a diff).
export function scanned(lang) {
  const resolved = familyOf(lang);
  return MARKUP.has(resolved) || Boolean(FAMILY[resolved]);
}

export function highlight(code, lang) {
  const resolved = familyOf(lang);
  let tokens;
  if (resolved === 'diff' || resolved === 'patch') tokens = diffTokens(code);
  else if (MARKUP.has(resolved)) tokens = markupTokens(code);
  else if (resolved === 'md' || resolved === 'markdown')
    tokens = [[code, null]];
  else if (FAMILY[resolved]) tokens = scan(code, FAMILY[resolved]);
  else tokens = [[code, null]];
  return splitLines(tokens);
}

function splitLines(tokens) {
  const lines = [[]];
  for (const [text, kind] of tokens) {
    const parts = text.split('\n');
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines[lines.length - 1].push([part, kind]);
    });
  }
  return lines;
}

function scan(code, f) {
  const out = [];
  const n = code.length;
  let i = 0;
  let plainFrom = 0;
  const push = (from, to, kind) => {
    if (to > from) out.push([code.slice(from, to), kind]);
  };
  const flushPlain = to => {
    push(plainFrom, to, null);
  };
  let lineStart = true;
  while (i < n) {
    const c = code[i];
    if (c === '\n') {
      lineStart = true;
      i += 1;
      continue;
    }
    if (
      f.line &&
      code.startsWith(f.line, i) &&
      (f.line !== '#' || i === 0 || /\s/.test(code[i - 1]) || lineStart)
    ) {
      flushPlain(i);
      let end = code.indexOf('\n', i);
      if (end < 0) end = n;
      push(i, end, 'comment');
      i = end;
      plainFrom = i;
      continue;
    }
    if (f.block && code.startsWith(f.block[0], i)) {
      flushPlain(i);
      let end = code.indexOf(f.block[1], i + f.block[0].length);
      end = end < 0 ? n : end + f.block[1].length;
      push(i, end, 'comment');
      i = end;
      plainFrom = i;
      continue;
    }
    if (f.strings.includes(c)) {
      flushPlain(i);
      let end;
      if (f.triple && code.startsWith(c.repeat(3), i)) {
        end = code.indexOf(c.repeat(3), i + 3);
        end = end < 0 ? n : end + 3;
      } else {
        end = i + 1;
        const multiline = c === '`';
        while (end < n && code[end] !== c) {
          if (code[end] === '\\') end += 1;
          else if (code[end] === '\n' && !multiline) break;
          end += 1;
        }
        end = Math.min(n, end + 1);
      }
      // A quoted key in JSON or YAML: "name": …
      let kind = 'string';
      if (f.keys) {
        let after = end;
        while (after < n && (code[after] === ' ' || code[after] === '\t'))
          after += 1;
        if (code[after] === ':') kind = 'property';
      }
      push(i, end, kind);
      i = end;
      plainFrom = i;
      lineStart = false;
      continue;
    }
    if (/[0-9]/.test(c) && (i === 0 || !/[A-Za-z_$]/.test(code[i - 1]))) {
      flushPlain(i);
      let end = i + 1;
      while (end < n && /[0-9a-fA-FxXoObB_.eE]/.test(code[end])) end += 1;
      push(i, end, 'number');
      i = end;
      plainFrom = i;
      lineStart = false;
      continue;
    }
    if (f.vars && c === '$') {
      flushPlain(i);
      let end = i + 1;
      if (code[end] === '{') {
        end = code.indexOf('}', end);
        end = end < 0 ? n : end + 1;
      } else while (end < n && /[A-Za-z0-9_@#?*!]/.test(code[end])) end += 1;
      push(i, end, 'constant');
      i = end;
      plainFrom = i;
      lineStart = false;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let end = i + 1;
      while (
        end < n &&
        /[A-Za-z0-9_$-]/.test(code[end]) &&
        (code[end] !== '-' || f.keys)
      )
        end += 1;
      const word = code.slice(i, end);
      let kind = null;
      const probe = f.insensitive ? word.toLowerCase() : word;
      if (f.words.has(probe)) kind = 'keyword';
      else if (CONSTANTS.has(word)) kind = 'constant';
      else if (f.keys && lineStart && /^\s*[:=]/.test(code.slice(end, end + 3)))
        kind = 'property';
      else if (f.keys && /^\s*:/.test(code.slice(end, end + 2)))
        kind = 'property';
      else if (code[end] === '(') kind = 'function';
      // (Asked in two parts: one pattern for "a capital, then letters with a small one
      // among them" tries every small letter of a long word that ends otherwise.)
      else if (/^[A-Z][A-Za-z0-9]*$/.test(word) && /[a-z]/.test(word)) kind = 'type';
      else if (/^[A-Z][A-Z0-9_]{2,}$/.test(word)) kind = 'constant';
      if (kind) {
        flushPlain(i);
        push(i, end, kind);
        plainFrom = end;
      }
      i = end;
      lineStart = false;
      continue;
    }
    if (!/\s/.test(c)) lineStart = lineStart && (c === '-' || c === ' ');
    i += 1;
  }
  flushPlain(n);
  return out;
}

function diffTokens(code) {
  return code.split('\n').flatMap((line, index, all) => {
    const kind =
      line.startsWith('+++') ||
      line.startsWith('---') ||
      line.startsWith('diff ') ||
      line.startsWith('index ')
        ? 'meta'
        : line.startsWith('@@')
          ? 'function'
          : line.startsWith('+')
            ? 'added'
            : line.startsWith('-')
              ? 'removed'
              : null;
    return [[line, kind], ...(index < all.length - 1 ? [['\n', null]] : [])];
  });
}

function markupTokens(code) {
  const out = [];
  // What the pattern does not ask, because it would ask it of every place in a long
  // line (a line of 50,000 letters took 3.8 s): whether a name stands before "=", which
  // makes it a property, and where a comment ends.
  const re =
    /(<!--)|(<\/?[A-Za-z][^\s>/]*)|("[^"\n]*"|'[^'\n]*')|(\/?>)|([A-Za-z_:][-A-Za-z0-9_:.]*)/g;
  let at = 0;
  let closes = true; // a comment's end may still follow
  let m;
  while ((m = re.exec(code))) {
    let end = m.index + m[0].length;
    if (m[1]) {
      const close = closes ? code.indexOf('-->', end) : -1;
      closes = close >= 0;
      if (!closes) continue;
      end = re.lastIndex = close + 3;
    } else if (m[5] && code[end] !== '=') continue;
    if (m.index > at) out.push([code.slice(at, m.index), null]);
    out.push([
      code.slice(m.index, end),
      m[1] ? 'comment' : m[2] || m[4] ? 'tag' : m[3] ? 'string' : 'property',
    ]);
    at = end;
  }
  if (at < code.length) out.push([code.slice(at), null]);
  return out;
}

// The colour of a token kind, from the theme's ANSI colours.
export function tokenColor(kind, t) {
  switch (kind) {
    case 'keyword':
      return t.ansi5 ?? t.accent;
    case 'string':
      return t.ansi2 ?? t.foreground;
    case 'comment':
      return t.dim ?? t.muted;
    case 'number':
      return t.ansi3 ?? t.foreground;
    case 'function':
      return t.ansi4 ?? t.foreground;
    case 'type':
      return t.ansi6 ?? t.foreground;
    case 'constant':
      return t.ansi3 ?? t.foreground;
    case 'property':
      return t.ansi4 ?? t.foreground;
    case 'tag':
      return t.ansi1 ?? t.foreground;
    case 'added':
      return t.ansi2 ?? t.foreground;
    case 'removed':
      return t.ansi1 ?? t.foreground;
    case 'meta':
      return t.muted;
    default:
      return t.foreground;
  }
}
