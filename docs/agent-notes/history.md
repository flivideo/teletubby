---
status: moved verbatim from docs/AGENT-NOTES.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: history

Dated reliability and voice-follow notes, text unchanged.

## Reliability pass (6 Dec 2026, branch `reliability`)

- **Heartbeat:** `<userData>/heartbeat.json` every 5 s (pid, event-loop `lagMs`, `cpuPct`, `rssMb`, voice on/engine/`lastTextAgoMs`,
  and `processes[]`: CPU per Electron process); one `heartbeat` log line a minute, or at once on lag > 500 ms / any CPU > 60%.
  A stale file = the main process stalled. `cpuPct` is MAIN only; the aligner runs in the renderer (`processes[type=Tab]`).
- **Quit:** `src/main/quit-guard.ts`. ⌘Q, the menu, `system_quit` and closing the last window all end in `will-quit`; the
  orderly stop gets 4 s, then `app.exit(0)`. Log lines `quit.asked` / `quit.stopped` / `quit.stuck`. The darwin
  "stay alive with no window" default is gone on purpose.
- **Superseded 13 Dec 2026:** the matcher below (3-of-4 agreement, `findFar`, relocation) is replaced by `src/core/voice-match.ts`; see `docs/voice-follow-v2-matcher.md`. The heartbeat and quit notes still hold.
- **Voice stall:** `aligner.step` logs `stalled`, `lost`, `hearMs`, and on a stall `heardTail` vs `expected`. After 3 stalled
  partials the driver relocates over the WHOLE script (6+ word run at the tail of the speech; see below); failing that
  the chip says "lost you". `status.downgraded` logs the clock-based drop from "following".
- `findFar` was a whole-script edit-distance scan per partial (~150 ms on 2,400 words); now memoised and limited to recent
  speech. It runs in the RENDERER (`voice-live.ts`), so it explains a pegged renderer, not a stalled main process or a
  refused port: the 02:59Z hang is still unexplained.
- **Relocation (review, 6 Dec):** forward wins (nearest copy ahead); backwards needs an 8+ word run that fits ONE place in
  the script, so a repeated phrase ("Have a think about…" twice in E01) or a common ad-lib never pulls the prompter back.
  `findFar` takes the run reaching furthest into the speech, then the NEAREST copy (it took the farthest).
