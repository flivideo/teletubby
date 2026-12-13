/**
 * THE AGENT-DRIVABLE LAYER — fli-core v0.7.0, adopted over Teletubby's own
 * capability core (David's GO, 2026-09-23: FliStudio, then Teletubby, then
 * FliCut).
 *
 * This is a PROJECTION of the catalog in `src/shared/capabilities.ts`, never a
 * second catalog:
 *
 *   · names    — the suite names verbs `family.verb`; Teletubby published
 *                `list_sets`. Renaming would break the CLI, the skill, the
 *                renderer and every peer already calling `write_script`, so
 *                the snake name stays canonical on `/api/invoke` and the
 *                dotted name is the JSON-RPC method, the spec and the page.
 *                The map below is AUTHORED — a derived name would silently
 *                change when a verb is renamed.
 *   · inputs   — `INPUT` is THE schema. Since @appydave/core 0.2.0 it is
 *                zod 4, so zod's own `toJSONSchema` projects it — on the INPUT
 *                side, where a `.default()`ed field is optional — and fli-core's
 *                zod 4 rebuilds it (`fromJSONSchema`). The spec and the console
 *                describe the object that refuses. (This replaced a hand-written
 *                zod 3 converter, `zod3-json-schema.ts`.)
 *   · the ★    — a verb the catalog allows only the `ui` principal is
 *                `humanOnly: true` here. `authorize` runs in `core.invoke`,
 *                beneath every door, alongside the older principal gate.
 *   · refusals — Teletubby's snake error codes, named in the suite's kebab
 *                vocabulary with frozen numbers (`FAILURE_CODES`).
 *
 * Main-process only: it reaches fli-core, which reaches node:*.
 */

import {
  DISCOVER_CAPABILITIES,
  JSONRPC_CODES,
  LIFECYCLE_CAPABILITIES,
  SUITE_FAILURE_CODES,
  SUITE_REFUSAL_DETAILS,
  DescribeDocument,
  defineCapabilities,
  defineCapability,
  defineFailureCodes,
  toOpenRpc,
  type CapabilityContract,
  type OpenRpcDocument,
} from '@flivideo/core';
import { z as z4 } from './fli-zod.js';
import { CAPABILITIES, type CapabilityError, type CapabilityMeta, type ErrorCode } from '@shared/capabilities';
import { INPUT_BY_NAME } from './input-shapes.js';
import { PROJECT_NAME_MAX, PROJECT_NAME_PATTERN } from '@shared/domain';

/* ------------------------------------------------------------------ *
 * Names — snake (published) ↔ dotted (fli-core)
 * ------------------------------------------------------------------ */

/** Every published verb's fli-core name. A verb missing here fails at import (see below). */
export const DOTTED_NAME: Readonly<Record<string, string>> = {
  describe_capabilities: 'capabilities.describe',
  'rpc.discover': 'rpc.discover',
  get_active_context: 'context.active',
  set_active_context: 'context.set-active',
  context_get: 'context.get',
  context_select: 'context.select',
  list_sets: 'set.list',
  get_set: 'set.get',
  create_set: 'set.create',
  rename_set: 'set.rename',
  set_export_to_project: 'set.export-to-project',
  get_script: 'script.get',
  create_script: 'script.create',
  write_script: 'script.write',
  update_script: 'script.update',
  delete_script: 'script.delete',
  get_transcript: 'transcript.get',
  write_transcript: 'transcript.write',
  score_transcript: 'transcript.score',
  get_trigger_set: 'trigger-set.get',
  write_trigger_set: 'trigger-set.write',
  delete_trigger_set: 'trigger-set.delete',
  list_talents: 'talent.list',
  get_talent: 'talent.get',
  upsert_talent: 'talent.upsert',
  list_rigs: 'rig.list',
  save_rig: 'rig.save',
  rename_rig: 'rig.rename',
  delete_rig: 'rig.delete',
  remember_layout: 'rig.remember-layout',
  approve_pending: 'pending.approve',
  list_pending: 'pending.list',
  stage_select: 'stage.select',
  stage_get: 'stage.get',
  system_describe: 'system.describe',
  system_status: 'system.status',
  voice_selftest: 'voice.selftest',
  voice_status: 'voice.status',
  voice_position: 'voice.position',
  system_show: 'system.show',
  system_quit: 'system.quit',
  system_restart: 'system.restart',
};

export const SNAKE_NAME: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(DOTTED_NAME).map(([snake, dotted]) => [dotted, snake]),
);

