# M14 – Games and judges in one tree

Refines roadmap milestone M14. The event's Assignments tab shows every game as a tree, where
judges are assigned and missing games are created. It replaces the flat game list of M4.

## Who judges a game

The judges of a game are the judges of its table (`tables.judges`, M8) **plus** the judges
assigned to the game itself (`games.judges`, up to 10). Assigning a judge to a game never takes
away a judge of the table; that is changed on the board.

A judge of a game can do for that game what a judge of its table can: see it in "My games", open
and score it, and confirm the table's checks. Other games at the table stay closed to them.

Judges are not needed to create games. Tables, games and judges can be set up in any order; the
schedule check reports what is missing:

| Code                  | When                                                                  |
| --------------------- | --------------------------------------------------------------------- |
| `missing_table_judge` | A scheduled game has no judge, neither its own nor one of its table   |
| `judge_double_booked` | A judge is needed at two tables in the same slot (round and sequence) |

For categories scored by runs, `judge_double_booked` is reported only if an assignment to a single
game is involved: tables run at their own pace there, and the board already marks a judge who is
on two tables. Both are warnings and block nothing.

## The tree

Category → round → table (games without a table last) → game.

- A game shows its sequence, team or both teams, status, conflicts and judges. Judges through the
  table are grey and fixed; judges of the game can be removed.
- The judge menu exists on every level. Above a single game it changes all **open** (`scheduled`)
  games below it. It shows how many games a judge has and who is at another table in that slot.
- "Only without a judge" reduces the tree to the games that still need one.
- A head-to-head or judged round creates its games right there (M12-07, M13-07); preview is
  optional. A category scored by runs creates its missing games on its own.
- Generating a round again replaces its games, with the judges assigned to them.
- Staff other than managers see the tree without controls.

On the board, head-to-head and judged tables list their generated games read-only, and their teams
no longer wait in the tray: they cannot be placed one by one.

## When games cannot be created

The generate dialog plans the round as soon as it opens. A preview (`dry_run`) saves the games and
undoes it, so it reports whatever would stop them; nothing is said to work that then fails. Each
refusal names its cause and offers the step that solves it:

| Code                | Cause                                                          | Offered                 |
| ------------------- | -------------------------------------------------------------- | ----------------------- |
| `no_tables`         | No active table in the category                                | Add a table, plan again |
| `not_enough_groups` | Judging groups may not visit every team                        | Add a group, plan again |
| `too_few_teams`     | Fewer than two approved teams (with the numbers)               | Open the teams          |
| `not_final`         | The ranking a round follows is provisional                     | Review scores           |
| `games_scored`      | Games of the round were scored (with the numbers)              | Open the rounds         |
| `game_not_saved`    | One game was refused: names the game, its place and the reason | Retry                   |
| `database_outdated` | The database still allows one game per team and round          | Restart the backend     |
| anything else       | The message, with every field error the form does not show     | Retry                   |

Creating games for run categories offers "Add a table" in the same way. The schedule check lists
head-to-head and judged rounds without games, with a button for each.

`1766400100_repair_head_to_head_schema.js` repairs databases that applied an early version of the
M12 or M13 migration (the unique index of `games`, `corrections.round`); elsewhere it does nothing.

## API

`POST /api/events/{id}/schedule/judges` (event managers, admins; not for archived events):
`{ games: [id], add?: [user], remove?: [user], expected: { game: updated } }` →
`{ games: [{ id, judges, updated }] }`. One write for all games, recorded in the audit log as
`schedule.judges`. `409` if a game changed since it was loaded, `invalid_judge` if a person is not
a judge or head judge of the event.

`POST /api/events/{id}/schedule/generate` accepts `category`.

Migration: `1766300000_m14_game_judges.js` (`games.judges`; score sheets and their audit are
readable for judges of the game).

## Setup checklist

A head-to-head category needs no ruleset. Generated categories count the games they have, and a
table counts as staffed when each of its games has a judge.

Tests: `apps/backend/tests/m14-match-judges.test.ts`,
`apps/web/src/modules/scheduling/__tests__`, `e2e/scheduling/schedule.spec.ts`.
