# Backlog archive

Entries moved out of `docs/backlog.md`, and the earlier text of entries that were trimmed. Nothing here is open work.

## 28 Dec 2026: checked against origin/main `a30e49b`

### Archived: built. Presses are written to `<project>/teletubby/press-logs/` (`src/main/index.ts`, `src/renderer/src/press-log.ts`).

- **↓-press log.** Write a timestamped log of David's ↓ presses during a take. Without it, voice-follow can only be
  measured against speech, not against when David actually moved on (`docs/voice-follow-slice1-results-2026-11-03.md`).
  CLAUDE.md requires David's ask for new logging. Recommended: yes.
  - **Out of date (checked 27 Dec 2026):** a press log is written during a run, under <project>/teletubby/press-logs/.

### Archived: fixed. A request whose Host is not loopback is refused (`isLoopbackHost`, `src/main/control-server.ts`).

### AUD-01 [HIGH] a web page can get the control token by DNS rebinding

**Out of date (checked 27 Dec 2026):** a request with a foreign Host header is refused (403).

- **Where:** `src/main/control-server.ts:330` (`GET /api/session` hands out the bearer token when `sec-fetch-site` is `same-origin`); no `Host` check anywhere in the server; it listens on 127.0.0.1:7111 (`:502`).
- **What is wrong:** a page on `http://evil.example:7111` whose name is re-pointed to 127.0.0.1 is same-origin with itself, so the browser sends `sec-fetch-site: same-origin`; it reads the token, then calls `/api/rpc` with it (same origin, no CORS). Every verb (script and trigger writes, project file writes) is then open to that page. Reasoned, not reproduced. FliCut's audit (AUD-30) marked the same pattern down; the two should be decided together.
- **Test:** `test/agent-layer.test.ts`: `GET /api/session` with `Host: evil.example:7111` and `sec-fetch-site: same-origin` → 403; the same with `Host: 127.0.0.1:<port>` → 200. Fix: refuse any request whose `Host` is not `127.0.0.1:<port>` or `localhost:<port>`.

### Before trimming: Test today's story scripts

- **Test today's story scripts on Teletubby.** David: "rather than me reading scripts from Story Pilot I can easily just
  update it on Teletubby and play it from there."
  - **Partly out of date (checked 27 Dec 2026):** on editing: there is no edit control on screen, and AGENT-NOTES records that Teletubby never edits. The send was not checked.
  - Already built: Story Pilot's `story.script.send` writes the script into Teletubby (set `<folder>-scripts`, script
    `storypilot-<video>`, see `flistudio/modules/storypilot/server/story.ts` §Teletubby).
  - Check before he starts: the send works end to end on today's video, and he can **edit** the text on Teletubby.
  - Open question: when he edits on Teletubby, does the change flow back to Story Pilot's script versions (W4), or does
    it fork? Today it forks. Decide before it matters.

### Before trimming: Reopening

- **Reopening doesn't return to his place** (David, 6 Dec 2026, via e01-lead). After a restart Teletubby should open the same set, script and paragraph.
  - **Out of date (checked 27 Dec 2026):** reopening returns to the same place, apart from two edge cases found on 26 Dec.

### Before trimming: reliability pass

- **BIG, before any new features: Teletubby reliability pass** (David, 6 Dec 2026, E01 take; he stopped using it for the day; via e01-lead). Full evidence: `/Users/davidcruwys/dev/appyrigs/runs/videos/e01-lead/teletubby-fragility-2026-12-06c.md`.
  - The mic heard fine, but the aligner sat on `held-no-agreement` at p1 word 12 while the heard words grew; after a reset it gave no-match. Main process 82-95% CPU with voice on.
  - "Quit just closes": `create-console.ts` only quits on window-all-closed when the platform isn't darwin.
    - **Out of date (checked 27 Dec 2026):** for closing the window: the process was gone after the window closed, twice.
  - Asks: follow works from any clicked or scrolled place; honest status (never "on" when not following); Quit really quits; telemetry that shows a stall; then the hang/Cmd+Q and scroll-back items above. Reliability first, no new features until this passes a real take.

### Before trimming: TT-OPEN empty state

- **No empty state:** when there's no current script for the video David is working on, Teletubby shows whatever was last loaded.
  - **Partly out of date (checked 27 Dec 2026):** with nothing sent it says "No script for <video> yet". There is still no warning for another video's script.

### Before trimming: TT-OPEN agents open it

- **Agents can open it in front of David**, with test content, with no label.
  - **Partly out of date (checked 27 Dec 2026):** "app.sh start" now opens no window (read in app.sh, not tried). A test send still has no label.
