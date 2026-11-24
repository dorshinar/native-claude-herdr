// The walk over the folding of tool calls (test/fold24-walk.test.mjs): the log's acts and
// the person's at random from a seed, against the real pane (test/drive.mjs), judged by
// what a person expects of the screen and by nothing the code says of itself:
//   O1  a call that runs, asks, failed, was denied or cut short, and a thought being
//       thought, has a row of its own in sight
//   O2  every row is in sight or under a run's line that stands before it, with none of
//       Claude's words or the person's between the line and it; those words are in
//       sight; where every call folds, one stretch of calls has one line, and the line
//       counts the calls that ended among the rows it stands for
//   O3  what he unfolded by a run's line stays in sight until he folds it, changes the
//       look, or the pager takes it ("Show earlier")
//   O4  a call or a thought he unfolded by its own line is in sight, in either look
//   O5  (rows that come through the store) the runs found by reading what the log
//       changed are the runs that reading every row finds
// The acts are the log's (a call comes, ends, a thought, words, an answer of no word, a
// message, a call gets steps of its own) and his (a click on a run's line, on a call's or
// a thought's own line, "/tools open" and back, Ctrl+O).
//
// Run by itself it prints one line of JSON: node test/stubs/fold24-walk.mjs from=1
// seeds=150 kids=1 wide=0 log=0 [acts=40]. FOLD24_PLANT names a fault to plant in
// mod/transcript.js before the pane is loaded (PLANTS): a test runs it so to see that
// the oracle finds the fault.
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

import { call, kids, lineSays, person, thought, words } from './fold24.mjs';

// Each: [what stands once in mod/transcript.js, what is put there].
export const PLANTS = {
  // 24C3 itself: a call is of a run by its steps too, so one that gets steps leaves its
  // run, and the run's second half folds again under a new name.
  steps: [
    "row.kind === 'thinking' || runCall(row) || (within && blank(row)),",
    "row.kind === 'thinking' || plainCall(row) || (within && blank(row)),",
  ],
  // A call that failed, was refused or cut short goes behind the line.
  failed: [
    "const settled = row => row.state === 'done' && !row.children?.length;",
    "const settled = row => !['running', 'asking', 'pending'].includes(row.state) && !row.children?.length;",
  ],
  // What he unfolded himself goes behind its run's line.
  hand: [
    'const behind = (of, row) => !unfolded(of) && hides(row) && !byHand(v, row);',
    'const behind = (of, row) => !unfolded(of) && hides(row);',
  ],
};

const planted = process.env.FOLD24_PLANT ?? '';
if (planted) {
  const [old, put] = PLANTS[planted];
  const file = new URL('../../mod/transcript.js', import.meta.url);
  const source = fs.readFileSync(file, 'utf8');
  if (source.split(old).length !== 2)
    throw new Error(`not once in transcript.js: ${old}`);
  registerHooks({
    load(url, context, next) {
      if (url !== file.href) return next(url, context);
      return {
        format: 'module',
        source: source.replace(old, put),
        shortCircuit: true,
      };
    },
  });
}
const { drive } = await import('../drive.mjs');
const { apply } = await import('../../mod/store.js');
const { foldRuns } = await import('../../mod/transcript.js');

const TOOLS = ['Bash', 'Read', 'Edit', 'Skill', 'mcp__notion__notion-search'];
const ENDS = ['done', 'done', 'done', 'done', 'error', 'denied', 'interrupted'];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ended = row =>
  row.kind === 'tool' &&
  ['done', 'error', 'denied', 'interrupted'].includes(row.state);
const mustShow = row =>
  (row.kind === 'tool' && row.state !== 'done') ||
  (row.kind === 'thinking' && row.streaming);
// An answer of which no word came shows nothing and ends no run.
const wordless = row => row.kind === 'text' && !String(row.text ?? '').trim();
const breaks = row =>
  row.kind === 'user' || (row.kind === 'text' && !wordless(row));
const ofARun = row => row.kind === 'tool' || row.kind === 'thinking';

