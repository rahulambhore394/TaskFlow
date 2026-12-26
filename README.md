# TaskFlow

TaskFlow is a full-stack **MERN** (MongoDB, Express.js, React.js, Node.js)
multi-user project and task management SaaS application built with security-first
authentication, workspace/project role-based access control, soft deletion,
sanitized activity history, dashboard analytics, and a responsive light-theme
React frontend.

## Live Demo & Repository

- **GitHub Repository**: https://github.com/rahulambhore394/TaskFlow
- **Live Frontend (Vercel)**: https://taskflow-dun-six.vercel.app
- **Live Backend API (Render)**: https://taskflow-api-frlk.onrender.com/api/v1/health
- **Live DB Readiness**: https://taskflow-api-frlk.onrender.com/api/v1/health/ready
- **CI/CD Pipeline**: GitHub Actions (`.github/workflows/ci.yml`)

## Problem Statement

Small and growing engineering teams often scatter work across chat threads,
spreadsheets, and ad-hoc checklists — losing track of ownership, permissions,
deadlines, and change history. TaskFlow solves this by providing a structured,
multi-tenant workspace where teams can organize projects, assign and track tasks
across `TODO` / `IN_PROGRESS` / `COMPLETED` stages, discuss work through
scoped comments, audit changes via an append-only activity timeline, and monitor
progress through real-time MongoDB-aggregated dashboards and analytics.

