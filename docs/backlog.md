# Teletubby backlog

**Purpose**: Teletubby work that is planned but not active. Nothing here is built without David's go.

**For Agents**: Read before starting Teletubby work. Each entry gives its source and what it waits on.

*Status 2026-11-04: **warm**. David: "it's for the future because I'm not using it today… I might be using it at the
end of the afternoon. Keep it warm. We'll want to test our scripts on it today."*

## Merge review, 6 Dec 2026 (Fable): 4 findings from the merges since 1 Dec

Reading review of every merge on origin/main since 1 Dec 2026. Nothing was run; each is a hand trace of the code. Full report, with a proposed failing test for each finding: `/Users/davidcruwys/dev/ad/brains/openrig/rigs/exec/flivideo/pages/audits/merges-since-1-dec.md` (look up the id). **Nothing here gets built without David's go.**

### MR-15 [MEDIUM] re-reading the first copy of a repeated phrase jumps the prompter FORWARD to the later copy

- **Merge:** 986a310 (branch `reliability`, df51153) · **Kind:** bug (the merge title says "no wrong-copy jumps")
- **Where:** `src/core/voice-follow.ts:375-388` (`findFar`, a 5-word run ahead is believed, `farRun: 5` at line 40) and `src/core/voice-follow.ts:449` (`if (ahead !== null) return ahead;`: any 6-word match ahead wins, with no check that the same words also sit behind the cursor).
- **What is wrong:** The uniqueness rule was added for backward moves only. Forward moves have none. Script has "Have a think about what that means for..." in paragraph 2 and paragraph 5 (the E01 case). The cursor is on paragraph 4. The talent fluffs and goes back to re-read paragraph 2 without pressing the up arrow. After the 5th word ("have a think about what") `findFar` finds those words ahead in paragraph 5 and commits; the driver reports `advanced`, and `voiceAdvance` moves the screen to paragraph 5. The talent is reading paragraph 2 and the screen shows paragraph 5. It self-corrects only about 3 stalled partials after the two copies diverge (the backward rule then sees an 11-word run that fits only paragraph 2), so the screen goes r4 -> r5 -> r2. The review brief says a wrong jump on screen is worse than standing still. The four new repeated-phrase tests only start at `r3` reading the second copy, or at `r6` (both copies behind); none starts between the copies and reads the first.
- **Fix sketch:** Before a far or relocate jump forward, look for the same tail run behind the cursor too; if it fits both sides, stand still until the run grows past the shared words (then only one side still matches).

### MR-52 [LOW] the "lost you" chip stays up after the talent does what it asks, and through silence

- **Merge:** 986a310 · **Kind:** bug
- **Where:** `src/renderer/src/voice-live.ts:172-179` (the watchdog only acts when `v.state === 'following'`) and `src/renderer/src/voice-live.ts:242-253` (a manual move rebuilds the driver and resets the recogniser but never calls `setStatus`).
- **What is wrong:** "lost" is entered at `voice-live.ts:165-166`: the driver says lost (3+ stalled partials of 6+ words, relocation found nothing, `voice-driver.ts:152`) and nothing advanced for 8 s. It is left only when the next text event arrives (`setFollowState`), or voice is turned off. So: chip says "lost you — press ↓/↑ or read on"; talent presses ↑; the driver is rebuilt and is no longer lost, but the chip still says "lost you" until the recogniser sends the next partial. If the talent stops talking, it says "lost you" for as long as the silence lasts. The brief's item 2 was an honest status.
- **Fix sketch:** In the store subscriber after `ensureDriver()`, call `setStatus('waiting', engine)`; let the watchdog also drop `lost` to `waiting` with "no speech heard" after 8 s of no text.

### MR-53 [LOW] stall telemetry writes spoken words and script words into a log that is never rotated

- **Merge:** 986a310 · **Kind:** brief not met (review brief item 6: "no secrets, bounded file size") / follow-up never filed
- **Where:** `src/renderer/src/voice-live.ts:231-233` (`heardTail`: last 8 heard words; `expected`: next 6 script words), sent to main and logged at `src/main/index.ts:245-250`; heartbeat line at `src/main/index.ts:404`.
- **What is wrong:** The answer to "no script text or audio in logs?" is: no audio (only a byte count and a peak level), but yes text. Every partial that does not move the cursor adds a line with 8 words of what was said and 6 words of the script. During an ad-lib that is several lines a second. The heartbeat adds a line every 5 s while any Electron process is over 60% CPU. The review notes that `.logs/app.log` "is never rotated ... worth watching", and nothing was filed. `.logs/` is git-ignored, so this is disk growth and unpublished-script text at rest on the Mac, not a leak. `heartbeat.json` itself is fine (one small file, replaced each beat, no text).
- **Fix sketch:** Log `heardTail`/`expected` once per stall (when `stalled` first reaches 3 and on relocation), and add log rotation or a size cap to the backlog.

