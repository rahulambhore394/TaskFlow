import { PROJECT_STATUSES } from "../projects/project.constants.js";
import { TASK_PRIORITIES, TASK_STATUSES } from "../tasks/task.constants.js";
import { serializeTask } from "../tasks/task.serializer.js";
import {
  ANALYTICS_TIMEZONE,
  DEADLINE_BUCKET_LABELS,
} from "./analytics.constants.js";

function readId(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "object") {
    if (typeof value.toHexString === "function") return value.toHexString();
    return value._id ?? value.id ?? String(value);
  }
  return value;
}

export function computeCompletionPercentage(completed, total) {
  if (!total || total <= 0) return 0;
  return Math.round((completed / total) * 10000) / 100;
}

export function serializeDateBoundaries(bounds, { includeNextSevenDays = true } = {}) {
  const result = {
    todayStart: bounds.todayStart.toISOString(),
    todayEnd: bounds.todayEnd.toISOString(),
  };
  if (includeNextSevenDays) {
    result.nextSevenDaysStart = bounds.nextSevenDaysStart.toISOString();
    result.nextSevenDaysEnd = bounds.nextSevenDaysEnd.toISOString();
  }
  return result;
}

export function serializeDashboardOverview({
  projectCounts = {},
  taskSummary = {},
  activeMemberCount = 0,
  bounds,
}) {
  const planning = projectCounts[PROJECT_STATUSES.PLANNING] ?? 0;
  const inProgressProjects = projectCounts[PROJECT_STATUSES.ACTIVE] ?? 0;
  const completedProjects = projectCounts[PROJECT_STATUSES.COMPLETED] ?? 0;

  return {
    projects: {
      total: planning + inProgressProjects + completedProjects,
      planning,
      inProgress: inProgressProjects,
      completed: completedProjects,
    },
    tasks: {
      total: taskSummary.total ?? 0,
      todo: taskSummary.todo ?? 0,
      inProgress: taskSummary.inProgress ?? 0,
      completed: taskSummary.completed ?? 0,
      overdue: taskSummary.overdue ?? 0,
      dueToday: taskSummary.dueToday ?? 0,
      dueNext7Days: taskSummary.dueNext7Days ?? 0,
    },
    members: {
      total: activeMemberCount ?? 0,
    },
    timezone: ANALYTICS_TIMEZONE,
    dateBoundaries: serializeDateBoundaries(bounds),
  };
}

export function serializeTaskAnalytics({
  summary = {},
  byStatusRows = [],
  byPriorityRows = [],
  filters,
  bounds,
}) {
  const byStatus = {
    [TASK_STATUSES.TODO]: 0,
    [TASK_STATUSES.IN_PROGRESS]: 0,
    [TASK_STATUSES.COMPLETED]: 0,
  };
  for (const row of byStatusRows) {
    if (row?._id && Object.hasOwn(byStatus, row._id)) {
      byStatus[row._id] = row.count ?? 0;
    }
  }

  const byPriority = {
    [TASK_PRIORITIES.LOW]: 0,
    [TASK_PRIORITIES.MEDIUM]: 0,
    [TASK_PRIORITIES.HIGH]: 0,
  };
  for (const row of byPriorityRows) {
    if (row?._id && Object.hasOwn(byPriority, row._id)) {
      byPriority[row._id] = row.count ?? 0;
    }
  }

  const total = summary.total ?? 0;
  const completed = summary.completed ?? 0;

  return {
    total,
    byStatus,
    byPriority,
    completed,
    incomplete: summary.incomplete ?? 0,
    overdue: summary.overdue ?? 0,
    completionPercentage: computeCompletionPercentage(completed, total),
    createdInRange: summary.createdInRange ?? 0,
    completedInRange: summary.completedInRange ?? 0,
    filters: {
      projectId: filters.projectId ?? null,
      assigneeId: filters.assigneeId ?? null,
      status: filters.status ?? null,
      priority: filters.priority ?? null,
      dateFrom: filters.dateFrom ? filters.dateFrom.toISOString() : null,
      dateTo: filters.dateTo ? filters.dateTo.toISOString() : null,
    },
    timezone: ANALYTICS_TIMEZONE,
    dateBoundaries: serializeDateBoundaries(bounds, {
      includeNextSevenDays: false,
    }),
  };
}

export function serializeProjectAnalyticsItem(project) {
  const stats = project.taskStats ?? {};
  const total = stats.total ?? 0;
  const completed = stats.completed ?? 0;
  const id = readId(project._id ?? project.id);

  return {
    id: id === undefined ? undefined : String(id),
    name: project.name,
    status: project.status,
    startDate: project.startDate ?? null,
    dueDate: project.dueDate ?? null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    tasks: {
      total,
      todo: stats.todo ?? 0,
      inProgress: stats.inProgress ?? 0,
      completed,
      overdue: stats.overdue ?? 0,
    },
    completionPercentage: computeCompletionPercentage(completed, total),
  };
}

export function serializeProjectAnalytics({
  projectCounts = {},
  byCreationDateRows = [],
  projects = [],
  pagination,
}) {
  const planning = projectCounts[PROJECT_STATUSES.PLANNING] ?? 0;
  const inProgress = projectCounts[PROJECT_STATUSES.ACTIVE] ?? 0;
  const completed = projectCounts[PROJECT_STATUSES.COMPLETED] ?? 0;

  return {
    total: planning + inProgress + completed,
    planning,
    inProgress,
    completed,
    byStatus: {
      [PROJECT_STATUSES.PLANNING]: planning,
      [PROJECT_STATUSES.ACTIVE]: inProgress,
      [PROJECT_STATUSES.COMPLETED]: completed,
    },
    byCreationDate: byCreationDateRows.map((row) => ({
      date: row._id,
      count: row.count ?? 0,
    })),
    projects: projects.map(serializeProjectAnalyticsItem),
    pagination,
    timezone: ANALYTICS_TIMEZONE,
  };
}

export function serializeTaskWithUsers(task, userById) {
  return serializeTask(task, {
    assignedTo: task.assignedTo
      ? userById.get(String(readId(task.assignedTo))) ?? task.assignedTo
      : null,
    createdBy: task.createdBy
      ? userById.get(String(readId(task.createdBy))) ?? task.createdBy
      : null,
  });
}

export function classifyDeadlineBucket(dueDate, bounds) {
  if (!dueDate) return null;
  const time = new Date(dueDate).getTime();
  if (time < bounds.todayStart.getTime()) {
    return DEADLINE_BUCKET_LABELS.OVERDUE;
  }
  if (time <= bounds.todayEnd.getTime()) {
    return DEADLINE_BUCKET_LABELS.DUE_TODAY;
  }
  if (time <= bounds.nextSevenDaysEnd.getTime()) {
    return DEADLINE_BUCKET_LABELS.NEXT_SEVEN_DAYS;
  }
  return null;
}

export function serializeDeadlineTask(task, userById, bounds) {
  const serialized = serializeTaskWithUsers(task, userById);
  return {
    ...serialized,
    deadlineBucket: classifyDeadlineBucket(task.dueDate, bounds),
  };
}
