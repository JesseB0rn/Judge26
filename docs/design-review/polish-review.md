# Production polish review (E1 – E4)

> **Archived.** All milestones here are built. Status, open gates and open questions are tracked
> in the central [ROADMAP.md](../../ROADMAP.md); this file keeps the findings (ANI-70 – ANI-85),
> their evidence and the E-series acceptance criteria that tests and code comments cite.

**Document type:** Improvement roadmap from a craft review\
**Reviewed:** `main` at `9788660`, 2026-12-03\
**Follows:** [Design & UX review](design-review.md) (D1 – D6, done 2026-12-02)\
**Goals:** carefully crafted interactions, creative use of what a digital system can do, and
an "expensive" feel

The first review fixed the floor: accessibility, navigation and the competition-floor flows.
This one covers the layer above it. ANI numbers continue that series at **ANI-70**. Milestones
are **E1 – E4** ("experience") and use the same format: every task has an ID, acceptance
criteria and a test.

A shareable copy of this roadmap, with a drawn phase diagram, lives as a Claude doc:
<https://claude.ai/artifact/TFowr4wZ7cQ4ZvAy8trzjU>. Status is tracked in the central roadmap.

## 1. How the review was done

| Item      | Detail                                                                                                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build     | `pnpm dev` + `pnpm seed` (demo event "WRO Demo Final 2026")                                                                                                                         |
| Captures  | 69 screenshots from [`capture.mjs`](capture.mjs) (desktop 1280, tablet 768, phone 390 @2x), plus scripted walks: head judge table pick, event menu in light and dark                |
| Code read | `assets/main.css` (tokens), judging (`ScoreGameView`, `useScoreSheet`, `drafts.ts`, `StopwatchPanel`, `SlideToConfirm`), live (`TvView`, `TvRanking`), `index.html`, `package.json` |
| Counts    | 0 `<Transition>` / `TransitionGroup` in 220 Vue files; 10 `transition-colors`; 18 files use `font-mono`; 22 files use `Skeleton`; no web app manifest or service worker             |
| Probes    | All 69 captures: 0 small targets, 0 text under 12 px, 0 unnamed controls, 0 horizontal overflow                                                                                     |

**Not covered:** the score sheet with a released round (the seeded head judge could not open
one in a fresh session). Score-sheet notes rely on the code and the D3 after-screenshots.

Evidence for this review is in [`screenshots/polish/`](screenshots/polish/).

## 2. Summary

Judge26 is correct and accessible but does not yet feel crafted.

- **Interactions are instant cuts.** No component animates. Ranks change, sheets submit and
  pages switch without motion, so nothing feels physical or confirmed.
- **The digital system is used like paper.** Rankings, schedules and sheets show the current
  state only. The app has the data to show _what changed, what is next and what it means_.
- **The look is still the component kit.** Field Blue and Scoreboard Yellow are in place, but
  surfaces, dark mode, empty states, printouts and the TV are stock. A token collision paints
  focused menu items violet.

## 3. Findings

