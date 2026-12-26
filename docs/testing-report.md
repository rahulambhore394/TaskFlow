# Testing Report

## Phase 1 verification

| Check | Result |
|---|---|
| Backend Jest/Supertest suite | 2 tests passed |
| Health endpoint | Passed: HTTP 200 with the required success response |
| Unknown route | Passed: HTTP 404 with centralized error JSON |
| Frontend production build | Passed: Vite generated `frontend/dist/` |
| Combined development startup | Passed: frontend port 5173 and backend port 5000 started |

No live MongoDB integration test has been run. The MongoDB lifecycle tests use
test doubles and do not require Atlas credentials.

## Phase 1.1 verification

| Check | Result |
|---|---|
| Root `npm test` | Passed: 2 backend tests and 2 frontend tests |
| Frontend Vitest suite | 1 test file passed, 2 tests passed |
| Backend Jest/Supertest suite | 1 test file passed, 2 tests passed |
| Frontend production build | Passed |
| Production dependency audit | 0 vulnerabilities |
| Full dependency audit | 19 moderate development-tool findings remain |
| Combined development startup | Passed |
| Health endpoint | HTTP 200 |
| Unknown route | HTTP 404 |
| Frontend dev server | Accessible at port 5173 |

## Phase 2 verification

Backend tests use environment validation, fake Mongoose instances, and
in-process HTTP requests. They do not require MongoDB Atlas credentials.

Optional real-database tests may use `MONGODB_TEST_URI` and must not run by
default. No live MongoDB connection is claimed unless a real integration test
has been executed against the configured URI.

Phase 2 also verifies startup/shutdown functions with in-memory test doubles.
The suites do not open a real network connection.

Actual Phase 2 live verification:
- Health endpoint: HTTP 200
- Readiness endpoint: HTTP 503 because `MONGODB_URI` was not configured
- Unknown route: HTTP 404
- Frontend: accessible
- Live MongoDB Atlas connection: not verified

## Phase 2.1 verification

New tests cover URL validation, production JWT secret strength, MongoDB
connection event monitoring, concurrent connection deduplication, already
connecting/connected behavior, retry after failure, HTTP listen errors and
occupied ports, startup cleanup, shutdown timeout/failure, duplicate
concurrent shutdown calls, and signal handler exit status. All MongoDB
connection behavior uses test doubles; no Atlas credentials are required.

Actual Phase 2.1 results:
- `npm test`: passed; backend 44 tests and frontend 2 tests.
- `npm run test:backend`: passed; 4 suites, 44 tests.
- `npm run test:frontend`: passed; 1 suite, 2 tests.
- `npm run build`: passed.
- `npm run dev`: both services started.
- Health: HTTP 200; readiness without MongoDB: HTTP 503; unknown route: HTTP 404.
- Frontend: accessible on port 5173.
- Graceful shutdown function and signal-handler path: passed.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Live MongoDB Atlas connectivity: not verified; no URI was supplied.

## Phase 2.2 verification

Tests cover strict HTTP(S) origin parsing and normalization, rejection of user
info/paths/query/fragments/malformed hosts, concurrent database disconnects,
waiting for an already-disconnecting connection, disconnect event errors,
actual ready-state verification, and failed HTTP server cleanup with original
startup-error preservation.

Actual Phase 2.2 results:
- `npm test`: passed; backend 4 suites/63 tests and frontend 1 suite/2 tests.
- `npm run test:backend`: passed; 4 suites, 63 tests.
- `npm run test:frontend`: passed; 1 suite, 2 tests.
- `npm run build`: passed.
- `npm audit --omit=dev`: 0 vulnerabilities.
- `npm run dev`: both applications started successfully.
- Health: HTTP 200.
- Readiness: HTTP 503 with MongoDB disconnected.
- Unknown backend route: HTTP 404.
- Frontend: HTTP 200.
- Live MongoDB Atlas connectivity: not verified; no URI was supplied.

## Phase 2.3 verification

Backend tests now cover the bounded timeout when waiting for an existing
disconnect, listener cleanup on success/error/timeout, concurrent wait
deduplication, direct `mongoose.disconnect()` rejection, connection status
after failure, and a retry after failure. HTTP-level CORS tests verify the
normalized configured origin, rejection of an untrusted origin, and allowed
and disallowed preflight behavior.

