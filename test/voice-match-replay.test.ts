import { describe, expect, it } from 'vitest';
import { KYBERNESIS_PHASE_1 } from '../src/shared/script-set';
import { paragraphsOf } from '../src/shared/domain';
import { alignTruth, partialsFrom, replayBoth, simulateRead } from '../src/core/voice-match-replay';

/** The bench replay (no audio, no network): old aligner vs new matcher on the same recogniser events. */
const scriptOf = (n: number): string => {
  const sc = KYBERNESIS_PHASE_1.scripts.find((s) => s.n === n)!;
  return paragraphsOf(sc.transcripts[0]!).map((p) => p.text).join('\n\n');
};

describe('replay harness', () => {
  it('aligns timed words to the script in order, skipping ad-libs', () => {
    const t = alignTruth('Alpha bravo charlie delta', [
      { word: 'alpha', start: 1 },
      { word: 'um', start: 1.4 },
      { word: 'bravo', start: 1.8 },
      { word: 'delta', start: 3 },
    ]);
    expect(t).toEqual([1, 1.8, null, 3]);
  });

  it('task text restarts every 50 s, like the Apple helper', () => {
    const words = Array.from({ length: 60 }, (_, i) => ({ word: `w${i}`, start: i }));
    const ev = partialsFrom(words);
    expect(ev[49]!.text.split(' ')).toHaveLength(50);
    expect(ev[50]!.text).toBe('w50');
  });

  it('the simulated read is deterministic', () => {
    const a = simulateRead(scriptOf(1), { seed: 3 });
    const b = simulateRead(scriptOf(1), { seed: 3 });
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(100);
  });
});

describe('old vs new on a simulated read of every script', () => {
  const runs = KYBERNESIS_PHASE_1.scripts
    .filter((s) => s.transcripts[0])
    .map((s) => replayBoth(scriptOf(s.n), simulateRead(scriptOf(s.n), { seed: 7 + s.n })));

  it('the new matcher gets through the script and lags the speaker by about one recogniser delay', () => {
    expect(runs.length).toBe(12);
    for (const r of runs) {
      expect(r.new.passedPct).toBeGreaterThanOrEqual(99);
      expect(r.new.lagWordsMedian!).toBeLessThanOrEqual(2);
    }
  });

  it('is no worse than the old aligner on lag, and has fewer false jumps overall', () => {
    const sum = (k: 'old' | 'new', f: (r: (typeof runs)[number]['old']) => number) => runs.reduce((a, r) => a + f(r[k]), 0);
    expect(sum('new', (r) => r.lagSecWorst!)).toBeLessThan(sum('old', (r) => r.lagSecWorst!));
    expect(sum('new', (r) => r.falseJumps)).toBeLessThan(sum('old', (r) => r.falseJumps));
  });

  it('the short-span reach guard (on by default in v3) cuts false jumps against the v2 setting', () => {
    const guarded = KYBERNESIS_PHASE_1.scripts
      .filter((s) => s.transcripts[0])
      .map((s) => replayBoth(scriptOf(s.n), simulateRead(scriptOf(s.n), { seed: 7 + s.n }), undefined, { shortReach: Infinity, farReach: Infinity, cutoffLine: 75 }));
    const falseOf = (rs: typeof runs) => rs.reduce((a, r) => a + r.new.falseJumps, 0);
    expect(falseOf(runs)).toBeLessThanOrEqual(falseOf(guarded));
  });
});
