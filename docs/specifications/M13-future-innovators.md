# M13 – Future Innovators judging

Source: WRO 2026 Future Innovators General Rules (§3.5, §5 – §9, Part 2). Roadmap: `ROADMAP.md` §5.

## The judging in brief

Teams of 2 – 3 students present a project at their booth. Judging groups of 2 – 3 judges visit
the booths in 10-minute sessions (5 minutes presentation, 5 minutes questions, rule 7.2). Each
group grades every criterion of the age group's sheet from 0 to 10; a grade g on a criterion
worth P points gives g ÷ 10 × P points. Every sheet totals 200 points. Each team is visited by
several groups (8.3); its score is the average of its visits (8.4.1). In the deliberation the
head judges discuss the ranking and may give correction points so teams end up where the judges
decided (8.5.3). A team that broke the rules may lose up to 50 % of its score (3.5.1). The ranking
is published after the event (8.6).

## Model: the run model with other words

A judged category (`categories.format = "judged"`) reuses the records of runs:

| Future Innovators | Stored as                                                        |
| ----------------- | ---------------------------------------------------------------- |
| judging group     | a table; its judges are the table's judges                       |
| visit             | a game of the team, `attempt` = the team's visit number (1, 2 …) |
| session           | the game's `sequence` (time slot)                                |
| scoring sheet     | the round's game rule and ruleset of grade criteria              |
| deliberation      | a round without visits that holds the corrections                |

The run scheduler (M4) and the board's team moves leave judged categories alone: their visits
are generated (code `judged` on a board move).

## Grade criterion (M13-01)

`{ "type": "grade", "scale": 10, "points": 30 }`: grades are whole numbers from 0 to `scale`
(default 10, allowed 1 – 100); points = grade ÷ scale × points, rounded to the ruleset's
precision. A grade outside the scale or with decimals is the issue `invalid_grade`. Conditions
compare grades like numbers. The builder palette has "Grade 0–10"; the sheet shows one button per
grade and "of 10 → max. 30 points".

## Average (M13-02)

The ranking engine's `AVG` operator (rounds' attempts and calculations) is the mean of the
included results, rounded to the precision. With `policies.missing` and `absent` set to `exclude`,
a visit that did not take place is left out, not counted as zero (M13-T05). Visits still to come
are not in the ranking's inputs; the deliberation marks such teams provisional.

## Rubrics and template (M13-03)

`packages/scoring-engine/src/rubrics.ts` holds `FI_2026_ELEMENTARY`, `FI_2026_JUNIOR` and
`FI_2026_SENIOR` (three sections each: Project & Innovation, Robotic Solution, Presentation & Team
Spirit). [`templates/wro-2026-future-innovators.json`](../../templates/wro-2026-future-innovators.json)
is generated from them: categories FIE (8 – 12), FIJ (11 – 15) and FIS (14 – 19), each with the
game rule "Scoring sheet", rounds `V` (Judging) and `D` (Deliberation), and four judging groups.
Its ranking configuration:

```json
{
  "rounds": [
    { "key": "V", "label": "Visits", "attempts": { "op": "AVG" } },
    { "key": "D", "label": "Corrections", "attempts": { "op": "ADD" } }
  ],
  "calculations": [
    {
      "id": "total",
      "label": "Total",
      "op": "ADD",
      "operands": [{ "round": "V" }, { "round": "D" }]
    }
  ],
  "policies": { "missing": "exclude", "absent": "exclude", "disqualified": "zero" },
  "ranking": { "keys": [{ "source": { "calc": "total" } }, { "source": { "round": "V" } }] }
}
```

## Visits (M13-07, M13-08)

`POST /api/rounds/{id}/pairing` on a round of a judged category generates visits:
`{ visits_per_team? (default 2, 1 – 20), seed?, dry_run? }`. The match engine's `planVisits`:

1. assigns each team `visits_per_team` different groups, the most constrained teams first, each
   to the least busy groups it may see; a group may not see a team whose organization or country
   one of its judges shares (compared trimmed, case-insensitive; rule 7.9);
2. fills sessions: in every session each group takes one free waiting team, the team with the
   most visits left first. No team or group is in two visits of a session.

