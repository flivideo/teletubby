/**
 * Quit really quits. ⌘Q, the menu, the control door and the last window closing all arrive here.
 * The orderly stop (control server, usage flush, events) gets `forceAfterMs`; if it hangs — which
 * is how a Cmd+Q "did nothing" on 6 Dec 2026 — the process exits anyway. Both steps leave a log line.
 */
export interface QuitGuardDeps {
  stop: () => Promise<unknown>;
  quit: () => void;
  exit: (code: number) => void;
  log: (event: string, detail?: Record<string, unknown>) => void;
  forceAfterMs: number;
}

export function createQuitGuard(deps: QuitGuardDeps): { asked: (via: string) => void } {
  let started = false;
  return {
    asked(via) {
      if (started) {
        deps.log('quit.asked.again', { via });
        return;
      }
      started = true;
      const t0 = Date.now();
      deps.log('quit.asked', { via });
      const timer = setTimeout(() => {
        deps.log('quit.stuck', { via, waitedMs: Date.now() - t0, action: 'force exit' });
        deps.exit(0);
      }, deps.forceAfterMs);
      let stopping: Promise<unknown>;
      try {
        stopping = Promise.resolve(deps.stop());
      } catch (error) {
        stopping = Promise.reject(error);
      }
      void stopping
        .catch((error: unknown) => deps.log('quit.stop.failed', { error: String(error) }))
        .finally(() => {
          clearTimeout(timer);
          deps.log('quit.stopped', { tookMs: Date.now() - t0 });
          deps.quit();
        });
    },
  };
}
