---
created: 2026-12-17
---
# Voice-follow v3 — report

Brief: `.appynet/briefs/voice-follow-v3.md`. Branch `voice-follow-v3`. Worker: M2, Sonnet.

**Verdict: the code, the harness and the tests are in and green. The Apple helper could NOT be run on the M2, so the
before/after scores below are on David's real words and timings through a stand-in recogniser, not through Apple's.
One command on the M4 (below) turns them into real-Apple scores.**

## What broke on 16 Dec, and what I found

| Symptom | Cause found | Fix |
|---|---|---|
| Lit "I built" while he read "studio" (ran ahead) | A 1-2 word span matched ANY distance ahead in the next 3 lines (`shortReach` was off); a repeated phrase two lines on won | `shortReach` 4 on by default; a span starting more than 8 words ahead needs 3+ heard words; whole-line fallback cut-off 75 to 85 (a re-read scored 79 against a line two paragraphs on and jumped there) |
| Stalled for good mid-script | Nothing restarts a stall. Also: spans must END at the newest heard word, so one ad-libbed word at the tail  hides the matching words before it (seen on e02 take 1, 90-100 s: 10 s stuck) | Stall watchdog + `matcher.reanchor`: any stretch of the last 8 heard words, 4+ agreeing at 85+, forward only, refuses when the same words are BEHIND the cursor (a re-read) |
| "waiting · apple", never moved | The helper can go quiet while the mic has sound | Watchdog in `voice-session.ts`: mic sound ~6 s with no recogniser text, restart the helper (12 s cool-down), logged `watchdog.restart-helper` |
| Long stream degrades | Brief said one long stream; the code already swapped every 50 s with NO audio overlap, so the word spoken across a swap was lost | Helper swaps every 20 s (`--swap`), replays the last 3 s (`--overlap`) into the new task; matcher dedups via `mergeHeard` |

Every re-anchor and restart is logged (`watchdog.reanchor`, `watchdog.restart-helper`, `apple.restart`).

## Real takes used (copied read-only from the M4 to `~/dev/ad/flivideo/real-takes`, nothing moved)

