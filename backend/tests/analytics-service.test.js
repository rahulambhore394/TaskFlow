import { describe, expect, test } from "@jest/globals";
import Activity from "../src/models/Activity.js";
import ProjectMember from "../src/models/ProjectMember.js";
import Task from "../src/models/Task.js";
import { getUtcDayBoundaries } from "../src/modules/analytics/analytics.service.js";
import {
  computeCompletionPercentage,
} from "../src/modules/analytics/analytics.serializer.js";
import {
  createAnalyticsHarness,
  ids,
} from "./helpers/analytics-test-helpers.js";

describe("analytics service", () => {
  test("declares only the justified analytics indexes", () => {
    expect(ProjectMember.schema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { workspace: 1, user: 1, status: 1 },
          expect.objectContaining({ name: "project_member_workspace_user_status" }),
        ],
      ]),
    );
    expect(Task.schema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { workspace: 1, deletedAt: 1, status: 1, dueDate: 1 },
          expect.objectContaining({ name: "task_workspace_status_due_date" }),
        ],
        [
          { workspace: 1, assignedTo: 1, deletedAt: 1, updatedAt: -1 },
          expect.objectContaining({ name: "task_workspace_assignee_updated" }),
        ],
      ]),
    );
    expect(Activity.schema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { workspace: 1, action: 1, createdAt: -1 },
          expect.objectContaining({ name: "activity_workspace_action_created" }),
        ],
      ]),
    );
  });

  describe("getDashboardOverview", () => {
    test("returns accurate workspace counts for admin excluding archived, initializing, and deleted items", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getDashboardOverview({
        actorId: ids.admin,
        workspaceId: ids.workspace,
      });

      expect(data.projects).toEqual({
        total: 4, // Alpha (ACTIVE), Beta (PLANNING), Gamma (COMPLETED), Delta Empty (ACTIVE)
        planning: 1,
        inProgress: 2,
        completed: 1,
      });
      // Active non-deleted tasks in non-archived projects: 101..107, 109, 110 => 9 total
      expect(data.tasks).toEqual({
        total: 9,
        todo: 5, // 101, 103, 105, 106, 109
        inProgress: 2, // 102, 104
        completed: 2, // 107, 110
        overdue: 1, // 101 (107 is completed, 108 is deleted, 111 is archived project)
        dueToday: 2, // 102, 103
        dueNext7Days: 2, // 104, 105 (106 is day +8)
      });
      expect(data.members).toEqual({ total: 3 }); // admin, manager, member (removed excluded)
      expect(data.timezone).toBe("UTC");
      expect(data.dateBoundaries.todayStart).toBe("2026-12-26T00:00:00.000Z");
    });

    test("scopes overview counts to visible projects for workspace MEMBER", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getDashboardOverview({
        actorId: ids.member,
        workspaceId: ids.workspace,
      });

      // Member only sees Alpha (not Beta, Completed, Empty, Archived)
      expect(data.projects).toEqual({
        total: 1,
        planning: 0,
        inProgress: 1,
        completed: 0,
      });
      // Alpha tasks (excluding deleted 108): 101..107 => 7
      expect(data.tasks.total).toBe(7);
      expect(data.tasks.todo).toBe(4); // 101, 103, 105, 106
      expect(data.tasks.inProgress).toBe(2); // 102, 104
      expect(data.tasks.completed).toBe(1); // 107
      expect(data.tasks.overdue).toBe(1);
    });

    test("handles empty workspace cleanly", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getDashboardOverview({
        actorId: ids.admin,
        workspaceId: ids.emptyWorkspace,
      });

      expect(data.projects).toEqual({
        total: 0,
        planning: 0,
        inProgress: 0,
        completed: 0,
      });
      expect(data.tasks).toEqual({
        total: 0,
        todo: 0,
        inProgress: 0,
        completed: 0,
        overdue: 0,
        dueToday: 0,
        dueNext7Days: 0,
      });
      expect(data.members).toEqual({ total: 1 });
    });

    test("rejects unauthorized, removed, archived workspace, and disabled users", async () => {
      const { service } = createAnalyticsHarness();
      await expect(
        service.getDashboardOverview({
          actorId: ids.otherUser,
          workspaceId: ids.workspace,
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await expect(
        service.getDashboardOverview({
          actorId: ids.removedMember,
          workspaceId: ids.workspace,
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await expect(
        service.getDashboardOverview({
          actorId: ids.admin,
          workspaceId: ids.archivedWorkspace,
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await expect(
        service.getDashboardOverview({
          actorId: ids.disabledUser,
          workspaceId: ids.workspace,
        }),
      ).rejects.toMatchObject({ statusCode: 401 });

      await expect(
        service.getDashboardOverview({
          actorId: ids.admin,
          workspaceId: "bad-id",
        }),
      ).rejects.toMatchObject({ statusCode: 400 });
    });
  });

  describe("getTaskAnalytics", () => {
    test("groups tasks by status and priority and computes completion percentage", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getTaskAnalytics({
        actorId: ids.admin,
        workspaceId: ids.workspace,
      });

      expect(data.total).toBe(9);
      expect(data.byStatus).toEqual({ TODO: 5, IN_PROGRESS: 2, COMPLETED: 2 });
      expect(data.byPriority).toEqual({ LOW: 3, MEDIUM: 3, HIGH: 3 });
      expect(data.completed).toBe(2);
      expect(data.incomplete).toBe(7);
      expect(data.overdue).toBe(1);
      expect(data.completionPercentage).toBe(22.22);
      expect(data.createdInRange).toBe(9);
      expect(data.completedInRange).toBe(2);
    });

    test("supports project, assignee, status, priority, and date range filters", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getTaskAnalytics({
        actorId: ids.admin,
        workspaceId: ids.workspace,
        rawQuery: {
          projectId: ids.projectAlpha,
          assigneeId: ids.member,
          dateFrom: "2026-12-16",
          dateTo: "2026-12-25",
        },
      });

      // Member's tasks in Alpha: 101, 102, 104, 107 (108 deleted)
      expect(data.total).toBe(4);
      expect(data.completed).toBe(1);
      expect(data.incomplete).toBe(3);
      expect(data.overdue).toBe(1);
      expect(data.completionPercentage).toBe(25);
      // Created between Dec 16 and Dec 25: 102 (Dec 18), 104 (Dec 21) => 2
      expect(data.createdInRange).toBe(2);
      // Completed between Dec 16 and Dec 25: 107 (Dec 20) => 1
      expect(data.completedInRange).toBe(1);

      const highOnly = await service.getTaskAnalytics({
        actorId: ids.admin,
        workspaceId: ids.workspace,
        rawQuery: { priority: "HIGH", status: "TODO" },
      });
      expect(highOnly.total).toBe(1);
      expect(highOnly.byPriority).toEqual({ LOW: 0, MEDIUM: 0, HIGH: 1 });
    });

    test("prevents cross-workspace project/assignee access and archived project filtering", async () => {
      const { service } = createAnalyticsHarness();
      await expect(
        service.getTaskAnalytics({
          actorId: ids.admin,
          workspaceId: ids.workspace,
          rawQuery: { projectId: ids.projectOtherWs },
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await expect(
        service.getTaskAnalytics({
          actorId: ids.admin,
          workspaceId: ids.workspace,
          rawQuery: { projectId: ids.projectArchived },
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await expect(
        service.getTaskAnalytics({
          actorId: ids.admin,
          workspaceId: ids.workspace,
          rawQuery: { assigneeId: ids.otherUser },
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await expect(
        service.getTaskAnalytics({
          actorId: ids.member,
          workspaceId: ids.workspace,
          rawQuery: { projectId: ids.projectBeta },
        }),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("returns 0% completion for empty workspace without division by zero", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getTaskAnalytics({
        actorId: ids.admin,
        workspaceId: ids.emptyWorkspace,
      });

      expect(data.total).toBe(0);
      expect(data.completionPercentage).toBe(0);
      expect(computeCompletionPercentage(0, 0)).toBe(0);
    });
  });

  describe("getProjectAnalytics", () => {
    test("returns project status counts, creation date groups, task stats, and safe completion percentages", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getProjectAnalytics({
        actorId: ids.admin,
        workspaceId: ids.workspace,
        rawQuery: { sortBy: "completionPercentage", sortOrder: "desc" },
      });

      expect(data.total).toBe(4);
      expect(data.byStatus).toEqual({ PLANNING: 1, ACTIVE: 2, COMPLETED: 1 });
      expect(data.inProgress).toBe(2);
      expect(data.completed).toBe(1);
      expect(data.byCreationDate).toEqual([
        { date: "2026-12-01", count: 2 },
        { date: "2026-12-10", count: 1 },
        { date: "2026-12-20", count: 1 },
      ]);

      const gamma = data.projects.find((p) => p.id === ids.projectCompleted);
      const alpha = data.projects.find((p) => p.id === ids.projectAlpha);
      const empty = data.projects.find((p) => p.id === ids.projectEmpty);

      expect(gamma.completionPercentage).toBe(100);
      expect(gamma.tasks.total).toBe(1);
      expect(alpha.tasks).toEqual({
        total: 7,
        todo: 4,
        inProgress: 2,
        completed: 1,
        overdue: 1,
      });
      expect(alpha.completionPercentage).toBe(14.29);
      expect(empty.tasks).toEqual({
        total: 0,
        todo: 0,
        inProgress: 0,
        completed: 0,
        overdue: 0,
      });
      expect(empty.completionPercentage).toBe(0);
      expect(data.projects.map((p) => p.id)).not.toContain(ids.projectArchived);
      expect(data.projects.map((p) => p.id)).not.toContain(ids.projectOtherWs);
      expect(data.projects.map((p) => p.id)).not.toContain(ids.projectInitializing);
    });

    test("restricts MEMBER to visible projects and supports pagination", async () => {
      const { service } = createAnalyticsHarness();
      const memberData = await service.getProjectAnalytics({
        actorId: ids.member,
        workspaceId: ids.workspace,
      });
      expect(memberData.total).toBe(1);
      expect(memberData.projects.map((p) => p.id)).toEqual([ids.projectAlpha]);

      const paged = await service.getProjectAnalytics({
        actorId: ids.admin,
        workspaceId: ids.workspace,
        rawQuery: { page: 2, limit: 2, sortBy: "name", sortOrder: "asc" },
      });
      expect(paged.pagination).toEqual({
        page: 2,
        limit: 2,
        total: 4,
        totalPages: 2,
      });
      expect(paged.projects).toHaveLength(2);
    });
  });

  describe("getMyTasksDashboard", () => {
    test("returns only authenticated user's assigned tasks with accurate summary and pagination", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getMyTasksDashboard({
        actorId: ids.member,
        workspaceId: ids.workspace,
        rawQuery: { page: 1, limit: 2 },
      });

      // Member tasks in Alpha (excluding deleted 108 and archived project 111): 101, 102, 104, 107
      expect(data.summary).toEqual({
        total: 4,
        todo: 1,
        inProgress: 2,
        completed: 1,
        overdue: 1,
        dueToday: 1,
        upcoming: 1,
      });
      expect(data.tasks).toHaveLength(2);
      expect(data.pagination).toEqual({
        page: 1,
        limit: 2,
        total: 4,
        totalPages: 2,
      });
      expect(data.recentlyUpdated.length).toBeGreaterThan(0);
      expect(
        data.tasks.every((task) => task.assignedTo?.id === ids.member),
      ).toBe(true);
    });

    test("filters sections and rejects spoofed userId query parameter", async () => {
      const { service } = createAnalyticsHarness();
      const overdue = await service.getMyTasksDashboard({
        actorId: ids.member,
        workspaceId: ids.workspace,
        rawQuery: { section: "overdue" },
      });
      expect(overdue.tasks.map((t) => t.id)).toEqual(["64b000000000000000000101"]);

      await expect(
        service.getMyTasksDashboard({
          actorId: ids.member,
          workspaceId: ids.workspace,
          rawQuery: { userId: ids.admin },
        }),
      ).rejects.toMatchObject({ statusCode: 400 });

      const empty = await service.getMyTasksDashboard({
        actorId: ids.admin,
        workspaceId: ids.emptyWorkspace,
      });
      expect(empty.summary.total).toBe(0);
      expect(empty.tasks).toEqual([]);
      expect(empty.recentlyUpdated).toEqual([]);
    });
  });

  describe("getRecentActivity", () => {
    test("reuses activity service, filters by project and action, and strips sensitive metadata", async () => {
      const { service } = createAnalyticsHarness();
      const adminFeed = await service.getRecentActivity({
        actorId: ids.admin,
        workspaceId: ids.workspace,
      });
      expect(adminFeed.activities.map((a) => a.id)).not.toContain(
        "64b000000000000000000205",
      );
      const wsCreated = adminFeed.activities.find(
        (a) => a.id === "64b000000000000000000201",
      );
      expect(wsCreated.metadata).not.toHaveProperty("passwordHash");
      const statusChanged = adminFeed.activities.find(
        (a) => a.id === "64b000000000000000000204",
      );
      expect(statusChanged.metadata).toEqual({
        oldStatus: "IN_PROGRESS",
        newStatus: "COMPLETED",
      });

      const memberFeed = await service.getRecentActivity({
        actorId: ids.member,
        workspaceId: ids.workspace,
      });
      // Member cannot see Beta activity (203)
      expect(memberFeed.activities.map((a) => a.id)).not.toContain(
        "64b000000000000000000203",
      );

      const filtered = await service.getRecentActivity({
        actorId: ids.admin,
        workspaceId: ids.workspace,
        rawQuery: { projectId: ids.projectAlpha, action: "TASK_CREATED", limit: 1 },
      });
      expect(filtered.activities).toHaveLength(1);
      expect(filtered.activities[0].id).toBe("64b000000000000000000202");
      expect(filtered.pagination.total).toBe(1);

      await expect(
        service.getRecentActivity({
          actorId: ids.admin,
          workspaceId: ids.workspace,
          rawQuery: { projectId: ids.projectOtherWs },
        }),
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe("getUpcomingDeadlines", () => {
    test("classifies overdue, dueToday, and nextSevenDays with exact UTC boundaries and excludes completed and undated tasks", async () => {
      const { service } = createAnalyticsHarness();
      const data = await service.getUpcomingDeadlines({
        actorId: ids.admin,
        workspaceId: ids.workspace,
      });

      expect(data.summary).toEqual({
        overdue: 1, // 101
        dueToday: 2, // 102, 103
        nextSevenDays: 2, // 104, 105
        total: 5,
      });
      expect(data.buckets.overdue.map((t) => t.id)).toEqual([
        "64b000000000000000000101",
      ]);
      expect(data.buckets.dueToday.map((t) => t.id)).toEqual([
        "64b000000000000000000102",
        "64b000000000000000000103",
      ]);
      expect(data.buckets.nextSevenDays.map((t) => t.id)).toEqual([
        "64b000000000000000000104",
        "64b000000000000000000105",
      ]);
      // Excluded: 106 (day +8), 107 (completed), 108 (deleted), 109 (no dueDate), 111 (archived project), 112 (other ws)
      expect(data.tasks.map((t) => t.id)).not.toContain("64b000000000000000000106");
      expect(data.tasks.map((t) => t.id)).not.toContain("64b000000000000000000107");
      expect(data.tasks.map((t) => t.id)).not.toContain("64b000000000000000000109");
      expect(data.timezone).toBe("UTC");
    });

    test("supports bucket, project, assignee filtering, pagination, and UTC midnight boundaries", async () => {
      const { service } = createAnalyticsHarness({
        referenceNow: new Date("2026-12-26T00:00:00.000Z"),
      });
      const bounds = getUtcDayBoundaries("2026-12-26T00:00:00.000Z");
      expect(bounds.todayStart.toISOString()).toBe("2026-12-26T00:00:00.000Z");
      expect(bounds.todayEnd.toISOString()).toBe("2026-12-26T23:59:59.999Z");

      const dueToday = await service.getUpcomingDeadlines({
        actorId: ids.admin,
        workspaceId: ids.workspace,
        rawQuery: { bucket: "dueToday", assigneeId: ids.member },
      });
      expect(dueToday.tasks.map((t) => t.id)).toEqual([
        "64b000000000000000000102",
      ]);
      expect(dueToday.pagination.total).toBe(1);

      const page2 = await service.getUpcomingDeadlines({
        actorId: ids.admin,
        workspaceId: ids.workspace,
        rawQuery: { page: 2, limit: 2 },
      });
      expect(page2.tasks).toHaveLength(2);
      expect(page2.pagination).toEqual({
        page: 2,
        limit: 2,
        total: 5,
        totalPages: 3,
      });
    });
  });
});
