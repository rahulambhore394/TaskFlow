# Code0 Usage Plan

Code0 is a required assistance tool for this assessment. It can help explain
existing code and proposed flows, but all findings must be independently
verified.

## 1. Repository architecture understanding

Ask Code0:
- Explain the purpose of each major folder and module.
- Identify the request flow from routes to models.
- Point out architecture boundaries and circular dependencies.

Inspect:
- `README.md`
- package manifests
- route, service, controller, and model files

Independently verify:
- Open the referenced files.
- Trace one real request with the running application or tests.

Evidence:
- A short repository map with file links and a representative request trace.

## 2. Authentication and authorization tracing

Ask Code0:
- Trace login, refresh, logout, and protected-route authorization.
- Identify which role and membership checks protect each endpoint.

Inspect:
- Auth middleware
- cookies and refresh-token logic
- route authorization middleware
- workspace membership queries

Independently verify:
- Review the code directly and run positive and negative authorization tests.

Evidence:
- Test cases showing unauthorized cross-workspace attempts are rejected.

## 3. Database relationships and indexes

Ask Code0:
- Explain document relationships and workspace isolation.
- Identify missing indexes or invalid parent references.

Inspect:
- Mongoose schemas
- compound and foreign-key-like indexes
- service queries

Independently verify:
- Validate schema output and run Mongoose query plans or representative tests.

Evidence:
- Schema summary and index list.

## 4. Frontend to backend request tracing

Ask Code0:
- Trace a form submission through React Query, Axios, routing, controller,
  service, validation, and database.

Inspect:
- API client
- feature hooks
- protected routes
- backend routes and validators

Independently verify:
- Run the flow in browser developer tools and through API tests.

Evidence:
- Successful request/response sample and UI behavior.

## 5. Bug and test review

Ask Code0:
- Review test failures and identify the smallest root-cause fix.
- Check whether tests cover isolation, authorization, validation, and edge cases.

Inspect:
- Test output
- failing source
- diff and test coverage

Independently verify:
- Reproduce the failure and rerun the smallest focused test.

Evidence:
- Before/after test result and brief root-cause note.

## 6. Verified Code0 Review Log (Phases 0–6)

The following Code0 VS Code extension reviews were executed during TaskFlow development and independently verified against the codebase and test suite:

1. **Architecture Discovery & Planning (Phase 0 — Prompts 1 & 2)**
   - *How Code0 helped*: Inspected the empty repository, verified Git/remote state, and mapped out a modular monorepo (`frontend/` + `backend/`), MVC layering (`models`, `services`, `controllers`, `routes`, `middleware`, `validators`), `WorkspaceMember`-based RBAC, HttpOnly cookie JWT flows, and compound workspace-scoped indexes.
   - *Independent verification*: Scaffolded the monorepo, verified `GET /api/v1/health`, and enforced workspace-first query scoping across all models and services.
   - *Outcome*: Established clean separation of concerns and avoided cross-workspace data leakage risks from Phase 1 onward.

2. **Dependency Security & Frontend Test Setup Audit (Phase 1)**
   - *How Code0 helped*: Audited `package.json`, entry points, and `npm audit --omit=dev`, flagging two critical vulnerabilities in Mongoose 8 (`mongodb` transitive driver) and identifying that `npm run test:frontend` exited with code 1 because no Vitest test files existed yet.
   - *Independent verification*: Ran `npm audit --omit=dev` and `npm run test:frontend` locally to reproduce both issues, then upgraded Mongoose to `9.13.6` and configured Vitest + React Testing Library.
   - *Outcome*: Eliminated critical production dependency vulnerabilities (`0` vulnerabilities in `npm audit --omit=dev`) and established a passing frontend test runner.

3. **Database Lifecycle, Graceful Shutdown & CORS Hardening (Phases 2–2.2)**
   - *How Code0 helped*: Reviewed MongoDB connection lifecycle, `EADDRINUSE` handling, shutdown timeouts, `CLIENT_URL` origin normalization, and `disconnectDatabase()` state transitions (`readyState === 3` wait).
   - *Independent verification*: Exercised startup/shutdown paths and backend integration/unit tests, confirming clean connection teardown and strict origin validation.
   - *Outcome*: Hardened server lifecycle reliability and environment configuration validation before adding auth routes.

