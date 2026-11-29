# Events review: Teletubby (Opus, 29 Nov 2026, branch `events` @ cefb0ff)

**Verdict: MERGE.** There are no must-fix items. One should-fix (S1, privacy) is cheap, and it is best landed before the
first real event, because the history is kept forever.

**What I checked myself**
- Verbs: `api/openrpc.json` has **39**. Core's kit (`assertEveryVerbEmits`) proves **39/39** through the real seam,
  refused and accepted (78 events).
- Mutation: with the `observe(...)` line in `src/core/index.ts` commented out, **12 of the 18** events tests fail. The
  tests prove the hook. The file was restored and the tree is clean.
- Tests: 629 pass, 11 skipped, 1 fails. Typecheck, build, `api:check` and the schema mirror are green. There is no lint
  script.
- `ct0108-tester` fails before this branch too: `origin/main` (99aeae2) `create-console.ts` already differs from the
  AppyTron template, and the branch touches neither file.
- Core 0.48 itself: `called()` is synchronous and wrapped in try/catch, so it never throws. It only pushes onto a queue
  of 1,000. The publisher sends only to loopback (a remote `FLI_EVENTS_URL` is refused), and so does `announce`.
  `flushEvents` on quit is capped at 500 ms. A publish cannot slow or fail a call.

**Every way in**

| Way in | Recorded? |
|---|---|
| JSON-RPC `/api/rpc`, single and batch | yes, at `invoke`. Bad envelope, positional params and a snake name as method are recorded by `observeRpcRefusals` |
| REST `/api/invoke` | yes, at `invoke` (unknown names dropped by core, L2) |
| REST shortcuts `/api/capabilities`, `/api/describe` | yes (`invoke`; `observe` at control-server.ts:236) |
| CLI `bin/teletubby.mjs` | yes (HTTP into the above, proven by spawning the real CLI) |
| Window `control:invoke` | yes (`callFromWindow`, then `invoke`) |
| Console page / map page | yes (they post to `/api/rpc` as `agent:console`) |
| Startup `context_select` | yes, as `agent:teletubby-launch` |
| MCP | none exists in this app |
| Voice, press-log, app-info IPC | not verbs, so not recorded (no manifest name exists for them) |

**The builder's judgement calls**
- Recorded inputs = brand / project / video only: **right**. Set, script, rig and talent ids are slugs of titles or
  names, so leaving them out is the safe reading of "ids only".
- One rate limit per surface (not per name): **right**. A per-name limit lets an agent rename itself past it. It is not
  part of the events job; it belongs on the backlog as a plan deviation.
- Bad token: recorded only for a named `agent:`/`cli` caller and a real verb, with no inputs. **Fine**, and it matches
  the builder's brief, which overrides plan §1 ("a bad token is not published"). The recorded name is an unproven
  claim. That is acceptable, because a valid token lets a caller claim any agent name anyway.

**Must-fix:** none.

**Should-fix**
- S1 `src/core/input-shapes.ts:87-89`: `context_select.brand` and `.project` are `z.string().min(1)`. They are marked
  safe, so any one-line text up to 200 characters (a typo'd sentence, a pasted title) is kept forever, even when the call
  is refused. Fix: give both the kebab pattern (`PROJECT_NAME_PATTERN` / `projectName`, plus a brand-key regex), so the
  observer's own field check drops anything that is not an id.
- S2 `src/core/agent-layer.ts:215` vs `src/core/index.ts:370`: an unnamed caller is recorded as `agent:http`, but a
  refused claim is recorded as `agent:anonymous`. That gives Tool Trail two "nobody" names; plan D7 says `agent:anonymous`.
  Fix: record `agent:anonymous` in both cases (keep `agent:http` for the local usage counts if wanted).
- S3 `src/main/control-server.ts:153`: `observeRpcRefusals` repeats core's `answerOne` refusal rules by hand. If core
  0.49 adds one (for example `refuseNotifications`), a call is silently lost or counted twice. Fix: ask core for an
  `onRefused(method)` hook in `answerJsonRpc`, then delete the copy.

**Nits**
- N1 `control-server.ts:332`: in a mixed batch, refusals are published before the accepted calls. The `t` values are
  equal, but the order differs from the request order. Harmless for Tool Trail.
- N2 `control-server.ts:236`: `/api/describe` needs no token, so any page in a browser can add `system.describe` events
  (no-header GET). This is low risk, but it is the one unauthenticated writer into a forever history.
- N3 The report's "Not run in the real app" is honest: no event has yet been seen in a real event service or Tool Trail.
  The gate in plan §3.3 is still open.
