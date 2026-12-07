// Child half of test/sync-log.test.ts: kill the worker pool, then log. With the log synchronous the line arrives;
// with pino's default (async sonic-boom over the pool) it never does.
//   node log-dead-pool.mjs <src/main dir> <sync|default>
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdtempSync, openSync, constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLogger } from '@appydave/core';

const [mainDir, mode] = process.argv.slice(2);
const { makeLogSync } = await import(pathToFileURL(join(mainDir, 'sync-log.ts')).href);
const logger = createLogger({ name: 'dead-pool' });
if (mode === 'sync' && !makeLogSync(logger)) throw new Error('makeLogSync refused');
for (let i = 0; i < 4; i++) {
  const d = mkdtempSync(join(tmpdir(), 'tt-logpool-'));
  const f = join(d, 'p');
  execFileSync('mkfifo', [f]);
  const r = createReadStream(f, { fd: openSync(f, constants.O_RDWR) });
  r.on('data', () => {});
  setTimeout(() => r.destroy(), 30);
}
await new Promise((r) => setTimeout(r, 300));
logger.info('the last line before the hang');
setTimeout(() => process.kill(process.pid, 'SIGKILL'), 1000);
