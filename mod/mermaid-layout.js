// Mermaid source → a picture's geometry: boxes, lines and labels with coordinates, for
// mermaid.js to paint. Pure, so it runs under node for the tests. Not a full mermaid:
// flowcharts (and state diagrams and mindmaps through the same layout), sequence diagrams,
// pie charts and xy charts. Anything else answers null and is shown as its source.

const CHAR = 7.1; // an average character of the label font, in px
const LINE = 17;

export function textWidth(text, size = 12.5) {
  let w = 0;
  for (const ch of String(text))
    w += /[iljtf.,:;'|!()[\] ]/.test(ch)
      ? 0.55
      : /[A-ZmwMW@%]/.test(ch)
        ? 1.25
        : ch.charCodeAt(0) > 0x2e80
          ? 1.9
          : 1;
  return w * CHAR * (size / 12.5);
}

// A label cut into lines no wider than `max` px.
export function wrap(text, max = 190) {
  const out = [];
  for (const part of String(text).split(/<br\s*\/?>|\\n|\n/i)) {
    let line = '';
    for (const word of part.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next) > max) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out.length ? out : [''];
}

// What a label writes for a character it cannot hold, read: "#35;" is "#".
export const decoded = text =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

// A label as written, as its words, in every kind of diagram (mermaid-scenes.js too):
// without the quotes around it ("…", then `quote`: a flowchart's markdown text stands
// in backticks, a kanban's values in single quotes), its entities read.
export function clean(text, quote = '`') {
  const s = String(text ?? '')
    .trim()
    .replace(/^"([\s\S]*)"$/, '$1');
  return decoded(s.length > 1 && s.startsWith(quote) && s.endsWith(quote) ? s.slice(1, -1) : s);
}

export function lines(source) {
  return String(source)
    .split('\n')
    .map(l => l.replace(/%%.*$/, '').trimEnd())
    .filter(l => l.trim());
}

export function kindOf(source) {
  const first = lines(source)[0]?.trim() ?? '';
  if (/^(flowchart|graph)\b/i.test(first)) return 'flowchart';
  if (/^sequenceDiagram\b/i.test(first)) return 'sequence';
  if (/^pie\b/i.test(first)) return 'pie';
  if (/^xychart(-beta)?\b/i.test(first)) return 'xychart';
  if (/^stateDiagram(-v2)?\b/i.test(first)) return 'state';
  if (/^mindmap\b/i.test(first)) return 'mindmap';
  return null;
}

// How long a diagram's source is: { lines, large }. `large`: longer than is laid out
// while a row is drawn. (The layout of a few hundred nodes takes longer than a frame
// has: a chain of 300 is 27 ms in node, and several times that in the app; a frame the
// kit cuts short keeps nothing of it, and the next one begins the layout again: a pane
// with such a diagram never drew.) Most sources that long take more calls than a row
// draws by itself anyway (`diagramCost`).
// (What a source costs is what its parse makes, not how many lines it has: 3,000
// statements on ONE line, cut at ";", were one line of 6,000 characters; thirteen lines
// of `a&b&…-->c&d&…` under every limit of the source made 47,040 edges, a second in
// node. So a ";" that ends a statement counts as a line's end does, and a flowchart is
// parsed here, which is cheap, up to `items` nodes and edges: more is large. The
// layout is what takes the time, and it is not begun.)
const LARGE = { lines: 120, chars: 6000, items: 240, line: 1000 };
// The most a flowchart's parse makes for any caller: past it the source is no diagram
// here (`diagram` answers null, and it shows as its source).
const MOST = 5000;
const TOO_MANY = new Error('too many nodes and edges');
// Whether every number a layout holds is one: a quadrant's point "[.., .]", a pie's
// value of 400 digits, a bar "[5, 1.79e308]" lay out to NaN or an infinity, and what
// the kit makes of a width that is no number is not known. Such a layout is none: the
// diagram shows as its source (mermaid.js `laid`), and a find reads the source
// (rowparts.js). One walk of the layout, each thing in it once: 0.1 ms for a flowchart
// of 240 nodes and edges, made once for a source.
export function sound(layout) {
  const seen = new Set();
  const todo = [layout];
  while (todo.length) {
    const value = todo.pop();
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return false;
    } else if (value && typeof value === 'object' && !seen.has(value)) {
      seen.add(value);
      for (const inner of value instanceof Map || value instanceof Set
        ? value.values()
        : Object.values(value))
        todo.push(inner);
    }
  }
  return true;
}

