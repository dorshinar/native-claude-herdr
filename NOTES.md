# agents20: where I am

Items 11A1-11A5 (tools/reviews/findings.md, `## 11A`), in `mod/agent.js` and
`mod/agentkeys.js`. Tests: `test/agents20-{sweep,remade,conversation,keys,close}.test.mjs`.

- 11A1 done: `sweepOthers` / `endOrphans` (agent.js).
- 11A2 done: `remade` is the set of panes.
- 11A3 done: `kin`, `disowns`, `anothersOwn` among kin.
- 11A4 done: `standsFor` by the labels for a named pane; `frame` stops on `misplaced()` only for a nameless copy.
- 11A5 done: `close`'s `gone` by `this.paneId` alone.
- Left to do: widen the fuzz of `test/agents18-orders.test.mjs` (a slot on two machines
  with the far one away; a press that names a pane of another conversation), the whole
  node run, the report.
