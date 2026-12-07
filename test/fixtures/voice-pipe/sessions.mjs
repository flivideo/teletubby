// Child-process half of test/voice-pipe-pool.test.ts. Drives the REAL launchAppleHelper() <sessions> times (no
// app, no speech helper: the bundle path does not exist, so `open` fails at once and the code takes its normal
// "helper exited" path), then asks for the things the 6 Dec 2026 hang took away: a file read, a file write, and a
// normal process.exit. Prints one line; exit 0 = the pool survived. Adapted from the RCA's real-code-repro.mjs.
//   node sessions.mjs <path to src/main/voice/apple-bundle.ts> <sessions>
import { promises as fsp } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { launchAppleHelper } = await import(pathToFileURL(process.argv[2]).href);
const sessions = Number(process.argv[3] ?? 4);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 1; i <= sessions; i++) {
  await new Promise((done) => {
    const h = launchAppleHelper(
      '/nonexistent/TeletubbySpeech.app',
      { hints: [] },
      () => {},
      () => done(),
    );
    h.write(new Uint8Array(3200)); // 100 ms of mic audio, as a live session sends it
  });
  await sleep(50);
}
const scratch = join(tmpdir(), `tt-voice-pipe-${process.pid}.txt`);
const probe = await Promise.race([
  (async () => {
    await fsp.readFile(new URL(import.meta.url));
    await fsp.writeFile(scratch, 'x');
    await fsp.rm(scratch);
    return 'ok';
  })(),
  sleep(3000).then(() => 'HUNG'),
]);
console.log(`launchAppleHelper x${sessions} -> file read+write ${probe}`);
// A stuck pool read also hangs process.exit(); the parent's timeout catches that as a failure.
process.exit(probe === 'ok' ? 0 : 1);
