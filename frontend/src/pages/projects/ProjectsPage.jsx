import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Calendar, FolderKanban, Plus, Search } from "lucide-react";
import { useAuth } from "../../hooks/useAuth.js";
import { useProjects } from "../../hooks/useProjects.js";
import { useWorkspace, useWorkspaceMembers } from "../../hooks/useWorkspaces.js";
import {
  PROJECT_STATUS_BADGE_VARIANTS,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUSES,
} from "../../constants/domain.js";
import { getErrorMessage } from "../../utils/errors.js";
import { canCreateProject } from "../../utils/permissions.js";
import { EmptyState, ErrorState } from "../../components/common/index.js";
import {
  Badge,
  Button,
  Card,
  Input,
  SkeletonLoader,
} from "../../components/ui/index.js";

export default function ProjectsPage() {
  const { workspaceId } = useParams();
  const { user } = useAuth();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const workspaceQuery = useWorkspace(workspaceId);
  const membersQuery = useWorkspaceMembers(workspaceId);
  const projectsQuery = useProjects(workspaceId, {
    page,
    limit: 12,
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    sortBy: "createdAt",
    sortOrder: "desc",
  });

  const currentMember =
    (membersQuery.data ?? []).find((m) => m.user?.id === user?.id) ?? null;
  const allowCreate = canCreateProject(currentMember?.role);

  const projects = projectsQuery.data?.projects ?? [];
  const pagination = projectsQuery.data?.pagination ?? {
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 0,
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-slate-500">
            {workspaceQuery.data?.name || "Workspace"}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Projects
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Browse active projects or filter by status, including archived projects you can view.
          </p>
        </div>

        {allowCreate && (
          <Link to={`/workspaces/${workspaceId}/projects/new`}>
            <Button>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New project
            </Button>
          </Link>
        )}
      </div>

      <Card padding="sm" className="mt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              aria-label="Search projects"
              placeholder="Search projects by name..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>

          <select
            aria-label="Filter by project status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">All active statuses</option>
            {Object.values(PROJECT_STATUSES).map((status) => (
              <option key={status} value={status}>
                {PROJECT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <div className="mt-6">
        {projectsQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <Card key={item} padding="md">
                <SkeletonLoader lines={3} />
              </Card>
            ))}
          </div>
        ) : projectsQuery.isError ? (
          <ErrorState
            title="Unable to load projects"
            message={getErrorMessage(
              projectsQuery.error,
              "Please refresh and try again.",
            )}
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => projectsQuery.refetch()}
              >
                Try again
              </Button>
            }
          />
        ) : projects.length === 0 ? (
          <Card padding="lg">
            <EmptyState
              icon={FolderKanban}
              title={
                statusFilter || search.trim()
                  ? "No matching projects"
                  : "No projects yet"
              }
              description={
                statusFilter || search.trim()
                  ? "Try adjusting your search or status filter."
                  : allowCreate
                    ? "Create your first project to organize team work."
                    : "Projects you are added to will appear here."
              }
              action={
                allowCreate && !statusFilter && !search.trim() ? (
                  <Link to={`/workspaces/${workspaceId}/projects/new`}>
                    <Button>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Create project
                    </Button>
                  </Link>
                ) : null
              }
            />
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {projects.map((project) => (
                <Link
                  key={project.id}
                  to={`/workspaces/${workspaceId}/projects/${project.id}`}
                  className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
                >
                  <Card
                    padding="md"
                    className="flex h-full flex-col justify-between transition-colors group-hover:border-slate-300"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Badge
                          variant={
                            PROJECT_STATUS_BADGE_VARIANTS[project.status] ||
                            "neutral"
                          }
                        >
                          {PROJECT_STATUS_LABELS[project.status] ||
                            project.status}
                        </Badge>
                        <ArrowRight
                          className="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-600"
                          aria-hidden="true"
                        />
                      </div>
                      <h2 className="mt-3 truncate text-base font-semibold text-slate-950">
                        {project.name}
                      </h2>
                      <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
                        {project.description || "No description provided."}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {project.dueDate
                          ? `Due ${new Date(project.dueDate).toLocaleDateString()}`
                          : "No due date"}
                      </span>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>

            {pagination.totalPages > 1 && (
              <div className="mt-6 flex items-center justify-between">
                <p className="text-xs text-slate-500">
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
