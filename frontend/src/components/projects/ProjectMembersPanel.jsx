import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import {
  PROJECT_MEMBER_ROLE_BADGE_VARIANTS,
  PROJECT_MEMBER_ROLE_LABELS,
  PROJECT_MEMBER_ROLES,
  PROJECT_STATUSES,
} from "../../constants/domain.js";
import { addProjectMemberSchema } from "../../schemas/project.schema.js";
import {
  useAddProjectMember,
  useProjectMembers,
  useRemoveProjectMember,
  useUpdateProjectMemberRole,
} from "../../hooks/useProjects.js";
import { useWorkspaceMembers } from "../../hooks/useWorkspaces.js";
import { getErrorMessage } from "../../utils/errors.js";
import { isProjectOwner } from "../../utils/permissions.js";
import { EmptyState, ErrorState } from "../common/index.js";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  FormField,
  Modal,
  SkeletonLoader,
} from "../ui/index.js";

export default function ProjectMembersPanel({
  workspaceId,
  project,
  currentUserId,
  canManageMembers,
}) {
  const isArchived = project?.status === PROJECT_STATUSES.ARCHIVED;
  const membersQuery = useProjectMembers(workspaceId, project?.id);
  const workspaceMembersQuery = useWorkspaceMembers(workspaceId);
  const addMember = useAddProjectMember(workspaceId, project?.id);
  const updateRole = useUpdateProjectMemberRole(workspaceId, project?.id);
  const removeMember = useRemoveProjectMember(workspaceId, project?.id);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addError, setAddError] = useState(null);
  const [memberToRemove, setMemberToRemove] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(addProjectMemberSchema),
    defaultValues: { userId: "", role: PROJECT_MEMBER_ROLES.MEMBER },
  });

  const members = membersQuery.data ?? [];
  const workspaceMembers = workspaceMembersQuery.data ?? [];
  const existingUserIds = new Set(members.map((m) => m.user?.id).filter(Boolean));
  const eligibleMembers = workspaceMembers.filter(
    (wm) => wm.user?.id && !existingUserIds.has(wm.user.id),
  );
  const projectAdminCount = members.filter(
    (m) => m.role === PROJECT_MEMBER_ROLES.ADMIN,
  ).length;

  async function handleAddMember(values) {
    setAddError(null);
    try {
      await addMember.mutateAsync(values);
      toast.success("Member added to project.");
      reset({ userId: "", role: PROJECT_MEMBER_ROLES.MEMBER });
      setAddModalOpen(false);
    } catch (error) {
      setAddError(getErrorMessage(error, "Unable to add project member."));
    }
  }

  async function handleRoleChange(memberId, role) {
    try {
      await updateRole.mutateAsync({ memberId, role });
      toast.success("Project role updated.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to update project role."));
    }
  }

  async function handleConfirmRemove() {
    if (!memberToRemove) return;
    try {
      await removeMember.mutateAsync(memberToRemove.id);
      toast.success("Member removed from project.");
      setMemberToRemove(null);
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to remove project member."));
    }
  }

  return (
    <Card padding="md">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-950">
            Project members
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Active workspace members assigned to this project.
          </p>
        </div>
        {canManageMembers && !isArchived && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setAddError(null);
              setAddModalOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add member
          </Button>
        )}
      </div>

      <div className="mt-5">
        {membersQuery.isLoading ? (
          <SkeletonLoader lines={3} />
        ) : membersQuery.isError ? (
          <ErrorState
            compact
            message={getErrorMessage(
              membersQuery.error,
              "Unable to load project members.",
            )}
          />
        ) : members.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No project members"
            description="No active members are currently assigned to this project."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {members.map((member) => {
              const isOwner = isProjectOwner(project, member.user?.id);
              const isSelf = member.user?.id === currentUserId;
              const isLastAdmin =
                member.role === PROJECT_MEMBER_ROLES.ADMIN &&
                projectAdminCount <= 1;
              const canEditRole =
                canManageMembers && !isArchived && !isOwner && !isLastAdmin;
              const canRemove =
                !isArchived &&
                !isOwner &&
                !isLastAdmin &&
                (canManageMembers || isSelf);

              return (
                <li
                  key={member.id}
                  className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={member.user?.name} size="sm" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-slate-950">
                          {member.user?.name || "Member"}
                        </p>
                        {isOwner && <Badge variant="neutral">Owner</Badge>}
                        {isSelf && <Badge variant="accent">You</Badge>}
                      </div>
                      <p className="truncate text-xs text-slate-500">
                        {member.user?.email || ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {canEditRole ? (
                      <select
                        aria-label={`Role for ${member.user?.name || "member"}`}
                        value={member.role}
                        disabled={updateRole.isPending}
                        onChange={(event) =>
                          handleRoleChange(member.id, event.target.value)
                        }
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value={PROJECT_MEMBER_ROLES.ADMIN}>
                          Project Admin
                        </option>
                        <option value={PROJECT_MEMBER_ROLES.MEMBER}>
                          Project Member
                        </option>
                      </select>
                    ) : (
                      <Badge
                        variant={
                          PROJECT_MEMBER_ROLE_BADGE_VARIANTS[member.role] ||
                          "neutral"
                        }
                      >
                        {PROJECT_MEMBER_ROLE_LABELS[member.role] || member.role}
                      </Badge>
                    )}

                    {canRemove && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={
                          isSelf
                            ? "Leave project"
                            : `Remove ${member.user?.name || "member"}`
                        }
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => setMemberToRemove(member)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">
                          {isSelf ? "Leave" : "Remove"}
                        </span>
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Add project member"
        description="Choose an active workspace member to grant access to this project."
      >
        <form
          onSubmit={handleSubmit(handleAddMember)}
          noValidate
          className="space-y-4"
        >
          {addError && <ErrorState compact message={addError} />}

          {eligibleMembers.length === 0 ? (
            <p className="text-sm text-slate-600">
              All active workspace members are already in this project.
            </p>
          ) : (
            <>
              <FormField
                id="project-member-user"
                label="Workspace member"
                error={errors.userId?.message}
                required
              >
                <select
                  id="project-member-user"
                  disabled={addMember.isPending}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  {...register("userId")}
                >
                  <option value="">Select a member...</option>
                  {eligibleMembers.map((wm) => (
                    <option key={wm.user.id} value={wm.user.id}>
                      {wm.user.name} ({wm.user.email})
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField
                id="project-member-role"
                label="Project role"
                error={errors.role?.message}
                required
              >
                <select
                  id="project-member-role"
                  disabled={addMember.isPending}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  {...register("role")}
                >
                  <option value={PROJECT_MEMBER_ROLES.MEMBER}>
                    Project Member
                  </option>
                  <option value={PROJECT_MEMBER_ROLES.ADMIN}>
                    Project Admin
                  </option>
                </select>
              </FormField>
            </>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAddModalOpen(false)}
            >
              Cancel
            </Button>
            {eligibleMembers.length > 0 && (
              <Button type="submit" loading={addMember.isPending}>
                Add member
              </Button>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title={
          memberToRemove?.user?.id === currentUserId
            ? "Leave this project?"
            : "Remove project member?"
        }
        description={
          memberToRemove?.user?.id === currentUserId
            ? "You will lose project-level membership access until re-added."
            : `${memberToRemove?.user?.name || "This member"} will lose access to this project.`
        }
        confirmLabel={
          memberToRemove?.user?.id === currentUserId ? "Leave" : "Remove"
        }
        loading={removeMember.isPending}
        onConfirm={handleConfirmRemove}
        onClose={() => setMemberToRemove(null)}
      />
    </Card>
  );
}
