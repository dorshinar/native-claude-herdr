// tools/test.sh node test/oracle14-fuzz.test.mjs
// 8H6: one seeded fuzz for each way a text reaches Claude Code as typed by the person,
// each held against the one oracle of what Claude Code takes out of such a text
// (stubs/mentions.mjs `reads`: files, agents, MCP resources, skills):
//   a name written by the "@" list (input.js `mention`, `applyMention`) and a file the
//   daemon attaches (bridge.py `mention`, through `Daemon.user_frame` itself): this one
//   file and nothing else;
//   one of the session's agents written by the "@" list (`agentMention`): this one agent;
//   a quote (quote.js `unmention`, `toBlockquote`, `quotedInto`, `quoteText`) and a
//   suggested prompt (composer.js `suggestion`): nothing at all.
// The alphabet holds every character one of the oracle's rules names, and the pieces
// that make its longer shapes come up often enough.
// MC_ORACLE_FUZZ=1000000 for more (then run this file alone, with a longer time limit).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { CWD, fileAt, fileIn, nothing, reads } from './stubs/mentions.mjs';
import { realPane } from './stubs/pane.mjs';

const input = await import('../mod/input.js');
const quote = await import('../mod/quote.js');

const COUNT = Number(process.env.MC_ORACLE_FUZZ) || 20000;

// What the session has, for the readings that depend on it: an agent of a plugin, a
// server, and commands and skills (one with a ":" and one with a blank in its name).
const KNOWN = {
  agents: ['x', 'rev', 'plug:rev', 'a.b'],
  servers: ['srv', 'a'],
  commands: ['deploy', 'plug:ship', 'my skill', 'a'],
};
const NONE = { files: [], agents: [], resources: [], skills: [], keywords: [] };

const DOC = '@[l](https://docs.google.com/document/d/aaaaaaaaaaaaaaaa)';
const REF = '@[l](claude-ref:a "t")';
const ALPHABET = [
  // where a name begins and ends
  ...'@@@@""  \t\n..//~ab_-#():\'`\\[],19',
  // blanks of JavaScript's \s, and three that only look like one
  '\u00A0',
  '\uFEFF',
  '\u3000',
  '\u2028',
  '\x85',
  '\x1c',
  '\u200B',
  // the four marks, and characters that are no letter of ASCII
  '。',
  '、',
  '？',
  '！',
  'é',
  '日',
  // a range of lines, home
  '#L3-5',
  '~/',
  '../',
  // agents
  'agent-',
  '@agent-',
  '！@agent-x',
  ' (agent)',
  '@"rev (agent)"',
  'agent-x',
  'agent-plug:rev',
  // resources
  ':',
  'srv:',
  '@srv:uri',
  // commands and skills
  '/deploy',
  ' /deploy ',
  '/plug:ship',
  ' /my skill ',
  ' /',
  // what Claude Code blanks out before it scans
  '@[',
  '[a]b',
  '[a b]',
  '](',
  '")',
  '\\]',
  DOC,
  REF,
  '](claude-ref:',
  '](https://docs.google.com/',
];

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function texts(count, seed, most = 12, alphabet = ALPHABET) {
  const next = seeded(seed);
  const out = [];
  for (let n = 0; n < count; n += 1) {
    let text = '';
    for (let size = 1 + Math.floor(next() * most); size > 0; size -= 1)
      text += alphabet[Math.floor(next() * alphabet.length)];
    out.push(text);
  }
  return out;
}

// -- a name written by the "@" list ------------------------------------------------------------

// What the "@" list writes for a row picked while "look at @" is in the box.
const AGENT_ROWS = KNOWN.agents.map(name => `agent-${name}`);
const picked = (name, after = '', rows = AGENT_ROWS) =>
  input.applyMention(
    `look at @${after}`,
    { start: 8, query: '' },
    9,
    name,
    rows
  ).text;
// The file a row of the list is: a name of the conversation's folder, which nothing
// expands (a path from the root is itself).
const rowFile = name => (name.startsWith('/') ? fileAt(name) : fileIn(name));

