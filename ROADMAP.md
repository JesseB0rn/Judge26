# Judge26 roadmap

**Stack:** Vue 3, TypeScript, Vite, Tailwind CSS, PocketBase\
**Scope:** Multi-event, multi-category, multi-round World Robot Olympiad competition management\
**Updated:** 2026-12-17

This is the one roadmap of the project: what is built, what is still open, and what comes next.
Detail lives elsewhere and is linked, not repeated:

| What                                                                        | Where                                                                      |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Full requirement tables, fixtures and tests of M0 – M11 (IDs cited in code) | [docs/archive/requirements-m0-m11.md](docs/archive/requirements-m0-m11.md) |
| Design review D1 – D6 (ANI-01 – ANI-61), with evidence                      | [docs/design-review/design-review.md](docs/design-review/design-review.md) |
| Polish review E1 – E4 (ANI-70 – ANI-85), with evidence                      | [docs/design-review/polish-review.md](docs/design-review/polish-review.md) |
| How each built feature behaves                                              | [docs/specifications/](docs/specifications/)                               |
| Why it is built that way                                                    | [docs/architecture/decisions/](docs/architecture/decisions/)               |

## 1. Principles

- Every requirement has a unique ID, acceptance criteria and at least one verifiable test.
- Business logic lives in framework-independent packages (`packages/*`) with unit and
  property-based tests; critical workflows have integration and end-to-end tests.
- Scoring and ranking are deterministic and explainable; historical results stay tied to the
  rules they were produced under.
- A feature gets a specification in `docs/specifications/` before it is built.

| Priority | Meaning                                |
| -------- | -------------------------------------- |
| P0       | Essential for a functional competition |
| P1       | Required for production readiness      |
| P2       | Important improvement                  |
| P3       | Optional future extension              |

## 2. Status

### Competition categories

| WRO category      | Format                                                        | Status                       |
| ----------------- | ------------------------------------------------------------- | ---------------------------- |
| RoboMission       | Runs: one team per game, score sheet, time, rounds aggregated | **Supported**                |
| Future Engineers  | Runs, judged the same way as RoboMission                      | **Supported** (see FE below) |
| RoboSports        | Head to head: two teams per game, three matches, standings    | **M12, P0 and P1 done**      |
| Future Innovators | Judging rounds: judging groups visit booths, rubric, average  | **M13, P0 and P1 done**      |

**Future Engineers** needs no new mode: its rounds, score sheets, times and rankings are
expressed with the existing rulesets (M2) and ranking configurations (M3), and it is judged at
tables like RoboMission. Open: **FE-01** (P2), an event template with the season's Future
Engineers score sheets, once the FE rule document is available.

### Milestones

| Milestone                                                        | Name                                                                                                                              | Status              | Spec / evidence |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------- |
| M0                                                               | Project foundation                                                                                                                | Done                | Partly done     | Open |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| M12-01 – M12-14, M12-16, M12-18, M12-20                          | M12-15 (standings and both teams on the TV; no live match-by-match view), M12-17 (CSV and Excel; no printable game sheet yet)     | M12-19, M12-21 (P3) |

## 3. Open items carried forward

### Gates

Two acceptance sessions close four milestones. Run each once, against the then-current build:

| Gate              | Closes  | Pass when                                                                                                                                                                                                                                                                   |
| ----------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rehearsal**     | M10, E2 | With 2+ tables and the TV running: a head judge completes the parts check, releases a synchronous round after the robot check, steps in at a table, a team signs its sheet; the manager prints the venue sheets; no planner or board problem from the trial run reproduces. |
| **Unaided setup** | M11, E3 | An admin who has not seen the app sets up an event from empty to published by the setup checklist, times every round on the Categories tab, never lands short of the work, and sets up a second event from a template.                                                      |

Open question: is there a test event or rehearsal date to target?

### Deferred

| ID    | What                             | Pri | Note                                                                    |
| ----- | -------------------------------- | --- | ----------------------------------------------------------------------- |
| M7-12 | Load test with k6                | P1  | Not part of the first production release; schedule before a large event |
| M8-05 | Team import from an external API | P3  | Not scheduled                                                           |

