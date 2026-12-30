/**
 * THE CAPABILITY CORE — one API, N clients, none privileged.
 *
 *              ┌─ renderer (IPC) ──┐
 *              │                   │
 *              ├─ agent (HTTP) ────┼──►  core.invoke  ──►  [GATE]  ──►  handler  ──►  repository
 *              │                   │
 *              └─ CLI (fetch) ─────┘
 *
 * The bar is not "an API exists". It is **can the agent do what the UI can do**,
 * against the same store, with no window open. Everything the renderer will do
 * in sessions 2 and 3 goes through this function, which is what keeps that true
 * — a capability wired straight into the UI is unreachable from outside no
 * matter what the catalog says, and that failure is invisible until someone
 * tries it.
 *
 * `createCore` takes a repository and nothing else. No Electron, no HTTP, no
 * filesystem assumption — which is why the whole surface is testable in a node
 * environment with a MemoryRepository.
 */

import type { SelftestReport } from './voice-selftest.js';
import type { VoiceReport } from '../shared/voice.js';
import {
  ANONYMOUS_PRINCIPAL,
  PRINCIPAL_HEADER,
  authorize,
  createObserver,
  decidePrincipal,
  principalKind,
  type ToolEvent,
  type ToolEventIds,
} from '@flivideo/core';
import type { CapabilityMeta, InvokeResult, Principal } from '@shared/capabilities';
import { ActiveContextHolder } from './active-context.js';
import {
  DOTTED_NAME,
  TELETUBBY_EVENT_MANIFEST,
  UNNAMED_HTTP_AGENT,
  contractOf,
  failureModeOf,
  publishedName,
} from './agent-layer.js';
import { createHandlers, type Handler, type HandlerContext } from './handlers.js';
import { INPUT_BY_NAME } from './input-shapes.js';
import { OpenContextHolder } from './open-context.js';
import { StageRequests, TalentActivity } from './stage.js';
import type { Repository } from './repository.js';
import {
  AuditLog,
  CapabilityFailure,
  ConfirmationLedger,
  IdempotencyLedger,
  RateLimiter,
  assertPrincipalMay,
  fail,
  resolveCapability,
  systemClock,
  type AuditEntry,
  type Clock,
} from './safety.js';

export interface CoreOptions {
  repository: Repository;
  /** Injectable so every time-dependent control is testable without sleeping. */
  clock?: Clock;
  /** Where audit entries go beyond the in-memory ring — a logger, usually. */
  auditSink?: (entry: AuditEntry) => void;
  /**
   * The process around the core, for `system_status` / `system_quit` /
   * `system_restart`. Absent in tests and headless use — those verbs then
   * answer `unavailable` rather than pretending.
   */
  lifecycle?: LifecycleHooks;
  /** RPC Map: counts every call at this seam (fli-core `UsageTelemetry` fits). Absent in most tests. */
  usage?: { record(verb: string, principal: string, failureMode?: string | null): void };
  /** Where the call events go (`tool-event/1`). Absent: this Mac's event service, through fli-core's shared publisher. */
  publish?: (event: ToolEvent) => void;
  /** How long identical reads are rolled into one event; `0` sends each at once (tests that read the order). */
  rollUpMs?: number;
  /** RPC Map: builds the `system_describe` document. Absent: the verb answers `unavailable`. */
  describe?: () => unknown;
}

/** Read back from the window after a raise — never what was asked for. */
export interface WindowShown {
  visible: boolean;
  focused: boolean;
  minimized: boolean;
  /** No window existed, so one was created. */
  created: boolean;
}

/** What only the host process can do. The core decides WHETHER; the host does it. */
export interface LifecycleHooks {
  app: string;
  version: string;
  pid: number;
  startedAt: string;
  /**
   * Bring the prompter in front — create, restore, show, raise, focus — and
   * report what the window says afterwards. Absent → `system_show` answers
   * `unavailable`.
   */
  show?(): Promise<WindowShown>;
  /** Run the voice self-test in the host process (real mic status). Absent → `unavailable`. */
  voiceSelftest?(): Promise<SelftestReport>;
  /** The window's last voice report, with when it arrived; null before the window ever reported. */
  voiceReport?(): { report: VoiceReport; reportedAt: number; lastTextAt: number | null } | null;
  /** Called after the reply is sent. */
  quit(): void;
  /** Called after the reply is sent, with the context to reopen on. */
  restart(open: { brand: string; project: string } | null): void;
}

