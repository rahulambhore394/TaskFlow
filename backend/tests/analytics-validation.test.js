import { describe, expect, test } from "@jest/globals";
import {
  emptyQuerySchema,
  myTasksQuerySchema,
  projectAnalyticsQuerySchema,
  recentActivityQuerySchema,
  taskAnalyticsQuerySchema,
  upcomingDeadlinesQuerySchema,
} from "../src/modules/analytics/analytics.validation.js";

const validId = "64b000000000000000000031";

describe("analytics validation schemas", () => {
  test("emptyQuerySchema rejects unexpected parameters", () => {
    expect(emptyQuerySchema.safeParse({}).success).toBe(true);
    expect(emptyQuerySchema.safeParse({ userId: validId }).success).toBe(false);
  });

  test("taskAnalyticsQuerySchema validates filters and date ranges", () => {
    const valid = taskAnalyticsQuerySchema.safeParse({
      projectId: validId,
      assigneeId: validId,
      status: "IN_PROGRESS",
      priority: "HIGH",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
    });
    expect(valid.success).toBe(true);
    expect(valid.data.dateFrom.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(valid.data.dateTo.toISOString()).toBe("2026-12-31T23:59:59.999Z");

    expect(
      taskAnalyticsQuerySchema.safeParse({ projectId: "not-an-id" }).success,
    ).toBe(false);
    expect(
      taskAnalyticsQuerySchema.safeParse({ assigneeId: "123" }).success,
    ).toBe(false);
    expect(
      taskAnalyticsQuerySchema.safeParse({ status: "ARCHIVED" }).success,
    ).toBe(false);
    expect(
      taskAnalyticsQuerySchema.safeParse({ priority: "CRITICAL" }).success,
    ).toBe(false);
    expect(
      taskAnalyticsQuerySchema.safeParse({
        dateFrom: "2026-12-31",
        dateTo: "2026-12-01",
      }).success,
    ).toBe(false);
    expect(
      taskAnalyticsQuerySchema.safeParse({ dateFrom: "not-a-date" }).success,
    ).toBe(false);
    expect(
      taskAnalyticsQuerySchema.safeParse({ extra: "blocked" }).success,
    ).toBe(false);
  });

  test("projectAnalyticsQuerySchema enforces pagination and sort options", () => {
    const parsed = projectAnalyticsQuerySchema.parse({});
    expect(parsed).toEqual({
      page: 1,
      limit: 20,
      sortBy: "createdAt",
      sortOrder: "desc",
    });
    expect(
      projectAnalyticsQuerySchema.safeParse({ limit: 51 }).success,
    ).toBe(false);
    expect(
      projectAnalyticsQuerySchema.safeParse({ page: 0 }).success,
    ).toBe(false);
    expect(
      projectAnalyticsQuerySchema.safeParse({ sortBy: "owner" }).success,
    ).toBe(false);
  });

  test("myTasksQuerySchema rejects userId and assigneeId spoofing", () => {
    expect(myTasksQuerySchema.safeParse({ section: "overdue", page: 1, limit: 10 }).success).toBe(true);
    expect(myTasksQuerySchema.safeParse({ userId: validId }).success).toBe(false);
    expect(myTasksQuerySchema.safeParse({ assigneeId: validId }).success).toBe(false);
    expect(myTasksQuerySchema.safeParse({ assignedTo: validId }).success).toBe(false);
    expect(myTasksQuerySchema.safeParse({ section: "unknown" }).success).toBe(false);
  });

  test("recentActivityQuerySchema validates projectId, action, and bounded limit", () => {
    expect(
      recentActivityQuerySchema.safeParse({
        projectId: validId,
        action: "TASK_CREATED",
        page: 2,
        limit: 50,
      }).success,
    ).toBe(true);
    expect(
      recentActivityQuerySchema.safeParse({ action: "INVALID_ACTION" }).success,
    ).toBe(false);
    expect(
      recentActivityQuerySchema.safeParse({ limit: 100 }).success,
    ).toBe(false);
    expect(
      recentActivityQuerySchema.safeParse({ projectId: "bad" }).success,
    ).toBe(false);
  });

  test("upcomingDeadlinesQuerySchema validates bucket and filters", () => {
    expect(
      upcomingDeadlinesQuerySchema.safeParse({
        projectId: validId,
        assigneeId: validId,
        bucket: "nextSevenDays",
        page: 1,
        limit: 10,
      }).success,
    ).toBe(true);
    expect(
      upcomingDeadlinesQuerySchema.safeParse({ bucket: "later" }).success,
    ).toBe(false);
    expect(
      upcomingDeadlinesQuerySchema.safeParse({ limit: 0 }).success,
    ).toBe(false);
  });
});
