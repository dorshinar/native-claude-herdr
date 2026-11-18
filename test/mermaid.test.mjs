import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  diagram,
  kindOf,
  parseFlowchart,
  parsePie,
  parseSequence,
  parseState,
  parseXY,
  wrap,
} from '../mod/mermaid-layout.js';

const overlap = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('kindOf', () => {
  assert.equal(kindOf('flowchart TD\n A-->B'), 'flowchart');
  assert.equal(kindOf('graph LR\n A-->B'), 'flowchart');
  assert.equal(kindOf('sequenceDiagram\n A->>B: hi'), 'sequence');
  assert.equal(kindOf('pie title Pets\n "Dogs" : 3'), 'pie');
  assert.equal(kindOf('xychart-beta\n bar [1]'), 'xychart');
  assert.equal(kindOf('stateDiagram-v2\n [*] --> A'), 'state');
  assert.equal(kindOf('gantt\n title x'), null);
  assert.equal(diagram('gantt\n title x'), null);
});

test('flowchart: nodes, shapes, labels, chains', () => {
  const g = parseFlowchart(`flowchart TD
    A[Create Tasks] --> B(Write hello.py)
    B --> C{Is it ok?}
    C -->|yes| D([Done])
    C -- no --> B
    D -.-> E((End)) ==> F
    X & Y --> Z`);
  assert.equal(g.direction, 'TD');
  assert.deepEqual(
    [...g.nodes.keys()],
    ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'Y', 'Z']
  );
  assert.equal(g.nodes.get('A').label, 'Create Tasks');
  assert.equal(g.nodes.get('B').shape, 'round');
  assert.equal(g.nodes.get('C').shape, 'diamond');
  assert.equal(g.nodes.get('D').shape, 'stadium');
  assert.equal(g.nodes.get('E').shape, 'circle');
  const edge = (a, b) => g.edges.find(e => e.from === a && e.to === b);
  assert.equal(edge('C', 'D').label, 'yes');
  assert.equal(edge('C', 'B').label, 'no');
  assert.equal(edge('D', 'E').style, 'dotted');
  assert.equal(edge('E', 'F').style, 'thick');
  assert.ok(edge('X', 'Z') && edge('Y', 'Z'));
  assert.equal(g.edges.length, 8);
});

test('flowchart: quoted labels, subgraphs, ids with dashes, semicolons', () => {
  const g = parseFlowchart(`graph LR
    subgraph one [Group One]
      api-server["API (v2)"] --> db[(Database)]
    end
    web --- api-server; db --> cache`);
  assert.equal(g.direction, 'LR');
  assert.equal(g.nodes.get('api-server').label, 'API (v2)');
  assert.equal(g.nodes.get('db').shape, 'cylinder');
  assert.deepEqual([...g.groups[0].members], ['api-server', 'db']);
  assert.equal(g.groups[0].title, 'Group One');
  assert.equal(g.edges.find(e => e.from === 'web').arrow, false);
  assert.ok(g.edges.find(e => e.from === 'db' && e.to === 'cache'));
});

test('flowchart layout: ranks go down, nothing overlaps, cycles do not hang', () => {
  const d = diagram(`flowchart TD
    A[Start] --> B{Check}
    B -->|ok| C[Run]
    B -->|bad| D[Fix]
    D --> B
    C --> E[End]`);
  assert.equal(d.kind, 'graph');
  const by = new Map(d.nodes.map(n => [n.id, n]));
  assert.ok(by.get('A').y < by.get('B').y);
  assert.ok(by.get('B').y < by.get('C').y);
  assert.equal(
    by.get('C').y + by.get('C').h / 2,
    by.get('D').y + by.get('D').h / 2
  );
  for (const a of d.nodes)
    for (const b of d.nodes)
      if (a !== b) assert.ok(!overlap(a, b), `${a.id} overlaps ${b.id}`);
  for (const n of d.nodes)
    assert.ok(
      n.x >= 0 && n.y >= 0 && n.x + n.w <= d.width && n.y + n.h <= d.height
    );
  assert.equal(d.edges.length, 5);
});

test('flowchart layout: LR puts ranks side by side', () => {
  const d = diagram('flowchart LR\n A --> B --> C');
  const [a, b, c] = d.nodes;
  assert.ok(a.x < b.x && b.x < c.x);
  assert.equal(a.y, b.y);
});

test('state diagram and mindmap use the same layout', () => {
  const s = parseState(
    'stateDiagram-v2\n [*] --> Idle\n Idle --> Running : start\n Running --> [*]'
  );
  assert.equal(s.nodes.get('__start').shape, 'start');
  assert.equal(s.edges.find(e => e.from === 'Idle').label, 'start');
  assert.equal(
    diagram(
      'stateDiagram-v2\n [*] --> Idle\n Idle --> Running : start\n Running --> [*]'
    ).nodes.length,
    4
  );
  const m = diagram(
    'mindmap\n  root((Herdr))\n    Panes\n      Terminal\n      Mod\n    Core'
  );
  assert.equal(m.nodes.length, 5);
  assert.equal(m.edges.length, 4);
});

