# M2 – Scoring rulesets

Refines roadmap milestone M2 (configurable scoring engine). The engine lives in
`packages/scoring-engine` and is independent of Vue and PocketBase. The same code runs in the
browser (live score sheet) and in PocketBase hooks (validation on publish, evaluation API).

## Definition format (schema version 1)

A ruleset is JSON:

```json
{
  "schemaVersion": 1,
  "precision": 0,
  "root": {
    "id": "total",
    "label": "Total score",
    "type": "group",
    "aggregate": "sum",
    "children": []
  }
}
```

| Property           | Notes                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`    | Must be `1`                                                                                                                                                                     |
| `precision`        | Decimal places of all scores, 0–4 (default 2)                                                                                                                                   |
| `zeroPointsTimeMs` | Optional (M10-18): time a completed run with 0 points counts with, 0–3 600 000 ms. Absent: the measured time counts. New first rulesets get 120 000 ([M10 times](M10-times.md)) |
| `root`             | A group. It cannot have a condition or be a deduction                                                                                                                           |

Unknown properties are rejected so that typos do not go unnoticed.

### Common node properties

| Property      | Required | Notes                                                                           |
| ------------- | -------- | ------------------------------------------------------------------------------- |
| `id`          | yes      | Unique in the ruleset; starts with a letter; letters, digits, `_`, `-`; max. 64 |
| `label`       | yes      | Shown on the score sheet                                                        |
| `type`        | yes      | `boolean`, `number`, `select` or `group`                                        |
| `description` | no       | Instructions for judges (M2-01)                                                 |
| `condition`   | no       | The node is only active when the condition holds (M2-10)                        |
| `deduction`   | no       | `true`: the node's score is subtracted (M2-07). Its points must be ≥ 0          |

### Criteria (values entered by judges)

| Type      | Properties                                                   | Score                       |
| --------- | ------------------------------------------------------------ | --------------------------- |
| `boolean` | `points`, `required`                                         | `points` if yes, else 0     |
| `number`  | `pointsPerUnit`, `integer`, `min`, `max`, `unit`, `required` | value × `pointsPerUnit`     |
| `select`  | `options: [{ id, label, points }]`, `required`               | points of the chosen option |

Values on a score sheet are keyed by criterion id: `true`/`false`, a number, or an option id.
`null` means "no value".

### Groups

| Property     | Notes                                                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `aggregate`  | `sum` (M2-06), `max` (M2-08) or `min` (M2-09) of the children's scores                                                            |
| `children`   | Criteria and nested groups (M2-11); at least one                                                                                  |
| `selection`  | `{ min?, max? }` number of selected children (M2-05). `{ "max": 1 }` = mutually exclusive, `{ "min": 1, "max": 1 }` = exactly one |
| `clamp`      | `{ min?, max? }` bounds applied after aggregation, e.g. `{ "min": 0 }` (M2-T07)                                                   |
| `empty`      | Score when no child is answered (M2-T06). Default 0. A group with `empty` always provides a score to its parent                   |
| `distribute` | `{ objects, remainder? }` distribution (M2-16), see below                                                                         |

**Distribution (M2-16).** A `sum` group with `distribute` splits `objects` objects into outcomes.
Each child is one outcome: a `number` criterion with `integer: true` and `min ≥ 0`, scored as a
normal count (count × `pointsPerUnit`). The counts may add up to at most `objects`; the objects
not counted fall into the `remainder` outcome (a label such as "none", no points). Example: 6
objects → 4 partial (× 5), 1 full (× 10), 1 none = 30. Judges see ordinary count fields plus the
remaining objects; counting more than `objects` is the sheet issue `too_many_objects`.

### Conditions

```json
{ "ref": "tower", "op": "eq", "value": "three" }
{ "all": [ … ] }   { "any": [ … ] }   { "not": { … } }
```

| Referenced node | Operators                                                           |
| --------------- | ------------------------------------------------------------------- |
| boolean         | `eq`, `neq` with `true`/`false`; `set`, `unset`                     |
| number          | `eq`, `neq`, `gt`, `gte`, `lt`, `lte` with a number; `set`, `unset` |
| select          | `eq`, `neq` with an option id; `in` with option ids; `set`, `unset` |
| group           | numeric operators on the group's score; `set`/`unset` = answered    |

A referenced criterion that is inactive, or has no valid value, counts as missing: every
comparison is then false (including `neq`); only `unset` is true.

## Semantics

**Activity.** A node is active if its parent is active and its condition (if any) holds.
Inactive nodes score 0, are ignored by aggregations and cannot receive values: a value for an
inactive criterion is reported as `not_eligible`.

**Answered.** A criterion is answered when it has a valid value (including `false` and `0`).
A group is answered when an active child is answered, or when it defines `empty`.

**Selected** (for `selection`): boolean `true`, a chosen option, a number ≠ 0, or a group with a
selected child.

**Group score.**

1. `sum`: sum of the active children's scores. `max`/`min`: the extreme of the answered active
   children; ties resolve to the first child in definition order.
2. No answered child: `empty` (default 0).
3. `clamp` is applied.
4. If the group is a deduction, the result is negated.

**Arithmetic and rounding.** Scores are integers scaled by 10^`precision`. Each criterion's score
is rounded once, half away from zero, after normalizing binary floating-point noise. Sums,
maxima and minima are then exact. Points, clamps and `empty` values with more decimals than
`precision` are rejected.

**Determinism.** Evaluation is a pure function of the ruleset and the values (M2-T12).

**Modes.** `final` (default) reports everything. `draft` (for incomplete sheets) does not report
missing required values or unmet `selection.min`.

## Validation (M2-12)

Ruleset issues have a `code`, a `message` and a JSON `path`. Codes include `invalid_type`,
`required`, `unknown_property`, `invalid_id`, `duplicate_id`, `invalid_range`, `not_integer`,
`negative_value`, `too_many_decimals`, `invalid_condition`, `unknown_reference` (M2-T08) and
`circular_reference` (M2-T09) and `invalid_distribution` (M2-16).

Circular dependencies are found on a graph where a node's activity depends on its parent's
activity and on the nodes its condition references, a group's score depends on its children and
its own activity, and a criterion's value depends on its activity. A condition on a group that
references one of its own descendants is therefore circular.

Score sheet issues use the criterion or group id as path: `invalid_type`, `not_integer`,
`below_minimum`, `above_maximum`, `unknown_option`, `unknown_criterion`, `not_a_criterion`,
`not_eligible`, `required`, `too_many_selected`, `too_few_selected`, `too_many_objects`.

## Examples

`packages/scoring-engine/examples/` holds the WRO 2026 RoboMission score sheets (Elementary,
Junior, Senior) as rulesets, ready to paste into the JSON editor. Repeated objects with
full/partial outcomes are distributions (M2-16), single objects are choices, plain per-object
points are counts, and the bonus task only counts when an earlier task scored. The surprise task
is a count of points. `tests/examples.test.ts` checks that each reaches the sheet's maximum.

## Explanation (M2-13)

Every evaluation returns an explanation tree mirroring the ruleset: per node the label, whether
it was active (and why not), the entered value, its points (contribution after clamp and
deduction), a formula such as `3 × 5 = 15`, `MAX(7, 12) = 12` or
`SUM(50, -5, -10) = 35`, and for `max`/`min` groups the child that determined the score.

## Versioning (M2-14)

Rulesets are stored per game rule (see [Game rules](#game-rules)) in the `rulesets` collection:

| Field                          | Notes                                             |
| ------------------------------ | ------------------------------------------------- |
| `category`                     | Owning category (event category or template)      |
| `game_rule`                    | The game this version belongs to; never changes   |
| `version`                      | 1, 2, 3, … per game rule, assigned by the server  |
| `status`                       | `draft` or `published`                            |
| `definition`                   | The ruleset; drafts may be invalid                |
| `fingerprint`                  | Stable hash of the definition, set on publication |
| `published_at`, `published_by` | Set on publication                                |
| `source`                       | Version this one was derived or copied from       |

- Publishing validates the definition with the engine; invalid rulesets cannot be published.
- **Published versions are immutable** for everyone, including superusers, and cannot be
  deleted. Changes are made in a new draft version (M2-T10).
- The **active** ruleset of a game rule is its highest published version.
- Results (from M5) will reference the ruleset version they were scored with, so recalculation
  always uses the original ruleset (M2-T11). `POST /api/rulesets/{id}/evaluate` evaluates
  values with exactly that version.
- Copying a category (M1-09) copies every game rule, each with its active ruleset as published
  version 1; copied rounds keep their game rule.

Access follows the category: anyone who can see the category can read its rulesets; managers
of the event (admins for templates) create and edit drafts and publish; nothing changes in
archived events.

## Game rules

A category can play different games in different rounds. Each game is a `game_rules` record
with its own score sheet, i.e. its own line of ruleset versions:

| Field         | Notes                                                        |
| ------------- | ------------------------------------------------------------ |
| `category`    | Owning category; never changes                               |
| `key`         | Identifier, unique per category (`^[A-Za-z][A-Za-z0-9_-]*$`) |
| `name`        | Shown to managers and, with several games, to judges         |
| `description` | Optional                                                     |
| `position`    | Display order                                                |

- **Rounds choose their game** (`rounds.game_rule`). A round without one uses the category's
  only game rule; with several game rules and none chosen, points are entered directly.
- The score sheet of a game is the **active version of the round's game rule**. As before, the
  first save pins that version to the sheet/result (M2-T11), so changing a round's game later
  does not change already scored results.
- A ruleset created without `game_rule` joins the category's only game rule; a category without
  one gets a "Main game" (`main`) created automatically. With several game rules, `game_rule`
  is required. A game rule must belong to the ruleset's (or round's) category.
- Deleting a game rule deletes its versions. It is refused once one of its published versions
  scored a result (game or score sheet). Deleting the category still cascades.
- Game rules have the same access rules as rounds.
- Migration `1763500000_game_rules` creates a `main` game rule for every category that had
  rulesets and assigns it to all of its versions and rounds.

## Example

`EXAMPLE_RULESET` in `packages/scoring-engine/src/example.ts` uses every feature and is the
starting point for new rulesets in the editor. The roadmap fixtures M2-F01 to M2-F05 are encoded
in `packages/scoring-engine/tests/fixtures.test.ts`.

## Visual builders (M2-15, M3-18)

Rulesets (Definition tab) and ranking configurations (Configuration tab) open in a visual editor
with three views of the same text: **Diagram**, **List** and **JSON**. Phones start with the list,
because a diagram that fits them is too small to read. All views share one source of truth, so
validation, preview and saving are identical, and nothing builder-specific (e.g. block positions)
is stored: a definition opened and saved without edits is unchanged (M2-T14, M3-T16).

- **Values flow left to right.** Criteria and rounds are on the left, groups and calculations in
  the middle, the total or the ranking on the right. Blocks say what they do in words ("Only the
  highest counts", "Only if Tower is Three levels"). A color names a kind of value
  (`shared/diagram/tones.css`): green yes/no, orange numbers, teal choices and rounds, gray groups
  and calculations, blue the result, violet conditions.
- **Add block** lists every kind of block with an explanation and names the group it goes into. For
  rankings it offers the category's rounds that the configuration lacks.
- **Connecting:** drag the dot on the right of a block onto a group to place it there, or onto the
  diamond on top of a block to add a condition clause (dashed). For rankings, a connection into a
  calculation adds or replaces inputs, one into the ranking adds or replaces ranking keys (the
  first ranks, the next ones break ties). Dropping anywhere on a block uses its free input; inputs
  that cannot take the connection are dimmed.
- **The inspector** opens for the selected block or connection and offers every wiring action as a
  form (parent group and order, condition rules, inputs, ranking keys), so the canvas is never
  required (touch, keyboard, screen readers). It also sets whether a criterion must be answered
  and whether a round is optional. Ids and rarely used settings are under _Advanced_. Conditions
  nested deeper than one and/or level are edited as JSON in the inspector.
- **Validation** is the engine's: blocks with issues are outlined red, the toolbar shows the error
  count and the messages are listed below. Circular conditions or calculations can be drawn, are
  reported on the block and block publishing / saving (M2-T15, M3-T17). Valid but probably
  unintended rankings get a hint: a round left out, a block that leads nowhere.
- **Live values** show on each block: the score sheet values entered on the Preview tab, or one
  chosen team's ranking calculation (M3-16).
- **View:** scrolling pans until the edge and then scrolls the page; pinching or Ctrl/Cmd with
  scrolling zooms. The diagram opens at 80 % or larger so its text stays readable. Full screen,
  fit and clean up (automatic layout) are in the toolbars; dragged block positions last until the
  structure changes.
- **Keys:** Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z (or Ctrl+Y) redo, Ctrl/Cmd+D duplicate, Ctrl/Cmd+S
  save, Delete removes the selected block or connection, Escape clears the selection or leaves
  full screen. "Load example" and JSON typing can be undone too.
- **Unsaved edits:** leaving the page, or showing another version or game, asks first.
