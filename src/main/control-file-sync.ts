import { readFileSync, unlinkSync } from 'node:fs';

/**
 * Remove `control.json` at quit with SYNCHRONOUS calls — the same rule as `@flivideo/core`'s `removeControlFile`
 * (only while it is still this process's, so a newer run's file survives), without the worker pool.
 *
 * Why: on 6 Dec 2026 the pool was dead (hang-rca.md), quit closed the door, then waited forever on the async read
 * that comes first in `removeControlFile`. The file was left naming a pid whose door refused. A sync read/unlink
 * runs on the main thread and needs no pool, so quit takes the file down before anything that can wait.
 *
 * Dependency-free on purpose: test/quit-dead-pool.test.ts loads it in a child process whose pool is dead.
 */
export function removeControlFileSync(file: string, pid: number = process.pid): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return false; // absent or unreadable: nothing of ours to remove
  }
  if (typeof parsed !== 'object' || parsed === null) return false;
  const owner = (parsed as { pid?: unknown }).pid;
  if (owner !== undefined && owner !== pid) return false;
  try {
    unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}
