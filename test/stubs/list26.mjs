// The "/" list of the box as a person meets it, for test/list26-*.test.mjs: a real pane
// (stubs/term24.mjs), what Claude Code 2.1.331 says at a recorded start and what its
// program defines (stubs/scan25-walk.mjs), and the list READ FROM ITS DRAWING: which
// rows stand there, what each row shows (its name, another name in brackets, whose it
// is), which one is highlighted, what the line under the rows says the keys do.
//
// THE ORACLE (`walk`) is a person's, and knows nothing of how the list ranks or picks:
//   - what Enter, Tab and a click do is what the list SHOWS him it will do: the row
//     that is highlighted, and with none highlighted what his own word says;
//   - a row is there, and is run, by a name he can SEE on it (26H5);
//   - a row that only another name puts there stands behind every row that has his
//     word at the start of the name it is listed under, or of a word of it (26H5:
//     `standing`);
//   - his word is never replaced by another command's name unless that row was
//     highlighted or he clicked it (26H6);
//   - a highlight he moved stays on the COMMAND he moved it to while the list changes
//     under him (26H7); one he did not move is the list's own, at every frame;
//   - the line under the rows says what Enter then does (26H8).
//
// What stands in, and what backs it: the app and the daemon are term24.mjs's; the
// pane's own commands are noted, not run (`runLocal`); the door to a terminal is noted,
// not opened (`toTerminal`: another fixer's, tested in term25b-doors). Claude Code's
// lines: `init` and `commands_changed` as recorded (golden/ship-2.1.331.jsonl, in that
// order). The walk also lets the list come BEFORE `init`, and either after his first
// keys: the ledger says the list "normally comes with the answer to initialize, before
// init" (25Q5), no recording here shows that order.
import './register-tree.mjs';

import { logged } from './pane.mjs';
import { REAL, STARTS } from './scan25-walk.mjs';
import { terminalPane } from './term24.mjs';
import { click, elements, texts, theme } from './tree.mjs';

const { scanned } = await import('../../mod/builtins.js');
const { COMMANDS, commandNamed } = await import('../../mod/commands.js');

export const INIT = STARTS.init.lines[0];
export const CHANGED = STARTS.start.lines[1];
// Skills beside the recorded ones, whose names hold the name of another command.
export const EXTRA = [
  { name: 'theme-factory', description: 'A skill', argumentHint: '' },
  { name: 'doctor-x', description: 'A skill', argumentHint: '' },
  { name: 'resume-work', description: 'A skill', argumentHint: '' },
];
const PROGRAM = new Set(REAL.commands.flatMap(c => [c.name, ...c.aliases]));

