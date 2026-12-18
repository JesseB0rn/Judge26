# M5 – Judge interface and scoring workflow

Refines roadmap milestone M5. Judges score the games on their table on a tablet at the table;
head judges approve or return submitted scores; approved scores become the game result that feeds
the ranking (M3). Design goal: the screen must be readable at a glance in the middle of a run.

## Roles

| Who                                             | Can                                                                     |
| ----------------------------------------------- | ----------------------------------------------------------------------- |
| **Table judge** (`tables.judge`)                | Open, score and submit the games on their table (M5-01 – M5-10)         |
| Judge of another table                          | Nothing: the score sheet returns `403` (M5-T03)                         |
| **Reviewer** (head judge, event manager, admin) | Score any game of the event, approve, return and correct (M5-11, M5-12) |
| Reviewer                                        | Grant a re-run (mulligan) after a catastrophic failure (M9-A)           |

A game is _assigned_ when it is placed on a table (M4) whose judge is the user. Archived events
are read-only.

## Data model

| Collection / field       | Purpose                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `rounds.day`             | Competition day the round is played on (optional; must belong to the round's event) (M5-02)    |
| `score_sheets`           | At most one per game: `status`, `outcome`, `ruleset`, `values`, `time_ms`, `points`, reviewers |
| `score_audit`            | Append-only trail: `action`, `actor`, `reason`, `before`, `after` (M5-13)                      |
| `score_sheets.mulligan*` | Re-runs granted (`mulligans`) and the last one's `mulligan_reason`, `_by`, `_at` (M9-A)        |

Both collections are **read-only through the API** (no create/update/delete rule). Reads: admins,
head judges and event managers of the game's event, and the game's table judge. All writes go
through the judging routes. Audit entries cannot be changed, not even by superusers.

## Workflow

```text
 (no sheet) ──save──▶ draft ──submit──▶ submitted ──approve──▶ finalized ──correct (reason)──▶ finalized
                        ▲                   │
                        └──── rejected ◀────┘ return (reason)
```

| Step       | Who      | Rules                                                                                                 |
| ---------- | -------- | ----------------------------------------------------------------------------------------------------- |
| Save draft | scorer   | Autosave. Allowed while `draft` or `rejected`; values are stored as entered (no validation)           |
| Submit     | scorer   | Sheet must be complete: scoring engine in `final` mode (M5-T09). Status `submitted`                   |
| Approve    | reviewer | Only `submitted`. Copies outcome, values, time into the **game**; status `finalized` (M5-T10)         |
| Return     | reviewer | Only `submitted`; a reason is required; the judge sees it and can resubmit                            |
| Correct    | reviewer | Only `finalized`; a reason is required; must be a complete sheet; old and new values audited (M5-T12) |

- **Outcome** is `completed` (scored), `disqualified` or `absent`. Only completed games have values
  and time; the others need no sheet values.
- **Ruleset version.** The first save pins the active published ruleset of the round's
  [game rule](M2-scoring-rulesets.md#game-rules) to the sheet; the game references that version,
  so recalculation uses it (M2-T11). Without a published ruleset, points are entered directly.
  With several games in the category, the sheet payload names the game (`ruleset.game_rule`).
- **Points** are always computed by the server from the values (the same engine runs live in the
  browser for M5-06).
- **Approval is always required** (answers roadmap question 15.4 for now). A reviewer who scores a
  game still approves it as a separate step.
- **Ranking.** Until approval the game stays `scheduled`, so only finalized scores count.

### Mulligan (M9-A)

After a catastrophic failure the team is not responsible for (field fault, a hit by a person, a
power cut), the team can ask the head judge for a re-run. A reviewer grants it from the score sheet
(_Grant re-run_) with a **required reason**, in any sheet status:

- The sheet returns to an **empty draft** (outcome _completed_, no values, no time) and the table
  judge scores the re-run as usual: submit, approve, return and correct work as for any run.
- If the run was already approved, the game's result is cleared (status `scheduled`), so it stops
  counting in the ranking until the re-run is approved.
- The audit trail records `mulligan` with the reason and the discarded run in `before` (including
  its sheet status); the history shows it crossed out. The sheet counts its mulligans and shows
  the last reason and reviewer to the judge.
- Drafts made on a device before the mulligan never overwrite the re-run: the device sends the
  number of mulligans it knows (`mulligans`), and the server answers an older one as `stale`. The
  device then drops that draft and its stopwatch and tells the judge.
- Table judges cannot grant a mulligan (`403`); a game without a sheet has no run to replace
  (`409`, `mulligan_no_run`). Each mulligan is also written to the audit log (`score.mulligan`).

### Protecting results (invariant 1)

- A submitted or finalized score cannot be overwritten by a draft or a resubmission (`409`,
  `data.status.code` = current status). Judges cannot correct (`403`, M5-T11).
- Direct edits of `status`, `points`, `time_ms`, `values` or `ruleset` through the games API (the M3
  result form) are refused with `409` while a sheet is submitted or finalized, and such games
  cannot be deleted. Other direct result edits are allowed for managers and audited as
  `manual_edit`.

## Offline and autosave (M5-09, M5-14)

- Every change is written to the device (`localStorage`) **immediately** and sent to the server
  ~0.7 s later. The header shows _Saving… / Saved / Offline · saved on this device / Not saved to
  server · retrying_.
- Each draft carries `client_saved_at` (the device time of the change). The server ignores a draft
  older than the stored one and returns the newer version (`stale: true`), so a late offline sync
  from a second device does not overwrite newer work. Devices that send `known_versions` have
  their changes combined instead ([M15-01](M15-simulation-findings.md#two-judges-on-one-sheet-m15-01)).
- While offline, the last loaded game page and game list are shown from the device cache; pending
  drafts are retried on the browser `online` event, every 10 s, and when the dashboard opens.
- If the sheet was submitted or finalized meanwhile, the server answers `409`: the device draft is
  discarded, the server score is shown, and the judge is told (M5-T15).
- The stopwatch state is stored on the device only.

## Stopwatch and time (M5-07, M5-08)

The stopwatch runs on wall-clock timestamps (start time + accumulated time), so it keeps running
across reloads. **Start**, **Pause/Resume**, **Stop** (records the time) and **Reset**. The time can
be entered or corrected manually as `m:ss.cc` or seconds (`95.37`, comma accepted). Times are stored
in milliseconds.

## Interface

- **Dashboard** (`/judging`, linked from the home page and the main navigation): an _Up next_ card
  with the first game still to score, then all assigned games in playing order (day, round,
  sequence) grouped by round, each with its status and result. Filters: day, table, _to do_ (kept in
  the URL). From sign-in to the score sheet is two taps.
- **Robot checks** (M5-15): if a round on the judge's table has a robot check in the schedule
  planner (M4-14-13), the dashboard shows a _Robot check_ block per round and table with its day,
  time (or "not scheduled yet") and team count. The dashboard is **one timeline**: game groups in
  playing order (day, round, table, sequence), each round's checks directly before that round's
  games, even if the check is on an earlier day. The day filter uses the check's own day.
  - **Up next** is the first open item of the timeline: an open robot check comes before the
    first game of its round. A check is done once the judge finished it on this device
    (_Finish robot check_ on the last team; can be reopened) or as soon as any game of that round
    at that table is no longer _Not scored_. Done checks show a check mark and are hidden by the
    _to do_ filter.
  - The block opens the **guided check** (`/judging/rounds/{round}/check?table=…&team=…`): the
    table's teams in playing order (each once), one at a time, with the team's documents (M1-13)
    shown inline (images, PDFs) or as open/download links, _Previous_ / _Next team_ buttons (and
    arrow keys), a jump list and a link to the team's score sheet. The current team is kept in
    the URL. Offline, the teams come from the list saved on the device; documents need a
    connection. Since M10-B each team's check and the table's completion (_Table ready_) are
    stored on the server and can gate scoring; see [M10-checks](M10-checks.md).
  - **Program (M9-B):** for each team the judge enters the name of the program the team plans to
    run (saved when the field loses focus or on _Save_; needs a connection). It is stored in
    `games.program_name` on every game of the team in that round (all attempts) and survives a
    mulligan.
- **Score sheet** (`/judging/games/{id}`): a sticky header with team, category, round, table,
  sequence and day, the status, the save state and a large live **total**; directly below it the
  **program** recorded at the robot check, large and above the stopwatch, so the judge verifies it
  on the robot before the start (or a note that none was recorded; it can be entered there too); result choice
  (Scored / Disqualified / Absent); stopwatch; the sheet generated from the ruleset with large touch
  targets (≥ 48 px); history. A fixed action bar holds the single next action: _Submit score_ (with
  the missing criteria listed, tap to jump; missing criteria are highlighted), _Approve / Return_,
  _Correct score_ or _Back to my games_. Submission asks for confirmation with a read-back summary.
- **Status** is shown with colour, icon and text: Not scored, Draft, Returned, Submitted, Final,
  Recorded (entered directly by a manager).
- **Review**: head judges and managers get a _Review_ tab on the dashboard and a _Scores_ tab on the
  event page, listing sheets waiting for review first, filterable by status and table.
- Nothing depends on hover; the layout is designed for 768 × 1024.

## API

| Method | Path                             | Who                    | Body / result                                                                                                                                                 |
| ------ | -------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/judging/assignments`       | any verified user      | Games on the user's tables (non-archived events), with `round.check`¹; `?table=` the games of one table, for head judges of its event (M10-07)                |
| GET    | `/api/judging/tables`            | head judges, admins    | Active tables of the user's events with category, judges and progress (`{ done, total }`) (M10-07)                                                            |
| GET    | `/api/judging/review-count`      | verified users         | `{ waiting, events: [{ id, name, waiting }] }`: submitted sheets in the user's non-archived review events (head judge, event manager; all for admins) (D2-04) |
| GET    | `/api/events/{id}/judging`       | reviewers              | All games of the event with their score status                                                                                                                |
| GET    | `/api/games/{id}/sheet`          | table judge, reviewers | Context, ruleset, sheet, history, permissions                                                                                                                 |
| PUT    | `/api/games/{id}/sheet`          | table judge, reviewers | `{ outcome, values, time_ms, points?, client_saved_at, mulligans? }` → draft                                                                                  |
| POST   | `/api/games/{id}/sheet/submit`   | table judge, reviewers | Same body plus `team_confirmation` (`confirmed` \| `refused`) and `refusal_reason` → `submitted` (M10-06)                                                     |
| POST   | `/api/games/{id}/sheet/approve`  | reviewers              | → `finalized`, game updated                                                                                                                                   |
| POST   | `/api/games/{id}/sheet/reject`   | reviewers              | `{ reason }` → `rejected`                                                                                                                                     |
| PUT    | `/api/games/{id}/program`        | table judge, reviewers | `{ program_name }` (≤ 200 characters) → stored on the team's games of the round; after submission reviewers only (`409 program_locked`) (M9-B)                |
| POST   | `/api/games/{id}/sheet/mulligan` | reviewers              | `{ reason }` on any sheet → empty `draft`, game result cleared (M9-A)                                                                                         |
| POST   | `/api/games/{id}/sheet/correct`  | reviewers              | `{ reason, outcome, values, time_ms, points?, expected_corrections? }` on a finalized score; an outdated `expected_corrections` gets `409` (M7-T10)           |

¹ Each row has `check`: `null` if the round has no robot check, otherwise
`{ day: { id, date, label } | null, starts_at, duration_minutes }` (`day` null and `starts_at`
empty while unplaced).

Errors: `403` not assigned / not a reviewer; `400` field errors (`values: invalid_score_sheet`,
`reason: required`, `points: required`, `team_confirmation: required`, `refusal: not_allowed`);
`409` wrong status (`data.status.code`).

## Judge workflow at the table (M10-A)

- **Where am I (M10-01):** the dashboard names the table (and category) the judge is at on the
  shown day; the score sheet and the robot check show the table as a badge in their header. A
  judge without a table is told so.
- **Back to the dashboard (M10-02):** after submitting, a table judge returns to the dashboard
  the sheet came from (its filters, or a head judge's table), else `/judging`; the next open item
  is marked there. A reviewer who came from the review queue stays, as before.
- **Run time in the header (M10-03):** next to the total, in the event's precision, as soon as a
  time is recorded or entered; the header is sticky.
- **Full team names (M10-04):** names wrap (`break-words`, hyphenation) on the dashboard, the
  list, the score sheet and the robot check. The robot check's one-line team chips use
  `MarqueeText`: a name that does not fit scrolls back and forth; with reduced motion it wraps.
- **Step by step (M10-05):** the score sheet has a second view with one top-level criterion or
  group per screen (back, next, swipe, arrow keys, position dots), ending in a summary with the
  points per step, missing answers and the total, which leads to the submit dialog. Both views
  edit the same draft; the chosen view is remembered on the device
  (`judge26.judging.sheetView`).
- **Team sign-off (M10-06):** the submit dialog shows the verdict and the team confirms it with
  a slide control (releasing before the end springs back; keyboard: arrow keys in quarters, End
  confirms). `score_sheets.team_confirmed_at` stores the time (server time at submission). If
  the event allows refusals (`events.allow_team_refusal`, off by default, in the event form and
  templates), the judge can instead record that the team refused, with a reason
  (`team_refused_at`, `team_refusal_reason`). A completed or disqualified run needs one of the
  two; an absent team needs neither. A mulligan or a returned sheet clears them, so the team
  signs again.
- **Head judge at a table (M10-07):** _Judge at a table_ (`/judging/tables`) lists the tables of
  the head judge's events with category, judges and progress. Choosing one opens the dashboard
  of that table (`/judging?seat=<table>`), with robot check and scoring like its judges; sheets
  record the head judge as judge and submitter. The board is not changed; _Switch table_ leads
  back to the list. Admins can step in too.