export function sourceSize(source) {
  const text = String(source);
  // (Only a flowchart is cut at ";": a sequence diagram's sixty messages, a ";" behind
  // each, are sixty lines.)
  const flowchart = kindOf(text) === 'flowchart';
  // (A source large by its length alone is not asked about its ";": 5 MB of them took a
  // quarter of a second of the frame that drew the row.)
  const long = text.length > LARGE.chars;
  let count = 1;
  // (The longest line: in the other kinds one line of some thousands of characters is
  // read by patterns that go over it many times, 176 ms for a sequence diagram's
  // "a->>->>…" of 5,900, and still 23 to 37 ms for one line of 2,000 in a class
  // relation, an axis or a timeline. A flowchart is counted by its parse.)
  let line = 0;
  let longest = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c === 10) {
      longest = Math.max(longest, i - line);
      line = i + 1;
    }
    if (c === 10 || (flowchart && !long && c === 59 && endsStatement(text, i))) count += 1;
  }
  longest = Math.max(longest, text.length - line);
  let large = long || count > LARGE.lines || (!flowchart && longest > LARGE.line);
  if (!large && flowchart) {
    try {
      parseFlowchart(text, LARGE.items);
    } catch (e) {
      large = e === TOO_MANY;
    }
  }
  return { lines: count, large };
}
// Whether the ";" at `i` ends a statement: not the last thing of its line (the line's
// end does that), and not the end of an entity ("#59;", "&amp;": a label's text).
function endsStatement(text, i) {
  let next = i + 1;
  while (next < text.length && (text.charCodeAt(next) === 32 || text.charCodeAt(next) === 9)) next += 1;
  if (next >= text.length || text.charCodeAt(next) === 10) return false;
  return !/[#&][0-9a-z]{1,10}$/i.test(text.slice(Math.max(0, i - 11), i));
}

// A line's statements: cut at each ";" that stands outside quotes (an even number of
// quotes follows it). In one pass: asked of each ";" by a pattern that read on to the
// line's end, a line of many took the square of its length.
export function statements(line) {
  let quotes = 0;
  for (let i = 0; i < line.length; i += 1) if (line.charCodeAt(i) === 34) quotes += 1;
  const out = [];
  let from = 0;
  for (let i = 0; i < line.length; i += 1) {
    const c = line.charCodeAt(i);
    if (c === 34) quotes -= 1;
    else if (c === 59 && quotes % 2 === 0) {
      out.push(line.slice(from, i));
      from = i + 1;
    }
  }
  out.push(line.slice(from));
  return out;
}

// About what a laid-out diagram (of here or of mermaid-scenes.js) takes to draw, in calls
// of the kit: so many for each thing its layout lists (a node, an edge, a message, a
// slice, a bar), by its kind, and its frame. Counted with the tests' stand-in kit
// (test/rows7-diagrams.test.mjs holds it to what drawing takes).
const CALLS = { graph: 27, sequence: 28, pie: 32, xychart: 18, scene: 13 };
export function diagramCost(d) {
  let things = 0;
  const walk = (value, listed) => {
    if (Array.isArray(value)) for (const item of value) walk(item, true);
    else if (value && typeof value === 'object') {
      if (listed) things += 1;
      for (const item of Object.values(value)) walk(item, false);
    }
  };
  walk(d, false);
  return 40 + things * (CALLS[d.kind] ?? 28);
}
// And the least one of so many lines of source takes, before it is laid out.
export const leastCost = lines => 40 + lines * CALLS.scene;

// The picture of a mermaid source, or null when its kind is not drawn here (or it does not parse).
export function diagram(source) {
  try {
    switch (kindOf(source)) {
      case 'flowchart':
        return layoutGraph(parseFlowchart(source));
      case 'state':
        return layoutGraph(parseState(source));
      case 'mindmap':
        return layoutGraph(parseMindmap(source));
      case 'sequence':
        return layoutSequence(parseSequence(source));
      case 'pie':
        return layoutPie(parsePie(source));
      case 'xychart':
        return layoutXY(parseXY(source));
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// -- flowchart ----------------------------------------------------------------------------------

const ID = /^[A-Za-z0-9_À-￿]+(?:[.-][A-Za-z0-9_À-￿]+)*/;
const SHAPES = [
  ['([', '])', 'stadium'],
  ['[[', ']]', 'subroutine'],
  ['[(', ')]', 'cylinder'],
  ['((', '))', 'circle'],
  ['{{', '}}', 'hexagon'],
  ['[/', '/]', 'rect'],
  ['[\\', '\\]', 'rect'],
  ['[/', '\\]', 'rect'],
  ['[\\', '/]', 'rect'],
  ['[', ']', 'rect'],
  ['(', ')', 'round'],
  ['{', '}', 'diamond'],
  ['>', ']', 'rect'],
];
const LABELED =
  /^(<)?(--(?![->])|==(?![=>])|-\.(?![.-]))\s*([^\s|][^|]*?)\s*(-{2,}>|-{3,}|={2,}>|={3,}|\.-+>|\.-+|-{2,}[ox]|={2,}[ox])/;
const PLAIN =
  /^(<|[ox](?=--|==))?(-{2,}|={2,}|-\.+-|~{3,})(>|[ox](?![A-Za-z0-9_]))?/;

// `most`: how many nodes and edges it makes before it gives up (`TOO_MANY`).
export function parseFlowchart(source, most = MOST) {
  const all = lines(source);
  const head = /^(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)?/i.exec(all[0].trim());
  const g = {
    direction: (head?.[1] ?? 'TD').toUpperCase(),
    nodes: new Map(),
    edges: [],
    groups: [],
  };
  const open = [];
  const node = (id, label, shape) => {
    let n = g.nodes.get(id);
    if (!n) {
      if (g.nodes.size + g.edges.length >= most) throw TOO_MANY;
      n = { id, label: id, shape: 'rect' };
      g.nodes.set(id, n);
    }
    // A node named inside a subgraph belongs to it, wherever it was first written.
    for (const group of open) group.members.add(id);
    if (label !== undefined) {
      n.label = label;
      n.shape = shape;
    }
    return n;
  };
  for (const raw of all.slice(1)) {
    for (const statement of statements(raw)) {
      let s = statement.trim();
      if (!s) continue;
      const sub = /^subgraph\s+(.*)$/i.exec(s);
      if (sub) {
        const m = /^([^\s[]+)\s*(?:\[(.*)\])?$/.exec(sub[1].trim());
        const group = {
          id: m?.[1] ?? sub[1],
          title: clean(m?.[2] ?? m?.[1] ?? sub[1]),
          members: new Set(),
        };
        g.groups.push(group);
        open.push(group);
        continue;
      }
      if (/^end$/i.test(s)) {
        open.pop();
        continue;
      }
      if (
        /^(classDef|class|style|linkStyle|click|direction|accTitle|accDescr)\b/i.test(
          s
        )
      )
        continue;
      // One statement: node (& node)* (edge node (& node)*)*
      let from = null;
      let pending = null;
      while (s) {
        const group = [];
        for (;;) {
          const m = ID.exec(s);
          if (!m) break;
          const id = m[0];
          s = s.slice(id.length);
          let made = false;
          for (const [opener, closer, shape] of SHAPES) {
            if (!s.startsWith(opener)) continue;
            const end = findClose(s, opener.length, closer);
            if (end < 0) continue;
            node(id, clean(s.slice(opener.length, end)), shape);
            s = s.slice(end + closer.length);
            made = true;
            break;
          }
          if (!made) {
            const at = /^@\{([^}]*)\}/.exec(s);
            if (at) {
              const label = /label:\s*"([^"]*)"/.exec(at[1]);
              node(
                id,
                label ? label[1] : undefined,
                /shape:\s*(diam|decision)/.test(at[1]) ? 'diamond' : 'rect'
              );
              s = s.slice(at[0].length);
            } else node(id);
          }
          s = s.replace(/^:::[\w-]+/, '').trimStart();
          group.push(id);
          if (s.startsWith('&')) {
            s = s.slice(1).trimStart();
            continue;
          }
          break;
        }
        if (!group.length) break;
        if (from && pending)
          for (const a of from)
            for (const b of group) {
              if (g.nodes.size + g.edges.length >= most) throw TOO_MANY;
              g.edges.push({ from: a, to: b, ...pending });
            }
        from = group;
        pending = null;
        s = s.trimStart();
        let m = LABELED.exec(s);
        if (m) {
          pending = {
            label: clean(m[3]),
            style: m[2].startsWith('==')
              ? 'thick'
              : m[2].startsWith('-.')
                ? 'dotted'
                : 'solid',
            arrow: />|[ox]$/.test(m[4]),
            back: Boolean(m[1]),
          };
          s = s.slice(m[0].length).trimStart();
          continue;
        }
        m = PLAIN.exec(s);
        if (!m) break;
        pending = {
          label: '',
          style: m[2].startsWith('=')
            ? 'thick'
            : m[2].includes('.')
              ? 'dotted'
              : 'solid',
          arrow: Boolean(m[3]),
          back: m[1] === '<',
        };
        s = s.slice(m[0].length).trimStart();
        const lab = /^\|([^|]*)\|/.exec(s);
        if (lab) {
          pending.label = clean(lab[1]);
          s = s.slice(lab[0].length).trimStart();
        }
      }
    }
  }
  return g;
}

function findClose(s, from, closer) {
  let quoted = false;
  for (let i = from; i < s.length; i += 1) {
    if (s[i] === '"') quoted = !quoted;
    else if (!quoted && s.startsWith(closer, i)) return i;
  }
  return -1;
}

export function parseState(source) {
  const g = { direction: 'TD', nodes: new Map(), edges: [], groups: [] };
  let ends = 0;
  const node = (id, side) => {
    if (id === '[*]') {
      const key = side === 'from' ? '__start' : `__end${(ends += 1)}`;
      if (!g.nodes.has(key))
        g.nodes.set(key, {
          id: key,
          label: '',
          shape: side === 'from' ? 'start' : 'end',
        });
      return key;
    }
    if (!g.nodes.has(id)) g.nodes.set(id, { id, label: id, shape: 'round' });
    return id;
  };
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    const dir = /^direction\s+(TD|TB|LR|RL|BT)/i.exec(s);
    if (dir) {
      g.direction = dir[1].toUpperCase();
      continue;
    }
    const named = /^state\s+"([^"]*)"\s+as\s+(\S+)/.exec(s);
    if (named) {
      node(named[2]);
      g.nodes.get(named[2]).label = named[1];
      continue;
    }
    const edge =
      /^(\[\*\]|[^\s:-]+)\s*-->\s*(\[\*\]|[^\s:]+)\s*(?::\s*(.*))?$/.exec(s);
    if (edge) {
      const from = node(edge[1], 'from');
      const to = node(edge[2], 'to');
      g.edges.push({
        from,
        to,
        label: clean(edge[3] ?? ''),
        style: 'solid',
        arrow: true,
      });
      continue;
    }
    const described = /^([^\s:{}]+)\s*:\s*(.+)$/.exec(s);
    if (described && !/^(state|note)\b/.test(s)) {
      node(described[1]);
      g.nodes.get(described[1]).label = clean(described[2]);
    }
  }
  return g;
}

