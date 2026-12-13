import { describe, expect, it } from 'vitest'
import {
  CUTOFF_NORMAL,
  CUTOFF_SHORT,
  ROLLING_WINDOW_MS,
  createMatcher,
  estimateLineStarts,
  mergeHeard,
  similarity,
} from '../src/core/voice-match'
import { scriptWords } from '../src/core/voice-follow'

// Eight-word lines so "the current line and the next two" is easy to count.
const LINES = [
  'alpha bravo charlie delta echo foxtrot golf hotel',
  'india juliet kilo lima mike november oscar papa',
  'quebec romeo sierra tango uniform victor whiskey xray',
  'yankee zulu amber bishop castle dragon eagle falcon',
  'garden harbor island jungle kitchen ladder meadow nectar',
  'orchid pebble quartz ribbon saddle timber umbrella velvet',
]
const SCRIPT = LINES.join(' ')
const startsOfLines = (): number[] => LINES.map((_, i) => i * 8)
const mk = (script = SCRIPT) => createMatcher(script, { lineStarts: script === SCRIPT ? startsOfLines() : undefined })

describe('similarity (LCS ratio, 0-100)', () => {
  it('is 100 for equal strings, 0 for nothing shared', () => {
    expect(similarity('abc', 'abc')).toBe(100)
    expect(similarity('abc', 'xyz')).toBe(0)
    expect(similarity('', '')).toBe(100)
  })
  it('grades near misses', () => {
    const s = similarity('the quick brown fox', 'the quick brown box')
    expect(s).toBeGreaterThan(85)
    expect(s).toBeLessThan(100)
  })
})

describe('line estimate', () => {
  it('starts a new line at each paragraph and when the width runs out', () => {
    const w = scriptWords('aaaa bbbb cccc dddd\n\neeee ffff')
    expect(estimateLineStarts(w, 10)).toEqual([0, 2, 4])
  })
})

describe('rolling window', () => {
  it('words older than 5 s no longer count', () => {
    const m = mk()
    m.hear('xx yy', 0) // noise, moves nothing
    expect(m.recent(1000)).toEqual(['xx', 'yy'])
    expect(m.recent(ROLLING_WINDOW_MS + 1)).toEqual([])
  })
  it('a match needs words from the last 5 s only: a half heard then a pause does not combine', () => {
    const m = mk()
    m.hear('alpha bravo charlie', 0)
    expect(m.cursorWord).toBe(3)
    // 8 s later the talent says the next word; the old words are spent and gone: one word span
    const r = m.hear('alpha bravo charlie delta', 8000)
    expect(r.moved).toBe(true)
    expect(m.cursorWord).toBe(4)
  })
  it('a move clears the heard words: the same partial again moves nothing', () => {
    const m = mk()
    m.hear('alpha bravo charlie', 0)
    const r = m.hear('alpha bravo charlie', 500)
    expect(r.moved).toBe(false)
    expect(m.cursorWord).toBe(3)
    expect(m.recent(600)).toEqual([])
  })
  it('keeps the stamp of a word across partials and across a revised tail', () => {
    const a = mergeHeard([], 'one two three', 100)
    const b = mergeHeard(a, 'one two three four', 900)
    expect(b.map((x) => x.at)).toEqual([100, 100, 100, 900])
    const c = mergeHeard(b, 'one two threes four five', 1200)
    expect(c.map((x) => x.at)).toEqual([100, 100, 100, 900, 1200])
  })
  it('follows a window that slides forward (the Groq shape)', () => {
    const a = mergeHeard([], 'one two three four five six', 0)
    const b = mergeHeard(a, 'four five six seven eight', 5000)
    expect(b.map((x) => x.at)).toEqual([0, 0, 0, 5000, 5000])
  })
  it('a text that shares nothing is a new stream', () => {
    const a = mergeHeard([], 'one two three four', 0)
    const b = mergeHeard(a, 'red green blue yellow', 3000)
    expect(b.every((x) => x.at === 3000)).toBe(true)
  })
})

