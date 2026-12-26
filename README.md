# TaskFlow

TaskFlow is a multi-user MERN project and task management SaaS application
built with security-first authentication, workspace/project role-based access
control, soft deletion, sanitized activity history, dashboard analytics, and a
responsive light-theme React frontend.

> **Status:** Phase 10.5 (Final Integration, Quality & Release Readiness) complete.
> Live MongoDB connectivity and cloud deployment have **not** been executed in
> this environment; see [Known limitations](#known-limitations) and
> [Deployment instructions](#deployment-instructions).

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

> **Note:** TaskFlow has **not** been deployed yet in this environment. Use the
> checklist below when deploying to real infrastructure.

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

## Screenshots

Screenshots have not been captured yet. Place verified screenshots under `docs/screenshots/` and link them here:

- _Dashboard overview (placeholder)_
- _Project task board (placeholder)_
- _Workspace analytics (placeholder)_
- _Authentication (placeholder)_

## Known limitations

- **No live MongoDB verification in this repo run**: `MONGODB_TEST_URI` is not configured in this environment, so live persistence, index plans, and transactions were not executed against a real database.
- **No pending-invitation list endpoint**: `GET /api/v1/workspaces/:workspaceId/invitations` does not exist on the backend, so only invitations created during the current page session can be revoked from the UI.
- **No email delivery**: invitation creation returns `emailDeliveryConfigured: false`; raw invitation tokens are returned only in non-production environments and displayed once inside the creation modal.
- **Process-local rate limiting**: multi-instance production deployments should pass a shared store via `rateLimitStoreFactory`.
- **No notifications or real-time updates**: WebSockets/SSE, push/email notifications, and file uploads are not implemented.
- **Timezone**: analytics and deadline buckets use **UTC** calendar day boundaries.
- **Upcoming deadlines response**: `GET /dashboard/upcoming-deadlines` returns `projectId` rather than `projectName`.
- **Bundle chunk warning**: Rollup emits a non-blocking warning that the initial JS entry (`571.93 kB`, gzip `180.12 kB`) exceeds 500 kB after splitting Recharts (`478.87 kB`, gzip `136.67 kB`) into the lazy analytics chunk.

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
