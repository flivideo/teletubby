---
status: moved verbatim from CLAUDE.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: current state, rigs, setup panel, top band, hot zone, live edits

Moved out of the always-on CLAUDE.md, text unchanged. Index: [../../CLAUDE.md](../../CLAUDE.md).

## Current state

**Sessions 1 and 2 have landed, and the renderer is now a client of the capability core.**

1. **The capability core + control API** (session 1) — the domain model, and a loopback HTTP
   surface on **7111** that lets an agent read and write scripts, transcripts and trigger sets.
2. **The zone model** (session 2) — four selectable zones, the driven zone placeable nearest
   the lens, and both corpora switchable. The renderer loads everything through
   `window.appytron.invoke` with the `ui` principal; it imports no script data.

**The legacy flat `src/shared/scripts.ts` is gone**, along with its test. One generated shape,
one authoring source.

⚠️ **The trigger words are CANDIDATES, not an answer.** The North Star rules that what a trigger
word actually is gets settled by the talent recording takes, and never by argument. Every set in
`scripts/authored-domain.mjs` is there to be tested and thrown out cheaply.

3. **The A/B/C experiment** (session 3) — script 01 carries all three styles on **both**
   corpora, so the talent can move one variable at a time: which cadence, and which trigger
   style. Six combinations, six takes.

⚠️ **Scripts 02–12 still carry only the style-B specimen**, and their re-cadenced transcripts
have no trigger set. That is deliberate — six takes answers the blocking question and 72
trigger sets nobody shoots does not. Author more only once script 01 has been recorded.

### Rigs — the app opens the way you left it

Every launch used to reset the arrangement, so four controls got re-set before
every take. A **rig** is a named layout: which zones are on screen, which one is
driven, the camera edge, the text preset. Two separate things, deliberately:

- **The workspace** — the layout you last had on screen, restored on launch
  whether or not you ever named anything. Nobody should have to name a rig to
  stop re-configuring.
- **A rig** — a named arrangement you pick from the chips. Worth it only if you
  swap between physical setups.

⚠️ **A rig carries layout ONLY — never script, corpus or trigger style.** Those
are the axes of the A/B/C experiment and the talent flips them *during* a
session; baking them in would mean picking a rig silently moves the person on
camera to a different corpus. Same reason the restore brings back the layout and
not the beat: a prompter that reopens mid-script has decided where you are.

**The surface split is the design.** `save_rig` / `rename_rig` / `delete_rig`
are on the agent surface — an agent may **author** an arrangement the talent can
then choose. `remember_layout` is **UI-only**, like `set_active_context`: it
decides what appears in front of a person at the moment a take starts.

**Deleting a rig drops the name and leaves the stage alone.** Only the
attribution to a rig that no longer exists is cleared. Both the core and the
store enforce that, because either one alone would leave the other free to move
the talent.

### The setup panel — one strip, and everything else slides out

The toolbar was six stacked rows eating roughly a third of the window before a
word of script appeared. Now there is **one strip** carrying only what changes
DURING a take — where you are, the corpus, the style, Cadence — and everything
that BUILDS an arrangement lives in a **setup panel** on `S`.

> The strip has since moved from the top of the window to the **footer**, because
> the lens is above the screen — see *The top band* below. Everything in this
> section still holds; only which edge the strip sits on changed.

Four properties are the design, not decoration:

1. **It is not a modal.** No scrim, no dim, nothing covered. The point of it is
   watching the stage respond as you change values; a veil defeats the only
   thing it is for.
2. **It DISPLACES rather than overlays.** The lanes give up width and keep
   rendering. That is the *opposite* of the transcript drawer's ruling, and
   deliberately: the transcript is glanced at mid-take and must not shove the
   driven zone away from the lens, while this is used between takes.
3. **It enters from the edge FURTHEST from the lens** — same rule as
   `transcriptEdge`. A panel between the talent and the driven zone is the
   failure mode, whichever panel it is.
4. **Corpus and style stay on the strip**, live, while the panel is open. They
   are the axes of the A/B/C experiment and get flipped mid-session; putting
   them behind a gesture nearly disqualified this whole direction. The same rule
   is why the reclaimed state (`D`) leaves the footer strip alone.

⚠️ **The panel must never write the lane weights.** They narrow because a flex
sibling took width and spring back when it closes. Lane widths are a saved rig
property, so a panel that "helpfully" rebalanced them would rewrite the talent's
rig every time it opened.

