/**
 * THE WINDOW'S DOOR — what `control:invoke` does, apart from Electron so a test can walk through it.
 */

import type { Core } from '../core/index.js';
import type { InvokePayload } from '@shared/ipc';
import type { InvokeResult } from '@shared/capabilities';

/**
 * The renderer's way onto the capability core — the same core the agent reaches over HTTP, with the `ui` principal
 * instead of `agent`.
 *
 * The principal is hard-coded here and is NOT read from the payload. A renderer that could name its own principal
 * could name itself anything.
 */
export async function callFromWindow(
  core: Core | null,
  payload: InvokePayload | undefined,
): Promise<InvokeResult> {
  if (!core)
    return {
      ok: false,
      error: { code: 'unavailable', message: 'the capability core is not ready yet' },
    };
  if (!payload || typeof payload.capability !== 'string')
    return {
      ok: false,
      error: { code: 'invalid_input', message: '"capability" must be a string' },
    };
  return core.invoke(payload.capability, payload.input ?? {}, {
    principal: 'ui',
    idempotencyKey: payload.idempotencyKey,
  });
}
