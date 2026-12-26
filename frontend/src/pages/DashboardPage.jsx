import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  FolderKanban,
  ListTodo,
  Users,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth.js";
import {
  useDashboardOverview,
  useRecentActivity,
  useUpcomingDeadlines,
} from "../hooks/useAnalytics.js";
import { useMyTasks } from "../hooks/useTasks.js";
import { useWorkspaces } from "../hooks/useWorkspaces.js";
import {
  TASK_PRIORITY_BADGE_VARIANTS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_BADGE_VARIANTS,
  TASK_STATUS_LABELS,
} from "../constants/domain.js";
import { getErrorMessage } from "../utils/errors.js";
import ActivityTimeline from "../components/activity/ActivityTimeline.jsx";
import { EmptyState, ErrorState } from "../components/common/index.js";
import {
  Badge,
  Button,
  Card,
  SkeletonLoader,
} from "../components/ui/index.js";

const DEADLINE_BUCKET_LABELS = {
  OVERDUE: { label: "Overdue", variant: "danger" },
  DUE_TODAY: { label: "Due today", variant: "warning" },
  NEXT_7_DAYS: { label: "Next 7 days", variant: "accent" },
};

function MetricCard({ label, value, hint, icon: Icon, loading, tone = "text-slate-600" }) {
  return (
    <Card padding="md">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 ${tone}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>
      {loading ? (
        <SkeletonLoader className="mt-4 h-7 w-16" />
      ) : (
        <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
          {value}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const workspacesQuery = useWorkspaces();
  const workspaces = workspacesQuery.data ?? [];
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");

  const activeWorkspace =
    workspaces.find((ws) => ws.id === selectedWorkspaceId) ??
    workspaces[0] ??
    null;
  const activeWorkspaceId = activeWorkspace?.id ?? "";

  const overviewQuery = useDashboardOverview(activeWorkspaceId);
  const myTasksQuery = useMyTasks(activeWorkspaceId, { page: 1, limit: 5 });
  const deadlinesQuery = useUpcomingDeadlines(activeWorkspaceId, {
    page: 1,
    limit: 5,
  });
  const recentActivityQuery = useRecentActivity(activeWorkspaceId, {
    page: 1,
    limit: 5,
  });

  const firstName = user?.name?.trim().split(/\s+/)[0] || "there";
  const overview = overviewQuery.data;
  const mySummary = myTasksQuery.data?.summary;
  const myTasks = myTasksQuery.data?.tasks ?? [];
  const deadlines = deadlinesQuery.data?.tasks ?? [];
  const recentActivities = recentActivityQuery.data?.activities ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-slate-500">Overview</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Welcome to TaskFlow
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Hello, {firstName}. Here is the latest activity across your workspace.
          </p>
        </div>

        {workspaces.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {workspaces.length > 1 && (
              <select
                aria-label="Select dashboard workspace"
                value={activeWorkspaceId}
                onChange={(event) => setSelectedWorkspaceId(event.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            )}
            <Link to={`/workspaces/${activeWorkspaceId}/analytics`}>
              <Button variant="secondary" size="sm">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                Analytics
              </Button>
            </Link>
          </div>
        )}
      </div>

      {workspacesQuery.isLoading ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <Card key={item} padding="md">
              <SkeletonLoader lines={2} />
            </Card>
          ))}
        </div>
      ) : workspacesQuery.isError ? (
        <div className="mt-8">
          <ErrorState
            title="Unable to load workspaces"
            message={getErrorMessage(
              workspacesQuery.error,
              "Please refresh and try again.",
            )}
            action={
              <Button
                variant="secondary"
                onClick={() => workspacesQuery.refetch()}
              >
                Try again
              </Button>
            }
          />
        </div>
      ) : !activeWorkspace ? (
        <Card padding="lg" className="mt-8">
          <EmptyState
            icon={Building2}
            title="No workspace selected"
            description="Create or join a workspace to see live project metrics, upcoming deadlines, and team activity."
            action={
              <Link to="/workspaces">
                <Button>
                  Open workspaces
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="mt-8 space-y-6">
          {overviewQuery.isError ? (
            <ErrorState
              compact
              message={getErrorMessage(
                overviewQuery.error,
                "Unable to load overview metrics.",
              )}
            />
          ) : (
            <>
              <section
                aria-label="Workspace overview metrics"
                className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
              >
                <MetricCard
                  label="Active projects"
                  value={overview?.projects?.total ?? 0}
                  hint={`${overview?.projects?.inProgress ?? 0} active · ${overview?.projects?.completed ?? 0} completed`}
                  icon={FolderKanban}
                  loading={overviewQuery.isLoading}
                />
                <MetricCard
                  label="Active tasks"
                  value={overview?.tasks?.total ?? 0}
                  hint={`${overview?.tasks?.todo ?? 0} to do · ${overview?.tasks?.inProgress ?? 0} in progress · ${overview?.tasks?.completed ?? 0} done`}
                  icon={ListTodo}
                  loading={overviewQuery.isLoading}
                  tone="text-indigo-600"
                />
                <MetricCard
                  label="Overdue tasks"
                  value={overview?.tasks?.overdue ?? 0}
                  hint={`${overview?.tasks?.dueToday ?? 0} due today · ${overview?.tasks?.dueNext7Days ?? 0} next 7 days (UTC)`}
                  icon={AlertTriangle}
                  loading={overviewQuery.isLoading}
                  tone="text-rose-600"
                />
                <MetricCard
                  label="Workspace members"
                  value={overview?.members?.total ?? 0}
                  hint="Active workspace members"
                  icon={Users}
                  loading={overviewQuery.isLoading}
                />
              </section>
            </>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card padding="md">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-950">
                    My Tasks
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tasks assigned to you in {activeWorkspace.name}
                  </p>
                </div>
                <Link
                  to={`/workspaces/${activeWorkspaceId}/my-tasks`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {myTasksQuery.isLoading ? (
                <div className="mt-4">
                  <SkeletonLoader lines={4} />
                </div>
              ) : myTasksQuery.isError ? (
                <div className="mt-4">
                  <ErrorState
                    compact
                    message={getErrorMessage(
                      myTasksQuery.error,
                      "Unable to load your tasks.",
                    )}
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-lg bg-slate-50 px-3 py-2">
                      <p className="text-[11px] font-medium text-slate-500">Pending</p>
                      <p className="text-lg font-semibold text-slate-950">{mySummary?.todo ?? 0}</p>
                    </div>
                    <div className="rounded-lg bg-indigo-50/70 px-3 py-2">
                      <p className="text-[11px] font-medium text-indigo-700">In Progress</p>
                      <p className="text-lg font-semibold text-indigo-900">{mySummary?.inProgress ?? 0}</p>
                    </div>
                    <div className="rounded-lg bg-emerald-50/70 px-3 py-2">
                      <p className="text-[11px] font-medium text-emerald-700">Completed</p>
                      <p className="text-lg font-semibold text-emerald-900">{mySummary?.completed ?? 0}</p>
                    </div>
                    <div className="rounded-lg bg-rose-50/70 px-3 py-2">
                      <p className="text-[11px] font-medium text-rose-700">Overdue</p>
                      <p className="text-lg font-semibold text-rose-900">{mySummary?.overdue ?? 0}</p>
                    </div>
                  </div>

                  {myTasks.length === 0 ? (
                    <EmptyState
                      icon={CheckCircle2}
                      title="You're all caught up"
                      description="No active tasks are currently assigned to you."
                      className="py-6"
                    />
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {myTasks.map((task) => (
                        <li key={task.id} className="py-2.5 first:pt-0 last:pb-0">
                          <Link
                            to={`/workspaces/${activeWorkspaceId}/projects/${task.projectId}/tasks`}
                            className="flex items-center justify-between gap-2 rounded-md hover:text-indigo-700"
                          >
                            <span className="truncate text-sm font-medium text-slate-900">
                              {task.title}
                            </span>
                            <Badge
                              variant={
                                TASK_STATUS_BADGE_VARIANTS[task.status] ||
                                "neutral"
                              }
                            >
                              {TASK_STATUS_LABELS[task.status] || task.status}
                            </Badge>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Card>

            <Card padding="md">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-950">
                    Upcoming Deadlines
                  </h2>
                  <p className="text-xs text-slate-500">
                    Overdue, due today, and next 7 days (UTC)
                  </p>
                </div>
                <CalendarClock className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </div>

              <div className="mt-4">
                {deadlinesQuery.isLoading ? (
                  <SkeletonLoader lines={4} />
                ) : deadlinesQuery.isError ? (
                  <ErrorState
                    compact
                    message={getErrorMessage(
                      deadlinesQuery.error,
                      "Unable to load upcoming deadlines.",
                    )}
                  />
                ) : deadlines.length === 0 ? (
                  <EmptyState
                    icon={Calendar}
                    title="No upcoming deadlines"
                    description="No incomplete tasks are overdue or due within the next 7 days."
                    className="py-6"
                  />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {deadlines.map((task) => {
                      const bucketMeta =
                        DEADLINE_BUCKET_LABELS[task.deadlineBucket] || null;
                      return (
                        <li key={task.id} className="py-2.5 first:pt-0 last:pb-0">
                          <Link
                            to={`/workspaces/${activeWorkspaceId}/projects/${task.projectId}/tasks`}
                            className="flex flex-col justify-between gap-1.5 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-slate-900 hover:text-indigo-700">
                                {task.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {bucketMeta && (
                                  <Badge variant={bucketMeta.variant}>
                                    {bucketMeta.label}
                                  </Badge>
                                )}
                                <Badge
                                  variant={
                                    TASK_PRIORITY_BADGE_VARIANTS[task.priority] ||
                                    "neutral"
                                  }
                                >
                                  {TASK_PRIORITY_LABELS[task.priority] ||
                                    task.priority}
                                </Badge>
                              </div>
                            </div>
                            <span className="shrink-0 text-xs text-slate-500">
                              {task.dueDate
                                ? new Date(task.dueDate).toLocaleDateString()
                                : "—"}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>
          </div>

          <Card padding="md">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-950">
                  Recent Activity
                </h2>
                <p className="text-xs text-slate-500">
                  Latest events in {activeWorkspace.name}
                </p>
              </div>
              <Link
                to={`/workspaces/${activeWorkspaceId}/activity`}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
              >
                View timeline
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <ActivityTimeline
              activities={recentActivities}
              isLoading={recentActivityQuery.isLoading}
              isError={recentActivityQuery.isError}
              error={recentActivityQuery.error}
              workspaceId={activeWorkspaceId}
              emptyTitle="No recent activity"
              emptyDescription="Actions across projects and tasks will appear here."
            />
          </Card>
        </div>
      )}
    </div>
  );
}