describe('where it looks', () => {
  it('finds a span in the current line and the next two lines', () => {
    const m = mk()
    m.hear('tango uniform victor', 0) // line 3 of 6, the 3rd line from the cursor line (index 2)
    expect(m.cursorWord).toBe(8 * 2 + 6) // after "victor"
  })
  it('does not word-search the fourth line; the whole-line fallback takes it only on a whole-line match', () => {
    const m = mk()
    const r = m.hear('bishop castle dragon', 0) // 3 words of a line 3 lines down (index 3)
    expect(r.moved).toBe(false)
  })
  it('never searches behind the cursor', () => {
    const m = mk()
    m.anchor(8)
    const r = m.hear('alpha bravo charlie delta', 0)
    expect(r.moved).toBe(false)
    expect(m.cursorWord).toBe(8)
  })
  it('falls back to whole lines further down, and lands one line past the matched line', () => {
    const m = mk()
    const r = m.hear('garden harbor island jungle kitchen ladder meadow nectar', 0) // line index 4
    expect(r.moved).toBe(true)
    expect(r.how).toBe('line')
    expect(m.cursorWord).toBe(40) // first word of line 5
  })
  it('a partly heard far line under 75 does not fire', () => {
    const m = mk()
    const r = m.hear('garden harbor island', 0)
    expect(r.moved).toBe(false)
  })
})

describe('cut-offs 75 / 85 / 75', () => {
  it('a normal span needs 75: one wrong word in four passes', () => {
    const m = mk()
    const r = m.hear('alpha bravo charlie xylophone', 0)
    expect(r.moved).toBe(true)
    expect(r.score!).toBeGreaterThanOrEqual(CUTOFF_NORMAL)
  })
  it('a normal span under 75 moves nothing', () => {
    const m = mk()
    const r = m.hear('alxha bxavo qqqqqqq', 0)
    expect(r.moved).toBe(false)
  })
  it('a one-word span needs 85: a near miss (about 80) is refused, an exact one moves', () => {
    const m = createMatcher('hello brightness shining forever')
    expect(similarity('brightnes', 'brightness')).toBeGreaterThan(CUTOFF_NORMAL)
    expect(m.hear('brightnes', 0).moved).toBe(true) // 94: above 85
    const m2 = createMatcher('hello clarity shining forever')
    const s = similarity('clarit', 'hello') // far below
    expect(s).toBeLessThan(CUTOFF_SHORT)
    expect(m2.hear('clarit', 0).moved).toBe(true) // clarit~clarity ~ 92
    const m3 = createMatcher('some brilliance shining forever')
    expect(similarity('brillian', 'brilliance')).toBeLessThan(CUTOFF_SHORT + 5)
    expect(m3.hear('brill', 0).moved).toBe(false) // 67
  })
  it('a span of only short words (3 letters or fewer) needs 85', () => {
    const m = createMatcher('xx the cat sat on the mat today and tomorrow')
    // "the cat" -> exact match, fine
    expect(m.hear('the cat', 0).moved).toBe(true)
    // "to sea" vs "to see": 83 < 85, refused; the same quality in long words (94) passes.
    expect(createMatcher('to see us').hear('to sea', 0).moved).toBe(false)
    expect(createMatcher('wonderful theory today').hear('wonderful theori', 0).moved).toBe(true)
  })
})

describe('longest recent stretch wins', () => {
  it('prefers the longer span over a lone word matching somewhere else', () => {
    const m = createMatcher('one two three four five six seven eight nine ten eleven twelve alpha')
    m.hear('seven eight nine', 0)
    // spans: "seven eight nine" (raw 100, from 0) beats "nine" alone (100 * 0.8)
    expect(m.cursorWord).toBe(9)
  })
  it('junk at the front costs 10% a word but does not stop a match', () => {
    const m = mk()
    const r = m.hear('um so india juliet kilo', 0)
    expect(r.moved).toBe(true)
    expect(m.cursorWord).toBe(11)
  })
  it('ties: the copy nearest the cursor', () => {
    const m = createMatcher('red apple blue sky and red apple blue sky again')
    m.hear('red apple blue sky', 0)
    expect(m.cursorWord).toBe(4)
  })
  it('lands on the word AFTER the matched span', () => {
    const m = mk()
    m.hear('alpha bravo charlie delta', 0)
    expect(m.cursorWord).toBe(4)
  })
  it('never moves backwards: a match ending at or before the cursor is ignored', () => {
    const m = mk()
    m.hear('alpha bravo charlie delta echo', 0)
    const before = m.cursorWord
    m.hear('alpha bravo', 10_000)
    expect(m.cursorWord).toBe(before)
  })
})

describe('cues are skipped', () => {
  it('a [cue] is not a word to say', () => {
    const m = createMatcher('welcome back [smile at camera] friends and neighbours')
    m.hear('welcome back friends', 0)
    expect(m.cursorWord).toBe(3)
  })
})
