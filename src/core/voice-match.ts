/**
 * Voice-follow matcher (v2): where is the talent in the script, from what they said in the last
 * few seconds. Pure — the clock is handed in, nothing is read or written.
 *
 * The method, in Teletubby's own words:
 *  1. Only the words heard in the last ROLLING_WINDOW_MS count. Heard words carry the time they
 *     first appeared; a move CLEARS them (a heard word is spent once it has moved the cursor).
 *  2. Word-by-word search runs only in the current line and the next two display lines, from the
 *     cursor forward. Nothing behind the cursor is ever searched. When nothing there passes, the
 *     heard words are scored against whole lines further down what is on screen.
 *  3. Every candidate gets a graded 0–100 similarity (`similarity`, an LCS-style ratio written
 *     here, no dependency). Cut-offs are the constants below.
 *  4. The single best span above its cut-off moves the cursor at once. Candidates are spans that
 *     END at the newest heard word; dropping words from the front costs FRONT_DROP_PENALTY each,
 *     so the longest recent stretch wins. Ties: earliest-heard start, then nearest the cursor.
 *  5. The cursor lands on the word AFTER the matched span (a line match: the first word of the
 *     line after the matched one). It never moves back.
 *
 * "Display line" is a unit the caller may measure (`lineStarts`); without it lines are estimated
 * from character width (`estimateLineStarts`).
 */
import { heardWords, scriptWords, type ScriptWord } from './voice-follow.js'

/** Only words heard this recently are matched. */
export const ROLLING_WINDOW_MS = 5000
/** Look-ahead for the word-by-word search: the current line plus this many following lines. */
export const SEARCH_LINES_AHEAD = 2
/** How many lines past the word-by-word region the whole-line fallback may score. */
export const FALLBACK_LINES = 12
/** Cut-off for a normal span. */
export const CUTOFF_NORMAL = 75
/** Cut-off for a one-word span, or a span of only short words. */
export const CUTOFF_SHORT = 85
/** Cut-off for a whole-line fallback match. */
export const CUTOFF_LINE = 75
/** Words of this many letters or fewer are "short". */
export const SHORT_WORD_LETTERS = 3
/** Each word dropped from the FRONT of the heard span costs this fraction of its score (ranking only). */
export const FRONT_DROP_PENALTY = 0.1
/** Estimated characters per display line when the window cannot tell us (the `stage` text preset). */
export const LINE_CHARS = 36

/** LCS length of two arrays of code points (classic O(n·m) DP, two rows). */
function lcsLength(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0
  let prev = new Array<number>(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0)
    for (let j = 1; j <= b.length; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, cur[j - 1]!)
    }
    prev = cur
  }
  return prev[b.length]!
}

/** Similarity of two strings, 0–100: 2·LCS / (|a|+|b|). Own implementation (no package). */
export function similarity(a: string, b: string): number {
  const x = Array.from(a)
  const y = Array.from(b)
  if (x.length === 0 && y.length === 0) return 100
  if (x.length === 0 || y.length === 0) return 0
  return (200 * lcsLength(x, y)) / (x.length + y.length)
}

/** Word index at which each display line starts (always begins with 0; each paragraph starts a line). */
export function estimateLineStarts(words: ScriptWord[], lineChars = LINE_CHARS): number[] {
  const starts: number[] = []
  let used = 0
  let para = -1
  words.forEach((w, i) => {
    const len = Array.from(w.word).length
    if (i === 0 || w.paragraph !== para || (used > 0 && used + 1 + len > lineChars)) {
      starts.push(i)
      used = len
    } else used += 1 + len
    para = w.paragraph
  })
  return starts
}

export interface TrackedWord {
  word: string
  /** When this word first appeared (ms on the caller's clock). */
  at: number
  /** Spent: it already moved the cursor. */
  used: boolean
}