| ID     | Severity | Area                  | What we saw                                                                                                                                                                                                                                                       | Direction                                                                                                                                       |
| ------ | -------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| ANI-70 | High     | Theme tokens          | `--accent` is declared twice in `main.css`: the violet status tone overwrites shadcn's hover accent. A focused menu or select item is a violet-700 fill with near-black text ([menu](screenshots/polish/menu-focus--desktop.png)). In dark mode the tone is grey. | Rename the tone to `--note-*`; a neutral `--accent` for hover and focus. A contrast test for focused items and a test against duplicate tokens. |
| ANI-71 | High     | Motion                | 0 `<Transition>` in 220 Vue files. Pages, dialogs, list changes, rank changes and the submitted sheet all cut. 1 `prefers-reduced-motion` rule.                                                                                                                   | A motion system: 3 durations, 2 easings, route and list transitions, FLIP for reordering. Reduced motion becomes a short cross-fade.            |
| ANI-72 | High     | TV display            | 3 rows fill 40 % of the screen. "provisional" repeats in yellow text on each row (yellow is a fill only). Clock 13:36 next to "updated 13:36:49". Pale Live pill on navy. Rank changes cut ([TV](screenshots/polish/tv--desktop.png)).                            | Rows scale to the height. One "provisional" banner. Animate rank moves, flash a new best. A dark-native live dot.                               |
| ANI-73 | High     | Live state            | "Live · updated hh:mm:ss" plus a manual refresh on 6+ screens. The judge empty state says "without refreshing" under a refresh button ([judge](screenshots/polish/judge-not-assigned--phone.png)).                                                                | One quiet live dot. "Reconnecting…" only when the stream drops. Refresh only when stale or offline.                                             |
| ANI-74 | Medium   | Planner               | Labels break mid-word ("Registr / ation"). Robot-check blocks use Scoreboard Yellow. Lunch runs into the Visitors column ([planner](screenshots/polish/planner--desktop.png)).                                                                                    | Hyphenation and a minimum width for labels. Phase colours from a tinted neutral set. Yellow only for "now": a time line across the grid.        |
| ANI-75 | Medium   | Typography            | `font-mono` in 18 files: category codes (RM-J), stopwatch "0:00". A second, unstyled typeface.                                                                                                                                                                    | Inter with `tabular-nums` and `zero`. A display style for big numbers (total, time, rank).                                                      |
| ANI-76 | Medium   | Dark mode             | Stock neutral black and grey; pastel primary button; no elevation ([dark](screenshots/polish/teams-dark--desktop.png)).                                                                                                                                           | Blue-black tinted surfaces in 3 elevation steps; Field Blue kept saturated.                                                                     |
| ANI-77 | Medium   | Empty and idle states | One sentence in a dashed box. Review opens on "New Gen" with "Waiting (0)" ([review](screenshots/polish/review--desktop.png)).                                                                                                                                    | Default to today's event and a filter with items. Empty states say what comes next and when.                                                    |
| ANI-78 | Medium   | Dashboard             | A black-bordered Review card, three link cards that repeat the nav, a "Your roles" chip; one line under "Now" ([dashboard](screenshots/polish/dashboard--desktop.png)).                                                                                           | A state-led home: today's timeline, sheets waiting, the next gate.                                                                              |
| ANI-79 | Medium   | Assignments board     | Empty categories as narrow grey slabs; "Unsort / ed". Conflicts are a text list below the fold, not tied to the cards ([assignments](screenshots/polish/assignments--desktop.png)).                                                                               | Lanes sized to content. A conflict badge on the card; a click scrolls to and highlights it.                                                     |
| ANI-80 | Medium   | Print                 | A parking label is 3 lines on a 70 %-empty A4 page: no QR, no event mark, no table-card style; D6-03 still open ([print](screenshots/polish/print--desktop.png)).                                                                                                 | Printouts as event collateral: team QR to its live page, table-card style, category band, cut marks.                                            |
| ANI-81 | Medium   | App identity          | Default favicon; no manifest, `theme-color` or Open Graph image. Shared live links preview blank; judges cannot add the app to the home screen.                                                                                                                   | Icon set and manifest; `theme-color` per appearance; a generated OG image per event and category.                                               |
| ANI-82 | Low      | Score sheet craft     | "Missions" heading sits on the card border; stopwatch in monospace; submit confirmed by a toast only.                                                                                                                                                             | Headings inside the card; time in the display style; a full-screen "Submitted" moment, then the next team.                                      |
| ANI-83 | Low      | Event navigation      | 13 tabs; at 1280 px "Live results" fades off the edge.                                                                                                                                                                                                            | Group into Setup / Run / Publish; live links as one action.                                                                                     |
| ANI-84 | Low      | Menus                 | "Save as template" wraps in a 120 px menu; icons on some menus only.                                                                                                                                                                                              | A menu minimum width of 12 rem; icons on all items or none.                                                                                     |
| ANI-85 | Low      | Rankings (admin)      | "Decided" is blank for rank 1; no change since the last snapshot.                                                                                                                                                                                                 | "Leader" for rank 1; a ▲▼ column against the last published snapshot.                                                                           |

## 4. Opportunities: what only a digital system can do

**At the table (judge)**

