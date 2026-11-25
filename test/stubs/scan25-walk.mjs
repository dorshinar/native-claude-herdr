// The walk of pass 25's protocol lens, in the repo (test/scan25-walk.test.mjs): every
// name and other name that Claude Code 2.1.331's own program defines (115 and 26), typed
// in a real pane behind "/" with Enter, against where a person expects it to go.
//
// What is real here: the program's commands are builtins.py's answer for the real
// 2.1.331 (golden/scan-2.1.331.json; test_scan25.py holds the file to the program);
// what the running Claude Code said is a recorded start of a headless 2.1.331
// (golden/ship-2.1.331.jsonl: `init`, `commands_changed`); Enter is the box's own.
// What stands in: the app and the daemon (stubs/term24.mjs), and the pane's own
// commands are noted, not run (`runLocal`).
//
// THE ORACLE knows only what a person expects, none of it from the code under test but
// the pane's own table of its commands:
//   P  a name of the pane's own table: the pane runs it;
//   L  a name the running Claude Code SAID it has (its start's names, its skills, its
//      list with their other names), and another name of a command it said by name:
//      sent to it, and never opened in a terminal (that ends the Claude Code here);
//   T  a name the program defines that neither has: a terminal, with the conversation
//      ended here first; unless
//   R  the program offers that command only to logins this conversation has none of
//      (OFFERED: the thirteen the lens read in 2.1.331's text): refused, nothing ends,
//      nothing opens, nothing is sent;
//   N  anything else: to Claude Code as typed.
// And of every Enter: exactly ONE of the four happened. Of the list: every name is a
// row or another name of a row (none is lost), and Enter on a picked row does what the
// row says (a row that says "terminal" opens one or is refused for the login; any
// other row of Claude Code's goes to it; the pane's is the pane's); a row picked for a
// name is that name's row, and with no row picked Enter does what the name says.
// `early`: he typed "/" before Claude Code had said a line (the list was asked for
// with nothing of Claude Code's known): what it says afterwards reaches the rows all
// the same. (Every pane had all of Claude Code's lines before its first key: rows made
// once and never again lived the walk, 25T7.)
import './register-tree.mjs';

import { readFileSync } from 'node:fs';

import { logged } from './pane.mjs';
import { terminalPane } from './term24.mjs';

const { commandNamed } = await import('../../mod/commands.js');

const golden = name =>
  readFileSync(new URL(`../golden/${name}`, import.meta.url), 'utf8');
export const REAL = JSON.parse(golden('scan-2.1.331.json'));
const RECORDED = golden('ship-2.1.331.jsonl')
  .split('\n')
  .filter(Boolean)
  .map(line => JSON.parse(line));
const INIT = RECORDED.find(d => d.subtype === 'init');
const CHANGED = RECORDED.find(d => d.subtype === 'commands_changed');

// Every name typed: the 115 names, then the 26 other names (one of them, "routines",
// is a command's name too).
export const NAMES = REAL.commands.map(c => c.name);
export const OTHER_NAMES = REAL.commands.flatMap(c => c.aliases);
export const TYPED = [...new Set([...NAMES, ...OTHER_NAMES])];

// The logins 2.1.331 offers a command to, where it names any (the lens read them in
// the program's text: /tmp/mc-p25-q/table.tsv, `av=`). Written out: not the scan's word.
export const OFFERED = {
  access: ['claude-ai'],
  'autofix-pr': ['claude-ai', 'console-profile'],
  chrome: ['claude-ai'],
  desktop: ['claude-ai'],
  'install-github-app': ['claude-ai', 'console'],
  'install-slack-app': ['claude-ai'],
  'remote-env': ['claude-ai', 'console-profile'],
  teleport: ['claude-ai', 'console-profile'],
  ultraplan: ['claude-ai'],
  upgrade: ['claude-ai'],
  'use-case': ['claude-ai'],
  voice: ['claude-ai'],
  'web-setup': ['claude-ai'],
};

// The login as 2.1.331 says it at its start, and which of the program's three words
// it has (2.1.331's own rule, `Boe`). `has: null`: Claude Code never said the login;
// the pane then opens no terminal for a command that is for claude.ai alone.
export const ACCOUNTS = {
  'claude.ai': {
    said: { apiProvider: 'firstParty', subscriptionType: 'Claude Max' },
    has: ['claude-ai'],
  },
  vertex: { said: { apiProvider: 'vertex' }, has: [] },
  key: {
    said: {
      apiProvider: 'firstParty',
      tokenSource: 'none',
      apiKeySource: 'ANTHROPIC_API_KEY',
    },
    has: ['console'],
  },
  profile: {
    said: { apiProvider: 'firstParty' },
    has: ['console', 'console-profile'],
  },
  unsaid: { said: null, has: null },
};