> **Status:** Complete & deployed (Phases 0–10.5 + live MongoDB Atlas
> verification + CSRF production hotfix `2a8b83b`). See
> [Known limitations](#known-limitations) and [Testing & debugging highlights](#testing--debugging-highlights).

## Main features

- **Authentication & sessions**: registration, login, HttpOnly access & rotated
  refresh-token cookies, session-bound CSRF protection (in-memory token on the
  client), single-flight `401` refresh recovery, logout with cache clearing,
  password change with session revocation, and rate limiting.
- **Workspace management**: create/update/soft-archive workspaces, sidebar
  workspace switcher, `ADMIN` / `MANAGER` / `MEMBER` role management (protecting
  the owner and last `ADMIN`), invitation creation (development-only raw token
  display; email delivery not configured), session-local revocation, and public
  invitation preview/acceptance (`/invitations/:token`).
- **Project management**: searchable, filterable, paginated project list
  (`PLANNING`, `ACTIVE`, `COMPLETED`, `ARCHIVED`), creation/editing/soft-archiving,
  read-only enforcement for archived projects, and `PROJECT_ADMIN` /
  `PROJECT_MEMBER` membership management.
- **Task management**: responsive 3-column project board (`TODO`, `IN_PROGRESS`,
  `COMPLETED`), strict create workflow with optional follow-up priority and
  assignee updates, editing, assignee-scoped member status updates, soft-delete
  with confirmation dialog, server-driven search/filter/sort/pagination, and
  workspace `My Tasks` page (`GET /dashboard/my-tasks`).
- **Dashboard & collaboration**: live `/` dashboard (overview metrics, My Tasks
  summary, upcoming deadlines in UTC, recent activity), task comments
  (chronological CRUD with author/moderator gating), and reusable activity
  timelines across workspace, project, and task views with allowlisted metadata.
- **Analytics**: lazy-loaded Recharts visualizations for task status, task
  priority, project status, UTC project creation trend, and project completion
  breakdown (handling zero-task projects cleanly).

## Technology stack

- **Frontend**: React 19, Vite 7, JavaScript (ES modules), Tailwind CSS 4,
  React Router 7, TanStack Query 5, Axios, React Hook Form, Zod 4, Recharts 3,
  Lucide React, Sonner.
- **Backend**: Node.js 22+, Express 5, Mongoose 9 (`mongodb@7.9.1`), JWT,
  bcryptjs, cookie-parser, Helmet, CORS, express-rate-limit, Zod 4.
- **Testing**: Jest 30 + Supertest (backend), Vitest 4 + React Testing Library
  + jsdom (frontend), GitHub Actions CI (`.github/workflows/ci.yml`).

## Architecture overview

```text
Browser (React SPA, Vite)
  ├── TanStack Query (hierarchical workspace-scoped cache)
  ├── Axios (withCredentials: true, in-memory X-CSRF-Token, single-flight refresh)
  └── Route-level React.lazy + Suspense code splitting
          │
          ▼  HTTPS + HttpOnly cookies + Origin/CSRF checks
Express 5 API (/api/v1)
  ├── Helmet, strict Origin CORS, 10 KB body limit, cookie-parser
  ├── Auth middleware (JWT + active AuthSession + authRevision)
  ├── Workspace / project / task / comment / activity / analytics modules
  └── Centralized error handler (masks 5xx internals)
          │
          ▼
MongoDB (Mongoose 9 strict schemas, scoped compound indexes, soft deletion)
```

## Folder structure

```text
TaskFlow/
  package.json                 Root npm workspaces scripts
  .gitignore                   Excludes node_modules, dist, .env, logs, coverage
  backend/
    .env.example               Backend environment template (placeholders only)
    src/
      app.js                   Express app composition & route mounting
      server.js                Startup, env validation, graceful shutdown
      config/                  database.js, env.js
      models/                  User, AuthSession, Workspace, WorkspaceMember,
                               WorkspaceInvitation, Project, ProjectMember,
                               Task, Comment, Activity
      modules/                 auth, users, workspaces, projects, tasks,
                               comments, activities, analytics
    tests/                     Jest unit/route tests + optional MongoDB suite
  frontend/
    .env.example               Public frontend env template (VITE_API_URL)
    vercel.json                SPA rewrite fallback for deep links on Vercel
    src/
      styles/tokens.css        Design tokens
      constants/               domain.js, activity.js
      schemas/                 auth, workspace, project, task, comment Zod schemas
      services/                api.js, auth, workspace, project, task,
                               comment, activity, analytics
      hooks/                   useAuth, useWorkspaces, useProjects, useTasks,
                               useComments, useActivities, useAnalytics
      context/AuthContext.jsx  Session recovery, login, register, logout
      components/              ui/, common/, forms/, workspaces/, projects/,
                               tasks/, comments/, activity/
      layouts/                 AuthLayout.jsx, AppLayout.jsx
      routes/                  AppRoutes.jsx (React.lazy), ProtectedRoute, PublicRoute
      pages/                   DashboardPage, auth/, errors/, workspaces/,
                               projects/, tasks/, activity/, analytics/, invitations/
      utils/                   cn.js, errors.js, permissions.js
  docs/                        Architecture, API, database, security, testing,
                               roadmap, phase0, and Code0 usage docs
```

## Installation

Requirements: Node.js 22+ and npm 10+.

```powershell
npm install
```

## Environment configuration

Copy the placeholder templates (never commit real `.env` files):

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

### Backend (`backend/.env`)

- `PORT`: HTTP port (default `5000`).
- `NODE_ENV`: `development`, `test`, or `production`.
- `MONGODB_URI`: MongoDB connection string (optional in dev/test; **required** in production).
- `MONGODB_TEST_URI`: optional dedicated test DB URI (name **must** contain `test`).
- `JWT_SECRET`: signing and CSRF secret (**required** in production, >= 32 random chars; placeholders/low-variety rejected).
  Generate with:
  ```powershell
  node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
  ```
- `JWT_EXPIRES_IN`: access token lifetime (default `15m`).
- `REFRESH_TOKEN_EXPIRES_IN`: refresh session lifetime (default `7d`).
- `WORKSPACE_INVITATION_EXPIRES_IN`: invitation lifetime (default `7d`).
- `JWT_ISSUER` / `JWT_AUDIENCE`: defaults `taskflow-api` / `taskflow-web`.
- `CLIENT_URL`: exact allowed frontend origin (default `http://localhost:5173`; origin only, no paths/queries/credentials).

### Frontend (`frontend/.env`)

- `VITE_API_URL`: backend API base URL (default `http://localhost:5000/api/v1`).
  Never place backend secrets in `VITE_*` variables.

## Local development

```powershell
npm run dev           # Starts backend (5000) and frontend (5173) together
npm run dev:backend   # Backend only
npm run dev:frontend  # Frontend only
```

Health & readiness endpoints:
- `GET /api/v1/health` — liveness (`200`) without requiring MongoDB.
- `GET /api/v1/health/ready` — readiness (`200` when connected, `503` otherwise).

## Test and build commands

```powershell
npm test                 # Runs backend + frontend tests
npm run test:backend     # Jest unit/route tests (excludes tests/integration)
npm run test:frontend    # Vitest + React Testing Library suite
npm run build            # Vite production build -> frontend/dist
npm audit --omit=dev     # Production dependency audit
```

Optional MongoDB integration suite (requires a dedicated test database):

```powershell
$env:MONGODB_TEST_URI = "mongodb://localhost:27017/taskflow_test"
npm run test:integration
```

## Deployment instructions

> **Live deployment:** TaskFlow is currently deployed on Render
> (`https://taskflow-api-frlk.onrender.com`) and Vercel
> (`https://taskflow-dun-six.vercel.app`) backed by MongoDB Atlas. Use the
> checklist below to reproduce the deployment in another account.

### 1. MongoDB Atlas

1. Create a cluster (M0 or higher) and a least-privilege database user.
2. Allow your Render service outbound IPs (or restrict appropriately) in Network Access.
3. Copy the `mongodb+srv://...` connection string into Render's `MONGODB_URI` secret (never commit it).
4. Use a replica-set cluster (Atlas provides this by default) so Mongoose transactions work atomically.

### 2. Render (Backend API)

- **Root directory**: repository root (or `backend` if configuring standalone; monorepo root works with `npm install` + `npm run start --workspace backend`).
- **Build command**: `npm ci --omit=dev` (or `npm install --omit=dev`).
- **Start command**: `npm run start --workspace backend`.
- **Health check path**: `/api/v1/health` (liveness) or `/api/v1/health/ready` (readiness).
- **Environment variables**: set `NODE_ENV=production`, `PORT` (Render injects this automatically), `MONGODB_URI`, strong random `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_IN`, `WORKSPACE_INVITATION_EXPIRES_IN`, and `CLIENT_URL` matching your exact production frontend origin.

### 3. Vercel (Frontend SPA)

- **Root directory**: `frontend`.
- **Build command**: `npm run build` (output directory: `dist`).
- `frontend/vercel.json` is included with a rewrite rule so deep links (`/workspaces/...`, `/login`, etc.) serve `index.html`.
- **Environment variable**: set `VITE_API_URL` to your production API base URL.

### Important cookie / same-site requirement

The backend sets `SameSite=Strict` and `Secure` cookies in production (`backend/src/modules/auth/auth.cookies.js`).
If Vercel (`*.vercel.app`) and Render (`*.onrender.com`) run on **different parent domains**, browsers will refuse to send `SameSite=Strict` cookies on cross-site requests.
To keep `SameSite=Strict` intact in production, either:
- Proxy `/api/v1/:path*` through Vercel rewrites to your Render backend URL and set `VITE_API_URL=/api/v1` (same-origin cookies), **or**
- Place frontend and API on subdomains of the same parent domain (e.g., `app.yourdomain.com` and `api.yourdomain.com`).

## Testing & Debugging Highlights

All automated and live checks verified:

- **Backend unit & route tests** (`npm run test:backend`): **35 suites / 335 tests passed**.
- **Frontend tests** (`npm run test:frontend`): **11 test files / 40 tests passed**.
- **Live MongoDB Atlas integration tests** (`npm run test:integration`): **6 suites / 27 tests passed** against real Atlas replica set (`taskflow_test`).
- **Production build** (`npm run build`): passed with **0 chunk-size warnings** (initial entry JS reduced from `1,160.24 kB` to `256.47 kB` via `React.lazy` + `manualChunks`).
- **Production dependency audit** (`npm audit --omit=dev`): **0 vulnerabilities**.
- **Real bugs identified and fixed during verification**:
  1. **Multi-host MongoDB Atlas URI parsing**: `new URL()` in the 6 integration test files rejected comma-separated replica-set hosts; replaced with strict regex parsing that validates protocol and requires `test` in the DB name.
  2. **CSRF cookie path on non-auth routes (`2a8b83b`)**: `taskflow_csrf` was scoped to `Path=/api/v1/auth`, causing `403 Request verification failed.` on `POST /api/v1/workspaces` and other mutations. Updated cookie path to `/api/v1`, cleared legacy `/api/v1/auth` cookies on logout/reset, and added regression assertions in `auth-routes.test.js`.
  3. **Production cross-site cookie policy**: Configured same-origin `/api/v1/:path*` proxy rewrite in `frontend/vercel.json` so `SameSite=Strict` + `Secure` cookies remain first-party between Vercel and Render.

## AI Development Experience (Code0)

[Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0) was used throughout development for architecture planning, security/dependency audits, and phase-by-phase code reviews. Every Code0 finding was independently verified by inspecting the source files and running the test suite before accepting changes. See [docs/code0-usage.md](docs/code0-usage.md) for the full review log and verification prompts.

1. **Architecture Discovery & Modular MVC Planning (Phase 0 — Prompts 1 & 2)**
   - *How Code0 helped*: Audited the greenfield repository and mapped out a separated `frontend/` + `backend/` monorepo, MVC layering (`models`, `services`, `controllers`, `routes`, `middleware`, `validators`), `WorkspaceMember`-based RBAC, HttpOnly cookie JWT flows, and workspace-scoped compound indexes.
   - *What I independently verified*: Scaffolded the repository, verified `GET /api/v1/health`, and enforced workspace-first query scoping across every Mongoose model and service.
   - *Outcome*: Established clear separation of concerns and prevented cross-workspace data leakage risks from Phase 1 onward.

2. **Dependency Security & Frontend Test Runner Audit (Phase 1)**
   - *How Code0 helped*: Inspected `package.json`, entry points, and `npm audit --omit=dev`, flagging two critical production vulnerabilities in Mongoose 8 (`mongodb` transitive driver) and catching that `npm run test:frontend` exited with code `1` because no Vitest test files existed yet.
   - *What I independently verified*: Reproduced both issues locally with `npm audit --omit=dev` and `npm run test:frontend`, then upgraded Mongoose to `9.13.6` and configured Vitest + React Testing Library.
   - *Outcome*: Eliminated critical production dependency vulnerabilities (`0` vulnerabilities in `npm audit --omit=dev`) and established a working frontend test suite.

3. **Database Lifecycle, Graceful Shutdown & CORS Hardening (Phases 2–2.2)**
   - *How Code0 helped*: Reviewed MongoDB connection event handling, `EADDRINUSE` rejection, graceful shutdown timeouts, `CLIENT_URL` origin normalization, and `disconnectDatabase()` state transitions (`readyState === 3` wait).
   - *What I independently verified*: Exercised startup, shutdown, and environment validation paths across backend tests and confirmed strict `CLIENT_URL` origin matching.
   - *Outcome*: Hardened database connection/teardown reliability and CORS configuration before introducing authentication routes.

4. **Authentication, HttpOnly Cookies & Session Security Review (Phases 3–4.2)**
   - *How Code0 helped*: Reviewed `User` password hashing (`bcryptjs` cost `12`, `select: false`), `authRevision` invalidation, password-change transactions with standalone MongoDB fallback, refresh-token compare-and-swap rotation + family revocation, and `endSession()` separation.
   - *What I independently verified*: Audited `auth.cookies.js` (`httpOnly`, `sameSite: "strict"`, `secure` in production), fixed `taskflow_csrf` cookie path from `/api/v1/auth` to `/api/v1` (`2a8b83b`), and verified `backend/tests/auth-routes.test.js` (**13/13** passing).
   - *Outcome*: Prevented refresh-token replay and resolved cross-path CSRF cookie delivery across workspace, project, task, and analytics routes.

5. **Workspace RBAC, Concurrency & Project Isolation Review (Phases 5–6)**
   - *How Code0 helped*: Audited workspace/project membership checks (`canViewProject`, `canManageProject`, archived read-only enforcement, search regex escaping), catching a bug in `revokeInvitation` where `_id` was omitted in `findOneAndUpdate` and identifying a race condition when removing/demoting the last workspace `ADMIN`.
   - *What I independently verified*: Added `membershipMutationLock`, fixed the `revokeInvitation` filter, and ran workspace and project permission tests covering last-admin protection, invitation revocation, and archived project read-only enforcement.
   - *Outcome*: Closed the invitation-revocation filter bug and serialized membership mutations to preserve workspace admin integrity.

## Screenshots

Captured from the live deployment (`https://taskflow-dun-six.vercel.app`):

### Authentication (`/login`)
![TaskFlow Login](docs/screenshots/01-login.png)

### Workspace Dashboard (`/`)
![TaskFlow Dashboard](docs/screenshots/02-dashboard.png)

### Project Task Board (`/workspaces/:workspaceId/projects/:projectId/tasks`)
![TaskFlow Task Board](docs/screenshots/03-task-board.png)

### Workspace Analytics (`/workspaces/:workspaceId/analytics`)
![TaskFlow Analytics](docs/screenshots/04-analytics.png)

## Known limitations

- **Live MongoDB verification**: all 6 integration suites (27 tests) passed against MongoDB Atlas (`taskflow_test`); rotate the temporary Atlas database password before production use.
- **No pending-invitation list endpoint**: `GET /api/v1/workspaces/:workspaceId/invitations` does not exist on the backend, so only invitations created during the current page session can be revoked from the UI.
- **No email delivery**: invitation creation returns `emailDeliveryConfigured: false`; raw invitation tokens are returned only in non-production environments and displayed once inside the creation modal.
- **Process-local rate limiting**: multi-instance production deployments should pass a shared store via `rateLimitStoreFactory`.
- **No notifications or real-time updates**: WebSockets/SSE, push/email notifications, and file uploads are not implemented.
- **Timezone**: analytics and deadline buckets use **UTC** calendar day boundaries.
- **Upcoming deadlines response**: `GET /dashboard/upcoming-deadlines` returns `projectId` rather than `projectName`.
- **Production bundle**: initial JS entry is `256.47 kB` (gzip `78.14 kB`) with zero Rollup chunk-size warnings after `React.lazy` route splitting and `manualChunks`. Recharts (`470.90 kB`, gzip `134.67 kB`) loads lazily only on `/analytics`.

## Documentation

- [Phase 0 report](docs/phase0-report.md)
- [Implementation roadmap](docs/implementation-roadmap.md)
- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md)
- [API documentation](docs/api-documentation.md)
- [Security strategy](docs/security.md)
- [Code0 usage plan](docs/code0-usage.md)
- [Testing report](docs/testing-report.md)
- [Development progress](DEVELOPMENT_PROGRESS.md)