4. **Authentication, HttpOnly Cookies, CSRF & Session Security (Phases 3–4.2)**
   - *How Code0 helped*: Reviewed `User` schema (`bcryptjs` cost 12, `select: false` on password), `authRevision` invalidation, password-change transactions with standalone MongoDB fallback, refresh-token compare-and-swap rotation + family revocation, and `endSession()` separation.
   - *Independent verification*: Verified cookie flags (`httpOnly`, `sameSite: "strict"`, `secure` in production), CSRF double-submit header validation (`taskflow_csrf`), and ran `backend/tests/auth-routes.test.js` (**13/13** passing after aligning `setCsrfCookie` `path: "/api/v1"`).
   - *Outcome*: Prevented refresh-token replay and resolved cross-path CSRF cookie delivery between `/api/v1/auth` and workspace endpoints.

5. **Workspace RBAC, Concurrency & Project Isolation (Phases 5–6)**
   - *How Code0 helped*: Reviewed workspace and project membership enforcement (`canViewProject`, `canManageProject`, archived read-only rules, search regex escaping) and caught a bug in `revokeInvitation` where `_id` was omitted in `findOneAndUpdate`, plus race conditions when removing/demoting the last workspace `ADMIN`.
   - *Independent verification*: Added/ran workspace and project permission tests (`membershipMutationLock`, last-admin guard, invitation revocation, and archived project read-only checks).
   - *Outcome*: Fixed the `revokeInvitation` filter bug and serialized membership mutations to protect workspace admin integrity.

## 7. Ready-to-Run Code0 Prompts & Verification Guide (Phases 9–10.5)

Use the prompts below in the Code0 VS Code extension to inspect the later-phase modules (not yet executed in the Phase 0–6 log above):

### Prompt 1 — Architecture & Request-Flow Understanding
> Trace an authenticated, CSRF-protected request from `frontend/src/services/api.js` through `backend/src/app.js`, `auth` middleware, workspace/project permission middleware, controller, service, Mongoose model, and serializer. Verify how workspace isolation is enforced at every layer without trusting client-supplied IDs.

### Prompt 2 — Authentication, Cookies & CSRF Debugging
> Inspect `backend/src/modules/auth/auth.cookies.js`, CSRF middleware, and `frontend/src/services/api.js`. Verify why `taskflow_csrf` uses `path: "/api/v1"` (instead of `/api/v1/auth`), how legacy cookie paths are cleared on logout/reset, and how `HttpOnly` access/refresh cookies behave across same-site Vercel proxy rewrites (`frontend/vercel.json`) and local dev.

### Prompt 3 — MongoDB Aggregation Pipelines & Analytics
> Inspect `backend/src/modules/analytics/analytics.service.js`. Verify how `$facet` and workspace-isolated `$lookup` pipelines compute overview metrics, task/project analytics, and UTC day boundaries (`today`, `next 7 days`, `overdue`) without double-counting or loading full collections into Node.js memory, and check whether existing indexes support these `$match` stages.

### Prompt 4 — Frontend API Client & Single-Flight Token Refresh
> Inspect `frontend/src/services/api.js` (`performSingleFlightRefresh`, `csrfToken` in-memory cache, `normalizeApiError`, and `withCredentials: true`). Verify that concurrent `401` responses trigger only one refresh request, avoid infinite retry loops, never persist tokens in `localStorage`/`sessionStorage`, and clear TanStack Query cache on logout.

### Prompt 5 — Production Performance & Code Splitting
> Inspect `frontend/src/routes/AppRoutes.jsx` and `frontend/vite.config.js`. Verify how `React.lazy` + `Suspense` route-level splitting and `manualChunks` (`react-vendor`, `data-vendor`, `forms-vendor`, `charts-vendor`, `ui-vendor`) isolate heavy dependencies like Recharts from the initial entry bundle, and verify the resulting chunk sizes with `npm run build`.
