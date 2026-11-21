# adrift21: where I am (done)

- 11H1: the ledger holds an adrift message (`Out.log === 'adrift'`, `Out.loose`), `settle(anyway, loose)` its one
  writer, `unsettled()` keeps it, `cutLoose` tells the keeper through `settle`; `Session.adrift` (the list) is gone;
  store.js `spoken(state, uuid)`. `test/adrift21-ledger.test.mjs` (14).
- 11H9: the `unsent` getter is gone (tests ask `stubs/pane.mjs` `unsent(session)`); one `givenBack(said)`;
  kept.js `sendingOf` is one object per conversation, let go of when no pane runs and nothing is held.
  `test/adrift21-kept.test.mjs` (2).
- 11P4: `enter` keeps two million characters of the messages that are over (`LEDGER_CHARS`).
  `test/adrift21-chars.test.mjs` (4).
- Left for composer.js (not mine to change): `toClaude`'s catch reads an adrift `log` as given back (a red
  "Not sent" with the words not yet in the box; it stays if the new log then shows the message);
  the next pane cannot be told "adrift" (its `entries()` writes no such flag), so it takes the message as one
  that was on its way; the third copy of "the log speaks of this uuid" in `shellLine`.
- node 2849 green, lint 0; 21 single breaks each fail a test (/tmp/mc-adrift21/mutate.py).
