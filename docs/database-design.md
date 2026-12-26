# Database Design

MongoDB ObjectIds are used for document references. Workspace isolation is enforced
by every operation checking workspace membership and resource ownership.

## User

The current `backend/src/models/User.js` schema contains:
- `_id`
- `name`: required, trimmed, 1–100 characters
- `email`: required, trimmed, lowercase, valid format, at most 254 characters
- `passwordHash`: required bcrypt hash, excluded from normal Mongoose selections
- `status`: `ACTIVE` or `DISABLED`, defaults to `ACTIVE`
- `authRevision`: internal integer used to invalidate credentials after
  password changes; excluded from normal Mongoose selections
- `createdAt`, `updatedAt`: Mongoose timestamps

Email is normalized by the schema before storage. A unique `{ email: 1 }`
schema index named `user_email_unique` is declared; no redundant email index
is added. MongoDB's unique index is the final concurrency-safe uniqueness
enforcement. Registration handles duplicate-key error code `11000` as HTTP 409.
Unit tests inspect the declaration; the optional integration suite verifies
actual enforcement only when run against `MONGODB_TEST_URI`.

Passwords are accepted separately from the model as plaintext input, hashed by
the bcryptjs utility, and only the resulting hash is supplied to `passwordHash`.
The Phase 4 registration and login services use this model. The safe serializer
whitelists public fields and does not expose hashes or other internal values.

Workspace, project, task, comment, and activity references are stored in their
respective schemas. Global roles are intentionally omitted; roles belong to
workspace/project membership. Email changes are not permitted through the
current profile-update schema until a verified email-change workflow exists.

## AuthSession

Each login creates an independent session and family. Fields include:
- `userId -> User`
- `familyId`: random family identifier
- `authRevision`: user's auth revision at session creation
- `refreshTokenHash`: SHA-256 hash of the current 256-bit opaque token
- `usedRefreshTokenHashes`: hashes of prior tokens retained for reuse detection
- `expiresAt`, `revokedAt`, `lastUsedAt`
- `createdAt`, `updatedAt`

Indexes include unique current refresh hash, used-token lookup, user/family
revocation lookup, and TTL cleanup on `expiresAt`. TTL deletion is asynchronous;
authentication and refresh queries explicitly require a future `expiresAt`.
Rotation conditionally updates the current hash and records the prior hash in
one MongoDB document operation. A post-update user/session revision check
rejects a refresh concurrent with a password change. Reuse revokes the session
family. The ordinary test suite uses mocks and does not establish live
MongoDB uniqueness or concurrency behavior.

## Password change consistency

Password change first attempts a Mongoose transaction that compare-and-sets
the user's password hash and increments `authRevision`, then revokes that
user's sessions in the same transaction. This is atomic only on a MongoDB
replica set or sharded cluster. If MongoDB explicitly reports that transactions
are unsupported (standalone deployment), the service uses a single-document
compare-and-set password/revision update, then marks sessions revoked. Because
access JWTs and refresh sessions carry the prior revision, those credentials
are rejected immediately even if the separate session cleanup fails. Other
transaction errors are returned without applying the fallback.

The mock suite tests rollback/error control flow and revision invalidation; it
does not prove transaction semantics. The opt-in MongoDB integration suite
can exercise this path against a replica-set test deployment. TTL index
declaration is checked against the live collection; asynchronous TTL deletion
timing is not asserted.

## Workspace

Purpose: Tenant boundary for workspace-level access and future project/task
data.

Fields:
- `_id`
- `name`: required, trimmed, 1–100 characters
- `slug`: required, lowercase URL-safe identifier generated from `name`
- `description`: optional, trimmed, at most 2,000 characters
- `owner -> User`: required and immutable
- `archivedAt`: nullable timestamp used for soft deletion
- `membershipMutationLock`: internal nullable serialization token, excluded
  from normal Mongoose selections and public serialization
- `createdAt`, `updatedAt`

