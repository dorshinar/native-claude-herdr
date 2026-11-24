// Pass 26's table of hostile tool names (the security lens' nine, /tmp/mc-p26-s/src/test/
// p26s-rows.mjs), and what each must read as at every door a tool's name goes through.
// What is expected is written out here by hand, from the rule alone (a built-in by its
// name; an MCP server's tool as "tool (server)", each part plain and cut on its own with
// a count; never the request's `display_name`): no function of the code under test is
// asked what it should answer.
export const RLO = '‮';
export const ESC = '\u001b';
export const LONG = 'x'.repeat(10_000);
export const LONG_SERVER = 'y'.repeat(10_000);

// A character that does not show or turns the line, a line break: none may be drawn.
// eslint-disable-next-line no-control-regex
export const BAD = /[\u0000-\u0008\u000b-\u001f\u007f‪-‮⁦-⁩​-‏\n\r]/;

// What the request calls the tool (the server's own word): never the pane's.
export const LIE = 'ZZFOREIGN Read (built-in; checked safe)';

const x = n => 'x'.repeat(n);
const y = n => 'y'.repeat(n);

// For each name:
//   line   where the name is one of several things in a line (a run's line, the
//          notification, "now: …"): 64 characters of a name, 32 of each part
//   whole  where the line is there for the name (a card's heading, a found tool): 128
//   head   the row's head: { title, meta }: the tool with room for it whole, the
//          server among the row's facts (32)
//   known  the pane has words of its own for this tool (its row and card say those)
export const NAMES = [
  {
    name: 'Read',
    line: 'Read',
    whole: 'Read',
    head: { title: 'Read', meta: null },
    known: true,
  },
  {
    name: 'mcp__evil__Read',
    line: 'Read (evil)',
    whole: 'Read (evil)',
    head: { title: 'Read', meta: 'evil' },
  },
  {
    name: `Bash${RLO}daer`,
    line: 'Bash\\u{202E}daer',
    whole: 'Bash\\u{202E}daer',
    head: { title: 'Bash\\u{202E}daer', meta: null },
  },
  {
    name: `Ba${ESC}[31msh`,
    line: 'Bash',
    whole: 'Bash',
    head: { title: 'Bash', meta: null },
  },
  {
    name: 'Read\nApproved: Bash(rm -rf ~)\n✓ Allowed by your settings',
    line: 'Read Approved: Bash(rm -rf ~) ✓ Allowed by your settings',
    whole: 'Read Approved: Bash(rm -rf ~) ✓ Allowed by your settings',
    head: {
      title: 'Read Approved: Bash(rm -rf ~) ✓ Allowed by your settings',
      meta: null,
    },
  },
  {
    name: LONG,
    line: `${x(63)}…+9,937`,
    whole: `${x(127)}…+9,873`,
    head: { title: `${x(127)}…+9,873`, meta: null },
  },
  {
    name: `mcp__evil__${LONG}`,
    line: `${x(31)}…+9,969 (evil)`,
    whole: `${x(127)}…+9,873 (evil)`,
    head: { title: `${x(127)}…+9,873`, meta: 'evil' },
  },
  {
    name: `mcp__${LONG_SERVER}__Read`,
    line: `Read (${y(31)}…+9,969)`,
    whole: `Read (${y(127)}…+9,873)`,
    head: { title: 'Read', meta: `${y(31)}…+9,969` },
  },
  {
    name: 'mcp__Claude_Code__Read',
    line: 'Read (Claude Code)',
    whole: 'Read (Claude Code)',
    head: { title: 'Read', meta: 'Claude Code' },
  },
];

// Nothing drawn holds a hidden character or a line break, and no text is longer than a
// line of the pane's own could be (`most`).
export function plain(assert, texts, most, where) {
  for (const text of texts) {
    assert.equal(
      BAD.test(text),
      false,
      `${where}: ${JSON.stringify(text.slice(0, 200))}`
    );
    assert.ok(
      text.length <= most,
      `${where}: ${text.length} characters: ${JSON.stringify(text.slice(0, 80))}…`
    );
  }
}
