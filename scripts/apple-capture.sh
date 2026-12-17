#!/bin/sh
# Capture the REAL Apple on-device recogniser's partials for a take, at real speed (the helper's bench mode).
#   scripts/apple-capture.sh <take.16k.wav> <out.jsonl> [before|after]
# before = v2 helper behaviour (one task per 50 s, no overlap); after = v3 (20 s tasks, 3 s overlap).
# Output: one JSON line per helper line ({task,atMs,text,final} partials, {task,started,...} task starts, {retry|error}).
# atMs is wall-clock ms since the helper started == audio time + the recogniser's own delay (the wav is fed at 1x).
# Feed the logs to the replay:  npx vite-node scripts/voice-v3-replay.mjs --events <dir with <take>.<before|after>.jsonl>
#
# NEEDS: Speech Recognition permission for "Teletubby Speech" on THIS Mac (the M4 has it; the M2 does not: status
# `not_determined`, no one there to click Allow). Opens no window (the helper is LSUIElement). Costs nothing (on-device).
set -e
WAV="$1"; OUT="$2"; MODE="${3:-after}"
[ -f "$WAV" ] && [ -n "$OUT" ] || { echo "usage: $0 <take.16k.wav> <out.jsonl> [before|after]" >&2; exit 2; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"
APP="$HERE/native/apple-stt/build/TeletubbySpeech.app"
[ -d "$APP" ] || sh "$HERE/native/apple-stt/build.sh"
case "$MODE" in before) FLAGS="--swap 50 --overlap 0" ;; after) FLAGS="--swap 20 --overlap 3" ;; *) echo "mode: before|after" >&2; exit 2 ;; esac
TMP="$(mktemp -d)"; FIFO="$TMP/out"; mkfifo "$FIFO"
cat "$FIFO" > "$OUT" &
READER=$!
# shellcheck disable=SC2086
open -W -n -a "$APP" --args --out "$FIFO" --wav "$WAV" $FLAGS
sleep 1; kill $READER 2>/dev/null || true
rm -rf "$TMP"
echo "captured $(wc -l < "$OUT" | tr -d ' ') lines -> $OUT ($MODE)"
