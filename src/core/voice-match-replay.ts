/**
 * Replay of a take through the OLD aligner (cumulative text, 3-of-4 agreement) and the NEW matcher
 * (5 s window, one match moves), on the same stream of recogniser events. Pure; no I/O, no clock.
 *
 * Truth is where the speaker actually was: each script word's spoken time, found by an in-order
 * alignment of the timed words to the script (`alignTruth`). Both engines are then scored the same way:
 *  - passed:   % of script words the cursor passed by the end of the take;
 *  - lag (s):  per passed word, time the cursor passed it minus the time it was spoken (includes the recogniser's own delay);
 *  - lag (w):  at each event, speaker's position minus cursor, in script words (positive = cursor behind);
 *  - false:    moves that left the cursor more than FALSE_AHEAD_WORDS ahead of where the speaker was.
 */
import { createFollower, fuzzyEqual, heardWords, scriptWords } from './voice-follow.js'
import { createMatcher, type MatcherOptions } from './voice-match.js'

export interface TimedWord {
  word: string
  /** Seconds on the take's clock. */
  start: number
}

/** One recogniser event: the text so far (of the current task), at time `t` seconds. */
export interface PartialEvent {
  t: number
  text: string
}

export const FALSE_AHEAD_WORDS = 2
/** Recogniser task length: the Apple helper swaps its task about every 50 s; text starts afresh. */
export const TASK_SECONDS = 50

/** Spoken time of each script word (null = skipped / never found), by in-order fuzzy alignment. */
export function alignTruth(script: string, words: TimedWord[], reach = 10, from = 0): Array<number | null> {
  const sw = scriptWords(script).map((w) => w.word)
  const out: Array<number | null> = sw.map(() => null)
  let next = from
  for (const w of words) {
    const h = heardWords(w.word)[0]
    if (!h) continue
    for (let k = next; k < Math.min(sw.length, next + reach); k++) {
      if (fuzzyEqual(h, sw[k]!)) {
        out[k] = w.start
        next = k + 1
        break
      }
    }
  }
  return out
}

/** Recogniser events from timed words: one event per word, `latency` s after it was spoken, task text resets every TASK_SECONDS. */
export function partialsFrom(words: TimedWord[], latency = 0.6): PartialEvent[] {
  const events: PartialEvent[] = []
  let taskStart = words.length ? words[0]!.start : 0
  let heard: string[] = []
  for (const w of words) {
    if (w.start - taskStart >= TASK_SECONDS) {
      taskStart = w.start
      heard = []
    }
    heard.push(w.word)
    events.push({ t: w.start + latency, text: heard.join(' ') })
  }
  return events
}

export interface ReplayScore {
  engine: 'old' | 'new'
  scriptWords: number
  /** Script words the speaker actually said (truth found). */
  spoken: number
  passedPct: number
  lagSecMedian: number | null
  lagSecWorst: number | null
  lagWordsMedian: number | null
  lagWordsWorst: number | null
  falseJumps: number
  moves: number
}

const median = (a: number[]): number | null => {
  if (!a.length) return null
  const s = [...a].sort((x, y) => x - y)
  return s[Math.floor((s.length - 1) / 2)]!
}
const r2 = (n: number | null): number | null => (n === null ? null : Math.round(n * 100) / 100)

