# Teletubby backlog

**Purpose**: Teletubby work that is planned but not active. Nothing here is built without David's go.

**For Agents**: Read before starting Teletubby work. Each entry gives its source and what it waits on.

*Status 2026-11-04: **warm**. David: "it's for the future because I'm not using it today… I might be using it at the
end of the afternoon. Keep it warm. We'll want to test our scripts on it today."*

## Warm: likely today, late afternoon

- **Test today's story scripts on Teletubby.** David: "rather than me reading scripts from Story Pilot I can easily just
  update it on Teletubby and play it from there."
  - Already built: Story Pilot's `story.script.send` writes the script into Teletubby (set `<folder>-scripts`, script
    `storypilot-<video>`, see `flistudio/modules/storypilot/server/story.ts` §Teletubby).
  - Check before he starts: the send works end to end on today's video, and he can **edit** the text on Teletubby.
  - Open question: when he edits on Teletubby, does the change flow back to Story Pilot's script versions (W4), or does
    it fork? Today it forks. Decide before it matters.

## Next, needs David's ask

- **↓-press log.** Write a timestamped log of David's ↓ presses during a take. Without it, voice-follow can only be
  measured against speech, not against when David actually moved on (`docs/voice-follow-slice1-results-2026-11-03.md`).
  CLAUDE.md requires David's ask for new logging. Recommended: yes.
- **Voice-follow real numbers.** After the press log: record at least 3 scripted takes and compare follow vs presses.
  Slice 1 (`d748f8a`, ported Textream PromptMatcher) is merged but switched off.

- **Drive a narrated deck by David's voice** (David, 18 Nov 2026): play a narrated 16:9 deck (e.g. https://claude.ai/artifact/LqFvLeSyRQmbpMT1GBNaem) while David talks to camera, with the slides following his voice. Full item: FliStudio `docs/backlog.md`, "Narrated slide deck as a ready-made presentation David talks over". Builds on voice-follow slice 1 above.

- **Voice mode silently stops after scrolling back** (David, 6 Dec 2026, E01 take, via e01-lead). "If I scroll my paragraphs backwards, the voice mode stops working but there's no indication… I start talking again but it doesn't move forward."
  - Should: follow resumes from the paragraph he stepped back to. If follow ever stops, the voice switch shows it (off / paused), never still on.
  - Done when: voice mode on, back two paragraphs, speak the shown paragraph, it advances; a test for the moved-backwards path; David checks in a real take.
- **Teletubby listening vs Ecamm Live recording conflict: investigate first** (David, 6 Dec 2026, via e01-lead). "A lot of conflict between listening to my voice, which Teletubby is doing, and recording my video, which Ecamm Live is doing."
  - Not yet known what the conflict looks like (follow lag, Ecamm audio changes, CPU, both claiming the mic); e01-lead is asking David.
  - Should first: reproduce with Ecamm recording and voice mode on, name the conflict, 2-3 options with a recommendation. Teletubby never touches Ecamm (docs/north-star.md).
  - Source for both: `/Users/davidcruwys/dev/appyrigs/runs/videos/e01-lead/teletubby-feedback-2026-12-06.md`.

- **Hang after voice start; Cmd+Q does nothing; one-press force restart** (David, 6 Dec 2026, E01 take, via e01-lead). The app went silent right after voice start (Apple speech helper, QuadCast mic), 0% CPU, control port 7111 refused, window stuck on "loading the set", Cmd+Q ignored; `scripts/app.sh stop` stopped it. David: "Race conditions, locks, or failures need to be investigated."
  - Should: find what the main process waits on after voice start (repro with the scroll-back item above); Cmd+Q always quits (force after a timeout); a main-process heartbeat and quit-asked / quit-stuck log lines; a one-press force restart David can use himself (Pocket Control or FliStudio's update strip).
  - Done when: hang explained or reproduced, Cmd+Q quits in every state tested, forced restart is one press.
- **Reopening doesn't return to his place** (David, 6 Dec 2026, via e01-lead). After a restart Teletubby should open the same set, script and paragraph.
- Note for the Ecamm conflict item: Teletubby voice and Ecamm both use the HyperX QuadCast mic.
  - Source: `/Users/davidcruwys/dev/appyrigs/runs/videos/e01-lead/storypilot-teletubby-feedback-2026-12-06b.md`.

- **BIG, before any new features: Teletubby reliability pass** (David, 6 Dec 2026, E01 take; he stopped using it for the day; via e01-lead). Full evidence: `/Users/davidcruwys/dev/appyrigs/runs/videos/e01-lead/teletubby-fragility-2026-12-06c.md`.
  - The mic heard fine, but the aligner sat on `held-no-agreement` at p1 word 12 while the heard words grew; after a reset it gave no-match. Main process 82-95% CPU with voice on.
  - "Quit just closes": `create-console.ts` only quits on window-all-closed when the platform isn't darwin.
  - Asks: follow works from any clicked or scrolled place; honest status (never "on" when not following); Quit really quits; telemetry that shows a stall; then the hang/Cmd+Q and scroll-back items above. Reliability first, no new features until this passes a real take.

- **Quit can leave a stale `control.json` (after the brake).** The control server's `close()` (`control-server.ts:485`) waits for `server.close()` before removing `control.json`; a long in-flight verb can hold that past the 4 s force-exit, leaving a `control.json` naming a dead pid (the old bug back). Fix: remove the file first, or `server.closeAllConnections()` after a short grace. Low risk, small. Source: Fable review of reliability, 6 Dec 2026 (`/Users/davidcruwys/dev/ad/brains/openrig/rigs/exec/flivideo/pages/teletubby-reliability/review.md` §4).

## Banked

- Script on demand (fill-in and rescue): `docs/briefs/script-on-demand-2026-10-11.md`, a draft, not authorised.
