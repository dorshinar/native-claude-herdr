// The pure half of a native pane's part as an agent in Herdr (agent.js is the other half).
//
// Herdr's agent is a terminal: one whose program reports its state (OSC 7501) and that has
// a pane in a tab. A mod pane can be neither. So each native pane keeps a small terminal
// that stands for it: a shell script that says what the pane tells it to say, with a block
// of its own in the pane's tab that takes no room on screen. This file knows the script,
// the lines it understands, and how such a block sits in a machine's layout document.

import { unhidden } from './format.js';

export const LABEL = 'my-claude.agent'; // on the stand-in's terminal: its native pane's id
export const MADE = 'my-claude.make'; // on it too: the make of the script it runs (MAKE)
export const APP = 'claude-code'; // what the daemon's own terminal reports too

// The app puts "<machine>/" before every id and terminal address of another machine
// ("far/tb0fab…", "far/pe5fa…", "far/t3"); that machine's own document, labels and `hc`
// there have them bare ("tb0fab…", "t3"). This machine's are bare everywhere.
export const bare = id =>
  String(id ?? '').slice(String(id ?? '').lastIndexOf('/') + 1);
export const machineOf = id => {
  const text = String(id ?? '');
  const cut = text.lastIndexOf('/');
  return cut < 0 ? null : text.slice(0, cut);
};
export const named = (machine, id) =>
  `${machine ? `${machine}/` : ''}${bare(id)}`;
// A pane's id as the app makes them. The stand-in's fifo is named after its pane, so
// nothing else is ever taken for one.
export const isPaneId = id => /^p[0-9a-f]{32}$/.test(String(id ?? ''));

// The stand-in's program (POSIX sh). $1 is its name (the native pane's id); the arguments
// after it are its first lines. It then reads lines from a fifo for as long as it lives:
//   s <record>   reported as its state (OSC 7501)
//   t <title>    its terminal's title, which agent lists show
//   d <folder>   where it is: a space is named after its first terminal's folder
// It ends when the fifo is taken away, and the fifo goes with it when it ends.
// Its terminal is a real one, and keys reach it (a jump to the agent lands there for a
// moment; `hc interrupt` presses Ctrl+C, the byte): there they are no signals and no flow
// control, so Ctrl+C does not end it and Ctrl+S does not stop its output, and it with it.
// INT, QUIT and TSTP sent by hand do not end it either: only the terminal's own end does
// (`hc kill`, seen on 0.1.16: HUP to every process of the terminal, TERM half a second
// later, KILL after a second).
// HUP and TERM are left to end the script as they end any program: at once, wherever it
// stands. (It used to catch them, to take its fifo away. A shell takes a caught signal
// only between two commands: one that came just as the script went to open its fifo
// was not taken until the fifo had a writer, and the stand-in lived on: 5 of 600 under
// bash, each signalled the moment its fifo was there.) So the tidying up is a second
// process's, which those two signals do not end. It makes the fifo and the number beside
// it (the number first: whoever finds the fifo can ask whether its reader lives, see
// FEED), waits for the script's end, whatever ended it, and takes both away. It knows
// that end by a pipe the script holds open and never writes to: a fifo of its own
// ("<name>.end"), opened by the script at both ends before anything else is made, and
// its name taken away a moment later. A script ended in that moment leaves that name
// behind and nothing else: nobody opens it, and a stand-in that starts a day later or
// more removes it (as do the next lines told to any stand-in there, once it is a minute
// old: FEED).
// The script itself stays its terminal's first process: Herdr reads a terminal's folder
// from that one (so `d` is its own `cd`), and FEED asks after its number.
export const SCRIPT = [
  'stty -isig -ixon 2>/dev/null',
  'f="${XDG_STATE_HOME:-$HOME/.local/state}/my-claude/agents/$1"; shift',
  'say() {',
  '  case $1 in',
  "    's '*) printf '\\033]7501;%s\\033\\\\' \"${1#s }\" ;;",
  "    't '*) printf '\\033]2;%s\\033\\\\' \"${1#t }\" ;;",
  '    \'d \'*) cd "${1#d }" 2>/dev/null ;;',
  '  esac',
  '  return 0',
  '}',
  "trap '' INT QUIT TSTP",
  'mkdir -p "${f%/*}" && rm -f "$f.end" && mkfifo -m 600 "$f.end" && exec 3<> "$f.end" 4< "$f.end" || exit 1',
  '( trap \'\' HUP TERM; rm -f "$f" "$f.end" && echo $$ > "$f.pid" && mkfifo -m 600 "$f"; made=$?',
  '  { exec 3>&- < /dev/null > /dev/null 2>&1',
  '    find "${f%/*}" -name \'*.end\' -type p -mtime +0 -exec rm -f {} +',
  '    read gone <&4; rm -f "$f" "$f.pid"; } & exit $made ) || exit 1',
  "echo 'This terminal stands for a native Claude pane (my-claude) in Herdr. It reports'",
  "echo 'the state of that pane, so that agent lists and keys find it. Nothing runs here.'",
  'for line do say "$line"; done',
  'while [ -p "$f" ]; do',
  '  while IFS= read -r line; do say "$line"; done < "$f" || exit 1',
  'done',
].join('\n');

