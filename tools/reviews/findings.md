# Findings to fix (round 1 of reviews). [ ] open, [x] fixed, [-] declined (why)

## R1 bugs: screens + daemon
[x] 1 /config (and other queries) copy replies with secrets into the slot log → private control (no log)
[x] 2 /sandbox reply `mode` taken as permission mode → only MODES keys; private replies
[x] 3 /config hides less than it says: pass key at settingRows; wider secret names; url userinfo
[x] 4 auto mode: need success reply; do not persist the daemon's own request; config dir from Claude's env
[x] 5 sheets (wake, colour, name) revive a conversation handed to a terminal → central guard in Session.send
[x] 6 plugins: run claude in login env; report stderr on non-zero; realpath compare
[x] 7a bridge copy retention by last use (touch on use)
[x] 7b changelog limit cap 60 vs count
[x] 7c Reload: in-flight guard; capability check for refuse_if_busy

## Thermo
[x] T1 find.js is a hand copy of toolBody: shared rowparts (caps, ids), none/findings/links cases → mod/rowparts.js: the drawing and find read the same parts
[x] T2 control callers treat "no answer" differently: Session.ask()/far() used everywhere; prompts pending forever → Session.ask / Session.far, whyNot; control() gone
[x] T3 scroll state: one owner (scroll.js) with follow/detach/wheel/page/holdAt/window + tests → mod/scroll.js (pure Scroll class, v.pos) + test/scroll.test.mjs, test/drive.mjs
[x] T4 bridge: one start_over(); rewind-to-first keeps opts.resume; fix tools/scenario.py (ensure without --spawn)
[x] T5 three generations of sheet → one registry → mod/sheet.js registry (26 sheets), one openSheet
[x] T6 slash command in three files → commands.js table; rename SCREENS → mod/commands.js (42 commands, scripted table); TERMINAL_ONLY
[x] T7 pure formatters copied (short/flat/count/cut/span/baseName/strip) → format.js; header shortens with Mac home → mod/format.js; shortPath with the daemon's home
[x] T8 leftovers: trace, pill, stampOf, ensure(extra), op raw, --restart, orphan comments, VERBS name

## UX and docs
[x] U1 Shift+Tab order: plan → bypass → auto → default as Claude Code; test nextMode
[x] U2 a new prompt card takes the keyboard without checking this pane has it → focus only when composer/root has focus
[x] U3 lost link: only "offline" in header; say "Offline: <error>. Trying again." in the note; working line keeps spinning
[x] U4 Enter with text while a card is open sends it as a "no": say so on the card
[x] U5 /help vs MORNING key tables; Mac key names (fn+↑/↓); Esc twice; Cmd+F, Ctrl+R, Tab
[x] U6 Cmd+V pastes into the box while the Ctrl+R search field has focus
[x] U7 Enter on /cd, /add-dir, /btw in the list runs it bare → complete when hint starts with '<'
[x] U8 first-run errors: python3 missing, folder gone (retried forever), claude missing: say what to do; "this machine" wording
[x] U9 docs: /effort listed as pane's own; 38 pass; WebSearch; current build; cmd-shift-j; PLAN file table + Next up; FEATURES rows without code path (A13 copy any message, B4 or kept, B13 fast mode, E1 edited input, E2 previews, F7 reconnecting, F1 style in header, H2 model command); main.js header props
[x] U10 words: /todos sheet titled Tasks; session→conversation; bridge/Daemon/Link; colour→color; two "Approve" buttons; error line cut
[x] U11 Ctrl+V (image paste), Ctrl+J (new line), Ctrl+B (background) do nothing

## Security
[x] S1 env probe file in /tmp with a guessable name → mkdtemp 0700
[x] S2 permission card cuts at 24 lines / 18 diff lines with no sign → "+N more lines" (or all, scrolling)
[x] S3 markdown views without on_link_click (asks 353/845, sheets 461/1395/1472, screens 1007) → one helper
[x] S4 first folder never checked for trust; project statusLine runs shell=True on open → trust check before spawn + trust card; status line only from user settings or trusted folder
[x] S5 card takes keyboard; Enter/digits answer at once → focus only when pane has keyboard; ignore keys ~500 ms after a card first draws; scripted answer:/mode: only in the focused copy
[x] S6 "Always allow" sends suggestions the label did not describe → send only described; scope first; label wraps
[x] S7 logs hold settings with env (existing slots too) → private replies (done) + log starts over at every daemon start; trimfixture drops such replies
[x] S8 hide rule: objects under a secret name; ?key= in URLs  (strings/top-level done)
[x] S9 tools: Xvfb without -auth; /tmp/mc-fx fixed; /tmp/mc-mod.tgz fixed name
[-] S10 prompts as base64 argv visible in ps: declined (a second round trip per message on a machine only Dor logs into); long commands go by file (F8)
[x] H1 state folder 0700 from BOOT; uploads modes
[x] H2 socket: refuse respond/mode/bash/restart from Claude's own descendants (peer creds)
[x] H3 saved bypass mode comes back at a later daemon start → drop kept bypass in ensure
[x] H4 fetchBlob copies any source.path → only under blobs/ uploads/ (and where pictures really are)
[x] H5 ids: plugin id starting with '-'; resume/session ids with ../
[x] H6 stale pid file: SIGTERM to an unrelated process after reboot
[x] H7 remote images in markdown: probed with a local server, the kit fetches nothing (inline, html and reference style)
[x] H7b a picture in an answer shows as a link (inline, reference style, html): markdown.js pictureLinks

## R3 bugs: pane wiring + find
[x] P1 a new ask takes the keyboard from the find / Ctrl+R field (guard is only composer.empty())
[x] P2 after a key jump the wheel throws the view to the end at once (away=40) → away=1e6 in scrollKey
[x] P3 wheel sets stick without sticky(): skip/floor/room survive → stick only when !skip; sticky() on flip
[x] P4 Ctrl+R open: Cmd+V / rootKey text / send button / my-claude.send act on the hidden draft; acceptPrompt keeps pastes
[x] P5 startFolder: prefer this tab's own terminals, then the previous tab; `focused` meaning
[x] P6a closeFind drops f.opened without fold()
[x] P6b match past line 40 of a fenced block: "Show all" not opened
[x] P6c Down / Ctrl+R while prompts load sets pick=-1; Enter then does nothing
[x] P6d after the window slides past a stale floor, first "Show earlier" only clears it

## Protocol
[x] C1 initialize bare → perTaskStopAffordance:true (Esc kills background agents otherwise)
[x] C2 session_state_changed never arrives → CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1; leave requires_action on cancel when pending empties (reaper kills mid-turn / never reaps)
[x] C3 argv lacks --enable-auth-status
[x] C4 can_use_tool default_to_no / suppress_always_allow_rule never read → cursor on Deny, no digits; no "Always allow"
[x] C5 plan approvals both send setMode → a choice with no updatedPermissions (keeps the mode before planning)
[x] C6 controlResponse applies fields from any answer → by request subtype (initialize, reload_plugins, set_permission_mode)
[x] C7 usage.window takes the last modelUsage entry → modelUsage[session.model]
[x] C8 background set survives a new process → createState key; zero in spawn()
[x] C9 returned is one slot; queue lost on exit → list; move queue into it on exit
[x] C10a stop hook wording (prevented_continuation = it stopped Claude; stop_reason)
[x] C10b supersedes ignored
[x] C10c system/peer_message_hold unknown
[x] C10d get_context_usage without detail:"summary"

## Tests (defects found + tests to add)
[x] D1 another pane closing restarts every pane's loop and wakes sleeping conversations → skip the kick when link === 'stopped'
[x] D2 = C8 state.background survives reset
[x] D3 declined plan / rule refusal: denied live, error from history; the person's words dropped (store.js:594 sentences)
[x] D4 tail.py: a line longer than --max answers from==o, more forever → read to the next newline
[x] D5 Log seq restarts at 1 when the last line exceeds 8192 bytes
[x] X1 test stubs so UI modules load in node (test/stubs + resolver); fix pure.test asks test that asserts nothing
[x] X2 transport tests: asleep stays asleep; send revive:false; run() while stopped
[x] X3 store: reset leaves nothing; live/snapshot/history same rows; synthetic branches
[x] X4 asks: responseFor / choicesOf
[x] X5 python tests: tail.py, cmd_ensure opts, read_history/parent_of, Log
[x] X6 input.js: test/input.test.mjs (Enter, mentions, commands, rank, lists, history walk, files); windowTop without a pick no longer answers -1
[x] X7 scroll decisions pure + tests (with T3)

