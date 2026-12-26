# API Documentation

The API prefix is `/api/v1`. Workspace-scoped endpoints require an authenticated
user and an ACTIVE membership for the target workspace. Cookie-authenticated
mutations also require the existing configured-Origin and session-bound CSRF
checks.

## Health

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| GET | `/health` | Liveness check; remains HTTP 200 while the process is running | Public or internal only |
| GET | `/health/ready` | Readiness check; HTTP 200 when MongoDB is connected, otherwise HTTP 503 | Public or internal only |

## Auth

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| POST | `/auth/register` | Create a user | Public, configured Origin |
| POST | `/auth/login` | Authenticate and issue cookies | Public, configured Origin |
| POST | `/auth/refresh` | Rotate refresh credentials | Refresh cookie and CSRF |
| POST | `/auth/logout` | Revoke session and clear cookies | Configured Origin; valid CSRF required to mutate a session |
| GET | `/auth/csrf` | Bootstrap a session-bound CSRF token | Active access or refresh cookie |
| GET | `/auth/me` | Return current profile | Active access cookie |
| PATCH | `/auth/change-password` | Change password and revoke sessions | Access cookie and CSRF |

All auth routes are prefixed with `/api/v1`. Registration accepts JSON
`{ "name", "email", "password" }`, normalizes email, and returns HTTP 201 with
`{ "success": true, "data": { "user": ... } }`. It does not automatically log
the user in. Duplicate email returns HTTP 409.

Login accepts `{ "email", "password" }`; unknown email, wrong password, and
disabled accounts return the same HTTP 401 response. Success sets
`taskflow_access` and `taskflow_refresh` HttpOnly cookies and returns the safe
user plus a CSRF token in JSON. Access and refresh tokens are never returned in
response bodies.

Refresh requires the refresh cookie and `X-CSRF-Token`; the token must match
the `taskflow_csrf` cookie and be signed for the active session. Refresh success
rotates both auth cookies. Reuse revokes the session family and returns HTTP
401. `GET /auth/csrf` returns a session-bound token in `data.csrfToken`; after
access-token expiry it can bootstrap using the refresh cookie. The frontend
should retain the token in memory and send it in `X-CSRF-Token` for refresh,
logout, and password-change requests.

Logout is safe to repeat and clears all three cookies. It returns the same
success response whether the session is absent, already revoked, or revoked by
the request; a valid session-bound CSRF token is required to mutate session
state. The current or previously rotated refresh token can locate the session
for revocation, but logout never restores a token or reactivates a session.
Invalid CSRF does not expose whether a session exists.

Password change accepts `currentPassword` and `newPassword`. It attempts to
change the password and revoke sessions in one MongoDB transaction. If the
MongoDB deployment does not support transactions, it atomically increments the
user's `authRevision` with the password update; old access and refresh
credentials are rejected by revision checks even if session-record cleanup
fails. If that fallback cleanup fails, the API returns HTTP 503, clears auth
cookies, and requires a fresh login. `/auth/me` returns only the safe
serialized user.
If transaction commit succeeds but Mongoose session cleanup fails afterward,
the committed password change still returns success and the API clears all
authentication cookies; the cleanup failure is logged separately. A
transaction failure remains an error; a cleanup failure does not replace it.
Refresh-token rotation retains the session ID, so the session-bound CSRF token
remains valid across rotation; it cannot be reused to authorize a different
session.

Authentication writes require an `Origin` exactly matching normalized
`CLIENT_URL`. Access cookies are scoped to `/api/v1`; refresh and CSRF cookies
are scoped to `/api/v1/auth`. All use SameSite=Strict; auth cookies are
HttpOnly, and production cookies are Secure. Rate-limit responses use HTTP 429
with the standard `{ "success": false, "message": ... }` error shape.
The default rate-limit store is process-local. A compatible shared store may be
injected with `rateLimitStoreFactory`; no distributed store is bundled or
configured.

Forgot/reset-password endpoints and frontend login screens are not implemented.

