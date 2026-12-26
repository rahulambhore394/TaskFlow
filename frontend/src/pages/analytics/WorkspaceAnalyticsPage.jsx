import { Link, useParams } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, FolderKanban } from "lucide-react";
import {
  useProjectAnalytics,
  useTaskAnalytics,
} from "../../hooks/useAnalytics.js";
import { useWorkspace } from "../../hooks/useWorkspaces.js";
import {
  PROJECT_STATUS_BADGE_VARIANTS,
  PROJECT_STATUS_LABELS,
} from "../../constants/domain.js";
import { getErrorMessage } from "../../utils/errors.js";
import { EmptyState, ErrorState } from "../../components/common/index.js";
import { Badge, Card, SkeletonLoader } from "../../components/ui/index.js";

const STATUS_COLORS = {
  TODO: "#94a3b8",
  IN_PROGRESS: "#4f46e5",
  COMPLETED: "#10b981",
};

const PRIORITY_COLORS = {
  LOW: "#94a3b8",
  MEDIUM: "#f59e0b",
  HIGH: "#e11d48",
};

const PROJECT_COLORS = {
  PLANNING: "#94a3b8",
  ACTIVE: "#4f46e5",
  COMPLETED: "#10b981",
};

export default function WorkspaceAnalyticsPage() {
  const { workspaceId } = useParams();
  const workspaceQuery = useWorkspace(workspaceId);
  const taskQuery = useTaskAnalytics(workspaceId);
  const projectQuery = useProjectAnalytics(workspaceId, { page: 1, limit: 20 });

  const taskData = taskQuery.data;
  const projectData = projectQuery.data;

  const statusChartData = taskData
    ? [
        { name: "To Do", value: taskData.byStatus?.TODO ?? 0, key: "TODO" },
        { name: "In Progress", value: taskData.byStatus?.IN_PROGRESS ?? 0, key: "IN_PROGRESS" },
        { name: "Completed", value: taskData.byStatus?.COMPLETED ?? 0, key: "COMPLETED" },
      ]
    : [];

  const priorityChartData = taskData
    ? [
        { name: "Low", value: taskData.byPriority?.LOW ?? 0, key: "LOW" },
        { name: "Medium", value: taskData.byPriority?.MEDIUM ?? 0, key: "MEDIUM" },
        { name: "High", value: taskData.byPriority?.HIGH ?? 0, key: "HIGH" },
      ]
    : [];

  const projectStatusData = projectData
    ? [
        { name: "Planning", value: projectData.byStatus?.PLANNING ?? 0, key: "PLANNING" },
        { name: "Active", value: projectData.byStatus?.ACTIVE ?? 0, key: "ACTIVE" },
        { name: "Completed", value: projectData.byStatus?.COMPLETED ?? 0, key: "COMPLETED" },
      ]
    : [];

  const creationTrendData = projectData?.byCreationDate ?? [];
  const projects = projectData?.projects ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <p className="text-sm font-medium text-slate-500">
          {workspaceQuery.data?.name || "Workspace"}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          Analytics
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Task completion, priority mix, and project progress across visible active projects (UTC).
        </p>
      </div>

      <div className="mt-8 space-y-6">
        {taskQuery.isError ? (
          <ErrorState
            title="Unable to load task analytics"
            message={getErrorMessage(taskQuery.error, "Please try again.")}
          />
        ) : taskQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <Card key={item} padding="md">
                <SkeletonLoader lines={2} />
              </Card>
            ))}
          </div>
        ) : (
          <>
            <section
              aria-label="Task analytics summary"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <Card padding="md">
                <p className="text-sm font-medium text-slate-600">Total tasks</p>
                <p className="mt-2 text-2xl font-semibold text-slate-950">
                  {taskData?.total ?? 0}
                </p>
              </Card>
              <Card padding="md">
                <p className="text-sm font-medium text-slate-600">Completion rate</p>
                <p className="mt-2 text-2xl font-semibold text-emerald-700">
                  {taskData?.completionPercentage ?? 0}%
                </p>
              </Card>
              <Card padding="md">
                <p className="text-sm font-medium text-slate-600">Completed / Incomplete</p>
                <p className="mt-2 text-2xl font-semibold text-slate-950">
                  {taskData?.completed ?? 0} / {taskData?.incomplete ?? 0}
                </p>
              </Card>
              <Card padding="md">
                <p className="text-sm font-medium text-slate-600">Overdue tasks</p>
                <p className="mt-2 text-2xl font-semibold text-rose-600">
                  {taskData?.overdue ?? 0}
                </p>
              </Card>
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card padding="md">
                <h2 className="text-base font-semibold text-slate-950">
                  Task status distribution
                </h2>
                <div className="mt-4 h-64" role="img" aria-label="Task status distribution chart">
                  {(taskData?.total ?? 0) === 0 ? (
                    <EmptyState
                      icon={BarChart3}
                      title="No task data yet"
                      description="Create tasks to see status distribution."
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <PieChart>
                        <Pie
                          data={statusChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={2}
                        >
                          {statusChartData.map((entry) => (
                            <Cell key={entry.key} fill={STATUS_COLORS[entry.key]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </Card>

              <Card padding="md">
                <h2 className="text-base font-semibold text-slate-950">
                  Task priority distribution
                </h2>
                <div className="mt-4 h-64" role="img" aria-label="Task priority distribution chart">
                  {(taskData?.total ?? 0) === 0 ? (
                    <EmptyState
                      icon={BarChart3}
                      title="No priority data yet"
                      description="Create tasks to see priority breakdown."
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart data={priorityChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="value" name="Tasks" radius={[6, 6, 0, 0]}>
                          {priorityChartData.map((entry) => (
                            <Cell key={entry.key} fill={PRIORITY_COLORS[entry.key]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </Card>
            </div>
          </>
        )}

        {projectQuery.isError ? (
          <ErrorState
            title="Unable to load project analytics"
            message={getErrorMessage(projectQuery.error, "Please try again.")}
          />
        ) : projectQuery.isLoading ? (
          <Card padding="md">
            <SkeletonLoader lines={5} />
          </Card>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card padding="md">
                <h2 className="text-base font-semibold text-slate-950">
                  Project status distribution
                </h2>
                <div className="mt-4 h-64" role="img" aria-label="Project status distribution chart">
                  {(projectData?.total ?? 0) === 0 ? (
                    <EmptyState
                      icon={FolderKanban}
                      title="No project data yet"
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <PieChart>
                        <Pie
                          data={projectStatusData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={2}
                        >
                          {projectStatusData.map((entry) => (
                            <Cell key={entry.key} fill={PROJECT_COLORS[entry.key]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </Card>

              <Card padding="md">
                <h2 className="text-base font-semibold text-slate-950">
                  Project creation trend (UTC)
                </h2>
                <div className="mt-4 h-64" role="img" aria-label="Project creation trend chart">
                  {creationTrendData.length === 0 ? (
                    <EmptyState
                      icon={BarChart3}
                      title="No creation history yet"
                      className="h-full"
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart data={creationTrendData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Projects created" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </Card>
            </div>

            <Card padding="md">
              <h2 className="text-base font-semibold text-slate-950">
                Project completion breakdown
              </h2>
              {projects.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    icon={FolderKanban}
                    title="No active projects"
                    description="Active projects you can view will appear here."
                    className="py-6"
                  />
                </div>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead>
                      <tr className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-2 pr-4">Project</th>
                        <th className="py-2 px-4">Status</th>
                        <th className="py-2 px-4">Tasks</th>
                        <th className="py-2 px-4">Completed</th>
                        <th className="py-2 px-4">Overdue</th>
                        <th className="py-2 pl-4">Progress</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {projects.map((project) => (
                        <tr key={project.id}>
                          <td className="py-3 pr-4 font-medium text-slate-950">
                            <Link
                              to={`/workspaces/${workspaceId}/projects/${project.id}`}
                              className="hover:text-indigo-600 hover:underline"
                            >
                              {project.name}
                            </Link>
                          </td>
                          <td className="py-3 px-4">
                            <Badge
                              variant={
                                PROJECT_STATUS_BADGE_VARIANTS[project.status] ||
                                "neutral"
                              }
                            >
                              {PROJECT_STATUS_LABELS[project.status] ||
                                project.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {project.tasks?.total ?? 0}
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {project.tasks?.completed ?? 0}
                          </td>
                          <td className="py-3 px-4 text-rose-600">
                            {project.tasks?.overdue ?? 0}
                          </td>
                          <td className="py-3 pl-4">
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200">
                                <div
                                  className="h-full rounded-full bg-emerald-500"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, project.completionPercentage ?? 0))}%`,
                                  }}
                                />
                              </div>
                              <span className="text-xs font-medium text-slate-700">
                                {project.completionPercentage ?? 0}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