function parseMindmap(source) {
  const g = {
    direction: 'LR',
    nodes: new Map(),
    edges: [],
    groups: [],
    tree: true,
  };
  const stack = [];
  let count = 0;
  for (const raw of lines(source).slice(1)) {
    const indent = raw.length - raw.trimStart().length;
    let text = raw.trim();
    if (/^::icon|^:::/.test(text)) continue;
    let shape = 'round';
    const m =
      /^(?:[\w-]+)?(\(\(|\(|\[|\{\{|\)\))(.*?)(\)\)|\)|\]|\}\}|\(\()$/.exec(
        text
      );
    if (m) {
      text = m[2];
      shape = m[1] === '((' ? 'circle' : m[1] === '[' ? 'rect' : 'round';
    }
    const id = `m${(count += 1)}`;
    g.nodes.set(id, {
      id,
      label: clean(text),
      shape: stack.length ? shape : 'stadium',
    });
    while (stack.length && stack[stack.length - 1].indent >= indent)
      stack.pop();
    if (stack.length)
      g.edges.push({
        from: stack[stack.length - 1].id,
        to: id,
        label: '',
        style: 'solid',
        arrow: false,
      });
    stack.push({ id, indent });
  }
  return g;
}

// Layered layout: ranks by longest path, order by barycentre, then coordinates.
export function layoutGraph(g) {
  const ids = [...g.nodes.keys()];
  if (!ids.length) return null;
  const horizontal = g.direction === 'LR' || g.direction === 'RL';
  const out = new Map(ids.map(id => [id, []]));
  const into = new Map(ids.map(id => [id, []]));
  // Edges that would close a cycle are followed backwards for the ranking.
  const state = new Map();
  const forward = [];
  const visit = id => {
    state.set(id, 1);
    for (const e of g.edges.filter(x => x.from === id)) {
      if (!g.nodes.has(e.to) || e.to === id) continue;
      if (state.get(e.to) === 1) forward.push({ from: e.to, to: e.from });
      else {
        forward.push({ from: e.from, to: e.to });
        if (!state.has(e.to)) visit(e.to);
      }
    }
    state.set(id, 2);
  };
  const targets = new Set(g.edges.map(e => e.to));
  for (const id of ids) if (!targets.has(id) && !state.has(id)) visit(id);
  for (const id of ids) if (!state.has(id)) visit(id);
  for (const e of forward) {
    out.get(e.from).push(e.to);
    into.get(e.to).push(e.from);
  }
  const rank = new Map();
  const depth = (id, seen) => {
    if (rank.has(id)) return rank.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    let r = 0;
    for (const p of into.get(id)) r = Math.max(r, depth(p, seen) + 1);
    rank.set(id, r);
    return r;
  };
  for (const id of ids) depth(id, new Set());
  const ranks = [];
  for (const id of ids) (ranks[rank.get(id)] ??= []).push(id);
  for (let i = 0; i < ranks.length; i += 1) ranks[i] ??= [];
  // Order within ranks: a few sweeps of the barycentre heuristic.
  const pos = new Map();
  const index = () =>
    ranks.forEach(row => row.forEach((id, i) => pos.set(id, i)));
  index();
  for (let sweep = 0; sweep < 6; sweep += 1) {
    const down = sweep % 2 === 0;
    const order = down
      ? ranks.map((_, i) => i).slice(1)
      : ranks
          .map((_, i) => i)
          .slice(0, -1)
          .reverse();
    for (const r of order) {
      const near = down ? into : out;
      const key = new Map(
        ranks[r].map((id, i) => {
          const ns = near.get(id).filter(n => Math.abs(rank.get(n) - r) >= 1);
          return [
            id,
            ns.length
              ? ns.reduce((sum, n) => sum + pos.get(n), 0) / ns.length
              : i,
          ];
        })
      );
      ranks[r].sort((a, b) => key.get(a) - key.get(b));
      index();
    }
  }
  // Sizes.
  const size = new Map();
  for (const id of ids) {
    const n = g.nodes.get(id);
    if (n.shape === 'start' || n.shape === 'end') {
      size.set(id, { w: 18, h: 18, lines: [] });
      continue;
    }
    const rows = wrap(n.label, 190);
    let w = Math.max(...rows.map(r => textWidth(r))) + 28;
    let h = rows.length * LINE + 16;
    if (n.shape === 'diamond') {
      w = w * 1.25 + 24;
      h += 22;
    } else if (n.shape === 'circle') {
      w = Math.max(w, h) + 8;
      h = w;
    } else if (n.shape === 'hexagon' || n.shape === 'stadium') w += 14;
    size.set(id, {
      w: Math.max(48, Math.round(w)),
      h: Math.round(h),
      lines: rows,
    });
  }
  const GAP = horizontal ? 22 : 30; // between neighbours of a rank
  const labelled = g.edges.some(e => e.label);
  const STEP = horizontal ? (labelled ? 70 : 52) : labelled ? 52 : 40; // between ranks
  const along = id => (horizontal ? size.get(id).h : size.get(id).w);
  const across = id => (horizontal ? size.get(id).w : size.get(id).h);
  const span = ranks.map(
    row =>
      row.reduce((sum, id) => sum + along(id), 0) +
      GAP * Math.max(0, row.length - 1)
  );
  const widest = Math.max(...span);
  const thick = ranks.map(row => Math.max(0, ...row.map(across)));
  const place = new Map();
  let offset = 0;
  ranks.forEach((row, r) => {
    let at = (widest - span[r]) / 2;
    for (const id of row) {
      const a = along(id);
      const c = across(id);
      const centre = offset + thick[r] / 2;
      place.set(
        id,
        horizontal ? { x: centre - c / 2, y: at } : { x: at, y: centre - c / 2 }
      );
      at += a + GAP;
    }
    offset += thick[r] + STEP;
  });
  // Pull nodes towards the middle of what they connect to, keeping their order and gaps.
  for (let pass = 0; pass < 4; pass += 1) {
    const order =
      pass % 2 === 0
        ? ranks.map((_, i) => i)
        : ranks.map((_, i) => i).reverse();
    for (const r of order) {
      const row = ranks[r];
      const want = row.map(id => {
        const ns = [...into.get(id), ...out.get(id)];
        if (!ns.length) return null;
        const mid =
          ns.reduce(
            (sum, n) =>
              sum +
              (horizontal
                ? place.get(n).y + size.get(n).h / 2
                : place.get(n).x + size.get(n).w / 2),
            0
          ) / ns.length;
        return mid - along(id) / 2;
      });
      let floor = -Infinity;
      row.forEach((id, i) => {
        const p = place.get(id);
        const cur = horizontal ? p.y : p.x;
        const next = Math.max(floor, want[i] === null ? cur : want[i]);
        if (horizontal) p.y = next;
        else p.x = next;
        floor = next + along(id) + GAP;
      });
      let ceil = Infinity;
      for (let i = row.length - 1; i >= 0; i -= 1) {
        const id = row[i];
        const p = place.get(id);
        const cur = horizontal ? p.y : p.x;
        const next = Math.min(cur, ceil - along(id));
        if (horizontal) p.y = next;
        else p.x = next;
        ceil = next - GAP;
      }
    }
  }
  if (g.direction === 'BT' || g.direction === 'RL') {
    const total = offset - STEP;
    for (const id of ids) {
      const p = place.get(id);
      if (horizontal) p.x = total - p.x - size.get(id).w;
      else p.y = total - p.y - size.get(id).h;
    }
  }
  // Normalise to the picture's own corner, with a margin for groups.
  const PAD = g.groups.length ? 26 : 10;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const id of ids) {
    const p = place.get(id);
    const s = size.get(id);
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + s.w);
    maxY = Math.max(maxY, p.y + s.h);
  }
  const nodes = ids.map(id => {
    const p = place.get(id);
    const s = size.get(id);
    const n = g.nodes.get(id);
    return {
      id,
      x: Math.round(p.x - minX + PAD),
      y: Math.round(p.y - minY + PAD),
      w: s.w,
      h: s.h,
      lines: s.lines,
      shape: n.shape,
    };
  });
  const byId = new Map(nodes.map(n => [n.id, n]));
  const reverse = g.direction === 'BT' || g.direction === 'RL';
  const edges = g.edges
    .filter(e => byId.has(e.from) && byId.has(e.to) && e.from !== e.to)
    .map(e => {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      const sameRank = rank.get(e.from) === rank.get(e.to);
      const forwardEdge = reverse
        ? rank.get(e.from) > rank.get(e.to)
        : rank.get(e.from) < rank.get(e.to);
      let p1;
      let p2;
      let c1;
      let c2;
      if (!sameRank && !forwardEdge) {
        // An edge that goes back up the ranks swings round the side, so it does not lie
        // on the edges that come down.
        if (horizontal) {
          p1 = { x: a.x + a.w / 2, y: a.y + a.h };
          p2 = { x: b.x + b.w / 2, y: b.y + b.h };
          const far = Math.max(p1.y, p2.y) + 34;
          c1 = { x: p1.x, y: far };
          c2 = { x: p2.x, y: far };
        } else {
          p1 = { x: a.x + a.w, y: a.y + a.h / 2 };
          p2 = { x: b.x + b.w, y: b.y + b.h / 2 };
          const far = Math.max(p1.x, p2.x) + 44;
          c1 = { x: far, y: p1.y };
          c2 = { x: far, y: p2.y };
        }
      } else if (horizontal && !sameRank) {
        const right = forwardEdge !== reverse;
        p1 = { x: right ? a.x + a.w : a.x, y: a.y + a.h / 2 };
        p2 = { x: right ? b.x : b.x + b.w, y: b.y + b.h / 2 };
        const bend = Math.max(18, Math.abs(p2.x - p1.x) / 2);
        c1 = { x: p1.x + (right ? bend : -bend), y: p1.y };
        c2 = { x: p2.x + (right ? -bend : bend), y: p2.y };
      } else if (!horizontal && !sameRank) {
        const down = forwardEdge !== reverse;
        p1 = { x: a.x + a.w / 2, y: down ? a.y + a.h : a.y };
        p2 = { x: b.x + b.w / 2, y: down ? b.y : b.y + b.h };
        const bend = Math.max(16, Math.abs(p2.y - p1.y) / 2);
        c1 = { x: p1.x, y: p1.y + (down ? bend : -bend) };
        c2 = { x: p2.x, y: p2.y + (down ? -bend : bend) };
      } else {
        // Neighbours in one rank: a straight line between the facing sides.
        const leftToRight = horizontal ? a.y < b.y : a.x < b.x;
        p1 = horizontal
          ? { x: a.x + a.w / 2, y: leftToRight ? a.y + a.h : a.y }
          : { x: leftToRight ? a.x + a.w : a.x, y: a.y + a.h / 2 };
        p2 = horizontal
          ? { x: b.x + b.w / 2, y: leftToRight ? b.y : b.y + b.h }
          : { x: leftToRight ? b.x : b.x + b.w, y: b.y + b.h / 2 };
        c1 = p1;
        c2 = p2;
      }
      const mid = {
        x: (p1.x + 3 * c1.x + 3 * c2.x + p2.x) / 8,
        y: (p1.y + 3 * c1.y + 3 * c2.y + p2.y) / 8,
      };
      return {
        from: e.from,
        to: e.to,
        p1,
        p2,
        c1,
        c2,
        mid,
        label: e.label ?? '',
        style: e.style ?? 'solid',
        arrow: e.arrow !== false,
        back: Boolean(e.back),
      };
    });
  const groups = g.groups
    .map(group => {
      const members = [...group.members]
        .map(id => byId.get(id))
        .filter(Boolean);
      if (!members.length) return null;
      const x1 = Math.min(...members.map(n => n.x)) - 12;
      const y1 = Math.min(...members.map(n => n.y)) - 22;
      const x2 = Math.max(...members.map(n => n.x + n.w)) + 12;
      const y2 = Math.max(...members.map(n => n.y + n.h)) + 10;
      return {
        title: group.title,
        x: Math.max(0, x1),
        y: Math.max(0, y1),
        w: x2 - Math.max(0, x1),
        h: y2 - Math.max(0, y1),
      };
    })
    .filter(Boolean);
  // Room for the edges that swing round the side.
  let extraW = 0;
  let extraH = 0;
  for (const e of edges) {
    const reach = (e.p1.x + 3 * e.c1.x + 3 * e.c2.x + e.p2.x) / 8;
    const drop = (e.p1.y + 3 * e.c1.y + 3 * e.c2.y + e.p2.y) / 8;
    const labelW = e.label ? e.label.length * 3.4 + 8 : 4;
    extraW = Math.max(extraW, reach + labelW - (maxX - minX + PAD * 2));
    extraH = Math.max(extraH, drop + 12 - (maxY - minY + PAD * 2));
  }
  return {
    kind: 'graph',
    width: Math.round(maxX - minX + PAD * 2 + Math.max(0, extraW)),
    height: Math.round(maxY - minY + PAD * 2 + Math.max(0, extraH)),
    nodes,
    edges,
    groups,
  };
}