export function replayEngine(
  engine: 'old' | 'new',
  script: string,
  events: PartialEvent[],
  truth: Array<number | null>,
  matcherOptions: MatcherOptions = {},
): ReplayScore {
  const n = truth.length
  const passedAt: Array<number | null> = truth.map(() => null)
  const follower = engine === 'old' ? createFollower(script) : null
  const matcher = engine === 'new' ? createMatcher(script, matcherOptions) : null
  const spokenTimes = truth.filter((t): t is number => t !== null).sort((a, b) => a - b)
  const speakerPos = (t: number): number => {
    // number of script words spoken by time t = truth index of the last spoken word + 1
    let pos = 0
    for (let k = 0; k < n; k++) if (truth[k] !== null && truth[k]! <= t) pos = k + 1
    return pos
  }
  let cursor = 0
  let moves = 0
  let falseJumps = 0
  const lagWords: number[] = []
  for (const e of events) {
    const before = cursor
    if (follower) cursor = Math.max(cursor, follower.hear(e.text).cursorWord)
    else cursor = matcher!.hear(e.text, e.t * 1000).cursorWord
    const sp = speakerPos(e.t)
    if (cursor !== before) {
      moves++
      if (cursor > sp + FALSE_AHEAD_WORDS) falseJumps++
      for (let k = before; k < cursor; k++) if (passedAt[k] === null) passedAt[k] = e.t
    }
    if (sp > 0) lagWords.push(sp - cursor)
  }
  const lagSec: number[] = []
  let passed = 0
  for (let k = 0; k < n; k++) {
    if (passedAt[k] !== null) passed++
    if (passedAt[k] !== null && truth[k] !== null) lagSec.push(passedAt[k]! - truth[k]!)
  }
  const worst = (a: number[]): number | null => (a.length ? Math.max(...a) : null)
  return {
    engine,
    scriptWords: n,
    spoken: spokenTimes.length,
    passedPct: n ? Math.round((1000 * passed) / n) / 10 : 0,
    lagSecMedian: r2(median(lagSec)),
    lagSecWorst: r2(worst(lagSec)),
    lagWordsMedian: r2(median(lagWords)),
    lagWordsWorst: r2(worst(lagWords)),
    falseJumps,
    moves,
  }
}

/** Both engines on the same take. */
export function replayBoth(
  script: string,
  words: TimedWord[],
  events = partialsFrom(words),
  matcherOptions: MatcherOptions = {},
): { old: ReplayScore; new: ReplayScore } {
  const truth = alignTruth(script, words)
  return {
    old: replayEngine('old', script, events, truth),
    new: replayEngine('new', script, events, truth, matcherOptions),
  }
}

/* ------------------------------------------------------------------ *
 * A simulated read, for Macs that do not have the real takes
 * ------------------------------------------------------------------ */

/** Small deterministic RNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface SimOptions {
  seed: number
  /** Words per second while speaking. */
  rate: number
  /** Probability a word is misrecognised (a near miss: a letter lost, ending changed). */
  misheard: number
  /** Probability a word is dropped by the recogniser. */
  dropped: number
  /** Probability of an ad-lib of 1-3 stray words before a word. */
  adlib: number
  /** Pause at a paragraph break, seconds. */
  paragraphPause: number
}

export const SIM_DEFAULT: SimOptions = { seed: 7, rate: 2.7, misheard: 0.08, dropped: 0.03, adlib: 0.03, paragraphPause: 1.2 }
const ADLIB = ['um', 'so', 'right', 'okay', 'you know', 'sorry', 'let me', 'actually', 'hang on']

/** Timed words of a person reading `script`, as a recogniser would report them. Cues are not spoken. */
export function simulateRead(script: string, opts: Partial<SimOptions> = {}): TimedWord[] {
  const o = { ...SIM_DEFAULT, ...opts }
  const rand = rng(o.seed)
  const sw = scriptWords(script)
  const out: TimedWord[] = []
  let t = 0
  let para = sw.length ? sw[0]!.paragraph : 0
  for (const w of sw) {
    if (w.paragraph !== para) {
      t += o.paragraphPause
      para = w.paragraph
    }
    if (rand() < o.adlib) {
      for (const a of ADLIB[Math.floor(rand() * ADLIB.length)]!.split(' ')) {
        out.push({ word: a, start: t })
        t += 1 / o.rate
      }
    }
    const start = t
    t += (0.7 + rand() * 0.6) / o.rate
    const r = rand()
    if (r < o.dropped) continue
    let word = w.word
    if (r < o.dropped + o.misheard && word.length >= 4) {
      const mode = Math.floor(rand() * 3)
      word = mode === 0 ? word.slice(0, -1) : mode === 1 ? word.slice(0, 2) + word.slice(3) : word + 's'
    }
    out.push({ word, start })
  }
  return out
}
