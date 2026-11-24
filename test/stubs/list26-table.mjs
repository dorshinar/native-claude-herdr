// The cells of test/list26-keys.test.mjs: every key on the "/" list, in every state of
// its highlight, in every world of what the list knows. One cell: a fresh pane in the
// world, the state reached as a person reaches it, the key pressed, and what he has
// then, in a line.
import { KEYS, pane, seen } from './list26.mjs';

// What the list knows.
export const WORLDS = {
  // Claude Code's start has named its commands; its list has not come; its program is read.
  'before the list': { init: true, scan: true },
  // Its list has come (with three skills of his); its program is not read.
  'before the scan': { init: true, list: true, extra: true },
  'after both': { init: true, list: true, scan: true, extra: true },
};

// How the highlight stands, and how he got there: the word typed, then the arrows.
//   none     the list picks no row: his word is the whole name of another command
//            (25Q5's two moments), or no row's name begins with it
//   default  the list's own pick
//   moved    a row he moved to: ↑ from the list's pick, the last row
export const STATES = {
  none: {
    'before the list': ['/doctor'],
    'before the scan': ['/theme'],
    'after both': ['/onf'],
  },
  default: {
    'before the list': ['/re'],
    'before the scan': ['/re'],
    'after both': ['/re'],
  },
  moved: {
    'before the list': ['/re', 'up'],
    'before the scan': ['/re', 'up'],
    'after both': ['/re', 'up'],
  },
};

// The keys. A click is on the second row in sight, which is never the highlighted
// one here; one more letter is "s".
export const PRESS = {
  Enter: m => KEYS.enter(m),
  Tab: m => KEYS.tab(m),
  '↓': m => KEYS.down(m),
  '↑': m => KEYS.up(m),
  Esc: m => KEYS.esc(m),
  click: m => {
    const s = seen(m);
    KEYS.click(m, s, s.rows[1] ?? s.rows[0]);
  },
  letter: m => KEYS.letter(m, 's'),
  Backspace: m => KEYS.back(m),
};

export const CELLS = Object.keys(WORLDS).flatMap(world =>
  Object.keys(STATES).flatMap(state =>
    Object.keys(PRESS).map(key => [world, state, key])
  )
);

// The list as he sees it, in short: "closed", or the highlighted row with its place
// ("restart@2 of 14", "no highlight of 1") and the line under the rows.
export function looks(m) {
  const s = seen(m);
  if (!s.drawn) return 'closed';
  const high = s.high
    ? `${s.high.name}${s.high.other ? ` (${s.high.other})` : ''}@${s.high.at}`
    : 'no highlight';
  return `${high} of ${s.count} [${s.foot}]`;
}

// A pane in `world` with the highlight in `state`.
export async function reached(t, world, state) {
  const m = await pane(t, WORLDS[world]);
  const [word, ...arrows] = STATES[state][world];
  m.type(word);
  for (const arrow of arrows) KEYS[arrow](m);
  return m;
}

// One cell: { before, box, did, after }.
export async function cell(t, world, state, key) {
  const m = await reached(t, world, state);
  const before = looks(m);
  await PRESS[key](m);
  const got = {
    before,
    box: m.c.text(),
    did: m
      .did()
      .map(([kind, name]) => `${kind} /${name}`)
      .join(', '),
    after: looks(m),
  };
  m.v.session.close();
  return got;
}

export const lineOf = (world, state, key, got) =>
  `${world} | ${state} | ${key} | ${JSON.stringify(got.box)} | ${got.did || '-'} | ${got.after}`;
