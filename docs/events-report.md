# Events: every Teletubby call is recorded (29 Nov 2026, branch `events`)

**What changed**
- `@flivideo/core` 0.41.0 → 0.48.0. The only break: `api/openrpc.json` was stale (regenerated).
- `core.invoke` records each call first (`src/core/index.ts`); owner `teletubby`, caller's full name, trace and original caller from `x-fli-trace` / `x-fli-on-behalf-of`.
- Refusals before the seam are recorded: bad token (named agent/CLI and a verb only, no inputs), JSON-RPC bad envelope, positional params, snake name as method. `GET /api/describe` records `system.describe`, except from another site's page (`sec-fetch-site`). Which JSON-RPC requests were refused is asked of core, not copied.
- An unnamed caller and a refused name (a `human:` claim over HTTP, or a malformed one) are both recorded as `agent:anonymous`; the local usage counts keep `agent:http`. The startup context call is `agent:teletubby-launch`.
- Audit entries and change events carry the full name (`by`). The app announces to Tool Trail when its door is up, and flushes events on quit (≤ 500 ms).
- Recorded inputs: `brand`, `project`, `video` only (6 fields on 4 verbs), and each only in its id shape (`LOG_SAFE_SHAPE`).

**Verbs covered:** 39 of 39 (core's test kit, refused and accepted: 78 events).
**Doors proven:** JSON-RPC, `/api/invoke`, `/api/capabilities`, `/api/describe`, CLI, the window's bridge.
**Tests:** 635 pass, 11 skipped, 1 fails (24 new, 6 of them from the review fixes). Typecheck, build, `api:check`, schema mirror green. No lint script exists.
- The failure is older than this branch: `ct0108-tester` compares `create-console.ts` with the AppyTron template on this Mac, which has drifted (AGENT-NOTES). Neither file was touched.

**Limits**
- Not recorded, by core's design: unknown verb names. Also not verbs: `/api/health`, spec and page routes, voice, press-log and app-info IPC.
- A bad token with no name, or a `human:` name, is not recorded.
- Set, script, transcript, rig and talent ids are not recorded: a script id is the slug of its title. Widen in `LOG_SAFE_IDS` (`src/core/agent-layer.ts`).
- The rate limit stays one bucket per surface, not per name: per name, an agent could rename itself past the limit. The plan asked for per name.
- Teletubby calls no other Fli app, so it sends no forwarding headers. Events are lost if the service stays away past the queue or the app quits first.
- Not run in the real app (no live launch), and no event seen in a real service or Tool Trail.

**See events live:** run this build with FliTools' event service up, make a call (`teletubby call list_sets --as agent:me`), then open Tool Trail, or `curl 'http://127.0.0.1:7162/events?after=0'`. `FLI_EVENTS_URL` redirects or (`off`) silences.
