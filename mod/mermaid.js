import { h_flex, v_flex } from 'gpui-base';
// Mermaid diagrams, drawn natively: boxes and labels are elements, lines are vector paths.
// The geometry comes from mermaid-layout.js; a diagram it cannot lay out is shown as source.
import { div, PathBuilder } from 'gpui-kit';

import { diagram, diagramCost, kindOf, leastCost, sound, sourceSize } from './mermaid-layout.js';
import { scene, sceneKind } from './mermaid-scenes.js';
import { CAPS } from './rowparts.js';
import { codeBlock, heldWhole, leftFor, paysFor } from './transcript.js';
import { SIZE, alpha, fold, icon } from './ui.js';

const LINE = 17;

function palette(t) {
  return [
    t.ansi4,
    t.ansi2,
    t.ansi3,
    t.ansi5,
    t.ansi6,
    t.ansi1,
    t.ansi12,
    t.ansi10,
  ].filter(Boolean);
}

function label(rows, color, size = 12.5) {
  return v_flex()
    .items_center()
    .justify_center()
    .text_size(size)
    .text_color(color)
    .children(
      rows.map(row =>
        div()
          .h(LINE)
          .whitespace_nowrap()
          .child(row || ' ')
      )
    );
}

// A filled triangle whose tip is at (x, y), pointing along (dx, dy).
function arrowHead(x, y, dx, dy, size = 7) {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bx = x - ux * size;
  const by = y - uy * size;
  const half = size * 0.5;
  return PathBuilder.fill()
    .move_to(x, y)
    .line_to(bx - uy * half, by + ux * half)
    .line_to(bx + uy * half, by - ux * half)
    .close()
    .build();
}

function layer(width, height, paths) {
  return div().absolute().left(0).top(0).w(width).h(height).children(paths);
}

// -- graph (flowchart, state, mindmap) ----------------------------------------------------------

function drawGraph(v, d) {
  const t = v.t;
  const stroke = t.muted;
  const paths = [];
  const parts = [];
  for (const g of d.groups) {
    parts.push(
      div()
        .absolute()
        .left(g.x)
        .top(g.y)
        .w(g.w)
        .h(g.h)
        .rounded(8)
        .border_1()
        .border_dashed()
        .border_color(alpha(t.muted, 0.6))
        .bg(alpha(t.foreground, 0.03))
    );
    parts.push(
      div()
        .absolute()
        .left(g.x + 8)
        .top(g.y + 3)
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .whitespace_nowrap()
        .child(g.title)
    );
  }
  for (const e of d.edges) {
    const width = e.style === 'thick' ? 2.4 : 1.4;
    let builder = PathBuilder.stroke(width)
      .move_to(e.p1.x, e.p1.y)
      .cubic_bezier_to(e.p2.x, e.p2.y, e.c1.x, e.c1.y, e.c2.x, e.c2.y);
    if (e.style === 'dotted') builder = builder.dash_array([4, 4]);
    paths.push(window.paint_path(builder.build(), stroke));
    if (e.arrow) {
      const from = e.c2.x === e.p2.x && e.c2.y === e.p2.y ? e.p1 : e.c2;
      paths.push(
        window.paint_path(
          arrowHead(e.p2.x, e.p2.y, e.p2.x - from.x, e.p2.y - from.y),
          stroke
        )
      );
    }
    if (e.back) {
      const from = e.c1.x === e.p1.x && e.c1.y === e.p1.y ? e.p2 : e.c1;
      paths.push(
        window.paint_path(
          arrowHead(e.p1.x, e.p1.y, e.p1.x - from.x, e.p1.y - from.y),
          stroke
        )
      );
    }
  }
  for (const n of d.nodes) {
    if (n.shape === 'start') {
      parts.push(
        div()
          .absolute()
          .left(n.x)
          .top(n.y)
          .w(n.w)
          .h(n.h)
          .rounded(n.w / 2)
          .bg(t.foreground)
      );
      continue;
    }
    if (n.shape === 'end') {
      parts.push(
        div()
          .absolute()
          .left(n.x)
          .top(n.y)
          .w(n.w)
          .h(n.h)
          .rounded(n.w / 2)
          .border_2()
          .border_color(t.foreground)
          .flex()
          .items_center()
          .justify_center()
          .child(
            div()
              .w(n.w - 8)
              .h(n.h - 8)
              .rounded(n.w / 2)
              .bg(t.foreground)
          )
      );
      continue;
    }
    if (n.shape === 'diamond' || n.shape === 'hexagon') {
      const cx = n.x + n.w / 2;
      const cy = n.y + n.h / 2;
      const points =
        n.shape === 'diamond'
          ? [
              [cx, n.y],
              [n.x + n.w, cy],
              [cx, n.y + n.h],
              [n.x, cy],
            ]
          : [
              [n.x + 12, n.y],
              [n.x + n.w - 12, n.y],
              [n.x + n.w, cy],
              [n.x + n.w - 12, n.y + n.h],
              [n.x + 12, n.y + n.h],
              [n.x, cy],
            ];
      paths.push(
        window.paint_path(
          PathBuilder.fill().add_polygon(points, true).build(),
          alpha(t.accent, 0.12)
        )
      );
      paths.push(
        window.paint_path(
          PathBuilder.stroke(1.3).add_polygon(points, true).build(),
          alpha(t.accent, 0.8)
        )
      );
      parts.push(
        div()
          .absolute()
          .left(n.x)
          .top(n.y)
          .w(n.w)
          .h(n.h)
          .flex()
          .items_center()
          .justify_center()
          .child(label(n.lines, t.foreground))
      );
      continue;
    }
    const radius =
      n.shape === 'round'
        ? 12
        : n.shape === 'stadium'
          ? n.h / 2
          : n.shape === 'circle'
            ? n.w / 2
            : n.shape === 'cylinder'
              ? 10
              : 6;
    parts.push(
      div()
        .absolute()
        .left(n.x)
        .top(n.y)
        .w(n.w)
        .h(n.h)
        .rounded(radius)
        .border_1()
        .border_color(alpha(t.accent, 0.75))
        .bg(alpha(t.accent, 0.1))
        .when(n.shape === 'subroutine', el => el.border_2())
        .flex()
        .items_center()
        .justify_center()
        .child(label(n.lines, t.foreground))
    );
  }
  for (const e of d.edges) {
    if (!e.label) continue;
    const w = Math.round(e.label.length * 6.6 + 12);
    parts.push(
      div()
        .absolute()
        .left(Math.round(e.mid.x - w / 2))
        .top(Math.round(e.mid.y - 9))
        .w(w)
        .h(18)
        .rounded(4)
        .bg(t.codeBg)
        .flex()
        .items_center()
        .justify_center()
        .text_size(SIZE.tiny)
        .text_color(t.muted)
        .whitespace_nowrap()
        .child(e.label)
    );
  }
  return div()
    .relative()
    .w(d.width)
    .h(d.height)
    .child(layer(d.width, d.height, paths))
    .children(parts);
}

