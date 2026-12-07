/**
 * Make the main-process logger write SYNCHRONOUSLY.
 *
 * `@appydave/core`'s `createLogger` builds `pino()` with its default destination: sonic-boom on fd 1 with
 * `sync: false`, which writes through `fs.write` — the libuv worker pool. On 6 Dec 2026 the pool died (hang-rca.md)
 * and the log went silent at exactly the moment it was needed. With `sync` on, sonic-boom uses `fs.writeSync` on the
 * main thread: no pool, nothing to lose.
 *
 * `createLogger` takes no destination and pino is not a direct dependency, so this flips the flag on the stream pino
 * already built. sonic-boom reads `sync` on every write (`actualWrite`), so flipping it before the first line is
 * the same as constructing it with `sync: true`. Returns false (and changes nothing) if the shape is not the one
 * expected, so an upgrade that moves it shows up in test/sync-log.test.ts, not as a silent async log.
 *
 * Dependency-free: the dead-pool test loads it in a child process.
 */
interface SonicBoomLike {
  sync: boolean;
  fd: number;
  flushSync(): void;
}

function isSonicBoom(x: unknown): x is SonicBoomLike {
  return (
    typeof x === 'object' &&
    x !== null &&
    typeof (x as SonicBoomLike).sync === 'boolean' &&
    typeof (x as SonicBoomLike).flushSync === 'function' &&
    typeof (x as SonicBoomLike).fd === 'number'
  );
}

/** The `pino.stream` slot: own on a root logger, on the prototype chain for a child. */
function streamOf(logger: object): unknown {
  for (let o: object | null = logger; o; o = Object.getPrototypeOf(o) as object | null) {
    const sym = Object.getOwnPropertySymbols(o).find((s) => s.description === 'pino.stream');
    if (sym) return (o as Record<symbol, unknown>)[sym];
  }
  return undefined;
}

export function makeLogSync(logger: object): boolean {
  const stream = streamOf(logger);
  if (!isSonicBoom(stream)) return false;
  if (!stream.sync) {
    if (stream.fd >= 0) stream.flushSync();
    stream.sync = true;
  }
  return true;
}