// A pane in a world: what Claude Code has said so far (`init`, `list`), whether the
// program's commands are read (`scan`), the further skills (`extra`).
//   m.arrive('init' | 'list' | 'scan')   that comes now, under whatever he typed
//   m.did()                              what Enter did so far: [[kind, name]]
//   m.said()                             the names the running Claude Code said it has
export async function pane(
  t,
  { init = false, list = false, scan = false, extra = false } = {}
) {
  const m = await terminalPane(t, { known: scan ? REAL : null });
  const world = { init: false, list: false, scan };
  const lines = () => ({
    ...CHANGED,
    commands: extra ? [...CHANGED.commands, ...EXTRA] : CHANGED.commands,
  });
  m.arrive = what => {
    if (world[what]) return false;
    world[what] = true;
    if (what === 'init') logged(m.v, m.cx, 'c', INIT);
    if (what === 'list') logged(m.v, m.cx, 'c', lines());
    if (what === 'scan') {
      m.v.session.state.session.version = REAL.version;
      m.of.commands = scanned(REAL);
      m.of.askedFor = REAL.version;
      m.of.known = true;
    }
    return true;
  };
  if (init) m.arrive('init');
  if (list) m.arrive('list');
  // (A login that has every command: no refusal for a login in these walks.)
  m.v.session.state.session.account = {
    apiProvider: 'firstParty',
    subscriptionType: 'Claude Max',
  };
  const noted = [];
  m.v.runLocal = async (name, args) =>
    void noted.push(['pane', name, args ?? '']);
  // (`own`: he typed /terminal himself, with words behind it: the pane's command.)
  m.c.toTerminal = async (line, _typed, _said, own) => {
    noted.push(
      own
        ? ['pane', 'terminal', line]
        : ['terminal', line.replace(/^\//, '').split(/\s/)[0], '']
    );
    m.c.clear(m.cx);
    return null;
  };
  m.world = world;
  m.said = () =>
    new Set([
      ...(world.init ? [...INIT.slash_commands, ...INIT.skills] : []),
      ...(world.list
        ? lines().commands.flatMap(c => [c.name, ...(c.aliases ?? [])])
        : []),
    ]);
  m.did = () => [
    ...noted.map(([kind, name]) => [kind, name]),
    ...m
      .asked()
      .filter(a => a.startsWith('user'))
      .map(a => ['claude', a.slice(6).split(/\s/)[0]]),
  ];
  m.word = () => /^\/(\S*)/.exec(m.c.text())?.[1] ?? null;
  return m;
}

// What he sees of the list, read from its drawing:
//   drawn   a "/" list stands over the box
//   rows    the rows in sight: { at, id, name, other, source, high }: the row's place in
//           the whole list, its name without the "/", the other name it shows in
//           brackets (null: none), whose it says it is, whether it is highlighted
//   high    the highlighted row (null: none in sight)
//   foot    the line under the rows; `count`: how many rows the list has in all
export function seen(m) {
  const list = m.c.menu();
  if (!list || list.kind !== 'slash')
    return {
      drawn: false,
      rows: [],
      high: null,
      foot: null,
      count: 0,
      root: null,
    };
  const root = m.c.list(theme, list);
  const rows = [];
  for (const el of elements(root)) {
    const id = el.calls.find(([name]) => name === 'id')?.[1][0];
    const at = /-menu-(\d+)$/.exec(String(id ?? ''))?.[1];
    if (at === undefined) continue;
    const words = el.calls
      .filter(([name]) => name === 'child')
      .map(([, [child]]) => texts(child).join(' '));
    const other = /^\((\S+)\)$/.exec(words[1] ?? '')?.[1] ?? null;
    rows.push({
      at: Number(at),
      id,
      name: words[0].replace(/^\//, ''),
      other,
      source: words.at(-1),
      high: el.calls.some(
        ([name, args]) => name === 'bg' && args[0] === theme.selected
      ),
    });
  }
  const said = texts(root);
  const of = / of (\d+)$/.exec(said.at(-1) ?? '');
  return {
    drawn: true,
    rows,
    high: rows.find(row => row.high) ?? null,
    highs: rows.filter(row => row.high).length,
    foot: said.at(-2),
    count: of ? Number(of[1]) : rows.length,
    // (What Enter would take, of the list itself: to say that it is in sight.)
    taken: list.pick >= 0 ? list.items[list.pick].name : null,
    listed: list.items.map(item => item.name),
    root,
  };
}

// The keys, as the pane's key table runs them (commands.js: up, down, tab on a list are
// `listKey`; escape in the box is `escape`), and a click on a drawn row.
export const KEYS = {
  down: m => m.c.listKey('down', m.cx),
  up: m => m.c.listKey('up', m.cx),
  tab: m => m.c.listKey('tab', m.cx),
  esc: m => m.c.escape(m.cx),
  letter: (m, ch = 'x') => m.type(ch),
  back: m => m.put(m.c.text().slice(0, -1)),
  click: (m, s, row) => click(s.root, row.id, m.cx),
  async enter(m) {
    await m.enter();
    await m.over();
  },
};

// How well a word names a name, as a person reads the two: 0 it is the name, 1 the
// name begins with it, 2 a word of the name does ("doc" of skill-doctor), 3 it stands
// somewhere in it, null not at all. Nothing typed names every name alike.
const plain = s => s.toLowerCase().replace(/[:_-]/g, '');
export function names(name, word) {
  const [n, w] = [plain(name), plain(word)];
  if (!w) return 1;
  if (n === w) return 0;
  if (n.startsWith(w)) return 1;
  const parts = name
    .toLowerCase()
    .split(/[:_-]+/)
    .filter(Boolean);
  for (let i = 1; i < parts.length; i += 1)
    if (parts.slice(i).join('').startsWith(w)) return 2;
  return n.includes(w) ? 3 : null;
}
// Where a person expects a row for his word, by what the row shows, lower first:
//   0 the word is its name                   1 the word is its other name
//   2 its name begins with the word          3 a word of its name does
//   4 its other name begins with the word    5 a word of its other name does
//   6 the word stands inside its name        7 inside its other name
// (He reads his word in the name a row is listed under before he reads it in the
// name in brackets: a row that only another name puts there comes behind those.)
// { by, other }: that place (null: the row shows no name his word names), and whether
// it is the other name's doing.
const OWN = [0, 2, 3, 6];
const OTHER = [1, 4, 5, 7];
function standing(row, word) {
  const own = names(row.name, word);
  const more = row.other === null ? null : names(row.other, word);
  const [a, b] = [own === null ? 9 : OWN[own], more === null ? 9 : OTHER[more]];
  return { by: Math.min(a, b) === 9 ? null : Math.min(a, b), other: b < a };
}

// What the line under the rows says Enter does: [what, name], or null where it says
// nothing a person could go by.
export function footSays(foot) {
  const line = String(foot ?? '');
  let found;
  if (/^↵ or tab completes · /.test(line)) return ['completes', null];
  if (/^↵ runs · /.test(line)) return ['runs', null];
  if (/^↵ opens a terminal · /.test(line)) return ['terminal', null];
  if ((found = /^↵ runs \/(\S+) as typed · /.exec(line)))
    return ['runs', found[1]];
  if ((found = /^↵ opens a terminal for \/(\S+) · /.exec(line)))
    return ['terminal', found[1]];
  if ((found = /^↵ sends \/(\S+) as typed · /.exec(line)))
    return ['sends', found[1]];
  return null;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// Words he is on his way to: whole names of commands that another row holds, names
// that only another name of a command begins with, and every name there is.
const POINTED = [
  ...[
    'doctor',
    'theme',
    'review',
    'resume',
    'routines',
    'schedule',
    'update',
    'proactive',
  ],
  ...[
    'skill-doctor',
    'checkup',
    'reset',
    'quit',
    'new',
    'settings',
    'undo',
    'bashes',
  ],
  ...['clear', 'quote', 'exit', 'model', 'mode', 'ship', 'bug', 'restart'],
];
const POOL = [
  ...POINTED,
  ...COMMANDS.map(c => c.name),
  ...REAL.commands.map(c => c.name),
  ...EXTRA.map(c => c.name),
];

// How often he presses what: each key up to its number, of a draw from 0 to 1.
const ODDS = [
  ['letter', 0.28],
  ['blank', 0.31],
  ['back', 0.37],
  ['down', 0.49],
  ['up', 0.56],
  ['tab', 0.66],
  ['esc', 0.7],
  ['click', 0.74],
  ['list', 0.79],
  ['init', 0.83],
  ['scan', 0.87],
  ['enter', 1],
];
const INSIDE = ['onf', 'ee', 'ts', 'oo', 'x', 'il', 'ear', 'ode', 'ang', 'umm'];
// The two moments in which a command's whole name has no row of its own (25Q5): its
// start named it and Claude Code's list has not come ("/doctor": the one row that holds
// the word is the program's /skill-doctor); the program is not read ("/theme" beside a
// skill "theme-factory").
const WHOLE = [
  {
    word: 'doctor',
    world: { init: true, list: false, scan: true, extra: false },
  },
  {
    word: 'theme',
    world: { init: true, list: true, scan: false, extra: true },
  },
];

// The faults a person would notice, each put into a pane before it is used (`walk`'s
// `plant`): the walk finds each within the seeds the suite runs (list26-walk.test.mjs).
export const PLANTS = {
  // 25Q5 back: the list picks its best row whatever the word.
  others: m => {
    m.c.namesOther = () => false;
  },
  // A pick he moved to stays for the next word.
  carry: m => {
    m.c.picks.turn = function turn(id) {
      this.of = id;
    };
  },
  // …and for the same word typed again: a list that opens anew does not start over.
  stale: m => {
    const picks = m.c.picks;
    const forget = picks.forget.bind(picks);
    picks.forget = () => {};
    picks.turn = id => {
      if (id === picks.of) return;
      forget();
      picks.of = id;
    };
  },
  // 26H6 back: Tab with no row highlighted takes the first row.
  tab: m => {
    const key = m.c.listKey.bind(m.c);
    m.c.listKey = (name, cx) => {
      const list = m.c.menu();
      if (
        name === 'tab' &&
        list?.kind === 'slash' &&
        list.pick < 0 &&
        list.items.length
      )
        return list.take(list.items[0], cx);
      return key(name, cx);
    };
  },
  // 26H7 back: a pick he moved to is kept by its place in the list.
  place: m => {
    const picks = m.c.picks;
    const move = picks.move.bind(picks);
    let moved = null;
    picks.move = (list, by) => {
      move(list, by);
      moved = { id: list.id, pick: picks.pick };
    };
    const slash = m.c.slash.bind(m.c);
    m.c.slash = text => {
      const list = slash(text);
      if (list && moved?.id === list.id && picks.of === list.id)
        list.pick = Math.min(moved.pick, list.items.length - 1);
      return list;
    };
  },
  // 26H5 back, its ranking: a row there for another name stands as a row there for its own.
  equal: m => {
    const slash = m.c.slash.bind(m.c);
    m.c.slash = text => {
      const list = slash(text);
      if (list)
        list.items = [...list.items].sort(
          (a, b) =>
            a.rank - b.rank ||
            (a.order ?? 5) - (b.order ?? 5) ||
            a.name.localeCompare(b.name)
        );
      return list;
    };
  },
  // 26H5 back, its rows: a row there for another name does not show that name.
  unshown: m => {
    const slash = m.c.slash.bind(m.c);
    m.c.slash = text => {
      const list = slash(text);
      if (list)
        list.items = list.items.map(item => ({ ...item, via: undefined }));
      return list;
    };
  },
  // 26H8 back: the line under the rows says one thing in every state.
  foot: m => {
    m.c.keysSay = () => '↵ runs · tab completes · esc closes';
  },
};

// One walk of a person through the list: up to `steps` keys from "/", in a world drawn
// by the seed, with Claude Code's lines and the reading of its program arriving under
// him. Answers its flags: [{ kind, what, seed, acts, world }], at most one of a kind.
export async function walk(t, seed, { plant = null, steps = 18 } = {}) {
  const r = rng(seed);
  const pickOf = list => list[Math.floor(r() * list.length)];
  const start = {
    init: r() < 0.5,
    list: false,
    scan: r() < 0.4,
    extra: r() < 0.5,
  };
  start.list = start.init ? r() < 0.3 : r() < 0.2;
  // (One walk in eight begins where a whole name has no row of its own: 25Q5's two.)
  const whole = r() < 0.125 ? pickOf(WHOLE) : null;
  if (whole) Object.assign(start, whole.world);
  const m = await pane(t, start);
  if (plant) PLANTS[plant](m);
  const acts = [];
  const flags = [];
  const flag = (kind, what) => {
    if (flags.some(f => f.kind === kind)) return;
    flags.push({
      kind,
      what,
      seed,
      acts: acts.join(' '),
      world: JSON.stringify({ ...m.world, extra: start.extra }),
    });
  };
  const aimed = r() < 0.6 ? pickOf(POINTED) : pickOf(POOL);
  const target = whole?.word ?? aimed;
  let own = null; // the command he moved the highlight to since the text last changed
  let typed = 0;
  let last = null;
  m.type('/');
  // Of every frame he sees.
  const frame = () => {
    const s = seen(m);
    const word = m.word();
    if (!s.drawn || word === null) return s;
    if (s.highs > 1) flag('TWO', `"/${word}": ${s.highs} rows are highlighted`);
    if (s.taken !== null && s.high?.name !== s.taken)
      flag(
        'HIDDEN',
        `"/${word}": Enter would take /${s.taken}, and the highlighted row in sight is ${s.high ? `/${s.high.name}` : 'none'}`
      );
    let above = null;
    for (const row of s.rows) {
      const here = standing(row, word);
      if (here.by === null)
        flag(
          'SHOWN',
          `"/${word}": the row /${row.name}${row.other ? ` (${row.other})` : ''} shows no name that his word names`
        );
      else if (above && above.by !== null) {
        if (here.by < above.by && above.other && !here.other)
          flag(
            'FIRST',
            `"/${word}": /${above.name}, there for its other name (${above.shows}), stands above /${row.name}, which his word names by its own`
          );
        else if (here.by < above.by)
          flag(
            'ORDER',
            `"/${word}": /${row.name} stands under /${above.name}, which his word names less well`
          );
      }
      above = { ...here, name: row.name, shows: row.other };
    }
    // Where his word is the whole name of a command and he has not moved the highlight
    // himself: it is on no row, or on that name's row.
    if (s.high && !own && word) {
      const whole =
        commandNamed(word) ||
        m.said().has(word) ||
        (m.world.scan && PROGRAM.has(word));
      if (whole && s.high.name !== word && s.high.other !== word)
        flag(
          'PICK',
          `"/${word}" is a command's whole name; the highlight is on /${s.high.name}`
        );
    }
    return s;
  };
  frame();
  for (let step = 0; step < steps; step += 1) {
    const before = seen(m);
    const word = m.word();
    const box = m.c.text();
    const x = r();
    // (After an arrow, often: something arrives while his highlight stands.)
    const arrives = ['list', 'init', 'scan'].filter(what => !m.world[what]);
    let act = ODDS.find(([, under]) => x < under)[0];
    // (A whole name typed at once, where the walk begins at one.)
    if (whole && step === 0) act = 'letter';
    else if ((last === 'down' || last === 'up') && arrives.length && r() < 0.6)
      act = pickOf(arrives);
    // (A blank typed and taken back: the same word again, the list drawn anew.)
    else if (last === 'blank' && r() < 0.7) act = 'back';
    // (And where no row is highlighted he tries the keys that take one.)
    else if (before.drawn && !before.high && r() < 0.5)
      act = pickOf(['tab', 'tab', 'down', 'enter']);
    last = act;
    if (act === 'blank') {
      acts.push('+␣');
      m.type(' ');
      own = null;
      frame();
      continue;
    }
    if (act === 'letter' || act === 'back') {
      if (act === 'back') {
        if (box.length <= 1) continue;
        acts.push('back');
        KEYS.back(m);
        typed = Math.max(0, typed - 1);
      } else {
        // (Now and then the middle of a name he half remembers: no name begins so.)
        const inside = box === '/' && r() < 0.2;
        const rest = typed < target.length && r() < 0.35;
        const ch =
          whole && step === 0
            ? target
            : inside
              ? pickOf(INSIDE)
              : rest
                ? target.slice(typed)
                : typed < target.length && r() < 0.9
                  ? target[typed]
                  : pickOf([...'abcdeinorstux-']);
        typed += ch.length;
        acts.push(`+${ch}`);
        m.type(ch);
      }
      own = null;
      const now = frame();
      if (now.high && now.high.at > 0)
        flag(
          'CARRY',
          `after ${acts.at(-1)} the highlight is row ${now.high.at} (/${now.high.name}) of "/${m.word()}"`
        );
    } else if (act === 'down' || act === 'up') {
      acts.push(act);
      KEYS[act](m);
      // (The row he moved to is his own from this frame on.)
      if (before.drawn) own = seen(m).high?.name ?? null;
      const now = frame();
      if (!before.drawn) {
        // (No list: the arrows walk his earlier prompts; none here.)
        if (m.c.text() !== box) own = null;
        continue;
      }
      const by = act === 'down' ? 1 : -1;
      const to = before.high
        ? (before.high.at + by + before.count) % before.count
        : by > 0
          ? 0
          : before.count - 1;
      if (!now.drawn || !now.high)
        flag(
          'ARROW',
          `${act} on a drawn list left no row highlighted in sight`
        );
      else if (now.high.at !== to)
        flag(
          'ARROW',
          `${act} from ${before.high ? `row ${before.high.at}` : 'no row'} of ${before.count} went to row ${now.high.at}`
        );
      own = now.high?.name ?? null;
    } else if (act === 'tab') {
      acts.push('tab');
      KEYS.tab(m);
      const after = m.c.text();
      if (before.drawn) {
        const says = /tab completes/.test(before.foot ?? '');
        if (before.high) {
          if (after !== `/${before.high.name} `)
            flag(
              'TAB',
              `Tab on highlighted /${before.high.name} wrote ${JSON.stringify(after)}`
            );
          if (!says)
            flag(
              'FOOT',
              `the line said "${before.foot}", /${before.high.name} highlighted: nothing of Tab, which completed it`
            );
        } else {
          if (after !== `${box} `)
            flag(
              'TABBLIND',
              `no row highlighted for "${box}": Tab wrote ${JSON.stringify(after)}`
            );
          if (says)
            flag(
              'FOOT',
              `the line said "${before.foot}" with no row highlighted`
            );
        }
      }
      own = null;
      typed = 99;
      frame();
    } else if (act === 'click') {
      if (!before.drawn) continue;
      const row = pickOf(before.rows);
      acts.push(`click:${row.name}`);
      KEYS.click(m, before, row);
      if (m.c.text() !== `/${row.name} `)
        flag(
          'CLICK',
          `a click on /${row.name} wrote ${JSON.stringify(m.c.text())}`
        );
      own = null;
      typed = 99;
      frame();
    } else if (act === 'esc') {
      if (!before.drawn) continue;
      acts.push('esc');
      KEYS.esc(m);
      if (seen(m).drawn || m.c.text() !== box)
        flag(
          'ESC',
          `Esc left the list drawn or changed the box (${JSON.stringify(m.c.text())})`
        );
      own = null;
    } else if (act === 'list' || act === 'init' || act === 'scan') {
      if (!m.arrive(act)) continue;
      acts.push(`${act}-arrives`);
      const now = frame();
      if (!before.drawn || !now.drawn) continue;
      if (own) {
        // (His command may be no row any more: a name of the program's that the
        // running Claude Code now says it has is a row again only with its list.)
        if (now.listed.includes(own) && now.high?.name !== own)
          flag(
            'MOVED',
            `he moved the highlight to /${own}; ${act} arrived and the highlight is on ${now.high ? `/${now.high.name}` : 'no row in sight'}`
          );
      } else if (now.high && now.high.at > 0)
        flag(
          'CARRY',
          `${act} arrived: the highlight he never moved is row ${now.high.at} (/${now.high.name})`
        );
    } else {
      acts.push('enter');
      const had = m.did().length;
      await KEYS.enter(m);
      const did = m.did().slice(had);
      const after = m.c.text();
      const completed =
        !did.length && /^\/\S+ $/.test(after) ? after.slice(1, -1) : null;
      const high = before.drawn ? before.high : null;
      const state = `"${box}", ${high ? `/${high.name} highlighted` : 'no row highlighted'}`;
      if (did.length > 1)
        flag('ONE', `${state}: Enter did ${JSON.stringify(did)}`);
      const [kind, name] = did[0] ?? [];
      // What happened, in the words of the line under the rows.
      let came = null;
      if (completed !== null) {
        came = ['completes', completed];
        // (His own word with a blank is no completion of a row: it went nowhere.)
        if (!high || completed !== high.name)
          flag('ENTER', `${state}: Enter wrote ${JSON.stringify(after)}`);
      } else if (did.length === 1) {
        const known = commandNamed(name) || m.said().has(name);
        came = [
          kind === 'terminal' ? 'terminal' : high || known ? 'runs' : 'sends',
          name,
        ];
        if (high ? name !== high.name : name !== word)
          flag('ENTER', `${state}: Enter ran ${kind} /${name}`);
        if (high) {
          const says =
            high.source === 'pane'
              ? 'pane'
              : // ("terminal?": a command the program gates: Enter opens the terminal
                // all the same; only its being there is a "may". builtins.js MAY_BE_TERMINAL.)
                high.source === 'terminal' || high.source === 'terminal?'
                ? 'terminal'
                : 'claude';
          if (kind !== says)
            flag(
              'ROW',
              `${state}, a row that says "${high.source}": Enter ran ${kind} /${name}`
            );
        } else if (word) {
          if (commandNamed(word) && kind !== 'pane')
            flag(
              'NAME',
              `${state}: Enter ran ${kind} /${name}: a name of the pane's`
            );
          if (!commandNamed(word) && m.said().has(word) && kind !== 'claude')
            flag(
              'SAID',
              `${state}: Enter ran ${kind} /${name}: a name the running Claude Code said it has`
            );
        }
      } else if (word)
        flag(
          'NOTHING',
          `${state}: Enter did nothing; the box ${JSON.stringify(after)}, the pane's line ${JSON.stringify(m.line())}`
        );
      // The row it took by itself shows a name his word names (26H5).
      if (came && high && !own && standing(high, word).by === null)
        flag(
          'RAN',
          `${state}: Enter took the row, which shows no name that "${word}" names`
        );
      // The line under the rows said so (26H8).
      if (came && before.drawn) {
        const says = footSays(before.foot);
        // (A long word is named by its start, with "…".)
        const named = says?.[1]?.endsWith('…')
          ? came[1].startsWith(says[1].slice(0, -1))
          : says?.[1] === came[1];
        const same =
          says &&
          says[0] === came[0] &&
          (says[1] === null ? Boolean(high) : !high && named);
        if (!same)
          flag(
            'FOOT',
            `${state}: the line said "${before.foot}", and Enter ${came[0]} /${came[1]}`
          );
      }
      if (did.length) break;
      own = null;
      typed = 99;
      frame();
    }
  }
  m.v.session.close();
  return flags;
}

// `count` walks from `from`: their flags, and the seeds that flagged each kind.
export async function walks(t, { from, count, plant = null }) {
  const flags = [];
  for (let seed = from; seed < from + count; seed += 1)
    flags.push(...(await walk(t, seed, { plant })));
  const seeds = {};
  for (const f of flags) (seeds[f.kind] ??= []).push(f.seed);
  return { flags, seeds };
}

// A few flags as lines, shortest walk first.
export function told(flags, most = 4) {
  return [...flags]
    .sort((a, b) => a.acts.length - b.acts.length)
    .slice(0, most)
    .map(f => `seed ${f.seed} ${f.world} [${f.acts}] ${f.kind}: ${f.what}`)
    .join('\n');
}
