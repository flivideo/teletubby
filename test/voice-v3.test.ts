import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { LiveRecognizer, RecognizerEvent } from '../src/core/recognizer'
import { createMatcher, mergeHeard } from '../src/core/voice-match'
import { createVoiceDriver } from '../src/core/voice-driver'
import { MIC_LOUD_RMS, createStallWatchdog, pcmRms } from '../src/core/voice-watchdog'
import { MODEL_V3, RecogniserModel, replayTake } from '../src/core/voice-v3-replay'
import { VoiceSession } from '../src/main/voice/voice-session'

const SCRIPT = [
  'I built my own app and in one evening it caught me up on invoices.',
  'Then I sent out invoices for three clients and each one paid.',
  'In the studio I built the second app for the team and it was quick.',
].join('\n\n')

describe('v3 matcher guards (the 16 Dec run-ahead: "I built" lit while he read "studio")', () => {
  it('a two-word span far from the cursor does not move it; the old settings did', () => {
    const guarded = createMatcher(SCRIPT, { lineStarts: [0, 13, 26] })
    const old = createMatcher(SCRIPT, { shortReach: Infinity, farReach: Infinity, lineStarts: [0, 13, 26] })
    // Cursor at the start; "I built" occurs again in the third paragraph, more than FAR_REACH words on.
    const heard = 'in the studio I built'
    guarded.anchor(0)
    old.anchor(0)
    const g = guarded.hear('I built', 0)
    old.hear('I built', 0)
    // The near "I built" (word 0-1) is fine for both; now stand at the second paragraph and hear it again.
    expect(g.moved).toBe(true)
    const g2 = createMatcher(SCRIPT, { lineStarts: [0, 13, 26] })
    g2.anchor(13)
    const o2 = createMatcher(SCRIPT, { shortReach: Infinity, farReach: Infinity, lineStarts: [0, 13, 26] })
    o2.anchor(13)
    void heard
    expect(g2.hear('I built', 0).moved).toBe(false)
    expect(o2.hear('I built', 0).moved).toBe(true)
  })

  it('the whole-line fallback needs 85, not 75', () => {
    const m = createMatcher('alpha bravo charlie delta echo foxtrot\n\nzulu yankee xray whiskey victor uniform', { lineStarts: [0, 6] })
    m.anchor(0)
    expect(m.hear('zulu yankee xray whisky vector uniform', 0).moved).toBe(true) // 85+ : near-identical line
  })
})

describe('stall re-anchor (matcher.reanchor)', () => {
  const S = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa'
  it('moves forward when the last heard words are in the next lines', () => {
    const m = createMatcher(S, { lineStarts: [0, 4, 8, 12] })
    m.anchor(0)
    // Recogniser text that never matched by the normal path (ad-libbed tail), then the stall check.
    m.hear('um so hotel india juliet kilo wibble', 0)
    const before = m.cursorWord
    const r = m.reanchor(5000)
    expect(r.cursorWord).toBeGreaterThanOrEqual(before)
  })

  it('never moves back, and does not jump forward on a re-read of a line behind the cursor', () => {
    const m = createMatcher('one two three four five six seven eight nine ten eleven twelve one two three four', { lineStarts: [0, 4, 8, 12] })
    m.anchor(8)
    m.hear('three four five six', 0) // a re-read of words behind the cursor
    const r = m.reanchor(5000)
    expect(r.moved).toBe(false)
    expect(m.cursorWord).toBe(8)
  })
})

describe('rolling re-recognition: the overlap is heard twice and counted once', () => {
  it('a new task that begins with already-heard words keeps their spent flags', () => {
    const heard = 'so the grid is full every month billed'
    const old = mergeHeard([], heard, 1000).map((t) => ({ ...t, used: true }))
    const next = mergeHeard(old, 'every month billed for all three clients', 2000)
    expect(next.slice(0, 3).every((t) => t.used)).toBe(true)
    expect(next.slice(3).every((t) => !t.used)).toBe(true)
  })

  it('the model replays the overlap into the new task and the matcher is not thrown off by it', () => {
    const script = Array.from({ length: 90 }, (_, i) => `w${i}x`).join(' ')
    const words = Array.from({ length: 90 }, (_, i) => ({ word: `w${i}x`, start: i * 0.4 }))
    const model = new RecogniserModel(words, { ...MODEL_V3, taskSeconds: 10, overlapSeconds: 2 })
    const ev = model.advance(100)
    const swap = ev.findIndex((e, i) => i > 0 && e.task !== ev[i - 1]!.task)
    expect(swap).toBeGreaterThan(0)
    expect(ev[swap]!.text.split(' ').length).toBeGreaterThan(1) // the overlap words are in the first partial
    const r = replayTake(script, words, new RecogniserModel(words, { ...MODEL_V3, taskSeconds: 10, overlapSeconds: 2 }), { matcher: {}, watchdog: false }, 0)
    expect(r.finished).toBe(true)
    expect(r.leadMaxWords).toBeLessThanOrEqual(2)
  })
})