// -- sequence -----------------------------------------------------------------------------------

export function parseSequence(source) {
  const people = [];
  const names = new Map();
  const add = (id, label) => {
    if (!names.has(id)) {
      names.set(id, label ?? id);
      people.push(id);
    } else if (label) names.set(id, label);
    return id;
  };
  const steps = [];
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m = /^(participant|actor)\s+(\S+?)(?:\s+as\s+(.+))?$/i.exec(s);
    if (m) {
      add(m[2], m[3] ? clean(m[3]) : undefined);
      continue;
    }
    m = /^Note\s+(over|left of|right of)\s+([^:]+):\s*(.*)$/i.exec(s);
    if (m) {
      const who = m[2].split(',').map(x => add(x.trim()));
      steps.push({
        type: 'note',
        side: m[1].toLowerCase(),
        who,
        text: clean(m[3]),
      });
      continue;
    }
    m =
      /^(loop|alt|opt|par|critical|break|rect|else|and|option)\b\s*(.*)$/i.exec(
        s
      );
    if (m) {
      if (m[1].toLowerCase() !== 'rect')
        steps.push({
          type: 'frame',
          word: m[1].toLowerCase(),
          text: clean(m[2]),
        });
      continue;
    }
    if (/^end$/i.test(s)) {
      steps.push({ type: 'end' });
      continue;
    }
    if (
      /^(activate|deactivate|autonumber|title|box|link|links|properties|create|destroy)\b/i.test(
        s
      )
    )
      continue;
    // (No two parts of this pattern may take the same blanks: with a blank's run free
    // to four of them, "A->>" + 250 blanks + "B" and no colon took 3.8 s, 500 blanks
    // more than a row's drawing ever gets. The names are trimmed here, and the mark of
    // an activation before the second, "+" or "-", is taken off it.)
    m = /^([^\s:+-][^:]*?)(<<-->>|<<->>|-->>|->>|--x|-x|--\)|-\)|-->|->)([^:]+):\s*(.*)$/.exec(s);
    if (m) {
      const from = add(m[1].trim());
      const who = m[3].trim();
      const to = add(who.replace(/^[+-]\s*/, '') || who);
      steps.push({
        type: 'message',
        from,
        to,
        text: clean(m[4]),
        dashed: m[2].startsWith('--') || m[2].startsWith('<<--'),
        head: /x$/.test(m[2])
          ? 'cross'
          : /\)$/.test(m[2])
            ? 'open'
            : />>$/.test(m[2])
              ? 'arrow'
              : 'line',
      });
    }
  }
  return { people, names, steps };
}