// What is wrong with the screen, as sentences. `w`: the walk (its rows, what is his).
function judge(w) {
  const { d } = w;
  const rows = d.state.items;
  const seen = kids(d);
  const at = new Map(seen.map((id, i) => [id, i]));
  const flags = [];
  // The rows the pager holds back ("Show earlier (N more)", "Show later") are a click
  // away by its own line: not judged.
  const low = d.seen.earlier;
  const high = rows.length - d.seen.later;
  const judged = (row, i) => i >= low && i < high;
  const where = new Map(rows.map((row, i) => [row.id, i]));
  const inReach = id => {
    const i = where.get(id);
    return i !== undefined && judged(rows[i], i);
  };
  rows.forEach((row, i) => {
    if (judged(row, i) && mustShow(row) && !at.has(row.id))
      flags.push(`O1 ${row.id} (${row.state ?? 'thinking'}) is not in sight`);
  });
  // O2: a row that is not in sight needs a line since the last words.
  const folded = d.v.toolsOpen !== true;
  let stretch = [];
  // (A stretch that begins behind "Show earlier" has its line there: the line comes
  // with the page that reaches the run's first row.)
  let above = low > 0 && !breaks(rows[low - 1]);
  const close = () => {
    const lines = stretch.map(row => `fold:${row.id}`).filter(id => at.has(id));
    if (above) {
      above = false;
      stretch = [];
      return;
    }
    for (const row of stretch)
      if (ofARun(row) && !at.has(row.id) && !lines.length)
        flags.push(`O2 ${row.id} is not in sight and no line stands for it`);
    if (folded && lines.length === 1) {
      const says = lineSays(d, lines[0]) ?? '';
      const n = Number(
        /^([\d,]+) tool call/.exec(says)?.[1].replaceAll(',', '') ?? -1
      );
      const want = stretch.filter(ended).length;
      if (n !== want)
        flags.push(`O2 ${lines[0]} says "${says}" over ${want} ended calls`);
    }
    if (folded && lines.length > 1)
      flags.push(`O2 two lines over one stretch: ${lines.join(' ')}`);
    stretch = [];
  };
  rows.forEach((row, i) => {
    if (!judged(row, i)) return;
    if (breaks(row)) {
      close();
      if (!at.has(row.id))
        flags.push(`O2 ${row.id} (${row.kind}) is not in sight`);
      return;
    }
    if (row.kind === 'tool' && row.children?.length && !at.has(row.id))
      flags.push(`O2 ${row.id} has steps and is not in sight`);
    stretch.push(row);
  });
  close();
  for (const [line, ids] of [...w.mine]) {
    const gone = [...ids].filter(id => inReach(id) && !at.has(id));
    if (!gone.length) continue;
    // KNOWN, left open (the ledger, "Left by fold24b"): in the look before ("/tools
    // open") a row is of a run by its STATE (a quiet step that ended), as it was before
    // the calls folded: a call or a thought of a turn before his last message that ends
    // late joins the run after it, the run is named by another row, and what he
    // unfolded folds again. Excused only so: that look, and the line he clicked is no
    // longer there. Counted, so that a test can say how often.
    if (!folded && !at.has(line)) {
      w.known.renamed += 1;
      w.mine.delete(line);
      continue;
    }
    for (const id of gone)
      flags.push(`O3 ${id} was in sight by his click on ${line} and is gone`);
  }
  for (const id of w.hand)
    if (inReach(id) && !at.has(id))
      flags.push(`O4 ${id} was unfolded by its own line and is not in sight`);
  if (w.log) {
    const open = d.v.toolsOpen === true;
    const quick = foldRuns(rows, d.state, open);
    const whole = foldRuns(
      rows.map(row => ({ ...row })),
      null,
      open
    );
    if (JSON.stringify(quick) !== JSON.stringify(whole))
      flags.push(
        `O5 the runs read from the log ${JSON.stringify(quick)} are not the runs of every row ${JSON.stringify(whole)}`
      );
  }
  return { flags, screen: seen.join(' ') };
}

// -- the log's lines, as the daemon writes them (rows that come through the store) ----------------

const line = (state, k, d) =>
  apply(state, { s: state.seq + 1, t: 1_700_000_000_000, k, d });
