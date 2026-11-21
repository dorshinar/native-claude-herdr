# tests22a: where I am

Job: tests for pass 11's tests lens (11T), the box's share: `mod/boxmarks.js`, `mod/composer.js`,
`mod/input.js` `changedSpan`. Breaks: `tools/reviews/mutations-pass11.tsv` rows m…, c…, i….

Done so far (each proved red under its break, `mod/` clean after):
- `test/input.test.mjs`: `changedSpan` by table and over every pair of short texts (i02-i09).
- `test/marks21-marks.test.mjs`: 11T2 (m32), 11T4 (m19), 11T10's `wholeLines` (m04), m15, m26, m29,
  m38, m41, m43, m44, m56, m57. m22 without effect (marks are sorted and apart).

Next: the pane's tests (`test/tests22-box.test.mjs`, and the files the entries name).