// -- sequence -----------------------------------------------------------------------------------

function drawSequence(v, d) {
  const t = v.t;
  const paths = [];
  const parts = [];
  for (const f of d.frames) {
    parts.push(
      div()
        .absolute()
        .left(f.x)
        .top(f.y)
        .w(f.w)
        .h(f.h)
        .rounded(6)
        .border_1()
        .border_color(alpha(t.muted, 0.5))
    );
    parts.push(
      h_flex()
        .absolute()
        .left(f.x)
        .top(f.y)
        .h(16)
        .gap(6)
        .items_center()
        .text_size(SIZE.tiny)
        .child(
          div()
            .px(5)
            .h(16)
            .flex()
            .items_center()
            .rounded(4)
            .bg(alpha(t.muted, 0.25))
            .text_color(t.muted)
            .child(f.word)
        )
        .child(
          div()
            .text_color(t.dim)
            .whitespace_nowrap()
            .child(f.text ? `[${f.text}]` : '')
        )
    );
    for (const split of f.splits ?? []) {
      paths.push(
        window.paint_path(
          PathBuilder.stroke(1)
            .move_to(f.x, split.y)
            .line_to(f.x + f.w, split.y)
            .dash_array([3, 3])
            .build(),
          alpha(t.muted, 0.6)
        )
      );
      if (split.text)
        parts.push(
          div()
            .absolute()
            .left(f.x + 8)
            .top(split.y + 1)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .whitespace_nowrap()
            .child(`[${split.text}]`)
        );
    }
  }
  for (const l of d.lifelines) {
    paths.push(
      window.paint_path(
        PathBuilder.stroke(1)
          .move_to(l.x, l.y1)
          .line_to(l.x, l.y2)
          .dash_array([3, 4])
          .build(),
        alpha(t.muted, 0.7)
      )
    );
  }
  for (const b of d.boxes) {
    parts.push(
      div()
        .absolute()
        .left(b.x)
        .top(b.y)
        .w(b.w)
        .h(b.h)
        .rounded(6)
        .border_1()
        .border_color(alpha(t.accent, 0.75))
        .bg(alpha(t.accent, 0.1))
        .flex()
        .items_center()
        .justify_center()
        .text_size(12.5)
        .text_color(t.foreground)
        .whitespace_nowrap()
        .child(b.label)
    );
  }
  for (const m of d.messages) {
    const color = t.muted;
    if (m.self) {
      const w = 34;
      let builder = PathBuilder.stroke(1.3)
        .move_to(m.x1, m.y)
        .line_to(m.x1 + w, m.y)
        .line_to(m.x1 + w, m.y + 18)
        .line_to(m.x1 + 3, m.y + 18);
      if (m.dashed) builder = builder.dash_array([4, 3]);
      paths.push(window.paint_path(builder.build(), color));
      paths.push(
        window.paint_path(arrowHead(m.x1 + 1, m.y + 18, -1, 0), color)
      );
      parts.push(
        div()
          .absolute()
          .left(m.x1 + w + 6)
          .top(m.y - 2 - (m.rows.length - 1) * LINE)
          .child(label(m.rows, t.foreground, 12).items_start())
      );
      continue;
    }
    const dir = m.x2 > m.x1 ? 1 : -1;
    let builder = PathBuilder.stroke(1.3)
      .move_to(m.x1, m.y)
      .line_to(m.x2 - dir * (m.head === 'arrow' ? 5 : 0), m.y);
    if (m.dashed) builder = builder.dash_array([4, 3]);
    paths.push(window.paint_path(builder.build(), color));
    if (m.head === 'arrow')
      paths.push(window.paint_path(arrowHead(m.x2, m.y, dir, 0, 8), color));
    else if (m.head === 'open')
      paths.push(
        window.paint_path(
          PathBuilder.stroke(1.3)
            .move_to(m.x2 - dir * 8, m.y - 5)
            .line_to(m.x2, m.y)
            .line_to(m.x2 - dir * 8, m.y + 5)
            .build(),
          color
        )
      );
    else if (m.head === 'cross') {
      paths.push(
        window.paint_path(
          PathBuilder.stroke(1.5)
            .move_to(m.x2 - 5, m.y - 5)
            .line_to(m.x2 + 5, m.y + 5)
            .build(),
          t.bad
        )
      );
      paths.push(
        window.paint_path(
          PathBuilder.stroke(1.5)
            .move_to(m.x2 - 5, m.y + 5)
            .line_to(m.x2 + 5, m.y - 5)
            .build(),
          t.bad
        )
      );
    }
    const left = Math.min(m.x1, m.x2);
    const width = Math.abs(m.x2 - m.x1);
    parts.push(
      div()
        .absolute()
        .left(left)
        .top(m.y - 3 - m.rows.length * LINE)
        .w(width)
        .child(label(m.rows, t.foreground, 12))
    );
  }
  for (const n of d.notes) {
    parts.push(
      div()
        .absolute()
        .left(n.x)
        .top(n.y)
        .w(n.w)
        .h(n.h)
        .rounded(4)
        .border_1()
        .border_color(alpha(t.warn, 0.6))
        .bg(alpha(t.warn, 0.12))
        .flex()
        .items_center()
        .justify_center()
        .child(label(n.rows, t.foreground, 12))
    );
  }
  return div()
    .relative()
    .w(d.width)
    .h(d.height)
    .child(layer(d.width, d.height, paths))
    .children(parts);
}

