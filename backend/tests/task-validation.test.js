import {
  createTaskSchema,
  listTasksSchema,
  updateTaskAssigneeSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from "../src/modules/tasks/task.validation.js";

const userId = "64b000000000000000000011";

describe("task validation", () => {
  test("normalizes task creation and accepts valid optional dates", () => {
    expect(
      createTaskSchema.parse({
        title: "  Prepare release ",
        description: "  Coordinate rollout ",
        startDate: "2026-01-01",
        dueDate: "2026-01-02T12:00:00Z",
      }),
    ).toMatchObject({
      title: "Prepare release",
      description: "Coordinate rollout",
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      dueDate: new Date("2026-01-02T12:00:00.000Z"),
    });
  });

  test("rejects empty/long text, invalid date ranges, protected fields, and unknown fields", () => {
    for (const value of [
      { title: " " },
      { title: "x".repeat(201) },
      { title: "Good", description: "x".repeat(8001) },
      { title: "Good", dueDate: "not-a-date" },
      { title: "Good", startDate: "2026-02-02", dueDate: "2026-02-01" },
      { title: "Good", workspace: "64b000000000000000000021" },
      { title: "Good", project: "64b000000000000000000031" },
      { title: "Good", createdBy: userId },
      { title: "Good", completedAt: "2026-01-01" },
      { title: "Good", deletedAt: null },
      { title: "Good", assignedTo: userId },
    ]) {
      expect(createTaskSchema.safeParse(value).success).toBe(false);
    }
  });

  test("allows only explicit update, status, and assignee fields", () => {
    expect(updateTaskSchema.parse({ priority: "HIGH" })).toEqual({
      priority: "HIGH",
    });
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ workspace: userId }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ completedAt: null }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ deletedAt: null }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ status: "BLOCKED" }).success).toBe(
      false,
    );
    expect(updateTaskStatusSchema.safeParse({ status: "COMPLETED" }).success).toBe(
      true,
    );
    expect(updateTaskAssigneeSchema.safeParse({ assignedTo: userId }).success).toBe(
      true,
    );
    expect(updateTaskAssigneeSchema.safeParse({ assignedTo: "$ne" }).success).toBe(
      false,
    );
    expect(updateTaskAssigneeSchema.safeParse({ assignee: userId }).success).toBe(
      false,
    );
  });

  test("validates list filters, date ranges, pagination, and sort allowlists", () => {
    const parsed = listTasksSchema.parse({
      status: "IN_PROGRESS",
      priority: "HIGH",
      assignedTo: userId,
      dueDateFrom: "2026-01-01",
      dueDateTo: "2026-01-31",
      sortBy: "dueDate",
      page: "2",
      limit: "50",
    });
    expect(parsed).toMatchObject({
      status: "IN_PROGRESS",
      priority: "HIGH",
      assignedTo: userId,
      page: 2,
      limit: 50,
      sortBy: "dueDate",
    });
    expect(parsed.dueDateTo).toEqual(
      new Date("2026-01-31T23:59:59.999Z"),
    );
    for (const query of [
      { status: "$ne" },
      { priority: "URGENT" },
      { assignedTo: "$ne" },
      { createdBy: "invalid" },
      { sortBy: "workspace" },
      { page: "0" },
      { limit: "101" },
      { dueDateFrom: "2026-02-01", dueDateTo: "2026-01-31" },
      { unknown: "field" },
    ]) {
      expect(listTasksSchema.safeParse(query).success).toBe(false);
    }
  });
});
