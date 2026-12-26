# Security Strategy

This document describes implemented Phase 3/4/5/6/7 controls and remaining security
work; it is not a claim that the entire application is production-secured.

## Passwords

The Phase 3 password utility uses bcryptjs with cost factor 12. User creation
requires at least 12 characters; passwords exceeding bcrypt's 72 UTF-8 byte
input limit are rejected instead of silently truncated. The utility rejects
empty/non-string input. The model accepts only a bcrypt-shaped `passwordHash`
and marks it `select: false`. Plain passwords and hashes must never appear in
logs or public responses.

The Phase 4 registration, login, and password-change services use these
utilities. Email verification and password reset are not implemented.

## Authentication and sessions

Access JWTs are signed with HS256 and include subject, session ID, and an
internal authentication revision. They are verified with an explicit
algorithm, issuer, audience, and expiration. The default lifetime is 15
minutes. A 256-bit random opaque refresh token is
stored server-side only as a SHA-256 hash and rotated on refresh. Previous
hashes are retained for reuse detection; reuse revokes the session family.
`AuthSession` has explicit expiration checks and a TTL index for eventual
cleanup.

The access and refresh tokens are HttpOnly cookies. Production cookies are
Secure, SameSite=Strict, scoped to API paths, and have no Domain attribute.
JWT secret, issuer, audience, and token durations are backend environment
settings. Registration does not automatically authenticate the user.

Password changes first attempt to update the password and revoke sessions in a
single Mongoose transaction. Transactions require a replica set or sharded
MongoDB deployment. If MongoDB reports the specific standalone-server
transaction limitation, a compare-and-set update changes the password and
increments `User.authRevision` atomically. The access JWT and `AuthSession`
store that revision; middleware and refresh processing compare it against the
current user revision. This invalidates old credentials even if marking
session documents revoked fails. Other transaction errors propagate without
falling back. If fallback session cleanup fails, the password has changed and
old credentials are still rejected; the API returns an explicit service error
asking the user to sign in again.
An `endSession()` error after a successful transaction commit is logged but
does not turn the committed password change into a failed response; the
controller clears the authentication cookies. When the transaction itself
fails, its error remains the operation result even if session cleanup also
fails, and the cleanup failure is logged separately.

The default rate limiter is process-local and is not shared between instances.
`createAuthRouter`, `createWorkspaceRouter`, and `createInvitationRouter` accept
a `rateLimitStoreFactory` that returns a compatible express-rate-limit store.
TaskFlow does not include, configure, or claim a distributed store. Password
reset remains future work.

## Cookies and CSRF

Authentication cookies are HttpOnly, use `SameSite=Strict`, and are Secure in
production. They are scoped to the API paths and do not set a Domain attribute.
CSRF protection is enforced for cookie-authenticated state-changing requests.

The API uses a signed double-submit CSRF token bound by HMAC to the session ID.
For protected writes the readable CSRF cookie must match the `X-CSRF-Token`
header, the signature must validate, and the `Origin` must match `CLIENT_URL`.
`GET /api/v1/auth/csrf` returns a token using an active access or refresh
cookie, allowing a frontend page reload to restore its in-memory token.
Refresh rotation replaces the refresh-token secret but retains the same
session ID, so the existing CSRF token remains bound to that session and can
be reused for the rotated cookies. The token cannot authorize another session;
revoked sessions and credentials with an outdated auth revision are rejected.
SameSite=Strict cookies and the configured-Origin check provide additional
cross-site request protections.

Logout is idempotent and gives the same success response when a session is
absent or already revoked. A session is revoked only when its CSRF token is
valid; invalid CSRF does not mutate session state, and the response does not
reveal whether a user or session exists. The HTTP controller consistently
clears all auth cookies on successful logout responses. Logout can locate a
session by either its current or previously used refresh-token hash, but this
lookup only permits revocation: it never restores or changes the active token.
Repeated logout therefore remains idempotent, including when the supplied
refresh token was already rotated.

## CORS