### MR-54 [LOW] open items from the review and build report are not in docs/backlog.md

- **Merge:** 986a310 · **Kind:** follow-up never filed
- **Where:** `docs/backlog.md:30-48` on origin/main (no line for any of the below; the "BIG ... reliability pass" entry still reads as untouched, including "create-console.ts only quits on window-all-closed when the platform isn't darwin", which is no longer true: `src/main/create-console.ts:105-107`).
- **What is wrong:** Promised or listed, not filed: (1) review section 4: a forced exit after 4 s can leave `control.json` naming a dead pid, because `close()` waits for `server.close()` before removing the file (`src/main/control-server.ts:485-489`); the review gave the fix and said "yours to schedule". (2) Review section 4: after David closes the window the app now quits, so Story Pilot / FliStudio pushes (`write_script`, `stage_select`) get "absent" where they used to land. (3) Review section 5: the appytron template should get the `window-all-closed` change; until then `ct0108` fails on main for one more reason. (4) Review section 6: `app.log` is never rotated. (5) Review section 1: the speed test is warm-cache only (`test/voice-follow.test.ts:187-194`). (6) Build report: CLAUDE.md is stale about restoring the place. (7) The backlog entries this merge closed or part-closed (scroll-back, Cmd+Q, heartbeat) are not marked. The hang itself and the one-press restart are still in the backlog (line 38), correctly.
- **Fix sketch:** Remove the control file first in `close()`, then close the server; add the seven lines to the backlog.

## Gate of voice-pipe-fix, 7 Dec 2026 (Fable): merged, 5 follow-ups

The 6 Dec hang fix is merged (helper pipes off the worker pool, sync log, sync `control.json` removal, exit watchdog). Gate report: `/Users/davidcruwys/dev/ad/brains/openrig/rigs/exec/flivideo/pages/teletubby-reliability/gate-2026-12-07.md`. This closes MR-54 item (1). **Nothing below gets built without David's go.**

- **VP-1 [MEDIUM] not yet tried with the real speech helper and a real mic.** The gate drove the real bridge code against a stand-in helper only. On a Mac with a screen: voice on/off 5+ times in one run, words highlight every time, then Cmd+Q ends the process and `control.json` is gone.
- **VP-2 [LOW] dropped mic audio is silent.** `src/main/voice/apple-bundle.ts` (`write`) drops audio once 1 MB is queued for a helper that stopped reading, and logs nothing. Log one line when dropping starts and one when it ends. 1 MB is 32 s of audio: safe for memory, but a helper that wakes up after that is 32 s behind the talent; consider a few seconds instead.
- **VP-3 [LOW] `.logs/app.log` now grows for ever.** `tee -a` keeps every run (wanted: the 6 Dec log was wiped by the restart). With MR-53 it needs rotation or a size cap.
- **VP-4 [LOW] a stalled log reader now pauses the main process.** The log is synchronous, so if `tee` (or overmind behind it) stops reading, the main process waits once the pipe's 64 KB is full. Measured at the gate: 25 µs a line normally; with the reader stalled 2 s, one log call took 1.9 s. Unlikely, but new. A file destination of the app's own would remove it.
- **VP-5 [LOW] `scripts/app.sh stop` (SIGTERM) has no exit watchdog.** Only Cmd+Q / window close / `system_quit` arm it. With the pipe fix nothing should park a pool thread, so this matters only if another cause appears.

## Warm: likely today, late afternoon

- **Test today's story scripts on Teletubby.** David: "rather than me reading scripts from Story Pilot I can easily just
  update it on Teletubby and play it from there."
  - Trimmed 28 Dec 2026: Teletubby has no edit control and never edits (AGENT-NOTES), so editing there is dropped from this item. Earlier text in `docs/archive/backlog-archive.md`.
  - Already built: Story Pilot's `story.script.send` writes the script into Teletubby (set `<folder>-scripts`, script
    `storypilot-<video>`, see `flistudio/modules/storypilot/server/story.ts` §Teletubby).
  - Still to check: the send works end to end on today's video.