// The script's make: a number on the stand-in's terminal (MADE), raised by one, by hand,
// whenever the script above changes (a test holds the script's text against the number,
// so that it cannot be forgotten). A stand-in lives as long as its terminal, across
// installs and starts of the app, and runs the script it was started with: one of an
// older make is ended and made anew by its pane (agent.js, `outdated`). A number, and not
// a mark of the text: only what is older is replaced, so two builds that look after one
// pane (two apps on one machine's panes, the copies around an install) never replace
// each other's in turn. A stand-in with no such label is of before there were makes: 0.
// (2: HUP and TERM are no longer caught, and a second process tidies up.)
export const MAKE = 2;

// Tells a stand-in its lines ($1 its name, the rest the lines). Says nothing to a fifo
// that is not there: a plain file in its place would be read by nobody.
// A stand-in that was ended outright (its machine went down under it) leaves its fifo
// behind, and a write to it waits for a reader that never comes. So where the number
// beside the fifo names no process that lives, the write gets one second: taken within
// it, the stand-in lives after all (the number is not the last word: a machine may hide
// its processes from this shell), else it is gone, which is answered like a fifo that
// is not there (3). A stand-in of an earlier build wrote no number: fed as before.
// A stand-in that ends between the look for its fifo and the write takes the fifo away:
// the shell then makes a plain file of that name for the lines, which nobody reads. That
// file is taken away again, and the answer is 3.
// Before all that, whatever stand-in the lines are for: the names that stand-ins ended
// in their first moments left behind (see SCRIPT: "<name>.end", a fifo nobody opens) go
// once they are a minute old. A pane that closed with such a stand-in has no other that
// starts under its name, and the next stand-in to start there is a day away or more.
// (One that starts has that name for a few milliseconds: a minute is none of those.)
// The write's second is a `sleep` of the feed's own, which the writer ends as soon as
// its lines were taken: the feed waits for the `sleep`, then for the writer, and
// nothing of it outlives its answer. (A `sleep` inside a second shell lived on for the
// rest of its second.) No signal is caught for this and nothing waits on a shell that
// catches one: every wait here is for a process that ends by itself within the second,
// or was just ended. Tried under bash as `sh`, dash and busybox.
// Two feeds for one stand-in at once (the pane's own, and one spoken for it by another
// pane): the stand-in reads its fifo to the end and opens it anew, and a writer that
// opened it in that moment writes to nobody. The shell died of PIPE there, its lines
// unsaid (5 of 300 pairs under dash, 13 under bash as `sh`). So PIPE is ignored (no
// trap that runs anything: nothing here waits on a signal), the write fails instead,
// and is tried again, three times at most and only while the fifo is there: opening it
// waits until the stand-in has opened it anew. (A write that lands in that moment just
// before the stand-in closes is taken by nobody and answers 0: 1 or 2 of 400 under
// dash. Only the stand-in's own script could close that, by keeping its fifo open,
// which is another make.)
export const FEED = [
  'f="${XDG_STATE_HOME:-$HOME/.local/state}/my-claude/agents/$1"; shift',
  'find "${f%/*}" -name \'*.end\' -type p -mmin +1 -exec rm -f {} + 2>/dev/null',
  '[ -p "$f" ] || exit 3',
  "trap '' PIPE",
  'p=$(cat "$f.pid" 2>/dev/null) || p=',
  'if [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null; then',
  '  sleep 1 > /dev/null 2>&1 & s=$!',
  '  ( printf \'%s\\n\' "$@" > "$f"; r=$?; kill "$s" 2>/dev/null; exit "$r" ) & w=$!',
  '  wait "$s" 2>/dev/null && kill "$w" 2>/dev/null',
  '  wait "$w" 2>/dev/null || exit 3',
  'else',
  '  n=0',
  '  until printf \'%s\\n\' "$@" > "$f"; do',
  '    n=$((n + 1)); [ "$n" -lt 4 ] && [ -p "$f" ] || exit 1',
  '  done',
  'fi',
  '[ -p "$f" ] && exit 0',
  '[ -f "$f" ] && rm -f "$f"',
  'exit 3',
].join('\n');

