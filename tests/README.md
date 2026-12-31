Run `npm test` for intake response handling and work-item actions. The action
checks cover permissions, validation, stale edits, and cache refreshes.

Run `npm run test:db` for the PostgreSQL/PostgREST regression checks. Docker must
be running and these images must be available locally:

```sh
docker pull postgres:17-alpine
docker pull public.ecr.aws/supabase/postgrest:v16.2
```

The database suites create disposable containers, use only synthetic data,
bind any HTTP port to loopback, and remove their containers afterward. They do
not read project credentials or connect to a deployed database. The applicant
ingestion fixture records writes; the rate limiter and intake functions come
directly from the migration being tested.

The work-item database suite verifies comment visibility against task RLS,
writer permissions, author identity, text constraints, and deletion behavior.

Board search tests cover phrases, matching across summary/notes/comments,
literal punctuation, authenticated access, board scope, RLS, and results beyond
the default API row limit. The database suite runs the actual search route
against disposable PostgreSQL and PostgREST containers. Search needs no new
migration; if comments are unavailable, the UI reports that coverage and keeps
summary, notes, and label search available.

Deploy `20261001050307_rate_limit_fixes.sql` after the existing hardening
migration to activate the database fixes. The route change and migration are
compatible with either deployment order.

Apply `20261001051910_task_comments.sql` before deploying the work-item comment
interface. Summary and note editing use the existing tasks table.

For browser checks with synthetic data, run `node tests/fixtures/board-api.mjs`.
In a separate checkout or with no other dev server running, start the app in a
fresh PowerShell terminal:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:4319'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY='local-test-anon-key'
$env:NEXT_PUBLIC_SUPABASE_SCHEMA='proj_mmd'
npm run dev -- --hostname 127.0.0.1 --port 4320
```

Open `http://127.0.0.1:4319/test-login` to test opening cards, saving details,
posting comments, and reloading. Add `?role=leadership` to check the read-only
view. The fixture is in memory and resets when restarted; it does not replace
the PostgreSQL permission tests. Stop both processes and close the test shell
when finished.

## Staff records and CDS access

`staff-cds.test.mjs` covers the due date rules and the staff list import.
`staff-actions.test.mjs` runs the real save actions on the pretend
database in `pretend-db`. `staff-cds-db.test.mjs` runs the migration and checks that the SQL
daily check and the page agree on who is due. `cds-send.test.mjs` and `cds-emails-db.test.mjs` cover the emails to CDS and
check that the UserIDs and codes are never kept. To run it without Docker, point
`TEST_DATABASE_URL` at an empty throwaway database, never a real one.

## Request alerts, licenses and state courses

`request-alerts.test.mjs`, `licenses.test.mjs` and `courses.test.mjs` cover the wording, the reply, expiry and deadline rules and
the save actions. Their `-db` suites run the migrations and check that the SQL and the pages agree.
Each needs its own empty database when run through `TEST_DATABASE_URL`.

`training-list.test.mjs` covers the training list and adding, moving and removing records.
`release-order-db.test.mjs` runs every step from December 29 on in order, undoes them in reverse and runs them again.

## Website analytics

`website-analytics.test.mjs` checks what `/api/t` keeps and refuses, and the names and
periods the pages use. `website-analytics-db.test.mjs` runs the migration, the limits,
who can read, and the rollback. It takes `TEST_DATABASE_URL` too.