## Next, needs David's ask

- **Voice-follow real numbers.** After the press log: record at least 3 scripted takes and compare follow vs presses.
  Slice 1 (`d748f8a`, ported Textream PromptMatcher) is merged but switched off.

- **Drive a narrated deck by David's voice** (David, 18 Nov 2026): play a narrated 16:9 deck (e.g. https://claude.ai/artifact/LqFvLeSyRQmbpMT1GBNaem) while David talks to camera, with the slides following his voice. Full item: FliStudio `docs/backlog.md`, "Narrated slide deck as a ready-made presentation David talks over". Builds on voice-follow slice 1 above.

- **Voice mode silently stops after scrolling back** (David, 6 Dec 2026, E01 take, via e01-lead). After scrolling back a few paragraphs, voice mode stops following and nothing shows it; talking again does not move the script forward.
  - Should: follow resumes from the paragraph he stepped back to. If follow ever stops, the voice switch shows it (off / paused), never still on.
  - Done when: voice mode on, back two paragraphs, speak the shown paragraph, it advances; a test for the moved-backwards path; David checks in a real take.
- **Teletubby listening vs Ecamm Live recording conflict: investigate first** (David, 6 Dec 2026, via e01-lead). Teletubby listening to his voice seems to conflict with Ecamm Live recording the video.
  - Not yet known what the conflict looks like (follow lag, Ecamm audio changes, CPU, both claiming the mic); e01-lead is asking David.
  - Should first: reproduce with Ecamm recording and voice mode on, name the conflict, 2-3 options with a recommendation. Teletubby never touches Ecamm (docs/north-star.md).
  - Source for both: `/Users/davidcruwys/dev/appyrigs/runs/videos/e01-lead/teletubby-feedback-2026-12-06.md`.