test('sequence: people, messages, notes, frames', () => {
  const seq = parseSequence(`sequenceDiagram
    participant U as User
    actor B as Bridge
    U->>B: send prompt
    B-->>U: stream
    Note over U,B: over ssh
    loop every token
      B->>U: delta
    end
    U-xB: stop`);
  assert.deepEqual(seq.people, ['U', 'B']);
  assert.equal(seq.names.get('U'), 'User');
  const messages = seq.steps.filter(s => s.type === 'message');
  assert.equal(messages.length, 4);
  assert.equal(messages[1].dashed, true);
  assert.equal(messages[3].head, 'cross');
  const d = diagram(
    `sequenceDiagram\n A->>B: hi there\n B-->>A: yo\n A->>A: think`
  );
  assert.equal(d.kind, 'sequence');
  assert.equal(d.boxes.length, 2);
  assert.ok(d.messages[0].y < d.messages[1].y);
  assert.ok(d.messages[2].self);
});

test('pie', () => {
  const pie = parsePie(
    'pie title Languages\n "Rust" : 60\n "JS" : 30\n "Python" : 10'
  );
  assert.equal(pie.title, 'Languages');
  const d = diagram(
    'pie title Languages\n "Rust" : 60\n "JS" : 30\n "Python" : 10'
  );
  assert.equal(d.slices.length, 3);
  assert.equal(Math.round(d.slices[0].percent), 60);
  assert.ok(d.slices[0].large);
});

test('xy chart', () => {
  const src =
    'xychart-beta\n title "Latency"\n x-axis [mon, tue, wed]\n y-axis "ms" 0 --> 300\n bar [120, 250, 90]\n line "p50" [100, 200, 80]';
  const chart = parseXY(src);
  assert.deepEqual(chart.categories, ['mon', 'tue', 'wed']);
  assert.equal(chart.yMax, 300);
  assert.equal(chart.series.length, 2);
  assert.equal(chart.series[1].name, 'p50');
  const d = diagram(src);
  assert.equal(d.rects.length, 3);
  assert.equal(d.polylines[0].points.length, 3);
  assert.ok(d.rects[1].h > d.rects[0].h);
  assert.equal(d.legend.length, 1);
});

test('wrap', () => {
  assert.deepEqual(wrap('one<br/>two'), ['one', 'two']);
  assert.ok(
    wrap(
      'a very long label that will certainly need to be wrapped across lines',
      120
    ).length > 1
  );
});

test('garbage in does not throw', () => {
  for (const src of [
    'flowchart TD\n -->',
    'sequenceDiagram\n ???',
    'pie',
    'xychart-beta\n bar []',
    'flowchart',
  ]) {
    assert.doesNotThrow(() => diagram(src));
  }
});

// -- the kinds drawn as scenes --------------------------------------------------------------------

const scenes = await import('../mod/mermaid-scenes.js');

test('scene kinds are recognised', () => {
  assert.equal(scenes.sceneKind('gantt\n title x'), 'gantt');
  assert.equal(scenes.sceneKind('quadrantChart\n'), 'quadrant');
  assert.equal(scenes.sceneKind('journey'), 'journey');
  assert.equal(scenes.sceneKind('kanban'), 'kanban');
  assert.equal(scenes.sceneKind('gitGraph LR:'), 'gitgraph');
  assert.equal(scenes.sceneKind('timeline'), 'timeline');
  assert.equal(scenes.sceneKind('classDiagram'), 'class');
  assert.equal(scenes.sceneKind('erDiagram'), 'er');
  assert.equal(scenes.sceneKind('flowchart TD'), null);
});

test('gantt: dates, durations, after, milestones', () => {
  const g = scenes.parseGantt(`gantt
    title Plan
    dateFormat YYYY-MM-DD
    excludes weekends
    section Build
    Design      :done, d1, 2026-11-02, 5d
    Implement   :active, i1, after d1, 10d
    Loose       :3d
    section Ship
    Launch      :milestone, after i1, 0d`);
  assert.equal(g.title, 'Plan');
  assert.equal(g.tasks.length, 4);
  const { tasks, absolute } = scenes.resolveGantt(g);
  const day = 86400000;
  assert.equal(absolute, true);
  assert.equal(tasks[0].start, Date.UTC(2026, 10, 2));
  assert.equal(tasks[0].end - tasks[0].start, 5 * day);
  assert.equal(tasks[1].start, tasks[0].end);
  assert.equal(tasks[1].end - tasks[1].start, 10 * day);
  assert.equal(tasks[2].start, tasks[1].end, 'a task with no start follows the one before');
  assert.equal(tasks[3].milestone, true);
  assert.equal(tasks[3].start, tasks[1].end);
  const s = scenes.layoutGantt(g);
  assert.equal(s.kind, 'scene');
  assert.ok(s.width > 500 && s.height > 100);
  assert.equal(s.polys.length, 1, 'the milestone is a diamond');
  assert.ok(s.texts.some(t => t.text === 'Nov 9'), 'weeks start on Monday');
});

