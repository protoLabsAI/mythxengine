# Frame Feel Report — Playing the Designed Loop, and What the Frame UI Must Carry

> **Method (2026-06-11):** One real session played as designed — GM-brain and
> player-brain both driven by hand, every beat resolved through the actual
> shared tools via `POST /api/tools/execute` (no chat agent in the loop).
> World: `world:bundled-port-miriam`. PC: Marlowe Kane, Disgraced Detective
> (7 HP, stress 0/9). ~25 tool-driven beats: 7 resolution rolls with explicit
> position/effect, 2 pushes, 2 resists, 1 flashback, 2 combats, 1 situation
> clock with auto-tick, 4 lead reveals, 1 portable clue (created, routed,
> revealed), `get_gm_guidance`, `frame_scene`, rest/recovery. Session deleted
> after the study. Companion docs: [frame-loop-design.md](./frame-loop-design.md),
> CLAUDE.md Core Mechanics.

---

## (a) The designed core loop, as actually experienced

The loop the mechanics produce when you honor them is:

```
frame stakes (position/effect, BEFORE the roll)
  → roll (five-tier outcome)
    → consequence (GM move, named in the envelope; clocks may auto-tick)
      → meta-currency decision (push? resist? accept?)
        → state visibly changes (stress, HP, clock stage, leads)
```

It is a _decision loop_, not a narration loop. Played straight, almost every
roll produced a follow-up choice with visible math behind it, and the
emotional beats came from the **interrupts** — the moments between roll and
narration where the player weighs stress against outcome. The chat
transcript flattens exactly those moments; the frame UI's job is to stage
them.

Six transcript moments that define the feel:

### Moment 1 — The wired clock turns a flat failure into plot

Beat 2: rifling the dead-drop satchel, framed **controlled/great**, with
`autoTickClockIds: ["clock:ledger-discovery"]`. Nat 4 → **failure** (margin
-6). One envelope returned three dramatic facts at once:

- `clocks_ticked`: "The Leak Spreads" 0→1 — _"The Police Precinct 3 holding
  cells are full. Trust is gone."_
- `suggested_next.gm_moves`: `show_signs_of_doom`, `offer_hard_bargain`
- `state_delta.push_available: true`

The failure wasn't "nothing happens" — the world moved, the GM got a named
move, and the player got an offer. That is the whole game in one payload.
**Nothing in the current `GameFrame` contract can carry it** — there is no
resolution slot, no clock-tick beat, no push prompt; it would all be mulched
into `narration`.

### Moment 2 — Push math is player-facing, and the tool doesn't finish it

Same beat: Marlowe pushed (2 stress, +1d6). Rolled +4 → `newMargin: -2`.
The envelope reports the new margin but **not the new outcome tier** — I had
to know that -2 lands in partial (-4..-1) and re-derive "failure upgraded to
yes-but" myself. A player at the table needs that mapping done for them:
"+4 → PARTIAL — you get the page, but...". The decision _before_ the push
also ran on visible math: 2 stress buys at most +6, so from margin -6 the
best case was exactly success — worth it. From margin -7 (Moment 4) it
wasn't, and I declined. The push decision is an odds-reading moment and the
UI must show the odds.

### Moment 3 — Resist can fail you and still take your stress

Two resists, opposite feels:

- Combat graze (partial hit, 3 damage, Marlowe 4/7): resist **moderate/CON**
  → `outcome: "reduced"`, cost only **1 stress** (good resist roll cut it).
  Felt like armor made of will. Note: the tool changed _no HP_ — the GM
  manually refunded 2 HP (`heal_character`). The mechanical effect of a
  resist is GM bookkeeping, invisible unless the UI stages it.
- Precinct 3 baton (severe, 4 damage + captured, after a desperate failure
  at margin -7): resist **severe/CON** → resist roll 4, `outcome:
"absorbed"` — **3 stress paid and the consequence landed in full**.
  Marlowe: 2/7 HP, 8/9 stress, in a cell. The cruelest and best beat of the
  session — but only because I was watching the numbers. In prose it would
  read as "that didn't work," not "you spent a third of your soul and the
  city still has you."

### Moment 4 — Trauma and triumph in the same envelope (the climax)

