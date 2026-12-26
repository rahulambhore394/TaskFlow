import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import User from "../../models/User.js";
import Workspace from "../../models/Workspace.js";
import WorkspaceMember from "../../models/WorkspaceMember.js";
import Project from "../../models/Project.js";
import ProjectMember from "../../models/ProjectMember.js";
import {
  MEMBERSHIP_STATUSES,
  WORKSPACE_ROLES,
} from "../workspaces/workspace.constants.js";
import { workspaceIdSchema } from "../workspaces/workspace.validation.js";
import { runWorkspaceTransaction } from "../workspaces/workspace.transaction.js";
import {
  PROJECT_MEMBER_ROLES,
  PROJECT_MEMBER_STATUSES,
  PROJECT_STATUSES,
} from "./project.constants.js";
import {
  canArchiveProject,
  canCreateProject,
  canManageProject,
  canManageProjectMembers,
  canViewProject,
} from "./project.permissions.js";
import {
  addProjectMemberSchema,
  createProjectSchema,
  listProjectsSchema,
  projectIdSchema,
  projectMemberIdSchema,
  updateProjectMemberRoleSchema,
  updateProjectSchema,
} from "./project.validation.js";
import {
  serializeProject,
  serializeProjectMember,
} from "./project.serializer.js";
import { recordActivity } from "../activities/activity.service.js";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
} from "../activities/activity.constants.js";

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