### Follow-ups and partial items

| ID    | Where            | What                                                                                                                                                          | Pri |
| ----- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| FU-01 | Rounds form (M3) | After "Add round" the form resets when the save returns; values typed meanwhile are lost. Likely cause of the intermittent `rankings/ranking.spec.ts` failure | P1  |
| FU-02 | E2E suite        | `scoring/rulesets.spec.ts` publishes without waiting for "Save draft"; intermittent under full-suite load                                                     | P2  |
| FU-03 | Emails           | Unlabeled days appear as ISO dates; format them in the recipient's language (D6-01)                                                                           | P2  |
| FU-04 | Overview         | The next round is not shown (D4-03)                                                                                                                           | P3  |
| FU-05 | Judging          | The head judge's name is not shown to judges without a table; needs an endpoint (D3-01)                                                                       | P3  |
| FU-06 | Live, admin      | Rank-change deltas against the last published snapshot in the admin view (E2-03)                                                                              | P3  |
| FU-07 | Judging          | A judge already on a locked sheet sees it unlock without the "Round released" moment (E2-04)                                                                  | P3  |
| FU-08 | Lists            | Reorder animation for other reorderable lists; `RankingTable` needs its own treatment (E1-02)                                                                 | P3  |

### Open questions with working assumptions

Work proceeds on the assumption unless decided otherwise.

| From   | Question                                                               | Assumed                             |
| ------ | ---------------------------------------------------------------------- | ----------------------------------- |
| M10-23 | Does a completed drag in the planner still open the new-block dialog?  | Yes                                 |
| M10-25 | Do table labels count through the whole event or restart per category? | Whole event                         |
| M10-20 | Are times cut or rounded to the run time precision?                    | Cut, as the stopwatch shows them    |
| M10-18 | Is 120 s a fixed zero-point time, or the ruleset's maximum run time?   | Fixed default, editable per ruleset |
| M11-01 | Do grid columns line up by round position or by round key?             | Position                            |
| M11-01 | Is the grid only on the event's Categories tab (not the library)?      | Yes                                 |
| M11-01 | Do team size, age and maximum teams stay in the row header?            | Yes                                 |
| M11-10 | Can a published event go back to draft?                                | No; no Unpublish button             |

## 4. M12 — RoboSports head to head

**Priority:** P1\
**Objective:** Run a WRO RoboSports (Double Tennis) tournament: two teams play a game of three
matches on one field, the judge records each match's ball scores or decisive case, the game
gives 3 / 1 / 0 points, and teams are ranked by points, then fewer violations, then the ball
score their opponents were left with. Source: WRO 2026 RoboSports General Rules (§5 – §7, §12).

**Design:** [docs/specifications/M12-robosports.md](docs/specifications/M12-robosports.md).
In short: a category gets a **format** (`runs`, `head_to_head`, `judged`). In a head-to-head
category a **game has two teams** (`games.team` and `games.opponent`) and one score sheet with
three matches; everything already built around games (tables, planner, board, judges, checks,
review workflow, audit, offline drafts, live revision) keeps working. Standings are computed by
a new framework-independent package, `packages/match-engine`, instead of the M3 ranking
configuration.

