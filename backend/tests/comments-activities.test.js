import request from "supertest";
import mongoose from "mongoose";
import { jest } from "@jest/globals";
import { createApp } from "../src/app.js";
import Activity, { ActivitySchema } from "../src/models/Activity.js";
import Comment, { CommentSchema } from "../src/models/Comment.js";
import { createActivityRouter } from "../src/modules/activities/activity.routes.js";
import { createActivityService } from "../src/modules/activities/activity.service.js";
import { recordActivitySchema } from "../src/modules/activities/activity.validation.js";
import { createCommentRouter } from "../src/modules/comments/comment.routes.js";
import { createCommentService } from "../src/modules/comments/comment.service.js";
import { createWorkspaceAuthorization } from "../src/modules/workspaces/workspace.middleware.js";

const ownerId = "64b000000000000000000011";
const memberId = "64b000000000000000000013";
const removedId = "64b000000000000000000015";
const secondMemberId = "64b000000000000000000016";
const workspaceId = "64b000000000000000000021";
const otherWorkspaceId = "64b000000000000000000022";
const projectId = "64b000000000000000000031";
const otherProjectId = "64b000000000000000000032";
const taskId = "64b000000000000000000041";
const commentId = "64b000000000000000000051";
const now = new Date("2026-12-26T00:00:00.000Z");

function same(left, right) {
  return String(left?._id ?? left) === String(right?._id ?? right);
}

function matches(document, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((condition) => matches(document, condition));
    const actual = document[key];
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      if (expected.$in) return expected.$in.some((value) => same(actual, value));
      if ("$ne" in expected && same(actual, expected.$ne)) return false;
      if ("$gte" in expected && actual < expected.$gte) return false;
      if ("$lte" in expected && actual > expected.$lte) return false;
      return true;
    }
    if (expected === null) return actual == null;
    if (expected instanceof Date) return actual?.getTime() === expected.getTime();
    return same(actual, expected);
  });
}

function makeQuery(run) {
  let sort;
  let offset = 0;
  let limit = Number.MAX_SAFE_INTEGER;
  const query = {
    populate() {
      return this;
    },
    sort(value) {
      sort = value;
      return this;
    },
    skip(value) {
      offset = value;
      return this;
    },
    limit(value) {
      limit = value;
      return this;
    },
    async exec() {
      const records = [...run()];
      if (sort) {
        records.sort((left, right) => {
          for (const [field, direction] of Object.entries(sort)) {
            const leftValue = left[field];
            const rightValue = right[field];
            if (leftValue === rightValue) continue;
            const order = leftValue < rightValue ? -1 : 1;
            return order * direction;
          }
          return 0;
        });
      }
      return records.slice(offset, offset + limit);
    },
    then(resolve, reject) {
      return this.exec().then(resolve, reject);
    },
  };
  return query;
}

function model(map) {
  return class FakeModel {
    static findById = async (id) => map.get(String(id)) ?? null;
    static findOne = async (filter) =>
      [...map.values()].find((record) => matches(record, filter)) ?? null;
    static find = (filter = {}) =>
      makeQuery(() => [...map.values()].filter((record) => matches(record, filter)));
    static countDocuments = async (filter = {}) =>
      [...map.values()].filter((record) => matches(record, filter)).length;
    static create = async (values) => {
      const createOne = (value) => {
        const record = {
          _id: value._id ?? new mongoose.Types.ObjectId().toString(),
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          ...value,
        };
        map.set(String(record._id), record);
        return record;
      };
      return Array.isArray(values) ? values.map(createOne) : createOne(values);
    };
    static findOneAndUpdate = async (filter, update) => {
      const record = [...map.values()].find((entry) => matches(entry, filter));
      if (!record) return null;
      Object.assign(record, update.$set, { updatedAt: now });
      return record;
    };
  };
}