// A text cut to `max` characters (UTF-16 units, as a text's length counts them), never
// between the two halves of one character: half a character is no text, and whoever
// reads the line (a shell, the app's list) is given a lone surrogate.
const cutWhole = (text, max) => {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max);
};
const plainLine = (text, max) =>
  cutWhole(
    String(text ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ')
      .trim(),
    max
  );
// A folder as the stand-in is told it, or null. The stand-in's `cd` takes the line's
// text as the folder's name (the script quotes it, and the feed writes each line as it
// is), so the name is told to the character: folded like a title (two blanks, a
// no-break space, U+3000, a tab, a blank at its end: one space each, or none) it
// named a folder that is not there, the `cd` failed with nothing said, and Herdr went
// on showing the folder before. What cannot be told whole is not told: a name with a
// line break in it (a line ends there, and the rest would be read as a line of its
// own), one over a thousand characters (cut, it names another folder), one that is
// no path from the root, or no text at all.
const FOLDER_MOST = 1000;
const folderLine = cwd =>
  typeof cwd === 'string' &&
  cwd.startsWith('/') &&
  cwd.length <= FOLDER_MOST &&
  // eslint-disable-next-line no-control-regex
  !/[\n\u0000]/.test(cwd)
    ? cwd
    : null;

// What a stand-in is told about its pane. `status` is the pane's own word (Herdr's four);
// "done" is said as "idle": Herdr itself knows whether the person saw a turn end.
// A conversation without a title is titled as its program: a mod that lists terminals by
// title then reads "Claude Code", not the bare address Herdr gives an untitled terminal.
export const stateOf = status =>
  status === 'working' || status === 'blocked' ? status : 'idle';
// A stand-in that lives and was found saying `status`, by one that told it nothing: true
// unless it says that it is at rest. A state nobody said is none of rest: the core's
// own answer for a terminal (`hc get`) has no word for what the terminal reports, and
// the app's list has none until the terminal first reported.
export const mayBeBusy = status =>
  status === undefined || status === null || stateOf(status) !== 'idle';

export function linesFor({ status, kind, title, cwd }) {
  const state = stateOf(status);
  const lines = [
    `s state=${state}:app=${APP}${state === 'blocked' && kind ? `:kind=${kind}` : ''}`,
    // (The title is a model's words over what the conversation holds: a character
    // that turns the ones after it around is written out, here as in the pane's head:
    // the app's list of agents shows this line.)
    `t ${unhidden(plainLine(title, 80)) || 'Claude Code'}`,
  ];
  const folder = folderLine(cwd);
  if (folder) lines.push(`d ${folder}`);
  return lines;
}

function* blocksOf(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'block') yield node;
  for (const child of Array.isArray(node.children) ? node.children : [])
    yield* blocksOf(child);
}

