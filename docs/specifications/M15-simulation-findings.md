# M15 – Findings of the simulated competition day

Refines roadmap milestone M15. On 2026-12-16 a whole competition day was played with every role
and all four categories. This document describes the rules that changed because of it.

## Two judges on one sheet (M15-01)

Every device remembers which versions of the sheet it has seen: the `client_saved_at` of the last
version it loaded and of every version it sent itself. Saving a draft and submitting send them as
`known_versions`.

- The stored version is one of them (or there is none yet): the change is saved.
- Otherwise another device saved in between. A draft is answered with `stale: true` and the stored
  sheet; a submission is refused with 409 `sheet_changed`.

The app then combines the two: an entry only one side changed is taken from that side. Where both
changed the same entry, the stored one stays. The judge sees a notice and checks the sheet; the
combined sheet is saved as a new draft. An open sheet without unsaved changes reloads when the
other device saves. Requests without `known_versions` keep the rule of M5 (newest wins).

Saving reads and writes in one transaction, so two devices that start a sheet at the same moment
do not overwrite each other. Open sheets subscribe to their `score_sheets` record and reload within
about 4 s when another device saves.

## RoboSports: final placing (M15-02)

Knock-out games still give no points for the standings (M12-18). When a category has knock-out
games, `computePlacing` adds `placing` to the standings' result, so the ranking page, the public
page, TV, share cards and snapshots have it:

1. The teams of the knock-out come first, ordered by the smallest round they reached (final
   before semi-final), winners before losers.
2. Losers of the same round are ordered by their place in the standings. There is no game for the
   third place.
3. The other teams follow in the order of the standings; a shared rank stays shared.

While a knock-out game is open, its teams are provisional. Standings are shown below as "Standings
before the knock-out".

## Knock-out rounds (M15-06 – M15-08)

The generate dialog suggests for a round without games of its own:

| Earlier rounds of the category               | Suggested                                       |
| -------------------------------------------- | ----------------------------------------------- |
| A knock-out round no other round follows yet | Knock-out, winners of that round                |
| Games of a round robin                       | Knock-out from the standings, 2 teams per round |
|                                              | that is still to come after it (final 2, semi-  |
|                                              | final 4, quarter-final 8)                       |
| Swiss rounds                                 | Swiss, or the knock-out for a key F, SF or QF   |
| None                                         | Round robin                                     |

If the last place of a knock-out from the standings is shared with a team that would miss it, the
server refuses with `cutoff_tie` and the names. The manager adds a tie-break round (7.9.3) or
confirms the listed order (`accept_tie: true`).

## Tables (M15-04, M15-15)

A category uses its own active tables. Only a category without own tables uses the tables for every
category, and of those not the ones where games of another format take place. Tables chosen by hand
may be any table the category is allowed on. An event created from a template gets tables with
explicit categories, so categories added later do not move into them.

## Judged categories (M15-03, M15-09, M15-10, M15-20)

- Submitting or correcting a visit needs every grade of the sheet (issue `required`), whatever the
  ruleset says.
- The deliberation is the round whose attempts the ranking adds (`"op": "ADD"`), or one that has
  corrections. It takes no visits (`deliberation_round`).
- A deliberation round is optional in the ranking: without a correction it counts 0 and does not
  make the team provisional. Public rankings of judged categories carry no results per round.
- The best ranked team gets gold whatever its share; the other certificates follow M13-14.

## Removing generated games

`DELETE /api/rounds/{id}/pairing` removes the games of a head-to-head or judged round. It is
refused like a new generation once a game was scored (`games_scored`).

## Several templates in one event (M15-16)

`POST /api/events/{id}/template-categories` with `{ template, categories?: [code] }` adds the
categories of an event template with their game rules and rounds, and the template's tables
for the chosen categories among the ones each table serves. New rounds are unscheduled.
Codes that exist in the event are refused (`code_in_use`). Days, the timetable and event settings
stay as they are. Admins delete an event from its menu while it is a draft.

## Setup steps (M15-14)

The checklist warns at "Rounds" about categories with rounds but no ranking configuration
(`missing_ranking`). It is a warning: the step counts as done and no other step waits for it.