function createHarness({ activityFailure = false } = {}) {
  const users = new Map([
    [ownerId, { _id: ownerId, name: "Owner", email: "owner@example.test", status: "ACTIVE" }],
    [memberId, { _id: memberId, name: "Member", email: "member@example.test", status: "ACTIVE" }],
    [removedId, { _id: removedId, name: "Removed", email: "removed@example.test", status: "ACTIVE" }],
    [secondMemberId, { _id: secondMemberId, name: "Second", email: "second@example.test", status: "ACTIVE" }],
  ]);
  const workspaces = new Map([
    [workspaceId, { _id: workspaceId, archivedAt: null }],
    [otherWorkspaceId, { _id: otherWorkspaceId, archivedAt: null }],
  ]);
  const workspaceMembers = new Map([
    [`${workspaceId}-owner`, { _id: `${workspaceId}-owner`, workspace: workspaceId, user: ownerId, role: "ADMIN", status: "ACTIVE" }],
    [`${workspaceId}-member`, { _id: `${workspaceId}-member`, workspace: workspaceId, user: memberId, role: "MEMBER", status: "ACTIVE" }],
    [`${workspaceId}-removed`, { _id: `${workspaceId}-removed`, workspace: workspaceId, user: removedId, role: "MEMBER", status: "REMOVED" }],
    [`${workspaceId}-second`, { _id: `${workspaceId}-second`, workspace: workspaceId, user: secondMemberId, role: "MEMBER", status: "ACTIVE" }],
  ]);
  const projects = new Map([
    [projectId, { _id: projectId, workspace: workspaceId, owner: ownerId, status: "PLANNING" }],
    [otherProjectId, { _id: otherProjectId, workspace: otherWorkspaceId, owner: ownerId, status: "PLANNING" }],
  ]);
  const projectMembers = new Map([
    [`${projectId}-owner`, { _id: `${projectId}-owner`, project: projectId, workspace: workspaceId, user: ownerId, role: "PROJECT_ADMIN", status: "ACTIVE" }],
    [`${projectId}-member`, { _id: `${projectId}-member`, project: projectId, workspace: workspaceId, user: memberId, role: "PROJECT_MEMBER", status: "ACTIVE" }],
    [`${projectId}-second`, { _id: `${projectId}-second`, project: projectId, workspace: workspaceId, user: secondMemberId, role: "PROJECT_MEMBER", status: "ACTIVE" }],
  ]);
  const tasks = new Map([
    [taskId, { _id: taskId, workspace: workspaceId, project: projectId, deletedAt: null }],
  ]);
  const comments = new Map([
    [commentId, {
      _id: commentId,
      workspace: workspaceId,
      project: projectId,
      task: taskId,
      author: memberId,
      content: "Original",
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    }],
  ]);
  const activities = new Map();
  const UserModel = model(users);
  const WorkspaceModel = model(workspaces);
  const WorkspaceMemberModel = model(workspaceMembers);
  const ProjectModel = model(projects);
  const ProjectMemberModel = model(projectMembers);
  const TaskModel = model(tasks);
  const CommentModel = model(comments);
  const ActivityModel = model(activities);
  const activityRecorder = jest.fn(async (event) => {
    if (activityFailure) {
      const error = new Error(
        "The change could not be recorded in activity history.",
      );
      error.statusCode = 503;
      throw error;
    }
    const record = {
      _id: new mongoose.Types.ObjectId().toString(),
      workspace: event.workspaceId,
      actor: event.actorId,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      project: event.projectId ?? null,
      task: event.taskId ?? null,
      metadata: event.metadata ?? {},
      createdAt: now,
    };
    activities.set(String(record._id), record);
    return record;
  });
  const service = createCommentService({
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    TaskModel,
    CommentModel,
    activityRecorder,
    now: () => now,
  });
  const activityService = createActivityService({
    ActivityModel,
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    TaskModel,
  });
  return {
    service,
    activityService,
    activityRecorder,
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    comments,
    activities,
    projects,
    projectMembers,
    tasks,
  };
}

describe("Comment and activity history models", () => {
  test("define scoped indexes and reject unsupported fields", async () => {
    expect(
      () =>
        new Comment({
          workspace: workspaceId,
          project: projectId,
          task: taskId,
          author: ownerId,
          content: "Comment",
          unexpected: "not allowed",
        }),
    ).toThrow(/strict mode/);
    expect(CommentSchema.indexes().map(([keys]) => Object.keys(keys))).toEqual(
      expect.arrayContaining([
        ["workspace", "project", "task", "deletedAt", "createdAt"],
        ["workspace", "task", "createdAt"],
        ["workspace", "author", "createdAt"],
      ]),
    );

    const invalidEvent = recordActivitySchema.safeParse({
      workspaceId,
      actorId: ownerId,
      action: "TASK_CREATED",
      entityType: "TASK",
      entityId: taskId,
      projectId,
      taskId,
      metadata: { token: "not allowed" },
    });
    expect(invalidEvent.success).toBe(false);
    expect(ActivitySchema.indexes()).toHaveLength(5);

    const validEvent = new Activity({
      workspace: workspaceId,
      action: "WORKSPACE_CREATED",
      entityType: "WORKSPACE",
      entityId: workspaceId,
    });
    await expect(validEvent.validate()).resolves.toBeUndefined();

    const invalidPair = new Activity({
      workspace: workspaceId,
      action: "TASK_CREATED",
      entityType: "PROJECT",
      entityId: taskId,
      project: projectId,
    });
    await expect(invalidPair.validate()).rejects.toMatchObject({
      errors: { entityType: expect.any(Object) },
    });
  });
});

