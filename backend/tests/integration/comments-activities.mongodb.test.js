import "dotenv/config";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import Activity from "../../src/models/Activity.js";
import Comment from "../../src/models/Comment.js";
import Project from "../../src/models/Project.js";
import ProjectMember from "../../src/models/ProjectMember.js";
import Task from "../../src/models/Task.js";
import User from "../../src/models/User.js";
import Workspace from "../../src/models/Workspace.js";
import WorkspaceMember from "../../src/models/WorkspaceMember.js";
import { createActivityService } from "../../src/modules/activities/activity.service.js";
import { createCommentService } from "../../src/modules/comments/comment.service.js";
import { hashPassword } from "../../src/utils/password.js";

const mongoTestUri = process.env.MONGODB_TEST_URI;
const testSuite = mongoTestUri ? describe : describe.skip;

if (!mongoTestUri) {
  console.warn(
    "Comment/activity MongoDB integration tests skipped: MONGODB_TEST_URI is not configured.",
  );
}

function assertDedicatedTestDatabase(uri) {
  const match =
    typeof uri === "string" &&
    uri.trim().match(/^(mongodb(?:\+srv)?):\/\/[^/?#]+\/([^?#]*)/i);
  if (!match) {
    throw new Error("MONGODB_TEST_URI must be a valid MongoDB test URI.");
  }
  const databaseName = decodeURIComponent(match[2] || "");
  if (!databaseName || !/test/i.test(databaseName)) {
    throw new Error(
      "MONGODB_TEST_URI must target a dedicated database with 'test' in its name.",
    );
  }
}

testSuite("MongoDB comments and activity integration", () => {
  const userIds = new Set();
  const workspaceIds = new Set();
  const projectIds = new Set();
  const taskIds = new Set();

  beforeAll(async () => {
    assertDedicatedTestDatabase(mongoTestUri);
    if (mongoose.connection.readyState !== 0) {
      throw new Error(
        "MongoDB integration tests require an unused default Mongoose connection.",
      );
    }
    await mongoose.connect(mongoTestUri, {
      serverSelectionTimeoutMS: 10_000,
    });
    await Promise.all([
      User.createIndexes(),
      Workspace.createIndexes(),
      WorkspaceMember.createIndexes(),
      Project.createIndexes(),
      ProjectMember.createIndexes(),
      Task.createIndexes(),
      Comment.createIndexes(),
      Activity.createIndexes(),
    ]);
  }, 20_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        if (workspaceIds.size > 0) {
          await Activity.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await Comment.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await WorkspaceMember.deleteMany({
            workspace: { $in: [...workspaceIds] },
          });
          await ProjectMember.deleteMany({
            workspace: { $in: [...workspaceIds] },
          });
          await Task.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await Project.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await Workspace.deleteMany({ _id: { $in: [...workspaceIds] } });
        }
        if (userIds.size > 0) {
          await User.deleteMany({ _id: { $in: [...userIds] } });
        }
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    }
  }, 20_000);

  test("persists scoped comments and sanitized activity using database indexes", async () => {
    const owner = await User.create({
      name: "Comments Integration",
      email: `comments-${randomUUID()}@example.test`,
      passwordHash: await hashPassword("comments integration test password"),
    });
    userIds.add(String(owner._id));
    const workspace = await Workspace.create({
      name: `Comments ${randomUUID()}`,
      slug: `comments-${randomUUID()}`,
      owner: owner._id,
    });
    workspaceIds.add(String(workspace._id));
    await WorkspaceMember.create({
      workspace: workspace._id,
      user: owner._id,
      role: "ADMIN",
      status: "ACTIVE",
    });
    const project = await Project.create({
      name: `Comment Project ${randomUUID()}`,
      workspace: workspace._id,
      owner: owner._id,
      createdBy: owner._id,
      status: "PLANNING",
    });
    projectIds.add(String(project._id));
    await ProjectMember.create({
      project: project._id,
      workspace: workspace._id,
      user: owner._id,
      role: "PROJECT_ADMIN",
      status: "ACTIVE",
      addedBy: owner._id,
    });
    const task = await Task.create({
      title: "Comment integration task",
      workspace: workspace._id,
      project: project._id,
      createdBy: owner._id,
    });
    taskIds.add(String(task._id));

    const commentService = createCommentService();
    const created = await commentService.createComment(
      String(owner._id),
      String(workspace._id),
      String(project._id),
      String(task._id),
      { content: "Persisted integration comment" },
    );
    const history = await createActivityService().listActivities({
      actorId: String(owner._id),
      workspaceId: String(workspace._id),
      projectId: String(project._id),
      taskId: String(task._id),
    });
    expect(created.comment.content).toBe("Persisted integration comment");
    expect(history.activities).toHaveLength(1);
    expect(history.activities[0]).toMatchObject({
      action: "COMMENT_CREATED",
      projectId: String(project._id),
      taskId: String(task._id),
      metadata: {},
    });

    const indexNames = (await Comment.collection.indexes()).map(
      (index) => index.name,
    );
    expect(indexNames).toEqual(
      expect.arrayContaining([
        "comment_workspace_project_task_created",
        "comment_workspace_task_created",
        "comment_workspace_author_created",
      ]),
    );
    const activityIndexNames = (await Activity.collection.indexes()).map(
      (index) => index.name,
    );
    expect(activityIndexNames).toEqual(
      expect.arrayContaining([
        "activity_workspace_created",
        "activity_project_created",
        "activity_task_created",
        "activity_actor_created",
      ]),
    );
  }, 20_000);
});