// -- pie ----------------------------------------------------------------------------------------

function drawPie(v, d) {
  const t = v.t;
  const colors = palette(t);
  const paths = [];
  const parts = [];
  if (d.title)
    parts.push(
      div()
        .absolute()
        .left(0)
        .top(2)
        .text_size(SIZE.small)
        .font_medium()
        .text_color(t.foreground)
        .whitespace_nowrap()
        .child(d.title)
    );
  for (const s of d.slices) {
    const color = colors[s.index % colors.length];
    if (s.full) {
      parts.push(
        div()
          .absolute()
          .left(d.cx - d.r)
          .top(d.cy - d.r)
          .w(d.r * 2)
          .h(d.r * 2)
          .rounded(d.r)
          .bg(color)
      );
      continue;
    }
    paths.push(
      window.paint_path(
        PathBuilder.fill()
          .move_to(d.cx, d.cy)
          .line_to(s.x1, s.y1)
          .arc_to(d.r, d.r, 0, s.large, true, s.x2, s.y2)
          .close()
          .build(),
        color
      )
    );
  }
  d.slices.forEach((s, i) => {
    parts.push(
      h_flex()
        .absolute()
        .left(d.legendX)
        .top(d.legendY + i * 20)
        .h(18)
        .gap(7)
        .items_center()
        .text_size(12)
        .whitespace_nowrap()
        .child(
          div()
            .w(10)
            .h(10)
            .rounded(2)
            .bg(colors[s.index % colors.length])
        )
        .child(div().text_color(t.foreground).child(s.label))
        .child(
          div()
            .text_color(t.dim)
            .child(`${s.percent.toFixed(s.percent < 10 ? 1 : 0)}%`)
        )
    );
  });
  return div()
    .relative()
    .w(d.width)
    .h(d.height)
    .child(layer(d.width, d.height, paths))
    .children(parts);
}

