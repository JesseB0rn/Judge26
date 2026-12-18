# M12 – RoboSports head to head

Refines roadmap milestone M12 ([ROADMAP.md §4](../../ROADMAP.md#4-m12--robosports-head-to-head)).
Source: WRO 2026 RoboSports Category, Double Tennis General Rules (version of 15 January 2026),
§5 – §7 and the table of decisive cases (§12). Rule numbers below refer to that document.

**Status:** M12-01 – M12-03 built (`packages/match-engine`). The data model and screens below
are the agreed design for M12-04 onward, not built yet.

## The game in brief

| Rules                                                                                                 | In the app                                                                  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Two teams, two robots each, one field; each team on its own half (§5)                                 | A **game** with two teams, `a` and `b` (`a` is the team, `b` the opponent)  |
| A game is three matches of the same two teams in a row (6.1.3)                                        | `matchesPerGame: 3`; one score sheet per game                               |
| Ball score on a team's half: orange +1, purple −2; lower wins the match (7.2, 7.3)                    | `BallKind.value`, `matchWinner`                                             |
| A ball touching a robot counts for that robot's team (7.4)                                            | The judge counts it on that team's half                                     |
| Losing a match by a rule: 9 : −4 (3.10.1)                                                             | `forfeitScore`: all positive balls to the loser, all negative to the winner |
| Most matches won wins the game: 3 points, the loser 0; equal wins is a tie, 1 point each (7.6, 7.7)   | `gamePoints: { win: 3, tie: 1, loss: 0 }`                                   |
| Ranking: points, then fewer violations, then the higher ball score the opponents were left with (7.9) | `computeStandings`                                                          |
| Knock-out: a tied game is decided by violations, then ball score, then additional matches (7.10)      | `knockoutWinner`                                                            |
| Everyone plays everyone, or as many as possible with equal game counts; random pairing (6.3)          | `roundRobin`                                                                |

## Match engine (M12-01 – M12-03)

`packages/match-engine`, framework-independent like the scoring and ranking engines. It runs in
the browser (live sheet, standings preview) and, bundled by `pnpm --filter
@judge26/match-engine build:hooks`, in PocketBase hooks (server-side results, snapshots).

### Configuration (schema version 1)

```json
{
  "schemaVersion": 1,
  "matchesPerGame": 3,
  "balls": [
    { "id": "orange", "label": "Orange", "value": 1, "count": 9 },
    { "id": "purple", "label": "Purple", "value": -2, "count": 2 }
  ],
  "gamePoints": { "win": 3, "tie": 1, "loss": 0 },
  "matchLengthMs": { "min": 60000, "max": 120000 }
}
```

`WRO_2026_ROBOSPORTS` is this configuration. National organizers may adapt the rules (§1, §10:
larger balls, a field without ramps): ball kinds, values and counts, matches per game and game
points are configurable. `count` is the number of balls of a kind on the whole field; it bounds
what a judge can enter. Ball values are whole numbers. Unknown properties are rejected.

### Score sheet values

```json
{
  "matches": [
    { "balls": { "a": { "orange": 2, "purple": 1 }, "b": { "orange": 6, "purple": 1 } } },
    { "end": { "case": "red_area", "team": "b" } },
    {
      "balls": { "a": { "orange": 3, "purple": 0 }, "b": { "orange": 4, "purple": 1 } },
      "end": { "case": "contact_accidental", "team": "a" }
    }
  ],
  "forfeit": null,
  "checks": { "a": true, "b": true }
}
```

- **Balls** are counted on each half when the match ends. The middle ball that never moved
  counts for neither half, so the counts of a kind add up to at most its `count`.
- **End** is the decisive case that ended the match; absent means the timer expired. A case
  with outcome `loss` needs the `team` it applies to and ignores the balls; a `scored` case
  (accidental contact, more than four balls, timer, agreement) needs the balls.
- **Forfeit** is a game-level case (failed robot check, ethics, physical data entry, second
  no-show): the named team loses every match 9 : −4.
- **Checks** are both teams' robot checks before the game (6.1.2, M12-11): `true` passed,
  `false` failed (then the `robot_check` forfeit of that team is required). A submitted sheet
  needs both checks passed unless the game was forfeited.
- **Draw** (per match, optional): `{ layout: "ABBA/3", lengthMs: 87000 }`, the ball layout from
  the six coin tosses (orange balls in row A or B of columns 1–4, purple column) and the drawn
  match length, kept for the record (M12-10).
- **Extra** (knock-out rounds only, M12-18): additional matches played while the teams are still
  equal after the matches, violations and ball scores; the first one won decides the game.

### Decisive cases

`DECISIVE_CASES` encodes all 24 rows of §12 with a stable `id`, the row and rule numbers, the
outcome (`loss` or `scored`), whether it is a **violation** (rows marked "[Violation]") and where
it can be recorded (match, game or both). Losses that are not violations: rows 5 (robots did not
start), 6 and 23 (both robots removed) and 17 (all orange balls on one half).

### Results

`evaluateGame(config, values, mode)` returns each match's ball scores, winner and formula
(`A 0 : 4 B → A`), the game's wins, ties, winner, points, violations and ball score sums, and
issues with paths into the values. `draft` mode accepts missing matches; `final` mode (submit)
needs every match. A game forfeit counts **one** violation for the forfeiting team when its case
is a violation.

`computeStandings(config, teams, games)` counts finalized games only; teams with games still
scheduled (or with an invalid finalized sheet, which is also reported) are **provisional**. Each
entry has played, won, tied, lost, points, violations, its own ball score, the opponents' ball
score, the per-game breakdown and `decidedBy`, the key that placed it below the previous team.
Teams equal on all three keys share a rank (1, 2, 2, 4) and are listed by name; rule 7.9.3's
additional matches are outside the standings (M12-19).

`roundRobin(teams, { seed, gamesPerTeam })` pairs by the circle method in rotations in which no
team plays twice: n − 1 rotations for an even number of teams, n with one bye each for an odd
number. A partial round robin with an even number of teams takes the first rotations; with an odd
number it uses a circulant pairing (each team meets its k/2 neighbours on either side of a
shuffled ring). `n × k` must be even, otherwise it is refused with the two nearest possible
values. The seed makes the random pairing reproducible; the app stores it with the round.

`knockoutRound(ranked, size)` pairs the best `size` teams (2, 4, 8, …) in bracket order
(1 – 8, 4 – 5, 2 – 7, 3 – 6), so `nextKnockoutRound(winners)` pairs the winners of consecutive
games. `evaluateGame(…, { knockout: true })` adds `knockout: { winner, decidedBy }` (matches,
violations, ball score, extra) and refuses a final sheet without a winner (rule 7.10).

`placeOnTables(rotations, tables, { rest })` turns the rotations into time slots: each slot uses
up to `tables` games of teams that are free and have rested `rest` slots since their last game.

## Data model (M12-04, M12-05)

| Collection / field        | Change                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `categories.format`       | New select: `runs` (default, existing data), `head_to_head`, `judged` (M13)                    |
| `categories.head_to_head` | The head-to-head configuration; validated by the engine on save; empty = `WRO_2026_ROBOSPORTS` |
| `games.opponent`          | New relation to `teams`: required in head-to-head categories, empty elsewhere                  |
| `games.result`            | New JSON, server-owned: the engine's game result (points, violations, ball scores per side)    |
| `rounds.pairing`          | New JSON: how the round's games were generated (`kind`, `seed`, games per team, rest, bracket) |
| `score_sheets.values`     | Unchanged field; holds the match values above in head-to-head categories                       |
| `score_sheets.opponent_*` | New: the opponent's sign-off (`opponent_confirmed_at`, `_refused_at`, `_refusal_reason`)       |
| `ranking_snapshots.kind`  | New select: `ranking` (default), `standings` (M12-16)                                          |

**Why a game with an opponent, not a new collection.** Tables, the planner, the board, judges,
robot checks, the review workflow, the audit trail, offline drafts, mulligans, printouts and the
live revision are all built around `games` and `score_sheets`. A head-to-head game is one game
on one table at one time with one sheet; giving it a second team keeps all of that working, and
changes only the places that ask "which team" (listed under M12-08). A separate `matchups`
collection would have duplicated the whole judging workflow.

- `games.team` and `games.points` keep their meaning for runs. In head-to-head categories,
  points per side live in `games.result`; `games.points` and `time_ms` stay empty.
- **`sequence` is the time slot** in head-to-head rounds: games with the same sequence run at the
  same time on different tables, and a team plays at most once per slot, as team or opponent
  (invariant 2). The unique index on games is round, team, opponent and attempt.
- The event's schedule generator and the board leave head-to-head games alone; they are placed
  by the round's generator.
- **Stages are rounds.** A tournament has a round per stage: "Round robin" holds all its games,
  ordered by rotation and spread over the tables; a later "Knock-out" round holds the bracket.
  Rotations are not rounds, so the categories grid stays short.

## API

| Method | Path                                     | Who                    | Body / result                                                                             |
| ------ | ---------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------- |
| POST   | `/api/rounds/{id}/pairing`               | event managers, admins | `{ kind?, seed?, games_per_team?, rest?, tables?, size?, from_round?, dry_run? }` → games |
| GET    | `/api/categories/{id}/standings`         | event staff            | → `{ config, result, games }`                                                             |
| POST   | `/api/categories/{id}/ranking/snapshots` | event managers         | head to head: a `standings` snapshot                                                      |
| GET    | `/api/public/categories/{id}/ranking`    | public                 | head to head: standings as `live` / `official`, and `games`                               |

Generating a round replaces its games until one of them has a sheet (`games_scored`) and sets
the round's robot check to `off`: the check is on each game's sheet. A knock-out round needs
final standings (or `force`) or a decided previous knock-out round (`not_final`).

Since M15 ([M15-simulation-findings.md](M15-simulation-findings.md)): `accept_tie` for a tie at the
last place of a knock-out, `DELETE` on the same path to remove unscored games, and a final placing
after the knock-out.

## Template (M12-20)

[`templates/wro-2026-robosports.json`](../../templates/wro-2026-robosports.json) is an event
template for the admin page **Event templates**: one RoboSports category (11 – 19 years, teams
of 2 – 3), a round robin, semi-finals and the final, and two fields. Judges are assigned on the
board after the event is created.

## Screens (M12-06 – M12-17)

- **Category:** a format choice when the category is created; for head to head, a
  configuration form (matches, balls, points) with the JSON behind it, and Standings instead of
  the ranking configuration.
- **Round:** _Generate games_ opens a preview of the round robin (teams, games per team, seed,
  tables) and creates the games in rotation order across the tables.
- **Score sheet:** header with both teams, their game points and wins; three match panels. Each
  panel: ball layout (coin tosses), match timer with the drawn length, the 30 s mark and 10 s / 5 s
  countdowns; then four steppers (orange and purple per half) or a decisive case with the team;
  the match result. Both teams confirm at the end.
- **Standings:** rank, team, played, W / T / L, points, violations, opponents' ball score; an
  expandable row per team with its games; a results grid of all pairings.
- **Swiss system (M12-21, rule 6.3):** for large fields, instead of a round robin, each round can
  be a Swiss round (_Generate games_, kind _Swiss system_). The first one pairs a seeded random
  order; each later one waits for final standings (`not_final`, unless `force`) and pairs from
  the top: each team meets the best-ranked team it has not played (backtracking, within a
  search budget, so no pair meets twice while another pairing exists; otherwise the fewest
  rematches, reported as `rematches`). With an odd number of teams the lowest-ranked team
  without a bye sits out: no game and no points (_assumed_; the rules say nothing about byes).
  Swiss games count for the standings like round-robin games.
- **Tie-break (M12-19, rule 7.9.3):** teams still equal after points, violations and the
  opponents' ball score can play additional matches. _Generate games_ of a new round with the
  kind _Tie-break_ pairs every two teams that share a rank (`no_ties` when none do; `not_final`
  while standings are provisional, unless `force`). The tie-break sheet has no robot check and no
  regular matches: additional matches are added one by one until one team has won two more
  (`evaluateTiebreak`; `tiebreak_undecided` before). A game-level case decides it for the other
  team. It gives no points and changes no other key; in the standings the winner is placed
  above the loser if they are still equal (`decidedBy: additionalMatches`, `tiebreakWins`).
  Tie-break games are not in the results grid; the TV shows "Additional matches" as a fourth
  key once a tie-break decided a rank.
- **Live (M12-14, M12-15):** the public schedule and the TV's field view name both teams; while
  the category's live results are public, the game in play on each field shows its matches won
  and the ball scores of each complete match (`games[].live` of the public event: `matches`
  with `score` and `winner` only, and `wins`; null when results are not live or the game is
  final). Final games show their result; the standings follow the live or official ranking.
- **Printouts (M12-08, M12-17):** the print center lists a head-to-head game once on the table
  page with both teams, and on both teams' workplace schedules "against …". _Game sheets_ (only
  with a head-to-head category) print one A4 page per game of a round, in playing order: both
  teams, field and game number; per match the balls left on each half by kind (from the
  category's configuration), the decisive case, the ball scores and the winner; game points,
  violations, the robot check of both teams; signature lines for both teams and the judge
  (rule 7.8). The print data gives each category its `format` and, head to head, its matches and
  ball kinds.

## Open questions

Work proceeds on the assumption unless decided otherwise.

1. **Row 17 vs. rule 6.32.4.** The text says the match is stopped and scored, the table says the
   team controlling the balls loses 9 : −4 (without a violation). _Assumed: the table._ In
   practice both end with that team losing.
2. **Violations of a forfeited game.** One violation (one rule broken) or three (three matches
   lost)? _Assumed: one._
3. **Match length.** The judge's device draws it at the start of the match and shows it only to
   the judge. _Assumed._ The draw is stored on the sheet for the record.
4. **Words.** The glossary says "game", German "Lauf", for one team's run. For head-to-head
   categories: "game" / "Spiel" and "match" / "Match". _Assumed_, see
   [i18n](i18n.md#words-and-formats-d6-01).
5. **Robot check per game** (6.1.2). The M10 check is per round and table. For head to head it is
   per game and both teams, recorded on the game's sheet. _Confirmed._

All five assumptions were confirmed on 2026-12-15.
