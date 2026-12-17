/**
 * Voice-follow v3 replay harness: a REAL take (timed words from a transcript of David's own read, its
 * script) through the matcher + stall watchdog, scored the way he feels it:
 *   lead   = the cursor ran AHEAD of him (words, and seconds spent more than LEAD_WORDS ahead)
 *   lag    = the cursor trailed him (median words)
 *   stall  = longest time the cursor sat still while he was at least STALL_BEHIND words further on
 *   finished = the cursor reached the end of what he read
 * It records, per second, where Teletubby thought he was and where he really was (`timeline`).
 *
 * Recogniser events come from one of two places:
 *  - REAL: a captured log of the Apple helper (scripts/apple-capture.sh) — `eventsFromLog`.
 *  - MODEL: `RecogniserModel`, the real words with the real timings, re-spoken the way the helper
 *    delivers them (one partial per word after `latency`, a new task every `taskSeconds` that starts
 *    with `overlapSeconds` of replayed audio) and, optionally, a "deaf" fault (a stretch where the
 *    recogniser produces nothing until it is restarted). The model is a stand-in; it proves the
 *    matcher/watchdog logic on real reading behaviour, not Apple's recogniser.
 * Pure: no I/O, no real clock.
 */
import { fuzzyEqual, heardWords, scriptWords } from './voice-follow.js'
import { type TimedWord } from './voice-match-replay.js'
import { createMatcher, type MatcherOptions } from './voice-match.js'
import { createStallWatchdog, MIC_LOUD_RMS, type WatchdogAction } from './voice-watchdog.js'

export const LEAD_WORDS = 2
export const STALL_BEHIND_WORDS = 3

export interface RecEvent {
  /** Seconds on the take's clock. */
  t: number
  text: string
  task?: number
}

/** Anchors for the truth alignment: words of this many letters or more (short words match everywhere). */
export const ANCHOR_LETTERS = 4
/** Largest gap (script words) between two anchors that is still interpolated; beyond it the words in between are "not read". */
export const MAX_INTERP_GAP = 30
/** See alignTruthLcs: a lone anchor further than this from any other is dropped. */
export const ISOLATED_GAP = 40

/**
 * Where each script word was spoken (seconds), for a take that may start anywhere, skip, ad-lib and re-read.
 * Content words (ANCHOR_LETTERS+) are aligned in order by a longest-common-subsequence over the whole
 * script (fuzzy equal); the short words between two anchors are interpolated in time. A re-read of a
 * sentence is not a second pass: the cursor only moves forward, so the truth only does too. null = not read.
 */
export function alignTruthLcs(script: string, words: TimedWord[]): Array<number | null> {
  const sw = scriptWords(script).map((w) => w.word)
  const n = sw.length
  const tw = words.map((w) => ({ h: heardWords(w.word)[0] ?? '', start: w.start }))
  const m = tw.length
  const sIdx: number[] = []
  sw.forEach((w, i) => { if (Array.from(w).length >= ANCHOR_LETTERS) sIdx.push(i) })
  const tIdx: number[] = []
  tw.forEach((w, j) => { if (Array.from(w.h).length >= ANCHOR_LETTERS) tIdx.push(j) })
  const R = sIdx.length
  const C = tIdx.length
  const dp: Int32Array[] = Array.from({ length: R + 1 }, () => new Int32Array(C + 1))
  for (let i = 1; i <= R; i++)
    for (let j = 1; j <= C; j++)
      dp[i]![j] = fuzzyEqual(tw[tIdx[j - 1]!]!.h, sw[sIdx[i - 1]!]!) ? dp[i - 1]![j - 1]! + 1 : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!)
  const anchor: Array<number | null> = sw.map(() => null)
  let i = R
  let j = C
  while (i > 0 && j > 0) {
    if (fuzzyEqual(tw[tIdx[j - 1]!]!.h, sw[sIdx[i - 1]!]!) && dp[i]![j] === dp[i - 1]![j - 1]! + 1) {
      anchor[sIdx[i - 1]!] = tw[tIdx[j - 1]!]!.start
      i--
      j--
    } else if (dp[i - 1]![j]! >= dp[i]![j - 1]!) i--
    else j--
  }
  // An anchor with no other anchor within ISOLATED_GAP words either side is a stray match (a common word far away), not reading.
  const at = anchor.map((t, k) => (t === null ? -1 : k)).filter((k) => k >= 0)
  at.forEach((k, q) => {
    const near = (a: number | undefined): boolean => a !== undefined && Math.abs(a - k) <= ISOLATED_GAP
    if (!near(at[q - 1]) && !near(at[q + 1])) anchor[k] = null
  })
  const out: Array<number | null> = anchor.slice()
  let prev = -1
  for (let k = 0; k < n; k++) {
    if (anchor[k] === null) continue
    if (prev >= 0 && k - prev > 1 && k - prev <= MAX_INTERP_GAP) {
      for (let q = prev + 1; q < k; q++) out[q] = anchor[prev]! + ((anchor[k]! - anchor[prev]!) * (q - prev)) / (k - prev)
    }
    prev = k
  }
  void m
  return out
}

