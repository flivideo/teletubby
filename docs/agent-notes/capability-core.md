---
status: moved verbatim from CLAUDE.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: the capability core: one API, N clients

Moved out of the always-on CLAUDE.md, text unchanged. Index: [../../CLAUDE.md](../../CLAUDE.md).

## The capability core — read this before adding any feature

**One API, N clients, none privileged.** Every verb lives in `src/shared/capabilities.ts` and
is implemented once in `src/core/`. The renderer reaches it over IPC with the `ui` principal;
an agent reaches it over loopback HTTP with the `agent` principal. Adapters hold **no**
business logic.

```
  renderer ── control:invoke ──┐
  agent    ── POST /api/invoke ┼──►  core.invoke  ──►  [GATE]  ──►  handler  ──►  repository
  CLI      ── bin/teletubby ───┘
```

**The rule that keeps it true:** a capability reachable from the UI and not headlessly **is a
regression**, and both land in the same PR. "I'll do the API later" is not a reason. A
capability that lives in the renderer is not externally reachable no matter what the catalog
says — that is how Open Design shipped an export verb that can never succeed.

**Before exposing anything new**, both gates in `docs/spec.md` apply, and
`test/capability-surface.test.ts` **pins the published set**. If it fails, do not edit the list
to make it pass — decide deliberately that the verb belongs on the surface it claims.

Four verbs are **UI-only, permanently**: `approve_pending`, `list_pending`,
`set_active_context` and `remember_layout`. The mechanism that satisfies a control must never
be reachable through the surface that control constrains, and neither the talent's selection
nor the arrangement they open on is the agent's to forge.

Destructive verbs are **preview → confirm → execute**. A `dryRun`, or a call with no approval,
returns a preview and a `pendingId`; a human approves it in the UI; only then does the verb
act, and only for the exact input that was approved.

```bash
teletubby health           # is the app up? (no token needed)
teletubby capabilities     # every verb, with its contract — GENERATED from the catalog
teletubby call list_rigs   # saved arrangements + the workspace
teletubby call get_set --input '{"setId":"kybernesis-phase-1","full":true}'
```

⚠️ **Input ALWAYS goes in `--input`.** A bare positional JSON used to be parsed as a
second positional and silently dropped, and the call then returned
`not_found: no set specified` — which reads like *that set does not exist*, so you go
hunting for missing data instead of your own vanished argument. The CLI now **refuses**
a stray positional and names the right form. Absence and failure must never look alike.

⚠️ **`capabilities` is the authority; this file is not.** It is generated from
`src/shared/capabilities.ts` — the same catalog the gate enforces and
`test/capability-surface.test.ts` pins — so it cannot drift from the app. Prose here
can, and just did.

**`capabilities` publishes per-verb INPUT shapes** (2026-09-02). Every verb carries
`input` — field name, type, required/optional, and a `.describe()` note where a field is
constrained — derived at answer time from `src/core/input-shapes.ts`, which holds THE
zod schema the seam (`core.invoke`) parses every call with, before the handler. One schema, two
jobs: the object that refuses a bad call is the object that documents the call, so the
published surface cannot drift from the validator. A verb that takes nothing publishes
`input: []`, never a missing key — absence is impossible. Pinned in
`test/input-shapes.test.ts`. When adding a verb, its schema goes in `input-shapes.ts`,
not inline — an inline schema is invisible to `describe_capabilities`.

The app must be running — the surface lives in its process. Port and token come from
`~/Library/Application Support/teletubby/control.json`, written per launch.
