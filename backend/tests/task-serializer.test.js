import Task from "../src/models/Task.js";
import { serializeTask } from "../src/modules/tasks/task.serializer.js";

const workspaceId = "64b000000000000000000021";
const projectId = "64b000000000000000000031";
const userId = "64b000000000000000000011";

describe("task serializer", () => {
  test("serializes safe task and user fields without internal metadata", () => {
    const task = new Task({
      _id: "64b000000000000000000041",
      title: "Prepare release",
      workspace: workspaceId,
      project: projectId,
      createdBy: userId,
      assignedTo: userId,
      deletedAt: new Date(),
    });
    const result = serializeTask(task, {
      assignedTo: {
        _id: userId,
        name: "Task User",
        email: "task@example.test",
        passwordHash: "hidden",
      },
      createdBy: {
        _id: userId,
        name: "Task User",
        email: "task@example.test",
      },
    });

    expect(result).toMatchObject({
      id: "64b000000000000000000041",
      workspaceId,
      projectId,
      assignedTo: { id: userId, name: "Task User" },
      createdBy: { id: userId },
      status: "TODO",
      priority: "MEDIUM",
    });
    expect(result).not.toHaveProperty("deletedAt");
    expect(JSON.stringify(result)).not.toContain("passwordHash");
    expect(JSON.stringify(result)).not.toContain("hidden");
    expect(serializeTask(null)).toBeNull();
  });
});
