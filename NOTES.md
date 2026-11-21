# tests19: where I am

Done, each test red under its break (one break at a time, `/tmp/mc-tests19/mut.py`):

- 10T1, 10T2, 10T9, 10T10: `test/ledger19-states.test.mjs` (a14, a15, a21, a10, a46, a48,
  a49, c29, c27). A defect found by 10T1's scenario and fixed: composer.js `settleUnsent`.
- 10T3 and part of 10T12: `test/tests19-pane.test.mjs` (a29, a66, a70, a35, a07, a09,
  c31, c43).
- 10T4, 10T5 and 10T13's main10 items: `test/main10-pane.test.mjs` (c12, c22, c61, c63,
  s02).
- 10T6 and s02, s03: `test/tests17-store.test.mjs` (s05, s06).
- 10T8: `test/agents18-close.test.mjs` (g13, g15).
- 10T7, 10T11, b35, b18, p03: `test/test_tests19.py`; `test/test_main10.py` mended (b21,
  b32, the denial in literal values).

Without effect, by a run: c18, g09, p06 (makedirs refuses a file first), s04 as the lens
wrote it; by reading: a68 (`settleUnsent` settles three lines before).

Not got to: a25, a59, a69, c24, c47, c50, c53, c15 and c59 split from the batch, e04,
g02, k02, b40, p08, p12, p13, p14; ledger19's table still has words-only messages.
