import "dotenv/config";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import Activity from "../../src/models/Activity.js";
import Project from "../../src/models/Project.js";
import ProjectMember from "../../src/models/ProjectMember.js";
import Task from "../../src/models/Task.js";
import User from "../../src/models/User.js";
import Workspace from "../../src/models/Workspace.js";
import WorkspaceMember from "../../src/models/WorkspaceMember.js";
import { createTaskService } from "../../src/modules/tasks/task.service.js";
import { hashPassword } from "../../src/utils/password.js";

const mongoTestUri = process.env.MONGODB_TEST_URI;
const testSuite = mongoTestUri ? describe : describe.skip;

if (!mongoTestUri) {
  console.warn(
    "Task MongoDB integration tests skipped: MONGODB_TEST_URI is not configured.",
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

testSuite("MongoDB task integration", () => {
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
      serverSelectionTimeoutMS: 20_000,
    });
    await Promise.all([
      User.createIndexes(),
      Workspace.createIndexes(),
      WorkspaceMember.createIndexes(),
      Project.createIndexes(),
      ProjectMember.createIndexes(),
      Task.createIndexes(),
      Activity.createIndexes(),
    ]);
  }, 60_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        if (workspaceIds.size > 0) {
          await Activity.deleteMany({ workspace: { $in: [...workspaceIds] } });
        }
        if (taskIds.size > 0) {
          await Task.deleteMany({ _id: { $in: [...taskIds] } });
        }
        if (projectIds.size > 0) {
          await ProjectMember.deleteMany({ project: { $in: [...projectIds] } });
          await Project.deleteMany({ _id: { $in: [...projectIds] } });
        }
        if (workspaceIds.size > 0) {
          await WorkspaceMember.deleteMany({
            workspace: { $in: [...workspaceIds] },
          });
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
  }, 60_000);

  async function createUser(label) {
    const user = await User.create({
      name: "Task Integration",
      email: `task-${label}-${randomUUID()}@example.test`,
      passwordHash: await hashPassword("task integration test password"),
    });
    userIds.add(String(user._id));
    return user;
  }

  test("creates, assigns, filters, completes, and soft-deletes scoped tasks", async () => {
    const owner = await createUser("owner");
    const assignee = await createUser("assignee");
    const workspace = await Workspace.create({
      name: `Task Test ${randomUUID()}`,
      slug: `task-test-${randomUUID()}`,
      owner: owner._id,
    });
    workspaceIds.add(String(workspace._id));
    await WorkspaceMember.create([
      {
        workspace: workspace._id,
        user: owner._id,
        role: "ADMIN",
        status: "ACTIVE",
      },
      {
        workspace: workspace._id,
        user: assignee._id,
        role: "MEMBER",
        status: "ACTIVE",
      },
    ]);
    const project = await Project.create({
      name: `Task Project ${randomUUID()}`,
      workspace: workspace._id,
      owner: owner._id,
      createdBy: owner._id,
      status: "PLANNING",
    });
    projectIds.add(String(project._id));
    await ProjectMember.create([
      {
        project: project._id,
        workspace: workspace._id,
        user: owner._id,
        role: "PROJECT_ADMIN",
        status: "ACTIVE",
        addedBy: owner._id,
      },
      {
        project: project._id,
        workspace: workspace._id,
        user: assignee._id,
        role: "PROJECT_MEMBER",
        status: "ACTIVE",
        addedBy: owner._id,
      },
    ]);

    const service = createTaskService();
    const created = await service.createTask(
      String(owner._id),
      String(workspace._id),
      String(project._id),
      { title: `Task ${randomUUID()}`, dueDate: "2027-01-31" },
    );
    taskIds.add(created.task.id);
    await expect(
      service.updateTaskAssignee(
        String(owner._id),
        String(workspace._id),
        String(project._id),
        created.task.id,
        { assignedTo: String(assignee._id) },
      ),
    ).resolves.toMatchObject({
      task: { assignedTo: { id: String(assignee._id) } },
    });
    await expect(
      service.listTasks(String(assignee._id), String(workspace._id), String(project._id), {
        assignedTo: String(assignee._id),
        status: "TODO",
      }),
    ).resolves.toMatchObject({
      tasks: [{ id: created.task.id }],
      pagination: { total: 1 },
    });
    await expect(
      service.updateTaskStatus(
        String(assignee._id),
        String(workspace._id),
        String(project._id),
        created.task.id,
        { status: "COMPLETED" },
      ),
    ).resolves.toMatchObject({ task: { status: "COMPLETED" } });
    await expect(Task.findById(created.task.id)).resolves.toMatchObject({
      status: "COMPLETED",
      assignedTo: assignee._id,
    });
    await service.deleteTask(
      String(owner._id),
      String(workspace._id),
      String(project._id),
      created.task.id,
    );
    await expect(
      Task.findById(created.task.id).select("+deletedAt"),
    ).resolves.toMatchObject({ deletedAt: expect.any(Date) });
  }, 30_000);
});
