---
status: moved verbatim from CLAUDE.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: running it: launch, detach, live-instrument rule, the skill

Moved out of the always-on CLAUDE.md, text unchanged. Index: [../../CLAUDE.md](../../CLAUDE.md).

## Running it

```bash
npm install        # npm ONLY — packageManager is pinned; pnpm blocks Electron's postinstall
npm run app        # start DETACHED — renderer on 7110, control API on 7111 (registered slots)
npm run app:status # is it up? (health, not a guess)
npm run app:stop
npm test           # 382 tests
npm run typecheck
```

⚠️ **An agent must never launch this with `npm run dev`.** That binds the Electron
process to the session's process group, so quitting Claude Code prompts *"move to
background"* and the prompter's lifetime is tied to a terminal David is closing.
`npm run app` runs the same `npm run dev` under overmind, which supervises it in a
tmux server that reparents to **launchd** — nothing in the launching session can take
it down, and `npm run app:stop` is the only thing that does. `npm run dev` by hand in
a terminal you intend to keep open is still fine.

⚠️ **`overmind echo` hangs a session** — it follows the stream with no bound, and this
machine has no `timeout`. The Procfile tees to `.logs/app.log` so a snapshot is
possible: `bash scripts/app.sh tail`.

⚠️ **During a recording block the prompter is a LIVE INSTRUMENT — no visual or
behavioural renderer change reaches it unannounced.** Either stage the change behind a
take boundary (wait for "between takes") or tell David in one line before it lands.
HMR is the hazard precisely because it is frictionless: "no restart needed" is a
benefit at a desk and a liability on camera — the absence of ceremony is what lets the
instrument repaint in front of a performer with nobody deciding it should. This
happened (2026-08-31, 08:32: the source-chip recolour landed mid-shoot, unannounced;
takes survived, the rule exists so that stays luck, not process). It is NOT "stop
shipping during a shoot" — four mid-shoot fixes that morning were right, one recovered
a lost hour. Keep the speed; add the line. Tests, types, docs and anything that cannot
reach the window are exempt.

⚠️ **`pgrep -f "electron-vite dev"` is ambiguous on this machine** — flicut runs the
identical command line and answered first the one time it mattered. Scope it to
`$PWD/node_modules/.bin/`.

Full detail — what does and does not prove the app is up, the detachment tree, and
driving the control API — lives in the **`teletubby` skill**
(`~/dev/ad/appydave-plugins/flivideo/skills/teletubby/SKILL.md`, invoked as
`/flivideo:teletubby`). A `~/.claude/skills/teletubby/` copy does NOT exist and this
file used to point there — anyone following that pointer found an empty directory and
concluded the skill was missing, when only the pointer was wrong (caught 2026-09-10,
during the move to `~/dev/ad/flivideo/teletubby`).

⚠️ **That skill is the single owner of launching this app, and it lives OUTSIDE the
repo on purpose** — beside `flihub` and `flideck`, which are the same thing for their
apps (FliHub already runs under overmind for the same reason). Do not add a repo-local
`.claude/skills/teletubby/`; two skills answering "start teletubby" is the failure
state, and that duplicate existed briefly in `9fd3a25`.

⚠️ **An eve agent is ALSO called teletubby** (`~/dev/agents/teletubby` — *"an agent for
column 2"*, untested, Arcana memory parked). It is owned by `fleet:manage-agents`, not
by this repo. Starting the app and starting that agent are different acts.
