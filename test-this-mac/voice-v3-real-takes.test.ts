import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MODEL_OLD, MODEL_V3, RecogniserModel, alignTruthLcs, eventsFromLog, replayTake } from '../src/core/voice-v3-replay'

/** OPT-IN, never in `npm test`. Moved out of test/voice-v3.test.ts: reads private real-take fixtures that live outside this public repo. */
// Real-take fixtures hold unreleased script text and David's spoken words: they live OUTSIDE this public repo
// (default ~/dev/ad/flivideo/real-takes/fixtures, or TELETUBBY_VOICE_TAKES). Opt-in (scripts/test-this-mac.sh); a missing file FAILS here.
const voiceTakesDir = process.env.TELETUBBY_VOICE_TAKES || join(homedir(), 'dev/ad/flivideo/real-takes/fixtures')
describe('real takes (David reads of e01/e02, words + times from the FliTools transcripts)', () => {
  const dir = voiceTakesDir
  const all = JSON.parse(readFileSync(join(dir, 'takes.json'), 'utf8')) as Record<string, { script: string; words: Array<[string, number]> }>
  const take = (k: string) => ({ script: readFileSync(join(dir, all[k]!.script), 'utf8').trim(), words: all[k]!.words.map(([word, start]) => ({ word, start })) })

  it('truth alignment finds where each take starts and does not invent a read of the whole script', () => {
    const { script, words } = take('e02-take3')
    const truth = alignTruthLcs(script, words)
    const first = truth.findIndex((t) => t !== null)
    expect(first).toBeGreaterThan(300) // take 3 is the second half of e02
    expect(truth.filter((t) => t !== null).length).toBeGreaterThan(300)
  })

  for (const k of ['e02-take1', 'e02-take3', 'e01-take4']) {
    it(`${k}: v3 sits still for less time when the recogniser goes deaf, and runs ahead less when it does not`, () => {
      const { script, words } = take(k)
      const run = (model: typeof MODEL_OLD, matcher: object, watchdog: boolean, deaf: Array<[number, number]>) =>
        replayTake(script, words, new RecogniserModel(words, { ...model, deaf }), { matcher, watchdog })
      const deaf: Array<[number, number]> = [[60, 95], [170, 200]]
      const before = run(MODEL_OLD, { shortReach: Infinity, farReach: Infinity, cutoffLine: 75 }, false, deaf)
      const after = run(MODEL_V3, {}, true, deaf)
      // Deaf recogniser: the old cursor sits still until the recogniser comes back; v3 restarts the helper and re-anchors.
      expect(after.longestStallSec).toBeLessThan(before.longestStallSec)
      expect(after.restarts).toBeGreaterThanOrEqual(1)
      expect(after.endPct).toBeGreaterThanOrEqual(before.endPct - 1)
      // And with a healthy recogniser the guards alone remove the run-ahead.
      const healthyBefore = run(MODEL_OLD, { shortReach: Infinity, farReach: Infinity, cutoffLine: 75 }, false, [])
      const healthyAfter = run(MODEL_V3, {}, true, [])
      expect(healthyAfter.leadMaxWords).toBeLessThan(healthyBefore.leadMaxWords)
      expect(healthyAfter.leadSeconds).toBeLessThan(healthyBefore.leadSeconds)
    })
  }

  it('a captured Apple helper log (scripts/apple-capture.sh) parses to partials on the take clock', () => {
    const ev = eventsFromLog('{"task":1,"started":true}\n{"task":1,"atMs":1500,"text":"do you ever","final":false}\nnot json\n{"task":1,"atMs":900,"text":"do you","final":false}')
    expect(ev).toEqual([{ t: 0.9, text: 'do you', task: 1 }, { t: 1.5, text: 'do you ever', task: 1 }])
  })
})