Indexes:
- Unique `{ slug: 1 }` (`workspace_slug_unique`)
- `{ owner: 1, archivedAt: 1, createdAt: -1 }`

Slug collisions are caught by the database unique index and translated to HTTP
409. The API does not accept a client-supplied slug or owner. DELETE archives
the workspace and does not cascade-delete members or future child data.

## WorkspaceMember

Purpose: Join users to workspaces and assign workspace roles.

Main fields:
- `_id`
- `workspace -> Workspace`
- `user -> User`
- `role: ADMIN | MANAGER | MEMBER`
- `status: ACTIVE | PENDING | REMOVED`
- `joinedAt`
- `invitedBy -> User` (optional)
- `createdAt`, `updatedAt`

Relationships:
- Exactly one membership record per user/workspace pair; enforced by a unique
  compound index.
- Workspace creation atomically creates the workspace and creator's ACTIVE
  ADMIN membership when MongoDB transactions are supported.
- On standalone MongoDB, the workspace remains archived/inaccessible until
  initial membership creation succeeds; a compensating cleanup is attempted
  on failure. That fallback is not atomic and has not been verified against
  a live server.

Indexes:
- Unique compound `{ workspace: 1, user: 1 }` (`workspace_member_unique`)
- `{ user: 1, status: 1 }`
- `{ workspace: 1, status: 1, role: 1 }`

Membership roles and statuses are centralized in the workspace module.
Authorization requires `status: ACTIVE` for each request. Removed members lose
access immediately; accepting a new valid invitation reactivates the unique
record rather than creating a duplicate membership.

ADMIN role changes, member removals, and ADMIN self-leave serialize on the
workspace's `membershipMutationLock` field. On transaction-capable MongoDB the
lock and membership update commit or abort together. On standalone MongoDB the
service conditionally acquires and releases the lock with single-document
updates before/after the membership operation. A held lock fails closed; if a
process crashes while holding it, manual recovery is required. Mocked tests
cover service control flow but do not establish database concurrency
guarantees.

## WorkspaceInvitation

Purpose: Single-use invitation to join a workspace with a specified role.

Fields:
- `_id`
- `workspace -> Workspace`
- `email`: required, trimmed, lowercase, valid email
- `role: ADMIN | MANAGER | MEMBER`
- `invitedBy -> User`
- `tokenHash`: required, unique SHA-256 hash; excluded from normal selection
- `expiresAt`
- `acceptedAt`, `revokedAt`
- `createdAt`, `updatedAt`

Raw invitation tokens are cryptographically random and never persisted or
logged. They are returned in development/test responses only; production
responses omit them. Email delivery is not implemented. The default expiration
is seven days and is configurable with `WORKSPACE_INVITATION_EXPIRES_IN`.
Acceptance validates the hash, expiry, state, authenticated email, and active
workspace. Accepted, revoked, and expired invitations cannot be reused.

Indexes:
- Unique `{ tokenHash: 1 }` (`workspace_invitation_token_unique`)
- Unique partial `{ workspace: 1, email: 1 }` while `acceptedAt` and `revokedAt`
  are null (`workspace_invitation_active_email_unique`)
- TTL `{ expiresAt: 1 }`, `expireAfterSeconds: 0`
- `{ workspace: 1, invitedBy: 1, acceptedAt: 1, revokedAt: 1 }`

TTL deletion is eventual, so invitation reads and writes explicitly check
`expiresAt`. When an expired active invite blocks the partial unique index,
the service marks that record revoked before creating a replacement. The
conditional acceptance update and unique membership index prevent concurrent
duplicate acceptance. Revocation conditionally matches the invitation ID,
workspace, and active/unaccepted/unrevoked/unexpired state, preventing one
invitation ID from affecting another record. Mocks do not prove MongoDB
transaction or index guarantees.

## Project

Purpose: Organizes project work within one workspace. The model and APIs are
implemented, including nested task management.