export const LOG = {
  person(state, n) {
    line(state, 'u', {
      type: 'user',
      uuid: `u${n}`,
      text: `question ${n}`,
      images: [],
      files: [],
    });
    line(state, 'c', {
      type: 'user',
      uuid: `u${n}`,
      message: { role: 'user', content: `question ${n}` },
    });
  },
  // Calls made at once, `parent`: as steps of that call.
  asked(state, names, n, parent = null) {
    line(state, 'c', {
      type: 'assistant',
      parent_tool_use_id: parent,
      message: {
        id: `msg_c${n}`,
        role: 'assistant',
        content: names.map((name, i) => ({
          type: 'tool_use',
          id: `c${n}${i ? `-${i}` : ''}`,
          name,
          input:
            name === 'Bash'
              ? { command: `echo ${n}` }
              : name === 'Skill'
                ? { skill: `s${n}` }
                : { file_path: `/w/f${n}.ts`, pattern: `p${n}` },
        })),
      },
    });
  },
  answered(state, id, bad, parent = null) {
    line(state, 'c', {
      type: 'user',
      parent_tool_use_id: parent,
      message: {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: id,
            content: `printed ${id}`,
            is_error: bad,
          },
        ],
      },
    });
  },
  thought(state, n) {
    line(state, 'c', {
      type: 'assistant',
      message: {
        id: `msg_h${n}`,
        role: 'assistant',
        content: [{ type: 'thinking', thinking: `pondering ${n}` }],
      },
    });
  },
  words(state, n, text) {
    line(state, 'c', {
      type: 'assistant',
      message: {
        id: `msg_x${n}`,
        role: 'assistant',
        content: [{ type: 'text', text }],
      },
    });
  },
};

// -- the acts ------------------------------------------------------------------------------------

// The lens' own choice of acts (pass 24, 24C: its seeds are these walks): `kids` adds "a
// call gets steps of its own".
function lensAct(w, rand, pick) {
  const rows = w.d.state.items;
  const roll = rand();
  const running = rows.filter(r => r.kind === 'tool' && r.state === 'running');
  const thinking = rows.filter(r => r.kind === 'thinking' && r.streaming);
  const lines = kids(w.d).filter(id => id.startsWith('fold:'));
  if (roll < 0.34)
    return ['call', pick(TOOLS), rand() < 0.5 ? 'running' : pick(ENDS)];
  if (roll < 0.5 && running.length)
    return ['end', pick(running).id, pick(ENDS)];
  if (roll < 0.58) return ['thought', rand() < 0.3];
  if (roll < 0.64 && thinking.length)
    return ['thought-over', pick(thinking).id];
  if (roll < 0.7) return ['words'];
  if (roll < 0.73) return ['person'];
  if (roll < 0.9 && lines.length) return ['click', pick(lines)];
  if (w.kids && roll < 0.97) {
    const plain = rows.filter(
      r => r.kind === 'tool' && r.name === 'Skill' && !r.children?.length
    );
    return plain.length ? ['steps', pick(plain).id] : ['words'];
  }
  return ['call', pick(TOOLS), 'done'];
}

// The wider choice: his clicks on a call's or a thought's own line, the two looks,
// Ctrl+O, a call that asks, an answer of no word. Steps come to a call of the turn under
// way (where a forked skill's would).
function wideAct(w, rand, pick) {
  const rows = w.d.state.items;
  const roll = rand();
  const open = rows.filter(
    r => r.kind === 'tool' && ['running', 'asking'].includes(r.state)
  );
  const thinking = rows.filter(r => r.kind === 'thinking' && r.streaming);
  const seen = kids(w.d);
  const lines = seen.filter(id => id.startsWith('fold:'));
  const heads = seen.filter(id => /^(tool|think):/.test(id));
  if (roll < 0.28) {
    const how = rand();
    return [
      'call',
      pick(TOOLS),
      how < 0.42 ? 'running' : how < 0.5 ? 'asking' : pick(ENDS),
    ];
  }
  if (roll < 0.42 && open.length) return ['end', pick(open).id, pick(ENDS)];
  if (roll < 0.49) return ['thought', rand() < 0.3];
  if (roll < 0.54 && thinking.length)
    return ['thought-over', pick(thinking).id];
  if (roll < 0.6) return [rand() < 0.2 ? 'no-words' : 'words'];
  if (roll < 0.63) return ['person'];
  if (roll < 0.74 && lines.length) return ['click', pick(lines)];
  if (roll < 0.85 && heads.length) return ['head', pick(heads)];
  if (roll < 0.9) return ['look'];
  if (roll < 0.93) return ['ctrl+o'];
  if (w.kids && roll < 0.98) {
    let last = rows.length - 1;
    while (last > 0 && rows[last].kind !== 'user') last -= 1;
    const plain = rows.filter(
      (r, i) =>
        i > last &&
        r.kind === 'tool' &&
        r.name === 'Skill' &&
        !r.children?.length
    );
    return plain.length ? ['steps', pick(plain).id] : ['words'];
  }
  return ['call', pick(TOOLS), 'done'];
}