/** Script word index where a take begins: the start of the paragraph holding its first anchored word (where the prompter would be). */
export function locateStart(script: string, words: TimedWord[]): number {
  const sw = scriptWords(script)
  const truth = alignTruthLcs(script, words)
  const first = truth.findIndex((t) => t !== null)
  if (first < 0) return 0
  const para = sw[first]!.paragraph
  return sw.findIndex((w) => w.paragraph === para)
}

export interface ModelConfig {
  /** Seconds from a word spoken to its partial arriving. */
  latency: number
  /** A new recognition task this often (Infinity = one long stream). */
  taskSeconds: number
  /** A new task starts with this many seconds of audio replayed (words are heard twice; the matcher dedups). */
  overlapSeconds: number
  /** Stretches where the recogniser is deaf until restarted: [startSec, endSec]. */
  deaf: Array<[number, number]>
  /** Seconds a restarted helper needs before it hears again. */
  restartGap: number
}

export const MODEL_OLD: ModelConfig = { latency: 0.6, taskSeconds: 50, overlapSeconds: 0, deaf: [], restartGap: 1.5 }
export const MODEL_V3: ModelConfig = { latency: 0.6, taskSeconds: 20, overlapSeconds: 3, deaf: [], restartGap: 1.5 }

/** Incremental stand-in for the helper's partial stream. */
export class RecogniserModel {
  private i = 0
  private taskStart: number
  private taskWords: TimedWord[] = []
  private task = 1
  private cleared = new Set<number>()
  private blindUntil = -Infinity
  restarts = 0

  constructor(
    private readonly words: TimedWord[],
    private readonly cfg: ModelConfig,
  ) {
    this.taskStart = words.length ? words[0]!.start : 0
  }

  private deafIndex(t: number): number {
    return this.cfg.deaf.findIndex(([a, b], k) => t >= a && t < b && !this.cleared.has(k))
  }

  /** Events that become available up to `now`. */
  advance(now: number): RecEvent[] {
    const out: RecEvent[] = []
    while (this.i < this.words.length) {
      const w = this.words[this.i]!
      const at = w.start + this.cfg.latency
      if (at > now) break
      this.i++
      if (w.start < this.blindUntil) continue
      if (this.deafIndex(w.start) >= 0) continue
      if (w.start - this.taskStart >= this.cfg.taskSeconds) {
        this.taskStart = w.start
        this.task++
        this.taskWords = this.words.filter((x) => x.start >= w.start - this.cfg.overlapSeconds && x.start < w.start && x.start >= this.blindUntil && this.deafIndex(x.start) < 0)
      }
      this.taskWords.push(w)
      out.push({ t: at, text: this.taskWords.map((x) => x.word).join(' '), task: this.task })
    }
    return out
  }

  /** The watchdog restarted the helper at `now`: deaf stretches end, the stream starts afresh after the gap. */
  restart(now: number): void {
    this.restarts++
    this.cfg.deaf.forEach((_, k) => {
      if (this.deafIndex(now) === k) this.cleared.add(k)
    })
    this.blindUntil = now + this.cfg.restartGap
    this.taskStart = now + this.cfg.restartGap
    this.task++
    this.taskWords = []
  }
}