export interface MatchResult {
  moved: boolean
  /** Index of the next unsaid script word (cursor). */
  cursorWord: number
  how: 'span' | 'line' | null
  /** Score of the winning candidate (0–100, raw similarity), when one passed. */
  score: number | null
  /** Heard words in the window at the time of the evaluation. */
  heard: number
}

export interface Matcher {
  /** A recogniser text (cumulative within its task, tail may be revised). `now` is ms on any monotonic clock. */
  hear(text: string, now: number): MatchResult
  /** Put the cursor at script word `k`; forget everything heard. */
  anchor(k: number): void
  readonly cursorWord: number
  readonly wordCount: number
  /** The words currently counted as heard (unspent, inside the rolling window). */
  recent(now: number): string[]
  /** All script words (normalised, no cues). */
  words(): ScriptWord[]
  lineStarts(): number[]
}

export interface MatcherOptions {
  lineStarts?: number[]
  windowMs?: number
  /**
   * How many words past the cursor a one-word / short-words-only span may match. Default Infinity:
   * the approved recipe says distance does not matter. A finite value (say 4) is the optional guard
   * against "the" matching the next "the" a line away; see the replay report for what it costs.
   */
  shortReach?: number
}

/**
 * Fold a new cumulative text into the tracked list. A text that continues the previous one keeps
 * its words' timestamps and spent flags (aligned by position, so a revised tail keeps them); a
 * text that slid forward (a re-transcribed window) is aligned at the best offset; a text that
 * shares nothing with the old one is entirely new.
 */
export function mergeHeard(old: TrackedWord[], text: string, now: number): TrackedWord[] {
  const fresh = heardWords(text)
  if (fresh.length === 0) return old.length ? old : []
  if (old.length === 0) return fresh.map((word) => ({ word, at: now, used: false }))
  let bestD = -1
  let bestHits = 0
  for (let d = 0; d < old.length; d++) {
    let hits = 0
    const n = Math.min(fresh.length, old.length - d)
    for (let i = 0; i < n; i++) if (fresh[i] === old[d + i]!.word) hits++
    // Smaller offset wins a tie: a text that merely continues is the common case.
    if (hits > bestHits) {
      bestHits = hits
      bestD = d
    }
  }
  const overlap = bestD < 0 ? 0 : Math.min(fresh.length, old.length - bestD)
  // Too little in common to be the same stream: a new task / a reset.
  if (bestD < 0 || bestHits < Math.min(2, overlap) || bestHits * 2 < Math.min(overlap, 4)) {
    return fresh.map((word) => ({ word, at: now, used: false }))
  }
  return fresh.map((word, i) => {
    const o = i < overlap ? old[bestD + i] : undefined
    // Position inherits: the revised word keeps the old stamp and spent flag.
    return o ? { word, at: o.at, used: o.used } : { word, at: now, used: false }
  })
}

interface Candidate {
  /** Index of the first heard word in the span (within `recent`). */
  from: number
  scriptStart: number
  scriptEnd: number // exclusive
  raw: number
  ranked: number
  how: 'span' | 'line'
}

const isShortSpan = (span: string[]): boolean =>
  span.length === 1 || span.every((w) => Array.from(w).length <= SHORT_WORD_LETTERS)