In the holding cells, persuading the Bookkeeper: **risky/great**, hard DC →
**partial** (margin -2), GM move offered: `offer_hard_bargain` (he talks if
Marlowe buries the page implicating Clara Vance). Player choice: push
instead — at **8/9 stress, knowing the 2-stress cost guarantees trauma**.
Result: +4 → margin +2 → full success at great effect, _and_
`trauma_gained: "Pushed Too Far"`, with `consequence_guidance: "Trauma is a
scene-warping event — narrate the breakdown..."`. The single most dramatic
mechanical beat the system can produce — a knowing self-destruction — and
it only worked because the player could see stress 8/9, cost 2, max 9 before
deciding. The UI must make that arithmetic legible _at decision time_, in
red.

### Moment 5 — The clock reaching its last stage off-screen

The Precinct 3 failure auto-ticked "The Leak Spreads" to its final stage:
_"The docks stop working. Smoke fills the harbor."_ `get_active_clocks` then
showed **Chaos — stage 3/3, stagesRemaining 0**, doom one tick away ("Vane
executes three innocent people..."). As GM I felt the dread; the player saw
nothing, because the clock was started `playerVisible: false` and there is no
"the clock just moved" beat — ticks arrive as a sub-array inside a roll
result. Clock movement is the world's heartbeat and currently it's silent.

(Bug found here: `tick` results report `currentStage: 2` while
`get_active_clocks` reports `currentStage: 3` for the same state — 0- vs
1-based indexing across tools. The HUD must not inherit this ambiguity.)

### Moment 6 — Guidance and leads actually know the session

When play stalled at the Rusty Anchor, `get_gm_guidance(type: "stuck")`
returned suggestions built from _live state_: it quoted an actual
undiscovered lead ("Mayor Sterling paid $50,000 to silence a reporter...")
and the active clock's doom as a time-pressure reminder, plus tool pointers
(`suggest_lead_opportunity`, `get_active_clocks`). Likewise the pack's leads
have structure the UI can use directly: `prominence`
(obvious/available/hidden/obscured) and optional discovery tests ("TEST WIT
DC 12"). A crit on the opening stealth tail let the GM hand over the
`vance-alliance` lead as the bonus effect — lead reveals _are_ the reward
currency of investigation play.

### Integration gaps hit while playing (prerequisites, not UI)

1. **Bundled-pack situations are invisible to the runtime GM tools.**
   `get_available_leads`, `start_situation_clock`, `import_leads_as_clues`
   all read `session.generation.generatedContent.situations` — which is
   empty for a session created on a bundled pack. Port Miriam ships 6
   situations, 13 leads, 6 clocks, and none are reachable; I had to seed the
   session row in SQLite by hand to play the designed loop at all. Until a
   session-create (or world-load) step copies/links pack situations into the
   session, the lead/clock half of the game cannot happen in real play.
2. **Clock stage indexing inconsistency** (Moment 5).
3. **`push_roll` doesn't re-derive the outcome tier** from `newMargin`
   (Moment 2).
4. **`resist_consequence` applies no mechanical effect** — HP/condition
   adjustments are manual GM follow-ups (Moment 3).
5. Minor: `suggest_clue_delivery` returned `matchesContext: false` for every
   source with `context: {}` despite a rich `sceneContext` string;
   `set_time` returns no message.

---

## (b) What the frame UI must surface

The Terminal frame (`apps/web/src/components/frame/`) already renders party
stress segments (`PartyPanel` → `PixelSegmentBar`) and ambient clocks
(`WorldPanel`). What's missing is everything _between_ action and narration
— the resolution beat and the interrupts. frame-loop-design.md already
reserves "mechanics interrupts (push roll, resist consequence,
position/effect confirm) render as modal overlays on the frame." This
section specifies them.

### 1. Stakes preview — position/effect badges BEFORE resolution

_Grounded in: every beat; Moments 1, 4 (the desperate framing was the drama)._

- `SuggestedAction.hint` is already a stakes string ("Kez — Finesse,
  risky") but free-form. Promote to structured fields on `SuggestedAction`:
  `stakes?: { position, effect, ability?, skill?, difficulty? }`.
- Action bar buttons render two chips: position (green `CONTROLLED` / amber
  `RISKY` / red `DESPERATE`) and effect (`LIMITED`/`STANDARD`/`GREAT`),
  plus the test line ("WIT · hard").
- Free-text intents get the same treatment via a **stakes confirm overlay**:
  GM parses intent → proposes position/effect → player confirms or argues
  (maps to the FitD table conversation "wait, why is this desperate?").
  This is the third interrupt the design doc reserves and the only place
  the player can negotiate stakes — without it position/effect is GM fiat
  that the player discovers after the dice.

### 2. Outcome-tier card — the resolution beat with the GM move named

_Grounded in: Moment 1 (failure + clock + moves in one envelope), Moment 4._

- Add `resolution?: FrameResolution` to `GameFrame`: `{ tier, summary,
roll: { natural, total, margin }, position, effect, gmMove?: { id, label },
clocksTicked?: [...] }` — a direct projection of the `roll_test`/`attack`
  envelope (`outcome`, `summary`, `result`, `state_delta`,
  `suggested_next`).
- Render as a card in the terminal band, above the narration: tier banner in
  five colors (crit-gold / success-green / partial-amber / fail-red /
  crit-fail-black), the diegetic `summary` line, and — on partial/failure —
  the **applied GM move named as a label** ("HARD BARGAIN OFFERED", "CLOCK
  TICKED"). Naming the move is what teaches players the grammar; at the
  table it's the difference between "GM is mean" and "that's the partial
  tax."
- Nat-20/nat-1 get the extra treatment (Moment 6's crit handed over a free
  lead — the card should have a "bonus effect" line the GM fills).

### 3. Push/resist interrupts — modal decision moments on the frame

_Grounded in: Moments 2, 3, 4 — the three best beats of the session were all
interrupt decisions, and all ran on arithmetic the player must see._

**Push overlay** — triggers whenever a resolution envelope has
`state_delta.push_available: true`. The frame dims; the overlay shows:

- Current stress as the _same_ segment bar from `PartyPanel`, with the
  2-segment cost rendered as flashing segments about to burn.
- The margin math, precomputed: "Margin -2. +1d6 → **2–6 in 6 chance of
  SUCCESS**" vs Moment 4's "-7: best case PARTIAL" — show the best
  reachable tier, not just "+1d6".
- **Trauma warning** when `stress + 2 > max`: the overlay goes red and says
  so plainly ("This push WILL break Marlowe — trauma is certain"). Moment 4
  only landed because that certainty was knowable.
- Two buttons: `PUSH (2 STRESS)` / `ACCEPT THE [TIER]`. Accepting routes to
  the consequence; pushing re-renders the outcome card with the upgraded
  tier (the server must do the tier re-derivation — gap #3).

**Resist overlay** — triggers when the GM applies a resistable consequence
(server marks the consequence beat `resistable: { severity }`):

- Names the consequence in fiction ("Baton across the skull — 4 damage and
  captured"), shows severity chip and the cost range **1–3 stress
  depending on your CON roll**, with the same burn-preview on the stress bar.
- Must be honest about `absorbed` (Moment 3): "a bad roll pays full stress
  and the consequence still lands." That risk is the texture of the
  mechanic; hiding it makes resists feel like a refund button.
- On resolve, the overlay reports `reduced`/`absorbed`/`trauma_gained` and
  the frame's party HUD animates the actual state change — which requires
  the server to apply the mechanical reduction (gap #4), not leave it to
  invisible GM bookkeeping.

### 4. Stress as a spendable resource, not just a bar

_Grounded in: the session arc 0 → 2 → 3 → 5 → 8 → 9(trauma) → 7 — every
single change was a purchase or a recovery, never passive damage._

- `PartyPanel`'s stress segments are right; add affordance semantics:
  segments that _will_ be spent flash in any open interrupt (see #3), and
  spent segments burn out with a beat of animation so the purchase reads.
- Trauma is in `CharacterSnapshot` (`trauma: [...]`) — render as permanent
  scar-pips next to the stress bar, with the trauma name on hover
  ("Pushed Too Far"). Trauma is prestige (see meta-progression notes);
  it deserves chrome, not a tooltip apology.
- Flashback is the proactive spend (Moment: Thorne's duty roster, 2 stress,
  paid off as the dawn release). Surface it where the design already has a
  slot — the rest band lists `Flashback` — but also as a standing parser
  verb/action chip in exploration frames when `stress + 2 <= max`:
  "FLASHBACK (2 STRESS)". It's the least discoverable mechanic in the set;
  it will simply never be used from free text alone.

### 5. Clock ticks as dramatic beats; clock reveals as set pieces

_Grounded in: Moments 1 and 5 — the world moved twice off a player's dice,
silently._

- `clocksTicked` rides the resolution envelope already; render it **inside
  the outcome card** as its own line with the stage narrative ("The docks
  stop working. Smoke fills the harbor.") and an animated segment-fill on
  the matching `WorldPanel` clock. A tick is a consequence the player
  caused; it belongs in the beat, not in ambient HUD drift.
- Respect `playerVisible: false` with an **ominous redaction**, not silence:
  the WorldPanel shows an unnamed clock slot ("▓▓▓▓▓ advances...") when a
  hidden clock ticks. Dread needs a channel; the GM-only doom text stays
  hidden.
- `reveal_clock` (tool exists) becomes a set-piece overlay: the clock slides
  into the World panel with name, doom text, and current stage filling
  segment by segment. Final-stage clocks ("Chaos", stagesRemaining 0) get a
  persistent danger treatment in the panel.
- Fix the stage-indexing inconsistency (gap #2) before any of this — the
  HUD cannot show "2/3" and "3/3" for the same clock depending on source.

### 6. Lead & clue surfacing — discovery as reward chrome

_Grounded in: Moment 6, the crit-bonus lead reveal, and the portable-clue
interrogation payoff._

- **Lead-discovered card**: `reveal_lead` returns the information, target
  situation, and discovery method — render as a distinct "LEAD" card beat
  (typed-out, journal-stamped) rather than prose. Discovery is the loot
  drop of investigation play; treat it like the loot frame treats items.
- **Obvious leads become suggested actions**: leads with `prominence:
"obvious"` at the current location project into `actions[]` with their
  discovery test as the stakes chip ("Press Dr. Kross — WIT, DC 12,
  risky"). `hints[]` (already on `GameFrame`) carries
  `available`-prominence whispers; `hidden`/`obscured` stay GM-side.
- **Journal**: discovered leads + revealed portable clues + evidence need a
  paging surface (frame history is already an open design question — the
  journal is the same affordance). `get_discovered_leads` /
  `get_unrevealed_clues` provide it for free.
- Prerequisite: gap #1 — none of this surfaces at all until bundled-pack
  situations reach the session.

---

## (c) Priority order

| #   | Work                                                                                                                                                    | Why first / transcript proof                                                                                                        | Effort                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| P0  | **Pipe bundled-pack situations into sessions** (session-create copies `pack.situations` into session state, or lead/clock tools learn to read the pack) | Gap #1 — the entire lead/clock loop is unreachable in real play today; this study required manual DB seeding                        | S (1–2d, server only)                    |
| P0  | **Outcome-tier card** (`resolution` slot on `GameFrame` + terminal-band card, GM move named, clock-tick line)                                           | Moments 1, 4, 5 — the envelope already carries everything; today it all mulches into narration                                      | M (2–4d)                                 |
| P1  | **Push interrupt overlay** (margin math, best-reachable tier, trauma certainty; server re-derives tier post-push)                                       | Moments 2, 4 — the climax of the session was a push decision made on visible arithmetic                                             | M (3–5d incl. server tier re-derivation) |
| P1  | **Stakes preview** (structured `stakes` on `SuggestedAction`, chips on action bar; stakes-confirm overlay for free text)                                | Moment 4 — "desperate" framed _before_ the roll is what made the failure fair; retrofit cost is low while `hint` is still free-form | M (2–4d)                                 |
| P2  | **Resist interrupt overlay** + server-applied mechanical reduction                                                                                      | Moment 3 — `absorbed` is the best worst feeling in the game and currently invisible; needs gap #4 fixed                             | M (3–5d)                                 |
| P2  | **Clock tick/reveal treatment** (tick line in outcome card, hidden-clock redaction, reveal set piece; fix stage indexing first)                         | Moments 1, 5 — the world's heartbeat is currently silent                                                                            | S–M (2–3d after indexing fix, S)         |
| P3  | **Stress-as-currency chrome** (burn animations, trauma scar-pips, standing flashback affordance)                                                        | Whole-session stress arc; flashback is undiscoverable without an affordance                                                         | S (1–2d, builds on overlays)             |
| P3  | **Lead/clue cards + journal + obvious-leads-as-actions**                                                                                                | Moment 6 + crit bonus; depends on P0 plumbing                                                                                       | M (3–5d)                                 |

Sequencing note: P0 plumbing + the outcome card give the frame loop its
spine (every roll becomes a staged beat). The two interrupt overlays are the
soul — they are where the player _plays_ the FitD economy instead of reading
about it. Everything else is amplification.