// What the store can be told by plain lines: a call runs, then ends well or fails.
function logAct(w, rand, pick) {
  const rows = w.d.state.items;
  const roll = rand();
  const running = rows.filter(
    r => r.kind === 'tool' && r.state !== 'done' && r.state !== 'error'
  );
  const seen = kids(w.d);
  const lines = seen.filter(id => id.startsWith('fold:'));
  const heads = seen.filter(id => /^tool:/.test(id));
  if (roll < 0.3)
    return [
      'asked',
      Array.from({ length: 1 + Math.floor(rand() * 3) }, () => pick(TOOLS)),
    ];
  if (roll < 0.56 && running.length)
    return ['answered', pick(running).toolId, rand() < 0.15];
  if (roll < 0.62) return ['thought'];
  if (roll < 0.68) return [rand() < 0.25 ? 'no-words' : 'words'];
  if (roll < 0.71) return ['person'];
  if (roll < 0.83 && lines.length) return ['click', pick(lines)];
  if (roll < 0.89 && heads.length) return ['head', pick(heads)];
  if (w.wide && roll < 0.92) return ['look'];
  if (w.kids && roll < 0.98) {
    const skills = rows.filter(r => r.kind === 'tool' && r.name === 'Skill');
    return skills.length ? ['step', pick(skills).toolId] : ['thought'];
  }
  return ['asked', [pick(TOOLS)]];
}

// One act carried out, the screen drawn after it.
function carry(w, act, n) {
  const { d } = w;
  const rows = d.state.items;
  const [what, a, b] = act;
  const bump = () => {
    d.state.rev += 1;
    d.v.changed();
    d.draw();
  };
  const row = () => rows.find(r => r.id === a);
  switch (what) {
    case 'call':
      rows.push(
        call(n, a, b === 'asking' ? { state: b, result: null } : { state: b })
      );
      return bump();
    case 'end':
      row().state = b;
      row().rev += 1;
      return bump();
    case 'thought':
      rows.push(thought(n, { streaming: a }));
      return bump();
    case 'thought-over':
      row().streaming = false;
      row().rev += 1;
      return bump();
    case 'words':
      if (w.log) LOG.words(d.state, n, `Answer ${n}.`);
      else rows.push(words(n));
      break;
    case 'no-words':
      if (w.log) LOG.words(d.state, n, '');
      else rows.push({ ...words(n, '\n\n'), streaming: false });
      break;
    case 'person':
      if (w.log) LOG.person(d.state, n);
      else rows.push(person(n));
      break;
    case 'steps':
      row().children = [call(1000 + n, 'Read', { parent: row().toolId })];
      row().rev += 1;
      return bump();
    // (Through the store:)
    case 'asked':
      LOG.asked(d.state, a, n);
      break;
    case 'answered':
      LOG.answered(d.state, a, b);
      break;
    case 'step':
      LOG.asked(d.state, ['Read'], 1000 + n, a);
      LOG.answered(d.state, `c${1000 + n}`, false, a);
      break;
    // (His:)
    case 'click': {
      const before = new Set(kids(d));
      d.click(a);
      const came = kids(d).filter(
        id => !before.has(id) && !id.startsWith('fold:')
      );
      if (came.length) w.mine.set(a, new Set(came));
      else w.mine.delete(a);
      return null;
    }
    case 'head': {
      const [kind] = a.split(':');
      const name = `${d.v.key}-${kind === 'tool' ? 'tool' : 'think'}-${a}`;
      d.clickOn(name);
      if (d.v.open.get(name) === true) w.hand.add(a);
      else w.hand.delete(a);
      return null;
    }
    case 'look':
      d.v.showTools(d.v.toolsOpen !== true, d.cx);
      // (Another look has other runs and other lines: what a line of this one showed
      // is his to unfold there.)
      w.mine.clear();
      return d.draw();
    case 'ctrl+o':
      d.v.toggleDetails(d.cx);
      return d.draw();
    default:
      throw new Error(`no such act: ${what}`);
  }
  if (w.log) {
    d.v.changed();
    return d.draw();
  }
  return bump();
}

