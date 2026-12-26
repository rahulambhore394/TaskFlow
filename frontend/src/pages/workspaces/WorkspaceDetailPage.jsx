import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Archive, FolderKanban, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import {
  useArchiveWorkspace,
  useUpdateWorkspace,
  useWorkspace,
  useWorkspaceMembers,
} from "../../hooks/useWorkspaces.js";
import { updateWorkspaceSchema } from "../../schemas/workspace.schema.js";
import { WORKSPACE_ROLE_BADGE_VARIANTS } from "../../constants/domain.js";
import { getErrorMessage } from "../../utils/errors.js";
import {
  canArchiveWorkspace,
  canManageWorkspaceSettings,
} from "../../utils/permissions.js";
import { ErrorState, PageLoader } from "../../components/common/index.js";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  FormField,
  Input,
} from "../../components/ui/index.js";

export default function WorkspaceDetailPage() {
  const { workspaceId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const workspaceQuery = useWorkspace(workspaceId);
  const membersQuery = useWorkspaceMembers(workspaceId);
  const updateWorkspace = useUpdateWorkspace(workspaceId);
  const archiveWorkspace = useArchiveWorkspace(workspaceId);

  const [saveError, setSaveError] = useState(null);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const workspace = workspaceQuery.data;
  const members = membersQuery.data ?? [];
  const currentMember = members.find((m) => m.user?.id === user?.id) ?? null;
  const actorRole = currentMember?.role ?? null;
  const canEdit = canManageWorkspaceSettings(actorRole);
  const canArchive = canArchiveWorkspace(actorRole);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(updateWorkspaceSchema),
    defaultValues: { name: "", description: "" },
  });

  useEffect(() => {
    if (workspace) {
      reset({
        name: workspace.name ?? "",
        description: workspace.description ?? "",
      });
    }
  }, [workspace, reset]);

  if (workspaceQuery.isLoading) {
    return <PageLoader message="Loading workspace..." />;
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorState
          title="Workspace unavailable"
          message={getErrorMessage(
            workspaceQuery.error,
            "This workspace does not exist or you do not have access.",
          )}
          action={
            <Link to="/workspaces">
              <Button variant="secondary">Back to workspaces</Button>
            </Link>
          }
        />
      </div>
    );
  }

  async function handleSave(values) {
    setSaveError(null);
    try {
      await updateWorkspace.mutateAsync({
        name: values.name.trim(),
        description: values.description?.trim() ?? "",
      });
      toast.success("Workspace settings updated.");
    } catch (error) {
      setSaveError(getErrorMessage(error, "Unable to update workspace."));
    }
  }

  async function handleConfirmArchive() {
    try {
      await archiveWorkspace.mutateAsync();
      toast.success("Workspace archived.");
      setArchiveOpen(false);
      navigate("/workspaces", { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to archive workspace."));
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-slate-500">Workspace</p>
            {actorRole && (
              <Badge variant={WORKSPACE_ROLE_BADGE_VARIANTS[actorRole] || "neutral"}>
                {actorRole}
              </Badge>
            )}
          </div>
          <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            {workspace.name}
          </h1>
          <p className="mt-1 text-xs text-slate-500">/{workspace.slug}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to={`/workspaces/${workspaceId}/members`}>
            <Button variant="secondary" size="sm">
              <Users className="h-4 w-4" aria-hidden="true" />
              Members ({membersQuery.isLoading ? "…" : members.length})
            </Button>
          </Link>
          <Link to={`/workspaces/${workspaceId}/projects`}>
            <Button size="sm">
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
              Projects
            </Button>
          </Link>
        </div>
      </div>

      <div className="mt-8 space-y-6">
        <Card padding="md">
          <h2 className="text-base font-semibold text-slate-950">
            Workspace settings
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {canEdit
              ? "Update the display name and description for this workspace."
              : "Only workspace administrators can update workspace settings."}
          </p>

          <form
            onSubmit={handleSubmit(handleSave)}
            noValidate
            className="mt-5 space-y-4"
          >
            {saveError && <ErrorState compact message={saveError} />}

            <FormField
              id="ws-settings-name"
              label="Workspace name"
              error={errors.name?.message}
              required
            >
              <Input
                id="ws-settings-name"
                disabled={!canEdit || updateWorkspace.isPending}
                error={Boolean(errors.name)}
                {...register("name")}
              />
            </FormField>

            <FormField
              id="ws-settings-description"
              label="Description"
              error={errors.description?.message}
            >
              <textarea
                id="ws-settings-description"
                rows={3}
                disabled={!canEdit || updateWorkspace.isPending}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-950 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600"
                {...register("description")}
              />
            </FormField>

            {canEdit && (
              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={!isDirty}
                  loading={updateWorkspace.isPending}
                >
                  Save changes
                </Button>
              </div>
            )}
          </form>
        </Card>

        {canArchive && (
          <Card padding="md" className="border-rose-200 bg-rose-50/30">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-slate-950">
                  Archive workspace
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Soft-archiving hides this workspace and its projects from all
                  members.
                </p>
              </div>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setArchiveOpen(true)}
              >
                <Archive className="h-4 w-4" aria-hidden="true" />
                Archive workspace
              </Button>
            </div>
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={archiveOpen}
        title={`Archive "${workspace.name}"?`}
        description="Members will no longer be able to access this workspace or its projects."
        confirmLabel="Archive workspace"
        loading={archiveWorkspace.isPending}
        onConfirm={handleConfirmArchive}
        onClose={() => setArchiveOpen(false)}
      />
    </div>
  );
}