## Workspaces

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| POST | `/workspaces` | Create workspace and initial ADMIN membership | Authenticated |
| GET | `/workspaces` | List the caller's ACTIVE workspaces | Authenticated |
| GET | `/workspaces/:workspaceId` | Get workspace details | ACTIVE member |
| PATCH | `/workspaces/:workspaceId` | Update name/description | ADMIN |
| DELETE | `/workspaces/:workspaceId` | Soft-archive workspace | ADMIN |
| GET | `/workspaces/:workspaceId/members` | List ACTIVE members and safe user details | ACTIVE member |
| PATCH | `/workspaces/:workspaceId/members/:memberId` | Change member role | ADMIN |
| DELETE | `/workspaces/:workspaceId/members/:memberId` | Remove member or leave own membership | ADMIN or self |
| POST | `/workspaces/:workspaceId/invitations` | Invite an email | ADMIN or MANAGER (role restrictions apply) |
| DELETE | `/workspaces/:workspaceId/invitations/:invitationId` | Revoke active invitation | ADMIN or inviting MANAGER |

Workspace creation accepts `{ "name": "Design Team", "description": "..." }`.
The service generates a URL-safe slug from the name; clients cannot set `slug`,
`owner`, membership, or archive fields. A collision returns HTTP 409. Success
returns safe `workspace` and initial `membership` objects. Listing returns
`{ "workspaces": [...] }` containing only non-archived workspaces for which the
caller has an ACTIVE membership. Workspace deletion sets `archivedAt`; it does
not delete memberships or cascade-delete other data.

Workspace/member/invitation bodies use strict Zod allowlists. Invalid input or
IDs return HTTP 400; missing or inaccessible workspace resources return HTTP
404; insufficient permissions return HTTP 403; uniqueness/last-ADMIN conflicts
return HTTP 409. The authenticated identity comes only from the access-token
middleware, never from request-body IDs.

### Role permissions

| Capability | ADMIN | MANAGER | MEMBER |
|---|---:|---:|---:|
| View workspace and members | Yes | Yes | Yes |
| Update settings or archive workspace | Yes | No | No |
| Change roles/remove other members | Yes | No | No |
| Invite MEMBER | Yes | Yes | No |
| Invite MANAGER or ADMIN | Yes | No | No |
| Revoke any active invitation | Yes | No | No |
| Revoke own active invitation | Yes | Yes | No |
| Leave own membership | Yes, except owner | Yes | Yes |

The owner remains ADMIN and cannot be removed or leave. A workspace cannot be
left with zero ACTIVE ADMIN memberships. Removed memberships are denied on
subsequent requests. There is no ownership-transfer API.
Role changes, member removals, and ADMIN self-leave are serialized per
workspace and recheck the actor and target membership inside the serialized
operation. A standalone MongoDB lock conflict returns HTTP 409; if a process
crashes while holding the lock, later membership mutations fail closed until
the lock is safely cleared.

### Invitations

`POST /workspaces/:workspaceId/invitations` accepts
`{ "email": "person@example.com", "role": "MEMBER" }`. The token is generated
with a cryptographically secure random source and only its SHA-256 hash is
stored. In development/test the response contains `invitationToken` to support
manual acceptance. Production responses omit the token. No email provider is
configured, so the response sets `emailDeliveryConfigured` to `false` and
production email delivery is not implemented. Expiration defaults to seven days and can be changed with
`WORKSPACE_INVITATION_EXPIRES_IN`.

`GET /invitations/:token` is public and returns only the workspace's public
name/slug, invited role, and expiry; it does not reveal the invitee's email.
`POST /invitations/:token/accept` requires authentication, CSRF validation, and
an authenticated email matching the invite. Successful acceptance creates or
reactivates one ACTIVE membership and consumes the invitation. Accepted,
revoked, expired, or malformed invitations cannot be reused. Concurrent
acceptance is guarded by conditional invitation updates and the unique
workspace/user membership index. Revocation updates only the requested
invitation ID in the specified workspace, and only while that invitation is
active, unaccepted, unrevoked, and unexpired. Missing, cross-workspace,
already-revoked, or concurrently revoked invitations return HTTP 404 without
exposing token data.

