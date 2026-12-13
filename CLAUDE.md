# Teletubby

## North Star

> **Put the words in front of the talent in a shape they can talk to rather than read from —
> and learn from every fumbled take so the next one comes out better.**

Interviewed and ratified by David, 2026-08-19. Full document — including who this is for,
whether it edits scripts, what Teletubby is NOT, and the test that settles feature arguments:
**[docs/north-star.md](docs/north-star.md)**.

The corollary that follows from it: three columns instead of one scrolling wall of text —
topic headings · trigger words · full transcript. **Column 2 is the product**, everything else
is context.

**The test, when a feature argument comes up:** *does it put more of the talent's attention on
the camera, and less on the screen?* If it adds something to read, or a control to learn, it
does not fit.

⚠️ **"Prompting" in this repo always means teleprompter craft — never LLM prompt engineering.**

What gets built — the zone model, the camera-position constraint, trigger styles:
**[docs/requirements.md](docs/requirements.md)**.

Background: [docs/concept.md](docs/concept.md) · origin brainstorm
[Captain's Log B421](docs/source/b421-2026-08-19-plaud.md).

Agent notes (pitfalls, conventions, tooling — loaded):
@docs/AGENT-NOTES.md

Human narrative (not loaded): [docs/SYSTEM.md](docs/SYSTEM.md) · data shapes:
[docs/schema-mirror.md](docs/schema-mirror.md).

---

_True at 275584b (13 Dec 2026). Everything cut from this file lives in `docs/agent-notes/`, text unchanged (index at the foot)._

---

## Running it (the rules that bite)

```bash
npm install        # npm ONLY (pinned; pnpm blocks Electron's postinstall)
npm run app        # start DETACHED: renderer 7110, control API 7111
npm run app:status # is it up? (health, not a guess)
npm run app:stop
npm test && npm run typecheck
```

- **Never launch with `npm run dev` from an agent** (ties Electron to the session). `npm run app` runs it under overmind.
- **`overmind echo` hangs a session**: use `bash scripts/app.sh tail`.
- **During a recording block the prompter is a LIVE INSTRUMENT**: no visible or behavioural renderer change lands
  unannounced. Stage it behind a take boundary or tell David in one line first. Tests, types and docs are exempt.
- `pgrep -f "electron-vite dev"` is ambiguous (flicut runs the same line): scope it to `$PWD/node_modules/.bin/`.
- The launch skill is `/flivideo:teletubby` (outside the repo on purpose; never add a repo-local copy).
- An eve agent is also called teletubby (`~/dev/agents/teletubby`): a different thing, owned by `fleet:manage-agents`.

## The capability core (read before adding any feature)

One API, N clients: every verb is in `src/shared/capabilities.ts`, implemented once in `src/core/`; the renderer
(`ui` principal) and agents (HTTP, `agent` principal) are equal. A capability reachable from the UI and not headlessly
is a regression: both land in the same PR. `test/capability-surface.test.ts` pins the published set: never edit the
list to make it pass. `approve_pending`, `list_pending`, `set_active_context`, `remember_layout` are UI-only forever.
Destructive verbs are preview → confirm → execute. Detail: [capability-core](docs/agent-notes/capability-core.md).

## Styling — AppyDave, light only

**This is a light-only brand.** `color-scheme: light` is pinned on `:root`, Tailwind's
`dark:` variant is disabled outright in `tailwind.config.js`, and there is no OS-theme
media query anywhere. Ghost-check before shipping:

```bash
grep -rc "prefers-color-scheme" src/   # every line must be :0
```

All colour lives as CSS custom properties in `src/renderer/src/index.css`; components
consume tokens via Tailwind names (`bg-canvas`, `text-ink`, `border-driven`). **No component
may contain a raw hex value.**

⚠️ **Tailwind cannot apply an opacity modifier to a `var(--x)` colour.** `bg-canvas/92`
compiles to *nothing* — the utility is silently dropped and the element renders with no
background at all. This already cost one round of invisible cue-card backdrop. If you need
a translucent surface, declare a real token for it (`--tt-veil`, `--tt-lane-alt`).

## Gotchas (headlines)

- A Zustand selector that builds an array (`[...]`, `.map`, `.filter`, `?? []`) needs `useShallow`, or the window
  paints nothing while build, types and tests stay green. **Look at the window before claiming a UI change works.**
- `.agents/skills/recipe/` is NOT stray: do not untrack it. `AGENTS.md` is a pointer to this file: do not re-expand it.
- Window has no native title bar (needs `.tt-drag`); preload is `.mjs`; renderer dev server is pinned to 7110.
- Every session that fixes a bug or reverses a decision captures it in `docs/kdd/` with `appydave:kadie`.
- Full text of each: [gotchas](docs/agent-notes/gotchas.md), [kdd-capture](docs/agent-notes/kdd-capture.md).

## Index of moved notes (text unchanged)

- [state-and-ui](docs/agent-notes/state-and-ui.md): current state, rigs, setup panel, top band, hot zone, live edits.
- [contract-and-voice-follow](docs/agent-notes/contract-and-voice-follow.md): open contract, scripts on demand, story
  variants, voice-follow v1 and v2.
- [capability-core](docs/agent-notes/capability-core.md), [running-it](docs/agent-notes/running-it.md) (full detail),
  [rules-and-prior-art](docs/agent-notes/rules-and-prior-art.md), [data-model](docs/agent-notes/data-model.md),
  [gotchas](docs/agent-notes/gotchas.md), [kdd-capture](docs/agent-notes/kdd-capture.md),
  [press-log](docs/agent-notes/press-log.md), [history](docs/agent-notes/history.md).
