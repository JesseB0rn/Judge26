# Design & UX review (D1 – D6)

> **Archived.** All milestones here are done. Status, open gates and follow-ups are tracked in the
> central [ROADMAP.md](../../ROADMAP.md); this file keeps the findings (ANI-01 – ANI-61), their
> evidence and the D-series acceptance criteria that tests and code comments cite.

**Document type:** Improvement roadmap from a design review\
**Reviewed:** `main` at `70f9aa3` (after M11), 2026-12-01\
**Benchmark:** Apple Human Interface Guidelines (HIG), June–October 2026 edition\
**Scope:** The whole web app (`apps/web`) for every role: public visitor, judge, head judge,
event manager and administrator

This roadmap lists the **areas in need of improvement (ANI)** found in the review, with
screenshots, measurements and the guideline each one breaks. They are grouped into six
milestones, **D1 – D6**, in the same format as the [requirements archive](../archive/requirements-m0-m11.md): every task
has an ID, acceptance criteria and a test.

**Continued in** [`polish-review.md`](polish-review.md): crafted interactions and an
"expensive" feel (ANI-70 onward, milestones E1 – E4).

## 1. How the review was done

| Item           | Detail                                                                                                                                                                                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build          | `pnpm dev` + `pnpm seed` (demo event "WRO Demo Final 2026")                                                                                                                                                                                                                                                 |
| Viewports      | Desktop 1280 × 800, tablet 768 × 1024, phone 390 × 844 (@2x)                                                                                                                                                                                                                                                |
| Roles          | Public, `admin`, `headjudge`, `judge` demo accounts                                                                                                                                                                                                                                                         |
| Coverage       | 39 routes, 66 captures, plus a head judge walk through *pick a table → robot check → score sheet*                                                                                                                                                                                                         |
| Probes         | Measured in the browser on every capture: interactive targets under 44 px (touch) or 28 px (desktop), text under 12 px, controls without an accessible name, horizontal overflow, `<title>`, response to `prefers-color-scheme: dark`, the computed focus style. Contrast is computed from the theme tokens. |
| Guidelines     | HIG pages cited as `file › heading`, from the HIG reference set: accessibility, typography, color, dark mode, layout, tab bars, toolbars, buttons, segmented controls, lists and tables, alerts, feedback, loading, entering data, writing, design principles                                                |
| Reproduce      | [`capture.mjs`](capture.mjs) (instructions in its header)                                                                                                                                                                                                                                                   |

**What applies.** Judge26 is a web app, so HIG platform components (UIKit tab bars, menu bar)
do not apply literally. The design principles and foundations (accessibility, color,
typography, layout, writing) apply in full. Judges and head judges work on **phones and
tablets at the competition table**, so the iOS/iPadOS touch rules (target sizes, reach,
tab-bar navigation) are used as the benchmark for those screens. Event managers and admins
work mostly on **laptops**, so the macOS desktop values apply there.

**Not in evidence.** The yellow `development` badge and the Vue devtools pill at the bottom of
the screenshots appear only in development builds. Screens with real accounts from the
local database (Users, Audit log, Emails) are described but not included as screenshots.

## 2. Summary

**Rating: Needs work** (2 Critical, 10 High).

The app's thesis is clear and good: *one tool from setup to the score sheet to the public
ranking*. The competition-floor screens show it best. The "You are judging at **Table 1**"
card, the pinned **TOTAL** on the score sheet and the 48 px Yes/No/± controls are the parts
people will remember, and they are close to right.

Everything around those moments is a stock component kit. The theme is the unchanged
shadcn "neutral" palette (every token has chroma 0). The header was built for a laptop and
stacks into three rows on a phone. Most admin-side controls are 28–32 px tall on touch. The
planner shrinks text to 6 px. Dark mode is defined but never switched on.

The most important fixes are about access and orientation: touch targets, the text floor,
non-text contrast, a phone navigation model, and dead ends in the judge flow.

### What works (keep it)

- **Judge controls are sized for fingers.** Score-sheet buttons are 48 px tall
  (`ScoreGameView`), above the 44 pt default
  (`accessibility.md › Mobility`).
- **Every control has an accessible name.** 0 unnamed interactive elements in 66 captures;
  icon-only buttons carry labels such as "Actions for team Bot Builders".
- **Status says what happens next.** "Waiting for the release: The score sheet opens when
  the head judge releases the round…" (`feedback.md`: *"Show people when a command can't be
  carried out and help them understand why"*).
- **The Setup checklist** (M11) gives counts, done state and a link into each step.
- **Live status pill** "Live · updated 16:29:21" shows status in place, not in an alert.
- `lang` follows the chosen language. `MarqueeText` respects `prefers-reduced-motion`. Live
  regions exist (4 on the score sheet).
- **Step-by-step mode** on the score sheet is good progressive disclosure for a new judge.

## 3. User flows

Flows are marked with the ANI that affects each step. 🔴 = Critical/High, 🟠 = Medium.

### 3.1 Judge: from sign-in to a submitted score sheet

```mermaid
flowchart TD
  A[Sign in<br/>/login] --> B[Dashboard /]
  B -->|tap Judging| C{Assigned to a table?}
  C -- no --> C1["'You are not assigned to a table yet.'<br/>Refresh button, no next step 🔴 ANI-20"]
  C1 -->|tap Refresh, again and again| C
  C -- yes --> D[Judging queue<br/>/judging?seat=…]
  D -->|Up next: Check| E[Robot check<br/>/judging/rounds/:id/check]
  E -->|Confirm check · Next team ×3<br/>footer covers content 🟠 ANI-24| E
  E -->|tap 'My games'| D
  D -->|tap team| F[Score sheet<br/>/judging/games/:id]
  F --> G{Round released?}
  G -- no --> G1["Locked sheet: banner + disabled controls<br/>main button = 'Back to my games' 🟠 ANI-14<br/>no live update 🟠 ANI-21"]
  G1 -->|go back, Refresh queue| D
  G -- yes --> H[Enter criteria<br/>first criterion below the fold on a phone 🟠 ANI-22]
  H --> I[Submit] --> D
  F -.->|"Judging" not marked current 🟠 ANI-12| F
  X[Link to another table's game] --> X1["Red error 'This game is not assigned to you.'<br/>🔴 ANI-20"]
```

Screens: [queue](screenshots/judge-queue--phone.png) ·
[robot check](screenshots/judge-robot-check--phone.png) ·
[score sheet, top](screenshots/judge-score-top--phone.png) ·
[score sheet, scrolled](screenshots/judge-score-scrolled--phone.png) ·
[not assigned](screenshots/judge-judging--phone.png) ·
[wrong game](screenshots/judge-game--phone.png)

### 3.2 Head judge: release a round and review sheets

```mermaid
flowchart TD
  A[Judging] -->|no seat yet| B[Judge at a table<br/>/judging/tables]
  B -->|tap Table 1| C[Judging queue]
  C -->|Checks| D[Checks<br/>/judging/checks]
  D -->|"Release for scoring" while table 'Not ready'<br/>native confirm() 🔴 ANI-30| E[Round released]
  E --> F[Judges score; head judge refreshes by hand 🟠 ANI-21]
  F -->|Review in header| G[Review<br/>/review]
  G -->|three rows of filter chips; Refresh| H[Sheet detail] -->|Approve / Return| G
```