- **Rules on tap.** A long-press on a criterion opens its rule text and a photo of the mission model.
- **Plausibility nudges.** "Mission 4 = 3 but Mission 3 = 0: they usually go together." Draft evaluation already runs live.
- **Stopwatch with feel.** Haptics on start and stop (`navigator.vibrate`), a wake lock while running (`navigator.wakeLock`), a large Stop area.
- **Next team, already loaded.** After submitting, the next team's name and a 3-second countdown; its sheet prefetched.

**In the hall (head judge, manager)**

- **Live floor map.** Tables as a grid with their state (checking, scoring, idle, late) and delay against the plan.
- **Schedule drift.** A "now" line in the planner and a shadow of where each round will end at the current pace.
- **Change log as a timeline.** Corrections and returns per team from `score_audit`.

**For spectators and teams**

- **What changed.** Rank movements (▲ 2), the newest score highlighted for 10 s, "Bot Builders took the lead at 10:42".
- **Team page as a story.** Best, time and rank over rounds as a small chart, reached by QR from the parking label.
- **Follow a team.** A star pins the team to the top; with consent, a web notification when its score posts.
- **Shareable result cards.** An OG image and share card per team.

## 5. Expensive feel: the visual and motion system

"Expensive" comes from restraint and consistency, not decoration. Every value becomes a token
in `main.css`.

| Layer    | Today                                           | Target                                                                                                         |
| -------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Surfaces | White page, white cards, 1 px border everywhere | 3 elevation steps (page, raised, overlay): a faint tint plus a soft 2-layer shadow; borders only where needed  |
| Colour   | Greys with chroma 0, plus Blue and Yellow       | Greys tinted toward Field Blue; blue-black dark mode; status tones in 2 steps                                  |
| Type     | Inter plus a mono face                          | Inter only; a display style for numbers (tight tracking, `tabular-nums`, `zero`); caps labels at +4 % tracking |
| Numbers  | Static digits                                   | A short roll on total, rank and score changes (≤ 320 ms)                                                       |
| Motion   | Cuts                                            | Enter: fade + 4 px rise, 200 ms. Exit: 120 ms. Lists: FLIP. Reduced motion: 120 ms cross-fade                  |
| Feedback | Toasts                                          | Inline state change at the point of action; a toast only for what is off-screen                                |
| Loading  | Mixed spinners and skeletons                    | Content-shaped skeletons; nothing for loads under 150 ms                                                       |
| Moments  | None                                            | Three: sheet submitted, round released, podium on the TV                                                       |

## 6. Milestones

| Milestone | Name            | ANI covered            | Effort | Gate                                                    | Status                |
| --------- | --------------- | ---------------------- | ------ | ------------------------------------------------------- | --------------------- |
| E1        | Foundation      | 70, 71, 75, 76, 84     | M      | Token and contrast tests green; light and dark reviewed | Done                  |
| E2        | Live feels live | 72, 73, 82, 85         | L      | A rehearsal with 2+ tables and the TV running           | Built; rehearsal open |
| E3        | Operator craft  | 74, 77, 78, 79, 83     | M      | A new manager sets up a test event without help         | Built; gate open      |
| E4        | Beyond paper    | 80, 81 + opportunities | L      | —                                                       | Built                 |

E1 first: it changes shared tokens and primitives, so later work is built on them once. E2
and E3 can run in parallel after gate 1. Effort sizes are relative estimates.

### E1 – Foundation

**Done**, E1-02 and E1-03 in part. [Menu](screenshots/polish/after/menu-focus--desktop.png) ·
[dark, desktop](screenshots/polish/after/teams-dark--desktop.png) ·
[dark, live on a phone](screenshots/polish/after/live-dark--phone.png) ·
[dark, tables](screenshots/polish/after/tables-dark--phone.png)

- **E1-01:** the violet tone is `--note`, `--note-surface`, `-edge`, `-ink` (used for the
  program, the draw and pending checks). `--accent` is shadcn's neutral hover and focus fill
  again, in both appearances. [Menu before](screenshots/polish/menu-focus--desktop.png).
- **E1-02:** `--motion-fast/base/slow` (120 / 200 / 320 ms), `ease-standard` and `ease-spring`,
  and the `j-page` / `j-list` transitions in `main.css`. Pages cross-fade (opacity only, so
  fixed action bars stay in place; keyed by route record, so query and parameter changes do
  not remount). TV ranking rows glide to their new place. Not done: other reorderable lists
  (the public and admin `RankingTable` renders an expandable row per entry, which needs its
  own treatment: E2-03). Correction (2026-12-27): dialogs did not animate, their classes never
  matched; fixed with the [motion review](motion-review.md).
