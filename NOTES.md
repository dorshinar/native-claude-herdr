# agents20: where I am

Items 11A1-11A5 (tools/reviews/findings.md, `## 11A`), in `mod/agent.js` and
`mod/agentkeys.js`. Tests: `test/agents20-{sweep,remade,conversation,keys,close}.test.mjs`.

- 11A1 done: `sweepOthers` / `endOrphans` (agent.js).
- 11A2 done: `remade` is the set of panes.
- 11A3 done: `kin`, `disowns`, `anothersOwn` among kin.
- 11A4 done: `standsFor` by the labels for a named pane; `frame` stops on `misplaced()` only for a nameless copy.
- 11A5 done: `close`'s `gone` by `this.paneId` alone.
- The fuzz of `test/agents18-orders.test.mjs` widened (`walk(seed, how)`: `far`, `other`;
  seeds 4 and 5, 50 runs each; seeds 1 to 3 walk as they did, by a fingerprint of every run).
- Done: lint 0, node 2828 of 2828 (python not touched, not run). Nothing left to do.
- `test/agents4-labels.test.mjs`: one old test's precondition ("no pane of that machine
  looks after it") is no longer so (11A1); the odd terminal is made just before `/agent off`.
