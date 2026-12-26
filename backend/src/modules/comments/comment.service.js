import mongoose from "mongoose";
import Comment from "../../models/Comment.js";
import Project from "../../models/Project.js";
import ProjectMember from "../../models/ProjectMember.js";
import Task from "../../models/Task.js";
import User from "../../models/User.js";
import Workspace from "../../models/Workspace.js";
import WorkspaceMember from "../../models/WorkspaceMember.js";
import { recordActivity } from "../activities/activity.service.js";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
} from "../activities/activity.constants.js";
import { MEMBERSHIP_STATUSES } from "../workspaces/workspace.constants.js";
import { workspaceIdSchema } from "../workspaces/workspace.validation.js";
import {
  PROJECT_MEMBER_STATUSES,
  PROJECT_STATUSES,
} from "../projects/project.constants.js";
import { projectIdSchema } from "../projects/project.validation.js";
import {
  canManageProject,
  canViewProject,
} from "../projects/project.permissions.js";
import { taskIdSchema } from "../tasks/task.validation.js";
import {
  commentIdSchema,
  createCommentSchema,
  listCommentsSchema,
  updateCommentSchema,
} from "./comment.validation.js";
import { serializeComment } from "./comment.serializer.js";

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

function sameId(left, right) {
  return String(left?._id ?? left) === String(right?._id ?? right);
}

function withPopulate(query, path, select) {
  return typeof query?.populate === "function"
    ? query.populate(path, select)
    : query;
}