Invitation endpoints are rate-limited (default process-local store). The
default rate limits are not shared across multiple backend instances. A
compatible express-rate-limit store can be supplied when constructing the
workspace/invitation routers.

## Projects

Project endpoints are nested under `/workspaces/:workspaceId/projects`. Each
request requires an authenticated user and active workspace membership. Project
and member records are always queried within both the URL workspace and project.

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| GET | `/workspaces/:workspaceId/projects` | List/filter/paginate projects | Workspace ADMIN/MANAGER; MEMBER sees assigned active projects |
| POST | `/workspaces/:workspaceId/projects` | Create project and initial `PROJECT_ADMIN` membership | Workspace ADMIN or MANAGER |
| GET | `/workspaces/:workspaceId/projects/:projectId` | Get project | Active workspace member; archived-project policy applies |
| PATCH | `/workspaces/:workspaceId/projects/:projectId` | Update allowlisted project fields | Workspace ADMIN, project owner, or active project ADMIN |
| DELETE | `/workspaces/:workspaceId/projects/:projectId` | Soft-archive project | Workspace ADMIN or authorized workspace MANAGER |
| GET | `/workspaces/:workspaceId/projects/:projectId/members` | List active project members with safe user fields | Project viewer |
| POST | `/workspaces/:workspaceId/projects/:projectId/members` | Add/reactivate active workspace member | Project manager |
| PATCH | `/workspaces/:workspaceId/projects/:projectId/members/:memberId` | Change project role | Project manager |
| DELETE | `/workspaces/:workspaceId/projects/:projectId/members/:memberId` | Remove member or leave project | Project manager or self |

Project creation accepts `{ "name": "Roadmap", "description": "...", "startDate": "2026-01-01", "dueDate": "2026-03-01" }`. Name is required; other values are optional. The server assigns workspace, owner, creator, status, and initial `PROJECT_ADMIN` membership. Clients cannot submit protected references or internal flags.

List queries support `page`, `limit` (maximum 100), `search`, `status`,
`owner`, `sortBy` (`createdAt`, `updatedAt`, `name`, or `dueDate`), and
`sortOrder`. Default lists omit archived projects. Only workspace ADMIN can
request all archived projects. Other ACTIVE workspace members receive only
archived projects they own or administer as an active `PROJECT_ADMIN`. An
ordinary `PROJECT_MEMBER` cannot see an archived project unless they are also
its owner. For non-archived results a MEMBER sees only projects with an ACTIVE
project membership. The response includes projects and `{ page, limit, total,
totalPages }`.

Project statuses are `PLANNING`, `ACTIVE`, `COMPLETED`, and `ARCHIVED`.
`DELETE` sets `ARCHIVED`; it does not delete project/member records. Archived
projects can be viewed only by workspace ADMIN, the project owner, or an
active `PROJECT_ADMIN`, and only while the user remains an ACTIVE member of
the workspace. This applies to workspace MANAGER and MEMBER roles as well.
Archived projects are read-only: project updates, member additions, role
changes, and removals return HTTP 409. The archive mutation serializes with
project membership changes. Default lists omit archived projects; clients
explicitly request them with `status=ARCHIVED`. An archived workspace
continues to hide all its projects.

| Workspace membership | Project relationship | Archived read |
|---|---|---|
| ADMIN | Any | Allowed |
| MANAGER | Owner or ACTIVE `PROJECT_ADMIN` | Allowed |
| MANAGER | Other member/no project membership | Denied |
| MEMBER | Owner or ACTIVE `PROJECT_ADMIN` | Allowed |
| MEMBER | `PROJECT_MEMBER` or no project membership | Denied |
| Removed/inactive | Any | Denied |

The project owner or `PROJECT_ADMIN` permission applies only while the user and
workspace membership are active; it never bypasses an archived workspace.

