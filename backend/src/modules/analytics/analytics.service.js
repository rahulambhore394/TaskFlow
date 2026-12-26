import mongoose from "mongoose";
import Project from "../../models/Project.js";
import ProjectMember from "../../models/ProjectMember.js";
import Task from "../../models/Task.js";
import User from "../../models/User.js";
import Workspace from "../../models/Workspace.js";
import WorkspaceMember from "../../models/WorkspaceMember.js";
import { listActivities as defaultListActivities } from "../activities/activity.service.js";
import {
  PROJECT_MEMBER_STATUSES,
  PROJECT_STATUSES,
} from "../projects/project.constants.js";
import { canViewProject } from "../projects/project.permissions.js";
import { TASK_STATUSES } from "../tasks/task.constants.js";
import {
  MEMBERSHIP_STATUSES,
  WORKSPACE_ROLES,
} from "../workspaces/workspace.constants.js";
import { workspaceIdSchema } from "../workspaces/workspace.validation.js";
import {
  ANALYTICS_MAX_DATE_GROUPS,
  ANALYTICS_RECENT_TASKS_LIMIT,
  ANALYTICS_TIMEZONE,
  ANALYTICS_UPCOMING_DAYS,
  DEADLINE_BUCKET_LABELS,
  DEADLINE_BUCKETS,
  MY_TASK_SECTIONS,
} from "./analytics.constants.js";
import {
  serializeDashboardOverview,
  serializeDateBoundaries,
  serializeDeadlineTask,
  serializeProjectAnalytics,
  serializeTaskAnalytics,
  serializeTaskWithUsers,
} from "./analytics.serializer.js";
import {
  emptyQuerySchema,
  myTasksQuerySchema,
  projectAnalyticsQuerySchema,
  recentActivityQuerySchema,
  taskAnalyticsQuerySchema,
  upcomingDeadlinesQuerySchema,
} from "./analytics.validation.js";

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw httpError(400, result.error.issues[0]?.message ?? "Invalid request.");
  }
  return result.data;
}

function toObjectId(value) {
  return new mongoose.Types.ObjectId(String(value));
}

function readId(value) {
  if (value === undefined || value === null) return null;
  return String(value?._id ?? value?.id ?? value);
}

export function getUtcDayBoundaries(referenceDate = new Date()) {
  const current =
    referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth();
  const day = current.getUTCDate();

  const todayStart = new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
  const todayEnd = new Date(Date.UTC(year, month, day, 23, 59, 59, 999));
  const nextSevenDaysStart = new Date(Date.UTC(year, month, day + 1, 0, 0, 0, 0));
  const nextSevenDaysEnd = new Date(
    Date.UTC(year, month, day + ANALYTICS_UPCOMING_DAYS, 23, 59, 59, 999),
  );

  return {
    now: current,
    todayStart,
    todayEnd,
    nextSevenDaysStart,
    nextSevenDaysEnd,
  };
}