/**
 * The published (snake) name a called name means: itself, or the family.verb name it is also known by. Anything else
 * comes back unchanged, for the seam to refuse.
 */
export const publishedName = (name: string): string =>
  Object.hasOwn(SNAKE_NAME, name) ? SNAKE_NAME[name]! : name;

for (const meta of CAPABILITIES) {
  if (!DOTTED_NAME[meta.name])
    throw new Error(`agent-layer: published verb "${meta.name}" has no family.verb name`);
}

/* ------------------------------------------------------------------ *
 * Refusals — the suite's names, frozen numbers
 * ------------------------------------------------------------------ */

/**
 * ASSIGNED ONCE, NEVER RENUMBERED. Append with the next free number in
 * -32002…-32099 (skipping the suite's). Pinned against the committed
 * `api/openrpc.json` in `test/agent-layer.test.ts`.
 */
export const FAILURE_CODES = defineFailureCodes({
  'invalid-input': JSONRPC_CODES.invalidParams,
  'unknown-capability': JSONRPC_CODES.methodNotFound,
  internal: JSONRPC_CODES.internalError,
  'not-found': -32002,
  'domain-invalid': -32003,
  conflict: -32004,
  'confirmation-required': -32005,
  'confirmation-invalid': -32006,
  'rate-limited': -32007,
  unavailable: -32008,
  'dry-run-unsupported': -32009,
});

const MODE_OF_CODE: Record<ErrorCode, string> = {
  not_found: 'not-found',
  invalid_input: 'invalid-input',
  domain_invalid: 'domain-invalid',
  conflict: 'conflict',
  permission_denied: 'forbidden',
  confirmation_required: 'confirmation-required',
  confirmation_invalid: 'confirmation-invalid',
  rate_limited: 'rate-limited',
  unavailable: 'unavailable',
  internal: 'internal',
  app_busy: 'app-busy',
  dry_run_unsupported: 'dry-run-unsupported',
};

/**
 * The suite name for a refusal. An open-contract refusal (`context_select`)
 * carries its own suite name in `details.refused.code` — that name wins, so a
 * caller reads `unknown-brand`, not the generic `not-found` it maps to on
 * `/api/invoke`.
 */
export function failureModeOf(error: CapabilityError): string {
  const refused = (error.details as { refused?: { code?: unknown } } | undefined)?.refused?.code;
  if (typeof refused === 'string' && refused in SUITE_FAILURE_CODES) return refused;
  return MODE_OF_CODE[error.code] ?? 'internal';
}

/* ------------------------------------------------------------------ *
 * Contracts
 * ------------------------------------------------------------------ */

/**
 * An INPUT schema as JSON Schema, as a CALLER sees it. fli-core projects a
 * contract's schema on the output side, where a `.default()`ed field is
 * required; carrying INPUT as is would publish `trigger-set.write` `authoredBy`
 * as required, hiding that omitting it stamps the work as agent-authored.
 */
export const inputJsonSchema = (schema: z4.ZodType): Record<string, unknown> =>
  z4.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;

const kebab = (code: string): string => MODE_OF_CODE[code as ErrorCode] ?? code.replace(/_/g, '-');

/**
 * The inputs an event may record: ids only (David, 29 Nov 2026; history is kept forever). Set, script, transcript,
 * rig and talent ids are NOT here: a script id is the slug of its name, so it can carry a title.
 */
const LOG_SAFE_IDS = ['brand', 'project', 'video'] as const;
type LogSafeId = (typeof LOG_SAFE_IDS)[number];

/** A project folder name or its code (`d01`), and a D15 video folder name. */
const folderId = z4.string().regex(PROJECT_NAME_PATTERN).max(PROJECT_NAME_MAX);

/**
 * The shape a value must have to be RECORDED, one per safe id, so free text is never kept. Typed by id: marking a new
 * one does not compile without its shape. The gate is not narrowed — a refused or oddly named folder still gets the
 * same answer; only the event drops the value.
 */
const LOG_SAFE_SHAPE: Record<LogSafeId, z4.ZodType> = {
  brand: z4.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(PROJECT_NAME_MAX),
  project: folderId,
  video: folderId,
};

/** The contract, plus what this app adds to every one: its old name, and the refusal of a dry run it cannot do. */
const contractFor = (meta: CapabilityMeta): CapabilityContract => {
  const contract = bareContract(meta);
  return defineCapability({
    ...contract,
    ...(meta.name === DOTTED_NAME[meta.name] ? {} : { aliases: [meta.name] }),
    failureModes: meta.supportsDryRun
      ? contract.failureModes
      : [...contract.failureModes, 'dry-run-unsupported'],
  });
};

