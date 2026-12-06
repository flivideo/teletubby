/**
 * Main-process heartbeat: one snapshot per beat of event-loop lag, CPU and voice state. A stall
 * (the 6 Dec hang: 0% CPU, port refused, Cmd+Q ignored; and the 82–95% CPU run) then shows as a
 * gap, a lag spike or a CPU figure in `heartbeat.json` and the log, readable by an agent.
 */
export interface HeartbeatSnapshot {
  at: string;
  pid: number;
  lagMs: number;
  cpuPct: number;
  rssMb: number;
  voice: { on: boolean; engine: string | null; lastTextAgoMs: number | null };
  /** Every Electron process (main, renderer, GPU…): the aligner runs in the RENDERER, which `cpuPct` cannot see. */
  processes?: Array<{ type: string; pid: number; cpuPct: number }>;
}

export interface HeartbeatDeps {
  everyMs: number;
  now: () => number;
  /** Cumulative process CPU (user+system) in microseconds. */
  cpuMicros: () => number;
  voice: () => { on: boolean; engine: string | null; lastTextAgoMs: number | null };
  write: (snapshot: HeartbeatSnapshot) => void;
  rssMb?: () => number;
  processes?: () => Array<{ type: string; pid: number; cpuPct: number }>;
}

export function createHeartbeat(deps: HeartbeatDeps): { start: () => void; stop: () => void } {
  let timer: ReturnType<typeof setInterval> | null = null;
  return {
    start() {
      if (timer) return;
      let expected = deps.now() + deps.everyMs;
      let lastCpu = deps.cpuMicros();
      let lastAt = deps.now();
      timer = setInterval(() => {
        const now = deps.now();
        const cpu = deps.cpuMicros();
        const wall = Math.max(1, now - lastAt);
        try {
          deps.write({
            at: new Date(now).toISOString(),
            pid: process.pid,
            lagMs: Math.max(0, now - expected),
            cpuPct: Math.round(((cpu - lastCpu) / 1000 / wall) * 1000) / 10,
            rssMb: deps.rssMb ? deps.rssMb() : Math.round(process.memoryUsage().rss / 1048576),
            voice: deps.voice(),
            ...(deps.processes ? { processes: deps.processes() } : {}),
          });
        } catch {
          /* telemetry must never reach the talent */
        }
        lastCpu = cpu;
        lastAt = now;
        expected = now + deps.everyMs;
      }, deps.everyMs);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