Groups usually visit back to back; sessions in which a group waits are returned as `gaps`. Too
few allowed groups for a team is the error `not_enough_groups`. The round's `pairing` stores
`{ kind: "visits", seed, visits_per_team, slots, gaps … }`; regenerating replaces the visits until
one is scored. Judges keep their `organization` and `country` on their user record ("My details"
in the account menu). A visit whose group has a conflicting judge (for example after a judge
changed their country) is flagged in the visits and deliberation tabs, and is the schedule issue
`conflict_of_interest` (with the judges' names) on the team's board card and in the planner.

## Sheets (M13-04 – M13-06)

A visit's sheet says "Session n · Visit n", has no program name and no stopwatch but the
presentation timer (5 + 5 minutes, skip to the questions, nothing recorded), and a comment for
the deliberation (`score_sheets.comment`, at most 2000 characters, staff only; drafts keep it).
Teams do not sign judged sheets: they do not see their grades.

## Deliberation (M13-11, M13-12, M13-14)

`GET /api/categories/{id}/deliberation` (head judges, event managers, admins) returns every
team with its visits (group, session, status, points, grades, comment, judge, conflicts), the
planned and scored visits, the average, corrections and the live ranking, and the rubrics used.

Corrections are records of `corrections` (`category`, `round`, `team`, `points`, `reason`,
`created_by`), written by head judges, event managers and admins and kept in the audit log. Each
correction is one attempt of its round in the ranking. The reason is required; all corrections of
a team together may reduce its visit average by at most 50 % (`reduction_limit`).

Certificates (7.11): of the ranked teams the best 25 % get gold, the next 25 % silver, the rest
bronze; shown on the deliberation tab and in its CSV/Excel export (ranking with certificates, and
every visit's grades and comment).

## Booth check (M13-09)

The robot check of M10-B is the booth check in a judged category: managers turn it on in the
judging round's settings (`check_mode`, usually asynchronous); generating visits keeps it. The
check page says "Booth check" and lists the rules (2 × 2 × 2 m, everything inside, a table inside
and at most 3 chairs, no fire, mist or more than 1 litre of water: 5.4.1, 5.7.1, 5.8) instead of
the program name. A team is checked once per round: the first group to visit it checks the booth,
and the check counts for every group. In asynchronous mode a visit cannot be scored before.

## Mixed age groups (M13-15)

Rule 7.7 lets an organizer judge teams of all age groups together in one group, each team on its
own age group's sheet, with one ranking (the sheets are built to be comparable: 200 points each).

- A mixed category gets one game rule (scoring sheet) per age group, each with a published
  version. The team form offers _Scoring sheet_ when the judged category has more than one;
  `teams.game_rule` stores the choice, empty means the round's sheet. A game rule of another
  category is refused (`game_rule: invalid_sheet`).
- A judge's sheet uses the team's own sheet; the sheet is pinned to its version as before.
- The deliberation shows each visit with its own sheet's criteria; the grades export has one
  column per criterion of all sheets.
- The category's age limits stay the manager's choice: a mixed category needs limits wide enough
  for all its teams.

## Certificates (M13-14)

Rule 9.3: every team gets a gold, silver or bronze certificate by its points. A team's
certificate follows its place among the ranked teams: rank ÷ ranked teams × 100 at most the gold
share gives gold, at most the silver share silver, the rest bronze. The best ranked team always
gets gold (M15-20). The shares are the
category's `settings.certificates` (`{ gold, silver }`, whole percentages, gold below silver,
silver at most 100: `invalid_certificates`), 25 and 50 by default, set in the category form.
Server and app use the same rule.

- The deliberation tab and its export show each team's certificate from the live ranking.
- The print center's _Certificates_ print one A4 page per ranked team, by rank, from the
  published official ranking only (before publication the print data has `certificates: null`
  and the page says so). Each page names the event, the certificate, the team, its organization
  and category, with signature lines for the head judge and the organizer.

## Special awards (M13-16)

Rule 9.2: awards the judges decide independently of the ranking.

- `categories.awards` lists a judged category's awards (`[{ key, name }]`, at most 20, keys of
  lowercase letters, digits and underscores, each once: `invalid_awards`; only judged categories:
  `not_judged`). Managers edit the names in the category form; new awards get a key from the
  name, existing keys stay. The template gives Elementary the Team Spirit Award, Junior the
  Technical Solution Award, Senior the Start-Up Idea Award and every age group the Team Award.
  Event templates carry the list.
- On the sheet, the visiting group nominates the team for any of them
  (`score_sheets.nominations`, award keys; `invalid_award` otherwise). Drafts keep them; like the
  comment they are for staff only.
- The deliberation lists each award with the nominated teams (by number of nominating visits)
  and the winner. Head judges, event managers and admins choose the winner among the nominated
  teams or any team of the category (the Team Award comes from the teams' vote, so it has no
  nominations): `award_decisions` (`category`, `award`, `team`, `decided_by`), one per award,
  kept in the audit log. Undo deletes the decision. The awards are a third sheet of the
  deliberation export.

## Documents (M13-10)

`team_documents.kind`: `report` (PDF, at most 15 MB), `video` (.mp4, .mov, .webm, .avi, at most
100 MB) or `other` (20 MB as before). `categories.documents_due` is when they are due; later
uploads are marked late. Managers upload them (teams have no accounts); the event's judges read
them before the event (7.8).

## Publication (M13-13)

A judged category never shows a live public ranking, whatever `public_live` says; public pages
say that the category is being judged until the official ranking is published. Sheets and
comments are never public.

## API

| Method | Path                                | Who                    |
| ------ | ----------------------------------- | ---------------------- |
| POST   | `/api/rounds/{id}/pairing`          | event managers, admins |
| GET    | `/api/categories/{id}/deliberation` | head judges, managers  |
| CRUD   | `/api/collections/corrections`      | head judges, managers  |
| CRUD   | `/api/collections/award_decisions`  | head judges, managers  |

## Not yet built

- Head judges cannot publish the official ranking themselves; event managers do (M6-10).
