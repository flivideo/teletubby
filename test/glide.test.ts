import { describe, expect, it } from 'vitest'
import { GLIDE_MAX_MS, glideDuration, glidePosition, retarget, startGlide } from '../src/core/glide'

describe('glide', () => {
  it('600 ms per line, capped at 900 ms', () => {
    expect(glideDuration(1)).toBe(600)
    expect(glideDuration(1.5)).toBe(900)
    expect(glideDuration(2)).toBe(900)
    expect(glideDuration(30)).toBe(GLIDE_MAX_MS)
    expect(glideDuration(0)).toBe(0)
  })
  it('eases from start to target and ends exactly there', () => {
    const g = startGlide(0, 100, 100, 1000) // one line
    expect(glidePosition(g, 1000)).toBe(0)
    expect(glidePosition(g, 1300)).toBeCloseTo(50, 5)
    expect(glidePosition(g, 1600)).toBe(100)
    expect(glidePosition(g, 5000)).toBe(100)
  })
  it('a new move mid-glide retargets from where the screen is, with a fresh clock (no queue)', () => {
    const g = startGlide(0, 100, 100, 0)
    const at = glidePosition(g, 300) // 50
    const g2 = retarget(g, 999, 200, 100, 300) // `current` is ignored while a glide is in flight
    expect(g2.from).toBeCloseTo(at, 5)
    expect(g2.target).toBe(200)
    expect(g2.t0).toBe(300)
    expect(g2.duration).toBe(900) // 1.5 lines, capped
    expect(glidePosition(g2, 300)).toBeCloseTo(at, 5)
    expect(glidePosition(g2, 300 + 900)).toBe(200)
  })
  it('with no glide in flight it starts from the current scroll position', () => {
    const g = retarget(null, 40, 140, 100, 0)
    expect(g.from).toBe(40)
    expect(g.duration).toBe(600)
  })
})
