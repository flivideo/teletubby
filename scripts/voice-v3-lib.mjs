// Shared by voice-v3-replay.mjs and test/voice-v3-real-takes.test.ts: which takes, which configurations, how to run them.
// Usage: npx vite-node scripts/voice-v3-replay.mjs [--takes DIR] [--events DIR] [--timeline] [--json OUT]
// Real takes (David's own reads) through the matcher, before and after each v3 fix.
//   --takes   DIR of real takes (default ~/dev/ad/flivideo/real-takes): <ep>/fli.tubby.json + <ep>/<take>.elevenlabs.json
//   --events  DIR of captured Apple helper logs (<take>.<before|after>.jsonl from scripts/apple-capture.sh); when present they replace the model
// Prints, per take and per configuration: lead (max words / seconds >2 words ahead), lag, longest stall, finished.
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { RecogniserModel, MODEL_OLD, MODEL_V3, replayTake, eventsFromLog } from '../src/core/voice-v3-replay.ts'

export const TAKES = [
  { ep: 'e02', take: '01-1-narration', fixture: 'e02-take1', label: 'e02 take 1 (opening, 154 s)' },
  { ep: 'e02', take: '01-3-narration', fixture: 'e02-take3', label: 'e02 take 3 (long read, 258 s)' },
  { ep: 'e01', take: '03-4-narration', fixture: 'e01-take4', label: 'e01 take 4 (235 s)' },
]
// Each fix, switched on one after another. `deaf` is the model's "recogniser goes quiet" fault (see report).
export const CONFIGS = [
  { id: 'before', label: 'v2 (before)', matcher: { shortReach: Infinity, farReach: Infinity, cutoffLine: 75 }, model: MODEL_OLD, watchdog: false },
  { id: 'guards', label: '+ shortReach 4 / far-reach / line 85 guards', matcher: {}, model: MODEL_OLD, watchdog: false },
  { id: 'rolling', label: '+ rolling re-recognition 20 s / 3 s overlap', matcher: {}, model: MODEL_V3, watchdog: false },
  { id: 'after', label: '+ stall watchdog (v3)', matcher: {}, model: MODEL_V3, watchdog: true },
]
export const DEAF = [[60, 95], [170, 200]]

export function loadTake(dir, { ep, take }) {
  // The script as the talent had it on the prompter (Elgato Studio Scripts folder), paragraphs split by blank lines.
  const script = readFileSync(join(dir, ep, 'script.md'), 'utf8').trim()
  const t = JSON.parse(readFileSync(join(dir, ep, `${take}.elevenlabs.json`), 'utf8'))
  const words = t.words.filter((w) => w.kind === undefined || w.kind === 'word').map((w) => ({ word: w.word, start: w.start }))
  return { script, words }
}

/** The small copy of the same takes (words + times only, no audio), kept OUTSIDE this public repo: ~/dev/ad/flivideo/real-takes/fixtures. */
export function loadFixture(fixtureDir, tk) {
  const all = JSON.parse(readFileSync(join(fixtureDir, 'takes.json'), 'utf8'))
  const f = all[tk.fixture]
  return { script: readFileSync(join(fixtureDir, f.script), 'utf8').trim(), words: f.words.map(([word, start]) => ({ word, start })) }
}

/** `load(tk)` -> {script, words}. `eventsDir` (optional): captured Apple logs replace the model for the takes that have one. */
export function runAll(load, eventsDir, { deaf = DEAF } = {}) {
  const rows = []
  for (const tk of TAKES) {
    let loaded
    try {
      loaded = load(tk)
    } catch {
      continue
    }
    const { script, words } = loaded
    for (const c of CONFIGS) {
      const logPath = eventsDir && join(eventsDir, `${tk.take}.${c.model === MODEL_OLD ? 'before' : 'after'}.jsonl`)
      const real = logPath && existsSync(logPath)
      const source = real ? eventsFromLog(readFileSync(logPath, 'utf8')) : new RecogniserModel(words, { ...c.model, deaf })
      rows.push({ take: tk.label, take_id: tk.take, config: c.label, id: c.id, source: real ? 'apple-log' : 'model', ...replayTake(script, words, source, { matcher: c.matcher, watchdog: c.watchdog }) })
    }
  }
  return rows
}
