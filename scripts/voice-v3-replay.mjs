#!/usr/bin/env node
// Usage: npx vite-node scripts/voice-v3-replay.mjs [--takes DIR] [--events DIR] [--timeline] [--json OUT]
// Real takes (David's own reads) through the matcher, before and after each v3 fix.
//   --takes   DIR of real takes (default ~/dev/ad/flivideo/real-takes): <ep>/fli.tubby.json + <ep>/<take>.elevenlabs.json
//   --events  DIR of captured Apple helper logs (<take>.<before|after>.jsonl from scripts/apple-capture.sh); when present they replace the model
//   --no-fault  model without the 'recogniser goes deaf' stretches (60-95 s, 170-200 s): isolates the matcher fixes
//   --fixtures  use the small checked-in copy (private, outside the repo: ~/dev/ad/flivideo/real-takes/fixtures or TELETUBBY_VOICE_TAKES) instead of --takes
// Prints, per take and per configuration: lead (max words / seconds >2 words ahead), lag, longest stall, finished.
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadTake, loadFixture, runAll } from './voice-v3-lib.mjs'

{
  const a = process.argv.slice(2)
  const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d)
  const dir = arg('--takes', join(homedir(), 'dev/ad/flivideo/real-takes'))
  const fixtures = process.env.TELETUBBY_VOICE_TAKES || join(homedir(), 'dev/ad/flivideo/real-takes/fixtures')
  const useFixtures = a.includes('--fixtures')
  const rows = runAll((tk) => (useFixtures ? loadFixture(fixtures, tk) : loadTake(dir, tk)), arg('--events', null), a.includes('--no-fault') ? { deaf: [] } : {})
  let last = ''
  for (const r of rows) {
    if (r.take !== last) console.log(`\n${r.take} — ${r.spokenWords} spoken words, starts at script word ${r.startWord}/${r.scriptWords}`)
    last = r.take
    console.log(`  ${r.config.padEnd(46)} [${r.source}] lead max ${String(r.leadMaxWords).padStart(2)}w / ${String(r.leadSeconds).padStart(5)}s>2w  lag med ${r.lagWordsMedian}w p90 ${r.lagWordsP90}w  longest stall ${String(r.longestStallSec).padStart(6)}s  end ${String(r.endPct).padStart(5)}%  finished ${r.finished ? 'yes' : 'NO '}  reanchors ${r.reanchors} restarts ${r.restarts}`)
  }
  const out = arg('--json', null)
  if (out) writeFileSync(out, JSON.stringify(rows.map((r) => (a.includes('--timeline') ? r : { ...r, timeline: undefined })), null, 1))
}