function layoutSequence(seq) {
  if (!seq.people.length) return null;
  const col = new Map();
  const boxes = seq.people.map(id => ({
    id,
    label: seq.names.get(id),
    w: Math.max(72, Math.round(textWidth(seq.names.get(id)) + 28)),
  }));
  // Columns are as far apart as the widest message between neighbours needs.
  const gaps = boxes.map(() => 60);
  const at = new Map(seq.people.map((id, i) => [id, i]));
  for (const step of seq.steps) {
    if (step.type !== 'message') continue;
    const a = at.get(step.from);
    const b = at.get(step.to);
    const need = textWidth(step.text) + 36;
    if (a === b) gaps[a] = Math.max(gaps[a], need * 0.9 + 30);
    else {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const share = need / (hi - lo);
      for (let i = lo; i < hi; i += 1)
        gaps[i] = Math.max(
          gaps[i],
          share - (boxes[i].w + boxes[i + 1].w) / 2 + 40
        );
    }
  }
  let x = 8;
  boxes.forEach((box, i) => {
    box.x = Math.round(x);
    col.set(box.id, Math.round(x + box.w / 2));
    x += box.w + Math.max(24, gaps[i]);
  });
  const width = Math.round(
    boxes[boxes.length - 1].x +
      boxes[boxes.length - 1].w +
      8 +
      (seq.steps.some(
        s =>
          s.type === 'message' &&
          s.from === s.to &&
          at.get(s.from) === boxes.length - 1
      )
        ? 90
        : 0)
  );
  const HEAD = 34;
  let y = HEAD + 20;
  const messages = [];
  const notes = [];
  const frames = [];
  const openFrames = [];
  for (const step of seq.steps) {
    if (step.type === 'message') {
      const x1 = col.get(step.from);
      const x2 = col.get(step.to);
      const rows = wrap(step.text, 260);
      y += (rows.length - 1) * LINE;
      messages.push({
        x1,
        x2,
        y,
        self: step.from === step.to,
        rows,
        dashed: step.dashed,
        head: step.head,
      });
      y += step.from === step.to ? 44 : 34;
    } else if (step.type === 'note') {
      const xs = step.who.map(id => col.get(id));
      const rows = wrap(step.text, 200);
      const w = Math.max(80, Math.max(...rows.map(r => textWidth(r))) + 20);
      let nx = (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2;
      if (step.side === 'left of') nx = xs[0] - w - 10;
      else if (step.side === 'right of') nx = xs[0] + 10;
      notes.push({
        x: Math.max(4, Math.round(nx)),
        y: y - 12,
        w: Math.round(w),
        h: rows.length * LINE + 10,
        rows,
      });
      y += rows.length * LINE + 18;
    } else if (step.type === 'frame') {
      if (['else', 'and', 'option'].includes(step.word) && openFrames.length) {
        openFrames[openFrames.length - 1].splits.push({
          y: y - 14,
          text: step.text,
        });
        y += 16;
      } else {
        openFrames.push({
          y: y - 16,
          word: step.word,
          text: step.text,
          splits: [],
        });
        y += 18;
      }
    } else if (step.type === 'end' && openFrames.length) {
      const f = openFrames.pop();
      frames.push({ ...f, h: y - f.y - 6, inset: openFrames.length * 6 });
      y += 8;
    }
  }
  for (const f of openFrames) frames.push({ ...f, h: y - f.y - 6, inset: 0 });
  const height = y + 6;
  return {
    kind: 'sequence',
    width,
    height,
    boxes: boxes.map(b => ({ ...b, y: 0, h: HEAD })),
    lifelines: boxes.map(b => ({ x: col.get(b.id), y1: HEAD, y2: height - 4 })),
    messages,
    notes,
    frames: frames.map(f => ({
      ...f,
      x: 3 + f.inset,
      w: width - 6 - f.inset * 2,
    })),
  };
}

// -- pie ----------------------------------------------------------------------------------------

export function parsePie(source) {
  const all = lines(source);
  const pie = { title: '', slices: [], showData: /showData/.test(all[0]) };
  const inline = /^pie(?:\s+showData)?\s+title\s+(.+)$/i.exec(all[0].trim());
  if (inline) pie.title = clean(inline[1]);
  for (const raw of all.slice(1)) {
    const s = raw.trim();
    const title = /^title\s+(.+)$/i.exec(s);
    if (title) {
      pie.title = clean(title[1]);
      continue;
    }
    const m = /^"([^"]*)"\s*:\s*([\d.]+)/.exec(s);
    if (m) pie.slices.push({ label: decoded(m[1]), value: Number(m[2]) });
  }
  return pie;
}

