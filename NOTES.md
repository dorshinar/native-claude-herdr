# box20: where I am

Items: 11C1, 11C2, 11C3, 11C7, 11R2, 11R5, 11R6, 11B2, 11R3 (the `sending` file's part).

- Tests first: `test/box20-walk.test.mjs` (pass 11's walk, asserting) and
  `test/box20-box.test.mjs` (one or more per item). At this commit they are red on
  purpose: the code is as it was.
- The fix, next: the box keeps a mark per copy (`copies`: which lines are which message's
  copy, kept through every change of the text as `cameEnd` is), `holds` by whole lines,
  a message without words by its files; `settleUnsent` cuts the mark's lines.