**Terms.** WRO's _game_ (three matches of the same two teams) is the app's **game**; a
**match** is one of its three parts. "Match" is used for nothing else (see the
[glossary](docs/specifications/i18n.md#words-and-formats-d6-01)).

### Steps

| ID     | Step                        | Pri | Acceptance criteria                                                                                                                                                                                                                                                |
| ------ | --------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M12-01 | Match engine                | P0  | `packages/match-engine`: validated head-to-head configuration (ball values, forfeit score, game points, matches per game); match result from ball counts or a decisive case; game result (3 / 1 / 0) from its matches; the decisive-case table of rule §12 as data |
| M12-02 | Standings                   | P0  | Standings from finalized games: played, won, tied, lost, points, violations, opponents' ball score; ranked by points ↓, violations ↑, opponents' ball score ↓, then shared; every entry explains its numbers (rule 7.9)                                            |
| M12-03 | Round-robin pairing         | P0  | Random, seedable pairing where every team plays every other team once, in rotations in which no team plays twice; a partial round robin in which every team plays the same number of games, or a clear reason why that is impossible (rule 6.3)                    |
| M12-04 | Category format             | P0  | `categories.format` (`runs` default, `head_to_head`, `judged`); copied with a category and kept by templates; changing it is refused once the category has games                                                                                                   |
| M12-05 | Head-to-head games          | P0  | `games.opponent`: required in head-to-head categories, forbidden elsewhere; both teams approved teams of the category and different; a team is in at most one game per time slot as team or opponent (invariant 2 extended)                                        |
| M12-06 | Configuration editor        | P1  | Head-to-head configuration edited on the category (form, JSON behind it), validated on save by the engine; WRO 2026 values as the default                                                                                                                          |
| M12-07 | Generate games              | P0  | From the category's round page: generate the round robin into a round across the category's tables, in rotations, with a minimum rest of one game between a team's games; preview, then create; regenerating is refused once a game has a sheet                    |
| M12-08 | Planner and board           | P1  | The planner, board, print center and conflict checks treat a head-to-head game as one item with two teams; team conflicts count the opponent                                                                                                                       |
| M12-09 | Head-to-head score sheet    | P0  | One sheet per game: three match panels, each with orange and purple balls on each half or a decisive case (rule row and team), its end reason, and the live match and game result; the server computes the result; submit needs all matches                        |
| M12-10 | Match helpers               | P1  | Per match: ball layout from four plus two coin tosses (rule 6.12, rotationally mirrored), a random match length of 60 – 120 s drawn at the start, the timer with the 30 s mark (6.32.4) and the 10 s and 5 s countdowns (6.20, 6.30)                               |
| M12-11 | Robot check per game        | P1  | Both teams' robots are checked before every game (6.1.2); a failed check after the three-minute fix forfeits the game (row 2: all matches 9 : −4, 3 : 0 points)                                                                                                    |
| M12-12 | Sign by both teams          | P1  | Both teams confirm the sheet after the game (7.8), with the event's refusal setting (M10-06) for either team                                                                                                                                                       |
| M12-13 | Review and corrections      | P0  | Submit, approve, return, correct and audit work as for runs (M5); a correction recomputes both teams' standings; a re-run (M9-A) replays the whole game                                                                                                            |
| M12-14 | Standings pages             | P0  | Staff and public standings: rank, team, played, W / T / L, points, violations, opponents' ball score, with explanations; a results grid of every pairing; live updates through the live revision                                                                   |
| M12-15 | TV and live game            | P2  | The TV shows the standings and the games on the fields now, match by match                                                                                                                                                                                         |
| M12-16 | Standings snapshot          | P1  | Published standings are immutable snapshots with configuration, inputs and fingerprints, as in M3-17                                                                                                                                                               |
| M12-17 | Exports and printouts       | P2  | Standings and results in CSV and Excel; a printable game sheet with signature lines for both teams; each team's game schedule                                                                                                                                      |
| M12-18 | Knock-out stage             | P2  | A knock-out round seeded from the standings; a tied game is decided by violations, then ball score, then additional matches entered on the same sheet (rule 7.10)                                                                                                  |
| M12-19 | Additional matches for ties | P3  | Teams tied after 7.9.2 play additional matches until one has two more wins; the result orders them without changing their points (7.9.3)                                                                                                                           |
| M12-20 | RoboSports template         | P1  | An event template with a RoboSports category, its configuration, one round-robin round and a knock-out round                                                                                                                                                       |
| M12-21 | Swiss system                | P3  | Swiss pairing as an alternative for large fields (6.3)                                                                                                                                                                                                             |

Order: M12-01 – M12-03 (engine, no data change) → M12-04, M12-05 (schema) → M12-07, M12-09,
M12-13, M12-14 (first playable tournament) → the rest.

### Status (2026-12-15)

| Done            |
| --------------- |
| M12-01 – M12-21 |

Tests: M12-T01 – M12-T20 and M12-T22 pass (engine tests, `apps/backend/tests/m12-head-to-head.test.ts`
covering the generated 4-team round robin to published standings, and the web sheet tests).
M12-T21 relies on the live revision that every approval already bumps; it has no own test yet.

### Tests

| ID      | Covers | Scenario                                                                | Expected                                                                |
| ------- | ------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| M12-T01 | M12-01 | Team A has 2 orange, 1 purple on its half; team B 6 orange, 1 purple    | A 0, B 4; A wins the match                                              |
| M12-T02 | M12-01 | Equal ball scores                                                       | Match tied                                                              |
| M12-T03 | M12-01 | Team B touches the red ramp area (row 9)                                | B loses 9 : −4; one violation for B                                     |
| M12-T04 | M12-01 | Team B's robots do not leave the start (row 5)                          | B loses 9 : −4; no violation                                            |
| M12-T05 | M12-01 | Accidental robot contact (row 10)                                       | Stopped and scored by the balls; no violation                           |
| M12-T06 | M12-01 | Matches: A wins, tie, tie                                               | A wins the game: 3 : 0                                                  |
| M12-T07 | M12-01 | Matches: A wins, B wins, tie / three ties                               | Game tied: 1 : 1                                                        |
| M12-T08 | M12-01 | Team B fails the robot check (row 2)                                    | All three matches 9 : −4 for A; 3 : 0                                   |
| M12-T09 | M12-01 | Ball counts above the balls in play, negative or fractional             | Rejected with an issue per field                                        |
| M12-T10 | M12-02 | Two teams on equal points, one with fewer violations                    | Fewer violations ranks higher; decided by "violations"                  |
| M12-T11 | M12-02 | Equal points and violations                                             | The team whose opponents kept the higher ball score ranks higher        |
| M12-T12 | M12-02 | Equal on all three keys                                                 | Shared rank                                                             |
| M12-T13 | M12-02 | Games not finalized                                                     | Not counted; team marked provisional while games remain                 |
| M12-T14 | M12-03 | 10 teams, full round robin                                              | 45 games in 9 rotations; every pair once; no team twice per rotation    |
| M12-T15 | M12-03 | 7 teams                                                                 | 21 games in 7 rotations, one bye per rotation                           |
| M12-T16 | M12-03 | Same seed twice / different seeds                                       | Same pairing / a different order                                        |
| M12-T17 | M12-03 | 7 teams, 3 games each                                                   | Refused: an odd number of teams cannot each play an odd number of games |
| M12-T18 | M12-05 | A game with the same team on both sides, or a team in two games at once | Rejected                                                                |
| M12-T19 | M12-09 | Judge submits a sheet with two of three matches                         | Refused                                                                 |
| M12-T20 | M12-13 | Head judge corrects a finalized game                                    | Standings change; old and new values audited                            |
| M12-T21 | M12-14 | A game is approved while the public standings are open                  | The page updates without a reload                                       |
| M12-T22 | E2E    | Generate a 4-team round robin, score all 6 games, publish               | Standings match the hand-computed table                                 |

Property-based: a game always awards 3 : 0, 0 : 3 or 1 : 1; standings are independent of the
order of games; every pair meets exactly once in a full round robin.

**Exit criteria:** all P0 and P1 steps and M12 tests pass; in a rehearsal, a head judge runs a
4-team round robin on two fields from generated pairings to published standings.

## 5. M13 — Future Innovators judging rounds

**Priority:** P1\
**Objective:** Run the WRO Future Innovators judging: judging groups of 2 – 3 judges visit the
teams at their booths in 10-minute sessions (5 min presentation, 5 min questions), each group
grades every criterion 0 – 10 on the age group's sheet (maximum 200 points), a team's score is
the average of its visits, and the head judges' deliberation can add correction points.
Source: WRO 2026 Future Innovators General Rules (§5 – §9, Part 2).

**Design: [`docs/specifications/M13-future-innovators.md`](docs/specifications/M13-future-innovators.md).**
The `judged` format reuses the run model with different words: a **judging group** is a table
whose judges move, a **visit** is a game (one team, one group, an attempt per visit), a
**session** is a time slot. Rubric sheets are rulesets; the average is a ranking aggregation;
deliberation corrections are a round with directly entered points. New code is small: an
average operator, a grade criterion, the visit scheduler and the format's words and screens.

### Steps

| ID     | Step                     | Pri | Acceptance criteria                                                                                                                                                                                      |
| ------ | ------------------------ | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M13-01 | Grade criterion          | P0  | Scoring engine: a `grade` criterion with a scale (default 0 – 10) and maximum points; points = grade ÷ scale × maximum (e.g. 5 on a 30-point criterion = 15); the builder and score sheet show both      |
| M13-02 | Average aggregation      | P0  | Ranking engine: `AVG` operator and attempt aggregation (average of the operands' points at the configured precision; missing visits excluded, not zero)                                                  |
| M13-03 | Rubric templates         | P0  | Rulesets for the Elementary, Junior and Senior sheets of 2026 (each 200 points), and a category template per age group                                                                                   |
| M13-04 | Judged format words      | P1  | In `judged` categories the app says judging group, visit, session and booth instead of table, game, time slot and field; no stopwatch, no program name                                                   |
| M13-05 | Presentation timer       | P1  | The sheet has a 5-minute presentation timer and a 5-minute question timer (7.2) in place of the stopwatch; nothing is recorded from them                                                                 |
| M13-06 | Sheet comment            | P1  | Every score sheet can carry a comment for the deliberation; shown to reviewers, not to the public                                                                                                        |
| M13-07 | Visit scheduler          | P0  | Generate visits: each team seen by at least N groups (default 2), no team twice in a session, a group's sessions back to back, groups do not see teams from their own organization or country (7.9, 8.3) |
| M13-08 | Conflict of interest     | P1  | Judges can have an organization and a country; a visit by a group with a conflicting judge is a conflict on the board and in the planner                                                                 |
| M13-09 | Booth check              | P2  | The robot check (M10-B) as a booth check: size 2 × 2 × 2 m, everything inside, table and chairs (5.4, 5.7, 7.1.2)                                                                                        |
| M13-10 | Report and video         | P1  | Team documents (M1-13) gain the project report (PDF, ≤ 15 MB) and video (≤ 100 MB, .mp4 …) with a submission deadline; judges of the category can read them before the event (6.3, 7.8)                  |
| M13-11 | Phase 2 ranking          | P0  | The judges' ranking is the average of the visits; head judges see it with each visit's grades side by side to prepare the deliberation (8.4)                                                             |
| M13-12 | Deliberation corrections | P1  | Head judges enter correction points per team with a required reason, audited, including a reduction of up to 50 % (3.5.1, 8.5.3); the final ranking adds them                                            |
| M13-13 | Publish after the event  | P1  | The ranking stays unpublished until the head judge publishes it (8.6); public pages show only that the category is being judged                                                                          |
| M13-14 | Certificates             | P2  | Gold, silver and bronze by the team's percentile in its age group, with configurable thresholds (default > 75 %, 50 – 75 %, < 50 %) on the ranking and in exports (7.11, 9.3)                            |
| M13-15 | Mixed age groups         | P2  | One category judges teams of several age groups together, each with its own age group's sheet (7.7)                                                                                                      |
| M13-16 | Special awards           | P3  | Judges nominate teams for special awards (team spirit, technical solution, start-up idea, team vote) and head judges decide (9.2)                                                                        |

Order: M13-01 – M13-03 (engines and templates; a manual event can already run on them) →
M13-07, M13-11 → the rest.

### Status (2026-12-15)

| Done            |
| --------------- |
| M13-01 – M13-16 |

Tests: M13-T01 – M13-T10 pass (engine tests, `apps/backend/tests/m13-future-innovators.test.ts`
with the template from visits to ranking = average + corrections, and the web tests in
`apps/web/src/modules/judged/__tests__`).

### Tests

| ID      | Covers | Scenario                                                        | Expected                                            |
| ------- | ------ | --------------------------------------------------------------- | --------------------------------------------------- |
| M13-T01 | M13-01 | Grade 5 on a 30-point criterion; 10 on a 20-point one           | 15 and 20 points                                    |
| M13-T02 | M13-01 | Grade 11 or −1                                                  | Rejected                                            |
| M13-T03 | M13-03 | Each age group's sheet with all grades 10                       | 200 points                                          |
| M13-T04 | M13-02 | Visits of 150, 160, 170 points                                  | 160                                                 |
| M13-T05 | M13-02 | A team with one of three visits missing                         | Average of two; team marked provisional             |
| M13-T06 | M13-07 | 12 teams, 4 groups, 2 visits each                               | Every team twice, by two different groups; no clash |
| M13-T07 | M13-07 | A group whose judge shares a team's country                     | That group never visits that team                   |
| M13-T08 | M13-12 | A correction without a reason                                   | Refused                                             |
| M13-T09 | M13-13 | Public page before publication                                  | No scores shown                                     |
| M13-T10 | E2E    | Two groups visit four teams, head judge corrects one, publishes | Ranking = average + corrections                     |

**Exit criteria:** all P0 and P1 steps and M13 tests pass; a head judge runs a judging day of
one age group from generated visits to a published ranking.

## 6. M14 — Games and judges in one tree

**Priority:** P0\
**Objective:** A manager completes an event's games in one place: create the missing games of every
category, see them per round and table, and assign judges to single games.

**Design: [`docs/specifications/M14-match-judges.md`](docs/specifications/M14-match-judges.md).**

| ID     | Step                      | Pri | Acceptance criteria                                                                                                                                          |
| ------ | ------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M14-01 | Judges per game           | P0  | `games.judges` adds to the table's judges; a judge of a game sees and scores that game, not the table's others                                               |
| M14-02 | Games without judges      | P0  | Games are generated on tables without judges; the schedule check lists games nobody judges and judges needed twice                                           |
| M14-03 | Game tree                 | P0  | Category → round → table → game with judges; assign one game or a whole table, round or category; filter the uncovered                                       |
| M14-04 | Create games in place     | P0  | Each round or category creates its missing games from the tree; one category without a table does not block the others                                       |
| M14-05 | Board for generated games | P1  | Head-to-head and judged tables list their games; their teams do not wait in the tray                                                                         |
| M14-06 | Explained refusals        | P0  | When games cannot be created, the app names the cause with its numbers and offers the step that solves it; a preview never promises what saving then refuses |

**Status (2026-12-16):** M14-01 – M14-06 done.

## 7. M15 — Findings of the simulated competition day

**Priority:** P0\
**Objective:** The frictions and bugs found by playing a whole day with every category and role
(2026-12-16: 8 categories, 31 teams, 22 staff, 74 games) are fixed.

**Design: [`docs/specifications/M15-simulation-findings.md`](docs/specifications/M15-simulation-findings.md).**

### Critical

| ID     | Step                       | Pri | Acceptance criteria                                                                                                                                                 |
| ------ | -------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M15-01 | Two judges on one sheet    | P0  | Entries of two devices on one sheet are combined; where both changed the same entry the stored one stays and the judge is told; an open sheet follows the other one |
| M15-02 | RoboSports final placing   | P0  | With knock-out games the winner of the final is first everywhere (ranking page, public page, TV, share card, snapshot); the group standings stay visible            |
| M15-03 | Complete judging sheets    | P0  | A visit can only be submitted with every grade, also with score sheets published before this change                                                                 |
| M15-04 | Tables of the right format | P0  | Games are not placed at tables of another format; a category with its own tables uses only those; new events get tables with explicit categories                    |

### High

| ID     | Step                        | Pri | Acceptance criteria                                                                                            |
| ------ | --------------------------- | --- | -------------------------------------------------------------------------------------------------------------- |
| M15-05 | Publish RoboSports results  | P0  | The results tab can show the live standings of a head-to-head category and publish them                        |
| M15-06 | Final from the semi-finals  | P0  | The generate dialog suggests the winners of the last knock-out round when there is one                         |
| M15-07 | Semi-finals are a knock-out | P0  | The dialog suggests a knock-out, with the size the remaining rounds need, once games of an earlier round exist |
| M15-08 | Tie at the cut-off          | P0  | A knock-out whose last place is shared names the tied teams and asks for a tie-break or an explicit decision   |
| M15-09 | No visits in a deliberation | P1  | The deliberation round is not offered for visits and refuses them; unscored games of a round can be removed    |
| M15-10 | Neutral provisional marks   | P0  | A team without a correction is not provisional, and public rankings do not show which teams were corrected     |
| M15-11 | Complete category copies    | P1  | A copied category keeps its special awards and every round setting                                             |

### Medium

| ID     | Step                          | Pri | Acceptance criteria                                                                                          |
| ------ | ----------------------------- | --- | ------------------------------------------------------------------------------------------------------------ |
| M15-12 | Zero balls                    | P1  | One tap records zero for every ball of a match that was not counted yet                                      |
| M15-13 | Publish with open games       | P1  | Publishing an official ranking while games are open asks first and says how many                             |
| M15-14 | Ranking in the setup steps    | P1  | The checklist names categories whose ranking is not configured                                               |
| M15-15 | Tables for every category     | P1  | The checklist counts tables without a category for the categories that can use them                          |
| M15-16 | Several templates, one event  | P1  | Managers add the categories of an event template to an existing event; admins delete draft events in the app |
| M15-17 | Missing time                  | P1  | Submitting a completed run without a time warns when the ranking uses times                                  |
| M15-18 | Correction limit              | P1  | The deliberation shows why a correction was refused                                                          |
| M15-19 | Snapshots are not publication | P1  | The ranking page says "Save snapshot" and where results are published                                        |
| M15-20 | Gold for the winner           | P1  | The best ranked team always gets a gold certificate                                                          |

### Low

| ID     | Step                   | Pri | Acceptance criteria                                                                                |
| ------ | ---------------------- | --- | -------------------------------------------------------------------------------------------------- |
| M15-21 | Ask before big actions | P2  | Archiving an event and sending schedule mails ask first                                            |
| M15-22 | Words of the role      | P2  | Judged sheets do not speak of runs and robots; the dashboard hint fits head judges and past events |
| M15-23 | Year on certificates   | P2  | The season is printed only if the event's name does not contain it                                 |

### Seen in passing, open

| ID     | Step                  | Pri | Acceptance criteria                                              |
| ------ | --------------------- | --- | ---------------------------------------------------------------- |
| M15-24 | Checks page by round  | P3  | Rounds without checks do not fill the checks page                |
| M15-25 | Opponent in the mails | P3  | Schedule mails of head-to-head categories name the opposing team |

**Status (2026-12-17):** M15-01 – M15-23 done; M15-24 and M15-25 open.

## 8. Quality requirements

These apply to every milestone.

| Area                            | Minimum line coverage             |
| ------------------------------- | --------------------------------- |
| Scoring, ranking, match engines | 95 %, branches checked too        |
| Scheduling engine               | 90 %                              |
| Backend services                | 80 %                              |
| Frontend components             | 70 %                              |
| Critical user workflows         | 100 % of defined workflows tested |

Critical calculations also have property-based tests. Test layers: unit (Vitest), integration
(Vitest against PocketBase), end-to-end (Playwright), API security (permission tests), static
analysis (TypeScript, ESLint, oxlint), load (k6, M7-12).

### System invariants

1. A finalized score cannot change without an authorized correction.
2. A team is in at most one game at a time, as team or as opponent.
3. A table cannot host overlapping games.
4. A judge cannot have overlapping assignments.
5. A ranking or standings result is reproducible from its source scores and rules.
6. A selected points result retains its associated time.
7. Changing a template does not change historical results.
8. An unauthorized user cannot read or change restricted competition data.

### Definition of done

A task is done when it is merged, its acceptance criteria and tests pass (unit, integration and
end-to-end where they apply), permissions are verified, no critical or high bug is open, the
specification and this roadmap are updated, and it was checked by hand.
