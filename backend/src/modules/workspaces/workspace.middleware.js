import mongoose from "mongoose";
import Workspace from "../../models/Workspace.js";
import WorkspaceMember from "../../models/WorkspaceMember.js";
import { MEMBERSHIP_STATUSES } from "./workspace.constants.js";

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export function createWorkspaceAuthorization({
  WorkspaceModel = Workspace,
  WorkspaceMemberModel = WorkspaceMember,
} = {}) {
  async function resolveMembership(request) {
    if (!request.auth?.userId) {
      throw httpError(401, "Authentication required.");
    }

    const workspaceId = request.params.workspaceId;
    if (!mongoose.isValidObjectId(workspaceId)) {
      throw httpError(400, "Invalid workspace identifier.");
    }

    const workspace = await WorkspaceModel.findOne({
      _id: workspaceId,
      archivedAt: null,
    });
    if (!workspace) {
      throw httpError(404, "Workspace not found.");
    }

    const membership = await WorkspaceMemberModel.findOne({
      workspace: workspaceId,
      user: request.auth.userId,
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });
    if (!membership) {
      throw httpError(404, "Workspace not found.");
    }

    request.workspace = workspace;
    request.workspaceMember = membership;
    return membership;
  }

  function requireWorkspaceMember(request, _response, next) {
    resolveMembership(request).then(
      () => next(),
      (error) => next(error),
    );
  }

  function requireWorkspaceRole(...roles) {
    return async (request, _response, next) => {
      try {
        const membership =
          request.workspaceMember ?? (await resolveMembership(request));
        if (!roles.includes(membership.role)) {
          throw httpError(403, "Insufficient workspace permissions.");
        }
        next();
      } catch (error) {
        next(error);
      }
    };
  }

  return Object.freeze({
    requireWorkspaceMember,
    requireWorkspaceRole,
  });
}

const workspaceAuthorization = createWorkspaceAuthorization();
export const {
  requireWorkspaceMember,
  requireWorkspaceRole,
} = workspaceAuthorization;
