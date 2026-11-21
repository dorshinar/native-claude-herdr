# tests22b: where it is

Pass 11's tests lens (11T), everything but the box. Tests only; no file under `mod/` changed.

Done, each proven by making the break once (the test red), then undone:

- 11T1 (p03), p34, p35, 11T8 (p23, p26, p27, p28): `test/test_main11.py`.
- p14: `test/test_tests22.py`.
- 11T3 (t54, t55, q02): `test/main11-terminal.test.mjs`.
- 11T7 (t28): `test/link20-rewound.test.mjs`.
- 11T9 (t50): `test/link20-taken.test.mjs`.
- t02: `test/adrift21-chars.test.mjs`. t46, t48 as a chain across a reload: `test/adrift21-ledger.test.mjs`.
- t14, t17, t18, t25, t27, t44, t46, t48, s03, k04, k11: `test/tests22-link.test.mjs`.
- g11: `test/agents20-sweep.test.mjs`. g25, g26: `test/agents20-close.test.mjs`. h02, h05: `test/agents20-keys.test.mjs`.

Without effect: t21 (the store gives back by name only: a nameless give-back cannot be made).
Not asked: p02 (timing only).
