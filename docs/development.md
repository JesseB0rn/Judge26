# Development guide

## Environments (M0-04)

| Environment | Frontend mode / env file            | Backend (`PB_ENV`)                             | Data directory             |
| ----------- | ----------------------------------- | ---------------------------------------------- | -------------------------- |
| development | `vite --mode development`           | `development` → `127.0.0.1:8090`, `--dev`      | `apps/backend/pb_data`     |
| test        | `vitest` / `vite build --mode test` | `test` → `127.0.0.1:8091` (e2e: any free port) | temporary dir per test run |
| production  | `vite build` (`.env.production`)    | unset → `production` (Docker image)            | `/pb/pb_data` volume       |

Frontend variables live in `apps/web/.env*` and are typed in `apps/web/env.d.ts`. Put
machine-specific overrides in `apps/web/.env.<mode>.local` (git-ignored).

| Variable              | Purpose                                              |
| --------------------- | ---------------------------------------------------- |
| `VITE_APP_NAME`       | Display name                                         |
| `VITE_APP_ENV`        | `development`, `test` or `production`                |
| `VITE_POCKETBASE_URL` | PocketBase base URL (`/` in production: same origin) |

The backend wrapper `apps/backend/scripts/pocketbase.mjs` accepts `PB_ENV`, `PB_DATA_DIR` and
`PB_HTTP`, and always points PocketBase at the repository's `migrations/` and `hooks/`.

## Backend

