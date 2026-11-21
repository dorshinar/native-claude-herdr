# link20 (fixer): where I am

Done, both items; lint 0, node 2782 of 2782 (python not run: no python touched).

- 11R4 (a691508): transport.js `launch`, `nameTaken`; test/link20-taken.test.mjs (4).
- 11B1 (4c7de0a): transport.js `cutLoose`, `ashore`, `Session.adrift`, the snapshot in
  `run`, `stream`, `sleepUntilWoken`; store.js `readBack`, `history.of`;
  test/link20-rewound.test.mjs (14).
- Each part of both fixes was taken out once (twelve single breaks): every one fails a
  test of these two files.
- Open, not mine to change (the ledger's methods are box20's): while a message is held
  (`adrift`: the seconds until the new log has read its conversation back) the ledger
  still says 'shown' of it, so `unsettled()` does not keep it: a reload in that window
  forgets it.