Screens: [tables](screenshots/hj-tables--phone.png) · [checks](screenshots/hj-checks--phone.png) ·
[review](screenshots/review--desktop.png)

### 3.3 Event manager: set up an event

```mermaid
flowchart LR
  A[Events] -->|New event| B[Draft event → Setup]
  B --> C[Days<br/>on Overview, one-tap delete 🔴 ANI-30<br/>clipped times 🔴 ANI-31]
  B --> D[Categories & rulesets<br/>cryptic meta 🟠 ANI-35]
  D --> E[Rounds]
  B --> F[Teams] & G[Staff / Judges]
  E & F & G --> H[Assignments board<br/>dense, rotated labels 🟠 ANI-33]
  H --> I[Planner<br/>6 px text 🔴 ANI-02<br/>ambiguous unplaced list 🟠 ANI-34]
  I --> J[Publish]
  J --> K[Print center] & L[Public results]
```

On a phone every step in this flow starts below ~370 pt of header (🔴 ANI-10), and the event
navigation hides 11 of its 14 items off-screen (🟠 ANI-13). Screens: [setup](screenshots/ev-setup--desktop.png) ·
[overview](screenshots/ev-overview--desktop.png) · [categories](screenshots/ev-categories--desktop.png) ·
[assignments](screenshots/ev-assignments--desktop.png) · [planner](screenshots/ev-planner--desktop.png)

### 3.4 Spectator: follow the ranking

```mermaid
flowchart LR
  A[Live results /live] --> B[Event /live/:id]
  B -->|"header + 3 rows of category pills<br/>ranking starts at ~680 pt of 844 🔴 ANI-40"| C[Ranking table<br/>'Time of b…' cut off 🟠 ANI-36]
  B -->|TV mode| D[TV /live/:id/tv<br/>11.5 px headers on a wall display 🔴 ANI-05]
```

Screens: [live, phone](screenshots/live-event--phone.png) · [TV](screenshots/live-tv--desktop.png)

## 4. Findings

Severity follows the review scale: **Critical** = an accessibility failure, or a screen
unusable on some devices; **High** = real friction or poor legibility; **Medium** =
suboptimal pattern or inconsistency; **Low** = polish. Roadmap priority: Critical → P0,
High → P1, Medium → P2, Low → P3.

### Lens 1 – Accessibility

#### ANI-01 · Critical · Touch targets below the minimum outside the judge screens

- **What:** The shared primitives are desktop-sized: `Button` default `h-8` (32 px), `sm`
  `h-7` (28 px), `icon-xs` `size-6` (24 px); `Input` `h-8`
  (`apps/web/src/components/ui/button/index.ts:24-32`, `ui/input/Input.vue:28`). At 390 px
  the probe counted **30–60 targets under 44 px per event page** (Categories 60,
  Assignments 57, Scoring 56). On every page the header contributes 7: Language 57×28,
  Sign out 90×28, View as 36×28, nav links 32 high. Assignments row menus are **24×24**,
  publication checkboxes **20×20**, planner checkboxes **16×16**.
- **Why:** `accessibility.md › Mobility`: *"Offer sufficiently sized controls."* iOS/iPadOS
  default 44×44 pt, minimum 28×28 pt; *"Consider spacing between controls as important as
  size."* Head judges and managers use these pages on tablets at the venue.
- **Fix:** Add a coarse-pointer size step to the primitives instead of fixing page by page:
  `pointer-coarse:h-11` on `Button` (default/outline/ghost), `pointer-coarse:size-11` on
  icon sizes, `pointer-coarse:h-11` on `Input`/`Select`, and a 44 px hit area
  (`after:absolute after:-inset-2`) on checkboxes and row menus. Keep desktop density.
- Evidence: [assignments, phone](screenshots/ev-assignments--phone.png),
  [dashboard, phone](screenshots/admin-dashboard--phone.png).

#### ANI-02 · Critical · Planner text shrinks to 6 px

- **What:** `fitText` (`apps/web/src/modules/planner/fitText.ts`) shrinks block text until it
  fits. On the demo schedule at 1280 px: **24 elements at 6 px, 12 at 7 px, 3 at 7.5 px, 12
  at 10.5 px**. Hour labels are 11 px (`PlannerBoard.vue:787`), the legend 9 px
  (`PlannerBoard.vue:826`). The round blocks ("R1 · Check ⚠ 09:40–09:50 · Round 1") cannot
  be read.
- **Why:** `typography.md › Best practices`: *"Use font sizes that most people can read
  easily."* `accessibility.md › Vision`: minimum 11 pt (iOS) / 10 pt (macOS).
- **Fix:** Set the floor of `fitText` to 11 px. Below that, show the title only, truncated
  with an ellipsis; time and place go to the tooltip and the inspector. Raise hour labels to
  12 px and the legend to 12 px. Optionally add a zoom control (the planner already has a
  "Columns" control).
- Evidence: [planner detail](screenshots/planner-detail--desktop.png),
  [planner](screenshots/ev-planner--desktop.png).

#### ANI-03 · High · Non-text contrast: input borders, focus ring, muted on muted

- **What** (computed from `apps/web/src/assets/main.css`):

  | Token pair                                         | Value                 | Ratio      | Needed |
  | -------------------------------------------------- | --------------------- | ---------- | ------ |
  | `--input` / `--border` on white (field outline)    | `#e5e5e5`             | **1.26:1** | 3:1    |
  | `--ring` on white (focus border)                   | `#a1a1a1`             | **2.58:1** | 3:1    |
  | `ring-ring/50` halo on white                       | ≈ `#d0d0d0`           | **1.54:1** | 3:1    |
  | `--muted-foreground` on `--muted` (subtitles in segmented controls, criterion rows) | `#737373` on `#f5f5f5` | **4.35:1** | 4.5:1  |

  Empty number fields on the score sheet are a grey box with no visible border.
- **Why:** `accessibility.md › Vision`: *"Strive to meet color contrast minimum standards"*
  (4.5:1 up to 17 pt); `color.md › Best practices`: *"Make sure all your app's colors work
  well in light, dark, and increased contrast contexts."* WCAG 1.4.11 sets 3:1 for control
  boundaries and focus indicators.
- **Fix:** `--muted-foreground: oklch(0.52 0 0)` (`#696969`, 5.49:1 on white, 5.04:1 on
  muted). `--input: oklch(0.64 0 0)` (`#8c8c8c`, 3.36:1) for form-field borders only; keep
  `--border` light for card dividers. Focus: `focus-visible:ring-2 ring-offset-2` in
  `--foreground` (≈18:1). Add `@media (prefers-contrast: more)` that darkens `--border` and
  `--muted-foreground` further.
- Evidence: [keyboard focus](screenshots/keyboard-focus--desktop.png),
  [score sheet](screenshots/judge-score-scrolled--phone.png).

#### ANI-04 · High · The dark appearance is defined but never applied

- **What:** `main.css` defines a full `.dark` palette and components use `dark:` classes,
  but nothing sets the `dark` class: `@custom-variant dark (&:is(.dark *))`. With the OS
  in dark mode the page body is still `oklch(1 0 0)` (white). Judges at a dim venue, or
  with Dark Mode as a setting, get a full-white screen.
- **Why:** `dark-mode.md › Best practices`: *"Ensure that your app looks good in both
  appearance modes"*, and *"Avoid offering an app-specific appearance setting."*
