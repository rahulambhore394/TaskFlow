import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import User from "../../models/User.js";
import Workspace from "../../models/Workspace.js";
import WorkspaceInvitation from "../../models/WorkspaceInvitation.js";
import WorkspaceMember from "../../models/WorkspaceMember.js";
import { loadEnv } from "../../config/env.js";
import { durationToMilliseconds } from "../auth/auth.time.js";
import {
  canInviteRole,
  canRevokeInvitation,
  hasWorkspacePermission,
  MEMBERSHIP_STATUSES,
  WORKSPACE_ROLES,
} from "./workspace.constants.js";
import {
  createInvitationToken,
  hashInvitationToken,
} from "./invitation.crypto.js";
import {
  createInvitationSchema,
  createWorkspaceSchema,
  invitationIdSchema,
  invitationTokenSchema,
  memberIdSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
  workspaceIdSchema,
} from "./workspace.validation.js";
import {
  serializeWorkspace,
  serializeWorkspaceInvitation,
  serializeWorkspaceMember,
} from "./workspace.serializer.js";
import { runWorkspaceTransaction } from "./workspace.transaction.js";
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

function slugify(name) {
  const normalized = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
  return normalized || "workspace";
}

function withSession(query, session) {
  return session && query && typeof query.session === "function"
    ? query.session(session)
    : query;
}