function buildPagination(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

function countsByStatus(rows = []) {
  const counts = {
    [PROJECT_STATUSES.PLANNING]: 0,
    [PROJECT_STATUSES.ACTIVE]: 0,
    [PROJECT_STATUSES.COMPLETED]: 0,
  };
  for (const row of rows) {
    if (row?._id && Object.hasOwn(counts, row._id)) {
      counts[row._id] = row.count ?? 0;
    }
  }
  return counts;
}

function buildDeadlineConditions(bounds) {
  const notCompleted = { $ne: ["$status", TASK_STATUSES.COMPLETED] };
  const hasDueDate = { $ne: [{ $ifNull: ["$dueDate", null] }, null] };

  return {
    overdue: {
      $and: [notCompleted, hasDueDate, { $lt: ["$dueDate", bounds.todayStart] }],
    },
    dueToday: {
      $and: [
        notCompleted,
        hasDueDate,
        { $gte: ["$dueDate", bounds.todayStart] },
        { $lte: ["$dueDate", bounds.todayEnd] },
      ],
    },
    dueNext7Days: {
      $and: [
        notCompleted,
        hasDueDate,
        { $gt: ["$dueDate", bounds.todayEnd] },
        { $lte: ["$dueDate", bounds.nextSevenDaysEnd] },
      ],
    },
  };
}

function isWorkspaceWideProjectViewer(role) {
  return role === WORKSPACE_ROLES.ADMIN || role === WORKSPACE_ROLES.MANAGER;
}

export function createAnalyticsService({
  UserModel = User,
  WorkspaceModel = Workspace,
  WorkspaceMemberModel = WorkspaceMember,
  ProjectModel = Project,
  ProjectMemberModel = ProjectMember,
  TaskModel = Task,
  activityListFn = defaultListActivities,
  now = () => new Date(),
} = {}) {
  async function loadWorkspaceContext(actorId, workspaceId) {
    if (!actorId || !mongoose.isValidObjectId(actorId)) {
      throw httpError(401, "Authentication required.");
    }
    const workspaceObjectId = parse(workspaceIdSchema, String(workspaceId));

    const user = await UserModel.findById(actorId);
    if (!user || user.status !== "ACTIVE") {
      throw httpError(401, "Authentication required.");
    }

    const workspace = await WorkspaceModel.findOne({
      _id: workspaceObjectId,
      archivedAt: null,
    });
    if (!workspace) {
      throw httpError(404, "Workspace not found.");
    }

    const workspaceMembership = await WorkspaceMemberModel.findOne({
      workspace: workspaceObjectId,
      user: String(actorId),
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (!workspaceMembership) {
      throw httpError(404, "Workspace not found.");
    }

    return {
      actorId: String(actorId),
      actorObjectId: toObjectId(actorId),
      workspace,
      workspaceObjectId: toObjectId(workspace._id),
      workspaceMembership,
    };
  }

  async function resolveVisibleActiveProjectIds(context) {
    const activeProjects = await ProjectModel.find({
      workspace: context.workspace._id,
      initializing: { $ne: true },
      status: { $ne: PROJECT_STATUSES.ARCHIVED },
    });

    if (isWorkspaceWideProjectViewer(context.workspaceMembership.role)) {
      return activeProjects
        .filter((project) =>
          canViewProject(
            context.workspaceMembership.role,
            null,
            project,
            context.actorId,
          ),
        )
        .map((project) => toObjectId(project._id));
    }

    const memberships = await ProjectMemberModel.find({
      workspace: context.workspace._id,
      user: context.actorId,
      status: PROJECT_MEMBER_STATUSES.ACTIVE,
    });
    const membershipByProject = new Map(
      memberships.map((membership) => [readId(membership.project), membership]),
    );

    return activeProjects
      .filter((project) =>
        canViewProject(
          context.workspaceMembership.role,
          membershipByProject.get(readId(project._id)),
          project,
          context.actorId,
        ),
      )
      .map((project) => toObjectId(project._id));
  }

  async function resolveScopedProjectIds(context, requestedProjectId) {
    if (!requestedProjectId) {
      return resolveVisibleActiveProjectIds(context);
    }

    const project = await ProjectModel.findOne({
      _id: requestedProjectId,
      workspace: context.workspace._id,
      initializing: { $ne: true },
      status: { $ne: PROJECT_STATUSES.ARCHIVED },
    });
    if (!project) {
      throw httpError(404, "Project not found.");
    }

    const projectMembership = await ProjectMemberModel.findOne({
      project: project._id,
      workspace: context.workspace._id,
      user: context.actorId,
      status: PROJECT_MEMBER_STATUSES.ACTIVE,
    });

    if (
      !canViewProject(
        context.workspaceMembership.role,
        projectMembership,
        project,
        context.actorId,
      )
    ) {
      throw httpError(404, "Project not found.");
    }

    return [toObjectId(project._id)];
  }

  async function validateWorkspaceAssignee(context, assigneeId) {
    if (!assigneeId) return null;

    const membership = await WorkspaceMemberModel.findOne({
      workspace: context.workspace._id,
      user: assigneeId,
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (!membership) {
      throw httpError(404, "Assignee not found in this workspace.");
    }

    return toObjectId(assigneeId);
  }

  async function loadUserMap(tasks) {
    const userIds = new Set();
    for (const task of tasks) {
      const assignedId = readId(task.assignedTo);
      const createdId = readId(task.createdBy);
      if (assignedId) userIds.add(assignedId);
      if (createdId) userIds.add(createdId);
    }
    if (userIds.size === 0) return new Map();

    const users = await UserModel.find({ _id: { $in: [...userIds] } });
    return new Map(users.map((user) => [readId(user._id), user]));
  }

  function buildProjectMatch(context, visibleProjectIds) {
    const match = {
      workspace: context.workspaceObjectId,
      initializing: { $ne: true },
      status: { $ne: PROJECT_STATUSES.ARCHIVED },
    };
    if (!isWorkspaceWideProjectViewer(context.workspaceMembership.role)) {
      match._id = { $in: visibleProjectIds };
    }
    return match;
  }

  async function getDashboardOverview({ actorId, workspaceId, rawQuery = {} }) {
    parse(emptyQuerySchema, rawQuery);
    const context = await loadWorkspaceContext(actorId, workspaceId);
    const bounds = getUtcDayBoundaries(now());
    const visibleProjectIds = await resolveVisibleActiveProjectIds(context);
    const deadlineConditions = buildDeadlineConditions(bounds);

    const activeMemberCountPromise = WorkspaceMemberModel.countDocuments({
      workspace: context.workspace._id,
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });

    if (visibleProjectIds.length === 0) {
      const activeMemberCount = await activeMemberCountPromise;
      return serializeDashboardOverview({
        projectCounts: {},
        taskSummary: {},
        activeMemberCount,
        bounds,
      });
    }

    const projectMatch = buildProjectMatch(context, visibleProjectIds);
    const [activeMemberCount, projectStatusRows, taskRows] = await Promise.all([
      activeMemberCountPromise,
      ProjectModel.aggregate([
        { $match: projectMatch },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      TaskModel.aggregate([
        {
          $match: {
            workspace: context.workspaceObjectId,
            project: { $in: visibleProjectIds },
            deletedAt: null,
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            todo: {
              $sum: { $cond: [{ $eq: ["$status", TASK_STATUSES.TODO] }, 1, 0] },
            },
            inProgress: {
              $sum: {
                $cond: [{ $eq: ["$status", TASK_STATUSES.IN_PROGRESS] }, 1, 0],
              },
            },
            completed: {
              $sum: {
                $cond: [{ $eq: ["$status", TASK_STATUSES.COMPLETED] }, 1, 0],
              },
            },
            overdue: {
              $sum: { $cond: [deadlineConditions.overdue, 1, 0] },
            },
            dueToday: {
              $sum: { $cond: [deadlineConditions.dueToday, 1, 0] },
            },
            dueNext7Days: {
              $sum: { $cond: [deadlineConditions.dueNext7Days, 1, 0] },
            },
          },
        },
      ]),
    ]);

    return serializeDashboardOverview({
      projectCounts: countsByStatus(projectStatusRows),
      taskSummary: taskRows[0] ?? {},
      activeMemberCount,
      bounds,
    });
  }

  async function getTaskAnalytics({ actorId, workspaceId, rawQuery = {} }) {
    const query = parse(taskAnalyticsQuerySchema, rawQuery);
    const context = await loadWorkspaceContext(actorId, workspaceId);
    const bounds = getUtcDayBoundaries(now());

    const [targetProjectIds, assigneeObjectId] = await Promise.all([
      resolveScopedProjectIds(context, query.projectId),
      validateWorkspaceAssignee(context, query.assigneeId),
    ]);

    if (targetProjectIds.length === 0) {
      return serializeTaskAnalytics({
        summary: {},
        byStatusRows: [],
        byPriorityRows: [],
        filters: query,
        bounds,
      });
    }

    const taskMatch = {
      workspace: context.workspaceObjectId,
      project: { $in: targetProjectIds },
      deletedAt: null,
    };
    if (assigneeObjectId) taskMatch.assignedTo = assigneeObjectId;
    if (query.status) taskMatch.status = query.status;
    if (query.priority) taskMatch.priority = query.priority;

    const deadlineConditions = buildDeadlineConditions(bounds);
    const hasDateRange = Boolean(query.dateFrom || query.dateTo);

    const createdRangeConditions = [];
    if (query.dateFrom) {
      createdRangeConditions.push({ $gte: ["$createdAt", query.dateFrom] });
    }
    if (query.dateTo) {
      createdRangeConditions.push({ $lte: ["$createdAt", query.dateTo] });
    }

    const completedRangeConditions = [
      { $eq: ["$status", TASK_STATUSES.COMPLETED] },
    ];
    if (hasDateRange) {
      completedRangeConditions.push({
        $ne: [{ $ifNull: ["$completedAt", null] }, null],
      });
      if (query.dateFrom) {
        completedRangeConditions.push({ $gte: ["$completedAt", query.dateFrom] });
      }
      if (query.dateTo) {
        completedRangeConditions.push({ $lte: ["$completedAt", query.dateTo] });
      }
    }

    const [facetResult] = await TaskModel.aggregate([
      { $match: taskMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                completed: {
                  $sum: {
                    $cond: [{ $eq: ["$status", TASK_STATUSES.COMPLETED] }, 1, 0],
                  },
                },
                incomplete: {
                  $sum: {
                    $cond: [{ $ne: ["$status", TASK_STATUSES.COMPLETED] }, 1, 0],
                  },
                },
                overdue: {
                  $sum: { $cond: [deadlineConditions.overdue, 1, 0] },
                },
                createdInRange: {
                  $sum:
                    createdRangeConditions.length > 0
                      ? { $cond: [{ $and: createdRangeConditions }, 1, 0] }
                      : 1,
                },
                completedInRange: {
                  $sum: { $cond: [{ $and: completedRangeConditions }, 1, 0] },
                },
              },
            },
          ],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byPriority: [{ $group: { _id: "$priority", count: { $sum: 1 } } }],
        },
      },
    ]);

    return serializeTaskAnalytics({
      summary: facetResult?.summary?.[0] ?? {},
      byStatusRows: facetResult?.byStatus ?? [],
      byPriorityRows: facetResult?.byPriority ?? [],
      filters: query,
      bounds,
    });
  }

  async function getProjectAnalytics({ actorId, workspaceId, rawQuery = {} }) {
    const query = parse(projectAnalyticsQuerySchema, rawQuery);
    const context = await loadWorkspaceContext(actorId, workspaceId);
    const bounds = getUtcDayBoundaries(now());
    const visibleProjectIds = await resolveVisibleActiveProjectIds(context);

    if (visibleProjectIds.length === 0) {
      return serializeProjectAnalytics({
        projectCounts: {},
        byCreationDateRows: [],
        projects: [],
        pagination: buildPagination(query.page, query.limit, 0),
      });
    }

    const projectMatch = buildProjectMatch(context, visibleProjectIds);
    const deadlineConditions = buildDeadlineConditions(bounds);
    const sortDirection = query.sortOrder === "asc" ? 1 : -1;
    const skip = (query.page - 1) * query.limit;
    const taskCollectionName = TaskModel.collection?.name || "tasks";

    const lookupStage = {
      $lookup: {
        from: taskCollectionName,
        let: { projectId: "$_id", workspaceId: "$workspace" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$workspace", "$$workspaceId"] },
                  { $eq: ["$project", "$$projectId"] },
                  { $eq: [{ $ifNull: ["$deletedAt", null] }, null] },
                ],
              },
            },
          },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              todo: {
                $sum: {
                  $cond: [{ $eq: ["$status", TASK_STATUSES.TODO] }, 1, 0],
                },
              },
              inProgress: {
                $sum: {
                  $cond: [{ $eq: ["$status", TASK_STATUSES.IN_PROGRESS] }, 1, 0],
                },
              },
              completed: {
                $sum: {
                  $cond: [{ $eq: ["$status", TASK_STATUSES.COMPLETED] }, 1, 0],
                },
              },
              overdue: {
                $sum: { $cond: [deadlineConditions.overdue, 1, 0] },
              },
            },
          },
        ],
        as: "taskStats",
      },
    };

    const projectFieldsStage = {
      $project: {
        _id: 1,
        name: 1,
        status: 1,
        startDate: 1,
        dueDate: 1,
        createdAt: 1,
        updatedAt: 1,
        taskStats: { $arrayElemAt: ["$taskStats", 0] },
      },
    };

    const isTaskMetricSort =
      query.sortBy === "completionPercentage" || query.sortBy === "totalTasks";

    const projectsFacetPipeline = isTaskMetricSort
      ? [
          lookupStage,
          projectFieldsStage,
          {
            $addFields: {
              _totalTasks: { $ifNull: ["$taskStats.total", 0] },
              _completedTasks: { $ifNull: ["$taskStats.completed", 0] },
              _completionPct: {
                $cond: [
                  { $gt: [{ $ifNull: ["$taskStats.total", 0] }, 0] },
                  {
                    $divide: [
                      { $ifNull: ["$taskStats.completed", 0] },
                      { $ifNull: ["$taskStats.total", 0] },
                    ],
                  },
                  0,
                ],
              },
            },
          },
          {
            $sort: {
              [query.sortBy === "completionPercentage"
                ? "_completionPct"
                : "_totalTasks"]: sortDirection,
              _id: 1,
            },
          },
          { $skip: skip },
          { $limit: query.limit },
        ]
      : [
          { $sort: { [query.sortBy]: sortDirection, _id: 1 } },
          { $skip: skip },
          { $limit: query.limit },
          lookupStage,
          projectFieldsStage,
        ];

    const [facetResult] = await ProjectModel.aggregate([
      { $match: projectMatch },
      {
        $facet: {
          summary: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byCreationDate: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$createdAt",
                    timezone: ANALYTICS_TIMEZONE,
                  },
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: -1 } },
            { $limit: ANALYTICS_MAX_DATE_GROUPS },
            { $sort: { _id: 1 } },
          ],
          projects: projectsFacetPipeline,
        },
      },
    ]);

    const projectCounts = countsByStatus(facetResult?.summary ?? []);
    const totalProjects =
      projectCounts[PROJECT_STATUSES.PLANNING] +
      projectCounts[PROJECT_STATUSES.ACTIVE] +
      projectCounts[PROJECT_STATUSES.COMPLETED];

    return serializeProjectAnalytics({
      projectCounts,
      byCreationDateRows: facetResult?.byCreationDate ?? [],
      projects: facetResult?.projects ?? [],
      pagination: buildPagination(query.page, query.limit, totalProjects),
    });
  }

  async function getMyTasksDashboard({ actorId, workspaceId, rawQuery = {} }) {
    const query = parse(myTasksQuerySchema, rawQuery);
    const context = await loadWorkspaceContext(actorId, workspaceId);
    const bounds = getUtcDayBoundaries(now());
    const visibleProjectIds = await resolveVisibleActiveProjectIds(context);

    if (visibleProjectIds.length === 0) {
      return {
        summary: {
          total: 0,
          todo: 0,
          inProgress: 0,
          completed: 0,
          overdue: 0,
          dueToday: 0,
          upcoming: 0,
        },
        section: query.section,
        tasks: [],
        recentlyUpdated: [],
        pagination: buildPagination(query.page, query.limit, 0),
        timezone: ANALYTICS_TIMEZONE,
        dateBoundaries: serializeDateBoundaries(bounds),
      };
    }

    const baseFilter = {
      workspace: context.workspaceObjectId,
      project: { $in: visibleProjectIds },
      assignedTo: context.actorObjectId,
      deletedAt: null,
    };
    const deadlineConditions = buildDeadlineConditions(bounds);

    const listFilter = { ...baseFilter };
    let listSort = { updatedAt: -1, _id: 1 };

    switch (query.section) {
      case MY_TASK_SECTIONS.TODO:
        listFilter.status = TASK_STATUSES.TODO;
        break;
      case MY_TASK_SECTIONS.IN_PROGRESS:
        listFilter.status = TASK_STATUSES.IN_PROGRESS;
        break;
      case MY_TASK_SECTIONS.COMPLETED:
        listFilter.status = TASK_STATUSES.COMPLETED;
        break;
      case MY_TASK_SECTIONS.OVERDUE:
        listFilter.status = { $ne: TASK_STATUSES.COMPLETED };
        listFilter.dueDate = { $ne: null, $lt: bounds.todayStart };
        listSort = { dueDate: 1, _id: 1 };
        break;
      case MY_TASK_SECTIONS.DUE_TODAY:
        listFilter.status = { $ne: TASK_STATUSES.COMPLETED };
        listFilter.dueDate = { $gte: bounds.todayStart, $lte: bounds.todayEnd };
        listSort = { dueDate: 1, _id: 1 };
        break;
      case MY_TASK_SECTIONS.UPCOMING:
        listFilter.status = { $ne: TASK_STATUSES.COMPLETED };
        listFilter.dueDate = {
          $gt: bounds.todayEnd,
          $lte: bounds.nextSevenDaysEnd,
        };
        listSort = { dueDate: 1, _id: 1 };
        break;
      case MY_TASK_SECTIONS.RECENTLY_UPDATED:
      case MY_TASK_SECTIONS.ALL:
      default:
        listSort = { updatedAt: -1, _id: 1 };
        break;
    }

    const skip = (query.page - 1) * query.limit;
    const canReuseRecentlyUpdated =
      query.page === 1 &&
      query.limit >= ANALYTICS_RECENT_TASKS_LIMIT &&
      (query.section === MY_TASK_SECTIONS.ALL ||
        query.section === MY_TASK_SECTIONS.RECENTLY_UPDATED);

    const [summaryRows, tasks, sectionTotal, fetchedRecentlyUpdated] =
      await Promise.all([
        TaskModel.aggregate([
          { $match: baseFilter },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              todo: {
                $sum: { $cond: [{ $eq: ["$status", TASK_STATUSES.TODO] }, 1, 0] },
              },
              inProgress: {
                $sum: {
                  $cond: [{ $eq: ["$status", TASK_STATUSES.IN_PROGRESS] }, 1, 0],
                },
              },
              completed: {
                $sum: {
                  $cond: [{ $eq: ["$status", TASK_STATUSES.COMPLETED] }, 1, 0],
                },
              },
              overdue: {
                $sum: { $cond: [deadlineConditions.overdue, 1, 0] },
              },
              dueToday: {
                $sum: { $cond: [deadlineConditions.dueToday, 1, 0] },
              },
              upcoming: {
                $sum: { $cond: [deadlineConditions.dueNext7Days, 1, 0] },
              },
            },
          },
        ]),
        TaskModel.find(listFilter).sort(listSort).skip(skip).limit(query.limit),
        TaskModel.countDocuments(listFilter),
        canReuseRecentlyUpdated
          ? Promise.resolve(null)
          : TaskModel.find(baseFilter)
              .sort({ updatedAt: -1, _id: 1 })
              .limit(ANALYTICS_RECENT_TASKS_LIMIT),
      ]);

    const recentlyUpdated =
      fetchedRecentlyUpdated ?? tasks.slice(0, ANALYTICS_RECENT_TASKS_LIMIT);

    const userById = await loadUserMap([...tasks, ...recentlyUpdated]);
    const summaryRow = summaryRows[0] ?? {};

    return {
      summary: {
        total: summaryRow.total ?? 0,
        todo: summaryRow.todo ?? 0,
        inProgress: summaryRow.inProgress ?? 0,
        completed: summaryRow.completed ?? 0,
        overdue: summaryRow.overdue ?? 0,
        dueToday: summaryRow.dueToday ?? 0,
        upcoming: summaryRow.upcoming ?? 0,
      },
      section: query.section,
      tasks: tasks.map((task) => serializeTaskWithUsers(task, userById)),
      recentlyUpdated: recentlyUpdated.map((task) =>
        serializeTaskWithUsers(task, userById),
      ),
      pagination: buildPagination(query.page, query.limit, sectionTotal),
      timezone: ANALYTICS_TIMEZONE,
      dateBoundaries: serializeDateBoundaries(bounds),
    };
  }

  async function getRecentActivity({ actorId, workspaceId, rawQuery = {} }) {
    const query = parse(recentActivityQuerySchema, rawQuery);
    await loadWorkspaceContext(actorId, workspaceId);

    const activityQuery = {
      page: query.page,
      limit: query.limit,
      sortOrder: "desc",
    };
    if (query.action) activityQuery.action = query.action;

    return activityListFn({
      actorId,
      workspaceId,
      projectId: query.projectId,
      rawQuery: activityQuery,
    });
  }

  async function getUpcomingDeadlines({ actorId, workspaceId, rawQuery = {} }) {
    const query = parse(upcomingDeadlinesQuerySchema, rawQuery);
    const context = await loadWorkspaceContext(actorId, workspaceId);
    const bounds = getUtcDayBoundaries(now());

    const [targetProjectIds, assigneeObjectId] = await Promise.all([
      resolveScopedProjectIds(context, query.projectId),
      validateWorkspaceAssignee(context, query.assigneeId),
    ]);

    if (targetProjectIds.length === 0) {
      return {
        summary: { overdue: 0, dueToday: 0, nextSevenDays: 0, total: 0 },
        buckets: { overdue: [], dueToday: [], nextSevenDays: [] },
        tasks: [],
        pagination: buildPagination(query.page, query.limit, 0),
        filters: {
          projectId: query.projectId ?? null,
          assigneeId: query.assigneeId ?? null,
          bucket: query.bucket,
        },
        timezone: ANALYTICS_TIMEZONE,
        dateBoundaries: serializeDateBoundaries(bounds),
      };
    }

    const baseFilter = {
      workspace: context.workspaceObjectId,
      project: { $in: targetProjectIds },
      deletedAt: null,
      status: { $ne: TASK_STATUSES.COMPLETED },
      dueDate: { $ne: null, $lte: bounds.nextSevenDaysEnd },
    };
    if (assigneeObjectId) baseFilter.assignedTo = assigneeObjectId;

    const listFilter = { ...baseFilter };
    if (query.bucket === DEADLINE_BUCKETS.OVERDUE) {
      listFilter.dueDate = { $ne: null, $lt: bounds.todayStart };
    } else if (query.bucket === DEADLINE_BUCKETS.DUE_TODAY) {
      listFilter.dueDate = { $gte: bounds.todayStart, $lte: bounds.todayEnd };
    } else if (query.bucket === DEADLINE_BUCKETS.NEXT_SEVEN_DAYS) {
      listFilter.dueDate = {
        $gt: bounds.todayEnd,
        $lte: bounds.nextSevenDaysEnd,
      };
    }

    const deadlineConditions = buildDeadlineConditions(bounds);
    const skip = (query.page - 1) * query.limit;

    const [summaryRows, tasks] = await Promise.all([
      TaskModel.aggregate([
        { $match: baseFilter },
        {
          $group: {
            _id: null,
            overdue: { $sum: { $cond: [deadlineConditions.overdue, 1, 0] } },
            dueToday: { $sum: { $cond: [deadlineConditions.dueToday, 1, 0] } },
            nextSevenDays: {
              $sum: { $cond: [deadlineConditions.dueNext7Days, 1, 0] },
            },
          },
        },
      ]),
      TaskModel.find(listFilter)
        .sort({ dueDate: 1, _id: 1 })
        .skip(skip)
        .limit(query.limit),
    ]);

    const summaryRow = summaryRows[0] ?? {};
    const overdueCount = summaryRow.overdue ?? 0;
    const dueTodayCount = summaryRow.dueToday ?? 0;
    const nextSevenDaysCount = summaryRow.nextSevenDays ?? 0;
    const allTotal = overdueCount + dueTodayCount + nextSevenDaysCount;

    let bucketTotal = allTotal;
    if (query.bucket === DEADLINE_BUCKETS.OVERDUE) bucketTotal = overdueCount;
    else if (query.bucket === DEADLINE_BUCKETS.DUE_TODAY) bucketTotal = dueTodayCount;
    else if (query.bucket === DEADLINE_BUCKETS.NEXT_SEVEN_DAYS) {
      bucketTotal = nextSevenDaysCount;
    }

    const userById = await loadUserMap(tasks);
    const serializedTasks = tasks.map((task) =>
      serializeDeadlineTask(task, userById, bounds),
    );

    const buckets = {
      overdue: serializedTasks.filter(
        (task) => task.deadlineBucket === DEADLINE_BUCKET_LABELS.OVERDUE,
      ),
      dueToday: serializedTasks.filter(
        (task) => task.deadlineBucket === DEADLINE_BUCKET_LABELS.DUE_TODAY,
      ),
      nextSevenDays: serializedTasks.filter(
        (task) => task.deadlineBucket === DEADLINE_BUCKET_LABELS.NEXT_SEVEN_DAYS,
      ),
    };

    return {
      summary: {
        overdue: overdueCount,
        dueToday: dueTodayCount,
        nextSevenDays: nextSevenDaysCount,
        total: allTotal,
      },
      buckets,
      tasks: serializedTasks,
      pagination: buildPagination(query.page, query.limit, bucketTotal),
      filters: {
        projectId: query.projectId ?? null,
        assigneeId: query.assigneeId ?? null,
        bucket: query.bucket,
      },
      timezone: ANALYTICS_TIMEZONE,
      dateBoundaries: serializeDateBoundaries(bounds),
    };
  }

  return Object.freeze({
    getDashboardOverview,
    getTaskAnalytics,
    getProjectAnalytics,
    getMyTasksDashboard,
    getRecentActivity,
    getUpcomingDeadlines,
  });
}

const analyticsService = createAnalyticsService();
export const {
  getDashboardOverview,
  getTaskAnalytics,
  getProjectAnalytics,
  getMyTasksDashboard,
  getRecentActivity,
  getUpcomingDeadlines,
} = analyticsService;