// What the running Claude Code has said so far. 'start': its `init` and its list;
// 'init': the `init` alone (the list comes a moment later: no other names yet).
export const STARTS = {
  start: {
    lines: [INIT, CHANGED],
    said: new Set([
      ...INIT.slash_commands,
      ...INIT.skills,
      ...CHANGED.commands.flatMap(c => [c.name, ...(c.aliases ?? [])]),
    ]),
  },
  init: {
    lines: [INIT],
    said: new Set([...INIT.slash_commands, ...INIT.skills]),
  },
};

// The command of the program a name is: by its own name first, else as another name.
const commandOf = name =>
  REAL.commands.find(c => c.name === name) ??
  REAL.commands.find(c => c.aliases.includes(name)) ??
  null;

function offeredTo(command, account) {
  const needs = OFFERED[command.name];
  if (!needs) return true;
  if (account.has === null) return !needs.every(word => word === 'claude-ai');
  return needs.some(word => account.has.includes(word));
}

// Where a person expects "/name" to go: 'pane' | 'claude' | 'terminal' | 'refused'.
export function expected(name, start, account) {
  if (commandNamed(name)) return 'pane';
  if (start.said.has(name)) return 'claude';
  const command = commandOf(name);
  if (!command) return 'claude';
  if (command.name !== name && start.said.has(command.name)) return 'claude';
  return offeredTo(command, account) ? 'terminal' : 'refused';
}

// What a picked row of the "/" list says Enter will do.
function rowSays(row, account) {
  if (row.source === 'pane') return 'pane';
  // ("terminal?", 26Q1: a command the program gates by a function the reading
  // cannot evaluate. The mark promises less; Enter opens a terminal all the same.)
  if (row.source !== 'terminal' && row.source !== 'terminal?') return 'claude';
  const command = commandOf(row.name);
  return command && !offeredTo(command, account) ? 'refused' : 'terminal';
}

const REFUSAL = /^\/\S+ needs (a|another) .*login/;

// One walk: every name of `names`, Enter pressed on each `way` ('closed': the list
// closed with Esc, the line as typed; 'open': Enter on the list's pick), in a pane
// whose Claude Code said `start` and whose login is `account`. `plant(m)`: a fault put
// into a pane before it is used. Answers the flags, a sentence each; none: clean.
export async function walk(
  t,
  { names = TYPED, way, start, account, plant = null, early = false }
) {
  const world = STARTS[start];
  const login = ACCOUNTS[account];
  const flags = [];
  const routes = new Map();
  let m = null;
  let ran = [];
  async function pane() {
    m = await terminalPane(t, { known: REAL });
    if (early) {
      m.type('/');
      m.c.menu();
      m.put('');
    }
    for (const d of world.lines) logged(m.v, m.cx, 'c', d);
    m.v.session.state.session.account = login.said;
    plant?.(m);
    ran = [];
    const noted = ran;
    // (The pane's own commands are noted, not run: /exit would end the pane.)
    m.v.runLocal = async name => void noted.push(name);
  }
  for (const name of names) {
    if (!m) await pane();
    const before = {
      ran: ran.length,
      asked: m.asked().length,
      app: m.app.length,
    };
    m.v.error = null;
    m.c.error = null;
    m.type(`/${name}`);
    const listed = m.c.menu();
    const row =
      listed?.kind === 'slash' && listed.pick >= 0
        ? listed.items[listed.pick]
        : null;
    if (way === 'closed' && listed) m.c.escape(m.cx);
    await m.enter();
    await m.over();
    // (Enter on a row that takes arguments first writes its name out for them.)
    if (
      way === 'open' &&
      ran.length === before.ran &&
      m.asked().length === before.asked &&
      /^\/\S+ $/.test(m.c.text())
    ) {
      await m.enter();
      await m.over();
    }
    const asked = m.asked().slice(before.asked);
    const line = m.line();
    const did = {
      pane: ran.length > before.ran,
      claude: asked.some(a => a.startsWith('user')),
      terminal:
        m.app.slice(before.app).some(call => call[0] === 'terminal.open') ||
        asked.includes('stop'),
      refused: typeof line === 'string' && REFUSAL.test(line),
    };
    const happened = Object.keys(did).filter(key => did[key]);
    const where = `/${name} (${way}, ${start}, ${account})`;
    if (happened.length !== 1)
      flags.push(
        `ONE: ${where}: ${happened.length ? happened.join(' and ') : 'nothing'} happened${line ? ` ("${line}")` : ''}; the box: "${m.c.text()}"`
      );
    const went = happened.join('+') || 'nothing';
    routes.set(name, went);
    // A terminal opened means the conversation ended here: both or neither.
    if (
      did.terminal &&
      !(
        asked.includes('stop') &&
        m.app.slice(before.app).some(call => call[0] === 'terminal.open')
      )
    )
      flags.push(
        `T: ${where}: a terminal without the conversation's end here, or the end without a terminal (${asked.join(', ')})`
      );
    // What went to Claude Code is the line: as typed, or the picked row's whole name.
    const line_ = `user /${way === 'open' && row ? row.name : name}`;
    if (did.claude && !(asked.length === 1 && asked[0] === line_))
      flags.push(
        `SENT: ${where}: Claude Code was sent ${JSON.stringify(asked)}, the line is "${line_.slice(5)}"`
      );
    const want = expected(name, world, login);
    if (way === 'closed' && went !== want)
      flags.push(
        `${letter(want)}: ${where} went to ${went}, a person expects ${want}`
      );
    if (way === 'open') {
      // The list and Enter: what the picked row says; with no row picked, as typed.
      const says = row ? rowSays(row, login) : want;
      if (went !== says)
        flags.push(
          `LIST: ${where}: ${row ? `the picked row /${row.name} (${row.source ?? 'claude'}) says ${says}` : `no row is picked, a person expects ${says}`}, Enter went to ${went}`
        );
      // …and the row picked for a name is that name's row.
      if (row && row.name !== name && !(row.aliases ?? []).includes(name))
        flags.push(`PICK: ${where}: the picked row is /${row.name}`);
    }
    // No name is lost: it is a row of the list, or another name of one. (Before
    // Claude Code's own list came its names are no rows yet: only the others.)
    const rows = m.c.commands();
    const has = rows.some(
      r => r.name === name || (r.aliases ?? []).includes(name)
    );
    if (!has && (start === 'start' || want !== 'claude'))
      flags.push(`LOST: ${where}: no row of the list has that name`);
    // …and no name is a row twice (a command the running Claude Code listed, listed
    // once more as the terminal's).
    const its = rows.filter(
      r => r.name === name || (r.aliases ?? []).includes(name)
    );
    if (its.length > 1)
      flags.push(
        `TWICE: ${where}: ${its.length} rows of the list have that name (${its.map(r => `/${r.name}, ${r.source ?? 'claude'}`).join('; ')})`
      );
    // L, whichever way Enter was pressed: what the running Claude Code said it has
    // is never opened in a terminal.
    if (did.terminal && world.said.has(name))
      flags.push(
        `L: ${where}: a name the running Claude Code said it has opened a terminal`
      );
    // A pane that sent something, ended, or says a line is not used again.
    if (!(did.pane && happened.length === 1 && !m.c.text() && !line)) m = null;
  }
  return { flags: [...new Set(flags)], routes };
}