function plainDocument(document) {
  return typeof document?.toObject === "function"
    ? document.toObject()
    : document;
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

function duplicateWorkspaceSlug() {
  return httpError(
    409,
    "A workspace with a matching slug already exists.",
  );
}

export function createWorkspaceService({
  UserModel = User,
  WorkspaceModel = Workspace,
  WorkspaceMemberModel = WorkspaceMember,
  WorkspaceInvitationModel = WorkspaceInvitation,
  mongooseInstance = mongoose,
  configProvider = loadEnv,
  invitationTokenFactory = createInvitationToken,
  invitationTokenHasher = hashInvitationToken,
  activityRecorder = recordActivity,
  logger = console,
  now = () => new Date(),
} = {}) {
  const getConfig = () => configProvider();

  async function requireActiveMember(actorId, workspaceId) {
    if (!actorId) throw httpError(401, "Authentication required.");
    const id = parse(workspaceIdSchema, String(workspaceId));
    const actor = await UserModel.findById(actorId);
    if (!actor || actor.status !== "ACTIVE") {
      throw httpError(401, "Authentication required.");
    }
    const workspace = await WorkspaceModel.findOne({
      _id: id,
      archivedAt: null,
    });
    if (!workspace) throw httpError(404, "Workspace not found.");

    const membership = await WorkspaceMemberModel.findOne({
      workspace: id,
      user: String(actorId),
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (!membership) throw httpError(404, "Workspace not found.");
    return { workspace, membership, workspaceId: id };
  }

  function requirePermission(membership, permission) {
    if (!hasWorkspacePermission(membership.role, permission)) {
      throw httpError(403, "Insufficient workspace permissions.");
    }
  }

  async function withSerializedMembershipMutation(workspace, operation) {
    const lockToken = randomUUID();
    const acquireLock = async (session) => {
      const result = await WorkspaceModel.updateOne(
        {
          _id: workspace._id,
          archivedAt: null,
          membershipMutationLock: null,
        },
        { $set: { membershipMutationLock: lockToken } },
        { timestamps: false, ...(session ? { session } : {}) },
      );
      if (!result.matchedCount) {
        throw httpError(
          409,
          "Workspace membership is being updated. Try again.",
        );
      }
    };
    const releaseLock = async (session) => {
      const result = await WorkspaceModel.updateOne(
        { _id: workspace._id, membershipMutationLock: lockToken },
        { $set: { membershipMutationLock: null } },
        { timestamps: false, ...(session ? { session } : {}) },
      );
      if (!result.matchedCount) {
        throw httpError(
          503,
          "Workspace membership update could not be finalized.",
        );
      }
    };
    const runWithLock = async (session) => {
      await acquireLock(session);
      try {
        return await operation(session);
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

  async function createWorkspace(actorId, input) {
    const data = parse(createWorkspaceSchema, input);
    if (!mongoose.isValidObjectId(actorId)) {
      throw httpError(401, "Authentication required.");
    }
    const owner = await UserModel.findById(actorId);
    if (!owner || owner.status !== "ACTIVE") {
      throw httpError(401, "Authentication required.");
    }

    const values = {
      name: data.name,
      slug: slugify(data.name),
      description: data.description ?? "",
      owner: owner._id,
    };
    const membershipValues = {
      user: owner._id,
      role: WORKSPACE_ROLES.ADMIN,
      status: MEMBERSHIP_STATUSES.ACTIVE,
      joinedAt: now(),
    };

    const createInSession = async (session) => {
      const [workspace] = await WorkspaceModel.create([values], { session });
      const [membership] = await WorkspaceMemberModel.create(
        [{ ...membershipValues, workspace: workspace._id }],
        { session },
      );
      await activityRecorder(
        {
          workspaceId: String(workspace._id),
          actorId: String(owner._id),
          action: ACTIVITY_ACTIONS.WORKSPACE_CREATED,
          entityType: ACTIVITY_ENTITY_TYPES.WORKSPACE,
          entityId: String(workspace._id),
        },
        session,
      );
      return {
        workspace: serializeWorkspace({
          ...plainDocument(workspace),
          owner,
        }),
        membership: serializeWorkspaceMember(
          { ...plainDocument(membership), user: owner },
          owner,
        ),
      };
    };

    const createWithCompensation = async () => {
      const creatingAt = now();
      const workspace = await WorkspaceModel.create({
        ...values,
        archivedAt: creatingAt,
      });
      try {
        const membership = await WorkspaceMemberModel.create({
          ...membershipValues,
          workspace: workspace._id,
        });
        const activated = await WorkspaceModel.updateOne(
          { _id: workspace._id, archivedAt: creatingAt },
          { $set: { archivedAt: null } },
        );
        if (!activated.matchedCount) {
          throw new Error("Workspace could not be activated.");
        }
        await activityRecorder({
          workspaceId: String(workspace._id),
          actorId: String(owner._id),
          action: ACTIVITY_ACTIONS.WORKSPACE_CREATED,
          entityType: ACTIVITY_ENTITY_TYPES.WORKSPACE,
          entityId: String(workspace._id),
        });
        return {
          workspace: serializeWorkspace({
            ...plainDocument(workspace),
            owner,
            archivedAt: null,
          }),
          membership: serializeWorkspaceMember(
            { ...plainDocument(membership), user: owner },
            owner,
          ),
        };
      } catch (error) {
        try {
          await WorkspaceMemberModel.deleteMany({ workspace: workspace._id });
          await WorkspaceModel.deleteOne({ _id: workspace._id });
        } catch (cleanupError) {
          logger.error(
            "Workspace creation compensation failed:",
            cleanupError instanceof Error
              ? cleanupError.name
              : "UnknownError",
          );
          const failure = httpError(
            503,
            "Workspace creation could not be completed cleanly.",
          );
          failure.cause = error;
          throw failure;
        }
        throw error;
      }
    };

    try {
      return await runWorkspaceTransaction({
        mongooseInstance,
        operation: createInSession,
        fallback: createWithCompensation,
        logger,
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw duplicateWorkspaceSlug();
      throw error;
    }
  }

  async function listWorkspaces(actorId) {
    if (!actorId) throw httpError(401, "Authentication required.");
    const memberships = await WorkspaceMemberModel.find({
      user: String(actorId),
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (memberships.length === 0) return { workspaces: [] };

    const workspaceIds = memberships.map((membership) => membership.workspace);
    const workspaces = await WorkspaceModel.find({
      _id: { $in: workspaceIds },
      archivedAt: null,
    });
    return { workspaces: workspaces.map(serializeWorkspace) };
  }

  async function getWorkspace(actorId, workspaceId) {
    const { workspace } = await requireActiveMember(actorId, workspaceId);
    return { workspace: serializeWorkspace(workspace) };
  }

  async function updateWorkspace(actorId, workspaceId, input) {
    const data = parse(updateWorkspaceSchema, input);
    const { workspace, membership } = await requireActiveMember(
      actorId,
      workspaceId,
    );
    requirePermission(membership, "manageSettings");

    const changedFields = Object.keys(data).filter(
      (field) => String(workspace[field] ?? "") !== String(data[field] ?? ""),
    );
    const updated = await WorkspaceModel.findOneAndUpdate(
      { _id: workspace._id, archivedAt: null },
      { $set: data },
      { new: true, runValidators: true },
    );
    if (!updated) throw httpError(404, "Workspace not found.");
    if (changedFields.length > 0) {
      await activityRecorder({
        workspaceId: String(workspace._id),
        actorId: String(actorId),
        action: ACTIVITY_ACTIONS.WORKSPACE_UPDATED,
        entityType: ACTIVITY_ENTITY_TYPES.WORKSPACE,
        entityId: String(workspace._id),
        metadata: { changedFields },
      });
    }
    return { workspace: serializeWorkspace(updated) };
  }

  async function archiveWorkspace(actorId, workspaceId) {
    const { workspace, membership } =
      await requireActiveMember(actorId, workspaceId);
    requirePermission(membership, "archiveWorkspace");
    const archivedAt = now();
    const result = await WorkspaceModel.updateOne(
      { _id: workspace._id, archivedAt: null },
      { $set: { archivedAt } },
    );
    if (!result.matchedCount) throw httpError(404, "Workspace not found.");
    await activityRecorder({
      workspaceId: String(workspace._id),
      actorId: String(actorId),
      action: ACTIVITY_ACTIONS.WORKSPACE_ARCHIVED,
      entityType: ACTIVITY_ENTITY_TYPES.WORKSPACE,
      entityId: String(workspace._id),
    });
    return { success: true, archivedAt };
  }

  async function listMembers(actorId, workspaceId) {
    const { workspace, membership } =
      await requireActiveMember(actorId, workspaceId);
    requirePermission(membership, "viewMembers");

    const members = await WorkspaceMemberModel.find({
      workspace: workspace._id,
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (members.length === 0) return { members: [] };

    const users = await UserModel.find({
      _id: { $in: members.map((member) => member.user) },
      status: "ACTIVE",
    });
    const userById = new Map(users.map((user) => [String(user._id), user]));
    return {
      members: members
        .filter((member) => userById.has(String(member.user)))
        .map((member) =>
          serializeWorkspaceMember(member, userById.get(String(member.user))),
        ),
    };
  }

  async function updateMemberRole(actorId, workspaceId, memberId, input) {
    const data = parse(updateMemberRoleSchema, input);
    const id = parse(memberIdSchema, String(memberId));
    const { workspace } = await requireActiveMember(actorId, workspaceId);

    return withSerializedMembershipMutation(workspace, async (session) => {
      const actorMembership = await withSession(
        WorkspaceMemberModel.findOne({
          workspace: workspace._id,
          user: String(actorId),
          status: MEMBERSHIP_STATUSES.ACTIVE,
        }),
        session,
      );
      if (!actorMembership) throw httpError(404, "Workspace not found.");
      requirePermission(actorMembership, "manageMembers");

      const target = await withSession(
        WorkspaceMemberModel.findOne({
          _id: id,
          workspace: workspace._id,
          status: MEMBERSHIP_STATUSES.ACTIVE,
        }),
        session,
      );
      if (!target) throw httpError(404, "Workspace member not found.");
      if (
        String(target.user) === String(actorId) &&
        data.role === WORKSPACE_ROLES.ADMIN
      ) {
        throw httpError(403, "Members cannot assign themselves the ADMIN role.");
      }
      if (
        String(workspace.owner) === String(target.user) &&
        data.role !== WORKSPACE_ROLES.ADMIN
      ) {
        throw httpError(409, "The workspace owner must remain an ADMIN.");
      }
      if (
        target.role === WORKSPACE_ROLES.ADMIN &&
        data.role !== WORKSPACE_ROLES.ADMIN
      ) {
        const adminCount = await withSession(
          WorkspaceMemberModel.countDocuments({
            workspace: workspace._id,
            role: WORKSPACE_ROLES.ADMIN,
            status: MEMBERSHIP_STATUSES.ACTIVE,
          }),
          session,
        );
        if (adminCount <= 1) {
          throw httpError(409, "A workspace must retain at least one ADMIN.");
        }
      }

      const user = await withSession(UserModel.findById(target.user), session);
      const updated = await WorkspaceMemberModel.findOneAndUpdate(
        {
          _id: target._id,
          workspace: workspace._id,
          status: MEMBERSHIP_STATUSES.ACTIVE,
        },
        { $set: { role: data.role } },
        {
          new: true,
          runValidators: true,
          ...(session ? { session } : {}),
        },
      );
      if (!updated) throw httpError(404, "Workspace member not found.");
      if (target.role !== data.role) {
        await activityRecorder(
          {
            workspaceId: String(workspace._id),
            actorId: String(actorId),
            action: ACTIVITY_ACTIONS.MEMBER_ROLE_CHANGED,
            entityType: ACTIVITY_ENTITY_TYPES.MEMBERSHIP,
            entityId: String(target._id),
            metadata: { oldRole: target.role, newRole: data.role },
          },
          session,
        );
      }
      return { member: serializeWorkspaceMember(updated, user) };
    });
  }

  async function removeMember(actorId, workspaceId, memberId) {
    const id = parse(memberIdSchema, String(memberId));
    const { workspace } = await requireActiveMember(actorId, workspaceId);

    return withSerializedMembershipMutation(workspace, async (session) => {
      const actorMembership = await withSession(
        WorkspaceMemberModel.findOne({
          workspace: workspace._id,
          user: String(actorId),
          status: MEMBERSHIP_STATUSES.ACTIVE,
        }),
        session,
      );
      if (!actorMembership) throw httpError(404, "Workspace not found.");

      const target = await withSession(
        WorkspaceMemberModel.findOne({
          _id: id,
          workspace: workspace._id,
          status: MEMBERSHIP_STATUSES.ACTIVE,
        }),
        session,
      );
      if (!target) throw httpError(404, "Workspace member not found.");

      const isSelf = String(target.user) === String(actorId);
      if (
        !isSelf &&
        !hasWorkspacePermission(actorMembership.role, "manageMembers")
      ) {
        throw httpError(403, "Insufficient workspace permissions.");
      }
      if (String(workspace.owner) === String(target.user)) {
        throw httpError(409, "The workspace owner cannot leave or be removed.");
      }
      if (target.role === WORKSPACE_ROLES.ADMIN) {
        const adminCount = await withSession(
          WorkspaceMemberModel.countDocuments({
            workspace: workspace._id,
            role: WORKSPACE_ROLES.ADMIN,
            status: MEMBERSHIP_STATUSES.ACTIVE,
          }),
          session,
        );
        if (adminCount <= 1) {
          throw httpError(409, "A workspace must retain at least one ADMIN.");
        }
      }

      const removed = await WorkspaceMemberModel.findOneAndUpdate(
        {
          _id: target._id,
          workspace: workspace._id,
          status: MEMBERSHIP_STATUSES.ACTIVE,
        },
        { $set: { status: MEMBERSHIP_STATUSES.REMOVED } },
        {
          new: true,
          runValidators: true,
          ...(session ? { session } : {}),
        },
      );
      if (!removed) throw httpError(404, "Workspace member not found.");
      await activityRecorder(
        {
          workspaceId: String(workspace._id),
          actorId: String(actorId),
          action: ACTIVITY_ACTIONS.MEMBER_REMOVED,
          entityType: ACTIVITY_ENTITY_TYPES.MEMBERSHIP,
          entityId: String(target._id),
          metadata: { role: target.role },
        },
        session,
      );
      return { success: true };
    });
  }

  async function createInvitation(actorId, workspaceId, input) {
    const data = parse(createInvitationSchema, input);
    const { workspace, membership } =
      await requireActiveMember(actorId, workspaceId);
    requirePermission(membership, "inviteMembers");
    if (!canInviteRole(membership.role, data.role)) {
      throw httpError(403, "You cannot invite a user with that role.");
    }

    const invitedUser = await UserModel.findOne({ email: data.email });
    if (invitedUser) {
      if (String(invitedUser._id) === String(workspace.owner)) {
        throw httpError(409, "The workspace owner is already a member.");
      }
      const existingMembership = await WorkspaceMemberModel.findOne({
        workspace: workspace._id,
        user: invitedUser._id,
        status: MEMBERSHIP_STATUSES.ACTIVE,
      });
      if (existingMembership) {
        throw httpError(409, "The user is already an active workspace member.");
      }
    }

    const currentTime = now();
    await WorkspaceInvitationModel.updateMany(
      {
        workspace: workspace._id,
        email: data.email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { $lte: currentTime },
      },
      { $set: { revokedAt: currentTime } },
    );
    const duplicate = await WorkspaceInvitationModel.findOne({
      workspace: workspace._id,
      email: data.email,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { $gt: currentTime },
    });
    if (duplicate) {
      throw httpError(409, "An active invitation already exists for this email.");
    }

    const invitationToken = invitationTokenFactory();
    const config = getConfig();
    let invitation;
    try {
      invitation = await WorkspaceInvitationModel.create({
        workspace: workspace._id,
        email: data.email,
        role: data.role,
        invitedBy: actorId,
        tokenHash: invitationTokenHasher(invitationToken),
        expiresAt: new Date(
          currentTime.getTime() +
            durationToMilliseconds(config.workspaceInvitationExpiresIn),
        ),
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw httpError(
          409,
          "An active invitation already exists for this email.",
        );
      }
      throw error;
    }
    await activityRecorder({
      workspaceId: String(workspace._id),
      actorId: String(actorId),
      action: ACTIVITY_ACTIONS.INVITATION_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.INVITATION,
      entityId: String(invitation._id),
      metadata: { role: invitation.role },
    });
    const result = {
      invitation: serializeWorkspaceInvitation(invitation, workspace),
      emailDeliveryConfigured: false,
    };
    if (config.nodeEnv !== "production") {
      result.invitationToken = invitationToken;
    }
    return result;
  }

  async function getInvitationDetails(token) {
    const rawToken = parse(invitationTokenSchema, token);
    const invitation = await WorkspaceInvitationModel.findOne({
      tokenHash: invitationTokenHasher(rawToken),
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { $gt: now() },
    });
    if (!invitation) throw httpError(404, "Invitation is invalid or expired.");
    const workspace = await WorkspaceModel.findOne({
      _id: invitation.workspace,
      archivedAt: null,
    });
    if (!workspace) throw httpError(404, "Invitation is invalid or expired.");
    return {
      invitation: {
        workspace: {
          id: String(workspace._id),
          name: workspace.name,
          slug: workspace.slug,
        },
        role: invitation.role,
        expiresAt: invitation.expiresAt,
      },
    };
  }

  async function revokeInvitation(actorId, workspaceId, invitationId) {
    const id = parse(invitationIdSchema, String(invitationId));
    const { workspace, membership } =
      await requireActiveMember(actorId, workspaceId);
    if (
      !hasWorkspacePermission(membership.role, "manageInvitations") &&
      !hasWorkspacePermission(membership.role, "manageOwnInvitations")
    ) {
      throw httpError(403, "Insufficient workspace permissions.");
    }
    const currentTime = now();
    const invitation = await WorkspaceInvitationModel.findOne({
      _id: id,
      workspace: workspace._id,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { $gt: currentTime },
    });
    if (
      !invitation ||
      !canRevokeInvitation(membership.role, invitation.invitedBy, actorId)
    ) {
      throw httpError(404, "Invitation not found.");
    }
    const revoked = await WorkspaceInvitationModel.findOneAndUpdate(
      {
        _id: id,
        workspace: workspace._id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { $gt: currentTime },
      },
      { $set: { revokedAt: currentTime } },
      { new: true, runValidators: true },
    );
    if (!revoked) throw httpError(404, "Invitation not found.");
    await activityRecorder({
      workspaceId: String(workspace._id),
      actorId: String(actorId),
      action: ACTIVITY_ACTIONS.INVITATION_REVOKED,
      entityType: ACTIVITY_ENTITY_TYPES.INVITATION,
      entityId: String(revoked._id),
      metadata: { role: revoked.role },
    });
    return { invitation: serializeWorkspaceInvitation(revoked, workspace) };
  }

  async function acceptInvitation(actorId, token) {
    const rawToken = parse(invitationTokenSchema, token);
    if (!mongoose.isValidObjectId(actorId)) {
      throw httpError(401, "Authentication required.");
    }
    const user = await UserModel.findById(actorId);
    if (!user || user.status !== "ACTIVE") {
      throw httpError(401, "Authentication required.");
    }

    const tokenHash = invitationTokenHasher(rawToken);
    const currentTime = now();
    const invitationFilter = {
      tokenHash,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { $gt: currentTime },
    };

    async function loadInvitation(session) {
      const invitation = await withSession(
        WorkspaceInvitationModel.findOne(invitationFilter),
        session,
      );
      if (!invitation) {
        throw httpError(404, "Invitation is invalid or expired.");
      }
      if (invitation.email !== user.email) {
        throw httpError(403, "Invitation does not match the signed-in user.");
      }
      const workspace = await withSession(
        WorkspaceModel.findOne({
          _id: invitation.workspace,
          archivedAt: null,
        }),
        session,
      );
      if (!workspace) {
        throw httpError(404, "Invitation is invalid or expired.");
      }
      if (
        String(workspace.owner) === String(user._id) &&
        invitation.role !== WORKSPACE_ROLES.ADMIN
      ) {
        throw httpError(409, "The workspace owner must remain an ADMIN.");
      }
      return { invitation, workspace };
    }

    async function createOrReactivateMembership(
      { invitation, workspace },
      session,
    ) {
      const values = {
        role: invitation.role,
        status: MEMBERSHIP_STATUSES.ACTIVE,
        joinedAt: currentTime,
        invitedBy: invitation.invitedBy,
      };
      const existing = await withSession(
        WorkspaceMemberModel.findOne({
          workspace: workspace._id,
          user: user._id,
        }),
        session,
      );
      if (existing?.status === MEMBERSHIP_STATUSES.ACTIVE) {
        throw httpError(409, "The user is already an active workspace member.");
      }
      if (existing) {
        const reactivated = await WorkspaceMemberModel.findOneAndUpdate(
          { _id: existing._id, status: existing.status },
          { $set: values },
          { new: true, runValidators: true, ...(session ? { session } : {}) },
        );
        if (!reactivated) {
          throw httpError(409, "Invitation acceptance could not be completed.");
        }
        return reactivated;
      }
      const options = session ? { session } : undefined;
      const [created] = await WorkspaceMemberModel.create(
        [{ workspace: workspace._id, user: user._id, ...values }],
        options,
      );
      return created;
    }

    const acceptInTransaction = async (session) => {
      const context = await loadInvitation(session);
      const member = await createOrReactivateMembership(context, session);
      const accepted = await WorkspaceInvitationModel.findOneAndUpdate(
        {
          _id: context.invitation._id,
          ...invitationFilter,
        },
        { $set: { acceptedAt: currentTime } },
        { new: true, runValidators: true, session },
      );
      if (!accepted) {
        throw httpError(409, "Invitation acceptance could not be completed.");
      }
      await activityRecorder(
        {
          workspaceId: String(context.workspace._id),
          actorId: String(user._id),
          action: ACTIVITY_ACTIONS.INVITATION_ACCEPTED,
          entityType: ACTIVITY_ENTITY_TYPES.INVITATION,
          entityId: String(context.invitation._id),
          metadata: { role: context.invitation.role },
        },
        session,
      );
      return {
        membership: serializeWorkspaceMember(member, user),
      };
    };

    const acceptWithoutTransaction = async () => {
      const context = await loadInvitation();
      const claimed = await WorkspaceInvitationModel.findOneAndUpdate(
        {
          _id: context.invitation._id,
          ...invitationFilter,
        },
        { $set: { acceptedAt: currentTime } },
        { new: true, runValidators: true },
      );
      if (!claimed) {
        throw httpError(409, "Invitation acceptance could not be completed.");
      }
      let member;
      try {
        member = await createOrReactivateMembership(context);
      } catch (error) {
        try {
          await WorkspaceInvitationModel.updateOne(
            { _id: claimed._id, acceptedAt: currentTime, revokedAt: null },
            { $set: { acceptedAt: null } },
          );
        } catch (resetError) {
          logger.error(
            "Invitation acceptance compensation failed:",
            resetError instanceof Error ? resetError.name : "UnknownError",
          );
          const failure = httpError(
            503,
            "Invitation acceptance could not be completed cleanly.",
          );
          failure.cause = error;
          throw failure;
        }
        throw error;
      }
      await activityRecorder({
        workspaceId: String(context.workspace._id),
        actorId: String(user._id),
        action: ACTIVITY_ACTIONS.INVITATION_ACCEPTED,
        entityType: ACTIVITY_ENTITY_TYPES.INVITATION,
        entityId: String(context.invitation._id),
        metadata: { role: context.invitation.role },
      });
      return { membership: serializeWorkspaceMember(member, user) };
    };

    try {
      return await runWorkspaceTransaction({
        mongooseInstance,
        operation: acceptInTransaction,
        fallback: acceptWithoutTransaction,
        logger,
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw httpError(409, "Invitation acceptance could not be completed.");
      }
      throw error;
    }
  }

  return Object.freeze({
    createWorkspace,
    listWorkspaces,
    getWorkspace,
    updateWorkspace,
    archiveWorkspace,
    listMembers,
    updateMemberRole,
    removeMember,
    createInvitation,
    getInvitationDetails,
    revokeInvitation,
    acceptInvitation,
  });
}

const workspaceService = createWorkspaceService();
export const {
  createWorkspace,
  listWorkspaces,
  getWorkspace,
  updateWorkspace,
  archiveWorkspace,
  listMembers,
  updateMemberRole,
  removeMember,
  createInvitation,
  getInvitationDetails,
  revokeInvitation,
  acceptInvitation,
} = workspaceService;
