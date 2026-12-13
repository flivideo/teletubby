---
status: moved verbatim from CLAUDE.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: gotchas

Moved out of the always-on CLAUDE.md, text unchanged. Index: [../../CLAUDE.md](../../CLAUDE.md).

## Gotchas

- **A Zustand selector that builds an array blanks the window.** `useProm(zoneOrder)` re-renders
  forever because the array is a new reference each call — and the build, the typecheck and all
  151 tests stay green while the window paints nothing. Any selector containing `[...]`, `.map`,
  `.filter` or `?? []` needs `useShallow`. See `docs/kdd/learnings/`.
- **Look at the window before claiming a UI change works.** Nothing in the automated checks
  catches a renderer that failed to mount.

- **`.agents/skills/recipe/` is NOT stray — do not untrack it.** It is the Codex-facing
  mirror of `.claude/skills/recipe/`, the AppyTron scaffold's recipe skill, and the two
  differ by exactly one word on one line ("Codex reads" vs "Claude reads"). It looks like
  debris because it entered in a rigs commit via `git add -A`, and because there is no
  installed plugin by that name to compare against. It is byte-identical to samantha's
  copy, and `captains-log` tracks 25 files under `.agents/` on the same convention. One
  session has already proposed deleting it on a name collision alone.

- **`AGENTS.md` is a POINTER to this file, not a copy.** It was a copy, and by 2026-08-26
  it was six days and 241 lines behind — briefing Codex on a toolbar that no longer
  existed. Do not re-expand it. If the brief is wrong, fix it here.

- **The window has no native title bar.** `titleBarStyle: 'hiddenInset'` means the page must
  supply the drag region — `.tt-drag` on the title strip in `App.tsx`. Without it the window
  cannot be moved at all. (Fixed upstream in the AppyTron template too.)
- **Preload is `.mjs`, not `.js`** — electron-vite emits `out/preload/index.mjs`.
- **Renderer dev server is pinned to 7110** (`strictPort`), not Vite's default 5173.
