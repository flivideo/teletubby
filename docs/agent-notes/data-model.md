---
status: moved verbatim from CLAUDE.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: the data, the domain model, the cadence gate

Moved out of the always-on CLAUDE.md, text unchanged. Index: [../../CLAUDE.md](../../CLAUDE.md).

## The data

**Two generated files, one authoring source.** Both come from `npm run build:data`; neither
may be hand-edited.

- `src/shared/script-set.ts` — **the domain model.** The Kybernesis set as `ScriptSet` +
  `TALENTS`. Shapes and rules live in `src/shared/domain.ts`; the arrangement vocabulary
  (recording zones, camera sides, text presets) lives in `src/shared/rig.ts`, because a
  vocabulary the main process has to enforce cannot be defined in the window.

⚠️ **`domain.ts` and `rig.ts` must stay dependency-free.** The renderer imports it, and `@appydave/core`
reaches `node:fs` through its config loader — which has no browser equivalent and breaks the
renderer bundle outright. The Zod schemas live in `src/shared/domain-schema.ts`, imported only
by the core in main. That is also where they belong: validation happens where writes happen.

Authoring lives in two places, both by hand:
`scripts/build-scripts-data.mjs` (per-paragraph headings, the one trigger set) and
`scripts/authored-domain.mjs` (major-topic groupings, the re-cadenced corpus, talents).

**Paragraphs are verbatim, always** — Tom's originals from
`src/shared/data/kybernesis-phase-1.source.json`, the re-cadenced versions quoted from
`~/dev/ad/brains/kybernesis/phase-1-scripts/v0N-rewrite.txt`. Retyping either is a provenance
bug.

### Three things the domain model gets right that the flat shape could not

1. **Two heading levels** — major and minor topic. Requirements §1 needs both; the zone model
   cannot be built without them.
2. **The map belongs to the trigger set, not the script.** Each of the three styles has its own
   step count over the same paragraphs, so each has its own map — and it binds to paragraph
   **ids**, never indices, because `write_transcript` is a published verb.
3. **Corpus is modelled.** Tom's originals and the re-cadenced rewrites are different corpora
   of the same script and both are loadable. Scripts 1–3 carry both today.

⚠️ **The generated set is the SEED, not the live copy.** The store lives at
`~/Library/Application Support/teletubby/teletubby.json` and seeding **never overwrites** — an
agent's trigger set written yesterday must survive today's rebuild.

⚠️ **The app never invents a trigger.** Styles A and C are deliberately absent from the shipped
data; they arrive through `write_trigger_set`. The one set that ships is honestly labelled
style **B** (compressed concept).

### The cadence gate

`src/core/cadence.ts` is a port of `~/dev/ad/brains/kybernesis/phase-1-scripts/score.py` —
eight deterministic threshold rules, no model, no listening, no FliHub. It scores the **script
before the take**; scoring a *take* needs a transcript and is blocked (requirements §8).

Thresholds live on `Talent` and are **never ported between talents** — David's envelope was
measured from his own corpus, and applying it to Alex makes the gate meaningless.
`test/cadence-gate.test.ts` pins per-document numbers straight from the Python; if one changes,
re-run the Python rather than editing the table.

Script 08's bullet set is the one specimen that survives from the original prompter,
quoted verbatim in the prior-art doc. Treat it as the reference point for the trigger-word
experiment, **not** as a settled rule — see `docs/open-questions.md` Q1, which is still the
blocking unknown for this whole product.
