#!/usr/bin/env node
// Usage: npx vite-node scripts/voice-match-replay.mjs <transcript.json> <script.json|txt>
//        npx vite-node scripts/voice-match-replay.mjs --simulate [--seed N] [--short-reach WORDS]      (every Teletubby script, a simulated read)
// Feeds one take to the OLD aligner and the NEW matcher on the same recogniser events and prints, per engine:
// % of script words passed, lag in seconds and words (median / worst), false jumps. No audio, no network.
// transcript: FliTools flitools.transcript/2 ({words:[{word,start}]}); script: JSON array of strings / {text} or text split on blank lines.
import { readFileSync } from 'node:fs'
import { replayBoth, simulateRead } from '../src/core/voice-match-replay.ts'

const argv = process.argv.slice(2)
const line = (label, r) =>
  `${label.padEnd(10)} passed ${String(r.passedPct).padStart(5)}%  lag s med/worst ${r.lagSecMedian}/${r.lagSecWorst}  lag words med/worst ${r.lagWordsMedian}/${r.lagWordsWorst}  false jumps ${r.falseJumps}  moves ${r.moves}`

if (argv.includes('--simulate')) {
  const si = argv.indexOf('--seed')
  const seed = si >= 0 ? Number(argv[si + 1]) : 7
  const ri = argv.indexOf('--short-reach')
  const reach = ri >= 0 ? Number(argv[ri + 1]) : undefined
  const { KYBERNESIS_PHASE_1 } = await import('../src/shared/script-set.ts')
  const { paragraphsOf } = await import('../src/shared/domain.ts')
  const agg = { old: [], new: [] }
  for (const sc of KYBERNESIS_PHASE_1.scripts) {
    const tr = sc.transcripts[0]
    if (!tr) continue
    const script = paragraphsOf(tr).map((p) => p.text).join('\n\n')
    const words = simulateRead(script, { seed: seed + sc.n })
    const both = replayBoth(script, words, undefined, reach === undefined ? {} : { shortReach: reach })
    console.log(`script ${String(sc.n).padStart(2, '0')} (${both.old.scriptWords} words)`)
    console.log('  ' + line('old', both.old))
    console.log('  ' + line('new', both.new))
    agg.old.push(both.old)
    agg.new.push(both.new)
  }
  const mean = (a, k) => Math.round((a.reduce((s, r) => s + r[k], 0) / a.length) * 100) / 100
  for (const e of ['old', 'new']) console.log(`ALL ${e}: passed ${mean(agg[e], 'passedPct')}%  false jumps ${agg[e].reduce((s, r) => s + r.falseJumps, 0)}`)
  process.exit(0)
}
const [tPath, sPath] = argv
if (!tPath || !sPath) {
  console.error('usage: voice-match-replay.mjs <transcript.json> <script.json|txt>  |  --simulate [--seed N]')
  process.exit(2)
}
const t = JSON.parse(readFileSync(tPath, 'utf8'))
const words = (t.words ?? []).filter((w) => w.kind === undefined || w.kind === 'word').map((w) => ({ word: w.word, start: w.start }))
const raw = readFileSync(sPath, 'utf8')
const items = sPath.endsWith('.json') ? JSON.parse(raw) : raw.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)
const script = items.map((p) => (typeof p === 'string' ? p : p.text)).join('\n\n')
const both = replayBoth(script, words)
console.log(line('old', both.old))
console.log(line('new', both.new))
