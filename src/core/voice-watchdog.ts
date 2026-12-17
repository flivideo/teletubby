/**
 * Stall watchdog (voice-follow v3). Pure: the clock and the facts are handed in, a verdict comes out.
 *
 * Two different stalls, two different cures:
 *  - POSITION stall: words keep arriving from the recogniser, the cursor has not moved for STALL_MS.
 *    Cure: `reanchor` — search the next few lines for the last recognised words (matcher.reanchor).
 *  - HELPER silence: the microphone carries sound, the recogniser has produced nothing for SILENT_MS
 *    (Apple's recogniser goes quiet on a long stream). Cure: restart the helper.
 *
 * Every verdict is returned as an action so the caller can log it ("every restart and re-anchor is logged").
 */
export const STALL_MS = 4000
/** Speech counts as "still arriving" when the recogniser's text changed this recently. */
export const SPEECH_FRESH_MS = 2500
/** After a re-anchor attempt, wait this long before the next one. */
export const REANCHOR_COOLDOWN_MS = 4000
export const MAX_REANCHOR_COOLDOWN_MS = 16000
/** Mic sound with no recogniser output for this long = the helper has gone quiet. */
export const SILENT_MS = 6000
/** After a helper restart, give it this long before judging it again. */
export const RESTART_COOLDOWN_MS = 12000
/** Mic level (RMS of s16 normalised to 0..1) above which the mic "has sound". */
export const MIC_LOUD_RMS = 0.02

export type WatchdogAction =
  | { kind: 'reanchor'; stalledMs: number }
  | { kind: 'restart-helper'; silentMs: number }

export interface WatchdogOptions {
  stallMs?: number
  silentMs?: number
}

export interface StallWatchdog {
  /** The recogniser produced text (any change counts as speech arriving). */
  heard(now: number, text: string): void
  /** What a re-anchor attempt achieved. A fruitless one doubles the wait before the next (up to MAX_REANCHOR_COOLDOWN_MS). */
  reanchored(now: number, moved: boolean): void
  /** The cursor moved (voice or press). */
  moved(now: number): void
  /** A microphone chunk's level (0..1). */
  mic(now: number, rms: number): void
  /** The helper was (re)started: forget silence evidence. */
  restarted(now: number): void
  /** Ask for a verdict. Call about once a second. */
  check(now: number): WatchdogAction[]
}

export function createStallWatchdog(opts: WatchdogOptions = {}): StallWatchdog {
  const stallMs = opts.stallMs ?? STALL_MS
  const silentMs = opts.silentMs ?? SILENT_MS
  let lastText = ''
  let lastChangeAt = -Infinity
  /** null until the first recogniser text: the stall clock starts when speech does, not when the session does. */
  let lastMoveAt: number | null = null
  let lastReanchorAt = -Infinity
  let cooldown = REANCHOR_COOLDOWN_MS
  let lastLoudAt = -Infinity
  /** When the current run of mic sound began without any recogniser output (null = none). */
  let loudSince: number | null = null
  let lastRestartAt = -Infinity

  return {
    heard(now, text) {
      if (lastMoveAt === null) lastMoveAt = now
      if (text !== lastText) {
        lastText = text
        lastChangeAt = now
        loudSince = null
      }
    },
    moved(now) {
      lastMoveAt = now
      cooldown = REANCHOR_COOLDOWN_MS
    },
    reanchored(now, moved) {
      lastReanchorAt = now
      cooldown = moved ? REANCHOR_COOLDOWN_MS : Math.min(MAX_REANCHOR_COOLDOWN_MS, cooldown * 2)
    },
    mic(now, rms) {
      if (rms >= MIC_LOUD_RMS) {
        lastLoudAt = now
        if (loudSince === null && now - lastChangeAt > 1500) loudSince = now
      }
    },
    restarted(now) {
      lastRestartAt = now
      loudSince = null
      lastChangeAt = now
    },
    check(now) {
      const out: WatchdogAction[] = []
      const speechArriving = now - lastChangeAt <= SPEECH_FRESH_MS
      const stalled = lastMoveAt === null ? 0 : now - lastMoveAt
      if (speechArriving && stalled >= stallMs && now - lastReanchorAt >= cooldown) {
        lastReanchorAt = now
        out.push({ kind: 'reanchor', stalledMs: stalled })
      }
      // Helper silence: loud mic lately, and loud for a good while with nothing from the recogniser.
      if (
        loudSince !== null &&
        now - lastLoudAt <= 1500 &&
        now - loudSince >= silentMs &&
        now - lastChangeAt >= silentMs &&
        now - lastRestartAt >= RESTART_COOLDOWN_MS
      ) {
        lastRestartAt = now
        loudSince = null
        out.push({ kind: 'restart-helper', silentMs: now - lastChangeAt })
      }
      return out
    },
  }
}

/** RMS of a chunk of s16le mono PCM, normalised to 0..1. */
export function pcmRms(pcm: Uint8Array): number {
  const n = pcm.length >> 1
  if (n === 0) return 0
  const dv = new DataView(pcm.buffer, pcm.byteOffset, n * 2)
  let sum = 0
  for (let i = 0; i < n; i++) {
    const v = dv.getInt16(i * 2, true) / 32768
    sum += v * v
  }
  return Math.sqrt(sum / n)
}