// One walk: null where the oracle has nothing to say, else { seed, step, acts, flags,
// screen }. `kids`: calls get steps of their own; `wide`: the wider acts; `log`: the
// rows come through the store, line by line (the runs are then brought up from what the
// log changed, not read anew). `known`: where what is excused by name is counted.
export function walk(
  seed,
  {
    acts: count = 40,
    kids = false,
    wide = false,
    log = false,
    known = { renamed: 0 },
  } = {}
) {
  const rand = rng(seed);
  const pick = list => list[Math.floor(rand() * list.length)];
  const d = drive(log ? [] : [person(0)]);
  const w = { d, kids, wide, log, mine: new Map(), hand: new Set(), known };
  if (log) {
    LOG.person(d.state, 0);
    d.v.changed();
    d.draw();
  }
  const acts = [];
  const choose = log ? logAct : wide ? wideAct : lensAct;
  for (let step = 0; step < count; step += 1) {
    const act = choose(w, rand, pick);
    acts.push(act);
    carry(w, act, step + 1);
    const { flags, screen } = judge(w);
    if (flags.length) return { seed, step, acts, flags, screen };
  }
  return null;
}

// Many walks: { ran, failures: [{ seed, step, acts, flags, screen }], kinds: how many
// walks each of the oracle's sentences flagged ("O3": 19), known: how often each excuse
// was needed }.
export function walks(from, seeds, how = {}) {
  const failures = [];
  const known = { renamed: 0 };
  for (let seed = from; seed < from + seeds; seed += 1) {
    const f = walk(seed, { ...how, known });
    if (f) failures.push(f);
  }
  const kinds = {};
  for (const f of failures)
    for (const kind of new Set(f.flags.map(flag => flag.split(' ')[0])))
      kinds[kind] = (kinds[kind] ?? 0) + 1;
  return { ran: seeds, failures, kinds, known };
}

// What a test says of walks that failed: the seeds, and the first of each kind whole.
export function told(result) {
  const out = [
    `${result.failures.length} of ${result.ran} walks flagged: seeds ${result.failures
      .slice(0, 12)
      .map(f => f.seed)
      .join(', ')}`,
  ];
  const first = new Set();
  for (const f of result.failures) {
    const kind = f.flags[0].split(' ')[0];
    if (first.has(kind)) continue;
    first.add(kind);
    out.push(
      `seed ${f.seed}, act ${f.step}: ${f.flags.slice(0, 3).join('; ')}`,
      `  acts: ${JSON.stringify(f.acts)}`,
      `  screen: ${f.screen}`
    );
  }
  return out.join('\n');
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const said = Object.fromEntries(
    process.argv.slice(2).map(word => word.split('='))
  );
  const result = walks(Number(said.from ?? 1), Number(said.seeds ?? 100), {
    acts: Number(said.acts ?? 40),
    kids: said.kids === '1',
    wide: said.wide === '1',
    log: said.log === '1',
  });
  const firsts = {};
  for (const f of result.failures) firsts[f.flags[0].split(' ')[0]] ??= f;
  console.log(
    JSON.stringify({
      ran: result.ran,
      flagged: result.failures.length,
      kinds: result.kinds,
      known: result.known,
      seeds: result.failures.map(f => f.seed),
      firsts: said.whole === '1' ? firsts : undefined,
    })
  );
}
