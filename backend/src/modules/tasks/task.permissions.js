import { canManageProject, canViewProject } from "../projects/project.permissions.js";

export function canViewProjectTasks(context) {
  return canViewProject(
    context.workspaceMembership.role,
    context.projectMembership,
    context.project,
    context.actorId,
  );
}

export function canManageProjectTasks(context) {
  return canManageProject(
    context.workspaceMembership.role,
    context.projectMembership,
    context.project,
    context.actorId,
  );
}

export function canUpdateTaskStatus(context, task) {
  if (canManageProjectTasks(context)) return true;
  return (
    context.projectMembership?.status === "ACTIVE" &&
    String(context.projectMembership.user) === context.actorId &&
    String(task.assignedTo) === context.actorId
  );
}