function layoutPie(pie) {
  const total = pie.slices.reduce((sum, s) => sum + s.value, 0);
  if (!total) return null;
  const R = 74;
  const cx = R + 8;
  const top = pie.title ? 26 : 4;
  const cy = top + R + 4;
  let angle = -Math.PI / 2;
  const slices = pie.slices.map((s, i) => {
    const sweep = (s.value / total) * Math.PI * 2;
    const a1 = angle;
    const a2 = angle + sweep;
    angle = a2;
    return {
      index: i,
      label: s.label,
      value: s.value,
      percent: (s.value / total) * 100,
      large: sweep > Math.PI,
      x1: cx + R * Math.cos(a1),
      y1: cy + R * Math.sin(a1),
      x2: cx + R * Math.cos(a2),
      y2: cy + R * Math.sin(a2),
      full: sweep > Math.PI * 2 - 0.0001,
    };
  });
  const legendW =
    Math.max(...pie.slices.map(s => textWidth(`${s.label} 100.0%`))) + 30;
  return {
    kind: 'pie',
    title: pie.title,
    cx,
    cy,
    r: R,
    slices,
    legendX: cx + R + 24,
    legendY: top + 8,
    width: Math.round(cx + R + 24 + legendW),
    height: Math.round(
      Math.max(cy + R + 8, top + 8 + pie.slices.length * 20 + 6)
    ),
  };
}