export function createCommentService({
  CommentModel = Comment,
  UserModel = User,
  WorkspaceModel = Workspace,
  WorkspaceMemberModel = WorkspaceMember,
  ProjectModel = Project,
  ProjectMemberModel = ProjectMember,
  TaskModel = Task,
  activityRecorder = recordActivity,
  now = () => new Date(),
} = {}) {
  async function loadContext(actorId, workspaceId, projectId) {
    if (!actorId || !mongoose.isValidObjectId(actorId)) {
      throw httpError(401, "Authentication required.");
    }
    const workspaceObjectId = parse(workspaceIdSchema, String(workspaceId));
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
    });
    if (!project) throw httpError(404, "Project not found.");
    const projectMembership = await ProjectMemberModel.findOne({
      project: project._id,
      workspace: workspace._id,
      user: String(actorId),
      status: PROJECT_MEMBER_STATUSES.ACTIVE,
    });
    if (
      !canViewProject(
        workspaceMembership.role,
        projectMembership,
        project,
        String(actorId),
      )
    ) {
      throw httpError(404, "Project not found.");
    }
    return {
      actorId: String(actorId),
      user,
      workspace,
      workspaceMembership,
      project,
      projectMembership,
    };
  }

  function requireWritableProject(context) {
    if (context.project.status === PROJECT_STATUSES.ARCHIVED) {
      throw httpError(409, "Archived projects cannot be modified.");
    }
  }

  async function loadTask(context, taskId) {
    const taskObjectId = parse(taskIdSchema, String(taskId));
    const task = await TaskModel.findOne({
      _id: taskObjectId,
      workspace: context.workspace._id,
      project: context.project._id,
      deletedAt: null,
    });
    if (!task) throw httpError(404, "Task not found.");
    return task;
  }

  async function loadComment(context, task, commentId) {
    const id = parse(commentIdSchema, String(commentId));
    const comment = await CommentModel.findOne({
      _id: id,
      workspace: context.workspace._id,
      project: context.project._id,
      task: task._id,
      deletedAt: null,
    });
    if (!comment) throw httpError(404, "Comment not found.");
    return comment;
  }

  function canModerate(context) {
    return canManageProject(
      context.workspaceMembership.role,
      context.projectMembership,
      context.project,
      context.actorId,
    );
  }

  function requireCommentManager(context, comment) {
    if (!sameId(comment.author, context.actorId) && !canModerate(context)) {
      throw httpError(403, "Insufficient comment permissions.");
    }
  }

  async function serializeWithAuthor(comment) {
    const author =
      comment.author &&
      typeof comment.author === "object" &&
      comment.author.name
        ? comment.author
        : await UserModel.findById(comment.author);
    return serializeComment(comment, author);
  }

  async function listComments(
    actorId,
    workspaceId,
    projectId,
    taskId,
    rawQuery = {},
  ) {
    const query = parse(listCommentsSchema, rawQuery);
    const context = await loadContext(actorId, workspaceId, projectId);
    const task = await loadTask(context, taskId);
    const filter = {
      workspace: context.workspace._id,
      project: context.project._id,
      task: task._id,
      deletedAt: null,
    };
    const skip = (query.page - 1) * query.limit;
    const [comments, total] = await Promise.all([
      withPopulate(CommentModel.find(filter), "author", "name email status")
        .sort({
          createdAt: query.sortOrder === "asc" ? 1 : -1,
          _id: query.sortOrder === "asc" ? 1 : -1,
        })
        .skip(skip)
        .limit(query.limit),
      CommentModel.countDocuments(filter),
    ]);
    return {
      comments: await Promise.all(
        comments.map((comment) => serializeWithAuthor(comment)),
      ),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async function createComment(actorId, workspaceId, projectId, taskId, input) {
    const data = parse(createCommentSchema, input);
    const context = await loadContext(actorId, workspaceId, projectId);
    requireWritableProject(context);
    const task = await loadTask(context, taskId);
    const [comment] = await CommentModel.create([
      {
        workspace: context.workspace._id,
        project: context.project._id,
        task: task._id,
        author: context.user._id,
        content: data.content,
        editedAt: null,
        deletedAt: null,
      },
    ]);
    await activityRecorder({
      workspaceId: String(context.workspace._id),
      actorId: context.actorId,
      action: ACTIVITY_ACTIONS.COMMENT_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.COMMENT,
      entityId: String(comment._id),
      projectId: String(context.project._id),
      taskId: String(task._id),
    });
    return { comment: await serializeWithAuthor(comment) };
  }

  async function updateComment(
    actorId,
    workspaceId,
    projectId,
    taskId,
    commentId,
    input,
  ) {
    const data = parse(updateCommentSchema, input);
    const context = await loadContext(actorId, workspaceId, projectId);
    requireWritableProject(context);
    const task = await loadTask(context, taskId);
    const comment = await loadComment(context, task, commentId);
    requireCommentManager(context, comment);
    const updated = await CommentModel.findOneAndUpdate(
      {
        _id: comment._id,
        workspace: context.workspace._id,
        project: context.project._id,
        task: task._id,
        deletedAt: null,
      },
      { $set: { content: data.content, editedAt: now() } },
      { new: true, runValidators: true },
    );
    if (!updated) throw httpError(404, "Comment not found.");
    await activityRecorder({
      workspaceId: String(context.workspace._id),
      actorId: context.actorId,
      action: ACTIVITY_ACTIONS.COMMENT_UPDATED,
      entityType: ACTIVITY_ENTITY_TYPES.COMMENT,
      entityId: String(updated._id),
      projectId: String(context.project._id),
      taskId: String(task._id),
    });
    return { comment: await serializeWithAuthor(updated) };
  }

  async function deleteComment(
    actorId,
    workspaceId,
    projectId,
    taskId,
    commentId,
  ) {
    const context = await loadContext(actorId, workspaceId, projectId);
    requireWritableProject(context);
    const task = await loadTask(context, taskId);
    const comment = await loadComment(context, task, commentId);
    requireCommentManager(context, comment);
    const deleted = await CommentModel.findOneAndUpdate(
      {
        _id: comment._id,
        workspace: context.workspace._id,
        project: context.project._id,
        task: task._id,
        deletedAt: null,
      },
      { $set: { deletedAt: now() } },
      { new: true },
    );
    if (!deleted) throw httpError(404, "Comment not found.");
    await activityRecorder({
      workspaceId: String(context.workspace._id),
      actorId: context.actorId,
      action: ACTIVITY_ACTIONS.COMMENT_DELETED,
      entityType: ACTIVITY_ENTITY_TYPES.COMMENT,
      entityId: String(comment._id),
      projectId: String(context.project._id),
      taskId: String(task._id),
    });
    return { success: true };
  }

  return Object.freeze({
    listComments,
    createComment,
    updateComment,
    deleteComment,
  });
}

const commentService = createCommentService();
export const {
  listComments,
  createComment,
  updateComment,
  deleteComment,
} = commentService;
