// Child-process half of test/quit-dead-pool.test.ts. Kills this process's worker pool the way the old voice bridge
// did (4 FIFO reads parked on libuv's 4 threads), then runs Teletubby's quit sequence with its real pieces:
// the will-quit synchronous control.json removal, the quit guard, and the exit watchdog.
//   node quit-dead-pool.mjs <src/main dir> <control.json path> <watchdog|nowatchdog>
import { execFileSync } from 'node:child_process';
import {
  createReadStream,
  mkdtempSync,
  openSync,
  writeFileSync,
  constants,
  promises as fsp,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [mainDir, controlFile, mode] = process.argv.slice(2);
const load = (f) => import(pathToFileURL(join(mainDir, f)).href);
const { removeControlFileSync } = await load('control-file-sync.ts');
const { createQuitGuard } = await load('quit-guard.ts');
const { armExitWatchdog } = await load('exit-watchdog.ts');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

writeFileSync(
  controlFile,
  JSON.stringify({ port: 1, token: 't', pid: process.pid, startedAt: new Date().toISOString() }),
);

for (let i = 0; i < 4; i++) {
  const d = mkdtempSync(join(tmpdir(), 'tt-deadpool-'));
  const f = join(d, 'p');
  execFileSync('mkfifo', [f]);
  const r = createReadStream(f, { fd: openSync(f, constants.O_RDWR) });
  r.on('data', () => {});
  setTimeout(() => r.destroy(), 30);
}
await sleep(200);
const alive = await Promise.race([
  fsp.readFile(new URL(import.meta.url)).then(() => 'alive'),
  sleep(1000).then(() => 'dead'),
]);
console.log(`pool ${alive}`);

// will-quit, in the order src/main/index.ts does it
removeControlFileSync(controlFile, process.pid);
createQuitGuard({
  stop: () => fsp.readFile(new URL(import.meta.url)), // the usage flush / event flush: needs the pool, never returns
  quit: () => {},
  exit: (code) => {
    if (mode === 'watchdog') armExitWatchdog(500);
    process.exit(code);
  },
  log: (event) => console.log(event),
  forceAfterMs: 500,
}).asked('test');