Project roles are `PROJECT_ADMIN` and `PROJECT_MEMBER`. Workspace ADMIN and
MANAGER can create; workspace ADMIN/MANAGER can view all non-archived projects,
while a workspace MEMBER requires active project membership. Project
administrators and the project owner can manage project data and membership;
workspace ADMIN can manage any project. The owner cannot be removed or
demoted, and the last active `PROJECT_ADMIN` cannot be demoted or removed.
Removed project members lose access on subsequent requests. Workspace
membership must also remain ACTIVE.

Invalid input/IDs return HTTP 400; inaccessible workspace/project resources
return HTTP 404; insufficient permissions return HTTP 403; uniqueness,
archived-state, or last-admin conflicts return HTTP 409. Writes require the
same Origin and CSRF checks as other cookie-authenticated mutations.

Project and initial membership creation use a MongoDB transaction where
available. Standalone MongoDB uses an initialization marker plus compensating
cleanup, which is not atomic. If creation and cleanup both fail, the API
returns a generic HTTP 503 and logs the project ID and non-sensitive error
types/codes; an inaccessible initializing project may remain for investigation.

Membership changes and archive use an atomic conditional project lock with a
unique token and token-conditional release. There is no lock lease or automatic
expiry: standalone operations fail closed if a lock is left after a process
crash. Recovery requires draining all app instances, verifying the operation
is no longer running, and clearing only the exact project/workspace/token
tuple. The security documentation describes this guarded procedure.
On standalone MongoDB, a membership write can persist before lock release
fails; that request returns HTTP 503. Inspect membership and lock state before
retrying because the response alone cannot establish whether the write applied.

Mock transaction tests execute callbacks and simulate commit/rollback by
snapshotting in-memory model maps; they verify application control flow only.
They are not equivalent to MongoDB transactions. Live unique-index and
concurrency verification requires `MONGODB_TEST_URI`; transaction behavior
requires a replica-set or sharded test deployment.

## Tasks