- **Hang after voice start; Cmd+Q does nothing; one-press force restart** (David, 6 Dec 2026, E01 take, via e01-lead). The app went silent right after voice start (Apple speech helper, QuadCast mic), 0% CPU, control port 7111 refused, window stuck on "loading the set", Cmd+Q ignored; `scripts/app.sh stop` stopped it. David wants race conditions, locks and failures investigated.
  - Should: find what the main process waits on after voice start (repro with the scroll-back item above); Cmd+Q always quits (force after a timeout); a main-process heartbeat and quit-asked / quit-stuck log lines; a one-press force restart David can use himself (Pocket Control or FliStudio's update strip).
  - Done when: hang explained or reproduced, Cmd+Q quits in every state tested, forced restart is one press.
- **Reopening after the script changed lands elsewhere** (asked 6 Dec 2026: the same set, script and paragraph after a restart).
  Trimmed 28 Dec 2026: reopening now returns to the same place. Still true: a script changed while the app is shut moves him,
  because the remembered paragraph is found by its position (`src/renderer/src/store.ts`, `load`). Fixing it means saving the
  words with his place. Earlier text in `docs/archive/backlog-archive.md`.
- Note for the Ecamm conflict item: Teletubby voice and Ecamm both use the HyperX QuadCast mic.
  - Source: `/Users/davidcruwys/dev/appyrigs/runs/videos/e01-lead/storypilot-teletubby-feedback-2026-12-06b.md`.

- **BIG, before any new features: Teletubby reliability pass** (David, 6 Dec 2026, E01 take; he stopped using it for the day; via e01-lead). Full evidence: `/Users/davidcruwys/dev/appyrigs/runs/videos/e01-lead/teletubby-fragility-2026-12-06c.md`.
  - The mic heard fine, but the aligner sat on `held-no-agreement` at p1 word 12 while the heard words grew; after a reset it gave no-match. Main process 82-95% CPU with voice on.
  - Asks: follow works from any clicked or scrolled place; honest status (never "on" when not following); telemetry that shows a stall; then the hang/Cmd+Q and scroll-back items above. Reliability first, no new features until this passes a real take.
  - Trimmed 28 Dec 2026: closing the window now quits the app. Earlier text in `docs/archive/backlog-archive.md`.


- **Quit can leave a stale `control.json` (after the brake).** The control server's `close()` (`control-server.ts:485`) waits for `server.close()` before removing `control.json`; a long in-flight verb can hold that past the 4 s force-exit, leaving a `control.json` naming a dead pid (the old bug back). Fix: remove the file first, or `server.closeAllConnections()` after a short grace. Low risk, small. Source: Fable review of reliability, 6 Dec 2026 (`/Users/davidcruwys/dev/ad/brains/openrig/rigs/exec/flivideo/pages/teletubby-reliability/review.md` §4).

## Banked

- Script on demand (fill-in and rescue): `docs/briefs/script-on-demand-2026-10-11.md`, a draft, not authorised.

## From the codebase audit (7 Dec 2026)

Read-only audit of origin/main `ce1792c` (architecture, code quality, tests, doc drift, shared drift). Nothing was run: every item is from reading the code. Ids are `AUD-nn`; each has a test that fails today and passes once fixed.

### AUD-02 [HIGH] nothing makes the tests or the typecheck run; three tests depend on one Mac's files
- **Where:** `.githooks/pre-push` runs only `api:check`; no CI. `test/ct0108-tester.test.ts:14` (an absolute path to another repo on one Mac), `:64`, `:123`, `:250` (`skipIf` on that file, a skill folder and a `/tmp` log).
- **What is wrong:** a red suite or a type error can be pushed. The three tests skip on every other machine and, with the sealed HOME, probably everywhere: they check nothing and say nothing.
- **Test:** a conventions test that requires `vitest run` and `npm run typecheck` in the hook and fails on `skipIf(` / `runIf(` in `test/`; move the three to fixtures copied into the repo.

### AUD-03 [MEDIUM] SYSTEM.md and AGENT-NOTES.md are 28 commits behind, and AGENT-NOTES is over its size limit
- **Where:** `docs/SYSTEM.md`, `docs/AGENT-NOTES.md` (stamped `243e255`; 28 commits since touch 31 source paths, e.g. `8b5ba99`, `e2d032c`, `f09ed6b`); AGENT-NOTES is 9,725 bytes (limit 8,192).
- **Remedy:** regenerate with `dev-team:system-context` (refresh mode).
- **Test:** `check_context.py .` exits 0.

### AUD-04 [MEDIUM] CLAUDE.md loads 696 lines into every session, mostly history
- **Where:** `CLAUDE.md:39-426` ("Current state": sessions 1, 2, 3… as they landed); `:661` heading "via Lisa" while its body says `appydave:kadie`; `README.md` has no "True at" stamp (`check_readme.py` exit 1).
- **Remedy:** retire the session history to `docs/` (it is a record, not a rule); keep the North Star, the capability-core rules, running it and the gotchas; fix the heading; stamp the README.
- **Test:** `check_readme.py . --ref origin/main` exits 0; a doc test caps CLAUDE.md (e.g. 250 lines).

### AUD-05 [MEDIUM] four files carry most of the app
- **Where:** `src/shared/script-set.ts` (2,141 lines), `src/core/handlers.ts` (1,625), `src/renderer/src/store.ts` (1,378), `src/renderer/src/App.tsx` (1,168).
- **What is wrong:** every new verb lands in `handlers.ts`; every new screen state in `store.ts`. Hard to test one part alone.
- **Test:** after a split by family (scripts, triggers, rigs, voice), a conventions test caps `src/` files at 1,000 lines.

### AUD-06 [MEDIUM] "name the verb of a refused call" is built three times across the suite
- **Where:** `src/main/control-server.ts:144-185` (`peekJson`, `strangerVerb`); the same job in FliTools `src/events/calls.ts:117` and FliCut `src/main/control-surface.ts:1515`. Also two core libraries for one job: `atomicWrite` and `z` from `@appydave/core` (`src/core/project-store.ts:20`, `src/main/file-author.ts:5`) beside `@flivideo/core`.
- **What it should do:** move `strangerVerb` into fli-core beside `doorRefusal`, then use it here.
- **Test:** `strangerVerb` is imported from `@flivideo/core`; no local `peekJson` in `src/`.

### AUD-07 [LOW] `fli.tubby.json` drops fields a newer Teletubby wrote
- **Where:** `src/core/project-store.ts:33` (`projectFileSchema = z.object`), `:123` (`writeProjectSets` writes only `schema`, `project`, `sets`).
- **What is wrong:** with two machines on one synced project (`docs/setup-on-another-machine.md`), an older build saving a set strips fields a newer one added.
- **Test:** `test/project-store.test.ts`: a project file with an extra top-level key and an extra key on a set survives read → write.

### AUD-08 [LOW] any link scheme goes to the system opener; no navigation guard
- **Where:** `src/main/window-manager.ts:48-49` (`setWindowOpenHandler` → `shell.openExternal(url)` for any scheme); no `will-navigate` handler.
- **Test:** `test/window-manager.test.ts`: a `file:` or custom-scheme URL is refused; only `http(s):` opens.

### AUD-09 [LOW] `FileAuthor` is used only by its own test
- **Where:** `src/main/file-author.ts` (writes and `git commit`s files); no import in `src/`.
- **Remedy:** delete it with its test, or wire it where it was meant to go.
- **Test:** `git grep FileAuthor -- src` names a caller, or the file is gone.

## TT-OPEN: what you see when it opens (and when it opens on its own), 13 Dec 2026 (filed by fli-advisor; owner fli-developer)

**First deliverable is a design artifact, not code. Building waits for David's picks on its Decisions slide.**

**What happened (13 Dec 2026, ~10:05–10:15 Thai, E02 recording day)**
- David looked at Teletubby before E02 had a script. It was showing E01 payroll's script: `e01-payroll/script/storypilot/project/scripts/main-2/script.json` (its v0004/v0005 versions hold the same line).
  - Title bar: "Teletubby · STORY PILOT – BUILDING SOFTWARE THAT FITS YOUR BUSINESS IS THE WAY TO GO".
  - Left pane: "Every month I had to pay my team correctly, and it never stayed still." (the active line, on yellow), then NEXT "I run a small business and I make videos…".
  - Right pane: "01 STORY PILOT – BUILDING SOFTWARE…", lens MINOR.
  - Status bar: `beat 1/14 · driving Paragraph · lens left · ↑ ↓ space step · ⌘← ⌘→ script`, VOICE-PROFILE · BUILD-STO…, VOICE OFF, CADENCE, A/B/C, SETUP.
- David's feedback: he couldn't tell what he was looking at, it was a bad experience, and it needs a proper think-through on a page.
- Cause: FliDeveloper's voice-follow live check opened Teletubby (it had been stopped) with an old E01 script. Nothing on screen said which project or video this was, whether it was a test, or who sent it. FliDeveloper has since closed it again.
- It's logged in the E02 friction log: `/Users/davidcruwys/dev/video-projects/v-appydave/e02-appyinvoice/resources/project/e02-appyinvoice/friction-log.md`.

**What's still missing**
- **No sense of where you are:**
  - The title bar shows a Story Pilot story title, not the brand, the video code (E01/E02), the video name or the script version.
  - "STORY PILOT – …" reads like an app name, not a script name.
- **No source or freshness:** no "sent by Story Pilot at 10:05", no "test send by fli-developer", and no sign that the script is stale.
- **Another video's script gives no warning.** With nothing sent, it now says "No script for <video> yet" (trimmed 28 Dec 2026). A script left over from another video still shows with no warning.
- **Jargon in the chrome:** "driving Paragraph", "lens left", "MINOR", "VOICE-PROFILE · BUILD-STO…" (cut off), "CADENCE", "A B C". Nothing explains them, and a non-developer can't decode them.
- **A test send has no label.** `scripts/app.sh start` now opens no window (trimmed 28 Dec 2026). A script sent as a test still looks like a real one.

**What it should do (to be designed in an artifact first)**
1. **Identity bar:** brand · video code + name · script name + version · "sent from Story Pilot, <time>". A test send carries a visible TEST badge and the sending seat's name.
2. **Opening states:**
   - Nothing sent for the current video: an empty state, "No script for E02 yet. Send one from Story Pilot (or Launch in FliStudio)."
   - A script from another video: a clear warning ("This is E01's script from 5 Dec"), with one-click Clear.
   - A fresh send: it opens straight on line 1.
3. **Ready check before recording:** a short "Ready?" screen (mic, voice-follow on or off, which script and version) before the first line goes live.
4. **Plain-language chrome:** rename or explain the status-bar terms, or hide them behind SETUP. Nothing important gets cut off.
5. **Agent etiquette:** an agent test run doesn't take over the front of David's screen. It runs hidden or marked as a test, and closes when done.

**What exists to build on**
- Teletubby's app state: `~/Library/Application Support/teletubby/` (teletubby.json, heartbeat.json, press-logs/).
- The send path: Story Pilot → Send to Teletubby, or Launch in FliStudio (FliDeveloper, 13 Dec 03:11Z).
- The voice-follow rebuild is merged (worker teletubby-voice, M2).
- The E02 story is `/Users/davidcruwys/dev/video-projects/v-appydave/e02-appyinvoice/script/storypilot/project/story.json`, with 0 segments as of 13 Dec morning.
- The owner is fli-developer@exec.

**What "done" looks like**
- First, a light-mode AppyDave artifact (a canvas:visual-brief deck). It shows Teletubby's opening states (empty, stale or other-video, fresh send, test send, ready check) as mock screens with real data, plus the renamed chrome. It has a Decisions slide for David, who picks before anything is built.
- Then the build. Opening Teletubby with no E02 script shows the empty state, not E01. A test send is visibly labelled. David can say what he's looking at without asking.

**Open questions**
- Should an agent ever bring Teletubby to the front, or only David's own "Send" or "Launch"?
- Should it be remembered per video (open on the last E02 script), or only follow the last send?
- Which status-bar controls must stay visible while recording, and which move into SETUP?

## Left over from the 26 Dec 2026 try-out (made-up projects)

Filed 28 Dec 2026. Nothing here is built without a go.

- **A version name with a space makes the project's scripts unreadable (fault).**
  - What happens: `write_transcript` accepts a `corpus` with a space ("second take"); the next write fails because `fli.tubby.json` "does not match the shape (corpus must be a slug)", and the project's scripts cannot be reached. Seen once.
  - Should: the name is refused, or made safe, before anything is saved.
  - Done when: a version name with a space leaves the project readable; a test covers it.
  - Status: recommended, no yes yet.
- **A new project for another code stays listed.**
  - What happens: "+ New project" for another video code makes a set that vanishes from the panel once you click away.
  - Should: it stays listed.
  - Done when: create one, click away: it is still there.
  - Status: filed, no decision yet.
- **Match a project by more than its code.**
  - What happens: two folders whose names start with the same code both have their sets listed as the open project's.
  - Should: only the open folder's sets count as its own.
  - Done when: two such folders list separately.
  - Status: filed, no decision yet.
- **Esc on "+ New project" clears the name.**
  - What happens: Cancel or Esc keeps the typed text, so typing again appends to it. Rename and save-as clear it.
  - Should: it clears like the others.
  - Done when: type, Esc, open again: empty.
  - Status: filed, no decision yet.
- **A key press just before closing is remembered.**
  - What happens: a press in the last 0.4 s before closing the window is lost.
  - Should: the last press is saved.
  - Done when: press and close at once: it reopens at that beat.
  - Status: filed, no decision yet.
- **No second copy by accident.**
  - What happens: a copy started outside `app.sh` opens another window with no control door.
  - Should: a second start brings up the running one.
  - Done when: starting twice leaves one window.
  - Status: filed, no decision yet.
- **Opening with no project lists its scripts.**
  - What happens: started with no project argument it shows "No project open", and the project's own scripts are not listed.
  - Should: they can be picked from the panel.
  - Done when: start with no argument and open a project script.
  - Status: filed, no decision yet.
- **A script the person wrote is not labelled "source".**
  - What happens: your own written script is chipped "source" (tooltip: not a performance script).
  - Should: the label says it is their own script.
  - Done when: the chip reads that way on screen.
  - Status: filed, no decision yet.
- **Plain words in the one-version message.**
  - What happens: "Pick another corpus… control API" shows when there is only one version.
  - Should: plain words with no developer terms.
  - Done when: the line reads plainly.
  - Status: filed, no decision yet.
- **Changing script and back keeps the beat.**
  - What happens: changing script or project and coming back starts at beat 1 (by design today).
  - Should: it returns to the beat left.
  - Done when: go to beat 5, switch away and back: beat 5.
  - Status: filed, no decision yet.
- **End-of-script card is off screen when trigger words are listed (fault).**
  - What happens: at the last beat the "End of this script / Go to script NN" card sits below the lane, so the end warning and its button are never seen. Without trigger words it shows normally. `.tt-reading-list { padding-bottom: 78vh }` (`src/renderer/src/index.css`) sits between the last trigger and the card.
  - Should: the card shows under the last line.
  - Done when: with Triggers and Paragraph zones, stepping to the last beat shows the card on screen.
  - Status: yes, pictures first: two pictures are made, waiting on a pick. Nothing changes until then.
