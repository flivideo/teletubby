---
generated: 2026-12-13
generator: system-context
audience: human
status: snapshot
commit: 56483fc
sources:
  - CLAUDE.md
  - README.md
  - package.json
  - api/openrpc.json
  - docs/north-star.md
  - docs/schema-mirror.md
  - docs/AGENT-NOTES.md
  - docs/live-speech-lane.md
  - docs/kdd/README.md
  - docs/kdd/decisions/adr-003-an-empty-project-opens-empty-not-on-the-remembered-set.md
  - docs/kdd/decisions/adr-004-scripts-on-demand-one-project-file-many-named-scripts.md
  - docs/kdd/decisions/adr-005-fli-core-agent-layer-as-a-projection-with-dotted-names.md
  - docs/kdd/decisions/adr-006-an-agent-may-choose-the-stage-only-while-the-talent-is-idle.md
  - src/shared/capabilities.ts
  - src/core/handlers.ts
  - src/core/project-store.ts
  - src/main/control-server.ts
regenerate: "Run /dev-team:system-context in the repo root; gate: scripts/check_context.py"
---

# Teletubby: System Context

Part of the FliVideo flow: ~/dev/ad/brains/flivideo/FLOW.md

Data shapes live in [schema-mirror.md](./schema-mirror.md) (generated from the code). Operating rules are in
[CLAUDE.md](../CLAUDE.md); traps are in [AGENT-NOTES.md](./AGENT-NOTES.md). This file is the why and how it fits.

## Purpose

An open-source teleprompter for the person on camera (the talent) to **glance at and talk to, not read from**. It
displays scripts; it never writes or edits them. Whatever writes the words (a person, an agent, or Story Pilot in
FliStudio) hands them in through its control door. The product is **column 2**, the trigger words.

## Core Abstractions

- **Set, script, transcript, topics and paragraphs, trigger sets.** A set is what is handed to the talent. A script
  has one or more transcripts (corpora: originals, re-cadenced rewrites, or `as-written`). A transcript is
  headings over verbatim paragraphs. Trigger sets (styles A, B, C) sit on top; stepping and the zones read the
  active one. Each trigger is bound to its paragraph by **id**, never by position.
- **The capability core.** One catalog of verbs, one implementation, reached by three peers: the window (principal
  `ui`, over IPC), an agent (loopback HTTP) and the CLI (a shortcut onto `fli teletubby`). The agent surface is the
  window's surface minus a few UI-only verbs. It is projected through fli-core's agent-drivable layer: `family.verb`
  names over JSON-RPC, the committed `api/openrpc.json` (42 methods, per
  `~/dev/ad/brains/video-as-code/flivideo-suite-rollup.md`), a served reference page and the person-only fence.
- **The open context** (`{ brand, project }`): set at launch or by `context.select`, resolved through
  `@flivideo/core`. It decides which project's `fli.tubby.json` is merged into reads and which sets may open.
- **Two stores.** The app store holds talents, rigs, the workspace and sets not yet exported. A project's
  `fli.tubby.json` holds that project's sets, including on-demand scripts. Reads merge the project file over the
  store by set id.
- **Rig and workspace**: a saved layout only (zones shown, driven zone, camera edge, text preset), never the script,
  corpus or style.
- **Voice-follow**: optional, off by default. Spoken words fade and the next word is underlined; on-device speech is
  the main engine ([live-speech-lane.md](./live-speech-lane.md)). A press log records every step for replay.

## Key Workflows

### Recording a take from a prepared set
1. The talent opens Teletubby from FliStudio (brand and project passed in) or directly. It resolves the context,
   starts the control door and opens the prompter where it was left.
2. The setup panel lists the open project's sets. The talent picks a corpus and trigger style, then steps with the
   arrow keys and Space. Recording happens in a separate recorder; FliHub picks the file up.

### An agent hands in or reshapes words mid-session
1. The agent calls `script.write`, `transcript.write` or `trigger-set.write` (`--dry-run` first to preview).
2. The core validates, writes to whichever store already owns the set, and tells the window, which re-fetches.
3. The talent's position never moves because data changed. A re-take with the same script name replaces it in place.

### Putting something on stage
An agent may call `stage.select`, and `system.quit` or `restart`, only while the talent is idle: both refuse
`app-busy` mid-take (ADR-006).

## Design Decisions

- **Drivable, not an editor.** Agents edit through verbs and the window re-renders.
  - *Rejected*: a built-in editor. It adds something to read and a control to learn, which fails the product test.
- **Destructive verbs: preview, then approve, then execute; approval is person-only.** *Rejected*: a confirm flag an
  agent could pass itself.
- **Writes route by prior set id, not by the `project` attribute.** *Rejected*: routing by project, which silently
  moved sets out of the store.
- **On-demand scripts: one project file, many named scripts, each with a video tag** (ADR-004). *Rejected*: one file
  per video; a project can be many videos or many parts of one.
- **An empty project opens empty** (ADR-003). *Rejected*: falling back to the remembered set, which opened another
  project's script under the wrong footer.
- **Agent layer as a projection with dotted names** (ADR-005), so the suite's one CLI, MCP and API page work here too.

## Non-obvious Constraints

- A transcript with no trigger set is walked paragraph by paragraph; the app never invents a trigger.
- The generated seed never overwrites the store, so an agent's trigger set survives a rebuild of the seed.
- An exported set's store copy is read-only, still listed when its project is closed, and refuses writes (`conflict`).
- `script.write` only writes to the open project; with no context, or another project named, it refuses.
- Screen size is unknowable (device-independent pixels), so lens position is a fraction the talent sets.
- Bare left and right arrows are deliberately unbound.
- See [AGENT-NOTES](./AGENT-NOTES.md) for the pitfalls an agent must obey.

## Expert Mental Model

- Column 2 is the product; every other zone follows one number, the step into the trigger set.
- "Nothing may move the talent" outranks "show the latest data": a change event never swaps what is on stage; a
  context switch changes what is listed, not what is shown.
- Absence and failure must not look alike: an unreadable project file is not an empty one, and an empty picker is not
  proof of no data. Check what an empty result means.
- Provenance transcripts keep the originator's meaning; cadence transcripts carry the same meaning in one talent's
  voice and are never ported between talents.

## Scope Limits

- Does NOT write or edit scripts: Story Pilot (FliStudio) or whatever wrote them hands text in through the door.
- Does NOT record or capture clips: the recorder records and FliHub watches the folder.
- Does NOT detect waffle or generate triggers; voice-follow is the only AI layer built.
- Does NOT check that a script's `video` tag matches a folder on disk.
- Does NOT migrate sets into projects on its own: only `set.export-to-project` or `script.write` writes a project file.

## Failure Modes

- **Blank window, every check green**: a selector that builds a new array each render loops forever. No console
  output; fix with a shallow-equal selector.
- **A translucent surface renders with no background**: an opacity modifier on a variable colour is silently dropped;
  use a real token.
- **Wrong or no set on launch**: check `context.get` and `set.list`; a set opens only if it belongs to the open project.
- **A project file will not parse**: reads report `unreadable` (not empty); its sets refuse and the stage is held.
- **Verb input shapes are not in the schema mirror**: the mirror stays green while they change. The published contract
  for them is `api/openrpc.json`.