// -- xy chart -----------------------------------------------------------------------------------

function drawXY(v, d) {
  const t = v.t;
  const colors = palette(t);
  const paths = [];
  const parts = [];
  const bottom = d.top + d.plotH;
  if (d.title)
    parts.push(
      div()
        .absolute()
        .left(d.left)
        .top(2)
        .w(d.plotW)
        .flex()
        .justify_center()
        .text_size(SIZE.small)
        .font_medium()
        .text_color(t.foreground)
        .whitespace_nowrap()
        .child(d.title)
    );
  for (const tick of d.ticks) {
    paths.push(
      window.paint_path(
        PathBuilder.stroke(1)
          .move_to(d.left, tick.y)
          .line_to(d.left + d.plotW, tick.y)
          .build(),
        alpha(t.muted, 0.22)
      )
    );
    parts.push(
      div()
        .absolute()
        .left(0)
        .top(tick.y - 8)
        .w(d.left - 6)
        .flex()
        .justify_end()
        .text_size(11)
        .text_color(t.dim)
        .whitespace_nowrap()
        .child(tick.text)
    );
  }
  paths.push(
    window.paint_path(
      PathBuilder.stroke(1.2)
        .move_to(d.left, d.top)
        .line_to(d.left, bottom)
        .line_to(d.left + d.plotW, bottom)
        .build(),
      t.muted
    )
  );
  for (const r of d.rects) {
    parts.push(
      div()
        .absolute()
        .left(r.x)
        .top(r.y)
        .w(r.w)
        .h(r.h)
        .rounded_t(3)
        .bg(alpha(colors[r.series % colors.length], 0.85))
    );
  }
  for (const line of d.polylines) {
    const color = colors[line.series % colors.length];
    let builder = PathBuilder.stroke(2);
    line.points.forEach((p, i) => {
      builder = i === 0 ? builder.move_to(p.x, p.y) : builder.line_to(p.x, p.y);
    });
    paths.push(window.paint_path(builder.build(), color));
    for (const p of line.points)
      parts.push(
        div()
          .absolute()
          .left(p.x - 3)
          .top(p.y - 3)
          .w(6)
          .h(6)
          .rounded(3)
          .bg(color)
      );
  }
  for (const c of d.cats) {
    parts.push(
      div()
        .absolute()
        .left(c.x - d.band / 2)
        .top(bottom + 4)
        .w(d.band)
        .flex()
        .justify_center()
        .text_size(11)
        .text_color(t.dim)
        .whitespace_nowrap()
        .child(c.text)
    );
  }
  let y = bottom + 22;
  if (d.xLabel) {
    parts.push(
      div()
        .absolute()
        .left(d.left)
        .top(y)
        .w(d.plotW)
        .flex()
        .justify_center()
        .text_size(11)
        .text_color(t.muted)
        .whitespace_nowrap()
        .child(d.xLabel)
    );
    y += 16;
  }
  if (d.yLabel)
    parts.push(
      div()
        .absolute()
        .left(Math.max(0, d.left - 14))
        .top(d.top - 20)
        .text_size(11)
        .text_color(t.muted)
        .whitespace_nowrap()
        .child(d.yLabel)
    );
  if (d.legend.length) {
    parts.push(
      h_flex()
        .absolute()
        .left(d.left)
        .top(y)
        .gap(14)
        .text_size(11)
        .whitespace_nowrap()
        .children(
          d.legend.map(item =>
            h_flex()
              .gap(5)
              .items_center()
              .child(
                item.type === 'line'
                  ? div()
                      .w(12)
                      .h(2)
                      .bg(colors[item.series % colors.length])
                  : div()
                      .w(10)
                      .h(10)
                      .rounded(2)
                      .bg(colors[item.series % colors.length])
              )
              .child(div().text_color(t.muted).child(item.name))
          )
        )
    );
  }
  return div()
    .relative()
    .w(d.width)
    .h(d.height)
    .child(layer(d.width, d.height, paths))
    .children(parts);
}

