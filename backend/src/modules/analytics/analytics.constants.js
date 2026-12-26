export const ANALYTICS_TIMEZONE = "UTC";

export const ANALYTICS_UPCOMING_DAYS = 7;

export const ANALYTICS_DEFAULT_LIMIT = 20;
export const ANALYTICS_MAX_LIMIT = 50;
export const ANALYTICS_RECENT_TASKS_LIMIT = 5;
export const ANALYTICS_MAX_DATE_GROUPS = 90;

export const DEADLINE_BUCKETS = Object.freeze({
  ALL: "all",
  OVERDUE: "overdue",
  DUE_TODAY: "dueToday",
  NEXT_SEVEN_DAYS: "nextSevenDays",
});

export const DEADLINE_BUCKET_LABELS = Object.freeze({
  OVERDUE: "OVERDUE",
  DUE_TODAY: "DUE_TODAY",
  NEXT_SEVEN_DAYS: "NEXT_7_DAYS",
});

export const MY_TASK_SECTIONS = Object.freeze({
  ALL: "all",
  TODO: "todo",
  IN_PROGRESS: "inProgress",
  COMPLETED: "completed",
  OVERDUE: "overdue",
  DUE_TODAY: "dueToday",
  UPCOMING: "upcoming",
  RECENTLY_UPDATED: "recentlyUpdated",
});

export const PROJECT_ANALYTICS_SORT_FIELDS = Object.freeze([
  "createdAt",
  "name",
  "completionPercentage",
  "totalTasks",
]);
