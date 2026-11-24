// More mermaid kinds: gantt, quadrantChart, journey, kanban, gitGraph and timeline, each
// laid out as a "scene" (rectangles, lines, dots, polygons and one-line texts with
// coordinates and colour names) that one painter draws; class and ER diagrams go through
// the flowchart's graph layout. Pure, so it runs under node for the tests.
//
// Colour names: fg, muted, dim, line, bg, surface, accent, ok, warn, bad, c0..c7 (the
// series palette); "name/0.3" is that colour at 30%.
import { layoutGraph, textWidth, wrap } from './mermaid-layout.js';

const LINE = 17;
const DAY = 86400000;

function lines(source) {
  return String(source)
    .split('\n')
    .map(l => l.replace(/%%.*$/, '').trimEnd())
    .filter(l => l.trim());
}

const clean = text =>
  String(text ?? '')
    .trim()
    .replace(/^"([\s\S]*)"$/, '$1')
    .replace(/^'([\s\S]*)'$/, '$1')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

function newScene() {
  return {
    kind: 'scene',
    width: 0,
    height: 0,
    rects: [],
    lines: [],
    dots: [],
    polys: [],
    texts: [],
  };
}

// One line of text. `anchor` says what x is: its start, middle or end.
function put(s, x, y, text, opts = {}) {
  s.texts.push({
    x,
    y,
    text: String(text),
    color: 'fg',
    size: 12,
    anchor: 'start',
    ...opts,
  });
}

// Several lines, stacked from y; answers the y after the last.
function putLines(s, x, y, rows, opts = {}) {
  rows.forEach((row, i) => put(s, x, y + i * LINE, row, opts));
  return y + rows.length * LINE;
}

function finish(s, pad = 2) {
  let w = 0;
  let h = 0;
  for (const r of s.rects) {
    w = Math.max(w, r.x + r.w);
    h = Math.max(h, r.y + r.h);
  }
  for (const l of s.lines)
    for (const [x, y] of l.pts) {
      w = Math.max(w, x);
      h = Math.max(h, y);
    }
  for (const d of s.dots) {
    w = Math.max(w, d.x + d.r);
    h = Math.max(h, d.y + d.r);
  }
  for (const t of s.texts) {
    const tw = textWidth(t.text, t.size) + 4;
    const right =
      t.anchor === 'end'
        ? t.x
        : t.anchor === 'middle'
          ? t.x + tw / 2
          : t.x + tw;
    w = Math.max(w, right);
    h = Math.max(h, t.y + LINE);
  }
  s.width = Math.ceil(w + pad);
  s.height = Math.ceil(h + pad);
  return s;
}

export function sceneKind(source) {
  const first = lines(source)[0]?.trim() ?? '';
  if (/^gantt\b/i.test(first)) return 'gantt';
  if (/^quadrantChart\b/i.test(first)) return 'quadrant';
  if (/^journey\b/i.test(first)) return 'journey';
  if (/^kanban\b/i.test(first)) return 'kanban';
  if (/^gitGraph\b/i.test(first)) return 'gitgraph';
  if (/^timeline\b/i.test(first)) return 'timeline';
  if (/^classDiagram(-v2)?\b/i.test(first)) return 'class';
  if (/^erDiagram\b/i.test(first)) return 'er';
  return null;
}

// The picture of one of these kinds, or null (not one of them, or it does not parse).
export function scene(source) {
  try {
    switch (sceneKind(source)) {
      case 'gantt':
        return layoutGantt(parseGantt(source));
      case 'quadrant':
        return layoutQuadrant(parseQuadrant(source));
      case 'journey':
        return layoutJourney(parseJourney(source));
      case 'kanban':
        return layoutKanban(parseKanban(source));
      case 'gitgraph':
        return layoutGit(parseGit(source));
      case 'timeline':
        return layoutTimeline(parseTimeline(source));
      case 'class':
        return layoutGraph(parseClass(source));
      case 'er':
        return layoutGraph(parseER(source));
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// -- gantt --------------------------------------------------------------------------------------

const GANTT_TAGS = new Set(['done', 'active', 'crit', 'milestone', 'vert']);
const GANTT_SKIP =
  /^(axisFormat|tickInterval|excludes|includes|todayMarker|weekday|weekend|inclusiveEndDates|topAxis|displayMode|click|accTitle|accDescr)\b/i;
const UNITS = {
  ms: 1,
  s: 1000,
  m: 60000,
  h: 3600000,
  d: DAY,
  w: 7 * DAY,
  M: 30 * DAY,
  y: 365 * DAY,
};

export function parseGantt(source) {
  const g = { title: '', dateFormat: 'YYYY-MM-DD', tasks: [] };
  let section = null;
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m;
    if ((m = /^title\s+(.+)$/i.exec(s))) g.title = clean(m[1]);
    else if ((m = /^dateFormat\s+(.+)$/i.exec(s))) g.dateFormat = m[1].trim();
    else if (GANTT_SKIP.test(s)) continue;
    else if ((m = /^section\s+(.+)$/i.exec(s))) section = clean(m[1]);
    else {
      const at = s.indexOf(':');
      if (at < 0) continue;
      g.tasks.push({
        name: clean(s.slice(0, at)),
        section,
        meta: s
          .slice(at + 1)
          .split(',')
          .map(x => x.trim())
          .filter(Boolean),
      });
    }
  }
  return g;
}

function spanOf(text) {
  const m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|M|y)$/.exec(String(text).trim());
  return m ? Number(m[1]) * UNITS[m[2]] : null;
}

// A point in time as mermaid's date formats write it; null when it is not one.
function whenOf(text, format) {
  const s = String(text).trim();
  let m;
  if (
    (m =
      /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
        s
      ))
  )
    return Date.UTC(
      +m[1],
      +m[2] - 1,
      +m[3],
      +(m[4] ?? 0),
      +(m[5] ?? 0),
      +(m[6] ?? 0)
    );
  if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s)))
    return +m[1] * 3600000 + +m[2] * 60000 + +(m[3] ?? 0) * 1000;
  if ((m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s))) {
    const dayFirst = /^D/i.test(format);
    return Date.UTC(
      +m[3],
      (dayFirst ? +m[2] : +m[1]) - 1,
      dayFirst ? +m[1] : +m[2]
    );
  }
  if ((m = /^(\d{4})-(\d{1,2})$/.exec(s))) return Date.UTC(+m[1], +m[2] - 1, 1);
  if (/^\d{4}$/.test(s) && /^Y+$/.test(format)) return Date.UTC(+s, 0, 1);
  if (/^\d+(\.\d+)?$/.test(s)) {
    if (format === 'X') return Number(s) * 1000;
    if (format === 'x') return Number(s);
  }
  return null;
}

