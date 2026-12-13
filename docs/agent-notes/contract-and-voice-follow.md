---
status: moved verbatim from CLAUDE.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: open contract, scripts on demand, story variants, voice-follow

Moved out of the always-on CLAUDE.md, text unchanged. Index: [../../CLAUDE.md](../../CLAUDE.md).

### The open contract — brand and project (W6, 2026-09-16)

Teletubby now accepts the same `{ brand, project }` context every FliVideo app is meant to
(`flivideo/flistudio/docs/open-contract.md` §3, §3.1 RULED). Both doors set the SAME
session-scoped context, never a sticky setting — restarting the app loses it, on purpose (C2):

- **Door 2 — launch args.** `scripts/app.sh start --brand <key> --project <folder>` exports
  `FLIVIDEO_BRAND` / `FLIVIDEO_PROJECT`; main parses them with `@flivideo/core`'s `parseOpenArgs`
  and resolves at startup. `--brand`/`--project` only take effect on a FRESH start — an already
  running app ignores them (use door 3 instead).
- **Door 3 — control API / CLI, no restart (C4).** `context_select { brand, project }` and
  `context_get` are ordinary capabilities, reachable exactly like any other verb:
  `teletubby call context_select --input '{"brand":"appydave","project":"d02-cutty-audio-cleanup"}'`.
  Both doors call the SAME resolver (`src/core/open-context.ts`), so drift between them is a
  test bug, not a design one (👤 David's own framing, open-contract §3.1).
- **A refusal never moves the context, and it FAILS on the wire.** `context_select` on a bad
  brand/ambiguous project leaves whatever was open alone, records the refusal (`context_get`
  shows it) and returns the same statuses FliHub W3 does, with `details: { context, refused }`:
  `missing` 400 · `unknown-brand`/`project-not-found` 404 · `project-ambiguous` 409 ·
  `no-brand-root`/`registry-unreadable` 503. The CLI exits non-zero. `list_sets` falls back to
  today's unfiltered list and says `filter.missing` when nothing was ever set. An invalid
  `~/.fli/machine.json` refuses `no-brand-root` rather than silently dropping its `brandRoots`.
- **An identical re-select is a no-op** (`applied: false`, no change event), and the window's
  change listener never swaps the set on stage for another. A set that disappears from the
  list stays on stage and the setup panel says so.

⚠️ **Teletubby is LOOSER than `@flivideo/core`'s own `resolveOpenContext`.** That helper
requires a valid `fli.studio.json` (FliStudio's identity file — not yet written into any real
project as of this ruling: `a01-kybernesis-12-videos`, `d02-cutty-audio-cleanup` and
`d03-cutty-presenter-tracking` all lack one) and refuses a bare folder as `not-a-project`.
Teletubby's sets have linked to a FliHub folder **name** since before identity files existed
(`ScriptSet.project`, unchanged by this work), so a folder fli-core calls `not-a-project` is
accepted here as `membership: 'folder'` instead of refused — deliberately, not an oversight.
The refusal codes actually surfaced (`src/core/open-context.ts`), mapped onto fli-core's own
result kinds:

| Code (this app) | `@flivideo/core` source |
|---|---|
| `missing` | `parseOpenArgs`'s `missing[]` — brand and/or project absent |
| `unknown-brand` | `readBrands` had no matching key |
| `no-brand-root` | `resolveBrandRoot` returned `null`, or the listing was `unscanned` |
| `registry-unreadable` | `readBrands` returned `null` or `{kind:'invalid'}` |
| `project-not-found` | no folder matched, by name or by code, in members **or** other folders |
| `project-ambiguous` | 2+ folders share a code (R31, extended over plain folders — the W3 review's shared ruling) |

`video-invalid` / `video-not-found` never appear — Teletubby has no video concept.
`not-a-project` never appears either, for the reason above: it becomes a success.

**`fli.tubby.json`** — the project's own copy of its script sets, written via
`@flivideo/core`'s `appFileName({ app: 'tubby' })`. The relationship: the app store
(`userData/teletubby.json`) is the index and the home of everything that is not a project's
(talents, rigs, the workspace — never written here); a project's `fli.tubby.json` is the
source of truth for that project's own sets.

⚠️ **A set enters `fli.tubby.json` ONLY through `set_export_to_project` — nothing moves on an
edit.** Writes route by id (`projectAwareUpdate` in `src/core/handlers.ts`): a set whose id is
already in the open project's file is written back there; every other set, attached or not,
stays in the app store exactly as the handler left it. The build first routed by `project`,
and the first write to *anything* with a context open moved every attached set out of the
store and dropped the store copies (W6 review F1). The one explicit move is
`set_export_to_project { setId }`: it requires the open context to match the
set's project, writes the project file immediately (no edit required), and marks the app-store
copy `exportedTo: <folder>` + `exportedBrand: <key>` rather than deleting it. With the
matching context open, every read merges the project file's copy over the store's, by id,
so the store copy is not shown. **With no context (or another project), the store copy IS
listed — read-only, labelled `livesIn: <folder>/fli.tubby.json`** — never hidden, because it
is the only copy that launch can see; the talent can still prompt from it. Every write to it
refuses `conflict` (409), dry runs included, because an edit there would be shadowed the
moment the project opens (W6 review F4, Swagger's ruling). A second export also refuses
`conflict`: it would revert the live project copy (F3).

⚠️ **No automatic migration, ever.** The three real sets are still exactly where they were,
and opening a context moves nothing: only an explicit `set_export_to_project` puts a set in
a project file. The export lines for each — **with their brand keys**, which `ScriptSet`
did not record before the fix round — are in
[docs/briefs/overnight-W6-teletubby-open-contract.md § Report](docs/briefs/overnight-W6-teletubby-open-contract.md#report),
marked *do not run until F1–F4 are gated*.

---

### Scripts on demand — tied to the project, not to one script (B585, 2026-09-23)

A project holds **many small named scripts** — an intro, a title, a CTA — each optionally tagged
with the D15 video it is for (`video: <videos/ folder name>`, a tag, never an identity). They
arrive through **`write_script`** (plain text in; the caller's words verbatim, paragraphs split on
blank lines; triggers only if the caller authored them; optional `chapters: [{ name, paragraph }]`
become column-1 headings, each from its 1-based start paragraph to the next, paragraph numbers
staying global) and land in the OPEN project's
`fli.tubby.json`, in the one set `<project>-scripts` (`onDemand: true`), newest first; a re-used
id is replaced in place. The setup panel lists them **by name** with the video tag.

```bash
teletubby call context_select --input '{"brand":"appydave","project":"d01-flivideo-tour"}'
teletubby call write_script --input '{"name":"Intro","text":"First paragraph.\n\nSecond.","video":"flivideo-tour"}'
```

⚠️ **Opening a project only ever opens ITS OWN sets** — the remembered set included — and the
panel's PROJECT row lists only that project's sets: the "all sets" chip is gone (2026-10-30).
Nothing from another project loads by itself (ADR-003, ADR-004). **A cold start with no context
opens the empty shell**, never the remembered set; with no project open the panel lists every set,
because there is nothing to scope to. Landing the right set is FliStudio's door, via `stage_select`.

⚠️ Teletubby still never writes the words or the triggers. The chat that writes them is L19, later.
Full ruling: [docs/kdd/decisions/adr-004-…](docs/kdd/decisions/adr-004-scripts-on-demand-one-project-file-many-named-scripts.md).

### Story variants — chips on the strip, words updated in place (2026-11-08)

Story Pilot publishes a **variant** (one regeneration with a given profile: id, free-text label) at a **version** (a
word-level edit) through `write_script`'s optional `variant` block. Full spec: flivideo
`docs/specs/story-variants-and-versions.md`.

- A variant is a transcript of `kind: 'variant'`, one per chip on the strip. The transcript id is the variant id.
- **Teletubby holds current words only.** The version number is read-only metadata; history lives in Story Pilot.
- Same id replaces that variant; new id appends; a lower version is refused `conflict`; identical content is a no-op with
  no event. A plain `write_script` on a script with variants is refused, because it would delete them.
- A new version keeps the talent on the same **words** (`src/core/reanchor.ts`): paragraph ids are positions and re-minted
  on every write. No cue, no glide, no highlight.
- ⚠️ **Staging where the talent already is must do nothing**, checked in the core and again in the window from its own
  state: the core's view of the position is debounced. `selectScript` is a move and resets to the top.
- A variant switch is silent and remembers its place for the session; topic ids mean nothing across regenerations.

### Voice-follow v2 — rolling-window matcher (13 Dec 2026)

The matcher is `src/core/voice-match.ts` (5 s window, current + 2 display lines then whole lines, 75/85/75 cut-offs, one match moves,
lands after the span, never backwards); the old `createFollower` survives only as the replay's "old" side. Glide 600 ms/line (≤ 900),
`src/core/glide.ts`. Read-only door: `voice_status`, `voice_position` (no start/stop/jump, ever). Design + known weakness:
**[docs/voice-follow-v2-matcher.md](docs/voice-follow-v2-matcher.md)**. The rest of this section describes the highlight, which is unchanged.

### Voice-follow — word highlight, Apple primary (parity round, 2026-11-04)

With Voice on (`V`, off by default) the paragraph zone shows **where in the paragraph** the talent is: said words fade,
the one next word gets a quiet underline, `[cues]` are italic and dim. States snap (no colour animation); only the
in-beat scroll eases, once per line, forward only unless a press re-anchored. The word state is pure
(`src/core/voice-highlight.ts`), driven by the driver's `{ paragraphId, wordInParagraph }`, and it tints only when that
paragraph is the one on screen. Voice off renders exactly as before. **Apple (TeletubbySpeech.app) is the primary
engine, Groq the throttled fallback**; a press re-anchors by trimming the helper's text, never by relaunching it.
Checklist and reasons: [docs/voice-follow-parity-2026-11-04.md](docs/voice-follow-parity-2026-11-04.md).