Actual Phase 2.3 results:
- `npm test`: passed; backend 5 suites/71 tests and frontend 1 suite/2 tests.
- `npm run test:backend`: passed; 5 suites, 71 tests.
- `npm run test:frontend`: passed; 1 suite, 2 tests.
- `npm run build`: passed.
- `npm audit --omit=dev`: 0 vulnerabilities.
- MongoDB tests used Mongoose test doubles; no live database was used.

## Phase 3 verification

User-model tests use Mongoose document validation without saving to a database.
They verify required fields, email validation/normalization, name trimming,
default status, timestamps schema, bcrypt-hash validation, and the declared
unique email index. Password tests exercise real bcryptjs hashing and
comparison. Validation tests cover strict creation input and protected profile
fields. Serializer tests cover documents, plain objects, excluded internal
fields, and missing/null values.

Actual Phase 3 results:
- `npm test`: passed; backend 9 suites/98 tests and frontend 1 suite/2 tests.
- `npm run test:backend`: passed; 9 suites, 98 tests.
- `npm run test:frontend`: passed; 1 suite, 2 tests.
- `npm run build`: passed.
- `npm audit --omit=dev`: 0 vulnerabilities.
- No live MongoDB was used; unique-index enforcement is declared but not verified against a running database.

## Phase 4 verification

Authentication service, middleware, route, and session-model tests use Mongoose
model doubles and in-process HTTP requests; they do not require Atlas
credentials. They cover registration conflict mapping, generic login failures,
session issuance/revocation, conditional refresh rotation and reuse detection,
simulated concurrent refresh, cookie flags, CSRF and Origin enforcement,
password changes, rate limits, and safe serialization. Password utility tests
use the installed bcryptjs library. These tests do not prove MongoDB's
unique-index enforcement or atomic refresh rotation against a real server.

