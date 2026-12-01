# Door standard (fli-core v0.51.0) on Teletubby, 1 Dec 2026

Branch `door-standard`. Not merged. The running Teletubby was not touched; nothing was tried in the app itself.

| # | Done | What a caller sees |
|---|---|---|
| 1 | Pin v0.49.0 → v0.51.0 | — |
| 2 | Input parsed once, in `core.invoke`; the ★ fence reads the parsed input | Same refusals, same order. Approvals still bound to the input as sent |
| 3 | Rate limit per full caller name (size still by surface: window 600, HTTP 120 a minute) | One busy agent no longer blocks another |
| 4 | Wrong token answered by `doorRefusal`, 401 | JSON-RPC shape, `data.failureMode: unauthorized`; `ok: false` and `error.code: permission_denied` kept (a string code ends in core v0.60.0) |
| 5 | Snake names declared `x-aliases`; both names work on both doors | New: `list_sets` over `/api/rpc`, `set.list` over `/api/invoke` |
| 6 | `.githooks/pre-push` (`api:check`; no `skill:check`, there is no served skill); `rpc.discover` | 40 verbs |
| 7 | Allow / refuse decided by `decidePrincipal` | Same outcomes. Only difference: a name over 200 characters is now refused |
| 8 | `dryRun` (anything but `false`) on a verb with no dry run: `dry-run-unsupported`, 400, code -32009 | Covers the 3 person-only commands **and every read** |

**Checks:** typecheck ok · `api:check` ok · hook refuses a stale manifest (rc 1), passes a current one (rc 0) · full suite 676 passed, 11 skipped, **1 failed**: `ct0108-tester` (template comparison, fails on main too). `test/door-standard.test.ts` run against main's code: 16 fail, 11 pass (the unchanged outcomes). `rpc.discover` added to the pinned surface list on purpose (read-only; same document as the tokenless manifest).

**Judgement calls to check**
- Per-name rate limit: an agent that changes its name gets a fresh 120. The old shared cap was the harder stop.
- An unnamed HTTP caller is still `agent:http` in audit and usage counts (history says `agent:anonymous`), against core's "delete the default": the brief asked for unchanged outcomes.
- `npm install` (`fli-skill hooks`) sets `extensions.worktreeConfig=true` in the repo's shared git config; the hook path is set per checkout, so each checkout needs one install.
- Not done (not asked): bare result shape (D2), `x-call-options` (D4), app version in the manifest.

**Update in rollout (not edited)**
- FliStudio `server/src/chat/catalogue/teletubby.json`: re-copy (`rpc.discover` needs a place in the chat's door; aliases, `dry-run-unsupported`). Its calls (`/api/invoke` snake, `/api/rpc` dotted) work unchanged; I found no FliStudio code adding `dryRun` to a Teletubby call (grep of `server/src` chat and launch).
- `appydave-plugins/flivideo/skills/teletubby/SKILL.md`: say a read or person-only verb refuses `dryRun`.
