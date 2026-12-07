import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createLogger } from '@appydave/core';
import { describe, expect, it } from 'vitest';
import { makeLogSync } from '../src/main/sync-log';

/**
 * The main-process log must not need the worker pool (6 Dec 2026: the pool died and the log went silent at the
 * moment it was needed — hang-rca.md). Child process for the dead-pool half: it kills the pool of whatever runs it.
 */
const MAIN = resolve(__dirname, '../src/main');
const CHILD = resolve(__dirname, 'fixtures/voice-pipe/log-dead-pool.mjs');

function logWithDeadPool(mode: 'sync' | 'default'): Promise<string> {
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--no-warnings', CHILD, MAIN, mode], {
      stdio: ['ignore', 'pipe', 'pipe'],
      cwd: resolve(__dirname, '..'),
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.on('exit', () => {
      clearTimeout(timer);
      done(out);
    });
  });
}

describe('main-process log is synchronous', () => {
  it("flips @appydave/core's pino destination to sync (and says false on a shape it does not know)", () => {
    const logger = createLogger({ name: 'sync-log-test', level: 'silent' });
    expect(makeLogSync(logger)).toBe(true);
    expect(makeLogSync(logger.child({ a: 1 }))).toBe(true);
    expect(makeLogSync({})).toBe(false);
  });

  it('a line logged with the worker pool dead still arrives', async () => {
    expect(await logWithDeadPool('sync')).toContain('the last line before the hang');
  }, 10000);

  it("control: pino's default destination loses it (why this exists)", async () => {
    expect(await logWithDeadPool('default')).not.toContain('the last line before the hang');
  }, 10000);
});
