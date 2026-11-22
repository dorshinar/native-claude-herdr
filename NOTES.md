# daemon25 (fixer): where it stands

Branch `agent/daemon25`, from main `69ec28b`. Tests: `test/test_daemon25.py`. Scratch: `/tmp/mc-daemon25/`
(copies of `mod/bridge.py` and `mod/tail.py` before each item, for the red runs).

- 14D3 done (`add_dir`): committed. `test_daemon4.test_another_working_folder` pinned the old answer; changed.
- 14D2 done (`own_fd` / `opened_own`, `no_link`, tail.py `_own`): committed.
- 14D1 done (`PickedUp`, `read_history`): the loader's rule as the program's text has it, which is not
  the rule the finding proposed (see the comment block above `BESIDE` in `mod/bridge.py`).
- 14S1, 14S2 (sent by the main session while this ran): the tests are written in `test/test_daemon25.py`
  (`ATemporaryOfTheCacheUnderANameThatCanBeTold`, `APipeOrAFolderUnderANameInASlot`); the patch is drafted
  in `/tmp/mc-daemon25/apply_s.py` (`s1`, `s2`), tail.py's part of 14S2 still to write.

What the loader of 2.1.328 does with a message stored anew (read in `/tmp/p9-proto/s328.txt`):
`Htn(row, rows)` renames the row to its sent number unless `rows` has that number already; `rows` is
every earlier line of a file of up to 5242880 bytes (`yue`); of a longer file nothing from before a
compaction that kept no rows (`dropPreBoundaryEntries`), and of one that kept rows the kept ones and
what a row behind the boundary hangs on; `w_r`, at the end, takes the rows before the last boundary
out only where a compaction kept rows, and hangs user and assistant rows that hung on one of them on
the last kept row.
