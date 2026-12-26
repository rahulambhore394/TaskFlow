import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Info, MailPlus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import {
  useCreateWorkspaceInvitation,
  useRemoveWorkspaceMember,
  useRevokeWorkspaceInvitation,
  useUpdateWorkspaceMemberRole,
  useWorkspace,
  useWorkspaceMembers,
} from "../../hooks/useWorkspaces.js";
import {
  WORKSPACE_ROLE_BADGE_VARIANTS,
  WORKSPACE_ROLE_OPTIONS,
  WORKSPACE_ROLES,
} from "../../constants/domain.js";
import { getErrorMessage } from "../../utils/errors.js";
import {
  canInviteToWorkspace,
  canManageWorkspaceMembers,
  canRevokeWorkspaceInvitation,
  isWorkspaceOwner,
} from "../../utils/permissions.js";
import InviteMemberModal from "../../components/workspaces/InviteMemberModal.jsx";
import { EmptyState, ErrorState } from "../../components/common/index.js";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  SkeletonLoader,
} from "../../components/ui/index.js";

export default function WorkspaceMembersPage() {
  const { workspaceId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const workspaceQuery = useWorkspace(workspaceId);
  const membersQuery = useWorkspaceMembers(workspaceId);
  const updateRole = useUpdateWorkspaceMemberRole(workspaceId);
  const removeMember = useRemoveWorkspaceMember(workspaceId);
  const createInvitation = useCreateWorkspaceInvitation(workspaceId);
  const revokeInvitation = useRevokeWorkspaceInvitation(workspaceId);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [invitationToRevoke, setInvitationToRevoke] = useState(null);
  // Tracks metadata only (never raw tokens) for invitations created in this session.
  const [sessionInvitations, setSessionInvitations] = useState([]);

  const workspace = workspaceQuery.data;
  const members = membersQuery.data ?? [];
  const currentMember = members.find((m) => m.user?.id === user?.id) ?? null;
  const actorRole = currentMember?.role ?? null;
  const canManage = canManageWorkspaceMembers(actorRole);
  const canInvite = canInviteToWorkspace(actorRole);
  const adminCount = members.filter(
    (m) => m.role === WORKSPACE_ROLES.ADMIN,
  ).length;

  async function handleRoleChange(memberId, role) {
    try {
      await updateRole.mutateAsync({ memberId, role });
      toast.success("Member role updated.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to update member role."));
    }
  }

  async function handleConfirmRemove() {
    if (!memberToRemove) return;
    const isSelf = memberToRemove.user?.id === user?.id;
    try {
      await removeMember.mutateAsync({ memberId: memberToRemove.id, isSelf });
      toast.success(
        isSelf ? "You left the workspace." : "Member removed from workspace.",
      );
      setMemberToRemove(null);
      if (isSelf) {
        navigate("/workspaces", { replace: true });
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to remove member."));
    }
  }

  async function handleCreateInvitation(values) {
    const result = await createInvitation.mutateAsync(values);
    if (result?.invitation?.id) {
      const { id, email, role, invitedBy, expiresAt } = result.invitation;
      setSessionInvitations((prev) => [
        { id, email, role, invitedBy, expiresAt, revoked: false },
        ...prev,
      ]);
    }
    return result;
  }

  async function handleConfirmRevoke() {
    if (!invitationToRevoke) return;
    try {
      await revokeInvitation.mutateAsync(invitationToRevoke.id);
      setSessionInvitations((prev) =>
        prev.map((inv) =>
          inv.id === invitationToRevoke.id ? { ...inv, revoked: true } : inv,
        ),
      );
      toast.success("Invitation revoked.");
      setInvitationToRevoke(null);
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to revoke invitation."));
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to={`/workspaces/${workspaceId}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to {workspace?.name || "workspace"}
      </Link>

      <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-slate-500">Access control</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Workspace members
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Manage team roles and invitations for {workspace?.name || "this workspace"}.
          </p>
        </div>

        {canInvite && (
          <Button type="button" onClick={() => setInviteOpen(true)}>
            <MailPlus className="h-4 w-4" aria-hidden="true" />
            Invite member
          </Button>
        )}
      </div>

      <div className="mt-8 space-y-6">
        <Card padding="md">
          {membersQuery.isLoading ? (
            <SkeletonLoader lines={4} />
          ) : membersQuery.isError ? (
            <ErrorState
              compact
              message={getErrorMessage(
                membersQuery.error,
                "Unable to load workspace members.",
              )}
            />
          ) : members.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No active members"
              description="No active members were found in this workspace."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {members.map((member) => {
                const isOwner = isWorkspaceOwner(workspace, member.user?.id);
                const isSelf = member.user?.id === user?.id;
                const isLastAdmin =
                  member.role === WORKSPACE_ROLES.ADMIN && adminCount <= 1;
                const canChangeRole =
                  canManage && !isOwner && !isLastAdmin;
                const canRemove =
                  !isOwner && !isLastAdmin && (canManage || isSelf);

                return (
                  <li
                    key={member.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={member.user?.name} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-medium text-slate-950">
                            {member.user?.name || "Workspace member"}
                          </p>
                          {isOwner && <Badge variant="neutral">Owner</Badge>}
                          {isSelf && <Badge variant="accent">You</Badge>}
                          {isLastAdmin && (
                            <Badge variant="warning">Last Admin</Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {member.user?.email || ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {canChangeRole ? (
                        <select
                          aria-label={`Role for ${member.user?.name || "member"}`}
                          value={member.role}
                          disabled={updateRole.isPending}
                          onChange={(event) =>
                            handleRoleChange(member.id, event.target.value)
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        >
                          {WORKSPACE_ROLE_OPTIONS.map((option) => (
                            <option
                              key={option.value}
                              value={option.value}
                              disabled={
                                isSelf && option.value === WORKSPACE_ROLES.ADMIN
                              }
                            >
                              {option.value}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge
                          variant={
                            WORKSPACE_ROLE_BADGE_VARIANTS[member.role] ||
                            "neutral"
                          }
                        >
                          {member.role}
                        </Badge>
                      )}

                      {canRemove && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={
                            isSelf
                              ? "Leave workspace"
                              : `Remove ${member.user?.name || "member"}`
                          }
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          onClick={() => setMemberToRemove(member)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isSelf ? "Leave" : "Remove"}</span>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {canInvite && (
          <Card padding="md">
            <h2 className="text-base font-semibold text-slate-950">
              Invitations
            </h2>
            <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <p>
                Pending invitations created before this page load cannot be
                listed because the backend does not expose a workspace
                invitation-list endpoint. Invitations created during this
                session appear below for revocation. Email delivery is not
                configured on the backend.
              </p>
            </div>

            {sessionInvitations.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100">
                {sessionInvitations.map((inv) => {
                  const canRevoke =
                    !inv.revoked &&
                    canRevokeWorkspaceInvitation(
                      actorRole,
                      inv.invitedBy,
                      user?.id,
                    );
                  return (
                    <li
                      key={inv.id}
                      className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-950">
                          {inv.email}
                        </p>
                        <p className="text-xs text-slate-500">
                          Expires{" "}
                          {inv.expiresAt
                            ? new Date(inv.expiresAt).toLocaleDateString()
                            : "—"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">{inv.role}</Badge>
                        {inv.revoked ? (
                          <Badge variant="danger">Revoked</Badge>
                        ) : canRevoke ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setInvitationToRevoke(inv)}
                          >
                            Revoke
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}
      </div>

      <InviteMemberModal
        open={inviteOpen}
        actorRole={actorRole}
        onClose={() => setInviteOpen(false)}
        onSubmit={handleCreateInvitation}
        isSubmitting={createInvitation.isPending}
      />

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title={
          memberToRemove?.user?.id === user?.id
            ? "Leave this workspace?"
            : "Remove workspace member?"
        }
        description={
          memberToRemove?.user?.id === user?.id
            ? "You will lose access to this workspace and its projects until re-invited."
            : `${memberToRemove?.user?.name || "This member"} will lose access to this workspace.`
        }
        confirmLabel={
          memberToRemove?.user?.id === user?.id ? "Leave workspace" : "Remove"
        }
        loading={removeMember.isPending}
        onConfirm={handleConfirmRemove}
        onClose={() => setMemberToRemove(null)}
      />

      <ConfirmDialog
        open={Boolean(invitationToRevoke)}
        title="Revoke invitation?"
        description={`The invitation for ${invitationToRevoke?.email || "this email"} will no longer be accepted.`}
        confirmLabel="Revoke invitation"
        loading={revokeInvitation.isPending}
        onConfirm={handleConfirmRevoke}
        onClose={() => setInvitationToRevoke(null)}
      />
    </div>
  );
}
