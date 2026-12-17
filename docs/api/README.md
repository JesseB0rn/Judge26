# API

The backend is PocketBase. Collection CRUD endpoints follow the
[PocketBase Web API](https://pocketbase.io/docs/api-records/); access is controlled by each
collection's API rules (defined in migrations).

## Caching

API responses must never be cached; see [M3 spec](../specifications/M3-rounds-and-ranking.md#caching).

## Concurrent edits

Updates that send `expected_updated` (the record's `updated` value they were based on) are refused
with `409` if the record changed since; score corrections send `expected_corrections`. See
[M7 security](../specifications/M7-audit-backup-security.md#concurrent-updates-m7-t10).

## Error format

All errors use PocketBase's format:

```json
{
  "status": 400,
  "message": "Failed to create record.",
  "data": {
    "key": { "code": "validation_required", "message": "Cannot be blank." }
  }
}
```

## Custom endpoints

| Method   | Path                                      | Auth                   | Description                                                                                                   |
| -------- | ----------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| GET      | `/api/health`                             | public                 | PocketBase health check (built-in)                                                                            |
| GET      | `/api/app/info`                           | public                 | `{ name, environment }`; verifies that hooks are loaded                                                       |
| POST     | `/api/events/{id}/schedule/generate`      | event managers         | Creates missing games and assigns tables/sequences; `{ dry_run, category? }`; `409` report if infeasible (M4) |
| POST     | `/api/events/{id}/schedule/judges`        | event managers         | Adds/removes judges of single games; `{ games, add, remove, expected }`; `409` if a game changed (M14)        |
| GET      | `/api/events/{id}/schedule/validation`    | event staff            | All current table/sequence assignment issues and planner warnings (`planner_issues`, M4)                      |
| GET      | `/api/events/{id}/planner`                | verified users         | Schedule planner data; internal blocks and warnings for staff only (M4-14)                                    |
| GET      | `/api/judging/assignments`                | verified users         | Games on the tables the user judges (M5)                                                                      |
| GET      | `/api/judging/review-count`               | verified users         | Score sheets waiting for review in the user's review events, total and per event (Review badge, D2-04)        |
| GET      | `/api/events/{id}/judging`                | reviewers              | All games of the event with their score status (M5)                                                           |
| GET/PUT  | `/api/rounds/{id}/checks`                 | table judge, reviewers | A table's robot check (`?table=`) / check or reopen a team (M10-B)                                            |
| POST     | `/api/rounds/{id}/checks/ready`           | table judge, reviewers | A table's check is complete (ready for the run) (M10-11)                                                      |
| POST/DEL | `/api/rounds/{id}/release`                | reviewers              | Release a synchronous round (reason if tables are not ready) / withdraw (M10-11)                              |
| PUT      | `/api/rounds/{id}/check-mode`             | reviewers              | `synchronous`, `asynchronous`; `off` for managers (M10-09)                                                    |
| GET      | `/api/rounds/{id}/file`                   | see spec               | The round's randomization file once shown; 404 for others (M10-17)                                            |
| POST/DEL | `/api/rounds/{id}/file`                   | reviewers              | Upload or replace (multipart `file`) / remove the round file (M10-17)                                         |
| GET      | `/api/events/{id}/checks`                 | reviewers              | Parts checks and robot checks per round and table (M10-13)                                                    |
| GET      | `/api/events/{id}/print`                  | reviewers              | Teams with games, rounds with phases, tables with judges for the print center (M10-31)                        |
| GET      | `/api/judging/parts-checks`               | verified users         | Parts checks of the user's tables (`?table=` for head judges) (M10-16)                                        |
| POST     | `/api/parts-checks/{id}/tables/{table}`   | table judge, reviewers | Confirm (or undo) the parts check for a table (M10-16)                                                        |
| POST/DEL | `/api/parts-checks/{id}/complete`         | reviewers              | Complete (`force` with open tables) / reopen a parts check (M10-16)                                           |
| GET/PUT  | `/api/games/{id}/sheet`                   | table judge, reviewers | Score sheet page data / autosave a draft (M5)                                                                 |
| POST     | `/api/games/{id}/sheet/{action}`          | see spec               | `submit`, `approve`, `reject`, `correct` ([M5 spec](../specifications/M5-judging.md#api))                     |
| GET      | `/api/public/events`                      | public                 | Published and archived events with their days (M6)                                                            |
| GET      | `/api/public/events/{id}`                 | public                 | Schedule, game states, categories and publication state ([M6 spec](../specifications/M6-live.md))             |
| GET      | `/api/public/categories/{id}/ranking`     | public                 | Published official and live ranking, progress (M6)                                                            |
| GET      | `/api/mail/templates/variables`           | admins                 | Variables of each email template (M7-02)                                                                      |
| POST     | `/api/mail/outbox/{id}/retry`             | admins, event managers | Queue a failed email again ([M7 spec](../specifications/M7-communication.md#api))                             |
| GET/POST | `/api/events/{id}/notifications/schedule` | event managers         | Affected teams / email their schedule (M7-04)                                                                 |
| GET      | `/api/events/{id}/staff`                  | event managers         | Staff with invitation status; `DELETE …/staff/{assignment}` removes a role (M8-09)                            |
| POST     | `/api/events/{id}/invitations[/preview]`  | event managers         | Invite people by name and email, or preview it ([M8 spec](../specifications/M8-invitations.md#api))           |
| POST     | `/api/invitations/{id}/resend\|revoke`    | event managers         | Send an invitation again / revoke it (M8-09)                                                                  |
| GET/POST | `/api/invitations/lookup`, `…/accept`     | public                 | Inspect / accept an invitation link (M8-10)                                                                   |
| GET      | `/api/events/{id}/board`                  | event managers         | Assignment board data ([M8 spec](../specifications/M8-board.md#api))                                          |
| POST     | `/api/events/{id}/board/…`                | event managers         | Move teams (one or several), judges and tables; create and label tables (M8-E, M10-E)                         |
| GET      | `/api/events/{id}/setup`                  | event managers         | Setup checklist ([M8 spec](../specifications/M8-event-setup.md#api))                                          |
| GET/POST | `/api/events/{id}/template`               | event managers/admins  | Download the event as a template / save it to the library (M8-21)                                             |
| POST     | `/api/event-templates[/{id}/events]`      | admins                 | Upload a template file / create an event from a template (M8-22, M8-23)                                       |
| POST     | `/api/view-as`                            | admins                 | View the app as a role of an event ([M8 spec](../specifications/M8-view-as.md#api))                           |
| GET/POST | `/api/view-as`, `/api/view-as/end`        | the switched token     | The current view session / end it (M8-15)                                                                     |

## Collections

| Collection         | Purpose                           | Access             | Migration                                                              |
| ------------------ | --------------------------------- | ------------------ | ---------------------------------------------------------------------- |
| `users`            | Built-in auth collection          | PocketBase default | –                                                                      |
| `app_settings`     | Platform-wide key/value settings  | superusers only    | `1762700000_create_app_settings.js`                                    |
| `tables`           | Event tables with a fixed judge   | event managers     | `1763100000_m4_scheduling.js`, `1763200000_m5_round_table_sequence.js` |
| `round_phases`     | Placed phases of rounds (M4-14)   | event managers     | `1763800000_m4_planner.js`                                             |
| `schedule_blocks`  | Custom planner blocks (M4-14)     | event managers     | `1763800000_m4_planner.js`, `1763900000_m4_planner_columns.js`         |
| `schedule_columns` | Custom planner columns (M4-14-33) | event managers     | `1763900000_m4_planner_columns.js`                                     |
| `team_documents`   | Files attached to teams (M1-13)   | event managers     | `1764000000_team_documents.js`                                         |
| `score_sheets`     | Judge score sheets (M5)           | read-only via API  | `1763300000_m5_judging.js`                                             |
| `score_audit`      | Append-only score audit (M5)      | read-only via API  | `1763300000_m5_judging.js`                                             |
| `live_revisions`   | Change counter per event (M6)     | read-only via API  | `1763400000_m6_live.js`                                                |
| `mail_templates`   | Email templates (M7-02)           | admins (edit only) | `1764100000_m7_communication.js`                                       |
| `mail_outbox`      | Queued and sent emails (M7-01)    | read-only via API  | `1764100000_m7_communication.js`                                       |
| `schedule_notices` | Last notified schedule per team   | internal           | `1764100000_m7_communication.js`                                       |
| `audit_log`        | Administrative actions (M7-08)    | read-only via API  | `1764200000_m7_audit_log.js`                                           |
