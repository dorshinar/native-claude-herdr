// The pure half of a native pane's part as an agent in Herdr (agent.js is the other half).
//
// Herdr's agent is a terminal: one whose program reports its state (OSC 7501) and that has
// a pane in a tab. A mod pane can be neither. So each native pane keeps a small terminal
// that stands for it: a shell script that says what the pane tells it to say, with a block
// of its own in the pane's tab that takes no room on screen. This file knows the script,
// the lines it understands, and how such a block sits in a machine's layout document.

export const LABEL = 'my-claude.agent'; // on the stand-in's terminal: its native pane's id
export const APP = 'claude-code'; // what the daemon's own terminal reports too

// Ids as a machine's own document has them: the app puts "<machine>/" before the ids and
// terminal addresses of another machine.
export const bare = id =>
  String(id ?? '').slice(String(id ?? '').lastIndexOf('/') + 1);
export const machineOf = id => {
  const text = String(id ?? '');
  const cut = text.lastIndexOf('/');
  return cut < 0 ? null : text.slice(0, cut);
};

// The stand-in's program (POSIX sh). $1 is its name (the native pane's id); the arguments
// after it are its first lines. It then reads lines from a fifo for as long as it lives:
//   s <record>   reported as its state (OSC 7501)
//   t <title>    its terminal's title, which agent lists show
//   d <folder>   where it is: a space is named after its first terminal's folder
// It ends when the fifo is taken away, and takes the fifo with it when it ends.
export const SCRIPT = [
  'f="${XDG_STATE_HOME:-$HOME/.local/state}/my-claude/agents/$1"; shift',
  'say() {',
  '  case $1 in',
  "    's '*) printf '\\033]7501;%s\\033\\\\' \"${1#s }\" ;;",
  "    't '*) printf '\\033]2;%s\\033\\\\' \"${1#t }\" ;;",
  '    \'d \'*) cd "${1#d }" 2>/dev/null ;;',
  '  esac',
  '  return 0',
  '}',
  'mkdir -p "${f%/*}" && rm -f "$f" && mkfifo -m 600 "$f" || exit 1',
  'trap \'rm -f "$f"\' EXIT',
  "trap 'exit 0' HUP INT TERM",
  "echo 'This terminal stands for a native Claude pane (my-claude) in Herdr. It reports'",
  "echo 'the state of that pane, so that agent lists and keys find it. Nothing runs here.'",
  'for line do say "$line"; done',
  'while [ -p "$f" ]; do',
  '  while IFS= read -r line; do say "$line"; done < "$f" || exit 1',
  'done',
].join('\n');

// Tells a stand-in its lines ($1 its name, the rest the lines). Says nothing to a fifo
// that is not there: a plain file in its place would be read by nobody.
export const FEED = [
  'f="${XDG_STATE_HOME:-$HOME/.local/state}/my-claude/agents/$1"; shift',
  '[ -p "$f" ] || exit 3',
  'printf \'%s\\n\' "$@" > "$f"',
].join('\n');

const plainLine = (text, max) =>
  String(text ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ')
    .trim()
    .slice(0, max);

// What a stand-in is told about its pane. `status` is the pane's own word (Herdr's four);
// "done" is said as "idle": Herdr itself knows whether the person saw a turn end.
export function linesFor({ status, kind, title, cwd }) {
  const state = status === 'working' || status === 'blocked' ? status : 'idle';
  const lines = [
    `s state=${state}:app=${APP}${state === 'blocked' && kind ? `:kind=${kind}` : ''}`,
  ];
  const name = plainLine(title, 80);
  if (name) lines.push(`t ${name}`);
  const folder = plainLine(cwd, 1000);
  if (folder.startsWith('/')) lines.push(`d ${folder}`);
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

// Where a native pane is in a machine's document: { space, tab, pane } (ids), or null.
// `tab`: the pane is the first of the mod's panes in that tab that `match` takes (a pane
// opened without props is known by its tab). Without it: the first one anywhere.
export function findPane(doc, mod, { tab = null, match = () => true } = {}) {
  for (const at of tabsOf(doc)) {
    if (tab && at.tab.id !== bare(tab)) continue;
    for (const block of blocksOf(at.tab.root))
      if (block.content?.mod === mod && match(block.content.props ?? {}))
        return { space: at.space.id, tab: at.tab.id, pane: block.id };
  }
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

// The document with a block for the stand-in's terminal put last in the tab, or null when
// the tab is not there or is not made the way this knows. `size: { px: 0 }`: the block is
// part of the tab and takes no room in it. (Not `hidden`: Herdr counts a terminal as
// looked at when its block is drawn with its tab, and a hidden block never is, so every
// turn's end would ring and toast even in front of the person.)
export function withStandIn(doc, tab, terminal, id) {
  const next = JSON.parse(JSON.stringify(doc));
  for (const at of tabsOf(next)) {
    if (at.tab.id !== bare(tab)) continue;
    const root = at.tab.root;
    if (
      !root ||
      !Array.isArray(root.children) ||
      !['row', 'column'].includes(root.type)
    )
      return null;
    root.children.push({
      type: 'block',
      id,
      content: { terminal },
      size: { px: 0 },
    });
    return next;
  }
  return null;
}

// Stand-ins whose native pane is no longer in the document: [{ address, pane }] in,
// their addresses out.
export function orphans(doc, mod, standIns) {
  const panes = new Set();
  for (const at of tabsOf(doc))
    for (const block of blocksOf(at.tab.root))
      if (block.content?.mod === mod) panes.add(block.id);
  return standIns.filter(s => !panes.has(bare(s.pane))).map(s => s.address);
}