- **Fix:** `@custom-variant dark (@media (prefers-color-scheme: dark));`. Then check the
  hard-coded colors that bypass tokens: the amber `ViewAsBanner` and "Waiting for the
  release" callout, the green live pill, the planner block colors, chart colors. Contrast
  in dark is fine on the token level (`--muted-foreground` on background 7.66:1, on card
  6.94:1). TV mode stays dark on purpose (`dark-mode.md`: *"In rare cases, consider using
  only a dark appearance"*).
- Evidence: [OS dark, app light](screenshots/dark-scheme--desktop.png).

#### ANI-05 · High · TV display uses small print for a wall screen

- **What:** `TvRanking.vue:28,49,54` and `TvView.vue:361` size column headers,
  "provisional" and the school at `0.6em`–`0.65em`: **11.5 px** headers at 1280 px. The page
  is read from across a hall. Contrast is fine (slate-400 on slate-950 7.87:1); size is the
  problem.
- **Why:** `typography.md`: *"People need to be able to read your content at various viewing
  distances."* `designing-for-ipados.md › Ergonomics` and the tvOS-derived rule of thumb that
  distance multiplies the minimum.
- **Fix:** Floor all TV text at `0.8em` of a base that scales with the viewport
  (`clamp(20px, 1.6vw, 40px)`). Headers become small caps at 0.8em; "provisional" becomes a
  badge, not small colored text.
- Evidence: [TV](screenshots/live-tv--desktop.png).

#### ANI-06 · Medium · Keyboard path: no skip link, 14 stops of event navigation

- **What:** No skip link and no `#main` target. On an event page a keyboard user tabs through
  5 header links, 4 header controls and 14 event-nav links before reaching content. The
  focus style is the low-contrast ring from ANI-03.
- **Why:** `accessibility.md › Mobility`: *"Let people use the keyboard alone to navigate and
  interact with your app."*
- **Fix:** A "Skip to content" link as the first focusable element in `AppShell.vue`, a
  `<main id="main" tabindex="-1">` target, and focus moved to the page `h1` after each route
  change.

#### ANI-07 · Medium · Every page is called "Judge26"

- **What:** `document.title` is "Judge26" on all 39 routes. Browser tabs, history, and the
  screen-reader announcement on navigation are all the same. A manager with Planner, Print
  and Review open in three tabs cannot tell them apart.
- **Why:** Judgment, backed by WCAG 2.4.2 (Page Titled). Related: `layout.md`, order content
  by importance.
- **Fix:** `meta.title` (i18n key) on each route and an `afterEach` in `router/index.ts`:
  `Planner · WRO Demo Final 2026 · Judge26`.

### Lens 2 – Navigation and platform conventions

#### ANI-10 · High · The phone header takes a fifth to two fifths of the screen

- **What:** At 390 px the header stacks into three rows: brand alone, then utilities
  (language, environment, view as, sign out), then navigation. That is **≈160 pt of 844
  (19 %)** on every page. On event pages the event title, badge, actions and event nav
  follow, and the first content starts at **≈370 pt (44 %)**. On the public live page the
  ranking starts at **≈680 pt**. Navigation sits at the top, out of one-handed reach.
- **Why:** `tab-bars.md › Best practices`: *"Prefer a tab bar for navigation"* (iPadOS
  section) and *"Use the appropriate number of tabs"*; `layout.md › Best practices`: *"Order
  content by relative importance."*
- **Fix:** Below 640 px:
  1. A bottom tab bar (fixed, `env(safe-area-inset-bottom)` padding) with the role's top
     places, single-word labels plus Lucide icons: Judge → *Judging · Events · Live*; Head
     judge → *Judging · Review · Events · Live*; Admin → *Review · Events · Live · Admin*.
  2. Language, View as and Sign out move into one account menu button (avatar initials)
     in a single 44 pt top row with the brand.
  3. The event header collapses on scroll to the event name plus the current section.
- Evidence: [dashboard, phone](screenshots/admin-dashboard--phone.png),
  [event, phone](screenshots/ev-overview--phone.png),
  [live, phone](screenshots/live-event--phone.png).

#### ANI-11 · High · Solid black means five different things

- **What:** A filled foreground-colored pill is used for: the current global nav item
  ("Events"), a selected filter chip ("All", "RoboMission Junior"), primary buttons ("Add
  day", "New event", "Generate schedule"), the **Published** status badge, the "You are
  judging at" card and the "Scoring" blocks in the planner. The current event section,
  meanwhile, is shown with an underline, and segmented controls with a white raised tab.
  Three "current" styles, one color for five meanings.
- **Why:** `color.md › Best practices`: *"Avoid using the same color to mean different
  things."* `buttons.md › Best practices`: *"Use style — not size — to visually distinguish
  the preferred choice."*
- **Fix:** Reserve the solid fill for the primary action, at most one per view. Current
  navigation: weight plus underline or tinted background, always with `aria-current`, the
  same in the global and the event navigation. Filters: the segmented-control style already
  used for "Rankings / Schedule". Status: tinted semantic badges (green Published, neutral
  Draft, muted Archived). This also gives the product its one accent color (ANI-60).
- Evidence: [event overview](screenshots/ev-overview--desktop.png),
  [review](screenshots/review--desktop.png), [live, phone](screenshots/live-event--phone.png).

#### ANI-12 · Medium · Location is lost on sub-pages; a non-current item looks current

- **What:** On `/judging/games/:id` and `/judging/rounds/:id/check` no navigation item is
  current: the judge is inside "Judging" but nothing says so. On the admin dashboard
  "Review" is drawn semibold and darker than "Events" / "Live results", so it reads as
  selected although the dashboard is shown.
- **Why:** `tab-bars.md › Best practices`: *"If you hide the tab bar, people can forget which
  area of the app they're in."* The same applies to an unmarked one.
- **Fix:** Mark the current item by route prefix (`/judging*` → Judging, `/review*` →
  Review), as M11-19 did for events. Give work queues their emphasis with a count badge
  ("Review 2") instead of a heavier font.
- Evidence: [robot check](screenshots/judge-robot-check--phone.png),
  [dashboard](screenshots/admin-dashboard--desktop.png).

#### ANI-13 · Medium · Event navigation on a phone: 3 of 14 items visible

- **What:** At 390 px the event nav shows "Overview · Setup | Categories · Teams · Staff"
  and cuts off the rest without a fade or arrow. Assignments, Planner, Print, Public
  results, Messages, Activity, Review scores and Live results are off-screen. (M11-B N6
  noted it; the scroll-into-view fix only helps for the current item.)
- **Why:** `tab-bars.md › Best practices`: *"Avoid overflow tabs."*
  `layout.md › Best practices`: *"Keep functionality the same as size classes change."*
- **Fix:** Below 640 px, replace the row with a section picker: a full-width button
  "Section: Setup ▾" that opens a sheet listing the four groups from `eventSections()`.
  Keep the row at tablet width and up, with an edge fade (`mask-image`) when it scrolls.
- Evidence: [event, phone](screenshots/ev-overview--phone.png).

#### ANI-14 · Medium · Two "back" controls, and the prominent one is the wrong action

- **What:** The score sheet and the robot check have "← My games" at the top and a sticky
  **"Back to my games"** at the bottom in the primary (black) style. On a locked sheet,
  leaving is the most prominent thing on the screen.
- **Why:** `toolbars.md › Best practices`: *"Use the standard Back and Close buttons"*;
  `buttons.md › Best practices`: *"Assign the primary role to the button people are most
  likely to choose."*
- **Fix:** One back control, top leading. The sticky bottom bar holds the step action only:
  *Submit* / *Next team*, or, on a locked sheet, a status line "Waiting for release ·
  updates automatically" and no button.
- Evidence: [score sheet, top](screenshots/judge-score-top--phone.png),
  [tablet](screenshots/judge-score--tablet.png).

### Lens 3 – Competition-floor flows (judge and head judge)

#### ANI-20 · High · Dead ends without a way forward

- **What:** (a) A judge without a table sees "You are not assigned to a table yet." with a
  Refresh button and nothing else: no event, no head judge to ask, no schedule. (b) Opening
  a game from another table shows a red error, "This game is not assigned to you.", with
  only "← My games". (c) Robot check on a round without a check: "This round has no robot
  check at your table."
- **Why:** `feedback.md › Best practices`: *"Show people when a command can't be carried out
  and help them understand why."* `writing.md`: empty screens invite the next action.
  Principle *Agency*: people can recover from mistakes.
- **Fix:** (a) Name the event(s) the judge is staff of, the head judge to contact, and when
  the first round starts; update live when the assignment happens (ANI-21). (b) Neutral
  tone, not red: "Bot Builders plays at Table 2 (Jo Judge). Open your table." with a link.
  (c) Link to the round's score sheets.
- Evidence: [not assigned](screenshots/judge-judging--phone.png),
  [wrong game](screenshots/judge-game--phone.png).

#### ANI-21 · Medium · Manual Refresh where the data is live elsewhere

- **What:** Judging, Judge at a table, Checks, Review and the Assignments board ("Reload")
  each have a Refresh button. The judge waits for the release and the head judge waits for
  submissions by tapping it. The live pages already subscribe to realtime updates
  (`modules/live/api.ts`, `modules/board/api.ts`).
- **Why:** `feedback.md › Best practices`: *"Consider integrating status feedback into your
  interface."* `loading.md › Best practices`: *"Show something as soon as possible."*
- **Fix:** Subscribe to the round, game and seat records on those views. Replace the
  Refresh button with the live status pill ("Live · updated 16:29") already used on public
  pages. Keep a refresh in an overflow menu for recovery.

#### ANI-22 · Medium · On a phone the first criterion starts below the fold

- **What:** On 390 × 844 the score sheet shows: back link, team header with total, program
  card, release callout, Scored/Disqualified/Absent, timer, List/Step toggle. The first
  criterion ("Flag raised") is at **≈ 820 pt**, under the sticky footer. On a released sheet
  (no callout) it is still ≈ 700 pt.
- **Why:** `layout.md › Best practices`: *"Order content by relative importance."*
- **Fix:** Merge the program into the team header as one line ("Program: none ✎"). Put
  outcome (segmented) and time on one row. Move the List/Step toggle into the header menu.
  Target: the first criterion visible without scrolling at 390 × 844 on a released sheet.

#### ANI-23 · Medium · Score rows do not align

- **What:** Yes/No rows put the points on the right of the buttons. Counter rows put them
  after "× 1", or on a line of their own under the stepper ("Robot touched during the run →
  0"). The number field shows nothing while the row shows 0. A judge scanning down cannot
  read the points column.
- **Why:** `layout.md`: alignment and grouping that show structure. Craft principle.
- **Fix:** A fixed trailing points column (tabular numerals, right-aligned, 3ch) in every
  criterion row. The unit text ("blocks × 5") goes under the control. Show `0` in the
  field.
- Evidence: [score sheet, scrolled](screenshots/judge-score-scrolled--phone.png).

#### ANI-24 · Medium · Robot check: footer covers content, team chips clip

- **What:** The sticky Previous / Next team bar sits over the program help text and the
  documents section. The content has no bottom padding for it. The team chips row clips
  "3 Gear G…" without a scroll cue. The monospace program placeholder truncates ("Name of
  the progra"). "Score" (outline, play icon) and "Confirm check" (primary) sit next to each
  other although scoring is locked until the release.
- **Why:** `lists-and-tables.md`: *"Consider ways to preserve readability of text that might
  otherwise get clipped or truncated."* `buttons.md`: style shows the preferred choice.
- **Fix:** `padding-bottom: calc(footer + env(safe-area-inset-bottom))`. Use the footer's
  "1 / 3" as the team switcher and drop the chip row on phones. Placeholder in the UI
  font: "Program name". Hide or disable "Score" until released, with the reason.
- Evidence: [robot check](screenshots/judge-robot-check--phone.png).

#### ANI-25 · Low · Judging header: actions before context

- **What:** Checks, Switch table and Refresh wrap into two rows of outline buttons *above*
  "You are judging at Table 1".
- **Fix:** Table card first. Switch table becomes a link on the card. Checks and Refresh go
  into a toolbar overflow (`toolbars.md`: *"Group navigation controls and critical
  actions … in dedicated, familiar, and visually distinct sections"*).
- Evidence: [queue](screenshots/judge-queue--phone.png).

### Lens 4 – Interaction: setup and administration

#### ANI-30 · High · Destructive actions: one-tap delete here, browser confirm() there

- **What:** The trash icon next to a competition day deletes it at once, with no
  confirmation and no undo (`events/components/CompetitionDays.vue:35`). It sits next to two
  time fields on the Overview page. Elsewhere, 21 calls to the browser's native `confirm()`
  guard actions (e.g. `RobotCheckView.vue:130`, `ChecksView.vue:121`,
  `EventBoard.vue:125,154,189`). Those dialogs have the browser's generic OK/Cancel buttons,
  can't be styled or localized, and a browser can suppress them.
- **Why:** `feedback.md › Best practices`: *"Warn people when they initiate a task that can
  cause data loss that's unexpected and irreversible."* `alerts.md › Best practices`:
  *"Avoid using OK as the default button title unless the alert is purely informational"*
  and *"If there's a destructive action, include a Cancel button."* Also *"Avoid displaying
  alerts for common, undoable actions."*
- **Fix:** One `ConfirmDialog` (reka-ui `AlertDialog`) with a specific title and a verb
  button ("Delete day 2?", "Delete day" / "Cancel"). Use it for irreversible actions:
  deleting a day with rounds, releasing a round with unchecked tables, deleting a table.
  Reversible ones (relabel, moving tables) use an undo toast instead (vue-sonner is
  already in the bundle).
- Evidence: [overview](screenshots/ev-overview--desktop.png).

#### ANI-31 · High · Time fields clip their value and use the wrong clock

- **What:** The day window fields render "08:00 AI" and "06:00 PI": the AM/PM is cut, at
  1280 px and at 390 px. They follow the browser's 12-hour format while the rest of the app
  shows 24-hour times ("Day 1 09:40", "08:00–08:45").
- **Why:** `typography.md`: *"Keep text truncation to a minimum."* `writing.md`: consistent
  language.
- **Fix:** Use one time field component with the hour cycle taken from the app language
  (`Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hourCycle`), and a
  minimum width for its longest value (`min-w-[8.5rem]`).
- Evidence: [time fields](screenshots/time-clipping--desktop.png).

#### ANI-32 · Medium · Overview mixes reading and editing

- **What:** The Overview tab is half an empty "Details" card and half an editor (add-day
  form with Date, Label, Starts, Ends). Overview should answer "where does this event
  stand?". It doesn't show team counts, setup progress, next round or open reviews.
- **Fix:** Read-only Overview: dates, venue, counts, setup progress ("6 of 8 steps"), next
  scheduled round, sheets waiting for review, each linking to its place. The day editor
  moves to the Setup step "Competition days" (inline or a sheet).
- Evidence: [overview](screenshots/ev-overview--desktop.png), [setup](screenshots/ev-setup--desktop.png).

#### ANI-33 · Medium · Assignments board density

- **What:** Category columns label themselves in **rotated 90° text**. The toolbar row reads
  "Tables, judges and teams · Edit [All rounds] · Each later round rotates… · Table names
  [Table 1, Table 2, …] · Relabel all · Reload" and wraps. "Edit" is a label, not a button.
  The schedule check lists **8 conflicts in red text**, most of them two causes repeated per
  team and round. Row menus are 24 × 24.
- **Why:** `lists-and-tables.md`: *"Keep item text succinct."* `alerts.md`: *"Use a caution
  symbol sparingly."* Simplicity principle.
- **Fix:** Horizontal category headers. Rename the round picker "Round: All rounds". Move
  Relabel/Reload into a ⋯ menu. Group conflicts by cause with one fix each: "5 games have
  no table → Assign teams", "3 games have no judge → Assign a judge to Table 1". Neutral text
  with a single warning icon per group.
- Evidence: [assignments](screenshots/ev-assignments--desktop.png).

#### ANI-34 · Medium · Planner: unplaced list is ambiguous, instructions crowd the canvas

- **What:** "Not yet placed" lists "R1 Check, R1 Scoring, R2 Check…" three times, once
  per category, with nothing to tell the categories apart. A 50-word instruction paragraph
  and a full-width pink "3 warnings" bar sit above the canvas. The bar is collapsed: it
  does list each warning with a link to its block, but only once opened, so the screen
  shows an alarm without its content.
- **Fix:** Group unplaced blocks under category headings (code + color). Move the
  instructions behind a "?" popover, shown expanded only on first visit. Open the warnings
  bar by default when there are three or fewer, and use the neutral callout style with one
  warning icon instead of a full pink bar.
- Evidence: [planner](screenshots/ev-planner--desktop.png).

#### ANI-35 · Medium · Category grid: cryptic metadata, repeated labels

- **What:** Each category shows "2–3 · 11–15 · ∞" with no labels. Round cells read
  "R1 Round 1". Every row repeats four actions (Ranking, Rules, Edit, ⋯).
- **Why:** `writing.md`: names come from what people recognize. `lists-and-tables.md`:
  *"Use descriptive column headings."*
- **Fix:** "Team 2–3 · Age 11–15 · No limit" (or column headings). Round cells show the
  name once, with time or "not timed". Make the row a link to the category, and keep Edit
  plus ⋯.
- Evidence: [categories](screenshots/ev-categories--desktop.png).

#### ANI-36 · Medium · Tables overflow on phones without a cue

- **What:** Live ranking and category ranking cut the "Time of best" column ("Time of b").
  The category page's segmented control overflows the viewport by 17 px. The Users table
  (screenshot withheld) cuts the Roles column to "Ad", "Ju", "Ev".
- **Why:** `lists-and-tables.md › Best practices`: *"Consider ways to preserve readability of
  text that might otherwise get clipped or truncated."*
- **Fix:** At compact widths render rankings as rows: rank · team (+ provisional badge) ·
  total, with best and time on a second line. Users: name + email, roles as a count badge
  that opens the detail. Segmented control: let it scroll or become a select below 400 px.
- Evidence: [category ranking, phone](screenshots/cat-ranking--phone.png),
  [live, phone](screenshots/live-event--phone.png).

#### ANI-37 · Low · Event list lacks the deciding information

- **What:** Events show name, season and status, but no dates or venue. Rows have no
  chevron or hover affordance, and archived test events mix with live ones.
- **Fix:** Add a date range column, default sort by start date, group or filter "Upcoming ·
  Drafts · Archived", and add a trailing chevron.

### Lens 5 – Public and live

#### ANI-40 · High · The spectator page puts the ranking below the fold

- **What:** On a phone: three header rows with a primary-styled **Register** button (a
  spectator does not register), then title, live pill, TV mode, then **four category pills
  wrapping onto three rows**, then a segmented control. The ranking starts at ≈ 680 pt of 844.
- **Why:** Purpose principle: what is this screen for? `layout.md`: order by importance.
  `buttons.md`: primary style for the most likely action.
- **Fix:** Public header = brand + language only ("Sign in" as a text link in a menu).
  Categories as a single horizontally scrolling segmented control or a picker, remembered
  per visitor. Hide TV mode on compact widths. The ranking (ANI-36 rows) starts above
  ~300 pt.
- Evidence: [live, phone](screenshots/live-event--phone.png).

#### ANI-41 · Medium · TV ranking reads as wrong without its rule

- **What:** Rank 1 has total 195, rank 2 total 205. The ranking is by best run, but nothing
  on the screen says so, and Total is the last and visually strongest column.
- **Fix:** Bold the ranked column, or caption "Ranked by best run · tie-break: time". Put
  the ranked value right after the team name.
- Evidence: [TV](screenshots/live-tv--desktop.png).

### Lens 6 – Writing, consistency and craft

#### ANI-50 · Medium · Same thing, different names and formats

- **What:** "Review" vs "Review scores ↗"; "Live results" vs "Public results" vs "Live
  ranking" vs "TV mode"; "Judging" vs "My games"; "Reload" vs "Refresh". Dates: "2026-11-14"
  (Review) vs "Sat, 13 Jun 2026" (Overview) vs "Day 2 · 09:40" (judging). Times: 12-hour in
  inputs, 24-hour in text (ANI-31).
- **Why:** `writing.md › Best practices`: *"Give clear guidance and use consistent language
  throughout processes with multiple steps"*; *"Adopt capitalization rules … then apply them
  consistently."*
- **Fix:** A glossary section in `docs/specifications/i18n.md` (one term per concept, per
  locale). All dates through `shared/format.ts` (`formatDay`, `formatTimeRange`). Add a
  lint rule or unit test that fails on raw ISO dates in templates.

#### ANI-60 · Medium (craft) · No point of view, and fonts loaded twice

- **What:** The theme is the stock shadcn-vue "neutral" palette: every token has chroma 0
  and the default radius is `0.625rem`. Nothing in the visual language says "robot
  competition" or "Judge26". Inter is loaded twice: `@import` from Google Fonts
  (`main.css:1`) and `@fontsource-variable/inter`. The first is an extra render-blocking
  request that sends every visitor's IP to Google. The public pages are used by children
  and parents.
- **Why:** Principle *Responsibility* (act in people's best interest) and *Craft*.
  `branding.md`: identity lives in color, type and a few defining moments, while
  navigation and controls stay familiar.
- **Fix:** Delete `main.css:1`. Introduce **one** accent with a meaning: "live / at the
  table" (live pill, "You are judging at", current table, the TOTAL box), with tinted
  status colors and a light and dark value checked ≥ 4.5:1. Use tabular numerals for all
  scores and times (`font-variant-numeric: tabular-nums`, partly done). The signature is
  the **table card + total** of the judge flow. Echo it in the TV view and the print
  center so the event looks like one system from table to wall.

**Decided and in place (D2-03):** two colors, each with one meaning.

| Token       | Name              | Light                 | Dark                   | Meaning                                                    | Contrast                                         |
| ----------- | ----------------- | --------------------- | ---------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| `primary`   | Field Blue        | `oklch(0.49 0.2 266)` #2a51cf | `oklch(0.72 0.14 266)` #7ba1fc | You can act here, you are here: primary actions, the current tab and section, selected chips | White on it 6.6:1; as text 6.6:1 (dark 7.9:1) |
| `highlight` | Scoreboard Yellow | `oklch(0.87 0.16 95)` #f5d240 | same                   | What is happening now: the score total, the table you judge at | Its ink `oklch(0.28 0.06 95)` on it 9.9:1      |

Why these: the blue is the competition table and the interface's tint, as iOS uses a tint
color for what is interactive. The yellow is the scoreboard. They sit almost opposite on
the color wheel (266° and 95°), so the "now" moments stand out against everything you can
press. Rules: yellow is always a fill with its ink, never text or a lone border on white
(1.48:1); blue never marks a status (positive statuses use the tinted `success` tone).
Trade-off: the yellow is near the amber `warning` tone; warnings stay pale callouts with an
edge and an icon, the highlight is a solid fill. Both are checked in
`apps/web/src/shared/__tests__/contrast.spec.ts`.

After: [judge queue](screenshots/after/judge-queue--phone.png) ·
[dark](screenshots/after/judge-queue-dark--phone.png) ·
[score sheet](screenshots/after/judge-score--phone.png)

#### ANI-61 · Low · Dashboards repeat the navigation instead of showing state

- **What:** The admin dashboard is four cards (Review, Events, Category library, Users)
  that duplicate the header, plus a "Your roles" chip. It doesn't show how many sheets wait
  or which event is today.
- **Fix:** State first: "2 score sheets waiting · WRO Demo Final 2026 today, Round 3 at
  09:40 · Testneues: setup 3 of 8". Links stay, as secondary.
- Evidence: [dashboard](screenshots/admin-dashboard--desktop.png).

## 5. Milestones

| Milestone | Name                    | ANI covered                    | Priority | Status |
| --------- | ----------------------- | ------------------------------ | -------- | ------ |
| D1        | Accessibility floor     | 01, 02, 03, 04, 05, 06, 07     | P0–P1    | Done   |
| D2        | Phone navigation model  | 10, 11, 12, 13, 14             | P1       | Done   |
| D3        | Competition floor       | 20, 21, 22, 23, 24, 25         | P1–P2    | Done   |
| D4        | Setup and admin clarity | 30, 31, 32, 33, 34, 35, 36, 37 | P1–P2    | Done   |
| D5        | Spectator experience    | 40, 41                         | P1–P2    | Done   |
| D6        | Voice and identity      | 50, 60, 61                     | P2–P3    | Done   |

Order: D1 first; it changes shared primitives, so later work is built on the right sizes and
tokens. D2 and D3 can run in parallel (shell vs. judging module). D6's accent color
(ANI-60) should be decided before D2 restyles the navigation (ANI-11).

### D1 – Accessibility floor

**Done.** Measured with [`capture.mjs`](capture.mjs) and guarded by the D1 tests in
`e2e/design/` and `apps/web/src/shared/__tests__/contrast.spec.ts`:

| Measure                                    | Before                          | After                                |
| ------------------------------------------ | ------------------------------- | ------------------------------------ |
| Touch targets < 44 px per page (390 px)    | 16–60 (event pages)             | 0 (planner time grid excepted, below) |
| Smallest planner text                      | 6 px                            | 11 px                                |
| Field outline / focus halo / muted on muted | 1.26:1 / 1.54:1 / 4.35:1       | 3.36:1 / 3.54:1 / 5.04:1             |
| OS in dark mode                            | white page                      | dark tokens; print stays light       |
| Smallest TV audience text (1280 × 800)     | 11.5 px                         | 19.2 px (18 px at 720p)              |
| Page titles                                | "Judge26" on all 39 routes      | section · heading · Judge26          |

Notes from the implementation:

- **D1-01:** blocks in the planner's time grid keep their height, which is their duration;
  on touch they are reached through the "Not yet placed" list, the inspector and the
  keyboard, which all meet 44 px.
- **D1-05:** fixed light tints in status callouts (`bg-amber-50 …`) became status tones
  (`warning`, `success`, `info`, `danger`, `accent`, each with `-surface`, `-edge`, `-ink`)
  defined for both appearances in `main.css`. This is the start of ANI-11's tinted status.
- **D1-06:** the criterion is set by screen height, not width: the TV fits its type to
  height. The operator's "Full screen" button stays small; it is not audience text.
- **D1-06:** the fixed QR code could cover the Total column of the last rows; the
  content now keeps clear of it.


| ID    | Task                                   | Acceptance criteria                                                                                                                 | ANI | Priority |
| ----- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --- | -------- |
| D1-01 | Coarse-pointer sizes in UI primitives  | With `pointer: coarse`, every `Button`, `Input`, `Select`, checkbox and row menu has a hit area ≥ 44 × 44 px; desktop sizes unchanged | 01  | P0       |
| D1-02 | Planner text floor                     | No planner text renders below 11 px at any zoom or block size; truncated content is reachable by tooltip and inspector              | 02  | P0       |
| D1-03 | Contrast tokens                        | Field borders ≥ 3:1, focus indicator ≥ 3:1, `--muted-foreground` ≥ 4.5:1 on `--background`, `--card` and `--muted`, light and dark  | 03  | P1       |
| D1-04 | Increased-contrast mode                | `prefers-contrast: more` darkens borders and secondary text                                                                         | 03  | P2       |
| D1-05 | Follow the system appearance           | With the OS in dark mode every page except print renders the `.dark` tokens; no hard-coded light-only color remains                | 04  | P1       |
| D1-06 | TV type scale                          | All TV audience text ≥ 18 px at 720p, ≈ 26 px at 1080p, scaling with screen height                                                  | 05  | P1       |
| D1-07 | Skip link and route focus              | First Tab shows "Skip to content"; after navigation focus is on the page heading                                                    | 06  | P2       |
| D1-08 | Page titles                            | Every route sets `<section> · <event> · Judge26`, translated                                                                        | 07  | P2       |

**Tests**

| ID     | Scenario                                                   | Expected                                                          |
| ------ | ---------------------------------------------------------- | ----------------------------------------------------------------- |
| D1-T01 | Probe all routes at 390 px with `hasTouch: true`            | 0 interactive elements < 44 px (inline text links excepted)       |
| D1-T02 | Probe planner at 1280 / 768 / 390 px                        | 0 text nodes < 11 px                                              |
| D1-T03 | Unit test over `main.css` tokens (light, dark)              | Ratios in D1-03 hold                                              |
| D1-T04 | Playwright with `colorScheme: 'dark'`                       | `body` background equals `--background` dark value                |
| D1-T05 | Keyboard: Tab once on an event page, Enter                  | Focus lands in `main`                                             |
| D1-T06 | Navigate to planner                                         | `document.title` contains "Planner" and the event name            |

### D2 – Phone navigation model

**Done.** [Event on a phone](screenshots/after/event-tab-bar--phone.png) ·
[section picker](screenshots/after/event-section-picker--phone.png) ·
[tablet header](screenshots/after/event-header--tablet.png). The first content of an event
section starts at ≈ 90 pt instead of ≈ 370 pt on a phone.

Notes from the implementation:

- **D2-01:** the score sheet and the robot check hide the tab bar (they have their own
  bottom bar and back), as a pushed detail view does on iOS. The Admin tab opens a new
  `/admin` page; the desktop keeps its Admin menu.
- **D2-04:** the Review badge uses a new endpoint, `GET /api/judging/review-count`
  (`{ waiting, events: [{ id, name, waiting }] }`): one count per review event of the user,
  archived events left out. The header asks on every page change, when the window regains
  focus and once a minute. The badge is Scoreboard Yellow, "waiting now"; screen readers
  hear "Review, 2 waiting".
- **D2-06:** the score sheet already unlocks by itself when the round is released (M10);
  ANI-21 applies to the judging queue, checks and review pages, not the sheet.
- **D2-T03** (one primary per view) is a review rule, not an automated test yet.


| ID    | Task                                  | Acceptance criteria                                                                                                                         | ANI | Priority |
| ----- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --- | -------- |
| D2-01 | Bottom tab bar below 640 px            | Role-specific 3–4 tabs, icon + one-word label, `aria-current`, safe-area padding; the top header is one 44 pt row                           | 10  | P1       |
| D2-02 | Account menu                           | Language, View as, Sign out in one menu button on all widths below 1024 px                                                                  | 10  | P1       |
| D2-03 | One "current" style, one primary fill  | Global and event nav share the current style; solid fill only on the view's primary action; status badges tinted                           | 11  | P1       |
| D2-04 | Current by route prefix                | `/judging/**` marks Judging, `/review/**` Review; work queues show a count badge instead of extra weight                                    | 12  | P2       |
| D2-05 | Section picker for the event nav       | Below 640 px a "Section" button opens the grouped list; ≥ 640 px the row gets an edge fade when scrollable                                  | 13  | P2       |
| D2-06 | One back, primary = step action        | Score sheet and robot check have a single back control; sticky bar holds Submit / Next team or a status line                               | 14  | P2       |

**Tests**

| ID     | Scenario                                         | Expected                                                    |
| ------ | ------------------------------------------------ | ----------------------------------------------------------- |
| D2-T01 | 390 × 844, event overview                        | First content of the section starts above 200 pt            |
| D2-T02 | Judge opens a score sheet                        | Judging tab has `aria-current="page"`                       |
| D2-T03 | Each view                                        | At most one element with the primary button variant visible |
| D2-T04 | 390 px event page, open picker, choose Planner   | Planner opens, picker shows "Planner"                       |

### D3 – Competition floor

**Done.** Tests in `e2e/design/competition-floor.spec.ts`; D3-T02 is the existing M10-T15.
[Not assigned](screenshots/after/judge-not-assigned--phone.png) ·
[not your table](screenshots/after/judge-not-your-table--phone.png) ·
[judging queue](screenshots/after/judge-queue--phone.png) ·
[released score sheet](screenshots/after/judge-score-released--phone.png) ·
[robot check team picker](screenshots/after/robot-check-team-picker--phone.png)

| Measure (390 × 844, released sheet)  | Before                         | After                         |
| ------------------------------------ | ------------------------------ | ----------------------------- |
| Top of the criteria                  | 620 pt                         | 502 pt                        |
| First criterion's buttons            | under the action bar (739 pt)  | fully visible, with its text  |
| Points of a criterion                | wherever the control ended     | one right-aligned column      |
| Robot check footer at 390 px         | covered content; chips clipped | clear; team list in the footer |

Notes from the implementation:

- **D3-01:** the head judge's name is not shown: judges cannot read the event's staff, and
  showing it needs a new endpoint. A game of another table does not name that table either:
  the server deliberately does not disclose it.
- **D3-02:** the judging queue and the checks page already reloaded on changes (M10); the
  queue now also does so before the judge has any game. Judge at a table and Review were
  the ones that needed it. Each keeps a small refresh button for recovery.
- **D3-03:** a recorded program stays large on the sheet (M9-B: judges verify it before the
  start); only "no program" became one line.
- **D3-05:** tablets keep the team chips; phones use the footer's team list.
- **Test suite health:** the full e2e run has intermittent failures under parallel load on
  `main` as well (1 of 2 full runs on `70f9aa3`, in `events/admin.spec.ts`). On this
  branch, `scoring/rulesets.spec.ts` (Save draft, then Publish at once) failed in 2 of 3
  full runs but passes 20 of 20 alone, and `rankings/ranking.spec.ts` failed once and
  passed 46 times since. Worth a separate look: the ruleset test does not wait for the
  draft to save before publishing.


| ID    | Task                                    | Acceptance criteria                                                                                                        | ANI | Priority |
| ----- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --- | -------- |
| D3-01 | Helpful empty and error states           | Not-assigned state names event(s), head judge and next round; wrong-game state links to the right table, neutral styling  | 20  | P1       |
| D3-02 | Realtime judging views                   | Judging, tables, checks and review update within 2 s of a change without a tap; Refresh moves to an overflow menu        | 21  | P2       |
| D3-03 | Compact score-sheet header               | On a released sheet at 390 × 844 the first criterion is visible without scrolling                                          | 22  | P2       |
| D3-04 | Points column                            | Every criterion row shows points in one right-aligned tabular column; number fields show 0                                  | 23  | P2       |
| D3-05 | Robot check layout                       | No content under the sticky bar at any scroll position; team switch in the footer on phones; Score hidden until release    | 24  | P2       |
| D3-06 | Judging header order                     | Table card is the first element after the title; secondary actions in a menu                                              | 25  | P3       |

**Tests**

| ID     | Scenario                                                     | Expected                                                    |
| ------ | ------------------------------------------------------------ | ----------------------------------------------------------- |
| D3-T01 | Judge without seat opens /judging; manager assigns them      | Queue appears without reload                                |
| D3-T02 | Head judge releases a round while a judge has the sheet open | Sheet unlocks within 2 s                                    |
| D3-T03 | Score sheet at 390 × 844                                     | "Flag raised" buttons above the action bar                  |
| D3-T04 | Score sheet criteria                                         | All points share one right edge                             |
| D3-T05 | Scroll robot check to bottom                                 | Last element's bottom ≤ sticky bar top                      |

### D4 – Setup and admin clarity

**Done.** [Delete a day](screenshots/after/confirm-delete-day--phone.png) ·
[overview](screenshots/after/event-overview--desktop.png) ·
[assignments](screenshots/after/assignments--desktop.png) ·
[planner](screenshots/after/planner--desktop.png) ·
[categories](screenshots/after/categories--desktop.png) ·
[live ranking on a phone](screenshots/after/live-ranking--phone.png)

Notes from the implementation:

- **D4-01:** all 21 browser `confirm()` calls go through `confirmAction()` and one
  `ConfirmHost` alertdialog. **No Undo was built:** the confirmed actions either cannot be
  undone on the server (deletes, releases) or rewrite many records (relabel, moving
  tables); each now has a specific question and verb instead. Views tested on their own
  fall back to `window.confirm`. The dialog sits above other dialogs (`z-60`): the e2e
  tests showed it could not be clicked inside the planner's own dialogs.
- **D4-02:** the native time field stays (device pickers, accessibility); it shows 12- or
  24-hour time as the device does. The fix is the width, so '08:00 AM' fits.
- **D4-03:** the Overview does not show the next round; that needs the rounds' start
  times across categories in one request.
- **D4-04:** category dividers show the code ('RM-J'), not the full name: a divider wide
  enough for names pushed the tables out of reach on a 768 px tablet.
- **D4-07:** rankings keep their first key as a column on phones; the other keys follow
  the team name. Users show email and roles under the name.
- **Test suite:** the full e2e run after D4 passed 148 of 148.


| ID    | Task                               | Acceptance criteria                                                                                                     | ANI | Priority |
| ----- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --- | -------- |
| D4-01 | `ConfirmDialog` + undo toast        | 0 uses of `window.confirm`; deleting a day with rounds asks with "Delete day" / "Cancel"; reversible actions offer Undo | 30  | P1       |
| D4-02 | Time field                          | 24/12 h follows app language; no clipping at 390 px or 1280 px                                                          | 31  | P1       |
| D4-03 | Read-only Overview                  | Overview shows status, counts, progress, next round, waiting sheets; day editing lives in Setup                         | 32  | P2       |
| D4-04 | Assignments toolbar and conflicts   | Horizontal headers; conflicts grouped by cause, each with one action                                                    | 33  | P2       |
| D4-05 | Planner side panel                  | Unplaced blocks grouped by category; instructions behind help; up to 3 warnings shown open                              | 34  | P2       |
| D4-06 | Category grid labels                | Metadata labeled; round names once; row opens the category                                                              | 35  | P2       |
| D4-07 | Compact tables                      | Rankings and Users render as rows below 640 px; no horizontal page overflow on any route                                | 36  | P2       |
| D4-08 | Event list                          | Date range column, default sort by start, Upcoming/Drafts/Archived filter                                               | 37  | P3       |

**Tests**

| ID     | Scenario                                                     | Expected                                   |
| ------ | ------------------------------------------------------------ | ------------------------------------------ |
| D4-T01 | `grep -r "confirm(" apps/web/src` (excluding tests)          | No matches                                 |
| D4-T02 | Delete a day, then Cancel                                    | Day still exists                           |
| D4-T03 | Probe all routes at 390 px                                   | `scrollWidth - innerWidth = 0`             |
| D4-T04 | Language de, open Overview → Setup → days                    | Times show as 08:00–18:00, not AM/PM       |

### D5 – Spectator experience

**Done.** [Live results on a phone](screenshots/after/live-event--phone.png) ·
[TV with its ranking rule](screenshots/after/tv-ranked-by--720p.png)

- **D5-01:** the first ranking row moved from ≈ 680 pt to ≈ 440 pt on 390 × 844 (the
  test asserts < 480 pt). The 300 pt target would mean dropping the event title; the
  whole ranking of a small category now fits the first screen instead.
- **D5-02:** "Ranked by Best › Time of best › Total" above the public and TV rankings;
  on the TV the ranked column is bold and the others quieter.


| ID    | Task                       | Acceptance criteria                                                                           | ANI | Priority |
| ----- | -------------------------- | --------------------------------------------------------------------------------------------- | --- | -------- |
| D5-01 | Public compact layout       | At 390 × 844 the first ranking row is above 300 pt; no primary-styled Register in public header | 40  | P1       |
| D5-02 | Ranking rule on TV and live | The ranked column is visually first; a caption states the rule                                | 41  | P2       |

**Tests:** D5-T01, probe `/live/:id` at 390 px: first `tbody tr` (or ranking row) top < 300.
D5-T02, TV snapshot contains the ranking-rule caption.

### D6 – Voice and identity

**Done**, D6-03 in part. [Dashboard](screenshots/after/dashboard--desktop.png) ·
[event list on a phone](screenshots/after/event-list--phone.png)

- **D6-01:** `dayName()` and `formatDayRange()` in `shared/format.ts`; a glossary and the
  formatting rules in `docs/specifications/i18n.md`. Emails still show unlabeled days as
  ISO dates: they are written in the recipient's language, which the UI formatter does
  not know.
- **D6-02:** no Google Fonts request; a unit test keeps it out.
- **D6-03:** the accent and signature are in place (D2-03: Field Blue, Scoreboard
  Yellow, table card and total). Carrying the table-card style into the TV and the print
  center is not done.
- **D6-04:** "Now" on the dashboard: sheets waiting, events today, drafts' setup.

### Follow-ups found on the way

| Where                     | What                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| Rounds form (M3)          | After "Add round" the form resets when the save returns; values typed meanwhile are lost. Likely cause of the intermittent `rankings/ranking.spec.ts` failure. |
| `scoring/rulesets.spec.ts` | Publishes without waiting for "Save draft"; intermittent under full-suite load.                 |
| Emails                    | Unlabeled days as ISO dates (see D6-01).                                                          |
| Overview                  | The next round is not shown (D4-03).                                                              |
| D3-01                     | The head judge's name is not shown to judges without a table (needs an endpoint).                 |
| D6-03                     | Table-card style on the TV and in the print center.                                               |


| ID    | Task                     | Acceptance criteria                                                                                           | ANI | Priority |
| ----- | ------------------------ | ------------------------------------------------------------------------------------------------------------- | --- | -------- |
| D6-01 | Glossary and formats      | Glossary in `i18n.md`; all dates and times through `shared/format.ts`; terms in the table of ANI-50 unified    | 50  | P2       |
| D6-02 | Remove Google Fonts       | No request to `fonts.googleapis.com`; Inter served from the bundle                                             | 60  | P2       |
| D6-03 | Accent and signature      | One accent token with light/dark values ≥ 4.5:1, used only for live/at-table meaning; table card style in TV and print | 60  | P3       |
| D6-04 | State-first dashboards    | Dashboard shows waiting reviews, today's event and setup progress for the signed-in role                       | 61  | P3       |

**Tests:** D6-T01, network log of `/login` has no third-party font request. D6-T02, unit test
that templates contain no `toISOString().slice(0, 10)` style date output.

## 6. Appendix: probe totals

| Area (390 px phone)       | Targets < 44 px per page | Text < 12 px | Unnamed controls | Horizontal overflow |
| ------------------------- | ------------------------ | ------------ | ---------------- | ------------------- |
| Auth pages                | 6–8                      | 0            | 0                | 0                   |
| Public live               | 4–16                     | 0            | 0                | 0                   |
| Dashboard, events list    | 7–11                     | 0            | 0                | 0                   |
| Event sections            | 29–60                    | 0            | 0                | 0                   |
| Planner                   | 34                       | **62**       | 0                | 0                   |
| Category ranking/scoring  | 35–56                    | 0            | 0                | **17 px**           |
| Judge / head judge views  | 5–8 (header only)        | 0            | 0                | 0                   |
| TV (1280 px)              | 0                        | **9**        | 0                | 0                   |

All 39 routes: `document.title` = "Judge26". OS dark mode: body stays white.
`prefers-reduced-motion` rules: 1 (MarqueeText).