// -- xy chart -----------------------------------------------------------------------------------

function numberList(text) {
  return text
    .split(',')
    .map(x => Number(x.trim()))
    .filter(x => Number.isFinite(x));
}

// An axis line of an xy chart, read in one pass. It was read by patterns that try every
// place of a line for a number before an arrow, and from every place every length of
// that number: five lines of 1,000 dots were 50 ms, inside a frame. What they answered
// is what this answers (test/draw23-axis.test.mjs holds the two against each other):
//   a number  one or more of digits, dots and dashes
//   a range   the first number that blanks and "-->" follow, and the number after it
//   a label   in quotes, or the fewest letters, up to where blanks and then a range's
//             first number with its arrow, the line's end or (x) a "[" follow
const BLANK = /\s/;
const inNumber = c => (c >= '0' && c <= '9') || c === '.' || c === '-';

// For each place of `t`: where the blanks from there end, and where the number from
// there ends.
function axisPlaces(t) {
  const n = t.length;
  const blanks = new Int32Array(n + 1);
  const number = new Int32Array(n + 1);
  blanks[n] = n;
  number[n] = n;
  for (let i = n - 1; i >= 0; i -= 1) {
    blanks[i] = BLANK.test(t[i]) ? blanks[i + 1] : i;
    number[i] = inNumber(t[i]) ? number[i + 1] : i;
  }
  return { blanks, number };
}

// A number that begins at `at` with its arrow: { end: where the number ends, arrow:
// where the arrow does }, or null. The arrow stands after the whole number and blanks,
// or is the number's own last two dashes with the ">" behind them ("5-->9").
function numberWithArrow(t, at, { blanks, number }) {
  const end = number[at];
  if (end === at) return null;
  const arrow = blanks[end];
  if (arrow > end && t.startsWith('-->', arrow)) return { end, arrow: arrow + 3 };
  if (t[end] === '>' && end - 2 > at && t[end - 1] === '-' && t[end - 2] === '-')
    return { end: end - 2, arrow: end + 1 };
  return null;
}

// [from, to] of "… from --> to …", as they are written, or null.
function axisRange(t, places = axisPlaces(t)) {
  for (let i = 0; i < t.length; i += 1) {
    if (!inNumber(t[i])) continue;
    const first = numberWithArrow(t, i, places);
    const second = first ? places.blanks[first.arrow] : 0;
    if (first && places.number[second] > second)
      return [t.slice(i, first.end), t.slice(second, places.number[second])];
    // (No other place of this number does better: they end where it ends.)
    i = places.number[i];
  }
  return null;
}

// The label an axis line begins with, or null. `x`: the x axis', which a "[" ends too
// and which may hold digits.
function axisLabel(t, x, places = axisPlaces(t)) {
  const n = t.length;
  const ends = at => {
    const next = places.blanks[at];
    if (next === n || (x && t[next] === '[')) return true;
    return numberWithArrow(t, next, places) !== null;
  };
  if (t[0] === '"') {
    const close = t.indexOf('"', 1);
    if (close > 0 && ends(close + 1)) return t.slice(0, close + 1);
  }
  const digit = c => c >= '0' && c <= '9';
  if (!n || digit(t[0]) || t[0] === '-' || (x && t[0] === '[')) return null;
  for (let to = 1; to <= n; to += 1) {
    if (to > 1 && (x ? t[to - 1] === '[' : digit(t[to - 1]))) return null;
    if (ends(to)) return t.slice(0, to);
  }
  return null;
}