⚠️ **`setupOpen` is not part of a rig and is not remembered.** A rig is what the
stage looks like; whether a config drawer happened to be open when you quit is
not, and reopening on it would put a panel between the talent and their first
take. It opens itself once, on a machine that has never run the app.

The key is a bare `S`, with `Escape` to close. `D` is the same shape — one bare letter. The mock drew ⌘K; every binding
this app has is a single unmodified letter, and a chord would be the odd one out
— and would collide with a command palette the day one arrives.

The script chips moved into the panel; the strip has a **stepper** for the
neighbouring script, disabled at both ends rather than wrapping. Rolling from 12
back to 01 is the silent-advance bug of rule 1, one level up.

⚠️ **Nothing is remembered until something has been recalled** (`rigsLoaded`).
The app writes the live layout back on every change, so a failed `list_rigs`
that let it start writing anyway would overwrite a saved arrangement with the
built-in default.

### The top band — the strip is at the FOOT, and `D` reclaims the rest

The camera sits **above** the screen. A strip at the top of the window is therefore
not chrome, it is centimetres of distance between the lens and the first word — the
talent's eyes go down to read and have to come back up. Measured on a 1440×900 window
(script 01, `stage` text, 36 logical px/cm on the 32" display):

| band | before |
|---|---|
| title strip — existed only to be the drag region | 52px |
| control strip | 31px |
| lane `py-6` + the zone-label row | 58px |
| beat block padding + half-lead | 25px |
| **top of window → first word, PARAGRAPH driven** | **167px · 4.6cm** |
| the reading line (26vh) on top of that, LIST zone at beat 1 | **336px · 9.3cm** |

Two moves, and they are different in kind:

1. **Always, no mode: the strip moved to the FOOTER** and the title strip is gone
   (the set title it carried is already in the footer; "TELETUBBY" is a thing to read).
   What is left at the top is a **24px drag rail**. Nobody's eyes travel *below* the
   script on the way to a lens above it, so the strip costs nothing down there.
2. **`D` — the reclaimed state.** Lane padding collapses, the zone-label row hides,
   and the reading line moves to the top. First word at **44px · 1.2cm** with the
   paragraph driven, **57px · 1.6cm** with a list zone (its rows carry their own
   `py-2`; the row's box starts at 32px).

⚠️ **28px, and the floor under it is measured.** `titleBarStyle: 'hiddenInset'` makes
macOS float the traffic lights over the page whether or not the page draws anything
there. **Measure them on a FOCUSED window** — unfocused they render as faint grey discs
that a colour threshold clips at the edges, which is how this rail first shipped at 24px
with the lights spilling past the border and cutting the line. Focused, they are
chromatic and span logical **y 13–24.5**, so the floor is 25px and the rail is 28,
leaving 3px of panel under them. Going below needs `setWindowButtonVisibility(false)`
from main, which costs close/minimise by mouse — a bigger surprise than 0.7cm is a win,
and this band competes with nothing.

⚠️ **The rail is the ONLY drag region the window has**, so it carries `.tt-drag`
itself, holds nothing in any state, and can never be collapsed. Verified by dragging
it and reading the window position back, not by reading the CSS.

⚠️ **Reclaim is `focus` (D), deliberately not a new key.** Nothing is remembered
unless it is a rig property, so a new binding would have to be re-pressed before every
take — the exact chore rigs exist to end. `focus` is already bound, already stored,
and already meant "everything except the live beat gets out of the way"; dimming the
neighbouring rows was only ever half of that sentence.

⚠️ **Reclaim does not touch the footer.** Moving the strip down is what made that
possible: corpus and style — the two axes of the A/B/C experiment — stay on screen and
stay live, so nothing the talent flips mid-session is behind `D`. When the strip was at
the top, reclaiming meant hiding them, which is the flaw that nearly disqualified the
setup panel.

⚠️ **The reading line is MOVED, never deleted.** Rule 7 says the beat holds a *fixed*
height and the script moves up underneath it; it does not say that height is 26vh. The
26vh was there to leave two or three already-said lines above the live one — and with
the lens above the screen, those said lines sit physically between the talent and the
camera. Reclaimed, the value is in **rem, not vh**: the target is an absolute distance
from the top of the display, and 26vh is 234px in a window and 374px fullscreen. The
`.tt-reading-list` spacer stays non-zero so the first beat can still reach the line.
`focus` is in the `useReadingLine` deps because moving the line has to re-seat the
lane — otherwise the live beat lands where the old line used to be, half off the top.

### The driven-beat highlight — a marker that was painting the whole zone

Every other zone applies `markerBar` to **one row of a list**, so the wash is the width
of its claim: *of these, you are on this one*. `ParagraphZone` renders exactly one
paragraph and hardcodes `markerBar(rank, true)`, so the wash paints the entire zone.

On script 01 beat 11 that measured **516px — 66% of the stage height**. The cause,
in order of contribution:

- **Authoring, and unfixable by rule.** Paragraph 3 is the long one in *both* corpora —
  375 chars in `v01-rewrite` against a 212 mean, 338 in `tom-original`. Switching corpus
  buys 11%. Paragraphs are verbatim; the fix is layout, never the words.
- **Measure.** 375 chars at the `stage` preset into a 454px lane is ~33 characters per
  line, below the 45–75 readable range — so the *line count* is inflated by the column,
  not by the writing.
- **Rhythm.** `leading-relaxed` gave a 45px line box.

Fixed what could be fixed without touching text or `weights`: `leading-snug` (the
rhythm the trigger rows already use) and `py-1.5`. Like-for-like, same beat, same panel
state: **516px → 390px, the same 11 lines**. The height came out of the rhythm; the
line count is still authoring × measure.

⚠️ **Widening the driven lane is the remaining lever and it is the talent's, not
ours.** `weights` is a saved rig property and the panel already may not write it; the
same rule applies here. Widening the paragraph lane to ~65 characters per line would
take paragraph 3 from 11 lines to about 6 — but it comes straight out of the trigger
lane, and column 2 is the product.

### The hot zone — the camera is NOT on an edge

`camera` is still two edges, and that is wrong in kind, not in coverage. The camera is a
physical object on a **vertical pole**, about an inch in front of the screen, free to
move in two axes, and it **occludes a strip of the display**. So the thing to model is
not *where the camera is* — it is **where the hot zone sits in relation to it**: the
~10cm-wide region that must fall inside the sight line to the lens.

⚠️ **Rows vs columns is DERIVED and must never be asked.** A vertical pole blocks a
vertical strip. With columns that eats a sliver of ONE lane and the layout has somewhere
to put it; with rows it eats every row at the same x and there is nowhere to move it to.
Columns, permanently, at any camera height.

⚠️ **Occlusion is acceptable, not a bug.** Today the body clips a couple of letters off
each line and David reads through it. Prefer to keep load-bearing text out of the strip;
never contort the layout to guarantee zero occlusion.

⚠️ **The app cannot know centimetres.** Electron gives DIPs and a scale factor, never
physical size. A hot zone in cm has to arrive as a screen fraction the talent sets. On
David's 32" display, 36.2 px/cm — 10cm is 362px, 14.1% of the width.

The reclaimed state is not replaced by this: it is the right answer for today's camera
height reached by hand, and generalises to **the reading line tracks `lens.y`**.

Also recorded there, not acted on: **four zones is too many**. One lane is already 1.8×
wider than the hot zone, so every zone but the driven one is outside the sight line by
construction — a look-away surface, not a glance surface.

Full proposal, with the next step (a single `hotZone()` derivation seam, no behaviour
change, no rig change): **[docs/camera-direction.md](docs/camera-direction.md)**. Read it
before touching `CAMERA_SIDES`.

### Live edits reach the window — the loop this app exists for

An agent writing through the control API shows up **in front of the talent immediately**, with no
restart. `core.onChange` fires on a real change, main pushes it to every window on
`control:changed`, and the renderer re-fetches.

**The rule that matters more than the mechanism: a refresh must never move the talent.** Someone
rewriting a trigger word must not yank the person on camera to a different script, corpus or
beat. `store.refresh()` keeps every part of the selection that still exists, clamps the step
rather than resetting it, and raises a cue card **only** if the refresh genuinely moved them —
a cue announces a boundary the talent crossed, and data changing underneath is not a crossing.

The event fires on a real change to the **data** only: never on a query, a dry run, a preview,
or a refused call. Waking every client for those trains them to ignore it.

Nor does a command that records only the **human's own working state** —
`announces: false` in the catalog, today `remember_layout` and `set_active_context`. Otherwise
every window re-fetches the whole set each time the talent nudges a divider, which is a busy
loop wearing an event's clothes.

**Explicitly NOT built, and not to be added without asking:**
the rest of the AI layer (waffle detection, trigger *generation*; voice-follow is built),
any recording or clip capture, and human editing controls for scripts. Column 1 is a display
column — nothing generates those headings automatically.

Recording is not ours and never will be: the talent drives Ecamm, FliHub watches the folder
and queues the takes. Script editing arrives by making the app **drivable** by an agent, not
by growing an editor — see the North Star.