Main fields:
- `_id`
- `name`: required, trimmed, 1–100 characters
- `description`: optional, trimmed, at most 2,000 characters
- `workspace -> Workspace`: required and immutable
- `owner -> User`: required and immutable
- `createdBy -> User`: required and immutable
- `status: PLANNING | ACTIVE | COMPLETED | ARCHIVED`
- `startDate`, `dueDate`: optional dates; due date cannot precede start date
- `initializing`: internal flag that hides projects during standalone creation
- `membershipMutationLock`: internal conditional serialization token
- `createdAt`, `updatedAt`

Indexes:
- `{ workspace: 1, createdAt: -1 }` (`project_workspace_created`)
- `{ workspace: 1, updatedAt: -1 }` (`project_workspace_updated`)
- `{ workspace: 1, status: 1, createdAt: -1 }`
  (`project_workspace_status_created`)
- `{ workspace: 1, owner: 1, createdAt: -1 }`
  (`project_workspace_owner_created`)
- `{ workspace: 1, dueDate: 1 }` (`project_workspace_due_date`)

Project creation writes the project and its initial `PROJECT_ADMIN` membership
in a transaction where supported. Standalone MongoDB stages the project with
`initializing: true`, creates the membership, then activates it; failed
creation triggers compensating cleanup. This fallback is not atomic.
If membership creation and compensation both fail, the service returns a
generic HTTP 503, logs the project ID and non-sensitive error types/codes, and
may leave an inaccessible `initializing` project for investigation and cleanup.

## ProjectMember

Purpose: Assigns project-level roles to active workspace members.

Fields:
- `_id`
- `project -> Project`, `workspace -> Workspace`, `user -> User`: required
  immutable references
- `role: PROJECT_ADMIN | PROJECT_MEMBER`
- `status: ACTIVE | REMOVED`
- `addedBy -> User`
- `joinedAt`
- `createdAt`, `updatedAt`

Indexes:
- Unique `{ project: 1, user: 1 }` (`project_member_unique`)
- `{ workspace: 1, project: 1, status: 1, role: 1 }`
  (`project_member_workspace_project_status_role`)

Project membership add, role update, and removal operations serialize on the
project's hidden `membershipMutationLock`. Acquisition is an atomic
single-document conditional update from `null` to a random unique owner token;
release matches the same project/workspace and token, so an operation cannot
release a different owner's lock. The last active `PROJECT_ADMIN` cannot be
demoted or removed, and the project owner cannot be removed or demoted.
Archived projects are read-only. Reads require active workspace membership and
are permitted to workspace ADMIN, the project owner, or an active
`PROJECT_ADMIN`; ordinary `PROJECT_MEMBER`s are denied unless they are also
the owner. Default lists exclude archived records, while an explicit archived
status query returns only projects the caller is allowed to view.

Standalone mode intentionally has no lease or automatic stale-lock expiry:
there is no reliable operation bound/lease renewal mechanism, and reclaiming a
lock while its owner is still writing could violate membership invariants. A
crash may leave the lock indefinitely and mutations fail closed. Recovery
requires draining all application instances, verifying the lock holder has
terminated, and clearing only the exact project/workspace/current token with
a conditional update. A zero-match update requires reinspection; unconditional
lock deletion is prohibited. See the
[administrative recovery procedure](./security.md).

Mock tests simulate transaction callbacks and snapshot/restore in-memory maps
to test application control flow only. They do not prove live lock,
uniqueness, concurrency, or transaction behavior.

## Task

Purpose: Project-scoped work item, always tied to both its workspace and project.

Fields:
- `_id`
- `title`: required, trimmed, 1–200 characters
- `description`: optional, trimmed, at most 8,000 characters
- `workspace -> Workspace`, `project -> Project`: required immutable references
- `status: TODO | IN_PROGRESS | COMPLETED`, defaults to `TODO`
- `priority: LOW | MEDIUM | HIGH`, defaults to `MEDIUM`
- `assignedTo -> User`: optional; service requires an active workspace and
  project membership