test('gantt without dates counts from zero', () => {
  const s = scenes.scene(`gantt
    A :a, 2d
    B :after a, 3d`);
  assert.ok(s.texts.some(t => /^day \d/.test(t.text)));
});

test('time ticks: hours, days, months', () => {
  const h = scenes.timeTicks(Date.UTC(2026, 0, 1, 9), Date.UTC(2026, 0, 1, 17), true);
  assert.ok(h.length >= 4 && h.length <= 10);
  assert.match(h[0].label, /^\d\d:\d\d$/);
  const m = scenes.timeTicks(Date.UTC(2026, 0, 1), Date.UTC(2026, 6, 1), true);
  assert.deepEqual(
    m.map(t => t.label).slice(0, 3),
    ['Jan 2026', 'Feb', 'Mar']
  );
  const y = scenes.timeTicks(Date.UTC(2015, 0, 1), Date.UTC(2026, 0, 1), true);
  assert.ok(y.every(t => /^\d{4}$/.test(t.label)));
});

test('quadrant, journey, kanban, git graph, timeline', () => {
  const q = scenes.parseQuadrant(`quadrantChart
    x-axis Low --> High
    y-axis Bad --> Good
    quadrant-1 Do
    A: [0.3, 0.6]
    B:::cls: [0.9, 0.1]`);
  assert.deepEqual(q.x, ['Low', 'High']);
  assert.equal(q.points.length, 2);
  assert.equal(q.points[1].label, 'B');
  assert.ok(scenes.layoutQuadrant(q).dots.length === 2);

  const j = scenes.parseJourney(`journey
    section Morning
      Make tea: 5: Me
      Work: 1: Me, Cat`);
  assert.deepEqual(j.tasks[1].actors, ['Me', 'Cat']);
  assert.equal(j.tasks[0].section, 'Morning');
  assert.ok(scenes.layoutJourney(j).width > 100);

  const k = scenes.parseKanban(`kanban
  Todo
    [Write docs]
    d2[Blog]@{ assigned: 'me', priority: 'High' }
  id3[Done]`);
  assert.deepEqual(
    k.columns.map(c => [c.title, c.cards.length]),
    [
      ['Todo', 2],
      ['Done', 0],
    ]
  );
  assert.equal(k.columns[0].cards[1].meta.priority, 'High');
  assert.ok(scenes.layoutKanban(k).rects.length >= 4);

  const g = scenes.parseGit(`gitGraph
    commit id: "a"
    branch dev
    commit
    checkout main
    merge dev tag: "v1"`);
  assert.deepEqual(g.branches, ['main', 'dev']);
  assert.equal(g.commits.length, 3);
  assert.deepEqual(g.commits[2].parents, [0, 1]);
  assert.equal(g.commits[2].tag, 'v1');
  assert.ok(scenes.layoutGit(g).lines.length >= 2);

  const t = scenes.parseTimeline(`timeline
    title T
    2002 : LinkedIn
    2004 : Facebook : Google
         : Orkut`);
  assert.deepEqual(t.periods[1].events, ['Facebook', 'Google', 'Orkut']);
  assert.ok(scenes.layoutTimeline(t).height > 60);
});

test('class and ER diagrams become graphs', () => {
  const c = scenes.parseClass(`classDiagram
    class Animal {
      +String name
      +eat()
    }
    Animal <|-- Dog
    Dog "1" --> "*" Food : eats`);
  assert.deepEqual([...c.nodes.keys()], ['Animal', 'Dog', 'Food']);
  assert.match(c.nodes.get('Animal').label, /\+String name/);
  assert.equal(c.edges[0].back, true);
  assert.equal(c.edges[1].label, '1 eats *');
  const er = scenes.scene(`erDiagram
    CUSTOMER ||--o{ ORDER : places
    CUSTOMER {
      string name
    }`);
  assert.equal(er.kind, 'graph');
  assert.equal(er.nodes.length, 2);
});

test('scenes: garbage in does not throw', () => {
  for (const src of ['gantt', 'gantt\n :::', 'kanban\n', 'gitGraph\n merge nothing', 'journey\n x', 'timeline', 'quadrantChart\n a: [x]'])
    assert.doesNotThrow(() => scenes.scene(src));
});