The backend uses the normalized `CLIENT_URL` as its explicit CORS origin and
does not reflect arbitrary origins. Credentialed browser requests are limited
to that configured origin.

## Security middleware

- Helmet sets standard security headers.
- Express rate limiting applies to authentication and password-change routes.
- Request body limits restrict oversized payloads.
- Input validation rejects malformed values before database operations.
- Centralized error handling avoids exposing stack traces or internal details.

## Injection and mass assignment

Mongoose schemas validate types and fields. Request validators normalize and
explicitly allow only fields accepted by the operation. Query values should not
be passed directly to MongoDB operators. Known MongoDB operator keys and
unexpected fields must be rejected or stripped.

The Zod schemas reject unexpected user-creation fields and permit only a
non-empty name in profile updates. Email updates are not allowed until an email
verification workflow exists. Workspace request schemas are strict and allow
only workspace `name`/`description`, membership `role`, or invitation
`email`/`role` as appropriate; callers cannot submit owner, slug, status,
workspace/user references, archive state, or invitation token hashes. The
public-user, workspace, membership, and invitation serializers explicitly
allowlist response fields and omit password, auth-revision, and invitation-hash
fields.

Task request schemas are also strict allowlists. Callers cannot set workspace,
project, creator, status except through the status endpoint, assignee except
through the assignment endpoint, `completedAt`, or `deletedAt`. Priority is
allowlisted for ordinary task updates. Query filters and sorting are validated
before they are used in database filters; text search is escaped as a literal
string.

The User model normalizes email to lowercase and declares a unique email index.
The database index, rather than an application pre-check, enforces uniqueness
under concurrent writes. Registration maps MongoDB duplicate-key error `11000`
to HTTP 409 without exposing the database error.

Password hashing uses bcryptjs cost 12. Creation and password change require at
least 12 characters, reject whitespace-only input, preserve legitimate
leading/trailing spaces, and enforce bcrypt's 72 UTF-8 byte limit both in Zod
and in `hashPassword()`. Unknown user fields are rejected. Login compares a
dummy bcrypt hash for unknown users to reduce timing-based account enumeration.

## Authorization

Authentication verifies identity. Reusable workspace authorization middleware
resolves the target workspace and ACTIVE membership using the authenticated
user ID and URL workspace ID. Missing/inaccessible workspaces return the same
HTTP 404 shape; permissions are then checked against the centralized role
matrix. The service repeats membership and permission checks before protected
workspace operations. Membership removal is effective on the next request
because workspace access is resolved for every operation.

ADMIN can update/archive workspace settings, change/remove members, and invite
all defined roles. MANAGER can invite MEMBER users and revoke only invitations
they created. MEMBER can view workspace/member data and leave their own
membership. The owner remains ADMIN and cannot leave or be removed; operations also
prevent removal/demotion of the last ADMIN. There is no ownership-transfer
endpoint. Role changes, member removals, and ADMIN self-leave are rechecked
while holding a per-workspace membership-mutation lock. On replica-set/sharded
MongoDB, the lock and membership change are part of the same transaction. On a
standalone server, a conditional workspace-document update serializes the
operation; a held lock rejects concurrent mutations rather than risking the
last ADMIN. A process crash can leave the standalone lock held, so the
operation fails closed until an operator verifies and clears it. Mock-based
concurrency tests do not establish MongoDB transaction or multi-process
concurrency guarantees.

This prevents users from accessing resources by supplying IDs for another
workspace. Project APIs apply the same active-workspace check and include both
workspace and project IDs in resource queries; workspace MEMBER users also
need active project membership for non-archived projects. Project visibility,
management, and archive permissions are centralized. Workspace ADMIN and
MANAGER can view non-archived projects; MEMBER sees only assigned projects.
Archived-project reads require an active workspace membership and are allowed
to workspace ADMIN, the project owner, or an active `PROJECT_ADMIN`.
Consequently, workspace MANAGER/MEMBER users who are neither owner nor
`PROJECT_ADMIN`, and ordinary `PROJECT_MEMBER`s, cannot view archived projects.
Archived projects are returned by list only when `status=ARCHIVED` is
explicitly requested and only for projects the caller may view. Default lists
exclude archives. Archived projects are read-only: details and membership
mutations are rejected, and archiving serializes against membership changes.
Archive is soft and does not cascade-delete data.