export function resolveGantt(g) {
  const byId = new Map();
  const out = [];
  let absolute = false;
  let prevEnd = null;
  for (const task of g.tasks) {
    const tags = task.meta.filter(x => GANTT_TAGS.has(x));
    const rest = task.meta.filter(x => !GANTT_TAGS.has(x));
    const isStart = x =>
      /^after\s/i.test(x) || whenOf(x, g.dateFormat) !== null;
    let id = null;
    let startText = null;
    let endText = null;
    if (rest.length >= 3) [id, startText, endText] = rest;
    else if (rest.length === 2) {
      if (isStart(rest[0])) [startText, endText] = rest;
      else [id, endText] = rest;
    } else if (rest.length === 1) endText = rest[0];
    let start = prevEnd ?? 0;
    if (startText) {
      const after = /^after\s+(.+)$/i.exec(startText);
      if (after) {
        const ends = after[1]
          .split(/\s+/)
          .map(x => byId.get(x)?.end)
          .filter(x => x !== undefined);
        if (ends.length) start = Math.max(...ends);
      } else {
        const at = whenOf(startText, g.dateFormat);
        if (at !== null) {
          start = at;
          absolute = true;
        }
      }
    }
    let end = start;
    if (endText) {
      const span = spanOf(endText);
      const until = /^until\s+(\S+)/i.exec(endText);
      if (span !== null) end = start + span;
      else if (until && byId.has(until[1])) end = byId.get(until[1]).start;
      else {
        const at = whenOf(endText, g.dateFormat);
        if (at !== null) {
          end = at;
          absolute = true;
        }
      }
    }
    const milestone = tags.includes('milestone');
    const item = {
      name: task.name,
      section: task.section,
      start,
      end: Math.max(end, start),
      milestone,
      done: tags.includes('done'),
      active: tags.includes('active'),
      crit: tags.includes('crit'),
    };
    if (id) byId.set(id, item);
    out.push(item);
    prevEnd = item.end;
  }
  return { tasks: out, absolute };
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const pad2 = n => String(n).padStart(2, '0');

// Tick marks of a time span: [{ at, label }], at most about nine.
// (Every loop here ends by a count of its own as well: a task of 99,000,000 days, or of
// more days than a number holds, made a step that did not move the mark, or a date past
// what a Date holds, which compares false with everything, and the row's drawing never
// ended: the pane stood still on a diagram an answer wrote, at every start anew.)
const TICKS_MOST = 64;
const DATE_MOST = 8.64e15;
export function timeTicks(min, max, absolute) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  const span = Math.max(1, max - min);
  const steps = [
    60000,
    300000,
    900000,
    1800000,
    3600000,
    3 * 3600000,
    6 * 3600000,
    12 * 3600000,
    DAY,
    2 * DAY,
    7 * DAY,
    14 * DAY,
  ];
  const step = steps.find(x => span / x <= 9);
  const ticks = [];
  if (!absolute) {
    const unit = step ?? 30 * DAY;
    const use = step ?? Math.ceil(span / 8 / (30 * DAY)) * 30 * DAY;
    for (let at = min; at <= max + 1 && ticks.length < TICKS_MOST && at + use !== at; at += use) {
      const d = at - min;
      ticks.push({
        at,
        label:
          unit < 3600000
            ? `${Math.round(d / 60000)}m`
            : unit < DAY
              ? `${Math.round(d / 3600000)}h`
              : unit < 7 * DAY
                ? `day ${Math.round(d / DAY)}`
                : `week ${Math.round(d / (7 * DAY))}`,
      });
    }
    return ticks;
  }
  if (step) {
    let at = Math.floor(min / step) * step;
    if (step === 7 * DAY || step === 14 * DAY) {
      // Weeks start on Monday (1970-01-01 was a Thursday).
      const day = Math.floor(min / DAY);
      at = (day - ((day + 3) % 7)) * DAY;
    }
    for (let n = 0; at <= max + 1 && n < TICKS_MOST && at + step !== at; at += step, n += 1) {
      if (at < min - 1) continue;
      const d = new Date(at);
      ticks.push({
        at,
        label:
          step < DAY
            ? `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`
            : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`,
      });
    }
    return ticks;
  }
  // Months, quarters or years.
  const months = span / (30.44 * DAY);
  const by =
    months <= 9
      ? 1
      : months <= 27
        ? 3
        : months <= 54
          ? 6
          : 12 * Math.ceil(months / 108);
  const first = new Date(min);
  let y = first.getUTCFullYear();
  let m =
    Math.ceil((first.getUTCMonth() + (first.getUTCDate() > 1 ? 1 : 0)) / by) *
    by;
  for (;;) {
    const at = Date.UTC(y, m, 1);
    if (!(at <= max + 1) || ticks.length >= TICKS_MOST) break;
    const d = new Date(at);
    ticks.push({
      at,
      label:
        by >= 12
          ? String(d.getUTCFullYear())
          : d.getUTCMonth() === 0 || !ticks.length
            ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
            : MONTHS[d.getUTCMonth()],
    });
    m += by;
    y += Math.floor(m / 12);
    m %= 12;
  }
  return ticks;
}

export function layoutGantt(g) {
  const { tasks, absolute } = resolveGantt(g);
  if (!tasks.length) return null;
  const s = newScene();
  const min = Math.min(...tasks.map(t => t.start));
  let max = Math.max(...tasks.map(t => t.end));
  // (Times no Date holds make no chart: the source is shown.)
  if (!(Math.abs(min) <= DATE_MOST) || !(Math.abs(max) <= DATE_MOST)) return null;
  if (max <= min) max = min + DAY;
  const sections = [...new Set(tasks.map(t => t.section))];
  const named = sections.some(Boolean);
  const gutter = named
    ? Math.min(150, Math.max(...sections.map(x => textWidth(x ?? '', 12)))) + 18
    : 0;
  const W = 600;
  const ROW = 26;
  const BAR = 18;
  const x = t => gutter + ((t - min) / (max - min)) * W;
  let top = 0;
  if (g.title) {
    put(s, gutter + W / 2, 0, g.title, {
      anchor: 'middle',
      bold: true,
      size: 12.5,
    });
    top = 26;
  }
  const axisY = top;
  const rowsY = top + 22;
  const bottom = rowsY + tasks.length * ROW + 4;
  for (const tick of timeTicks(min, max, absolute)) {
    const tx = x(tick.at);
    if (tx > gutter + W + 0.5) continue;
    s.lines.push({
      pts: [
        [tx, rowsY - 2],
        [tx, bottom],
      ],
      color: 'line',
      w: 1,
    });
    put(s, tx, axisY, tick.label, {
      anchor: tx < gutter + 24 ? 'start' : 'middle',
      color: 'dim',
      size: 11,
    });
  }
  let row = 0;
  sections.forEach((section, si) => {
    const mine = tasks.filter(t => t.section === section);
    const y0 = rowsY + row * ROW;
    const h = mine.length * ROW;
    if (named) {
      s.rects.push({
        x: 0,
        y: y0,
        w: gutter + W,
        h,
        fill: si % 2 ? 'fg/0.05' : 'fg/0.02',
        r: 0,
      });
      const label = wrap(section ?? '', gutter - 14);
      putLines(s, 6, y0 + Math.max(2, (h - label.length * LINE) / 2), label, {
        color: 'muted',
        size: 12,
      });
    }
    for (const task of mine) {
      const y = rowsY + row * ROW + (ROW - BAR) / 2;
      const color = task.crit
        ? 'bad'
        : task.done
          ? 'dim'
          : task.active
            ? 'accent'
            : `c${si % 8}`;
      const x1 = x(task.start);
      const x2 = Math.max(x(task.end), x1 + (task.milestone ? 0 : 4));
      if (task.milestone || x2 - x1 < 0.5) {
        const cy = y + BAR / 2;
        s.polys.push({
          pts: [
            [x1, cy - 9],
            [x1 + 9, cy],
            [x1, cy + 9],
            [x1 - 9, cy],
          ],
          fill: color,
        });
        const w = textWidth(task.name, 12);
        const right = x1 + 14 + w <= gutter + W;
        put(s, right ? x1 + 14 : x1 - 14, y + 1, task.name, {
          anchor: right ? 'start' : 'end',
          size: 12,
        });
      } else {
        s.rects.push({
          x: x1,
          y,
          w: x2 - x1,
          h: BAR,
          r: 4,
          fill: `${color}/${task.done ? 0.22 : 0.32}`,
          stroke: color,
        });
        const w = textWidth(task.name, 12) + 10;
        if (w <= x2 - x1)
          put(s, (x1 + x2) / 2, y + 1, task.name, {
            anchor: 'middle',
            size: 12,
          });
        else if (x2 + 6 + w <= gutter + W)
          put(s, x2 + 6, y + 1, task.name, { size: 12, color: 'muted' });
        else
          put(s, x1 - 6, y + 1, task.name, {
            anchor: 'end',
            size: 12,
            color: 'muted',
          });
      }
      row += 1;
    }
  });
  s.lines.push({
    pts: [
      [gutter, rowsY - 2],
      [gutter + W, rowsY - 2],
    ],
    color: 'line',
    w: 1,
  });
  return finish(s);
}

// -- quadrant chart -----------------------------------------------------------------------------

export function parseQuadrant(source) {
  const q = {
    title: '',
    x: ['', ''],
    y: ['', ''],
    quadrants: ['', '', '', ''],
    points: [],
  };
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m;
    if ((m = /^title\s+(.+)$/i.exec(s))) q.title = clean(m[1]);
    else if ((m = /^x-axis\s+(.+)$/i.exec(s)))
      q.x = m[1].split(/\s*-->\s*/).map(clean);
    else if ((m = /^y-axis\s+(.+)$/i.exec(s)))
      q.y = m[1].split(/\s*-->\s*/).map(clean);
    else if ((m = /^quadrant-([1-4])\s+(.+)$/i.exec(s)))
      q.quadrants[+m[1] - 1] = clean(m[2]);
    else if (
      (m = /^(.+?)(?::::[\w-]+)?\s*:\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/.exec(
        s
      ))
    )
      q.points.push({ label: clean(m[1]), x: Number(m[2]), y: Number(m[3]) });
  }
  return q;
}

export function layoutQuadrant(q) {
  const s = newScene();
  const S = 300;
  const yLabels = [wrap(q.y[1] ?? '', 96), wrap(q.y[0] ?? '', 96)];
  const gutter =
    q.y[0] || q.y[1]
      ? Math.max(...yLabels.flat().map(x => textWidth(x, 11))) + 12
      : 0;
  let top = 0;
  if (q.title) {
    put(s, gutter + S / 2, 0, q.title, {
      anchor: 'middle',
      bold: true,
      size: 12.5,
    });
    top = 26;
  }
  const half = S / 2;
  // 1 top right, 2 top left, 3 bottom left, 4 bottom right.
  const cells = [
    [gutter + half, top],
    [gutter, top],
    [gutter, top + half],
    [gutter + half, top + half],
  ];
  cells.forEach(([cx, cy], i) => {
    s.rects.push({
      x: cx,
      y: cy,
      w: half,
      h: half,
      r: 0,
      fill: i % 2 ? 'fg/0.03' : 'accent/0.07',
    });
    putLines(s, cx + half / 2, cy + 8, wrap(q.quadrants[i] ?? '', half - 20), {
      anchor: 'middle',
      color: 'dim',
      size: 11.5,
    });
  });
  s.rects.push({ x: gutter, y: top, w: S, h: S, r: 0, stroke: 'line' });
  s.lines.push({
    pts: [
      [gutter + half, top],
      [gutter + half, top + S],
    ],
    color: 'line',
    w: 1,
  });
  s.lines.push({
    pts: [
      [gutter, top + half],
      [gutter + S, top + half],
    ],
    color: 'line',
    w: 1,
  });
  if (gutter) {
    putLines(s, gutter - 8, top + 2, yLabels[0], {
      anchor: 'end',
      color: 'muted',
      size: 11,
    });
    putLines(
      s,
      gutter - 8,
      top + S - yLabels[1].length * LINE - 2,
      yLabels[1],
      {
        anchor: 'end',
        color: 'muted',
        size: 11,
      }
    );
  }
  if (q.x[0]) put(s, gutter, top + S + 4, q.x[0], { color: 'muted', size: 11 });
  if (q.x[1])
    put(s, gutter + S, top + S + 4, q.x[1], {
      anchor: 'end',
      color: 'muted',
      size: 11,
    });
  q.points.forEach((p, i) => {
    const px = gutter + Math.max(0, Math.min(1, p.x)) * S;
    const py = top + (1 - Math.max(0, Math.min(1, p.y))) * S;
    s.dots.push({ x: px, y: py, r: 4.5, fill: `c${i % 8}` });
    const left = p.x > 0.7;
    put(s, left ? px - 8 : px + 8, py - 9, p.label, {
      anchor: left ? 'end' : 'start',
      size: 11.5,
    });
  });
  return finish(s, 4);
}

// -- journey ------------------------------------------------------------------------------------

export function parseJourney(source) {
  const j = { title: '', tasks: [] };
  let section = null;
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m;
    if ((m = /^title\s+(.+)$/i.exec(s))) j.title = clean(m[1]);
    else if ((m = /^section\s+(.+)$/i.exec(s))) section = clean(m[1]);
    else if ((m = /^(.+?)\s*:\s*(-?\d+(?:\.\d+)?)\s*(?::\s*(.*))?$/.exec(s)))
      j.tasks.push({
        name: clean(m[1]),
        score: Math.max(1, Math.min(5, Number(m[2]))),
        actors: (m[3] ?? '')
          .split(',')
          .map(x => x.trim())
          .filter(Boolean),
        section,
      });
  }
  return j;
}

export function layoutJourney(j) {
  if (!j.tasks.length) return null;
  const s = newScene();
  const COL = 112;
  const GAP = 10;
  const actors = [...new Set(j.tasks.flatMap(t => t.actors))];
  let top = 0;
  if (j.title) {
    put(s, 0, 0, j.title, { bold: true, size: 12.5 });
    top = 26;
  }
  const named = j.tasks.some(t => t.section);
  const sectionY = top;
  const taskY = top + (named ? 28 : 0);
  const labels = j.tasks.map(t => wrap(t.name, COL - 12));
  const boxH = Math.max(...labels.map(l => l.length)) * LINE + 10;
  const moodTop = taskY + boxH + 14;
  const MOOD = 76;
  const moodY = score => moodTop + MOOD - ((score - 1) / 4) * MOOD;
  // Faint lines for the best, the middle and the worst mood.
  const width = j.tasks.length * (COL + GAP) - GAP;
  for (const score of [1, 3, 5])
    s.lines.push({
      pts: [
        [0, moodY(score)],
        [width, moodY(score)],
      ],
      color: 'line',
      w: 1,
      dash: score === 3 ? [3, 4] : null,
    });
  const sections = [];
  j.tasks.forEach((task, i) => {
    const last = sections[sections.length - 1];
    if (last && last.name === task.section) last.to = i;
    else sections.push({ name: task.section, from: i, to: i });
  });
  if (named)
    sections.forEach((sec, si) => {
      const x = sec.from * (COL + GAP);
      const w = (sec.to - sec.from + 1) * (COL + GAP) - GAP;
      s.rects.push({ x, y: sectionY, w, h: 22, r: 5, fill: `c${si % 8}/0.25` });
      put(s, x + w / 2, sectionY + 2, sec.name ?? '', {
        anchor: 'middle',
        size: 11.5,
      });
    });
  const points = [];
  j.tasks.forEach((task, i) => {
    const x = i * (COL + GAP);
    s.rects.push({
      x,
      y: taskY,
      w: COL,
      h: boxH,
      r: 6,
      fill: 'surface',
      stroke: 'line',
    });
    putLines(
      s,
      x + COL / 2,
      taskY + 5 + (boxH - 10 - labels[i].length * LINE) / 2,
      labels[i],
      { anchor: 'middle', size: 12 }
    );
    points.push([x + COL / 2, moodY(task.score)]);
  });
  s.lines.push({ pts: points, color: 'muted', w: 1.6 });
  j.tasks.forEach((task, i) => {
    const [px, py] = points[i];
    const tone = task.score >= 4 ? 'ok' : task.score <= 2 ? 'bad' : 'warn';
    s.dots.push({ x: px, y: py, r: 7, fill: tone });
    put(s, px, py - 8.5, String(task.score), {
      anchor: 'middle',
      size: 10.5,
      color: 'bg',
      bold: true,
    });
    task.actors.forEach((actor, k) => {
      s.dots.push({
        x: px - ((task.actors.length - 1) * 11) / 2 + k * 11,
        y: moodTop + MOOD + 16,
        r: 4,
        fill: `c${actors.indexOf(actor) % 8}`,
      });
    });
  });
  let lx = 0;
  const ly = moodTop + MOOD + 32;
  actors.forEach((actor, k) => {
    s.dots.push({ x: lx + 5, y: ly + 8, r: 4, fill: `c${k % 8}` });
    put(s, lx + 14, ly, actor, { color: 'muted', size: 11.5 });
    lx += 14 + textWidth(actor, 11.5) + 18;
  });
  return finish(s, 4);
}

// -- kanban -------------------------------------------------------------------------------------

function kanbanItem(text) {
  let rest = text.trim();
  const meta = {};
  const at = rest.lastIndexOf('@{');
  if (at >= 0 && rest.endsWith('}')) {
    for (const pair of rest.slice(at + 2, -1).split(',')) {
      const m = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(pair);
      if (m) meta[m[1]] = clean(m[2]);
    }
    rest = rest.slice(0, at).trim();
  }
  const m = /^([\w-]*)\[(.*)\]$/.exec(rest);
  return { label: clean(m ? m[2] : rest), meta };
}

export function parseKanban(source) {
  const columns = [];
  let base = null;
  for (const raw of lines(source).slice(1)) {
    const indent = raw.length - raw.trimStart().length;
    base ??= indent;
    const item = kanbanItem(raw);
    if (indent <= base || !columns.length)
      columns.push({ title: item.label, cards: [] });
    else columns[columns.length - 1].cards.push(item);
  }
  return { columns };
}

export function layoutKanban(k) {
  if (!k.columns.length) return null;
  const s = newScene();
  const COL = 196;
  const GAP = 12;
  const PADX = 8;
  k.columns.forEach((column, ci) => {
    const x = ci * (COL + GAP);
    let y = 8;
    put(s, x + PADX + 2, y, column.title, { bold: true, size: 12.5 });
    put(s, x + COL - PADX - 2, y, String(column.cards.length), {
      anchor: 'end',
      color: 'dim',
      size: 11.5,
    });
    y += 26;
    for (const card of column.cards) {
      const rows = wrap(card.label, COL - PADX * 2 - 16);
      const facts = [card.meta.ticket, card.meta.assigned]
        .filter(Boolean)
        .join(' · ');
      const priority = card.meta.priority ?? '';
      const h = rows.length * LINE + 12 + (facts || priority ? LINE : 0);
      s.rects.push({
        x: x + PADX,
        y,
        w: COL - PADX * 2,
        h,
        r: 6,
        fill: 'surface',
        stroke: 'line',
      });
      const after = putLines(s, x + PADX + 8, y + 6, rows, { size: 12 });
      if (facts) put(s, x + PADX + 8, after, facts, { color: 'dim', size: 11 });
      if (priority)
        put(s, x + COL - PADX - 8, after, priority, {
          anchor: 'end',
          size: 11,
          color: /high/i.test(priority)
            ? 'bad'
            : /low/i.test(priority)
              ? 'ok'
              : 'warn',
        });
      y += h + 8;
    }
    column.height = y + 2;
  });
  const height = Math.max(...k.columns.map(c => c.height), 60);
  // The columns' backgrounds go under everything else.
  s.rects.unshift(
    ...k.columns.map((_, ci) => ({
      x: ci * (COL + GAP),
      y: 0,
      w: COL,
      h: height,
      r: 8,
      fill: 'fg/0.04',
    }))
  );
  return finish(s);
}

// -- git graph ----------------------------------------------------------------------------------

function gitOptions(text) {
  const out = {};
  const re = /(\w+)\s*:\s*(?:"([^"]*)"|(\S+))/g;
  let m;
  while ((m = re.exec(text))) out[m[1]] = m[2] ?? m[3];
  return out;
}

export function parseGit(source) {
  const all = lines(source);
  const main =
    /mainBranchName['"]?\s*:\s*['"]([^'"]+)['"]/.exec(source)?.[1] ?? 'main';
  const g = { branches: [main], commits: [] };
  const head = new Map(); // branch → index of its last commit
  let current = main;
  let auto = 0;
  const commit = extra => {
    const c = {
      branch: current,
      parents: head.has(current) ? [head.get(current)] : [],
      id: null,
      tag: null,
      type: 'NORMAL',
      ...extra,
    };
    if (!c.id) auto += 1;
    g.commits.push(c);
    head.set(current, g.commits.length - 1);
    return c;
  };
  for (const raw of all.slice(1)) {
    const s = raw.trim();
    let m;
    if ((m = /^commit\b(.*)$/i.exec(s))) {
      const o = gitOptions(m[1]);
      commit({
        id: o.id ?? null,
        tag: o.tag ?? null,
        type: (o.type ?? 'NORMAL').toUpperCase(),
      });
    } else if ((m = /^branch\s+("[^"]+"|\S+)/i.exec(s))) {
      const name = clean(m[1]);
      if (!g.branches.includes(name)) g.branches.push(name);
      if (head.has(current)) head.set(name, head.get(current));
      current = name;
    } else if ((m = /^(?:checkout|switch)\s+("[^"]+"|\S+)/i.exec(s))) {
      const name = clean(m[1]);
      if (!g.branches.includes(name)) g.branches.push(name);
      current = name;
    } else if ((m = /^merge\s+("[^"]+"|\S+)(.*)$/i.exec(s))) {
      const from = clean(m[1]);
      const o = gitOptions(m[2]);
      const c = commit({
        id: o.id ?? null,
        tag: o.tag ?? null,
        type: (o.type ?? 'NORMAL').toUpperCase(),
        merge: true,
      });
      if (head.has(from)) c.parents.push(head.get(from));
    } else if ((m = /^cherry-pick\b(.*)$/i.exec(s))) {
      const o = gitOptions(m[1]);
      const c = commit({ tag: o.tag ?? null, cherry: true });
      const picked = g.commits.findIndex(x => x.id && x.id === o.id);
      if (picked >= 0) c.picked = picked;
    }
  }
  return g;
}

export function layoutGit(g) {
  if (!g.commits.length) return null;
  const s = newScene();
  const used = g.branches.filter(b => g.commits.some(c => c.branch === b));
  const STEP = 48;
  const LANE = 46;
  const gutter = Math.max(...used.map(b => textWidth(b, 12))) + 22;
  const top = 22;
  const cx = i => gutter + 14 + i * STEP;
  const cy = branch => top + used.indexOf(branch) * LANE + 10;
  used.forEach((branch, bi) => {
    const mine = g.commits
      .map((c, i) => (c.branch === branch ? i : -1))
      .filter(i => i >= 0);
    const first = mine[0];
    const last = mine[mine.length - 1];
    const color = `c${bi % 8}`;
    put(s, 0, cy(branch) - 9, branch, { color, bold: true, size: 12 });
    if (last > first)
      s.lines.push({
        pts: [
          [cx(first), cy(branch)],
          [cx(last), cy(branch)],
        ],
        color: `${color}/0.75`,
        w: 2,
      });
  });
  g.commits.forEach((c, i) => {
    const color = `c${used.indexOf(c.branch) % 8}`;
    c.parents.forEach((p, k) => {
      const parent = g.commits[p];
      if (parent.branch === c.branch) return;
      // A branch leaves its parent, or a merge arrives: the line carries the colour of
      // the branch that is not the trunk of the two.
      const mergeIn = k > 0;
      const tone = mergeIn ? `c${used.indexOf(parent.branch) % 8}` : color;
      s.lines.push({
        pts: mergeIn
          ? [
              [cx(p), cy(parent.branch)],
              [cx(i) - 14, cy(parent.branch)],
              [cx(i), cy(c.branch)],
            ]
          : [
              [cx(p), cy(parent.branch)],
              [cx(p) + 14, cy(c.branch)],
              [cx(i), cy(c.branch)],
            ],
        color: `${tone}/0.75`,
        w: 2,
      });
    });
    if (c.picked !== undefined)
      s.lines.push({
        pts: [
          [cx(c.picked), cy(g.commits[c.picked].branch)],
          [cx(i), cy(c.branch)],
        ],
        color: 'dim',
        w: 1,
        dash: [3, 3],
      });
  });
  g.commits.forEach((c, i) => {
    const color = `c${used.indexOf(c.branch) % 8}`;
    const x = cx(i);
    const y = cy(c.branch);
    if (c.type === 'HIGHLIGHT')
      s.rects.push({ x: x - 7, y: y - 7, w: 14, h: 14, r: 2, fill: color });
    else {
      s.dots.push({ x, y, r: c.merge ? 8 : 6.5, fill: color });
      if (c.merge || c.type === 'REVERSE' || c.cherry)
        s.dots.push({ x, y, r: c.merge ? 4 : 3, fill: 'bg' });
    }
    if (c.id) {
      // Lines of other branches pass under a commit: its name gets a patch of background.
      const w = textWidth(c.id, 10.5) + 6;
      s.rects.push({ x: x - w / 2, y: y + 11, w, h: 13, r: 3, fill: 'bg/0.85' });
      put(s, x, y + 9, c.id, { anchor: 'middle', color: 'dim', size: 10.5 });
    }
    if (c.tag) {
      const w = textWidth(c.tag, 10.5) + 10;
      s.rects.push({
        x: x - w / 2,
        y: y - 28,
        w,
        h: 16,
        r: 4,
        fill: 'warn/0.22',
        stroke: 'warn/0.6',
      });
      put(s, x, y - 28.5, c.tag, {
        anchor: 'middle',
        color: 'warn',
        size: 10.5,
      });
    }
  });
  return finish(s, 6);
}

// -- timeline -----------------------------------------------------------------------------------

export function parseTimeline(source) {
  const tl = { title: '', periods: [] };
  let section = null;
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m;
    if ((m = /^title\s+(.+)$/i.exec(s))) tl.title = clean(m[1]);
    else if ((m = /^section\s+(.+)$/i.exec(s))) section = clean(m[1]);
    else if (s.startsWith(':')) {
      const last = tl.periods[tl.periods.length - 1];
      if (last)
        last.events.push(
          ...s.slice(1).split(/\s:\s/).map(clean).filter(Boolean)
        );
    } else {
      const parts = s.split(/\s*:\s+|\s+:\s*/).map(clean);
      tl.periods.push({
        name: parts[0],
        events: parts.slice(1).filter(Boolean),
        section,
      });
    }
  }
  return tl;
}

export function layoutTimeline(tl) {
  if (!tl.periods.length) return null;
  const s = newScene();
  const COL = 138;
  const GAP = 12;
  let top = 0;
  if (tl.title) {
    put(s, 0, 0, tl.title, { bold: true, size: 12.5 });
    top = 26;
  }
  const named = tl.periods.some(p => p.section);
  const sections = [];
  tl.periods.forEach((p, i) => {
    const last = sections[sections.length - 1];
    if (last && last.name === p.section) last.to = i;
    else sections.push({ name: p.section, from: i, to: i });
  });
  if (named) {
    sections.forEach((sec, si) => {
      const x = sec.from * (COL + GAP);
      const w = (sec.to - sec.from + 1) * (COL + GAP) - GAP;
      s.rects.push({ x, y: top, w, h: 22, r: 5, fill: `c${si % 8}/0.25` });
      put(s, x + w / 2, top + 2, sec.name ?? '', {
        anchor: 'middle',
        size: 11.5,
      });
    });
    top += 30;
  }
  const heads = tl.periods.map(p => wrap(p.name, COL - 14));
  const headH = Math.max(...heads.map(h => h.length)) * LINE + 10;
  const axisY = top + headH + 9;
  s.lines.push({
    pts: [
      [0, axisY],
      [tl.periods.length * (COL + GAP) - GAP, axisY],
    ],
    color: 'muted',
    w: 1.5,
  });
  tl.periods.forEach((p, i) => {
    const x = i * (COL + GAP);
    const si = named
      ? sections.findIndex(sec => i >= sec.from && i <= sec.to)
      : i;
    const color = `c${si % 8}`;
    s.rects.push({
      x,
      y: top,
      w: COL,
      h: headH,
      r: 6,
      fill: `${color}/0.3`,
      stroke: color,
    });
    putLines(
      s,
      x + COL / 2,
      top + 5 + (headH - 10 - heads[i].length * LINE) / 2,
      heads[i],
      {
        anchor: 'middle',
        bold: true,
        size: 12,
      }
    );
    s.dots.push({ x: x + COL / 2, y: axisY, r: 3.5, fill: color });
    let y = axisY + 10;
    for (const event of p.events) {
      const rows = wrap(event, COL - 16);
      const h = rows.length * LINE + 10;
      s.rects.push({ x, y, w: COL, h, r: 6, fill: 'surface', stroke: 'line' });
      putLines(s, x + COL / 2, y + 5, rows, {
        anchor: 'middle',
        size: 11.5,
        color: 'muted',
      });
      y += h + 6;
    }
  });
  return finish(s, 4);
}

// -- class and ER diagrams, as graphs -----------------------------------------------------------

const CLASS_LINK =
  /^([\w.~<>-]+)\s*(?:"([^"]*)"\s*)?(<\|--|--\|>|<\|\.\.|\.\.\|>|\*--|--\*|o--|--o|<-->|<--|-->|<\.\.|\.\.>|--|\.\.)\s*(?:"([^"]*)"\s*)?([\w.~<>-]+)\s*(?::\s*(.+))?$/;

const className = text => String(text).replace(/~([^~]*)~/g, '<$1>');

export function parseClass(source) {
  const g = { direction: 'TD', nodes: new Map(), edges: [], groups: [] };
  const members = new Map();
  const notes = new Map();
  const node = raw => {
    const id = className(raw);
    if (!g.nodes.has(id)) {
      g.nodes.set(id, { id, label: id, shape: 'rect' });
      members.set(id, []);
    }
    return id;
  };
  let open = null;
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m;
    if (open) {
      if (s === '}') open = null;
      else if ((m = /^<<(.+)>>$/.exec(s))) notes.set(open, m[1]);
      else members.get(open).push(s);
      continue;
    }
    if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(s)))
      g.direction = m[1].toUpperCase();
    else if (
      (m =
        /^class\s+([\w.~<>-]+|`[^`]+`)(?:\s*\["([^"]*)"\])?\s*(\{)?\s*(\})?$/.exec(
          s
        ))
    ) {
      const id = node(clean(m[1].replace(/`/g, '')));
      if (m[3] && !m[4]) open = id;
    } else if ((m = /^<<(.+)>>\s+([\w.~<>-]+)$/.exec(s)))
      notes.set(node(m[2]), m[1]);
    else if ((m = CLASS_LINK.exec(s))) {
      const a = node(m[1]);
      const b = node(m[5]);
      const link = m[3];
      const label = [m[2], clean(m[6] ?? ''), m[4]].filter(Boolean).join(' ');
      const dotted = link.includes('..');
      const left = /^(<\|| \*|\*|o|<)/.test(link) && !/^(--|\.\.)/.test(link);
      const right = /(\|>|\*|o|>)$/.test(link);
      g.edges.push({
        from: a,
        to: b,
        label,
        style: dotted ? 'dotted' : 'solid',
        arrow: right,
        back: left,
      });
    } else if ((m = /^([\w.~<>-]+)\s*:\s*(.+)$/.exec(s)))
      members.get(node(m[1])).push(m[2]);
  }
  for (const [id, n] of g.nodes) {
    const list = members.get(id) ?? [];
    const shown = list.slice(0, 9);
    if (list.length > shown.length)
      shown.push(`… ${list.length - shown.length} more`);
    const head = notes.has(id) ? [`«${notes.get(id)}»`, id] : [id];
    n.label = [...head, ...(shown.length ? ['────────', ...shown] : [])].join(
      '\n'
    );
  }
  return g;
}

const ER_LINK =
  /^([\w-]+)\s+([|}o]?[|o}{]?(?:--|\.\.)[|o}{]?[|{o]?)\s+([\w-]+)\s*(?::\s*(.+))?$/;

function parseER(source) {
  const g = { direction: 'TD', nodes: new Map(), edges: [], groups: [] };
  const fields = new Map();
  const node = id => {
    if (!g.nodes.has(id)) {
      g.nodes.set(id, { id, label: id, shape: 'rect' });
      fields.set(id, []);
    }
    return id;
  };
  let open = null;
  for (const raw of lines(source).slice(1)) {
    const s = raw.trim();
    let m;
    if (open) {
      if (s === '}') open = null;
      else fields.get(open).push(s.replace(/\s+"[^"]*"$/, ''));
      continue;
    }
    if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(s)))
      g.direction = m[1].toUpperCase();
    else if ((m = /^([\w-]+)\s*(?:\["[^"]*"\])?\s*\{\s*(\})?$/.exec(s))) {
      const id = node(m[1]);
      if (!m[2]) open = id;
    } else if ((m = ER_LINK.exec(s))) {
      g.edges.push({
        from: node(m[1]),
        to: node(m[3]),
        label: clean(m[4] ?? ''),
        style: m[2].includes('..') ? 'dotted' : 'solid',
        arrow: /[{}]/.test(m[2].slice(-2)),
        back: /[{}]/.test(m[2].slice(0, 2)),
      });
    } else if (/^[\w-]+$/.test(s)) node(s);
  }
  for (const [id, n] of g.nodes) {
    const list = fields.get(id) ?? [];
    const shown = list.slice(0, 10);
    if (list.length > shown.length)
      shown.push(`… ${list.length - shown.length} more`);
    n.label = [id, ...(shown.length ? ['────────', ...shown] : [])].join('\n');
  }
  return g;
}