export interface InvokeOptions {
  principal: Principal;
  /**
   * Who is calling, by name (fli-core): `human:<surface>`, `agent:<name>`, `app:<name>` or
   * `cli`. Defaults to `human:ui` over the UI bridge and `agent:http`
   * over HTTP. A name whose kind contradicts the surface is refused — nothing
   * reaching the HTTP door may call itself human.
   */
  as?: string;
  idempotencyKey?: string;
  /** The call's ids as the door read them (trace, original caller). A trace id is made here when none came. */
  ids?: ToolEventIds;
}

/**
 * Emitted after a command actually changes the DATA — not on a query, not on a
 * dry run, not on a refused call, and not for a command that records only the
 * human's own working state (`announces: false` in the catalog).
 *
 * This is the Event primitive, and it was earned rather than assumed: the
 * renderer loads once at startup, so an agent authoring a trigger set left the
 * store changed and the window stale. A client reduced to restarting is exactly
 * the signal that an event belongs here (capability-model.md §1).
 */
export interface ChangeEvent {
  capability: string;
  principal: Principal;
  /** The caller's full name (`human:prompter`, `agent:<name>`, `cli`). */
  by: string;
  at: number;
}

export interface Core {
  invoke(name: string, input: unknown, options: InvokeOptions): Promise<InvokeResult>;
  /**
   * Serve a call a door answers itself, without reaching `invoke`, and record it when it answers. `name` is a published
   * or family.verb name; anything else is served and not recorded. `invoke` records its own calls.
   * No answer (`undefined`) is recorded as `unavailable`, a throw as `internal`.
   */
  observe<T>(name: string, input: unknown, options: InvokeOptions, serve: () => T): Promise<T>;
  /** The same for a call a door refused before the seam: never counted among the reads. */
  refused(name: string, input: unknown, options: InvokeOptions): void;
  /** Subscribe to state changes. Returns an unsubscribe function. */
  onChange(listener: (event: ChangeEvent) => void): () => void;
  /** The renderer's own selection state, so the UI can drive it directly. */
  readonly active: ActiveContextHolder;
  /** The session's brand/project context (W6) — set by door 2 or `context_select`, never persisted. */
  readonly openContext: OpenContextHolder;
  readonly audit: AuditLog;
  readonly repository: Repository;
}