- **Menus (2026-12-26):** a menu unfolds from the edge of its button and folds back into it
  (`j-menu` in `main.css`, `dropdown-menu/morph.ts`); the button dims when pressed, the chosen
  item blinks once. The menu's text never moves: a first version that slid out of the button
  with a bounce read as jumping. Reduce Motion: a 120 ms fade.
- **Event navigation (2026-12-26):** between pages of an event the header and the places stay
  still and only the content fades (`data-event-frame`, `frameMemory.ts`); the line under the
  current place slides to the next one, as does the fill in the header
  (`useSlidingHighlight`). Labels reserve their medium-weight width and pages the scrollbar's
  space. Reduce Motion: the line fades in at its new place.
- **Into a game (2026-12-31):** a game or robot check opens out of its entry in the judge's list
  and closes back into it, with the list where it was (`shared/zoom.ts`, `j-zoom-*`; 480 ms in,
  320 ms out, usable from the first frame). The sheet's header is filled from the list
  (`judging/lastList.ts`) while the sheet loads. View Transitions API; without it and with
  Reduce Motion, the pages cross-fade as before.
- **Approve and return (2026-12-31):** the review queue opens and closes sheets the same way. After
  a decision the sheet closes into its row, where a check or the arrow back to the judge lands;
  0.9 s later the row leaves, to the right when approved, to the left when returned, and the rows
  below close the gap (`leaveList` in `motion.ts`, `AssignmentList.vue`). Reduce Motion: fades.
- **Snack bars (2026-12-26):** `shared/snack.ts` for all of them: one dark bar, centered above
  whatever bar is at the bottom (`useBottomBar`), with a Dismiss button; 5 s, problems 10 s.
  Before, the toast library's stylesheet was never loaded. Reduce Motion: they fade.
- **E1-03:** times, totals, category codes, round keys and program names are set in Inter
  through `numeral`, `display-number` and `code-label`. Mono stays for code editors,
  rule-builder glyphs and fingerprints; a test holds that list. Not done: the slashed zero and
  Inter's disambiguation set (`zero`, `ss02`). The bundled `@fontsource-variable/inter`
  subset has neither feature (checked in the browser), so the utilities do not claim them.
- **E1-04:** dark surfaces are blue-black, tinted toward Field Blue, in three steps
  (page 0.16, card 0.205, overlay 0.245 L); Field Blue is more saturated (0.7 0.165 266, 7.05:1
  on the page). A test keeps the steps in order; the contrast tests cover the new values.
- **E1-05:** menus are at least 12 rem wide; "Save as template" no longer wraps.
- **Gate 1:** token, contrast, typography and motion tests green; light and dark reviewed
  in screenshots. Unit 593, E2E 150 passed.
- **Found on the way:** the D5 spectator E2E failed when the generated event name reached a
  two-digit counter and wrapped on a phone; the test now uses a fixed name.

| ID    | Task                     | Acceptance criteria                                                                                                                      | ANI | Priority |
| ----- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | --- | -------- |
| E1-01 | Separate accent and tone | `--accent` is declared once per appearance; the violet tone is `--note-*`; focused menu items have ≥ 4.5:1 text on a neutral fill        | 70  | P1       |
| E1-02 | Motion tokens            | Durations and easings as tokens; route changes, dialogs and reorderable lists animate; `prefers-reduced-motion` shortens to a cross-fade | 71  | P1       |
| E1-03 | One typeface             | No `font-mono` for codes or times; numbers use `tabular-nums` and `zero` through a display utility                                       | 75  | P2       |
| E1-04 | Dark theme               | Tinted surfaces in 3 steps; card and page differ; contrast tests cover the new values                                                    | 76  | P2       |
| E1-05 | Menu width               | Menus have a 12 rem minimum width                                                                                                        | 84  | P3       |