function withSession(query, session) {
  return session && query && typeof query.session === "function"
    ? query.session(session)
    : query;
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

function duplicateProjectMember() {
  return httpError(409, "Project membership already exists.");
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function projectSort(sortBy, sortOrder) {
  return {
    [sortBy]: sortOrder === "asc" ? 1 : -1,
    _id: 1,
  };
}

function dateRangeIsValid(startDate, dueDate) {
  return !startDate || !dueDate || new Date(dueDate) >= new Date(startDate);
}

export function createProjectService({
  UserModel = User,
  WorkspaceModel = Workspace,
  WorkspaceMemberModel = WorkspaceMember,
  ProjectModel = Project,
  ProjectMemberModel = ProjectMember,
  mongooseInstance = mongoose,
  activityRecorder = recordActivity,
  logger = console,
  now = () => new Date(),
} = {}) {
  async function loadWorkspaceContext(actorId, workspaceId, session) {
    if (!actorId || !mongoose.isValidObjectId(actorId)) {
      throw httpError(401, "Authentication required.");
    }
    const id = parse(workspaceIdSchema, String(workspaceId));
    const user = await withSession(UserModel.findById(actorId), session);
    if (!user || user.status !== "ACTIVE") {
      throw httpError(401, "Authentication required.");
    }
    const workspace = await withSession(
      WorkspaceModel.findOne({ _id: id, archivedAt: null }),
      session,
    );
    if (!workspace) throw httpError(404, "Workspace not found.");
    const workspaceMembership = await withSession(
      WorkspaceMemberModel.findOne({
        workspace: id,
        user: String(actorId),
        status: MEMBERSHIP_STATUSES.ACTIVE,
      }),
      session,
    );
    if (!workspaceMembership) throw httpError(404, "Workspace not found.");
    return { actorId: String(actorId), user, workspace, workspaceMembership };
  }

  async function loadProjectContext(
    actorId,
    workspaceId,
    projectId,
    session,
  ) {
    const context = await loadWorkspaceContext(actorId, workspaceId, session);
    const id = parse(projectIdSchema, String(projectId));
    const project = await withSession(
      ProjectModel.findOne({
        _id: id,
        workspace: context.workspace._id,
        initializing: { $ne: true },
      }),
      session,
    );
    if (!project) throw httpError(404, "Project not found.");
    const projectMembership = await withSession(
      ProjectMemberModel.findOne({
        project: project._id,
        workspace: context.workspace._id,
        user: context.actorId,
        status: PROJECT_MEMBER_STATUSES.ACTIVE,
      }),
      session,
    );
    return { ...context, project, projectMembership };
  }

  function requireProjectView(context) {
    if (
      !canViewProject(
        context.workspaceMembership.role,
        context.projectMembership,
        context.project,
        context.actorId,
      )
    ) {
      throw httpError(404, "Project not found.");
    }
  }

  function requireProjectNotArchived(context) {
    if (context.project.status === PROJECT_STATUSES.ARCHIVED) {
      throw httpError(409, "Archived projects cannot be modified.");
    }
  }

  function requireProjectManager(context) {
    requireProjectView(context);
    if (
      !canManageProject(
        context.workspaceMembership.role,
        context.projectMembership,
        context.project,
        context.actorId,
      )
    ) {
      throw httpError(403, "Insufficient project permissions.");
    }
    requireProjectNotArchived(context);
  }

  function requireProjectMemberManager(context) {
    requireProjectView(context);
    if (
      !canManageProjectMembers(
        context.workspaceMembership.role,
        context.projectMembership,
        context.project,
        context.actorId,
      )
    ) {
      throw httpError(403, "Insufficient project permissions.");
    }
    requireProjectNotArchived(context);
  }

  async function serializeProjectWithUsers(project) {
    const ids = [project.owner, project.createdBy].filter(Boolean);
    const users = await UserModel.find({ _id: { $in: ids } });
    const userById = new Map(users.map((user) => [String(user._id), user]));
    return serializeProject(project, {
      owner: userById.get(String(project.owner)) ?? project.owner,
      createdBy: userById.get(String(project.createdBy)) ?? project.createdBy,
    });
  }

  async function withSerializedProjectMembershipMutation(project, operation) {
    const lockToken = randomUUID();
    const acquireLock = async (session) => {
      const result = await ProjectModel.updateOne(
        {
          _id: project._id,
          workspace: project.workspace,
          initializing: { $ne: true },
          status: { $ne: PROJECT_STATUSES.ARCHIVED },
          membershipMutationLock: null,
        },
        { $set: { membershipMutationLock: lockToken } },
        { timestamps: false, ...(session ? { session } : {}) },
      );
      if (!result.matchedCount) {
        throw httpError(
          409,
          "Project membership is being updated. Try again.",
        );
      }
    };
    const releaseLock = async (session) => {
      let result;
      try {
        result = await ProjectModel.updateOne(
          {
            _id: project._id,
            workspace: project.workspace,
            membershipMutationLock: lockToken,
          },
          { $set: { membershipMutationLock: null } },
          { timestamps: false, ...(session ? { session } : {}) },
        );
      } catch (error) {
        logger.error("Project membership lock release failed:", {
          projectId: String(project._id),
          errorType: error instanceof Error ? error.name : "UnknownError",
          errorCode:
            Number.isSafeInteger(error?.code) ||
            typeof error?.code === "string"
              ? error.code
              : undefined,
        });
        const failure = httpError(
          503,
          "Project membership update could not be finalized.",
        );
        failure.cause = error;
        throw failure;
      }
      if (!result.matchedCount) {
        logger.error("Project membership lock release failed:", {
          projectId: String(project._id),
          reason: "Lock owner token did not match.",
        });
        throw httpError(
          503,
          "Project membership update could not be finalized.",
        );
      }
    };
    const runWithLock = async (session) => {
      await acquireLock(session);
      try {
        return await operation(session, lockToken);
      } finally {
        await releaseLock(session);
      }
    };

    return runWorkspaceTransaction({
      mongooseInstance,
      operation: runWithLock,
      fallback: () => runWithLock(undefined),
      logger,
    });
  }

  async function createProject(actorId, workspaceId, input) {
    const data = parse(createProjectSchema, input);
    const context = await loadWorkspaceContext(actorId, workspaceId);
    if (!canCreateProject(context.workspaceMembership.role)) {
      throw httpError(403, "Insufficient workspace permissions.");
    }
    const projectValues = {
      name: data.name,
      description: data.description ?? "",
      workspace: context.workspace._id,
      owner: context.user._id,
      createdBy: context.user._id,
      status: PROJECT_STATUSES.PLANNING,
      startDate: data.startDate ?? null,
      dueDate: data.dueDate ?? null,
    };
    const memberValues = {
      workspace: context.workspace._id,
      user: context.user._id,
      role: PROJECT_MEMBER_ROLES.ADMIN,
      status: PROJECT_MEMBER_STATUSES.ACTIVE,
      addedBy: context.user._id,
      joinedAt: now(),
    };
    const response = (project, member) => ({
      project: serializeProject(project, {
        owner: context.user,
        createdBy: context.user,
      }),
      membership: serializeProjectMember(member, context.user),
    });
    const createInTransaction = async (session) => {
      const [project] = await ProjectModel.create(
        [{ ...projectValues, initializing: false }],
        { session },
      );
      const [member] = await ProjectMemberModel.create(
        [{ ...memberValues, project: project._id }],
        { session },
      );
      await activityRecorder(
        {
          workspaceId: String(context.workspace._id),
          actorId: context.actorId,
          action: ACTIVITY_ACTIONS.PROJECT_CREATED,
          entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
          entityId: String(project._id),
          projectId: String(project._id),
        },
        session,
      );
      return response(project, member);
    };
    const createWithCompensation = async () => {
      const project = await ProjectModel.create({
        ...projectValues,
        initializing: true,
      });
      try {
        const member = await ProjectMemberModel.create({
          ...memberValues,
          project: project._id,
        });
        const activated = await ProjectModel.updateOne(
          {
            _id: project._id,
            workspace: context.workspace._id,
            initializing: true,
          },
          { $set: { initializing: false } },
          { timestamps: false },
        );
        if (!activated.matchedCount) {
          throw new Error("Project could not be activated.");
        }
        await activityRecorder({
          workspaceId: String(context.workspace._id),
          actorId: context.actorId,
          action: ACTIVITY_ACTIONS.PROJECT_CREATED,
          entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
          entityId: String(project._id),
          projectId: String(project._id),
        });
        return response(project, member);
      } catch (error) {
        try {
          await ProjectMemberModel.deleteMany({
            project: project._id,
            workspace: context.workspace._id,
          });
          await ProjectModel.deleteOne({
            _id: project._id,
            workspace: context.workspace._id,
          });
        } catch (cleanupError) {
          logger.error(
            "Project creation compensation failed:",
            {
              projectId: String(project._id),
              creationError:
                error instanceof Error ? error.name : "UnknownError",
              cleanupError:
                cleanupError instanceof Error
                  ? cleanupError.name
                  : "UnknownError",
              cleanupErrorCode:
                Number.isSafeInteger(cleanupError?.code) ||
                typeof cleanupError?.code === "string"
                  ? cleanupError.code
                  : undefined,
            },
          );
          const failure = httpError(
            503,
            "Project creation could not be completed cleanly.",
          );
          failure.cause = new AggregateError(
            [error, cleanupError],
            "Project creation compensation failed.",
          );
          throw failure;
        }
        throw error;
      }
    };

    return runWorkspaceTransaction({
      mongooseInstance,
      operation: createInTransaction,
      fallback: createWithCompensation,
      logger,
    });
  }

  async function listProjects(actorId, workspaceId, rawQuery = {}) {
    const context = await loadWorkspaceContext(actorId, workspaceId);
    const query = parse(listProjectsSchema, rawQuery);
    const filter = {
      workspace: context.workspace._id,
      initializing: { $ne: true },
      status:
        query.status ??
        { $ne: PROJECT_STATUSES.ARCHIVED },
    };
    if (
      query.status === PROJECT_STATUSES.ARCHIVED &&
      context.workspaceMembership.role !== WORKSPACE_ROLES.ADMIN
    ) {
      const [ownedProjects, adminMemberships] = await Promise.all([
        ProjectModel.find({
          workspace: context.workspace._id,
          owner: context.actorId,
          status: PROJECT_STATUSES.ARCHIVED,
          initializing: { $ne: true },
        }),
        ProjectMemberModel.find({
          workspace: context.workspace._id,
          user: context.actorId,
          role: PROJECT_MEMBER_ROLES.ADMIN,
          status: PROJECT_MEMBER_STATUSES.ACTIVE,
        }),
      ]);
      const membershipByProject = new Map(
        adminMemberships.map((membership) => [
          String(membership.project),
          membership,
        ]),
      );
      const adminProjectIds = [...membershipByProject.keys()];
      const adminProjects =
        adminProjectIds.length === 0
          ? []
          : await ProjectModel.find({
              _id: { $in: adminProjectIds },
              workspace: context.workspace._id,
              status: PROJECT_STATUSES.ARCHIVED,
              initializing: { $ne: true },
            });
      const visibleProjectIds = new Set(
        [...ownedProjects, ...adminProjects]
          .filter((project) =>
            canViewProject(
              context.workspaceMembership.role,
              membershipByProject.get(String(project._id)),
              project,
              context.actorId,
            ),
          )
          .map((project) => String(project._id)),
      );
      filter._id = { $in: [...visibleProjectIds] };
    }
    if (query.owner) filter.owner = query.owner;
    if (query.search) {
      filter.name = {
        $regex: escapeRegex(query.search),
        $options: "i",
      };
    }
    if (
      context.workspaceMembership.role !== WORKSPACE_ROLES.ADMIN &&
      context.workspaceMembership.role !== WORKSPACE_ROLES.MANAGER &&
      query.status !== PROJECT_STATUSES.ARCHIVED
    ) {
      const memberships = await ProjectMemberModel.find({
        workspace: context.workspace._id,
        user: context.actorId,
        status: PROJECT_MEMBER_STATUSES.ACTIVE,
      });
      const projectIds = memberships.map((membership) => membership.project);
      if (projectIds.length === 0) {
        return {
          projects: [],
          pagination: {
            page: query.page,
            limit: query.limit,
            total: 0,
            totalPages: 0,
          },
        };
      }
      filter._id = { $in: projectIds };
    }

    const skip = (query.page - 1) * query.limit;
    const [projects, total] = await Promise.all([
      ProjectModel.find(filter)
        .sort(projectSort(query.sortBy, query.sortOrder))
        .skip(skip)
        .limit(query.limit),
      ProjectModel.countDocuments(filter),
    ]);
    return {
      projects: await Promise.all(
        projects.map((project) => serializeProjectWithUsers(project)),
      ),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async function getProject(actorId, workspaceId, projectId) {
    const context = await loadProjectContext(actorId, workspaceId, projectId);
    requireProjectView(context);
    return { project: await serializeProjectWithUsers(context.project) };
  }

  async function updateProject(actorId, workspaceId, projectId, input) {
    const data = parse(updateProjectSchema, input);
    const context = await loadProjectContext(actorId, workspaceId, projectId);
    requireProjectManager(context);
    if (
      data.status === PROJECT_STATUSES.ARCHIVED &&
      !canArchiveProject(
        context.workspaceMembership.role,
        context.projectMembership,
        context.project,
        context.actorId,
      )
    ) {
      throw httpError(403, "Insufficient project permissions.");
    }
    const startDate = Object.hasOwn(data, "startDate")
      ? data.startDate
      : context.project.startDate;
    const dueDate = Object.hasOwn(data, "dueDate")
      ? data.dueDate
      : context.project.dueDate;
    if (!dateRangeIsValid(startDate, dueDate)) {
      throw httpError(400, "dueDate must not precede startDate.");
    }
    const changedFields = Object.keys(data).filter((field) => {
      const before = context.project[field];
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
    const updated = await ProjectModel.findOneAndUpdate(
      {
        _id: context.project._id,
        workspace: context.workspace._id,
        initializing: { $ne: true },
        status: { $ne: PROJECT_STATUSES.ARCHIVED },
      },
      { $set: data },
      { new: true, runValidators: true },
    );
    if (!updated) throw httpError(404, "Project not found.");
    if (changedFields.length > 0) {
      const archived = data.status === PROJECT_STATUSES.ARCHIVED;
      await activityRecorder({
        workspaceId: String(context.workspace._id),
        actorId: context.actorId,
        action: archived
          ? ACTIVITY_ACTIONS.PROJECT_ARCHIVED
          : ACTIVITY_ACTIONS.PROJECT_UPDATED,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: String(context.project._id),
        projectId: String(context.project._id),
        ...(archived ? {} : { metadata: { changedFields } }),
      });
    }
    return { project: await serializeProjectWithUsers(updated) };
  }

  async function archiveProject(actorId, workspaceId, projectId) {
    const context = await loadProjectContext(actorId, workspaceId, projectId);
    requireProjectView(context);
    if (context.project.status === PROJECT_STATUSES.ARCHIVED) {
      return { project: await serializeProjectWithUsers(context.project) };
    }
    if (
      !canArchiveProject(
        context.workspaceMembership.role,
        context.projectMembership,
        context.project,
        context.actorId,
      )
    ) {
      throw httpError(403, "Insufficient project permissions.");
    }
    return withSerializedProjectMembershipMutation(
      context.project,
      async (session, lockToken) => {
        const current = await loadProjectContext(
          actorId,
          workspaceId,
          projectId,
          session,
        );
        requireProjectView(current);
        if (current.project.status === PROJECT_STATUSES.ARCHIVED) {
          return {
            project: await serializeProjectWithUsers(current.project),
          };
        }
        if (
          !canArchiveProject(
            current.workspaceMembership.role,
            current.projectMembership,
            current.project,
            current.actorId,
          )
        ) {
          throw httpError(403, "Insufficient project permissions.");
        }
        const archived = await ProjectModel.findOneAndUpdate(
          {
            _id: current.project._id,
            workspace: current.workspace._id,
            initializing: { $ne: true },
            membershipMutationLock: lockToken,
            status: { $ne: PROJECT_STATUSES.ARCHIVED },
          },
          { $set: { status: PROJECT_STATUSES.ARCHIVED } },
          {
            new: true,
            runValidators: true,
            ...(session ? { session } : {}),
          },
        );
        if (!archived) throw httpError(404, "Project not found.");
        await activityRecorder(
          {
            workspaceId: String(current.workspace._id),
            actorId: current.actorId,
            action: ACTIVITY_ACTIONS.PROJECT_ARCHIVED,
            entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
            entityId: String(current.project._id),
            projectId: String(current.project._id),
          },
          session,
        );
        return { project: await serializeProjectWithUsers(archived) };
      },
    );
  }

  async function listProjectMembers(actorId, workspaceId, projectId) {
    const context = await loadProjectContext(actorId, workspaceId, projectId);
    requireProjectView(context);
    const members = await ProjectMemberModel.find({
      project: context.project._id,
      workspace: context.workspace._id,
      status: PROJECT_MEMBER_STATUSES.ACTIVE,
    });
    if (members.length === 0) return { members: [] };
    const workspaceMembers = await WorkspaceMemberModel.find({
      workspace: context.workspace._id,
      user: { $in: members.map((member) => member.user) },
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    const activeUserIds = workspaceMembers.map((member) => member.user);
    if (activeUserIds.length === 0) return { members: [] };
    const users = await UserModel.find({
      _id: { $in: activeUserIds },
      status: "ACTIVE",
    });
    const userById = new Map(users.map((user) => [String(user._id), user]));
    return {
      members: members
        .filter((member) => userById.has(String(member.user)))
        .map((member) =>
          serializeProjectMember(member, userById.get(String(member.user))),
        ),
    };
  }

  async function addProjectMember(actorId, workspaceId, projectId, input) {
    const data = parse(addProjectMemberSchema, input);
    const id = parse(projectIdSchema, String(projectId));
    const initialContext = await loadProjectContext(
      actorId,
      workspaceId,
      id,
    );
    requireProjectMemberManager(initialContext);
    try {
      return await withSerializedProjectMembershipMutation(
        initialContext.project,
        async (session) => {
          const context = await loadProjectContext(
            actorId,
            workspaceId,
            id,
            session,
          );
          requireProjectMemberManager(context);
          const user = await withSession(
            UserModel.findOne({ _id: data.userId, status: "ACTIVE" }),
            session,
          );
          const workspaceMembership = await withSession(
            WorkspaceMemberModel.findOne({
              workspace: context.workspace._id,
              user: data.userId,
              status: MEMBERSHIP_STATUSES.ACTIVE,
            }),
            session,
          );
          if (!user || !workspaceMembership) {
            throw httpError(404, "Active workspace member not found.");
          }
          if (
            String(context.project.owner) === data.userId &&
            data.role !== PROJECT_MEMBER_ROLES.ADMIN
          ) {
            throw httpError(409, "The project owner must remain a PROJECT_ADMIN.");
          }
          const existing = await withSession(
            ProjectMemberModel.findOne({
              project: context.project._id,
              workspace: context.workspace._id,
              user: data.userId,
            }),
            session,
          );
          const values = {
            role: data.role,
            status: PROJECT_MEMBER_STATUSES.ACTIVE,
            addedBy: context.actorId,
            joinedAt: now(),
          };
          if (existing?.status === PROJECT_MEMBER_STATUSES.ACTIVE) {
            throw httpError(409, "User is already an active project member.");
          }
          let member;
          if (existing) {
            member = await ProjectMemberModel.findOneAndUpdate(
              {
                _id: existing._id,
                project: context.project._id,
                workspace: context.workspace._id,
                status: PROJECT_MEMBER_STATUSES.REMOVED,
              },
              { $set: values },
              {
                new: true,
                runValidators: true,
                ...(session ? { session } : {}),
              },
            );
            if (!member) {
              throw httpError(409, "Project membership could not be restored.");
            }
          } else {
            const options = session ? { session } : undefined;
            [member] = await ProjectMemberModel.create(
              [
                {
                  project: context.project._id,
                  workspace: context.workspace._id,
                  user: data.userId,
                  ...values,
                },
              ],
              options,
            );
          }
          await activityRecorder(
            {
              workspaceId: String(context.workspace._id),
              actorId: context.actorId,
              action: ACTIVITY_ACTIONS.PROJECT_MEMBER_ADDED,
              entityType: ACTIVITY_ENTITY_TYPES.MEMBERSHIP,
              entityId: String(member._id),
              projectId: String(context.project._id),
              metadata: { role: member.role },
            },
            session,
          );
          return {
            member: serializeProjectMember(member, user),
          };
        },
      );
    } catch (error) {
      if (isDuplicateKey(error)) throw duplicateProjectMember();
      throw error;
    }
  }

  async function updateProjectMemberRole(
    actorId,
    workspaceId,
    projectId,
    memberId,
    input,
  ) {
    const data = parse(updateProjectMemberRoleSchema, input);
    const id = parse(projectIdSchema, String(projectId));
    const projectMemberId = parse(
      projectMemberIdSchema,
      String(memberId),
    );
    const initialContext = await loadProjectContext(
      actorId,
      workspaceId,
      id,
    );
    requireProjectMemberManager(initialContext);
    return withSerializedProjectMembershipMutation(
      initialContext.project,
      async (session) => {
        const context = await loadProjectContext(
          actorId,
          workspaceId,
          id,
          session,
        );
        requireProjectMemberManager(context);
        const target = await withSession(
          ProjectMemberModel.findOne({
            _id: projectMemberId,
            project: context.project._id,
            workspace: context.workspace._id,
            status: PROJECT_MEMBER_STATUSES.ACTIVE,
          }),
          session,
        );
        if (!target) throw httpError(404, "Project member not found.");
        if (
          String(context.project.owner) === String(target.user) &&
          data.role !== PROJECT_MEMBER_ROLES.ADMIN
        ) {
          throw httpError(409, "The project owner must remain a PROJECT_ADMIN.");
        }
        if (
          target.role === PROJECT_MEMBER_ROLES.ADMIN &&
          data.role !== PROJECT_MEMBER_ROLES.ADMIN
        ) {
          const adminCount = await withSession(
            ProjectMemberModel.countDocuments({
              project: context.project._id,
              workspace: context.workspace._id,
              role: PROJECT_MEMBER_ROLES.ADMIN,
              status: PROJECT_MEMBER_STATUSES.ACTIVE,
            }),
            session,
          );
          if (adminCount <= 1) {
            throw httpError(
              409,
              "A project must retain at least one PROJECT_ADMIN.",
            );
          }
        }
        const user = await withSession(
          UserModel.findById(target.user),
          session,
        );
        const updated = await ProjectMemberModel.findOneAndUpdate(
          {
            _id: target._id,
            project: context.project._id,
            workspace: context.workspace._id,
            status: PROJECT_MEMBER_STATUSES.ACTIVE,
          },
          { $set: { role: data.role } },
          {
            new: true,
            runValidators: true,
            ...(session ? { session } : {}),
          },
        );
        if (!updated) throw httpError(404, "Project member not found.");
        if (target.role !== data.role) {
          await activityRecorder(
            {
              workspaceId: String(context.workspace._id),
              actorId: context.actorId,
              action: ACTIVITY_ACTIONS.PROJECT_MEMBER_ROLE_CHANGED,
              entityType: ACTIVITY_ENTITY_TYPES.MEMBERSHIP,
              entityId: String(target._id),
              projectId: String(context.project._id),
              metadata: { oldRole: target.role, newRole: data.role },
            },
            session,
          );
        }
        return { member: serializeProjectMember(updated, user) };
      },
    );
  }

  async function removeProjectMember(
    actorId,
    workspaceId,
    projectId,
    memberId,
  ) {
    const id = parse(projectIdSchema, String(projectId));
    const projectMemberId = parse(
      projectMemberIdSchema,
      String(memberId),
    );
    const initialContext = await loadProjectContext(
      actorId,
      workspaceId,
      id,
    );
    requireProjectView(initialContext);
    return withSerializedProjectMembershipMutation(
      initialContext.project,
      async (session) => {
        const context = await loadProjectContext(
          actorId,
          workspaceId,
          id,
          session,
        );
        requireProjectView(context);
        requireProjectNotArchived(context);
        const target = await withSession(
          ProjectMemberModel.findOne({
            _id: projectMemberId,
            project: context.project._id,
            workspace: context.workspace._id,
            status: PROJECT_MEMBER_STATUSES.ACTIVE,
          }),
          session,
        );
        if (!target) throw httpError(404, "Project member not found.");
        const isSelf = String(target.user) === context.actorId;
        if (
          !isSelf &&
          !canManageProjectMembers(
            context.workspaceMembership.role,
            context.projectMembership,
            context.project,
            context.actorId,
          )
        ) {
          throw httpError(403, "Insufficient project permissions.");
        }
        if (String(context.project.owner) === String(target.user)) {
          throw httpError(409, "The project owner cannot be removed.");
        }
        if (target.role === PROJECT_MEMBER_ROLES.ADMIN) {
          const adminCount = await withSession(
            ProjectMemberModel.countDocuments({
              project: context.project._id,
              workspace: context.workspace._id,
              role: PROJECT_MEMBER_ROLES.ADMIN,
              status: PROJECT_MEMBER_STATUSES.ACTIVE,
            }),
            session,
          );
          if (adminCount <= 1) {
            throw httpError(
              409,
              "A project must retain at least one PROJECT_ADMIN.",
            );
          }
        }
        const removed = await ProjectMemberModel.findOneAndUpdate(
          {
            _id: target._id,
            project: context.project._id,
            workspace: context.workspace._id,
            status: PROJECT_MEMBER_STATUSES.ACTIVE,
          },
          { $set: { status: PROJECT_MEMBER_STATUSES.REMOVED } },
          {
            new: true,
            runValidators: true,
            ...(session ? { session } : {}),
          },
        );
        if (!removed) throw httpError(404, "Project member not found.");
        await activityRecorder(
          {
            workspaceId: String(context.workspace._id),
            actorId: context.actorId,
            action: ACTIVITY_ACTIONS.PROJECT_MEMBER_REMOVED,
            entityType: ACTIVITY_ENTITY_TYPES.MEMBERSHIP,
            entityId: String(target._id),
            projectId: String(context.project._id),
            metadata: { role: target.role },
          },
          session,
        );
        return { success: true };
      },
    );
  }

  return Object.freeze({
    createProject,
    listProjects,
    getProject,
    updateProject,
    archiveProject,
    listProjectMembers,
    addProjectMember,
    updateProjectMemberRole,
    removeProjectMember,
  });
}

const projectService = createProjectService();
export const {
  createProject,
  listProjects,
  getProject,
  updateProject,
  archiveProject,
  listProjectMembers,
  addProjectMember,
  updateProjectMemberRole,
  removeProjectMember,
} = projectService;