const letter = want =>
  ({ pane: 'P', claude: 'L/N', terminal: 'T', refused: 'R' })[want];

// Faults a person would notice, each put into a pane's own knowledge of the program's
// commands (builtins.js `Builtins`, the pane's one object of it) before the pane is
// used: the walk has to find every one within the runs the suite makes.
export const PLANTS = {
  // The reading says nothing of who a command is offered to (the helper of before
  // 25Q2): on Vertex "/access" ends Claude Code here for a terminal that lacks it.
  'the reading names no login': m => {
    m.of.commands = m.of.commands.map(c => ({ ...c, availability: null }));
  },
  // A command whose name the pane has is dropped with its other names (before 25Q3):
  // "/update" has no row and goes to a Claude Code that knows no such command.
  "the pane's name takes the command's other names with it": m => {
    const made = Object.getPrototypeOf(m.of).rows;
    m.of.rows = function (state) {
      const all = made.call(this, state);
      const own = new Set(this.commands.map(c => c.name));
      const rows = all.filter(row => own.has(row.name));
      if (rows.length !== all.length)
        this.kept = {
          ...this.kept,
          rows,
          byName: new Map(
            rows.flatMap(row =>
              [row.name, ...row.aliases].map(name => [name, row])
            )
          ),
        };
      return this.kept.rows;
    };
  },
  // The list shows the rows, and Enter knows none of them: "/theme" goes to the
  // headless Claude Code under a row that says "terminal".
  'Enter knows no row of the list': m => {
    m.of.named = () => null;
  },
  // Whose name it is is not asked: another name of a command the running Claude Code
  // said by its name ("/checkup" of its /doctor) ends it here for a terminal.
  'another name of a command Claude Code runs opens a terminal': m => {
    m.of.named = name =>
      m.of.commands.find(c => c.name === name || c.aliases.includes(name)) ??
      null;
  },
  // Every command is refused for the login, whoever it is offered to: a refusal for
  // "/theme", which every login has.
  'every command is refused for the login': m => {
    m.of.commands = m.of.commands.map(c => ({
      ...c,
      availability: ['claude-ai'],
    }));
  },
  // The list picks its best row whatever the word typed is (before 25Q5): "/doctor"
  // before Claude Code's list came is the program's /skill-doctor, in a terminal.
  'the list picks its best row for the whole name of another command': m => {
    m.c.namesOther = () => false;
  },
  // The rows of the program's commands are made once and never again: what Claude
  // Code said after his first "/" never reaches them, and its own commands still say
  // "terminal".
  'the rows are made once, never again': m => {
    const made = Object.getPrototypeOf(m.of).rows;
    m.of.rows = function (state) {
      return this.kept ? this.kept.rows : made.call(this, state);
    };
  },
};