const bareContract = (meta: CapabilityMeta): CapabilityContract => {
  const shared = (
    { ...LIFECYCLE_CAPABILITIES, ...DISCOVER_CAPABILITIES } as Record<string, CapabilityContract>
  )[DOTTED_NAME[meta.name]!];
  if (shared) return shared;
  const humanOnly = !meta.principals.includes('agent');
  const schema = INPUT_BY_NAME[meta.name];
  const logSafe = LOG_SAFE_IDS.filter((id) => schema && Object.hasOwn(schema.shape, id));
  return defineCapability({
    ...(logSafe.length > 0 ? { logSafe } : {}),
    kind: meta.kind,
    description: meta.summary,
    input: schema
      ? (z4.fromJSONSchema(inputJsonSchema(schema) as never) as z4.ZodType)
      : z4.object({}),
    output: meta.name === 'system_describe' ? DescribeDocument : z4.unknown(),
    sideEffects: meta.sideEffects,
    idempotent: meta.idempotent,
    confirmationRequired: meta.confirmationRequired,
    failureModes: meta.failureModes.map(kebab),
    humanOnly,
    ...(humanOnly ? { principals: ['human'] as const } : {}),
  });
};

/** The set as fli-core contracts, keyed by `family.verb`. */
export const TELETUBBY_CAPABILITIES: Readonly<Record<string, CapabilityContract>> =
  defineCapabilities(
    Object.fromEntries(CAPABILITIES.map((meta) => [DOTTED_NAME[meta.name]!, contractFor(meta)])),
    { grandfathered: [] }, // every family.verb name is kebab; a new one that is not throws
  );

/** The contract for a published (snake) name. */
export const contractOf = (snake: string): CapabilityContract | undefined =>
  TELETUBBY_CAPABILITIES[DOTTED_NAME[snake] ?? ''];

/**
 * The same set as the event emitter reads it: each safe field must also have its id shape. Published nowhere — the
 * spec keeps describing what the gate accepts.
 */
export const TELETUBBY_EVENT_MANIFEST: Readonly<Record<string, CapabilityContract>> = Object.fromEntries(
  Object.entries(TELETUBBY_CAPABILITIES).map(([name, contract]) => {
    if (!contract.logSafe?.length) return [name, contract];
    const shapes = Object.fromEntries(
      (contract.logSafe as readonly LogSafeId[]).map((id) => [id, LOG_SAFE_SHAPE[id]]),
    );
    return [name, { ...contract, input: z4.object(shapes) }];
  }),
);

/* ------------------------------------------------------------------ *
 * Principals — who is calling, by name
 * ------------------------------------------------------------------ */

/** The suite's name for an app's screen (fli-core `principalFor('ui')`). Older records say `human:prompter`. */
export const UI_PRINCIPAL = 'human:ui';
/**
 * The gate's, audit's and usage counts' name for a caller over HTTP that did not name itself, as it has always been.
 * The history calls the same caller `agent:anonymous` (fli-core).
 */
export const UNNAMED_HTTP_AGENT = 'agent:http';

/* ------------------------------------------------------------------ *
 * The spec
 * ------------------------------------------------------------------ */

export const RPC_PATH = '/api/rpc';

export function teletubbyOpenRpc(version = 'api1'): OpenRpcDocument {
  return toOpenRpc({
    title: 'Teletubby capability API',
    version,
    description:
      'The teleprompter that shows and edits scripts. Every client — the prompter window, `bin/teletubby.mjs`, ' +
      '`POST /api/invoke` and `POST /api/rpc` — calls one seam, `core.invoke`, which answers these family.verb ' +
      'names and the older snake names (`x-aliases`). Port and bearer token: `~/Library/Application Support/teletubby/control.json`. ' +
      'Name yourself in `x-fli-principal: agent:<name>`.',
    servers: [
      {
        name: 'loopback',
        url: 'http://127.0.0.1:{port}/api/rpc',
        summary: 'Loopback only; the port and token are in the control file.',
        variables: { port: { default: '7111' } },
      },
    ],
    capabilities: TELETUBBY_CAPABILITIES as Record<string, CapabilityContract>,
    codes: FAILURE_CODES,
    refusalDetails: SUITE_REFUSAL_DETAILS,
    alwaysPossible: ['forbidden', 'invalid-input', 'unknown-capability', 'rate-limited', 'internal'],
    generatedBy: 'src/core/agent-layer.ts (npm run api:openrpc)',
  });
}