Project membership changes and archiving use a conditional per-project lock
with a unique random owner token and token-conditional release. In a
transaction-capable deployment the lock and mutation commit together.
Standalone MongoDB serializes through a conditional single-document lock and
fails closed when locked. There is deliberately no time-based expiry or
automatic reclamation: without reliable operation bounds and lease renewal, an
expiry could let a second operation overlap a legitimate long-running first
operation.
If standalone membership changes succeed but conditional lock release fails,
the API returns HTTP 503 even though the membership write may already be
committed. Inspect both membership state and lock state before retrying; do not
assume the failed response means no change occurred. With a MongoDB
transaction, a release error aborts the transaction instead.

Administrative stale-lock recovery is manual and fail-closed:

1. Drain/stop every application instance that can mutate the affected project
   and verify the lock-owning operation/process has terminated. Do not recover
   while any legitimate operation may still be running.
2. Inspect the exact project document and record its workspace ID and current
   `membershipMutationLock` token. Verify the token is stale using application
   instance/process diagnostics.
3. Clear only that exact lock with a conditional update matching the project
   `_id`, workspace ID, and observed token, setting the lock to `null`. If the
   update matches zero documents, stop and re-inspect; never clear by workspace
   alone or use an unconditional lock deletion.
4. Verify the project and active `PROJECT_ADMIN` memberships before restoring
   traffic.

After verifying the instance is drained and the exact token is stale, the
operator action is equivalent to:

```javascript
db.projects.updateOne(
  {
    _id: ObjectId("<project-id>"),
    workspace: ObjectId("<workspace-id>"),
    membershipMutationLock: "<observed-stale-token>"
  },
  { $set: { membershipMutationLock: null } }
)
```

Proceed only when `matchedCount` is `1`; otherwise stop and inspect the current
document/token again.

Project creation uses a transaction for the project and initial membership
when supported. Standalone creation stages an inaccessible project, creates
the membership, and activates it; failed membership creation triggers
compensating cleanup. Cleanup failure returns a generic HTTP 503 and logs the
project ID plus non-sensitive error types/codes for investigation. The
inaccessible project may remain for manual cleanup. This fallback is not
atomic. Neither mock tests nor standalone compensation establish real
transaction guarantees. Live index/concurrency verification is opt-in through
`MONGODB_TEST_URI`; transaction verification requires a replica-set or sharded
test database.

Task routes are nested under the workspace and project IDs, and the service
rechecks active user/workspace membership, project/workspace ownership, project
visibility, and task/workspace/project ownership for each request. This
database scoping prevents a task ID from another project or workspace from
being used to cross the tenant boundary. Archived workspaces and projects
return no task data. Soft-deleted tasks are excluded from lookup and list
queries.

Task authorization reuses `canViewProject` and `canManageProject` rather than
introducing another role system. Workspace ADMINs can manage tasks in projects
they can access. Workspace MANAGERs can view all non-archived projects under
the existing project policy, but can manage tasks only where the project
policy grants management (they own the project or are active `PROJECT_ADMIN`).
Active project administrators can manage tasks. Active `PROJECT_MEMBER`s can
view tasks and change status only for a task assigned to themselves; they
cannot create, edit other fields, assign, or delete tasks. Status writes from
members include their own assignee ID in the atomic update predicate so a
concurrent reassignment cannot authorize a stale status change.

Assignment and reassignment require the target user to be ACTIVE and to have
both ACTIVE workspace membership and ACTIVE project membership in the exact
project. Workspace or project membership IDs from the request body are never
used as authorization evidence. Task integration tests use the existing
`MONGODB_TEST_URI` convention; mocks do not establish live MongoDB query or
index behavior.