test(`${COUNT} random names through the "@" list: this one file and nothing else, or nothing is written`, () => {
  let written = 0;
  const whys = new Map();
  for (const name of texts(COUNT, 14)) {
    // (One of the session's agents' rows: the list has no file's row of that very name,
    // test/pane13-agent.test.mjs.)
    if (AGENT_ROWS.includes(name)) continue;
    const why = input.unnamed(name);
    whys.set(why, (whys.get(why) ?? 0) + 1);
    for (const after of ['', ' and more', '\nnext line']) {
      const text = picked(name, after);
      if (why) {
        assert.equal(text, `look at @${after}`, 'the box stays as it was');
        continue;
      }
      assert.deepEqual(
        reads(text, KNOWN),
        { ...NONE, files: [rowFile(name)] },
        `${JSON.stringify(name)} was written ${JSON.stringify(text)}`
      );
    }
    written += why ? 0 : 1;
  }
  assert.ok(
    written > COUNT / 5 && written < COUNT,
    `${written} of ${COUNT} can be written`
  );
  // Every reason comes up, so each rule is tried.
  for (const why of [
    'a " in its name',
    'a "#" in its name',
    'a blank at an end of its name',
    'a blank and an "@" in its name',
    'a name that ends in " (agent)"',
    'an "@agent-" after 。、？ or ！ in its name',
    'an "@[" in its name',
    'a word that begins with "/" in its name',
  ])
    assert.ok(whys.get(why) >= 5, `${why}: ${whys.get(why) ?? 0} of ${COUNT}`);
});

// -- one of the session's agents ---------------------------------------------------------------

// Names an agent could have: those Claude Code's scan takes whole, and others.
const AGENT_ALPHABET = [
  ...'abxAB19_-.:@',
  'agent-',
  'plug:',
  ' ',
  '+',
  '/',
  '#',
  '"',
  'é',
  '。',
  '(',
  '~',
];

test(`${COUNT} random agent names: a row of the "@" list names this one agent, or there is no row`, () => {
  let written = 0;
  for (const name of texts(COUNT, 15, 6, AGENT_ALPHABET)) {
    const named = input.agentMention(name);
    if (named === null) continue;
    written += 1;
    const row = `agent-${name}`;
    assert.equal(named, `@${row}`);
    for (const after of ['', ' and more']) {
      const text = picked(row, after, [row]);
      const read = reads(text, {
        ...KNOWN,
        agents: [name, ...KNOWN.agents],
        servers: ['srv'],
      });
      assert.deepEqual(read.agents, [name], JSON.stringify(text));
      assert.deepEqual(read.resources, [], JSON.stringify(text));
      assert.deepEqual(read.skills, [], JSON.stringify(text));
      // (Claude Code's own form for an agent, "@agent-name", is also a word of its scan
      // for files: a file of the conversation's folder with the row's very name, up to
      // its last letter, digit or "_", is read beside it. No other file is.)
      assert.deepEqual(
        read.files,
        [fileIn(row.replace(/[^0-9A-Za-z_]+$/, ''))],
        JSON.stringify(text)
      );
    }
  }
  assert.ok(
    written > COUNT / 20 && written < COUNT,
    `${written} of ${COUNT} have a row`
  );
});

// -- a file attached through the daemon --------------------------------------------------------

// The daemon's side, in one process: `Daemon.user_frame` itself (its `self` is nothing
// but what it reads and tells), as test/mention11-names.test.mjs drives it.
const DRIVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
import test_bridge as tb
bridge = tb.bridge
ask = json.load(sys.stdin)

class Quiet:
    session_id = None

    def __init__(self):
        self.told = []

    def note(self, kind, **more):
        self.told.append(more.get("text"))

def frame(text, files):
    d = Quiet()
    made = bridge.Daemon.user_frame(d, {"text": text, "files": files})
    return {"text": made["message"]["content"][-1]["text"], "told": d.told}

