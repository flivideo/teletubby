import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The 6 Dec 2026 hang: every finished voice session parked one of libuv's 4 pool threads on a FIFO read, so the
 * 4th voice-on took the last one and every file read/write, the log and the mic audio waited forever (RCA: brains
 * openrig/rigs/exec/flivideo/pages/teletubby-reliability/hang-rca.md).
 *
 * The sessions run in a CHILD process because the fault kills the pool of whatever runs it — in-process it would
 * hang this test file. The child must answer "ok" AND exit on its own: a parked read also hangs process.exit().
 */
const BUNDLE_TS = resolve(__dirname, '../src/main/voice/apple-bundle.ts');
const CHILD = resolve(__dirname, 'fixtures/voice-pipe/sessions.mjs');

function runSessions(
  n: number,
  limitMs = 5000,
): Promise<{ code: number | null; out: string; timedOut: boolean }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--no-warnings', CHILD, BUNDLE_TS, String(n)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, limitMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      done({ code, out: out.trim(), timedOut });
    });
  });
}

describe('voice helper pipes never park a pool thread (6 Dec 2026 hang)', () => {
  it.each([4, 8])(
    '%i voice sessions: files still work and the process still exits, within 5 s',
    async (n) => {
      const r = await runSessions(n);
      expect(r.out).toContain('file read+write ok');
      expect(r.timedOut).toBe(false);
      expect(r.code).toBe(0);
    },
    10000,
  );
});
