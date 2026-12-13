/** Voice-follow IPC shapes, shared by renderer, preload and main. */
export type VoiceEngine = 'groq' | 'apple'

export type VoiceEvent =
  | { type: 'text'; engine: VoiceEngine; text: string; atMs: number }
  | {
      type: 'status'
      state: 'listening' | 'fallback' | 'error' | 'off'
      engine: VoiceEngine | null
      error?: string
    }

export type VoiceControl =
  | { action: 'start' }
  | { action: 'stop' }
  | { action: 'reset' }
  /** Recogniser vocabulary hint: the nearest upcoming script words (Apple contextual strings). */
  | { action: 'hints'; words: string[] }

/**
 * What the window tells main about voice-follow, so the door (voice_status / voice_position) can
 * answer. A snapshot, not a stream: the window sends it when something changed. Read-only to agents.
 */
export interface VoiceReport {
  on: boolean
  state: 'off' | 'starting' | 'following' | 'waiting' | 'lost' | 'error'
  engine: VoiceEngine | null
  /** The last error text the chip showed, or null. */
  lastError: string | null
  /** The aligner's cursor; null when voice is off or nothing is open. */
  position: { paragraphId: string; wordInParagraph: number } | null
  /** The last few words the recogniser heard (normalised case as heard). */
  lastHeard: string[]
}

const STATES = ['off', 'starting', 'following', 'waiting', 'lost', 'error'] as const

/** Validate what the window sent (IPC is untrusted): a clean VoiceReport, or null. Text is capped. */
export function parseVoiceReport(raw: unknown): VoiceReport | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.on !== 'boolean' || !STATES.includes(r.state as never)) return null
  const engine = r.engine === 'groq' || r.engine === 'apple' ? r.engine : null
  const lastError = typeof r.lastError === 'string' ? r.lastError.slice(0, 300) : null
  const p = r.position as { paragraphId?: unknown; wordInParagraph?: unknown } | null | undefined
  const position =
    p && typeof p.paragraphId === 'string' && typeof p.wordInParagraph === 'number' && Number.isFinite(p.wordInParagraph)
      ? { paragraphId: p.paragraphId.slice(0, 200), wordInParagraph: Math.max(0, Math.floor(p.wordInParagraph)) }
      : null
  const lastHeard = Array.isArray(r.lastHeard)
    ? r.lastHeard.filter((w): w is string => typeof w === 'string').slice(-12).map((w) => w.slice(0, 48))
    : []
  return { on: r.on, state: r.state as VoiceReport['state'], engine, lastError, position, lastHeard }
}

/** Cap on hint words and on each word's length — main enforces both, whatever the renderer sends. */
export const MAX_HINT_WORDS = 50
export const MAX_HINT_CHARS = 48

/** Keep only plausible hint words: strings, trimmed, non-empty, short, at most MAX_HINT_WORDS. */
export function cleanHints(words: unknown): string[] {
  if (!Array.isArray(words)) return []
  const out: string[] = []
  for (const w of words) {
    if (typeof w !== 'string') continue
    const t = w.trim()
    if (t && t.length <= MAX_HINT_CHARS) out.push(t)
    if (out.length >= MAX_HINT_WORDS) break
  }
  return out
}

/**
 * One voice-path log line: an event name plus small, key-free detail. Main writes it to
 * `.logs/app.log`; the renderer sends its half through `logVoice` so the whole path is in ONE file.
 */
export type VoiceLog = (event: string, detail?: Record<string, unknown>) => void

/** A logger that drops everything — the default when a caller supplies none (tests, the bench). */
export const silentVoiceLog: VoiceLog = () => {}
