# Architecture

## High-level architecture

TaskFlow uses a React single-page application for the browser and a modular
Express REST API for business operations. MongoDB stores application data through
Mongoose. The backend implements cookie-based authentication/session
management, workspace membership authorization, and workspace-scoped project
management.

```text
Browser / React SPA
  -> TanStack Query + Axios
  -> Express REST API (/api/v1)
  -> Controllers / services / validators
  -> Mongoose models
  -> MongoDB Atlas
```

## Backend structure

The backend is a modular MVC-style application:

- `config/`: environment, database, cookie, and security configuration
- `models/`: shared Mongoose schemas
- `modules/`: feature routes, controllers, services, and validators, including
  authentication and workspaces
- `middleware/`: authentication, authorization, validation, and errors
- `utils/`: reusable helpers and structured logging
- `routes/`: API version and module registration
- `app.js`: Express middleware and routes
- `server.js`: process startup and database connection

Routes should remain thin. Controllers translate HTTP requests and responses;
services implement business rules. Authorization must use workspace membership
and role data from the backend, never a role or permission supplied by the client.

## Frontend structure

The frontend is feature-oriented:

- `assets/`: static visual resources
- `components/`: reusable and accessible UI components
- `pages/`: route-level screens
- `layouts/`: dashboard and authenticated shell layouts
- `hooks/`: reusable TanStack Query and application hooks
- `services/`: Axios API clients
- `context/`: authentication and workspace state
- `routes/`: route definitions and protected-route guards
- `schemas/`: Zod form schemas
- `utils/`: formatters and generic helpers

## Authentication and workspace state

The configured Axios client sends cookies as credentials. Authentication
tokens must not be stored in localStorage or sessionStorage. Authentication
screens are not included yet.

Workspace routes use a workspace identifier in the URL. The backend resolves the
authenticated user's ACTIVE membership on every request; a client-supplied
workspace or user ID never establishes authorization. The frontend must not
treat hidden navigation or disabled controls as authorization.

## Cross-cutting behavior

- Centralized API error response format
- Request validation before controllers
- Pagination and consistent sorting for list endpoints
- Structured server logs without passwords or tokens
- Helmet, CORS allowlisting, rate limiting, and CSRF controls
- Workspace-level membership and role checks for every workspace operation

## MongoDB integration foundation

The backend loads and validates environment variables in `src/config/env.js`.
MongoDB connection and disconnection are managed through
`src/config/database.js`. Connection calls are deduplicated per Mongoose
instance. Connected, disconnected, and error events are monitored once per
connection; logs omit error messages and connection data. Database state is
derived from Mongoose's `connection.readyState`, so readiness immediately
reflects disconnection and does not rely on an independent boolean.

Startup attempts to connect only when `MONGODB_URI` is configured.
Development may start without MongoDB and remain explicitly disconnected.
Production requires a valid MongoDB URI and JWT configuration.
Production `JWT_SECRET` values must be at least 32 characters and must not be
obvious placeholders or low-variety strings. Generate a value using
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
`JWT_EXPIRES_IN` is validated as a positive duration with an explicit unit,
such as `15m` or `7d`.
`CLIENT_URL` must be a valid HTTP(S) origin; credentials, paths, query strings,
and fragments are rejected. A trailing slash is accepted and normalized away
using `URL.origin` before it is supplied to CORS.

Disconnect requests are deduplicated per Mongoose instance. A request arriving
while Mongoose is already disconnecting waits for its `disconnected` or `error`
event. A successful Mongoose promise is not treated as success unless the
connection's actual ready state is `disconnected`.

HTTP startup waits for the server's `listening` event. Binding failures reject
startup, and any attempted database connection is closed. Graceful shutdown
stops accepting new requests, waits for active requests up to a 10-second
timeout, force-closes connections on timeout, and disconnects Mongoose. A
timeout or cleanup failure is reported as a failed shutdown, not a success.
On a listen failure, the failed HTTP server object is closed when possible and
the database is disconnected. Cleanup errors are returned alongside the
original startup error.

The `/api/v1/health` route is a liveness check and always remains available
while the HTTP process is running. `/api/v1/health/ready` reports readiness
from Mongoose connection state and returns HTTP 503 when disconnected.

## Workspace and membership

`src/models/Workspace.js` stores a trimmed name, generated URL-safe unique slug,
optional description, immutable owner reference, archive timestamp, and
timestamps. The unique slug index is the final collision guard. A duplicate
slug returns HTTP 409 rather than relying on an application-only availability
check. Workspace deletion is a soft archive; archived workspaces are excluded
from member access and listing, and no cascading deletion is performed.

`WorkspaceMember` is the workspace/user join record. Its unique compound
`{ workspace: 1, user: 1 }` index prevents duplicate membership records. Roles
and statuses are centralized constants. Workspace creation gives the creator
an ACTIVE ADMIN membership. Removed members lose access immediately because
authorization resolves an ACTIVE membership for each request; a removed user
can become active again only by accepting a valid invitation.

The centralized permission matrix is:

| Role | Workspace settings/archive | View workspace/members | Change/remove members | Invite | Revoke invitation |
|---|---|---|---|---|---|
| ADMIN | Yes | Yes | Yes | ADMIN, MANAGER, MEMBER | Any active invite |
| MANAGER | No | Yes | No | MEMBER only | Invites created by self |
| MEMBER | No | Yes | No | No | No |

The owner remains an ADMIN and cannot be removed or leave. A workspace must
retain at least one ACTIVE ADMIN. No workspace ownership-transfer endpoint is
implemented.

