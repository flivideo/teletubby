import { describe, expect, it } from 'vitest'
import { createVoiceDriver } from '../src/core/voice-driver'

const paras = [
  { id: 'p1', text: 'Welcome to the show today we are building a prompter' },
  { id: 'p2', text: 'The second idea is that the talent should look at the lens' },
  { id: 'p3', text: 'Finally we record the take and learn from every fumble' },
]

describe('voice driver', () => {
  it('starts on the given paragraph and does not move on unrelated speech', () => {
    const d = createVoiceDriver(paras, 'p1')
    const r = d.hear('completely different words about something else entirely')
    expect(r.advanced).toBe(false)
    expect(d.paragraphId).toBe('p1')
  })

  it('advances forward as the talent reads through paragraph one into two', () => {
    const d = createVoiceDriver(paras, 'p1')
    const r1 = d.hear('welcome to the show today we are building a prompter')
    const r2 = d.hear('welcome to the show today we are building a prompter the second idea is that the talent')
    expect(r1.paragraphId === 'p2' || r2.paragraphId === 'p2').toBe(true)
    expect(d.paragraphId).toBe('p2')
  })

  it('never goes backwards by voice; anchor is the only way', () => {
    const d = createVoiceDriver(paras, 'p3')
    d.hear('welcome to the show today we are building a prompter')
    expect(d.paragraphId).toBe('p3')
    d.anchor('p1')
    expect(d.paragraphId).toBe('p1')
  })

  it('ignores an unknown anchor', () => {
    const d = createVoiceDriver(paras, 'p2')
    d.anchor('nope')
    expect(d.paragraphId).toBe('p2')
  })

  it('a talent reading somewhere else than the cursor is relocated after a stall, backwards too', () => {
    const d = createVoiceDriver(paras, 'p3')
    const said = 'the second idea is that the talent should look at the lens'
    const words = said.split(' ')
    let last = d.hear(words.slice(0, 3).join(' '))
    expect(last.relocated).toBe(false)
    for (let i = 4; i <= 10; i++) last = d.hear(words.slice(0, i).join(' '))
    expect(d.paragraphId).toBe('p2')
    expect(d.cursor?.paragraphId).toBe('p2')
    expect(last.lost).toBe(false)
  })

  it('says lost (never following) when heard words cannot be placed anywhere', () => {
    const d = createVoiceDriver(paras, 'p1')
    const w = 'honestly my dog ate pizza yesterday and then slept for hours'.split(' ')
    let r = d.hear(w[0]!)
    for (let i = 2; i <= w.length; i++) r = d.hear(w.slice(0, i).join(' '))
    expect(r.lost).toBe(true)
    expect(r.cursor?.paragraphId).toBe('p1')
  })
})


// E01 says "Have a think about…" twice. A repeated phrase must never pull the prompter to the
// wrong copy, and a common phrase ad-libbed must never pull it backwards (review, 6 Dec 2026).
describe('voice driver: relocation with a repeated phrase', () => {
  const rep = [
    { id: 'r1', text: 'Open with the story of the first prompter and why it failed on camera' },
    { id: 'r2', text: 'Have a think about what that means for your own recording setup today' },
    { id: 'r3', text: 'Lighting matters less than people expect once the eyes are on the lens' },
    { id: 'r4', text: 'Microphones pick up the room so treat the walls before buying anything new' },
    { id: 'r5', text: 'Have a think about what that means for the way you write each script' },
    { id: 'r6', text: 'Close by asking viewers which of these changes they will try this week' },
  ]
  /** Feed `words` one partial at a time, after `lead` already-said words. */
  const say = (d: ReturnType<typeof createVoiceDriver>, said: string) => {
    const w = said.split(' ')
    let r = d.hear(w[0]!)
    for (let i = 2; i <= w.length; i++) r = d.hear(w.slice(0, i).join(' '))
    return r
  }

  it('talent skipped ahead to the SECOND copy: goes forward to it, never back to the first', () => {
    const d = createVoiceDriver(rep, 'r3')
    say(d, 'so um anyway right have a think about what that means for the way')
    expect(d.paragraphId).toBe('r5')
  })

  it('a short phrase (6 words, only behind the cursor) does not move the prompter back', () => {
    const d = createVoiceDriver(rep, 'r6')
    const r = say(d, 'honestly okay lighting matters less than people expect')
    expect(d.paragraphId).toBe('r6')
    expect(r.relocated).toBe(false)
  })

  it('a backward match that fits two places is ambiguous: stand still, say lost', () => {
    const d = createVoiceDriver(rep, 'r6')
    const r = say(d, 'so um anyway right have a think about what that means for')
    expect(d.paragraphId).toBe('r6')
    expect(r.lost).toBe(true)
  })

  it('a real re-read of a unique passage behind the cursor still relocates back', () => {
    const d = createVoiceDriver(rep, 'r6')
    say(d, 'let me go again lighting matters less than people expect once the eyes are on the')
    expect(d.paragraphId).toBe('r3')
  })
})

describe('voice driver: a pause that re-sends the same text', () => {
  it('is never a relocation, never lost, and never moves', () => {
    const d = createVoiceDriver(paras, 'p1')
    const said = 'welcome to the show today we are building'
    let r = d.hear(said)
    for (let i = 0; i < 10; i++) {
      r = d.hear(said)
      expect(r.relocated).toBe(false)
      expect(r.lost).toBe(false)
    }
    expect(d.paragraphId).toBe('p1')
  })
})
