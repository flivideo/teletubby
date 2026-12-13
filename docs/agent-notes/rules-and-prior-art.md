---
status: moved verbatim from CLAUDE.md (topo-04, 13 Dec 2026)
---

# Teletubby agent notes: the rules this app is built on (prior art)

Moved out of the always-on CLAUDE.md, text unchanged. Index: [../../CLAUDE.md](../../CLAUDE.md).

## The rules this app is built on

These come from `docs/prior-art-kybernesis-prompter.md` — a working two-column prompter
David drove live the day before this repo existed. They are **requirements, not
preferences**; each one is a bug that already happened once.

1. **Stepping is clamped inside its unit. One key means one scale of movement — and the
   DRIVEN ZONE sets the scale.** `↑ ↓ Space` move by one paragraph when driving Paragraph, one
   major topic when driving Major, one trigger when driving Triggers, and can *never* cross
   into the next script. In the original prompter, down-arrow past the last beat silently
   advanced the script and David got lost mid-take. On the first real take (B437) the arrows
   ignored the driven zone entirely — five presses to advance one paragraph.
2. **Every boundary crossing announces itself** — an end card at the edge that turns yellow
   and names what's next, and a cue card on *every* script change whatever triggered it.
   ⚠️ **A corpus switch is NOT a boundary crossing** and must stay silent: it is an A/B
   comparison, and a card over the top hides the very difference you flipped across to see
   (B437). Style switching has never had one, and that is why it feels right.
3. **The trigger→paragraph map is authored data, never derived positionally.** It ships
   beside the triggers in `scripts/build-scripts-data.mjs` and is validated at build time.
   Proportional mapping was considered and rejected — a wrong sync is worse than none.
4. **The driven column carries the strong marker, the follower a quieter one.** Two
   equally-loud markers read as two competing claims about where you are.
5. **Mirror mode is v1**, not deferred — it's one `scaleX(-1)` and prompter glass needs it.
6. **Text size is three named presets**, never a ±stepper. One decision before the take.
7. **The beat you are on holds a fixed height; the script moves up underneath it.** Jan,
   watching David's eyes on the first take: the old centre-scrolling let him read *down* a 32"
   screen instead of the page coming to him. `--tt-reading-line` + `scroll-padding-top` +
   the `.tt-reading-list` spacers are what hold the line — the spacers are load-bearing, since
   without them the first and last beats cannot reach it.
   ⚠️ **The rule is the FIXED HEIGHT, not the number.** 26vh was chosen to leave two or three
   already-said lines above the live one; the reclaimed state (`D`) moves the line to 0.5rem
   because with the lens ABOVE the screen those said lines sit between the talent and the
   camera. The mechanism is untouched — still a fixed height, still the script coming to you.
   What it costs is real and worth naming: at 0.5rem there is *more* unsaid script visible
   below the line, which is the direction of the B437 failure. What holds it back is that
   reclaimed **is** `focus`, so every row that is not the live one is at `opacity-25` — the
   text below the line is present but not legible at a glance. If that mitigation is ever
   unpicked, the reclaimed reading line has to be revisited with it.