export function createCore(options: CoreOptions): Core {
  const clock = options.clock ?? systemClock;
  const active = new ActiveContextHolder(clock);
  const openContext = new OpenContextHolder();
  const stage = new StageRequests(clock);
  const activity = new TalentActivity(clock, stage);
  const confirmations = new ConfirmationLedger(clock);
  const idempotency = new IdempotencyLedger(clock);
  const limiter = new RateLimiter(clock);
  const audit = new AuditLog(1000, options.auditSink);
  const handlers = createHandlers();
  const listeners = new Set<(event: ChangeEvent) => void>();

  // Events: every call, when it answers (with `ok` and `ms`), under the suite's family.verb name. The manifest decides what is a verb.
  const observer = createObserver({
    owner: 'teletubby',
    manifest: TELETUBBY_EVENT_MANIFEST,
    ...(options.publish ? { publish: options.publish } : {}),
    ...(options.rollUpMs === undefined ? {} : { rollUpMs: options.rollUpMs }),
  });

  function eventName(name: string): string {
    const snake = publishedName(name);
    return Object.hasOwn(DOTTED_NAME, snake) ? DOTTED_NAME[snake]! : name;
  }

  /** Run the call and record it once, when it answers. */
  function timed<T>(
    name: string,
    input: unknown,
    invokeOptions: InvokeOptions,
    run: () => Promise<T>,
    outcome: (answer: T) => { ok: boolean; error?: string },
  ): Promise<T> {
    return observer.timed(eventName(name), input, decidedName(invokeOptions), invokeOptions.ids, run, outcome);
  }

  async function invoke(
    called: string,
    input: unknown,
    invokeOptions: InvokeOptions,
  ): Promise<InvokeResult> {
    const name = publishedName(called); // one verb, whichever of its names was called
    // Around everything: reads, polls, dry runs, refusals and failures are all calls.
    const result = await timed(
      name,
      input,
      invokeOptions,
      () => invokeInner(name, input, invokeOptions),
      (answer) => (answer.ok ? { ok: true } : { ok: false, error: answer.error.failureMode ?? 'internal' }),
    );
    // Telemetry (RPC Map): counted at the one seam the window, CLI and every agent share, under the suite's family.verb name.
    // A name that is not a published verb is not counted, so a typo cannot grow the table.
    const dotted = Object.hasOwn(DOTTED_NAME, name) ? DOTTED_NAME[name] : undefined;
    if (options.usage && dotted) {
      options.usage.record(dotted, callerName(invokeOptions), result.ok ? null : (result.error.failureMode ?? result.error.code));
    }
    return result;
  }

  async function invokeInner(
    name: string,
    input: unknown,
    invokeOptions: InvokeOptions,
  ): Promise<InvokeResult> {
    const { principal } = invokeOptions;
    let capability: CapabilityMeta | undefined;
    let prior: unknown;
    const record = (ok: boolean, extra: Partial<AuditEntry> = {}): void =>
      audit.record({
        at: clock(),
        principal,
        by: callerName(invokeOptions),
        capability: name,
        input,
        ok,
        prior,
        ...extra,
      });

    try {
      capability = resolveCapability(name);

      // 1 · The gate. Before anything else, and identical for every adapter.
      //     Two fences, both beneath every door: fli-core's ★ (`authorize`,
      //     by principal NAME and, for `force`, by input) and the surface
      //     gate this app has always had (`ui` vs `agent`).
      const principalName = callerName(invokeOptions);
      if (!decide(invokeOptions).ok)
        throw new CapabilityFailure(
          'permission_denied',
          `"${principalName}" cannot call over the ${principal} surface — ` +
            (principal === 'ui' ? 'the prompter window is human' : 'name yourself agent:<name> or cli'),
          { capability: name, principal: principalName, surface: principal },
        );
      // The input is parsed here, once, for every verb: the ★ fence reads the parsed input and so does the handler.
      // A bad one is refused only after the checks that never depended on it, so each caller gets the same refusal.
      const parsed = INPUT_BY_NAME[name]?.safeParse(input ?? {});
      const gate = authorize(
        DOTTED_NAME[name]!,
        contractOf(name)!,
        principalName,
        parsed?.success ? parsed.data : (input ?? {}),
      );
      if (!gate.ok)
        throw new CapabilityFailure('permission_denied', gate.refusal.message, gate.refusal.details);
      assertPrincipalMay(capability, principal);

      const envelope = (input ?? {}) as Record<string, unknown>;
      // A verb that cannot preview never runs on a call that asked for one: it would act while the audit said dry run.
      if (
        !capability.supportsDryRun &&
        envelope.dryRun !== undefined &&
        envelope.dryRun !== false
      )
        throw new CapabilityFailure(
          'dry_run_unsupported',
          `"${name}" has no dry run: nothing was done. Call it without dryRun to run it.`,
          { capability: name },
        );
      const dryRun = envelope.dryRun === true;
      const confirmationId =
        typeof envelope.confirmationId === 'string' ? envelope.confirmationId : undefined;
      const idempotencyKey =
        invokeOptions.idempotencyKey ??
        (typeof envelope.idempotencyKey === 'string' ? envelope.idempotencyKey : undefined);

      // 2 · Rate limit commands only, each caller by its full name. A read-only poll is the caller doing the
      //     right thing; a write loop is the thing a prompt cannot stop.
      if (capability.kind === 'command') limiter.check(principalName, principal);

      // 3 · Idempotency. A retry returns the ORIGINAL result, flagged, so the
      //     caller learns "it already happened" rather than having to tell
      //     "already done" apart from "failed".
      if (idempotencyKey && capability.supportsIdempotencyKey && !dryRun) {
        const recalled = idempotency.recall(name, idempotencyKey);
        if (recalled.hit) {
          record(true, { replayed: true, dryRun });
          return { ok: true, data: recalled.result, replayed: true };
        }
      }

      const handler: Handler | undefined = handlers[name];
      if (!handler)
        return {
          ok: false,
          error: {
            code: 'internal',
            message: `"${name}" is published but has no implementation`,
          },
        };

      if (parsed && !parsed.success)
        fail('invalid_input', 'the input does not match this capability’s schema', {
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        });

      const context: HandlerContext = {
        lifecycle: options.lifecycle,
        ...(options.describe ? { describe: options.describe } : {}),
        stage,
        activity,
        principalName,
        repository: options.repository,
        active,
        openContext,
        confirmations,
        principal,
        capability,
        dryRun,
        confirmationId,
        sent: input,
        recordPrior: (value) => {
          prior = value;
        },
      };

      const data = await handler(parsed ? parsed.data : input, context);

      // The talent moving is what "busy" means (src/core/stage.ts). Only the
      // window's own position write counts — an agent cannot make the app
      // look busy, or idle.
      if (name === 'remember_layout' && principal === 'ui' && !dryRun)
        activity.observe((input as { position?: Parameters<TalentActivity['observe']>[0] })?.position);

      if (idempotencyKey && capability.supportsIdempotencyKey && !dryRun)
        idempotency.remember(name, idempotencyKey, data);

      record(true, { dryRun });

      // Announce only a real change to the DATA. A query, a dry run and a
      // refused call all leave the store exactly as it was, and waking every
      // client for those would train them to ignore the event. Nor does a
      // command that records only the human's own working state — see
      // `announces` in the catalog.
      if (capability.kind === 'command' && capability.announces && !dryRun && didApply(data)) {
        const event: ChangeEvent = {
          capability: name,
          principal,
          by: principalName,
          at: clock(),
        };
        for (const listener of listeners) {
          try {
            listener(event);
          } catch {
            // A broken listener must not fail the caller's write.
          }
        }
      }

      return { ok: true, data };
    } catch (error) {
      if (error instanceof CapabilityFailure) {
        record(false, { errorCode: error.code });
        const failure = error.toError();
        // The suite's name for it, on every door. An unknown verb is its own
        // name — `not-found` would read as "that set does not exist".
        failure.failureMode = capability ? failureModeOf(failure) : 'unknown-capability';
        return { ok: false, error: failure };
      }
      record(false, { errorCode: 'internal' });
      return {
        ok: false,
        error: {
          code: 'internal',
          failureMode: 'internal',
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  return {
    invoke,
    observe: (name, input, invokeOptions, serve) =>
      timed(name, input, invokeOptions, async () => serve(), (answer) =>
        answer === undefined ? { ok: false, error: 'unavailable' } : { ok: true },
      ),
    refused: (name, input, invokeOptions) =>
      void observer.refused(eventName(name), input, decidedName(invokeOptions), invokeOptions.ids),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    active,
    openContext,
    audit,
    repository: options.repository,
  };
}

/**
 * Who is calling: fli-core's one rule (`decidePrincipal`). The window is proof of a person; nothing over HTTP is.
 * `ok` also holds Teletubby's own rule that the name fits the surface: a person over `ui`, anything else over `agent`.
 */
function decide({ principal, as }: InvokeOptions): { ok: boolean; name: string } {
  const decision = decidePrincipal({
    ...(as === undefined ? {} : { headers: { [PRINCIPAL_HEADER]: as } }),
    proof: { kind: principal === 'ui' ? 'own-window' : 'none' },
  });
  // A refused claim keeps the caller's own words, for the refusal and the audit to name.
  if (!decision.ok) return { ok: false, name: as ?? ANONYMOUS_PRINCIPAL };
  const human = principalKind(decision.principal) === 'human';
  return { ok: human === (principal === 'ui'), name: decision.principal };
}

/** The name the audit, change events, rate limit and usage counts carry. */
function callerName(options: InvokeOptions): string {
  const unnamed = options.principal === 'agent' && options.as === undefined;
  return unnamed ? UNNAMED_HTTP_AGENT : decide(options).name;
}

/** The name the door decided, for the history: a claim it refuses is recorded as anonymous. */
function decidedName(options: InvokeOptions): string {
  const { ok, name } = decide(options);
  return ok ? name : ANONYMOUS_PRINCIPAL; // unnamed over HTTP is already anonymous to fli-core
}

/**
 * A command returns `{ applied: false, ... }` when it previewed instead of
 * acting. Anything else that reached the end of a handler changed something.
 */
function didApply(data: unknown): boolean {
  return !(data && typeof data === 'object' && (data as { applied?: unknown }).applied === false);
}

export { MemoryRepository, FileRepository, seed, EMPTY_DOCUMENT } from './repository.js';
export type { Repository, RepositoryDocument } from './repository.js';
export { scoreAgainst, measure } from './cadence.js';
export type { CadenceScore, CadenceRule, CadenceMeasurements } from './cadence.js';
export { ActiveContextHolder, ACTIVE_CONTEXT_TTL_MS } from './active-context.js';
export type { ActiveContext } from './active-context.js';
export { OpenContextHolder, resolveOpenArgs, projectDirOf } from './open-context.js';
export type { OpenContext, OpenRefusal, OpenRefusalCode, OpenResolution, ContextReport } from './open-context.js';
export { readProjectSets, writeProjectSets, projectFilePath, PROJECT_FILE_NAME } from './project-store.js';
export { CONFIRMATION_TTL_MS } from './safety.js';
export type { AuditEntry } from './safety.js';