**Tests:** E1-T01, `contrast.spec.ts`: no token is declared twice in one block; focused-item
text on `--accent` ≥ 4.5:1 in both appearances. E1-T02, a unit test that the motion tokens
exist and that the reduced-motion block overrides them.

### E2 – Live feels live

**Built.** E2-01 to E2-04; the gate (a rehearsal with two or more tables and the TV) is still open. [TV 1080p](screenshots/polish/after/tv--1080p.png) ·
[TV 720p](screenshots/polish/after/tv--720p.png) ·
[live indicator](screenshots/polish/after/live-indicator--phone.png)

- **E2-01:** while live (or polling), the indicator is a dot and "Live"; the last check time
  is in the tooltip and for screen readers (it ticked every 20 s with the poll, not with a
  change). Offline keeps the warning pill with the age of the data, and only then is Refresh
  offered. On the TV the clock no longer sits next to a different "updated" time.
- **E2-02:** a ranking page with fewer rows than fit grows its type, up to 1.5 × the base
  (`tvRankingFontPx`, same row model as `tvRowsPerPage`; a test proves the page never
  outgrows the screen). One line per team: the school is cut before the team name, headers do
  not wrap. "provisional" on every row became a quiet `*`, explained once in the footer.
- **E2-03:** `rankings/changes.ts` remembers each ranking per category and source for the
  page, so the TV's slide rotation does not lose a change; the first load is the baseline.
  For 10 s a moved team shows ▲ 2 / ▼ 1 beside its rank, and a team whose ranked value changed
  glows in Scoreboard Yellow, fading out (an inset shadow on the cells). Rows glide to their
  new place on the TV, the public page and the admin ranking (not on snapshots, nor while an
  unsaved config is previewed). Rank 1 reads "Leader" in the Decided column (ANI-85).
  [TV](screenshots/polish/after/tv-rank-change--720p.png) ·
  [phone](screenshots/polish/after/live-rank-change--phone.png). Not done: deltas against the
  last published snapshot in the admin view; the marks compare with what this screen last
  showed.
- **E2-04 (in part): sheet submitted.** After the team confirms, the screen fills with
  Scoreboard Yellow: a check, the total in display size, the team and "Submitted"; the card
  lands with one small spring, and a phone with haptics gives a short tick. After 1.6 s, or at
  once on a tap, Enter or Escape, the sheet hands over to the dashboard as before (the next
  game is marked there). The old toast is gone. Reduce Motion keeps only the fade.
  [Tablet](screenshots/polish/after/judge-submitted-moment--tablet.png).
- **E2-04: round released.** When the head judge releases a synchronous round, every
  dashboard where it was waiting shows the moment at once: the round, its category and
  the team up next ("Scoring is open. Tap to start."). A tap opens that team's sheet;
  Escape or 5 s leaves the dashboard as it is. Detected by comparing two loads of the same
  table, so the first load and a switch of tables announce nothing. Both moments share one
  shell, `shared/components/SignatureMoment.vue`.
  [Tablet](screenshots/polish/after/judge-round-released--tablet.png). Not done: a judge already on the locked sheet sees it unlock as before, without
  the moment.
- **E2-04: podium.** When a category's official ranking is published while the TV runs, the
  TV shows its podium for 30 s, then the rotation resumes. A screen opened later shows the
  ranking without the reveal. Steps rise third, second, first (0.6 s, 2.6 s, 4.8 s), the
  way a ceremony reads them out; first stands in the middle in Scoreboard Yellow; shared
  places keep every team. `?podium=<category>` holds it on screen for the award ceremony.
  Reduce Motion keeps the order with fades only.
  [1080p](screenshots/polish/after/tv-podium--1080p.png) ·
  [during the reveal](screenshots/polish/after/tv-podium-reveal--1080p.png).

| ID    | Task                   | Acceptance criteria                                                                           | ANI    | Priority |
| ----- | ---------------------- | --------------------------------------------------------------------------------------------- | ------ | -------- |
| E2-01 | One live indicator     | No manual refresh while the stream is connected; "Reconnecting…" when it drops                | 73     | P1       |
| E2-02 | TV fills the screen    | Rows grow to fill the height; a single provisional banner; clock and update time agree        | 72     | P1       |
| E2-03 | Rank motion and deltas | Reordered rows animate (FLIP); ▲▼ against the previous state on TV, public and admin rankings | 72, 85 | P2       |
| E2-04 | Signature moments      | Sheet submitted, round released, podium reveal                                                | 82     | P2       |

