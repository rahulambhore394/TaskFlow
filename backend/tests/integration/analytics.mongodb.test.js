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
import { createAnalyticsService } from "../../src/modules/analytics/analytics.service.js";
import { hashPassword } from "../../src/utils/password.js";

const mongoTestUri = process.env.MONGODB_TEST_URI;
const testSuite = mongoTestUri ? describe : describe.skip;

if (!mongoTestUri) {
  console.warn(
    "Analytics MongoDB integration tests skipped: MONGODB_TEST_URI is not configured.",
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

testSuite("MongoDB analytics aggregation integration", () => {
  const userIds = new Set();
  const workspaceIds = new Set();

  beforeAll(async () => {
    assertDedicatedTestDatabase(mongoTestUri);
    if (mongoose.connection.readyState !== 0) {
      throw new Error(
        "MongoDB integration tests require an unused default Mongoose connection.",
      );
    }
    await mongoose.connect(mongoTestUri, { serverSelectionTimeoutMS: 10_000 });
    await Promise.all([
      User.createIndexes(),
      Workspace.createIndexes(),
      WorkspaceMember.createIndexes(),
      Project.createIndexes(),
      ProjectMember.createIndexes(),
      Task.createIndexes(),
      Activity.createIndexes(),
    ]);
  }, 20_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        if (workspaceIds.size > 0) {
          await Activity.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await Task.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await ProjectMember.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await Project.deleteMany({ workspace: { $in: [...workspaceIds] } });
          await WorkspaceMember.deleteMany({ workspace: { $in: [...workspaceIds] } });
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

  test("executes real MongoDB aggregation pipelines with workspace isolation", async () => {
    const suffix = randomUUID();
    const owner = await User.create({
      name: "Analytics Owner",
      email: `analytics-${suffix}@example.com`,
      passwordHash: await hashPassword("StrongPass123!"),
    });
    userIds.add(owner._id);

    const workspace = await Workspace.create({
      name: "Analytics Test Workspace",
      slug: `analytics-${suffix}`,
      owner: owner._id,
    });
    workspaceIds.add(workspace._id);

    await WorkspaceMember.create({
      workspace: workspace._id,
      user: owner._id,
      role: "ADMIN",
      status: "ACTIVE",
    });

    const project = await Project.create({
      name: "Active Project",
      workspace: workspace._id,
      owner: owner._id,
      createdBy: owner._id,
      status: "ACTIVE",
    });

    await Task.create([
      {
        title: "Done task",
        workspace: workspace._id,
        project: project._id,
        status: "COMPLETED",
        priority: "HIGH",
        assignedTo: owner._id,
        createdBy: owner._id,
        completedAt: new Date("2026-12-20T12:00:00.000Z"),
      },
      {
        title: "Overdue task",
        workspace: workspace._id,
        project: project._id,
        status: "TODO",
        priority: "MEDIUM",
        assignedTo: owner._id,
        createdBy: owner._id,
        dueDate: new Date("2026-12-24T12:00:00.000Z"),
      },
    ]);

    const service = createAnalyticsService({
      now: () => new Date("2026-12-26T12:00:00.000Z"),
    });

    const overview = await service.getDashboardOverview({
      actorId: String(owner._id),
      workspaceId: String(workspace._id),
    });
    expect(overview.projects.total).toBe(1);
    expect(overview.tasks.total).toBe(2);
    expect(overview.tasks.overdue).toBe(1);

    const projectAnalytics = await service.getProjectAnalytics({
      actorId: String(owner._id),
      workspaceId: String(workspace._id),
    });
    expect(projectAnalytics.projects[0].completionPercentage).toBe(50);
  });
});
