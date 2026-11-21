# adrift21: where I am

- 11H1 done: the ledger holds an adrift message (`Out.log === 'adrift'`, `Out.loose`), `settle` its one writer
  (`settle(anyway, loose)`), `unsettled()` keeps it, `cutLoose` tells the keeper through `settle`; `Session.adrift`
  (the list) is gone; store.js `spoken(state, uuid)`. Tests: `test/adrift21-ledger.test.mjs`.
- 11H9: the `unsent` getter is gone (tests ask `stubs/pane.mjs` `unsent(session)`); one `givenBack(said)`.
  Left to do: kept.js `sendingOf` (one object per slot, dropped when nothing is held).
- 11P4 (added by the coordinator): not started.