PocketBase is used as a prebuilt binary, pinned in `apps/backend/pocketbase.version`.
`pnpm setup:backend` downloads it and verifies the release checksum. To upgrade, change the
version file and run `pnpm setup:backend` (CI caches by that file's hash).

### Migrations (M0-07)

- JavaScript migrations live in `apps/backend/migrations/` and are applied automatically on
  `serve`, both to fresh and existing databases. Applied migrations are tracked in `_migrations`.
- Files are named `<unix-timestamp>_<description>.js` and must define both an up and a down
  function.
- In development (`--dev`), schema changes made in the admin dashboard are written as new
  migration files automatically. Review and commit them.
- Run manually: `pnpm --filter @judge26/backend migrate up` / `migrate down 1`.
- Every migration that adds collections or indexes needs an integration test (see
  `apps/backend/tests/foundation.test.ts`).

### Hooks

Server-side logic (custom routes, record hooks) lives in `apps/backend/hooks/*.pb.js`. Type
definitions for the JSVM are generated at `apps/backend/pb_data/types.d.ts` after the first start.

### Emails

PocketBase sends verification and password-reset emails. Configure SMTP with environment
variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_TLS`,
`MAIL_SENDER_ADDRESS`, `MAIL_SENDER_NAME`); `APP_URL` sets the frontend URL used in links
(defaults: `http://127.0.0.1:5173` in development, `http://127.0.0.1:4173` in test).
With `SMTP_AUTH=oauth2` email goes to the OAuth mail relay instead (`apps/mail-relay`, M9-D;
`pnpm --filter @judge26/mail-relay start`, with `MAIL_RELAY_HOST=127.0.0.1` for the backend),
see the [deployment runbook](operations/deployment.md#email-with-oauth-microsoft-365).

Without SMTP in development and test, emails are **not sent**. They are printed to the backend
console (`[dev mail] link: …`), available at `GET /api/dev/mails?to=<email>` and shown on the
admins' **Mailbox (dev)** page (`/dev/mailbox`, not in production builds; M8-11). Tests use
this to follow verification and reset links.

Application notifications (registration and schedule emails, M7) are queued in the `mail_outbox`
collection and delivered by a job every minute, with retries; see
[M7 communication](specifications/M7-communication.md). In development and test,
`POST /api/dev/mail-outbox/process` runs the job immediately and `POST /api/dev/mail-failures`
simulates provider failures.

### Engines in hooks

`packages/scoring-engine` and `packages/ranking-engine` are bundled into
`apps/backend/hooks/lib/scoring-engine.js` and `ranking-engine.js` by their `build:hooks` scripts.
The files are generated and git-ignored; the backend's `dev`, `serve:test` and `test` scripts
(`pnpm --filter @judge26/backend engine`) and the Docker build regenerate them. The former
`packages/scheduling-engine` is no longer part of the backend: scheduling now assigns each game to
a fixed-judge table and per-table sequence, without time-slot optimization. After changing an
engine while `pnpm dev` runs, run `pnpm --filter @judge26/backend engine` (the hooks watcher then
restarts PocketBase).

### Hooks and hot reload

In development PocketBase restarts automatically when a file in `hooks/` changes. This is
disabled in test and production (`--hooksWatch=false`) because a restart drops the server
mid-test. Handlers run in isolated JS contexts: module-level variables and functions are not
visible inside handlers, so shared code is `require`d inside each handler from `hooks/lib/`.

### Demo data

With the backend running (`pnpm dev`), `pnpm seed` creates demo accounts (password
`password123`), category templates and a published event with two days, categories, staff
and one team:

| Email                     | Role                            |
| ------------------------- | ------------------------------- |
| `admin@judge26.local`     | Administrator                   |
| `manager@judge26.local`   | Event manager of the demo event |
| `headjudge@judge26.local` | Head judge of the demo event    |
| `judge@judge26.local`     | Judge of the demo event         |

The demo categories also get rounds R1–R3, an example ranking configuration and an example
ruleset; three approved RM-J teams have results. Rounds are on the two competition days, and the
round 3 games of those teams wait on "Table 1" for `judge@judge26.local` to score them (M5). The live ranking of RM-J is public at `/live/{event id}` (M6). The rounds' phases are placed in the
schedule planner at `/events/{event id}/planner` next to registration, lunch, an internal judges'
briefing and the award ceremony, with a custom "Visitors" column for the team briefing (M4-14). The script is idempotent and also creates the superuser `superuser@judge26.local` /
`superuser-password` for the dashboard at http://127.0.0.1:8090/_/.

## Frontend

- Feature code goes into `apps/web/src/modules/<feature>/` (views, components, `api.ts`,
  `routes.ts`, `lib.ts` for pure logic, `__tests__/`). Register module routes in
  `src/router/index.ts`.
- Routes require a signed-in, verified user by default. Use route meta `public`,
  `guestOnly` or `requiresAdmin` (`src/router/guards.ts`). The session store
  (`src/shared/auth/session.ts`) exposes the user, their roles and helpers such as
  `canManageEvent(id)`. These checks are for UX only; the API enforces permissions.
- Use `useSubmit` / `useLoader` (`src/shared/composables/useSubmit.ts`) for API calls and
  `FormField` to show server-side field errors.
- Cross-cutting code goes into `src/shared/` (API client, config, error handling, layout).
- UI primitives come from [shadcn-vue](https://www.shadcn-vue.com/) and are vendored into
  `src/components/ui/`. Add more with:

  ```sh
  cd apps/web && pnpm dlx shadcn-vue@latest add dialog
  ```

  Generated components may be adapted but are excluded from coverage.

### Languages (i18n)

The app ships in German, French, Italian and English; each user picks one
([specification](specifications/i18n.md), [ADR 0009](architecture/decisions/0009-internationalization.md)).

- Never write user-visible text in components: add a message to
  `src/i18n/locales/<language>/<module>.json` for **all four** languages (English defines the keys)
  and use `t('module.key')` from `@/i18n` in templates and scripts. A new module file is registered
  in `src/i18n/schema.ts`.
- Parameters: `"Delete {item}?"` → `t('common.confirmDeleteItem', { item })`. Plurals: three forms
  `"no teams | one team | {count} teams"` → `t(key, count)`.
- Status and option labels: `translatedLabels(keys, (k) => t(...))` returns a lookup object whose
  values follow the current language.
- Format dates and numbers with `src/shared/format.ts` (`formatDateTime`, `formatDay`, `formatTime`,
  `formatNumber`) or `localeTag()`, never with `toLocale*String(undefined, …)`.
- `pnpm lint` rejects raw text in templates (`@intlify/vue-i18n/no-raw-text`);
  `src/i18n/__tests__/messages.spec.ts` checks that every language has the same keys, placeholders
  and plural forms, that messages compile and that Swiss German has no `ß`.
- Server messages: give new errors a code (`fieldError(field, code, message)`, or
  `{ _error: new ValidationError(code, message) }` as the error's data) and add `server.<code>` (or
  `server.fields.<field>.<code>` when the code means different things per field) to the web
  messages. Emails are rendered on the server from per-language templates; new default templates
  go into a migration for every language.
- Unit and e2e tests run in English (jsdom's and Playwright's `en-US`).

### Error handling (M0-06)

- All API errors are converted with `toAppError()` (`src/shared/api/errors.ts`) into an
  `AppError` with a `kind` (`network`, `validation`, `unauthorized`, `forbidden`, `not_found`,
  `conflict`, `server`, `cancelled`, `unknown`), a user-facing `message` and `fieldErrors`.
- Components that handle an error locally use `toAppError()`; otherwise call `reportError()`
  to show a snack bar (`shared/snack.ts`). Uncaught component errors and unhandled promise
  rejections are reported automatically (`installErrorHandling`).
- Server and network error details are never shown to users. Messages are translated (see
  [Languages](#languages-i18n)).

## Testing

| Layer       | Location                                   | Command                 |
| ----------- | ------------------------------------------ | ----------------------- |
| Unit        | `apps/web/src/**/__tests__/`, `packages/*` | `pnpm test`             |
| Integration | `apps/backend/tests/`                      | `pnpm test:integration` |
| E2E         | `e2e/`                                     | `pnpm test:e2e`         |

- Integration tests start an isolated PocketBase per test file via
  `startPocketBase()` (`apps/backend/tests/support/pocketbase.ts`) with a temporary data
  directory and a test superuser. Its users get cheap password hashes (bcrypt cost 4): hashing
  took most of the suite's time. `Fixtures` (`tests/support/fixtures.ts`) creates users with
  roles, events, categories and teams; `expectDenied` / `expectFieldError` assert API
  rejections.
- Component tests mount views with `mountView()` (`apps/web/src/test/utils.ts`), which sets up
  Pinia, a memory router and a pre-populated session; module `api.ts` files are mocked. A request
  that is not mocked fails its test (`src/test/setup.ts`).
- Spec files that need no DOM start with `// @vitest-environment node`, which starts much faster.
- E2E tests build the frontend in `test` mode, start PocketBase with a fresh
  database and a seeding superuser, and run in desktop and tablet (768 × 1024) viewports.
  Every run uses its own free ports, so runs in several checkouts do not disturb each other
  (`e2e/support/servers.ts`; `JUDGE26_E2E_API_PORT` and `JUDGE26_E2E_WEB_PORT` fix them).
  `e2e/support/backend.ts` seeds users and events through the API.
- Name tests after roadmap IDs (e.g. `M0-T04: ...`) so they can be traced from the test plans in
  `docs/test-plans/`.

## Continuous integration (M0-05)

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main`:

1. **checks** – format check, lint, type-check, unit tests with coverage, production build
2. **integration** – backend integration tests against the pinned PocketBase
3. **e2e** – Playwright tests on two machines, half of them each (report uploaded on failure)
4. **docker** – production image build