Workspace and initial ADMIN membership creation use a Mongoose transaction
when supported. On a standalone MongoDB server, the service creates the
workspace in an inaccessible archived state, creates the initial membership,
then activates the workspace. Failed creation triggers compensation scoped to
that newly-created workspace. This is not atomic and does not claim transaction
guarantees. Invitation acceptance uses a
transaction where available; the standalone fallback atomically claims the
invitation before creating/reactivating the unique membership and attempts to
reset the claim on failure.

`WorkspaceInvitation` stores normalized email, role, inviter, expiry and
acceptance/revocation timestamps, and a SHA-256 token hash. Raw invitation
tokens are never stored or logged. A configurable expiry defaults to seven
days. Unique token, partial active email, and TTL indexes support token
uniqueness, duplicate-active-invite prevention, and eventual cleanup. TTL
deletion is asynchronous; API queries always check expiry. No email provider
is configured. Raw invitation tokens are returned only in development/test
responses for manual use, not in production responses; the API reports
`emailDeliveryConfigured: false`.

The workspace and invitation APIs are mounted at `/api/v1/workspaces` and
`/api/v1/invitations`. Cookie-authenticated writes also use the existing
session-bound CSRF and configured-Origin checks. Invitation endpoints have
rate limits; the default limiter is process-local and is not shared across
instances.

## Projects and project membership

Projects are nested under `/api/v1/workspaces/:workspaceId/projects`. The
project router authenticates requests and reuses workspace authorization
middleware; the service independently rechecks the active workspace and
membership before querying a project. Project and member queries always
include both project and workspace identifiers, preventing cross-workspace ID
reuse from granting access.

`Project` stores a name, description, immutable workspace/owner/creator
references, status, optional start/due dates, and timestamps. `ProjectMember`
stores immutable project/workspace/user references, `PROJECT_ADMIN` or
`PROJECT_MEMBER`, active/removed status, the adding user, join time, and
timestamps. Membership is unique per project/user. Workspace ADMIN and MANAGER
can view all active projects; a workspace MEMBER must have an active project
membership. A project ADMIN or owner may manage the project; workspace ADMIN
can also manage it. Only workspace ADMIN or an authorized workspace MANAGER
can archive. Archived projects are soft-archived, hidden from non-ADMINs, and
never cascade-deleted.

Project creation creates the project and creator's initial `PROJECT_ADMIN`
membership in a MongoDB transaction where supported. Standalone MongoDB uses
an `initializing` flag to keep partial projects inaccessible, then activates
the project after membership creation; failed creation attempts compensating
deletion. This fallback is not atomic. Project membership additions, role
changes, and removals use a conditional per-project lock. On standalone
MongoDB the lock serializes each change; a process crash can leave it held and
requires safe manual recovery. Mock tests verify application behavior only;
real concurrency and transaction guarantees require the optional
`MONGODB_TEST_URI` integration suite, and transaction verification requires a
replica-set or sharded test deployment.

## User and authentication foundation

`src/models/User.js` defines a Mongoose user document with trimmed name,
lowercase/trimmed email, bcrypt-only `passwordHash`, `ACTIVE`/`DISABLED` status,
an internal `authRevision`, and timestamps. It declares one unique
`{ email: 1 }` index; registration translates MongoDB duplicate-key error
`11000` to HTTP 409 rather than relying on a race-prone pre-check.

`src/utils/password.js` hashes and compares passwords with bcryptjs at cost
factor 12. User creation validation requires at least 12 characters and rejects
passwords over bcrypt's 72 UTF-8 byte input limit. The model validates that
`passwordHash` has bcrypt hash format and marks the field `select: false`.
`src/modules/users/user.serializer.js` uses a public-field allowlist, excluding
passwords and all other internal fields.

Profile updates currently allow only a non-empty name update. Email changes
remain disabled until a verified email-change flow exists. There are no user
profile routes or workspace authorization in this phase. Registration, login,
refresh, logout, current-user, CSRF bootstrap, and password-change endpoints
are mounted under `/api/v1/auth`.

`src/models/AuthSession.js` stores a user reference, a family identifier, the
user's `authRevision`, a SHA-256 hash of the current opaque refresh token,
hashes of previously consumed refresh tokens, expiration, revocation, and
last-use timestamps. It declares indexes for current/used token hashes,
user/family revocation, and TTL cleanup. Refresh queries explicitly check
`expiresAt`; TTL cleanup is asynchronous. Rotation uses a conditional
`findOneAndUpdate` comparing the presented token hash and active session state,
then rechecks session and user revision before returning tokens. Reuse revokes
the family and fails without issuing another token. Live MongoDB guarantees
require the optional integration suite.

Password changes use a Mongoose transaction to compare-and-set the password
and increment `authRevision`, then revoke sessions atomically. Standalone
MongoDB does not support transactions; only the specific unsupported-
transaction error triggers a fallback that increments the revision atomically
with the password. JWT middleware and refresh processing compare the token/
session revision to the user revision, so old credentials fail closed if
follow-up session cleanup fails. Mocks verify code paths, not transaction
atomicity. The real transaction path requires an explicitly configured
replica-set or sharded `MONGODB_TEST_URI`.

JWT access tokens use HS256 with configured issuer/audience and a 15-minute
default expiration. A 256-bit random opaque refresh token is rotated and stored
only as a SHA-256 hash. Both are HttpOnly cookies; cookie-authenticated writes
require exact configured `Origin` and a session-bound HMAC double-submit CSRF
token in both the readable CSRF cookie and `X-CSRF-Token` header. `/auth/csrf`
can bootstrap the token using an active access or refresh cookie.

Registration returns the safe user object but deliberately does not create a
session; users authenticate with a separate login request. Frontend
authentication/workspace screens and password reset are not implemented.
Unit tests use model/service doubles and do not verify live MongoDB index
creation, transaction atomicity, or conditional refresh behavior. Optional
integration tests require a dedicated `MONGODB_TEST_URI`.

