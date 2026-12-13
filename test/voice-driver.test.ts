import { describe, expect, it } from 'vitest'
import { createVoiceDriver } from '../src/core/voice-driver'

const paras = [
  { id: 'p1', text: 'Welcome to the show today we are building a prompter' },
  { id: 'p2', text: 'The second idea is that the talent should look at the lens' },
  { id: 'p3', text: 'Finally we record the take and learn from every fumble' },
]

/** Feed `said` one word more per partial, 400 ms apart, from `t0`. Returns the last result. */
const say = (d: ReturnType<typeof createVoiceDriver>, said: string, t0 = 0) => {
  const w = said.split(' ')
  let r = d.hear(w[0]!, t0)
  for (let i = 2; i <= w.length; i++) r = d.hear(w.slice(0, i).join(' '), t0 + (i - 1) * 400)
  return r
}

describe('voice driver', () => {
  it('starts on the given paragraph and does not move on unrelated speech', () => {
    const d = createVoiceDriver(paras, 'p1')
    const r = d.hear('completely different words about something else entirely', 0)
    expect(r.advanced).toBe(false)
    expect(d.paragraphId).toBe('p1')
  })

  it('advances forward as the talent reads through paragraph one into two', () => {
    const d = createVoiceDriver(paras, 'p1')
    say(d, 'welcome to the show today we are building a prompter the second idea is that the talent')
    expect(d.paragraphId).toBe('p2')
    expect(d.cursor?.paragraphId).toBe('p2')
    expect(d.cursor!.wordInParagraph).toBeGreaterThan(3)
  })

  it('moves on one match: a single partial of a clean line is enough (no second agreeing partial)', () => {
    const d = createVoiceDriver(paras, 'p1')
    const r = d.hear('welcome to the show today', 0)
    expect(r.reason).toBe('advanced')
    expect(d.cursor?.wordInParagraph).toBe(5)
  })

  it('never goes backwards by voice; anchor is the only way', () => {
    const d = createVoiceDriver(paras, 'p3')
    say(d, 'welcome to the show today we are building a prompter')
    expect(d.paragraphId).toBe('p3')
    d.anchor('p1')
    expect(d.paragraphId).toBe('p1')
  })

  it('ignores an unknown anchor', () => {
    const d = createVoiceDriver(paras, 'p2')
    d.anchor('nope')
    expect(d.paragraphId).toBe('p2')
  })

  it('reading somewhere behind the cursor does NOT move the prompter (no relocation any more)', () => {
    const d = createVoiceDriver(paras, 'p3')
    const r = say(d, 'the second idea is that the talent should look at the lens')
    expect(d.paragraphId).toBe('p3')
    expect(r.advanced).toBe(false)
  })

  it('says lost (never following) when heard words cannot be placed', () => {
    const d = createVoiceDriver(paras, 'p1')
    const r = say(d, 'honestly my dog ate pizza yesterday and slept for hours')
    expect(r.lost).toBe(true)
    expect(r.cursor?.paragraphId).toBe('p1')
  })

  it('a pause that re-sends the same text never moves and is never lost', () => {
    const d = createVoiceDriver(paras, 'p1')
    const said = 'welcome to the show today we are building'
    let r = d.hear(said, 0)
    for (let i = 1; i <= 10; i++) {
      r = d.hear(said, i * 1000)
      expect(r.lost).toBe(false)
    }
    expect(d.cursor?.wordInParagraph).toBe(8)
    expect(d.paragraphId).toBe('p1')
  })

  it('a repeated phrase later in the script is not reached by one copy of it: only the 3 lines ahead are searched', () => {
    const rep = [
      { id: 'r1', text: 'Open with the story of the first prompter and why it failed on camera today' },
      { id: 'r2', text: 'Have a think about what that means for your own recording setup today' },
      { id: 'r3', text: 'Lighting matters less than people expect once the eyes are on the lens' },
      { id: 'r4', text: 'Microphones pick up the room so treat the walls before buying anything new' },
      { id: 'r5', text: 'Have a think about what that means for the way you write each script' },
    ]
    const d = createVoiceDriver(rep, 'r1')
    // a short span near the start: the nearest copy wins, the far one (r5) is never considered
    d.hear('have a think about what that means for', 0)
    expect(d.paragraphId).toBe('r2')
  })
})
