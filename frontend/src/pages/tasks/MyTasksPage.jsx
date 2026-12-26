import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Calendar, ListTodo } from "lucide-react";
import { useMyTasks } from "../../hooks/useTasks.js";
import { useWorkspace } from "../../hooks/useWorkspaces.js";
import {
  TASK_PRIORITY_BADGE_VARIANTS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_BADGE_VARIANTS,
  TASK_STATUS_LABELS,
} from "../../constants/domain.js";
import { getErrorMessage } from "../../utils/errors.js";
import { EmptyState, ErrorState } from "../../components/common/index.js";
import { Badge, Button, Card, SkeletonLoader } from "../../components/ui/index.js";
import { cn } from "../../utils/cn.js";

const SECTIONS = [
  { key: "all", label: "All" },
  { key: "todo", label: "To Do" },
  { key: "inProgress", label: "In Progress" },
  { key: "overdue", label: "Overdue" },
  { key: "dueToday", label: "Due Today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
];

export default function MyTasksPage() {
  const { workspaceId } = useParams();
  const [section, setSection] = useState("all");
  const [page, setPage] = useState(1);

  const workspaceQuery = useWorkspace(workspaceId);
  const myTasksQuery = useMyTasks(workspaceId, { section, page, limit: 20 });

  const tasks = myTasksQuery.data?.tasks ?? [];
  const summary = myTasksQuery.data?.summary ?? {};
  const pagination = myTasksQuery.data?.pagination ?? {
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <p className="text-sm font-medium text-slate-500">
          {workspaceQuery.data?.name || "Workspace"}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          My Tasks
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Active tasks assigned to you across visible projects in this workspace.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Task sections"
        className="mt-6 flex flex-wrap gap-1.5 border-b border-slate-200 pb-3"
      >
        {SECTIONS.map((item) => {
          const active = section === item.key;
          const countKey = item.key === "all" ? "total" : item.key;
          const count = summary[countKey];
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSection(item.key);
                setPage(1);
              }}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium",
                active
                  ? "bg-slate-950 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-950",
              )}
            >
              <span>{item.label}</span>
              {typeof count === "number" && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0 text-[11px]",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-200 text-slate-700",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-6">
        {myTasksQuery.isLoading ? (
          <Card padding="md">
            <SkeletonLoader lines={5} />
          </Card>
        ) : myTasksQuery.isError ? (
          <ErrorState
            title="Unable to load your tasks"
            message={getErrorMessage(
              myTasksQuery.error,
              "Please refresh and try again.",
            )}
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => myTasksQuery.refetch()}
              >
                Try again
              </Button>
            }
          />
        ) : tasks.length === 0 ? (
          <Card padding="lg">
            <EmptyState
              icon={ListTodo}
              title="No tasks in this view"
              description="Tasks assigned to you in active projects will appear here."
            />
          </Card>
        ) : (
          <>
            <Card padding="none" className="divide-y divide-slate-100">
              {tasks.map((task) => (
                <Link
                  key={task.id}
                  to={`/workspaces/${workspaceId}/projects/${task.projectId}/tasks`}
                  className="flex flex-col justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950">
                      {task.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          TASK_STATUS_BADGE_VARIANTS[task.status] || "neutral"
                        }
                      >
                        {TASK_STATUS_LABELS[task.status] || task.status}
                      </Badge>
                      <Badge
                        variant={
                          TASK_PRIORITY_BADGE_VARIANTS[task.priority] ||
                          "neutral"
                        }
                      >
                        {TASK_PRIORITY_LABELS[task.priority] || task.priority}
                      </Badge>
                      {task.dueDate && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          {new Date(task.dueDate).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-slate-300"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </Card>

            {pagination.totalPages > 1 && (
              <div className="mt-5 flex items-center justify-between">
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
