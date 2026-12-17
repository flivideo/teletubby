/**
 * Voice driver — the pure glue between recogniser text and the prompter's paragraphs.
 *
 * Holds one matcher over the open script (paragraphs joined by blank lines) and answers, per
 * piece of heard text: which paragraph is the talent now in, which WORD of it is next, and did
 * that move FORWARD past where the prompter already is. The prompter never moves backwards by
 * voice; re-anchoring (a manual press, a script change) is the only way back.
 *
 * The word cursor is an index into the paragraph's spoken words as `scriptWords(paragraph.text)`
 * produces them — never a character offset, because the driver flattens newlines and the
 * window renders the paragraph's own text.
 */
import { scriptWords } from './voice-follow.js'
import { createMatcher, type Matcher } from './voice-match.js'

export type FollowReason = 'advanced' | 'no-match' | 'end'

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
  /** How the move was made: a word span, or the whole-line fallback. null when nothing moved. */
  how: 'span' | 'line' | null
  /** Speech is arriving but cannot be placed anywhere in the script: NOT following. */
  lost: boolean
  /** Consecutive recognised partials that moved nothing. */
  stalled: number
}

export interface VoiceDriver {
  /** `now` is ms on any monotonic clock (default: Date.now); heard words older than 5 s are dropped. */
  hear(text: string, now?: number): DriverResult
  /**
   * Stall re-anchor (v3): speech keeps arriving but the cursor has not moved. Looks for the last heard words in the
   * next few lines (matcher.reanchor) and moves forward when they agree; never backward, never on a re-read.
   */
  reanchorStall(now?: number): DriverResult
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
  /** The words currently counted as heard (unspent, inside the 5 s window). */
  recent(now?: number): string[]
}

/** Real speech needed before a stall counts, and the partials that moved nothing before the chip says "lost". */
const STALL_MIN_WORDS = 6
const LOST_AFTER = 4

const flat = (t: string): string => t.replace(/\s*\n\s*/g, ' ').trim()

export function createVoiceDriver(
  paragraphs: DriverParagraph[],
  startId?: string | null,
  options: { lineStarts?: number[] } = {},
): VoiceDriver {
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
  const matcher: Matcher = createMatcher(script, options)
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
    const k = matcher.cursorWord
    // The driver's paragraph never moves back, so clamp the matcher's word into it.
    const w = Math.max(0, Math.min(wordCount[at]!, k - wordStart[at]!))
    return { paragraphId: p.id, wordInParagraph: w }
  }

  const anchor = (id: string): void => {
    const i = idx(id)
    if (i < 0) return
    matcher.anchor(wordStart[i]!)
    at = i
    stalled = 0
    lost = false
  }
  if (startId) anchor(startId)

  /** Bring the driver's paragraph up to the matcher's cursor. */
  const settle = (r: { moved: boolean }): { advanced: boolean; ended: boolean } => {
    void r
    const i = Math.min(Math.max(paragraphOfWord(matcher.cursorWord), 0), paragraphs.length - 1)
    const advanced = i > at
    if (advanced) at = i
    return { advanced, ended: matcher.cursorWord >= matcher.wordCount }
  }
  const result = (r: { moved: boolean; how: 'span' | 'line' | null }, out: { advanced: boolean; ended: boolean }): DriverResult => ({
    paragraphId: paragraphs[at]?.id ?? null,
    advanced: out.advanced,
    reason: r.moved ? 'advanced' : out.ended ? 'end' : 'no-match',
    cursor: cursorNow(),
    how: r.how,
    lost,
    stalled,
  })

  return {
    get paragraphId() {
      return paragraphs[at]?.id ?? null
    },
    get cursor() {
      return cursorNow()
    },
    anchor,
    hear(text, now = Date.now()) {
      const r = matcher.hear(text, now)
      const out = settle(r)
      if (r.moved) {
        stalled = 0
        lost = false
      } else if (!out.ended && r.heard >= 1 && text.trim().split(/\s+/).length >= STALL_MIN_WORDS) {
        // Real speech that moved nothing. Never searched behind the cursor, never the whole script:
        // after a few of these the chip says so, and the talent presses ↓/↑ to re-anchor.
        stalled++
        if (stalled >= LOST_AFTER) lost = true
      }
      return result(r, out)
    },
    reanchorStall(now = Date.now()) {
      const r = matcher.reanchor(now)
      const out = settle(r)
      if (r.moved) {
        stalled = 0
        lost = false
      }
      return result(r, out)
    },
    recent: (now = Date.now()) => matcher.recent(now),
    expected(n = 6) {
      const k = matcher.cursorWord
      return all.slice(k, k + n).map((w) => w.word)
    },
    hints(max = 50, minLetters = 5) {
      const out: string[] = []
      const seen = new Set<string>()
      for (let k = matcher.cursorWord; k < all.length && out.length < max; k++) {
        const w = all[k]!
        if (Array.from(w.word).length < minLetters || seen.has(w.word)) continue
        seen.add(w.word)
        out.push(chars.slice(w.start, w.end).join(''))
      }
      return out
    },
  }
}