- `createdBy -> User`: required immutable reference set from authenticated user
- `startDate`, `dueDate`: optional; due date cannot precede start date
- `completedAt`: service-managed; set on completion and cleared when reopened
- `deletedAt`: nullable internal soft-delete timestamp, excluded from normal
  selection and API serialization
- `createdAt`, `updatedAt`

Indexes:
- `{ workspace: 1, project: 1, deletedAt: 1, createdAt: -1 }`
  (`task_workspace_project_created`)
- `{ project: 1, status: 1, deletedAt: 1, createdAt: -1 }`
  (`task_project_status_created`)
- `{ project: 1, priority: 1, deletedAt: 1, createdAt: -1 }`
  (`task_project_priority_created`)
- `{ workspace: 1, project: 1, assignedTo: 1, deletedAt: 1 }`
  (`task_workspace_project_assignee`)
- `{ workspace: 1, project: 1, createdBy: 1, deletedAt: 1 }`
  (`task_workspace_project_creator`)
- `{ workspace: 1, project: 1, dueDate: 1, deletedAt: 1 }`
  (`task_workspace_project_due_date`)

All Task service reads and writes include both URL workspace and project
identifiers, and the project lookup verifies that the project belongs to the
active workspace and is not archived. Lists filter and paginate in MongoDB;
soft-deleted records are excluded by default. The task model does not duplicate
project or workspace display data. Ordinary request schemas do not accept
parent references, creator, status, assignment, completion, or deletion fields.

The normal Task suite uses in-memory model doubles and Mongoose schema
validation. `tasks.mongodb.test.js` is optional and runs only with
`MONGODB_TEST_URI` pointed at a dedicated database whose name contains `test`.
No live MongoDB index or query behavior is claimed when that suite is skipped.

## Comment

Purpose: Soft-deletable discussion attached to a task, scoped to its workspace
and project.

Fields:
- `_id`
- `workspace -> Workspace`, `project -> Project`, `task -> Task`: required,
  immutable references
- `author -> User`: required, immutable reference
- `content`: trimmed, required, 1–5,000 characters
- `editedAt`: nullable timestamp set by the service on edits
- `deletedAt`: nullable soft-delete timestamp, excluded from normal selection
- `createdAt`, `updatedAt`

Indexes:
- `{ workspace: 1, project: 1, task: 1, deletedAt: 1, createdAt: 1 }`
  (`comment_workspace_project_task_created`)
- `{ workspace: 1, task: 1, createdAt: -1 }`
  (`comment_workspace_task_created`)
- `{ workspace: 1, author: 1, createdAt: -1 }`
  (`comment_workspace_author_created`)

All reads and writes resolve ACTIVE workspace membership, project visibility,
and a non-deleted task, and scope comment queries by the exact
workspace/project/task/comment IDs. Only the author or a user authorized by
the centralized `canManageProject` policy may edit/delete. Archived projects
are read-only. Strict model and Zod schemas prevent mass assignment. Comment
text is never copied into activity records.

## Activity

Purpose: Append-only, backend-generated history for workspace-scoped changes.
There is no client-facing event creation or mutation API.

Fields:
- `_id`
- `workspace -> Workspace`: required immutable reference
- `actor -> User`: nullable immutable reference for system events
- `action`: allowlisted workspace, membership/invitation, project,
  project-membership, task, or comment lifecycle action
- `entityType`, `entityId`: typed event subject
- `project -> Project`, `task -> Task`: nullable immutable scope references
- `metadata`: strict nested schema containing only changed field names,
  before/after status, priority, role, assignee IDs, or due-date values
- `createdAt`, `updatedAt`

Indexes:
- `{ workspace: 1, createdAt: -1 }` (`activity_workspace_created`)
- `{ workspace: 1, project: 1, createdAt: -1 }`
  (`activity_project_created`)