export function createMatcher(scriptText: string, opts: MatcherOptions = {}): Matcher {
  const words = scriptWords(scriptText)
  const n = words.length
  const norm = words.map((w) => w.word)
  const lines = opts.lineStarts ?? estimateLineStarts(words)
  const windowMs = opts.windowMs ?? ROLLING_WINDOW_MS
  const shortReach = opts.shortReach ?? Infinity
  let cursor = 0
  let tracked: TrackedWord[] = []

  /** First line index whose range contains word k. */
  const lineOf = (k: number): number => {
    let lo = 0
    let hi = lines.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lines[mid]! <= k) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  const lineEnd = (li: number): number => (li + 1 < lines.length ? lines[li + 1]! : n)

  const recentTracked = (now: number): TrackedWord[] => tracked.filter((t) => !t.used && now - t.at <= windowMs)

  function evaluate(now: number): MatchResult {
    const live = recentTracked(now)
    const heard = live.map((t) => t.word)
    const m = heard.length
    const none: MatchResult = { moved: false, cursorWord: cursor, how: null, score: null, heard: m }
    if (m === 0 || cursor >= n) return none

    const curLine = lineOf(cursor)
    const regionEnd = lineEnd(Math.min(lines.length - 1, curLine + SEARCH_LINES_AHEAD))
    let best: Candidate | null = null
    const better = (c: Candidate): boolean => {
      if (!best) return true
      if (c.ranked !== best.ranked) return c.ranked > best.ranked
      if (c.from !== best.from) return c.from < best.from // earliest-heard start
      return Math.abs(c.scriptStart - cursor) < Math.abs(best.scriptStart - cursor)
    }

    // 1. Word-by-word, spans ending at the newest heard word.
    for (let from = 0; from < m; from++) {
      const span = heard.slice(from)
      const len = span.length
      const text = span.join(' ')
      const short = isShortSpan(span)
      const cutoff = short ? CUTOFF_SHORT : CUTOFF_NORMAL
      const penalty = 1 - FRONT_DROP_PENALTY * from
      if (penalty <= 0) break
      for (let p = cursor; p < regionEnd; p++) {
        if (short && p - cursor > shortReach) break
        for (let segLen = Math.max(1, len - 1); segLen <= len + 1; segLen++) {
          if (p + segLen > n) continue
          const raw = similarity(text, norm.slice(p, p + segLen).join(' '))
          if (raw < cutoff) continue
          const c: Candidate = { from, scriptStart: p, scriptEnd: p + segLen, raw, ranked: raw * penalty, how: 'span' }
          if (better(c)) best = c
        }
      }
    }
    if (best) return land(best, live, m)

    // 2. Whole-line fallback, further down what is on screen.
    const firstLine = curLine + SEARCH_LINES_AHEAD + 1
    const lastLine = Math.min(lines.length - 1, firstLine + FALLBACK_LINES - 1)
    for (let from = 0; from < m; from++) {
      const text = heard.slice(from).join(' ')
      const penalty = 1 - FRONT_DROP_PENALTY * from
      if (penalty <= 0) break
      for (let li = firstLine; li <= lastLine; li++) {
        const a = lines[li]!
        const b = lineEnd(li)
        const raw = similarity(text, norm.slice(a, b).join(' '))
        if (raw < CUTOFF_LINE) continue
        const c: Candidate = { from, scriptStart: a, scriptEnd: b, raw, ranked: raw * penalty, how: 'line' }
        if (better(c)) best = c
      }
    }
    if (best) return land(best, live, m)
    return none
  }

  function land(c: Candidate, live: TrackedWord[], m: number): MatchResult {
    // After the span (a line match: the first word of the next line, which is where the line ends).
    const to = Math.min(n, c.scriptEnd)
    if (to <= cursor) return { moved: false, cursorWord: cursor, how: null, score: null, heard: m }
    cursor = to
    // The heard words are spent. They stay in the list so an unchanged partial cannot re-fire.
    for (const t of live) t.used = true
    return { moved: true, cursorWord: cursor, how: c.how, score: Math.round(c.raw * 10) / 10, heard: m }
  }

  return {
    hear(text, now) {
      tracked = mergeHeard(tracked, text, now)
      // Prune what can never matter again, keeping the list small.
      if (tracked.length > 200) tracked = tracked.slice(-200)
      return evaluate(now)
    },
    anchor(k) {
      cursor = Math.max(0, Math.min(n, Math.floor(k)))
      tracked = []
    },
    get cursorWord() {
      return cursor
    },
    wordCount: n,
    recent: (now) => recentTracked(now).map((t) => t.word),
    words: () => words,
    lineStarts: () => lines,
  }
}
