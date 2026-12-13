/**
 * The eased glide the prompter makes when voice-follow moves to a new display line. Pure.
 *
 * Same line: nothing scrolls (only the word highlight moves). New line: ease to it over
 * GLIDE_MS_PER_LINE per line, capped at GLIDE_MAX_MS. A new move mid-glide RETARGETS from where
 * the screen is now — never queues behind the one in flight.
 */
export const GLIDE_MS_PER_LINE = 600
export const GLIDE_MAX_MS = 900

export interface Glide {
  from: number
  target: number
  t0: number
  duration: number
}

export const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

/** Duration for a move of `lines` display lines (fractions count): 600 ms a line, never over 900. */
export function glideDuration(lines: number): number {
  if (!(lines > 0)) return 0
  return Math.min(GLIDE_MAX_MS, GLIDE_MS_PER_LINE * lines)
}

/** A glide from `from` to `target` (px) starting at `now`. `lineHeight` is one display line in px. */
export function startGlide(from: number, target: number, lineHeight: number, now: number): Glide {
  const lines = lineHeight > 0 ? Math.abs(target - from) / lineHeight : 1
  return { from, target, t0: now, duration: glideDuration(lines) }
}

/** Where the screen is at `now`. */
export function glidePosition(g: Glide, now: number): number {
  if (g.duration <= 0) return g.target
  const k = Math.min(1, Math.max(0, (now - g.t0) / g.duration))
  return g.from + (g.target - g.from) * ease(k)
}

export const glideDone = (g: Glide, now: number): boolean => now - g.t0 >= g.duration

/** A new target while `g` is in flight: start from the current on-screen position, no queue. */
export function retarget(g: Glide | null, current: number, target: number, lineHeight: number, now: number): Glide {
  const from = g && !glideDone(g, now) ? glidePosition(g, now) : current
  return startGlide(from, target, lineHeight, now)
}