- `{ workspace: 1, task: 1, createdAt: -1 }` (`activity_task_created`)
- `{ workspace: 1, actor: 1, createdAt: -1 }` (`activity_actor_created`)

Activity queries require active workspace membership and, for project/task
history, exact parent IDs. Workspace feeds include only project events visible
under the centralized project policy. Comment content, request bodies, email,
passwords, cookies, tokens, invitation secrets, and full documents are
excluded from metadata and serializers.

Activity persistence is performed inside existing transaction callbacks when
those mutations already use the transaction helper. For direct writes and
standalone fallbacks, an activity write can fail after the business mutation
committed; the API returns HTTP 503 rather than false success, and clients
should refresh before retrying. Mock transaction tests verify application
control flow only. The optional `comments-activities.mongodb.test.js` suite
checks indexes and persistence only when a dedicated `MONGODB_TEST_URI` is
configured; it does not establish transaction behavior.

## Isolation rules

Every workspace-scoped query must include the workspace reference and verify
active membership. Project, task, comment, and activity operations scope by
the complete URL parent hierarchy and verify project visibility/membership.
IDs received from the client are never trusted on their own.

## Phase 9 — Analytics Aggregation Strategy and Indexes

Phase 9 introduces no new collections or schemas. Dashboard and analytics APIs
aggregate over the existing `Workspace`, `WorkspaceMember`, `Project`,
`ProjectMember`, `Task`, and `Activity` models.

### Aggregation design

- Every pipeline starts with `$match` scoped to `workspace` (cast to `ObjectId`),
  visible non-archived `project` IDs, and `deletedAt: null` (for tasks).
- Task overview and task analytics compute counts, deadline buckets, status
  groupings, priority groupings, and date-range counts inside MongoDB (`$group`
  and `$facet`) rather than loading full task lists into Node.js memory.
- Project analytics uses a single `$facet` pipeline with a correlated `$lookup`
  whose inner `$match` checks both `$workspace` and `$project` plus
  `deletedAt: null`, preserving workspace isolation. For `createdAt` and `name`
  sorts, `$sort`, `$skip`, and `$limit` run before `$lookup` so only the
  requested page is joined.
- `byCreationDate` is bounded to the 90 most recent distinct UTC dates.
- Personal task lists and upcoming deadlines paginate strictly (max 50 items)
  and hydrate user details in a single batched `User.find({ _id: { $in } })`
  query to avoid N+1 lookups.
- Completion percentages guard against zero denominators and return `0`.
- `recent-activity` reuses the existing `Activity` service and indexes without
  duplicating the activity subsystem.

### Indexes added in Phase 9

Only indexes directly justified by analytics query patterns were added:

| Model | Keys | Name | Justification |
| --- | --- | --- | --- |
| `ProjectMember` | `{ workspace: 1, user: 1, status: 1 }` | `project_member_workspace_user_status` | Resolves visible projects for workspace `MEMBER` users on every analytics endpoint. |
| `Task` | `{ workspace: 1, deletedAt: 1, status: 1, dueDate: 1 }` | `task_workspace_status_due_date` | Supports workspace-wide overview counts, overdue queries, and upcoming deadlines. |
| `Task` | `{ workspace: 1, assignedTo: 1, deletedAt: 1, updatedAt: -1 }` | `task_workspace_assignee_updated` | Supports personal task dashboard summaries and recently-updated lists. |
| `Activity` | `{ workspace: 1, action: 1, createdAt: -1 }` | `activity_workspace_action_created` | Supports `dashboard/recent-activity?action=...` filtered feeds sorted newest-first. |

Existing indexes (`workspace_member_role_status`, `project_workspace_status_created`,
`project_workspace_created`, `task_workspace_project_created`,
`task_workspace_project_due_date`, `activity_workspace_created`) continue to
cover the remaining queries. No speculative filter-combination indexes were
added. Live MongoDB index usage and query plans require verification with a
configured `MONGODB_TEST_URI` or target deployment.