/** A captured helper log (JSON lines: {atMs,task,text}) as events on the take's clock. */
export function eventsFromLog(lines: string, offsetMs = 0): RecEvent[] {
  const out: RecEvent[] = []
  for (const l of lines.split('\n')) {
    if (!l.trim()) continue
    try {
      const j = JSON.parse(l) as { atMs?: number; text?: string; task?: number }
      if (typeof j.atMs === 'number' && typeof j.text === 'string') out.push({ t: (j.atMs - offsetMs) / 1000, text: j.text, task: j.task })
    } catch {
      /* not a partial */
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

export interface ReplayConfig {
  matcher: MatcherOptions
  /** Run the stall watchdog (re-anchor + helper restart). */
  watchdog: boolean
}

export interface TimelinePoint {
  t: number
  /** Script words the speaker had said (truth index + 1 of the last spoken word). */
  truth: number
  /** Where Teletubby's cursor was. */
  cursor: number
}

export interface TakeScore {
  scriptWords: number
  startWord: number
  spokenWords: number
  /** Furthest the cursor was ahead of him, words. */
  leadMaxWords: number
  /** Seconds the cursor was more than LEAD_WORDS ahead. */
  leadSeconds: number
  lagWordsMedian: number | null
  lagWordsP90: number | null
  /** Longest stretch (s) the cursor sat still while he was STALL_BEHIND_WORDS+ ahead of it. */
  longestStallSec: number
  finished: boolean
  /** Cursor position at the end as % of the words he said. */
  endPct: number
  reanchors: number
  restarts: number
  actions: Array<{ t: number; kind: WatchdogAction['kind']; moved?: boolean }>
  timeline: TimelinePoint[]
}

const pct = (a: number[], q: number): number | null => {
  if (!a.length) return null
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]!
}

/**
 * Replay one take. `source` yields recogniser events: a model (restartable) or a fixed list.
 * Time steps of STEP s; the watchdog is asked once a second.
 */
export function replayTake(
  script: string,
  words: TimedWord[],
  source: RecogniserModel | RecEvent[],
  cfg: ReplayConfig,
  startWord = locateStart(script, words),
): TakeScore {
  const STEP = 0.25
  const truth = alignTruthLcs(script, words)
  const n = truth.length
  const spoken = truth.filter((t): t is number => t !== null)
  const endT = (words.length ? words[words.length - 1]!.start : 0) + 3
  const matcher = createMatcher(script, cfg.matcher)
  matcher.anchor(startWord)
  const dog = createStallWatchdog()
  const fixed = Array.isArray(source) ? [...source] : null
  let fi = 0
  const speakerPos = (t: number): number => {
    let pos = startWord
    for (let k = startWord; k < n; k++) if (truth[k] !== null && truth[k]! <= t) pos = k + 1
    return pos
  }
  const speaking = (t: number): boolean => words.some((w) => w.start <= t && t - w.start <= 0.6)
  // The last spoken word index, for "finished".
  let lastTruth = startWord
  for (let k = n - 1; k >= 0; k--) if (truth[k] !== null) { lastTruth = k + 1; break }

  let cursor = startWord
  let lastChangeAt = 0
  let stallStart: number | null = null
  let longest = 0
  let leadMax = 0
  let leadSeconds = 0
  const lagW: number[] = []
  const actions: TakeScore['actions'] = []
  const timeline: TimelinePoint[] = []
  let nextSec = 0
  const wordsSorted = words
  void wordsSorted

  for (let t = 0; t <= endT; t += STEP) {
    const events: RecEvent[] = fixed ? [] : (source as RecogniserModel).advance(t)
    if (fixed) while (fi < fixed.length && fixed[fi]!.t <= t) events.push(fixed[fi++]!)
    for (const e of events) {
      const r = matcher.hear(e.text, e.t * 1000)
      dog.heard(e.t * 1000, e.text)
      if (r.moved) dog.moved(e.t * 1000)
    }
    // The microphone has sound while he is speaking.
    if (speaking(t)) dog.mic(t * 1000, MIC_LOUD_RMS * 2)
    if (cfg.watchdog && Math.abs(t - Math.round(t)) < STEP / 2) {
      for (const a of dog.check(t * 1000)) {
        if (a.kind === 'reanchor') {
          const r = matcher.reanchor(t * 1000)
          actions.push({ t, kind: a.kind, moved: r.moved })
          dog.reanchored(t * 1000, r.moved)
          if (r.moved) dog.moved(t * 1000)
        } else {
          actions.push({ t, kind: a.kind })
          if (source instanceof RecogniserModel) source.restart(t)
          dog.restarted(t * 1000)
        }
      }
    }
    const c = matcher.cursorWord
    if (c !== cursor) {
      cursor = c
      lastChangeAt = t
    }
    const sp = speakerPos(t)
    const lead = cursor - sp
    if (sp > startWord) {
      if (lead > leadMax) leadMax = lead
      if (lead > LEAD_WORDS) leadSeconds += STEP
      if (lead <= 0) lagW.push(-lead)
      if (sp - cursor >= STALL_BEHIND_WORDS) {
        if (stallStart === null) stallStart = Math.max(lastChangeAt, t - STEP)
        longest = Math.max(longest, t - stallStart)
      } else stallStart = null
    }
    if (t >= nextSec) {
      timeline.push({ t: Math.round(t), truth: sp, cursor })
      nextSec += 1
    }
  }
  const finished = cursor >= lastTruth - 2
  return {
    scriptWords: n,
    startWord,
    spokenWords: spoken.length,
    leadMaxWords: Math.max(0, leadMax),
    leadSeconds: Math.round(leadSeconds * 100) / 100,
    lagWordsMedian: pct(lagW, 0.5),
    lagWordsP90: pct(lagW, 0.9),
    longestStallSec: Math.round(longest * 100) / 100,
    finished,
    endPct: lastTruth > startWord ? Math.round((1000 * Math.max(0, cursor - startWord)) / (lastTruth - startWord)) / 10 : 0,
    reanchors: actions.filter((a) => a.kind === 'reanchor').length,
    restarts: actions.filter((a) => a.kind === 'restart-helper').length,
    actions,
    timeline,
  }
}

/** Heard words are normalised the same way everywhere; exported so a test can sanity-check a log. */
export const wordsOf = (text: string): string[] => heardWords(text)