### E3 – Operator craft

**Built.** E3-01 to E3-05; the gate (a new manager sets up a test event without help) is still open.

- **E3-01:** the home page is led by state. For each event on today that the user runs
  (event managers and head judges), a day panel shows today's rounds in playing order with
  start time and progress. The first round not final is marked "Now" in Scoreboard Yellow.
  Below it come the sheets waiting and the next gate: an open parts check with its confirmed
  tables, or a round waiting for the release with its ready tables. A table judge gets
  "Up next at Table A: Alpha". Sheets waiting in other events, drafts in setup and the next
  competition day follow. When nothing waits it says so; an idle judge reads when their
  games will show. The link cards that repeated the navigation and the roles chips are gone.
  [Desktop](screenshots/polish/after/home-today--desktop.png) ·
  [dark](screenshots/polish/after/home-today--desktop-dark.png) ·
  [phone](screenshots/polish/after/home-today--phone.png).
- **E3-02:** the review queue opens on the event with sheets waiting, else the one on today,
  else the first; event chips show their waiting count. "Waiting for review" stays the
  default filter even when empty, because "nothing waiting" is the news. The empty queue
  says what comes next ("3 games are still being scored; their sheets arrive here when the
  judges submit"), or that every game is final, and leads to the games in progress.
  [Review](screenshots/polish/after/review--desktop.png).
- **E3-03:** robot-check phases leave Scoreboard Yellow: maintenance (muted, dashed), check
  (a primary tint) and scoring (solid primary) read as one progression. Yellow now marks only
  "now": a line across today's grid with the time in a chip that stays beside the time axis
  as the grid scrolls (it was red). Words are no longer cut at any letter: titles wrap at
  words and hyphenate by the page's language. Browsers do not hyphenate capitalised words
  ("Registration"), so a column whose items share it side by side grows until each lane is at
  least 96 px. [Planner](screenshots/polish/after/planner--desktop.png) ·
  [now line](screenshots/polish/after/planner-now--desktop.png) ·
  [dark](screenshots/polish/after/planner-now--desktop-dark.png). Not done: the Lunch block
  across the Visitors column is a data choice (it covers every column) and stays.
- **E3-04:** board lanes are as wide as what they hold. A category without tables is one
  line ("RM-E · No tables yet · Add table") instead of a grey slab and a "+" column; the
  divider fits its label, so "Unsorted" no longer breaks. Schedule conflicts show on the cards
  they concern: a team without a table on its card, a table without a judge (or inactive, or
  of another category) on the table, each with a ⚠ and its reasons. In the conflict list,
  "Show on the board" scrolls to the first affected card and pulses its outline.
  [Assignments](screenshots/polish/after/assignments--desktop.png).
- **E3-05:** the event navigation reads Overview | Set up | Run | Publish: named groups for
  screen readers and as headings in the phone menu, dividers on the desktop row. "Review
  scores" and "Live results" are one "Open" menu, so the row fits at 1280 px without fading.
  [Desktop](screenshots/polish/after/event-nav--desktop.png) ·
  [phone](screenshots/polish/after/event-nav--phone.png).

| ID    | Task                     | Acceptance criteria                                                                              | ANI | Priority |
| ----- | ------------------------ | ------------------------------------------------------------------------------------------------ | --- | -------- |
| E3-01 | State-led dashboard      | Today's timeline, sheets waiting and next gate first; no link cards that repeat the nav          | 78  | P2       |
| E3-02 | Smart defaults           | Review opens on today's event and the first filter with items; empty states name what comes next | 77  | P2       |
| E3-03 | Planner polish           | No mid-word breaks; check phases not in Scoreboard Yellow; a "now" line                          | 74  | P2       |
| E3-04 | Assignments board        | Lanes sized to content; conflicts shown on their cards                                           | 79  | P2       |
| E3-05 | Grouped event navigation | Setup / Run / Publish groups; nothing cut at 1280 px                                             | 83  | P3       |

### E4 – Beyond paper

| ID    | Task                  | Acceptance criteria                                                       | ANI | Priority |
| ----- | --------------------- | ------------------------------------------------------------------------- | --- | -------- |
| E4-01 | Installable app       | Manifest, icon set, `theme-color`; wake lock and haptics on the stopwatch | 81  | P2       |
| E4-02 | Print as collateral   | Team QR on parking labels; table-card style; category band                | 80  | P2       |
| E4-03 | Share cards           | OG image per event and category                                           | 81  | P3       |
| E4-04 | Digital-only features | Floor map, schedule drift, follow a team (consent decision first)         | —   | P3       |

**Built.**

- **E4-01:** the app has its own icon (a white J with a Scoreboard Yellow dot on Field Blue,
  drawn as one SVG; PNGs at 180, 192 and 512 plus a maskable 512, and a new favicon.ico), a
  manifest (standalone) and a `theme-color` for each appearance, so the browser bar matches
  the page. Chromium reports no installability errors. On the stopwatch, Start and Stop are
  felt (two different vibration patterns) and the screen stays on while a run is timed (Screen
  Wake Lock, taken again when the page comes back). Both do nothing where the browser lacks
  them. [Icons](screenshots/polish/after/app-icon.png).
- **E4-02:** a parking label is event collateral. A black category band runs to the page
  edge (the code readable across the hall), the team name sits in the middle, and the footer
  holds the event, the app mark and, while the event is public, a QR code to the team's row in
  its category's live ranking. That row is marked (a Field Blue edge, `aria-current`) and
  scrolled into view. New layout "Table card": the label twice on one A4, the top half upside
  down, so the page folds into a card that stands and reads from both sides. Found on the way:
  a live link that named its category never loaded the ranking until the next live revision.
  It now loads at once. [Sheet](screenshots/polish/after/print-label--sheet.png) ·
  [table card](screenshots/polish/after/print-label--table-card.png) ·
  [the QR code's target](screenshots/polish/after/live-team--phone.png).
- **E4-03:** share cards. A link to a live page now previews with a picture in chat apps and
  social networks. The card for the event shows its name, venue and season. A category's card
  shows its code and name and, once its ranking is official, the podium. The cards are drawn in
  the browser on a canvas with the app's own font, 1200 × 630, and stored on the server (new
  collection `share_cards`, written only through `POST /api/events/{id}/share-cards` by
  managers and admins, readable while the event is public, read-only once archived). The
  server answers `/live/{id}` with the app's page and that event's (or `?category=`'s) title,
  description and card in its head; drafts stay plain. Cards are made under Public results
  ("Update share cards"), and a category's card is redrawn when its ranking is published. A
  generic card (`og-default.png`) covers events without one.
  [Event card](screenshots/polish/after/share-card--event.png) ·
  [podium card](screenshots/polish/after/share-card--podium.png) ·
  [panel](screenshots/polish/after/share-cards--panel.png).
- **E4-04:** three things paper cannot do. **Schedule drift:** the round on now projects its end
  at the pace so far against its planned scoring run ("~60 min behind · Ends ~18:26", within
  5 minutes "On time"); rounds now carry their planned length (`scoring_minutes`). **Floor
  map:** the day panel shows every table with its state (scoring, sheet returned, up next,
  done), the team at it and its progress; a table two or more games behind the best table of
  its round is marked. **Follow a team:** a star on the live ranking pins the team above it,
  with its place. Decided 2026-12-03: pinning only, kept on the device (no account, nothing
  sent); no notifications, so no consent question. Also fixed: share-card mocks missing from
  the live view tests (unhandled rejections since E4-03).
  [Home](screenshots/polish/after/home-floor--desktop.png) ·
  [following](screenshots/polish/after/live-follow--phone.png).

## 7. Open questions

- Is there a test event or rehearsal date that gate 2 can target?
- ~~Web notifications for "follow a team"?~~ Decided 2026-12-03: pinning on the device only,
  no notifications.
- Do the D-series follow-ups (rounds form reset, flaky specs) go ahead of E2? `ranking.spec.ts`
  failed once more in this work, as that follow-up predicts.
- ~~Bundle the full Inter build for the slashed zero and disambiguation?~~ Decided
  2026-12-03: no; the fontsource subset stays.