// -- scenes (gantt, quadrant, journey, kanban, git graph, timeline) -----------------------------

// A colour name of a scene ("c2", "warn/0.3") as a colour of the theme.
function tone(t, colors, name) {
  if (!name) return null;
  const [base, share] = String(name).split('/');
  const index = /^c(\d)$/.exec(base);
  const color = index
    ? colors[Number(index[1]) % colors.length]
    : ({
        fg: t.foreground,
        muted: t.muted,
        dim: t.dim,
        line: t.line,
        bg: t.codeBg,
        surface: t.background,
        accent: t.accent,
        ok: t.ok,
        warn: t.warn,
        bad: t.bad,
      }[base] ?? t.foreground);
  return share ? alpha(color, Number(share)) : color;
}

function drawScene(v, d) {
  const t = v.t;
  const colors = palette(t);
  const paths = [];
  const parts = [];
  for (const r of d.rects) {
    let el = div()
      .absolute()
      .left(r.x)
      .top(r.y)
      .w(r.w)
      .h(r.h)
      .rounded(r.r ?? 4);
    if (r.fill) el = el.bg(tone(t, colors, r.fill));
    if (r.stroke) el = el.border_1().border_color(tone(t, colors, r.stroke));
    parts.push(el);
  }
  for (const l of d.lines) {
    if (l.pts.length < 2) continue;
    let builder = PathBuilder.stroke(l.w ?? 1.2).move_to(l.pts[0][0], l.pts[0][1]);
    for (const [x, y] of l.pts.slice(1)) builder = builder.line_to(x, y);
    if (l.dash) builder = builder.dash_array(l.dash);
    paths.push(window.paint_path(builder.build(), tone(t, colors, l.color)));
  }
  for (const p of d.polys)
    paths.push(
      window.paint_path(
        PathBuilder.fill().add_polygon(p.pts, true).build(),
        tone(t, colors, p.fill)
      )
    );
  const dots = d.dots.map(dot =>
    div()
      .absolute()
      .left(dot.x - dot.r)
      .top(dot.y - dot.r)
      .w(dot.r * 2)
      .h(dot.r * 2)
      .rounded(dot.r)
      .bg(tone(t, colors, dot.fill))
  );
  const texts = d.texts.map(text => {
    // A box wide enough for the words whatever their real width, placed by its anchor.
    const room = text.text.length * (text.size ?? 12) * 0.75 + 24;
    const left =
      text.anchor === 'middle'
        ? text.x - room / 2
        : text.anchor === 'end'
          ? text.x - room
          : text.x;
    let el = h_flex()
      .absolute()
      .left(left)
      .top(text.y)
      .h(LINE)
      .items_center()
      .whitespace_nowrap()
      .text_size(text.size ?? 12)
      .text_color(tone(t, colors, text.color ?? 'fg'));
    if (text.anchor !== 'start') el = el.w(room);
    if (text.anchor === 'middle') el = el.justify_center();
    if (text.anchor === 'end') el = el.justify_end();
    if (text.bold && v.prose) el = el.font_family(v.prose).font_bold();
    return el.child(text.text);
  });
  // Lines lie over the bands and boxes, under the dots and the words.
  return div()
    .relative()
    .w(d.width)
    .h(d.height)
    .children(parts)
    .child(layer(d.width, d.height, paths))
    .children(dots)
    .children(texts);
}

function draw(v, d) {
  switch (d.kind) {
    case 'scene':
      return drawScene(v, d);
    case 'graph':
      return drawGraph(v, d);
    case 'sequence':
      return drawSequence(v, d);
    case 'pie':
      return drawPie(v, d);
    case 'xychart':
      return drawXY(v, d);
    default:
      return null;
  }
}