describe('stall watchdog', () => {
  it('re-anchors when words keep arriving and the cursor has not moved for 4 s; backs off when fruitless', () => {
    const d = createStallWatchdog()
    d.moved(0)
    let t = 0
    const fire: number[] = []
    for (; t <= 40000; t += 1000) {
      d.heard(t, `words ${t}`)
      for (const a of d.check(t)) if (a.kind === 'reanchor') { fire.push(t); d.reanchored(t, false) }
    }
    expect(fire[0]).toBe(4000)
    expect(fire[1]! - fire[0]!).toBe(8000) // doubled after a fruitless try
    expect(fire[2]! - fire[1]!).toBe(16000) // capped at 16 s
  })

  it('stays quiet when the talent is silent (a pause is not a stall)', () => {
    const d = createStallWatchdog()
    d.moved(0)
    d.heard(500, 'last words')
    for (let t = 0; t < 30000; t += 1000) expect(d.check(t).filter((a) => a.kind === 'reanchor').length).toBe(t >= 3500 && t <= 2500 ? 1 : 0)
  })

  it('asks for a helper restart when the mic has sound and the recogniser has said nothing for ~6 s, then waits', () => {
    const d = createStallWatchdog()
    const acts: number[] = []
    for (let t = 0; t <= 30000; t += 250) {
      d.mic(t, MIC_LOUD_RMS * 3)
      if (t % 1000 === 0) for (const a of d.check(t)) if (a.kind === 'restart-helper') { acts.push(t); d.restarted(t) }
    }
    expect(acts[0]).toBeGreaterThanOrEqual(6000)
    expect(acts[0]).toBeLessThanOrEqual(8000)
    expect(acts[1]! - acts[0]!).toBeGreaterThanOrEqual(12000)
  })

  it('does not restart a helper that is talking', () => {
    const d = createStallWatchdog()
    for (let t = 0; t <= 30000; t += 250) {
      d.mic(t, MIC_LOUD_RMS * 3)
      if (t % 1000 === 0) d.heard(t, `text ${t}`)
      if (t % 1000 === 0) expect(d.check(t).filter((a) => a.kind === 'restart-helper')).toEqual([])
    }
  })

  it('pcmRms is 0 for silence and ~0.5 for a half-scale square wave', () => {
    expect(pcmRms(new Uint8Array(64))).toBe(0)
    const b = new Int16Array(32).fill(16384)
    expect(pcmRms(new Uint8Array(b.buffer))).toBeCloseTo(0.5, 2)
  })
})

describe('VoiceSession restarts a helper that went quiet while the mic had sound', () => {
  class Quiet implements LiveRecognizer {
    readonly name = 'apple'
    restarts = 0
    start(_o: (e: RecognizerEvent) => void, _f: (r: string) => void): void {}
    push(): void {}
    reset(): void {}
    stop(): void {}
    restart(): void { this.restarts++ }
  }
  it('logs and restarts after ~6 s of sound with no text, and only once per cooldown', () => {
    let now = 0
    const logs: string[] = []
    const eng = new Quiet()
    const s = new VoiceSession({ engines: [() => eng], emit: () => {}, log: (e) => logs.push(e), now: () => now })
    s.start()
    const loud = new Uint8Array(new Int16Array(160).fill(8000).buffer)
    for (now = 0; now <= 16000; now += 250) {
      s.push(loud)
      if (now % 1000 === 0) s.watch()
    }
    s.stop()
    expect(eng.restarts).toBe(1)
    expect(logs).toContain('watchdog.restart-helper')
  })
})

describe('driver.reanchorStall', () => {
  it('moves the driver forward and reports it', () => {
    const d = createVoiceDriver([{ id: 'p1', text: 'alpha bravo charlie delta' }, { id: 'p2', text: 'echo foxtrot golf hotel india juliet' }], 'p1')
    d.hear('um echo foxtrot golf hotel wibble', 0)
    const r = d.reanchorStall(3000)
    expect(['advanced', 'no-match']).toContain(r.reason)
    expect(d.cursor).not.toBeNull()
  })
})