describe("comments and activity service", () => {
  test("scopes comments to the complete hierarchy, records events, and excludes bodies from activity", async () => {
    const harness = createHarness();
    const created = await harness.service.createComment(
      memberId,
      workspaceId,
      projectId,
      taskId,
      { content: "  A safe comment  " },
    );
    expect(created.comment.content).toBe("A safe comment");
    expect(harness.activityRecorder).toHaveBeenCalledTimes(1);
    expect(harness.activityRecorder.mock.calls[0][0]).toMatchObject({
      action: "COMMENT_CREATED",
      projectId,
      taskId,
    });
    expect(harness.activityRecorder.mock.calls[0][0]).not.toHaveProperty(
      "content",
    );

    const listed = await harness.service.listComments(
      memberId,
      workspaceId,
      projectId,
      taskId,
    );
    expect(listed.comments).toHaveLength(2);
    await expect(
      harness.service.listComments(
        memberId,
        workspaceId,
        otherProjectId,
        taskId,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("allows comment authors and project admins to edit or soft-delete, but not other members", async () => {
    const harness = createHarness();
    await expect(
      harness.service.updateComment(
        ownerId,
        workspaceId,
        projectId,
        taskId,
        commentId,
        { content: "Changed by project admin" },
      ),
    ).resolves.toMatchObject({
      comment: { content: "Changed by project admin" },
    });
    await expect(
      harness.service.updateComment(
        secondMemberId,
        workspaceId,
        projectId,
        taskId,
        commentId,
        { content: "Unauthorized edit" },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.updateComment(
        memberId,
        workspaceId,
        projectId,
        taskId,
        commentId,
        { content: "Changed by author" },
      ),
    ).resolves.toMatchObject({ comment: { content: "Changed by author" } });
    await expect(
      harness.service.deleteComment(
        memberId,
        workspaceId,
        projectId,
        taskId,
        commentId,
      ),
    ).resolves.toEqual({ success: true });
    expect(harness.comments.get(commentId).deletedAt).toEqual(now);
  });

  test("rejects removed workspace members and read-only archived projects", async () => {
    const harness = createHarness();
    await expect(
      harness.service.listComments(
        removedId,
        workspaceId,
        projectId,
        taskId,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    harness.projects.get(projectId).status = "ARCHIVED";
    await expect(
      harness.service.listComments(
        ownerId,
        workspaceId,
        projectId,
        taskId,
      ),
    ).resolves.toMatchObject({ comments: [{ id: commentId }] });
    await expect(
      harness.service.createComment(
        ownerId,
        workspaceId,
        projectId,
        taskId,
        { content: "Cannot add to archived project" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test("reports required activity persistence failure without claiming success", async () => {
    const harness = createHarness({ activityFailure: true });
    await expect(
      harness.service.createComment(
        memberId,
        workspaceId,
        projectId,
        taskId,
        { content: "Persist this comment" },
      ),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: "The change could not be recorded in activity history.",
    });
    expect(harness.comments.size).toBe(2);
  });

  test("normalizes activity-store failures to a safe service error", async () => {
    const logger = { error: jest.fn() };
    const service = createActivityService({
      ActivityModel: {
        create: jest.fn(async () => {
          throw new Error("private database diagnostics");
        }),
      },
      logger,
    });
    await expect(
      service.recordActivity({
        workspaceId,
        actorId: ownerId,
        action: "WORKSPACE_CREATED",
        entityType: "WORKSPACE",
        entityId: workspaceId,
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: "The change could not be recorded in activity history.",
    });
    expect(logger.error).toHaveBeenCalledWith(
      "Activity history persistence failed:",
      { errorType: "Error" },
    );
  });

  test("stores only validated activity fields", async () => {
    const logger = { error: jest.fn() };
    const ActivityModel = {
      create: jest.fn(async ([document], options) => [
        { _id: "64b000000000000000000052", ...document, options },
      ]),
    };
    const service = createActivityService({ ActivityModel, logger });
    const saved = await service.recordActivity({
      workspaceId,
      actorId: ownerId,
      action: "WORKSPACE_UPDATED",
      entityType: "WORKSPACE",
      entityId: workspaceId,
      metadata: { changedFields: ["name"] },
    });
    expect(saved).toMatchObject({
      workspace: workspaceId,
      actor: ownerId,
      action: "WORKSPACE_UPDATED",
      metadata: { changedFields: ["name"] },
    });
    expect(saved).not.toHaveProperty("content");
    expect(ActivityModel.create).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          workspace: workspaceId,
          entityId: workspaceId,
          project: null,
          task: null,
        }),
      ],
      undefined,
    );
    await expect(
      service.recordActivity({
        workspaceId,
        actorId: ownerId,
        action: "WORKSPACE_UPDATED",
        entityType: "WORKSPACE",
        entityId: workspaceId,
        metadata: { token: "not persisted" },
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: "The change could not be recorded in activity history.",
    });
    expect(ActivityModel.create).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      "Activity history event validation failed:",
      { issueCount: expect.any(Number) },
    );
  });

  test("workspace activity hides events from projects the member cannot view", async () => {
    const harness = createHarness();
    harness.projects.set(otherProjectId, {
      _id: otherProjectId,
      workspace: workspaceId,
      owner: ownerId,
      status: "PLANNING",
    });
    harness.activities.set("event-visible", {
      _id: "event-visible",
      workspace: workspaceId,
      actor: memberId,
      action: "TASK_CREATED",
      entityType: "TASK",
      entityId: taskId,
      project: projectId,
      task: taskId,
      metadata: {},
      createdAt: now,
    });
    harness.activities.set("event-hidden", {
      _id: "event-hidden",
      workspace: workspaceId,
      actor: ownerId,
      action: "PROJECT_CREATED",
      entityType: "PROJECT",
      entityId: otherProjectId,
      project: otherProjectId,
      task: null,
      metadata: {},
      createdAt: now,
    });
    harness.activities.set("event-workspace", {
      _id: "event-workspace",
      workspace: workspaceId,
      actor: ownerId,
      action: "WORKSPACE_UPDATED",
      entityType: "WORKSPACE",
      entityId: workspaceId,
      project: null,
      task: null,
      metadata: { changedFields: ["name"] },
      createdAt: now,
    });
    const result = await harness.activityService.listActivities({
      actorId: memberId,
      workspaceId,
    });
    expect(result.activities.map((entry) => entry.id)).toEqual([
      "event-workspace",
      "event-visible",
    ]);
    expect(JSON.stringify(result.activities)).not.toContain("Original");
  });
});

describe("comment and activity API routes", () => {
  test("mounts authenticated nested comments and read-only activity endpoints", async () => {
    const harness = createHarness();
    let csrfChecks = 0;
    const authentication = {
      authenticate: (req, _res, next) => {
        req.auth = { userId: memberId };
        next();
      },
      requireCsrf: (_req, _res, next) => {
        csrfChecks += 1;
        next();
      },
    };
    const authorization = createWorkspaceAuthorization({
      WorkspaceModel: harness.WorkspaceModel,
      WorkspaceMemberModel: harness.WorkspaceMemberModel,
    });
    const app = createApp("http://localhost:5173", {
      configuredCommentRouter: createCommentRouter({
        service: harness.service,
        authentication,
        authorization,
      }),
      configuredActivityRouter: createActivityRouter({
        service: harness.activityService,
        authentication,
      }),
    });
    const commentsPath = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments`;
    const create = await request(app)
      .post(commentsPath)
      .send({ content: "Route comment" });
    expect(create.status).toBe(201);
    const list = await request(app).get(commentsPath);
    expect(list.status).toBe(200);
    expect(list.body.data.comments).toHaveLength(2);
    const commentIdFromRoute = create.body.data.comment.id;
    const update = await request(app)
      .patch(`${commentsPath}/${commentIdFromRoute}`)
      .send({ content: "Updated route comment" });
    expect(update.status).toBe(200);
    expect(update.body.data.comment.content).toBe("Updated route comment");
    const deletion = await request(app).delete(
      `${commentsPath}/${commentIdFromRoute}`,
    );
    expect(deletion.status).toBe(200);
    const history = await request(app).get(
      `/api/v1/workspaces/${workspaceId}/activity`,
    );
    expect(history.status).toBe(200);
    expect(history.body.data.activities).toHaveLength(3);
    const projectHistory = await request(app).get(
      `/api/v1/workspaces/${workspaceId}/projects/${projectId}/activity`,
    );
    const taskHistory = await request(app).get(
      `/api/v1/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/activity`,
    );
    expect(projectHistory.status).toBe(200);
    expect(taskHistory.status).toBe(200);
    expect(projectHistory.body.data.activities).toHaveLength(3);
    expect(taskHistory.body.data.activities).toHaveLength(3);
    expect(csrfChecks).toBe(3);
  });
});
