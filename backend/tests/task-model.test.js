import mongoose from "mongoose";
import Task from "../src/models/Task.js";

const workspaceId = "64b000000000000000000021";
const projectId = "64b000000000000000000031";
const userId = "64b000000000000000000011";

describe("Task model", () => {
  test("validates task fields, defaults, references, and date order", async () => {
    const task = new Task({
      title: "  Prepare release  ",
      workspace: workspaceId,
      project: projectId,
      createdBy: userId,
      startDate: "2026-01-01",
      dueDate: "2026-01-02",
    });

    await expect(task.validate()).resolves.toBeUndefined();
    expect(task.title).toBe("Prepare release");
    expect(task.description).toBe("");
    expect(task.status).toBe("TODO");
    expect(task.priority).toBe("MEDIUM");
    expect(task.assignedTo).toBeNull();
    expect(task.completedAt).toBeNull();
    expect(task.workspace).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(task.project).toBeInstanceOf(mongoose.Types.ObjectId);

    await expect(
      new Task({
        title: "Invalid range",
        workspace: workspaceId,
        project: projectId,
        createdBy: userId,
        startDate: "2026-02-02",
        dueDate: "2026-02-01",
      }).validate(),
    ).rejects.toHaveProperty("errors.dueDate");
  });

  test("requires fields, enforces enums and lengths, and rejects strict unknown fields", async () => {
    await expect(new Task({ title: "Missing refs" }).validate()).rejects.toHaveProperty(
      "errors.workspace",
    );
    await expect(
      new Task({
        title: "Invalid status",
        workspace: workspaceId,
        project: projectId,
        createdBy: userId,
        status: "BLOCKED",
      }).validate(),
    ).rejects.toHaveProperty("errors.status");
    await expect(
      new Task({
        title: "Invalid priority",
        workspace: workspaceId,
        project: projectId,
        createdBy: userId,
        priority: "URGENT",
      }).validate(),
    ).rejects.toHaveProperty("errors.priority");
    expect(
      () =>
        new Task({
          title: "Strict",
          workspace: workspaceId,
          project: projectId,
          createdBy: userId,
          owner: userId,
        }),
    ).toThrow();
    await expect(
      new Task({
        title: "x".repeat(201),
        workspace: workspaceId,
        project: projectId,
        createdBy: userId,
      }).validate(),
    ).rejects.toHaveProperty("errors.title");
  });

  test("declares query indexes and protects parent and creator references", () => {
    expect(Task.schema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { workspace: 1, project: 1, deletedAt: 1, createdAt: -1 },
          expect.objectContaining({ name: "task_workspace_project_created" }),
        ],
        [
          { project: 1, status: 1, deletedAt: 1, createdAt: -1 },
          expect.objectContaining({ name: "task_project_status_created" }),
        ],
        [
          { project: 1, priority: 1, deletedAt: 1, createdAt: -1 },
          expect.objectContaining({ name: "task_project_priority_created" }),
        ],
        [
          { workspace: 1, project: 1, assignedTo: 1, deletedAt: 1 },
          expect.objectContaining({ name: "task_workspace_project_assignee" }),
        ],
        [
          { workspace: 1, project: 1, createdBy: 1, deletedAt: 1 },
          expect.objectContaining({ name: "task_workspace_project_creator" }),
        ],
        [
          { workspace: 1, project: 1, dueDate: 1, deletedAt: 1 },
          expect.objectContaining({ name: "task_workspace_project_due_date" }),
        ],
      ]),
    );
    expect(Task.schema.path("workspace").options.immutable).toBe(true);
    expect(Task.schema.path("project").options.immutable).toBe(true);
    expect(Task.schema.path("createdBy").options.immutable).toBe(true);
    expect(Task.schema.path("deletedAt").options.select).toBe(false);
  });
});