Actual final results:
- `npm test`: passed; backend 13 suites/149 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 13 suites, 149 tests.
- `npm run test:frontend`: passed; 1 file, 2 tests.
- `npm run build`: passed; production Vite build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run dev`: frontend and backend started. `/api/v1/health` returned HTTP
  200, `/api/v1/health/ready` returned HTTP 503 with MongoDB disconnected, and
  an unknown backend route returned HTTP 404.
- Direct `startServer()` / `shutdownServer()` verification completed cleanly.
- `MONGODB_TEST_URI` was not configured. No live MongoDB connectivity,
  database index enforcement, or database-level refresh atomicity was verified.
- The backend test runner emits Node's experimental VM Modules warning; tests
  still pass.

## Phase 4.1 verification

Mock-based tests cover password-change transaction commit failure, session
revocation failure and rollback, standalone transaction fallback, immediate
login after password change, revision-based access/refresh invalidation,
concurrent requests, compare-and-swap refresh races, malformed hash handling,
reuse/family revocation, expired/revoked sessions, and idempotent logout.
Middleware tests cover incorrect JWT issuer/audience, bad signature,
unsupported algorithm, missing subject/session ID, expiration, revoked
sessions, disabled users, and password-change revisions. Rate-limit tests
exercise a custom injected store factory; the default store remains local.

`backend/tests/integration/auth.mongodb.test.js` is an opt-in suite. Run
`npm run test:integration` with `MONGODB_TEST_URI` pointing to a dedicated
test database whose name contains `test`; the test suite rejects other
database names and deletes only records it creates. It checks live unique
indexes and duplicate registration, refresh conditional rotation and
concurrency/family revocation, TTL index declaration, and password-change
session invalidation. A replica-set or sharded deployment is needed for the
transaction path; a standalone server exercises only the revision fallback.
The normal Jest suite excludes these tests and uses mocks/test doubles.

Actual Phase 4.1 results:
- `npm test`: passed; backend 13 suites/168 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 13 suites, 168 tests.
- `npm run test:frontend`: passed; 1 file, 2 tests.
- `npm run build`: passed; Vite production build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: exited successfully with an explicit warning;
  1 suite/6 tests were skipped because `MONGODB_TEST_URI` is not configured.
- `git diff --check`: passed; edited files also passed a trailing-whitespace
  scan.
- No live MongoDB test ran. Unique-index enforcement, database refresh
  atomicity, TTL deletion behavior, and MongoDB transaction behavior were not
  verified against a real server.

## Phase 5 verification

Workspace tests cover schema validation and index declarations, strict request
allowlists, safe serialization, slug collisions, creator ADMIN membership,
workspace listing/isolation, archive behavior, member role/removal rules,
last-ADMIN and owner protection, invitation hashing/expiry/revocation,
email-matched acceptance, concurrent and repeated acceptance, standalone
fallback behavior, CSRF route wiring, invitation rate limiting, and versioned
route mounting. These normal tests use model doubles or Mongoose document
validation; they do not establish database uniqueness or transaction behavior.

`backend/tests/integration/workspaces.mongodb.test.js` is opt-in and runs via
`npm run test:integration` with `MONGODB_TEST_URI` pointed at a dedicated
database whose name contains `test`. It creates the required indexes and
checks unique slugs, workspace/user memberships, invitation token hashes,
active invitation email uniqueness, TTL index declaration, and concurrent
acceptance. Cleanup is limited to records created by the integration tests.

Actual Phase 5 results:
- `npm test`: passed; backend 18 suites/210 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 18 suites/210 tests.
- `npm run test:frontend`: passed; 1 file/2 tests.
- `npm run build`: passed; production Vite build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: completed; 2 suites/8 tests skipped because
  `MONGODB_TEST_URI` is not configured.
- `git diff --check`: passed; touched-file trailing-whitespace check passed.
- No live MongoDB was used. Unique-index enforcement, concurrent acceptance
  atomicity, TTL behavior, and transaction/fallback guarantees remain
  unverified against a real database.

Remaining limitations:
- Invitation email delivery is not implemented. Raw tokens are returned only
  in development/test responses; production responses indicate that delivery
  is not configured.
- The default invitation rate limits are process-local and not shared across
  application instances.
- Standalone MongoDB fallbacks use compensating writes/conditional invitation
  claims, not multi-document transactions.
- Frontend workspace screens, projects, tasks, comments, and later phases are
  out of scope.

## Phase 5.1 — Workspace Authorization and Concurrency Hardening

The normal Jest suite uses in-memory Mongoose model doubles for workspace
services. New tests cover exact-ID/workspace invitation revocation, repeated
and concurrent revocation, cross-workspace invitation IDs, duplicate slug
creation races, duplicate membership acceptance, ADMIN demotion/removal/leave,
concurrent standalone-lock and mocked-transaction paths, stale-lock fail-closed
behavior, and preservation of an active ADMIN. These tests verify application
control flow only; they are not evidence of MongoDB concurrency or transaction
guarantees.

The optional `backend/tests/integration/workspaces.mongodb.test.js` suite now
also exercises actual workspace/member/partial-invitation indexes, concurrent
slug creation, invitation revocation and acceptance, membership duplication,
last-ADMIN operations, and a real transaction rollback check when the
configured server supports transactions. It uses only `MONGODB_TEST_URI` and
requires a dedicated database name containing `test`.

Actual Phase 5.1 results:
- `npm test`: passed; backend 18 suites/222 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 18 suites/222 tests.
- `npm run test:frontend`: passed; 1 file/2 tests.
- `npm run build`: passed; Vite production build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: completed; 2 suites/14 tests skipped because
  `MONGODB_TEST_URI` was not configured.
- `git diff --check`: passed.
- No live MongoDB was used. Unique-index enforcement, multi-process
  concurrency, transaction behavior, and the standalone lock's behavior under
  real process failure remain unverified.

The standalone membership lock intentionally has no automatic lease: if a
process crashes while holding it, membership mutation fails closed until the
lock is verified and cleared by an operator. This trades availability for
preserving the final-ADMIN invariant.

## Phase 6 — Project Management

The normal project tests validate Mongoose schemas/index declarations, strict
Zod request validation, safe serialization, project creation and fallback
compensation, project filtering/pagination, role and visibility rules,
workspace/project isolation, project membership lifecycle, owner/final-admin
protection, standalone lock behavior, and HTTP route mounting/CSRF wiring.
These tests use model doubles or document validation; they do not verify live
MongoDB index creation, transaction atomicity, or database-level concurrency.

`backend/tests/integration/projects.mongodb.test.js` is opt-in through
`MONGODB_TEST_URI`; the URI must name a dedicated database containing `test`.
It creates indexes, limits cleanup to documents the suite records, checks the
unique project/user index and concurrent membership creation/demotion, and
checks transaction rollback behavior only if the connected server is a replica
set or mongos. A standalone server reports that transaction coverage is not
applicable and exercises the lock fallback instead.

Actual Phase 6 results:
- Focused project tests: 5 suites/30 tests passed.
- `npm test`: passed; backend 23 suites/252 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 23 suites/252 tests.
- `npm run test:frontend`: passed; 1 file/2 tests.
- `npm run build`: passed; Vite production build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: completed; 3 suites/18 tests skipped because
  `MONGODB_TEST_URI` is not configured.
- `git diff --check`: exited 0. The repository worktree is untracked in this
  environment; the explicit trailing-whitespace scan also passed for all 25
  touched files.
- No live MongoDB was used. Unique-index enforcement, database concurrency,
  and transaction behavior were not verified against a live server.

Remaining limitations:
- Standalone project membership mutation locks can remain held after process
  failure; operators must verify state before clearing a stale lock.
- Standalone project creation uses compensating cleanup, not a multi-document
  transaction.
- At the end of Phase 6, tasks, comments, analytics, and frontend project UI
  were still unimplemented; task management is addressed in Phase 7 below.

## Phase 6.1 verification

Project regression tests cover archived-project visibility for workspace
ADMINs, owners, active `PROJECT_ADMIN`s, and ordinary project members across
workspace roles; archived projects remain read-only and archived workspaces
and inactive workspace members deny access. Mock transaction tests execute
callbacks with a session and simulate commit/rollback through in-memory model
snapshots. These are application-control-flow tests, not MongoDB transaction
verification.

The standalone membership lock uses a random owner token and conditional
acquisition/release without automatic expiry. This fails closed if a process
crashes while holding the lock; an operator must drain instances and
conditionally clear the exact stale project/workspace/token tuple. If a
standalone membership write completes but lock release fails, the API returns
HTTP 503 even though the membership change may have persisted; inspect state
before retrying. Project creation compensation is tested for both successful
cleanup and cleanup failure; cleanup failure returns a generic HTTP 503 and
does not report success.

Actual Phase 6.1 results:
- `npm test`: passed; backend 24 suites/271 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 24 suites/271 tests.
- `npm run test:frontend`: passed; 1 file/2 tests.
- `npm run build`: passed; Vite production build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: completed; 3 suites/24 tests skipped because
  `MONGODB_TEST_URI` is not configured.
- `git diff --check` and the explicit trailing-whitespace scan passed.
- No live MongoDB was used. Unique-index enforcement, transaction atomicity,
  database-backed lock recovery, and concurrent multi-process behavior remain
  unverified against a live database.

## Phase 7 — Task Management verification

Task tests cover schema defaults, required references, enum/date validation,
strict field allowlists, safe serialization, existing project-role permission
reuse, workspace/project isolation, archived resource denial, task CRUD and
soft deletion, assignee workspace/project membership, status completion and
reopening, filtering/search/sorting/pagination, and authenticated/CSRF route
wiring. Project members can update status only on their own assigned task;
the status database predicate includes their assignee ID to avoid a stale
authorization decision after concurrent reassignment.

`backend/tests/integration/tasks.mongodb.test.js` is opt-in through
`MONGODB_TEST_URI`, requires a database name containing `test`, and cleans up
only the documents it creates. It exercises task creation, assignment, listing,
status completion, and soft deletion against a configured database. Mocks and
the production build do not establish live MongoDB guarantees.

Actual Phase 7 results:
- Focused task tests: 6 suites/28 tests passed.
- `npm test`: passed; backend 30 suites/299 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 30 suites/299 tests.
- `npm run test:frontend`: passed; 1 file/2 tests.
- `npm run build`: passed; Vite production build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: completed; 4 suites/25 tests skipped because
  `MONGODB_TEST_URI` is not configured.
- `git diff --check` and an explicit trailing-whitespace scan passed.
- No live MongoDB was used; task persistence, database query/index behavior,
  and integration scenarios were not exercised against a real server.

## Phase 10.5 — Final Integration, Quality & Release Readiness verification

Review & optimizations performed:

- **Route-level code splitting** (`React.lazy` + `Suspense` in `AppRoutes.jsx`):
  - Before: single `index-CZAFobVa.js` chunk **`1,160.24 kB`** (gzip **`340.57 kB`**).
  - After: initial `index-rqI6gIty.js` chunk **`571.93 kB`** (gzip **`180.12 kB`**)
    — a **`588.31 kB` (-50.7%) minified / `160.45 kB` (-47.1%) gzip** reduction.
  - Lazy `WorkspaceAnalyticsPage-DRCqbrnx.js` (Recharts): **`478.87 kB`** (gzip **`136.67 kB`**).
- **Responsive chart guard**: added `minWidth={0}` to all 4 Recharts
  `ResponsiveContainer` instances in `WorkspaceAnalyticsPage.jsx`.
- **Deployment config**: added `frontend/vercel.json` SPA rewrite fallback.
- **Security scan**: confirmed zero `localStorage`/`sessionStorage` token
  storage, zero `dangerouslySetInnerHTML`/`innerHTML`/`eval()`, and zero stray
  `console.log()` calls in `frontend/src` and `backend/src`. Verified
  `SameSite=Strict` + `Secure` production cookie behavior and documented the
  same-site/proxy deployment requirement.

Actual Phase 10.5 results (run sequentially):
- `npm run test:frontend`: passed; **11 test files / 40 tests passed** (all lazy routes verified).
- `npm run test:backend`: passed; **35 suites / 335 tests passed**.
- `npm run build`: passed (`vite build`, 16.78s; non-blocking Rollup >500 kB entry warning).
- `npm audit --omit=dev`: passed; **0 vulnerabilities**.
- `git diff --check` and trailing-whitespace scan: passed.
- **Live MongoDB Atlas integration verification (2026-12-26)**:
  - Fixed `assertDedicatedTestDatabase` in all 6 integration test files to
    support multi-host MongoDB replica-set URIs (`new URL()` rejects
    comma-separated hosts) and extended remote-Atlas connection/hook timeouts in
    `projects`, `tasks`, and `workspaces` suites.
  - Executed against real MongoDB Atlas (`taskflow_test` replica set):
    - `auth.mongodb.test.js`: **PASS** (13.2s)
    - `comments-activities.mongodb.test.js`: **PASS** (6.3s)
    - `analytics.mongodb.test.js`: **PASS** (13.5s)
    - `workspaces.mongodb.test.js`: **PASS** (31.7s)
    - `projects.mongodb.test.js`: **PASS** (36.2s)
    - `tasks.mongodb.test.js`: **PASS** (10.2s)
    - **Total: 6 suites / 27 integration tests passed** against real Atlas.
  - Note: Mongoose logged deprecation notices about the `new` option on
    `findOneAndUpdate()` (non-blocking; `returnDocument: 'after'` is preferred
    in Mongoose 9).

## Phase 10.4 — Dashboard, Comments & Activity Timeline verification

New frontend tests cover:

- `src/pages/DashboardPage.test.jsx` (2 tests): overview metrics, My Tasks
  summary, upcoming deadlines, recent activity, workspace switching, empty
  workspace state, and API error handling.
- `src/components/comments/TaskCommentsSection.test.jsx` (2 tests):
  chronological comments, edited badge, whitespace validation, posting comments
  with query invalidation, author/moderator permission gating, inline editing,
  delete confirmation dialog, and error handling.
- `src/components/activity/ActivityTimeline.test.jsx` (2 tests): readable
  labels, allowlisted metadata (never exposing sensitive fields), unknown
  action fallback, pagination, empty and error states.
- `src/pages/analytics/WorkspaceAnalyticsPage.test.jsx` (2 tests): task and
  project analytics summaries, chart regions, zero-task project handling, and
  empty-dataset states.

Actual Phase 10.4 results (run sequentially):
- `npm run test:frontend`: passed; **11 test files / 40 tests passed**.
- `npm run test:backend`: passed; **35 suites / 335 tests passed**.
- `npm run build`: passed (`vite build`, 18.37s; `dist/index.html`, `37.68 kB`
  CSS, `1,160.24 kB` JS; non-blocking Rollup chunk-size warning reflecting
  Recharts bundled in the main chunk, plus upstream Zod v4 `@__PURE__` comments).
- `npm audit --omit=dev`: passed; **0 vulnerabilities**.
- `git diff --check` and trailing-whitespace scan across `frontend/src`: passed.
- All frontend tests mock API modules; no live backend or MongoDB testing was
  performed.

Remaining limitations:
- Main bundle is `1,160.24 kB` minified (includes Recharts); route-level lazy
  loading (`React.lazy`) is recommended in a hardening phase.
- `upcoming-deadlines` does not return `projectName`, so deadline rows link to
  the project task page using `projectId` without inventing extra N+1 fetches.
- Notifications, real-time updates, and Phase 10.5 work remain unimplemented.

## Phase 10.3 — Task Management UI verification

New frontend tests cover (`src/pages/tasks/Tasks.test.jsx`, 7 tests):

- Rendering tasks across `TODO`, `IN_PROGRESS`, and `COMPLETED` columns.
- Creating tasks with title & date-range validation, sending strict `POST /tasks`
  payloads plus follow-up priority `PATCH` and assignee `PATCH` calls.
- Updating task status (quick dropdown and detail modal), reassigning tasks,
  editing task details, and soft-deleting with confirmation dialog.
- Server-driven search, priority filtering, and pagination query parameters.
- Permission-based action visibility (`MEMBER` can update status only on own
  assigned tasks; create/edit/assign/delete controls hidden).
- Archived project read-only behavior (skips `GET /tasks` calls).
- Empty/error states on project tasks and `My Tasks` page rendering with
  section tab switching.
- TanStack Query cache invalidation after mutations.

Test configuration update:
- Set `testTimeout: 15_000` in `frontend/vite.config.js` and
  `configure({ asyncUtilTimeout: 3000 })` in `frontend/src/test/setupTests.js`
  to eliminate parallel jsdom worker contention timeouts.

Actual Phase 10.3 results (run sequentially):
- `npm run test:frontend`: passed; **7 test files / 32 tests passed**.
- `npm run test:backend`: passed; **35 suites / 335 tests passed**.
- `npm run build`: passed (`vite build`, 10.65s; `dist/index.html`, `35.55 kB`
  CSS, `650.87 kB` JS; non-blocking Rollup chunk-size warning and upstream Zod
  v4 `@__PURE__` annotation comment warnings).
- `npm audit --omit=dev`: passed; **0 vulnerabilities**.
- `git diff --check` and trailing-whitespace scan across `frontend/src`: passed.
- All frontend tests mock API modules; no live backend or MongoDB testing was
  performed.

Remaining limitations:
- Board columns reflect the current server-paginated page (no client-side
  filtering across unloaded pages).
- No drag-and-drop; status transitions use accessible `<select>` controls.
- Comments, activity timeline, and analytics/chart screens remain out of scope
  (Phase 10.4+).

## Phase 10.2 — Workspace & Project Management verification

New frontend tests cover:

- `src/pages/workspaces/Workspaces.test.jsx` (5 tests): workspace listing,
  creation with validation, workspace switching via sidebar switcher without
  stale data, empty and error states, member role changes/removal respecting
  last-`ADMIN`/owner rules and `MEMBER` permissions, invitation creation with
  `emailDeliveryConfigured: false` notice + dev-only token label + session-local
  revocation, and invitation acceptance on `/invitations/:token`.
- `src/pages/projects/Projects.test.jsx` (4 tests): project listing, status
  filtering (including `ARCHIVED`), API error handling, project creation with
  date-range validation, `MEMBER` creation restriction, editing, archiving,
  adding project members, and archived read-only UI enforcement.

Actual Phase 10.2 results:
- `npm run test:frontend`: passed; **6 test files / 25 tests passed**
  (after re-running without parallel CPU contention with Jest/Vite build).
- `npm run test:backend`: passed; **35 suites / 335 tests passed**.
- `npm run build`: passed (`vite build`, 48.55s; `dist/index.html`, `33.41 kB`
  CSS, `618.03 kB` JS; non-blocking Rollup chunk-size warning and upstream Zod
  v4 `@__PURE__` annotation comment warnings).
- `npm audit --omit=dev`: passed; **0 vulnerabilities**.
- `git diff --check` and trailing-whitespace scan across `frontend/src`: passed.
- All frontend tests mock API modules; no live backend or MongoDB integration
  testing was performed.

Remaining limitations:
- No backend endpoint exists to list previously created pending workspace
  invitations (`GET /api/v1/workspaces/:workspaceId/invitations`), so only
  session-created invitations can be revoked from the UI.
- Email delivery is not configured on the backend.
- Task, comment, activity, and analytics screens remain out of scope (Phase 10.3+).

## Phase 10.1 — Frontend Foundation and Authentication verification

New frontend tests cover:

- `src/services/api.test.js`: network/timeout and HTTP `400`/`401`/`403`/`404`/
  `429`/`500` error normalization (masking `5xx` server bodies), `withCredentials`,
  in-memory-only CSRF token storage (zero `localStorage`/`sessionStorage` writes),
  single-flight concurrent `401` refresh deduplication, no infinite refresh
  loops on auth lifecycle routes, and CSRF/session cleanup on refresh failure.
- `src/pages/auth/AuthPages.test.jsx`: Login and Registration page rendering,
  links between pages, password show/hide toggle, Zod validation matching
  backend rules (12-char minimum, password match), failed login feedback,
  successful login redirect, and registration redirect to `/login` without
  auto-login.
- `src/context/AuthContext.test.jsx`: authentication loading state, session
  restoration (`bootstrapCsrf` -> `getCurrentUser`), public route redirect for
  authenticated users, logout clearing user state and TanStack Query cache, and
  graceful failed session recovery without stale data.
- `src/App.test.jsx`: authenticated dashboard shell heading, unauthenticated
  redirect from `/` to `/login`, `/unauthorized` page, and unknown-route
  not-found page.

Actual Phase 10.1 results:
- `npm run test:frontend`: passed; **4 test files / 16 tests passed**.
- `npm run test:backend`: passed; **35 suites / 335 tests passed**.
- `npm run build`: passed (`vite build`, 18.59s; `dist/index.html`, `28.85 kB`
  CSS, `550.80 kB` JS; non-blocking Rollup chunk-size warning and upstream Zod
  v4 `@__PURE__` annotation comment warnings).
- `npm audit --omit=dev`: passed; **0 vulnerabilities**.
- `git diff --check` and trailing-whitespace scan across `frontend/src`: passed.
- Live cookie/MongoDB authentication was **not** claimed as verified because
  no configured live backend database is present in this environment.

Remaining limitations:
- Main bundle chunk exceeds Rollup's 500 kB default warning threshold; route
  code-splitting can be introduced in a later phase.
- Workspace, project, task, comment, activity, and analytics screens remain
  out of scope for Phase 10.1 (reserved for Phase 10.2+).

## Phase 9 — Dashboard and Analytics APIs verification

New unit, service, validation, route, and optional integration tests cover:

- Dashboard overview counts, archived/initializing/deleted exclusion, empty
  workspace behavior, `MEMBER` visibility scoping, and unauthorized/archived
  workspace rejection.
- Task analytics grouping by status and priority, completed vs incomplete,
  overdue counts, zero-denominator-safe completion percentages, `projectId`,
  `assigneeId`, `status`, `priority`, and `dateFrom`/`dateTo` filtering, and
  cross-workspace/archived/unauthorized filter rejection.
- Project analytics status counts, UTC `byCreationDate` grouping, per-project
  task counts and completion percentages (including zero-task projects),
  pagination, sorting, archived exclusion, and `MEMBER` scoping.
- Personal task dashboard strict authenticated-user scoping, status and
  deadline summaries, section filtering, pagination, recently updated tasks,
  empty results, and rejection of spoofed `userId`/`assigneeId`/`assignedTo`
  query parameters.
- Recent activity reuse of the existing activity service, project and action
  filtering, pagination, metadata sanitization, and cross-workspace isolation.
- Upcoming deadlines UTC boundary classification (`23:59:59.999Z` vs
  `00:00:00.000Z`), exclusion of completed and undated tasks, bucket/project/
  assignee filtering, and pagination.
- Route-level auth (`401`), workspace membership (`404`), strict Zod
  validation (`400`), generic `500` error masking, and the 4 justified indexes.

Mock tests execute real MongoDB aggregation pipelines against an in-memory
pipeline interpreter; they do not establish live MongoDB query-plan, index, or
runtime guarantees.

`backend/tests/integration/analytics.mongodb.test.js` is included in
`npm run test:integration` and skips cleanly when `MONGODB_TEST_URI` is not
configured.

Actual Phase 9 results:
- Focused Phase 9 tests: 3 suites/25 tests passed.
- `npm test`: passed; backend 35 suites/335 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 35 suites/335 tests.
- `npm run test:frontend`: passed; 1 file/2 tests.
- `npm run build`: passed; Vite production build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: completed; 6 suites/27 tests skipped because
  `MONGODB_TEST_URI` is not configured.
- No live MongoDB was used. Aggregation pipelines, indexes, and performance
  remain unverified against a real MongoDB server.

Remaining limitations:
- Date boundaries are standardized on UTC rather than per-user timezones.
- Analytics APIs are backend-only; no frontend dashboard/analytics views or
  Phase 10 features are implemented.
- No caching or background aggregation jobs exist; very large workspaces may
  eventually require profiling and optimization against live MongoDB.

## Phase 8 — Comments and Activity History verification

New unit/service/API tests cover strict comment and activity schemas, schema
indexes, full workspace/project/task scoping, removed-member rejection,
comment author/project-manager permissions, archived-project read-only
behavior, soft deletion, internal activity generation, workspace-feed project
visibility filtering, safe activity-persistence errors, and nested route/CSRF
wiring. Event-emission tests cover workspace/project transaction-control-flow
paths and task create/update/status/assignment/delete operations. These mock
tests verify application behavior only; they do not establish MongoDB
atomicity or transaction guarantees.

`backend/tests/integration/comments-activities.mongodb.test.js` is included
in `npm run test:integration`. With a dedicated `MONGODB_TEST_URI` it creates
the relevant indexes and exercises comment and activity persistence and
scoped history reads against MongoDB. It does not verify transaction behavior
for the new comment writes. Existing workspace/project/task mutations record
events in their existing transaction callbacks where applicable; direct
writes and standalone fallbacks can commit the business change before an
activity persistence failure, which returns HTTP 503 rather than false
success. No live database guarantee is inferred from mocks.

Actual Phase 8 results:
- `npm test`: passed; backend 32 suites/310 tests and frontend 1 file/2 tests.
- `npm run test:backend`: passed; 32 suites/310 tests.
- `npm run test:frontend`: passed; 1 file/2 tests.
- `npm run build`: passed; Vite production build completed.
- `npm audit --omit=dev`: passed; 0 vulnerabilities.
- `npm run test:integration`: completed; 5 suites/26 tests skipped because
  `MONGODB_TEST_URI` is not configured.
- `git diff --check`: passed; changed-file trailing-whitespace scan passed.
- No live MongoDB was used. Comment/activity collection indexes, persistence,
  database scoping, and any MongoDB transaction/concurrency guarantees remain
  unverified against a real server.

Remaining limitations:
- Activity persistence is not transactionally atomic with direct-write paths
  or standalone fallbacks. The API surfaces a generic 503, but callers must
  refresh state before retrying because the mutation might have committed.
- Activity history is append-only by application convention; it is not a
  tamper-proof or externally replicated audit store.
- Comment/activity frontend screens, analytics, notifications, uploads, and
  dashboard functionality remain out of scope.

Remaining limitations:
- Task management is backend-only; there are no frontend task pages.
- Comments, activity history, analytics, notifications, uploads, and dashboard
  functionality remain out of scope.
- Workspace MANAGER task management follows existing project-management
  permissions: a MANAGER may view projects broadly but can manage task data
  only for a project they own or actively administer.