function* tabsOf(doc) {
  for (const space of Array.isArray(doc?.spaces) ? doc.spaces : [])
    for (const tab of Array.isArray(space?.tabs) ? space.tabs : [])
      yield { space, tab };
}

// Every pane of the mod in a machine's document, in the document's order: { space, tab,
// pane, props } (ids as that machine has them, and the props the pane was opened
// with). The one walk for whoever asks after the mod's panes: one by its id (`paneAt`),
// those a copy can be (agentabsent.js `ownPanes`), those to replace (newpane.js `taken`).
export function* modPanes(doc, mod) {
  for (const at of tabsOf(doc))
    for (const block of blocksOf(at.tab.root))
      if (block.content?.mod === mod)
        yield {
          space: at.space.id,
          tab: at.tab.id,
          pane: block.id,
          props: block.content.props ?? {},
        };
}

// Every block of a tab in a machine's document, a terminal's or a mod's, in the
// document's order: their ids (newpane.js: which pane a key's pane was split off).
export function blocksIn(doc, tab) {
  const at = [...tabsOf(doc)].find(a => a.tab?.id === bare(tab));
  return [...blocksOf(at?.tab.root)].map(block => block.id ?? null);
}

// A pane of the mod by its id: { space, tab, pane, props }; null when no such pane is
// in the document.
export function paneAt(doc, mod, pane) {
  for (const at of modPanes(doc, mod)) if (at.pane === bare(pane)) return at;
  return null;
}

// The block that shows a terminal, with its tab: { tab, block }, or null.
export function placeOf(doc, terminal) {
  for (const at of tabsOf(doc))
    for (const block of blocksOf(at.tab.root))
      if (block.content?.terminal === terminal)
        return { tab: at.tab.id, block };
  return null;
}

// The terminals that have a block in a tab, as that machine names them.
export function terminalsOf(doc, tab) {
  const found = [];
  for (const at of tabsOf(doc)) {
    if (at.tab.id !== bare(tab)) continue;
    for (const block of blocksOf(at.tab.root))
      if (block.content?.terminal) found.push(block.content.terminal);
  }
  return found;
}

// A tab's tree as Herdr 0.1.2x writes it, and nothing else: rows and columns of blocks,
// each block showing one terminal or one mod, sizes in px or weight. The app reads a
// machine's whole document or none of it: one node it cannot read (seen: a wrong `type`,
// a block without `content`, a size that is neither) and that machine's spaces can no
// longer be changed, until the document is put right. So a tree with anything this does
// not know is never written to.
const sized = size =>
  size === undefined ||
  (Boolean(size) &&
    typeof size === 'object' &&
    (typeof size.px === 'number' || typeof size.weight === 'number'));

function knownNode(node, depth = 0) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
  if (typeof node.id !== 'string' || !sized(node.size) || depth > 32)
    return false;
  if (node.type === 'block') {
    const content = node.content;
    if (!content || typeof content !== 'object') return false;
    return (
      (typeof content.terminal === 'string') !==
      (typeof content.mod === 'string')
    );
  }
  if (node.type !== 'row' && node.type !== 'column') return false;
  // (A split with nothing in it is no make this knows: tools/standin-clean.py does not
  // write one either.)
  return (
    Array.isArray(node.children) &&
    node.children.length > 0 &&
    node.children.every(c => knownNode(c, depth + 1))
  );
}

const knownTab = tab =>
  typeof tab.id === 'string' &&
  tab.root?.type === 'row' &&
  tab.root.id === tab.id &&
  Array.isArray(tab.root.children) &&
  tab.root.children.length > 0 &&
  knownNode(tab.root);

const knownDoc = doc =>
  Boolean(doc) &&
  typeof doc === 'object' &&
  Array.isArray(doc.spaces) &&
  doc.spaces.every(s => s && typeof s === 'object' && Array.isArray(s.tabs));

