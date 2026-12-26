import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Archive, ArrowLeft, Calendar, ListTodo, Lock, Pencil } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import {
  useArchiveProject,
  useProject,
  useProjectMembers,
  useUpdateProject,
} from "../../hooks/useProjects.js";
import { useWorkspaceMembers } from "../../hooks/useWorkspaces.js";
import {
  PROJECT_STATUS_BADGE_VARIANTS,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUSES,
} from "../../constants/domain.js";
import { getErrorMessage } from "../../utils/errors.js";
import {
  canArchiveProject,
  canManageProject,
} from "../../utils/permissions.js";
import { useProjectActivities } from "../../hooks/useActivities.js";
import ActivityTimeline from "../../components/activity/ActivityTimeline.jsx";
import ProjectForm from "../../components/projects/ProjectForm.jsx";
import ProjectMembersPanel from "../../components/projects/ProjectMembersPanel.jsx";
import { ErrorState, PageLoader } from "../../components/common/index.js";
import { Badge, Button, Card, ConfirmDialog } from "../../components/ui/index.js";

export default function ProjectDetailPage() {
  const { workspaceId, projectId } = useParams();
  const { user } = useAuth();

  const projectQuery = useProject(workspaceId, projectId);
  const projectMembersQuery = useProjectMembers(workspaceId, projectId);
  const workspaceMembersQuery = useWorkspaceMembers(workspaceId);
  const updateProject = useUpdateProject(workspaceId, projectId);
  const archiveProject = useArchiveProject(workspaceId, projectId);

  const [editing, setEditing] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [activityPage, setActivityPage] = useState(1);

  const projectActivityQuery = useProjectActivities(workspaceId, projectId, {
    page: activityPage,
    limit: 10,
    sortOrder: "desc",
  });

  if (projectQuery.isLoading) {
    return <PageLoader message="Loading project..." />;
  }

  const project = projectQuery.data;
  if (projectQuery.isError || !project) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorState
          title="Project unavailable"
          message={getErrorMessage(
            projectQuery.error,
            "This project does not exist or you do not have permission to view it.",
          )}
          action={
            <Link to={`/workspaces/${workspaceId}/projects`}>
              <Button variant="secondary">Back to projects</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const workspaceRole =
    (workspaceMembersQuery.data ?? []).find((m) => m.user?.id === user?.id)
      ?.role ?? null;
  const projectMembership =
    (projectMembersQuery.data ?? []).find((m) => m.user?.id === user?.id) ??
    null;

  const isArchived = project.status === PROJECT_STATUSES.ARCHIVED;
  const allowManage = canManageProject(
    workspaceRole,
    projectMembership,
    project,
    user?.id,
  );
  const allowArchive = canArchiveProject(
    workspaceRole,
    projectMembership,
    project,
    user?.id,
  );

  async function handleUpdate(values) {
    await updateProject.mutateAsync(values);
    toast.success("Project updated.");
    setEditing(false);
  }

  async function handleConfirmArchive() {
    try {
      await archiveProject.mutateAsync();
      toast.success("Project archived.");
      setArchiveOpen(false);
      setEditing(false);
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to archive project."));
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to={`/workspaces/${workspaceId}/projects`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to projects
      </Link>

      <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                PROJECT_STATUS_BADGE_VARIANTS[project.status] || "neutral"
              }
            >
              {PROJECT_STATUS_LABELS[project.status] || project.status}
            </Badge>
            {isArchived && (
              <Badge variant="warning">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Read-only
              </Badge>
            )}
          </div>
          <h1 className="mt-2 truncate text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            {project.name}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {project.description || "No description provided."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isArchived && (
            <Link to={`/workspaces/${workspaceId}/projects/${projectId}/tasks`}>
              <Button variant="primary" size="sm">
                <ListTodo className="h-4 w-4" aria-hidden="true" />
                View tasks
              </Button>
            </Link>
          )}
          {allowManage && !isArchived && !editing && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditing(true)}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit project
            </Button>
          )}
          {allowArchive && !isArchived && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => setArchiveOpen(true)}
            >
              <Archive className="h-4 w-4" aria-hidden="true" />
              Archive
            </Button>
          )}
        </div>
      </div>

      {isArchived && (
        <div
          role="status"
          className="mt-6 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            This project is <strong>archived and read-only</strong>. Details
            and membership changes are disabled.
          </p>
        </div>
      )}

      <div className="mt-6 space-y-6">
        {editing && !isArchived ? (
          <Card padding="lg">
            <h2 className="mb-4 text-base font-semibold text-slate-950">
              Edit project details
            </h2>
            <ProjectForm
              mode="edit"
              initialProject={project}
              onSubmit={handleUpdate}
              onCancel={() => setEditing(false)}
              isSubmitting={updateProject.isPending}
            />
          </Card>
        ) : (
          <Card padding="md">
            <h2 className="text-sm font-semibold text-slate-950">Timeline</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span>
                  <span className="font-medium text-slate-800">Start date:</span>{" "}
                  {project.startDate
                    ? new Date(project.startDate).toLocaleDateString()
                    : "Not set"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span>
                  <span className="font-medium text-slate-800">Due date:</span>{" "}
                  {project.dueDate
                    ? new Date(project.dueDate).toLocaleDateString()
                    : "Not set"}
                </span>
              </div>
            </div>
          </Card>
        )}

        <ProjectMembersPanel
          workspaceId={workspaceId}
          project={project}
          currentUserId={user?.id}
          canManageMembers={allowManage}
        />

        <Card padding="md">
          <h2 className="mb-4 text-base font-semibold text-slate-950">
            Project activity
          </h2>
          <ActivityTimeline
            activities={projectActivityQuery.data?.activities ?? []}
            isLoading={projectActivityQuery.isLoading}
            isError={projectActivityQuery.isError}
            error={projectActivityQuery.error}
            workspaceId={workspaceId}
            pagination={projectActivityQuery.data?.pagination}
            onPageChange={setActivityPage}
            emptyTitle="No project activity yet"
            emptyDescription="Project updates, membership changes, and task events will appear here."
          />
        </Card>
      </div>

      <ConfirmDialog
        open={archiveOpen}
        title={`Archive "${project.name}"?`}
        description="Archived projects become read-only and are hidden from the default project list."
        confirmLabel="Archive project"
        loading={archiveProject.isPending}
        onConfirm={handleConfirmArchive}
        onClose={() => setArchiveOpen(false)}
      />
    </div>
  );
}
