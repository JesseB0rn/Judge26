# Runbook: load testing

`loadtest/` plays a competition day against a running Judge26: spectators on the public pages, TV
displays, judges scoring at their tables and head judges approving. It needs only Node.js 24, no
installation.

## What it does to the server

Know this before pointing it at production:

- **It writes.** Setup creates one event named `[LOAD TEST] …` with its own teams, tables, games and
  judge accounts. Judges and head judges write to that event only.
- **The test event is public.** Public pages exist for published events only, so it is listed at
  `/live` from setup until teardown.
- **It sends no email.** Teams have no contact address and accounts use `@loadtest.invalid`, which
  can never be delivered. Your own superuser sign-in may cause PocketBase's sign-in alert to you.
- **Traces remain** after teardown: entries in the audit log, and the request logs until they expire.
- **Everything shares one server.** At high load the real app is slow or unavailable too, and failed
  requests can trigger the [monitoring](monitoring.md) alerts.

It refuses to start while another public event has a competition day between yesterday and tomorrow,
and for any server but this machine unless `--confirm` repeats the host name.

## Run it

Pick a quiet time, tell the monitoring recipients, and create a
[backup](backup-and-restore.md) first.

```sh
export PB_SUPERUSER_EMAIL=… PB_SUPERUSER_PASSWORD=…     # for setup and teardown only
TARGET="--target https://judge.example.org --confirm judge.example.org"

pnpm loadtest:setup $TARGET                       # 72 teams, 12 tables, 216 games
pnpm loadtest:run $TARGET --profile smoke         # 1 minute: does everything work?
pnpm loadtest:run $TARGET --profile regional
pnpm loadtest:teardown $TARGET                    # lists what it would delete
pnpm loadtest:teardown $TARGET --yes              # deletes it
```

In zsh, write `${=TARGET}` instead of `$TARGET`.

| Profile    | Viewers              | Staff and displays              | Duration | Question                             |
| ---------- | -------------------- | ------------------------------- | -------- | ------------------------------------ |
| `smoke`    | 3                    | 2 judges, 1 head judge, 1 TV    | 1 min    | Does the test itself work here?      |
| `regional` | 60                   | 12 judges, 2 head judges, 3 TVs | 10 min   | Is a normal event comfortable?       |
| `final`    | 300                  | 12 judges, 3 head judges, 6 TVs | 15 min   | Is a national final comfortable?     |
| `spike`    | 30 → 400 in 30 s     | 12 judges, 2 head judges, 3 TVs | 7.5 min  | What if everybody opens the link?    |
| `stress`   | 25 → 1000 in 9 steps | 12 judges, 3 head judges, 3 TVs | ≤ 18 min | Where is the limit? Stops when found |

Run them in this order and stop at the first that fails. Between long runs, tear down and set up
again: judges use up their games (the report says so). Setup sizes: `--categories`, `--teams` and
`--tables` (per category), `--rounds`, `--reviewers`.

Meanwhile, watch the server with `docker stats`.

**Stopping:** Ctrl+C ends all load at once. The run also stops by itself when, over 15 s, more than
10 % of requests fail or the p95 exceeds 10 s, and when `/api/app/health` reports `down`. After an
interrupted setup or run, teardown still finds everything.

## Read the result