// The tab of that id, where a block may be written into it: a document and a tab of the
// known make, and one tab of that id. Else null.
function writableTab(doc, tab) {
  if (!knownDoc(doc)) return null;
  const tabs = [...tabsOf(doc)].filter(at => at.tab?.id === bare(tab));
  return tabs.length === 1 && knownTab(tabs[0].tab) ? tabs[0].tab : null;
}
// True where withStandIn would not refuse the tab: asked before a stand-in is started
// for a pane that does not run (agentabsent.js).
export const takesBlock = (doc, tab) => Boolean(writableTab(doc, tab));

// The stand-in's block. `size: { px: 0 }`: part of the tab, drawn with it, no room in it.
// (Not `hidden`: Herdr counts a terminal as looked at when its block is drawn with its
// tab, and a hidden block never is, so every turn's end would ring and toast even in
// front of the person.)
// `max: 0` goes with the block wherever it is put, and keeps it at no room whatever size
// its place has: the gap beside it can be dragged like any divider, and gives it a
// size, but nothing to see. (Seen on 0.1.16: without it a drag there shows the terminal.)
const standInBlock = (id, terminal) => ({
  type: 'block',
  id,
  content: { terminal },
  size: { px: 0 },
  max: 0,
});
const isStandInBlock = node =>
  node?.type === 'block' &&
  typeof node.content?.terminal === 'string' &&
  (node.max === 0 || node.size?.px === 0);

// The panes of a tab that are no stand-in's block, in the order the app lists and walks
// them: their blocks' ids.
function panesOf(doc, tab) {
  const at = [...tabsOf(doc)].find(a => a.tab?.id === bare(tab));
  return [...blocksOf(at?.tab.root)]
    .filter(block => !isStandInBlock(block))
    .map(block => block.id ?? null);
}

// Which end of its tab the block of a native pane's stand-in belongs at: true for the
// first (see withStandIn).
export function belongsFirst(doc, tab, pane) {
  const panes = panesOf(doc, tab);
  return panes.length > 1 && panes[0] === bare(pane);
}

// The document with a block for the stand-in's terminal put at one end of the tab: last,
// or first (`first`). pane.go walks onto the block like onto any pane, and the keyboard
// then goes to the native pane (agentkeys.js, frame): beside the native pane that is a
// step that ends where it began; at the tab's other end it would carry the person away from
// the pane they were in. So the block goes first where the native pane is the tab's first
// pane, and last otherwise. Where the native pane is the tab's only pane, no step leads
// anywhere, and the block goes last: the frame keeps its space between panes beside the
// block too (only a hidden block has none), and at the right edge that is seen least;
// first, the pane's left edge would stand that much to the right of every other tab's.
// Null, and so nothing written, unless everything is as
// expected: a document and a tab of the known make (see knownNode), one tab of that id,
// a terminal no block shows yet, and a result from which withoutBlock gives back the
// document as it was, byte for byte: what is written can be taken out again, and is that
// one block and nothing else.
export function withStandIn(doc, tab, terminal, id, first = false) {
  if (!knownDoc(doc)) return null;
  if (!/^t[0-9a-z]+$/.test(String(terminal)) || !isPaneId(id)) return null;
  if (placeOf(doc, terminal)) return null;
  const before = JSON.stringify(doc);
  const next = JSON.parse(before);
  // No block has this id yet: withoutBlock would take that one out instead.
  for (const at of tabsOf(next))
    for (const block of blocksOf(at.tab?.root)) if (block.id === id) return null;
  const into = writableTab(next, tab);
  if (!into) return null;
  const kids = into.root.children;
  if (first) kids.unshift(standInBlock(id, terminal));
  else kids.push(standInBlock(id, terminal));
  if (JSON.stringify(withoutBlock(next, id)) !== before) return null;
  return next;
}

// True when that block is the first of its tab's panes, stand-ins' blocks counted.
export function isFirst(doc, tab, block) {
  const at = [...tabsOf(doc)].find(a => a.tab?.id === bare(tab));
  for (const first of blocksOf(at?.tab.root)) return first.id === block;
  return false;
}

