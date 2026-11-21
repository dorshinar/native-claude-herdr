# box20: where I am

Done, green (lint 0, node 2785; python not touched, not run): 11C1, 11C2, 11C3, 11C7,
11R2 (11C5), 11R5 (11C6), 11R6 (11C8 in part), 11B2, 11R3 (11C4: the `sending` file).

- composer.js `copies`: which lines of the box are which message's copy, [{ uuid, at, end }],
  made by `withAbove`, moved by `pastesNow` (`movedMarks`), cut by `cutCopy`, kept in the
  `sending` file (`at`, `end`) and read back by `init`. `has(m)`: the mark, else whole lines
  (`holdsWhole`), else (no words) a file of its own attached. `holds` (a substring) is only
  for lines that speak of words on screen.
- kept.js `sendingOf(slot)`: the one writer of `sending:<slot>`.
- Tests: `test/box20-walk.test.mjs` (300 walks in the suite; by hand
  `BOX20_WALKS=1050 tools/test.sh node test/box20-walk.test.mjs`: 2100 clean),
  `test/box20-box.test.mjs` (20).

Left, for later:
- `cameEnd` is still a mark of its own: it is the end of the run of marks at the box's
  start whose message the log gave back, and could be read from `copies` (a `came` flag).
- `draft:<slot>` is one file for all panes of a conversation (older): a second pane has
  the first's draft, and a name-only (`drafted`) entry is known to both.
- Strict order between the two files (the `sending` entry gone only after the draft's write
  answered, and the draft emptied only after the `sending` write): not done. Done of 11C8:
  `init` no longer empties the file, and `hand` no longer has it written without the
  message between "no answer" and the words standing in the box.
- `late()` (the kept files answered after the pane started) takes name-only entries without
  their marks: such a copy is cut only where the box is its words and nothing else.