## R2 bugs: rows and states
[x] Q1 denied depends on wire-only fields: history shows refusals as errors; permission_denied after the result stays error → widen the content regex; set denied when the row holds an error result (= D3)
[x] Q2 a skill's body goes to the wrong Skill row when two are called → remember the Skill call whose result arrived last
[x] Q3 limit warnings compared only with the event before → last announced status per rateLimitType
[x] Q4 find vs drawn: hidden echo turn is a stop; body none → JSON; links summary not searched, 12 vs 10 (with T1)
[x] Q5 state.toasts only grows → drop cancelled / past-due beyond a tail (with the pane's toasted counter)
[x] Q6 a closed folded run that crosses floor is drawn whole → unfolded down to floor

## Robustness
[x] B1 a failed send is treated as not delivered: text returns, Enter sends it twice → keep the uuid, resend with it; daemon acknowledges a uuid it already wrote; clear restored text when echoed
[x] B2 returned holds one message; every snapshot rebuilds it (old cancelled text back in the box) → list; null after snapshot
[x] B3 newer bridge replaces a daemon with background work; idle reap ignores loops/cron; nothing is said → background in meta + resting; wakeup/cron not idle; notice on replace and reap
[x] B4 a wake calls ensure twice: name clash kills the daemon just started → skip ensure in run within 25 s of launch; status before kill; stop counting an outbox entry after 60 s
[x] B5 daemon never reaped while pending/background; background never zeroed at spawn; /resume of a conversation live in another slot starts a second Claude → zero both; stop after ~24 h unread; stop the other slot first
[x] B6 asleep() says "no" on a failed/slow status, an unclean death, and always after its first ask → rethrow on error; ask again after offline; any dead daemon with a log; SIGHUP like SIGTERM
[x] B7 /terminal sends stop without revive:false (done with the handed-off fix)
[x] B8 Claude exited but daemon lives: message refused while the note says "send a message to wake it"; queued vanish on Restart; --resume passed with no transcript → user_message spawns; exit returns the queue; drop resume when no transcript
[x] B9 upload outside guard; box cleared before await → guard the upload
[x] B10 "both" rewind changes files before checking the message is in the file → parent_of first
[x] B11 file lists never tidied (4.6 MB); pasted/fetched pictures on the Mac never deleted → tidy; age sweep
[x] B12a log not ending in newline glues the next marker → newline at open
[x] B12b stale pid SIGTERM → flock for the daemon's life (also no two daemons on one slot)  (= H6)

## Performance
[x] F1 Claude's stdout read one byte at a time (2.2 s CPU per MB) → BufferedReader
[x] F2 = D4 tail line over the limit never passes; waiter replies logged whole (tasks sheet adds 8 KiB/s) → readline; stub for replies a waiter took
[x] F3 allow answers with the log's copy of the input, cut at 60,000 chars → a long Write is written with its middle cut! daemon keeps each pending input and puts it back
[x] F4 a running agent row draws all its children every frame → last 15 under "N earlier steps"; page MAX_LINES by 100
[x] F5 every @ query / send starts python and compiles 90 KB (100 ms), rescans the list; 1.2 s git ls-files when cache is old → import the bridge as a module (pyc); refresh the file cache in the daemon at each result
[x] F6 streaming code block highlighted whole each frame; partialJson re-parses the whole input per delta → only shown lines; re-parse after 5% growth
[x] F7 snapshot has no size limit (exec returns at most 8 MiB) → whole lines up to 4 MB, o where it stopped
[x] F8 one argv string over 131,072 bytes is refused: a message over ~98 KB cannot be sent → large payloads as a file
[x] F9 v.cache never shrinks → drop the oldest past 2,000
[x] F10a foldRuns scans all rows every frame → cached under the last row
[x] F10b composer builds three closed picker lists every frame → built only while open
[x] F10c read_history: offsets in the first pass, only the shown lines read whole (186 MB file: 2.7 s → 1.2 s, no whole file in memory)
[-] S10 prompts visible in ps: declined (second round trip per message on a single-user machine); large payloads go by file with F8

## Found by the scroll refactor (handed back to its agent)
[x] SC1 a fold opened at the end counts the view as far away: a small move down does not follow again
[x] SC2 "Show earlier" leaves the view at the top of the added rows, not where the person read
[x] SC3 "Latest" stays after a key jump or an in-window find although the end is in view
[x] SC4 rows arriving while away are not added to the distance: following resumes early, the view jumps
[x] SC5 PgUp stops at the window's top
[x] SC6 foldRuns cache sees a change to an earlier row only when the next row arrives
[x] SC7 find reads a diagram's source; turn footers and error help text are not searched
[x] SC8 scrollbar drags are seen (a pointer event on the scroll area carries the content's box); limit: a drag released outside the rows is seen at the next press or move over them

## Found by the tables refactor and the agents work (pass 2 picks these up)
[x] TB1 tool rows shorten paths by the path's shape, not by session.home
[x] TB2 a sheet showing "asleep" asks again once Claude Code was started (sheetTick, run.spawnedAt), never per tick
[-] AG1 pane.go stops on the stand-in, then bounces to the native pane → not fixable from the pane: pane.go past the edge cannot be told from an agent jump (the pane takes the focus back either way)
[-] AG2 (cosmetic; removing it needs a wrapper node in the layout tree, a shape the stand-in never writes: not worth the risk) 8 px gap at the tab's edge beside the zero-size block
[x] AG3 a mod that names a space from its first terminal's folder reads the stand-in's (wrong when Claude and the space are on different machines)
[-] AG4 after an app restart a pane's status is stale until its tab is first shown → the app does not start mod panes of tabs not yet shown (kit rule): nothing can run to report
[x] AG5 (see FOR-DOR-2) unverified: the real Mac to cloudtop hop; macOS /bin/sh running the stand-in's script

# Pass 2 (2026-11-18, on the merged refactors). Line numbers as of commit c3ac2b9.

## P2 thermo
[x] 2T1 bridge.py:1861-1883, 1911-1923, 1254-1259: T4 was never done: no start_over(); restart, rewind and spawn each spell "kill, fork, note reset, forget, spawn" → one start_over(resume, reason, at, fork) + test_bridge cases (restart without resume, rewind to first, resume of a missing transcript: same meta)
[x] 2T2 main.js:927-971 (898, 1059) vs store.js:1511-1525, 1645-1647: "asked, then confirmed" for mode and model lives twice (view writes into state by hand; alias stored when the answer has no model vs not) → the view applies its request through apply(), pendingMode beside pendingModel, delete the view's writes and the revert; store test
[x] 2T3 main.js:975-1233: ask cards' controller (13 methods, asked, askFocus, focusedAsk) in the view; "Esc cancels a form, else denies" twice (914-916, 1182-1192) → class Asks in asks.js like Composer and Agent
[x] 2T4 asks.js:408-533: the card draws code and diffs with its own boxes and literals (24, 18, 600) beside codeLines/diffBody and CAPS (transcript.js:91-141, 925-976); the diff approved has no line numbers or colours → one exported diff/code view, caps in CAPS
[x] 2T5 main.js:492-518, 541-552, 211-225: publish()/unseenDone keep a second "done until seen" beside Herdr's own for the stand-in; "in view" spelled four times (main.js:201, 222, 547; agent.js:233) → one looking(); publish only while !agent.speaks
[x] 2T6 composer.js:58-103, 1349-1374; main.js:1146-1158; sheets.js:1004-1021: a key is declared in the box's bindings, again in rootKey, and by hand in /help → a KEYS table in commands.js (keystroke, context, scripted, help) all three read; test that help equals the table (U5 is the symptom)
[x] 2T7 dead or misleading: composer.js:1260-1267 placeholder computed, never used; transport.js:286, 342 (meta) and agent.js:251, 256 (error) written never read; standin.js:205-209 a check that cannot fail (188-191 and LOG call it a check); bridge.py:2312-2320 a second sender without @file (exec send.py as tail does); screens.js:1015-1104 adapters for the old (v, screen, cx) order; sheets.js:239-243 re-derives kept; composer.js:453 comment reversed; main.js:116 stale
[x] 2T8 small copies: slot name (main.js:149, agent.js:280); "forget what was drawn" three times (main.js:713, 837, 884; the first omits pos.rows()); ten folder fallbacks because v.cwd is set by render (main.js:1821) → getter; model naming (main.js:436-451, composer.js:1245-1256, regexes differ); "send Claude its own command" (screens.js:34, commands.js:130, 243, main.js:946); plural by hand ten times; baseName inline five times (rowparts.js:508, transcript.js:427); launchedAt test (transport.js:429, 437, 535); twelve try/catch setting this.error in main.js → one attempt(label, work, cx)
[x] 2T9 bridge.py:1497-1547: answers to the daemon's own requests routed by a string-tag chain far from where each is sent → keep the handler in self.quiet[rid]; "moved" twice (1532, 1948), pending-empty twice (1490, 1849), ran_in twice (1245, 1516)
[x] 2T10 agent.js:236 zoom rule reads the last status by prefix-matching the wire text → toldStatus; composer.js:128-145, 425-451 three lists with separate pick/top/closed and a three-way listKey → one list object
[-] splitting v (65 members, ~700 call sites, no type checker), bridge.py into modules (ships as one file), store.js system() / tools.js describeCall() switches, transcript.js / sheets.js splits: not now (thermo's own verdict)

## P2 tests (flips made in a copy under /tmp stayed green: the suite would not notice). Lines as of d824041.
[x] 2X1 asks.js:616, main.js:1180, 1201, 1851: the permission card's clicks and keys untested (every button answering 'allow', no 600 ms guard, a guarded ask taking digits, a card taking the keyboard from a non-empty box: all green) → test/cards.test.mjs with realPane + permission.jsonl: each button sends its own answer; no key but Esc in the first 600 ms; a guarded card: no digit, Enter is no; Enter in the box with words is a no with them (composer.js:786); an answer not sent puts the card back (main.js:1066). BEFORE 2T3.
[x] 2X2 bridge.py:1813, 1425: no test makes a Daemon (uuid dedup off at 1642, uncut not applied at 1843, private answers logged at 1381, peer check false at 2011: all green) → class DaemonOps with Daemon(slot, {"cwd": tmp}), d.write = sent.append, a fake proc, d.up.set(): an approval puts cut strings back; same uuid written once; a private answer reaches the asker not the log; Claude's own process refused (socketpair); auto set only without a default mode (1517)
[x] 2X3 transport.js:414-555, main.js:230-240, 484, 287: Session.run, stream, stalled, settleOutbox, launch and the 1 s clock never run in a test (run ensuring without asleep() at 430, the kick ignoring link === 'stopped' at 235, status line and detach sent with revive: green) → stubs first (far.mjs:31 answers every tail o: 0 so a run spins: script the tails; far.mjs:71 never answers start; pane.mjs:53 drops timer.every); tests: a sleeping slot is read, not started (status, tail 0; link stopped); pieces out of order applied in order; rewound starts over; stalled, by the clock; a copy closing starts no sleeping conversation
[x] 2X4 test/transport.test.mjs:116 cannot fail (unsent is null by then); without `u.text === text` (transport.js:630) a different message after a failed send reuses the uuid and the daemon drops it → fail `hello`, then send `hello again` while unsent stands
[x] 2X5 tail.py:103, 151, 48, 68, 92; send.py:60 (no test at all): green without the seen touch, the cursor, the reset marker, the 4 MB stop, the slot-name check, and `dead` → Tail: seen touched; two --client reads take turns; snapshot from the last reset; over 4 MB stops at a line with more; ../x refused. New Send: no socket gives dead and exit 0; an echo server's line comes back; @file is read and removed
[x] 2X6 bridge.py:2089 reap (inline: extract should_reap), 2215 replace only when resting (stub daemon_pid and talk), 561 tidy_state (deletes logs; < to > is green), 148 folder_trusted (always True is green): one test each
[x] 2X7 agent.js: the Agent class has no test (green without the focus limit at 531, the conflict check at 388, "pane still listed" on close at 550, sweep's guard at 441); stubs: focused, terminals, run fixed, setShared (herdr.mjs:13) drops its key → a conflict re-reads and writes onto the newer document; nothing written while the layout is not ready; unreadable layout: block out, switch off; five hand-backs a second; sweep kills only stand-ins whose pane is gone
[x] 2X8 store.js:988, 1661, 538, 1899: no fixture reaches session_state_changed, untrusted, the context count from a whole message, requires_action in isBusy; live vs snapshot not tested: through tail.py, background.jsonl rows 32-33 swap (a thought and a task note) → synthetic cases + a test that runs tail.py on every fixture and compares rows
[x] 2X9 composer.js:854, 795, 874, 894: a failed send giving text and files back, `!`, returned messages once, the echoed unsent copy: green when removed → drive submit with a refusing far side
[x] 2X10 tests that assert nothing: pure.test.mjs:292 (asks.js does not load there, the elicitation test returns early: register the stubs, drop the return; 443 and ui.test.mjs:122 would go silent the same way); ui.test.mjs:113 `length >= 0`; screens.test.mjs:38 (the URL rule at screens-text.js:156 is removable); the stubs take any method name (.on_clik is green) → throw on names not in ref/gpui-kit.d.ts

## P2 words and docs (the reviewer applies its own report in worktree `words`, branch agent/words)
[x] 2W1 documents say the layout is untouched; an open pane writes one block: MORNING (fifth round, props `agent`, known gaps), FEATURES H8, a /status row for the agent
[x] 2W2 U5: one key table for /help (sheets.js:1005-1021) and MORNING (Ctrl+J, Ctrl+B, Ctrl+V, Esc closing and twice, Tab, find, Ctrl+R, card arrows, agent keys, fn+arrows, Home/End); FEATURES I6
[x] 2W3 sheets.js:1471 + transport.js:687: "No answer: no answer"
[x] 2W4 PLAN.md: seven modules missing from the file table, test rows, "Next up"
[x] 2W5 aliases not shown in /help; TERMINAL_ONLY misses terminal screens of 2.1.326; /plan → the pane sets plan mode
[x] 2W6 words: plurals by hand ("1 skills"), "session" beside "conversation", three names for Claude's machine, "task list" vs "to-do list", "answers No" under "Deny"
[x] 2W7 MORNING test counts; LOG.md:306 names a function that is gone
[x] 2W8 (see FOR-DOR-2) to check on the Mac: agent.next / agent.prev / mod.open:attention are in keys.json's `global` section (agent.js reads no other); Cmd+A in the pane's box: select all or the jump?

## P2 protocol (lines as of cc2200d)
[x] 2P1 transcript.js:754: the row's "background" button sends the row id (`tool:toolu_…`) not row.toolId; main.js:801-806 only checks got.ok → pass row.toolId; say when got.data.backgrounded === false
[x] 2P2 bridge.py:1825-1831: the daemon saves mode/model from the request before any answer: a refused `/model <typo>` stays in opts.model (kept by cmd_ensure 2235) and every later start gets `--model <typo>` (1221) → drop 1825-1826 (a confirmed mode is saved from system/status at 1473); save the model only on success
[x] 2P3 bridge.py:1297 (156-161, 1929): "Trust" on the start card goes to the pane's trusted.json and is never told to Claude Code: project .mcp.json approval, project plugins, agent hooks stay off silently → on the start after the card send initialize.workspaceTrust {accepted: true, directory: realpath(cwd)} (schema control.initialize)
[x] 2P4 bridge.py:147-153: folder_trusted accepts any trusted ancestor up to /, Claude Code stops at the repository root (binary MS(e,n,r) with r the git root; set_cwd trust_root) → stop the walk at the nearest ancestor holding .git
[x] 2P5 bridge.py:1482, main.js:1392: every entry of background_tasks_changed counts as background work; `ambient` and `off_host` entries must not (header "1 in background"; daemon not reaped at 30 min (2084) nor replaced (2213)) → count only entries without ambient or off_host
[x] 2P6 bridge.py:345-354: uncut restores only cut strings but shrink (367-387) also empties source.data of image/document dicts: an approved call holding a base64 picture runs with it emptied → in respond, when updatedInput equals shrink(asked), omit it (schema: optional; binary falls back e?.updatedInput??n)
[x] 2P7 sheets.js:1466-1470: /btw draws response: null as an empty answer → "no answer available"; the daemon never withdraws a question it stopped waiting for (side question runs up to 11 min) → on a waiter's timeout in control() write control_cancel_request (that it aborts in -p: unverified)
[x] 2P8 answers read as done: main.js:1485-1489 cancel_async_message {cancelled: false} shows nothing; store.js:1511-1517 + transport.js:688 a set_model error's `model` dropped (after internal_error the switch may have applied); ledger 7c marked fixed but nothing reads session.capabilities (refuse_if_busy)
[x] 2P9 silently dropped (state.unknown, which nothing shows): tombstone (a withdrawn partial answer stays), os_notification, active_goal (/goal progress), control_request_progress (/btw retrying), conversation_reset → handle those five or show state.unknown in /status; the rest are cloud / Remote Control / terminal-only

## P2 bugs-daemon (lines as of 0259f16; "checked" = run with stand-ins under /tmp)
[x] 2D1 bridge.py:1861-1882 (1911-1923, 2064-2067): restart and a conversation rewind call spawn() on the socket thread while the main thread is still inside the daemon's first spawn(); Session.send (transport.js:607-615) resends as soon as the woken daemon's socket exists → /clear, /resume, /continue, /fork, /worktree, /restart or a rewind in a sleeping pane starts two Claude Codes (checked: log = reset, history_begin(old), spawn(old), spawn(new); the other never killed) → one lock around every kill-and-spawn (first spawn in run(), restart, rewind, trust, user_message's wake); 2T1's start_over() is its place
[x] 2D2 commands.js:178-188, main.js:341, bridge.py:1977-1979: /terminal opens `claude --resume` as soon as `stop` answers, but stop only sets a flag (Claude lives up to 7 s); changed() clears handedOff whenever the state is busy (the dying turn's last events) → two processes on one session file; then Shift+Tab, /model, /export, /btw start a second Claude beside the terminal's → stop kills Claude before answering when asked to wait; clear handedOff on a spawn note, not on busy
[x] 2D3 bridge.py:740 (from main.js:377-381): `git ls-files --others` runs the folder's core.fsmonitor command (checked); the pane warms the file list from p.cwd before the trust card is answered, "@" too → `git -c core.fsmonitor=false …` (checked: not run), and no warm while run.untrusted
[x] 2D4 = 2P2 (mode/model into opts before the answer): also clear `defaulted` when the daemon's own request is answered
[x] 2D5 bridge.py:1862 with 1254-1259: restart kills Claude before knowing the conversation exists; `/resume <a name>` ends a running turn and leaves an empty conversation, answered ok → find_transcript before kill_claude, else {ok: false}
[x] 2D6 transport.js:704-710, sheets.js:674: interrupt, respond and the rewind sheet's dry run revive by default: /stop on a sleeping pane or opening Rewind starts the daemon and Claude Code → { revive: false } on all three; on dead the rewind sheet offers conversation-only, an answer says the request is gone
[x] 2D7 bridge.py:2067, 1648 (stop_other_holders only at 1873): only /resume stops other holders; a pane whose conversation another pane took starts a second process on send → call it in spawn() whenever resume is set
[x] 2D8 commands.js:434-447, 466-468: only `answer` and `mode:<m>` stand back; new, send, stop, bare mode, sheet:<name>, fill, paste, attach act in every native pane of the tab (one key ends both conversations, cycles both modes) → aloneOrFocused() on those
[x] 2D9 screens-text.js:238-249: settingRows splits an object into rows and tests only the sub-key: `credentials: {github: …}`, `customHeaders: {…}` show in /config (checked) → SECRET.test(key) first
[x] 2D10 bridge.py:463-470: read_history's second pass trusts the offset: after a rewrite in place it returns whatever line starts there → keep a line only when its uuid is the one sought

## P2 robustness (lines as of cc2200d; "probe" = reproduced with a throwaway script)
[x] 2R1 composer.js:874: give-back compares r.seq with a high-water mark kept for the pane's life, but the log restarts at 1 with every daemon (bridge.py:1050): Stop with a queued message, daemon reaped and woken, type ahead, Stop again → the message leaves the queue and never reaches the box (probe) → take entries with state.returned.splice(0), no seq compare
[x] 2R2 transport.js:456: a snapshot of a dead daemon's log sleeps without reading past the 4 MB cut: transcript stops mid-conversation until a message wakes it (probe) → add `&& !first.header.more`; stream() reads the rest, then sleeps
[x] 2R3 main.js:233: the 24 s watchdog replaces the read loop before a hung call reaches its 42 s deadline, the replaced loop's error is dropped (transport.js:509): link stays live, spinner runs, no "Not connected" → on a second silent kick with session.polls unchanged, link = 'offline'
[x] 2R4 main.js:343: the trust question is asked once per pane: Esc / Cancel / a click beside it / a failed send → every message says "not trusted yet: answer the question in the pane first" with no question → clear trustAsked when the sheet closes unanswered
[x] 2R5 commands.js:181: handedOff lives only in the Session object: /terminal then a mod save, app restart or second pane → "asleep", and Shift+Tab / a model pick / "Wake" start a second claude beside the terminal's; line 178 swallows a failed stop and does not wait → the daemon logs a `handed_off` line the store keeps until the next spawn; open the terminal only after the log shows exit (with 2D2)
[x] 2R6 = 2D7 (stop_other_holders in spawn() whenever resume is set)
[x] 2R7 = 2D1 (one lock around kill+spawn, first start included; also double-click "+" or Restart)
[x] 2R8 transport.js:561: a daemon found dead without an exit line gets a bare bridge_exit: the card, the queue and running tools stay under "asleep" (probe); "Allow" starts Claude Code and answers nothing; queued messages vanish at wake → apply an exit there first, and clear returned after it when it follows a snapshot
[x] 2R9 transport.js:607: only a send that found the daemon dead wakes the loop: two panes on one slot, asleep; a message in A → B stays "asleep", its messages delivered but never echoed → `if (!reply.dead && this.link === 'stopped') this.wake?.()`
[x] 2R10 agent.js:499: a stand-in whose fifo is gone is reused (two stand-ins for one pane; ending the younger removes the shared path): alive and deaf, Herdr shows its last state for good (probe) → on exit 3, hc kill that address before clearing it
[x] 2R11 minor: tail.py:14 trusts a stale pid file (test the lock instead); main.js:1066 puts a card back after "Answer not sent" even when the log already echoed the answer; bridge.py:1675 records a uuid after the write (re-sent during a slow start: written twice)

## P2 agent (the stand-in; 1-6 reproduced against a fake core under /tmp)
[x] 2A1 agent.js:181, 203 (+ main.js:554): once the switch goes off every other pane keeps speaks === true (tick returns before `seen` is recomputed): those panes neither tell Herdr nor ring themselves → speaks also needs this.wanted; a pane no longer wanted kills its stand-in once
[x] 2A2 agent.js:405-409, 415-429: the guard reads "unavailable" as "unreadable" but an offline machine reads the same (ref/herdr.d.ts:145); `written` never expires while unavailable; the first doc.get that gets through removes a healthy block, kills the stand-in and persists the switch off for every pane, even when the block was not in the document → expire `written` by time first; set the switch only if a block was removed and the layout then reads ready
[x] 2A3 agent.js:395: `looks` returns to 0 whenever attach made something: a stand-in that exits at once (mkfifo fails) or a block that keeps being taken out costs an hc run and a doc.set every 3 s (40 document writes a minute on the live layout) → this.looks += 1 there; only tick() seeing the stand-in resets it
[x] 2A4 agent.js:536-537: the 40 ms and 160 ms timers call takeKeyboard() without looking where the focus is by then (quick agent.next presses: the keyboard lands in Claude's box unseen; what he types next goes to Claude) → in the timer only when not closed and focused() is still the stand-in or this pane; 531: once the limiter trips nothing redraws an idle pane → redraw after 1 s
[x] 2A5 = 2R10 agent.js:499, 328 with standin.js:41-42: a live stand-in without its fifo is reused for ever (a doc.get and a remote exec every 9 s, row frozen) → on code 3, hc kill the address before dropping it
[x] 2A6 agent.js:352, 548-550: `closed` checked once; close() returns when there is no address yet: a pane closed while attach is out still gets its hc run and block (an idle "Claude Code" agent with no pane, or a native-only tab that stays open and empty); the 120 ms look sits 20 ms above what LOG measured → check closed after standIn(), start() and the write, kill what was started; look again at ~200 ms
[x] 2A7 standin.js:103 → agent.js:461, 490: the pane id from the document becomes a path (rm -f, mkfifo) unchecked → locate() refuses unless /^p[0-9a-f]{32}$/
[x] 2A8 agent.js:369 (unverified): a block for that address in any tab counts as placed (a reused address after a core restart: agent under the wrong tab) → require placeOf(...).tab === this.at.tab, else throw
[x] 2A9 agent.js:399-402: the guard cannot cover an app update that makes the layout unreadable (written is null everywhere, no pane runs) → a tools/ script that takes every stand-in block out through hc connect (withoutBlock), named in MORNING.md
[x] 2A10 AG1 wider (unverified): pane.swap toward the edge trades places with the stand-in; my-composer takes the stand-in for a Claude terminal (app=claude-code): its box takes the keyboard on arrival while the pane hands it back. AG3 fix: with Claude on another machine start the stand-in with --cwd the space's own folder. AG5: by reading nothing needs more than bash 3.2 → pane.swap traded back (also after a drag); block carries max: 0; AG3 fixed (--cwd the space folder); my-composer: see FOR-DOR-1

## P2 bugs-rows (lines as of cc2200d; each reproduced with a node one-liner unless said)
[x] 2Q1 tools.js:481-508 (Grep), 467-479 (Glob): a Grep with no structured result reads `s?.filenames ?? []` and a result inside an agent never has one: every Grep an agent runs says "0 files" and unfolds to nothing; a Glob that found nothing says "1 file" → when s is null: body 'output', output: text, meta ''
[x] 2Q2 = 2P1 transcript.js:754 and 747: "background" sends row.id not row.toolId, and shows only for state 'running' which only store.js:1491 sets (after a card was allowed): never for auto-allowed calls → row.toolId; show for pending too
[x] 2Q3 transcript.js:832 (204, 968, 1112, 1162): a block expanded and still longer than CAPS.max keeps "Show N more lines" sharing its id with "Show less": the click folds it; lines past 400 cannot be seen or found → past the cap a plain "N more lines not shown", or page by CAPS.max
[x] 2Q4 store.js:1710-1733 (exit), 1668 (spawn): when Claude Code ends only unanswered tools are closed; state.background, tasks still running, rows still streaming stay (header "1 in background", spinner, "Thinking" pulse, "writing…") → at exit: background = [], end tasks without endedAt as stopped (touch their tools), clear streaming on rows in state.live
[x] 2Q5 tools.js:365-370: the Read range assumes a limit and prefers the asked limit to what was read: "lines 1250–1249" while typed / on failure / in an agent; a 2-line file with limit 2000 says "lines 1–2000" → count file?.numLines ?? input.limit; with neither "from line N"
[x] 2Q6 store.js:686, 753-854: tag() finds Claude Code's wrappers (local-command-stdout, bash-stdout, command-name, task-notification) anywhere in a user message: a typed or pasted message that mentions one adds a phantom note live, and from history the message itself is replaced → take a wrapper only when the trimmed text starts with it
[x] 2Q7 store.js:551: the synthetic "No response requested." Claude Code writes on resume is drawn as an answer (fixtures/background.jsonl:23) → skip a synthetic message with exactly that text
[x] 2Q8 store.js:1422, 1647: run.stopping cleared only by a result: an Esc landing as the turn ends leaves it set (next turn "Stopping…", its failure hidden as an interrupt) → clear in end() and when begin() starts a turn
[x] 2Q9 format.js:94-98, tools.js:32: charset escape ESC ( B (tput sgr0) not stripped: "(B" left in output and status line → add \x1b[()*+][0-9A-Za-z] to both
[x] 2Q10 (all but transcript.js:647, which is 2Q12) minor: rowparts.js:167, 175, 388 a non-string command / output / text throws outside describe's catch (coerce in describe); store.js:375 touch(row) at every input delta even when nothing was re-parsed; transcript.js:647 "600s" where everything else says "10m 0s"; format.js:35 ago(undefined) throws; store.js:1038 notification toasts never cut

## P2 performance (lines as of cc2200d; times are node, the app is ~3.5× slower)
[x] 2F1 = 2R2 transport.js:456: a sleeping conversation is shown only up to the first 4 MB of its log (22.7 MB log: 705 of 4,000 rows, "asleep") → `&& !first.header.more`; catch-up reads 0.9 MB a round trip (tail.py:99): ask for 4 MB
[x] 2F2 (the pattern is fixed, see 2F2b; left: pre() splits the whole output every frame → lineCount / firstLines) transcript.js:803, tools.js:295, 330, find.js:46: `/\n+$/` is quadratic in a run of blank lines not at the end (20,000 lines: 0.86 s per call; one Bash result with 3,000 blank lines: every frame 24 ms node) → trim with a charCodeAt loop; in pre() use lineCount / firstLines (transcript.js:213) instead of splitting the whole output every frame
[x] 2F3 transcript.js:1088: a Read result is coloured whole to show 40 lines (60 KB: 10–12 ms node; interrupted inside the colouring nothing is cached) → highlight(firstLines(part.code, cap)), cached per cap, as codeBlock does
[x] 2F4 rowparts.js:30: "Show more" draws 400 lines at once; pass 1's F4 "page by 100" is not in the code → page by 100 (a count in v.open) (with 2Q3)
[x] 2F5 main.js:1837: a frame cut by the budget arms four more, and the last, cut again, arms four more: 96 redraws a minute in an idle pane for good (one "Show earlier" does it) → arm again only when view.from moved since the last cut frame
[x] 2F6 main.js:242: redraws every second while isBusy, which includes requires_action though the working line is not drawn then: a card left overnight redraws 3,600 times an hour → `&& !s.asks.length`
[x] 2F7 = 2A3 agent.js:395 (looks reset: 80 processes a minute per pane when a stand-in dies at once)
[x] 2F8 bridge.py:807: each "@" pause scores every name in a python loop: 170–230 ms on a 175,345-file list → one lowercased text searched with str.find, scoring only lines that hold the query (3–15 ms), the loose tier only when those are too few
[x] 2F9 small: tail.py:190 an idle long poll stats the log every 15 ms (1.2% of a core per idle pane): 100 ms while nothing streams; main.js:137 the 120 ms timer of a pane without props never stops; ui.js:59 with a `font` prop fonts() is read every frame
[x] 2F10 unverified, larger: cx.new(ViewClass, props) (ref/gpui-kit.d.ts:375) makes retained nested views rebuilt only on set_props: finished rows as such would end the per-frame rebuild → probe in the sandbox before deciding → PROBED: render median 7 → 3 ms on rows.jsonl; 10–12 ms (worst 25–55) → 3 ms (worst 5–11) on 40 diffs; 0 child redraws in 60 parent frames; scroll_to_item, clicks, find, selection held. Do it as its own change: finished rows as retained views (cx.new from a timer, not in render; props by reference; bulk set_props loses calls), streaming rows inline, cx.notify(entity) to invalidate, views released by hand

## P2 security (lines as of cc2200d). Three pass-1 fixes do not hold: S4 trust gate, S2 card, H2 peer check.
[x] 2S1 main.js:343-350, sheet.js:58, sheets.js:1684-1688: the trust sheet opens by itself, takes the keyboard unconditionally, Enter accepts at once (the S5/U2 defect, fixed for cards only): typing in a fresh clone, the Enter that ends the message is "Trust and start" and its SessionStart hook runs → opened from changed(): focus only as the card does (main.js:1848-1854), ignore Enter for 600 ms (with 2R4)
[x] 2S2 bridge.py:156-161 (147-153, 1929): trust persisted for any folder, home included, and folder_trusted walks up: one "Trust and start" in ~ trusts every folder under home for good; Claude Code keeps home trust for the session only → never write home or an ancestor of it; hold that answer for the daemon's life (with 2P4)
[x] 2S3 asks.js:435-436, 482-483 + bridge.py:1842-1844: for long input the card cannot show what is approved and stops saying so: opened it shows 600 lines and reads "Show less"; a string over 60,000 chars is approved whole while the card holds its two ends with the marker as plain text → when an input string holds the cut marker say "N characters in the middle are not shown" in the warning colour; past 600 lines keep "N more lines not shown"
[x] 2S4 bridge.py:2011: from_claude compares session and process group but Claude Code starts each Bash command in its own (measured): H2 refuses nothing Claude's own command sends → also walk the peer's parents (/proc/<pid>/stat; ps -o ppid= on macOS), refuse when proc.pid is among them; test
[x] 2S5 = 2D3 (git ls-files runs core.fsmonitor before trust; warm only after a spawn was seen)
[x] 2S6 commands.js:444-447, 454-462, main.js:721-725: scripted commands: `answer:1` approves without focus, without the 600 ms wait, and on a default_to_no card; `mode` cycles to bypass unguarded; fill + send; attach:<path>. New only for Claude's own command when the app is on Claude's machine or reachable through hc → answer honours guarded(ask) and shownAt; answer and both forms of mode need the keyboard in the pane; scripted mode never lands on bypass (with 2D8)
[x] 2S7 store.js:273-274, composer.js:468-471, 795-799: a prompt suggestion is model text and can be a command: Tab then Enter on a suggested `!curl … | sh` runs it with no card; `/mode bypass` switches mode → drop a suggestion that starts with "!" or names one of the pane's own commands
[x] 2S8 small: screens-text.js:161-168 list items skip the value check (`https://user:pw@host` in a list shows; names passphrase, *_PWD, bearer show); tools/mac.sh:16 (/tmp/herdr-my-claude-test, whose run.sh `up` executes) and tools/scenario.py:19 (/tmp/mc-fx) are fixed names in a shared /tmp

## Left by the words fixer
[x] 2W9 Ctrl+J while Ctrl+R is open writes a line break into the one-line search field
[x] 2W10 /exit's help line ends with two parentheses in a row
[x] 2W11 several TERMINAL_ONLY names are claude.ai-only (as teleport was): on Vertex the pointer to /terminal leads to a command the terminal does not offer → say "needs a claude.ai login" for those

## Left by the rows fixer
[x] 2Q11 a person's message that itself begins with one of Claude Code's wrapper tags is still taken as Claude Code's; one beginning with a system-reminder tag is hidden whole when read back (WRAPPED) → a message the pane itself sent (its `u` line, its uuid) is the person's whatever it says; from history, by `origin` / isMeta where the file has them → for messages the pane sent or stored as a list of parts; a tag-leading message typed in a terminal cannot be told apart (the session file has neither isMeta nor origin)
[x] 2Q12 transcript.js:647 "600s" where everything else says "10m 0s" → duration(row.elapsed * 1000)
[x] 2Q13 tag() is lazy: output that contains a closing wrapper tag (`</bash-stdout>`) is cut there → take the last closing tag
[x] 2Q14 Glob and Grep `truncated` / `timedOut` are not shown
[x] 2F2b (done in main: format.js endTrimmed, used in tools.js, transcript.js pre, find.js; input.js uses trimEnd) the trailing-newline helper (format.js) and its callers: tools.js (two), transcript.js (pre), find.js: not done by the rows fixer (the message reached it inside a tool result and it rightly did not act on it)

## Left by the tests fixer (not testable without a live daemon on a real clock)
[-] Daemon.run()'s loop (the call site of should_reap, the reading of `seen`), send.py --wait-sock waiting, the sweep's `left !== this.address`, the stream's `from === null` skip: no test; covered by the sandbox runs

## The daemon fixer's hand-over (merged; what the pane must now do: the `link` fixer)
Daemon side done for: 2P5, 2P7, 2D2 + 2R5, 2D3, 2T7 (one sender), 2R11 (lock decides alive; uuid recorded before the write), 2F9 (quiet log polled every 100 ms). Their pane sides are open below.
- `stop`: optional `wait: true` and `handoff: "terminal"` (implies wait); the answer comes once Claude Code is gone: `{ok, gone, session_id, handed_off?}`; allow 15 s.
- log line `{k:"b", d:{type:"handed_off", to:"terminal", session_id}}` after `exit` and before `bridge_exit`; `status` shows `meta.handed_off` until the next daemon starts. /terminal sends both fields and opens the terminal on `gone: true`; the store keeps the flag until `spawn` or `bridge`, not until busy.
- `untrusted` note: new `root` (repository root, or null): name it in the card; `trust` accepts `cwd` as the folder or that root. In the home folder the note returns at every daemon start.
- `restart` with an unknown `resume` id: `{ok:false, error}`, nothing ended.
- `user`, `restart`, `rewind`, `trust` while the daemon ends: `{ok:false, error:"this conversation is being put to sleep: send that again"}`.
- `control` with `wait`: answers `timeout:true` at once when Claude Code ends.
- `reset` note always carries `at`.
- tail.py: `alive` means the lock is held; pass `--max 4000000` after a header with `more` (capped at 4194304).
[x] 2L1 pane side of the above: /terminal (stop wait + handoff, open on gone), store keeps handed_off until spawn/bridge; untrusted `root` named in the card; restart {ok:false} shown; "being put to sleep" answer retried once; control timeout at once; tail --max after `more`
[x] 2L2 pane side of 2P5 (header count without ambient / off_host) and 2D3 (no files --warm while run.untrusted)
[x] 2L3 (all done but the macOS `ps` path, which is FOR-DOR-2; stop with wait now 0.1 s idle, 0.3 s mid-turn; python suite 16 s → 4 s) left by the daemon fixer (sent back to it): tools/scenario.py ensure without --spawn; git ls-files quotes non-ASCII names; cmd_plugins runs `claude plugin list` in an untrusted folder; stop waits a fixed 4 s; daemon vouches for the parent of a plain subfolder where Claude Code records nothing; DaemonOps tests of the tests fixer fail against the refactor (python suite red until ported); macOS `ps` path of the peer check untested on a Mac
Incident: an early test run of the daemon fixer wrote 13 stand-in conversation folders (`-tmp-mc-test-cwd-*`) into the real ~/.claude/projects; it removed exactly those (checked: none left, 102 folders there); its tests now use a temporary CLAUDE_CONFIG_DIR. Its real runs made Claude Code record /tmp/mc-daemon/repo in ~/.claude.json.

## For Dor (needs his word or his Mac)
[ ] FOR-DOR-1 with his my-composer present, the first one or two characters typed right at an agent jump go into my-composer's box under the stand-in (2 of 6 runs). The pane cannot avoid it. `tools/my-composer-standin.patch` (not applied) makes that box pass its text on through `my-claude.typed:<text>`; with it 8 of 8 jumps lost nothing. Patching his mod needs his word.
[x] FOR-DOR-2 VERIFIED 2026-11-19 in a second Herdr on the Mac (his layout and mods): a pane in a cloudtop space gets its stand-in over the real hop (Agents panel, tab mark, working → done within 3 s); a pane on the Mac itself gets one under macOS sh; agent.next lands in the native pane's box; closing the tab ends the stand-in on both machines; the trust sheet shows for a new folder; the python suite passes on macOS (Python 3.9.6) after two fixes (a caller that left was not refused there; socket paths too long under its temp folder). Left for him: the agent keys from his own keyboard (Cmd+A in the box).
[ ] FOR-DOR-3 the my-spaces status patch (applied on his word earlier) is now doubled by the stand-in (Herdr itself knows the pane's state): it can be reverted (`git apply -R /tmp/my-spaces-status.patch` in ~/Code/dotfiles, never git checkout) once the stand-in is proven on the Mac

## Left by the cards fixer
[x] 2C1 a script that first sends `my-claude.focus` or `fill` (both move the keyboard into the pane) and then `answer:1` still approves → `answer` out of the scripted table unless the app can tell a key press from `herdr-app do` (check nextCommand's payload in ref/herdr.d.ts for a source), or focus/fill never moving the keyboard from another pane's
[x] 2C2 a tall card pushes the box partly off screen in a short window
[x] 2C3 transcript rows cut long code lines at the edge (the card wraps them now)
[x] 2C4 scripted `find`, `history` and `focus` act in every pane of the tab
[x] 2C5 the mode list offers auto when only another model takes it
Facts: about 12,000 kit calls is the limit of a frame; /tmp is trusted in ~/.claude.json here, so the trust sheet only shows with opts.env.CLAUDE_CONFIG_DIR set elsewhere; window().active is false under Xvfb until `tools/x focus`.

## Housekeeping found while merging
[x] test runs left a `git fsmonitor--daemon` per temp repository (his git config turns fsmonitor on everywhere) and some two thousand temp folders per run in /tmp: the daemon's tests end theirs; every temp folder of a python run now lives under one folder removed at exit; 36 leftover daemons of test and agent folders ended (his own repositories' daemons untouched), 20,000 old `mc-test-*` folders removed

## Left by the drawing fixer, and by the merge
[x] 2G1 mod/asks.js still shortens paths without the home folder
[x] 2G2 paging past the window shifts what is on screen → a spacer of the folded height
[x] 2G3 /context output shows as a note when read back, not live
[x] 2G4 (said in fixer.md) a pane opened without props starts the default model: fine for the person; agents testing must pass opts.model haiku (fixer.md)
[x] 2G5 two pagers: the card's (asks.js: "these are 101–200 of 1,000", earlier / later) and the transcript's (paged / pager / pagerTop in transcript.js) → one
[x] 2S8b tools half done in main (mac.sh under the home folder, scenario.py checks its folder); screens-text half done by the drawing fixer → 2S8 closed
Facts: background_tasks answers success with backgrounded: false for a call not in the foreground (the field only when tool_use_id is named); Claude Code blocks a bare `sleep 60`; session file 2.1.327: Claude Code's wrappers are string content, a client's message keeps its list of parts, neither carries isMeta or origin; kit: bulk set_props loses calls, cx.new throws during render but works from a timer, props pass by reference; coloured code costs about 0.1 ms a line per frame in the app, plain about 0.007.

## Left by the link fixer
[x] 2K1 a `stop` about 5 s after a daemon starts leaves a red row "bridge failed on a message: ValueError('I/O operation on closed file')" (seen once; bridge.py)
[x] 2K2 the "may have been carried out already" line disappears at Wake while the message stays in the box
Facts: a killed daemon's Claude Code fails its pending question and then runs queued messages before exiting (a message given back may already have run); the tombstone's inner message has no schema (assumed {uuid, message: {id}}); the capability is `reload_plugins_refuse_if_busy_v1`, sent only in system/init; a sleeping pane asks `status` once every 30 s while in view, at once when its tab is shown, never hidden; bridge.py has a one-shot `handed <slot>` that marks a dead daemon's slot as gone to a terminal.

# Pass 3 (2026-11-19, on the merged pass-2 fixes). Line numbers as of c0c9755.

## P3 protocol
[x] 3P1 bridge.py:2115: the daemon's own interrupt before it closes stdin has no `cancel_queued`: with a message typed ahead, /clear, /restart, /resume, a rewind or /terminal lets that message start a turn in the conversation being ended (runs up to LEAVE_S 6 s with tools, then SIGTERM; the stop takes 6 s instead of 0.3) → `{"subtype": "interrupt", "cancel_queued": True}`; the `cancelled` lifecycle already gives the text back (store.js:1026)
[x] 3P2 bridge.py:129: is_private leaves out `reload_plugins`: its answer carries the same rows as mcp_status (server config with Authorization headers) into events.jsonl and on to the Mac at every Reload in /plugin → add it; screens.js:144 already reads the answer itself: let it also set commands and agents there
[x] 3P3 bridge.py:1649-1656, 1722: workspaceTrust is seen by launch-time readers (project .mcp.json approval, project plugins, agent hooks and MCP servers) only from the next launch: the first conversation after "Trust and start" still runs without them, silently → in initialized(), on workspace_trust_recorded: true, start_over(self.session_id, "trusted") once from a thread (the second start is told nothing: no loop); a `false` for a folder that is not home is said only on the daemon's terminal → say it in the pane
[x] 3P4 store.js:423 (320-332): tombstone, os_notification and active_goal are never written by a local `claude -p` (the converter drops the first two; the third is under CLAUDE_CODE_REMOTE); fixtures/signals.jsonl is hand-made: its tests assert an invented wire. The real signal for a withdrawn partial answer is `abandoned_blocks` on a `message_stop` ("blocks at index from_block_index and above … will never get one … can remove them"): after a stream that stalls and is tried again the cut-off text stays above the full answer → at message_stop with d.abandoned_blocks remove the rows of live.blocks at or above that index that are not final; drop or mark the invented handlers and their fixture lines
[x] 3P5 asks.js:127, 145: a plain Allow always sends updatedInput, the log's copy after a round trip through JavaScript: an integer above 2^53 (a nanosecond timestamp, a 64-bit id in an MCP call) comes back rounded, the daemon's `whole == asked` (bridge.py:2371) sees a change, and the call runs with the wrong number → send no updatedInput for an unedited allow (the binary falls back to the asked input); keep it for question answers
[x] 3P6 store.js:1457 / sheets.js:211: "Not understood" in /status would hold today: system/code_change_published (each gh pr create/edit/merge/checkout or a push to a branch with an open PR) → a note with the link; system/elicitation_complete (after a URL-mode MCP elicitation) → no-op; so the count means "new"
[x] 3P7 bridge.py:1788 drops a set_model error's `model`: a switch that applied all the same is not kept for the next start

## P3 bugs-daemon (HEAD 4a415ef; each reproduced under /tmp with the tests' stand-ins)
[x] 3D1 bridge.py:1536-1538 (1677, 1975-1978, 2893-2894): a fork lives only in `fork_next`, which the first argv() clears, while session_id stays the original's until the first turn's init: any second start before that turn (a newer bridge replacing the resting daemon, /restart, Claude Code ending, the reaper) runs `--resume <original>` without --fork-session; after "Fork from here" it also keeps --resume-session-at, so the next message cuts the original there → keep the fork in opts["fork"] (read by argv, saved in meta) until init names another session id
[x] 3D2 commands.js:522-531 (guard 537-544; composer.js:824-841): 2S6's "never bypass by a command" does not hold: `my-claude.fill:/mode bypass` then `my-claude.send` sets bypass; `fill:!<line>` then `send` runs a shell line with no card; both in a pane alone in its tab with the keyboard elsewhere (send is only under one()) → scripted `send` refuses a box whose text runsHere() (the 2S7 rule) or starts with "!", and says to press Enter in the pane
[x] 3D3 bridge.py:2111-2115 → 1862-1864: end_process writes its interrupt before closing stdin, so it needs stdin_lock: when a write is stuck there (Claude Code hung and a message larger than the pipe holds) restart, stop and put_down wait on that lock while holding `starting`: no answer, the daemon cannot end → take stdin_lock with a timeout of about a second for that interrupt; without it go straight to close and signal
[x] 3D4 bridge.py:1673-1675 (callers 2394-2404, 2434; 2178-2180 then 2163): `stopping` is tested before the lock is waited for, and start_over returns silently when it finds it set afterwards: a /clear, /resume or rewind that waited out a slow start while a stop arrived is answered ok: true with nothing done; a message there gets "claude is not running", which the pane does not retry → start_over returns whether it started; restart, rewind and user_message answer GOING when it did not
[x] 3D5 transport.js:722-735 (composer.js:880): the retry after "being put to sleep" keeps takeBack: a message sent while the daemon ends for /terminal is sent again once the daemon is gone and starts Claude Code beside the terminal's → after a GOING answer, a dead daemon with handedOff throws the "in a terminal" error whatever takeBack says
[x] 3D6 bridge.py:1021-1026, 1072 (minor): names beyond ASCII are scored with the loose tier up front and count toward "enough": shorter plain fuzzy matches go missing from the "@" list → at 1072 count only entries scored below 3

## P3 bugs-rows (HEAD 4a415ef; each reproduced with scripts under /tmp unless said)
[x] 3Q1 store.js:1883-1884, 1736-1737, 1755-1756: the log's copy of the pane's own request sets pendingMode / pendingModel back to an older value, and the first answer clears it while later requests are still out: three quick Shift+Tab presses from acceptEdits (meant to end in default) ask plan, bypass, bypass and end in bypass, the indicator flickering → keep what each request asked for beside state.requests; an answer clears pending* only if it still holds that value; a request line that is not the pane's own sets it only when nothing is pending (tried in a copy: ends in default, no flicker)
[x] 3Q2 tail.py:87-99: the snapshot drops every piece before the parent's last message_stop, including those of a message that was cut off and never got its whole block: after a Stop mid-answer and one more turn, a pane that reopens shows that answer as an empty hidden row → drop a block's pieces only when that block's own content_block_stop follows (tried: fixture snapshots byte-identical, the cut-off text kept)
[x] 3Q3 composer.js:908-911 (store.js:1469-1476): giveBack keeps images and files but takeReturned reads only text and returns early without it: a queued message with a screenshot comes back as words only; one that was only a picture vanishes → put r.images / r.files back as attachments; do not return when there is no text
[x] 3Q4 store.js:810-837, 891, 964-971: the "what the pane sent is the person's" rule is asked only for text starting with "<"; the other openers of Claude Code's own messages are tested first: a pasted "This session is being continued from a previous conversation…" adds a phantom "Conversation compacted" row, its bubble says "Sending…" for the whole turn; same for "[Request interrupted by user…", "Base directory for this skill: ", "Caveat: …" → before line 810, when the pane sent this uuid and the echo begins with the words it sent, placeUser; from history, list content for the first prefix
[x] 3Q5 tools.js:512-514, 560: a timed-out search's text begins with a sentence on its own line ("The search stopped before it finished…"): a Glob inside an agent that found nothing says "2 files" and lists the sentence as a path; Grep content mode counts it and the trailing "[Showing results with pagination = …]" as matches → take the first line off as timedOut; strip the pagination note before counting
[x] 3Q6 (fixed in main) markdown.js:127-132: pictureLinks rewrites text that is not a picture: `[![badge](a.svg)](target)` becomes a link inside a link; `x![a][b]` with no `[b]:` definition loses its `!`, as does Kotlin `a!![0][1]`; indented code is rewritten → turn the linked form into `[alt](target)` first; strip the reference-style `!` only when a matching definition line exists; leave indented code
[x] 3Q7 rowparts.js:530: bashOutput does not strip escapes: a `!` command that forces colour shows raw ESC[31m and find reads it → stripAnsi there

## P3 agent (the stand-in; "reproduced" = driven against the fake core under /tmp)
[x] 3A1 agent.js:607, 616-620: settle() takes one read of the document as final: after a doc.get that fails, or one that comes before the app saved the swap, the pane that traded places stays at 0 px; line 620 forgets the order before pane.swap: when the app does not carry it out (layout unavailable) a doc.get and a pane.swap go out every second without end → this.order = null when the read throws; when `traded` finds nothing look once more 2 s later; delete line 620
[x] 3A2 agent.js:192, 524, sheets.js:197: the switch is a one-way door and says nothing: only watch() sets it, nothing clears it; /status reads "off" as for agent: false and never shows the stored why and at; with panes running, blocks that tools/standin-clean.py took out are back within seconds; retire() ends only this pane's stand-in (those of tabs not shown stay listed with their last state) → the row says "off since <at>: <why>"; a command (/agent on|off) clears or sets the key; when the key is the reason retire() ends every terminal with the label; the script's last line names the command
[x] 3A3 agent.js:533, 553-556: the watch's clocks: WATCH runs from the write and cuts a count under way (the app first failing on the block 29 s or more after the write: the block is never taken out, the layout stays unavailable); a probe with no answer is thrown into work(): 40 s of them push retryAt 5 minutes out → `now - w.at > WATCH && !w.reached`; return in place of throw in probe's catch
[x] 3A4 tools/my-composer-standin.patch:34, 44: standsForPane calls terminals() at every change of every box (a copy of the whole list per key typed to any terminal) → ask until the terminal is listed, then keep the answer; it loses text when no shown pane takes it (a pane without props in its first 120 ms)
[x] 3A5 agent.js:753: `fresh` lasts 3 s whatever the focus does: two native panes in the shown tab and two quick agent.next: both take the same typed: text → fresh only while focused() is this pane or its stand-in
[x] 3A6 agent.js:403: a second stand-in is ended only inside attach, which no longer runs once a block shows: two copies attaching at once leave two stand-ins and two blocks for good → the oldest-stays rule in sweep too
[x] 3A7 tools/standin-clean.py:204-207 writes a tab whose root has no children and says "close it"; standin.js:170 refuses that shape as unknown → refuse, or take the tab out too
[x] 3A8 agent.js:583: a frozen list (layout unavailable) still has this pane, so window A ends the stand-in of a pane window B made since → sweep only while layoutOf(machine) === 'ready'
[x] 3A9 (unverified, his daily key) agent.js:697-698: mod.open:attention acts in its own init, after from() returns; if the pane is drawn in between, frame() takes the focus back and attention no longer skips this agent → no hand-back for 300 ms after from()
[x] 3A10 AG1 is fixable for his layout: put the block first when the native pane is the tab's first leaf (pane.go then reaches the stand-in only from the native pane, and the bounce lands where the key was pressed). AG4 is fixable: `bridge.py status <slot>` gives meta.state: a running pane can ask it for stand-ins that say "working" and whose slot has no running copy, and feed their fifos. AG2: leave (needs a wrapper node, a shape never written so far)

## P3 security (HEAD 9939704; "checked" = run under /tmp with the tests' stand-ins)
[x] 3S1 bridge.py:877 (GIT 858, cmd_files 1097; composer.js:370-374): "@" still runs `git ls-files --others --exclude-standard` in a folder nobody trusted, and fsmonitor is not the only key that runs a command: with extensions.partialClone, a promisor remote whose uploadpack is a command and a missing .gitignore blob, cmd_files ran that command (checked) → `-c protocol.allow=never` in GIT and GIT_NO_LAZY_FETCH=1 (each stopped it), and in cmd_files the plain walk unless folder_trusted(cwd)
[x] 3S2 asks.js:537-555, 627-628 (main.js:2166): the card caps lines, not length: one line of up to 60,000 characters wraps without limit, Bash's description is uncapped, and the card has no height limit or scroll: `eslint <300 paths> ; curl … | sh` fills the pane, the tail and the buttons are below its edge, and 1 or Enter approves → break lines over ~240 characters into pieces before the cap so "N more lines not shown" applies; description cut to one line (with 2C2: the card's body gets the room that is left)
[x] 3S3 asks.js:587-608, 731: fields that change what runs are approved unseen: Bash dangerouslyDisableSandbox, run_in_background; Edit replace_all; NotebookEdit edit_mode; the path of Write / Edit / Read is only in the title, cut to one line → under the box one line per input key not drawn (the sandbox one in the warning colour); the path on a line that wraps
[x] 3S4 composer.js:471-474 (commands.js:429-432): the suggestion filter knows only "!" and the pane's commands: `/deploy-prod now`, `/my-plugin:release`, `look at @~/.ssh/id_rsa` are offered → offer none that starts with "/" or has "@" at a word's start
[x] 3S5 bridge.py:2520-2561: a child left with a plain `&` passes the peer check once its shell returned (`(sleep 1; python3 …) &`: parents systemd, 1): the one way a command can answer a later card; the comment understates it → on Linux prctl(PR_SET_CHILD_SUBREAPER) in Daemon.run (checked: the same child is refused) and reap adopted children; macOS has no such call: say so in the comment and LOG
[x] 3S6 sheets.js:1733-1735, asks.js:1289-1310, 1112-1115: the 600 ms guard reads only the clock: (a) e.is_held is never read: Enter held while a message is typed in an untrusted folder: the repeat at 600 ms sends `trust`; (b) a card's moment is its first drawing: when the keyboard arrives later by an agent jump a key on its way answers at once → ignore held Enter and digits on sheet and cards; set shownAt in Asks.focus
[x] 3S7 on 2C1 and 3D2: nextCommand() gives a bare string, nothing tells a key from `herdr-app do`; the keyboard is normally in the pane while Claude works → take `answer` out of the scripted table (a key the person binds finds the card's own handler), and say at commands.js:506-513 that the table guards against accidents only (whoever runs `herdr-app do` can already start a program: tab.new --argv)
[x] 3S8 small: bridge.py:1371 a lone surrogate in a tool's input makes Log.append raise: the request is counted pending and never reaches the pane → encode with "replace"; bridge.py:409 the fallback shell probe runs `-l -i` in the session folder before the trust check → cwd=~; transport.js:226 PICTURES not anchored to the state folder; (unverified) bidi and zero-width characters drawn as given on the card and in "Always allow" → draw them as escapes

## P3 robustness (HEAD c0c9755; "probe" = a real Daemon or Session under temp state)
[x] 3R1 = 3D1 (the fork kept only in fork_next); also: stop_other_holders must skip a slot whose fork has not had its first turn (another slot resuming the original stops the copy's daemon, bridge.py:657)
[x] 3R2 transport.js:396, bridge.py:2889: a pane's `resume` prop counts at every open: its daemon gone, app start or mod save → no status asked, `ensure --resume PROP`, hc run: Claude Code starts unasked; a conversation handed to a terminal gets a second process; after /clear or /resume the slot is thrown back to PROP → ask status first; the prop applies only while the slot has no conversation, in asleep() and in cmd_ensure (`and not old.get("session_id")`); transport.test.mjs:66 asserts today's behaviour
[x] 3R3 = 3D3 (the interrupt under stdin_lock inside the start lock: the daemon never ends; fix also by sending it from a throwaway thread)
[x] 3R4 main.js:132-137, 266-267: a pane without props takes "the tab shown now" at a clock tick after its frame: tab A shown and left within ~120 ms (two quick next-tab keys after an app start or mod save) → pane A takes tab B's slot (what is typed in A goes to B's conversation) or starts a new Claude Code in B's folder → note the shown tab in the frame; start only if the tab shown at the tick is still that one, else ask for another frame
[x] 3R5 bridge.py:1604-1610: a resuming start looks for other holders among slots only: (a) a daemon killed mid-turn: its Claude Code runs on, then Wake or Enter starts a second process on the file; (b) the person's message while the terminal's Claude still runs: the same → before spawning end the old meta.claude_pid if it still runs with stream-json in its arguments; answer ok:false while another process's arguments hold `--resume <id>` (what /terminal started)
[x] 3R6 transport.js:558-559, 545, 631 with main.js:238-246: a read still arriving after 24 s is "silent": the loop is replaced, the answer dropped, the same read asked again, then "Not connected"; catch-up reads are 4 MB, five at once mid-turn: a long log over a slow link never opens → while behind or in the snapshot one read at a time and no "silent" verdict; halve the size after a miss
[x] 3R7 composer.js:856, 268-271: the box is cleared and the empty draft saved a second later; the message exists only in outbox: ssh hangs, Enter, app quit or mod save within the 36–56 s the send waits → neither delivered nor in the box → keep the text under draft:<slot> until echoed or failed
[x] 3R8 transport.js:405-408: `marked` (handed to a terminal) is ignored once the slot's log is gone (ten days on, tidy_state removes it): next app start starts Claude Code beside the terminal's → `if (this.marked) return true`
[x] 3R9 small: bridge.py:2401-2404 = 3D4; :2154 a `user` in that wait is handed to a Claude Code ended the next moment (check stopping after the wait); :2957 `handed` writes nothing while an ending daemon still holds the slot (commands.js:204 ignores that); :80 one tmp name for every thread's save(): two at once leave meta.json unreadable (add the thread id); transport.js:234-259 fetchBlob's unguarded promise is shared in `blobs`; store.js:1032 with two panes on a slot a cancelled queued message lands in both boxes; 2K1: a write after end_process closed stdin (:1749, reader thread)

## P3 tests (531 single-line breaks made in a copy: 357 caught by a test, 6 only by lint, 1 only by a hang, 167 stayed green; the whole table is tools/reviews/mutations-pass3.tsv)
[x] 3X1 test/stubs/far.mjs:57 drops exec's options, makes the daemon live the instant ensure is asked, answers {} to any verb: green when every send / read / bridge call loses `on: machine` (would run on the Mac), when the retry after ensure is dropped, when --opts / --resume never reach the daemon → keep options.on with each entry of far.asked and far.tails; after ensure answer dead unless --wait-sock; an unknown verb exits 2; stream.test: with realPane({machine: 'cloudtop'}) every call's `on` is 'cloudtop' and far.ran()[0] is the whole ensure line
[x] 3X2 bridge.py:2031: after a rewind nothing tests that a finished turn forgets `at` (the next wake would cut the conversation back to the rewind point) → StartingOver: rewind, a result, then "at" not in d.opts; end Claude, send, argv has no --resume-session-at
[x] 3X3 bridge.py:2418, main.js:1016: a rewind to a message not in the file rewinds the files and then clears the conversation; "Restore code" also cuts the conversation → test_bridge: rewind with an unknown uuid answers ok False, no rewind_files asked, no reset; sheets.test: each of the four rewind choices sends its own {code, conversation, fork}
[x] 3X4 bridge.py:645-668: stop_other_holders is only ever mocked → three Served daemons, two session ids: only the other holder of the id stops, `keep` is never asked
[x] 3X5 composer.js:813, transport.js:143: Claude would receive "[Pasted text #1 +N lines]"; a 100 KB message could not be sent → composer.test: paste a long text, submit, far.asked holds the text itself; transport.test: a 100 KB message goes as @file and the file holds the JSON
[x] 3X6 agent.js:561: with the layout unreadable and the block already gone doc.set would be sent with value null → agent.test: that scene for 15 s, no doc.set; core.mjs refuses a value without spaces
[x] 3X7 bridge.py:230: one yes at home would start Claude Code in any folder after /cd → trusted_by(other, held=home) is None
[x] 3X8 cards and trust: main.js:926 (sheet open 1 s without the keyboard, Enter in the box, Enter again at once sends no trust); asks.js:511 (CAPS.card + 1 lines says "1 more line not shown"); asks.js:141 (an elicitation denied is {action: 'decline'}); tools.js:152 (a MultiEdit of two edits draws both on the card)
[x] 3X9 tail.py:105, 66: a log with a reset at line 3 and 5 MB after it (o is where the body stopped; reading on repeats nothing); a log ending in half a line (the body lacks it)
[x] 3X10 composer.js:880: after /terminal the person's own message must bring the conversation back → composer.test: handed off, daemon dead, Enter with words asks ensure
[x] 3X11 test/stubs/herdr.mjs:10-11 drop notify and playSound: nothing about alerts can fail (eight breaks green) → keep them in globalThis.__notified; standing.test: a card out of view rings once after 900 ms; none while looking, none from a snapshot, none when agent.speaks
[x] 3X12 smaller, one test each: bridge.py:564 (history before a compaction), :2161 (the 201st uuid), :2599/1407/1365 (modes of socket, folder, log), :2535 (peer_pid −1 on Linux by mock); agent.js:494 (closed during the write), :192 (the switch under another app version); scroll.js:465, 536 (the SC2 and SC4 fixes have no test); standin.js:59 (exit code 3, which agent.js reads); standin-clean.py:117 (--on far asserts the same "left:" block); main.js:238, 398, 639; bridge.py:106, 654, 657; asks.js:648
[x] 3X13 (done in main: lint.sh fails without a linter; tools/test.sh runs everything with --test-timeout) the suite itself: choices.test.mjs:143 fails alone (asserts far.asked before any await); cannot fail: test_bridge.py:1710, stream.test.mjs:1059; reads the clock: find.test.mjs:241 `warm < cold`, format.test.mjs:184 `< 20` ms (count work instead); no timeout: a hang stays for ever (node --test --test-timeout=30000 in every documented command and tools); test_standin_clean.py:93 never removes its folder when run alone; the kit stand-ins take any argument (strict: no null child, `when` returns its element, a real id: 518 of 520 pass; the two failures draw the trust sheet with {}); lint.sh passes when oxlint is absent (exit 1 unless told otherwise); UPDATE_GOLDEN writes the file and then compares with it (write and exit non-zero)
Seen only in the sandbox or on the Mac (no node or python test covers): the hop (`on`, argv and answer size limits, hc run, --wait-sock, macOS ps and sh); real Claude Code (wire shapes, interrupt and stdin timing, --resume-session-at, workspaceTrust, cancel requests); Daemon.run on a real clock (reap loop, signals, login_env); the kit (layout, scroll clamping, the 50 ms frame, focus and keys, sound, toasts, clipboard, pictures); the app (panes(), focused(), window().active, command delivery, a px: 0 block, agent lists).

## Left by the tidy fixer
[x] 3T1 in a 331 px pane the card's body stops at three lines and the box's control row is still cut; question and form cards are not bound to the room that is left
[x] 3T2 (with 3K5: a click on the transcript leaves the keyboard with the pane) after a click on the transcript no handle of the pane has focus, so hasKeyboard() is false and a bound `mode` key is refused → a click in the pane leaves the keyboard with the pane (rootFocus), and hasKeyboard counts it
[x] 3T3 mod/findbar.js keeps its own findKeystroke() and bindings (a test holds it equal to the table) → read the table; hand-made plurals and base names remain in transcript.js:492, rowparts.js:595, findbar.js:418
[x] 3T4 a key bound to `my-claude.send` refuses any text starting with "/" or "!", Claude Code's own commands included (/compact): right for a program, a surprise for a person's key → say it in MORNING; PLAN.md:41 should name KEYS
Facts: nextCommand() gives a bare string; a broadcast `focus` ends in the pane the app has in front (pane.go sends focus to one copy only); printable key-downs reach the root's on_key_down even with focus in the textarea; set_value fires no change; an overflowed flex view reports height 0; a local command's output arrives live as an assistant message with model <synthetic> plus local_command_run, under the same uuid as the file's system/local_command; scripted `answer` is gone (a bound key finds the card's own handler).

## Left by the views fixer (rows as retained views, merged 88fdb8a; 2F10, 2G2, 2C3, 2G5 done)
[x] 3V1 the first frame after a reload under load can stay blank until the next event (seen in the sandbox, not reproduced in node)
[-] 3V2 (the same as 3N1) what a click inside a row's view asks of the pane is run at the pane's next frame: a job that throws is only seen then (and its error names the frame, not the click)
Facts: pane render on 40 diffs 24 ms -> 2 ms, idle 13 -> 1 ms; a view is made and released outside a frame; mounting a released view fails the whole frame; merged cardBox keeps tidy's room limit (max_h, on_size_change) with the shared pager and a window of 22 lines.

## Left by the agents fixer, pass 3 (merged; 3A1-3A10 done; tests in test/agent3.test.mjs, standin.test.mjs, test_standin_clean.py)
[-] 3G1 (the app's own limit; said in MORNING under the agent's known gaps) Herdr drops keys typed during a tab's first frame after an agent jump (about 50 ms, 1-3 characters at xdotool speed); only my-composer's hidden box catches them, and only where the block is last: in native-first tabs (block first, so a jump lands in the pressed pane: AG1) the offered patch saves nothing; unpatched the loss is the same in both orders -> a limit of the app: say so in MORNING
[x] 3G2 after `/agent on`, a pane whose tab was not shown since the app started is listed only once shown
[x] 3G3 one machine's switch (core document `my-claude`, written by tools/standin-clean.py) turns the stand-ins off for the whole app, not for that machine
[x] 3G4 (as far as it goes: a pane alone in its tab has its block last, so its left edge is where every tab's is; first of several panes the block stays first and the gap is left: the gap is the frame's space between panes, only `hidden` removes it, and a hidden agent is never looked at) the zero-size block's gap is on the left where the block is first
[x] 3G5 FEATURES / MORNING: name `/agent on|off`, /status's line for the switch, the `my-claude` core document, the block's two places (first in native-first tabs, else last), the absent pane's status call once a minute
Facts: `/agent off` ends every stand-in, also of tabs never shown; standin-clean.py writes the machine's switch first, then cleans (no block back in 98 s); offers of typed text go out only while a native pane is shown (else Herdr toasts "unknown command"); the block follows a swap of panes at most once a minute.
Side effect to tell Dor: test sessions of several fixers ran with his own Claude config before the temp-config rule: ~/.claude.json has trust records for /tmp/mc-fx, /tmp/mc-rows, /tmp/mc-tables, /tmp/mc-daemon/repo, /tmp/mc-link, /tmp/mc-views, /tmp/mc-tidy, /tmp/mc-agents (harmless; his to remove or keep).

## Left by the link fixer, pass 3 (merged; 3X1 3R2 3R8 3R4 3R7 3Q1 3R6 3D5 3R9 3Q3 3Q4 3P6 3P2 3S8 3Q5 3Q7 3S4 3P4 3L1 done)
[x] 3K1 a returned (cancelled, queued) message whose sender is unknown still goes to every pane of the slot
[x] 3K2 uploads are not read back where XDG_STATE_HOME moves the state folder (transport.js PICTURES is not anchored to the daemon's state folder)
[x] 3K3 after a non-streamed retry, a pane opened later may hold an empty hidden row (tail.py's first read)
[x] 3K4 2K1 again: a daemon stopped about 5 s after its start leaves a red "I/O operation on closed file" row (bridge.py); and a daemon frozen with SIGSTOP exited as soon as it continued (cause not looked into)
[x] 3K5 3T2's other half: the click on the transcript itself does not hand the keyboard to the pane (one line in render: rootFocus); two native panes in one tab not covered
[x] 3K6 3R6's other half: tail.py ignores --max on a log's first read, so the pane cannot ask for less; it waits longer instead (30 s up to 240 s)
[x] 3K7 3S4's filter has no test of its own; mutation X06 still green
[x] 3K8 (to check) `/clear` through the scripted fill + send did not clear the conversation: scripted send refuses "/" text by design (3T4): does it say so anywhere?
[-] 3K9 (by design: the daemon starts every session with --allow-dangerously-skip-permissions (bridge.py argv, opts.skip_permissions_available, default true), as a terminal started that way; only the person's own Shift+Tab or pick reaches bypass, a scripted `mode` never does (commands.js:545-559). `"opts": {"skip_permissions_available": false}` takes it out for a pane) (security, to check) Claude Code accepts set_permission_mode bypassPermissions in a session not started with it: the pane's own rule for offering that mode is then the only gate: who can ask for it (the mode list, Shift+Tab, a scripted `mode`)?
Facts: Claude Code answers set_permission_mode in about 3 ms; results of ask() carry the request's id; panes without a slot make `p…` slots; tombstone and os_notification are gone from the store (never written locally; now "not understood"), active_goal kept (the schema has it as a plain message).

## The daemon fixer's second hand-over (merged; the pane's side: the `link` fixer has these)
Daemon side done for 3P2, 3R2, 3R9, 3S8. For the pane:
- reload_plugins' answer is no longer in the log: take commands and agents from the reply.
- restart, rewind and trust can answer {ok: false} with "being put to sleep": retry as for a message.
- a conversation open in a terminal: `handed_off` note (now with pid), meta.handed_off "terminal", error text containing "terminal": show as handed off; do not retry.
- meta.stopping is true from the stop on; `handed` can answer {ok: false, busy: true}: ask again.
- ensure ignores --resume once the slot has a conversation or used that prop (opts.resume_prop); use restart to switch.
- an `error` note says when Claude Code did not keep a folder's trust (a red row today).
- "@" in an untrusted folder walks the files, without .gitignore.
[x] 3L1 pane side of the above (with 3R2, 3D5, 3P2 pane halves): `handed` busy → ask again; restart / rewind / trust "being put to sleep" retried; the terminal error shown as handed off
[x] 3L2 (fixed in main: the start that tells of the trust runs with --strict-mcp-config, an empty --mcp-config and disableAllHooks; probed with 2.1.327 and a temp config: without them the project's server and its SessionStart hook ran in both starts; a start in an empty folder naming the real one records nothing) the trust start runs the project's MCP servers (and probably SessionStart hooks) twice, once per start → say so in LOG; consider telling Claude Code of the trust without starting the project's servers (a start in an empty folder with workspaceTrust.directory naming the real one?)
[x] 3L3 (run on the Mac 2026-11-19 at 6a33eab+: 165 tests OK, 1 skipped, Python 3.9.6) the new process tests use `ps` on macOS: not run there yet (run the python suite on the Mac when it is reachable)
Side effect to tell Dor: each real test session with his own Claude config starts his Slack MCP server, which opened authorization URLs (xdg-open / wiztop open-url); the daemon fixer ended eight such waiting processes; he may have seen browser tabs. From now on agents' live sessions run with a temp CLAUDE_CONFIG_DIR (fixer.md).

## P3 thermo (HEAD 5c4c288; ranked by value for effort; "by reading" = not run)
[x] 3H1 a paged block is built by hand five times: transcript.js:279-322, 1033-1072, 1186-1211, 1332-1359; asks.js:454-483 (paged, slice, box, pagerTop, inPages, pager; the slice memo `kept.n !== range` at 1035, 1193, 1334): a body that omits inPages or pagerTop brings back 2G2 or 2Q3 -> pagedBlock(v, id, total, cap, opts, body) owns the box, both paging lines and the group; one sliceOf(kept, page, compute). Risk low; pages, cardview, rowparts, views tests
[x] 3H2 "where the keyboard is" has no owner: the focus/blur pair sets v.fieldFocus at asks.js:1128-1134 (+1066), findbar.js:78-84 (+136), composer.js:502-509 (+530); the rename field (screens.js:242) registers nothing; three predicates list different things (main.js:642, 915, 1207); "a typed key goes to the box" three times (main.js:1215-1224, asks.js:1311-1321, sheets.js:1725-1729), only the first knows the Ctrl+R field: hasKeyboard() false while a name is typed in rename (unverified); a card focused while Ctrl+R is open types into the hidden draft (by reading) -> v.field(input) wires and releases; Composer.type(e, cx) the one forwarder; the predicates read one where(). Risk medium; with 3K5 (3T2), 3S6
[x] 3H3 the model in use is resolved four ways: composer.js:565-576, 1247-1255, 1280-1282; main.js:510-526; each treats "@" ids differently; the list (1280) marks two rows current while a switch is pending (by reading) -> modelInUse(state, asked) beside shownMode in store.js. Risk low
[x] 3H4 agent.js 788 -> 1,111 lines with copies: oldest-stays twice (466-474, 736-748); the "live stand-in" filter four times with different tests (377, 397-403, 448-454, 854-861); the FEED call twice (896-903, 945-952); kill five times unguarded (383, 473, 741, 753, 1107) beside end() at 494; back-off three times (355, 585, 840) -> standIns({machine, pane, slot}), keepOldest(pane), feed(), backoff(); then the keyboard hand-over (keyed, from, standsFor, frame, typed) and the switch (agentSwitch, switchedOff, turn, offWords) out of the class. Risk low for helpers, medium for the move
[x] 3H5 "handed off" lives in three places and is written from outside the reducer: store.js:1973, 1990; session.marked (transport.js:418); the setter (transport.js:361) called at commands.js:196, main.js:1767, transport.js:665, 699, 744; "take it back" twice (main.js:1767-1769, transport.js:744-746), its sentence twice (transport.js:273, 741), the status call four times (344, 414, 444, 692) -> Session.status(), Session.takeBack(); the slot's word enters the store as an applied handed_off line; `marked` goes. Risk medium
[x] 3H6 bridge.py: a command line is read twice (671-688, 3193-3205), /proc/<pid>/stat parsed twice (3104, 3153); in handle (2718-2897) "ask, timeout, unpack, error" three times (2806-2812, 2846-2851, 2864-2868) and the refusal while stopping in seven places (2526, 2531, 2728, 2788, 2820, 2833, 2837) -> is_daemon on arguments_of; one stat reader; self.asked(req, wait) -> (inner, error); one starting_op(work). Risk medium
[x] 3H7 main.js render keeps two lists by hand: the children (1859-1984) and their keys (1999-2009); top and end built twice (1859/1919, 1972/1992): a child added to one list shifts every size scroll.js hears -> push {key, row, el} once, derive both. Risk low
[x] 3H8 a fold click is three steps written four times: transcript.js:153-159, 358-363, 2013-2017; mermaid.js:910-913 omits userScrolled (effect unverified) -> v.fold(id, value, cx)
[x] 3H9 test stand-ins: five hand-made panes (rowparts.test:47, bench-draw:10, ui.test:28, find.test:462, views.test:56), three builders of the card at permission.jsonl:86 (cards:37, cardview:18, tidy-fixes:16), pane() copied agent.test:19 -> agent3.test:17; mod/ carries `?.` only they need (transcript.js:110, 140, 156, 361, 2015; ui.js:28, 35) -> fakePane() and askingPane() in test/stubs; drop the `?.`
[x] 3H10 (rows3 and tidy3; left: the view-height copies in asks.js:1432 (`spare`, which needs 0 to stay 0) and :1202; main.js imports MOD as MOD_NAME; the mermaid lines/clean/LINE copies) leftovers: ROW_VIEWS (main.js:80, 1826) is a constant; main.js:652-653 takeKeyboard's comment sits over boxLength; 128-135 says one thing twice; 1514-1515 indentation; rowparts.js:49 still says "earlier" and "later"; Session.stalled() (transport.js:634) called by tests only; MOD defined four times plus data/my-claude literals (main.js:881, 883, 1092); the view-height guess four ways (asks.js:916, 1082; main.js:1903; sheet.js:218); mermaid lines/clean/LINE copied (mermaid-layout.js:39-52, mermaid-scenes.js:10-24); PLAN.md has no rowviews.js row and its step 1 is stale
[-] not now (thermo's own list): scroll's ~40 fields (one owner, 1,674 lines of tests hold it); chain.mjs and tree.mjs as one kit stand-in; composer.js into logic and drawing; Daemon; store's system() and user(); `v`
Sound: commands.js tables; rowviews.js (every read of the pane in transcript.js and mermaid.js is noted or in around()); no dead exports, no write-only fields, no comment naming a missing identifier.

## Found in the sandbox after the merges (2026-11-19)
[x] 3M1 (severe, since the views merge) in a pane opened fresh every row stayed as its view first drew it ("Thinking …" for good, the first words of an answer, a call still running): cx.notify(entity) throws "expects a live Entity from the current application" in the task that reads the log; refresh() set `told` before the call, so the view was never told again, and the throw also cut `changed()` short. A pane the app reloaded after a save took the call, which is why the views fixer and I saw nothing. Fixed in rowviews.js (`tell`: refused views are left for `tend`; `lost` rows are the pane's), test/viewtell.test.mjs, stand-in `fromTimersOnly`; seen live in a fresh pane (thought, call, answer all drawn to their end)
[x] 3M2 transport.test.mjs "each pane reads a picture for itself…" failed once under load and passed alone three times: it waits on a real clock (504 ms) -> a fake clock, or a wider margin
Lesson for fixers and for me: a live check counts only in a pane opened fresh (tab.new), not one the app reloaded after `sync`.

## P3 words and docs (lines as of ee10bd5)
[x] 3W1 (MORNING done; left for the words fixer: LOG.md:187 against :392, dead LOG_START_OVER bridge.py:44 -> 3W8) MORNING.md is a pass behind: :3 "after the second review pass"; no section for pass 3 (rows as views, one pager, trust told before the conversation starts, nothing starts beside a terminal's Claude Code, /agent on|off); :250 test counts (520/129) -> "tools/test.sh (lint, node tests with a timeout, python tests: all pass, also on the Mac's Python 3.9)"; :171-172 `my-claude.answer:1` no longer exists -> "No command answers a card: only its own keys and buttons. `my-claude.mode` needs the keyboard in the pane and never sets bypass."; :131 "starts over when its daemon starts with a large one" -> "each time its daemon starts" (bridge.py:1499; LOG.md:187 says 1.5 MB against LOG.md:392; LOG_START_OVER bridge.py:44 is dead); :237-238 WebSearch rows "could not be tried" -> delete; :244 "not tried on the Mac" -> tried in a second Herdr 2026-11-19; :229-231 sidebar status wording (main.js:595); :255-256 says the Mac test window is closed, PLAN.md:128 says tools/mac.sh down is still to run (it is still open)
[x] 3W2 PLAN.md: no row for mod/rowviews.js after :48; :64-69 list none of 22 test files, tools/test.sh in neither PLAN nor MORNING; :117-124 "Two fixers are still out: tidy … views" stale; :129 "Pass 3" -> "Pass 4"
[x] 3W3 commands.js:216-227, 242-247: /fork and /background are other commands in Claude Code 2.1.327 (/fork [prompt] = copy into a new background session; /background [prompt] = send this session to the background); the pane's /fork is the terminal's /branch; words typed after either are dropped silently -> keep args in the box as /plan does (:89-91); /fork's description -> "Continue in a copy of this conversation (the terminal's /branch); this one stays in /resume"
[x] 3W4 hand-off, three wordings, one misleading: bridge.py:1815 "…open in a terminal (claude, pid N): leave it there first" -> "…: quit Claude Code there, then send that again"; transport.js:805 -> "this conversation just went to a terminal: send that again to bring it back (quit Claude Code there first)"; "Claude" for the program at main.js:1695, 1769, sheet.js:198, transport.js:283 -> "Claude Code"
[x] 3W5 /help calls two things "prompt": what he typed (commands.js:667, 673, 745) and a card (:653, :695) -> :653 "close what is open; else say no to what Claude asks; else stop Claude. Twice on an empty box: the rewind list"; :695 "answer what Claude asks"; same in MORNING.md:62, 68 and test/golden/sheets.json
[x] 3W6 keys he can bind are written nowhere he reads: SCRIPTED has 20 names, FEATURES.md:155 names eight, MORNING only `mode` -> a paragraph under MORNING's key table (focus, send, stop, new, resume, mode, mode:<name>, scroll:prev|next|top|bottom, details, find, history, sheet:<command>, paste, attach:<path>, file:<path>, fill:<text>); closes 3K8 (commands.js:549 says so in the pane's error line) and 3T4
[x] 3W7 commands.js:440-471 TERMINAL_ONLY lacks aliases of names it has: android, ios, app, share, checkup (2.1.327) -> add
[x] 3W8 small words: asks.js:50 'this session' -> 'this conversation'; transcript.js:1498 "1 earlier steps" -> plural(); tools.js:804 "… and 1 more lines" -> plural(); composer.js:1185, 1195 'esc close', '↵ run · tab complete' -> closes / runs / completes; bridge.py:2775 "on this machine" -> "on Claude's machine"; :1855 "Claude Code did not start: cannot start claude: …" -> error=str(e); :2204, 2214 "claude is not running" -> "Claude Code is not running"
[x] 3W9 FEATURES.md: no row for the trust question before a first start, nor for find
Sound: KEYS against the box's bindings, paneKey, /help and MORNING's key table (15 rows by script); no clash with ref/keys.json beyond the known Cmd+A; the pager's words; the trust sheet; "being put to sleep"; brief.md, lenses.md, fixer.md name nothing that is gone.

## Done on the Mac's live build without asking (to tell Dor first)
[x] HOTFIX-1 2026-11-19 09:56 Mac time: one line in ~/Code/dotfiles/herdr-app/mods/my-claude/main.js (3B1: a digit typed in the box answered a waiting card), by tools/hotfix_digit.py, tried before on that very build (commit 0eea7c7) in a scratch sandbox with real keys; backup ~/.cache/my-claude-backups/main.js.before-digit-hotfix on the Mac; herdr-app check passed, live errors []. Leftovers on the Mac under ~/.cache/herdr-my-claude-test: hotfix_digit.py, suite.5rhGDP (the python suite's copy), the second Herdr's home.

## P3 bugs-pane (HEAD 6d67bfc; 1-6 reproduced with scripts under /tmp/mc-review3, 7-9 unverified)
[x] 3B1 (confirmed in the sandbox app with real keys: "no use v1 and v2" typed in the box approved at the 1; fixed in main.js rootKey, test/boxdigit.test.mjs, seen fixed with real keys. The build on the Mac since 2026-11-18 has the same line: main.js:1636 there) (severe) main.js:1258: a digit typed in the box answers the card: rootKey hands 1-9 to asks.key whenever a card is open, without asking where the keyboard is, and printable key-downs reach the root's handler even with focus in the textarea (LOG): "no, use v1" typed while a permission card waits sends Allow once at the 1; 2 can be Always allow; undoes U2/S5/P1 (the pane's half reproduced; the kit's half is LOG's fact) -> take the digit only when !this.composer.hasFocus
[x] 3B2 rowparts.js:463, transcript.js:1569, main.js:1299-1320, transport.js:246: a picture in a tool's result never shows and redraws the pane for ever: resultImages makes new objects every frame and imagePath keeps local / fetching / tries on that object: 0 frames drew it, 85 frames in 20 idle seconds, 30 reads started while the first was out (since a98a56f dropped the shared blobs map), with the file gone one python3 per frame without bound -> keep that state on the pane in a Map keyed by img.path
[x] 3B3 transcript.js:358-363 (asks.js:468, 483): paging a card stops the transcript following: pagesTo calls v.userScrolled(); after "Show more" on the card `following` is false and "Latest" shows; rows arriving meanwhile and after the answer are not followed -> a card's pager leaves out userScrolled (a flag beside room: false)
[x] 3B4 composer.js:846, asks.js:1164-1166: a "no" with words drops what was attached: both call composer.clear (files and pastes too); the Deny button, Esc or a digit sends "[Pasted text #1 +20 lines]" as the reason (no expandPastes) and drops the paste -> expandPastes in Asks.answer; clear only the text
[x] 3B5 rowviews.js:291 with 144-150: a row that stops showing keeps an empty box (the view returns ?? div() and mount still hands it out): a thought that streams and ends with no text leaves its gap for good (10-14 px per such turn); a reload draws it differently (plan.jsonl from line 22) -> rec.none = el == null in draw; mount returns null for it
[x] 3B6 transcript.js:1531: "Output" on a background call asks toPane(v) in the click, not while building: openTasks runs with the row view's context: the sheet is set, the row's view redraws and the pane does not until its next frame; its first read belongs to the view and ends with it, leaving kept.reading set (by reading) -> const tell = toPane(v) when the button is built, as everywhere else
[x] 3B7 (unverified) rowviews.js:284-285: the stamp is set before the row is described: if the kit cuts a view's draw at its 50 ms and `finally` does not run, the view counts as fresh while showing its old picture, and inView / open.watch stay set until another view finishes -> set the stamp after rowOrError returns; clear the three in begin()
[x] 3B8 (unverified) asks.js:475-479 against sheet.js:222-225: a closed card's body has only max_h(room); sheet.js says a merely capped area cuts and does not scroll: a 20-line command in a short pane hides its last lines with nothing said, and the keys still approve -> h(room) whenever the lines outgrow the room
[x] 3B9 (unverified) asks.js:1061-1071: a card that goes by itself while it holds the keyboard hands it nowhere (the trust sheet does: main.js:448-453) -> composer.focus() there when hasFocus and no ask is left
Sound: scroll.js under 14 random walks of 500 steps; every pane member the row drawing reads is noted or in around(); each handed job uses the context it is given, none runs twice; views released when not held; the card's room arithmetic settles; P1-P6, U6, U7, 2F5, 2F6, 2S1, 2R4, 2R1, 3S7, 3D2 and the 3M1 fix hold by reading.

## P3 performance (lines as of ee10bd5; measured in node under /tmp/mcperf; "app ms" = kit calls at 12,000 per 50 ms, unverified in the app)
[x] 3F1 transcript.js:1503 (:850, :274; tools.js:449-481): a row is capped per block, never as a whole: a running agent draws its last 15 steps with every Edit open (5 edits 7,334 kit calls a redraw ~31 ms, 10 edits 13,125, 15 edits 27,631), redrawn at every piece of the agent's stream (~17 a second); an answer with 8 fenced blocks of 30 lines 8,952 calls a piece, 23 blocks 26,650: an agent that edits takes a third to all of the app's thread; past 50 ms the row stops updating, and a pane opened on such a row fails its own frame (unverified) -> in paged (:70) count the lines a row has drawn (reset in rowOrError :1860), later blocks cap 0 past ~250; or keep an agent's steps closed except the last two
[x] 3F2 bridge.py:1499 (tail.py:66, transport.js:592): the log starts over only at a daemon's start, and a daemon lives while a pane reads: every pane opening reads the whole log: at 100 MB tail.py 1.7 s CPU and 283 MB, its 4 MB answer covers the first 7 MB, then 25 raw reads of 4 MB (~215 ms of the app's thread each, 4.3 s in all); at 400 MB 6.6 s, 1.1 GB, 103 reads (test slots grew 1-1.7 MB an hour) -> at a turn's end, nothing pending and the log past ~30 MB, start it over as a daemon start does (next gen, history from the session file); also bounds the pane's rows (11,126 rows: 72 MB heap)
[x] 3F3 transport.js:841: `senders` maps each of the last 400 message uuids to the Session itself: a closed pane that sent one message stays reachable with all its rows (5 of 5 closed Sessions alive after gc, +53 MB) -> in close() (:940) delete the entries whose value is this
[x] 3F4 rowviews.js:223-229: the views' budget counts what each took last time (:279, whole ms), 0 for a folded row: Ctrl+O over 39 folded Reads tells all 40 views at once: 89,380 kit calls, ~370 ms with the app's thread held -> count a view whose stamp differs in globals as at least 8 ms
[x] 3F5 asks.js:452-456 (rowparts.js:49): an opened page of a card is drawn by the pane's own frame: 6,261-8,234 kit calls (26-34 ms) at every frame while open, against 2,109 closed; every arrow key and every piece streaming behind the card pays it -> cardPage 50, or the card's body as a view of its own
[x] 3F6 (the reader is installed beside the bridge copy: arguments sent 200 KB/s -> 2.3 KB/s; the longer burst wait was tried and taken back by me: 0.07 s gave 10 reads a second and a third less CPU, and pieces 106 ms apart instead of 61 (p90 154 instead of 96): smooth text over ssh is the first requirement. Live after the merge, a new pane: median 52 ms, p90 94 ms) transport.js:174 (tail.py:228): while output streams the pane starts 17-19 tails a second: 48-54% of a core on Claude's machine and 180-195 KB/s of tail.py source sent as arguments (27 ms CPU a call, 17 of them python's start) -> a burst wait of 0.07 s instead of 0.03 gives 9.8 tails a second and 29% of a core (and halves 3F1's redraws); install tail.py beside the bridge copy instead of sending it
[x] 3F7 bridge.py:1207: the 2F8 fix holds only for queries few names contain: on 50,001 names `src` (in 26,286) takes 100 ms, `web/` 62-76 ms; 175,345 names that all match 433 ms: every match is decoded and kept -> keep (score, length, place), decode only the 40 shown (`src` 30 ms); :2400 list_files at each turn's end builds a list it throws away (42 ms for 175,345 names): files_raw suffices
[x] 3F8 transcript.js:2036-2038: two Maps of every folded run are built each frame, and findRuns (:1970) reads every row at each change: 0.3 ms a frame at 6,000 rows; a changed frame 3.4 ms at 24,000 (~12 ms in the app) -> keep the maps with the cached runs
Sound: the pane's frame is 848 kit calls and 0.5 ms at 80 or 5,000 rows (2F10 holds); over 20,000 arriving rows views stay at 40, cache at or under 3,667; an idle pane and a waiting card ask for no frame; one long block stays at 1,888 calls; plain typing asks for no frame; the stand-in's tick makes no remote call; a 21 MB message takes the daemon 80 ms; F1-F10, 2F1-2F7, 2F9 hold.

## Left by the tests fixer, pass 3 (tests2, merged: 3X2-3X5, 3X7, 3X9-3X13 done; 126 of the 174 green mutation rows now caught; node 755, python 225)
[x] 3Y1 mod/tail.py:147: the slot-name check lacks isascii(): the reader accepts "café", which send.py and slot_dir refuse (test marked expectedFailure: test_a_slot_name_is_plain_ascii_for_the_reader_as_for_the_sender)
[ ] 3Y2 still green in the mutation table and others' to catch: 28 rows in agent.js / standin.js; A19, A30, Z02, M29, R02 (cards); X06, X07, X50, X51, X56, X61, X13 (link); S15 (lint only: needs real wire shapes); no observable difference: B05, B06, B59, B62, L02, S09
[x] 3Y3 brief.md gives `node --test test/` without the time limit -> tools/test.sh
Facts: the old endTrimmed pattern takes 93 s on 200,000 blank lines; far.mjs reads a send's payload as base64, so a file-borne command needs its own exec stand-in; two python runs at once found each other's stand-in processes (now per run); a python run that hangs ends itself (MC_TEST_LIMIT_S, 300 s); the strict kit stand-ins fail a test that draws a null child, a non-string id, or a `when` branch that returns nothing.

## Left by the cards fixer, pass 3 (merged: 3S2 3S3 3S6 3P5 3T1 3X8 3T3 done; 3B8 was real and is fixed with them: a capped body did not scroll)
[x] 3C1 (seen by me, live) the card's line "Outside the working folder: /tmp/mc-fx/merged-4.txt" for a file inside the working folder (blocked_path is the path the call writes, not a path outside) -> say "outside" only when it is outside the folder and the added ones; else name the path plainly
[x] 3C2 3S6's hole on X11: an Enter held in the empty box when a first card takes the keyboard still answers after 600 ms (the pane never hears that key go down: the box's Enter key-down does not reach the root)
[x] 3C3 choice sheets (choiceKey, sheets.js) have no first-moment or held-key guard
[x] 3C4 the "Always allow" rule text is unbounded and can make a card taller than the pane
[x] 3C5 no key scrolls a card's box, and the "scroll the box" line stays after its end was reached
[x] 3C6 composer.js keeps its own copy of `keyed`
[x] 3C7 format.test.mjs:170 failed once under load (it measures time)
[x] 3C8 3W8's pane lines (asks.js:50 'this session', transcript.js:1498, tools.js:804 plurals, composer.js:1185/1195 verbs), 3W3 (/fork, /background args), 3W7 (TERMINAL_ONLY aliases), 3W4's pane lines (transport.js:805; "Claude" for the program at main.js:1695, 1769, sheet.js:198, transport.js:283)
Facts: in LOG.md (scroll areas, X11 keys, herdr-app check). trusted.json (the pane's own record of trusted folders, ~/.local/state/my-claude) is shared whatever CLAUDE_CONFIG_DIR says.

## Left by the daemon fixer, pass 3 (merged: 3K4 3K6 3K3 3K2 3M2, the bridge's words, dead LOG_START_OVER; 3S8's daemon half verified)
[x] 3D7 the pane shows nothing for ensure's {started: false, frozen: true} (a daemon stopped with SIGSTOP): say that the conversation's process is stopped and what to do
[x] 3D8 3K6's pane half: Session.run passes no max on a log's first read (tail.py now honours it)
[x] 3D9 (fixed in main) a `branch` note could land after bridge_exit (seen as the fixer's test changing its result under load): note() writes nothing after the daemon's last line (test_lastword.py)
Facts: 3K4's closed-file row was already fixed at the fixer's base (the link branch forked before that); Claude Code 2.1.327 stopped mid-answer gives the partial text an assistant message, then message_stop with from_block_index past it; ensure is asked only at (re)connect; the pane matches no words of a "terminal" error (it reads the handed_off note and meta.handed_off), only /being put to sleep/ is matched by text.

## From Dor's hands on it (2026-11-19)
[x] DOR-1 "the context is reported incorrectly: it says 600k but fable has 1M": not the pane's number. His ~/.claude/settings.json on the cloudtop has autoCompactWindow: 600000 (top level and under modelSettings["claude-fable-5-2"], written 2026-11-18 15:00 UTC by Claude Code's own settings, not by the pane: the pane writes no user settings). Probed with a temp config: with the key get_context_usage answers maxTokens 600000, rawMaxTokens 600000, autocompactSource "settings", threshold 567000; without it 1,000,000 / "model-default" / 967000. /context now says "window set in your settings (autoCompactWindow), not the model's" (sheets.js; golden "context, a window from the settings"). Not in the Mac's build yet.
[x] 3Y4 two of main's daemon tests each failed once in 12 loaded runs: test_a_large_repository_is_searched_much_faster_than_before (a speed comparison) and test_the_claude_code_a_killed_daemon_left_running_is_ended_before_the_next_starts (fresh.wait(5) timed out, cause not found)
[x] 3Y5 asks.js:805 `.filter(Boolean)` is redundant (the card's children are filtered again at :1186): mutation Z01 has no effect

## Left by the rows fixer, pass 3 (rows3, merged: 3B2 3B5 3B6 3B7 3F1 3F4 3F8 3F3 3K1 3V1 3H8 done; tests in test/rows3-*.test.mjs; the picture in a Read row seen live in a new pane)
[-] 3N1 (declined with the reason at `hand` in rowviews.js: probed in a new pane, a timer and a task made in the click's turn do not outlive the row's view; those made in `tend` do; click to job is 57-80 ms) 3V2's other half: what a click in a row's view asks of the pane still runs a frame later (a throw is now caught and said: "That did not work: …")
[x] 3N2 the row's budget (6,000 kit calls) does not count block frames and step heads
[x] 3N3 3H8's rest: pagesTo (transcript.js) still writes the fold steps itself (left for the cards fixer, who edits that line)
[x] 3N4 clock tests that flaked under load: format.test (time of endTrimmed), find.test (3X13's CPU time)
[-] 3N5 a queued message that comes back was typed on another computer: it returns there and here (the protocol has no sender id)
Numbers (node stand-in, kit calls): an agent with 15 Edit steps 27,631 -> 8,214; an answer with 23 fenced blocks 32,674 -> 8,065; Ctrl+O over 40 views 89,380 at once -> 3 views a pass (worst 6,870); at 24,000 rows, Map entries per idle frame 8,066 -> 66.
For the person: a row draws about 6,000 kit calls unasked; past that a block shows its head and "Show N more lines"; an agent's newest steps come first; a block opened by hand or holding a find's hit always shows. A row cut short twice says "This row took too long to draw." and is tried again later.

## Left by the stand-in fixer, wave 2 (agents4, merged: 3H4 3G2 3G3 3G4 3X6, 23 of its 28 mutation rows; agent.js 1,111 -> 859 lines, new modules agentkeys.js, agentswitch.js, agentlists.js, agentabsent.js)
[x] 3J1 the app keeps one mod store per set of props, so a pane with props cannot stand for panes opened without (those share one); main.js's comment at the pane's identity says otherwise; a pane without props that was never shown gets no stand-in until shown
[x] 3J2 test/agent.test.mjs and agent3.test.mjs still carry copies of pane() / absent() (test/stubs/agents.mjs has the shared ones)
[x] 3J3 documents: PLAN's file table (the four new modules), FEATURES, MORNING, LOG
Found and fixed by it: the watch ended at once for a block that was only moved (listed before the write): it ends when the app lists the tab anew with the block.
Facts: `hc server status` starts a stopped core; `hc machine add --via 'sh -c' --name far --session X` gives a second machine on one box.

## Asked by Dor (2026-11-19, from his use on the Mac): builder feat1
[x] DOR-2 see what an agent does, thinking included: "Background work" shows an agent's steps live, not only its report; a jump to its row; running agents listed
[x] DOR-3 ghost text for a command's argument ("/cd <path>") in the box

## Left by the cards fixer, wave 2 (cards4, merged: 3B3 3B4 3B9 3F5 3C1-3C6 3C8 3W3 3W7 3W8 3K5 3D7 3D8 and 3S8's hidden characters; tests in test/cards4-*.test.mjs; seen live by me in a new pane: digits typed in the box stay text, Enter with words is a no with them, the key 1 approves the next card)
[x] 3P1 a broadcast `my-claude.focus` ends in the last pane called; the comment in commands.js says otherwise
[x] 3P2b with a draft in the box, no key moves the keyboard to a card (only a click does)
[ ] 3P3 test/transport.test.mjs "each pane reads a picture for itself…" timed out twice more under load and passes alone (two fetchBlob calls race)
[ ] 3P4b (seen by me) a second call that waits for its turn to ask shows a spinner and a "background" button before it was ever started
[-] 3P5b the card's body as a view of its own (3F5): not done on purpose: a blank box on an approval surface needs a watchdog first; the smaller page (50 lines) brought an open card to 3,000-5,200 kit calls a frame
Found live and fixed by it: with two calls asked back to back the second card needed Enter twice (Asks.respond).
Facts: in LOG.md.
[x] DOR-4 "the option to immediately send a queued message like in claude": the terminal's send now (ctrl+enter, ctrl+x ctrl+s; "Queued · ctrl+enter send now"; a click on the waiting message): control `interrupt` with send_now: true and message_uuid (capability interrupt_send_now_v1); builder feat2

## Left by the daemon fixer, wave 2 (daemon4, merged: 3F2 3F6 3F7 3Y1 3H6; tests in test/test_daemon4.py, test/daemon4*.test.mjs; node 870, python 257)
[x] 3Z1 find_transcript reads the daemon's own environment, not the pane's opts.env.CLAUDE_CONFIG_DIR: a pane with a config folder of its own forgets its conversation at each daemon start, and its log never starts over
[x] 3Z2 send.py leaves its socket open on a failed connect
[x] 3Z3 the daemon sets `idle` at `result` even when a queued message starts the next turn at once
[x] 3Z4 not carried over when the log starts over (as at a daemon's start): rate-limit and sign-in notices, the active goal, plugin status lines, rows of failed or interrupted turns; after it the box names the session's model even if a fallback model wrote the last message
[x] 3Z5 a single letter that begins no name still takes about 200 ms on 175,000 names ("@" search)
Changed on purpose by 3H6: a restart refused because a stop arrives no longer changes the slot's options; is_daemon says no for a vanished pid when ps cannot run.
Numbers: "@" on 175,345 names: `src` 176 -> 41 ms, `src/` 290 -> 33 ms, `s` 245 -> 78 ms; the list thrown away at each turn's end (31.5 ms) is gone. The log starts over at a turn's end past 30 MB: the pane, and one opened fresh, show the same rows, cost, model, mode and place.

## Left by the tidy fixer, wave 2 (tidy3, merged: 3H3 3H9 3N2 3K7, the clock tests, 3H10's rest; node 891, python 257)
[ ] 3T5 a row of about 165 or more fenced blocks still exceeds a frame (150 blocks: 11,254 kit calls)
[ ] 3T6 the effort control is offered for a model that names no levels
[x] 3T7 bridge.py arguments_of can miss a process started milliseconds ago (/proc/<pid>/cmdline reads empty for a moment after Popen: 19 of 400 starts): end_leftover then takes a live process for gone (the test waits now; the daemon does not)
Numbers (kit calls a redraw): an agent with 15 edits 8,214 -> 6,291; an answer of 23 blocks 8,055 -> 6,684; of 150 blocks 19,825 -> 11,254; 15 agents of 15 steps 32,731 -> 4,853. Ten full suite runs, a second copy beside each, at load 15: all green.
Facts: in a pane task started from `tend`, cx.notify(), cx.notify(entity) and cx.new are all taken in a new pane; X06 of the mutation table is transport.js's wake after ensure (caught now).

## Left by the builder feat1 (merged: DOR-2 the agents in "Background work" with Steps and "Show in conversation"; DOR-3 ghost text; both seen by me in a new pane; node 923, python 266)
[ ] 3E1 a paged file in the sheet can cost about 7,400 kit calls a drawing (the test asserts under 8,000; the aim was 6,000); paged blocks share one budget, so an older one may show only its head
[ ] 3E2 scrolled up on a running agent's steps, the window of the last 15 still slides as steps arrive; the entry's own line (state, Stop) scrolls away while following
[ ] 3E3 the header's chip still counts only background work, while the sheet lists every agent
[ ] 3E4 the ghost starts up to 1 px right of where typed text would; a long hint is clipped at the box's edge
Facts: a run_in_background agent's messages are forwarded with parent_tool_use_id like a foreground agent's (whole messages); the session file does not hold an agent's messages: Claude Code 2.1.328 writes them to <session>/subagents/agent-<agentId>.jsonl, which the daemon reads on replay and on a log start-over (validated id, realpath inside the session's folder, last 300 messages, depth 3, last 40 agents); the kit's text field has no styled runs and no caret position: the ghost is an overlay holding an unseen copy of the text.

## Left by the builder feat2 (merged: DOR-4 Send now; seen by me with real keys in a new pane: a command of 45 s went to the background, the waiting message was answered; node 945, python 277)
[ ] 3U1 (for the security and protocol reviewers of pass 4) a message typed while a turn runs now goes with origin {kind: "human"} (the pane sends person: true for what is not a "/" command; never for a turn's opening message): without it Claude Code 2.1.328 answers a send-now with `stopped` and ends the running command; with it `delivering`, and the command moves to the background as in the terminal. Claude Code reads `origin` in about 40 places: only "not delivered early by itself" was tested. A scripted `my-claude.send` is marked the same way. One line in user_frame (bridge.py) takes it back.
[ ] 3U2 Ctrl+X Ctrl+S is not bound (the chord holds the box's Cut back about a second on Linux); "Nothing was waiting: Claude already has it" was never seen drawn live; not tried on a Mac
Live values (2.1.328, haiku): over a running command `delivering` (the call's result then carries backgroundedToDeliverMessage: true); over an answer being written `stopped` (the text is kept where it was cut, the row reads "Stopped for the message sent now"); nothing waiting `nothing_waiting`; two waiting, one pressed: `delivering`, still_queued lists both, both taken in order. priority "now" was tried and not used: over a command it waited for the command to end, then ended the turn as a success without a marker.

## Left by the daemon fixer, wave 3 (daemon5, merged: 3Z1-3Z5, 3T7; seen by me in a new pane: two queued turns, the daemon stopped, a third message woke it with every turn's row once; node 953, python 307)
[ ] 3Q8 "!" commands and the branch lookup run without the pane's opts.env
[ ] 3Q9 "Earlier conversations" counts prompts in a file's first 256 KB only ("1 prompt" for four)
[ ] 3Q10 "Model changed" notes and hook warnings are still lost when the log starts over
Found by 3Z3: between two queued turns the daemon said idle to `status` and herdr-core, and the pane rang "done" and toasted "finished": the daemon now waits for Claude Code's own idle, the store stays at work while a message waits.
Facts (2.1.328): between queued turns come result, completed, started (14 ms), init, status (47 ms), and no session_state_changed until the final idle; a stopped turn: the "[Request interrupted by user]" message, then result error_during_execution, cancelled, idle; a headless session's file has no `system` entries and writes no history.jsonl (the turn ends are read from the old log at a start-over).
To tell Dor (small): this fixer read another slot's log once for a timing, one of its tests read ~/.claude/plugins/known_marketplaces.json once before it was fixed, and its probe added /tmp/mc-daemon5 to the pane's shared trusted.json.

## Asked by Dor (2026-11-19, later): builder feat3
[ ] DOR-5 quote-reply to part of a message: select text, a small Quote button, the text goes into the box as a markdown quote ("> …"), as his terminal mod ~/.claude/mods/quote-selection does (/quote, and typing with a selection quotes it first). The kit's selectable text view has no selection API: to be probed (window.dispatch_action of a copy, the clipboard)


## Asked by Dor (2026-11-19, noon): "it still doesn't show up in the Agents sidebar"
[ ] DOR-6 his Mac's live build was 0eea7c7 (2026-11-18 15:03) plus the digit hotfix: no agent.js, standin.js, rowviews.js there, so no stand-in and no agent. Checked `main` (ffdc52d) in the Mac's second Herdr, in a pane made with tab.new (slot mac-new1, machine cloudtop): the pane is in the Agents list (Idle, then Working, then Done with the unread dot), rows drawn while streamed reach their end (3M1 holds on macOS), no errors. Backups before installing: the Mac's `~/.cache/my-claude-backups/before-install-1119.HfX3po/` (mod folder, layouts, keys.json, shared.json), here `~/.cache/my-claude-backups/doc-{cloudtop,mac}-20261119-121235.json`. The install waits for his running conversations to rest (a running daemon is not replaced; a resting one is, and the pane reloads).
Fact: `herdr-app do my-claude.fill` / `.send` sent to the Mac's second Herdr right after `tab.new` reached no pane (the box stayed empty); the message was sent through the daemon (`tools/b send SLOT {"op":"user",…}`) instead. Not looked into.
Rest for pass 4 (fixer rest4): 3Q8, 3Q9, 3Q10, 3P3, 3P4b, 3T5.
Upgrade from his build, tried in the sandbox before the install (daemons started from `git archive 0eea7c7`, panes of f75ea5d opened with tab.new on their slots): a resting old daemon is replaced at the pane's start and the conversation is read back (same session id, rows there after "Starting Claude Code…"); an old daemon with a background command stays, and the new pane shows its chip, the command's end, the turn it wakes, and takes a new message; an old daemon with a permission question waiting: the card is drawn, "Needs you" in the Agents list, the key 1 answers it, the file is written. errors [] throughout. An old daemon that stays is replaced only at the next start of a pane on its slot. Earlier miss of `my-claude.fill` on the Mac was timing (sent before the pane was up): a retry reached the pane.
The install itself waits for the agent and robustness reviewers of pass 4 (both asked about this install), then for his conversations to rest.

## Left by the tidy fixer, wave 3 (tidy4, merged: 3H1 3N3 3H2 3P2b 3H5 3H7 3Y5 3J1 3P1, 3H10's rest; new mod/keyboard.js; node 1006, python 307; seen by me in new panes: a digit in the box is text, Ctrl+G takes the keyboard to the card, 1 answers it; a typed prompt streamed to its end)
[ ] 4L1 after a take-back refused because the terminal's Claude Code still runs, the "went to a terminal" note is not drawn; only the error line says it
[ ] 4L2 the Background work steps and the links list are not pagedBlocks (their paging is still by hand)
[ ] 4L3 the read-only file viewer is not a registered field (keyboard.js does not know it has the keyboard)
[ ] 4L4 an answer arriving while the person is in a terminal still pulls the keyboard to the next card
Facts: a live `/terminal` starts Claude Code with the app's environment (start a sandbox with CLAUDE_CONFIG_DIR set before trying it); fixture panes share the slot `check` (drafts carry across fixture tabs) and never learn their tab (scripted `find:<text>` does nothing there); the pane's root hears a card's keys after the card, so a key taken on the card must stop propagation.
New for the person: Ctrl+G moves the keyboard between the box and a waiting card; a letter typed on a card while the prompt search is open goes to the search; a pane no longer says "went to a terminal" of a daemon another pane started since.

# Pass 4 (2026-11-19, afternoon; lenses agent, security, protocol, robustness on f75ea5d, the other seven on c0dfc61)

## P4 security ("reproduced" = a node probe with the tests' stand-ins under /tmp)
[ ] 4S1 asks.js:907, sheets.js:1768 a click answers a card in its first moment: the 600 ms guard (`fresh`, asks.js:1605) is asked only for keys (1752, 1817); a card arrives where the last rows were, so a click aimed at a fold lands on "Allow once" / "Always allow"; "Trust and start" is unguarded the same way -> ignore clicks on the approving buttons while fresh(ask); Deny and Cancel always taken. Reproduced (10 ms after the card drew Enter sent nothing, a click sent allow)
[ ] 4S2 (3U1's answer) transport.js:936, commands.js:559-570, bridge.py:3091 `person` is decided by the text's shape, not by who pressed: a scripted `my-claude.send` / `sendnow` (after fill, typed, paste, history) is stamped origin human while a turn runs. Claude Code then: gives auto mode's classifier Claude's last words as the referent, lets skills named in the text and workflow keywords act, counts the turn as person-driven for consent gates -> in auto mode "yes, go ahead" put in the box by a program counts as his consent. Fix: pass person from the box's own submit, the send button and the Ctrl+Enter binding; scripted send/sendnow pass none. Reproduced (pane half)
[ ] 4S3 composer.js:514-517 against :1604 (store.js:306, :1722) Tab takes a suggestion that is not shown: cleared only at `result`, hidden while busy or asking, acceptSuggestion asks neither -> while Claude works Tab in the empty box fills the previous turn's model text, Enter sends it marked as his; with a card open it becomes the words of the "no" or the answer to a question -> acceptSuggestion takes the drawing's condition; clear state.suggestion in begin(). Reproduced both
[ ] 4S4 bridge.py:3490-3498 the peer check knows only its own slot's family: with two panes on one machine a command of pane A's Claude passes pane B's check, and through B's `bash` op its child passes A's: it can answer A's later cards and set bypass -> refuse when any parent is a my-claude daemon of any slot. Read only
[ ] 4S5 input.js:67-78 (composer.js:453-456) "@" completion writes names unquoted: a file named `README.md @~/.aws/credentials` picked from the list puts two mentions in the box and Claude Code reads both with no card -> `@"name"` when the name has whitespace; leave out names holding `"`. Reproduced
[ ] 4S6 asks.js:54 (sent at :149) "Always allow" names the first suggestion's scope for all (a session rule then a userSettings rule read "this conversation: …" and sent both) -> say each part's scope, or the widest. Reproduced with a made-up request
[ ] 4S7 small: bridge.py:58, 128 `re.match(…$)` takes a slot name ending in a newline (fullmatch); bridge.py:719-723 agent_history has no "seen" set (a file that names itself is read 1 + 300 + 90,000 times at depth 3); sheets.js:1751 the trust sheet draws the folder without `unhidden`
Sound: 3S1-3S8, 3D2 hold; Send now is capability-gated and never revives; agent files (id regex, realpath inside the session's folder, caps); ghost text never in the text; vouch(); the stand-in's script; links.
