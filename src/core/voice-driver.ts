/**
 * Voice driver — the pure glue between recogniser text and the prompter's paragraphs.
 *
 * Holds one follower over the open script (paragraphs joined by blank lines) and answers, per
 * piece of heard text: which paragraph is the talent now in, which WORD of it is next, and did
 * that move FORWARD past where the prompter already is. The prompter never moves backwards by
 * voice; re-anchoring (a manual press, a script change) is the only way back.
 *
 * The word cursor is an index into the paragraph's spoken words as `scriptWords(paragraph.text)`
 * produces them — never a character offset, because the driver flattens newlines and the
 * window renders the paragraph's own text.
 */
import { createFollower, scriptWords, type Follower, type FollowReason } from './voice-follow.js'

export interface DriverParagraph {
  id: string
  text: string
}

/** Where the talent is: the paragraph and the index of its next unsaid spoken word. */
export interface VoiceCursor {
  paragraphId: string
  /** 0 = nothing said yet; === the paragraph's word count = all of it said. */
  wordInParagraph: number
}

export interface DriverResult {
  /** Paragraph the talent has reached, or null before anything is confirmed. */
  paragraphId: string | null
  /** True only when `paragraphId` is later than where the driver last stood. */
  advanced: boolean
  reason: FollowReason
  cursor: VoiceCursor | null
  /** The talent was reading somewhere other than the cursor; the driver moved there (back or forward). */
  relocated: boolean
  /** Speech is arriving but cannot be placed anywhere in the script: NOT following. */
  lost: boolean
  /** Consecutive recognised partials that moved nothing. */
  stalled: number
}

export interface VoiceDriver {
  hear(text: string): DriverResult
  /** Put the talent at the START of this paragraph; drops pending evidence. */
  anchor(paragraphId: string): void
  readonly paragraphId: string | null
  readonly cursor: VoiceCursor | null
  /**
   * Recogniser vocabulary hint: the NEAREST upcoming distinct words of `minLetters`+ letters from
   * the cursor, at most `max`, in script order and original spelling (names like Kybernesis).
   */
  hints(max?: number, minLetters?: number): string[]
  /** The next `n` unsaid script words (normalised), for stall telemetry: what the aligner is waiting to hear. */
  expected(n?: number): string[]
}

/** Real speech needed before a stall counts, partials held before relocating, and the retry cadence. */
const STALL_MIN_WORDS = 6
const STALL_HEARS = 3
const RELOCATE_EVERY = 3

const flat = (t: string): string => t.replace(/\s*\n\s*/g, ' ').trim()

export function createVoiceDriver(paragraphs: DriverParagraph[], startId?: string | null): VoiceDriver {
  const starts: number[] = []
  /** First global word index of each paragraph, and its word count. */
  const wordStart: number[] = []
  const wordCount: number[] = []
  let script = ''
  let words = 0
  paragraphs.forEach((p, i) => {
    if (i > 0) script += '\n\n'
    starts.push(Array.from(script).length)
    const text = flat(p.text)
    script += text
    const n = scriptWords(text).length
    wordStart.push(words)
    wordCount.push(n)
    words += n
  })
  const chars = Array.from(script)
  const all = scriptWords(script)
  const follower: Follower = createFollower(script)
  let at: number = 0
  /** Consecutive hears that moved nothing while real speech arrived. */
  let stalled = 0
  let lost = false
  const idx = (id: string | null | undefined): number => paragraphs.findIndex((p) => p.id === id)

  /** Paragraph holding global word `k` (the next unsaid one); the last paragraph with words at the end. */
  const paragraphOfWord = (k: number): number => {
    for (let i = 0; i < paragraphs.length; i++) if (wordCount[i]! > 0 && k < wordStart[i]! + wordCount[i]!) return i
    for (let i = paragraphs.length - 1; i >= 0; i--) if (wordCount[i]! > 0) return i
    return 0
  }

  const cursorNow = (): VoiceCursor | null => {
    const p = paragraphs[at]
    if (!p) return null
    const k = follower.state().cursorWord
    // The driver's paragraph never moves back, so clamp the follower's word into it.
    const w = Math.max(0, Math.min(wordCount[at]!, k - wordStart[at]!))
    return { paragraphId: p.id, wordInParagraph: w }
  }

  const anchor = (id: string): void => {
    const i = idx(id)
    if (i < 0) return
    follower.anchor(starts[i]!)
    at = i
    stalled = 0
    lost = false
  }
  if (startId) anchor(startId)

  return {
    get paragraphId() {
      return paragraphs[at]?.id ?? null
    },
    get cursor() {
      return cursorNow()
    },
    anchor,
    hear(text) {
      const r = follower.hear(text)
      let i = Math.min(Math.max(paragraphOfWord(follower.state().cursorWord), 0), paragraphs.length - 1)
      let advanced = i > at
      if (advanced) at = i
      let relocated = false
      const spoken = text.trim().split(/\s+/).length
      if (r.advanced) {
        stalled = 0
        lost = false
      } else if (r.reason !== 'end' && spoken >= STALL_MIN_WORDS) {
        stalled++
        // Held for several partials: the talent is not where the cursor is (a click, a scroll,
        // a skipped page). Look at the whole script, behind the cursor too, every few partials.
        if (stalled >= STALL_HEARS && (stalled - STALL_HEARS) % RELOCATE_EVERY === 0) {
          const cand = follower.relocate(text)
          if (cand !== null && cand === follower.state().cursorWord) {
            // Already there (the same text re-sent through a pause): nothing moved, and it must
            // not count as progress, or the chip says "following" through a silence.
            stalled = 0
            lost = false
          } else if (cand !== null) {
            follower.anchor(follower.wordStart(cand))
            const to = Math.min(Math.max(paragraphOfWord(follower.state().cursorWord), 0), paragraphs.length - 1)
            relocated = true
            advanced = to > at
            at = to
            stalled = 0
            lost = false
          } else lost = true
        }
      }
      return {
        paragraphId: paragraphs[at]?.id ?? null,
        advanced,
        reason: r.reason,
        cursor: cursorNow(),
        relocated,
        lost,
        stalled,
      }
    },
    expected(n = 6) {
      const k = follower.state().cursorWord
      return all.slice(k, k + n).map((w) => w.word)
    },
    hints(max = 50, minLetters = 5) {
      const out: string[] = []
      const seen = new Set<string>()
      for (let k = follower.state().cursorWord; k < all.length && out.length < max; k++) {
        const w = all[k]!
        if (Array.from(w.word).length < minLetters || seen.has(w.word)) continue
        seen.add(w.word)
        out.push(chars.slice(w.start, w.end).join(''))
      }
      return out
    },
  }
}