`~/Movies/Elgato Studio` on the M4 is empty. David's reads are FliHub narration recordings: `v-appydave/e02-appyinvoice/hub/recordings/01-{1,2,3}-narration.mov`
(17 Dec 09:24-09:31 M4 clock, i.e. the attempts AFTER the 16 Dec morning one; that morning's audio is not on disk) and `e01-payroll/hub/recordings/03-{4,5,6}-narration.mov`
(8 Dec). Words and times: the ElevenLabs transcripts FliHub already made. Scripts: the Prompter files in `~/Documents/Elgato Studio/Scripts`.
Used: **e02 take 1** (154 s, opening), **e02 take 3** (258 s, second half, includes re-reads), **e01 take 4** (235 s). Not used: e02 take 2 and e01 takes 5-6 (inserts that are not in the script).
The 16 kHz audio is beside them for the Apple run. A small copy (words + times, no audio) lives OUTSIDE this public repo at `~/dev/ad/flivideo/real-takes/fixtures` (opt-in test: `test-this-mac/voice-v3-real-takes.test.ts`).

## How scored (`src/core/voice-v3-replay.ts`, `scripts/voice-v3-replay.mjs`)

- Truth = where he really was: his words aligned to the script (content words, in-order LCS over the whole script, short words interpolated). **Truth is approximate**: he re-reads and paraphrases, and a paraphrased stretch looks like "he has not got there yet", so some "lead" is the truth under-crediting him and some "stall" is a re-read.
- lead = furthest the cursor was ahead (words) and seconds spent more than 2 words ahead; lag = median words behind; longest stall = longest time the cursor sat still while he was 3+ words further on; finished = reached the end of what he read.
- The recogniser is a MODEL: his real words at their real times, one partial per word 0.6 s later, a new task every 50 s (v2) or 20 s with 3 s overlap (v3). "Deaf" rows add two stretches (60-95 s, 170-200 s) where it says nothing until restarted: that is my stand-in for "goes quiet", not a measurement.

## Scores (model recogniser; each row adds one fix)

Healthy recogniser (`--no-fault`): isolates the matcher fixes.

| Take | Config | lead max (words) | seconds >2 words ahead | longest stall | finished |
|---|---|---|---|---|---|
| e02 take 1 | v2 | 163 | 69 | 2 s | yes (ran past the end) |
| | v3 | 18 | 27 | 2 s | yes |
| e02 take 3 | v2 | 123 | 192 | 6 s | yes |
| | v3 | 30 | 113 | 24 s | yes |
| e01 take 4 | v2 | 133 | 174 | 3.5 s | no |
| | v3 | 15 | 34 | 3 s | no (94 %) |

Recogniser goes deaf twice (default run):

| Take | Config | lead max | s ahead | longest stall | finished | reanchors / restarts |
|---|---|---|---|---|---|---|
| e02 take 1 | v2 | 6 | 8 | 44 s | yes | - |
| | v3 | 18 | 27 | 11.5 s | yes | 4 / 1 |
| e02 take 3 | v2 | 57 | 102 | 60 s | no | - |
| | v3 | 13 | 47 | 60 s | yes | 15 / 2 |
| e01 take 4 | v2 | 133 | 139 | 31 s | no | - |
| | v3 | 15 | 29 | 14.5 s | no (94 %) | 4 / 2 |

Per-fix rows are in the script output (`npx vite-node scripts/voice-v3-replay.mjs [--no-fault]`).

## What each fix did

- **Guards (shortReach 4, far-reach, line 85)**: the big one. Run-ahead on the real words fell from 123-163 words to 15-30 (a v2 cursor ran off the END of take 1). Cost: slightly more lag (p90 lag 5 to 33 words on e02 take 3, healthy recogniser: a legitimate jump of more than 4 words on a single word is now refused and is caught later or by the watchdog).
- **Rolling re-recognition**: no change on the model, as expected: the model has no stream decay, and the replayed overlap is deduplicated. Its real benefit (no lost word at a swap, no degradation on a long stream) can only be measured through Apple. The dedup is unit-tested (`test/voice-v3.test.ts`).
- **Watchdog**: with a deaf recogniser the longest stall fell 44 s to 11.5 s (take 1) and 31 s to 14.5 s (take 4); take 3's 60 s stall is a re-read passage the truth marks as "not got there" and the watchdog correctly refuses to jump on. The re-anchor also moved the cursor ahead of the truth by up to 18 words on a paraphrased passage (take 1, ~100 s); that is the cost.

## NOT proven

1. **Apple's recogniser on these takes.** `TeletubbySpeech` on the M2: Speech Recognition permission is `not_determined` and there is no one at the M2 to click Allow, so `scripts/apple-capture.sh` cannot run here. The M4 has the permission. On the M4: `scripts/apple-capture.sh <take.16k.wav> <out.jsonl> before|after` per take (real speed, no window, on-device, free), then `npx vite-node scripts/voice-v3-replay.mjs --events <dir>` scores the real logs; the real-take wavs are in `~/dev/ad/flivideo/real-takes` on the M2 (copy over, or re-extract from the M4's recordings).
2. **A live mic with David reading.** Nothing was launched. The renderer wiring (`voice-live.ts` stall timer) and `voice-session.ts` restart are typechecked and unit-tested, not seen in the window. Per the repo rule, no renderer change should land mid-recording block: stage this branch behind a take boundary.
3. The 16 Dec morning audio (not on disk) and whether the "I built / studio" run-ahead is reproduced exactly; I reproduced the mechanism, not the take.
4. The deaf stretches and the 0.6 s latency are assumptions; the per-take lead/stall numbers carry the truth-alignment error described above.

## Changed

`native/apple-stt/main.swift` (`--swap`, `--overlap`, ring buffer, overlap replay); `src/core/voice-match.ts` (guards, `reanchor`, `lastHeard`);
new `src/core/voice-watchdog.ts`, `src/core/voice-v3-replay.ts`; `src/core/voice-driver.ts` (`reanchorStall`); `src/main/voice/{apple-live,voice-session}.ts` (`restart`, mic watchdog);
`src/core/recognizer.ts` (`restart?`); `src/renderer/src/voice-live.ts` (stall timer); scripts `voice-v3-replay.mjs`, `voice-v3-lib.mjs`, `apple-capture.sh`; tests `test/voice-v3.test.ts` (+ one assertion in `voice-match-replay.test.ts` updated: shortReach 4 is now the default, so it compares against the v2 setting).
`npm test` 787 pass, typecheck clean.