The run prints a table and `PASSED` or `FAILED`; the JSON is in `loadtest/.state/` (not committed; it
also holds the test accounts' password). The limits are in `loadtest/profiles.mjs`. They are a
starting proposal, not agreed requirements: adjust them to what the organizers need.

- **change on screen**: from the first notice of a change until a viewer has the new data. This is
  what the audience notices.
- **autosave draft**, **submit score**: what judges notice. They must stay fast while viewers load.
- **generator warning**: the testing machine was too slow, so the latencies are not the server's.

## What is simulated

The requests follow the web app's code (`loadtest/lib/people.mjs` names the views):

- **Viewers** open the page with its scripts, load the event and a ranking, keep a realtime connection,
  poll the revision every 20 s, switch category now and then, and leave after 3–15 minutes. A new
  visitor takes their place.
- **Every change reloads everybody.** Creating, submitting and approving a sheet raises the event's
  revision; each open public page then loads the event and its ranking again, at the same moment. These
  bursts, not the steady traffic, are the main load.
- **Judges** sign in, open the next game, autosave after each criterion and submit. **Head judges**
  approve from the queue and return about 1 sheet in 20.

Not simulated: robot and parts checks, head-to-head and judged categories, managers editing the
schedule, exports, script chunks loaded later than the first page, and slow mobile networks. All load
comes from one address, so per-address limits of a proxy or of PocketBase would apply to all of it.

## Where there is headroom

Profiled on 2026-12-26 with local throwaway servers: PocketBase limited to one CPU on a laptop, without
Caddy; one event with 72 teams and 216 games, half of them approved. Compare the numbers with each
other; a production server will have different absolute ones.

### Findings (before the improvements)

| Request                 | CPU per request | Why                                                                     |
| ----------------------- | --------------- | ----------------------------------------------------------------------- |
| Review queue            | 131 ms          | 794 database calls: 441 for round phases and 216 for sheets, one by one |
| Login                   | 75 ms           | Password hashing; intended                                              |
| Public ranking          | 24 ms           | Ranking computed again for every viewer; each team loaded again by id   |
| Public event            | 23 ms           | All games, sheets and teams loaded and built again for every viewer     |
| A judge's games         | 16 ms           | Same per-game lookups as the review queue, for one table                |
| Revision poll           | 0.5 ms          |                                                                         |
| Page with its 25 assets | 4 ms            | 1.3 MB; PocketBase sends it uncompressed and without `Cache-Control`    |

**The bottleneck is the public reload.** One change makes every viewer load the event and a ranking at
once, about 42 ms of CPU per viewer. From the code, a game causes about four changes (sheet created,
submitted, and approval of sheet and game). Judges share the server, so they wait behind the audience.

### Done: improvements 1 and 2

1. **The public event and ranking are cached per revision** (`cachedJson` in `hooks/lib/live.js`): the
   finished JSON is kept in `app.store()` and built again only after a change, or after 60 s as a
   safety net. Whether the event is public is checked on every request. Head-to-head drafts show live
   match scores but do not raise the revision, so the time of the last such save is part of the
   cache's version.
2. **The review queue loads in bulk** (`eventGames` in `hooks/lib/judging.js`): all sheets in one query
   and the phases once per round. A judge's own list shares the second part, without a clear gain.

CPU per request: public event 23 → 1.3 ms, public ranking 27 → 2.3 ms, review queue 130 → 74 ms.

One change with everybody reloading at once (median of 3):

| Viewers | All have the new data | CPU per change | Server memory |
| ------- | --------------------- | -------------- | ------------- |
| 25      | 1.1 s → 0.4 s         | 1.1 s → 0.33 s | 231 → 146 MB  |
| 60      | 2.6 s → 0.2 s         | 2.5 s → 0.37 s | 199 → 147 MB  |
| 150     | 6.2 s → 0.5 s         | 6.2 s → 0.63 s | 756 → 165 MB  |

`loadtest:run` for 65 s with 60 viewers, 3 TVs, 12 judges and 2 head judges, and games 2.5 times faster
than in the real profiles. Before, it broke four limits; now it passes (p95):

|                  | Before | Now    | Limit |
| ---------------- | ------ | ------ | ----- |
| Public event     | 4.8 s  | 1.0 s  | 1.5 s |
| Public ranking   | 4.9 s  | 1.0 s  | 1.5 s |
| Change on screen | 6.5 s  | 1.3 s  | 5 s   |
| Autosave draft   | 3.6 s  | 0.2 s  | 1 s   |
| Server memory    | 704 MB | 480 MB |       |

The run ended before any score was approved, so it covers starting and submitting sheets only.

### Done: improvements 3 and 4

3. **Public pages spread their reloads** (`spread` in `useLiveUpdates.ts`): each waits a random 0–3 s,
   and changes meanwhile are part of the same reload. Pages of judges and managers reload at once as
   before.
4. **Browsers keep the assets** (`hooks/http.pb.js`): `Cache-Control: public, max-age=31536000,
immutable` for `/assets/*`, whose names contain a content hash. A missing asset is now a 404 error
   instead of `index.html`.

Also, a page load fetches the messages of one language instead of four: 84 kB instead of 198 kB of
compressed script (`apps/web/src/i18n`).

Spreading, measured on 2026-12-27: with and without it at the same time on two local servers limited
to one CPU each, 50 s, 80 viewers, 3 TVs, 12 judges, 2 head judges. The laptop was busy with other work,
so compare the columns only with each other; one run each (p95, median where noted):

|                          | At once | Spread |
| ------------------------ | ------- | ------ |
| Autosave draft           | 0.91 s  | 0.21 s |
| Public event             | 2.3 s   | 0.41 s |
| Public ranking           | 2.6 s   | 0.49 s |
| Change on screen         | 3.4 s   | 2.6 s  |
| Change on screen, median | 0.89 s  | 1.1 s  |

The price: with few viewers a change appears about 1.5 s later than it could.

### Next, in this order

1. **Build once per change**: requests that arrive while the first one is still building build the
   payload too. Not measured.
2. **Then size the server** with `regional`, `final` and `stress` on the real host. Memory is the thing
   to watch on 1 GB.

**Not worth it:** more prewarmed hook runtimes. `--hooksPool=60` instead of 15 left the CPU per change
almost the same.

Not covered: Caddy's compression and TLS, several CPUs, head-to-head and judged categories. After each
improvement, run `regional` and then `stress` again and update this section.
