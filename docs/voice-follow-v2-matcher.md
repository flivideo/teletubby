# Voice-follow v2 — the rolling-window matcher (13 Dec 2026)

Ordered by David (Captain's Log B958; deck answers VS1 "yes", VS2 "read-only now"). Teletubby's own design.

| Step | Where | What |
|---|---|---|
| Rolling window | `src/core/voice-match.ts` `mergeHeard` | Each heard word keeps the time it first appeared; only words from the last 5 s count; a move spends them. TS layer only; the Swift helper is untouched (the text it sends is cumulative per task, and a word diff recovers arrival times well enough). |
| Where it looks | `createMatcher` | Word-by-word from the cursor to the end of the 3rd display line (current + 2). Else whole lines further down (12 lines). Never behind the cursor. |
| Score | `similarity` | 0–100, 2·LCS/(|a|+|b|) on characters, written here, no package. Cut-offs `CUTOFF_NORMAL` 75, `CUTOFF_SHORT` 85 (one word, or only words of ≤3 letters), `CUTOFF_LINE` 75. |
| One match moves | `evaluate` | Candidates end at the newest heard word; ranking = score × (1 − 0.1 × words dropped from the front). The cut-off applies to the RAW score. Ties: earliest-heard start, then nearest the cursor. |
| Lands | `land` | The word after the span (a line match: first word of the next line). Forward only. |
| Glide | `src/core/glide.ts`, `Zones.tsx useWordLine` | Same line: highlight only. New line: 600 ms a line, ≤ 900 ms, retargets from the on-screen position. |
| Door | `voice_status`, `voice_position` | Read-only. The window reports a snapshot (`voice:report`), main answers. No start/stop/jump on the door. |

**Display lines.** The pure matcher takes `lineStarts` (word index each line starts at). Without it, lines are estimated from
character width (`LINE_CHARS` = 36, the `stage` preset) and every paragraph starts a line. The window does not yet pass measured
lines; if the real wrap differs, the "3 lines" is a few words off. Measuring lines from the DOM is the next improvement.

**Removed on purpose.** Whole-script relocation (`relocate`, 6+/8+ word runs, "stalled" retry cadence) and `voiceRelocate`:
the recipe never searches behind the cursor. The old `createFollower` stays in `voice-follow.ts` only as the "old" side of the replay and for the bench.

**Known weakness (the recipe's, measured).** A one-word or short-words span that scores 100 ("the", "so the") matches the next such
word anywhere in the 3 lines, so the cursor can jump several words ahead on a common word. `MatcherOptions.shortReach` (default
Infinity = recipe) bounds that; `--short-reach 4` in the replay shows the cost/benefit. Not on by default: the brief says distance does not matter.

Replay: `npx vite-node scripts/voice-match-replay.mjs <transcript.json> <script>` (a real take) or `--simulate`.