// The person moves panes about, and the end where a block belongs (see withStandIn)
// changes with them: the native pane is the tab's first pane now, or no longer; a pane was
// put beyond the block. Answers the document with the block of that terminal at its end,
// { doc, block, first }, or null when it is there (only blocks of other stand-ins are
// beyond it) or nothing is as expected. `pane`: the native pane's block.
export function atItsEnd(doc, tab, terminal, pane) {
  const place = placeOf(doc, terminal);
  if (!place || place.tab !== bare(tab) || !isStandInBlock(place.block))
    return null;
  // In a place sized by weight it has traded places with a pane (see traded): that
  // place is the pane's, and is not given up here. But a pane that was closed in the
  // stand-in's place left nobody to trade with (no pane of the tab sits in a place
  // sized in px), and the block stayed in a pane's place for good, wherever in the tab
  // that was: then it goes to its end as one that was moved, sized as its own again.
  const root = [...tabsOf(doc)].find(a => a.tab?.id === bare(tab))?.tab.root;
  const astray = typeof place.block.size?.px !== 'number';
  if (astray && [...blocksOf(root)].some(b => !isStandInBlock(b) && inPx(b)))
    return null;
  const out = withoutBlock(doc, place.block.id);
  if (!out) return null;
  const first = belongsFirst(out, tab, pane);
  const at = root?.children?.findIndex(c => c?.id === place.block.id) ?? -1;
  const beyond = first ? root.children.slice(0, at) : root.children.slice(at + 1);
  if (!astray && at >= 0 && beyond.every(isStandInBlock)) return null;
  const next = withStandIn(out, tab, terminal, place.block.id, first);
  return next ? { doc: next, block: place.block.id, first } : null;
}

// The document without the stand-in's block of that id (when the app could not read the
// document with it, see agent.js), or null when it is not there. Only a block of the
// stand-in's make is ever taken out, and never the last thing its split or its tab
// holds: one with nothing in it is no document this code would write to, and none that
// tools/standin-clean.py writes (which takes such a tab out whole, and stops at such a
// split).
export function withoutBlock(doc, id) {
  if (!knownDoc(doc)) return null;
  const next = JSON.parse(JSON.stringify(doc));
  // The split the block was taken out of, or null.
  const drop = node => {
    if (!node || !Array.isArray(node.children)) return null;
    const at = node.children.findIndex(c => c?.id === id && isStandInBlock(c));
    if (at >= 0) {
      node.children.splice(at, 1);
      return node;
    }
    for (const child of node.children) {
      const from = drop(child);
      if (from) return from;
    }
    return null;
  };
  for (const at of tabsOf(next)) {
    const from = drop(at.tab.root);
    if (from) return from.children.length ? next : null;
  }
  return null;
}

// pane.swap trades two blocks' places, and the size stays with the place: a pane that
// traded with a stand-in sits in the stand-in's place and has no room (or the little a
// drag in the gap gave that place), and the stand-in has the pane's. The stand-in's place
// is known by its size in px: the app sizes every other place by weight, also after a
// drag of a divider (seen on 0.1.16). Answers the two to trade back, { standIn, other }
// (block ids), or null: the stand-in is in a place sized in px (its own), or it is not
// clear who has that place instead.
// `standIns`: the terminals of that machine that are stand-ins, as it names them.
// `pane`: the stand-in's own native pane. Where more than one pane sits in a place
// sized in px (two panes were traded into two stand-ins' places in one moment, before
// either was traded back) and this one is among them, the stand-in trades with its
// own pane: whoever had whose place, the pane gets a place with room and the block one
// with none, and the other pair is traded back by its own copy the same way. (Nobody
// traded there: "not clear who has that place", for each of the two copies, and both
// panes had no room for good.)
const inPx = block => typeof block.size?.px === 'number';
export function traded(doc, tab, terminal, standIns = [], pane = null) {
  const at = [...tabsOf(doc)].find(a => a.tab?.id === bare(tab));
  if (!at) return null;
  const blocks = [...blocksOf(at.tab.root)];
  const own = blocks.find(b => b.content?.terminal === terminal);
  if (!own || inPx(own)) return null;
  const others = blocks.filter(
    b =>
      b !== own &&
      inPx(b) &&
      b.max !== 0 &&
      !standIns.includes(b.content?.terminal)
  );
  const other =
    others.length === 1
      ? others[0]
      : others.find(b => pane !== null && b.id === bare(pane));
  return other && typeof other.id === 'string'
    ? { standIn: own.id, other: other.id }
    : null;
}

