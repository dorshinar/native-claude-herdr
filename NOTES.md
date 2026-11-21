# tests22a: where I am

Job: tests for pass 11's tests lens (11T), the box's share: `mod/boxmarks.js`, `mod/composer.js`,
`mod/input.js` `changedSpan`. Breaks: `tools/reviews/mutations-pass11.tsv` rows m…, c…, i….
Each test was seen red under its break (one at a time, `mod/` restored after); lint 0, node 2921.

- `test/input.test.mjs`: `changedSpan` by table and over every pair of short texts (i02-i09).
- `test/marks21-marks.test.mjs`: 11T2 (m32), 11T4 (m19), 11T10's `wholeLines` (m04), m15, m26, m29,
  m38, m41, m43, m44, m56, m57.
- `test/stubs/boxwalk.mjs` + `test/marks21-walk.test.mjs`: the act `editLow` (a character inside the
  lower of two copies), the list `LOWER`, the flag "taken"; 300 walks (m32: 3 flagged).
- `test/main11-box.test.mjs`: 11T6 (c83, c90, c89).
- `test/marks21-box.test.mjs`: 11T5 (c32).
- `test/tests22-box.test.mjs` (22): 11T2 through the real pane; a key the field has not said yet
  (c15, c17, c18, c37); 11T11 (c19, c46, c81); 11T10 (c30, c27); c40, c41, c48, c09, c54, c57, c70,
  c71, c72, c79; the "!" line's `line` as one chain (c13, c43, t46, t48).

A defect found and fixed: `mod/composer.js` `cutCopy` took the red "Not sent" line of another
message off when a copy went (11T6's own scenario).

Without effect (by a run or by reading): m22, c01, c04, c31, c33, c96; c89 only in the moment
between a key and the field's word. Not pinned: c36 (one judging more), c55, c60, c74, c84.