Task routes are mounted at
`/workspaces/:workspaceId/projects/:projectId/tasks`. Requests require an
authenticated user, active workspace membership, an active/non-archived
project in that workspace, and project-level access. Cookie-authenticated
mutations also require CSRF and the configured Origin.

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| POST | `/workspaces/:workspaceId/projects/:projectId/tasks` | Create task | Workspace ADMIN, project owner, or active `PROJECT_ADMIN` |
| GET | `/workspaces/:workspaceId/projects/:projectId/tasks` | List/filter/paginate tasks | Project viewer |
| GET | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Get task details | Project viewer |
| PATCH | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Update title, description, priority, and dates | Task manager |
| PATCH | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/status` | Change status | Task manager or active project member assigned to that task |
| PATCH | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/assignee` | Assign, reassign, or clear assignee | Task manager |
| DELETE | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId` | Soft-delete task | Task manager |

Create accepts `{ "title": "Prepare release", "description": "...", "startDate": "2026-01-01", "dueDate": "2026-01-10" }`. Workspace, project, creator, status, priority, assignee, completion timestamp, and deletion metadata are assigned or managed by the service; callers cannot mass-assign these fields. Tasks default to `TODO` and `MEDIUM`. Update accepts only title, description, priority, start date, and due date. Status changes accept `{ "status": "COMPLETED" }`; assignment accepts `{ "assignedTo": "<userId>" }` or `null` to unassign. Assignees must be active members of both the workspace and project.

A successful create returns HTTP 201:

```json
{
  "success": true,
  "data": {
    "task": {
      "id": "TASK_ID",
      "title": "Prepare release",
      "workspaceId": "WORKSPACE_ID",
      "projectId": "PROJECT_ID",
      "status": "TODO",
      "priority": "MEDIUM",
      "assignedTo": null,
      "createdBy": { "id": "USER_ID", "name": "Task Owner" }
    }
  }
}
```

Task statuses are `TODO`, `IN_PROGRESS`, and `COMPLETED`; priorities are
`LOW`, `MEDIUM`, and `HIGH`. Completing a task sets `completedAt`; moving it
out of `COMPLETED` clears that timestamp. Deletion is soft and deleted tasks
are excluded from reads and lists.

The service reuses centralized project visibility and management permissions.
Workspace ADMINs can manage tasks in accessible projects. Workspace MANAGERs
can view projects under the existing project policy but can manage tasks only
where that policy grants project management (project owner or active
`PROJECT_ADMIN`). Active `PROJECT_ADMIN`s can manage tasks. Active
`PROJECT_MEMBER`s can view tasks and change status only for their own assigned
tasks; they cannot create, edit, assign, or delete tasks. Workspace membership
must be active in all cases. Archived workspaces and projects expose no task
data and cannot be modified.

| Capability | Workspace ADMIN | Workspace MANAGER | Active `PROJECT_ADMIN` | Active `PROJECT_MEMBER` |
|---|---|---|---|---|
| View task data | Yes, in accessible projects | Yes, under project visibility policy | Yes, in their project | Yes, in their project |
| Create/edit/assign/delete | Yes | Only where existing project policy grants management | Yes | No |
| Change status | Yes | Only where existing project policy grants management | Yes | Only for tasks assigned to self |

List queries support `status`, `priority`, `assignedTo`, `createdBy`,
`dueDateFrom`, `dueDateTo`, case-insensitive `search`, `sortBy` (`createdAt`,
`updatedAt`, `dueDate`, `priority`, or `status`), `sortOrder`, `page`, and
`limit` (maximum 100). Date-only `dueDateTo` values include the full UTC
calendar day. Filters are applied with workspace/project predicates
in the database query. Responses include `tasks` and pagination metadata
`{ page, limit, total, totalPages }`.

Malformed input and IDs return HTTP 400; missing/inaccessible task, project,
or workspace resources return HTTP 404; insufficient permissions return HTTP
403. Task serializers expose only safe user details and omit deletion/internal
fields. The normal tests use model doubles; optional task integration tests
require a dedicated database through `MONGODB_TEST_URI`.

## Comments

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| GET | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/comments` | List task comments | Active workspace member who can view the project |
| POST | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/comments` | Add comment | Active project viewer; CSRF required |
| PATCH | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/comments/:commentId` | Edit comment | Author or project manager; CSRF required |
| DELETE | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/comments/:commentId` | Soft-delete comment | Author or project manager; CSRF required |

Comments accept `{ "content": "..." }`, trimmed to a non-empty string of at
most 5,000 characters. Responses return content and safe author details. Every
operation resolves active workspace membership, project visibility, and a
non-deleted task, then scopes queries by workspace, project, task, and comment
ID. Project visibility uses the centralized project policy; removed workspace
members cannot read or modify comments. Authors may edit/delete their comments,
and `canManageProject` grants moderation. Archived projects allow reads only;
comment writes return HTTP 409. Deletion is soft, and deleted comments are
excluded from lists and lookups. List queries accept `page`, `limit` (maximum
100), and `sortOrder` (`asc` or `desc`).

## Activity history

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| GET | `/workspaces/:workspaceId/activity` | List visible workspace/project history | Active workspace member |
| GET | `/workspaces/:workspaceId/projects/:projectId/activity` | List project history | Active project viewer |
| GET | `/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/activity` | List task history | Active project viewer; task must not be deleted |

Activity queries support `action`, `entityType`, `actor`, `from`, `to`,
`sortOrder`, `page`, and `limit` (maximum 100). Workspace feeds include
workspace-level events and project events only for projects the caller may
view. Project/task feeds are scoped to the exact workspace and parent IDs.
Archived workspaces remain inaccessible; deleted tasks do not expose their
task-level history.

Activity creation is backend-internal; no public create/update/delete route is
provided. The event vocabulary covers workspace, member/invitation, project,
project-member, task, and comment lifecycle changes. Metadata is allowlisted
to changed field names and status, priority, role, assignee-ID, and date
transitions. Comment bodies, email addresses, request bodies, passwords,
cookies, invitation tokens, and raw documents are excluded. Responses expose
only event IDs, action/entity type, safe actor data, allowlisted metadata, and
timestamps.

Comment mutations use the existing configured-Origin and session-bound CSRF
checks. If required activity persistence fails, the API returns HTTP 503
instead of a success response. For mutations already committed outside a
transaction (including standalone fallbacks), the state change may have
persisted despite that error; clients should refresh before retrying. Events
written inside existing transaction callbacks roll back with those
transactions where MongoDB supports transactions. Mock tests demonstrate
application control flow only, not MongoDB transaction guarantees.

## Analytics

| Method | Route | Purpose | Authorization |
|---|---|---|---|
| GET | `/analytics/workspaces/:workspaceId/summary` | Workspace counts and status totals | Workspace member |
| GET | `/analytics/workspaces/:workspaceId/projects/:projectId` | Project progress | Workspace member |
| GET | `/analytics/workspaces/:workspaceId/my-tasks` | Current user's task summary | Authenticated workspace member |

## Dashboard and Analytics APIs (Phase 9)

All dashboard and analytics endpoints are read-only `GET` routes mounted under
`/api/v1/workspaces`. Every endpoint requires:

- A valid authenticated session (`authenticate` middleware) and active user.
- Active workspace membership on a non-archived workspace (`404` if missing,
  archived, or unauthorized).
- Strict query validation via Zod (`.strict()`); malformed IDs, invalid enums,
  invalid date ranges, out-of-range pagination, or unknown parameters return
  HTTP `400`.
- Centralized project visibility (`canViewProject`): workspace `ADMIN` and
  `MANAGER` users see all non-archived, non-initializing projects in the
  workspace; workspace `MEMBER` users see only active projects where they hold
  an active `ProjectMember` record.

### Date / Timezone Convention

All date-window calculations use **UTC calendar day boundaries**:

- `todayStart`: `YYYY-MM-DDT00:00:00.000Z` for the current UTC date.
- `todayEnd`: `YYYY-MM-DDT23:59:59.999Z` for the current UTC date.
- `nextSevenDaysStart`: start of tomorrow UTC (`today + 1 day`, `00:00:00.000Z`).
- `nextSevenDaysEnd`: end of `today + 7 days` UTC (`23:59:59.999Z`).

Deadline buckets are mutually exclusive and exclude `COMPLETED` tasks and
tasks without a `dueDate`:

- `overdue`: `dueDate < todayStart`
- `dueToday`: `todayStart <= dueDate <= todayEnd`
- `nextSevenDays`: `todayEnd < dueDate <= nextSevenDaysEnd`

ISO date filters (`YYYY-MM-DD`) in `analytics/tasks` expand to UTC start-of-day
for `dateFrom` and UTC end-of-day for `dateTo`; ISO datetimes with explicit
offsets are converted to UTC instants.

### `GET /api/v1/workspaces/:workspaceId/dashboard/overview`

Returns workspace-level summary counts for visible active projects, active
tasks (excluding soft-deleted tasks and archived/initializing projects), and
active workspace members. Rejects unexpected query parameters.

```json
{
  "success": true,
  "data": {
    "projects": {
      "total": 12,
      "planning": 2,
      "inProgress": 6,
      "completed": 4
    },
    "tasks": {
      "total": 85,
      "todo": 20,
      "inProgress": 30,
      "completed": 35,
      "overdue": 5,
      "dueToday": 3,
      "dueNext7Days": 11
    },
    "members": {
      "total": 8
    },
    "timezone": "UTC",
    "dateBoundaries": {
      "todayStart": "2026-12-26T00:00:00.000Z",
      "todayEnd": "2026-12-26T23:59:59.999Z",
      "nextSevenDaysStart": "2026-12-27T00:00:00.000Z",
      "nextSevenDaysEnd": "2027-01-02T23:59:59.999Z"
    }
  }
}
```

### `GET /api/v1/workspaces/:workspaceId/analytics/tasks`

Optional query filters:

- `projectId` (ObjectId; verified active, non-archived, same workspace, and visible to caller)
- `assigneeId` (ObjectId; verified active member of this workspace)
- `status` (`TODO`, `IN_PROGRESS`, `COMPLETED`)
- `priority` (`LOW`, `MEDIUM`, `HIGH`)
- `dateFrom`, `dateTo` (ISO date or datetime with offset; `dateFrom <= dateTo`)

Returns totals, `byStatus`, `byPriority`, `completed`, `incomplete`, `overdue`,
`completionPercentage` (`0` when total is `0`), `createdInRange`, and
`completedInRange` computed in a single `$facet` aggregation pipeline.

### `GET /api/v1/workspaces/:workspaceId/analytics/projects`

Optional query parameters:

- `page` (default `1`), `limit` (default `20`, max `50`)
- `sortBy` (`createdAt`, `name`, `completionPercentage`, `totalTasks`; default `createdAt`)
- `sortOrder` (`asc`, `desc`; default `desc`)

Returns active visible project totals, `byStatus` (`PLANNING`, `ACTIVE`,
`COMPLETED`), `inProgress` (`ACTIVE`), `completed`, `byCreationDate` (bounded
to the 90 most recent UTC creation dates), paginated per-project task counts
and safe `completionPercentage` (`0` for zero-task projects), and `pagination`
metadata. Archived and initializing projects are excluded.

### `GET /api/v1/workspaces/:workspaceId/dashboard/my-tasks`

Returns tasks strictly assigned to the authenticated user (`request.auth.userId`).
Query parameters `userId`, `assigneeId`, and `assignedTo` are rejected with
HTTP `400`.

Optional query parameters:

- `section` (`all`, `todo`, `inProgress`, `completed`, `overdue`, `dueToday`, `upcoming`, `recentlyUpdated`; default `all`)
- `page` (default `1`), `limit` (default `20`, max `50`)

Returns `summary` counts (`total`, `todo`, `inProgress`, `completed`,
`overdue`, `dueToday`, `upcoming`), paginated `tasks` for the chosen section,
`recentlyUpdated` (up to 5 most recently updated assigned tasks), `pagination`,
`timezone`, and `dateBoundaries`.

### `GET /api/v1/workspaces/:workspaceId/dashboard/recent-activity`

Optional query parameters:

- `projectId` (ObjectId; validated via existing activity service)
- `action` (valid `ACTIVITY_ACTIONS` enum value)
- `page` (default `1`), `limit` (default `20`, max `50`)

Delegates directly to the existing `activity.service.js` `listActivities`
implementation, reusing the `Activity` model, `serializeActivity` metadata
allowlist, project visibility filtering, and cross-workspace isolation.

### `GET /api/v1/workspaces/:workspaceId/dashboard/upcoming-deadlines`

Optional query parameters:

- `projectId` (ObjectId; verified active, non-archived, same workspace, and visible to caller)
- `assigneeId` (ObjectId; verified active member of this workspace)
- `bucket` (`all`, `overdue`, `dueToday`, `nextSevenDays`; default `all`)
- `page` (default `1`), `limit` (default `20`, max `50`)

Excludes completed tasks, soft-deleted tasks, tasks in archived projects, and
tasks without a `dueDate`. Returns `summary` counts (`overdue`, `dueToday`,
`nextSevenDays`, `total`), paginated `tasks` sorted by `dueDate` ascending with
`deadlineBucket` (`OVERDUE`, `DUE_TODAY`, `NEXT_7_DAYS`), page-scoped `buckets`
grouping, `pagination`, `filters`, `timezone`, and `dateBoundaries`.

### Known limitations

- Analytics APIs are backend-only; no frontend dashboard/analytics views are
  implemented in Phase 9.
- Date calculations are standardized on UTC rather than per-user timezones.
- Live MongoDB aggregation and index performance have not been verified without
  a configured `MONGODB_TEST_URI`.