print(json.dumps({
    "frames": [frame(text, files) for text, files in ask["frames"]],
    "unnamed": [bridge.unnamed(name) for name in ask["names"]],
    "mention": [bridge.mention(name) for name in ask["names"]],
}))
`;
const daemon = ask =>
  JSON.parse(
    execFileSync(
      'python3',
      ['-c', DRIVER, new URL('.', import.meta.url).pathname],
      {
        input: JSON.stringify(ask),
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        stdio: ['pipe', 'pipe', 'ignore'],
      }
    )
  );

test(`${COUNT} random paths through the daemon's message: these files and nothing else, and the pane's rule says the same of each`, () => {
  const all = texts(COUNT, 16);
  const alone = all.map(name => ['look', [name]]);
  const three = [];
  for (let n = 0; n + 2 < all.length; n += 3)
    three.push(['', all.slice(n, n + 3)]);
  const far = daemon({ frames: [...alone, ...three], names: all });
  // By the daemon's own word for each name: what it does not refuse is read as itself.
  const refused = new Map(all.map((name, n) => [name, far.unnamed[n]]));
  let written = 0;
  [...alone, ...three].forEach(([, files], n) => {
    const whole = files.filter(name => !refused.get(name));
    written += whole.length;
    // (A path of the daemon's is as Claude Code reads it: "~/…" is a file of home.)
    const expected = [...new Set(whole.map(fileAt))];
    const read = reads(far.frames[n].text, KNOWN);
    assert.deepEqual(
      { ...read, files: [...read.files].sort() },
      { ...NONE, files: expected.sort() },
      `${JSON.stringify(files)} went as ${JSON.stringify(far.frames[n].text)}`
    );
    assert.equal(far.frames[n].told.length, files.length - whole.length);
  });
  assert.ok(written > COUNT / 5 && written < COUNT, `${written} can be written`);
  // The two rules are one: the same verdict and the same writing for every name. (But
  // for "~": a name of the "@" list is the conversation's folder's own, so the pane
  // writes a folder named "~" from there.)
  assert.deepEqual(far.unnamed, all.map(input.unnamed));
  const home = name => name === '~' || name.startsWith('~/');
  assert.deepEqual(
    far.mention,
    all.map(name =>
      home(name) ? (input.mention(name)?.replace('./~', '~') ?? null) : input.mention(name)
    )
  );
});

// -- a quote -----------------------------------------------------------------------------------

test(`${COUNT} random texts quoted: nothing at all is read`, () => {
  let changed = 0;
  const next = seeded(17);
  for (const text of texts(COUNT, 17, 14)) {
    const block = quote.toBlockquote(text, KNOWN.commands);
    assert.deepEqual(
      reads(block, KNOWN),
      NONE,
      `${JSON.stringify(text)} was quoted as ${JSON.stringify(block)}`
    );
    if (!nothing(reads(text, KNOWN))) changed += 1;
    // Into a draft of the person's own, at any place in it.
    const draft = ['', 'see this:', 'one\n\ntwo', 'why? '][
      Math.floor(next() * 4)
    ];
    const into = quote.quotedInto(
      draft,
      Math.floor(next() * (draft.length + 1)),
      text,
      KNOWN.commands
    );
    if (into)
      assert.deepEqual(
        reads(into.text, KNOWN),
        NONE,
        `${JSON.stringify(text)} went into ${JSON.stringify(draft)} as ${JSON.stringify(into.text)}`
      );
  }
  // (Most of these texts would have been read as something, quoted as they stand.)
  assert.ok(changed > COUNT / 3, `${changed} of ${COUNT} name something`);
});

// The session's commands and skills as the store keeps them: by a command's name and its
// other names, by the skills and by the names Claude Code lists at its start.
function knows(v) {
  v.session.state.commands = [
    { name: 'deploy', description: '' },
    { name: 'ship', description: '', aliases: ['plug:ship'] },
  ];
  v.session.state.session.skills = ['my skill'];
  v.session.state.session.slashNames = ['a'];
  v.session.state.session.agents = KNOWN.agents;
}

test('500 random texts quoted into the real box: nothing at all is read', async t => {
  farSide({});
  const { v, cx } = await realPane();
  t.after(() => v.session.close());
  knows(v);
  for (const text of texts(500, 18, 14)) {
    v.composer.setText('', cx);
    if (!quote.quoteText(v, text, cx)) continue;
    assert.deepEqual(
      reads(v.composer.text(), KNOWN),
      NONE,
      `${JSON.stringify(text)} is in the box as ${JSON.stringify(v.composer.text())}`
    );
  }
});

// -- a suggested prompt ------------------------------------------------------------------------

test(`${COUNT} random suggested prompts: one that is offered has nothing read from it`, async t => {
  farSide({});
  const { v } = await realPane();
  t.after(() => v.session.close());
  knows(v);
  let offered = 0;
  // (Shorter texts, and a plain alphabet beside the whole one: an offered one must come up.)
  const plain = [
    ...'ab ._-19/@:',
    ' /deploy ',
    '/deploy',
    'srv:',
    ' /my skill ',
  ];
  for (const text of [
    ...texts(COUNT / 2, 19, 5),
    ...texts(COUNT / 2, 20, 6, plain),
  ]) {
    v.session.state.suggestion = text;
    const got = v.composer.suggestion;
    if (got === null) continue;
    offered += 1;
    assert.equal(got, text);
    assert.deepEqual(reads(got, KNOWN), NONE, JSON.stringify(text));
    assert.doesNotMatch(got, /^\s*[/!]/, 'no command and no shell line');
  }
  assert.ok(
    offered > COUNT / 20 && offered < COUNT,
    `${offered} of ${COUNT} are offered`
  );
});

test('the stand-in folders of the oracle are no folder a random name could be', () => {
  assert.ok(!ALPHABET.join('').includes(CWD.slice(1)));
});