Workspace creation gives its creator an ADMIN membership in the same MongoDB
transaction when transactions are supported. On standalone MongoDB the service
uses a compensating cleanup of the just-created workspace/membership; this is
not atomic. Invitation acceptance similarly uses a transaction where available
and an atomic invitation claim with membership cleanup/retry fallback on a
standalone deployment. Unit tests verify control flow only. A live
replica-set/sharded MongoDB integration run is required before claiming
transaction guarantees.

Invitation tokens are generated from 32 cryptographically random bytes. Only
the SHA-256 hash is persisted, with a unique index; the token hash is excluded
from normal selection and serializers. Tokens are never logged. Development
and test responses return the token for manual testing; production responses
omit it. No email provider is configured, so there is no production invitation
delivery mechanism, and the API reports `emailDeliveryConfigured: false`.
Expiration is configurable via
`WORKSPACE_INVITATION_EXPIRES_IN` (default `7d`); the TTL index is eventual,
and every invitation operation also checks expiry and accepted/revoked state.
Unique partial email/token indexes and conditional acceptance prevent active
duplicates and token reuse. Revocation first authorizes the invitation, then
conditionally updates that same invitation ID and workspace while it is
active, unaccepted, unrevoked, and unexpired. Concurrent or repeated
revocation returns the same not-found response and cannot revoke a different
invitation in the workspace.

## Environment and secrets

Use `.env` files locally and deployment environment variables in hosted
environments. `.env` files must be ignored by Git. No secret may be committed or
placed in `VITE_*` frontend variables.

## Logging and errors

Use structured logs and assign request or correlation IDs where practical. Logs
must redact passwords, tokens, cookies, authorization headers, reset values, and
personal data not required for diagnostics.

## Security audit requirement

Before the final phase is complete, perform and document:
- Dependency scanning
- Authorization tests across workspaces and roles
- Authentication and refresh rotation tests
- CSRF/CORS verification
- Input and NoSQL injection tests
- Secret-scanning review

## Authentication verification limits

The normal Jest/Supertest suite uses model doubles for auth service and
middleware tests. It verifies transaction control flow and auth-revision
fallback behavior, not MongoDB transaction guarantees or database atomicity.
The optional `npm run test:integration` suite uses only `MONGODB_TEST_URI`, and
refuses a database name that does not contain `test`. It exercises unique
indexes and real conditional refresh writes when explicitly configured. A
transaction-capable replica-set or sharded test deployment is required to
exercise password-change transactions. No live guarantee should be claimed
unless those integration tests actually ran.

## Comments and activity history

Comment routes are nested by workspace, project, and task. The service verifies
an active user and workspace membership, checks project visibility through
`canViewProject`, verifies the task belongs to that exact workspace/project and
is not soft-deleted, and scopes each comment lookup by all parent IDs. Removed
workspace members and users who cannot view the project cannot access its
comments. Only the comment author or a user allowed by `canManageProject` may
edit or soft-delete. Archived projects remain readable under the archived
project policy but are read-only for comment changes. Comment writes also use
the existing Origin, CSRF, and authentication middleware.

Activity history is generated only by backend mutation services; clients have
no event-write API. Actions and entity types are enums and action/entity pairs
are validated. Metadata uses strict Zod and Mongoose allowlists, and stores
only changed field names, status/priority/role transitions, assignee IDs, and
date values. It deliberately excludes comment text, email addresses, request
bodies, passwords, cookies, access/refresh/CSRF values, invitation tokens, and
full documents. Activity responses use safe actor serialization and metadata
serialization.

Workspace activity feeds are restricted to the authenticated user's active
workspace membership and include project events only when centralized project
authorization permits viewing those projects. Project and task feeds enforce
the full workspace/project/task hierarchy; task history is not available for
soft-deleted tasks. Archived workspaces never expose activity.

