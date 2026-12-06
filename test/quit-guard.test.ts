import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQuitGuard } from '../src/main/quit-guard';
import { createHeartbeat } from '../src/main/heartbeat';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('quit guard — Quit really quits (6 Dec 2026: "it just closes")', () => {
  it('a clean stop quits without forcing', async () => {
    const log = vi.fn();
    const exit = vi.fn();
    const g = createQuitGuard({
      stop: async () => {},
      quit: vi.fn(),
      exit,
      log,
      forceAfterMs: 3000,
    });
    g.asked('cmd-q');
    await vi.advanceTimersByTimeAsync(10);
    expect(exit).not.toHaveBeenCalled();
    expect(log.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['quit.asked']));
    await vi.advanceTimersByTimeAsync(5000);
    expect(exit).not.toHaveBeenCalled(); // timer disarmed once the stop finished and quit was called
  });

  it('a stop that never finishes is forced to exit after the timeout, and says so', async () => {
    const log = vi.fn();
    const exit = vi.fn();
    const quit = vi.fn();
    const g = createQuitGuard({
      stop: () => new Promise(() => {}),
      quit,
      exit,
      log,
      forceAfterMs: 3000,
    });
    g.asked('menu');
    await vi.advanceTimersByTimeAsync(2999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(exit).toHaveBeenCalledWith(0);
    expect(log.mock.calls.map((c) => c[0])).toContain('quit.stuck');
  });

  it('asking twice does not stop twice', async () => {
    const stop = vi.fn(async () => {});
    const g = createQuitGuard({
      stop,
      quit: vi.fn(),
      exit: vi.fn(),
      log: vi.fn(),
      forceAfterMs: 3000,
    });
    g.asked('a');
    g.asked('b');
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('a stop that throws still quits', async () => {
    const quit = vi.fn();
    const g = createQuitGuard({
      stop: async () => {
        throw new Error('boom');
      },
      quit,
      exit: vi.fn(),
      log: vi.fn(),
      forceAfterMs: 3000,
    });
    g.asked('x');
    await vi.advanceTimersByTimeAsync(10);
    expect(quit).toHaveBeenCalled();
  });
});

describe('heartbeat — a stall must leave a trail an agent can read', () => {
  it('writes a snapshot each beat with event-loop lag, cpu and voice state', async () => {
    const write = vi.fn();
    let cpu = 0;
    const hb = createHeartbeat({
      everyMs: 1000,
      now: () => Date.now(),
      cpuMicros: () => (cpu += 500_000), // 50% of 1 s
      voice: () => ({ on: true, engine: 'apple', lastTextAgoMs: 4000 }),
      write,
    });
    hb.start();
    await vi.advanceTimersByTimeAsync(3100);
    hb.stop();
    expect(write).toHaveBeenCalledTimes(3);
    const last = write.mock.calls.at(-1)![0];
    expect(last).toMatchObject({ pid: expect.any(Number), voice: { on: true, engine: 'apple' } });
    expect(last.cpuPct).toBeGreaterThan(40);
    expect(last.cpuPct).toBeLessThan(60);
    expect(last.lagMs).toBeGreaterThanOrEqual(0);
  });
});
