import mongoose from "mongoose";
import User from "../../models/User.js";
import Workspace from "../../models/Workspace.js";
import WorkspaceMember from "../../models/WorkspaceMember.js";
import Project from "../../models/Project.js";
import ProjectMember from "../../models/ProjectMember.js";
import Task from "../../models/Task.js";
import { MEMBERSHIP_STATUSES } from "../workspaces/workspace.constants.js";
import { projectIdSchema } from "../projects/project.validation.js";
import { workspaceIdSchema } from "../workspaces/workspace.validation.js";
import {
  PROJECT_MEMBER_STATUSES,
  PROJECT_STATUSES,
} from "../projects/project.constants.js";
import {
  canManageProjectTasks,
  canUpdateTaskStatus,
  canViewProjectTasks,
} from "./task.permissions.js";
import {
  createTaskSchema,
  listTasksSchema,
  taskIdSchema,
  updateTaskAssigneeSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from "./task.validation.js";
import { serializeTask } from "./task.serializer.js";
import { TASK_PRIORITIES, TASK_STATUSES } from "./task.constants.js";
import { recordActivity } from "../activities/activity.service.js";
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from "../activities/activity.constants.js";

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

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function taskSort(sortBy, sortOrder) {
  return {
    [sortBy]: sortOrder === "asc" ? 1 : -1,
    _id: 1,
  };
}

export function createTaskService({
  UserModel = User,
  WorkspaceModel = Workspace,
  WorkspaceMemberModel = WorkspaceMember,
  ProjectModel = Project,
  ProjectMemberModel = ProjectMember,
  TaskModel = Task,
  activityRecorder = recordActivity,
  now = () => new Date(),
} = {}) {
  async function loadProjectContext(actorId, workspaceId, projectId) {
    if (!actorId || !mongoose.isValidObjectId(actorId)) {
      throw httpError(401, "Authentication required.");
    }
    const workspaceObjectId = parse(
      workspaceIdSchema,
      String(workspaceId),
    );
    const projectObjectId = parse(projectIdSchema, String(projectId));
    const user = await UserModel.findById(actorId);
    if (!user || user.status !== "ACTIVE") {
      throw httpError(401, "Authentication required.");
    }
    const workspace = await WorkspaceModel.findOne({
      _id: workspaceObjectId,
      archivedAt: null,
    });
    if (!workspace) throw httpError(404, "Workspace not found.");
    const workspaceMembership = await WorkspaceMemberModel.findOne({
      workspace: workspaceObjectId,
      user: String(actorId),
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (!workspaceMembership) throw httpError(404, "Workspace not found.");

    const project = await ProjectModel.findOne({
      _id: projectObjectId,
      workspace: workspace._id,
      initializing: { $ne: true },
      status: { $ne: PROJECT_STATUSES.ARCHIVED },
    });
    if (!project) throw httpError(404, "Project not found.");
    const projectMembership = await ProjectMemberModel.findOne({
      project: project._id,
      workspace: workspace._id,
      user: String(actorId),
      status: PROJECT_MEMBER_STATUSES.ACTIVE,
    });
    const context = {
      actorId: String(actorId),
      user,
      workspace,
      workspaceMembership,
      project,
      projectMembership,
    };
    if (!canViewProjectTasks(context)) {
      throw httpError(404, "Project not found.");
    }
    return context;
  }

  function requireTaskManager(context) {
    if (!canManageProjectTasks(context)) {
      throw httpError(403, "Insufficient project permissions.");
    }
  }

  async function serializeWithUsers(task) {
    const userIds = [task.assignedTo, task.createdBy].filter(Boolean);
    const users =
      userIds.length === 0
        ? []
        : await UserModel.find({ _id: { $in: userIds } });
    const userById = new Map(users.map((user) => [String(user._id), user]));
    return serializeTask(task, {
      assignedTo: task.assignedTo
        ? userById.get(String(task.assignedTo)) ?? task.assignedTo
        : null,
      createdBy:
        userById.get(String(task.createdBy)) ?? task.createdBy,
    });
  }

  async function loadTask(context, taskId) {
    const id = parse(taskIdSchema, String(taskId));
    const task = await TaskModel.findOne({
      _id: id,
      workspace: context.workspace._id,
      project: context.project._id,
      deletedAt: null,
    });
    if (!task) throw httpError(404, "Task not found.");
    return task;
  }

  async function validateAssignee(context, assignedTo) {
    if (assignedTo === null) return null;
    const user = await UserModel.findOne({
      _id: assignedTo,
      status: "ACTIVE",
    });
    const workspaceMembership = await WorkspaceMemberModel.findOne({
      workspace: context.workspace._id,
      user: assignedTo,
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    const projectMembership = await ProjectMemberModel.findOne({
      project: context.project._id,
      workspace: context.workspace._id,
      user: assignedTo,
      status: PROJECT_MEMBER_STATUSES.ACTIVE,
    });
    if (!user || !workspaceMembership || !projectMembership) {
      throw httpError(
        404,
        "Assignee must be an active member of this project.",
      );
    }
    return user;
  }

  async function createTask(actorId, workspaceId, projectId, input) {
    const data = parse(createTaskSchema, input);
    const context = await loadProjectContext(
      actorId,
      workspaceId,
      projectId,
    );
    requireTaskManager(context);
    const task = await TaskModel.create({
      title: data.title,
      description: data.description ?? "",
      workspace: context.workspace._id,
      project: context.project._id,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: null,
      createdBy: context.user._id,
      startDate: data.startDate ?? null,
      dueDate: data.dueDate ?? null,
      completedAt: null,
      deletedAt: null,
    });
    await activityRecorder({
      workspaceId: String(context.workspace._id),
      actorId: context.actorId,
      action: ACTIVITY_ACTIONS.TASK_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      entityId: String(task._id),
      projectId: String(context.project._id),
      taskId: String(task._id),
    });
    return { task: await serializeWithUsers(task) };
  }

  async function listTasks(actorId, workspaceId, projectId, rawQuery = {}) {
    const query = parse(listTasksSchema, rawQuery);
    const context = await loadProjectContext(
      actorId,
      workspaceId,
      projectId,
    );
    const filter = {
      workspace: context.workspace._id,
      project: context.project._id,
      deletedAt: null,
    };
    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;
    if (query.assignedTo) filter.assignedTo = query.assignedTo;
    if (query.createdBy) filter.createdBy = query.createdBy;
    if (query.dueDateFrom || query.dueDateTo) {
      filter.dueDate = {};
      if (query.dueDateFrom) filter.dueDate.$gte = query.dueDateFrom;
      if (query.dueDateTo) filter.dueDate.$lte = query.dueDateTo;
    }
    if (query.search) {
      const pattern = { $regex: escapeRegex(query.search), $options: "i" };
      filter.$or = [{ title: pattern }, { description: pattern }];
    }

    const skip = (query.page - 1) * query.limit;
    const [tasks, total] = await Promise.all([
      TaskModel.find(filter)
        .sort(taskSort(query.sortBy, query.sortOrder))
        .skip(skip)
        .limit(query.limit),
      TaskModel.countDocuments(filter),
    ]);
    return {
      tasks: await Promise.all(tasks.map((task) => serializeWithUsers(task))),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async function getTask(actorId, workspaceId, projectId, taskId) {
    const context = await loadProjectContext(
      actorId,
      workspaceId,
      projectId,
    );
    const task = await loadTask(context, taskId);
    return { task: await serializeWithUsers(task) };
  }

  async function updateTask(
    actorId,
    workspaceId,
    projectId,
    taskId,
    input,
  ) {
    const data = parse(updateTaskSchema, input);
    const context = await loadProjectContext(
      actorId,
      workspaceId,
      projectId,
    );
    requireTaskManager(context);
    const task = await loadTask(context, taskId);
    const startDate = Object.hasOwn(data, "startDate")
      ? data.startDate
      : task.startDate;
    const dueDate = Object.hasOwn(data, "dueDate")
      ? data.dueDate
      : task.dueDate;
    if (startDate && dueDate && dueDate < startDate) {
      throw httpError(400, "dueDate must not precede startDate.");
    }
    const changedFields = Object.keys(data).filter((field) => {
      const before = task[field];
      const after = data[field];
      if (before instanceof Date || after instanceof Date) {
        return (
          before == null ||
          after == null ||
          new Date(before).getTime() !== new Date(after).getTime()
        );
      }
      return String(before ?? "") !== String(after ?? "");
    });
    const metadata = { changedFields };
    if (changedFields.includes("priority")) {
      metadata.oldPriority = task.priority;
      metadata.newPriority = data.priority;
    }
    if (changedFields.includes("dueDate")) {
      metadata.oldDueDate = task.dueDate;
      metadata.newDueDate = data.dueDate;
    }
    const updated = await TaskModel.findOneAndUpdate(
      {
        _id: task._id,
        workspace: context.workspace._id,
        project: context.project._id,
        deletedAt: null,
      },
      { $set: data },
      { new: true, runValidators: true },
    );
    if (!updated) throw httpError(404, "Task not found.");
    if (changedFields.length > 0) {
      await activityRecorder({
        workspaceId: String(context.workspace._id),
        actorId: context.actorId,
        action: ACTIVITY_ACTIONS.TASK_UPDATED,
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: String(task._id),
        projectId: String(context.project._id),
        taskId: String(task._id),
        metadata,
      });
    }
    return { task: await serializeWithUsers(updated) };
  }

  async function updateTaskStatus(
    actorId,
    workspaceId,
    projectId,
    taskId,
    input,
  ) {
    const data = parse(updateTaskStatusSchema, input);
    const context = await loadProjectContext(
      actorId,
      workspaceId,
      projectId,
    );
    const task = await loadTask(context, taskId);
    if (!canUpdateTaskStatus(context, task)) {
      throw httpError(403, "Insufficient task permissions.");
    }
    const oldStatus = task.status;
    const statusFilter = {
      _id: task._id,
      workspace: context.workspace._id,
      project: context.project._id,
      deletedAt: null,
    };
    if (!canManageProjectTasks(context)) {
      statusFilter.assignedTo = context.actorId;
    }
    const completedAt =
      data.status !== TASK_STATUSES.COMPLETED
        ? null
        : task.status === TASK_STATUSES.COMPLETED
          ? task.completedAt ?? now()
          : now();
    const updated = await TaskModel.findOneAndUpdate(
      statusFilter,
      {
        $set: {
          status: data.status,
          completedAt,
        },
      },
      { new: true, runValidators: true },
    );
    if (!updated) throw httpError(404, "Task not found.");
    if (oldStatus !== data.status) {
      await activityRecorder({
        workspaceId: String(context.workspace._id),
        actorId: context.actorId,
        action: ACTIVITY_ACTIONS.TASK_STATUS_CHANGED,
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: String(task._id),
        projectId: String(context.project._id),
        taskId: String(task._id),
        metadata: { oldStatus, newStatus: data.status },
      });
    }
    return { task: await serializeWithUsers(updated) };
  }

  async function updateTaskAssignee(
    actorId,
    workspaceId,
    projectId,
    taskId,
    input,
  ) {
    const data = parse(updateTaskAssigneeSchema, input);
    const context = await loadProjectContext(
      actorId,
      workspaceId,
      projectId,
    );
    requireTaskManager(context);
    const task = await loadTask(context, taskId);
    await validateAssignee(context, data.assignedTo);
    const oldAssigneeId = task.assignedTo ? String(task.assignedTo) : null;
    const updated = await TaskModel.findOneAndUpdate(
      {
        _id: task._id,
        workspace: context.workspace._id,
        project: context.project._id,
        deletedAt: null,
      },
      { $set: { assignedTo: data.assignedTo } },
      { new: true, runValidators: true },
    );
    if (!updated) throw httpError(404, "Task not found.");
    if (String(oldAssigneeId ?? "") !== String(data.assignedTo ?? "")) {
      await activityRecorder({
        workspaceId: String(context.workspace._id),
        actorId: context.actorId,
        action: oldAssigneeId
          ? ACTIVITY_ACTIONS.TASK_REASSIGNED
          : ACTIVITY_ACTIONS.TASK_ASSIGNED,
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: String(task._id),
        projectId: String(context.project._id),
        taskId: String(task._id),
        metadata: {
          oldAssigneeId,
          newAssigneeId: data.assignedTo,
        },
      });
    }
    return { task: await serializeWithUsers(updated) };
  }

  async function deleteTask(actorId, workspaceId, projectId, taskId) {
    const context = await loadProjectContext(
      actorId,
      workspaceId,
      projectId,
    );
    requireTaskManager(context);
    const task = await loadTask(context, taskId);
    const deleted = await TaskModel.findOneAndUpdate(
      {
        _id: task._id,
        workspace: context.workspace._id,
        project: context.project._id,
        deletedAt: null,
      },
      { $set: { deletedAt: now() } },
      { new: true },
    );
    if (!deleted) throw httpError(404, "Task not found.");
    await activityRecorder({
      workspaceId: String(context.workspace._id),
      actorId: context.actorId,
      action: ACTIVITY_ACTIONS.TASK_DELETED,
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      entityId: String(task._id),
      projectId: String(context.project._id),
      taskId: String(task._id),
    });
    return { success: true };
  }

  return Object.freeze({
    createTask,
    listTasks,
    getTask,
    updateTask,
    updateTaskStatus,
    updateTaskAssignee,
    deleteTask,
  });
}

const taskService = createTaskService();
export const {
  createTask,
  listTasks,
  getTask,
  updateTask,
  updateTaskStatus,
  updateTaskAssignee,
  deleteTask,
} = taskService;
