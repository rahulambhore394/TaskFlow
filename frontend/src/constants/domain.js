export const WORKSPACE_ROLES = Object.freeze({
  ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  MEMBER: "MEMBER",
});

export const WORKSPACE_ROLE_OPTIONS = Object.freeze([
  { value: WORKSPACE_ROLES.ADMIN, label: "Admin" },
  { value: WORKSPACE_ROLES.MANAGER, label: "Manager" },
  { value: WORKSPACE_ROLES.MEMBER, label: "Member" },
]);

export const WORKSPACE_ROLE_BADGE_VARIANTS = Object.freeze({
  [WORKSPACE_ROLES.ADMIN]: "accent",
  [WORKSPACE_ROLES.MANAGER]: "warning",
  [WORKSPACE_ROLES.MEMBER]: "neutral",
});

export const PROJECT_STATUSES = Object.freeze({
  PLANNING: "PLANNING",
  ACTIVE: "ACTIVE",
  COMPLETED: "COMPLETED",
  ARCHIVED: "ARCHIVED",
});

export const PROJECT_STATUS_LABELS = Object.freeze({
  [PROJECT_STATUSES.PLANNING]: "Planning",
  [PROJECT_STATUSES.ACTIVE]: "Active",
  [PROJECT_STATUSES.COMPLETED]: "Completed",
  [PROJECT_STATUSES.ARCHIVED]: "Archived",
});

export const PROJECT_STATUS_BADGE_VARIANTS = Object.freeze({
  [PROJECT_STATUSES.PLANNING]: "neutral",
  [PROJECT_STATUSES.ACTIVE]: "accent",
  [PROJECT_STATUSES.COMPLETED]: "success",
  [PROJECT_STATUSES.ARCHIVED]: "warning",
});

export const PROJECT_MEMBER_ROLES = Object.freeze({
  ADMIN: "PROJECT_ADMIN",
  MEMBER: "PROJECT_MEMBER",
});

export const PROJECT_MEMBER_ROLE_LABELS = Object.freeze({
  [PROJECT_MEMBER_ROLES.ADMIN]: "Project Admin",
  [PROJECT_MEMBER_ROLES.MEMBER]: "Project Member",
});

export const PROJECT_MEMBER_ROLE_BADGE_VARIANTS = Object.freeze({
  [PROJECT_MEMBER_ROLES.ADMIN]: "accent",
  [PROJECT_MEMBER_ROLES.MEMBER]: "neutral",
});

export const TASK_STATUSES = Object.freeze({
  TODO: "TODO",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
});

export const TASK_STATUS_LABELS = Object.freeze({
  [TASK_STATUSES.TODO]: "To Do",
  [TASK_STATUSES.IN_PROGRESS]: "In Progress",
  [TASK_STATUSES.COMPLETED]: "Completed",
});

export const TASK_STATUS_BADGE_VARIANTS = Object.freeze({
  [TASK_STATUSES.TODO]: "neutral",
  [TASK_STATUSES.IN_PROGRESS]: "accent",
  [TASK_STATUSES.COMPLETED]: "success",
});

export const TASK_PRIORITIES = Object.freeze({
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
});

export const TASK_PRIORITY_LABELS = Object.freeze({
  [TASK_PRIORITIES.LOW]: "Low",
  [TASK_PRIORITIES.MEDIUM]: "Medium",
  [TASK_PRIORITIES.HIGH]: "High",
});

export const TASK_PRIORITY_BADGE_VARIANTS = Object.freeze({
  [TASK_PRIORITIES.LOW]: "neutral",
  [TASK_PRIORITIES.MEDIUM]: "warning",
  [TASK_PRIORITIES.HIGH]: "danger",
});

export const TASK_SORT_OPTIONS = Object.freeze([
  { value: "createdAt", label: "Created date" },
  { value: "updatedAt", label: "Updated date" },
  { value: "dueDate", label: "Due date" },
  { value: "priority", label: "Priority" },
  { value: "status", label: "Status" },
]);

export const TASK_TITLE_MAX_LENGTH = 200;
export const TASK_DESCRIPTION_MAX_LENGTH = 8000;