export function parseXY(source) {
  const chart = {
    title: '',
    categories: null,
    xLabel: '',
    yLabel: '',
    yMin: null,
    yMax: null,
    series: [],
    horizontal: /horizontal/.test(lines(source)[0]),
  };
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m = /^title\s+(.+)$/i.exec(s);
    if (m) {
      chart.title = clean(m[1]);
      continue;
    }
    m = /^x-axis\s+(.*)$/i.exec(s);
    if (m) {
      // (The list: from the first "[" to the last "]" after it.)
      const open = m[1].indexOf('[');
      const close = m[1].lastIndexOf(']');
      if (open >= 0 && close > open)
        chart.categories = m[1].slice(open + 1, close).split(',').map(x => clean(x));
      const label = axisLabel(m[1].trim(), true);
      if (label !== null) chart.xLabel = clean(label);
      continue;
    }
    m = /^y-axis\s+(.*)$/i.exec(s);
    if (m) {
      const places = axisPlaces(m[1]);
      const range = axisRange(m[1], places);
      if (range) {
        chart.yMin = Number(range[0]);
        chart.yMax = Number(range[1]);
      }
      const label = axisLabel(m[1].trim(), false, m[1].trim() === m[1] ? places : undefined);
      if (label !== null) chart.yLabel = clean(label);
      continue;
    }
    m = /^(bar|line)\s+(?:"([^"]*)"\s+)?\[(.*)\]/i.exec(s);
    if (m)
      chart.series.push({
        type: m[1].toLowerCase(),
        name: m[2] ?? '',
        values: numberList(m[3]),
      });
  }
  return chart;
}

function niceStep(span, ticks) {
  const raw = span / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

function layoutXY(chart) {
  const n = Math.max(0, ...chart.series.map(s => s.values.length));
  if (!n) return null;
  const cats =
    chart.categories ?? Array.from({ length: n }, (_, i) => String(i + 1));
  const values = chart.series.flatMap(s => s.values);
  let lo = chart.yMin ?? Math.min(0, ...values);
  let hi = chart.yMax ?? Math.max(...values);
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo, 4);
  if (chart.yMin === null) lo = Math.floor(lo / step) * step;
  if (chart.yMax === null) hi = Math.ceil(hi / step) * step;
  // (An axis whose step does not move its mark, or is no number, makes no chart, and
  // the source is shown: bounds of 400 digits, or 1e16 to 1e16 + 4, drew ticks without
  // end inside the row's drawing.)
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(step > 0) || lo + step === lo || (hi - lo) / step > 100)
    return null;
  // (Each mark by its number, never by adding the step to the mark before: across a
  // power of two a later mark stops moving though the first one moved, 9007199254740990
  // to …994, or 0.9999999999999998 to 1.0000000000000002, and the ticks had no end. A
  // mark that does not move makes no chart either.)
  const ticks = [];
  for (let i = 0; i <= 101; i += 1) {
    const v = lo + i * step;
    if (!(v <= hi + step / 1000)) break;
    if (i && v === lo + (i - 1) * step) return null;
    ticks.push(Number(v.toFixed(10)));
  }
  const fmt = v =>
    Math.abs(v) >= 1000
      ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k`
      : String(Number(v.toFixed(2)));
  const left =
    Math.max(...ticks.map(t => textWidth(fmt(t), 11))) +
    14 +
    (chart.yLabel ? 4 : 0);
  const top = (chart.title ? 28 : 8) + (chart.yLabel ? 16 : 0);
  const band = Math.max(
    34,
    Math.min(84, Math.max(...cats.map(c => textWidth(c, 11))) + 14)
  );
  const plotW = band * n;
  const plotH = 160;
  const scale = v => top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const bars = chart.series.filter(s => s.type === 'bar');
  const barW = Math.max(
    6,
    Math.min(34, (band - 10) / Math.max(1, bars.length))
  );
  const rects = [];
  bars.forEach((s, bi) => {
    s.values.forEach((v, i) => {
      const x = left + band * i + (band - barW * bars.length) / 2 + barW * bi;
      const y0 = scale(Math.max(lo, Math.min(hi, 0)));
      const y1 = scale(v);
      rects.push({
        x: Math.round(x),
        y: Math.round(Math.min(y0, y1)),
        w: Math.round(barW) - 1,
        h: Math.max(1, Math.round(Math.abs(y1 - y0))),
        series: chart.series.indexOf(s),
        value: v,
      });
    });
  });
  const polylines = chart.series
    .filter(s => s.type === 'line')
    .map(s => ({
      series: chart.series.indexOf(s),
      points: s.values.map((v, i) => ({
        x: left + band * i + band / 2,
        y: scale(v),
        value: v,
      })),
    }));
  const named = chart.series.filter(s => s.name);
  const legend = named.map(s => ({
    name: s.name,
    series: chart.series.indexOf(s),
    type: s.type,
  }));
  const height =
    top + plotH + 24 + (chart.xLabel ? 16 : 0) + (legend.length ? 22 : 0);
  return {
    kind: 'xychart',
    title: chart.title,
    width: Math.round(left + plotW + 12),
    height: Math.round(height),
    left: Math.round(left),
    top,
    plotW,
    plotH,
    ticks: ticks.map(t => ({ y: Math.round(scale(t)), text: fmt(t) })),
    cats: cats
      .slice(0, n)
      .map((c, i) => ({ x: Math.round(left + band * i + band / 2), text: c })),
    rects,
    polylines,
    legend,
    xLabel: chart.xLabel,
    yLabel: chart.yLabel,
    band,
  };
}