Activity writes run within existing transaction callbacks for workspace and
project creation, membership changes, invitation acceptance, project archive,
and other mutations that already use `runWorkspaceTransaction`. On
transaction-capable MongoDB, an activity-write error aborts the mutation
transaction. Direct writes and standalone fallbacks cannot provide that
atomicity: if activity persistence fails after the business write, the API
returns HTTP 503 (not success), but the mutation may have committed. Clients
must refresh state before retrying to avoid duplicating a committed action.
The error response contains no database details. Mock tests exercise
application error/control flow only and are not evidence of MongoDB
atomicity. Live persistence/index checks require the optional
`MONGODB_TEST_URI` integration suite; the comments/activity suite does not
claim a transaction guarantee.

## Phase 9 — Dashboard and Analytics Security

- **Authentication & membership**: Every dashboard/analytics route requires
  `authenticate` and `requireWorkspaceMember`. Both the middleware and service
  verify active user status, non-archived workspace state, and active workspace
  membership. Archived workspaces and unauthorized callers receive HTTP `404`
  to avoid leaking resource existence.
- **Project visibility & cross-workspace isolation**: All aggregations and
  queries scope by `workspace` ObjectId first and restrict `project` to the
  active, non-archived, non-initializing projects returned by `canViewProject`.
  The correlated `$lookup` in project analytics re-verifies `$workspace`,
  `$project`, and `deletedAt: null` inside the inner pipeline.
- **Untrusted query IDs**: Optional `projectId` and `assigneeId` parameters are
  validated as ObjectIds and verified to belong to the requested workspace
  (active visible non-archived project for `projectId`; active
  `WorkspaceMember` for `assigneeId`). Cross-workspace, archived, or
  inaccessible IDs return HTTP `404`.
- **Personal dashboard anti-spoofing**: `GET /dashboard/my-tasks` derives the
  target assignee strictly from `request.auth.userId`. Its `.strict()` Zod
  schema rejects `userId`, `assigneeId`, `assignedTo`, and any unknown query
  parameters with HTTP `400`.
- **Safe serialization & metadata**: No raw MongoDB documents are returned.
  Tasks use `serializeTask`, project analytics uses strict field projection and
  serialization, and `dashboard/recent-activity` delegates to the existing
  activity service and `serializeActivity` allowlist so sensitive fields are
  never exposed.
- **Bounded work & error masking**: Pagination is capped at 50 items per page,
  date-group buckets are capped at 90 UTC dates, and unexpected database errors
  are masked as generic HTTP `500` `"Internal server error"` responses.
- **No new infrastructure or caching**: No Redis, Kafka, background workers, or
  cross-user caches were introduced, eliminating cache-poisoning and
  cross-tenant cache-leak risks.

## Phase 10.5 — Release-Readiness Security Review

- **Browser storage**: Scanned `frontend/src` — zero tokens, refresh tokens, or
  session credentials are stored in `localStorage` or `sessionStorage`. CSRF
  tokens are kept strictly in memory.
- **XSS / DOM sinks**: Scanned `frontend/src` — zero `dangerouslySetInnerHTML`,
  `innerHTML`, or `eval()` calls; React auto-escaping is used throughout.
- **Debug logging**: Scanned `frontend/src` and `backend/src` — zero stray
  `console.log` statements exposing request payloads or credentials.
- **Cross-site cookie deployment consideration (verified)**:
  `backend/src/modules/auth/auth.cookies.js` sets `sameSite: "strict"` and
  `secure: config.nodeEnv === "production"`. If the frontend (e.g., Vercel) and
  API (e.g., Render) are deployed on **different parent domains**, browsers will
  not send `SameSite=Strict` cookies on cross-site XHR/fetch requests. Production
  deployments must keep frontend and API same-site (custom subdomains or a
  same-origin `/api/v1` proxy rewrite) rather than weakening cookie policy.
- **Error masking & validation**: Frontend `normalizeApiError` masks `5xx`
  server bodies; backend central error handler masks `500` details. Strict Zod
  validation is enforced on both client and server.
- **Known gaps remaining**: Rate limiting still uses the process-local default
  store (`rateLimitStoreFactory` is available for a shared store in
  multi-instance production). Email delivery for invitations is not configured.
  Live MongoDB index/transaction guarantees require running
  `npm run test:integration` against a dedicated `MONGODB_TEST_URI`.