// What is known of a diagram, kept with the pane until its source changes: { text, kind,
// lines, large, value, cost }. `kind`: what the source says it is, null for a kind that
// is not drawn here; `lines`, `large`: of `sourceSize`. `value`: its layout once it was
// made (`laid`), null for a source that cannot be laid out; `cost`: what drawing that
// takes.
function known(v, id, text) {
  let d = v.cache.get(`${id}:diagram`);
  if (!d || d.text !== text) {
    d = { text, kind: kindOf(text) ?? sceneKind(text), ...sourceSize(text), value: undefined, cost: 0 };
    v.cache.set(`${id}:diagram`, d);
  }
  return d;
}
function laid(d) {
  if (d.value === undefined) {
    const value = d.kind ? (diagram(d.text) ?? scene(d.text)) : null;
    // (A layout with a number that is none is no layout: mermaid-layout.js `sound`.)
    d.value = value && sound(value) ? value : null;
    d.cost = d.value ? diagramCost(d.value) : 0;
  }
  return d.value;
}

// Why a diagram's picture is not drawn, or null when it is (and is paid for then, from
// the budget of what is being drawn: transcript.js `paysFor`). `asked`: the person asked
// for the picture. By itself a diagram is drawn when it is not large and the row has
// that much left: twenty flowcharts in one answer were 14,600 calls for one drawing, one
// of 300 nodes 15,600, and a view that takes too long is not drawn at all. Where the
// source alone tells, nothing is laid out: a long one only for the row's own view, which
// has its own time, and only when asked for (in a frame of the pane it would cost every
// row its drawing).
function held(v, d, asked, bare) {
  if (d.large && !(asked && v.rows.inView === true)) return asked ? 'asked' : 'large';
  if (!asked && (bare || leftFor(v) < leastCost(d.lines))) return 'spent';
  if (!laid(d)) return null;
  if (asked) return paysFor(v, d.cost, true) ? null : 'asked';
  if (d.cost > CAPS.diagram) return 'large';
  return paysFor(v, d.cost) ? null : 'spent';
}

// A ```mermaid block: the picture, with its source one click away. `bare`: the row has
// not paid for the block's frame (`codeBlock`). What the person chose is kept under
// `:source`: true for the source, false for the picture.
export function mermaidBlock(v, id, text, open, { bare = false } = {}) {
  const t = v.t;
  if (open) return codeBlock(v, id, text, 'mermaid', { open, bare });
  const is = known(v, id, text);
  const chosen = v.open.get(`${id}:source`);
  const why = is.kind && chosen !== true ? held(v, is, chosen === false, bare) : null;
  // (Not laid out yet, for a source the person turned to: it was drawn before that.)
  const cannot = !is.kind || is.value === null;
  const d = is.value;
  if (!d || chosen === true || why) {
    const block = codeBlock(
      v,
      id,
      text,
      cannot ? 'mermaid (shown as source)' : 'mermaid',
      { bare }
    );
    if (cannot) return block;
    return v_flex()
      .w_full()
      .child(block)
      .child(why ? notDrawn(v, id, why) : toggle(v, id, true));
  }
  const picture = draw(v, d);
  return v_flex()
    .id(`${id}-diagram`)
    .w_full()
    .my(4)
    .rounded(8)
    .border_1()
    .border_color(t.line)
    .bg(t.codeBg)
    .overflow_hidden()
    .child(
      h_flex()
        .w_full()
        .h(26)
        .px(10)
        .items_center()
        .justify_between()
        .border_b(1)
        .border_color(t.line)
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(icon('map', 11))
            .child(div().child('diagram'))
        )
        .child(toggle(v, id, false))
    )
    .child(
      div()
        .id(`${id}-scroll`)
        .w_full()
        .overflow_x_scrollbar()
        .child(
          div()
            .p(14)
            .w(d.width + 28)
            .child(picture)
        )
    );
}

// Under the source of a diagram that is not drawn for what it costs: why, and the way to
// draw it all the same.
function notDrawn(v, id, why) {
  const says = {
    large: 'A large diagram: shown as its source.',
    spent: 'Not drawn: this answer shows a lot already.',
    asked: heldWhole(v),
  };
  return h_flex()
    .gap(6)
    .items_center()
    .text_size(SIZE.tiny)
    .text_color(v.t.dim)
    .child(div().pl(6).child(says[why]))
    .when(why !== 'asked', el =>
      el.child(toggle(v, id, true, why === 'large' ? 'Draw it anyway' : 'Draw it'))
    );
}

function toggle(v, id, showing, label = showing ? 'Show diagram' : 'Source') {
  const t = v.t;
  return h_flex()
    .id(`${id}:source`)
    .h(20)
    .px(6)
    .gap(4)
    .items_center()
    .rounded(4)
    .cursor_pointer()
    .text_size(SIZE.tiny)
    .text_color(t.dim)
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .on_click((_e, cx) => fold(v, `${id}:source`, !showing, cx))
    .child(div().child(label));
}
