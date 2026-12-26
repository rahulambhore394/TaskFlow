import mongoose from "mongoose";
import Activity from "../../models/Activity.js";
import Project from "../../models/Project.js";
import ProjectMember from "../../models/ProjectMember.js";
import Task from "../../models/Task.js";
import User from "../../models/User.js";
import Workspace from "../../models/Workspace.js";
import WorkspaceMember from "../../models/WorkspaceMember.js";
import { MEMBERSHIP_STATUSES } from "../workspaces/workspace.constants.js";
import { workspaceIdSchema } from "../workspaces/workspace.validation.js";
import { PROJECT_MEMBER_STATUSES } from "../projects/project.constants.js";
import { projectIdSchema } from "../projects/project.validation.js";
import { canViewProject } from "../projects/project.permissions.js";
import { taskIdSchema } from "../tasks/task.validation.js";
import {
  listActivitiesSchema,
  recordActivitySchema,
} from "./activity.validation.js";
import { serializeActivity } from "./activity.serializer.js";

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

function id(value) {
  if (value === undefined || value === null) return null;
  return String(value?._id ?? value?.id ?? value);
}

function withPopulate(query, path, select) {
  return typeof query?.populate === "function"
    ? query.populate(path, select)
    : query;
}

function activitySort(sortOrder) {
  const direction = sortOrder === "asc" ? 1 : -1;
  return { createdAt: direction, _id: direction };
}

export function createActivityService({
  ActivityModel = Activity,
  UserModel = User,
  WorkspaceModel = Workspace,
  WorkspaceMemberModel = WorkspaceMember,
  ProjectModel = Project,
  ProjectMemberModel = ProjectMember,
  TaskModel = Task,
  logger = console,
} = {}) {
  async function recordActivity(input, session) {
  const validation = recordActivitySchema.safeParse(input);
  if (!validation.success) {
    logger.error("Activity history event validation failed:", {
      issueCount: validation.error.issues.length,
    });
    throw httpError(
      503,
      "The change could not be recorded in activity history.",
    );
  }
  const event = validation.data;
    const document = {
      workspace: event.workspaceId,
      actor: event.actorId ?? null,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      project: event.projectId ?? null,
      task: event.taskId ?? null,
      metadata: event.metadata,
    };
    try {
      const [created] = await ActivityModel.create(
        [document],
        session ? { session } : undefined,
      );
      return created;
    } catch (error) {
      logger.error("Activity history persistence failed:", {
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      const failure = httpError(
        503,
        "The change could not be recorded in activity history.",
      );
      failure.cause = error;
      throw failure;
    }
  }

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
    if (!workspace) throw httpError(404, "Workspace not found.");
    const workspaceMembership = await WorkspaceMemberModel.findOne({
      workspace: workspaceObjectId,
      user: String(actorId),
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (!workspaceMembership) throw httpError(404, "Workspace not found.");
    return {
      actorId: String(actorId),
      workspace,
      workspaceMembership,
    };
  }

  async function loadProjectContext(context, projectId) {
    const projectObjectId = parse(projectIdSchema, String(projectId));
    const project = await ProjectModel.findOne({
      _id: projectObjectId,
      workspace: context.workspace._id,
      initializing: { $ne: true },
    });
    if (!project) throw httpError(404, "Project not found.");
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
    return { ...context, project, projectMembership };
  }

  async function listActivities({
    actorId,
    workspaceId,
    projectId,
    taskId: requestedTaskId,
    rawQuery = {},
  }) {
    const query = parse(listActivitiesSchema, rawQuery);
    const context = await loadWorkspaceContext(actorId, workspaceId);
    const filter = { workspace: context.workspace._id };

    if (projectId !== undefined) {
      const projectContext = await loadProjectContext(context, projectId);
      filter.project = projectContext.project._id;
      if (requestedTaskId !== undefined) {
        const requestedTaskObjectId = parse(
          taskIdSchema,
          String(requestedTaskId),
        );
        const task = await TaskModel.findOne({
          _id: requestedTaskObjectId,
          workspace: context.workspace._id,
          project: projectContext.project._id,
          deletedAt: null,
        });
        if (!task) throw httpError(404, "Task not found.");
        filter.task = task._id;
      }
    } else if (requestedTaskId !== undefined) {
      throw httpError(400, "A project ID is required for task activity.");
    } else {
      const [projects, memberships] = await Promise.all([
        ProjectModel.find({
          workspace: context.workspace._id,
          initializing: { $ne: true },
        }),
        ProjectMemberModel.find({
          workspace: context.workspace._id,
          user: context.actorId,
          status: PROJECT_MEMBER_STATUSES.ACTIVE,
        }),
      ]);
      const membershipByProject = new Map(
        memberships.map((membership) => [
          id(membership.project),
          membership,
        ]),
      );
      const visibleProjectIds = projects
        .filter((project) =>
          canViewProject(
            context.workspaceMembership.role,
            membershipByProject.get(id(project._id)),
            project,
            context.actorId,
          ),
        )
        .map((project) => project._id);
      filter.$or = [
        { project: null },
        ...(visibleProjectIds.length > 0
          ? [{ project: { $in: visibleProjectIds } }]
          : []),
      ];
    }

    if (query.action) filter.action = query.action;
    if (query.entityType) filter.entityType = query.entityType;
    if (query.actor) filter.actor = query.actor;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = query.from;
      if (query.to) filter.createdAt.$lte = query.to;
    }

    const skip = (query.page - 1) * query.limit;
    const [activities, total] = await Promise.all([
      withPopulate(ActivityModel.find(filter), "actor", "name email status")
        .sort(activitySort(query.sortOrder))
        .skip(skip)
        .limit(query.limit),
      ActivityModel.countDocuments(filter),
    ]);
    return {
      activities: activities.map((activity) =>
        serializeActivity(activity, activity.actor),
      ),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  return Object.freeze({ recordActivity, listActivities });
}

const activityService = createActivityService();
export const { recordActivity, listActivities } = activityService;
