import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import { useCreateProject } from "../../hooks/useProjects.js";
import { useWorkspaceMembers } from "../../hooks/useWorkspaces.js";
import { canCreateProject } from "../../utils/permissions.js";
import ProjectForm from "../../components/projects/ProjectForm.jsx";
import { ErrorState, PageLoader } from "../../components/common/index.js";
import { Button, Card } from "../../components/ui/index.js";

export default function CreateProjectPage() {
  const { workspaceId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const membersQuery = useWorkspaceMembers(workspaceId);
  const createProject = useCreateProject(workspaceId);

  if (membersQuery.isLoading) {
    return <PageLoader message="Checking permissions..." />;
  }

  const currentMember =
    (membersQuery.data ?? []).find((m) => m.user?.id === user?.id) ?? null;

  if (!canCreateProject(currentMember?.role)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <ErrorState
          title="Permission required"
          message="Only workspace ADMIN and MANAGER members can create new projects."
          action={
            <Link to={`/workspaces/${workspaceId}/projects`}>
              <Button variant="secondary">Back to projects</Button>
            </Link>
          }
        />
      </div>
    );
  }

  async function handleCreate(values) {
    const result = await createProject.mutateAsync(values);
    toast.success("Project created.");
    const newId = result?.project?.id;
    navigate(
      newId
        ? `/workspaces/${workspaceId}/projects/${newId}`
        : `/workspaces/${workspaceId}/projects`,
      { replace: true },
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to={`/workspaces/${workspaceId}/projects`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to projects
      </Link>

      <div className="mt-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
          Create project
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          New projects start in Planning status and add you as a Project Admin.
        </p>
      </div>

      <Card padding="lg" className="mt-6">
        <ProjectForm
          mode="create"
          onSubmit={handleCreate}
          onCancel={() => navigate(`/workspaces/${workspaceId}/projects`)}
          isSubmitting={createProject.isPending}
        />
      </Card>
    </div>
  );
}