// The other side of that trade: a native pane (`pane`: its block's id) that sits in a
// stand-in's place, sized in px. The stand-in's own copy trades the two back (`traded`).
// A stand-in that nobody trades for (its pane's copy is gone) is the pane's to trade
// with: { standIn, terminal } (its block's id, its terminal), where one stand-in's block
// is in a place not sized in px and this pane is the one pane in a place that is. And
// with no such stand-in left (it ended while it had the pane's place, and the app took
// its block out) nothing is there to trade with, and the pane had no room for good:
// then { doc }, the document with that block's `size` gone and nothing else changed. A
// block with no `size` is what the app itself writes for a pane it sized by nothing
// (a tab's first pane, a pane beside one that was never dragged): no number is written
// that the app was not seen to take. Only for a place of no room at all (`px: 0`): one
// with a little room was dragged to it, and is the person's. Null where the pane's
// place is its own, where it is not clear who has which, and for a tree that is not
// of the known make (see knownNode: such a one is never written to).
export function roomless(doc, tab, pane, standIns = []) {
  const at = [...tabsOf(doc)].find(a => a.tab?.id === bare(tab));
  if (!at) return null;
  const blocks = [...blocksOf(at.tab.root)];
  const isStandIn = b =>
    typeof b.content?.terminal === 'string' &&
    (b.max === 0 || standIns.includes(b.content.terminal));
  const lost = blocks.filter(b => !isStandIn(b) && inPx(b) && b.max !== 0);
  const own = lost.find(
    b => b.id === bare(pane) && typeof b.content?.mod === 'string'
  );
  if (!own) return null;
  const away = blocks.filter(b => isStandIn(b) && !inPx(b));
  if (away.length === 1 && lost.length === 1 && typeof away[0].id === 'string')
    return { standIn: away[0].id, terminal: away[0].content.terminal };
  if (away.length || own.size.px !== 0) return null;
  if (!knownDoc(doc)) return null;
  const next = JSON.parse(JSON.stringify(doc));
  const into = writableTab(next, tab);
  const mine = [...blocksOf(into?.root)].filter(b => b.id === own.id);
  if (mine.length !== 1) return null;
  delete mine[0].size;
  return { doc: next };
}

// The same for the panes of a tab that are nobody's to look after: a terminal's (his
// shell, the terminal his conversation went to), another mod's, a native pane with no
// copy. Such a one that traded places with a stand-in's block is traded back by the
// stand-in's own copy (`traded`). Where that stand-in ended first (it was retired as
// the terminal's Claude Code came up; its pane was closed) nothing is left to trade
// with, and the pane had no room for good: then { doc }, the document with the `size`
// of every such pane of the tab gone, for whichever copy of the tab looks. Only a
// place of no room at all (`px: 0`), as for the pane's own. Null while a stand-in's
// block of the tab is in a place not sized in px (a trade is due), where no pane is
// so, and for a tree that is not of the known make.
export function stranded(doc, tab, standIns = []) {
  const at = [...tabsOf(doc)].find(a => a.tab?.id === bare(tab));
  if (!at || !knownDoc(doc)) return null;
  const isStandIn = b =>
    typeof b.content?.terminal === 'string' &&
    (b.max === 0 || standIns.includes(b.content.terminal));
  const noRoom = b => !isStandIn(b) && b.size?.px === 0 && b.max !== 0;
  const blocks = [...blocksOf(at.tab.root)];
  if (blocks.some(b => isStandIn(b) && !inPx(b))) return null;
  // (Each once in the tab: a block that stands twice for a moment is left alone.)
  const lost = blocks.filter(
    b =>
      noRoom(b) &&
      typeof b.id === 'string' &&
      blocks.filter(o => o.id === b.id).length === 1
  );
  if (!lost.length) return null;
  const next = JSON.parse(JSON.stringify(doc));
  const into = writableTab(next, tab);
  if (!into) return null;
  const ids = new Set(lost.map(b => b.id));
  for (const block of blocksOf(into.root))
    if (ids.has(block.id) && noRoom(block)) delete block.size;
  return { doc: next };
}

