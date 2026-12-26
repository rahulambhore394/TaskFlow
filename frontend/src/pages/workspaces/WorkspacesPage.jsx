import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Building2, Plus } from "lucide-react";
import { toast } from "sonner";
import { useCreateWorkspace, useWorkspaces } from "../../hooks/useWorkspaces.js";
import { getErrorMessage } from "../../utils/errors.js";
import WorkspaceFormModal from "../../components/workspaces/WorkspaceFormModal.jsx";
import { EmptyState, ErrorState } from "../../components/common/index.js";
import { Button, Card, SkeletonLoader } from "../../components/ui/index.js";

export default function WorkspacesPage() {
  const navigate = useNavigate();
  const workspacesQuery = useWorkspaces();
  const createWorkspace = useCreateWorkspace();
  const [createOpen, setCreateOpen] = useState(false);

  const workspaces = workspacesQuery.data ?? [];

  async function handleCreateWorkspace(values) {
    const result = await createWorkspace.mutateAsync(values);
    toast.success("Workspace created.");
    setCreateOpen(false);
    if (result?.workspace?.id) {
      navigate(`/workspaces/${result.workspace.id}`);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-slate-500">Organization</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Workspaces
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Select a workspace to manage members and projects, or create a new one.
          </p>
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New workspace
        </Button>
      </div>

      <div className="mt-8">
        {workspacesQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <Card key={item} padding="md">
                <SkeletonLoader lines={3} />
              </Card>
            ))}
          </div>
        ) : workspacesQuery.isError ? (
          <ErrorState
            title="Unable to load workspaces"
            message={getErrorMessage(
              workspacesQuery.error,
              "Please refresh and try again.",
            )}
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => workspacesQuery.refetch()}
              >
                Try again
              </Button>
            }
          />
        ) : workspaces.length === 0 ? (
          <Card padding="lg">
            <EmptyState
              icon={Building2}
              title="No workspaces yet"
              description="Create your first workspace to collaborate with teammates and organize projects."
              action={
                <Button type="button" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create workspace
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {workspaces.map((workspace) => (
              <Link
                key={workspace.id}
                to={`/workspaces/${workspace.id}`}
                className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
              >
                <Card
                  padding="md"
                  className="flex h-full flex-col justify-between transition-colors group-hover:border-slate-300"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                        <Building2 className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <ArrowRight
                        className="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-600"
                        aria-hidden="true"
                      />
                    </div>
                    <h2 className="mt-4 truncate text-base font-semibold text-slate-950">
                      {workspace.name}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      /{workspace.slug}
                    </p>
                    <p className="mt-2 line-clamp-2 text-sm text-slate-600">
                      {workspace.description || "No description provided."}
                    </p>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>

      <WorkspaceFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateWorkspace}
        isSubmitting={createWorkspace.isPending}
      />
    </div>
  );
}