// THE LAYOUT'S RULE, asked of a machine's document: agent.js has it in words, above
// `astray`, and this is the one function that says whether a document obeys it. It
// answers what breaks it, [{ rule, block, pane, words }] (none: the document obeys;
// `pane`: the native pane it is about):
// 1. a stand-in's block has no room (`size: { px: 0 }` and `max: 0`), and is in the
//    document once, in its native pane's tab;
// 2. it stands at its end of the tab (`belongsFirst`), only stand-ins' blocks beyond it;
// 3. a pane has room: its place is not sized `px: 0`, and it carries no `max: 0`.
//    A pane of the mod, and any other that is no stand-in's block (his terminal,
//    traded into a stand-in's place).
// `standIns`: the stand-ins asked after with the native pane each stands for,
// [{ terminal, pane }] as that machine names them; `panes`: the panes asked after
// (their blocks' ids). Whoever asks says which: a copy its own two (agent.js
// `settle`), a test's world those of the tabs where a copy runs. A stand-in with no block, or one
// whose pane the document has no more, breaks nothing here: that is not the layout's
// to say (agent.js `attach`, `left`).
export function breaches(doc, mod, { standIns = [], panes = [] } = {}) {
  const said = [];
  const all = [...tabsOf(doc)].flatMap(at =>
    [...blocksOf(at.tab?.root)].map(block => ({ tab: at.tab, block }))
  );
  for (const { terminal, pane } of standIns) {
    const shown = all.filter(b => b.block.content?.terminal === bare(terminal));
    const home = paneAt(doc, mod, pane);
    if (!shown.length || !home) continue;
    const [{ tab, block }] = shown;
    const say = (rule, words) =>
      said.push({ rule, block: block.id, pane: bare(pane), words });
    if (shown.length > 1 || tab.id !== home.tab) {
      say(
        1,
        shown.length > 1
          ? `the block of ${bare(terminal)} is in the document ${shown.length} times`
          : `the block of ${bare(terminal)} is in another tab than its pane`
      );
      continue;
    }
    if (block.size?.px !== 0 || block.max !== 0)
      say(
        1,
        `a stand-in's block has room (${JSON.stringify(block.size)}, max ${block.max})`
      );
    const kids = Array.isArray(tab.root?.children) ? tab.root.children : [];
    const at = kids.indexOf(block);
    const first = belongsFirst(doc, tab.id, pane);
    const beyond = first ? kids.slice(0, Math.max(at, 0)) : kids.slice(at + 1);
    if (at < 0 || !beyond.every(isStandInBlock))
      say(
        2,
        `the block of ${bare(terminal)} is not at its end of the tab (the ${first ? 'first' : 'last'})`
      );
  }
  for (const pane of panes)
    for (const { block } of all)
      if (
        block.id === bare(pane) &&
        (block.size?.px === 0 || block.max === 0)
      )
        said.push({
          rule: 3,
          block: block.id,
          pane: bare(pane),
          words: `pane ${bare(pane).slice(-3)} has no room (it sits in a stand-in's place)`,
        });
  return said;
}

// Stand-ins whose native pane is gone. `panes`: the ids of the mod's panes on a machine;
// `standIns`: [{ address, pane }] of that machine. Their addresses come back.
export function orphans(panes, standIns) {
  const there = new Set([...panes].map(bare));
  return standIns.filter(s => !there.has(bare(s.pane))).map(s => s.address);
}
